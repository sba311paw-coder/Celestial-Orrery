import type { HandlerEnv } from './types';

/**
 * Parses an optional comma-separated ALLOWED_ORIGINS env var into normalized
 * origin strings (scheme + host + optional port). Never allows wildcard "*".
 */
export function parseAllowedOrigins(raw: string | undefined): Set<string> {
  const allowed = new Set<string>();
  if (!raw || typeof raw !== 'string') return allowed;

  for (const part of raw.split(',')) {
    const trimmed = part.trim();
    if (!trimmed || trimmed === '*') continue;
    try {
      const parsed = new URL(trimmed);
      // Accept standard http(s) and native wrapper schemes such as capacitor://localhost
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'capacitor:') {
        // URL.origin is "null" for custom schemes like capacitor://localhost in some engines;
        // reconstruct scheme + '//' + host safely.
        const normalized =
          parsed.origin && parsed.origin !== 'null'
            ? parsed.origin
            : `${parsed.protocol}//${parsed.host}`;
        if (normalized) {
          allowed.add(normalized);
        }
      }
    } catch {
      // Ignore malformed origin entries silently
    }
  }
  return allowed;
}

/**
 * Resolves the request's own origin (honoring x-forwarded-proto / x-forwarded-host when behind proxies).
 */
export function resolveRequestOrigin(request: Request): string {
  const parsed = new URL(request.url);
  const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
  const forwardedHost =
    request.headers.get('x-forwarded-host')?.split(',')[0]?.trim() ||
    request.headers.get('host')?.trim();

  if (forwardedHost && /^[a-zA-Z0-9.-]+(?::\d{1,5})?$/.test(forwardedHost)) {
    const proto =
      forwardedProto === 'https' || forwardedProto === 'http'
        ? `${forwardedProto}:`
        : parsed.protocol;
    return `${proto}//${forwardedHost}`;
  }

  return parsed.origin;
}

/**
 * Same-origin is always allowed; cross-origin requests are allowed only when
 * explicitly listed in env.ALLOWED_ORIGINS.
 */
export function isOriginAllowed(
  originHeader: string,
  request: Request,
  env: HandlerEnv
): boolean {
  if (!originHeader) return true;
  const requestOrigin = resolveRequestOrigin(request);
  if (originHeader === requestOrigin) return true;
  const configured = parseAllowedOrigins(env.ALLOWED_ORIGINS);
  return configured.has(originHeader);
}

/**
 * Handles CORS preflight (OPTIONS) for /api/* routes.
 * Returns a 204 or 403 Response for OPTIONS requests, or null for non-OPTIONS requests.
 */
export function handleApiCorsPreflight(
  request: Request,
  env: HandlerEnv
): Response | null {
  if (request.method !== 'OPTIONS') return null;

  const origin = request.headers.get('origin') ?? '';
  if (!origin) {
    return new Response(null, { status: 204 });
  }

  if (isOriginAllowed(origin, request, env)) {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': origin,
        Vary: 'Origin',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Max-Age': '86400',
      },
    });
  }

  return new Response(null, { status: 403 });
}

/**
 * Applies CORS headers to an API Response when an allowed Origin header was sent.
 * Preserves streaming bodies without buffering.
 */
export function applyApiCorsHeaders(
  response: Response,
  request: Request,
  env: HandlerEnv
): Response {
  const origin = request.headers.get('origin') ?? '';
  if (!origin || !isOriginAllowed(origin, request, env)) {
    return response;
  }

  const headers = new Headers(response.headers);
  headers.set('Access-Control-Allow-Origin', origin);
  const existingVary = headers.get('Vary');
  if (!existingVary) {
    headers.set('Vary', 'Origin');
  } else if (!existingVary.toLowerCase().includes('origin')) {
    headers.set('Vary', `${existingVary}, Origin`);
  }
  headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  headers.set('Access-Control-Allow-Headers', 'Content-Type');
  headers.set('Access-Control-Max-Age', '86400');

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
