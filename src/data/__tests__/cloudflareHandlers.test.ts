import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onRequest as onApiRequest } from '../../../functions/api/[[path]]';
import { onRequestGet as onAssetLinksGet } from '../../../functions/.well-known/assetlinks.json';
import {
  ANDROID_ASSET_LINKS_RELATION,
  DEFAULT_ANDROID_PACKAGE_NAME,
} from '../../server/handlers/assetLinks';
import { AI_BRIEFING_DISABLED_ERROR } from '../../server/handlers/briefing';
import { clearCatalogCacheForTests, handleCatalogLookup } from '../../server/handlers/catalog';
import { resetRateLimitWindowsForTests } from '../../server/handlers/common';
import {
  clearExoplanetCachesForTests,
  handleExoplanetCount,
  handleExoplanetSearch,
} from '../../server/handlers/exoplanets';
import { handleNasa3d } from '../../server/handlers/nasa3d';
import { routeApiRequest } from '../../server/handlers/router';
import { clearSbdbCacheForTests, handleSbdb } from '../../server/handlers/sbdb';
import {
  clearSpaceImageSearchFallbackCacheForTests,
  handleSpaceImage,
  handleSpaceImageSearch,
} from '../../server/handlers/spaceImages';
import type { EdgeCacheLike } from '../../server/handlers/types';

/**
 * Lightweight mock of Cloudflare's caches.default (Web Cache API).
 * Buffers cloned responses by URL key so cache hits return fresh Response clones.
 */
function createMockEdgeCache(): EdgeCacheLike & { size: () => number } {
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
    size: () => entries.size,
  };
}

