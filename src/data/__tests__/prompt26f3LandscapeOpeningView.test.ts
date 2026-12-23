import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  computeOpeningCameraPos,
  computeOpeningViewOffsetY,
  DEFAULT_OPENING_MARGIN_FRACTION,
  DEFAULT_PHONE_CLOSED_DOCK_HEIGHT_PX,
  DEFAULT_PHONE_TICKER_HEIGHT_PX,
  estimateOpeningInsetsPx,
  type Vec3Tuple,
} from '../../three/openingFrame';
import { STAR_SYSTEMS } from '../systems';

const ROOT = process.cwd();
const FOV_DEG = 46;

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function projectPoint(
  worldPt: Vec3Tuple,
  camPos: Vec3Tuple,
  width: number,
  height: number,
  fovDeg: number,
  viewOffsetY: number
): { screenX: number; screenY: number; ndcX: number; ndcY: number; depth: number } {
  const [cx, cy, cz] = camPos;
  const dist = Math.hypot(cx, cy, cz);
  const fX = -cx / dist;
  const fY = -cy / dist;
  const fZ = -cz / dist;

  let rX = -fZ;
  let rY = 0;
  let rZ = fX;
  const rLen = Math.hypot(rX, rY, rZ);
  if (rLen > 1e-6) {
    rX /= rLen;
    rZ /= rLen;
  } else {
    rX = 1;
    rY = 0;
    rZ = 0;
  }

  const uX = rY * fZ - rZ * fY;
  const uY = rZ * fX - rX * fZ;
  const uZ = rX * fY - rY * fX;

  const tanHalfV = Math.tan((fovDeg * Math.PI) / 360);
  const tanHalfH = tanHalfV * (width / height);

  const px = worldPt[0] - cx;
  const py = worldPt[1] - cy;
  const pz = worldPt[2] - cz;

  const depth = px * fX + py * fY + pz * fZ;
  const xc = px * rX + py * rY + pz * rZ;
  const yc = px * uX + py * uY + pz * uZ;

  const ndcX = xc / (depth * tanHalfH);
  const ndcY = yc / (depth * tanHalfV);

  const screenX = (ndcX + 1) * 0.5 * width;
  // PerspectiveCamera.setViewOffset(w, h, 0, offsetY, w, h): positive offsetY shifts image upward
  const screenY = (1 - ndcY) * 0.5 * height - viewOffsetY;

  return { screenX, screenY, ndcX, ndcY, depth };
}

function measureNeptuneProjection(
  width: number,
  height: number,
  camPos: Vec3Tuple,
  outerRadius: number,
  viewOffsetY: number
) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let maxAbsNdcX = 0;

  for (let i = 0; i < 360; i++) {
    const theta = (i * 2 * Math.PI) / 360;
    const p = projectPoint(
      [outerRadius * Math.cos(theta), 0, outerRadius * Math.sin(theta)],
      camPos,
      width,
      height,
      FOV_DEG,
      viewOffsetY
    );
    expect(p.depth).toBeGreaterThan(0.1);
    minX = Math.min(minX, p.screenX);
    maxX = Math.max(maxX, p.screenX);
    minY = Math.min(minY, p.screenY);
    maxY = Math.max(maxY, p.screenY);
    maxAbsNdcX = Math.max(maxAbsNdcX, Math.abs(p.ndcX));
  }

  const sun = projectPoint([0, 0, 0], camPos, width, height, FOV_DEG, viewOffsetY);
  return {
    minX,
    maxX,
    minY,
    maxY,
    spanX: maxX - minX,
    spanY: maxY - minY,
    maxAbsNdcX,
    sunY: sun.screenY,
  };
}

