/**
 * Runtime-neutral environment and adapter types shared across
 * Express (Node.js) and Cloudflare Pages Functions.
 *
 * Uses strictly standard Web APIs — zero Node.js, Express, or Gemini SDK imports.
 */

export interface EdgeCacheLike {
  match(request: Request | string): Promise<Response | undefined>;
  put(request: Request | string, response: Response): Promise<void>;
}

export interface HandlerEnv {
  /** Optional comma-separated list of extra allowed CORS origins (same-origin is always allowed). */
  ALLOWED_ORIGINS?: string;
  /** Android TWA package name override (defaults to com.sba311paw.celestialorrery). */
  ANDROID_PACKAGE_NAME?: string;
  /** Comma-separated SHA-256 signing certificate fingerprints for /.well-known/assetlinks.json. */
  ANDROID_SHA256_FINGERPRINTS?: string;
  /** Must be strictly "true" to enable the Express Gemini briefing; ignored/disabled on Cloudflare. */
  AI_BRIEFING_ENABLED?: string;
  /** Optional runtime identifier; when 'cloudflare', AI briefing is strictly forced OFF. */
  RUNTIME?: 'cloudflare' | 'node';
  /** Optional custom fetch implementation (used in unit tests). */
  fetchImpl?: typeof fetch;
  /** Optional Web Cache API instance (defaults to globalThis.caches?.default on Cloudflare). */
  cache?: EdgeCacheLike | null;
  /** Optional Cloudflare waitUntil hook for non-blocking cache writes. */
  waitUntil?: (promise: Promise<unknown>) => void;
  /** Optional override for whether Gemini grounding key is configured (Express only). */
  isGroundingConfigured?: () => boolean;
  /** Optional Express-only callback for enabled AI briefing (never set on Cloudflare). */
  handleEnabledBriefing?: (request: Request) => Promise<Response>;
  /** Optional rate-limit override (defaults to standard 45 req/min per IP). */
  checkRateLimit?: (request: Request) => boolean;
  /** Optional max image bytes override (defaults to 12 MB). */
  maxSpaceImageBytes?: number;
  /** Optional max NASA 3D asset bytes override (defaults to 45 MB). */
  maxNasa3dBytes?: number;
}
