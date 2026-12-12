import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import {
  buildSafeExoplanetAdql,
  buildSafeSimbadAdql,
  type ExoplanetTapRow,
  groupExoplanetTapRows,
  parseSbdbPayload,
  parseSimbadTapJson,
  sanitizeCatalogLookupQuery,
  sanitizeExoplanetQuery,
  sanitizeSbdbQuery,
} from './src/data/liveAstronomy';
import { registerAndroidAssetLinksRoute } from './src/utils/assetLinks';
import {
  isAiBriefingEnabled,
  registerHealthAndBriefingRoutes,
} from './src/utils/aiBriefingGate';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const IS_PROD = process.env.NODE_ENV === 'production';

function resolvePort(): number {
  const portFlagIdx = process.argv.indexOf('--port');
  if (portFlagIdx !== -1 && process.argv[portFlagIdx + 1]) {
    const cliPort = Number(process.argv[portFlagIdx + 1]);
    if (Number.isFinite(cliPort) && cliPort > 0) return cliPort;
  }
  const envPort = Number(process.env.PORT);
  const nginxPort = Number(process.env.NGINX_PORT);
  if (IS_PROD) {
    return Number.isFinite(envPort) && envPort > 0 ? envPort : 3000;
  }
  if (Number.isFinite(envPort) && envPort > 0 && envPort !== nginxPort) {
    return envPort;
  }
  const defaultAppPort = Number(process.env.DEFAULT_APP_PORT);
  return Number.isFinite(defaultAppPort) && defaultAppPort > 0 ? defaultAppPort : 3000;
}

function resolveHost(): string {
  const hostFlagIdx = process.argv.indexOf('--host');
  if (hostFlagIdx !== -1 && process.argv[hostFlagIdx + 1]) {
    return process.argv[hostFlagIdx + 1];
  }
  return '0.0.0.0';
}

const PORT = resolvePort();
const HOST = resolveHost();
const GROUNDING_MODEL = 'gemini-4-hydrogen';
const CACHE_TTL_MS = 5 * 60 * 1000;

interface BriefingSource {
  title: string;
  uri: string;
  domain: string;
}

interface BriefingPayload {
  summary: string;
  sources: BriefingSource[];
  searchQueries: string[];
  targetLabel: string;
  topic: string;
  model: string;
  fetchedAt: string;
  cached?: boolean;
}

interface CacheEntry {
  expiresAt: number;
  payload: BriefingPayload;
}

const briefingCache = new Map<string, CacheEntry>();

// =============================================================================
// Section D: Public-Domain Astronomical Data Proxy Helpers (JPL / NASA / SIMBAD)
// =============================================================================

const ALLOWED_UPSTREAM_HOSTS = new Set([
  'ssd-api.jpl.nasa.gov',
  'exoplanetarchive.ipac.caltech.edu',
  'simbad.cds.unistra.fr',
]);

const UPSTREAM_TIMEOUT_MS = 9000;
const MAX_UPSTREAM_BYTES = 512 * 1024;
const LOOKUP_CACHE_TTL_MS = 15 * 60 * 1000;
const COUNT_CACHE_TTL_MS = 60 * 60 * 1000;
const MAX_LOOKUP_CACHE_ENTRIES = 200;
const FALLBACK_CONFIRMED_EXOPLANETS = 6128;

interface GenericCacheEntry<T> {
  expiresAt: number;
  data: T;
}

const liveDataCache = new Map<string, GenericCacheEntry<unknown>>();
const ipRateWindows = new Map<string, { windowStartMs: number; count: number }>();
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_REQ = 45;

