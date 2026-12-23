import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { OrbitalEventTicker } from '../../components/OrbitalEventTicker';
import {
  computeOpeningCameraPos,
  DEFAULT_PHONE_CLOSED_DOCK_HEIGHT_PX,
  DEFAULT_PHONE_LANDSCAPE_DOCK_HEIGHT_PX,
  DEFAULT_PHONE_LANDSCAPE_TOP_INSET_PX,
  DEFAULT_PHONE_TICKER_HEIGHT_PX,
  estimateOpeningInsetsPx,
} from '../../three/openingFrame';
import {
  computeLandscapeBudget,
  isLandscapePhone,
  LANDSCAPE_MIN_CLEAR_3D_FRACTION,
} from '../phoneLayout';
import { STAR_SYSTEMS } from '../systems';
import { DEFAULT_TRANSIT_ALERT_SETTINGS } from '../transitOrbitAlerts';

const ROOT = process.cwd();

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function relativeLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  const rgb = [0, 2, 4].map((i) => {
    const c = parseInt(clean.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}

function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const light = Math.max(l1, l2);
  const dark = Math.min(l1, l2);
  return (light + 0.05) / (dark + 0.05);
}

describe('Prompt 26f2 — Landscape phone one-line dock, right-end chevron tab, opening fit, and muted Alerts readability', () => {
  const landscapeViewports = [
    { w: 812, h: 375 },
    { w: 844, h: 390 },
    { w: 932, h: 430 },
  ] as const;

  it('(a) keeps the whole 6-button bar unclipped outside the landscape scroll cap at 812x375, 844x390, and 932x430', () => {
    const cssSrc = readProjectFile('src/index.css');
    const landscapeStart = cssSrc.indexOf('@media (max-height: 499px)');
    expect(landscapeStart).toBeGreaterThan(-1);
    const landscapeBlock = cssSrc.slice(landscapeStart, landscapeStart + 850);

    // The dock panel itself is never clipped or capped in landscape
    expect(landscapeBlock).toContain('#bottom-control-dock-panel');
    expect(landscapeBlock).toContain('max-height: none !important;');
    expect(landscapeBlock).toContain('overflow: visible !important;');

    // Only content below the bar (#bottom-control-dock-scroll-area) carries the cap and scrollbar
    expect(landscapeBlock).toContain('#bottom-control-dock-scroll-area');
    expect(landscapeBlock).toContain('max-height: min(30dvh');
    expect(landscapeBlock).toContain('overflow-y: scroll !important;');

    // Dock bar height (44 px button + 8 px vertical padding + 2 px border = 54 px) fits inside every landscape budget
    expect(DEFAULT_PHONE_LANDSCAPE_DOCK_HEIGHT_PX).toBe(54);
    for (const vp of landscapeViewports) {
      expect(isLandscapePhone(vp.w, vp.h)).toBe(true);
      const budget = computeLandscapeBudget({
        viewportW: vp.w,
        viewportH: vp.h,
        topPx: DEFAULT_PHONE_LANDSCAPE_TOP_INSET_PX,
        dockPx: DEFAULT_PHONE_LANDSCAPE_DOCK_HEIGHT_PX,
        tickerPx: DEFAULT_PHONE_TICKER_HEIGHT_PX,
      });
      expect(budget.effectiveDockPx).toBe(DEFAULT_PHONE_LANDSCAPE_DOCK_HEIGHT_PX);
      expect(budget.dockWithinCap).toBe(true);
      expect(budget.meetsMinClear3d).toBe(true);
    }

    // dock-line-1 sits outside #bottom-control-dock-scroll-area in BottomControlDock.tsx
    const dockSrc = readProjectFile('src/components/BottomControlDock.tsx');
    const line1Idx = dockSrc.indexOf('data-testid="dock-line-1"');
    const scrollAreaIdx = dockSrc.indexOf('id="bottom-control-dock-scroll-area"');
    const line2Idx = dockSrc.indexOf('data-testid="dock-line-2"');
    expect(line1Idx).toBeGreaterThan(-1);
    expect(scrollAreaIdx).toBeGreaterThan(line1Idx);
    expect(line2Idx).toBeGreaterThan(scrollAreaIdx);
    expect(dockSrc).toContain("isPhone ? 'px-2 py-1 space-y-0'");
  });

  it('(b) uses one-line 44 pt icon-plus-label buttons (not stacked) on landscape phones while keeping short Time speed', () => {
    const menuBarSrc = readProjectFile('src/components/DockMenuBar.tsx');
    expect(menuBarSrc).toContain('isPhoneLandscape = false');
    expect(menuBarSrc).toContain('const isPortraitPhone = isPhone && !isPhoneLandscape;');
    expect(menuBarSrc).toContain(
      "const isStacked = isPortraitPhone || (!isPhoneLandscape && barLayout.mode === 'stacked');"
    );
    expect(menuBarSrc).toContain('const isCompactPhoneBar = isStacked || isPhoneLandscape;');
    expect(menuBarSrc).toContain("'flex-1 flex-row gap-1.5 px-2.5 h-[44px]'");
    expect(menuBarSrc).toContain("isCompactPhoneBar ? shortSpeedReadout : `Time · ${speedReadoutLabel}`");
    expect(menuBarSrc).toContain(".replace(' days/s', ' d/s')");
    expect(menuBarSrc).toContain(".replace(' day/s', ' d/s')");
    // Compact phones omit inner chevron arrows so 6 buttons + right-end chevron fit cleanly
    expect(menuBarSrc).toContain('{!isCompactPhoneBar && (');

    // App.tsx passes isPhoneLandscape down to BottomControlDock -> DockMenuBar
    const appSrc = readProjectFile('src/App.tsx');
    expect(appSrc).toContain('isPhoneLandscape={isPhone && isPhoneLandscape}');
    const dockSrc = readProjectFile('src/components/BottomControlDock.tsx');
    expect(dockSrc).toContain('isPhoneLandscape={isPhoneLandscape}');
  });

  it('(c) keeps >= 55% of screen height clear for the 3D view and frames the whole Solar System using real landscape free height', () => {
    const solar = STAR_SYSTEMS[0];
    const neptune = solar.planets.find((p) => p.id === 'neptune')!;

    for (const vp of landscapeViewports) {
      const budget = computeLandscapeBudget({
        viewportW: vp.w,
        viewportH: vp.h,
        topPx: DEFAULT_PHONE_LANDSCAPE_TOP_INSET_PX,
        dockPx: DEFAULT_PHONE_LANDSCAPE_DOCK_HEIGHT_PX,
        tickerPx: DEFAULT_PHONE_TICKER_HEIGHT_PX,
      });
      expect(budget.clear3dFraction).toBeGreaterThanOrEqual(LANDSCAPE_MIN_CLEAR_3D_FRACTION);
      expect(budget.meetsMinClear3d).toBe(true);

      const insets = estimateOpeningInsetsPx(vp.w, vp.h);
      expect(insets.topInsetPx).toBe(DEFAULT_PHONE_LANDSCAPE_TOP_INSET_PX);
      expect(insets.bottomInsetPx).toBe(
        DEFAULT_PHONE_CLOSED_DOCK_HEIGHT_PX + DEFAULT_PHONE_TICKER_HEIGHT_PX
      );

      // Measured top bar and ticker height override defaults while keeping closed-dock height
      const measuredInsets = estimateOpeningInsetsPx(vp.w, vp.h, {
        topInsetPx: 48,
        tickerHeightPx: 40,
      });
      expect(measuredInsets).toEqual({
        topInsetPx: 48,
        bottomInsetPx: DEFAULT_PHONE_CLOSED_DOCK_HEIGHT_PX + 40,
      });

      const openingPos = computeOpeningCameraPos(
        vp.w,
        vp.h,
        measuredInsets.topInsetPx,
        measuredInsets.bottomInsetPx,
        46,
        neptune.orbitRadiusScene,
        solar.defaultCameraPos
      );
      expect(Math.hypot(...openingPos)).toBeGreaterThanOrEqual(
        Math.hypot(...solar.defaultCameraPos) - 1e-6
      );
    }

    // Also verify 812 x 375 with 21 px iOS home-indicator bottom safe area still keeps >= 55% clear
    const withSafeArea = computeLandscapeBudget({
      viewportW: 812,
      viewportH: 375,
      topPx: DEFAULT_PHONE_LANDSCAPE_TOP_INSET_PX,
      dockPx: DEFAULT_PHONE_LANDSCAPE_DOCK_HEIGHT_PX,
      tickerPx: DEFAULT_PHONE_TICKER_HEIGHT_PX + 21,
    });
    expect(withSafeArea.clear3dFraction).toBeGreaterThanOrEqual(LANDSCAPE_MIN_CLEAR_3D_FRACTION);

    // OrreryViewport reads live --hud-top / --hud-ticker-height (closed dock) and re-frames once on orrery:hud-metrics
    const viewportSrc = readProjectFile('src/components/OrreryViewport.tsx');
    expect(viewportSrc).toContain("rootStyle.getPropertyValue('--hud-top')");
    expect(viewportSrc).toContain("rootStyle.getPropertyValue('--hud-ticker-height')");
    expect(viewportSrc).toContain(
      "window.addEventListener('orrery:hud-metrics', handleHudMetricsOpeningRefit)"
    );
    expect(viewportSrc).toContain(
      "window.removeEventListener('orrery:hud-metrics', handleHudMetricsOpeningRefit)"
    );
  });

  it('(d) renders the landscape Hide / Show Controls control as a 44 pt chevron attached to the bar right end (never over the 3D view centre)', () => {
    const dockSrc = readProjectFile('src/components/BottomControlDock.tsx');

    // Centered top tab is skipped when landscape phone dock is open; right-aligned when collapsed
    expect(dockSrc).toContain('{(!isPhoneLandscape || dockCollapsed) && (');
    expect(dockSrc).toContain("className={`flex ${isPhoneLandscape ? 'justify-end' : 'justify-center'}`}");

    // Right-end 44x44 chevron button sits inside dock-line-1 after DockMenuBar with preserved aria-label
    const line1Start = dockSrc.indexOf('data-testid="dock-line-1"');
    const scrollAreaStart = dockSrc.indexOf('id="bottom-control-dock-scroll-area"', line1Start);
    const line1Src = dockSrc.slice(line1Start, scrollAreaStart);
    const menuBarIdx = line1Src.indexOf('<DockMenuBar');
    const toggleIdx = line1Src.indexOf('data-testid="dock-landscape-toggle-tab"');
    expect(menuBarIdx).toBeGreaterThan(-1);
    expect(toggleIdx).toBeGreaterThan(menuBarIdx);
    const toggleSlice = line1Src.slice(toggleIdx, toggleIdx + 480);
    expect(toggleSlice).toContain('aria-label="Hide Controls"');
    expect(toggleSlice).toContain('h-[44px] w-[44px] min-h-[44px] min-w-[44px]');
    expect(toggleSlice).toContain('aria-controls="bottom-control-dock-panel"');
    expect(dockSrc).toContain("aria-label={dockCollapsed ? 'Show Controls' : 'Hide Controls'}");
    expect(dockSrc).toContain("const tabHeight = tabEl ? tabEl.offsetHeight : 0;");
  });

  it('(e) shows "Alerts off" with BellOff icon and >= 4.5:1 contrast when muted, and "Alerts · N" when on', () => {
    const mutedHtml = renderToStaticMarkup(
      React.createElement(OrbitalEventTicker, {
        systemLabel: 'Sol System',
        events: [],
        activeEclipses: [],
        currentSimDays: 0,
        transitAlertSettings: { ...DEFAULT_TRANSIT_ALERT_SETTINGS, enabled: false },
        activeTransitAlertCount: 2,
        formatEpochDate: () => '2026-12-23',
        onJumpToEvent: vi.fn(),
        onOpenTransitLog: vi.fn(),
        onToggleFastForwardPanel: vi.fn(),
        onUpdateTransitAlertSettings: vi.fn(),
      })
    );
    expect(mutedHtml).toContain('<span>Alerts off</span>');
    expect(mutedHtml).toContain('title="Alerts are off, tap to turn on"');
    expect(mutedHtml).toContain('lucide-bell-off');
    expect(mutedHtml).toContain('text-slate-100');
    expect(mutedHtml).toContain('bg-slate-900/95');
    expect(mutedHtml).not.toContain('· 2');

    // Tailwind slate-100 (#f1f5f9) on slate-900 (#0f172a) exceeds 4.5:1 WCAG contrast (and even over slate-800 #1e293b)
    expect(contrastRatio('#f1f5f9', '#0f172a')).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio('#f1f5f9', '#1e293b')).toBeGreaterThanOrEqual(4.5);

    const activeHtml = renderToStaticMarkup(
      React.createElement(OrbitalEventTicker, {
        systemLabel: 'Sol System',
        events: [],
        activeEclipses: [],
        currentSimDays: 0,
        transitAlertSettings: { ...DEFAULT_TRANSIT_ALERT_SETTINGS, enabled: true },
        activeTransitAlertCount: 2,
        formatEpochDate: () => '2026-12-23',
        onJumpToEvent: vi.fn(),
        onOpenTransitLog: vi.fn(),
        onToggleFastForwardPanel: vi.fn(),
        onUpdateTransitAlertSettings: vi.fn(),
      })
    );
    expect(activeHtml).toContain('<span>Alerts</span>');
    expect(activeHtml).toContain('· 2');
    expect(activeHtml).toContain('lucide-bell');
    expect(activeHtml).not.toContain('Alerts off');
  });
});
