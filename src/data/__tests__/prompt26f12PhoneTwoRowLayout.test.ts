import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  PHONE_BOTTOM_ROW_NEXT_EVENT_MIN_WIDTH_PX,
  PHONE_CONTROLS_MAP,
  PHONE_TOP_ROW_UTILITY_ROOM_MIN_WIDTH_PX,
  getPhoneTopRowUtilityIds,
  shouldShowNextEventInPhoneBottomRow,
  type PhonePreviousSurface,
  type PhoneRowLocation,
} from '../phoneControlsMap';
import {
  PHONE_TWO_ROW_LANDSCAPE_BOTTOM_HEIGHT_PX,
  PHONE_TWO_ROW_MAX_HEIGHT_FRACTION,
  PHONE_TWO_ROW_MIN_FREE_3D_FRACTION,
  PHONE_TWO_ROW_PORTRAIT_BOTTOM_HEIGHT_PX,
  PHONE_TWO_ROW_TOP_HEIGHT_PX,
  computePhoneTwoRowBudget,
  computeSidePanelWidthPx,
  isLandscapePhone,
  isPhoneViewport,
} from '../phoneLayout';
import { estimateOpeningInsetsPx } from '../../three/openingFrame';

const ROOT = path.resolve(__dirname, '../../..');
const readSrc = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