function checkProxyRateLimit(req: Request): boolean {
  const rawIp =
    (typeof req.headers['x-forwarded-for'] === 'string'
      ? req.headers['x-forwarded-for'].split(',')[0]?.trim()
      : '') ||
    req.ip ||
    'unknown';
  const now = Date.now();
  const entry = ipRateWindows.get(rawIp);
  if (!entry || now - entry.windowStartMs > RATE_LIMIT_WINDOW_MS) {
    if (ipRateWindows.size > 500) {
      const oldestKey = ipRateWindows.keys().next().value;
      if (oldestKey) ipRateWindows.delete(oldestKey);
    }
    ipRateWindows.set(rawIp, { windowStartMs: now, count: 1 });
    return true;
  }
  if (entry.count >= RATE_LIMIT_MAX_REQ) {
    return false;
  }
  entry.count += 1;
  return true;
}

function getCachedLiveData<T>(key: string): T | null {
  const hit = liveDataCache.get(key);
  if (!hit) return null;
  if (hit.expiresAt <= Date.now()) {
    liveDataCache.delete(key);
    return null;
  }
  return hit.data as T;
}

function setCachedLiveData<T>(key: string, data: T, ttlMs: number): void {
  if (liveDataCache.size >= MAX_LOOKUP_CACHE_ENTRIES) {
    const oldestKey = liveDataCache.keys().next().value;
    if (oldestKey) liveDataCache.delete(oldestKey);
  }
  liveDataCache.set(key, { expiresAt: Date.now() + ttlMs, data });
}

