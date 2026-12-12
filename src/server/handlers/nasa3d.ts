import {
  createByteLimitTransformStream,
  getEdgeCache,
  jsonResponse,
  ORRERY_USER_AGENT,
  putInEdgeCache,
} from './common';
import type { HandlerEnv } from './types';

export const ALLOWED_NASA_3D_TOP_DIRS = new Set<string>([
  '3D Models',
  '3D Printing',
  'Images and Textures',
]);

export const ALLOWED_NASA_3D_EXT_CONTENT_TYPES: Record<string, string> = {
  '.glb': 'model/gltf-binary',
  '.stl': 'model/stl',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

export const NASA_3D_MAX_BYTES = 45 * 1024 * 1024; // 45 MB
export const NASA_3D_CACHE_CONTROL = 'public, max-age=604800'; // 7 days for immutable NASA maps/models

function extractFileExtension(filename: string): string {
  const dotIdx = filename.lastIndexOf('.');
  if (dotIdx <= 0 || dotIdx === filename.length - 1) return '';
  return filename.slice(dotIdx).toLowerCase();
}

export interface ValidatedNasa3dPath {
  ok: true;
  decodedSegments: string[];
  normalizedRepoPath: string;
  upstreamUrl: string;
  contentType: string;
}

export interface InvalidNasa3dPath {
  ok: false;
  status: number;
  error: string;
}

export function validateNasa3dRelPath(rawRelPath: string): ValidatedNasa3dPath | InvalidNasa3dPath {
  let decodedSegments: string[];
  try {
    decodedSegments = rawRelPath
      .split('/')
      .filter((s) => s.length > 0)
      .map((s) => decodeURIComponent(s));
  } catch {
    return { ok: false, status: 400, error: 'Malformed NASA 3D resource path.' };
  }

  if (
    decodedSegments.length < 2 ||
    decodedSegments.length > 6 ||
    decodedSegments.some(
      (seg) =>
        seg === '.' ||
        seg === '..' ||
        seg.includes('..') ||
        seg.includes('/') ||
        seg.includes('\\') ||
        seg.includes('\0') ||
        /[\r\n]/.test(seg)
    )
  ) {
    return { ok: false, status: 400, error: 'Invalid NASA 3D resource path.' };
  }

  if (!ALLOWED_NASA_3D_TOP_DIRS.has(decodedSegments[0])) {
    return { ok: false, status: 403, error: 'NASA 3D resource folder is not allowlisted.' };
  }

  const ext = extractFileExtension(decodedSegments[decodedSegments.length - 1]);
  const contentType = ALLOWED_NASA_3D_EXT_CONTENT_TYPES[ext];
  if (!contentType) {
    return { ok: false, status: 403, error: 'Unsupported NASA 3D asset file extension.' };
  }

  const normalizedRepoPath = decodedSegments.join('/');
  const upstreamPath = decodedSegments.map((s) => encodeURIComponent(s)).join('/');
  const upstreamUrl = `https://raw.githubusercontent.com/nasa/NASA-3D-Resources/master/${upstreamPath}`;

  return {
    ok: true,
    decodedSegments,
    normalizedRepoPath,
    upstreamUrl,
    contentType,
  };
}

/**
 * Runtime-neutral GET /api/nasa-3d/* handler.
 * Streams NASA-3D-Resources binary assets straight through with a byte-counting
 * TransformStream cap and caches via Web Cache API (caches.default) on Cloudflare.
 */
export async function handleNasa3d(
  request: Request,
  env: HandlerEnv = {}
): Promise<Response> {
  const reqUrl = new URL(request.url);
  const prefix = '/api/nasa-3d/';
  if (!reqUrl.pathname.startsWith(prefix)) {
    return jsonResponse({ error: 'Invalid NASA 3D resource path.' }, 400);
  }

  const rawRelPath = reqUrl.pathname.slice(prefix.length);
  const validation = validateNasa3dRelPath(rawRelPath);
  if (!validation.ok) {
    return jsonResponse({ error: validation.error }, validation.status);
  }

  const maxBytes = env.maxNasa3dBytes ?? NASA_3D_MAX_BYTES;
  const edgeCache = getEdgeCache(env);
  const cacheKeyUrl = new URL(request.url);
  cacheKeyUrl.search = '';
  const cacheKeyReq = new Request(cacheKeyUrl.toString(), { method: 'GET' });

  if (edgeCache) {
    const cached = await edgeCache.match(cacheKeyReq);
    if (cached) {
      return cached;
    }
  }

  const fetchFn = env.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);

  try {
    const upstreamRes = await fetchFn(validation.upstreamUrl, {
      headers: {
        'User-Agent': ORRERY_USER_AGENT,
      },
      redirect: 'follow',
      signal: controller.signal,
    });

    if (!upstreamRes.ok) {
      return jsonResponse(
        { error: 'Unable to fetch NASA 3D resource from upstream.' },
        upstreamRes.status === 404 ? 404 : 502
      );
    }

    const contentLen = Number(upstreamRes.headers.get('content-length'));
    if (Number.isFinite(contentLen) && contentLen > maxBytes) {
      return jsonResponse({ error: 'NASA 3D asset exceeds maximum allowed size.' }, 413);
    }

    const headers = new Headers({
      'Content-Type': validation.contentType,
      'Cache-Control': NASA_3D_CACHE_CONTROL,
      'X-Content-Type-Options': 'nosniff',
    });
    if (Number.isFinite(contentLen) && contentLen > 0) {
      headers.set('Content-Length', String(contentLen));
    }

    const bodyStream = upstreamRes.body
      ? upstreamRes.body.pipeThrough(createByteLimitTransformStream(maxBytes))
      : null;

    const response = new Response(bodyStream, {
      status: 200,
      headers,
    });

    if (edgeCache && bodyStream) {
      putInEdgeCache(edgeCache, cacheKeyReq, response.clone(), env);
    }

    return response;
  } catch {
    return jsonResponse({ error: 'Unable to fetch NASA 3D resource from upstream.' }, 502);
  } finally {
    clearTimeout(timer);
  }
}