describe('Prompt 26f3 — Solar System opening view fills the free band on sideways iPhone', () => {
  const solar = STAR_SYSTEMS[0];
  const neptune = solar.planets.find((p) => p.id === 'neptune')!;
  const viewports = [
    { w: 812, h: 375, label: '812×375 (iPhone sideways)' },
    { w: 844, h: 390, label: '844×390 (iPhone sideways)' },
    { w: 932, h: 430, label: '932×430 (iPhone Pro Max sideways)' },
    { w: 390, h: 844, label: '390×844 (iPhone upright)' },
    { w: 1440, h: 900, label: '1440×900 (desktop)' },
  ] as const;

  it('(a)(b)(c) keeps Neptune orbit inside the free band with >= 4% margin, fills >= 60%, and centres the Sun within 5%', () => {
    for (const vp of viewports) {
      const { topInsetPx, bottomInsetPx } = estimateOpeningInsetsPx(vp.w, vp.h);
      const viewOffsetY = computeOpeningViewOffsetY(vp.h, topInsetPx, bottomInsetPx);
      expect(viewOffsetY).toBeCloseTo((bottomInsetPx - topInsetPx) / 2, 6);

      const pos = computeOpeningCameraPos(
        vp.w,
        vp.h,
        topInsetPx,
        bottomInsetPx,
        FOV_DEG,
        neptune.orbitRadiusScene,
        solar.defaultCameraPos,
        DEFAULT_OPENING_MARGIN_FRACTION,
        viewOffsetY,
        DEFAULT_OPENING_MARGIN_FRACTION
      );

      const proj = measureNeptuneProjection(
        vp.w,
        vp.h,
        pos,
        neptune.orbitRadiusScene,
        viewOffsetY
      );

      const freeH = vp.h - topInsetPx - bottomInsetPx;
      const topLimit = topInsetPx + DEFAULT_OPENING_MARGIN_FRACTION * freeH;
      const bottomLimit = vp.h - bottomInsetPx - DEFAULT_OPENING_MARGIN_FRACTION * freeH;
      const bandCenterY = topInsetPx + freeH * 0.5;

      // (a) Whole orbit inside free band with >= 4% margin horizontally and vertically
      expect(proj.minY, `${vp.label} minY`).toBeGreaterThanOrEqual(topLimit - 0.5);
      expect(proj.maxY, `${vp.label} maxY`).toBeLessThanOrEqual(bottomLimit + 0.5);
      expect(proj.maxAbsNdcX, `${vp.label} maxAbsNdcX`).toBeLessThanOrEqual(
        1 - 2 * DEFAULT_OPENING_MARGIN_FRACTION + 0.001
      );

      // (b) Orbit fills at least 60% of free band height or width (whichever limits it)
      const fillH = proj.spanY / freeH;
      const fillW = proj.spanX / vp.w;
      expect(Math.max(fillH, fillW), `${vp.label} fill`).toBeGreaterThanOrEqual(0.6);

      // (c) Sun / orbit centre within 5% of the free band centre
      const centerErrFraction = Math.abs(proj.sunY - bandCenterY) / freeH;
      expect(centerErrFraction, `${vp.label} centre error`).toBeLessThanOrEqual(0.05);
    }
  });

  it('(d) matches the previous desktop 1440×900 opening distance within 10%', () => {
    const { topInsetPx, bottomInsetPx } = estimateOpeningInsetsPx(1440, 900);
    const viewOffsetY = computeOpeningViewOffsetY(900, topInsetPx, bottomInsetPx);

    const baselinePos = computeOpeningCameraPos(
      1440,
      900,
      topInsetPx,
      bottomInsetPx,
      FOV_DEG,
      neptune.orbitRadiusScene,
      solar.defaultCameraPos
    );
    const newPos = computeOpeningCameraPos(
      1440,
      900,
      topInsetPx,
      bottomInsetPx,
      FOV_DEG,
      neptune.orbitRadiusScene,
      solar.defaultCameraPos,
      DEFAULT_OPENING_MARGIN_FRACTION,
      viewOffsetY
    );

    const baselineDist = Math.hypot(...baselinePos);
    const newDist = Math.hypot(...newPos);
    const relDiff = Math.abs(newDist - baselineDist) / baselineDist;
    expect(relDiff).toBeLessThanOrEqual(0.1);
  });

  it('prevents the 812×375 sliver regression and always frames for the closed dock on phones', () => {
    const insets = estimateOpeningInsetsPx(812, 375);
    expect(insets.bottomInsetPx).toBe(
      DEFAULT_PHONE_CLOSED_DOCK_HEIGHT_PX + DEFAULT_PHONE_TICKER_HEIGHT_PX
    );

    // Passing an open-dock bottom height is no longer accepted by estimateOpeningInsetsPx;
    // measured ticker height still adjusts the closed-dock bottom inset.
    const withMeasuredTicker = estimateOpeningInsetsPx(812, 375, {
      topInsetPx: 50,
      tickerHeightPx: 42,
    });
    expect(withMeasuredTicker).toEqual({
      topInsetPx: 50,
      bottomInsetPx: DEFAULT_PHONE_CLOSED_DOCK_HEIGHT_PX + 42,
    });

    const viewOffsetY = computeOpeningViewOffsetY(375, insets.topInsetPx, insets.bottomInsetPx);
    const pos = computeOpeningCameraPos(
      812,
      375,
      insets.topInsetPx,
      insets.bottomInsetPx,
      FOV_DEG,
      neptune.orbitRadiusScene,
      solar.defaultCameraPos,
      DEFAULT_OPENING_MARGIN_FRACTION,
      viewOffsetY
    );
    // Previously pulled to 680–1097 when using open-dock --hud-bottom with no viewOffsetY
    expect(Math.hypot(...pos)).toBeLessThan(250);
  });

  it('wires viewOffsetY cleanly in OrreryViewport without reading --hud-bottom or clobbering Galaxy View', () => {
    const viewportSrc = readProjectFile('src/components/OrreryViewport.tsx');

    const framingStart = viewportSrc.indexOf('const getSolarOpeningFraming =');
    const framingEnd = viewportSrc.indexOf('const getSolarOpeningPos =', framingStart);
    expect(framingStart).toBeGreaterThan(-1);
    expect(framingEnd).toBeGreaterThan(framingStart);

    const framingBlock = viewportSrc.slice(framingStart, framingEnd);
    expect(framingBlock).toContain('computeOpeningBandFromRects({');
    expect(framingBlock).toContain('topRowRect');
    expect(framingBlock).toContain('bottomHudRect');
    expect(framingBlock).not.toContain('--hud-bottom');
    expect(framingBlock).toContain('computeOpeningViewOffsetY');

    // Separate tracking flag from hasGalaxyViewOffset
    expect(viewportSrc).toContain('let hasOpeningViewOffset = false;');
    expect(viewportSrc).toContain('let openingRefitTimer:');
    expect(viewportSrc).toContain('clearOpeningViewOffset();');
    expect(viewportSrc).toContain('} else if (!hasGalaxyViewOffset) {');
    expect(viewportSrc).toContain('hasOpeningViewOffset &&');

    // Debounced opening refit on viewport/HUD changes
    expect(viewportSrc).toContain(
      "window.addEventListener('orientationchange', handleViewportChange);"
    );
    expect(viewportSrc).toContain(
      "window.addEventListener('orrery:hud-metrics', scheduleOpeningRefit);"
    );
    expect(viewportSrc).toContain(
      "window.removeEventListener('orrery:hud-metrics', scheduleOpeningRefit);"
    );
  });
});
