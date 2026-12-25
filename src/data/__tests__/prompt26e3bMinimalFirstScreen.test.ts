import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { NavigationBreadcrumbBar } from '../../components/NavigationBreadcrumbBar';
import { TelemetryCard } from '../../components/TelemetryCard';
import { STAR_SYSTEMS } from '../systems';
import { computeTopBarLayout } from '../topBarResponsive';

const ROOT = process.cwd();

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

describe('Prompt 26e3b: Minimal first screen & top-bar quick buttons', () => {
  it('(a) inline path box is sized to its content (no flex-1 / w-full) and hidden when there is only 1 step', () => {
    const singleEntryHistory = {
      entries: [
        {
          key: 'solar',
          label: 'Sol System',
          kind: 'system' as const,
          systemId: 'solar',
          bodyId: null,
          galaxyView: false,
          galaxyScaleMode: 'milky-way' as const,
          selectedGalaxyId: null,
          selectedLandmarkId: null,
          selectedBlackHoleId: null,
          showVoyagerTrajectories: false,
          selectedVoyagerId: 'voyager-1' as const,
          starClusterView: false,
        },
      ],
      cursor: 0,
    };

    const singleHtml = renderToStaticMarkup(
      React.createElement(NavigationBreadcrumbBar, {
        inline: true,
        history: singleEntryHistory,
        onStepBack: vi.fn(),
        onStepForward: vi.fn(),
        onJumpToIndex: vi.fn(),
        onClearHistory: vi.fn(),
      })
    );
    expect(singleHtml).toBe('');

    const twoEntryHistory = {
      entries: [
        ...singleEntryHistory.entries,
        {
          key: 'mars',
          label: 'Mars',
          kind: 'body' as const,
          systemId: 'solar',
          bodyId: 'mars',
          galaxyView: false,
          galaxyScaleMode: 'milky-way' as const,
          selectedGalaxyId: null,
          selectedLandmarkId: null,
          selectedBlackHoleId: null,
          showVoyagerTrajectories: false,
          selectedVoyagerId: 'voyager-1' as const,
          starClusterView: false,
        },
      ],
      cursor: 1,
    };

    const twoHtml = renderToStaticMarkup(
      React.createElement(NavigationBreadcrumbBar, {
        inline: true,
        history: twoEntryHistory,
        onStepBack: vi.fn(),
        onStepForward: vi.fn(),
        onJumpToIndex: vi.fn(),
        onClearHistory: vi.fn(),
      })
    );
    expect(twoHtml).toContain('Sol System');
    expect(twoHtml).toContain('Mars');
    expect(twoHtml).toContain('w-fit');
    expect(twoHtml).not.toMatch(/\bflex-1\b/);
    expect(twoHtml).not.toMatch(/(?<!max-)\bw-full\b/);

    const appSrc = readProjectFile('src/App.tsx');
    const pathGuardIdx = appSrc.indexOf('{navigationHistory.entries.length >= 2 && (');
    expect(pathGuardIdx).toBeGreaterThan(-1);
    const pathBlock = appSrc.slice(pathGuardIdx, pathGuardIdx + 500);
    expect(pathBlock).toContain('<NavigationBreadcrumbBar');
    expect(pathBlock).not.toContain('flex-1');
    expect(pathBlock).not.toContain('w-full');
  });

  it('(b) Galaxy, Voyager 1 & 2, and A Celestial Voyage show as labeled buttons at >= 1440 px, icons-only at 1180-1280 px to preserve the full Systems label, and fold into Systems below that (820 px), while staying in Systems menu', () => {
    for (const width of [1440, 1920]) {
      const layout = computeTopBarLayout(width);
      expect(layout.quickButtonsMode).toBe('labeled');
    }
    for (const width of [1180, 1280]) {
      expect(computeTopBarLayout(width).quickButtonsMode).toBe('icons');
    }
    expect(computeTopBarLayout(820).quickButtonsMode).toBe('menu');

    const appSrc = readProjectFile('src/App.tsx');
    const quickStart = appSrc.indexOf('data-testid="top-bar-quick-buttons"');
    const quickEnd = appSrc.indexOf('navigationHistory.entries.length >= 2', quickStart);
    expect(quickStart).toBeGreaterThan(-1);
    expect(quickEnd).toBeGreaterThan(quickStart);
    const quickSlice = appSrc.slice(quickStart, quickEnd);

    // Same icons, handlers, labels, and 44x44 touch target class
    expect(quickSlice).toContain('handleToggleGalaxyView()');
    expect(quickSlice).toContain('handleToggleVoyagerTracker()');
    expect(quickSlice).toContain('handleToggleCelestialVoyage');
    expect(quickSlice).toContain('<Orbit ');
    expect(quickSlice).toContain('<Rocket ');
    expect(quickSlice).toContain('<Compass ');
    expect(quickSlice).toContain("topBarLayout.quickButtonsMode === 'labeled' && <span>Galaxy</span>");
    expect(quickSlice).toContain("topBarLayout.quickButtonsMode === 'labeled' && <span>Voyager 1 &amp; 2</span>");
    expect(quickSlice).toContain("topBarLayout.quickButtonsMode === 'labeled' && <span>A Celestial Voyage</span>");
    expect(quickSlice).toContain('hud-touch-target');

    // Gated out of the row below 1024 px (820 px iPad portrait) while kept in Systems overflow actions
    expect(appSrc).toContain("topBarLayout.quickButtonsMode !== 'menu'");
    const overflowStart = appSrc.indexOf('const sharedSystemsOverflowActions');
    const overflowEnd = appSrc.indexOf('const desktopCurrentSystemLabel', overflowStart);
    expect(overflowStart).toBeGreaterThan(-1);
    const overflowSlice = appSrc.slice(overflowStart, overflowEnd);
    expect(overflowSlice).toContain("label: 'Galaxy'");
    expect(overflowSlice).toContain("label: 'Voyager 1 & 2'");
    expect(overflowSlice).toContain("label: 'A Celestial Voyage'");
  });

  it('(c) on first load with nothing picked, the Solar System card starts as a compact one-line chip and expands only when tapped', () => {
    const solar = STAR_SYSTEMS[0];

    const chipHtml = renderToStaticMarkup(
      React.createElement(TelemetryCard, {
        system: solar,
        focusedBodyId: null,
        liveTelemetry: {
          mars: {
            bodyId: 'mars',
            apparentMotion: { state: 'retrograde' },
          } as never,
        },
        onSelectBody: vi.fn(),
        onResetOverview: vi.fn(),
        onOpenExport: vi.fn(),
        onOpenShareQr: vi.fn(),
        overviewChipMode: true,
        overviewExpanded: false,
        onToggleOverviewExpanded: vi.fn(),
      })
    );
    expect(chipHtml).toContain('data-testid="system-overview-chip"');
    expect(chipHtml).toContain('aria-expanded="false"');
    expect(chipHtml).toContain('Solar System');
    expect(chipHtml).toContain('1 retro');
    expect(chipHtml).not.toContain('Inspect first planet');
    expect(chipHtml).not.toContain('Export telemetry and orbital data');

    const expandedHtml = renderToStaticMarkup(
      React.createElement(TelemetryCard, {
        system: solar,
        focusedBodyId: null,
        liveTelemetry: {},
        onSelectBody: vi.fn(),
        onResetOverview: vi.fn(),
        onOpenExport: vi.fn(),
        onOpenShareQr: vi.fn(),
        overviewChipMode: true,
        overviewExpanded: true,
        onToggleOverviewExpanded: vi.fn(),
      })
    );
    expect(expandedHtml).not.toContain('data-testid="system-overview-chip"');
    expect(expandedHtml).toContain('data-collapsed="false"');
    expect(expandedHtml).toContain('aria-label="Inspect first planet"');
    expect(expandedHtml).toContain('aria-label="Export telemetry and orbital data"');
    expect(expandedHtml).toContain('aria-label="Share link or QR code for this view"');

    // App.tsx passes overviewChipMode on iPad/desktop and persists choice in sessionStorage
    const appSrc = readProjectFile('src/App.tsx');
    expect(appSrc).toContain('celestial-orrery-overview-chip-expanded');
    expect(appSrc).toContain('sessionStorage.getItem');
    expect(appSrc).toContain('sessionStorage.setItem');
    expect(appSrc).toContain('overviewChipMode={!isPhone}');
    expect(appSrc).toContain('overviewExpanded={overviewChipExpanded}');
  });

  it('(d) gap between the top row and the chip or card is 8 px or less', () => {
    const metricsSrc = readProjectFile('src/hooks/useHudBarMetrics.ts');
    const offsetMatch = metricsSrc.match(/topBarsHeight\s*>\s*0\s*\?\s*topBarsHeight(?:\s*\+\s*(\d+))?/);
    expect(offsetMatch).not.toBeNull();
    const extraOffsetPx = offsetMatch![1] ? Number(offsetMatch![1]) : 0;
    expect(extraOffsetPx).toBeLessThanOrEqual(8);

    // Header bottom padding on desktop is sm:py-2 (8px), so visual gap = 8 + extraOffsetPx <= 8 when extraOffsetPx === 0
    expect(extraOffsetPx).toBe(0);
    const appSrc = readProjectFile('src/App.tsx');
    expect(appSrc).toContain('px-3 sm:px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-1.5 sm:py-2');
  });
});
