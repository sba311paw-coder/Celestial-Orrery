import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  COUNT_CACHE_TTL_SEC,
  COUNT_FALLBACK_CACHE_TTL_SEC,
  resetRateLimitWindowsForTests,
} from '../../server/handlers/common';
import {
  clearExoplanetCachesForTests,
  EXOPLANET_ALLOWED_HOSTS,
  FALLBACK_CONFIRMED_EXOPLANETS,
  handleExoplanetCount,
  resolveFallbackExoplanetCount,
} from '../../server/handlers/exoplanets';
import type { EdgeCacheLike } from '../../server/handlers/types';
import { parseExoplanetCountPayload } from '../../../scripts/build-exoplanet-count.mjs';

function createMockEdgeCache(): EdgeCacheLike {
  const entries = new Map<string, { status: number; headers: Array<[string, string]>; body: Uint8Array }>();
  return {
    async match(request: Request | string): Promise<Response | undefined> {
      const key = typeof request === 'string' ? request : request.url;
      const hit = entries.get(key);
      if (!hit) return undefined;
      return new Response(new Uint8Array(hit.body), {
        status: hit.status,
        headers: new Headers(hit.headers),
      });
    },
    async put(request: Request | string, response: Response): Promise<void> {
      const key = typeof request === 'string' ? request : request.url;
      const buf = new Uint8Array(await response.arrayBuffer());
      const headers: Array<[string, string]> = [];
      response.headers.forEach((v, k) => headers.push([k, v]));
      entries.set(key, { status: response.status, headers, body: buf });
    },
  };
}

