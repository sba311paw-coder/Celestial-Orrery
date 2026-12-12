import type { Express, Request, Response } from 'express';

export const AI_BRIEFING_DISABLED_ERROR = "The AI briefing isn't available right now.";

export interface AiBriefingEnv {
  AI_BRIEFING_ENABLED?: string;
}

export interface ServerHealthPayload {
  ok: true;
  groundingConfigured: boolean;
  briefingEnabled: boolean;
}

/**
 * Returns true ONLY when AI_BRIEFING_ENABLED is explicitly equal to "true".
 * Missing, empty, "false", or any other value keeps the AI briefing switched OFF.
 */
export function isAiBriefingEnabled(env: AiBriefingEnv = process.env): boolean {
  return env.AI_BRIEFING_ENABLED === 'true';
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
 * Registers GET /api/health and POST /api/astronomy/briefing with the AI_BRIEFING_ENABLED
 * fail-closed gate checked FIRST (before rate limiting, caching, key lookup, or Gemini client creation).
 */
export function registerHealthAndBriefingRoutes(
  app: Express,
  deps: {
    isBriefingEnabled: () => boolean;
    isGroundingConfigured: () => boolean;
    handleEnabledBriefing: (req: Request, res: Response) => Promise<void> | void;
  }
): void {
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json(
      buildHealthPayload({
        groundingConfigured: deps.isGroundingConfigured(),
        briefingEnabled: deps.isBriefingEnabled(),
      })
    );
  });

  app.post('/api/astronomy/briefing', async (req: Request, res: Response) => {
    if (!deps.isBriefingEnabled()) {
      res.status(503).json({
        error: AI_BRIEFING_DISABLED_ERROR,
        disabled: true,
      });
      return;
    }

    await deps.handleEnabledBriefing(req, res);
  });
}
