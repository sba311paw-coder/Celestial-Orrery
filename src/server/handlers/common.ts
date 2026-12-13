import type { EdgeCacheLike, HandlerEnv } from './types';

export const UPSTREAM_TIMEOUT_MS = 9000;
export const MAX_UPSTREAM_JSON_BYTES = 512 * 1024;
export const LOOKUP_CACHE_TTL_SEC = 15 * 60; // 15 minutes
export const COUNT_CACHE_TTL_SEC = 60 * 60; // 1 hour
export const COUNT_FALLBACK_CACHE_TTL_SEC = 5 * 60; // 5 minutes
export const MAX_UPSTREAM_REDIRECTS = 2;
export const RATE_LIMIT_WINDOW_MS = 60 * 1000;
export const RATE_LIMIT_MAX_REQ = 45;
export const ORRERY_USER_AGENT = 'Celestial-Orrery/1.0 (+https://celestial-orrery.local)';

const textEncoder = new TextEncoder();

export function jsonResponse(
  data: unknown,
  status = 200,
  extraHeaders?: Record<string, string>
): Response {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    ...(extraHeaders ?? {}),
  });
  return new Response(JSON.stringify(data), { status, headers });
}

/**
 * Resolves the Cloudflare Cache API (caches.default) or an injected test/runtime cache.
 * Returns null in environments without a Web Cache API (such as plain Node.js).
 */
export function getEdgeCache(env: HandlerEnv): EdgeCacheLike | null {
  if (env.cache !== undefined) {
    return env.cache;
  }
  const maybeGlobal = globalThis as unknown as {
    caches?: { default?: EdgeCacheLike };
  };
  return maybeGlobal.caches?.default ?? null;
}

/**
 * Stores a cloned Response into the edge Cache API, using waitUntil when available
 * so Cloudflare Workers finish writing the cache entry without blocking the response.
 */
export function putInEdgeCache(
  cache: EdgeCacheLike,
  cacheKey: Request,
  response: Response,
  env: HandlerEnv
): void {
  const writePromise = cache.put(cacheKey, response).catch(() => {
    // Non-fatal: cache write errors must never fail the client response
  });
  if (env.waitUntil) {
    env.waitUntil(writePromise);
  }
}

/**
 * Creates a standard Web TransformStream that passes chunks through while
 * counting cumulative bytes. As soon as total bytes exceed maxBytes, the stream
 * errors and terminates without buffering the entire payload in memory.
 */
export function createByteLimitTransformStream(
  maxBytes: number
): TransformStream<Uint8Array, Uint8Array> {
  let receivedBytes = 0;
  return new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      receivedBytes += chunk.byteLength;
      if (receivedBytes > maxBytes) {
        controller.error(
          new Error(`Upstream stream exceeded maximum allowed size of ${maxBytes} bytes.`)
        );
        return;
      }
      controller.enqueue(chunk);
    },
  });
}

/**
 * Isolate-local fixed-window rate limiter (45 requests / 60 s per client IP).
 * Uses only standard JS Map + Date.now() — works identically in Node.js and Cloudflare Workers.
 */
const ipRateWindows = new Map<string, { windowStartMs: number; count: number }>();

