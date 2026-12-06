import { CelestialBodyData, StarSystemData } from './systems';

const DEG_TO_RAD = Math.PI / 180;
export const VISUAL_ECCENTRICITY_CAP = 0.28;

export type EccentricityTier = 'nearly-circular' | 'moderate' | 'highly-eccentric';

export interface ApsidalDeviationMetrics {
  bodyId: string;
  bodyName: string;
  eccentricity: number;
  eVisual: number;
  semiMajorAxisAU: number;
  perihelionAU: number;
  aphelionAU: number;
  radialDeviationPct: number;
  eccentricityTier: EccentricityTier;
  perihelionEllipse: readonly [number, number, number];
  perihelionCircle: readonly [number, number, number];
  aphelionEllipse: readonly [number, number, number];
  aphelionCircle: readonly [number, number, number];
  ellipseCenterOffset: readonly [number, number, number];
}

function rotateOrbitalPlanePoint(
  xOrb: number,
  zOrb: number,
  cosW: number,
  sinW: number,
  cosI: number,
  sinI: number,
  cosO: number,
  sinO: number
): [number, number, number] {
  const x1 = xOrb * cosW - zOrb * sinW;
  const z1 = xOrb * sinW + zOrb * cosW;
  const y2 = z1 * sinI;
  const z2 = z1 * cosI;
  return [x1 * cosO - z2 * sinO, y2, x1 * sinO + z2 * cosO];
}

/**
 * Generates [x, y, z] vertices for an ideal circular orbit (e = 0) of radius equal
 * to the body's semi-major axis (`orbitRadiusScene`), lying in the exact same
 * 3D orbital plane (inclination, ascending node, argument of periapsis) as the
 * actual Keplerian elliptical orbit from `buildOrbitCurvePoints`.
 */
export function buildIdealCircularOrbitPoints(
  body: CelestialBodyData,
  segments = 160
): Float32Array {
  const arr = new Float32Array((segments + 1) * 3);
  const r = body.orbitRadiusScene;
  const iRad = body.inclinationDeg * DEG_TO_RAD;
  const omegaRad = body.argPeriapsisDeg * DEG_TO_RAD;
  const bigOmegaRad = body.longitudeAscendingNodeDeg * DEG_TO_RAD;

  const cosW = Math.cos(omegaRad);
  const sinW = Math.sin(omegaRad);
  const cosO = Math.cos(bigOmegaRad);
  const sinO = Math.sin(bigOmegaRad);
  const cosI = Math.cos(iRad);
  const sinI = Math.sin(iRad);

  for (let s = 0; s <= segments; s++) {
    const theta = (s / segments) * Math.PI * 2;
    const xOrb = r * Math.cos(theta);
    const zOrb = r * Math.sin(theta);

    const x1 = xOrb * cosW - zOrb * sinW;
    const z1 = xOrb * sinW + zOrb * cosW;
    const y2 = z1 * sinI;
    const z2 = z1 * cosI;

    arr[s * 3] = x1 * cosO - z2 * sinO;
    arr[s * 3 + 1] = y2;
    arr[s * 3 + 2] = x1 * sinO + z2 * cosO;
  }

  return arr;
}

/**
 * Computes exact 3D apsidal comparison anchors (perihelion & aphelion on both
 * the actual Keplerian ellipse and the ideal circular reference orbit) plus
 * physical AU telemetry for educational eccentricity comparison.
 */
export function computeApsidalDeviationMetrics(
  body: CelestialBodyData
): ApsidalDeviationMetrics {
  const e = Math.max(0, body.eccentricity);
  const eVisual = Math.min(e, VISUAL_ECCENTRICITY_CAP);
  const r = body.orbitRadiusScene;

  const iRad = body.inclinationDeg * DEG_TO_RAD;
  const omegaRad = body.argPeriapsisDeg * DEG_TO_RAD;
  const bigOmegaRad = body.longitudeAscendingNodeDeg * DEG_TO_RAD;

  const cosW = Math.cos(omegaRad);
  const sinW = Math.sin(omegaRad);
  const cosO = Math.cos(bigOmegaRad);
  const sinO = Math.sin(bigOmegaRad);
  const cosI = Math.cos(iRad);
  const sinI = Math.sin(iRad);

  const perihelionEllipse = rotateOrbitalPlanePoint(
    r * (1 - eVisual),
    0,
    cosW,
    sinW,
    cosI,
    sinI,
    cosO,
    sinO
  );
  const perihelionCircle = rotateOrbitalPlanePoint(r, 0, cosW, sinW, cosI, sinI, cosO, sinO);

  const aphelionEllipse = rotateOrbitalPlanePoint(
    -r * (1 + eVisual),
    0,
    cosW,
    sinW,
    cosI,
    sinI,
    cosO,
    sinO
  );
  const aphelionCircle = rotateOrbitalPlanePoint(-r, 0, cosW, sinW, cosI, sinI, cosO, sinO);

  const ellipseCenterOffset = rotateOrbitalPlanePoint(
    -r * eVisual,
    0,
    cosW,
    sinW,
    cosI,
    sinI,
    cosO,
    sinO
  );

  const semiMajorAxisAU = Math.max(0, body.semiMajorAxisAU);
  const perihelionAU = semiMajorAxisAU * (1 - e);
  const aphelionAU = semiMajorAxisAU * (1 + e);
  const eccentricityTier: EccentricityTier =
    e >= 0.08 ? 'highly-eccentric' : e >= 0.02 ? 'moderate' : 'nearly-circular';

  return {
    bodyId: body.id,
    bodyName: body.name,
    eccentricity: e,
    eVisual,
    semiMajorAxisAU,
    perihelionAU,
    aphelionAU,
    radialDeviationPct: e * 100,
    eccentricityTier,
    perihelionEllipse,
    perihelionCircle,
    aphelionEllipse,
    aphelionCircle,
    ellipseCenterOffset,
  };
}

/**
 * Selects the focused planet if one is active, or falls back to the planet with
 * the highest orbital eccentricity in the system for the comparison legend readout.
 */
export function pickHighlightEccentricPlanet(
  system: StarSystemData,
  focusedBodyId: string | null
): CelestialBodyData | null {
  if (focusedBodyId) {
    const focused = system.planets.find((p) => p.id === focusedBodyId);
    if (focused) return focused;
  }
  if (system.planets.length === 0) return null;
  let best = system.planets[0];
  for (let i = 1; i < system.planets.length; i++) {
    if (system.planets[i].eccentricity > best.eccentricity) {
      best = system.planets[i];
    }
  }
  return best;
}

export function formatEccentricityAU(au: number): string {
  if (!Number.isFinite(au) || au <= 0) return '—';
  if (au < 0.1) return `${au.toFixed(4)} AU`;
  if (au < 1) return `${au.toFixed(3)} AU`;
  if (au < 10) return `${au.toFixed(2)} AU`;
  return `${au.toFixed(1)} AU`;
}
