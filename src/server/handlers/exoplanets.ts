import {
  buildSafeExoplanetAdql,
  type ExoplanetTapRow,
  groupExoplanetTapRows,
  sanitizeExoplanetQuery,
} from '../../data/liveAstronomy';
import {
  checkProxyRateLimit,
  COUNT_CACHE_TTL_SEC,
  fetchAllowlistedJson,
  getEdgeCache,
  jsonResponse,
  LOOKUP_CACHE_TTL_SEC,
  putInEdgeCache,
  TtlMapCache,
} from './common';
import type { HandlerEnv } from './types';

export const EXOPLANET_ALLOWED_HOSTS = new Set<string>([
  'exoplanetarchive.ipac.caltech.edu',
]);
export const FALLBACK_CONFIRMED_EXOPLANETS = 6128;

interface ExoplanetCountPayload {
  count: number;
  fetchedAt: string;
  live: boolean;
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
 * Cached 1 hour in Cache API (Cloudflare) or in-memory fallback (Node).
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
        return jsonResponse({ ...cached, cached: true }, 200, {
          'Cache-Control': `public, max-age=${COUNT_CACHE_TTL_SEC}`,
        });
      }
    }
  } else {
    const cached = exoplanetCountFallbackCache.get('count');
    if (cached) {
      return jsonResponse({ ...cached, cached: true }, 200, {
        'Cache-Control': `public, max-age=${COUNT_CACHE_TTL_SEC}`,
      });
    }
  }

  try {
    const upstream = new URL('https://exoplanetarchive.ipac.caltech.edu/TAP/sync');
    upstream.searchParams.set('query', 'select count(distinct pl_name) as cnt from pscomppars');
    upstream.searchParams.set('format', 'json');

    const { status, json } = await fetchAllowlistedJson(upstream, EXOPLANET_ALLOWED_HOSTS, {
      fetchImpl: env.fetchImpl,
    });
    const rows = Array.isArray(json) ? (json as Array<{ cnt?: unknown }>) : [];
    const count = rows[0] ? Number(rows[0].cnt) : NaN;

    if (status >= 200 && status < 300 && Number.isFinite(count) && count > 5000) {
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

    return jsonResponse(
      {
        count: FALLBACK_CONFIRMED_EXOPLANETS,
        fetchedAt: new Date().toISOString(),
        live: false,
      },
      200
    );
  } catch {
    return jsonResponse(
      {
        count: FALLBACK_CONFIRMED_EXOPLANETS,
        fetchedAt: new Date().toISOString(),
        live: false,
      },
      200
    );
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
