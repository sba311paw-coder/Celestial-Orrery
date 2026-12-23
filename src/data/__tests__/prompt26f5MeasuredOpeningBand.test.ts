import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  computeOpeningBandFromRects,
  computeOpeningCameraPos,
  computeOpeningViewOffsetY,
  DEFAULT_OPENING_MARGIN_FRACTION,
  DEFAULT_PHONE_CLOSED_DOCK_HEIGHT_PX,
  DEFAULT_PHONE_LANDSCAPE_TOP_INSET_PX,
  DEFAULT_PHONE_OPENING_BOTTOM_MARGIN_FRACTION,
  DEFAULT_PHONE_TICKER_HEIGHT_PX,
  estimateOpeningInsetsPx,
  type OpeningRectLike,
  type Vec3Tuple,
} from '../../three/openingFrame';
import { isPhoneViewport } from '../phoneLayout';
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

function fitAndMeasure(
  canvasRect: OpeningRectLike & { width: number; height: number },
  topRowRect: OpeningRectLike | null,
  bottomHudRect: OpeningRectLike | null,
  visibleTop: number,
  visibleBottom: number,
  outerRadius: number,
  defaultCamPos: Vec3Tuple
) {
  const { topInsetPx, bottomInsetPx } = computeOpeningBandFromRects({
    canvasRect,
    topRowRect,
    bottomHudRect,
    visibleTop,
    visibleBottom,
  });
  const cW = canvasRect.width;
  const cH = canvasRect.height;
  const visH = Math.max(1, visibleBottom - visibleTop);
  const viewOffsetY = computeOpeningViewOffsetY(cH, topInsetPx, bottomInsetPx);
  const isPhone = isPhoneViewport(cW, visH);
  const pos = computeOpeningCameraPos(
    cW,
    cH,
    topInsetPx,
    bottomInsetPx,
    FOV_DEG,
    outerRadius,
    defaultCamPos,
    DEFAULT_OPENING_MARGIN_FRACTION,
    viewOffsetY,
    isPhone ? DEFAULT_PHONE_OPENING_BOTTOM_MARGIN_FRACTION : undefined
  );

  let minY = Infinity;
  let maxY = -Infinity;
  let maxAbsNdcX = 0;

  for (let i = 0; i < 360; i++) {
    const theta = (i * 2 * Math.PI) / 360;
    const p = projectPoint(
      [outerRadius * Math.cos(theta), 0, outerRadius * Math.sin(theta)],
      pos,
      cW,
      cH,
      FOV_DEG,
      viewOffsetY
    );
    expect(p.depth).toBeGreaterThan(0.1);
    minY = Math.min(minY, p.screenY);
    maxY = Math.max(maxY, p.screenY);
    maxAbsNdcX = Math.max(maxAbsNdcX, Math.abs(p.ndcX));
  }

  const sun = projectPoint([0, 0, 0], pos, cW, cH, FOV_DEG, viewOffsetY);
  const freeH = cH - topInsetPx - bottomInsetPx;
  return {
    topInsetPx,
    bottomInsetPx,
    freeH,
    viewOffsetY,
    pos,
    dist: Math.hypot(...pos),
    minY,
    maxY,
    spanY: maxY - minY,
    maxAbsNdcX,
    sunY: sun.screenY,
    bandCenterY: topInsetPx + freeH * 0.5,
  };
}

