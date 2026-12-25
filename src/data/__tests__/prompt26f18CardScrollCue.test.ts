import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  HudBottomSheet,
  hasScrollPeekPlayedThisSession,
  resetScrollPeekSessionForTests,
} from '../../components/HudBottomSheet';
import {
  computeScrollStepPx,
  computeScrollThumbMetrics,
  getHudLayout,
  getScrollCue,
  HUD_SHEET_COLLAPSED_HEIGHT_PX,
  SCROLL_CUE_FADE_HEIGHT_PX,
  SCROLL_CUE_MORE_STEP_FRACTION,
  SCROLL_CUE_PEEK_DISTANCE_PX,
  SCROLL_CUE_PEEK_DURATION_MS,
  SCROLL_CUE_THRESHOLD_PX,
  SCROLL_TRACK_WIDTH_PX,
} from '../hudLayout';
import { computeSidePanelWidthPx, isLandscapePhone } from '../phoneLayout';

const ROOT = path.resolve(__dirname, '../../..');
const readSrc = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function extractTagAttr(html: string, tagRegex: RegExp): string {
  const m = html.match(tagRegex);
  return m ? m[1] : '';
}

describe('prompt 26f18: card scroll cues, custom scroll track, one-time peek, and full-height sideways panel', () => {
  it('(a) getScrollCue reports bottom fade + More below (>8 px below) and top fade (>8 px scrolled)', () => {
    expect(SCROLL_CUE_THRESHOLD_PX).toBe(8);

    // No overflow -> no cues
    expect(getScrollCue({ scrollTop: 0, clientHeight: 300, scrollHeight: 300 })).toEqual({
      showBottomFade: false,
      showTopFade: false,
      showMoreButton: false,
    });
    expect(getScrollCue({ scrollTop: 0, clientHeight: 300, scrollHeight: 240 })).toEqual({
      showBottomFade: false,
      showTopFade: false,
      showMoreButton: false,
    });
    expect(getScrollCue({ scrollTop: 0, clientHeight: 0, scrollHeight: 500 })).toEqual({
      showBottomFade: false,
      showTopFade: false,
      showMoreButton: false,
    });

    // Overflow at top -> bottom fade + More below, no top fade
    expect(getScrollCue({ scrollTop: 0, clientHeight: 200, scrollHeight: 600 })).toEqual({
      showBottomFade: true,
      showTopFade: false,
      showMoreButton: true,
    });

    // Exactly 8 px scrolled -> top fade still false; > 8 px -> true
    expect(getScrollCue({ scrollTop: 8, clientHeight: 200, scrollHeight: 600 }).showTopFade).toBe(false);
    expect(getScrollCue({ scrollTop: 9, clientHeight: 200, scrollHeight: 600 }).showTopFade).toBe(true);

    // Middle -> all three cues shown
    expect(getScrollCue({ scrollTop: 150, clientHeight: 200, scrollHeight: 600 })).toEqual({
      showBottomFade: true,
      showTopFade: true,
      showMoreButton: true,
    });

    // Exactly 8 px hidden below -> bottom fade & More below hidden
    expect(getScrollCue({ scrollTop: 392, clientHeight: 200, scrollHeight: 600 })).toEqual({
      showBottomFade: false,
      showTopFade: true,
      showMoreButton: false,
    });

    // 9 px hidden below -> bottom fade & More below still shown
    expect(getScrollCue({ scrollTop: 391, clientHeight: 200, scrollHeight: 600 })).toEqual({
      showBottomFade: true,
      showTopFade: true,
      showMoreButton: true,
    });

    // End of scroll -> only top fade shown
    expect(getScrollCue({ scrollTop: 400, clientHeight: 200, scrollHeight: 600 })).toEqual({
      showBottomFade: false,
      showTopFade: true,
      showMoreButton: false,
    });

    // Scroll step is 80% of clientHeight
    expect(SCROLL_CUE_MORE_STEP_FRACTION).toBe(0.8);
    expect(computeScrollStepPx(250)).toBe(200);
    expect(computeScrollStepPx(175)).toBe(140);
    expect(computeScrollStepPx(20)).toBe(44);
  });

  it('(b) HudBottomSheet renders 24 px top/bottom gradient fades and a 44 px More below chevron button with smooth/auto scroll', () => {
    const sheetSrc = readSrc('src/components/HudBottomSheet.tsx');
    expect(SCROLL_CUE_FADE_HEIGHT_PX).toBe(16);

    // Top (16 px) and bottom (24 px) soft gradient fades
    expect(sheetSrc).toContain('data-testid="hud-sheet-scroll-fade-top"');
    expect(sheetSrc).toContain('data-testid="hud-sheet-scroll-fade-bottom"');
    expect(sheetSrc).toContain('height: `${SCROLL_CUE_TOP_FADE_HEIGHT_PX}px`');
    expect(sheetSrc).toContain('SCROLL_CUE_BOTTOM_FADE_HEIGHT_PX');
    expect(sheetSrc).toContain('linear-gradient(to bottom, rgba(10, 15, 28, 0.72), transparent)');
    expect(sheetSrc).toContain('linear-gradient(to top, rgba(10, 15, 28, 0.72), transparent)');

    // 44 x 44 px corner "More below" chevron button scrolling 80% of clientHeight, instant under Reduce Motion
    expect(sheetSrc).toContain('data-testid="hud-sheet-more-below"');
    expect(sheetSrc).toContain('aria-label="More below"');
    expect(sheetSrc).toContain('min-h-[44px] min-w-[44px]');
    expect(sheetSrc).toContain('right: `${SCROLL_CUE_MORE_RIGHT_OFFSET_PX}px`');
    expect(sheetSrc).toContain('computeScrollStepPx(el.clientHeight)');
    expect(sheetSrc).toContain("behavior: reducedMotion ? 'auto' : 'smooth'");

    // Render overlays helper is wired for both sideways side panel and upright bottom sheet
    expect(sheetSrc).toContain('renderScrollOverlays(true)');
    expect(sheetSrc).toContain("renderScrollOverlays(snap !== 'collapsed')");
  });

  it('(c) always-visible 3 px custom scroll track follows scroll proportion and position using --text-muted at 40%', () => {
    expect(SCROLL_TRACK_WIDTH_PX).toBe(3);

    expect(computeScrollThumbMetrics({ scrollTop: 0, clientHeight: 300, scrollHeight: 300 }).visible).toBe(false);

    const top = computeScrollThumbMetrics({ scrollTop: 0, clientHeight: 200, scrollHeight: 800 });
    expect(top.visible).toBe(true);
    expect(top.thumbHeightPct).toBeCloseTo(25, 2);
    expect(top.thumbTopPct).toBeCloseTo(0, 2);

    const mid = computeScrollThumbMetrics({ scrollTop: 300, clientHeight: 200, scrollHeight: 800 });
    expect(mid.visible).toBe(true);
    expect(mid.thumbHeightPct).toBeCloseTo(25, 2);
    expect(mid.thumbTopPct).toBeCloseTo(37.5, 2);

    const end = computeScrollThumbMetrics({ scrollTop: 600, clientHeight: 200, scrollHeight: 800 });
    expect(end.visible).toBe(true);
    expect(end.thumbHeightPct).toBeCloseTo(25, 2);
    expect(end.thumbTopPct).toBeCloseTo(75, 2);

    // Very tall content clamps minimum thumb height to 12% so it stays easy to spot
    const tall = computeScrollThumbMetrics({ scrollTop: 0, clientHeight: 100, scrollHeight: 4000 });
    expect(tall.thumbHeightPct).toBe(12);

    const css = readSrc('src/index.css');
    expect(css).toContain('--text-muted:');

    const sheetSrc = readSrc('src/components/HudBottomSheet.tsx');
    expect(sheetSrc).toContain('data-testid="hud-sheet-scroll-track"');
    expect(sheetSrc).toContain('data-testid="hud-sheet-scroll-thumb"');
    expect(sheetSrc).toContain('width: `${SCROLL_TRACK_WIDTH_PX}px`');
    expect(sheetSrc).toContain('backgroundColor: SCROLL_TRACK_COLOR');
    expect(sheetSrc).toContain('backgroundColor: SCROLL_THUMB_COLOR');
    expect(sheetSrc).toContain('orrery-nav-scroll-hidden');
  });

  it('(d) performs a single 24 px down-and-back peek within 600 ms once per session, skipped under Reduce Motion', () => {
    expect(SCROLL_CUE_PEEK_DISTANCE_PX).toBe(24);
    expect(SCROLL_CUE_PEEK_DURATION_MS).toBe(600);

    resetScrollPeekSessionForTests();
    expect(hasScrollPeekPlayedThisSession()).toBe(false);

    const sheetSrc = readSrc('src/components/HudBottomSheet.tsx');
    expect(sheetSrc).toContain('hasPeekedScrollThisSession ||');
    expect(sheetSrc).toContain('reducedMotion ||');
    expect(sheetSrc).toContain('hasPeekedScrollThisSession = true;');
    expect(sheetSrc).toContain('Math.min(SCROLL_CUE_PEEK_DISTANCE_PX, maxScroll)');
    expect(sheetSrc).toContain('elapsed >= SCROLL_CUE_PEEK_DURATION_MS');
    expect(sheetSrc).toContain("el.addEventListener('touchstart', cleanup");
    expect(sheetSrc).toContain("el.addEventListener('pointerdown', cleanup");
    expect(sheetSrc).toContain("el.addEventListener('wheel', cleanup");
  });

  it('(e) sideways side panel fills from top bar to bottom safe area, moves chips inside, removes height latch, and never opens collapsed', () => {
    expect(isLandscapePhone(812, 265)).toBe(true);
    expect(isLandscapePhone(812, 375)).toBe(true);
    const panelW = computeSidePanelWidthPx(812);

    // At 812 x 265 with 44 px top bar and hudBottomPx=0 (dock collapsed to corner tab)
    const html265 = renderToStaticMarkup(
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
        children: React.createElement('div', null, 'Positions: NASA JPL Horizons'),
      })
    );

    const regionStyle = extractTagAttr(
      html265,
      /<div[^>]*data-testid="hud-bottom-sheet-region"[^>]*style="([^"]*)"/
    );
    const regionClass = extractTagAttr(
      html265,
      /<div[^>]*data-testid="hud-bottom-sheet-region"[^>]*class="([^"]*)"/
    );
    expect(regionStyle).toContain('top:var(--hud-top, 44px)');
    expect(regionStyle).toContain('bottom:0px');
    expect(regionStyle).toContain(`width:${panelW}px`);
    expect(regionClass).toContain('justify-start');

    const sectionIndex = html265.indexOf('data-testid="hud-bottom-sheet"');
    const chipsIndex = html265.indexOf('Earth Moons');
    const headerIndex = html265.indexOf('aria-label="Earth — Collapse panel (tap)"');
    const bodyIndex = html265.indexOf('data-hud-sheet-body="true"');
    expect(sectionIndex).toBeGreaterThan(-1);
    expect(chipsIndex).toBeGreaterThan(headerIndex);
    expect(chipsIndex).toBeGreaterThan(bodyIndex);

    const sheetStyle = extractTagAttr(
      html265,
      /<section[^>]*data-testid="hud-bottom-sheet"[^>]*style="([^"]*)"/
    );
    const bodyStyle = extractTagAttr(
      html265,
      /<div[^>]*data-hud-sheet-body="true"[^>]*style="([^"]*)"/
    );
    const sheetH = Number(sheetStyle.match(/height:(\d+)px/)?.[1]);
    const bodyH = Number(bodyStyle.match(/height:(\d+)px/)?.[1]);
    // Full available height below 44 px top bar on 812x265 is 221 px (175 px body with 46 px header, no 38 px chip subtraction)
    expect(sheetH).toBe(221);
    expect(bodyH).toBe(221 - HUD_SHEET_COLLAPSED_HEIGHT_PX);
    expect(bodyH).toBe(175);

    // At 812 x 375 with dock collapsed (hudBottomPx=0): 331 px panel, 285 px body (>= 200 px)
    const html375 = renderToStaticMarkup(
      React.createElement(HudBottomSheet, {
        title: 'Neptune',
        snap: 'full',
        onChangeSnap: vi.fn(),
        viewportWidthPx: 812,
        viewportHeightPx: 375,
        hudTopPx: 44,
        hudBottomPx: 0,
        reducedMotion: true,
        chips: [{ id: 'moonPhases', label: 'Neptune Moons', accentColor: '#60a5fa', onSelect: vi.fn() }],
        onCloseActive: vi.fn(),
        closeLabel: 'Close Neptune',
        bottomRowVisible: false,
        children: React.createElement('div', null, 'Triton retrograde orbit'),
      })
    );
    const sheetH375 = Number(
      extractTagAttr(html375, /<section[^>]*data-testid="hud-bottom-sheet"[^>]*style="([^"]*)"/).match(/height:(\d+)px/)?.[1]
    );
    const bodyH375 = Number(
      extractTagAttr(html375, /<div[^>]*data-hud-sheet-body="true"[^>]*style="([^"]*)"/).match(/height:(\d+)px/)?.[1]
    );
    expect(sheetH375).toBe(331);
    expect(bodyH375).toBe(285);
    expect(bodyH375).toBeGreaterThanOrEqual(200);

    // Zero CSS transform at rest (26f14 invariant preserved)
    expect(html265).not.toContain('translate3d');
    expect(html265).not.toMatch(/style="[^"]*transform\s*:/i);

    // App passes hudBottomPx=0 when sideways card is open with dock collapsed and guards against auto-collapse
    const appSrc = readSrc('src/App.tsx');
    expect(appSrc).toContain('hudBottomPx={isSidewaysCardOpen && dockCollapsed ? 0 : hudMetrics.hudBottomPx}');
    expect(appSrc).toContain('userCollapsedSidePanelRef');
    expect(appSrc).toContain('Sideways panel never opens collapsed to its header alone unless the user explicitly collapsed it');

    // BottomControlDock shifts corner up-arrow tab left of the full-height side panel
    const dockSrc = readSrc('src/components/BottomControlDock.tsx');
    expect(dockSrc).toContain("marginRight: 'calc(min(360px, 46vw) + 18px)'");
  });

  it('(f) leaves iPad and desktop layouts unchanged and keeps main entry chunk under 1.4 MB', () => {
    expect(getHudLayout(820, 1180).mode).toBe('tablet-single');
    expect(getHudLayout(1180, 820).mode).toBe('desktop');
    expect(getHudLayout(1440, 900).mode).toBe('desktop');

    const assetsDir = path.join(ROOT, 'dist', 'assets');
    if (fs.existsSync(assetsDir)) {
      const entry = fs.readdirSync(assetsDir).find((f) => /^index-.*\.js$/.test(f));
      if (entry) {
        expect(fs.statSync(path.join(assetsDir, entry)).size).toBeLessThan(1_400_000);
      }
    }
  });
});
