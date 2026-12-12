import { isAiBriefingEnabled } from './briefing';
import { jsonResponse } from './common';
import type { HandlerEnv } from './types';

export interface ServerHealthPayload {
  ok: true;
  groundingConfigured: boolean;
  briefingEnabled: boolean;
}

export function buildHealthPayload(params: {
  groundingConfigured: boolean;
  briefingEnabled: boolean;
}): ServerHealthPayload {
  return {
    ok: true,
    groundingConfigured: params.groundingConfigured,
    briefingEnabled: params.briefingEnabled,
  };
}

/**
 * Runtime-neutral GET /api/health handler.
 * On Cloudflare, briefingEnabled and groundingConfigured are always false.
 */
export async function handleHealth(
  _request: Request,
  env: HandlerEnv
): Promise<Response> {
  const isCloudflare = env.RUNTIME === 'cloudflare';
  const briefingEnabled =
    !isCloudflare &&
    isAiBriefingEnabled(env) &&
    typeof env.handleEnabledBriefing === 'function';
  const groundingConfigured =
    !isCloudflare && typeof env.isGroundingConfigured === 'function'
      ? env.isGroundingConfigured()
      : false;

  return jsonResponse(
    buildHealthPayload({
      groundingConfigured,
      briefingEnabled,
    }),
    200,
    { 'Cache-Control': 'no-cache' }
  );
}
