/**
 * Astrophysical Doppler Shift & Radial-Velocity Physics Engine.
 * Evaluates instantaneous line-of-sight radial velocity v_r (km/s),
 * relativistic optical redshift z, H-alpha (656.28 nm) spectral line shift,
 * and host-star reflex wobble velocity K_star (m/s) across any star system.
 */

import { CelestialBodyData, StarSystemData } from './systems';

export const SPEED_OF_LIGHT_KM_S = 299792.458;
export const H_ALPHA_REST_NM = 656.28;
const SOLAR_MASS_IN_EARTH = 332946.0487;

export type DopplerDirection = 'blueshift' | 'redshift' | 'transverse';

export interface BodyDopplerTelemetry {
  bodyId: string;
  bodyName: string;
  /** Instantaneous radial velocity along camera line of sight (km/s; <0 approaching/blueshift, >0 receding/redshift) */
  radialVelocityKmS: number;
  /** Total orbital speed (km/s) */
  orbitalSpeedKmS: number;
  /** Normalized radial shift in [-1, 1] (-1 = max blueshift, +1 = max redshift) */
  normalizedShift: number;
  /** Relativistic optical Doppler shift z = sqrt((1+beta)/(1-beta)) - 1 */
  dopplerZ: number;
  /** Shifted H-alpha wavelength in nm (rest 656.28 nm) */
  shiftedHAlphaNm: number;
  /** H-alpha wavelength offset in picometers (pm) */
  deltaLambdaPm: number;
  /** Spectral shift regime */
  direction: DopplerDirection;
}

export interface SystemDopplerSummary {
  /** Primary focused body (or highest |v_r| planet if none focused) */
  featured: BodyDopplerTelemetry | null;
  /** All planetary radial-velocity readings for the active system */
  bodies: BodyDopplerTelemetry[];
  /** Net host-star reflex radial velocity along line of sight in m/s (exoplanet RV signature) */
  starReflexRvMS: number;
  /** Maximum orbital speed in the system (used for consistent color scaling) */
  maxOrbitalSpeedKmS: number;
}

export interface RgbTuple {
  r: number;
  g: number;
  b: number;
}

/**
 * Evaluates relativistic optical Doppler shift z for a given radial velocity v_r (km/s).
 * Convention: v_r < 0 means approaching the observer (blueshift, z < 0);
 *             v_r > 0 means receding from the observer (redshift, z > 0).
 */
export function computeRelativisticDopplerZ(radialVelocityKmS: number): number {
  const beta = Math.max(-0.99, Math.min(0.99, radialVelocityKmS / SPEED_OF_LIGHT_KM_S));
  return Math.sqrt((1 + beta) / (1 - beta)) - 1;
}

/**
 * Classifies radial velocity into blueshift, redshift, or transverse motion.
 */
export function classifyDopplerDirection(
  radialVelocityKmS: number,
  thresholdKmS = 0.6
): DopplerDirection {
  if (radialVelocityKmS < -thresholdKmS) return 'blueshift';
  if (radialVelocityKmS > thresholdKmS) return 'redshift';
  return 'transverse';
}

/**
 * Computes line-of-sight Doppler telemetry for an orbiting body given its 3D position,
 * unit velocity tangent vector, scalar orbital speed (km/s), and observer camera position.
 */
export function evaluateBodyDopplerTelemetry(
  body: CelestialBodyData,
  bodyPos: { x: number; y: number; z: number },
  velUnitDir: { x: number; y: number; z: number },
  orbitalSpeedKmS: number,
  cameraPos: { x: number; y: number; z: number },
  referenceMaxSpeedKmS = 45
): BodyDopplerTelemetry {
  // Vector from observer camera to body (positive projection = moving away = redshift)
  const lx = bodyPos.x - cameraPos.x;
  const ly = bodyPos.y - cameraPos.y;
  const lz = bodyPos.z - cameraPos.z;
  const dist = Math.hypot(lx, ly, lz);

  let radialVelocityKmS = 0;
  if (dist > 1e-6 && orbitalSpeedKmS > 0) {
    const losDotVel = (lx * velUnitDir.x + ly * velUnitDir.y + lz * velUnitDir.z) / dist;
    radialVelocityKmS = orbitalSpeedKmS * losDotVel;
  }

  const normDenom = Math.max(8, Math.min(80, referenceMaxSpeedKmS * 0.85));
  const normalizedShift = Math.max(-1, Math.min(1, radialVelocityKmS / normDenom));
  const dopplerZ = computeRelativisticDopplerZ(radialVelocityKmS);
  const shiftedHAlphaNm = H_ALPHA_REST_NM * (1 + dopplerZ);
  const deltaLambdaPm = (shiftedHAlphaNm - H_ALPHA_REST_NM) * 1000;

  return {
    bodyId: body.id,
    bodyName: body.name,
    radialVelocityKmS,
    orbitalSpeedKmS,
    normalizedShift,
    dopplerZ,
    shiftedHAlphaNm,
    deltaLambdaPm,
    direction: classifyDopplerDirection(radialVelocityKmS),
  };
}