describe('Prompt 26f5 — Measured opening band from real rects, ?fitdebug=1 overlay, and main chunk < 1.35 MB', () => {
  const solar = STAR_SYSTEMS[0];
  const neptune = solar.planets.find((p) => p.id === 'neptune')!;

  it('(a) computeOpeningBandFromRects measures real rects relative to canvas top and falls back when rects are missing', () => {
    // Band top = lower (max) of topRow.bottom and visibleTop; band bottom = higher (min) of bottomHud.top and visibleBottom
    expect(
      computeOpeningBandFromRects({
        canvasRect: { top: 10, bottom: 385, width: 812, height: 375 },
        topRowRect: { top: 10, bottom: 62 },
        bottomHudRect: { top: 240, bottom: 330 },
        visibleTop: 20,
        visibleBottom: 330,
      })
    ).toEqual({
      topInsetPx: 52, // 62 - 10
      bottomInsetPx: 145, // 385 - 240
    });

    // When visibleTop sits lower than topRow.bottom, visibleTop wins
    expect(
      computeOpeningBandFromRects({
        canvasRect: { top: 0, bottom: 375, width: 812, height: 375 },
        topRowRect: { top: 0, bottom: 44 },
        bottomHudRect: { top: 295, bottom: 375 },
        visibleTop: 58,
        visibleBottom: 320,
      })
    ).toEqual({
      topInsetPx: 58,
      bottomInsetPx: 80, // min(295, 320) = 295 -> 375 - 295 = 80
    });

    // Missing rects fall back to estimateOpeningInsetsPx for the visible size
    const est = estimateOpeningInsetsPx(812, 320);
    expect(est).toEqual({
      topInsetPx: DEFAULT_PHONE_LANDSCAPE_TOP_INSET_PX,
      bottomInsetPx: DEFAULT_PHONE_CLOSED_DOCK_HEIGHT_PX + DEFAULT_PHONE_TICKER_HEIGHT_PX,
    });
    expect(
      computeOpeningBandFromRects({
        canvasRect: { top: 0, bottom: 375, width: 812, height: 375 },
        topRowRect: null,
        bottomHudRect: null,
        visibleTop: 0,
        visibleBottom: 320,
      })
    ).toEqual({
      topInsetPx: est.topInsetPx,
      bottomInsetPx: 375 - (320 - est.bottomInsetPx),
    });
  });

  it('(b) keeps Neptune orbit inside the measured band with >= 8% bottom, >= 4% top, >= 60% fill, and <= 5% centre error on Safari cases', () => {
    const safariCases = [
      {
        label: '812×375 canvas, visible 812×320 at offsetTop 0 (raised dock)',
        canvas: { top: 0, bottom: 375, width: 812, height: 375 },
        topRow: { top: 0, bottom: 52 },
        bottomHud: { top: 219, bottom: 320 },
        visTop: 0,
        visBot: 320,
      },
      {
        label: '812×375 canvas, visible 812×320 at offsetTop 0 (fallback bottom)',
        canvas: { top: 0, bottom: 375, width: 812, height: 375 },
        topRow: { top: 0, bottom: 52 },
        bottomHud: null,
        visTop: 0,
        visBot: 320,
      },
      {
        label: '812×320 exact canvas',
        canvas: { top: 0, bottom: 320, width: 812, height: 320 },
        topRow: { top: 0, bottom: 52 },
        bottomHud: { top: 240, bottom: 320 },
        visTop: 0,
        visBot: 320,
      },
      {
        label: '844×390 canvas whose bottom 60 px sit under Safari bar',
        canvas: { top: 0, bottom: 390, width: 844, height: 390 },
        topRow: { top: 0, bottom: 52 },
        bottomHud: { top: 250, bottom: 330 },
        visTop: 0,
        visBot: 330,
      },
    ] as const;

    for (const sc of safariCases) {
      const m = fitAndMeasure(
        sc.canvas,
        sc.topRow,
        sc.bottomHud,
        sc.visTop,
        sc.visBot,
        neptune.orbitRadiusScene,
        solar.defaultCameraPos
      );
      expect(m.minY, `${sc.label} minY`).toBeGreaterThanOrEqual(m.topInsetPx + 0.04 * m.freeH - 0.5);
      expect(m.maxY, `${sc.label} maxY`).toBeLessThanOrEqual(
        sc.canvas.height - m.bottomInsetPx - 0.12 * m.freeH + 0.5
      );
      expect(m.maxAbsNdcX, `${sc.label} maxAbsNdcX`).toBeLessThanOrEqual(0.9205);
      expect(m.spanY / m.freeH, `${sc.label} fillH`).toBeGreaterThanOrEqual(0.6);
      expect(Math.abs(m.sunY - m.bandCenterY) / m.freeH, `${sc.label} centre err`).toBeLessThanOrEqual(
        0.05
      );
    }
  });

  it('(c) never double-counts Safari bar overlap when the bottom HUD rect already sits above the bar', () => {
    const band = computeOpeningBandFromRects({
      canvasRect: { top: 0, bottom: 375, width: 812, height: 375 },
      topRowRect: { top: 0, bottom: 52 },
      // Dock+ticker already sit above Safari's 55 px bottom bar (bottom=320, top=219)
      bottomHudRect: { top: 219, bottom: 320 },
      visibleTop: 0,
      visibleBottom: 320,
    });
    // Exact distance from canvas bottom (375) to dock top (219) is 156 — NOT 156 + 55 = 211
    expect(band.bottomInsetPx).toBe(156);

    // OrreryViewport no longer adds barOverlapPx separately
    const viewportSrc = readProjectFile('src/components/OrreryViewport.tsx');
    expect(viewportSrc).not.toContain('barOverlapPx');
    expect(viewportSrc).toContain('computeOpeningBandFromRects({');
  });

  it('(d) preserves desktop 1440×900 and upright phone 390×844 opening camera distance within 2%', () => {
    for (const vp of [
      { w: 1440, h: 900, top: 56, bot: 36 },
      { w: 390, h: 844, top: 96, bot: 80 },
    ] as const) {
      const baselineOffset = computeOpeningViewOffsetY(vp.h, vp.top, vp.bot);
      const baselinePos = computeOpeningCameraPos(
        vp.w,
        vp.h,
        vp.top,
        vp.bot,
        FOV_DEG,
        neptune.orbitRadiusScene,
        solar.defaultCameraPos,
        DEFAULT_OPENING_MARGIN_FRACTION,
        baselineOffset
      );
      const measured = fitAndMeasure(
        { top: 0, bottom: vp.h, width: vp.w, height: vp.h },
        { top: 0, bottom: vp.top },
        { top: vp.h - vp.bot, bottom: vp.h },
        0,
        vp.h,
        neptune.orbitRadiusScene,
        solar.defaultCameraPos
      );
      const baselineDist = Math.hypot(...baselinePos);
      const relDiff = Math.abs(measured.dist - baselineDist) / baselineDist;
      expect(relDiff).toBeLessThanOrEqual(0.02);
    }
  });

  it('(e) keeps the main entry chunk under 1.35 MB and renders the ?fitdebug=1 overlay only when requested', () => {
    const assetsDir = path.join(ROOT, 'dist/assets');
    const entryFile = fs
      .readdirSync(assetsDir)
      .find((f) => f.startsWith('index-') && f.endsWith('.js'));
    expect(entryFile, 'built dist/assets/index-*.js').toBeTruthy();
    const sizeBytes = fs.statSync(path.join(assetsDir, entryFile!)).size;
    expect(sizeBytes).toBeLessThan(1_350_000);

    const viewportSrc = readProjectFile('src/components/OrreryViewport.tsx');
    expect(viewportSrc).toContain("new URLSearchParams(window.location.search).get('fitdebug') === '1'");
    expect(viewportSrc).toContain('data-testid="fit-debug-overlay"');
    expect(viewportSrc).toContain('font-mono text-[11px]');
    expect(viewportSrc).toContain("console.log('[fitdebug]\\n' + txt)");
    // planetaryInteriors is lazy-loaded in both App.tsx and OrreryViewport.tsx
    expect(viewportSrc).toContain("const loadPlanetaryInteriorsModule = lazyFeature(() => import('../data/planetaryInteriors'));");
    const appSrc = readProjectFile('src/App.tsx');
    expect(appSrc).toContain("import('./data/planetaryInteriors')");
  });
});
