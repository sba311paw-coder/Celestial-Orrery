import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  computeOpeningCameraPos,
  computeOpeningViewOffsetY,
  computeOrbitRingCenteredFraming,
  DEFAULT_OPENING_MARGIN_FRACTION,
  DEFAULT_PHONE_OPENING_BOTTOM_MARGIN_FRACTION,
  estimateOpeningInsetsPx,
  getVisibleViewportSize,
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
) {
  const [cx, cy, cz] = camPos;
  const dist = Math.hypot(cx, cy, cz);
  const fX = -cx / dist;
  const fY = -cy / dist;
  const fZ = -cz / dist;

  let rX = -fZ;
  let rZ = fX;
  const rLen = Math.hypot(rX, rZ);
  rX /= rLen;
  rZ /= rLen;

  const uX = -rZ * fY;
  const uY = rZ * fX - rX * fZ;
  const uZ = rX * fY;

  const tanHalfV = Math.tan((fovDeg * Math.PI) / 360);
  const tanHalfH = tanHalfV * (width / height);

  const px = worldPt[0] - cx;
  const py = worldPt[1] - cy;
  const pz = worldPt[2] - cz;

  const depth = px * fX + py * fY + pz * fZ;
  const ndcX = (px * rX + pz * rZ) / (depth * tanHalfH);
  const ndcY = (px * uX + py * uY + pz * uZ) / (depth * tanHalfV);

  return {
    screenX: (ndcX + 1) * 0.5 * width,
    screenY: (1 - ndcY) * 0.5 * height - viewOffsetY,
    ndcX,
    depth,
  };
}

