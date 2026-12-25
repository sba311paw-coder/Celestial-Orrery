import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { HudBottomSheet } from '../../components/HudBottomSheet';
import { HudContainerProvider } from '../../components/HudContainerContext';
import { NasaSpacecraftInspectorCard } from '../../components/NasaSpacecraftInspectorCard';
import { NASA_SPACECRAFT_ASSETS } from '../nasa3dResources';
import {
  getHudLayout,
  getScrollCue,
  resolveNextSnapOnTitleTap,
  SCROLL_CUE_BOTTOM_FADE_HEIGHT_PX,
  SCROLL_CUE_FADE_HEIGHT_PX,
  SCROLL_CUE_MORE_BOTTOM_OFFSET_PX,
  SCROLL_CUE_MORE_BOTTOM_PAD_PX,
  SCROLL_CUE_MORE_BUTTON_HEIGHT_PX,
  SCROLL_CUE_MORE_RIGHT_OFFSET_PX,
  SCROLL_CUE_MORE_TRACK_GAP_PX,
  SCROLL_CUE_TOP_FADE_HEIGHT_PX,
  SCROLL_CUE_TOP_PAD_PX,
  SCROLL_THUMB_COLOR,
  SCROLL_TRACK_COLOR,
  SCROLL_TRACK_RIGHT_OFFSET_PX,
  SCROLL_TRACK_WIDTH_PX,
} from '../hudLayout';
import { formatShortSpeedReadout } from '../timeMenu';
import { declutterScreenLabels } from '../../utils/labelDeclutter';

const ROOT = path.resolve(__dirname, '../../..');
const readSrc = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

