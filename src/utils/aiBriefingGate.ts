import type { Express, Request, Response } from 'express';
import {
  AI_BRIEFING_DISABLED_ERROR,
  type AiBriefingEnv,
  isAiBriefingEnabled as isAiBriefingEnabledPure,
} from '../server/handlers/briefing';
import {
  buildHealthPayload,
  type ServerHealthPayload,
} from '../server/handlers/health';

export {
  AI_BRIEFING_DISABLED_ERROR,
  type AiBriefingEnv,
  buildHealthPayload,
  type ServerHealthPayload,
};

/**
 * Returns true ONLY when AI_BRIEFING_ENABLED is explicitly equal to "true".
 * Defaults to process.env for Node/Express callers.
 */
export function isAiBriefingEnabled(env: AiBriefingEnv = process.env): boolean {
  return isAiBriefingEnabledPure(env);
}

/**
 * Registers GET /api/health and POST /api/astronomy/briefing on Express with the
 * AI_BRIEFING_ENABLED fail-closed gate checked FIRST (before rate limiting,
 * caching, key lookup, or Gemini client creation).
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
