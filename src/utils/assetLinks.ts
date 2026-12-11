import type { Express, Request, Response } from 'express';

export const DEFAULT_ANDROID_PACKAGE_NAME = 'com.sba311paw.celestialorrery';
export const ANDROID_ASSET_LINKS_RELATION = 'delegate_permission/common.handle_all_urls';

export interface AndroidAssetLinkEnv {
  ANDROID_PACKAGE_NAME?: string;
  ANDROID_SHA256_FINGERPRINTS?: string;
}

export interface DigitalAssetLinkEntry {
  relation: string[];
  target: {
    namespace: 'android_app';
    package_name: string;
    sha256_cert_fingerprints: string[];
  };
}

/**
 * Builds the Google Digital Asset Links JSON array for an Android Trusted Web Activity (TWA).
 * Returns null when ANDROID_SHA256_FINGERPRINTS is unset or contains no non-empty fingerprints
 * so the server responds with 404 rather than publishing an incomplete assetlinks.json.
 */
export function buildAndroidAssetLinksPayload(
  env: AndroidAssetLinkEnv
): DigitalAssetLinkEntry[] | null {
  const rawFingerprints = env.ANDROID_SHA256_FINGERPRINTS ?? '';
  const fingerprints: string[] = [];
  const seen = new Set<string>();

  for (const part of rawFingerprints.split(',')) {
    const trimmed = part.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    fingerprints.push(trimmed);
  }

  if (fingerprints.length === 0) {
    return null;
  }

  const packageName = env.ANDROID_PACKAGE_NAME?.trim() || DEFAULT_ANDROID_PACKAGE_NAME;

  return [
    {
      relation: [ANDROID_ASSET_LINKS_RELATION],
      target: {
        namespace: 'android_app',
        package_name: packageName,
        sha256_cert_fingerprints: fingerprints,
      },
    },
  ];
}

/**
 * Registers GET /.well-known/assetlinks.json directly on the Express app before any static
 * file middleware (whose default dotfiles='ignore' would skip .well-known) or SPA fallback.
 */
export function registerAndroidAssetLinksRoute(
  app: Express,
  getEnv: () => AndroidAssetLinkEnv = () => process.env
): void {
  app.get('/.well-known/assetlinks.json', (_req: Request, res: Response) => {
    const payload = buildAndroidAssetLinksPayload(getEnv());
    if (!payload) {
      res.status(404).end();
      return;
    }
    res.setHeader('Cache-Control', 'no-cache');
    res.type('application/json').status(200).send(JSON.stringify(payload));
  });
}