async function fetchAllowlistedJson(
  url: URL,
  options?: { method?: 'GET' | 'POST'; body?: string; contentType?: string }
): Promise<{ status: number; json: unknown }> {
  if (url.protocol !== 'https:' || !ALLOWED_UPSTREAM_HOSTS.has(url.hostname)) {
    throw new Error('Blocked non-allowlisted upstream host.');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

  try {
    const res = await fetch(url.toString(), {
      method: options?.method ?? 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Celestial-Orrery/1.0 (+https://celestial-orrery.local)',
        ...(options?.contentType ? { 'Content-Type': options.contentType } : {}),
      },
      body: options?.body,
      redirect: 'error',
      signal: controller.signal,
    });

    const contentLen = Number(res.headers.get('content-length'));
    if (Number.isFinite(contentLen) && contentLen > MAX_UPSTREAM_BYTES) {
      throw new Error('Upstream response exceeded maximum safe payload size.');
    }

    const rawText = await res.text();
    if (Buffer.byteLength(rawText, 'utf8') > MAX_UPSTREAM_BYTES) {
      throw new Error('Upstream response exceeded maximum safe payload size.');
    }

    let parsed: unknown = null;
    try {
      parsed = rawText ? JSON.parse(rawText) : null;
    } catch {
      parsed = null;
    }
    return { status: res.status, json: parsed };
  } finally {
    clearTimeout(timer);
  }
}

function resolveGeminiApiKey(): string {
  return process.env.ORRERY_GEMINI_KEY?.trim() || process.env.GEMINI_API_KEY?.trim() || '';
}

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = resolveGeminiApiKey();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function sanitizeText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function extractSafeDomain(uri: string): string {
  try {
    const parsed = new URL(uri);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    return parsed.hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

function extractGroundingSources(
  chunks: Array<{ web?: { uri?: string; title?: string } }> | undefined
): BriefingSource[] {
  if (!Array.isArray(chunks)) return [];
  const seen = new Set<string>();
  const sources: BriefingSource[] = [];

  for (const chunk of chunks) {
    const uri = chunk?.web?.uri?.trim();
    if (!uri) continue;
    const domain = extractSafeDomain(uri);
    if (!domain || seen.has(uri)) continue;
    seen.add(uri);
    const title = sanitizeText(chunk?.web?.title, 140) || domain;
    sources.push({ title, uri, domain });
  }

  return sources.slice(0, 8);
}

function buildAstronomyPrompt(params: {
  systemName: string;
  bodyName: string;
  designation: string;
  spectralOrClass: string;
  topic: string;
  customQuestion: string;
}): string {
  const todayIso = new Date().toISOString().slice(0, 10);
  const subject = params.bodyName
    ? `${params.bodyName}${params.designation ? ` (${params.designation})` : ''} in the ${params.systemName} system`
    : `the ${params.systemName} planetary system`;

  const classNote = params.spectralOrClass ? ` Classification: ${params.spectralOrClass}.` : '';

  if (params.topic === 'custom' && params.customQuestion) {
    return (
      `Today's date is ${todayIso}. Answer the user's astronomy question with real-time Google Search grounding regarding ${subject}.${classNote}\n` +
      `Question: ${params.customQuestion}\n\n` +
      `Provide a concise, scientifically accurate briefing (3-5 bullet points plus a 1-sentence bottom-line takeaway) citing current observations, missions, or papers.`
    );
  }

  if (params.topic === 'events') {
    return (
      `Today's date is ${todayIso}. Using live Google Search results, summarize the most notable recent and upcoming real-world astronomical events, observing windows, eclipses, transits, or oppositions connected to ${subject}.${classNote}\n` +
      `Format cleanly with:\n` +
      `- A 2-sentence overview\n` +
      `- 3 to 4 concise bullet points with concrete dates, instruments/observatories, or visibility details.`
    );
  }

  if (params.topic === 'missions') {
    return (
      `Today's date is ${todayIso}. Using live Google Search results, provide an up-to-date mission and telescope observation briefing (e.g., JWST, Hubble, NASA/ESA spacecraft, ground-based observatories) for ${subject}.${classNote}\n` +
      `Format cleanly with:\n` +
      `- A 2-sentence overview of current exploration or observing status\n` +
      `- 3 to 4 concise bullet points highlighting recent findings or upcoming milestones.`
    );
  }

  return (
    `Today's date is ${todayIso}. Using live Google Search results, summarize the latest scientific discoveries, atmospheric/geological research, and real-time astronomy updates for ${subject}.${classNote}\n` +
    `Format cleanly with:\n` +
    `- A 2-sentence executive summary of the latest scientific understanding\n` +
    `- 3 to 4 concise bullet points covering recent discoveries, JWST/spacecraft findings, or open scientific questions.`
  );
}

async function generateGroundedWithRetry(
  ai: GoogleGenAI,
  prompt: string,
  maxAttempts = 2
) {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await ai.models.generateContent({
        model: GROUNDING_MODEL,
        contents: prompt,
        config: {
          systemInstruction:
            'You are an astrophysics science communicator embedded in an interactive 3D Celestial Orrery. ' +
            'Use Google Search grounding to deliver crisp, factual, up-to-date scientific briefings for planetary bodies, exoplanet systems, and astronomical events. ' +
            'Keep responses compact (under 220 words), well-structured with short bullet points, and grounded strictly in verifiable scientific findings. ' +
            'Never invent dates, mission statuses, or spectral detections.',
          tools: [{ googleSearch: {} }],
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });
    } catch (err) {
      lastError = err;
      const status =
        typeof err === 'object' && err !== null && 'status' in err
          ? Number((err as { status?: unknown }).status)
          : 0;
      const isTransient = status === 0 || status >= 500 || status === 503;
      if (!isTransient || attempt >= maxAttempts) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 600 * attempt));
    }
  }
  throw lastError;
}

function classifyGeminiError(err: unknown): { status: number; message: string } {
  const rawMessage = err instanceof Error ? err.message : String(err);
  const status =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : 0;

  if (status === 400 || status === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(rawMessage)) {
    return {
      status: status || 403,
      message:
        'Unable to authenticate with the Gemini API. Please verify your API key in Settings > Secrets.',
    };
  }
  if (status === 429 || /RESOURCE_EXHAUSTED/i.test(rawMessage)) {
    return {
      status: 429,
      message:
        'Gemini API quota limit reached. Please wait a moment and try again, or check your quota in Settings > Secrets.',
    };
  }
  return {
    status: status >= 400 && status < 600 ? status : 502,
    message: 'Could not retrieve live grounded astronomy updates right now. Please try again.',
  };
}

