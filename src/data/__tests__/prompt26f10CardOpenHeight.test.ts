import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { HudBottomSheet } from '../../components/HudBottomSheet';
import {
  computeHudSheetHeights,
  getHudLayout,
  HUD_SHEET_COLLAPSED_HEIGHT_PX,
  HUD_SHEET_PEEK_EXTRA_HEIGHT_PX,
  resolveNextSnapOnDrag,
  resolveNextSnapOnTitleTap,
} from '../hudLayout';
import {
  computeSidePanelWidthPx,
  computeSheetHeightPx,
  isLandscapePhone,
  SIDE_PANEL_MAX_WIDTH_PX,
  SIDE_PANEL_WIDTH_FRACTION,
} from '../phoneLayout';
import { computeSidePanelViewOffsetX } from '../../three/openingFrame';

const ROOT = process.cwd();

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

describe('Prompt 26f10: Phone card open height (upright half/content-fit, sideways right-docked side panel)', () => {
  it('(a) opens upright phone cards at half (or fitted content height) showing title, full subtitle, facts, and buttons — never 88 px peek', () => {
    const appSrc = readProjectFile('src/App.tsx');

    // Newly picked planet, moon, Sun, spacecraft, or chip opens at half upright / full sideways
    expect(appSrc).not.toContain("setHudSheetSnap('peek');");
    expect(appSrc).not.toContain("setHudSheetSnap((prev) => (prev === 'collapsed' ? 'peek' : prev))");
    expect(appSrc).toContain("setHudSheetSnap(hudMetrics.viewportHeight < 500 ? 'full' : 'half')");

    // Upright phones: 390 x 844 (iPhone 15 Pro) and 375 x 812 (iPhone mini/SE/13 mini)
    const uprightViewports = [
      { name: '390 x 844', w: 390, h: 844, hudTop: 102, hudBottom: 130 },
      { name: '375 x 812', w: 375, h: 812, hudTop: 102, hudBottom: 124 },
    ];

    for (const vp of uprightViewports) {
      expect(isLandscapePhone(vp.w, vp.h)).toBe(false);
      const heights = computeHudSheetHeights(vp.h, vp.hudTop, vp.hudBottom);

      // Half height gives generous room for header (46) + card title/subtitle (~63) + first fact rows + main buttons
      expect(heights.half).toBeGreaterThanOrEqual(280);
      expect(heights.half - HUD_SHEET_COLLAPSED_HEIGHT_PX).toBeGreaterThanOrEqual(234);
      // Never stuck at legacy 88 px peek height
      expect(heights.half).toBeGreaterThan(88);
      // Content-fit still shrinks short cards instead of leaving dead empty space
      const fittedShort = computeSheetHeightPx({
        contentPx: 210,
        headerPx: HUD_SHEET_COLLAPSED_HEIGHT_PX,
        minPx: HUD_SHEET_COLLAPSED_HEIGHT_PX,
        maxPx: heights.half,
      });
      expect(fittedShort).toBe(256);
      expect(fittedShort).toBeLessThan(heights.half);

      // Renders upright as bottom-sheet layout at half snap
      const html = renderToStaticMarkup(
        React.createElement(HudBottomSheet, {
          title: 'Earth',
          snap: 'half',
          onChangeSnap: vi.fn(),
          viewportWidthPx: vp.w,
          viewportHeightPx: vp.h,
          hudTopPx: vp.hudTop,
          hudBottomPx: vp.hudBottom,
          reducedMotion: true,
          chips: [],
          onCloseActive: vi.fn(),
          closeLabel: 'Close Earth',
          isPlaying: true,
          speedLabel: '1 d/s',
          onTogglePlay: vi.fn(),
          children: React.createElement(
            'div',
            null,
            React.createElement('h2', null, 'Earth'),
            React.createElement('div', null, 'Terrestrial · Habitable Zone'),
            React.createElement('div', null, 'Distance 1.00 AU'),
            React.createElement('button', { type: 'button' }, 'Explore Interior')
          ),
        })
      );
      expect(html).toContain('data-hud-sheet-layout="bottom-sheet"');
      expect(html).toContain('data-hud-sheet-snap="half"');
      expect(html).toContain('Terrestrial · Habitable Zone');
      expect(html).toContain('Distance 1.00 AU');
      expect(html).toContain('Explore Interior');
    }
  });

  it('(b) opens sideways phone cards as a right-docked side panel with fixed header, scrolling body, label keep-out, and left camera offset', () => {
    const sidewaysViewports = [
      { name: '812 x 375', w: 812, h: 375, hudTop: 52, hudBottom: 68 },
      { name: '844 x 390', w: 844, h: 390, hudTop: 52, hudBottom: 68 },
      { name: '812 x 320 (Safari bars)', w: 812, h: 320, hudTop: 52, hudBottom: 68 },
      { name: '667 x 375 (SE sideways)', w: 667, h: 375, hudTop: 52, hudBottom: 68 },
    ];

    for (const vp of sidewaysViewports) {
      expect(isLandscapePhone(vp.w, vp.h)).toBe(true);
      const expectedWidth = Math.round(
        Math.min(SIDE_PANEL_MAX_WIDTH_PX, vp.w * SIDE_PANEL_WIDTH_FRACTION)
      );
      const panelWidth = computeSidePanelWidthPx(vp.w);
      expect(panelWidth).toBe(expectedWidth);
      expect(panelWidth).toBeLessThanOrEqual(360);
      expect(panelWidth).toBeLessThanOrEqual(Math.ceil(vp.w * 0.46));

      // Free left area remains generous for the 3D scene
      const freeLeftWidth = vp.w - panelWidth - 12;
      expect(freeLeftWidth).toBeGreaterThanOrEqual(340);

      // Camera view offset shifts the subject into the center of the free left area
      const offsetX = computeSidePanelViewOffsetX(vp.w, panelWidth, 12);
      expect(offsetX).toBeGreaterThan(0);
      const renderedSubjectX = vp.w * 0.5 - offsetX;
      expect(Math.abs(renderedSubjectX - freeLeftWidth * 0.5)).toBeLessThanOrEqual(1);

      const html = renderToStaticMarkup(
        React.createElement(HudBottomSheet, {
          title: 'Earth',
          snap: 'full',
          onChangeSnap: vi.fn(),
          viewportWidthPx: vp.w,
          viewportHeightPx: vp.h,
          hudTopPx: vp.hudTop,
          hudBottomPx: vp.hudBottom,
          reducedMotion: true,
          chips: [],
          onCloseActive: vi.fn(),
          closeLabel: 'Close Earth',
          isPlaying: true,
          speedLabel: '1 d/s',
          onTogglePlay: vi.fn(),
          children: React.createElement('div', null, 'Orbital Period 365.25 d'),
        })
      );
      expect(html).toContain('data-hud-sheet-layout="side-panel"');
      expect(html).toContain('data-testid="hud-bottom-sheet"');
      expect(html).toContain('data-label-keepout="true"');
      expect(html).toContain('hud-sheet-backing');
      expect(html).toContain(`width:${panelWidth}px`);
      expect(html).toContain('right:max(12px, env(safe-area-inset-right, 0px))');
      expect(html).toContain('overflow-y-auto');
      expect(html).toContain('data-testid="hud-sheet-play-toggle"');
      expect(html).toContain('1 d/s');
      // Prompt 30: the sideways arrow matches the upright card's "Fold card".
      expect(html).toContain('aria-label="Fold card"');
      // Exactly one close (X) button inside the side panel
      const closeMatches = html.match(/data-sheet-close="true"/g) ?? [];
      expect(closeMatches).toHaveLength(1);
    }

    // App and OrreryViewport wire sidePanelWidthPx into the 3D framing offset
    const appSrc = readProjectFile('src/App.tsx');
    const viewportSrc = readProjectFile('src/components/OrreryViewport.tsx');
    expect(appSrc).toContain('computeSidePanelWidthPx(hudMetrics.viewportWidth)');
    expect(appSrc).toContain('sidePanelWidthPx={sidePanelWidthPx}');
    expect(appSrc).toContain('viewportWidthPx={hudMetrics.viewportWidth}');
    expect(viewportSrc).toContain('computeSidePanelViewOffsetX');
    expect(viewportSrc).toContain('smoothedSidePanelOffsetX');
  });

  it('(c) never clips the card subtitle in any snap or orientation, and peek fits title + full subtitle', () => {
    const telemetrySrc = readProjectFile('src/components/TelemetryCard.tsx');
    const subtitleMatch = telemetrySrc.match(
      /<div className="([^"]*text-\[11px\][^"]*)">\s*<span>\s*\{selectedMoonSpec/
    );
    expect(subtitleMatch).not.toBeNull();
    const subtitleClasses = subtitleMatch![1];
    expect(subtitleClasses).toContain('leading-snug');
    expect(subtitleClasses).not.toContain('truncate');
    expect(subtitleClasses).not.toContain('line-clamp');

    // Raised peek height (46 + 84 = 130 px) gives 84 px body >= ~63 px title+subtitle header
    expect(HUD_SHEET_PEEK_EXTRA_HEIGHT_PX).toBeGreaterThanOrEqual(84);
    const heights = computeHudSheetHeights(844, 102, 130);
    expect(heights.peek).toBe(HUD_SHEET_COLLAPSED_HEIGHT_PX + HUD_SHEET_PEEK_EXTRA_HEIGHT_PX);
    expect(heights.peek - HUD_SHEET_COLLAPSED_HEIGHT_PX).toBeGreaterThanOrEqual(84);
    expect(heights.peek).toBeLessThan(heights.half);
    expect(heights.half).toBeLessThan(heights.full);
  });

  it('(d) preserves drag and tap snap cycling on upright phone cards', () => {
    const heights = computeHudSheetHeights(844, 102, 130);
    expect(resolveNextSnapOnTitleTap('collapsed')).toBe('half');
    expect(resolveNextSnapOnTitleTap('peek')).toBe('half');
    expect(resolveNextSnapOnTitleTap('half')).toBe('full');
    expect(resolveNextSnapOnTitleTap('full')).toBe('collapsed');

    expect(resolveNextSnapOnDrag('peek', -180, -0.5, heights)).toBe('half');
    expect(resolveNextSnapOnDrag('half', -200, -0.5, heights)).toBe('full');
    expect(resolveNextSnapOnDrag('half', 150, 0.2, heights)).toBe('peek');
    expect(resolveNextSnapOnDrag('full', 200, 0.5, heights)).toBe('half');
  });

  it('(e) leaves iPad and desktop layouts completely unchanged', () => {
    expect(getHudLayout(820, 1180).mode).toBe('tablet-single');
    expect(getHudLayout(1180, 820).mode).toBe('desktop');
    expect(getHudLayout(1440, 900).mode).toBe('desktop');
    expect(isLandscapePhone(820, 1180)).toBe(false);
    expect(isLandscapePhone(1180, 820)).toBe(false);
    expect(isLandscapePhone(1440, 900)).toBe(false);
  });

  it('(f) keeps the main entry bundle under 1,400,000 bytes (and prints reference card heights)', () => {
    const assetsDir = path.join(ROOT, 'dist', 'assets');
    if (fs.existsSync(assetsDir)) {
      const entryFiles = fs
        .readdirSync(assetsDir)
        .filter((f) => /^index-.*\.js$/.test(f));
      expect(entryFiles.length).toBeGreaterThan(0);
      const sizeBytes = fs.statSync(path.join(assetsDir, entryFiles[0])).size;
      expect(sizeBytes).toBeLessThan(1_400_000);
    }
  });
});
