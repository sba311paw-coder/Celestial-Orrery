import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { HudBottomSheet } from '../../components/HudBottomSheet';
import {
  computeHudSheetHeights,
  getHudLayout,
  getScrollCue,
  getSnapHeightPx,
  HUD_SHEET_COLLAPSED_HEIGHT_PX,
  isSheetExpanded,
  SCROLL_THUMB_COLOR,
  SCROLL_TRACK_COLOR,
  SCROLL_TRACK_WIDTH_PX,
} from '../hudLayout';

const ROOT = path.resolve(__dirname, '../../..');
const readSrc = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function extractAttr(html: string, re: RegExp): string {
  const m = html.match(re);
  return m ? m[1] : '';
}

function srgbToLinear(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

function compositeOver(
  fgHex: string,
  alpha: number,
  bgHex: string
): [number, number, number] {
  const [fr, fg, fb] = hexToRgb(fgHex);
  const [br, bg, bb] = hexToRgb(bgHex);
  return [
    fr * alpha + br * (1 - alpha),
    fg * alpha + bg * (1 - alpha),
    fb * alpha + bb * (1 - alpha),
  ];
}

function luminance(rgb: [number, number, number]): number {
  return (
    0.2126 * srgbToLinear(rgb[0]) +
    0.7152 * srgbToLinear(rgb[1]) +
    0.0722 * srgbToLinear(rgb[2])
  );
}

function contrastRatio(
  fg: [number, number, number],
  bg: [number, number, number]
): number {
  const l1 = luminance(fg);
  const l2 = luminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

describe('prompt 26f21: sheet height from snap only, matching header arrow, remove More below, readable amber/orange labels', () => {
  it('(a) derives sheet and side panel height solely from snap and viewport (no measuredContentPx or computeSheetHeightPx) across all card types', () => {
    const sheetSrc = readSrc('src/components/HudBottomSheet.tsx');
    expect(sheetSrc).not.toContain('computeSheetHeightPx');
    expect(sheetSrc).not.toContain('measuredContentPx');
    expect(sheetSrc).not.toContain('contentMeasureRef');
    expect(sheetSrc).toContain('getSnapHeightPx(snap, heights)');

    const cardTitles = ['Sol System', 'Mars', 'Europa', 'Hubble'];
    const heights = computeHudSheetHeights(812, 44, 44);
    expect(heights.collapsed).toBe(HUD_SHEET_COLLAPSED_HEIGHT_PX);
    expect(heights.half).toBeGreaterThan(heights.collapsed);
    expect(heights.full).toBeGreaterThan(heights.half);

    for (const title of cardTitles) {
      // Upright bottom sheet
      for (const snap of ['collapsed', 'half', 'full'] as const) {
        const html = renderToStaticMarkup(
          React.createElement(HudBottomSheet, {
            title,
            snap,
            onChangeSnap: vi.fn(),
            viewportWidthPx: 375,
            viewportHeightPx: 812,
            hudTopPx: 44,
            hudBottomPx: 44,
            reducedMotion: true,
            chips: [],
            onCloseActive: vi.fn(),
            closeLabel: `Close ${title}`,
            bottomRowVisible: true,
            children: React.createElement('div', null, `${title} facts`),
          })
        );
        const sheetStyle = extractAttr(
          html,
          /<section[^>]*data-testid="hud-bottom-sheet"[^>]*style="([^"]*)"/
        );
        const sheetH = Number(sheetStyle.match(/height:(\d+)px/)?.[1]);
        expect(sheetH).toBe(getSnapHeightPx(snap, heights));
      }

      // Sideways side panel
      for (const snap of ['collapsed', 'half', 'full'] as const) {
        const html = renderToStaticMarkup(
          React.createElement(HudBottomSheet, {
            title,
            snap,
            onChangeSnap: vi.fn(),
            viewportWidthPx: 812,
            viewportHeightPx: 375,
            hudTopPx: 44,
            hudBottomPx: 0,
            reducedMotion: true,
            chips: [],
            onCloseActive: vi.fn(),
            closeLabel: `Close ${title}`,
            bottomRowVisible: false,
            children: React.createElement('div', null, `${title} facts`),
          })
        );
        const sheetStyle = extractAttr(
          html,
          /<section[^>]*data-testid="hud-bottom-sheet"[^>]*style="([^"]*)"/
        );
        const sheetH = Number(sheetStyle.match(/height:(\d+)px/)?.[1]);
        if (snap === 'collapsed') {
          expect(sheetH).toBe(HUD_SHEET_COLLAPSED_HEIGHT_PX);
        } else {
          expect(sheetH).toBe(375 - 44);
        }
      }
    }
  });

  it('(b) derives header arrow from isSheetExpanded(snap) with no nested height animations or collapsed padding', () => {
    expect(isSheetExpanded('collapsed')).toBe(false);
    expect(isSheetExpanded('peek')).toBe(false);
    expect(isSheetExpanded('half')).toBe(true);
    expect(isSheetExpanded('full')).toBe(true);

    const sheetSrc = readSrc('src/components/HudBottomSheet.tsx');
    expect(sheetSrc).toContain('const expanded = isSheetExpanded(snap);');
    expect(sheetSrc).toContain("onChangeSnap(expanded ? 'collapsed' : 'half')");
    expect(sheetSrc).toContain("aria-label={expanded ? 'Fold card' : 'Open card'}");

    // Only the <section> element animates height (no nested .hud-sheet-height-anim wrappers)
    const heightAnimMatches = sheetSrc.match(/hud-sheet-height-anim/g) ?? [];
    expect(heightAnimMatches.length).toBe(2); // one for side-panel <section>, one for bottom-sheet <section>

    // Upright arrow matches snap
    const renderUpright = (snap: 'collapsed' | 'peek' | 'half' | 'full') =>
      renderToStaticMarkup(
        React.createElement(HudBottomSheet, {
          title: 'Mars',
          snap,
          onChangeSnap: vi.fn(),
          viewportWidthPx: 375,
          viewportHeightPx: 812,
          hudTopPx: 44,
          hudBottomPx: 44,
          reducedMotion: true,
          chips: [],
          onCloseActive: vi.fn(),
          closeLabel: 'Close Mars',
          bottomRowVisible: true,
          children: React.createElement('div', null, 'Mars telemetry'),
        })
      );

    expect(renderUpright('half')).toContain('aria-label="Fold card"');
    expect(renderUpright('full')).toContain('aria-label="Fold card"');
    expect(renderUpright('collapsed')).toContain('aria-label="Open card"');
    expect(renderUpright('peek')).toContain('aria-label="Open card"');

    // Collapsed body has zero height, no vertical padding, and overflow-hidden
    const collapsedBodyStyle = extractAttr(
      renderUpright('collapsed'),
      /<div[^>]*data-hud-sheet-body="true"[^>]*style="([^"]*)"/
    );
    const collapsedBodyClass = extractAttr(
      renderUpright('collapsed'),
      /<div[^>]*data-hud-sheet-body="true"[^>]*class="([^"]*)"/
    );
    expect(collapsedBodyStyle).toContain('height:0px');
    expect(collapsedBodyStyle).not.toContain('padding-top:');
    expect(collapsedBodyStyle).not.toContain('padding-bottom:');
    expect(collapsedBodyClass).toContain('overflow-hidden');
  });

  it('(c) gives the scroll body positive height and overflow-y-auto whenever snap is half or full', () => {
    const heights = computeHudSheetHeights(812, 44, 44);
    for (const snap of ['half', 'full'] as const) {
      const html = renderToStaticMarkup(
        React.createElement(HudBottomSheet, {
          title: 'Sol System',
          snap,
          onChangeSnap: vi.fn(),
          viewportWidthPx: 375,
          viewportHeightPx: 812,
          hudTopPx: 44,
          hudBottomPx: 44,
          reducedMotion: true,
          chips: [],
          onCloseActive: vi.fn(),
          closeLabel: 'Close Sol System',
          bottomRowVisible: true,
          children: React.createElement('div', null, 'Overview rows'),
        })
      );
      const bodyStyle = extractAttr(
        html,
        /<div[^>]*data-hud-sheet-body="true"[^>]*style="([^"]*)"/
      );
      const bodyClass = extractAttr(
        html,
        /<div[^>]*data-hud-sheet-body="true"[^>]*class="([^"]*)"/
      );
      const bodyH = Number(bodyStyle.match(/height:(\d+)px/)?.[1]);
      expect(bodyH).toBe(getSnapHeightPx(snap, heights) - HUD_SHEET_COLLAPSED_HEIGHT_PX);
      expect(bodyH).toBeGreaterThan(0);
      expect(bodyClass).toContain('overflow-y-auto');
    }
  });

  it('(d) opens the Sol System overview card at half upright / full sideways and includes it in phone sheet visibility', () => {
    const appSrc = readSrc('src/App.tsx');
    expect(appSrc).toContain('overviewChipExpanded ||');
    expect(appSrc).toContain(
      'if (!hasPhoneBodySelection && !overviewChipExpanded && onlyDefaultTelemetryOpen)'
    );
    expect(appSrc).toContain(
      'const overviewOpenedNow = overviewChipExpanded && !prevOverviewChipExpandedRef.current;'
    );
    expect(appSrc).toContain("else if (overviewOpenedNow)");
    expect(appSrc).toContain(
      "setHudSheetSnap(hudMetrics.viewportHeight < 500 ? 'full' : 'half');"
    );
  });

  it('(e) removes the round More below button completely and uses a 4 px teal scroll track with bottom fade and one-time peek', () => {
    const sheetSrc = readSrc('src/components/HudBottomSheet.tsx');
    expect(sheetSrc).not.toContain('hud-sheet-more-below');
    expect(sheetSrc).not.toContain('aria-label="More below"');
    expect(sheetSrc).not.toContain('showMoreButton');

    expect(SCROLL_TRACK_WIDTH_PX).toBe(4);
    expect(SCROLL_THUMB_COLOR).toBe('rgba(45, 212, 191, 0.85)');
    expect(SCROLL_TRACK_COLOR).toBe('rgba(45, 212, 191, 0.18)');

    expect(getScrollCue({ scrollTop: 0, clientHeight: 200, scrollHeight: 600 })).toEqual({
      showBottomFade: true,
      showTopFade: false,
    });
    expect(getScrollCue({ scrollTop: 150, clientHeight: 200, scrollHeight: 600 })).toEqual({
      showBottomFade: true,
      showTopFade: true,
    });
    expect(getScrollCue({ scrollTop: 400, clientHeight: 200, scrollHeight: 600 })).toEqual({
      showBottomFade: false,
      showTopFade: true,
    });
    expect(sheetSrc).toContain('hasPeekedScrollThisSession = true;');
  });

  it('(f) declares explicit sRGB hex colors for amber/orange text utilities (preserved in compiled CSS) and achieves >= 4.5:1 button contrast', () => {
    const css = readSrc('src/index.css');
    const fallbacks: Array<[string, string]> = [
      ['.text-amber-50', '#fffbeb'],
      ['.text-amber-100', '#fef3c7'],
      ['.text-amber-200', '#fde68a'],
      ['.text-orange-50', '#fff7ed'],
      ['.text-orange-100', '#ffedd5'],
      ['.text-orange-200', '#fed7aa'],
    ];
    for (const [cls, hex] of fallbacks) {
      const idx = css.indexOf(`${cls} {`);
      expect(idx).toBeGreaterThan(-1);
      const block = css.slice(idx, idx + 80);
      expect(block).toContain(`color: ${hex};`);
      expect(block).not.toContain('oklch(');
    }

    const assetsDir = path.join(ROOT, 'dist', 'assets');
    if (fs.existsSync(assetsDir)) {
      const cssFiles = fs.readdirSync(assetsDir).filter((f) => f.endsWith('.css'));
      if (cssFiles.length > 0) {
        const compiledCss = cssFiles
          .map((f) => fs.readFileSync(path.join(assetsDir, f), 'utf8'))
          .join('\n');
        for (const [cls, hex] of fallbacks) {
          expect(compiledCss).toContain(`${cls}{color:${hex}}`);
        }
      }
    }

    // Remove transition-colors on primary amber/orange action buttons to prevent WebKit mid-transition stalls
    const appSrc = readSrc('src/App.tsx');
    const craftSrc = readSrc('src/components/NasaSpacecraftInspectorCard.tsx');
    const telSrc = readSrc('src/components/TelemetryCard.tsx');
    expect(appSrc).toContain(
      'border-amber-300/85 bg-amber-500/30 hover:bg-amber-500/40 text-xs font-semibold text-amber-50'
    );
    expect(craftSrc).toContain(
      'border-amber-300/85 bg-amber-500/30 hover:bg-amber-500/40 text-amber-50'
    );
    expect(craftSrc).toContain(
      'border-amber-300/85 bg-amber-500/30 hover:bg-amber-500/40 text-xs font-semibold text-amber-50'
    );
    expect(telSrc).toContain(
      'border-orange-300/80 bg-orange-500/28 hover:bg-orange-500/38 text-xs font-semibold text-orange-100'
    );
    expect(telSrc).toContain(
      'border-amber-300/80 bg-amber-600/28 hover:bg-amber-600/38 text-xs font-semibold text-amber-100'
    );
    expect(telSrc).toContain(
      'border-orange-300/80 bg-orange-600/28 hover:bg-orange-600/38 text-xs font-semibold text-orange-100'
    );
    expect(telSrc).toContain(
      'border-amber-300/80 bg-amber-500/28 hover:bg-amber-500/38 text-amber-100'
    );

    // sRGB WCAG contrast verification over panel background #0a0f1c (both default and hover)
    const buttons: Array<{ name: string; fg: string; bgHex: string; alpha: number }> = [
      { name: 'Restore speed / Exit Real size (default)', fg: '#fffbeb', bgHex: '#f59e0b', alpha: 0.3 },
      { name: 'Restore speed / Exit Real size (hover)', fg: '#fffbeb', bgHex: '#f59e0b', alpha: 0.4 },
      { name: 'Land on Mars (default)', fg: '#ffedd5', bgHex: '#f97316', alpha: 0.28 },
      { name: 'Land on Mars (hover)', fg: '#ffedd5', bgHex: '#f97316', alpha: 0.38 },
      { name: 'Land on Venus (default)', fg: '#fef3c7', bgHex: '#d97706', alpha: 0.28 },
      { name: 'Land on Venus (hover)', fg: '#fef3c7', bgHex: '#d97706', alpha: 0.38 },
      { name: 'Land on Titan (default)', fg: '#ffedd5', bgHex: '#ea580c', alpha: 0.28 },
      { name: 'Land on Titan (hover)', fg: '#ffedd5', bgHex: '#ea580c', alpha: 0.38 },
      { name: 'Journey inside (default)', fg: '#fef3c7', bgHex: '#f59e0b', alpha: 0.28 },
      { name: 'Journey inside (hover)', fg: '#fef3c7', bgHex: '#f59e0b', alpha: 0.38 },
    ];
    for (const b of buttons) {
      const ratio = contrastRatio(hexToRgb(b.fg), compositeOver(b.bgHex, b.alpha, '#0a0f1c'));
      expect(ratio, b.name).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('(g) leaves iPad and desktop layouts unchanged and keeps main entry chunk under 1.4 MB', () => {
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