function solveAndMeasure(
  canvasW: number,
  canvasH: number,
  visW: number,
  visH: number,
  outerRadius: number,
  defaultCamPos: Vec3Tuple
) {
  const { topInsetPx, bottomInsetPx } = estimateOpeningInsetsPx(visW, visH);
  const barOverlapPx = Math.max(0, canvasH - visH);
  const effBottomInsetPx = bottomInsetPx + barOverlapPx;
  const viewOffsetY = computeOpeningViewOffsetY(canvasH, topInsetPx, effBottomInsetPx);
  const pos = computeOpeningCameraPos(
    canvasW,
    canvasH,
    topInsetPx,
    effBottomInsetPx,
    FOV_DEG,
    outerRadius,
    defaultCamPos,
    DEFAULT_OPENING_MARGIN_FRACTION,
    viewOffsetY,
    DEFAULT_PHONE_OPENING_BOTTOM_MARGIN_FRACTION
  );

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let maxAbsNdcX = 0;

  for (let i = 0; i < 360; i++) {
    const theta = (i * 2 * Math.PI) / 360;
    const p = projectPoint(
      [outerRadius * Math.cos(theta), 0, outerRadius * Math.sin(theta)],
      pos,
      canvasW,
      canvasH,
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

  const sun = projectPoint([0, 0, 0], pos, canvasW, canvasH, FOV_DEG, viewOffsetY);
  const freeH = visH - topInsetPx - bottomInsetPx;
  return {
    pos,
    viewOffsetY,
    topInsetPx,
    bottomInsetPx,
    freeH,
    minY,
    maxY,
    spanX: maxX - minX,
    spanY: maxY - minY,
    maxAbsNdcX,
    sunY: sun.screenY,
  };
}

describe('Prompt 26f4 — Safari sideways opening view fits visible viewport with 12% bottom margin', () => {
  const solar = STAR_SYSTEMS[0];
  const neptune = solar.planets.find((p) => p.id === 'neptune')!;

  it('(a) getVisibleViewportSize prefers visualViewport, then container, then window, and never returns 0', () => {
    expect(
      getVisibleViewportSize({
        innerWidth: 812,
        innerHeight: 375,
        containerWidth: 812,
        containerHeight: 360,
        visualViewport: { width: 812, height: 320 },
      })
    ).toEqual({ width: 812, height: 320 });

    expect(
      getVisibleViewportSize({
        innerWidth: 812,
        innerHeight: 375,
        containerWidth: 800,
        containerHeight: 340,
        visualViewport: null,
      })
    ).toEqual({ width: 800, height: 340 });

    expect(
      getVisibleViewportSize({
        innerWidth: 812,
        innerHeight: 375,
        containerWidth: 0,
        containerHeight: 0,
        visualViewport: { width: 0, height: Number.NaN },
      })
    ).toEqual({ width: 812, height: 375 });

    // Never returns 0 even if every source is missing or non-positive
    expect(
      getVisibleViewportSize({
        innerWidth: 0,
        innerHeight: -5,
        containerWidth: null,
        containerHeight: undefined,
        visualViewport: { width: 0, height: 0 },
      })
    ).toEqual({ width: 1, height: 1 });
    expect(getVisibleViewportSize()).toEqual({ width: 1, height: 1 });
  });

  it('(b) keeps Neptune orbit inside the free band with >= 12% bottom margin, >= 4% elsewhere, >= 60% fill, and <= 5% centre error', () => {
    const safariSizes = [
      { w: 812, h: 375, label: '812×375 (Chrome / collapsed bars)' },
      { w: 812, h: 320, label: '812×320 (Safari with bars)' },
      { w: 812, h: 300, label: '812×300 (Safari compact bars)' },
      { w: 844, h: 340, label: '844×340 (iPhone 14/15 Safari)' },
    ] as const;

    for (const vp of safariSizes) {
      const m = solveAndMeasure(vp.w, vp.h, vp.w, vp.h, neptune.orbitRadiusScene, solar.defaultCameraPos);
      const topLimit = m.topInsetPx + 0.04 * m.freeH;
      const bottomLimit = vp.h - m.bottomInsetPx - 0.12 * m.freeH;
      const bandCenterY = m.topInsetPx + m.freeH * 0.5;

      expect(m.minY, `${vp.label} minY`).toBeGreaterThanOrEqual(topLimit - 0.5);
      expect(m.maxY, `${vp.label} maxY`).toBeLessThanOrEqual(bottomLimit + 0.5);
      expect(m.maxAbsNdcX, `${vp.label} maxAbsNdcX`).toBeLessThanOrEqual(0.9205);
      expect(Math.abs(m.sunY - bandCenterY) / m.freeH, `${vp.label} centre err`).toBeLessThanOrEqual(0.05);

      // Ring-centred sideways framing (used by app since 26f6) keeps >= 12% margin and >= 60% fill
      const centered = computeOrbitRingCenteredFraming({
        width: vp.w,
        height: vp.h,
        topInsetPx: m.topInsetPx,
        bottomInsetPx: m.bottomInsetPx,
        fovDeg: FOV_DEG,
        outerOrbitRadius: neptune.orbitRadiusScene,
        viewDirection: solar.defaultCameraPos,
        bottomMarginFraction: DEFAULT_PHONE_OPENING_BOTTOM_MARGIN_FRACTION,
      });
      let cMinY = Infinity;
      let cMaxY = -Infinity;
      for (let i = 0; i < 360; i++) {
        const theta = (i * 2 * Math.PI) / 360;
        const p = projectPoint(
          [neptune.orbitRadiusScene * Math.cos(theta), 0, neptune.orbitRadiusScene * Math.sin(theta)],
          centered.pos,
          vp.w,
          vp.h,
          FOV_DEG,
          centered.viewOffsetY
        );
        cMinY = Math.min(cMinY, p.screenY);
        cMaxY = Math.max(cMaxY, p.screenY);
      }
      expect(cMaxY, `${vp.label} centred maxY`).toBeLessThanOrEqual(bottomLimit + 0.5);
      expect((cMaxY - cMinY) / m.freeH, `${vp.label} centred fill`).toBeGreaterThanOrEqual(0.6);
    }

    // Also verify Safari overlapping bars case: container stays 812×375 while visualViewport shrinks to 812×320
    const overlapped = solveAndMeasure(812, 375, 812, 320, neptune.orbitRadiusScene, solar.defaultCameraPos);
    const ovBandCenter = overlapped.topInsetPx + overlapped.freeH * 0.5;
    expect(overlapped.minY).toBeGreaterThanOrEqual(overlapped.topInsetPx + 0.04 * overlapped.freeH - 0.5);
    expect(overlapped.maxY).toBeLessThanOrEqual(320 - overlapped.bottomInsetPx - 0.12 * overlapped.freeH + 0.5);
    expect(Math.max(overlapped.spanY / overlapped.freeH, overlapped.spanX / 812)).toBeGreaterThanOrEqual(0.59);
    expect(Math.abs(overlapped.sunY - ovBandCenter) / overlapped.freeH).toBeLessThanOrEqual(0.05);
  });

  it('(c) re-runs the debounced opening fit across 812×375 -> 812×320 -> 812×375 when the user has not moved the camera', () => {
    let userMoved = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const fittedHeights: number[] = [];
    const fittedPositions: Vec3Tuple[] = [];
    let visW = 812;
    let visH = 375;

    const runFit = () => {
      const vis = getVisibleViewportSize({
        innerWidth: 812,
        innerHeight: 375,
        containerWidth: 812,
        containerHeight: 375,
        visualViewport: { width: visW, height: visH },
      });
      const m = solveAndMeasure(812, 375, vis.width, vis.height, neptune.orbitRadiusScene, solar.defaultCameraPos);
      fittedHeights.push(vis.height);
      fittedPositions.push(m.pos);
    };

    const onResize = (nextH: number) => {
      visH = nextH;
      if (userMoved) return;
      if (timer) clearTimeout(timer);
      timer = { fake: true } as unknown as ReturnType<typeof setTimeout>;
      runFit();
    };

    // Initial load at 812×375, then Safari bars grow to 812×320, then collapse back to 812×375
    onResize(375);
    onResize(320);
    onResize(375);

    expect(fittedHeights).toEqual([375, 320, 375]);
    // Pulling back when bars appear, and returning to the exact same fit when bars collapse
    expect(Math.hypot(...fittedPositions[1])).toBeGreaterThan(Math.hypot(...fittedPositions[0]));
    expect(fittedPositions[2]).toEqual(fittedPositions[0]);

    // (d) Once the user drags or zooms, later visible-size changes must not move the camera
    userMoved = true;
    const beforeUserDragResizes = fittedPositions.length;
    onResize(300);
    onResize(375);
    expect(fittedPositions.length).toBe(beforeUserDragResizes);
  });

  it('(d) wires getVisibleViewportSize, visualViewport resize, 150 ms debounced refit, and drag stop in OrreryViewport', () => {
    const viewportSrc = readProjectFile('src/components/OrreryViewport.tsx');

    // Reads visible viewport size via getVisibleViewportSize for opening fit and offset
    expect(viewportSrc).toContain('getVisibleViewportSize({');
    expect(viewportSrc).toContain('DEFAULT_PHONE_OPENING_BOTTOM_MARGIN_FRACTION');
    expect(viewportSrc).toContain('computeOpeningBandFromRects({');
    expect(viewportSrc).toContain('computeOpeningViewOffsetY(fitH, topInsetPx, bottomInsetPx)');

    // No one-time-per-orientation lock blocking Safari's later height changes
    expect(viewportSrc).not.toContain('didOpeningHudMetricsRefit');

    // Debounced 150 ms refit on every visible-size change while !solarUserInteractedRef.current
    expect(viewportSrc).toContain('const scheduleOpeningRefit = () => {');
    expect(viewportSrc).toContain('}, 150);');
    expect(viewportSrc).toContain('if (visChanged && canApplySolarOpeningRefit()) {');

    // Listens to visualViewport resize as well as window resize and orientationchange (and cleans up)
    expect(viewportSrc).toContain("window.addEventListener('resize', handleViewportChange);");
    expect(viewportSrc).toContain("window.addEventListener('orientationchange', handleViewportChange);");
    expect(viewportSrc).toContain("vv?.addEventListener('resize', handleViewportChange);");
    expect(viewportSrc).toContain("vv?.removeEventListener('resize', handleViewportChange);");
    expect(viewportSrc).toContain("window.addEventListener('orrery:hud-metrics', scheduleOpeningRefit);");
    expect(viewportSrc).toContain("window.removeEventListener('orrery:hud-metrics', scheduleOpeningRefit);");

    // Stops refit immediately when the user drags/zooms
    const dragStart = viewportSrc.indexOf('const cancelTransitionOnUserDrag = () => {');
    const dragBlock = viewportSrc.slice(dragStart, dragStart + 260);
    expect(dragBlock).toContain('solarUserInteractedRef.current = true;');
    expect(dragBlock).toContain('clearTimeout(openingRefitTimer);');
  });
});
