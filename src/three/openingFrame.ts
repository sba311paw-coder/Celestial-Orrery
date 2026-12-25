import { isPhoneViewport } from '../data/phoneLayout';
import { computeTopBarLayout } from '../data/topBarResponsive';

export type Vec3Tuple = [number, number, number];

export const DEFAULT_OPENING_MARGIN_FRACTION = 0.04;
export const DEFAULT_PHONE_OPENING_BOTTOM_MARGIN_FRACTION = 0.12;
/** Phone opening view: Neptune's orbit fills 90% of the width upright, of the free height sideways. */
export const PHONE_OPENING_MARGIN_FRACTION = 0.05;
export const DEFAULT_DESKTOP_TOP_INSET_PX = 56;
export const DEFAULT_DESKTOP_BOTTOM_INSET_PX = 36;
export const DEFAULT_PHONE_PORTRAIT_TOP_INSET_PX = 44;
export const DEFAULT_PHONE_LANDSCAPE_TOP_INSET_PX = 44;
export const DEFAULT_PHONE_LANDSCAPE_DOCK_HEIGHT_PX = 44;
export const DEFAULT_PHONE_CLOSED_DOCK_HEIGHT_PX = 44;
export const DEFAULT_PHONE_PORTRAIT_BOTTOM_HEIGHT_PX = 44;
export const DEFAULT_PHONE_TICKER_HEIGHT_PX = 36;

/**
 * Pure helper returning the visible viewport size, preferring `visualViewport`,
 * then the container, then `window.innerWidth`/`innerHeight`, and never returning 0.
 */
export function getVisibleViewportSize(input?: {
  innerWidth?: number | null;
  innerHeight?: number | null;
  visualViewport?: { width?: number | null; height?: number | null } | null;
  containerWidth?: number | null;
  containerHeight?: number | null;
}): { width: number; height: number } {
  const pos = (v: unknown): number =>
    typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0;
  return {
    width:
      pos(input?.visualViewport?.width) ||
      pos(input?.containerWidth) ||
      pos(input?.innerWidth) ||
      1,
    height:
      pos(input?.visualViewport?.height) ||
      pos(input?.containerHeight) ||
      pos(input?.innerHeight) ||
      1,
  };
}

export interface OpeningRectLike {
  top: number;
  bottom: number;
  width?: number;
  height?: number;
}

const isFin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/**
 * Pure helper returning `{ topInsetPx, bottomInsetPx }` in canvas pixels from real DOM rects
 * and visible bounds (`visualViewport.offsetTop` and `offsetTop + height`).
 *
 * - Band top is the lower of `topRowRect.bottom` and `visibleTop` (never double-counts overlap).
 * - Band bottom is the higher of `bottomHudRect.top` and `visibleBottom` (never double-counts
 *   Safari bar overlap when the dock already sits above the bar).
 * - Missing/empty rects fall back to `estimateOpeningInsetsPx`.
 */
export function computeOpeningBandFromRects(input: {
  canvasRect?: OpeningRectLike | null;
  topRowRect?: OpeningRectLike | null;
  bottomHudRect?: OpeningRectLike | null;
  visibleTop?: number | null;
  visibleBottom?: number | null;
}): { topInsetPx: number; bottomInsetPx: number } {
  const cRect = input.canvasRect;
  const hasCanvas =
    Boolean(cRect) && isFin(cRect!.top) && isFin(cRect!.bottom) && cRect!.bottom > cRect!.top;
  const canvasTop = hasCanvas ? cRect!.top : 0;
  const visTop = isFin(input.visibleTop) ? input.visibleTop : canvasTop;
  const canvasBottom = hasCanvas
    ? cRect!.bottom
    : isFin(input.visibleBottom)
      ? Math.max(visTop + 1, input.visibleBottom)
      : 720;
  const visBottom = isFin(input.visibleBottom) ? input.visibleBottom : canvasBottom;
  const canvasWidth =
    cRect && isFin(cRect.width) && cRect.width > 0 ? cRect.width : 1280;
  const visHeight = Math.max(1, visBottom - visTop);
  const fallback = estimateOpeningInsetsPx(canvasWidth, visHeight);

  const hasTopRow =
    Boolean(input.topRowRect) &&
    isFin(input.topRowRect!.bottom) &&
    isFin(input.topRowRect!.top) &&
    input.topRowRect!.bottom > input.topRowRect!.top;
  const hasBottomHud =
    Boolean(input.bottomHudRect) &&
    isFin(input.bottomHudRect!.top) &&
    isFin(input.bottomHudRect!.bottom) &&
    input.bottomHudRect!.bottom > input.bottomHudRect!.top;

  const topRowBottom = hasTopRow ? input.topRowRect!.bottom : visTop + fallback.topInsetPx;
  const bottomHudTop = hasBottomHud
    ? input.bottomHudRect!.top
    : visBottom - fallback.bottomInsetPx;

  const bandTop = Math.max(topRowBottom, visTop);
  const bandBottom = Math.min(bottomHudTop, visBottom);

  return {
    topInsetPx: Math.max(0, bandTop - canvasTop),
    bottomInsetPx: Math.max(0, canvasBottom - bandBottom),
  };
}

