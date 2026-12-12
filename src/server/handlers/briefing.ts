import { jsonResponse } from './common';
import type { HandlerEnv } from './types';

export const AI_BRIEFING_DISABLED_ERROR = "The AI briefing isn't available right now.";

export interface AiBriefingEnv {
  AI_BRIEFING_ENABLED?: string;
}

/**
 * Returns true ONLY when AI_BRIEFING_ENABLED is explicitly equal to "true".
 * Missing, empty, "false", or any other value keeps the AI briefing switched OFF.
 */
export function isAiBriefingEnabled(env: AiBriefingEnv): boolean {
  return env.AI_BRIEFING_ENABLED === 'true';
}

/**
 * Runtime-neutral POST /api/astronomy/briefing handler.
 * Never imports @google/genai.
 *
 * - On Cloudflare (RUNTIME === 'cloudflare' or no handleEnabledBriefing callback),
 *   ALWAYS returns 503 { error, disabled: true }.
 * - On Express, checks AI_BRIEFING_ENABLED === 'true' FIRST (before rate limits
 *   or Gemini client creation) and delegates to env.handleEnabledBriefing only when ON.
 */
export async function handleBriefing(
  request: Request,
  env: HandlerEnv
): Promise<Response> {
  if (
    env.RUNTIME === 'cloudflare' ||
    !isAiBriefingEnabled(env) ||
    typeof env.handleEnabledBriefing !== 'function'
  ) {
    return jsonResponse(
      {
        error: AI_BRIEFING_DISABLED_ERROR,
        disabled: true,
      },
      503
    );
  }

  return env.handleEnabledBriefing(request);
}
