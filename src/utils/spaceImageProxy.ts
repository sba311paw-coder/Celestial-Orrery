import type { Express, Request, Response } from 'express';
import {
  ALLOWED_SPACE_IMAGE_MIME_TYPES,
  GITHUB_NASA_3D_PREFIX,
  handleSpaceImage,
  handleSpaceImageSearch,
  type InvalidSpaceImageUrl,
  LruByteCache,
  type NasaSpaceImageSearchResult,
  normalizeImageContentType,
  parseNasaImageSearchResponse,
  sanitizeSpaceImageSearchQuery,
  SPACE_IMAGE_ALLOWED_HOSTS,
  SPACE_IMAGE_CACHE_CONTROL,
  SPACE_IMAGE_CACHE_MAX_BYTES,
  SPACE_IMAGE_MAX_BYTES,
  SPACE_SEARCH_CACHE_TTL_MS,
  SPACE_SEARCH_MAX_ENTRIES,
  SPACE_SEARCH_RESULT_LIMIT,
  type ValidatedSpaceImageUrl,
  validateSpaceImageUrl,
} from '../server/handlers/spaceImages';
import type { EdgeCacheLike } from '../server/handlers/types';

export {
  ALLOWED_SPACE_IMAGE_MIME_TYPES,
  GITHUB_NASA_3D_PREFIX,
  type InvalidSpaceImageUrl,
  LruByteCache,
  type NasaSpaceImageSearchResult,
  normalizeImageContentType,
  parseNasaImageSearchResponse,
  sanitizeSpaceImageSearchQuery,
  SPACE_IMAGE_ALLOWED_HOSTS,
  SPACE_IMAGE_CACHE_CONTROL,
  SPACE_IMAGE_CACHE_MAX_BYTES,
  SPACE_IMAGE_MAX_BYTES,
  SPACE_SEARCH_CACHE_TTL_MS,
  SPACE_SEARCH_MAX_ENTRIES,
  SPACE_SEARCH_RESULT_LIMIT,
  type ValidatedSpaceImageUrl,
  validateSpaceImageUrl,
};

export interface CachedSpaceImageEntry {
  buffer: Buffer;
  contentType: string;
  bytes: number;
  headers: Array<[string, string]>;
  expiresAt?: number;
}

export interface SpaceImageRouteOptions {
  fetchImpl?: typeof fetch;
  maxImageBytes?: number;
  maxCacheBytes?: number;
  searchCacheTtlMs?: number;
  checkRateLimit?: (req: Request) => boolean;
}

/**
 * Creates a Node.js in-memory EdgeCacheLike adapter backed by LruByteCache
 * so Express shares the exact same streaming handlers as Cloudflare Pages Functions
 * while keeping repeat image & search hits cached in memory.
 */
export function createNodeLruEdgeCache(
  maxCacheBytes: number = SPACE_IMAGE_CACHE_MAX_BYTES,
  maxEntryBytes: number = SPACE_IMAGE_MAX_BYTES
): {
  cache: EdgeCacheLike;
  lru: LruByteCache<CachedSpaceImageEntry>;
} {
  const lru = new LruByteCache<CachedSpaceImageEntry>(maxCacheBytes);

  const cache: EdgeCacheLike = {
    async match(request: globalThis.Request | string): Promise<globalThis.Response | undefined> {
      const key = typeof request === 'string' ? request : request.url;
      const hit = lru.get(key);
      if (!hit) return undefined;
      if (hit.expiresAt !== undefined && hit.expiresAt <= Date.now()) {
        return undefined;
      }
      return new globalThis.Response(new Uint8Array(hit.buffer), {
        status: 200,
        headers: new Headers(hit.headers),
      });
    },
    async put(request: globalThis.Request | string, response: globalThis.Response): Promise<void> {
      const key = typeof request === 'string' ? request : request.url;
      try {
        const arrBuf = await response.arrayBuffer();
        if (arrBuf.byteLength === 0 || arrBuf.byteLength > maxEntryBytes) {
          return;
        }
        const buffer = Buffer.from(arrBuf);
        const headers: Array<[string, string]> = [];
        let maxAgeSec = 0;
        response.headers.forEach((value, name) => {
          headers.push([name, value]);
          if (name.toLowerCase() === 'cache-control') {
            const match = /max-age=(\d+)/i.exec(value);
            if (match) maxAgeSec = Number(match[1]);
          }
        });
        lru.set(key, {
          buffer,
          contentType: response.headers.get('content-type') || 'application/octet-stream',
          bytes: buffer.byteLength,
          headers,
          expiresAt: maxAgeSec > 0 ? Date.now() + maxAgeSec * 1000 : undefined,
        });
      } catch {
        // Ignore oversized/aborted streams cleanly
      }
    },
  };

  return { cache, lru };
}

function buildWebRequest(req: Request): globalThis.Request {
  const host = req.get('host') || 'localhost';
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) {
    if (typeof v === 'string') headers.set(k, v);
    else if (Array.isArray(v)) headers.set(k, v.join(', '));
  }
  return new globalThis.Request(`${req.protocol}://${host}${req.originalUrl}`, {
    method: req.method,
    headers,
  });
}

async function writeWebResponseToExpress(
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
      res.status(413).json({ error: 'Upstream image exceeds maximum allowed size.' });
    } else {
      res.destroy();
    }
  } finally {
    reader.releaseLock();
  }
}

/**
 * Express adapter for:
 *  - GET /api/space-image?src=<url>
 *  - GET /api/space-images/search?q=<query>
 */
export function registerSpaceImageRoutes(
  app: Express,
  options: SpaceImageRouteOptions = {}
): {
  imageCache: LruByteCache<CachedSpaceImageEntry>;
  clearCaches: () => void;
} {
  const maxImageBytes = options.maxImageBytes ?? SPACE_IMAGE_MAX_BYTES;
  const { cache, lru } = createNodeLruEdgeCache(
    options.maxCacheBytes ?? SPACE_IMAGE_CACHE_MAX_BYTES,
    maxImageBytes
  );

  app.get('/api/space-image', async (req: Request, res: Response) => {
    const pendingWrites: Promise<unknown>[] = [];
    const webReq = buildWebRequest(req);
    const webRes = await handleSpaceImage(webReq, {
      RUNTIME: 'node',
      fetchImpl: options.fetchImpl,
      cache,
      maxSpaceImageBytes: maxImageBytes,
      checkRateLimit: options.checkRateLimit ? () => options.checkRateLimit!(req) : undefined,
      waitUntil: (p) => {
        pendingWrites.push(p);
      },
    });
    await writeWebResponseToExpress(webRes, res);
    await Promise.allSettled(pendingWrites);
  });

  app.get('/api/space-images/search', async (req: Request, res: Response) => {
    const pendingWrites: Promise<unknown>[] = [];
    const webReq = buildWebRequest(req);
    const webRes = await handleSpaceImageSearch(webReq, {
      RUNTIME: 'node',
      fetchImpl: options.fetchImpl,
      cache,
      checkRateLimit: options.checkRateLimit ? () => options.checkRateLimit!(req) : undefined,
      waitUntil: (p) => {
        pendingWrites.push(p);
      },
    });
    await writeWebResponseToExpress(webRes, res);
    await Promise.allSettled(pendingWrites);
  });

  return {
    imageCache: lru,
    clearCaches: () => {
      lru.clear();
    },
  };
}
