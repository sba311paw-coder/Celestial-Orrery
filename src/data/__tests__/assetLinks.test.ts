import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ANDROID_ASSET_LINKS_RELATION,
  buildAndroidAssetLinksPayload,
  DEFAULT_ANDROID_PACKAGE_NAME,
  registerAndroidAssetLinksRoute,
} from '../../utils/assetLinks';

async function withTestServer(
  env: { ANDROID_PACKAGE_NAME?: string; ANDROID_SHA256_FINGERPRINTS?: string },
  run: (baseUrl: string) => Promise<void>
): Promise<void> {
  const app = express();
  registerAndroidAssetLinksRoute(app, () => env);
  // Mirror production static handler (default dotfiles='ignore') and SPA catch-all after the route
  app.use(express.static(path.resolve(process.cwd(), 'public'), { index: false }));
  app.get(/^\/(?!api\/).*/, (_req, res) => {
    res.status(200).type('text/html').send('<html>spa-fallback</html>');
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;

  try {
    await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
}

describe('Android TWA Digital Asset Links (/.well-known/assetlinks.json)', () => {
  afterEach(() => {
    // No global state mutated
  });

  it('returns 404 when ANDROID_SHA256_FINGERPRINTS is not set or empty', async () => {
    expect(buildAndroidAssetLinksPayload({})).toBeNull();
    expect(buildAndroidAssetLinksPayload({ ANDROID_SHA256_FINGERPRINTS: '  , , ' })).toBeNull();

    await withTestServer({}, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/.well-known/assetlinks.json`);
      expect(res.status).toBe(404);
    });

    await withTestServer({ ANDROID_SHA256_FINGERPRINTS: '   ' }, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/.well-known/assetlinks.json`);
      expect(res.status).toBe(404);
    });
  });

  it('returns 200 application/json with default package name and comma-separated fingerprints when set', async () => {
    const fp1 = 'AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99';
    const fp2 = '11:22:33:44:55:66:77:88:99:00:AA:BB:CC:DD:EE:FF:11:22:33:44:55:66:77:88:99:00:AA:BB:CC:DD:EE:FF';

    await withTestServer(
      {
        ANDROID_SHA256_FINGERPRINTS: ` ${fp1} , ${fp2} , ${fp1} `,
      },
      async (baseUrl) => {
        const res = await fetch(`${baseUrl}/.well-known/assetlinks.json`);
        expect(res.status).toBe(200);
        expect(res.headers.get('content-type')).toContain('application/json');

        const body = await res.json();
        expect(body).toEqual([
          {
            relation: [ANDROID_ASSET_LINKS_RELATION],
            target: {
              namespace: 'android_app',
              package_name: DEFAULT_ANDROID_PACKAGE_NAME,
              sha256_cert_fingerprints: [fp1, fp2],
            },
          },
        ]);
      }
    );
  });

  it('uses custom ANDROID_PACKAGE_NAME when provided', async () => {
    const fp = 'AA:BB:CC:DD';
    await withTestServer(
      {
        ANDROID_PACKAGE_NAME: 'com.example.customorrery',
        ANDROID_SHA256_FINGERPRINTS: fp,
      },
      async (baseUrl) => {
        const res = await fetch(`${baseUrl}/.well-known/assetlinks.json`);
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body[0].target.package_name).toBe('com.example.customorrery');
        expect(body[0].target.sha256_cert_fingerprints).toEqual([fp]);
      }
    );
  });
});