export function checkProxyRateLimit(request: Request, env?: HandlerEnv): boolean {
  if (env?.checkRateLimit) {
    return env.checkRateLimit(request);
  }
  const rawIp =
    request.headers.get('cf-connecting-ip')?.trim() ||
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'unknown';
  const now = Date.now();
  const entry = ipRateWindows.get(rawIp);
  if (!entry || now - entry.windowStartMs > RATE_LIMIT_WINDOW_MS) {
    if (ipRateWindows.size > 500) {
      const oldestKey = ipRateWindows.keys().next().value;
      if (oldestKey !== undefined) ipRateWindows.delete(oldestKey);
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

export function resetRateLimitWindowsForTests(): void {
  ipRateWindows.clear();
}

/**
 * Small bounded TTL Map used as a fallback cache in Node.js / Express when
 * Web Cache API (caches.default) is not present.
 */
export class TtlMapCache<T> {
  private readonly store = new Map<string, { expiresAt: number; value: T }>();
  private readonly maxEntries: number;

  constructor(maxEntries = 200) {
    this.maxEntries = Math.max(1, maxEntries);
  }

  public get(key: string): T | null {
    const hit = this.store.get(key);
    if (!hit) return null;
    if (hit.expiresAt <= Date.now()) {
      this.store.delete(key);
      return null;
    }
    return hit.value;
  }

  public set(key: string, value: T, ttlMs: number): void {
    if (this.store.size >= this.maxEntries && !this.store.has(key)) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) this.store.delete(oldestKey);
    }
    this.store.set(key, { expiresAt: Date.now() + ttlMs, value });
  }

  public clear(): void {
    this.store.clear();
  }
}

export type UpstreamFetchErrorCode =
  | 'host-blocked'
  | 'redirect-blocked'
  | 'too-many-redirects'
  | 'redirect-missing-location'
  | 'timeout'
  | 'payload-too-large'
  | 'network';

export class UpstreamFetchError extends Error {
  public readonly code: UpstreamFetchErrorCode;

  constructor(code: UpstreamFetchErrorCode, message: string) {
    super(message);
    this.name = code === 'timeout' ? 'AbortError' : 'UpstreamFetchError';
    this.code = code;
  }
}

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

function assertAllowlistedHttpsUrl(
  target: URL,
  allowedHosts: ReadonlySet<string>,
  isRedirect: boolean
): void {
  if (target.protocol !== 'https:' || !allowedHosts.has(target.hostname.toLowerCase())) {
    throw new UpstreamFetchError(
      isRedirect ? 'redirect-blocked' : 'host-blocked',
      isRedirect
        ? 'Blocked redirect to non-allowlisted upstream host.'
        : 'Blocked non-allowlisted upstream host.'
    );
  }
  if (target.username || target.password || target.port) {
    throw new UpstreamFetchError(
      isRedirect ? 'redirect-blocked' : 'host-blocked',
      'Credentials and custom ports are not allowed.'
    );
  }
}

/**
 * Fetches JSON from an allowlisted HTTPS host with a 9 s timeout,
 * redirect='manual' (following at most maxRedirects=2 redirects only to
 * allowlisted HTTPS hosts), and strict 512 KB payload cap using only Web APIs.
 */
export async function fetchAllowlistedJson(
  url: URL,
  allowedHosts: ReadonlySet<string>,
  options?: {
    method?: 'GET' | 'POST';
    body?: string;
    contentType?: string;
    fetchImpl?: typeof fetch;
    maxBytes?: number;
    maxRedirects?: number;
  }
): Promise<{ status: number; json: unknown }> {
  assertAllowlistedHttpsUrl(url, allowedHosts, false);

  const fetchFn = options?.fetchImpl ?? fetch;
  const maxBytes = options?.maxBytes ?? MAX_UPSTREAM_JSON_BYTES;
  const maxRedirects = options?.maxRedirects ?? MAX_UPSTREAM_REDIRECTS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

  let currentUrl = new URL(url.toString());
  let currentMethod: 'GET' | 'POST' = options?.method ?? 'GET';
  let currentBody = options?.body;
  let currentContentType = options?.contentType;

  try {
    let res: Response;
    for (let hop = 0; ; hop += 1) {
      res = await fetchFn(currentUrl.toString(), {
        method: currentMethod,
        headers: {
          Accept: 'application/json',
          'User-Agent': ORRERY_USER_AGENT,
          ...(currentContentType ? { 'Content-Type': currentContentType } : {}),
        },
        body: currentBody,
        redirect: 'manual',
        signal: controller.signal,
      });

      if (!REDIRECT_STATUSES.has(res.status)) {
        break;
      }

      res.body?.cancel?.().catch(() => {
        // Ignore body cancel errors on redirect responses
      });

      const location = res.headers.get('location');
      if (!location) {
        throw new UpstreamFetchError(
          'redirect-missing-location',
          'Upstream redirect response is missing a Location header.'
        );
      }
      if (hop >= maxRedirects) {
        throw new UpstreamFetchError(
          'too-many-redirects',
          `Upstream exceeded maximum allowed redirects (${maxRedirects}).`
        );
      }

      let nextUrl: URL;
      try {
        nextUrl = new URL(location, currentUrl);
      } catch {
        throw new UpstreamFetchError('redirect-blocked', 'Invalid upstream redirect URL.');
      }
      assertAllowlistedHttpsUrl(nextUrl, allowedHosts, true);

      if (
        res.status === 303 ||
        ((res.status === 301 || res.status === 302) && currentMethod === 'POST')
      ) {
        currentMethod = 'GET';
        currentBody = undefined;
        currentContentType = undefined;
      }
      currentUrl = nextUrl;
    }

    const contentLen = Number(res.headers.get('content-length'));
    if (Number.isFinite(contentLen) && contentLen > maxBytes) {
      throw new UpstreamFetchError(
        'payload-too-large',
        'Upstream response exceeded maximum safe payload size.'
      );
    }

    const rawText = await res.text();
    if (textEncoder.encode(rawText).byteLength > maxBytes) {
      throw new UpstreamFetchError(
        'payload-too-large',
        'Upstream response exceeded maximum safe payload size.'
      );
    }

    let parsed: unknown = null;
    try {
      parsed = rawText ? JSON.parse(rawText) : null;
    } catch {
      parsed = null;
    }
    return { status: res.status, json: parsed };
  } catch (err) {
    if (err instanceof UpstreamFetchError) {
      throw err;
    }
    if (controller.signal.aborted || (err instanceof Error && err.name === 'AbortError')) {
      throw new UpstreamFetchError('timeout', 'Upstream request timed out.');
    }
    throw new UpstreamFetchError(
      'network',
      err instanceof Error ? err.message : 'Upstream network request failed.'
    );
  } finally {
    clearTimeout(timer);
  }
}