/**
 * Estimates the vertical HUD space occupied by the top row and bottom row
 * (two-row layout on phones: 44+44 px sideways, 44+54 px upright) for
 * opening-camera framing. Never uses an open sheet height.
 */
export function estimateOpeningInsetsPx(
  width: number,
  height: number,
  measured?: { topInsetPx?: number | null; tickerHeightPx?: number | null }
): { topInsetPx: number; bottomInsetPx: number } {
  const safeW = Number.isFinite(width) && width > 0 ? width : 1280;
  const safeH = Number.isFinite(height) && height > 0 ? height : 720;

  if (isPhoneViewport(safeW, safeH)) {
    const isLandscape = safeW > safeH;
    const defaultTop = isLandscape
      ? DEFAULT_PHONE_LANDSCAPE_TOP_INSET_PX
      : DEFAULT_PHONE_PORTRAIT_TOP_INSET_PX;
    const hasExplicitTicker =
      typeof measured?.tickerHeightPx === 'number' &&
      Number.isFinite(measured.tickerHeightPx) &&
      measured.tickerHeightPx > 0;
    const defaultBottom = hasExplicitTicker
      ? DEFAULT_PHONE_CLOSED_DOCK_HEIGHT_PX + measured!.tickerHeightPx!
      : isLandscape
        ? DEFAULT_PHONE_LANDSCAPE_DOCK_HEIGHT_PX
        : DEFAULT_PHONE_PORTRAIT_BOTTOM_HEIGHT_PX;
    const topInsetPx =
      typeof measured?.topInsetPx === 'number' &&
      Number.isFinite(measured.topInsetPx) &&
      measured.topInsetPx > 0
        ? Math.min(safeH * 0.4, measured.topInsetPx)
        : defaultTop;
    const bottomInsetPx = Math.min(safeH * 0.45, defaultBottom);
    return { topInsetPx, bottomInsetPx };
  }

  const topBar = computeTopBarLayout(safeW);
  const defaultTop = topBar.rowCount * DEFAULT_DESKTOP_TOP_INSET_PX;
  const topInsetPx =
    typeof measured?.topInsetPx === 'number' &&
    Number.isFinite(measured.topInsetPx) &&
    measured.topInsetPx > 0
      ? Math.min(safeH * 0.4, measured.topInsetPx)
      : defaultTop;
  const bottomInsetPx =
    typeof measured?.tickerHeightPx === 'number' &&
    Number.isFinite(measured.tickerHeightPx) &&
    measured.tickerHeightPx > 0
      ? Math.min(safeH * 0.4, measured.tickerHeightPx)
      : DEFAULT_DESKTOP_BOTTOM_INSET_PX;
  return { topInsetPx, bottomInsetPx };
}

/**
 * Pure helper returning the vertical Three.js `camera.setViewOffset` pixel offset
 * that aims the scene origin (the Sun) at the exact vertical centre of the free band
 * between `topInsetPx` and `height - bottomInsetPx`.
 *
 * Sign convention matches `PerspectiveCamera.setViewOffset(w, h, 0, offsetY, w, h)`:
 * positive `offsetY` shifts the rendered image upward on screen.
 */
export function computeOpeningViewOffsetY(
  height: number,
  topInsetPx: number,
  bottomInsetPx: number
): number {
  const safeH = Number.isFinite(height) && height > 0 ? height : 720;
  const safeTop = Math.max(0, Math.min(safeH * 0.45, Number.isFinite(topInsetPx) ? topInsetPx : 0));
  const safeBot = Math.max(
    0,
    Math.min(safeH * 0.45, Number.isFinite(bottomInsetPx) ? bottomInsetPx : 0)
  );
  return (safeBot - safeTop) * 0.5;
}

