import { routeApiRequest } from '../../src/server/handlers/router';

export interface CloudflarePagesEnv {
  ALLOWED_ORIGINS?: string;
  ANDROID_PACKAGE_NAME?: string;
  ANDROID_SHA256_FINGERPRINTS?: string;
}

export interface CloudflarePagesContext {
  request: Request;
  env: CloudflarePagesEnv;
  waitUntil?: (promise: Promise<unknown>) => void;
}

/**
 * Cloudflare Pages Function catch-all for /api/*.
 * Delegates to the shared runtime-neutral handlers using Cloudflare's Cache API
 * (caches.default). The AI briefing route is permanently disabled (503) here
 * and never bundles or imports the Gemini SDK.
 */
export async function onRequest(context: CloudflarePagesContext): Promise<Response> {
  return routeApiRequest(context.request, {
    RUNTIME: 'cloudflare',
    ALLOWED_ORIGINS: context.env?.ALLOWED_ORIGINS,
    ANDROID_PACKAGE_NAME: context.env?.ANDROID_PACKAGE_NAME,
    ANDROID_SHA256_FINGERPRINTS: context.env?.ANDROID_SHA256_FINGERPRINTS,
    waitUntil: context.waitUntil ? (p) => context.waitUntil!(p) : undefined,
  });
}
