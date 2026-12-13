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

/** Non-spinning Schwarzschild ISCO radius in units of R_s */
export const SCHWARZSCHILD_ISCO_RS = 3.0;

/** Radius (in R_s) where the Novikov-Thorne thin-disk temperature profile peaks: (49/36) * 3 = 49/12 ≈ 4.0833 R_s */
export const NOVIKOV_THORNE_PEAK_RS = 49 / 12;

/** Typical Event Horizon Telescope 1.3 mm VLBI angular resolution (FWHM) in microarcseconds */
export const EHT_BEAM_FWHM_UAS = 20;

const FWHM_TO_SIGMA = 1 / (2 * Math.sqrt(2 * Math.LN2));

const NOVIKOV_THORNE_RAW_PEAK =
  Math.pow(NOVIKOV_THORNE_PEAK_RS, -0.75) *
  Math.pow(1 - Math.sqrt(SCHWARZSCHILD_ISCO_RS / NOVIKOV_THORNE_PEAK_RS), 0.25);

/**
 * Normalized Novikov-Thorne thin-disk effective temperature profile for a non-spinning
 * Schwarzschild black hole:
 *   T(r) ∝ r^(-3/4) * (1 - sqrt(r_isco / r))^(1/4)
 * Returns 0 at and inside r_isco (default 3 R_s) and peaks at 1.0 at r = (49/36) * r_isco ≈ 4.0833 R_s.
 */
export function computeNovikovThorneTempNormalized(
  rOverRs: number,
  rIscoRs: number = SCHWARZSCHILD_ISCO_RS
): number {
  if (!Number.isFinite(rOverRs) || !Number.isFinite(rIscoRs) || rIscoRs <= 0) return 0;
  if (rOverRs <= rIscoRs) return 0;
  const innerFactor = 1 - Math.sqrt(rIscoRs / rOverRs);
  if (innerFactor <= 0) return 0;
  const raw = Math.pow(rOverRs, -0.75) * Math.pow(innerFactor, 0.25);
  const peakR = (49 / 36) * rIscoRs;
  const peakRaw =
    rIscoRs === SCHWARZSCHILD_ISCO_RS
      ? NOVIKOV_THORNE_RAW_PEAK
      : Math.pow(peakR, -0.75) * Math.pow(1 - Math.sqrt(rIscoRs / peakR), 0.25);
  return peakRaw > 0 ? Math.min(1, raw / peakRaw) : 0;
}

/**
 * Local orbital speed β = v/c for a circular geodesic orbit around a Schwarzschild
 * black hole, measured by a local static observer:
 *   β = sqrt(R_s / (2 * (r - R_s)))
 */
export function computeCircularOrbitBeta(rOverRs: number): number {
  if (!Number.isFinite(rOverRs) || rOverRs <= 1.5) return 0;
  return Math.sqrt(1 / (2 * (rOverRs - 1)));
}

/**
 * Exact Schwarzschild circular-orbit frequency shift factor g = ν_obs / ν_emit:
 *   g = sqrt(1 - 1.5 * R_s / r) / (1 - β * cos(ψ))
 * where β = sqrt(R_s / (2 * (r - R_s))) and ψ is the angle between the photon
 * propagation direction toward the observer and the gas velocity vector
 * (cosPsi > 0 approaching side, cosPsi < 0 receding side, cosPsi = 0 transverse).
 */
export function computeSchwarzschildShiftFactor(rOverRs: number, cosPsi: number): number {
  if (!Number.isFinite(rOverRs) || rOverRs <= 1.5) return 0;
  const clampedCos = Math.max(-1, Math.min(1, Number.isFinite(cosPsi) ? cosPsi : 0));
  const gravAndTransverse = Math.sqrt(Math.max(0, 1 - 1.5 / rOverRs));
  const beta = computeCircularOrbitBeta(rOverRs);
  const denom = Math.max(0.12, 1 - beta * clampedCos);
  return gravAndTransverse / denom;
}

