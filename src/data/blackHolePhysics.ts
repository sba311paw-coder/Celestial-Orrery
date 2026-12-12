/**
 * Pure general-relativity black hole physics calculator (Schwarzschild metric).
 * All equations use SI CODATA 2018 / IAU 2012 exact constants.
 */

export const G_SI = 6.6743e-11; // m^3 kg^-1 s^-2
export const C_SI = 299_792_458; // m/s
export const SOLAR_MASS_KG = 1.98847e30; // kg
export const HBAR_SI = 1.054571817e-34; // J s
export const KB_SI = 1.380649e-23; // J K^-1
export const AU_KM = 149_597_870.7; // km
export const LIGHT_YEAR_KM = 9.4607304725808e12; // km
export const RAD_TO_MICROARCSEC = (180 / Math.PI) * 3600 * 1_000_000;

/** Exact Schwarzschild radius of 1 Solar mass in km: 2 G M☉ / c² ≈ 2.95325008 km */
export const RS_SOLAR_KM = (2 * G_SI * SOLAR_MASS_KG) / (C_SI * C_SI) / 1000;

/** Non-spinning black hole critical shadow diameter multiplier: 2 * (3*sqrt(3)/2) = 3*sqrt(3) ≈ 5.19615 */
export const SCHWARZSCHILD_SHADOW_DIAMETER_FACTOR = 3 * Math.sqrt(3);

/** Standard reference human height (m) and lethal tidal acceleration (100 g) for spaghettification estimate */
const SPAGHETTI_BODY_LEN_M = 1.8;
const SPAGHETTI_TIDAL_ACCEL_MS2 = 100 * 9.80665;

export interface BlackHolePhysicsMetrics {
  massSolar: number;
  distanceLy: number;
  /** Event horizon (Schwarzschild) radius R_s = 2GM/c² in km */
  schwarzschildRadiusKm: number;
  /** Event horizon radius in AU */
  schwarzschildRadiusAU: number;
  /** Photon sphere radius = 1.5 R_s in km */
  photonSphereKm: number;
  /** Photon sphere radius in AU */
  photonSphereAU: number;
  /** Innermost Stable Circular Orbit (non-spinning Schwarzschild) = 3 R_s in km */
  iscoKm: number;
  /** ISCO radius in AU */
  iscoAU: number;
  /** Theoretical optical shadow diameter = 3√3 R_s ≈ 5.2 R_s in km */
  shadowDiameterKm: number;
  /** Theoretical optical shadow diameter in AU */
  shadowDiameterAU: number;
  /** Apparent shadow angular diameter as seen from Earth in microarcseconds (µas) */
  shadowAngularMicroarcsec: number;
  /** Hawking blackbody temperature T_H = ħc³ / (8π G M k_B) in Kelvin */
  hawkingTempK: number;
  /** Approximate distance from center where human-scale tidal pull reaches ~100 g (km) */
  spaghettificationRadiusKm: number;
  /** True when spaghettification occurs inside the event horizon (typical for SMBHs) */
  spaghettificationInsideHorizon: boolean;
}

/**
 * Computes Schwarzschild general-relativity parameters for a black hole of mass
 * `massSolar` (in M☉) at distance `distanceLy` (in light-years).
 */
export function computeBlackHolePhysics(
  massSolar: number,
  distanceLy: number
): BlackHolePhysicsMetrics {
  const safeMass = Number.isFinite(massSolar) && massSolar > 0 ? massSolar : 0;
  const safeDistLy = Number.isFinite(distanceLy) && distanceLy > 0 ? distanceLy : 0;

  const rsKm = safeMass * RS_SOLAR_KM;
  const rsAU = rsKm / AU_KM;

  const photonSphereKm = 1.5 * rsKm;
  const photonSphereAU = 1.5 * rsAU;

  const iscoKm = 3.0 * rsKm;
  const iscoAU = 3.0 * rsAU;

  const shadowDiameterKm = SCHWARZSCHILD_SHADOW_DIAMETER_FACTOR * rsKm;
  const shadowDiameterAU = SCHWARZSCHILD_SHADOW_DIAMETER_FACTOR * rsAU;

  const distanceKm = safeDistLy * LIGHT_YEAR_KM;
  const shadowAngularMicroarcsec =
    distanceKm > 0 ? (shadowDiameterKm / distanceKm) * RAD_TO_MICROARCSEC : 0;

  const massKg = safeMass * SOLAR_MASS_KG;
  const hawkingTempK =
    massKg > 0
      ? (HBAR_SI * Math.pow(C_SI, 3)) / (8 * Math.PI * G_SI * massKg * KB_SI)
      : 0;

  const spaghettificationRadiusKm =
    massKg > 0
      ? Math.cbrt((2 * G_SI * massKg * SPAGHETTI_BODY_LEN_M) / SPAGHETTI_TIDAL_ACCEL_MS2) /
        1000
      : 0;

  return {
    massSolar: safeMass,
    distanceLy: safeDistLy,
    schwarzschildRadiusKm: rsKm,
    schwarzschildRadiusAU: rsAU,
    photonSphereKm,
    photonSphereAU,
    iscoKm,
    iscoAU,
    shadowDiameterKm,
    shadowDiameterAU,
    shadowAngularMicroarcsec,
    hawkingTempK,
    spaghettificationRadiusKm,
    spaghettificationInsideHorizon: spaghettificationRadiusKm < rsKm,
  };
}

export function formatBhLength(km: number): string {
  if (!Number.isFinite(km) || km <= 0) return '—';
  const au = km / AU_KM;
  if (au >= 0.05) {
    const auText = au >= 100 ? au.toFixed(0) : au >= 10 ? au.toFixed(1) : au.toFixed(3);
    if (km >= 1e9) {
      return `${(km / 1e9).toFixed(2)}B km (${auText} AU)`;
    }
    return `${(km / 1e6).toFixed(2)}M km (${auText} AU)`;
  }
  if (km >= 1e6) {
    return `${(km / 1e6).toFixed(2)}M km`;
  }
  if (km >= 1000) {
    return `${(km / 1000).toFixed(1)}k km`;
  }
  return `${km.toFixed(1)} km`;
}

export function formatBhAngularMicroarcsec(uas: number): string {
  if (!Number.isFinite(uas) || uas <= 0) return '—';
  if (uas >= 1) {
    return `${uas.toFixed(1)} µas`;
  }
  if (uas >= 0.001) {
    return `${uas.toFixed(4)} µas`;
  }
  return `${uas.toExponential(2)} µas`;
}

export function formatHawkingTemp(tempK: number): string {
  if (!Number.isFinite(tempK) || tempK <= 0) return '—';
  return `${tempK.toExponential(2)} K`;
}
