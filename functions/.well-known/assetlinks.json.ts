import { handleAssetLinks } from '../../src/server/handlers/assetLinks';

export interface AssetLinksPagesEnv {
  ANDROID_PACKAGE_NAME?: string;
  ANDROID_SHA256_FINGERPRINTS?: string;
}

export interface AssetLinksPagesContext {
  request: Request;
  env: AssetLinksPagesEnv;
}

/**
 * Cloudflare Pages Function for GET /.well-known/assetlinks.json.
 * Reads ANDROID_SHA256_FINGERPRINTS (and optional ANDROID_PACKAGE_NAME) from
 * Cloudflare Pages environment variables and returns 404 when unset/empty.
 */
export async function onRequestGet(context: AssetLinksPagesContext): Promise<Response> {
  return handleAssetLinks(context.request, {
    ANDROID_PACKAGE_NAME: context.env?.ANDROID_PACKAGE_NAME,
    ANDROID_SHA256_FINGERPRINTS: context.env?.ANDROID_SHA256_FINGERPRINTS,
  });
}
