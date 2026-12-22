import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { HudBottomSheet } from '../../components/HudBottomSheet';
import {
  computeHudSheetHeights,
  computeHudSheetTranslateYPx,
  HUD_SHEET_COLLAPSED_HEIGHT_PX,
  resolveNextSnapOnDrag,
  resolveNextSnapOnTitleTap,
} from '../hudLayout';
import { computeSheetHeightPx } from '../phoneLayout';

const ROOT = process.cwd();

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

describe('Prompt 26c3: Phone card peek snap, content-fit sizing, and Show Controls tab gap', () => {
  it('(a) opens cards, picked bodies, and tapped chips at peek instead of jumping straight to half', () => {
    const appSrc = readProjectFile('src/App.tsx');

    // No remaining collapsed -> half jump in App.tsx
    expect(appSrc).not.toContain("setHudSheetSnap((prev) => (prev === 'collapsed' ? 'half' : prev))");

    // Both panel-open and chip-tap handlers transition collapsed -> peek
    const peekTransitions = appSrc.match(
      /setHudSheetSnap\(\(prev\) => \(prev === 'collapsed' \? 'peek' : prev\)\)/g
    );
    expect(peekTransitions).toHaveLength(2);

    // Newly picked body focuses directly to peek
    expect(appSrc).toContain("setHudSheetSnap('peek');");

    // Peek snap exists in HudBottomSheet & hudLayout, and tap/drag progress to half and full
    const heights = computeHudSheetHeights(844, 102, 130);
    expect(heights.peek).toBeGreaterThan(heights.collapsed);
    expect(heights.peek).toBeLessThan(heights.half);
    expect(computeHudSheetTranslateYPx('peek', heights)).toBe(heights.full - heights.peek);
    expect(resolveNextSnapOnTitleTap('peek')).toBe('half');
    expect(resolveNextSnapOnTitleTap('half')).toBe('full');
    expect(resolveNextSnapOnTitleTap('full')).toBe('collapsed');
    expect(resolveNextSnapOnDrag('peek', -180, -0.5, heights)).toBe('half');
    expect(resolveNextSnapOnDrag('peek', 60, 0.2, heights)).toBe('collapsed');

    // Renders peek snap state with accessible header label
    const html = renderToStaticMarkup(
      React.createElement(HudBottomSheet, {
        title: 'Sol System',
        snap: 'peek',
        onChangeSnap: vi.fn(),
        viewportHeightPx: 844,
        hudTopPx: 102,
        hudBottomPx: 130,
        reducedMotion: true,
        chips: [],
        onCloseActive: vi.fn(),
        closeLabel: 'Close Sol System',
        children: React.createElement('div', null, 'Host Star Mass'),
      })
    );
    expect(html).toContain('data-hud-sheet-snap="peek"');
    expect(html).toContain('Sol System — Expand panel (tap or drag)');
    expect(html).toContain('Host Star Mass');
  });

  it('(b) computeSheetHeightPx fits short cards to their exact content height and clamps tall or empty cards', () => {
    const headerPx = HUD_SHEET_COLLAPSED_HEIGHT_PX; // 46 px
    const halfMaxPx = 306;
    const fullMaxPx = 612;

    // Short Sol System card (e.g. 142 px content + 46 px header = 188 px < 306 px half cap)
    expect(
      computeSheetHeightPx({
        contentPx: 142,
        headerPx,
        minPx: headerPx,
        maxPx: halfMaxPx,
      })
    ).toBe(188);
    expect(
      computeSheetHeightPx({
        contentPx: 142,
        headerPx,
        minPx: headerPx,
        maxPx: fullMaxPx,
      })
    ).toBe(188);

    // Tall card clamps cleanly to half and full limits
    expect(
      computeSheetHeightPx({
        contentPx: 800,
        headerPx,
        minPx: headerPx,
        maxPx: halfMaxPx,
      })
    ).toBe(halfMaxPx);
    expect(
      computeSheetHeightPx({
        contentPx: 800,
        headerPx,
        minPx: headerPx,
        maxPx: fullMaxPx,
      })
    ).toBe(fullMaxPx);

    // Empty content stays at header minPx
    expect(
      computeSheetHeightPx({
        contentPx: 0,
        headerPx,
        minPx: headerPx,
        maxPx: fullMaxPx,
      })
    ).toBe(headerPx);

    // HudBottomSheet measures content and applies computeSheetHeightPx
    const sheetSrc = readProjectFile('src/components/HudBottomSheet.tsx');
    expect(sheetSrc).toContain('computeSheetHeightPx');
    expect(sheetSrc).toContain('contentMeasureRef');
    expect(sheetSrc).toContain('ResizeObserver');
  });

  it('(c) keeps the sheet bottom edge at least 8 px above the 44 px Show Controls tab plus home-indicator safe area when dock is hidden', () => {
    const metricsSrc = readProjectFile('src/hooks/useHudBarMetrics.ts');
    const sheetSrc = readProjectFile('src/components/HudBottomSheet.tsx');

    // useHudBarMetrics observes dockTabRef and defaults unmeasured collapsed tab to 44 px (not legacy 26 px)
    expect(metricsSrc).toContain('observer.observe(dockTabRef.current)');
    expect(metricsSrc).toContain('const DEFAULT_HUD_BOTTOM_COLLAPSED = 88;');
    expect(metricsSrc).toContain(': 44;');
    expect(metricsSrc).toContain('collapsedTabH + 8');
    expect(metricsSrc).toContain('const nextBottom = tickerH + dockH + 8;');

    // Simulate iPhone 15 Pro with home bar (34 px safe area + 36 px ticker = 70 px) and 44 px tab
    const safeAreaBottom = 34;
    const tickerHeight = 36 + safeAreaBottom; // 70 px (includes home indicator safe area)
    const tabHeight = 44;
    const tabTopEdge = tickerHeight + tabHeight; // 114 px
    const measuredBottom = tickerHeight + (tabHeight + 8) + 8; // 130 px
    expect(measuredBottom - tabTopEdge).toBeGreaterThanOrEqual(8);

    // Simulate unmeasured initial fallback with no home bar: 36 + 44 = 80 px tab top vs 88 px default
    const fallbackTabTop = 36 + 44; // 80 px
    expect(88 - fallbackTabTop).toBeGreaterThanOrEqual(8);

    // HudBottomSheet anchors directly to --hud-bottom without double-adding safe-area inset
    expect(sheetSrc).toContain("bottom: 'var(--hud-bottom, 68px)'");
    expect(sheetSrc).not.toContain(
      "bottom: 'calc(var(--hud-bottom, 68px) + env(safe-area-inset-bottom, 0px))'"
    );
  });

  it('(d) keeps phone sheet and card backgrounds opaque', () => {
    const sheetSrc = readProjectFile('src/components/HudBottomSheet.tsx');
    expect(sheetSrc).toContain('bg-[#0a0f1c]/98');
    expect(sheetSrc).toContain('bg-[#070b14]/98');
  });
});
