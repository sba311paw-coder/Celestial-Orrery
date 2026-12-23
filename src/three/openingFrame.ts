import { isPhoneViewport, PHONE_MENU_BAR_ONLY_DOCK_HEIGHT_PX } from '../data/phoneLayout';
import { computeTopBarLayout } from '../data/topBarResponsive';

export type Vec3Tuple = [number, number, number];

export const DEFAULT_OPENING_MARGIN_FRACTION = 0.04;
export const DEFAULT_DESKTOP_TOP_INSET_PX = 56;
export const DEFAULT_DESKTOP_BOTTOM_INSET_PX = 36;
export const DEFAULT_PHONE_PORTRAIT_TOP_INSET_PX = 96;
export const DEFAULT_PHONE_LANDSCAPE_TOP_INSET_PX = 52;
export const DEFAULT_PHONE_LANDSCAPE_DOCK_HEIGHT_PX = 54;
export const DEFAULT_PHONE_TICKER_HEIGHT_PX = 36;

/**
 * Estimates the vertical HUD space occupied by the top bar and bottom bar/events ticker
 * for opening-camera framing across phones, iPads, and desktops using the shared layout helpers.
 */
export function estimateOpeningInsetsPx(
  width: number,
  height: number,
  measured?: { topInsetPx?: number | null; bottomInsetPx?: number | null }
): { topInsetPx: number; bottomInsetPx: number } {
  const safeW = Number.isFinite(width) && width > 0 ? width : 1280;
  const safeH = Number.isFinite(height) && height > 0 ? height : 720;

  if (isPhoneViewport(safeW, safeH)) {
    const isLandscape = safeW > safeH;
    const defaultTop = isLandscape
      ? DEFAULT_PHONE_LANDSCAPE_TOP_INSET_PX
      : DEFAULT_PHONE_PORTRAIT_TOP_INSET_PX;
    const dockHeightPx = isLandscape
      ? DEFAULT_PHONE_LANDSCAPE_DOCK_HEIGHT_PX
      : PHONE_MENU_BAR_ONLY_DOCK_HEIGHT_PX;
    const defaultBottom = dockHeightPx + DEFAULT_PHONE_TICKER_HEIGHT_PX;
    const topInsetPx =
      isLandscape &&
      typeof measured?.topInsetPx === 'number' &&
      Number.isFinite(measured.topInsetPx) &&
      measured.topInsetPx > 0
        ? Math.min(safeH * 0.4, measured.topInsetPx)
        : defaultTop;
    const bottomInsetPx =
      isLandscape &&
      typeof measured?.bottomInsetPx === 'number' &&
      Number.isFinite(measured.bottomInsetPx) &&
      measured.bottomInsetPx > 0
        ? Math.min(safeH * 0.45, measured.bottomInsetPx)
        : defaultBottom;
    return { topInsetPx, bottomInsetPx };
  }

  const topBar = computeTopBarLayout(safeW);
  const topInsetPx = topBar.rowCount * DEFAULT_DESKTOP_TOP_INSET_PX;
  const bottomInsetPx = DEFAULT_DESKTOP_BOTTOM_INSET_PX;
  return { topInsetPx, bottomInsetPx };
}

/**
 * Pure helper that computes the opening camera position for the Solar System while
 * preserving the supplied viewing angle (`viewDirection`) and target `(0, 0, 0)`.
 *
 * Returns the smallest distance >= |viewDirection| at which the entire horizontal
 * orbit ring of radius `outerOrbitRadius` fits both horizontally and vertically
 * inside the free viewport area (between `topInsetPx` and `height - bottomInsetPx`)
 * with at least `marginFraction` (default 4%) breathing room on each side.
 */
export function computeOpeningCameraPos(
  width: number,
  height: number,
  topInsetPx: number,
  bottomInsetPx: number,
  fovDeg: number,
  outerOrbitRadius: number,
  viewDirection: Vec3Tuple,
  marginFraction: number = DEFAULT_OPENING_MARGIN_FRACTION
): Vec3Tuple {
  const safeW = Number.isFinite(width) && width > 0 ? width : 1280;
  const safeH = Number.isFinite(height) && height > 0 ? height : 720;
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

  const topLimitPx = safeTop + safeMargin * freeH;
  const bottomLimitPx = safeH - safeBot - safeMargin * freeH;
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

      const screenY = (1 - ndcY) * 0.5 * safeH;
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
