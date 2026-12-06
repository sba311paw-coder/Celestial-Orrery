import { CelestialBodyData } from './systems';

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const TWO_PI = Math.PI * 2;
const VISUAL_ECCENTRICITY_CAP = 0.28;

export interface Vec3Coords {
  x: number;
  y: number;
  z: number;
}

export function normalizePositiveDegrees(deg: number): number {
  const wrapped = ((deg % 360) + 360) % 360;
  return wrapped >= 360 ? 0 : wrapped;
}

export function normalizeSignedDegrees(deg: number): number {
  let wrapped = normalizePositiveDegrees(deg);
  if (wrapped > 180) wrapped -= 360;
  return Object.is(wrapped, -0) ? 0 : wrapped;
}

/**
 * Converts a longitudinal mean-anomaly phase offset (degrees) into an equivalent
 * epoch shift in simulation days so Keplerian position, vis-viva velocity,
 * Lagrange points, tidal forces, and resonance alignment remain 100% consistent.
 */
export function phaseOffsetDegToDays(
  orbitalPeriodDays: number,
  phaseOffsetDeg: number
): number {
  if (!Number.isFinite(orbitalPeriodDays) || orbitalPeriodDays <= 0) return 0;
  if (!Number.isFinite(phaseOffsetDeg) || phaseOffsetDeg === 0) return 0;
  return (phaseOffsetDeg / 360) * orbitalPeriodDays;
}

/**
 * Computes the exact unit normal vector perpendicular to a planet's inclined 3D
 * orbital plane in Y-up scene coordinates (matching `computeKeplerianState`).
 */
export function getOrbitalPlaneNormal(
  body: CelestialBodyData,
  out: Vec3Coords = { x: 0, y: 1, z: 0 }
): Vec3Coords {
  const iRad = body.inclinationDeg * DEG_TO_RAD;
  const bigOmegaRad = body.longitudeAscendingNodeDeg * DEG_TO_RAD;
  const sinI = Math.sin(iRad);
  const cosI = Math.cos(iRad);
  out.x = sinI * Math.sin(bigOmegaRad);
  out.y = cosI;
  out.z = -sinI * Math.cos(bigOmegaRad);
  return out;
}

/**
 * Applies the exact inverse Euler rotation (Ω, i, ω) to map a 3D point on the
 * planet's orbital plane back into 2D perifocal coordinates `(xOrb, zOrb)`.
 */
export function projectWorldPointToOrbitalPlane(
  body: CelestialBodyData,
  wx: number,
  wy: number,
  wz: number
): { xOrb: number; zOrb: number } {
  const iRad = body.inclinationDeg * DEG_TO_RAD;
  const omegaRad = body.argPeriapsisDeg * DEG_TO_RAD;
  const bigOmegaRad = body.longitudeAscendingNodeDeg * DEG_TO_RAD;

  const cosO = Math.cos(bigOmegaRad);
  const sinO = Math.sin(bigOmegaRad);
  const cosI = Math.cos(iRad);
  const sinI = Math.sin(iRad);
  const cosW = Math.cos(omegaRad);
  const sinW = Math.sin(omegaRad);

  // Inverse of Y-axis rotation by Ω
  const x1 = wx * cosO + wz * sinO;
  const z2 = -wx * sinO + wz * cosO;

  // Inverse of X-axis inclination rotation by i
  const z1 = wy * sinI + z2 * cosI;

  // Inverse of argument of periapsis rotation by ω
  const xOrb = x1 * cosW + z1 * sinW;
  const zOrb = -x1 * sinW + z1 * cosW;

  return { xOrb, zOrb };
}

/**
 * Maps a 3D point lying on a planet's inclined orbital plane to the exact
 * Keplerian mean anomaly `M ∈ [0, 2π)` corresponding to that ray direction
 * from the host star.
 */
