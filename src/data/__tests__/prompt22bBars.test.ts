import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { computeTopBarOverflowIds } from '../../components/MoreSystemsDropdown';
import { OrbitalEventTicker } from '../../components/OrbitalEventTicker';
import { PlanetInteriorOverlay } from '../../components/PlanetInteriorOverlay';
import { ResonanceNotificationPanel } from '../../components/ResonanceNotificationPanel';
import { STAR_SYSTEMS } from '../systems';
import { computeRow1Layout, TOP_ROW1_OVERFLOW_ORDER } from '../topBarResponsive';
import { DEFAULT_TRANSIT_ALERT_SETTINGS } from '../transitOrbitAlerts';

const ROOT = process.cwd();

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

describe('Prompt 22b: Responsive top bars, bottom dock, event ticker, touch hints, and banners', () => {
  it('computes Row 1 responsive overflow in last-first order (installApp -> voice -> soundscape -> shareQr -> screenshot) down to 360 px', () => {
    expect(TOP_ROW1_OVERFLOW_ORDER).toEqual([
      'installApp',
      'voice',
      'soundscape',
      'shareQr',
      'screenshot',
    ]);

    // Phone (360 px screen -> ~336 px row): only Celestial Orrery, Tools, and hide-labels stay in Row 1
    const phone360 = computeRow1Layout({
      rowWidthPx: 336,
      isWideDesktop: false,
      hasInstallButton: true,
    });
    expect(phone360.iconsOnly).toBe(true);
    expect(phone360.visibleUtilityIds).toEqual([]);
    expect(phone360.movedToToolsIds).toEqual([
      'screenshot',
      'shareQr',
      'soundscape',
      'voice',
      'installApp',
    ]);

    // Step-by-step check: at intermediate width, icons-only compacts before moving Screenshot/Share/Soundscape/Voice
    const midCompact = computeRow1Layout({
      rowWidthPx: 460,
      isWideDesktop: false,
      hasInstallButton: true,
    });
    expect(midCompact.iconsOnly).toBe(true);
    expect(midCompact.visibleUtilityIds.length).toBeGreaterThan(0);
    expect(midCompact.visibleUtilityIds).toContain('screenshot');
    expect(midCompact.movedToToolsIds).toContain('installApp');

    // Tablet (768 px screen -> ~736 px row): icons-only keeps all 5 items in Row 1
    const tablet768 = computeRow1Layout({
      rowWidthPx: 736,
      isWideDesktop: false,
      hasInstallButton: true,
    });
    expect(tablet768.iconsOnly).toBe(true);
    expect(tablet768.visibleUtilityIds).toEqual([
      'screenshot',
      'shareQr',
      'soundscape',
      'voice',
      'installApp',
    ]);
    expect(tablet768.movedToToolsIds).toEqual([]);

    // Wide desktop (>= 1420 px): preserves existing desktop layout untouched
    const desktop1440 = computeRow1Layout({
      rowWidthPx: 1400,
      isWideDesktop: true,
      hasInstallButton: true,
    });
    expect(desktop1440.iconsOnly).toBe(false);
    expect(desktop1440.visibleUtilityIds).toEqual([
      'screenshot',
      'shareQr',
      'soundscape',
      'voice',
      'installApp',
    ]);
    expect(desktop1440.movedToToolsIds).toEqual([]);
  });

  it('uses Tailwind 4 @container on Row 1 and places moved utilities in the Tools menu next to Star Cluster & String Theory', () => {
    const appSrc = readProjectFile('src/App.tsx');
    expect(appSrc).toContain('ref={topRow1Ref}');
    expect(appSrc).toContain('@container flex items-center justify-between');
    expect(appSrc).toContain("movedRow1Set.has('screenshot')");
    expect(appSrc).toContain("movedRow1Set.has('shareQr')");
    expect(appSrc).toContain("movedRow1Set.has('soundscape')");
    expect(appSrc).toContain("movedRow1Set.has('voice')");
    expect(appSrc).toContain("movedRow1Set.has('installApp')");

    const stringTheoryIdx = appSrc.indexOf('<span>String Theory</span>');
    const movedScreenshotIdx = appSrc.indexOf("movedRow1Set.has('screenshot')");
    const beyondIdx = appSrc.indexOf('<span>Beyond the Galaxies &amp; Horizon</span>');
    expect(stringTheoryIdx).toBeGreaterThan(-1);
    expect(movedScreenshotIdx).toBeGreaterThan(stringTheoryIdx);
    expect(beyondIdx).toBeGreaterThan(movedScreenshotIdx);
  });

  it('extends Star Systems Row 2 overflow rule to phones so More systems & Archive always remain visible', () => {
    const appSrc = readProjectFile('src/App.tsx');
    // Prompt 20f3c assertion anchor kept cleanly while letting overflow run below 640 px
    expect(appSrc).toContain('if (vw < 640)');
    expect(appSrc).toContain('moreSystemsWidth: moreSystemsWidth + archiveWidth + stripGap');
    expect(appSrc).toContain("const navOrderedIds = ['galaxy', 'solar', 'voyager', 'voyage'] as const");

    // Simulate 360 px strip (~215 px) with Search (96 px) + More systems (112 px) + Archive (76 px)
    const phoneOverflow = computeTopBarOverflowIds({
      stripAvailableWidth: 215,
      itemWidths: [
        { id: 'galaxy', width: 68 },
        { id: 'solar', width: 116 },
        { id: 'voyager', width: 114 },
        { id: 'voyage', width: 142 },
      ],
      moreSystemsWidth: 112 + 76 + 2,
      gapPx: 2,
    });
    expect(phoneOverflow).toEqual(['galaxy', 'solar', 'voyager', 'voyage']);

    // Simulate 768 px strip (~579 px): Galaxy, Sol System, Voyager stay visible; Voyage moves into More systems; Archive stays pinned
    const tabletOverflow = computeTopBarOverflowIds({
      stripAvailableWidth: 579,
      itemWidths: [
        { id: 'galaxy', width: 68 },
        { id: 'solar', width: 116 },
        { id: 'voyager', width: 114 },
        { id: 'voyage', width: 142 },
      ],
      moreSystemsWidth: 112 + 76 + 2,
      gapPx: 2,
    });
    expect(tabletOverflow).toEqual(['voyage']);
  });

  it('renders OrbitalEventTicker with env(safe-area-inset-bottom), visible Alerts & Log, and viewport-clamped Alerts dialog', () => {
    const html = renderToStaticMarkup(
      React.createElement(OrbitalEventTicker, {
        systemLabel: 'Sol System',
        events: [],
        activeEclipses: [],
        currentSimDays: 0,
        observedTransitCount: 3,
        transitAlertSettings: DEFAULT_TRANSIT_ALERT_SETTINGS,
        activeTransitAlertCount: 4,
        formatEpochDate: () => '2026-12-17',
        onJumpToEvent: vi.fn(),
        onOpenTransitLog: vi.fn(),
        onToggleFastForwardPanel: vi.fn(),
        onUpdateTransitAlertSettings: vi.fn(),
      })
    );

    expect(html).toContain('env(safe-area-inset-bottom, 0px)');
    expect(html).toContain('<span>Log</span>');
    expect(html).toContain('· 3');
    expect(html).toContain('<span>Alerts</span>');
    expect(html).toContain('· 4');

    const tickerSrc = readProjectFile('src/components/OrbitalEventTicker.tsx');
    expect(tickerSrc).toContain('bottom-[calc(var(--hud-ticker-height,40px)+8px)]');
    expect(tickerSrc).toContain('w-[min(18rem,calc(100vw-1.5rem-env(safe-area-inset-left,0px)-env(safe-area-inset-right,0px)))]');
  });

  it('anchors BottomControlDock with --hud-ticker-height, adds scroll fade rows, and keeps alerts clear of open phone sheets', () => {
    const metricsSrc = readProjectFile('src/hooks/useHudBarMetrics.ts');
    expect(metricsSrc).toContain("rootStyle.setProperty('--hud-ticker-height'");

    const dockSrc = readProjectFile('src/components/BottomControlDock.tsx');
    expect(dockSrc).toContain('var(--hud-ticker-height, calc(36px + env(safe-area-inset-bottom, 0px)))');
    expect(dockSrc).not.toContain('const DockScrollRow');
    const lookPanelSrc = readProjectFile('src/components/LookMenuPanel.tsx');
    expect(lookPanelSrc).toContain('orrery-scroll-visible');

    const sampleNotification = {
      toastId: 't1',
      key: 'p1',
      systemId: 'solar',
      ratioLabel: '2:1',
      p: 2,
      q: 1,
      deviationPct: 0.4,
      accentHex: '#38bdf8',
      badgeTextClass: 'text-sky-300',
      badgeBorderClass: 'border-sky-400/50',
      stabilityLabel: 'Exact Lock',
      isMultiBodyChain: false,
      isInWindow: true,
      bodies: [
        { id: 'earth', name: 'Earth', shortName: 'Earth', color: '#38bdf8' },
        { id: 'mars', name: 'Mars', shortName: 'Mars', color: '#f97316' },
      ],
      focusBodyId: 'earth',
      phase: 'exact' as const,
      separationDeg: 1.2,
      triggeredAtMs: 0,
      durationMs: 6000,
    };

    // ResonanceNotificationPanel returns empty when blocked by an open Prompt 22a phone bottom sheet
    const suppressedHtml = renderToStaticMarkup(
      React.createElement(ResonanceNotificationPanel, {
        notifications: [sampleNotification],
        dockCollapsed: false,
        zenMode: false,
        blockedByPhoneSheet: true,
        onDismiss: vi.fn(),
        onFocusBody: vi.fn(),
      })
    );
    expect(suppressedHtml).toBe('');

    const visibleHtml = renderToStaticMarkup(
      React.createElement(ResonanceNotificationPanel, {
        notifications: [sampleNotification],
        dockCollapsed: false,
        zenMode: false,
        blockedByPhoneSheet: false,
        collapsedSheetOffsetPx: 52,
        onDismiss: vi.fn(),
        onFocusBody: vi.fn(),
      })
    );
    expect(visibleHtml).toContain('calc(var(--hud-bottom, 68px) + 60px)');
  });

  it('gates keyboard-only hints behind (hover: hover) and (pointer: fine) and anchors viewport banners from --hud-top', () => {
    const cssSrc = readProjectFile('src/index.css');
    expect(cssSrc).toContain('@media (hover: hover) and (pointer: fine)');
    expect(cssSrc).toContain('.hud-fine-pointer-only');
    expect(cssSrc).toContain('.hud-coarse-pointer-only');
    expect(cssSrc).toContain('@media (pointer: coarse)');
    expect(cssSrc).toContain('min-height: 44px');

    const earth = STAR_SYSTEMS[0].planets.find((p) => p.id === 'earth') ?? STAR_SYSTEMS[0].planets[0];
    const interiorHtml = renderToStaticMarkup(
      React.createElement(PlanetInteriorOverlay, {
        planet: earth,
        showInterior: true,
        highlightedLayerId: null,
        onHighlightLayer: vi.fn(),
        onToggleInterior: vi.fn(),
        journeyStep: 0,
        onStartJourney: vi.fn(),
        onChangeJourneyStep: vi.fn(),
      })
    );
    expect(interiorHtml).toContain('hud-fine-pointer-only');
    expect(interiorHtml).toContain('hud-coarse-pointer-only');
    expect(interiorHtml).toContain('Tap Shallower or Deeper to explore each layer');

    const viewportSrc = readProjectFile('src/components/OrreryViewport.tsx');
    expect(viewportSrc).not.toContain('fixed top-[58px]');
    expect(viewportSrc).toContain("top: 'var(--hud-top, 128px)'");
  });
});