/**
 * Estimates the instantaneous host-star reflex radial velocity (m/s) along the camera line of sight
 * due to momentum conservation with all orbiting planets: v_star = -sum((m_p / M_star) * v_p).
 */
export function computeStarReflexRadialVelocityMS(
  system: StarSystemData,
  bodyTelemetries: BodyDopplerTelemetry[]
): number {
  const starMassEarth = Math.max(1e-3, system.starMassSolar * SOLAR_MASS_IN_EARTH);
  let netKmS = 0;
  for (const item of bodyTelemetries) {
    const planet = system.planets.find((p) => p.id === item.bodyId);
    if (!planet) continue;
    netKmS -= (planet.massEarth / starMassEarth) * item.radialVelocityKmS;
  }
  return netKmS * 1000; // km/s -> m/s
}

/**
 * Maps a normalized Doppler shift (-1 = strong blueshift, 0 = rest, +1 = strong redshift)
 * to a high-contrast scientific RGB color tuple in [0, 1].
 */
export function computeDopplerColorRgb(normalizedShift: number): RgbTuple {
  const s = Math.max(-1, Math.min(1, normalizedShift));
  if (s < 0) {
    const t = Math.pow(-s, 0.78);
    // Neutral pearl-slate (0.86, 0.91, 0.96) -> crisp cyan-blue (0.20, 0.72, 1.0) -> deep electric blue (0.24, 0.48, 1.0)
    const r = 0.86 * (1 - t) + 0.16 * t;
    const g = 0.91 * (1 - t) + (t < 0.55 ? 0.76 : 0.58) * t;
    const b = 0.96 * (1 - t) + 1.0 * t;
    return { r, g, b };
  }
  const t = Math.pow(s, 0.78);
  // Neutral pearl-slate -> warm amber-coral -> vivid crimson-red (0.98, 0.24, 0.28)
  const r = 0.86 * (1 - t) + 0.98 * t;
  const g = 0.91 * (1 - t) + 0.26 * t;
  const b = 0.96 * (1 - t) + 0.30 * t;
  return { r, g, b };
}

export function formatRadialVelocityKmS(vrKmS: number): string {
  const sign = vrKmS > 0.05 ? '+' : vrKmS < -0.05 ? '-' : '';
  return `${sign}${Math.abs(vrKmS).toFixed(1)} km/s`;
}

export function formatDopplerZ(z: number): string {
  if (Math.abs(z) < 1e-7) return '0.00e0';
  const sign = z > 0 ? '+' : '-';
  return `${sign}${Math.abs(z).toExponential(2)}`;
}

export function formatDeltaLambdaPm(deltaLambdaPm: number): string {
  const sign = deltaLambdaPm > 0.05 ? '+' : deltaLambdaPm < -0.05 ? '-' : '';
  return `${sign}${Math.abs(deltaLambdaPm).toFixed(1)} pm`;
}

export function formatStarReflexRvMS(rvMS: number): string {
  const abs = Math.abs(rvMS);
  const sign = rvMS > 0.005 ? '+' : rvMS < -0.005 ? '-' : '';
  if (abs >= 100) return `${sign}${abs.toFixed(0)} m/s`;
  if (abs >= 1) return `${sign}${abs.toFixed(2)} m/s`;
  return `${sign}${(abs * 100).toFixed(1)} cm/s`;
}
