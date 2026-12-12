import http from 'node:http';
import express from 'express';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AI_BRIEFING_DISABLED_ERROR,
  isAiBriefingEnabled,
  registerHealthAndBriefingRoutes,
} from '../../utils/aiBriefingGate';
import {
  fetchAstronomyBriefing,
  fetchBriefingEnabled,
} from '../astronomyBriefing';
import { SolarSystemNotesModal } from '../../components/SolarSystemNotesModal';
import { STAR_SYSTEMS } from '../systems';

async function withBriefingTestServer(
  options: {
    env: { AI_BRIEFING_ENABLED?: string };
    groundingConfigured: boolean;
    onRateLimitCheck?: () => void;
    onCreateGeminiClient?: () => void;
  },
  run: (baseUrl: string) => Promise<void>
): Promise<void> {
  const app = express();
  app.use(express.json());

  registerHealthAndBriefingRoutes(app, {
    isBriefingEnabled: () => isAiBriefingEnabled(options.env),
    isGroundingConfigured: () => options.groundingConfigured,
    handleEnabledBriefing: (_req, res) => {
      options.onRateLimitCheck?.();
      options.onCreateGeminiClient?.();
      res.status(200).json({
        summary: 'Live grounded summary',
        sources: [],
        searchQueries: [],
        targetLabel: 'Earth',
        topic: 'discoveries',
        model: 'gemini-4-hydrogen',
        fetchedAt: '2026-12-12T00:00:00.000Z',
      });
    },
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;

  try {
    await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
}

describe('AI briefing feature gate (server & client)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('enables AI briefing ONLY when AI_BRIEFING_ENABLED is strictly "true"', () => {
    expect(isAiBriefingEnabled({})).toBe(false);
    expect(isAiBriefingEnabled({ AI_BRIEFING_ENABLED: '' })).toBe(false);
    expect(isAiBriefingEnabled({ AI_BRIEFING_ENABLED: 'false' })).toBe(false);
    expect(isAiBriefingEnabled({ AI_BRIEFING_ENABLED: '1' })).toBe(false);
    expect(isAiBriefingEnabled({ AI_BRIEFING_ENABLED: 'TRUE' })).toBe(false);
    expect(isAiBriefingEnabled({ AI_BRIEFING_ENABLED: ' true ' })).toBe(false);
    expect(isAiBriefingEnabled({ AI_BRIEFING_ENABLED: 'true' })).toBe(true);
  });

  it('returns 503 with disabled: true and never checks rate limit or creates a Gemini client when OFF', async () => {
    const rateLimitSpy = vi.fn();
    const createClientSpy = vi.fn();

    for (const env of [{}, { AI_BRIEFING_ENABLED: 'false' }, { AI_BRIEFING_ENABLED: '1' }]) {
      await withBriefingTestServer(
        {
          env,
          groundingConfigured: true,
          onRateLimitCheck: rateLimitSpy,
          onCreateGeminiClient: createClientSpy,
        },
        async (baseUrl) => {
          const healthRes = await fetch(`${baseUrl}/api/health`);
          expect(healthRes.status).toBe(200);
          expect(await healthRes.json()).toEqual({
            ok: true,
            groundingConfigured: true,
            briefingEnabled: false,
          });

          const briefingRes = await fetch(`${baseUrl}/api/astronomy/briefing`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ systemName: 'Solar System', bodyName: 'Earth', topic: 'discoveries' }),
          });
          expect(briefingRes.status).toBe(503);
          expect(await briefingRes.json()).toEqual({
            error: AI_BRIEFING_DISABLED_ERROR,
            disabled: true,
          });
        }
      );
    }

    expect(rateLimitSpy).not.toHaveBeenCalled();
    expect(createClientSpy).not.toHaveBeenCalled();
  });

  it('reports briefingEnabled: true on /api/health and runs the briefing handler when AI_BRIEFING_ENABLED="true"', async () => {
    const rateLimitSpy = vi.fn();
    const createClientSpy = vi.fn();

    await withBriefingTestServer(
      {
        env: { AI_BRIEFING_ENABLED: 'true' },
        groundingConfigured: true,
        onRateLimitCheck: rateLimitSpy,
        onCreateGeminiClient: createClientSpy,
      },
      async (baseUrl) => {
        const healthRes = await fetch(`${baseUrl}/api/health`);
        expect(healthRes.status).toBe(200);
        expect(await healthRes.json()).toEqual({
          ok: true,
          groundingConfigured: true,
          briefingEnabled: true,
        });

        const briefingRes = await fetch(`${baseUrl}/api/astronomy/briefing`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ systemName: 'Solar System', bodyName: 'Earth', topic: 'discoveries' }),
        });
        expect(briefingRes.status).toBe(200);
        const body = await briefingRes.json();
        expect(body.summary).toBe('Live grounded summary');
      }
    );

    expect(rateLimitSpy).toHaveBeenCalledTimes(1);
    expect(createClientSpy).toHaveBeenCalledTimes(1);
  });

  it('fetches /api/health briefingEnabled safely and treats network or HTTP failures as OFF', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce({
        ok: true,
        json: async () => ({ ok: true, groundingConfigured: true, briefingEnabled: true }),
      })
    );
    expect(await fetchBriefingEnabled()).toBe(true);

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce({
        ok: true,
        json: async () => ({ ok: true, groundingConfigured: true, briefingEnabled: false }),
      })
    );
    expect(await fetchBriefingEnabled()).toBe(false);

    vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new Error('Network down')));
    expect(await fetchBriefingEnabled()).toBe(false);

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce({
        ok: false,
        status: 500,
        json: async () => ({ error: 'Server error' }),
      })
    );
    expect(await fetchBriefingEnabled()).toBe(false);
  });

  it('handles 503 { disabled: true } quietly in fetchAstronomyBriefing without throwing', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce({
        ok: false,
        status: 503,
        json: async () => ({ error: AI_BRIEFING_DISABLED_ERROR, disabled: true }),
      })
    );

    const result = await fetchAstronomyBriefing({
      systemName: 'Solar System',
      bodyName: 'Mars',
      topic: 'discoveries',
    });
    expect(result).toBeNull();

    // Non-disabled 503 (e.g., missing API key when enabled) still surfaces its error
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce({
        ok: false,
        status: 503,
        json: async () => ({ error: 'Missing API key' }),
      })
    );

    await expect(
      fetchAstronomyBriefing({
        systemName: 'Solar System',
        bodyName: 'Mars',
        topic: 'discoveries',
      })
    ).rejects.toThrow('Missing API key');
  });

  it('hides every AI briefing panel, button, and prompt in SolarSystemNotesModal when briefingEnabled is false', () => {
    const htmlDisabled = renderToStaticMarkup(
      React.createElement(SolarSystemNotesModal, {
        isOpen: true,
        activeSystem: STAR_SYSTEMS[0],
        focusedBodyId: 'earth',
        briefingEnabled: false,
        onClose: vi.fn(),
        onFocusBody: vi.fn(),
      })
    );

    expect(htmlDisabled).not.toContain('Google Search Grounding');
    expect(htmlDisabled).not.toContain('Real-time astronomical updates grounded by Google Search');
    expect(htmlDisabled).not.toContain('Ask a live astronomy question');
    expect(htmlDisabled).not.toContain('Live Updates');
    expect(htmlDisabled).not.toContain('Refresh live Google Search briefing');
    // Archive notes, fact sheet, composition, focus, and personal notes remain intact
    expect(htmlDisabled).toContain('Planetary Fact Sheet');
    expect(htmlDisabled).toContain('Composition');
    expect(htmlDisabled).toContain('Personal note for Earth');

    const htmlEnabled = renderToStaticMarkup(
      React.createElement(SolarSystemNotesModal, {
        isOpen: true,
        activeSystem: STAR_SYSTEMS[0],
        focusedBodyId: 'earth',
        briefingEnabled: true,
        onClose: vi.fn(),
        onFocusBody: vi.fn(),
      })
    );

    expect(htmlEnabled).toContain('Google Search Grounding');
    expect(htmlEnabled).toContain('Ask a live astronomy question');
    expect(htmlEnabled).toContain('Live Updates');
    expect(htmlEnabled).toContain('Refresh live Google Search briefing');
  });
});
