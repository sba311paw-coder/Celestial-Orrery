import {
  checkProxyRateLimit,
  createByteLimitTransformStream,
  getEdgeCache,
  jsonResponse,
  ORRERY_USER_AGENT,
  putInEdgeCache,
  TtlMapCache,
} from './common';
import type { HandlerEnv } from './types';

/**
 * Strict allowlist for GET /api/space-image?src=<url>
 * Prevents arbitrary outbound requests while serving verified public-domain NASA
 * and CC BY 4.0 ESO/EHT imagery with caching and size/MIME safeguards.
 */
export const SPACE_IMAGE_ALLOWED_HOSTS = new Set<string>([
  'svs.gsfc.nasa.gov',
  'images-assets.nasa.gov',
  'images-api.nasa.gov',
  'cdn.eso.org',
  'raw.githubusercontent.com',
]);

export const GITHUB_NASA_3D_PREFIX = '/nasa/NASA-3D-Resources/';

export const ALLOWED_SPACE_IMAGE_MIME_TYPES = new Set<string>([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export const SPACE_IMAGE_MAX_BYTES = 12 * 1024 * 1024; // 12 MB per image
export const SPACE_IMAGE_CACHE_MAX_BYTES = 150 * 1024 * 1024; // 150 MB LRU cap (Node fallback)
export const SPACE_IMAGE_CACHE_CONTROL = 'public, max-age=604800'; // 7 days
export const SPACE_SEARCH_CACHE_TTL_SEC = 24 * 60 * 60; // 24 hours
export const SPACE_SEARCH_CACHE_TTL_MS = SPACE_SEARCH_CACHE_TTL_SEC * 1000;
export const SPACE_SEARCH_MAX_ENTRIES = 250;
export const SPACE_SEARCH_RESULT_LIMIT = 6;
const MAX_REDIRECT_HOPS = 3;

export interface ValidatedSpaceImageUrl {
  ok: true;
  url: URL;
  normalizedUrl: string;
}

export interface InvalidSpaceImageUrl {
  ok: false;
  status: number;
  error: string;
}

/**
 * Validates that a requested image URL uses https:, has no embedded credentials
 * or custom port, targets an exact allowlisted host, and for raw.githubusercontent.com
 * remains strictly confined to /nasa/NASA-3D-Resources/.
 */
export function validateSpaceImageUrl(
  rawSrc: unknown
): ValidatedSpaceImageUrl | InvalidSpaceImageUrl {
  if (typeof rawSrc !== 'string' || rawSrc.trim().length === 0) {
    return { ok: false, status: 400, error: 'Missing required "src" image URL parameter.' };
  }
  const trimmed = rawSrc.trim();
  if (trimmed.length > 2048 || /[\r\n\0]/.test(trimmed)) {
    return { ok: false, status: 400, error: 'Malformed image URL.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, status: 400, error: 'Invalid image URL.' };
  }

  if (parsed.protocol !== 'https:') {
    return { ok: false, status: 403, error: 'Only HTTPS image URLs are allowed.' };
  }

  if (parsed.username || parsed.password || parsed.port) {
    return { ok: false, status: 403, error: 'Credentials and custom ports are not allowed.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (!SPACE_IMAGE_ALLOWED_HOSTS.has(host)) {
    return { ok: false, status: 403, error: 'Image host is not in the allowlist.' };
  }

  if (host === 'raw.githubusercontent.com') {
    let decodedPath: string;
    try {
      decodedPath = decodeURIComponent(parsed.pathname);
    } catch {
      return { ok: false, status: 400, error: 'Malformed GitHub asset path.' };
    }
    const hasTraversal =
      decodedPath.includes('..') ||
      decodedPath.includes('\\') ||
      parsed.pathname.includes('..');
    if (
      hasTraversal ||
      !parsed.pathname.startsWith(GITHUB_NASA_3D_PREFIX) ||
      !decodedPath.startsWith(GITHUB_NASA_3D_PREFIX)
    ) {
      return {
        ok: false,
        status: 403,
        error: 'raw.githubusercontent.com requests must start with /nasa/NASA-3D-Resources/.',
      };
    }
  }

  return { ok: true, url: parsed, normalizedUrl: parsed.toString() };
}

export function normalizeImageContentType(rawHeader: string | null): string | null {
  if (!rawHeader) return null;
  const mime = rawHeader.split(';')[0]?.trim().toLowerCase() ?? '';
  if (mime === 'image/jpg') return 'image/jpeg';
  return ALLOWED_SPACE_IMAGE_MIME_TYPES.has(mime) ? mime : null;
}

/**
 * Memory-bounded LRU cache (pure JS, used by Node/Express fallback and unit tests).
 * On Cloudflare Workers / Pages Functions, caches.default is used instead.
 */
export class LruByteCache<T extends { bytes: number }> {
  private readonly store = new Map<string, T>();
  private totalBytes = 0;
  private readonly maxBytes: number;

  constructor(maxBytes: number = SPACE_IMAGE_CACHE_MAX_BYTES) {
    this.maxBytes = Math.max(1, maxBytes);
  }

  public get(key: string): T | null {
    const hit = this.store.get(key);
    if (!hit) return null;
    this.store.delete(key);
    this.store.set(key, hit);
    return hit;
  }

  public set(key: string, entry: T): void {
    if (entry.bytes > this.maxBytes) return;
    const existing = this.store.get(key);
    if (existing) {
      this.totalBytes -= existing.bytes;
      this.store.delete(key);
    }
    while (this.totalBytes + entry.bytes > this.maxBytes && this.store.size > 0) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey === undefined) break;
      const oldest = this.store.get(oldestKey);
      if (oldest) {
        this.totalBytes -= oldest.bytes;
      }
      this.store.delete(oldestKey);
    }
    this.store.set(key, entry);
    this.totalBytes += entry.bytes;
  }

  public getTotalBytes(): number {
    return this.totalBytes;
  }

  public getSize(): number {
    return this.store.size;
  }

  public clear(): void {
    this.store.clear();
    this.totalBytes = 0;
  }
}

export interface NasaSpaceImageSearchResult {
  nasaId: string;
  title: string;
  thumbUrl: string;
  largeUrl: string;
  center: string;
  credit: string;
  dateCreated: string;
  sourcePageUrl: string;
}

interface RawNasaSearchPayload {
  collection?: {
    items?: Array<{
      data?: Array<{
        nasa_id?: string;
        title?: string;
        center?: string;
        photographer?: string;
        secondary_creator?: string;
        date_created?: string;
      }>;
      links?: Array<{
        href?: string;
        rel?: string;
        render?: string;
      }>;
    }>;
  };
}

export function sanitizeSpaceImageSearchQuery(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\r\n\0<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
}

function isSafeHttpsImageUrl(raw: string | undefined): raw is string {
  if (!raw) return false;
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' && SPACE_IMAGE_ALLOWED_HOSTS.has(u.hostname.toLowerCase());
  } catch {
    return false;
  }
}

function deriveLargeImageUrl(thumbUrl: string): string {
  if (thumbUrl.endsWith('~thumb.jpg')) {
    return thumbUrl.replace(/~thumb\.jpg$/, '~medium.jpg');
  }
  return thumbUrl;
}

/**
 * Parses a NASA Image & Video Library JSON response into up to 6 clean,
 * attributed results with thumbnail, large URL, center, credit, date, and source page.
 */
export function parseNasaImageSearchResponse(
  payload: unknown,
  limit = SPACE_SEARCH_RESULT_LIMIT
): NasaSpaceImageSearchResult[] {
  const items = (payload as RawNasaSearchPayload | null)?.collection?.items;
  if (!Array.isArray(items)) return [];

  const results: NasaSpaceImageSearchResult[] = [];
  const seenIds = new Set<string>();

  for (const item of items) {
    if (results.length >= limit) break;
    const meta = item?.data?.[0];
    if (!meta || typeof meta.nasa_id !== 'string' || !meta.nasa_id.trim()) continue;
    const nasaId = meta.nasa_id.trim();
    if (seenIds.has(nasaId)) continue;

    const previewLink = item?.links?.find(
      (link) =>
        typeof link?.href === 'string' &&
        isSafeHttpsImageUrl(link.href) &&
        /\.(?:jpe?g|png|webp)(?:$|\?)/i.test(link.href)
    );
    if (!previewLink?.href) continue;

    const thumbUrl = previewLink.href;
    const largeUrl = deriveLargeImageUrl(thumbUrl);
    const center = (meta.center || 'NASA').trim();
    const creditRaw = (meta.secondary_creator || meta.photographer || '').trim();
    const credit = creditRaw
      ? creditRaw.toLowerCase().includes('nasa') ||
        creditRaw.toLowerCase().includes('esa') ||
        creditRaw.toLowerCase().includes('stsci') ||
        creditRaw.toLowerCase().includes('jpl')
        ? creditRaw
        : `${creditRaw} / NASA ${center}`
      : `NASA / ${center}`;

    const dateCreated =
      typeof meta.date_created === 'string' ? meta.date_created.slice(0, 10) : '';

    seenIds.add(nasaId);
    results.push({
      nasaId,
      title: (meta.title || nasaId).trim().slice(0, 180),
      thumbUrl,
      largeUrl,
      center,
      credit: credit.slice(0, 160),
      dateCreated,
      sourcePageUrl: `https://images.nasa.gov/details/${encodeURIComponent(nasaId)}`,
    });
  }

  return results;
}

const searchFallbackCache = new TtlMapCache<{
  query: string;
  results: NasaSpaceImageSearchResult[];
  fetchedAt: string;
}>(SPACE_SEARCH_MAX_ENTRIES);

export function clearSpaceImageSearchFallbackCacheForTests(): void {
  searchFallbackCache.clear();
}

/**
 * Runtime-neutral GET /api/space-image?src=<url> handler.
 *
 * - Strictly validates allowlisted HTTPS host + path rules (including every redirect hop).
 * - Streams image bytes straight through without loading into memory.
 * - Enforces the 12 MB cap via Content-Length + a byte-counting TransformStream.
 * - Caches for 7 days via Cloudflare Cache API (caches.default) when available.
 */
export async function handleSpaceImage(
  request: Request,
  env: HandlerEnv = {}
): Promise<Response> {
  if (!checkProxyRateLimit(request, env)) {
    return jsonResponse({ error: 'Too many image requests. Please wait a moment.' }, 429);
  }

  const reqUrl = new URL(request.url);
  const validation = validateSpaceImageUrl(reqUrl.searchParams.get('src'));
  if (!validation.ok) {
    return jsonResponse({ error: validation.error }, validation.status);
  }

  const maxBytes = env.maxSpaceImageBytes ?? SPACE_IMAGE_MAX_BYTES;
  const edgeCache = getEdgeCache(env);
  const cacheKeyUrl = new URL(request.url);
  cacheKeyUrl.pathname = '/api/space-image';
  cacheKeyUrl.search = `?src=${encodeURIComponent(validation.normalizedUrl)}`;
  const cacheKeyReq = new Request(cacheKeyUrl.toString(), { method: 'GET' });

  if (edgeCache) {
    const cached = await edgeCache.match(cacheKeyReq);
    if (cached) {
      return cached;
    }
  }

  const fetchFn = env.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);

  try {
    let currentUrl = validation.normalizedUrl;
    let upstreamRes: Response | null = null;

    for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop++) {
      const candidate = await fetchFn(currentUrl, {
        headers: {
          Accept: 'image/webp,image/png,image/jpeg,*/*;q=0.5',
          'User-Agent': ORRERY_USER_AGENT,
        },
        redirect: 'manual',
        signal: controller.signal,
      });

      if (candidate.status >= 300 && candidate.status < 400) {
        const loc = candidate.headers.get('location');
        if (!loc || hop === MAX_REDIRECT_HOPS) {
          return jsonResponse({ error: 'Too many redirects from upstream image host.' }, 502);
        }
        const resolved = new URL(loc, currentUrl).toString();
        const hopCheck = validateSpaceImageUrl(resolved);
        if (!hopCheck.ok) {
          return jsonResponse({ error: 'Blocked redirect to non-allowlisted host.' }, 403);
        }
        currentUrl = hopCheck.normalizedUrl;
        continue;
      }

      upstreamRes = candidate;
      break;
    }

    if (!upstreamRes || !upstreamRes.ok) {
      return jsonResponse(
        { error: 'Unable to fetch image from upstream host.' },
        upstreamRes?.status === 404 ? 404 : 502
      );
    }

    const contentType = normalizeImageContentType(upstreamRes.headers.get('content-type'));
    if (!contentType) {
      return jsonResponse(
        { error: 'Unsupported upstream image format (only jpg, png, webp allowed).' },
        415
      );
    }

    const contentLen = Number(upstreamRes.headers.get('content-length'));
    if (Number.isFinite(contentLen) && contentLen > maxBytes) {
      return jsonResponse({ error: 'Upstream image exceeds maximum 12 MB limit.' }, 413);
    }

    const headers = new Headers({
      'Content-Type': contentType,
      'Cache-Control': SPACE_IMAGE_CACHE_CONTROL,
      'X-Content-Type-Options': 'nosniff',
    });
    if (Number.isFinite(contentLen) && contentLen > 0) {
      headers.set('Content-Length', String(contentLen));
    }

    // Stream directly through a byte-counting TransformStream so the worker
    // never buffers the whole image in memory and aborts past 12 MB.
    const limitedBody = upstreamRes.body
      ? upstreamRes.body.pipeThrough(createByteLimitTransformStream(maxBytes))
      : null;

    const response = new Response(limitedBody, {
      status: 200,
      headers,
    });

    if (edgeCache && limitedBody) {
      putInEdgeCache(edgeCache, cacheKeyReq, response.clone(), env);
    }

    return response;
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === 'AbortError';
    return jsonResponse(
      {
        error: isTimeout
          ? 'Upstream space image request timed out.'
          : 'Unable to proxy space image right now.',
      },
      isTimeout ? 504 : 502
    );
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Runtime-neutral GET /api/space-images/search?q=<query> handler.
 * Queries NASA Image & Video Library (no API key needed), returns top 6 results,
 * and caches for 24 h via Cloudflare Cache API (or in-memory TTL fallback on Node).
 */
export async function handleSpaceImageSearch(
  request: Request,
  env: HandlerEnv = {}
): Promise<Response> {
  if (!checkProxyRateLimit(request, env)) {
    return jsonResponse({ error: 'Too many image search requests. Please wait a moment.' }, 429);
  }

  const reqUrl = new URL(request.url);
  const query = sanitizeSpaceImageSearchQuery(reqUrl.searchParams.get('q'));
  if (query.length < 2) {
    return jsonResponse({ error: 'Enter at least 2 characters to search NASA images.' }, 400);
  }

  const normalizedKey = query.toLowerCase();
  const edgeCache = getEdgeCache(env);
  const cacheKeyUrl = new URL(request.url);
  cacheKeyUrl.pathname = '/api/space-images/search';
  cacheKeyUrl.search = `?q=${encodeURIComponent(normalizedKey)}`;
  const cacheKeyReq = new Request(cacheKeyUrl.toString(), { method: 'GET' });

  if (edgeCache) {
    const cached = await edgeCache.match(cacheKeyReq);
    if (cached) {
      return cached;
    }
  } else {
    const hit = searchFallbackCache.get(normalizedKey);
    if (hit) {
      return jsonResponse({ ...hit, cached: true }, 200, {
        'Cache-Control': `public, max-age=${SPACE_SEARCH_CACHE_TTL_SEC}`,
      });
    }
  }

  const fetchFn = env.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9_000);

  try {
    const upstream = new URL('https://images-api.nasa.gov/search');
    upstream.searchParams.set('q', query);
    upstream.searchParams.set('media_type', 'image');
    upstream.searchParams.set('page_size', '12');

    const upstreamRes = await fetchFn(upstream.toString(), {
      headers: {
        Accept: 'application/json',
        'User-Agent': ORRERY_USER_AGENT,
      },
      redirect: 'error',
      signal: controller.signal,
    });

    if (!upstreamRes.ok) {
      return jsonResponse(
        { error: 'NASA Image Library is temporarily unavailable.' },
        502
      );
    }

    const json = (await upstreamRes.json()) as unknown;
    const results = parseNasaImageSearchResponse(json, SPACE_SEARCH_RESULT_LIMIT);
    const payload = {
      query,
      results,
      fetchedAt: new Date().toISOString(),
    };

    const response = jsonResponse(payload, 200, {
      'Cache-Control': `public, max-age=${SPACE_SEARCH_CACHE_TTL_SEC}`,
    });

    if (edgeCache) {
      putInEdgeCache(edgeCache, cacheKeyReq, response.clone(), env);
    } else {
      searchFallbackCache.set(normalizedKey, payload, SPACE_SEARCH_CACHE_TTL_MS);
    }

    return response;
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === 'AbortError';
    return jsonResponse(
      {
        error: isTimeout
          ? 'NASA Image Library search timed out.'
          : 'Unable to reach NASA Image Library right now.',
      },
      isTimeout ? 504 : 502
    );
  } finally {
    clearTimeout(timer);
  }
}
