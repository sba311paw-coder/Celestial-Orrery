import staticExoplanetCountJson from '../../../public/data/exoplanets/count.json';
import {
  buildSafeExoplanetAdql,
  type ExoplanetTapRow,
  groupExoplanetTapRows,
  sanitizeExoplanetQuery,
} from '../../data/liveAstronomy';
import {
  checkProxyRateLimit,
  COUNT_CACHE_TTL_SEC,
  COUNT_FALLBACK_CACHE_TTL_SEC,
  fetchAllowlistedJson,
  getEdgeCache,
  jsonResponse,
  LOOKUP_CACHE_TTL_SEC,
  MAX_UPSTREAM_REDIRECTS,
  putInEdgeCache,
  TtlMapCache,
  UpstreamFetchError,
} from './common';
import type { HandlerEnv } from './types';

export const EXOPLANET_ALLOWED_HOSTS = new Set<string>([
  'exoplanetarchive.ipac.caltech.edu',
]);
export const FALLBACK_CONFIRMED_EXOPLANETS = 6128;

export interface ExoplanetCountPayload {
  count: number;
  fetchedAt: string;
  live: boolean;
  reason?: string;
  staticUpdatedAt?: string;
}

export function resolveFallbackExoplanetCount(
  staticData: unknown = staticExoplanetCountJson
): { count: number; updatedAt?: string; source: 'static' | 'hardcoded' } {
  if (staticData && typeof staticData === 'object') {
    const record = staticData as Record<string, unknown>;
    const parsed = Number(record.count);
    if (Number.isFinite(parsed) && parsed > 5000) {
      return {
        count: Math.round(parsed),
        updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : undefined,
        source: 'static',
      };
    }
  }
  return {
    count: FALLBACK_CONFIRMED_EXOPLANETS,
    source: 'hardcoded',
  };
}

function classifyCountFailureReason(err: unknown): string {
  if (err instanceof UpstreamFetchError) {
    switch (err.code) {
      case 'timeout':
        return 'timeout';
      case 'redirect-blocked':
        return 'redirect-blocked';
      case 'too-many-redirects':
        return 'too-many-redirects';
      case 'redirect-missing-location':
        return 'redirect-invalid';
      case 'payload-too-large':
        return 'payload-too-large';
      case 'host-blocked':
        return 'host-blocked';
      default:
        return 'network-error';
    }
  }
  if (err instanceof Error && err.name === 'AbortError') {
    return 'timeout';
  }
  return 'network-error';
}

interface ExoplanetSearchPayload {
  query: string;
  systems: ReturnType<typeof groupExoplanetTapRows>;
  fetchedAt: string;
}

const exoplanetCountFallbackCache = new TtlMapCache<ExoplanetCountPayload>(4);
const exoplanetSearchFallbackCache = new TtlMapCache<ExoplanetSearchPayload>(200);

export function clearExoplanetCachesForTests(): void {
  exoplanetCountFallbackCache.clear();
  exoplanetSearchFallbackCache.clear();
}

/**
 * Runtime-neutral GET /api/exoplanets/count handler.
 * Live counts are cached 1 hour; fallback answers are cached 5 minutes
 * (in Cloudflare Cache API or Node in-memory fallback) and prefer the daily
 * public/data/exoplanets/count.json snapshot before the hard-coded 6128 baseline.
 */
export async function handleExoplanetCount(
  request: Request,
  env: HandlerEnv = {}
): Promise<Response> {
  if (!checkProxyRateLimit(request, env)) {
    return jsonResponse({ error: 'Rate limit reached.' }, 429);
  }

  const edgeCache = getEdgeCache(env);
  const cacheKeyUrl = new URL(request.url);
  cacheKeyUrl.pathname = '/api/exoplanets/count';
  cacheKeyUrl.search = '';
  const cacheKeyReq = new Request(cacheKeyUrl.toString(), { method: 'GET' });

  if (edgeCache) {
    const cachedRes = await edgeCache.match(cacheKeyReq);
    if (cachedRes) {
      const cached = (await cachedRes.json().catch(() => null)) as ExoplanetCountPayload | null;
      if (cached) {
        const ttlSec = cached.live ? COUNT_CACHE_TTL_SEC : COUNT_FALLBACK_CACHE_TTL_SEC;
        return jsonResponse({ ...cached, cached: true }, 200, {
          'Cache-Control': `public, max-age=${ttlSec}`,
        });
      }
    }
  } else {
    const cached = exoplanetCountFallbackCache.get('count');
    if (cached) {
      const ttlSec = cached.live ? COUNT_CACHE_TTL_SEC : COUNT_FALLBACK_CACHE_TTL_SEC;
      return jsonResponse({ ...cached, cached: true }, 200, {
        'Cache-Control': `public, max-age=${ttlSec}`,
      });
    }
  }

  const respondWithFallback = (reason: string): Response => {
    const fallback = resolveFallbackExoplanetCount();
    const payload: ExoplanetCountPayload = {
      count: fallback.count,
      fetchedAt: new Date().toISOString(),
      live: false,
      reason,
      ...(fallback.updatedAt ? { staticUpdatedAt: fallback.updatedAt } : {}),
    };
    const response = jsonResponse(payload, 200, {
      'Cache-Control': `public, max-age=${COUNT_FALLBACK_CACHE_TTL_SEC}`,
    });
    if (edgeCache) {
      putInEdgeCache(edgeCache, cacheKeyReq, response.clone(), env);
    } else {
      exoplanetCountFallbackCache.set('count', payload, COUNT_FALLBACK_CACHE_TTL_SEC * 1000);
    }
    return response;
  };

  try {
    const upstream = new URL('https://exoplanetarchive.ipac.caltech.edu/TAP/sync');
    upstream.searchParams.set('query', 'select count(*) as cnt from pscomppars');
    upstream.searchParams.set('format', 'json');

    const { status, json } = await fetchAllowlistedJson(upstream, EXOPLANET_ALLOWED_HOSTS, {
      fetchImpl: env.fetchImpl,
      maxRedirects: MAX_UPSTREAM_REDIRECTS,
    });

    if (status < 200 || status >= 300) {
      return respondWithFallback(`upstream-http-${status}`);
    }

    const rows = Array.isArray(json) ? (json as Array<{ cnt?: unknown }>) : [];
    const count = rows[0] ? Number(rows[0].cnt) : NaN;

    if (Number.isFinite(count) && count > 5000) {
      const payload: ExoplanetCountPayload = {
        count,
        fetchedAt: new Date().toISOString(),
        live: true,
      };
      const response = jsonResponse(payload, 200, {
        'Cache-Control': `public, max-age=${COUNT_CACHE_TTL_SEC}`,
      });
      if (edgeCache) {
        putInEdgeCache(edgeCache, cacheKeyReq, response.clone(), env);
      } else {
        exoplanetCountFallbackCache.set('count', payload, COUNT_CACHE_TTL_SEC * 1000);
      }
      return response;
    }

    return respondWithFallback('invalid-payload');
  } catch (err) {
    return respondWithFallback(classifyCountFailureReason(err));
  }
}