export function worldPointToOrbitMeanAnomalyRad(
  body: CelestialBodyData,
  wx: number,
  wy: number,
  wz: number
): number {
  const { xOrb, zOrb } = projectWorldPointToOrbitalPlane(body, wx, wy, wz);
  if (Math.hypot(xOrb, zOrb) < 1e-6) return 0;

  // True anomaly along the visual ellipse as seen from the star focus at (0, 0)
  const nu = Math.atan2(zOrb, xOrb);
  const e = Math.min(Math.max(0, body.eccentricity), 0.85);
  const eVisual = Math.min(e, VISUAL_ECCENTRICITY_CAP);

  // Convert visual true anomaly -> eccentric anomaly -> Kepler mean anomaly
  const halfNu = nu * 0.5;
  const E =
    2 *
    Math.atan2(
      Math.sqrt(1 - eVisual) * Math.sin(halfNu),
      Math.sqrt(1 + eVisual) * Math.cos(halfNu)
    );
  const M = E - e * Math.sin(E);
  return ((M % TWO_PI) + TWO_PI) % TWO_PI;
}

/**
 * Evaluates the exact 3D scene point on `body`'s Keplerian visual ellipse for a
 * given visual true anomaly `nuRad` (angle from periapsis in the orbital plane).
 */
export function evalOrbitPointAtTrueAnomaly(
  body: CelestialBodyData,
  nuRad: number,
  out: Vec3Coords
): Vec3Coords {
  const eVisual = Math.min(Math.max(0, body.eccentricity), VISUAL_ECCENTRICITY_CAP);
  const halfNu = nuRad * 0.5;
  const E =
    2 *
    Math.atan2(
      Math.sqrt(1 - eVisual) * Math.sin(halfNu),
      Math.sqrt(1 + eVisual) * Math.cos(halfNu)
    );
  const xOrb = body.orbitRadiusScene * (Math.cos(E) - eVisual);
  const zOrb = body.orbitRadiusScene * Math.sqrt(1 - eVisual * eVisual) * Math.sin(E);

  const iRad = body.inclinationDeg * DEG_TO_RAD;
  const omegaRad = body.argPeriapsisDeg * DEG_TO_RAD;
  const bigOmegaRad = body.longitudeAscendingNodeDeg * DEG_TO_RAD;

  const cosW = Math.cos(omegaRad);
  const sinW = Math.sin(omegaRad);
  const cosO = Math.cos(bigOmegaRad);
  const sinO = Math.sin(bigOmegaRad);
  const cosI = Math.cos(iRad);
  const sinI = Math.sin(iRad);

  const x1 = xOrb * cosW - zOrb * sinW;
  const z1 = xOrb * sinW + zOrb * cosW;
  const y2 = z1 * sinI;
  const z2 = z1 * cosI;

  out.x = x1 * cosO - z2 * sinO;
  out.y = y2;
  out.z = x1 * sinO + z2 * cosO;
  return out;
}

/**
 * Computes the updated signed phase offset (degrees in `(-180, +180]`) from an
 * incremental grab-anchored orbit drag gesture, with a subtle magnetic snap to
 * `0°` within `±0.4°` so users can easily return to true ephemeris alignment.
 */
export function computeDraggedPhaseOffsetDeg(params: {
  basePhaseOffsetDeg: number;
  dragStartMeanAnomalyRad: number;
  dragCurrentMeanAnomalyRad: number;
  snapZeroThresholdDeg?: number;
}): number {
  const {
    basePhaseOffsetDeg,
    dragStartMeanAnomalyRad,
    dragCurrentMeanAnomalyRad,
    snapZeroThresholdDeg = 0.4,
  } = params;

  const deltaDeg = normalizeSignedDegrees(
    (dragCurrentMeanAnomalyRad - dragStartMeanAnomalyRad) * RAD_TO_DEG
  );
  const next = normalizeSignedDegrees(basePhaseOffsetDeg + deltaDeg);
  if (Math.abs(next) <= snapZeroThresholdDeg) {
    return 0;
  }
  return next;
}

export function formatSignedPhaseDeg(deg: number): string {
  const wrapped = normalizeSignedDegrees(deg);
  if (Math.abs(wrapped) < 0.05) return '0.0°';
  const sign = wrapped > 0 ? '+' : '−';
  return `${sign}${Math.abs(wrapped).toFixed(1)}°`;
}
