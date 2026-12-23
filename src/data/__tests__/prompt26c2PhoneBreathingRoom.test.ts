import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { HudBottomSheet } from '../../components/HudBottomSheet';
import { NavigationBreadcrumbBar } from '../../components/NavigationBreadcrumbBar';
import { OrbitalEventTicker } from '../../components/OrbitalEventTicker';
import {
  computePhoneLayout,
  PHONE_CARD_PEEK_HEIGHT_PX,
  PHONE_MENU_BAR_ONLY_DOCK_HEIGHT_PX,
  PHONE_MIN_CLEAR_3D_FRACTION,
} from '../phoneLayout';
import { DEFAULT_TRANSIT_ALERT_SETTINGS } from '../transitOrbitAlerts';

const ROOT = process.cwd();

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

describe('Prompt 26c2: Phone breathing room (<= 2 top rows, 35% clear 3D view, safe edges, scroll cues, one-line ticker)', () => {
  it('(a) folds Star Systems ribbon into Row 1 on phones (Search button + Systems dropdown) and keeps NavigationBreadcrumbBar on one 44 px line', () => {
    const appSrc = readProjectFile('src/App.tsx');

    // Separate Star Systems ribbon is gone everywhere; phones use Search button + Systems dropdown in Row 1
    expect(appSrc).not.toContain('aria-label="Star Systems"');
    expect(appSrc).toContain('listboxId="phone-systems-listbox"');

    // Phone Row 1 has Search icon button + Systems dropdown reusing MoreSystemsDropdown with all views
    expect(appSrc).toContain('aria-label="Open search"');
    expect(appSrc).toContain('triggerLabelOverride="Systems"');
    expect(appSrc).toContain('listboxId="phone-systems-listbox"');
    expect(appSrc).toContain('id: \'galaxy\'');
    expect(appSrc).toContain('id: \'solar\'');
    expect(appSrc).toContain('id: \'voyager\'');
    expect(appSrc).toContain('id: \'voyage\'');
    expect(appSrc).toContain('id: \'archive\'');

    // Full-width expandable phone search replaces Row 1 while active so top stays <= 2 rows
    expect(appSrc).toContain("phoneSearchOpen ? (isPhone ? 'hidden sm:flex' : 'hidden') : 'flex'");

    // Breadcrumb stays one 44 px line and shows the last two steps with a back chevron when > 2 steps
    const crumbHtml = renderToStaticMarkup(
      React.createElement(NavigationBreadcrumbBar, {
        history: {
          entries: [
            {
              key: 'galaxy',
              label: 'Galaxy',
              kind: 'milky-way' as const,
              systemId: 'solar',
              bodyId: null,
              galaxyView: true,
              galaxyScaleMode: 'milky-way' as const,
              selectedGalaxyId: null,
              selectedLandmarkId: null,
              selectedBlackHoleId: null,
              showVoyagerTrajectories: false,
              selectedVoyagerId: 'voyager-1' as const,
              starClusterView: false,
            },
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
              key: 'saturn',
              label: 'Saturn',
              kind: 'body' as const,
              systemId: 'solar',
              bodyId: 'saturn',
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
              key: 'titan',
              label: 'Titan',
              kind: 'body' as const,
              systemId: 'solar',
              bodyId: 'saturn',
              moonId: 'titan',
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
          cursor: 3,
        },
        onStepBack: vi.fn(),
        onStepForward: vi.fn(),
        onJumpToIndex: vi.fn(),
        onClearHistory: vi.fn(),
      })
    );
    expect(crumbHtml).toContain('min-h-[44px]');
    expect(crumbHtml).toContain('max-h-[44px]');
    expect(crumbHtml).toContain('flex sm:hidden');
    expect(crumbHtml).toContain('hidden sm:flex');
    expect(crumbHtml).toContain('Saturn');
    expect(crumbHtml).toContain('Titan');
  });

  it('(b) computePhoneLayout keeps >= 35% of screen height clear for 3D view and card title row strictly below hudTop on 390x844 and 360x780', () => {
    const viewports = [
      { viewportW: 390, viewportH: 844, hudTopPx: 102, tickerHeightPx: 40 },
      { viewportW: 360, viewportH: 780, hudTopPx: 102, tickerHeightPx: 40 },
    ];

    for (const vp of viewports) {
      // Moderate dock height fits without collapsing
      const roomy = computePhoneLayout({
        ...vp,
        dockHeightPx: 160,
        cardPeekPx: PHONE_CARD_PEEK_HEIGHT_PX,
      });
      expect(roomy.clear3dFraction).toBeGreaterThanOrEqual(PHONE_MIN_CLEAR_3D_FRACTION);
      expect(roomy.meetsMinClear3d).toBe(true);
      expect(roomy.cardTopPx).toBeGreaterThanOrEqual(vp.hudTopPx);

      // Tall dock collapses cleanly to menu bar only so card never squeezes or crosses hudTop
      const tight = computePhoneLayout({
        ...vp,
        dockHeightPx: 380,
        cardPeekPx: PHONE_CARD_PEEK_HEIGHT_PX,
      });
      expect(tight.collapseDockToMenuBarOnly).toBe(true);
      expect(tight.effectiveDockHeightPx).toBe(PHONE_MENU_BAR_ONLY_DOCK_HEIGHT_PX);
      expect(tight.clear3dFraction).toBeGreaterThanOrEqual(PHONE_MIN_CLEAR_3D_FRACTION);
      expect(tight.meetsMinClear3d).toBe(true);
      expect(tight.cardTopPx).toBeGreaterThanOrEqual(vp.hudTopPx);
    }

    // Empty default telemetry sheet is hidden on phone-sheet when nothing is selected
    const appSrc = readProjectFile('src/App.tsx');
    expect(appSrc).toContain('if (!hasPhoneBodySelection && onlyDefaultTelemetryOpen)');
    expect(appSrc).toContain('menuBarOnly={collapseDockToMenuBarOnly}');
  });

  it('(c) dock wrapper, events bar, and bottom sheet enforce max(12px, env(safe-area-inset-left/right)) padding and no double safe-area bottom offset', () => {
    const dockSrc = readProjectFile('src/components/BottomControlDock.tsx');
    const tickerSrc = readProjectFile('src/components/OrbitalEventTicker.tsx');
    const sheetSrc = readProjectFile('src/components/HudBottomSheet.tsx');

    for (const src of [dockSrc, tickerSrc, sheetSrc]) {
      expect(src).toContain('max(12px, env(safe-area-inset-left, 0px))');
      expect(src).toContain('max(12px, env(safe-area-inset-right, 0px))');
    }

    // Bottom sheet no longer double-adds env(safe-area-inset-bottom) on top of --hud-bottom
    const sheetHtml = renderToStaticMarkup(
      React.createElement(HudBottomSheet, {
        title: 'Mars',
        snap: 'collapsed',
        onChangeSnap: vi.fn(),
        viewportHeightPx: 844,
        hudTopPx: 102,
        hudBottomPx: 108,
        reducedMotion: true,
        chips: [],
        onCloseActive: vi.fn(),
        closeLabel: 'Close Mars',
        children: React.createElement('div', null, 'Telemetry'),
      })
    );
    expect(sheetHtml).toContain('bottom:var(--hud-bottom, 68px)');
    expect(sheetHtml).not.toContain('calc(var(--hud-bottom, 68px) + env(safe-area-inset-bottom, 0px))');
    expect(sheetHtml).toContain('max(12px, env(safe-area-inset-left, 0px))');
    expect(sheetHtml).toContain('max(12px, env(safe-area-inset-right, 0px))');
  });

  it('(d) events bar renders one event per line on phones with ellipsis, full aria-label, and tap-to-open Alerts list', () => {
    const sampleEvents = [
      {
        id: 'ev-1',
        kind: 'conjunction' as const,
        category: 'conjunction' as const,
        label: 'Conjunction',
        title: 'Venus–Earth',
        detail: 'sep 0.4°',
        simDays: 3,
        primaryBodyId: 'venus',
        secondaryBodyId: 'earth',
      },
    ];
    const html = renderToStaticMarkup(
      React.createElement(OrbitalEventTicker, {
        systemLabel: 'Sol System',
        events: sampleEvents,
        activeEclipses: [],
        currentSimDays: 0,
        transitAlertSettings: DEFAULT_TRANSIT_ALERT_SETTINGS,
        activeTransitAlertCount: 1,
        formatEpochDate: () => '2026-12-24',
        onJumpToEvent: vi.fn(),
        onOpenTransitLog: vi.fn(),
        onToggleFastForwardPanel: vi.fn(),
        onUpdateTransitAlertSettings: vi.fn(),
      })
    );

    expect(html).toContain('Next: Venus–Earth conjunction in 3 d');
    expect(html).toContain('truncate');
    expect(html).toContain('aria-label="Next: Venus–Earth conjunction in 3 d (sep 0.4°) on 2026-12-24 — Tap to open all alerts"');
    // Phone summary hides marquee below 640 px while preserving desktop marquee from 640 px up
    expect(html).toContain('flex sm:hidden items-center h-full min-w-0 w-full overflow-hidden');
    expect(html).toContain('hidden sm:block h-full overflow-hidden');
  });

  it('(e) DockScrollRow shows an always-visible horizontal scrollbar and 44x44 Scroll left/right chevrons when overflowing', () => {
    const dockSrc = readProjectFile('src/components/BottomControlDock.tsx');
    const cssSrc = readProjectFile('src/index.css');

    expect(cssSrc).toContain('.orrery-scroll-visible');
    expect(cssSrc).toContain('.orrery-scroll-visible::-webkit-scrollbar');
    expect(dockSrc).toContain('orrery-scroll-visible');
    expect(dockSrc).toContain('aria-label="Scroll left"');
    expect(dockSrc).toContain('aria-label="Scroll right"');
    expect(dockSrc).toContain('min-w-[44px] min-h-[44px]');
    expect(dockSrc).toContain('el.scrollBy(');
    expect(dockSrc).toContain('el.clientWidth');
  });
});
