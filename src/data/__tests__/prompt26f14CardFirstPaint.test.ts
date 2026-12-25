import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { HudBottomSheet } from '../../components/HudBottomSheet';
import {
  computeHudSheetHeights,
  formatFitDebugSheetLine,
  getHudLayout,
  HUD_SHEET_COLLAPSED_HEIGHT_PX,
} from '../hudLayout';
import {
  PHONE_TWO_ROW_LANDSCAPE_BOTTOM_HEIGHT_PX,
  PHONE_TWO_ROW_PORTRAIT_BOTTOM_HEIGHT_PX,
  PHONE_TWO_ROW_TOP_HEIGHT_PX,
  computePhoneTwoRowBudget,
} from '../phoneLayout';
import { PHONE_CONTROLS_MAP } from '../phoneControlsMap';
import { declutterScreenLabels, boxesOverlapWithPadding } from '../../utils/labelDeclutter';

const ROOT = path.resolve(__dirname, '../../..');
const readSrc = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function extractTagAttr(html: string, tagRegex: RegExp): string {
  const m = html.match(tagRegex);
  return m ? m[1] : '';
}

describe('prompt 26f14: card first paint, height-based sheet, label declutter, compact tab bar', () => {
  it('(a) uses height-based positioning with no CSS transform at rest (translate3d only while dragging)', () => {
    const sheetSrc = readSrc('src/components/HudBottomSheet.tsx');
    expect(sheetSrc).not.toContain('settledBodyHeight');
    expect(sheetSrc).toMatch(/dragState\.active\s*\?\s*\{\s*transform:\s*`translate3d/);
    expect(sheetSrc).toContain('hud-sheet-height-anim');

    const css = readSrc('src/index.css');
    expect(css).toMatch(/\.hud-sheet-height-anim\s*\{[^}]*height\s+200ms/);
    const restingSurface = css.match(/\.hud-sheet-surface\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(restingSurface).not.toContain('will-change');
    expect(restingSurface).not.toContain('transform');

    // Upright bottom-sheet at rest has explicit height and NO transform anywhere on surface/sheet/body
    const uprightHtml = renderToStaticMarkup(
      React.createElement(HudBottomSheet, {
        title: 'Saturn',
        snap: 'half',
        onChangeSnap: vi.fn(),
        viewportWidthPx: 390,
        viewportHeightPx: 844,
        hudTopPx: 44,
        hudBottomPx: 44,
        reducedMotion: false,
        chips: [],
        onCloseActive: vi.fn(),
        isPlaying: true,
        speedLabel: '1 d/s',
        onTogglePlay: vi.fn(),
        children: React.createElement('div', null, 'Distance to Sun 9.3517 AU'),
      })
    );
    expect(uprightHtml).not.toContain('translate3d');
    expect(uprightHtml).not.toMatch(/style="[^"]*transform\s*:/i);

    const heights = computeHudSheetHeights(844, 44, 44);
    const unmeasuredExpectedSheet = Math.min(heights.half, HUD_SHEET_COLLAPSED_HEIGHT_PX + 220);
    const unmeasuredExpectedBody = unmeasuredExpectedSheet - HUD_SHEET_COLLAPSED_HEIGHT_PX;
    expect(uprightHtml).toContain(`height:${unmeasuredExpectedSheet}px`);
    expect(uprightHtml).toContain(`height:${unmeasuredExpectedBody}px`);
  });

  it('(b) keeps body height equal to visible sheet height minus header on every snap and viewport', () => {
    for (const vp of [
      { w: 390, h: 844, top: 44, bot: 44 },
      { w: 375, h: 812, top: 44, bot: 44 },
    ]) {
      const heights = computeHudSheetHeights(vp.h, vp.top, vp.bot);
      for (const snap of ['collapsed', 'peek', 'half', 'full'] as const) {
        const html = renderToStaticMarkup(
          React.createElement(HudBottomSheet, {
            title: 'Saturn',
            snap,
            onChangeSnap: vi.fn(),
            viewportWidthPx: vp.w,
            viewportHeightPx: vp.h,
            hudTopPx: vp.top,
            hudBottomPx: vp.bot,
            reducedMotion: true,
            chips: [],
            onCloseActive: vi.fn(),
            children: React.createElement('div', null, 'Orbital Velocity 9.83 km/s'),
          })
        );
        const sheetStyle = extractTagAttr(
          html,
          /<section[^>]*data-testid="hud-bottom-sheet"[^>]*style="([^"]*)"/
        );
        const bodyStyle = extractTagAttr(
          html,
          /<div[^>]*data-hud-sheet-body="true"[^>]*style="([^"]*)"/
        );
        const sheetH = Number(sheetStyle.match(/height:(\d+)px/)?.[1]);
        const bodyH = Number(bodyStyle.match(/height:(\d+)px/)?.[1]);
        expect(Number.isFinite(sheetH)).toBe(true);
        expect(Number.isFinite(bodyH)).toBe(true);
        expect(bodyH).toBe(sheetH - HUD_SHEET_COLLAPSED_HEIGHT_PX);
      }
      expect(heights.half).toBeGreaterThanOrEqual(300);
    }
  });

  it('(c) observes content with ResizeObserver and syncs body height via requestAnimationFrame with no resize event', () => {
    const sheetSrc = readSrc('src/components/HudBottomSheet.tsx');
    expect(sheetSrc).toContain('new ResizeObserver(() => {');
    expect(sheetSrc).toContain('requestAnimationFrame(() => {');
    expect(sheetSrc).toContain('observer.observe(el);');
    expect(sheetSrc).toContain('observer.observe(scrollBodyRef.current);');
    expect(sheetSrc).toContain('setMeasuredContentPx');
    expect(sheetSrc).not.toContain('setMeasuredSideSheetPx');
  });

  it('(d) renders sideways side panel at 812x375 with explicit body height >= 200 px and no transform', () => {
    const sideHtml = renderToStaticMarkup(
      React.createElement(HudBottomSheet, {
        title: 'Saturn',
        snap: 'full',
        onChangeSnap: vi.fn(),
        viewportWidthPx: 812,
        viewportHeightPx: 375,
        hudTopPx: 44,
        hudBottomPx: 44,
        reducedMotion: true,
        chips: [],
        onCloseActive: vi.fn(),
        isPlaying: true,
        speedLabel: '1 d/s',
        onTogglePlay: vi.fn(),
        children: React.createElement('div', null, 'Distance to Sun 9.3517 AU'),
      })
    );
    expect(sideHtml).not.toContain('translate3d');
    expect(sideHtml).not.toMatch(/style="[^"]*transform\s*:/i);
    expect(sideHtml).toContain('Distance to Sun 9.3517 AU');

    const sheetStyle = extractTagAttr(
      sideHtml,
      /<section[^>]*data-testid="hud-bottom-sheet"[^>]*style="([^"]*)"/
    );
    const bodyStyle = extractTagAttr(
      sideHtml,
      /<div[^>]*data-hud-sheet-body="true"[^>]*style="([^"]*)"/
    );
    const sheetH = Number(sheetStyle.match(/height:(\d+)px/)?.[1]);
    const bodyH = Number(bodyStyle.match(/height:(\d+)px/)?.[1]);
    expect(sheetH).toBe(287);
    expect(bodyH).toBe(241);
    expect(bodyH).toBeGreaterThanOrEqual(200);
  });

  it('(e) keeps craft labels >= 8 px clear of planet and moon labels, caps unselected crafts at 1 near a focused planet, and prioritizes moons over crafts', () => {
    const placements = declutterScreenLabels(
      [
        { id: 'body:saturn', x: 200, y: 300, width: 70, height: 24, priority: 1000, distance: 30, bypassCap: true },
        { id: 'moon:enceladus', x: 290, y: 300, width: 82, height: 22, priority: 620, distance: 31, bypassCap: true },
        // Cassini sits within 6 px of Enceladus -> must hide
        { id: 'nasa:cassini-huygens', x: 374, y: 300, width: 74, height: 24, priority: 520, distance: 30.5 },
        // Kepler has room far away -> can show as the 1 allowed craft
        { id: 'nasa:kepler', x: 80, y: 120, width: 70, height: 24, priority: 520, distance: 40 },
        // Juno also has room -> must hide because maxCraftLabels = 1
        { id: 'nasa:juno', x: 310, y: 120, width: 64, height: 24, priority: 520, distance: 42 },
      ],
      {
        paddingPx: 4,
        craftBodyClearancePx: 10,
        craftMoonClearancePx: 8,
        maxCraftLabels: 1,
        viewportWidth: 390,
        viewportHeight: 844,
        hudTopPx: 44,
        hudBottomPx: 44,
      }
    );

    expect(placements.get('body:saturn')?.visible).toBe(true);
    expect(placements.get('moon:enceladus')?.visible).toBe(true);
    expect(placements.get('nasa:cassini-huygens')?.visible).toBe(false);
    expect(placements.get('nasa:kepler')?.visible).toBe(true);
    expect(placements.get('nasa:juno')?.visible).toBe(false);

    const visibleCrafts = ['nasa:cassini-huygens', 'nasa:kepler', 'nasa:juno'].filter(
      (id) => placements.get(id)?.visible
    );
    expect(visibleCrafts.length).toBeLessThanOrEqual(1);

    // Moon vs craft minimum 8 px gap verified
    const enceladusBox = placements.get('moon:enceladus')!.box!;
    const keplerBox = placements.get('nasa:kepler')!.box!;
    expect(boxesOverlapWithPadding(enceladusBox, keplerBox, 8)).toBe(false);

    // Selected (pinned) craft stays visible even when another craft is placed
    const withPinned = declutterScreenLabels(
      [
        { id: 'body:saturn', x: 200, y: 300, width: 70, height: 24, priority: 1000, distance: 30, bypassCap: true },
        { id: 'nasa:kepler', x: 80, y: 120, width: 70, height: 24, priority: 520, distance: 40 },
        { id: 'nasa:cassini-huygens', x: 300, y: 120, width: 74, height: 24, priority: 740, distance: 30, pinned: true },
      ],
      {
        paddingPx: 4,
        craftBodyClearancePx: 10,
        craftMoonClearancePx: 8,
        maxCraftLabels: 1,
      }
    );
    expect(withPinned.get('nasa:cassini-huygens')?.visible).toBe(true);

    const viewportSrc = readSrc('src/components/OrreryViewport.tsx');
    expect(viewportSrc).toContain('craftMoonClearancePx: 8');
    expect(viewportSrc).toContain('maxCraftLabels: curFocus && curFocus !== curSys.star.id ? 1 : undefined');
  });

  it('(f) orders bottom row Pause, Speed, Go to, Events, More in a 44 px bar with 18 px icons, 10 px labels, no borders, and cyan Pause', () => {
    expect(PHONE_TWO_ROW_TOP_HEIGHT_PX).toBe(44);
    expect(PHONE_TWO_ROW_PORTRAIT_BOTTOM_HEIGHT_PX).toBe(44);
    expect(PHONE_TWO_ROW_PORTRAIT_BOTTOM_HEIGHT_PX).toBeLessThanOrEqual(48);
    expect(PHONE_TWO_ROW_LANDSCAPE_BOTTOM_HEIGHT_PX).toBe(44);

    const uprightBudget = computePhoneTwoRowBudget(390, 844);
    expect(uprightBudget.bottomRowPx).toBe(44);

    const bottomEntries = PHONE_CONTROLS_MAP.filter((e) => e.newSurface === 'bottom-row').map((e) => e.id);
    expect(bottomEntries).toEqual(['play-pause', 'speed-time', 'go-to', 'events', 'more']);

    const dockBar = readSrc('src/components/DockMenuBar.tsx');
    const playIdx = dockBar.indexOf('aria-label={isPlaying ? \'Pause simulation\' : \'Play simulation\'}');
    const speedIdx = dockBar.indexOf('aria-label={`Time, ${speedReadoutLabel}`}');
    const goToIdx = dockBar.indexOf('aria-label="Go to"', speedIdx);
    const eventsIdx = dockBar.indexOf('data-testid="phone-events-button"');
    const moreIdx = dockBar.indexOf('data-testid="phone-more-button"');
    expect(playIdx).toBeGreaterThan(-1);
    expect(speedIdx).toBeGreaterThan(playIdx);
    expect(goToIdx).toBeGreaterThan(speedIdx);
    expect(eventsIdx).toBeGreaterThan(goToIdx);
    expect(moreIdx).toBeGreaterThan(eventsIdx);

    // Upright compact tab bar styling: 44 px height, 18 px icons, 10 px labels, no per-button borders, cyan Pause
    expect(dockBar).toContain("flex-1 flex-col gap-0.5 px-0.5 h-[44px] rounded-md border-0 bg-transparent hover:bg-slate-800/45 text-cyan-300 font-medium");
    expect((dockBar.match(/w-\[18px\] h-\[18px\]/g) ?? []).length).toBeGreaterThanOrEqual(5);
    expect((dockBar.match(/text-\[10px\]/g) ?? []).length).toBe(5);
    expect(dockBar).not.toContain('h-[50px]');

    const dock = readSrc('src/components/BottomControlDock.tsx');
    expect(dock).not.toContain('h-[54px]');
    expect(dock).toContain('h-[44px]');
  });

  it('(g) ?fitdebug=1 reports visible height, body height, content height, and transform state', () => {
    const lineRest = formatFitDebugSheetLine({
      layout: 'bottom-sheet',
      snap: 'half',
      sheetHeightPx: 378,
      bodyHeightPx: 332,
      contentHeightPx: 640,
      hasTransform: false,
      hudTop: '44px',
      hudBottom: '44px',
    });
    expect(lineRest).toBe('sheet: bottom-sheet snap=half h=378px body=332px content=640px xform=no hudTop=44px hudBot=44px');

    const lineDrag = formatFitDebugSheetLine({
      layout: 'bottom-sheet',
      snap: 'half',
      sheetHeightPx: 756,
      bodyHeightPx: 710,
      contentHeightPx: 640,
      hasTransform: true,
      hudTop: '44px',
      hudBottom: '44px',
    });
    expect(lineDrag).toContain('xform=yes');

    const viewportSrc = readSrc('src/components/OrreryViewport.tsx');
    expect(viewportSrc).toContain('hasTransform: hasXform(sheetEl) || hasXform(surfaceEl) || hasXform(bodyEl)');
  });

  it('(h) leaves iPad and desktop layouts unchanged and keeps main entry chunk under 1.4 MB', () => {
    expect(getHudLayout(820, 1180).mode).toBe('tablet-single');
    expect(getHudLayout(1440, 900).mode).toBe('desktop');

    const dockBar = readSrc('src/components/DockMenuBar.tsx');
    expect(dockBar).toContain('bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold');

    const assetsDir = path.join(ROOT, 'dist/assets');
    if (fs.existsSync(assetsDir)) {
      const entry = fs.readdirSync(assetsDir).find((f) => /^index-.*\.js$/.test(f));
      if (entry) {
        expect(fs.statSync(path.join(assetsDir, entry)).size).toBeLessThan(1_400_000);
      }
    }
  });
});
