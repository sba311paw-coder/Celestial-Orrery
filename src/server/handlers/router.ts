import { handleBriefing } from './briefing';
import { handleCatalogLookup } from './catalog';
import { jsonResponse } from './common';
import { applyApiCorsHeaders, handleApiCorsPreflight } from './cors';
import { handleExoplanetCount, handleExoplanetSearch } from './exoplanets';
import { handleHealth } from './health';
import { handleNasa3d } from './nasa3d';
import { handleSbdb } from './sbdb';
import { handleSpaceImage, handleSpaceImageSearch } from './spaceImages';
import type { HandlerEnv } from './types';

/**
 * Runtime-neutral dispatcher for all /api/* routes with CORS handling.
 * Shared identically by Cloudflare Pages Functions (`functions/api/[[path]].ts`)
 * and Express (`server.ts`).
 */
export async function routeApiRequest(
  request: Request,
  env: HandlerEnv = {}
): Promise<Response> {
  const preflight = handleApiCorsPreflight(request, env);
  if (preflight) {
    return preflight;
  }

  const url = new URL(request.url);
  const { pathname } = url;
  const method = request.method.toUpperCase();

  let response: Response;

  if (pathname === '/api/health' && method === 'GET') {
    response = await handleHealth(request, env);
  } else if (pathname === '/api/astronomy/briefing' && method === 'POST') {
    response = await handleBriefing(request, env);
  } else if (pathname === '/api/sbdb' && method === 'GET') {
    response = await handleSbdb(request, env);
  } else if (pathname === '/api/exoplanets/count' && method === 'GET') {
    response = await handleExoplanetCount(request, env);
  } else if (pathname === '/api/exoplanets/search' && method === 'GET') {
    response = await handleExoplanetSearch(request, env);
  } else if (pathname === '/api/catalog/lookup' && method === 'GET') {
    response = await handleCatalogLookup(request, env);
  } else if (pathname.startsWith('/api/nasa-3d/') && method === 'GET') {
    response = await handleNasa3d(request, env);
  } else if (pathname === '/api/space-image' && method === 'GET') {
    response = await handleSpaceImage(request, env);
  } else if (pathname === '/api/space-images/search' && method === 'GET') {
    response = await handleSpaceImageSearch(request, env);
  } else {
    response = jsonResponse({ error: 'API route not found.' }, 404);
  }

  return applyApiCorsHeaders(response, request, env);
}
