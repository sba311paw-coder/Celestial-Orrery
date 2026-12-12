import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { Request, Response } from 'express';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { checkProxyRateLimit, jsonResponse } from './src/server/handlers/common';
import { routeApiRequest } from './src/server/handlers/router';
import { registerAndroidAssetLinksRoute } from './src/utils/assetLinks';
import { createNodeLruEdgeCache } from './src/utils/spaceImageProxy';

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
const BRIEFING_CACHE_TTL_MS = 5 * 60 * 1000;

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

const briefingCache = new Map<string, { expiresAt: number; payload: BriefingPayload }>();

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

async function generateGroundedWithRetry(ai: GoogleGenAI, prompt: string, maxAttempts = 2) {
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

/**
 * Express-only Gemini briefing handler invoked ONLY when AI_BRIEFING_ENABLED === "true".
 * Kept exclusively in server.ts so Cloudflare Pages Functions never bundle @google/genai.
 */
async function handleEnabledExpressBriefing(request: globalThis.Request): Promise<globalThis.Response> {
  if (!checkProxyRateLimit(request)) {
    return jsonResponse(
      { error: 'Too many astronomy briefing requests. Please wait a moment.' },
      429
    );
  }

  let body: Record<string, unknown> = {};
  try {
    const parsed = await request.json();
    if (parsed && typeof parsed === 'object') {
      body = parsed as Record<string, unknown>;
    }
  } catch {
    body = {};
  }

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
    return jsonResponse({ error: 'systemName is required.' }, 400);
  }
  if (topic === 'custom' && !customQuestion) {
    return jsonResponse({ error: 'Please enter a question to search.' }, 400);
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
      return jsonResponse({ ...hit.payload, cached: true }, 200);
    }
  }

  const ai = createGeminiClient();
  if (!ai) {
    return jsonResponse(
      {
        error:
          'Live Google Search grounding requires a Gemini API key configured in Settings > Secrets.',
      },
      503
    );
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
      return jsonResponse(
        { error: 'Received an empty response from Gemini grounding service. Please retry.' },
        502
      );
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

    if (briefingCache.size > 120) {
      const oldestKey = briefingCache.keys().next().value;
      if (oldestKey) briefingCache.delete(oldestKey);
    }
    briefingCache.set(cacheKey, {
      expiresAt: Date.now() + BRIEFING_CACHE_TTL_MS,
      payload,
    });

    return jsonResponse(payload, 200);
  } catch (err) {
    console.error('[astronomy/briefing] Gemini grounding error:', err);
    const { status, message } = classifyGeminiError(err);
    return jsonResponse({ error: message }, status);
  }
}

function expressToWebRequest(req: Request): globalThis.Request {
  const host = req.get('host') || 'localhost';
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) {
    if (typeof v === 'string') headers.set(k, v);
    else if (Array.isArray(v)) headers.set(k, v.join(', '));
  }
  if (!headers.has('x-forwarded-for') && req.ip) {
    headers.set('x-forwarded-for', req.ip);
  }

  const method = req.method.toUpperCase();
  const hasBody = method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS';
  const body =
    hasBody && req.body !== undefined
      ? typeof req.body === 'string'
        ? req.body
        : JSON.stringify(req.body)
      : undefined;

  return new globalThis.Request(`${req.protocol}://${host}${req.originalUrl}`, {
    method,
    headers,
    body,
  });
}

async function sendWebResponse(
  webRes: globalThis.Response,
  res: Response
): Promise<void> {
  res.status(webRes.status);
  webRes.headers.forEach((value, key) => {
    res.setHeader(key, value);
  });

  if (!webRes.body) {
    res.end();
    return;
  }

  const reader = webRes.body.getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        res.write(Buffer.from(value.buffer, value.byteOffset, value.byteLength));
      }
    }
    res.end();
  } catch {
    if (!res.headersSent) {
      res.status(413).json({ error: 'Upstream payload exceeded maximum allowed size.' });
    } else {
      res.destroy();
    }
  } finally {
    reader.releaseLock();
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  // In-memory 150 MB LRU edge-cache adapter for Node/Express preview;
  // Cloudflare Pages Functions use caches.default instead.
  const { cache: nodeEdgeCache } = createNodeLruEdgeCache();

  // Android Trusted Web Activity Digital Asset Links (registered before static & SPA handlers)
  registerAndroidAssetLinksRoute(app);

  // Unified thin Express adapter delegating all /api/* routes & CORS to shared runtime-neutral handlers
  app.all(/^\/api(?:\/.*)?$/, async (req: Request, res: Response) => {
    const webReq = expressToWebRequest(req);
    const webRes = await routeApiRequest(webReq, {
      RUNTIME: 'node',
      ALLOWED_ORIGINS: process.env.ALLOWED_ORIGINS,
      ANDROID_PACKAGE_NAME: process.env.ANDROID_PACKAGE_NAME,
      ANDROID_SHA256_FINGERPRINTS: process.env.ANDROID_SHA256_FINGERPRINTS,
      AI_BRIEFING_ENABLED: process.env.AI_BRIEFING_ENABLED,
      cache: nodeEdgeCache,
      isGroundingConfigured: () => Boolean(resolveGeminiApiKey()),
      handleEnabledBriefing: handleEnabledExpressBriefing,
    });
    await sendWebResponse(webRes, res);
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
