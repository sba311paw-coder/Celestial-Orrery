import {
  buildSafeSimbadAdql,
  parseSimbadTapJson,
  sanitizeCatalogLookupQuery,
} from '../../data/liveAstronomy';
import {
  checkProxyRateLimit,
  fetchAllowlistedJson,
  getEdgeCache,
  jsonResponse,
  LOOKUP_CACHE_TTL_SEC,
  putInEdgeCache,
  TtlMapCache,
} from './common';
import type { HandlerEnv } from './types';

export const SIMBAD_ALLOWED_HOSTS = new Set<string>(['simbad.cds.unistra.fr']);
type SimbadResult = NonNullable<ReturnType<typeof parseSimbadTapJson>>;

const simbadFallbackCache = new TtlMapCache<SimbadResult>(200);

export function clearCatalogCacheForTests(): void {
  simbadFallbackCache.clear();
}

/**
 * Runtime-neutral GET /api/catalog/lookup?q=<id> handler.
 * Queries CDS SIMBAD TAP service with ADQL injection defense and 15-minute caching.
 */
export async function handleCatalogLookup(
  request: Request,
  env: HandlerEnv = {}
): Promise<Response> {
  if (!checkProxyRateLimit(request, env)) {
    return jsonResponse(
      { error: 'Too many catalog lookup requests. Please wait a moment.' },
      429
    );
  }

  const reqUrl = new URL(request.url);
  const query = sanitizeCatalogLookupQuery(reqUrl.searchParams.get('q'));
  if (!query) {
    return jsonResponse(
      {
        error:
          'Enter a valid astronomical catalog ID (e.g. M87, NGC 1275, 3C 273, Betelgeuse).',
      },
      400
    );
  }

  const adql = buildSafeSimbadAdql(query);
  if (!adql) {
    return jsonResponse({ error: 'Invalid astronomical identifier.' }, 400);
  }

  const normalizedKey = query.toLowerCase();
  const edgeCache = getEdgeCache(env);
  const cacheKeyUrl = new URL(request.url);
  cacheKeyUrl.pathname = '/api/catalog/lookup';
  cacheKeyUrl.search = `?q=${encodeURIComponent(normalizedKey)}`;
  const cacheKeyReq = new Request(cacheKeyUrl.toString(), { method: 'GET' });

  if (edgeCache) {
    const cachedRes = await edgeCache.match(cacheKeyReq);
    if (cachedRes) {
      const cached = (await cachedRes.json().catch(() => null)) as SimbadResult | null;
      if (cached) {
        return jsonResponse({ found: true, result: { ...cached, cached: true } }, 200, {
          'Cache-Control': `public, max-age=${LOOKUP_CACHE_TTL_SEC}`,
        });
      }
    }
  } else {
    const cached = simbadFallbackCache.get(normalizedKey);
    if (cached) {
      return jsonResponse({ found: true, result: { ...cached, cached: true } }, 200, {
        'Cache-Control': `public, max-age=${LOOKUP_CACHE_TTL_SEC}`,
      });
    }
  }

  try {
    const upstream = new URL('https://simbad.cds.unistra.fr/simbad/sim-tap/sync');
    const formBody = new URLSearchParams({
      request: 'doQuery',
      lang: 'adql',
      format: 'json',
      query: adql,
    });

    const { status, json } = await fetchAllowlistedJson(upstream, SIMBAD_ALLOWED_HOSTS, {
      method: 'POST',
      body: formBody.toString(),
      contentType: 'application/x-www-form-urlencoded',
      fetchImpl: env.fetchImpl,
    });

    if (status < 200 || status >= 300 || !json) {
      return jsonResponse(
        { error: 'CDS SIMBAD database returned an error. Please try again.' },
        502
      );
    }

    const result = parseSimbadTapJson(json, query);
    if (!result) {
      return jsonResponse(
        {
          found: false,
          error: `No object named "${query}" was found in CDS SIMBAD.`,
        },
        404
      );
    }

    if (edgeCache) {
      const toCache = jsonResponse(result, 200, {
        'Cache-Control': `public, max-age=${LOOKUP_CACHE_TTL_SEC}`,
      });
      putInEdgeCache(edgeCache, cacheKeyReq, toCache, env);
    } else {
      simbadFallbackCache.set(normalizedKey, result, LOOKUP_CACHE_TTL_SEC * 1000);
    }

    return jsonResponse({ found: true, result }, 200, {
      'Cache-Control': `public, max-age=${LOOKUP_CACHE_TTL_SEC}`,
    });
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === 'AbortError';
    return jsonResponse(
      {
        error: isTimeout
          ? 'CDS SIMBAD lookup timed out. Please retry.'
          : 'Unable to reach CDS SIMBAD right now.',
      },
      isTimeout ? 504 : 502
    );
  }
}
