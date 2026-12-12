import type { HandlerEnv } from './types';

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
 * Runtime-neutral GET /.well-known/assetlinks.json handler.
 * Works identically on Cloudflare Pages Functions and Express.
 */
export async function handleAssetLinks(
  _request: Request,
  env: HandlerEnv
): Promise<Response> {
  const payload = buildAndroidAssetLinksPayload({
    ANDROID_PACKAGE_NAME: env.ANDROID_PACKAGE_NAME,
    ANDROID_SHA256_FINGERPRINTS: env.ANDROID_SHA256_FINGERPRINTS,
  });

  if (!payload) {
    return new Response(null, { status: 404 });
  }

  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