describe('prompt 26f12: two-row phone layout redesign', () => {
  it('(a) sideways phones show two thin rows taking <= 28% height (>= 72% 3D view)', () => {
    const sidewaysSizes = [
      { w: 812, h: 375 },
      { w: 844, h: 390 },
      { w: 812, h: 320 },
    ];

    for (const { w, h } of sidewaysSizes) {
      expect(isPhoneViewport(w, h)).toBe(true);
      expect(isLandscapePhone(w, h)).toBe(true);

      const budget = computePhoneTwoRowBudget(w, h);
      expect(budget.topRowPx).toBe(PHONE_TWO_ROW_TOP_HEIGHT_PX);
      expect(budget.bottomRowPx).toBe(PHONE_TWO_ROW_LANDSCAPE_BOTTOM_HEIGHT_PX);
      expect(budget.totalRowsPx).toBe(88);
      expect(budget.rowsFraction).toBeLessThanOrEqual(PHONE_TWO_ROW_MAX_HEIGHT_FRACTION);
      expect(budget.free3dFraction).toBeGreaterThanOrEqual(PHONE_TWO_ROW_MIN_FREE_3D_FRACTION);
    }

    const app = readSrc('src/App.tsx');
    expect(app).toContain("data-testid={isPhone ? 'phone-top-row' : 'desktop-one-row-top-bar'}");
    expect(app).toContain("data-testid={isPhone ? 'phone-menu-button' : undefined}");
    expect(app).toContain("data-testid={isPhone ? 'phone-merged-menu' : undefined}");
    expect(app).toContain('data-testid="phone-menu-systems-section"');
    expect(app).toContain("<span>{isPhone ? 'Menu' : 'Tools'}</span>");
    expect(app).toContain("aria-label={isPhone ? 'Celestial Orrery' : brandLabel.ariaLabel}");
    expect(app).toContain("{isPhone ? 'Orrery' : brandLabel.text}");

    // Menu renders Systems section before Tools sections
    const systemsIdx = app.indexOf('data-testid="phone-menu-systems-section"');
    const epochIdx = app.indexOf('id="epoch-date-picker"');
    expect(systemsIdx).toBeGreaterThan(0);
    expect(epochIdx).toBeGreaterThan(systemsIdx);

    const dock = readSrc('src/components/BottomControlDock.tsx');
    expect(dock).toContain("data-testid={isPhone ? 'phone-bottom-row' : undefined}");
    expect(dock).toContain('const dockCollapsed = isPhone ? false : dockCollapsedProp;');

    const dockBar = readSrc('src/components/DockMenuBar.tsx');
    expect(dockBar).toContain('data-testid="phone-more-button"');
    expect(dockBar).toContain('data-testid="phone-events-button"');
    expect(dockBar).toContain('id="dock-more-menu"');
    expect(dockBar).toContain('data-testid="dock-look-button"');
  });

  it('(b) upright phones keep the same top row and >= 44x44 pt dock buttons with labels under icons', () => {
    for (const { w, h } of [
      { w: 390, h: 844 },
      { w: 375, h: 812 },
    ]) {
      expect(isPhoneViewport(w, h)).toBe(true);
      expect(isLandscapePhone(w, h)).toBe(false);

      const budget = computePhoneTwoRowBudget(w, h);
      expect(budget.topRowPx).toBe(PHONE_TWO_ROW_TOP_HEIGHT_PX);
      expect(budget.bottomRowPx).toBe(PHONE_TWO_ROW_PORTRAIT_BOTTOM_HEIGHT_PX);
      expect(budget.totalRowsPx).toBe(88);
      expect(budget.rowsFraction).toBeLessThanOrEqual(PHONE_TWO_ROW_MAX_HEIGHT_FRACTION);
      expect(budget.free3dFraction).toBeGreaterThanOrEqual(PHONE_TWO_ROW_MIN_FREE_3D_FRACTION);
    }

    const dockBar = readSrc('src/components/DockMenuBar.tsx');
    // Every phone dock button enforces min-h-[44px] min-w-[44px] and stacked flex-col in portrait (44 px tab bar)
    const phonePortraitClassCount = (
      dockBar.match(/flex-1 flex-col gap-0\.5 px-0\.5 h-\[44px\]/g) ?? []
    ).length;
    expect(phonePortraitClassCount).toBe(5);
    const minTouchCount = (
      dockBar.match(/min-h-\[44px\] min-w-\[44px\]/g) ?? []
    ).length;
    expect(minTouchCount).toBeGreaterThanOrEqual(5);

    const app = readSrc('src/App.tsx');
    // No separate portrait breadcrumb bar stacked beneath the phone header
    expect(app).not.toContain('border-t border-slate-800/80 pt-1.5');
  });

  it('(c) Events badge and unified panel hold Alerts, Log, filter, Fast Forward, and Next event', () => {
    expect(shouldShowNextEventInPhoneBottomRow(812, true)).toBe(true);
    expect(shouldShowNextEventInPhoneBottomRow(844, true)).toBe(true);
    expect(shouldShowNextEventInPhoneBottomRow(PHONE_BOTTOM_ROW_NEXT_EVENT_MIN_WIDTH_PX - 1, true)).toBe(false);
    expect(shouldShowNextEventInPhoneBottomRow(390, false)).toBe(false);
    expect(shouldShowNextEventInPhoneBottomRow(375, false)).toBe(false);

    const dockBar = readSrc('src/components/DockMenuBar.tsx');
    expect(dockBar).toContain('phoneEventsCount > 0 && (');
    expect(dockBar).toContain('· {phoneEventsCount}');
    expect(dockBar).toContain('data-testid="phone-bottom-next-event"');
    expect(dockBar).toContain('isPhoneLandscape && showInlineNextEvent && phoneNextEventText');

    const ticker = readSrc('src/components/OrbitalEventTicker.tsx');
    expect(ticker).toContain('data-testid="phone-events-panel"');
    expect(ticker).toContain('aria-label="Events"');
    expect(ticker).toContain('All ({events.length})');
    expect(ticker).toContain('Eclipses ({transitEclipseEvents.length})');
    expect(ticker).toContain("fastForwardActive ? 'Warping' : 'Fast Forward'");
    expect(ticker).toContain('data-testid="toggle-show-alert-popups"');
    expect(ticker).toContain('onPhoneNextEventChange');
  });

  it('(d) phoneControlsMap accounts for every prior surface with <= 1 tap', () => {
    const validSurfaces = new Set<PhoneRowLocation>([
      'top-row',
      'bottom-row',
      'menu',
      'more',
      'events',
    ]);
    const requiredPreviousSurfaces: PhonePreviousSurface[] = [
      'top-row',
      'dock',
      'look-menu',
      'events-bar',
      'quick-buttons',
      'utility-icons',
    ];

    const ids = new Set<string>();
    const seenPrevious = new Set<PhonePreviousSurface>();

    for (const entry of PHONE_CONTROLS_MAP) {
      expect(ids.has(entry.id), `duplicate id ${entry.id}`).toBe(false);
      ids.add(entry.id);
      expect(validSurfaces.has(entry.newSurface)).toBe(true);
      expect([0, 1]).toContain(entry.tapsFromScreen);
      if (entry.newSurface === 'top-row' || entry.newSurface === 'bottom-row') {
        expect(entry.tapsFromScreen).toBe(0);
      } else {
        expect(entry.tapsFromScreen).toBe(1);
      }
      seenPrevious.add(entry.previousSurface);
    }

    for (const surface of requiredPreviousSurfaces) {
      expect(seenPrevious.has(surface), `missing surface ${surface}`).toBe(true);
    }
  });

  it('(e) Screenshot, Share QR, and Voice stay in Menu and appear in top row when room permits', () => {
    expect(getPhoneTopRowUtilityIds(812, true)).toEqual(['screenshot', 'shareQr', 'voice']);
    expect(getPhoneTopRowUtilityIds(844, true)).toEqual(['screenshot', 'shareQr', 'voice']);
    expect(getPhoneTopRowUtilityIds(PHONE_TOP_ROW_UTILITY_ROOM_MIN_WIDTH_PX - 1, true)).toEqual([]);
    expect(getPhoneTopRowUtilityIds(390, false)).toEqual([]);
    expect(getPhoneTopRowUtilityIds(375, false)).toEqual([]);

    const app = readSrc('src/App.tsx');
    expect(app).toContain('data-testid="phone-top-screenshot"');
    expect(app).toContain('data-testid="phone-top-share-qr"');
    expect(app).toContain("phoneTopUtilitySet.has('voice')");
    expect(app).toContain("movedRow1Set.has('screenshot')");
    expect(app).toContain("movedRow1Set.has('shareQr')");
    expect(app).toContain("movedRow1Set.has('voice')");
    expect(app).toContain("movedRow1Set.has('soundscape')");
    expect(app).toContain("movedRow1Set.has('installApp')");
  });

  it('(f) cards keep 26f10/26f11 behaviour and sideways side panel sits between the two thin rows', () => {
    const sheet = readSrc('src/components/HudBottomSheet.tsx');
    expect(sheet).toContain("data-hud-sheet-layout=\"side-panel\"");
    expect(sheet).toContain("top: 'var(--hud-top, 44px)'");
    expect(sheet).toContain("hudBottomPx <= 0 ? 'env(safe-area-inset-bottom, 0px)' : 'var(--hud-bottom, 44px)'");
    expect(sheet).toContain('bottom: bottomCss,');
    expect(computeSidePanelWidthPx(812)).toBeLessThanOrEqual(360);

    const viewport = readSrc('src/components/OrreryViewport.tsx');
    expect(viewport).toContain('[data-testid="phone-bottom-row"]');

    const metrics = readSrc('src/hooks/useHudBarMetrics.ts');
    expect(metrics).toContain("layoutMode === 'phone-sheet'");
    expect(metrics).toContain('const tickerH = isPhoneMode ? 0 :');

    expect(estimateOpeningInsetsPx(812, 375)).toEqual({
      topInsetPx: 44,
      bottomInsetPx: 44,
    });
    expect(estimateOpeningInsetsPx(390, 844)).toEqual({
      topInsetPx: 44,
      bottomInsetPx: 44,
    });
  });

  it('(g) iPad and desktop layouts remain unchanged and main entry chunk stays under 1.4 MB', () => {
    expect(isPhoneViewport(820, 1180)).toBe(false);
    expect(isPhoneViewport(1180, 820)).toBe(false);
    expect(isPhoneViewport(1440, 900)).toBe(false);

    const app = readSrc('src/App.tsx');
    expect(app).toContain("'desktop-one-row-top-bar'");
    expect(app).toContain("renderQuickActionsItems()");
    expect(app).toContain("{!isPhone && (");

    const assetsDir = path.join(ROOT, 'dist/assets');
    if (fs.existsSync(assetsDir)) {
      const entry = fs
        .readdirSync(assetsDir)
        .find((f) => /^index-.*\.js$/.test(f));
      if (entry) {
        const size = fs.statSync(path.join(assetsDir, entry)).size;
        expect(size).toBeLessThan(1_400_000);
      }
    }
  });
});
