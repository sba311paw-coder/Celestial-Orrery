import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { HudBottomSheet } from '../../components/HudBottomSheet';
import {
  getHudLayout,
  getScrollCue,
  HUD_SHEET_COLLAPSED_HEIGHT_PX,
  SCROLL_CUE_BOTTOM_FADE_HEIGHT_PX,
  SCROLL_CUE_FADE_HEIGHT_PX,
  SCROLL_THUMB_COLOR,
  SCROLL_TRACK_COLOR,
  SCROLL_TRACK_WIDTH_PX,
} from '../hudLayout';

const ROOT = path.resolve(__dirname, '../../..');
const readSrc = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

describe('prompt 26f19: unclipped solid More below button, 64 px fade, body padding, and teal scroll track', () => {
  it('(a) keeps scroll body fully inside both upright and sideways panels with safe-area padding when reaching screen bottom', () => {
    const sheetSrc = readSrc('src/components/HudBottomSheet.tsx');
    // Both sideways and upright body wrappers use flex-1 min-h-0 with maxHeight: '100%'
    // so overlays positioned from bottom never get sliced off by border or safe-area insets
    expect(sheetSrc).toContain('className="relative flex-1 min-h-0 w-full"');
    expect(sheetSrc).toContain('className="relative flex-1 min-h-0 w-full overflow-hidden"');
    expect(sheetSrc).toContain("maxHeight: '100%'");

    // Panel reaching screen bottom pads by env(safe-area-inset-bottom)
    expect(sheetSrc).toContain('const reachesScreenBottom = hudBottomPx <= 0;');
    expect(sheetSrc).toContain("? 'env(safe-area-inset-bottom, 0px)'");

    // Sideways side panel at 812x265 reaches screen bottom (bottom: 0px) and never clips border/safe-area
    const sideHtml = renderToStaticMarkup(
      React.createElement(HudBottomSheet, {
        title: 'Earth',
        snap: 'full',
        onChangeSnap: vi.fn(),
        viewportWidthPx: 812,
        viewportHeightPx: 265,
        hudTopPx: 44,
        hudBottomPx: 0,
        reducedMotion: true,
        chips: [{ id: 'moonPhases', label: 'Earth Moons', accentColor: '#38bdf8', onSelect: vi.fn() }],
        onCloseActive: vi.fn(),
        closeLabel: 'Close Earth',
        bottomRowVisible: false,
        children: React.createElement('div', null, 'Positions: NASA JPL Horizons 2026-01-01 – 2029-01-01'),
      })
    );
    expect(sideHtml).toContain('bottom:0px');
    expect(sideHtml).toContain('max-height:100%');
    expect(sideHtml).toContain(`height:${265 - 44 - HUD_SHEET_COLLAPSED_HEIGHT_PX}px`);

    // Upright bottom sheet at 390x844
    const uprightHtml = renderToStaticMarkup(
      React.createElement(HudBottomSheet, {
        title: 'Earth',
        snap: 'half',
        onChangeSnap: vi.fn(),
        viewportWidthPx: 390,
        viewportHeightPx: 844,
        hudTopPx: 44,
        hudBottomPx: 44,
        reducedMotion: true,
        chips: [],
        onCloseActive: vi.fn(),
        closeLabel: 'Close Earth',
        bottomRowVisible: true,
        children: React.createElement('div', null, 'Orbital Period 365.25 d'),
      })
    );
    expect(uprightHtml).toContain('data-hud-sheet-layout="bottom-sheet"');
    expect(uprightHtml).toContain('max-height:100%');
  });

  it('(b) removed the round More below button in 26f21 so only the single header fold arrow remains', () => {
    const sheetSrc = readSrc('src/components/HudBottomSheet.tsx');
    expect(sheetSrc).not.toContain('hud-sheet-more-below');
    expect(sheetSrc).not.toContain('aria-label="More below"');
  });

  it('(c) places a soft bottom fade so underlying controls stay readable', () => {
    expect(SCROLL_CUE_BOTTOM_FADE_HEIGHT_PX).toBe(24);
    expect(SCROLL_CUE_FADE_HEIGHT_PX).toBe(16);

    const sheetSrc = readSrc('src/components/HudBottomSheet.tsx');
    expect(sheetSrc).toContain('data-testid="hud-sheet-scroll-fade-bottom"');
    expect(sheetSrc).toContain(
      '`calc(${SCROLL_CUE_BOTTOM_FADE_HEIGHT_PX}px + env(safe-area-inset-bottom, 0px))`'
    );
    expect(sheetSrc).toContain('`${SCROLL_CUE_BOTTOM_FADE_HEIGHT_PX}px`');
    expect(sheetSrc).toContain("'linear-gradient(to top, rgba(10, 15, 28, 0.72), transparent)'");
  });

  it('(d) pads the scroll body bottom by safe-area-inset-bottom when reaching screen bottom', () => {
    const sheetSrc = readSrc('src/components/HudBottomSheet.tsx');
    expect(sheetSrc).toContain('const scrollBodyBottomPadCss = reachesScreenBottom');
    expect(sheetSrc).toContain("? 'env(safe-area-inset-bottom, 0px)'");
    expect(sheetSrc).toContain('paddingBottom: isFolded ? undefined : scrollBodyBottomPadCss');
  });

  it('(e) draws the 4 px rounded custom scroll track in teal-400 (#2dd4bf) at 85% thumb / 18% track in both orientations', () => {
    expect(SCROLL_TRACK_WIDTH_PX).toBe(4);
    expect(SCROLL_THUMB_COLOR).toBe('rgba(45, 212, 191, 0.85)');
    expect(SCROLL_TRACK_COLOR).toBe('rgba(45, 212, 191, 0.18)');

    const sheetSrc = readSrc('src/components/HudBottomSheet.tsx');
    expect(sheetSrc).toContain('width: `${SCROLL_TRACK_WIDTH_PX}px`');
    expect(sheetSrc).toContain('backgroundColor: SCROLL_TRACK_COLOR');
    expect(sheetSrc).toContain('backgroundColor: SCROLL_THUMB_COLOR');
    expect(sheetSrc).toContain('rounded-full');
    expect(sheetSrc).toContain('renderScrollOverlays(true)');
    expect(sheetSrc).toContain('renderScrollOverlays(!isFolded)');
  });

  it('(f) preserves 26f18 scroll cue rules, leaves iPad and desktop unchanged, and keeps main entry chunk < 1.4 MB', () => {
    expect(getScrollCue({ scrollTop: 0, clientHeight: 200, scrollHeight: 600 })).toEqual({
      showBottomFade: true,
      showTopFade: false,
    });
    expect(getScrollCue({ scrollTop: 392, clientHeight: 200, scrollHeight: 600 })).toEqual({
      showBottomFade: false,
      showTopFade: true,
    });
    expect(getHudLayout(820, 1180).mode).toBe('tablet-single');
    expect(getHudLayout(1180, 820).mode).toBe('desktop');

    const assetsDir = path.join(ROOT, 'dist', 'assets');
    if (fs.existsSync(assetsDir)) {
      const entry = fs.readdirSync(assetsDir).find((f) => /^index-.*\.js$/.test(f));
      if (entry) {
        expect(fs.statSync(path.join(assetsDir, entry)).size).toBeLessThan(1_400_000);
      }
    }
  });
});