/**
 * Runtime-neutral GET /api/exoplanets/search?q=<star> handler.
 * Queries NASA Exoplanet Archive TAP with ADQL injection defense and 15-minute caching.
 */
export async function handleExoplanetSearch(
  request: Request,
  env: HandlerEnv = {}
): Promise<Response> {
  if (!checkProxyRateLimit(request, env)) {
    return jsonResponse(
      { error: 'Too many NASA Archive requests. Please wait a moment.' },
      429
    );
  }

  const reqUrl = new URL(request.url);
  const query = sanitizeExoplanetQuery(reqUrl.searchParams.get('q'));
  if (!query) {
    return jsonResponse(
      {
        error:
          'Enter at least 2 characters for a host star name (e.g. Proxima Cen, TOI-700, K2-18).',
      },
      400
    );
  }

  const adql = buildSafeExoplanetAdql(query);
  if (!adql) {
    return jsonResponse({ error: 'Invalid host star search query.' }, 400);
  }

  const normalizedKey = query.toLowerCase();
  const edgeCache = getEdgeCache(env);
  const cacheKeyUrl = new URL(request.url);
  cacheKeyUrl.pathname = '/api/exoplanets/search';
  cacheKeyUrl.search = `?q=${encodeURIComponent(normalizedKey)}`;
  const cacheKeyReq = new Request(cacheKeyUrl.toString(), { method: 'GET' });

  if (edgeCache) {
    const cachedRes = await edgeCache.match(cacheKeyReq);
    if (cachedRes) {
      const cached = (await cachedRes.json().catch(() => null)) as ExoplanetSearchPayload | null;
      if (cached) {
        return jsonResponse({ ...cached, cached: true }, 200, {
          'Cache-Control': `public, max-age=${LOOKUP_CACHE_TTL_SEC}`,
        });
      }
    }
  } else {
    const cached = exoplanetSearchFallbackCache.get(normalizedKey);
    if (cached) {
      return jsonResponse({ ...cached, cached: true }, 200, {
        'Cache-Control': `public, max-age=${LOOKUP_CACHE_TTL_SEC}`,
      });
    }
  }

  try {
    const upstream = new URL('https://exoplanetarchive.ipac.caltech.edu/TAP/sync');
    upstream.searchParams.set('query', adql);
    upstream.searchParams.set('format', 'json');

    const { status, json } = await fetchAllowlistedJson(upstream, EXOPLANET_ALLOWED_HOSTS, {
      fetchImpl: env.fetchImpl,
    });
    if (status < 200 || status >= 300 || !Array.isArray(json)) {
      return jsonResponse(
        {
          error:
            'NASA Exoplanet Archive returned an unexpected response. Please try again.',
        },
        502
      );
    }

    const systems = groupExoplanetTapRows(json as ExoplanetTapRow[]);
    const payload: ExoplanetSearchPayload = {
      query,
      systems,
      fetchedAt: new Date().toISOString(),
    };
    const response = jsonResponse(payload, 200, {
      'Cache-Control': `public, max-age=${LOOKUP_CACHE_TTL_SEC}`,
    });

    if (edgeCache) {
      putInEdgeCache(edgeCache, cacheKeyReq, response.clone(), env);
    } else {
      exoplanetSearchFallbackCache.set(normalizedKey, payload, LOOKUP_CACHE_TTL_SEC * 1000);
    }
    return response;
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === 'AbortError';
    return jsonResponse(
      {
        error: isTimeout
          ? 'NASA Exoplanet Archive TAP timed out. Please retry with a more specific star name.'
          : 'Unable to reach the NASA Exoplanet Archive right now.',
      },
      isTimeout ? 504 : 502
    );
  }
}