/**
 * Relativistic bolometric surface-brightness scaling from Liouville's theorem:
 *   I_obs / I_emit = g^4
 */
export function computeObservedDiskIntensityFactor(g: number): number {
  if (!Number.isFinite(g) || g <= 0) return 0;
  const g2 = g * g;
  return g2 * g2;
}

/**
 * Smooth Planckian blackbody Kelvin-to-linear-RGB ramp (deep red → amber → white → blue-white),
 * matching the WebGL black hole accretion disk shader.
 */
export function blackbodyKelvinToRgb(kelvin: number): [number, number, number] {
  const k = Math.max(900, Math.min(40000, Number.isFinite(kelvin) ? kelvin : 1500));
  const t = k / 100;

  let r: number;
  if (t <= 66) {
    r = 1.0;
  } else {
    r = 1.292936186 * Math.pow(t - 60, -0.1332047592);
  }

  let g: number;
  if (t <= 66) {
    g = 0.3900815788 * Math.log(t) - 0.6318414438;
  } else {
    g = 1.129890861 * Math.pow(t - 60, -0.0755148492);
  }

  let b: number;
  if (t >= 66) {
    b = 1.0;
  } else if (t <= 19) {
    b = 0.0;
  } else {
    b = 0.5432067891 * Math.log(t - 10) - 1.1962540891;
  }

  // Deep-red dim tail below 1800 K so outer cool disk fades cleanly through crimson
  const lowTempFade = Math.max(0.15, Math.min(1.0, (k - 700) / 1400));
  return [
    Math.max(0, Math.min(1, r)) * lowTempFade,
    Math.max(0, Math.min(1, g)) * lowTempFade,
    Math.max(0, Math.min(1, b)) * lowTempFade,
  ];
}

/**
 * Selects the geodesic ray-marching step count by device class:
 * - Close-up modal: 160 steps on desktop, 64 steps on phones and XR headsets.
 * - In-place 3D galaxy quad: 48 steps on desktop, 32 steps on phones and XR headsets.
 */
export function selectBlackHoleRaySteps(options: {
  isMobile: boolean;
  isXr?: boolean;
  variant?: 'modal' | 'in-place';
}): number {
  const constrained = Boolean(options.isMobile || options.isXr);
  if (options.variant === 'in-place') {
    return constrained ? 32 : 48;
  }
  return constrained ? 64 : 160;
}

/**
 * Computes the half-width of the simulation frame (in Schwarzschild radii R_s)
 * needed to match a square EHT image of angular width `fovUas` for a black hole
 * whose critical shadow diameter (3√3 R_s) subtends `shadowAngularMicroarcsec`.
 */
export function computeSimulationHalfSpanRs(
  fovUas: number,
  shadowAngularMicroarcsec: number
): number {
  if (
    !Number.isFinite(fovUas) ||
    !Number.isFinite(shadowAngularMicroarcsec) ||
    fovUas <= 0 ||
    shadowAngularMicroarcsec <= 0
  ) {
    return 11.0;
  }
  const shadowRadiusRs = SCHWARZSCHILD_SHADOW_DIAMETER_FACTOR * 0.5;
  return (fovUas / shadowAngularMicroarcsec) * shadowRadiusRs;
}

/**
 * Converts a Gaussian beam FWHM in microarcseconds (e.g. ~20 µas for EHT 1.3 mm VLBI)
 * into a CSS blur standard deviation in pixels for a canvas of `widthPx` spanning `fovUas`.
 */
export function computeGaussianSigmaPxForFwhm(
  fwhmUas: number,
  fovUas: number,
  widthPx: number
): number {
  if (
    !Number.isFinite(fwhmUas) ||
    !Number.isFinite(fovUas) ||
    !Number.isFinite(widthPx) ||
    fwhmUas <= 0 ||
    fovUas <= 0 ||
    widthPx <= 0
  ) {
    return 0;
  }
  const sigmaUas = fwhmUas * FWHM_TO_SIGMA;
  return (sigmaUas / fovUas) * widthPx;
}

