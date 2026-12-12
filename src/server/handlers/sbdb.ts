import { parseSbdbPayload, sanitizeSbdbQuery } from '../../data/liveAstronomy';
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

export const SBDB_ALLOWED_HOSTS = new Set<string>(['ssd-api.jpl.nasa.gov']);
const sbdbFallbackCache = new TtlMapCache<unknown>(200);

export function clearSbdbCacheForTests(): void {
  sbdbFallbackCache.clear();
}

/**
 * Runtime-neutral GET /api/sbdb?q=<designation>&simDays=<num> handler.
 * Proxies NASA/JPL Small-Body Database with 15-minute caching.
 */
export async function handleSbdb(
  request: Request,
  env: HandlerEnv = {}
): Promise<Response> {
  if (!checkProxyRateLimit(request, env)) {
    return jsonResponse(
      { error: 'Too many JPL lookup requests. Please wait a moment.' },
      429
    );
  }

  const reqUrl = new URL(request.url);
  const query = sanitizeSbdbQuery(reqUrl.searchParams.get('q'));
  if (!query) {
    return jsonResponse(
      {
        error:
          'Enter a valid asteroid, comet, or interstellar designation (e.g. Apophis, 1P/Halley, 3I/ATLAS).',
      },
      400
    );
  }

  const rawSimDays = Number(reqUrl.searchParams.get('simDays'));
  const currentSimDays = Number.isFinite(rawSimDays)
    ? Math.max(-5e6, Math.min(5e6, rawSimDays))
    : 0;
  const normalizedKey = query.toLowerCase();
  const edgeCache = getEdgeCache(env);
  const cacheKeyUrl = new URL(request.url);
  cacheKeyUrl.pathname = '/api/sbdb';
  cacheKeyUrl.search = `?q=${encodeURIComponent(normalizedKey)}`;
  const cacheKeyReq = new Request(cacheKeyUrl.toString(), { method: 'GET' });

  // 1. Check edge Cache API (Cloudflare) or in-memory TTL fallback (Node)
  if (edgeCache) {
    const cachedRes = await edgeCache.match(cacheKeyReq);
    if (cachedRes) {
      const cachedRaw = await cachedRes.json().catch(() => null);
      if (cachedRaw !== null) {
        const outcome = parseSbdbPayload(cachedRaw, currentSimDays);
        if (outcome.kind === 'match') {
          return jsonResponse(
            { ...outcome, result: { ...outcome.result, cached: true } },
            200,
            { 'Cache-Control': `public, max-age=${LOOKUP_CACHE_TTL_SEC}` }
          );
        }
        return jsonResponse(outcome, 200, {
          'Cache-Control': `public, max-age=${LOOKUP_CACHE_TTL_SEC}`,
        });
      }
    }
  } else {
    const cachedRaw = sbdbFallbackCache.get(normalizedKey);
    if (cachedRaw !== null) {
      const outcome = parseSbdbPayload(cachedRaw, currentSimDays);
      if (outcome.kind === 'match') {
        return jsonResponse(
          { ...outcome, result: { ...outcome.result, cached: true } },
          200,
          { 'Cache-Control': `public, max-age=${LOOKUP_CACHE_TTL_SEC}` }
        );
      }
      return jsonResponse(outcome, 200, {
        'Cache-Control': `public, max-age=${LOOKUP_CACHE_TTL_SEC}`,
      });
    }
  }

  try {
    const upstream = new URL('https://ssd-api.jpl.nasa.gov/sbdb.api');
    upstream.searchParams.set('sstr', query);
    upstream.searchParams.set('phys-par', '1');

    const { status, json } = await fetchAllowlistedJson(upstream, SBDB_ALLOWED_HOSTS, {
      fetchImpl: env.fetchImpl,
    });

    if (status >= 500) {
      return jsonResponse(
        {
          error:
            'JPL Small-Body Database is temporarily unavailable. Please try again shortly.',
        },
        502
      );
    }
    if (status === 404 || !json) {
      return jsonResponse(
        {
          kind: 'not-found',
          message: `No small body matching "${query}" was found in the JPL Small-Body Database.`,
        },
        404
      );
    }

    const outcome = parseSbdbPayload(json, currentSimDays);
    if (outcome.kind === 'match' || outcome.kind === 'multiple') {
      if (edgeCache) {
        const toCache = jsonResponse(json, 200, {
          'Cache-Control': `public, max-age=${LOOKUP_CACHE_TTL_SEC}`,
        });
        putInEdgeCache(edgeCache, cacheKeyReq, toCache, env);
      } else {
        sbdbFallbackCache.set(normalizedKey, json, LOOKUP_CACHE_TTL_SEC * 1000);
      }
      return jsonResponse(outcome, 200, {
        'Cache-Control': `public, max-age=${LOOKUP_CACHE_TTL_SEC}`,
      });
    }

    return jsonResponse(outcome, 404);
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === 'AbortError';
    return jsonResponse(
      {
        error: isTimeout
          ? 'JPL Small-Body Database timed out. You can retry or use a built-in preset.'
          : 'Unable to reach JPL Small-Body Database right now. Built-in presets remain available.',
      },
      isTimeout ? 504 : 502
    );
  }
}