/**
 * Horizontal Three.js `camera.setViewOffset` pixel offset that centres the rendered
 * 3D subject inside the free left area `[0, width - panelWidthPx - rightInsetPx]`
 * when a side panel is open on a landscape phone.
 * Positive `offsetX` shifts the rendered scene left on screen.
 */
export function computeSidePanelViewOffsetX(
  width: number,
  panelWidthPx: number,
  rightInsetPx = 12
): number {
  if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(panelWidthPx) || panelWidthPx <= 0) {
    return 0;
  }
  const safeRight = Math.max(0, Number.isFinite(rightInsetPx) ? rightInsetPx : 0);
  const reserved = Math.min(width * 0.65, panelWidthPx + safeRight);
  return reserved * 0.5;
}

/**
 * Pure helper that computes the opening camera position for the Solar System while
 * preserving the supplied viewing angle (`viewDirection`) and target `(0, 0, 0)`.
 *
 * Returns the smallest distance >= |viewDirection| at which the entire horizontal
 * orbit ring of radius `outerOrbitRadius` fits both horizontally and vertically
 * inside the free viewport area (between `topInsetPx` and `height - bottomInsetPx`)
 * with at least `marginFraction` (default 4%) breathing room on each side.
 *
 * When `viewOffsetY` is supplied (from `computeOpeningViewOffsetY`), projection
 * accounts for `camera.setViewOffset(width, height, 0, viewOffsetY, width, height)`.
 */
export function computeOpeningCameraPos(
  width: number,
  height: number,
  topInsetPx: number,
  bottomInsetPx: number,
  fovDeg: number,
  outerOrbitRadius: number,
  viewDirection: Vec3Tuple,
  marginFraction: number = DEFAULT_OPENING_MARGIN_FRACTION,
  viewOffsetY: number = 0,
  bottomMarginFraction?: number
): Vec3Tuple {
  const safeW = Number.isFinite(width) && width > 0 ? width : 1280;
  const safeH = Number.isFinite(height) && height > 0 ? height : 720;
  const safeOffsetY = Number.isFinite(viewOffsetY) ? viewOffsetY : 0;
  const [vx, vy, vz] = viewDirection;
  const baseLen = Math.hypot(vx, vy, vz);
  if (baseLen <= 1e-6 || !Number.isFinite(outerOrbitRadius) || outerOrbitRadius <= 0) {
    return [vx, vy, vz];
  }

  const dirX = vx / baseLen;
  const dirY = vy / baseLen;
  const dirZ = vz / baseLen;

  // Orthonormal camera basis looking from dir * d toward origin (0, 0, 0) with world up (0, 1, 0).
  const fX = -dirX;
  const fY = -dirY;
  const fZ = -dirZ;

  // right = normalize(forward x worldUp)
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

  // up = right x forward
  const uX = rY * fZ - rZ * fY;
  const uY = rZ * fX - rX * fZ;
  const uZ = rX * fY - rY * fX;

  const safeFovDeg = Math.max(10, Math.min(120, Number.isFinite(fovDeg) ? fovDeg : 46));
  const tanHalfV = Math.tan((safeFovDeg * Math.PI) / 360);
  const aspect = safeW / safeH;
  const tanHalfH = tanHalfV * aspect;

  const safeMargin = Math.max(0, Math.min(0.25, marginFraction));
  const safeTop = Math.max(0, Math.min(safeH * 0.45, Number.isFinite(topInsetPx) ? topInsetPx : 0));
  const safeBot = Math.max(
    0,
    Math.min(safeH * 0.45, Number.isFinite(bottomInsetPx) ? bottomInsetPx : 0)
  );
  const freeH = Math.max(1, safeH - safeTop - safeBot);

  const safeBotMargin =
    typeof bottomMarginFraction === 'number' && Number.isFinite(bottomMarginFraction)
      ? Math.max(0, Math.min(0.25, bottomMarginFraction))
      : isPhoneViewport(safeW, safeH)
        ? DEFAULT_PHONE_OPENING_BOTTOM_MARGIN_FRACTION
        : safeMargin;
  const topLimitPx = safeTop + safeMargin * freeH;
  const bottomLimitPx = safeH - safeBot - safeBotMargin * freeH;
  const xNdcLimit = 1 - 2 * safeMargin;

  // Pre-sample Neptune's orbital ring in the ecliptic (XZ) plane at 1° intervals.
  const SAMPLE_COUNT = 360;
  const orbitPts: Array<{ x: number; z: number }> = new Array(SAMPLE_COUNT);
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const theta = (i * 2 * Math.PI) / SAMPLE_COUNT;
    orbitPts[i] = {
      x: outerOrbitRadius * Math.cos(theta),
      z: outerOrbitRadius * Math.sin(theta),
    };
  }

  const fitsAtDistance = (d: number): boolean => {
    const camX = dirX * d;
    const camY = dirY * d;
    const camZ = dirZ * d;
    for (let i = 0; i < SAMPLE_COUNT; i++) {
      const px = orbitPts[i].x - camX;
      const py = -camY;
      const pz = orbitPts[i].z - camZ;

      const depth = px * fX + py * fY + pz * fZ;
      if (depth <= 0.1) return false;

      const xc = px * rX + py * rY + pz * rZ;
      const yc = px * uX + py * uY + pz * uZ;

      const ndcX = xc / (depth * tanHalfH);
      const ndcY = yc / (depth * tanHalfV);
      if (Math.abs(ndcX) > xNdcLimit) return false;

      const screenY = (1 - ndcY) * 0.5 * safeH - safeOffsetY;
      if (screenY < topLimitPx || screenY > bottomLimitPx) return false;
    }
    return true;
  };

  // Never pull closer than the base viewing distance on large screens.
  let lo = baseLen;
  if (fitsAtDistance(lo)) {
    return [vx, vy, vz];
  }

  let hi = Math.max(baseLen * 2, outerOrbitRadius * 4);
  while (!fitsAtDistance(hi) && hi < 2000) {
    hi *= 1.5;
  }

  for (let iter = 0; iter < 48; iter++) {
    const mid = (lo + hi) * 0.5;
    if (fitsAtDistance(mid)) {
      hi = mid;
    } else {
      lo = mid;
    }
  }

  return [dirX * hi, dirY * hi, dirZ * hi];
}