const ALLOWED_API_ORIGINS = new Set<string>([
  'capacitor://localhost',
  'https://localhost',
  'https://celestial-orrery-v1.ai.studio',
  'https://intergalactic-celestial-orrery.ai.studio',
]);

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  // Strict CORS allowlist for /api/ routes only (Capacitor iOS/Android & own published address)
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    if (typeof origin === 'string' && origin.length > 0) {
      if (ALLOWED_API_ORIGINS.has(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
        res.setHeader('Access-Control-Max-Age', '86400');
        if (req.method === 'OPTIONS') {
          res.status(204).end();
          return;
        }
      } else if (req.method === 'OPTIONS') {
        res.status(403).end();
        return;
      }
    }
    next();
  });

  // Android Trusted Web Activity Digital Asset Links (registered before static & SPA handlers)
  registerAndroidAssetLinksRoute(app);

  // Health & AI Briefing routes: check AI_BRIEFING_ENABLED first before rate limit or Gemini client
  registerHealthAndBriefingRoutes(app, {
    isBriefingEnabled: () => isAiBriefingEnabled({ AI_BRIEFING_ENABLED: process.env.AI_BRIEFING_ENABLED }),
    isGroundingConfigured: () => Boolean(resolveGeminiApiKey()),
    handleEnabledBriefing: async (req: Request, res: Response) => {
      if (!checkProxyRateLimit(req)) {
        res.status(429).json({ error: 'Too many astronomy briefing requests. Please wait a moment.' });
        return;
      }

    const body = req.body ?? {};
    const systemName = sanitizeText(body.systemName, 80);
    const bodyName = sanitizeText(body.bodyName, 80);
    const designation = sanitizeText(body.designation, 80);
    const spectralOrClass = sanitizeText(body.spectralOrClass, 100);
    const customQuestion = sanitizeText(body.customQuestion, 240);
    const forceRefresh = Boolean(body.forceRefresh);
    const rawTopic = sanitizeText(body.topic, 32);
    const allowedTopics = new Set(['discoveries', 'events', 'missions', 'custom']);
    const topic = allowedTopics.has(rawTopic) ? rawTopic : 'discoveries';

    if (!systemName) {
      res.status(400).json({ error: 'systemName is required.' });
      return;
    }
    if (topic === 'custom' && !customQuestion) {
      res.status(400).json({ error: 'Please enter a question to search.' });
      return;
    }

    const cacheKey = JSON.stringify([
      systemName.toLowerCase(),
      bodyName.toLowerCase(),
      topic,
      customQuestion.toLowerCase(),
    ]);

    if (!forceRefresh) {
      const hit = briefingCache.get(cacheKey);
      if (hit && hit.expiresAt > Date.now()) {
        res.json({ ...hit.payload, cached: true });
        return;
      }
    }

    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Live Google Search grounding requires a Gemini API key configured in Settings > Secrets.',
      });
      return;
    }

    const prompt = buildAstronomyPrompt({
      systemName,
      bodyName,
      designation,
      spectralOrClass,
      topic,
      customQuestion,
    });

    try {
      const response = await generateGroundedWithRetry(ai, prompt);
      const summary = (response.text ?? '').trim();
      const groundingMetadata = response.candidates?.[0]?.groundingMetadata;
      const sources = extractGroundingSources(groundingMetadata?.groundingChunks);
      const searchQueries = Array.isArray(groundingMetadata?.webSearchQueries)
        ? groundingMetadata.webSearchQueries
            .map((q) => sanitizeText(q, 140))
            .filter(Boolean)
            .slice(0, 6)
        : [];

      if (!summary) {
        res.status(502).json({
          error: 'Received an empty response from Gemini grounding service. Please retry.',
        });
        return;
      }

      const payload: BriefingPayload = {
        summary,
        sources,
        searchQueries,
        targetLabel: bodyName || systemName,
        topic,
        model: GROUNDING_MODEL,
        fetchedAt: new Date().toISOString(),
      };

      // Bound cache size cleanly
      if (briefingCache.size > 120) {
        const oldestKey = briefingCache.keys().next().value;
        if (oldestKey) briefingCache.delete(oldestKey);
      }
      briefingCache.set(cacheKey, {
        expiresAt: Date.now() + CACHE_TTL_MS,
        payload,
      });

      res.json(payload);
    } catch (err) {
      console.error('[astronomy/briefing] Gemini grounding error:', err);
      const { status, message } = classifyGeminiError(err);
      res.status(status).json({ error: message });
    }
    },
  });

  // ── Section D: JPL Small-Body Database (SBDB) Live Proxy ───────────────────
  app.get('/api/sbdb', async (req: Request, res: Response) => {
    if (!checkProxyRateLimit(req)) {
      res.status(429).json({ error: 'Too many JPL lookup requests. Please wait a moment.' });
      return;
    }

    const query = sanitizeSbdbQuery(req.query.q);
    if (!query) {
      res.status(400).json({
        error: 'Enter a valid asteroid, comet, or interstellar designation (e.g. Apophis, 1P/Halley, 3I/ATLAS).',
      });
      return;
    }

    const rawSimDays = Number(req.query.simDays);
    const currentSimDays = Number.isFinite(rawSimDays)
      ? Math.max(-5e6, Math.min(5e6, rawSimDays))
      : 0;
    const cacheKey = `sbdb:${query.toLowerCase()}`;

    const cachedRaw = getCachedLiveData<unknown>(cacheKey);
    if (cachedRaw !== null) {
      const outcome = parseSbdbPayload(cachedRaw, currentSimDays);
      if (outcome.kind === 'match') {
        res.json({ ...outcome, result: { ...outcome.result, cached: true } });
        return;
      }
      res.json(outcome);
      return;
    }

    try {
      const upstream = new URL('https://ssd-api.jpl.nasa.gov/sbdb.api');
      upstream.searchParams.set('sstr', query);
      upstream.searchParams.set('phys-par', '1');

      const { status, json } = await fetchAllowlistedJson(upstream);
      if (status >= 500) {
        res.status(502).json({
          error: 'JPL Small-Body Database is temporarily unavailable. Please try again shortly.',
        });
        return;
      }
      if (status === 404 || !json) {
        res.status(404).json({
          kind: 'not-found',
          message: `No small body matching "${query}" was found in the JPL Small-Body Database.`,
        });
        return;
      }

      const outcome = parseSbdbPayload(json, currentSimDays);
      if (outcome.kind === 'match' || outcome.kind === 'multiple') {
        setCachedLiveData(cacheKey, json, LOOKUP_CACHE_TTL_MS);
        res.json(outcome);
        return;
      }

      res.status(404).json(outcome);
    } catch (err) {
      const isTimeout = err instanceof Error && err.name === 'AbortError';
      console.error('[api/sbdb] Upstream error:', err instanceof Error ? err.message : err);
      res.status(isTimeout ? 504 : 502).json({
        error: isTimeout
          ? 'JPL Small-Body Database timed out. You can retry or use a built-in preset.'
          : 'Unable to reach JPL Small-Body Database right now. Built-in presets remain available.',
      });
    }
  });

  // ── Section D: NASA Exoplanet Archive Confirmed Count ─────────────────────
  app.get('/api/exoplanets/count', async (req: Request, res: Response) => {
    if (!checkProxyRateLimit(req)) {
      res.status(429).json({ error: 'Rate limit reached.' });
      return;
    }

    const cacheKey = 'exoplanets:count';
    const cached = getCachedLiveData<{ count: number; fetchedAt: string; live: boolean }>(cacheKey);
    if (cached) {
      res.json({ ...cached, cached: true });
      return;
    }

    try {
      const upstream = new URL('https://exoplanetarchive.ipac.caltech.edu/TAP/sync');
      upstream.searchParams.set('query', 'select count(distinct pl_name) as cnt from pscomppars');
      upstream.searchParams.set('format', 'json');

      const { status, json } = await fetchAllowlistedJson(upstream);
      const rows = Array.isArray(json) ? (json as Array<{ cnt?: unknown }>) : [];
      const count = rows[0] ? Number(rows[0].cnt) : NaN;

      if (status >= 200 && status < 300 && Number.isFinite(count) && count > 5000) {
        const payload = { count, fetchedAt: new Date().toISOString(), live: true };
        setCachedLiveData(cacheKey, payload, COUNT_CACHE_TTL_MS);
        res.json(payload);
        return;
      }

      res.json({
        count: FALLBACK_CONFIRMED_EXOPLANETS,
        fetchedAt: new Date().toISOString(),
        live: false,
      });
    } catch {
      res.json({
        count: FALLBACK_CONFIRMED_EXOPLANETS,
        fetchedAt: new Date().toISOString(),
        live: false,
      });
    }
  });

  // ── Section D: NASA Exoplanet Archive TAP Host-Star System Search ─────────
  app.get('/api/exoplanets/search', async (req: Request, res: Response) => {
    if (!checkProxyRateLimit(req)) {
      res.status(429).json({ error: 'Too many NASA Archive requests. Please wait a moment.' });
      return;
    }

    const query = sanitizeExoplanetQuery(req.query.q);
    if (!query) {
      res.status(400).json({
        error: 'Enter at least 2 characters for a host star name (e.g. Proxima Cen, TOI-700, K2-18).',
      });
      return;
    }

    const adql = buildSafeExoplanetAdql(query);
    if (!adql) {
      res.status(400).json({ error: 'Invalid host star search query.' });
      return;
    }

    const cacheKey = `exoplanets:search:${query.toLowerCase()}`;
    const cached = getCachedLiveData<{
      query: string;
      systems: ReturnType<typeof groupExoplanetTapRows>;
      fetchedAt: string;
    }>(cacheKey);
    if (cached) {
      res.json({ ...cached, cached: true });
      return;
    }

    try {
      const upstream = new URL('https://exoplanetarchive.ipac.caltech.edu/TAP/sync');
      upstream.searchParams.set('query', adql);
      upstream.searchParams.set('format', 'json');

      const { status, json } = await fetchAllowlistedJson(upstream);
      if (status < 200 || status >= 300 || !Array.isArray(json)) {
        res.status(502).json({
          error: 'NASA Exoplanet Archive returned an unexpected response. Please try again.',
        });
        return;
      }

      const systems = groupExoplanetTapRows(json as ExoplanetTapRow[]);
      const payload = {
        query,
        systems,
        fetchedAt: new Date().toISOString(),
      };
      setCachedLiveData(cacheKey, payload, LOOKUP_CACHE_TTL_MS);
      res.json(payload);
    } catch (err) {
      const isTimeout = err instanceof Error && err.name === 'AbortError';
      console.error('[api/exoplanets/search] Upstream error:', err instanceof Error ? err.message : err);
      res.status(isTimeout ? 504 : 502).json({
        error: isTimeout
          ? 'NASA Exoplanet Archive TAP timed out. Please retry with a more specific star name.'
          : 'Unable to reach the NASA Exoplanet Archive right now.',
      });
    }
  });

  // ── Section D: CDS SIMBAD Live Deep-Sky & Star Catalog Lookup ─────────────
  app.get('/api/catalog/lookup', async (req: Request, res: Response) => {
    if (!checkProxyRateLimit(req)) {
      res.status(429).json({ error: 'Too many catalog lookup requests. Please wait a moment.' });
      return;
    }

    const query = sanitizeCatalogLookupQuery(req.query.q);
    if (!query) {
      res.status(400).json({
        error: 'Enter a valid astronomical catalog ID (e.g. M87, NGC 1275, 3C 273, Betelgeuse).',
      });
      return;
    }

    const adql = buildSafeSimbadAdql(query);
    if (!adql) {
      res.status(400).json({ error: 'Invalid astronomical identifier.' });
      return;
    }

    const cacheKey = `simbad:${query.toLowerCase()}`;
    const cached = getCachedLiveData<ReturnType<typeof parseSimbadTapJson>>(cacheKey);
    if (cached) {
      res.json({ found: true, result: { ...cached, cached: true } });
      return;
    }

    try {
      const upstream = new URL('https://simbad.cds.unistra.fr/simbad/sim-tap/sync');
      const formBody = new URLSearchParams({
        request: 'doQuery',
        lang: 'adql',
        format: 'json',
        query: adql,
      });

      const { status, json } = await fetchAllowlistedJson(upstream, {
        method: 'POST',
        body: formBody.toString(),
        contentType: 'application/x-www-form-urlencoded',
      });

      if (status < 200 || status >= 300 || !json) {
        res.status(502).json({
          error: 'CDS SIMBAD database returned an error. Please try again.',
        });
        return;
      }

      const result = parseSimbadTapJson(json, query);
      if (!result) {
        res.status(404).json({
          found: false,
          error: `No object named "${query}" was found in CDS SIMBAD.`,
        });
        return;
      }

      setCachedLiveData(cacheKey, result, LOOKUP_CACHE_TTL_MS);
      res.json({ found: true, result });
    } catch (err) {
      const isTimeout = err instanceof Error && err.name === 'AbortError';
      console.error('[api/catalog/lookup] Upstream error:', err instanceof Error ? err.message : err);
      res.status(isTimeout ? 504 : 502).json({
        error: isTimeout
          ? 'CDS SIMBAD lookup timed out. Please retry.'
          : 'Unable to reach CDS SIMBAD right now.',
      });
    }
  });

  // ── NASA 3D Resources Public-Domain Binary Asset Proxy (GLB / STL / JPG) ──
  const NASA_ASSET_CACHE_DIR = path.join(os.tmpdir(), 'celestial-orrery-nasa-3d-cache');
  try {
    fs.mkdirSync(NASA_ASSET_CACHE_DIR, { recursive: true });
  } catch {
    // Non-fatal; falls back to direct streaming without disk cache
  }
  const ALLOWED_NASA_EXT_CONTENT_TYPES: Record<string, string> = {
    '.glb': 'model/gltf-binary',
    '.stl': 'model/stl',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp',
  };
  const MAX_NASA_ASSET_BYTES = 45 * 1024 * 1024;
  const nasaInFlightFetches = new Map<string, Promise<Buffer | null>>();

  app.get(/^\/api\/nasa-3d\/(.+)$/, async (req: Request, res: Response) => {
    const rawRelPath = req.params[0] ?? '';
    let decodedSegments: string[];
    try {
      decodedSegments = rawRelPath
        .split('/')
        .filter((s) => s.length > 0)
        .map((s) => decodeURIComponent(s));
    } catch {
      res.status(400).json({ error: 'Malformed NASA 3D resource path.' });
      return;
    }

    if (
      decodedSegments.length < 2 ||
      decodedSegments.length > 6 ||
      decodedSegments.some(
        (seg) =>
          seg === '.' ||
          seg === '..' ||
          seg.includes('\\') ||
          seg.includes('\0') ||
          /[\r\n]/.test(seg)
      )
    ) {
      res.status(400).json({ error: 'Invalid NASA 3D resource path.' });
      return;
    }

    const allowedTopDirs = new Set(['3D Models', '3D Printing', 'Images and Textures']);
    if (!allowedTopDirs.has(decodedSegments[0])) {
      res.status(403).json({ error: 'NASA 3D resource folder is not allowlisted.' });
      return;
    }

    const ext = path.extname(decodedSegments[decodedSegments.length - 1]).toLowerCase();
    const contentType = ALLOWED_NASA_EXT_CONTENT_TYPES[ext];
    if (!contentType) {
      res.status(403).json({ error: 'Unsupported NASA 3D asset file extension.' });
      return;
    }

    const normalizedRepoPath = decodedSegments.join('/');
    const hash = crypto.createHash('sha256').update(normalizedRepoPath).digest('hex');
    const cacheFile = path.join(NASA_ASSET_CACHE_DIR, `${hash}${ext}`);

    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');

    // Fast path: serve from local disk cache
    try {
      if (fs.existsSync(cacheFile)) {
        const stat = fs.statSync(cacheFile);
        if (stat.size > 0 && stat.size <= MAX_NASA_ASSET_BYTES) {
          res.sendFile(cacheFile);
          return;
        }
      }
    } catch {
      // Proceed to upstream fetch
    }

    // Deduplicate concurrent fetches for the same NASA asset
    let pending = nasaInFlightFetches.get(normalizedRepoPath);
    if (!pending) {
      const upstreamPath = decodedSegments.map((s) => encodeURIComponent(s)).join('/');
      const upstreamUrl = `https://raw.githubusercontent.com/nasa/NASA-3D-Resources/master/${upstreamPath}`;

      pending = (async (): Promise<Buffer | null> => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 30_000);
        try {
          const upstreamRes = await fetch(upstreamUrl, {
            headers: {
              'User-Agent': 'Celestial-Orrery/1.0 (+https://celestial-orrery.local)',
            },
            signal: controller.signal,
          });
          if (!upstreamRes.ok) return null;
          const contentLen = Number(upstreamRes.headers.get('content-length'));
          if (Number.isFinite(contentLen) && contentLen > MAX_NASA_ASSET_BYTES) {
            return null;
          }
          const arrBuf = await upstreamRes.arrayBuffer();
          if (arrBuf.byteLength === 0 || arrBuf.byteLength > MAX_NASA_ASSET_BYTES) {
            return null;
          }
          const buf = Buffer.from(arrBuf);
          try {
            const tmpPath = `${cacheFile}.${process.pid}.tmp`;
            fs.writeFileSync(tmpPath, buf);
            fs.renameSync(tmpPath, cacheFile);
          } catch {
            // Disk cache write is best-effort
          }
          return buf;
        } catch {
          return null;
        } finally {
          clearTimeout(timer);
          nasaInFlightFetches.delete(normalizedRepoPath);
        }
      })();
      nasaInFlightFetches.set(normalizedRepoPath, pending);
    }

    const buf = await pending;
    if (!buf) {
      res.status(502).json({ error: 'Unable to fetch NASA 3D resource from upstream.' });
      return;
    }
    res.send(buf);
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    // Vite 8 injects /@vite/client even when server.hmr and server.ws are false, causing
    // an unhandled "WebSocket closed without opened." rejection in middlewareMode behind HTTPS proxies.
    // Serve a clean WebSocket-free client shim preserving all 5 Vite client exports (including CSS updateStyle).
    app.get('/@vite/client', (_req: Request, res: Response) => {
      res.type('application/javascript');
      res.send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (!url.startsWith('.') && !url.startsWith('/')) return url;
  const pathname = url.replace(/[?#].*$/, '');
  const search = url.slice(pathname.length).replace(/#.*$/, '');
  const hash = url.includes('#') ? url.slice(url.indexOf('#')) : '';
  return pathname + (search ? search + '&' : '?') + queryToInject + hash;
}
export class ErrorOverlay extends HTMLElement {}
`);
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distDir, {
        index: false,
        setHeaders: (res, filePath) => {
          const base = path.basename(filePath);
          if (base === 'sw.js' || base === 'index.html' || base === 'manifest.webmanifest') {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.get(/^\/(?!api\/).*/, (_req: Request, res: Response) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`Celestial Orrery server listening on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Celestial Orrery server:', err);
  process.exit(1);
});
