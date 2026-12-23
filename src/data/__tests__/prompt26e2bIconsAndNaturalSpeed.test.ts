import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { computeMoonBandOpacity, moonDisplayMode } from '../moonMotion';
import { REAL_TIME_DAYS_PER_SEC } from '../orbitSpeedPresets';
import { formatSpeedForReadout } from '../timeMenu';
import { computeTopBarLayout, estimateSystemsButtonWidthPx } from '../topBarResponsive';

function readProjectFile(relPath: string): string {
  return readFileSync(resolve(process.cwd(), relPath), 'utf8');
}

describe('Prompt 26e2b — Keep top-row icons visible, easy real time, and smooth fast moons', () => {
  const baseMeasured = {
    gapPx: 8,
    brandWidthPx: 180,
    systemsWidthPx: estimateSystemsButtonWidthPx("Barnard's Star"),
    quickLabeledWidthPx: 376,
    quickIconsWidthPx: 120,
    utilityIconsWidthPx: 124,
    overviewChipFullWidthPx: 204,
    overviewChipNameOnlyWidthPx: 138,
    pathFullWidthPx: 262,
    pathCollapsedWidthPx: 214,
    rightZoneWidthPx: 140,
  };

  it('(a) at 1390, 1460, and 1575 px with a body picked, Screenshot/Share QR/Voice stay visible and nothing passes the right edge', () => {
    for (const width of [1390, 1460, 1575]) {
      const rowWidthPx = width - 32;
      const searchWidthPx = width >= 1536 ? 224 : 184;
      const layout = computeTopBarLayout(width, {
        hasPath: true,
        pathSteps: 2,
        measured: {
          ...baseMeasured,
          rowWidthPx,
          searchWidthPx,
          overviewChipVisible: false,
        },
      });
      expect(layout.topRowUtilitiesMode).toBe('icons');
      expect(layout.usedWidthPx).toBeLessThanOrEqual(layout.rowInnerWidthPx);
      expect(layout.systemsReservedWidthPx).toBeGreaterThanOrEqual(
        estimateSystemsButtonWidthPx('Sol System')
      );
      expect(
        baseMeasured.brandWidthPx +
          searchWidthPx +
          baseMeasured.systemsWidthPx +
          baseMeasured.rightZoneWidthPx
      ).toBeLessThanOrEqual(rowWidthPx);
    }

    // Icon-only quick buttons keep aria-label, title, and touch target sizing
    const appSrc = readProjectFile('src/App.tsx');
    expect(appSrc).toContain('aria-label="Galaxy"');
    expect(appSrc).toContain('aria-label="Voyager 1 & 2"');
    expect(appSrc).toContain('aria-label="A Celestial Voyage"');
    expect(appSrc).toContain('title="Expand to Milky Way Galaxy');
    expect(appSrc).toContain('title="Live NASA/JPL Voyager 1 & 2');
    expect(appSrc).toContain('title="Start a guided journey');
  });

  it('(b) at 1280 px when even the new order cannot fit, utility icons still fold into Tools last', () => {
    const tight1280 = computeTopBarLayout(1280, {
      hasPath: true,
      pathSteps: 3,
      measured: {
        ...baseMeasured,
        rowWidthPx: 1248,
        searchWidthPx: 184,
        pathFullWidthPx: 380,
        pathCollapsedWidthPx: 290,
        overviewChipVisible: true,
      },
    });
    expect(tight1280.quickButtonsMode).toBe('menu');
    expect(tight1280.overviewChipMode).toBe('name-only');
    expect(tight1280.pathMode).toBe('collapsed-parent');
    expect(tight1280.topRowUtilitiesMode).toBe('tools');
    expect(tight1280.usedWidthPx).toBeLessThanOrEqual(tight1280.rowInnerWidthPx);
  });

  it('(c) dock Time button displays the live speed from formatSpeedForReadout on desktop and short form on phones with full aria-label', () => {
    const menuBarSrc = readProjectFile('src/components/DockMenuBar.tsx');
    expect(menuBarSrc).toContain('const speedReadoutLabel = formatSpeedForReadout(liveSpeed, liveSpeedPlaying);');
    expect(menuBarSrc).toContain('aria-label={`Time, ${speedReadoutLabel}`}');
    expect(menuBarSrc).toContain('{isCompactPhoneBar ? shortSpeedReadout : `Time · ${speedReadoutLabel}`}');
    expect(formatSpeedForReadout(REAL_TIME_DAYS_PER_SEC, true)).toBe('Real time');
    expect(formatSpeedForReadout(5, true)).toBe('5 days/s');
    expect(formatSpeedForReadout(5, false)).toBe('Paused');
  });

  it('(d) Time menu first row is a one-tap "Real time (1×)" choice that sets REAL_TIME_DAYS_PER_SEC and highlights when active', () => {
    const menuBarSrc = readProjectFile('src/components/DockMenuBar.tsx');
    const timeStart = menuBarSrc.indexOf('id={TIME_MENU_ID}');
    const timeEnd = menuBarSrc.indexOf('id={VIEW_MENU_ID}');
    const timeSrc = menuBarSrc.slice(timeStart, timeEnd);

    const realtimeIdx = timeSrc.indexOf('Real time (1×)');
    const sliderIdx = timeSrc.indexOf('aria-label="Simulation speed"');
    const quickGridIdx = timeSrc.indexOf("INLINE_ORBIT_SPEED_PRESETS.filter((preset) => preset.id !== 'realtime')");

    expect(realtimeIdx).toBeGreaterThan(-1);
    expect(realtimeIdx).toBeLessThan(sliderIdx);
    expect(sliderIdx).toBeLessThan(quickGridIdx);
    expect(timeSrc).toContain('onChangeTimeScale(REAL_TIME_DAYS_PER_SEC * direction)');
    expect(timeSrc).toContain('aria-checked={isRealtimeSelected}');
  });

  it('(e) moonDisplayMode returns normal below 30 deg/frame and smooth above 30 deg/frame, and scales band opacity by size', () => {
    // 1.37-day Enceladus at 60 fps (1/60 s):
    // 5 d/s -> ~21.9 deg/frame (normal); 10 d/s -> ~43.8 deg/frame (smooth)
    expect(moonDisplayMode(1.37, 5, 1 / 60)).toBe('normal');
    expect(moonDisplayMode(1.37, 10, 1 / 60)).toBe('smooth');
    // At 30 fps (1/30 s), 5 d/s moves ~43.8 deg/frame -> smooth
    expect(moonDisplayMode(1.37, 5, 1 / 30)).toBe('smooth');
    // Exact 30 deg/frame boundary stays normal; just above switches to smooth
    expect(moonDisplayMode(1, 5, 1 / 60)).toBe('normal');
    expect(moonDisplayMode(1, 5.05, 1 / 60)).toBe('smooth');
    // Paused / zero / invalid inputs stay normal
    expect(moonDisplayMode(1.37, 0, 1 / 60)).toBe('normal');
    expect(moonDisplayMode(0, 5, 1 / 60)).toBe('normal');
    expect(moonDisplayMode(1.37, 5, 0)).toBe('normal');

    // Larger moons get brighter smooth bands, reduced motion softens slightly
    expect(computeMoonBandOpacity(0.24)).toBeGreaterThan(computeMoonBandOpacity(0.12));
    expect(computeMoonBandOpacity(0.24, true)).toBeLessThan(computeMoonBandOpacity(0.24, false));

    // Confirm OrreryViewport respects Reduce Motion when updating smooth bands
    const viewportSrc = readProjectFile('src/components/OrreryViewport.tsx');
    expect(viewportSrc).toContain('moonDisplayMode(bm.spec.orbitalPeriodDays');
    expect(viewportSrc).toContain('bm.smoothBandMesh.visible = isSmoothMoon');
  });
});