/**
 * Pure helper that fits AND vertically centres the *projected orbit ring itself*
 * (not the Sun origin) inside the measured free band `[topInsetPx, height - bottomInsetPx]`.
 *
 * Because perspective foreshortening extends the near side of a tilted orbit ring
 * farther below the Sun than the far side extends above it, aiming the Sun at the
 * band centre leaves extra sky above and pushes the ring down. This solver places
 * `offsetY = (rawMinY + rawMaxY) * 0.5 - (topInsetPx + freeH * 0.5)` so the top
 * and bottom gaps above/below the projected ring are equal (`~0%` difference) while
 * keeping at least `bottomMarginFraction` (default 8%) margin at both top and bottom.
 */
export function computeOrbitRingCenteredFraming(params: {
  width: number;
  height: number;
  topInsetPx: number;
  bottomInsetPx: number;
  fovDeg: number;
  outerOrbitRadius: number;
  viewDirection: Vec3Tuple;
  marginFraction?: number;
  bottomMarginFraction?: number;
}): { pos: Vec3Tuple; viewOffsetY: number } {
  const safeW = Number.isFinite(params.width) && params.width > 0 ? params.width : 812;
  const safeH = Number.isFinite(params.height) && params.height > 0 ? params.height : 375;
  const [vx, vy, vz] = params.viewDirection;
  const baseLen = Math.hypot(vx, vy, vz);
  const safeTop = Math.max(
    0,
    Math.min(safeH * 0.45, Number.isFinite(params.topInsetPx) ? params.topInsetPx : 0)
  );
  const maxBot = Math.max(0, Math.min(safeH * 0.55, safeH - safeTop - 48));
  const safeBot = Math.max(
    0,
    Math.min(maxBot, Number.isFinite(params.bottomInsetPx) ? params.bottomInsetPx : 0)
  );
  if (
    baseLen <= 1e-6 ||
    !Number.isFinite(params.outerOrbitRadius) ||
    params.outerOrbitRadius <= 0
  ) {
    return {
      pos: [vx, vy, vz],
      viewOffsetY: computeOpeningViewOffsetY(safeH, safeTop, safeBot),
    };
  }

  const dirX = vx / baseLen;
  const dirY = vy / baseLen;
  const dirZ = vz / baseLen;

  const fX = -dirX;
  const fY = -dirY;
  const fZ = -dirZ;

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

  const safeFovDeg = Math.max(
    10,
    Math.min(120, Number.isFinite(params.fovDeg) ? params.fovDeg : 46)
  );
  const tanHalfV = Math.tan((safeFovDeg * Math.PI) / 360);
  const tanHalfH = tanHalfV * (safeW / safeH);

  const safeMarginX = Math.max(
    0,
    Math.min(0.25, params.marginFraction ?? DEFAULT_OPENING_MARGIN_FRACTION)
  );
  const safeMarginY = Math.max(
    0,
    Math.min(
      0.25,
      typeof params.bottomMarginFraction === 'number' &&
        Number.isFinite(params.bottomMarginFraction)
        ? params.bottomMarginFraction
        : DEFAULT_PHONE_OPENING_BOTTOM_MARGIN_FRACTION
    )
  );

  const freeH = Math.max(1, safeH - safeTop - safeBot);
  const bandCenterY = safeTop + freeH * 0.5;
  const maxSpanY = freeH * (1 - 2 * safeMarginY);
  const xNdcLimit = 1 - 2 * safeMarginX;

  const SAMPLE_COUNT = 360;
  const orbitPts: Array<{ x: number; z: number }> = new Array(SAMPLE_COUNT);
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const theta = (i * 2 * Math.PI) / SAMPLE_COUNT;
    orbitPts[i] = {
      x: params.outerOrbitRadius * Math.cos(theta),
      z: params.outerOrbitRadius * Math.sin(theta),
    };
  }

  const measureAtDistance = (
    d: number
  ): { fits: boolean; minY: number; maxY: number; centerY: number } => {
    const camX = dirX * d;
    const camY = dirY * d;
    const camZ = dirZ * d;
    let minY = Infinity;
    let maxY = -Infinity;
    let fitsX = true;

    for (let i = 0; i < SAMPLE_COUNT; i++) {
      const px = orbitPts[i].x - camX;
      const py = -camY;
      const pz = orbitPts[i].z - camZ;

      const depth = px * fX + py * fY + pz * fZ;
      if (depth <= 0.1) return { fits: false, minY: 0, maxY: safeH, centerY: bandCenterY };

      const xc = px * rX + py * rY + pz * rZ;
      const yc = px * uX + py * uY + pz * uZ;

      const ndcX = xc / (depth * tanHalfH);
      const ndcY = yc / (depth * tanHalfV);
      if (Math.abs(ndcX) > xNdcLimit) fitsX = false;

      const rawY = (1 - ndcY) * 0.5 * safeH;
      if (rawY < minY) minY = rawY;
      if (rawY > maxY) maxY = rawY;
    }

    const spanY = maxY - minY;
    return {
      fits: fitsX && spanY <= maxSpanY,
      minY,
      maxY,
      centerY: (minY + maxY) * 0.5,
    };
  };

  // Search down to the closest legal distance (beyond the orbit ring itself) so the
  // ring fills the measured band instead of staying small when baseLen is farther.
  let lo = Math.max(params.outerOrbitRadius * 1.1, 1);
  let hi = Math.max(baseLen * 2, params.outerOrbitRadius * 4);
  while (!measureAtDistance(hi).fits && hi < 2000) {
    hi *= 1.5;
  }

  for (let iter = 0; iter < 48; iter++) {
    const mid = (lo + hi) * 0.5;
    if (measureAtDistance(mid).fits) {
      hi = mid;
    } else {
      lo = mid;
    }
  }

  const finalMetrics = measureAtDistance(hi);
  const viewOffsetY = finalMetrics.centerY - bandCenterY;
  return {
    pos: [dirX * hi, dirY * hi, dirZ * hi],
    viewOffsetY,
  };
}

/** A touch this close to where it started is a tap, which must not lock the opening frame. */
export const CAMERA_MOVE_TOUCH_SLOP_PX = 8;

export function isCameraMoveTouch(
  start: { x: number; y: number },
  current: { x: number; y: number },
  touchCount: number
): boolean {
  return touchCount >= 2 || Math.hypot(current.x - start.x, current.y - start.y) > CAMERA_MOVE_TOUCH_SLOP_PX;
}

/**
 * Phones: the opening frame applies again after a rotation, or after coming back to the overview
 * from a body or another view, even if the camera was moved before.
 */
export function shouldReleaseOpeningLock(s: {
  isPhone: boolean;
  wasLandscape: boolean;
  isLandscape: boolean;
  wasAway: boolean;
  isAway: boolean;
}): boolean {
  return s.isPhone && (s.wasLandscape !== s.isLandscape || (s.wasAway && !s.isAway));
}