describe('GET /api/exoplanets/count handler (mocked fetch)', () => {
  const staticCountPath = path.resolve(process.cwd(), 'public/data/exoplanets/count.json');
  const staticCountJson = JSON.parse(fs.readFileSync(staticCountPath, 'utf8')) as {
    count: number;
    updatedAt: string;
    source: string;
    table: string;
  };

  beforeEach(() => {
    resetRateLimitWindowsForTests();
    clearExoplanetCachesForTests();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('uses select count(*) as cnt from pscomppars with redirect: manual and caches live results for 1 hour', async () => {
    const mockFetch = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify([{ cnt: 6512 }]), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    );

    const res = await handleExoplanetCount(
      new Request('https://orrery.pages.dev/api/exoplanets/count'),
      { fetchImpl: mockFetch as typeof fetch, cache: null }
    );

    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe(`public, max-age=${COUNT_CACHE_TTL_SEC}`);
    const body = await res.json();
    expect(body).toMatchObject({ count: 6512, live: true });
    expect(body.reason).toBeUndefined();

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = mockFetch.mock.calls[0] as [string, RequestInit];
    const parsed = new URL(calledUrl);
    expect(parsed.hostname).toBe('exoplanetarchive.ipac.caltech.edu');
    expect(parsed.searchParams.get('query')).toBe('select count(*) as cnt from pscomppars');
    expect(parsed.searchParams.get('format')).toBe('json');
    expect(calledInit.redirect).toBe('manual');
    expect(Array.from(EXOPLANET_ALLOWED_HOSTS)).toEqual(['exoplanetarchive.ipac.caltech.edu']);
  });

  it('follows up to 2 redirects on allowlisted HTTPS hosts and succeeds', async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(null, {
          status: 302,
          headers: { location: '/TAP/sync?step=1&format=json' },
        })
      )
      .mockResolvedValueOnce(
        new Response(null, {
          status: 307,
          headers: {
            location: 'https://exoplanetarchive.ipac.caltech.edu/TAP/sync?step=2&format=json',
          },
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify([{ cnt: 6520 }]), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      );

    const res = await handleExoplanetCount(
      new Request('https://orrery.pages.dev/api/exoplanets/count'),
      { fetchImpl: mockFetch as typeof fetch, cache: null }
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ count: 6520, live: true });
    expect(mockFetch).toHaveBeenCalledTimes(3);
  });

  it('falls back with reason=redirect-blocked when redirected to a non-allowlisted host or http://', async () => {
    // Non-allowlisted host
    const evilFetch = vi.fn().mockResolvedValueOnce(
      new Response(null, {
        status: 302,
        headers: { location: 'https://evil.example.com/TAP/sync' },
      })
    );
    const res1 = await handleExoplanetCount(
      new Request('https://orrery.pages.dev/api/exoplanets/count'),
      { fetchImpl: evilFetch as typeof fetch, cache: null }
    );
    expect(res1.status).toBe(200);
    expect(res1.headers.get('cache-control')).toBe(`public, max-age=${COUNT_FALLBACK_CACHE_TTL_SEC}`);
    expect(await res1.json()).toMatchObject({
      count: staticCountJson.count,
      live: false,
      reason: 'redirect-blocked',
    });
    expect(evilFetch).toHaveBeenCalledTimes(1);

    // HTTP protocol downgrade on allowlisted host
    clearExoplanetCachesForTests();
    const downgradeFetch = vi.fn().mockResolvedValueOnce(
      new Response(null, {
        status: 301,
        headers: { location: 'http://exoplanetarchive.ipac.caltech.edu/TAP/sync' },
      })
    );
    const res2 = await handleExoplanetCount(
      new Request('https://orrery.pages.dev/api/exoplanets/count'),
      { fetchImpl: downgradeFetch as typeof fetch, cache: null }
    );
    expect(await res2.json()).toMatchObject({
      count: staticCountJson.count,
      live: false,
      reason: 'redirect-blocked',
    });
    expect(downgradeFetch).toHaveBeenCalledTimes(1);
  });

  it('falls back with reason=too-many-redirects when upstream redirects more than 2 times', async () => {
    const loopFetch = vi.fn().mockImplementation(async () =>
      new Response(null, {
        status: 302,
        headers: { location: 'https://exoplanetarchive.ipac.caltech.edu/TAP/sync?hop=next' },
      })
    );

    const res = await handleExoplanetCount(
      new Request('https://orrery.pages.dev/api/exoplanets/count'),
      { fetchImpl: loopFetch as typeof fetch, cache: null }
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      count: staticCountJson.count,
      live: false,
      reason: 'too-many-redirects',
    });
    // Initial request + 2 followed redirects = 3 calls, 3rd response is still 302 -> rejected
    expect(loopFetch).toHaveBeenCalledTimes(3);
  });

  it('falls back with reason=redirect-invalid when redirect lacks a Location header', async () => {
    const missingLocFetch = vi.fn().mockResolvedValueOnce(new Response(null, { status: 302 }));
    const res = await handleExoplanetCount(
      new Request('https://orrery.pages.dev/api/exoplanets/count'),
      { fetchImpl: missingLocFetch as typeof fetch, cache: null }
    );
    expect(await res.json()).toMatchObject({
      count: staticCountJson.count,
      live: false,
      reason: 'redirect-invalid',
    });
  });

  it('falls back with reason=upstream-http-<status> on non-2xx upstream status', async () => {
    const errFetch = vi.fn().mockResolvedValueOnce(
      new Response('Service Unavailable', { status: 503 })
    );
    const res = await handleExoplanetCount(
      new Request('https://orrery.pages.dev/api/exoplanets/count'),
      { fetchImpl: errFetch as typeof fetch, cache: null }
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      count: staticCountJson.count,
      live: false,
      reason: 'upstream-http-503',
    });
  });

  it('falls back with reason=invalid-payload on malformed JSON or implausible count', async () => {
    const badJsonFetch = vi.fn().mockResolvedValueOnce(
      new Response('<html>not json</html>', { status: 200 })
    );
    const res1 = await handleExoplanetCount(
      new Request('https://orrery.pages.dev/api/exoplanets/count'),
      { fetchImpl: badJsonFetch as typeof fetch, cache: null }
    );
    expect(await res1.json()).toMatchObject({
      count: staticCountJson.count,
      live: false,
      reason: 'invalid-payload',
    });

    clearExoplanetCachesForTests();
    const lowCountFetch = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify([{ cnt: 42 }]), { status: 200 })
    );
    const res2 = await handleExoplanetCount(
      new Request('https://orrery.pages.dev/api/exoplanets/count'),
      { fetchImpl: lowCountFetch as typeof fetch, cache: null }
    );
    expect(await res2.json()).toMatchObject({
      count: staticCountJson.count,
      live: false,
      reason: 'invalid-payload',
    });
  });

  it('falls back with reason=timeout on AbortError and reason=network-error on network rejection', async () => {
    const abortErr = new Error('The operation was aborted.');
    abortErr.name = 'AbortError';
    const timeoutFetch = vi.fn().mockRejectedValueOnce(abortErr);
    const res1 = await handleExoplanetCount(
      new Request('https://orrery.pages.dev/api/exoplanets/count'),
      { fetchImpl: timeoutFetch as typeof fetch, cache: null }
    );
    expect(await res1.json()).toMatchObject({
      count: staticCountJson.count,
      live: false,
      reason: 'timeout',
    });

    clearExoplanetCachesForTests();
    const netFetch = vi.fn().mockRejectedValueOnce(new TypeError('fetch failed'));
    const res2 = await handleExoplanetCount(
      new Request('https://orrery.pages.dev/api/exoplanets/count'),
      { fetchImpl: netFetch as typeof fetch, cache: null }
    );
    expect(await res2.json()).toMatchObject({
      count: staticCountJson.count,
      live: false,
      reason: 'network-error',
    });
  });

  it('falls back with reason=payload-too-large when upstream exceeds 512 KB cap', async () => {
    const hugeFetch = vi.fn().mockResolvedValueOnce(
      new Response('x', {
        status: 200,
        headers: { 'content-length': String(1024 * 1024) },
      })
    );
    const res = await handleExoplanetCount(
      new Request('https://orrery.pages.dev/api/exoplanets/count'),
      { fetchImpl: hugeFetch as typeof fetch, cache: null }
    );
    expect(await res.json()).toMatchObject({
      count: staticCountJson.count,
      live: false,
      reason: 'payload-too-large',
    });
  });

  it('caches fallback answers for 5 minutes in both in-memory cache and Cloudflare Cache API', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-13T08:00:00Z'));

    const mockFetch = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('temporary outage'))
      .mockResolvedValueOnce(
        new Response(JSON.stringify([{ cnt: 6530 }]), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      );

    // 1st call: upstream fails -> cached fallback (max-age=300)
    const r1 = await handleExoplanetCount(
      new Request('https://orrery.pages.dev/api/exoplanets/count'),
      { fetchImpl: mockFetch as typeof fetch, cache: null }
    );
    expect(r1.headers.get('cache-control')).toBe('public, max-age=300');
    expect(await r1.json()).toMatchObject({
      count: staticCountJson.count,
      live: false,
      reason: 'network-error',
    });

    // 4 minutes later: still served from fallback cache without calling upstream
    vi.advanceTimersByTime(4 * 60 * 1000);
    const r2 = await handleExoplanetCount(
      new Request('https://orrery.pages.dev/api/exoplanets/count'),
      { fetchImpl: mockFetch as typeof fetch, cache: null }
    );
    expect(r2.headers.get('cache-control')).toBe('public, max-age=300');
    expect(await r2.json()).toMatchObject({
      count: staticCountJson.count,
      live: false,
      reason: 'network-error',
      cached: true,
    });
    expect(mockFetch).toHaveBeenCalledTimes(1);

    // 2 minutes later (6 min total > 5 min TTL): retries upstream and recovers live count
    vi.advanceTimersByTime(2 * 60 * 1000);
    const r3 = await handleExoplanetCount(
      new Request('https://orrery.pages.dev/api/exoplanets/count'),
      { fetchImpl: mockFetch as typeof fetch, cache: null }
    );
    expect(r3.headers.get('cache-control')).toBe('public, max-age=3600');
    expect(await r3.json()).toMatchObject({ count: 6530, live: true });
    expect(mockFetch).toHaveBeenCalledTimes(2);

    // Verify Cloudflare Cache API path also caches fallback with max-age=300
    const edgeCache = createMockEdgeCache();
    const pending: Promise<unknown>[] = [];
    const edgeFetch = vi.fn().mockResolvedValueOnce(new Response('bad', { status: 502 }));
    const e1 = await handleExoplanetCount(
      new Request('https://orrery.pages.dev/api/exoplanets/count'),
      {
        fetchImpl: edgeFetch as typeof fetch,
        cache: edgeCache,
        waitUntil: (p) => pending.push(p),
      }
    );
    expect(e1.headers.get('cache-control')).toBe('public, max-age=300');
    await Promise.allSettled(pending);
    const e2 = await handleExoplanetCount(
      new Request('https://orrery.pages.dev/api/exoplanets/count'),
      { fetchImpl: edgeFetch as typeof fetch, cache: edgeCache }
    );
    expect(e2.headers.get('cache-control')).toBe('public, max-age=300');
    expect(await e2.json()).toMatchObject({
      count: staticCountJson.count,
      live: false,
      reason: 'upstream-http-502',
      cached: true,
    });
    expect(edgeFetch).toHaveBeenCalledTimes(1);
  });

  it('prefers public/data/exoplanets/count.json before hard-coded 6128 and validates static file', () => {
    expect(staticCountJson.count).toBeGreaterThan(5000);
    expect(staticCountJson.table).toBe('pscomppars');
    expect(parseExoplanetCountPayload([{ cnt: staticCountJson.count }])).toBe(
      staticCountJson.count
    );

    expect(resolveFallbackExoplanetCount(staticCountJson)).toEqual({
      count: staticCountJson.count,
      updatedAt: staticCountJson.updatedAt,
      source: 'static',
    });
    expect(resolveFallbackExoplanetCount(null)).toEqual({
      count: FALLBACK_CONFIRMED_EXOPLANETS,
      source: 'hardcoded',
    });
    expect(resolveFallbackExoplanetCount({ count: 100 })).toEqual({
      count: FALLBACK_CONFIRMED_EXOPLANETS,
      source: 'hardcoded',
    });
  });
});