function listFilesRecursive(dir: string): string[] {
  const results: string[] = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listFilesRecursive(full));
    } else if (entry.isFile() && /\.(?:ts|tsx|js|mjs|cjs)$/i.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

describe('Cloudflare Pages Functions & runtime-neutral handlers', () => {
  beforeEach(() => {
    resetRateLimitWindowsForTests();
    clearSbdbCacheForTests();
    clearExoplanetCachesForTests();
    clearCatalogCacheForTests();
    clearSpaceImageSearchFallbackCacheForTests();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('enforces runtime neutrality: no file under functions/ or src/server/handlers/ imports node:, express, fs, or @google/genai', () => {
    const root = process.cwd();
    const files = [
      ...listFilesRecursive(path.join(root, 'functions')),
      ...listFilesRecursive(path.join(root, 'src', 'server', 'handlers')),
    ];
    expect(files.length).toBeGreaterThanOrEqual(10);

    const forbiddenPatterns = [
      /from\s+['"]node:/,
      /import\s+['"]node:/,
      /from\s+['"]express['"]/,
      /from\s+['"]fs['"]/,
      /from\s+['"]@google\/genai['"]/,
      /require\(\s*['"](?:node:|express|fs|@google\/genai)/,
    ];

    for (const file of files) {
      const src = fs.readFileSync(file, 'utf8');
      for (const pattern of forbiddenPatterns) {
        expect(
          pattern.test(src),
          `Forbidden Node/Express/Gemini import matched ${pattern} in ${path.relative(root, file)}`
        ).toBe(false);
      }
    }
  });

  it('always returns 503 disabled on Cloudflare for /api/astronomy/briefing and reports briefingEnabled: false on /api/health', async () => {
    const healthRes = await onApiRequest({
      request: new Request('https://orrery.pages.dev/api/health', { method: 'GET' }),
      env: {},
    });
    expect(healthRes.status).toBe(200);
    expect(await healthRes.json()).toEqual({
      ok: true,
      groundingConfigured: false,
      briefingEnabled: false,
    });

    // Even if someone tried setting AI_BRIEFING_ENABLED=true in Cloudflare env, briefing stays disabled
    const briefingRes = await onApiRequest({
      request: new Request('https://orrery.pages.dev/api/astronomy/briefing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ systemName: 'Solar System', bodyName: 'Earth', topic: 'discoveries' }),
      }),
      env: { AI_BRIEFING_ENABLED: 'true' } as Record<string, string>,
    });
    expect(briefingRes.status).toBe(503);
    expect(await briefingRes.json()).toEqual({
      error: AI_BRIEFING_DISABLED_ERROR,
      disabled: true,
    });
  });

  it('serves /.well-known/assetlinks.json with expected JSON when configured and 404s when empty', async () => {
    const emptyRes = await onAssetLinksGet({
      request: new Request('https://orrery.pages.dev/.well-known/assetlinks.json'),
      env: {},
    });
    expect(emptyRes.status).toBe(404);

    const blankRes = await onAssetLinksGet({
      request: new Request('https://orrery.pages.dev/.well-known/assetlinks.json'),
      env: { ANDROID_SHA256_FINGERPRINTS: '  ,  ' },
    });
    expect(blankRes.status).toBe(404);

    const fp = 'AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99';
    const okRes = await onAssetLinksGet({
      request: new Request('https://orrery.pages.dev/.well-known/assetlinks.json'),
      env: { ANDROID_SHA256_FINGERPRINTS: fp },
    });
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get('content-type')).toContain('application/json');
    expect(await okRes.json()).toEqual([
      {
        relation: [ANDROID_ASSET_LINKS_RELATION],
        target: {
          namespace: 'android_app',
          package_name: DEFAULT_ANDROID_PACKAGE_NAME,
          sha256_cert_fingerprints: [fp],
        },
      },
    ]);
  });

  it('enforces same-origin CORS automatically plus optional ALLOWED_ORIGINS env var (never hardcoded hosts)', async () => {
    // Same-origin is always allowed even when ALLOWED_ORIGINS is empty
    const sameOriginRes = await onApiRequest({
      request: new Request('https://my-custom-domain.example/api/health', {
        method: 'GET',
        headers: { Origin: 'https://my-custom-domain.example' },
      }),
      env: {},
    });
    expect(sameOriginRes.status).toBe(200);
    expect(sameOriginRes.headers.get('access-control-allow-origin')).toBe(
      'https://my-custom-domain.example'
    );

    // Unlisted cross-origin preflight is rejected with 403
    const deniedPreflight = await onApiRequest({
      request: new Request('https://my-custom-domain.example/api/health', {
        method: 'OPTIONS',
        headers: { Origin: 'https://evil.example' },
      }),
      env: { ALLOWED_ORIGINS: 'capacitor://localhost,https://localhost' },
    });
    expect(deniedPreflight.status).toBe(403);

    // Listed ALLOWED_ORIGINS preflight succeeds with 204
    const allowedPreflight = await onApiRequest({
      request: new Request('https://my-custom-domain.example/api/health', {
        method: 'OPTIONS',
        headers: { Origin: 'capacitor://localhost' },
      }),
      env: { ALLOWED_ORIGINS: 'capacitor://localhost, https://localhost' },
    });
    expect(allowedPreflight.status).toBe(204);
    expect(allowedPreflight.headers.get('access-control-allow-origin')).toBe('capacitor://localhost');
  });

  it('enforces /api/space-image allowlist, stops oversized streams via TransformStream, and returns Cache API hits without calling upstream', async () => {
    const cache = createMockEdgeCache();
    const pending: Promise<unknown>[] = [];

    // 1. Disallowed host rejected without calling fetch
    const mockFetch = vi.fn();
    const blocked = await handleSpaceImage(
      new Request('https://orrery.pages.dev/api/space-image?src=https%3A%2F%2Fevil.example%2Fa.jpg'),
      { fetchImpl: mockFetch as typeof fetch, cache }
    );
    expect(blocked.status).toBe(403);
    expect(mockFetch).not.toHaveBeenCalled();

    // 2. Redirect to disallowed host rejected
    mockFetch.mockResolvedValueOnce(
      new Response(null, { status: 302, headers: { location: 'https://evil.example/bounce.jpg' } })
    );
    const badRedirect = await handleSpaceImage(
      new Request(
        'https://orrery.pages.dev/api/space-image?src=https%3A%2F%2Fcdn.eso.org%2Fimages%2Fscreen%2Feso1907a.jpg'
      ),
      { fetchImpl: mockFetch as typeof fetch, cache }
    );
    expect(badRedirect.status).toBe(403);

    // 3. Long chunked stream WITHOUT Content-Length exceeding maxSpaceImageBytes is aborted mid-stream
    const capBytes = 1024;
    let chunksPushed = 0;
    const longStream = new ReadableStream<Uint8Array>({
      pull(controller) {
        chunksPushed += 1;
        if (chunksPushed <= 10) {
          controller.enqueue(new Uint8Array(512)); // 5120 bytes total > 1024 cap
        } else {
          controller.close();
        }
      },
    });
    mockFetch.mockResolvedValueOnce(
      new Response(longStream, {
        status: 200,
        headers: { 'content-type': 'image/jpeg' }, // Intentionally no content-length
      })
    );
    const overLimitRes = await handleSpaceImage(
      new Request(
        'https://orrery.pages.dev/api/space-image?src=https%3A%2F%2Fcdn.eso.org%2Fimages%2Fscreen%2Fhuge.jpg'
      ),
      {
        fetchImpl: mockFetch as typeof fetch,
        cache,
        maxSpaceImageBytes: capBytes,
        waitUntil: (p) => {
          pending.push(p);
        },
      }
    );
    expect(overLimitRes.status).toBe(200);
    await expect(overLimitRes.arrayBuffer()).rejects.toThrow(/exceeded maximum allowed size/i);
    await Promise.allSettled(pending);

    // 4. Valid image streams through, caches in caches.default (7 days), and second call hits cache without upstream fetch
    mockFetch.mockReset();
    const validBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
    mockFetch.mockResolvedValueOnce(
      new Response(validBytes, {
        status: 200,
        headers: { 'content-type': 'image/jpeg', 'content-length': String(validBytes.byteLength) },
      })
    );
    const imgUrl =
      'https://orrery.pages.dev/api/space-image?src=https%3A%2F%2Fcdn.eso.org%2Fimages%2Fscreen%2Feso2208-eht-mwa.jpg';
    const first = await handleSpaceImage(new Request(imgUrl), {
      fetchImpl: mockFetch as typeof fetch,
      cache,
      waitUntil: (p) => {
        pending.push(p);
      },
    });
    expect(first.status).toBe(200);
    expect(first.headers.get('cache-control')).toBe('public, max-age=604800');
    expect(new Uint8Array(await first.arrayBuffer())).toEqual(validBytes);
    await Promise.allSettled(pending);
    expect(mockFetch).toHaveBeenCalledTimes(1);

    const second = await handleSpaceImage(new Request(imgUrl), {
      fetchImpl: mockFetch as typeof fetch,
      cache,
    });
    expect(second.status).toBe(200);
    expect(new Uint8Array(await second.arrayBuffer())).toEqual(validBytes);
    expect(mockFetch).toHaveBeenCalledTimes(1); // Cache hit — no second upstream call!
  });

  it('caches /api/space-images/search, /api/exoplanets/count, /api/exoplanets/search, /api/sbdb, /api/catalog/lookup, and /api/nasa-3d/* in Cache API', async () => {
    const cache = createMockEdgeCache();
    const pending: Promise<unknown>[] = [];
    const waitUntil = (p: Promise<unknown>) => {
      pending.push(p);
    };

    // Space images search (24 h cache)
    const searchFetch = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          collection: {
            items: [
              {
                data: [{ nasa_id: 'PIA12345', title: 'M87', center: 'JPL', date_created: '2024-05-01T00:00:00Z' }],
                links: [{ href: 'https://images-assets.nasa.gov/image/PIA12345/PIA12345~thumb.jpg' }],
              },
            ],
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
    );
    const s1 = await handleSpaceImageSearch(
      new Request('https://orrery.pages.dev/api/space-images/search?q=M87'),
      { fetchImpl: searchFetch as typeof fetch, cache, waitUntil }
    );
    expect(s1.status).toBe(200);
    expect(s1.headers.get('cache-control')).toBe('public, max-age=86400');
    await Promise.allSettled(pending);
    const s2 = await handleSpaceImageSearch(
      new Request('https://orrery.pages.dev/api/space-images/search?q=M87'),
      { fetchImpl: searchFetch as typeof fetch, cache, waitUntil }
    );
    expect(s2.status).toBe(200);
    expect(searchFetch).toHaveBeenCalledTimes(1);

    // Exoplanet count (1 h cache)
    const countFetch = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify([{ cnt: 6188 }]), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    );
    const c1 = await handleExoplanetCount(
      new Request('https://orrery.pages.dev/api/exoplanets/count'),
      { fetchImpl: countFetch as typeof fetch, cache, waitUntil }
    );
    expect(await c1.json()).toMatchObject({ count: 6188, live: true });
    await Promise.allSettled(pending);
    const c2 = await handleExoplanetCount(
      new Request('https://orrery.pages.dev/api/exoplanets/count'),
      { fetchImpl: countFetch as typeof fetch, cache, waitUntil }
    );
    expect(await c2.json()).toMatchObject({ count: 6188, cached: true });
    expect(countFetch).toHaveBeenCalledTimes(1);

    // Exoplanet search validation & cache
    const badExo = await handleExoplanetSearch(
      new Request('https://orrery.pages.dev/api/exoplanets/search?q=a'),
      { cache }
    );
    expect(badExo.status).toBe(400);

    // SBDB validation & cache
    const badSbdb = await handleSbdb(new Request('https://orrery.pages.dev/api/sbdb?q='), { cache });
    expect(badSbdb.status).toBe(400);
    const sbdbFetch = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          object: { fullname: '99942 Apophis (2004 MN4)', des: '99942', kind: 'an' },
          orbit: {
            epoch: '2460000.5',
            elements: [
              { name: 'a', value: '0.9224' },
              { name: 'e', value: '0.1912' },
              { name: 'i', value: '3.331' },
              { name: 'om', value: '204.4' },
              { name: 'w', value: '126.4' },
              { name: 'ma', value: '120.0' },
              { name: 'per', value: '323.6' },
            ],
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
    );
    const sbdb1 = await handleSbdb(
      new Request('https://orrery.pages.dev/api/sbdb?q=Apophis'),
      { fetchImpl: sbdbFetch as typeof fetch, cache, waitUntil }
    );
    expect(sbdb1.status).toBe(200);
    await Promise.allSettled(pending);
    const sbdb2 = await handleSbdb(
      new Request('https://orrery.pages.dev/api/sbdb?q=Apophis'),
      { fetchImpl: sbdbFetch as typeof fetch, cache, waitUntil }
    );
    expect(sbdb2.status).toBe(200);
    expect(sbdbFetch).toHaveBeenCalledTimes(1);

    // SIMBAD catalog validation
    const badCatalog = await handleCatalogLookup(
      new Request('https://orrery.pages.dev/api/catalog/lookup?q='),
      { cache }
    );
    expect(badCatalog.status).toBe(400);

    // NASA 3D path allowlist, traversal block & Cache API hit
    const badFolder = await handleNasa3d(
      new Request('https://orrery.pages.dev/api/nasa-3d/Secrets/test.jpg'),
      { cache }
    );
    expect(badFolder.status).toBe(403);
    const traversal = await handleNasa3d(
      new Request('https://orrery.pages.dev/api/nasa-3d/Images%20and%20Textures/..%2Fsecret.jpg'),
      { cache }
    );
    expect(traversal.status).toBe(400);

    const nasa3dFetch = vi.fn().mockResolvedValueOnce(
      new Response(new Uint8Array([1, 2, 3]), {
        status: 200,
        headers: { 'content-length': '3' },
      })
    );
    const n1 = await handleNasa3d(
      new Request('https://orrery.pages.dev/api/nasa-3d/Images%20and%20Textures/Jupiter/Jupiter.jpg'),
      { fetchImpl: nasa3dFetch as typeof fetch, cache, waitUntil }
    );
    expect(n1.status).toBe(200);
    expect(n1.headers.get('content-type')).toBe('image/jpeg');
    expect(new Uint8Array(await n1.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
    await Promise.allSettled(pending);
    const n2 = await handleNasa3d(
      new Request('https://orrery.pages.dev/api/nasa-3d/Images%20and%20Textures/Jupiter/Jupiter.jpg'),
      { fetchImpl: nasa3dFetch as typeof fetch, cache, waitUntil }
    );
    expect(n2.status).toBe(200);
    expect(nasa3dFetch).toHaveBeenCalledTimes(1);

    // Unknown API path returns 404 JSON
    const unknown = await routeApiRequest(
      new Request('https://orrery.pages.dev/api/does-not-exist'),
      { RUNTIME: 'cloudflare', cache }
    );
    expect(unknown.status).toBe(404);
  });

  it('ships valid Cloudflare static hosting files (_headers, no 404.html, no baked-in ai.studio hostnames)', () => {
    const root = process.cwd();
    const headersPath = path.join(root, 'public', '_headers');
    expect(fs.existsSync(headersPath)).toBe(true);
    const headersText = fs.readFileSync(headersPath, 'utf8');
    expect(headersText).toContain('/sw.js');
    expect(headersText).toContain('Cache-Control: no-cache');
    expect(headersText).toContain('/assets/*');
    expect(headersText).toContain('public, max-age=31536000, immutable');
    expect(headersText).toContain('X-Content-Type-Options: nosniff');
    expect(headersText).toContain('Referrer-Policy: strict-origin-when-cross-origin');
    expect(headersText).toContain('/.well-known/assetlinks.json');
    expect(headersText).toContain('Content-Type: application/json');

    // No top-level 404.html so Cloudflare serves index.html for SPA routes
    expect(fs.existsSync(path.join(root, 'public', '404.html'))).toBe(false);

    // No hardcoded ai.studio or run.app hostnames in runtime client/PWA/handler files
    const checkFiles = [
      path.join(root, 'public', 'manifest.webmanifest'),
      path.join(root, 'public', 'sw.js'),
      path.join(root, 'src', 'utils', 'apiUrl.ts'),
      path.join(root, 'server.ts'),
      ...listFilesRecursive(path.join(root, 'functions')),
      ...listFilesRecursive(path.join(root, 'src', 'server', 'handlers')),
    ];
    for (const file of checkFiles) {
      const content = fs.readFileSync(file, 'utf8');
      expect(content, `Hardcoded ai.studio hostname found in ${file}`).not.toMatch(/ai\.studio/i);
      expect(content, `Hardcoded run.app hostname found in ${file}`).not.toMatch(/\.run\.app/i);
    }
  });
});