describe('prompt 26f20: corner More below button, inside chips, label keep-outs, fades, bright craft controls, min/s label, and header fold arrow', () => {
  it('(a) places a 44x44 round chevron-only More below button at bottom-right (8px bottom, 12px left of teal track) that hides once user scrolls that card', () => {
    expect(SCROLL_CUE_MORE_BUTTON_HEIGHT_PX).toBe(44);
    expect(SCROLL_CUE_MORE_BOTTOM_OFFSET_PX).toBe(8);
    expect(SCROLL_CUE_MORE_TRACK_GAP_PX).toBe(12);
    expect(SCROLL_TRACK_WIDTH_PX).toBe(3);
    expect(SCROLL_TRACK_RIGHT_OFFSET_PX).toBe(4);
    expect(SCROLL_CUE_MORE_RIGHT_OFFSET_PX).toBe(
      SCROLL_TRACK_RIGHT_OFFSET_PX + SCROLL_TRACK_WIDTH_PX + 12
    );
    expect(SCROLL_CUE_MORE_BOTTOM_PAD_PX).toBe(52);
    expect(SCROLL_CUE_MORE_BOTTOM_PAD_PX).toBeLessThan(60);
    expect(SCROLL_CUE_MORE_BOTTOM_PAD_PX).toBeGreaterThanOrEqual(
      SCROLL_CUE_MORE_BUTTON_HEIGHT_PX + SCROLL_CUE_MORE_BOTTOM_OFFSET_PX
    );
    expect(SCROLL_THUMB_COLOR).toBe('rgba(45, 212, 191, 0.8)');
    expect(SCROLL_TRACK_COLOR).toBe('rgba(45, 212, 191, 0.15)');

    // Shows when overflowing and not yet scrolled; hides once hasUserScrolled is true
    expect(
      getScrollCue({ scrollTop: 0, clientHeight: 200, scrollHeight: 600, hasUserScrolled: false })
    ).toEqual({
      showBottomFade: true,
      showTopFade: false,
      showMoreButton: true,
    });
    expect(
      getScrollCue({ scrollTop: 40, clientHeight: 200, scrollHeight: 600, hasUserScrolled: true })
    ).toEqual({
      showBottomFade: true,
      showTopFade: true,
      showMoreButton: false,
    });
    // Back to top on same card still keeps it hidden once scrolled once
    expect(
      getScrollCue({ scrollTop: 0, clientHeight: 200, scrollHeight: 600, hasUserScrolled: true })
    ).toEqual({
      showBottomFade: true,
      showTopFade: false,
      showMoreButton: false,
    });

    const sheetSrc = readSrc('src/components/HudBottomSheet.tsx');
    expect(sheetSrc).toContain('data-testid="hud-sheet-more-below"');
    expect(sheetSrc).toContain('aria-label="More below"');
    expect(sheetSrc).toContain('w-[44px] h-[44px] min-h-[44px] min-w-[44px] rounded-full');
    expect(sheetSrc).toContain('right: `${SCROLL_CUE_MORE_RIGHT_OFFSET_PX}px`');
    expect(sheetSrc).not.toContain('<span>More below</span>');
    expect(sheetSrc).not.toContain('inset-x-0 z-20 flex justify-center');
    // Resets dismissal on card change (title) and guards against auto-peek firing dismissal
    expect(sheetSrc).toContain('setHasUserScrolled(false);');
    expect(sheetSrc).toContain('if (el && !isPeekingRef.current && el.scrollTop > 1)');
    expect(sheetSrc).toContain('getScrollCue({ ...scrollMetrics, hasUserScrolled })');
  });

  it('(b) keeps the card chip row inside the card under the title in both upright and sideways orientations', () => {
    const chips = [
      { id: 'overview', label: 'Sol System', accentColor: '#22d3ee', onSelect: vi.fn() },
      { id: 'earthMoons', label: 'Earth Moons', accentColor: '#38bdf8', onSelect: vi.fn() },
      { id: 'saturnMoons', label: 'Saturn Moons', accentColor: '#f59e0b', onSelect: vi.fn() },
    ];

    for (const [w, h, snap] of [
      [390, 844, 'half'],
      [812, 375, 'full'],
    ] as const) {
      const html = renderToStaticMarkup(
        React.createElement(HudBottomSheet, {
          title: 'Hubble',
          snap,
          onChangeSnap: vi.fn(),
          viewportWidthPx: w,
          viewportHeightPx: h,
          hudTopPx: 44,
          hudBottomPx: 44,
          reducedMotion: true,
          chips,
          onCloseActive: vi.fn(),
          closeLabel: 'Close Hubble',
          bottomRowVisible: true,
          children: React.createElement('div', null, 'Craft body'),
        })
      );
      const sectionIdx = html.indexOf('data-testid="hud-bottom-sheet"');
      const bodyIdx = html.indexOf('data-hud-sheet-body="true"');
      const chipIdx = html.indexOf('hud-sheet-chip-row');
      expect(sectionIdx).toBeGreaterThan(-1);
      expect(bodyIdx).toBeGreaterThan(sectionIdx);
      expect(chipIdx).toBeGreaterThan(bodyIdx);
      expect(html).toContain('Sol System');
      expect(html).toContain('Earth Moons');
      expect(html).toContain('Saturn Moons');
    }

    const sheetSrc = readSrc('src/components/HudBottomSheet.tsx');
    expect(sheetSrc).not.toContain('CHIP_BAR_HEIGHT_PX');
  });

  it('(c) treats top bar, 26f17 pill row, expanded banner, and open card as occupied label keep-out areas', () => {
    const viewportSrc = readSrc('src/components/OrreryViewport.tsx');
    const keepOutStart = viewportSrc.indexOf('const syncUiKeepOutRects');
    const keepOutBlock = viewportSrc.slice(keepOutStart, keepOutStart + 900);
    expect(keepOutBlock).toContain('[data-label-keepout]');
    expect(keepOutBlock).toContain('[data-testid="hud-bottom-sheet"]');
    expect(keepOutBlock).toContain('[data-testid="phone-banner-pill-row"]');
    expect(keepOutBlock).toContain('[data-testid="phone-banner-expanded"]');

    const pillRowIdx = viewportSrc.lastIndexOf('data-testid="phone-banner-pill-row"');
    const expandedIdx = viewportSrc.lastIndexOf('data-testid="phone-banner-expanded"');
    expect(pillRowIdx).toBeGreaterThan(-1);
    expect(expandedIdx).toBeGreaterThan(-1);
    expect(viewportSrc.slice(pillRowIdx, pillRowIdx + 120)).toContain('data-label-keepout="true"');
    expect(viewportSrc.slice(expandedIdx, expandedIdx + 120)).toContain('data-label-keepout="true"');

    const appSrc = readSrc('src/App.tsx');
    const headerIdx = appSrc.indexOf('ref={topHeaderRef}');
    expect(appSrc.slice(headerIdx, headerIdx + 200)).toContain('data-label-keepout="true"');

    // Pure declutter verification: Juno overlapping pill row shifts clear or hides
    const pillRect = { left: 12, top: 44, right: 363, bottom: 92 };
    const expandedRect = { left: 12, top: 96, right: 363, bottom: 260 };
    const cardRect = { left: 12, top: 460, right: 363, bottom: 760 };

    const withPillOnly = declutterScreenLabels(
      [
        {
          id: 'nasa:juno',
          x: 160,
          y: 84,
          width: 72,
          height: 24,
          priority: 520,
          distance: 10,
          fallbackOffsetY: [28, 56, -28],
        },
        {
          id: 'nasa:cassini',
          x: 180,
          y: 520,
          width: 78,
          height: 24,
          priority: 520,
          distance: 12,
        },
      ],
      {
        viewportWidth: 375,
        viewportHeight: 812,
        hudTopPx: 44,
        hudBottomPx: 44,
        hideInBarZone: true,
        keepOutRects: [pillRect, cardRect],
      }
    );
    const junoShift = withPillOnly.get('nasa:juno')!;
    expect(junoShift.visible).toBe(true);
    expect(junoShift.box!.top).toBeGreaterThanOrEqual(pillRect.bottom + 4);
    expect(withPillOnly.get('nasa:cassini')!.visible).toBe(false);

    // When expanded banner also covers the shift positions, Juno hides cleanly instead of sitting underneath
    const withExpanded = declutterScreenLabels(
      [
        {
          id: 'nasa:juno',
          x: 160,
          y: 84,
          width: 72,
          height: 24,
          priority: 520,
          distance: 10,
          fallbackOffsetY: [28, 56, -28],
        },
      ],
      {
        viewportWidth: 375,
        viewportHeight: 812,
        hudTopPx: 44,
        hudBottomPx: 44,
        hideInBarZone: true,
        keepOutRects: [pillRect, expandedRect, cardRect],
      }
    );
    expect(withExpanded.get('nasa:juno')!.visible).toBe(false);
  });

  it('(d) caps top fade at 16 px, keeps both fades pointer-events-none, and pads scroll body top so the first control clears the fade', () => {
    expect(SCROLL_CUE_TOP_FADE_HEIGHT_PX).toBeLessThanOrEqual(16);
    expect(SCROLL_CUE_FADE_HEIGHT_PX).toBeLessThanOrEqual(16);
    expect(SCROLL_CUE_TOP_PAD_PX).toBeGreaterThanOrEqual(SCROLL_CUE_TOP_FADE_HEIGHT_PX);
    expect(SCROLL_CUE_BOTTOM_FADE_HEIGHT_PX).toBeLessThanOrEqual(24);

    const sheetSrc = readSrc('src/components/HudBottomSheet.tsx');
    const topFadeIdx = sheetSrc.indexOf('data-testid="hud-sheet-scroll-fade-top"');
    const botFadeIdx = sheetSrc.indexOf('data-testid="hud-sheet-scroll-fade-bottom"');
    expect(topFadeIdx).toBeGreaterThan(-1);
    expect(botFadeIdx).toBeGreaterThan(-1);
    expect(sheetSrc.slice(topFadeIdx, topFadeIdx + 220)).toContain('pointer-events-none');
    expect(sheetSrc.slice(botFadeIdx, botFadeIdx + 220)).toContain('pointer-events-none');
    expect(sheetSrc).toContain('paddingTop: `${SCROLL_CUE_TOP_PAD_PX}px`');
    expect(sheetSrc).not.toContain('rgba(10, 15, 28, 1) 0%');
  });

  it('(e) makes Restore speed 44 px bright amber in both orientations and keeps Chase view full-contrast unless disabled with a reason', () => {
    const hubble = NASA_SPACECRAFT_ASSETS.hubble;
    expect(hubble).toBeDefined();

    for (const inSheet of [true, false]) {
      const html = renderToStaticMarkup(
        React.createElement(
          HudContainerProvider,
          { value: { inSheet, layoutMode: inSheet ? 'phone-sheet' : 'desktop' } },
          React.createElement(NasaSpacecraftInspectorCard, {
            asset: hubble!,
            chaseViewEnabled: true,
            timeSlowedNotice: 'Time slowed to follow Hubble (95-minute orbit)',
            onRestoreSpeed: vi.fn(),
            onToggleChaseView: vi.fn(),
            onRecenter: vi.fn(),
            onFocusHost: vi.fn(),
            onClose: vi.fn(),
          })
        )
      );
      expect(html).toContain('data-testid="craft-card-restore-speed"');
      expect(html).toContain('min-h-[44px]');
      expect(html).toContain('border-amber-300/85 bg-amber-500/30');
      expect(html).toContain('data-testid="spacecraft-chase-view-toggle"');
      expect(html).not.toContain('disabled=""');
      expect(html).not.toContain('opacity-65');
      expect(html).not.toContain('spacecraft-chase-view-disabled-reason');
    }

    // When genuinely disabled, renders disabled state + short reason line
    const disabledHtml = renderToStaticMarkup(
      React.createElement(
        HudContainerProvider,
        { value: { inSheet: true, layoutMode: 'phone-sheet' } },
        React.createElement(NasaSpacecraftInspectorCard, {
          asset: hubble!,
          chaseViewEnabled: false,
          chaseViewDisabledReason: 'Unavailable while zoomed far out',
          onToggleChaseView: vi.fn(),
          onRecenter: vi.fn(),
          onFocusHost: vi.fn(),
          onClose: vi.fn(),
        })
      )
    );
    expect(disabledHtml).toContain('disabled=""');
    expect(disabledHtml).toContain('data-testid="spacecraft-chase-view-disabled-reason"');
    expect(disabledHtml).toContain('Unavailable while zoomed far out');
  });

  it('(f) formats short speed readout using min/s (never m/s) and h/s for hours per second', () => {
    expect(formatShortSpeedReadout('1.6 mins/s')).toBe('1.6 min/s');
    expect(formatShortSpeedReadout('1 min/s')).toBe('1 min/s');
    expect(formatShortSpeedReadout('-2.5 mins/s')).toBe('-2.5 min/s');
    expect(formatShortSpeedReadout('1.6 mins/s')).not.toContain(' m/s');
    expect(formatShortSpeedReadout('2 hours/s')).toBe('2 h/s');
    expect(formatShortSpeedReadout('1 hour/s')).toBe('1 h/s');
    expect(formatShortSpeedReadout('6 hrs/s')).toBe('6 h/s');
    expect(formatShortSpeedReadout('1 day/s')).toBe('1 d/s');
    expect(formatShortSpeedReadout('30 days/s')).toBe('30 d/s');
    expect(formatShortSpeedReadout('1 year/s')).toBe('1 y/s');
    expect(formatShortSpeedReadout('Real time')).toBe('1×');

    const dockSrc = readSrc('src/components/DockMenuBar.tsx');
    expect(dockSrc).toContain('formatShortSpeedReadout(speedReadoutLabel)');
    expect(dockSrc).not.toContain(".replace(' mins/s', ' m/s')");
    expect(dockSrc).not.toContain(".replace(' min/s', ' m/s')");
  });

  it('(g) upright header fold button shows v ("Fold card") when half/full and ^ ("Open card") when collapsed/peek; handle keeps half->full tap', () => {
    const renderSnap = (snap: 'collapsed' | 'peek' | 'half' | 'full') =>
      renderToStaticMarkup(
        React.createElement(HudBottomSheet, {
          title: 'Saturn',
          snap,
          onChangeSnap: vi.fn(),
          viewportWidthPx: 390,
          viewportHeightPx: 844,
          hudTopPx: 44,
          hudBottomPx: 44,
          reducedMotion: true,
          chips: [],
          onCloseActive: vi.fn(),
          closeLabel: 'Close Saturn',
          bottomRowVisible: true,
          children: React.createElement('div', null, 'Saturn facts'),
        })
      );

    expect(renderSnap('half')).toContain('aria-label="Fold card"');
    expect(renderSnap('full')).toContain('aria-label="Fold card"');
    expect(renderSnap('collapsed')).toContain('aria-label="Open card"');
    expect(renderSnap('peek')).toContain('aria-label="Open card"');

    // Drag handle tap keeps half -> full
    expect(resolveNextSnapOnTitleTap('collapsed')).toBe('half');
    expect(resolveNextSnapOnTitleTap('peek')).toBe('half');
    expect(resolveNextSnapOnTitleTap('half')).toBe('full');
    expect(resolveNextSnapOnTitleTap('full')).toBe('collapsed');

    const sheetSrc = readSrc('src/components/HudBottomSheet.tsx');
    expect(sheetSrc).toContain("onChangeSnap(snap === 'half' || snap === 'full' ? 'collapsed' : 'half')");
    expect(sheetSrc).toContain("aria-label={snap === 'half' || snap === 'full' ? 'Fold card' : 'Open card'}");
  });

  it('(h) leaves iPad and desktop layouts unchanged and keeps main entry chunk under 1.4 MB', () => {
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
