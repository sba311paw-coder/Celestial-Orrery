import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { NavigationBreadcrumbBar } from '../../components/NavigationBreadcrumbBar';
import { OrbitalEventTicker } from '../../components/OrbitalEventTicker';
import {
  computeLandscapeBudget,
  isLandscapePhone,
  LANDSCAPE_MAX_DOCK_FRACTION,
  LANDSCAPE_MIN_CLEAR_3D_FRACTION,
} from '../phoneLayout';
import { STAR_SYSTEMS } from '../systems';
import {
  computeRow1Layout,
  computeTopBarLayout,
  estimateSystemsButtonWidthPx,
} from '../topBarResponsive';
import { DEFAULT_TRANSIT_ALERT_SETTINGS } from '../transitOrbitAlerts';

const ROOT = process.cwd();

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

describe('Prompt 26e2: Compact landscape phones, full desktop Systems label, and fitted path box', () => {
  it('(a) isLandscapePhone and computeLandscapeBudget keep >= 55% clear 3D view at 844 x 390 and 932 x 430', () => {
    expect(isLandscapePhone(844, 390)).toBe(true);
    expect(isLandscapePhone(932, 430)).toBe(true);
    expect(isLandscapePhone(390, 844)).toBe(false);
    expect(isLandscapePhone(820, 1180)).toBe(false);
    expect(isLandscapePhone(1180, 820)).toBe(false);
    expect(isLandscapePhone(1440, 900)).toBe(false);

    for (const vp of [
      { w: 844, h: 390 },
      { w: 932, h: 430 },
    ]) {
      const budget = computeLandscapeBudget({
        viewportW: vp.w,
        viewportH: vp.h,
        topPx: 52,
        dockPx: 220,
        tickerPx: 36,
      });
      expect(budget.clear3dFraction).toBeGreaterThanOrEqual(LANDSCAPE_MIN_CLEAR_3D_FRACTION);
      expect(budget.meetsMinClear3d).toBe(true);
      expect(budget.effectiveDockPx).toBeLessThanOrEqual(
        Math.floor(vp.h * LANDSCAPE_MAX_DOCK_FRACTION)
      );
      expect(budget.dockWithinCap).toBe(true);
    }
  });

  it('(b) landscape phone open dock is capped at 30% height with visible scrollbar and dock menus open as a right-side sheet', () => {
    const css = readProjectFile('src/index.css');
    const landscapeBlockStart = css.indexOf('@media (max-height: 499px)');
    expect(landscapeBlockStart).toBeGreaterThan(-1);
    const landscapeBlock = css.slice(landscapeBlockStart, landscapeBlockStart + 650);
    expect(landscapeBlock).toContain('min(30dvh');
    expect(landscapeBlock).toContain('45dvh - var(--hud-top');
    expect(landscapeBlock).toContain('overflow-y: scroll !important');
    expect(landscapeBlock).toContain('scrollbar-width: thin !important');

    const panelSrc = readProjectFile('src/components/DockMenuPanel.tsx');
    expect(panelSrc).toContain('isLandscapePhone(window.innerWidth, window.innerHeight)');
    expect(panelSrc).toContain("window.addEventListener('orientationchange', updatePopoverPosition)");
    expect(panelSrc).toContain('w-[min(50vw,420px)] max-w-[50vw]');
    expect(panelSrc).toContain("top: 'var(--hud-top, 52px)'");
    expect(panelSrc).toContain("bottom: 'var(--hud-ticker-height, 36px)'");
  });

  it('(c) on landscape phones Row 1 moves Screenshot, Share QR, Sound, Voice, and Install into Tools so only name, Search, Systems, back chevron, and Tools remain', () => {
    const landscapeRow1 = computeRow1Layout({
      rowWidthPx: 844,
      isPhone: true,
      hasInstallButton: true,
    });
    expect(landscapeRow1.visibleUtilityIds).toEqual([]);
    expect(landscapeRow1.movedToToolsIds).toEqual([
      'screenshot',
      'shareQr',
      'soundscape',
      'voice',
      'installApp',
    ]);

    const appSrc = readProjectFile('src/App.tsx');
    expect(appSrc).toContain('isPhone,');
    expect(appSrc).toContain('!(isPhone && isPhoneLandscape && !zenMode)');
    expect(appSrc).toContain('{isPhone && isPhoneLandscape && (');
    expect(appSrc).toContain('<span>Hide HUD</span>');
  });

  it('(d) events bar uses the same compact one-line phone layout on landscape phones as portrait', () => {
    const tickerSrc = readProjectFile('src/components/OrbitalEventTicker.tsx');
    expect(tickerSrc).toContain('phone:flex!');
    expect(tickerSrc).toContain('phone:hidden!');
    expect(tickerSrc).toContain("hidden sm:inline phone:hidden!");
    expect(tickerSrc).toContain('min-h-9');

    const html = renderToStaticMarkup(
      React.createElement(OrbitalEventTicker, {
        systemLabel: 'Sol System',
        events: [],
        activeEclipses: [],
        currentSimDays: 0,
        transitAlertSettings: DEFAULT_TRANSIT_ALERT_SETTINGS,
        activeTransitAlertCount: 0,
        formatEpochDate: () => '2026-12-22',
        onJumpToEvent: vi.fn(),
        onOpenTransitLog: vi.fn(),
        onToggleFastForwardPanel: vi.fn(),
        onUpdateTransitAlertSettings: vi.fn(),
      })
    );
    expect(html).toContain('phone:hidden!');
    expect(html).toContain('phone:flex!');
    expect(html).toContain('phone:block!');
  });

  it('(e) on iPad/desktop at 1280, 1440, 1575, and 1920 px, Systems button reserves full label width with no ellipsis and folds icons before quick buttons', () => {
    const longestLabel = STAR_SYSTEMS.reduce(
      (best, sys) => (sys.shortLabel.length > best.length ? sys.shortLabel : best),
      ''
    );
    const minNeededForSol = estimateSystemsButtonWidthPx('Sol System');
    const minNeededForLongest = estimateSystemsButtonWidthPx(longestLabel);

    for (const width of [1280, 1440, 1575, 1920]) {
      const layout = computeTopBarLayout(width, { longestSystemLabel: longestLabel });
      expect(layout.systemsReservedWidthPx).toBeGreaterThanOrEqual(minNeededForSol);
      expect(layout.systemsReservedWidthPx).toBeGreaterThanOrEqual(minNeededForLongest);
    }

    // At 1280 px utility icons fold into Tools before cutting Systems label
    const at1280 = computeTopBarLayout(1280, { longestSystemLabel: longestLabel });
    expect(at1280.topRowUtilitiesMode).toBe('tools');
    expect(at1280.quickButtonsMode).not.toBe('labeled');

    // At 1440, 1575, and 1920 px without path, full Systems + labeled quick + icons fit
    for (const width of [1440, 1575, 1920]) {
      const layout = computeTopBarLayout(width, { longestSystemLabel: longestLabel });
      expect(layout.topRowUtilitiesMode).toBe('icons');
      expect(layout.quickButtonsMode).toBe('labeled');
    }

    const dropdownSrc = readProjectFile('src/components/MoreSystemsDropdown.tsx');
    expect(dropdownSrc).toContain("triggerLabelOverride\n              ? 'whitespace-nowrap'");
    expect(dropdownSrc).not.toContain(
      '<span className="max-w-[94px] sm:max-w-[128px] truncate">{triggerLabel}</span>'
    );
  });

  it('(f) with a body picked (path box showing) at 1280, 1440, 1575, and 1920 px, computeTopBarLayout folds icons then quick buttons and collapses earlier levels into a parent drop-down', () => {
    const longestLabel = STAR_SYSTEMS.reduce(
      (best, sys) => (sys.shortLabel.length > best.length ? sys.shortLabel : best),
      ''
    );

    const at1280 = computeTopBarLayout(1280, {
      hasPath: true,
      pathSteps: 2,
      longestSystemLabel: longestLabel,
    });
    expect(at1280.topRowUtilitiesMode).toBe('tools');
    expect(at1280.quickButtonsMode).toBe('menu');
    expect(at1280.pathMode).toBe('collapsed-parent');

    const at1440 = computeTopBarLayout(1440, {
      hasPath: true,
      pathSteps: 2,
      longestSystemLabel: longestLabel,
    });
    expect(at1440.topRowUtilitiesMode).toBe('tools');
    expect(at1440.quickButtonsMode).toBe('labeled');
    expect(at1440.pathMode).toBe('full');

    const at1440Long = computeTopBarLayout(1440, {
      hasPath: true,
      pathSteps: 4,
      longestSystemLabel: longestLabel,
    });
    expect(at1440Long.topRowUtilitiesMode).toBe('tools');
    expect(at1440Long.pathMode).toBe('collapsed-parent');

    const at1575 = computeTopBarLayout(1575, {
      hasPath: true,
      pathSteps: 2,
      longestSystemLabel: longestLabel,
    });
    expect(at1575.topRowUtilitiesMode).toBe('icons');
    expect(at1575.quickButtonsMode).toBe('labeled');
    expect(at1575.pathMode).toBe('full');

    const at1575Long = computeTopBarLayout(1575, {
      hasPath: true,
      pathSteps: 4,
      longestSystemLabel: longestLabel,
    });
    expect(at1575Long.topRowUtilitiesMode).toBe('tools');
    expect(at1575Long.quickButtonsMode).toBe('labeled');
    expect(at1575Long.pathMode).toBe('collapsed-parent');

    const at1920 = computeTopBarLayout(1920, {
      hasPath: true,
      pathSteps: 2,
      longestSystemLabel: longestLabel,
    });
    expect(at1920.pathReservedWidthPx).toBeGreaterThanOrEqual(200);
    expect(at1920.topRowUtilitiesMode).toBe('icons');
    expect(at1920.quickButtonsMode).toBe('labeled');
    expect(at1920.pathMode).toBe('full');

    // Collapsed parent dropdown renders [Back] [Sol System v] > [Earth]
    const collapsedHtml = renderToStaticMarkup(
      React.createElement(NavigationBreadcrumbBar, {
        inline: true,
        collapseEarlierIntoDropdown: true,
        history: {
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
            {
              key: 'earth',
              label: 'Earth',
              kind: 'body' as const,
              systemId: 'solar',
              bodyId: 'earth',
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
        },
        onStepBack: vi.fn(),
        onStepForward: vi.fn(),
        onJumpToIndex: vi.fn(),
        onClearHistory: vi.fn(),
      })
    );
    expect(collapsedHtml).toContain('data-testid="path-collapsed-parent"');
    expect(collapsedHtml).toContain('aria-haspopup="menu"');
    expect(collapsedHtml).toContain('Sol System');
    expect(collapsedHtml).toContain('Earth');
  });
});
