import { CelestialBodyData, MoonSpec, StarSystemData } from './systems';

export const AU_IN_KM = 149_597_870.7;
const SOLAR_MASS_IN_EARTH = 332_946.0487;
const SOLAR_RADIUS_KM = 696_340;
const EARTH_VOLUME_KM3 = (4 / 3) * Math.PI * Math.pow(6_371, 3);

interface PhysicalMoonMeta {
  radiusKm: number;
  massEarth: number;
  semiMajorAxisKm: number;
}

const KNOWN_MOON_PHYSICS: Record<string, PhysicalMoonMeta> = {
  moon: { radiusKm: 1_737.4, massEarth: 0.0123, semiMajorAxisKm: 384_400 },
  luna: { radiusKm: 1_737.4, massEarth: 0.0123, semiMajorAxisKm: 384_400 },
  phobos: { radiusKm: 11.27, massEarth: 1.78e-9, semiMajorAxisKm: 9_376 },
  deimos: { radiusKm: 6.2, massEarth: 2.47e-10, semiMajorAxisKm: 23_463 },
  io: { radiusKm: 1_821.6, massEarth: 0.01496, semiMajorAxisKm: 421_700 },
  europa: { radiusKm: 1_560.8, massEarth: 0.00804, semiMajorAxisKm: 671_034 },
  ganymede: { radiusKm: 2_634.1, massEarth: 0.0248, semiMajorAxisKm: 1_070_412 },
  callisto: { radiusKm: 2_410.3, massEarth: 0.01802, semiMajorAxisKm: 1_882_709 },
  enceladus: { radiusKm: 252.1, massEarth: 1.81e-5, semiMajorAxisKm: 237_948 },
  titan: { radiusKm: 2_574.7, massEarth: 0.0225, semiMajorAxisKm: 1_221_870 },
  titania: { radiusKm: 788.4, massEarth: 5.9e-4, semiMajorAxisKm: 435_910 },
  triton: { radiusKm: 1_353.4, massEarth: 0.00359, semiMajorAxisKm: 354_759 },
};

export interface HillMeasurementMetrics {
  bodyId: string;
  moonId?: string;
  bodyName: string;
  subtitle: string;
  accentColor: string;
  kind: 'star' | 'planet' | 'moon';
  /** Instantaneous Hill sphere radius (AU) */
  hillRadiusAU: number;
  /** Instantaneous Hill sphere radius (km) */
  hillRadiusKm: number;
  /** Laplace sphere-of-influence radius (AU) */
  soiRadiusAU: number;
  /** Laplace sphere-of-influence radius (km) */
  soiRadiusKm: number;
  /** Eggleton (1983) effective Roche lobe radius (AU) */
  rocheLobeAU: number;
  /** Eggleton (1983) effective Roche lobe radius (km) */
  rocheLobeKm: number;
  /** Roche lobe enclosed volume capacity (km³) */
  rocheVolumeKm3: number;
  /** Capacity expressed in multiples of the host body's own volume */
  rocheCapacityInBodyVolumes: number;
  /** Capacity expressed in Earth volumes */
  rocheCapacityInEarthVolumes: number;
  /** Fluid Roche tidal disruption limit around this body (km) */
  fluidRocheLimitKm: number;
  /** Mass ratio m / M_primary */
  massRatio: number;
  /** Visual ratio R_SOI / R_Hill clamped for 3D concentric overlay */
  soiToHillRatio: number;
  /** Visual ratio R_RocheLobe / R_Hill clamped for 3D teardrop contour */
  rocheToHillRatio: number;
  /** Ratio of inner fluid Roche limit to Hill radius */
  rocheLimitToHillRatio: number;
  /** Percentage of Hill sphere radius in stable bound zone outside fluid Roche limit */
  stabilityIntegrityPct: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function computeEggletonRocheLobe(separation: number, massRatioQ: number): number {
  const q = Math.max(1e-15, massRatioQ);
  const q13 = Math.cbrt(q);
  const q23 = q13 * q13;
  return separation * ((0.49 * q23) / (0.6 * q23 + Math.log(1 + q13)));
}

export function computePlanetHillMetrics(
  system: StarSystemData,
  planet: CelestialBodyData,
  distanceAU: number
): HillMeasurementMetrics {
  const rAU = Math.max(1e-5, distanceAU);
  const starMassEarth = Math.max(1, system.starMassSolar * SOLAR_MASS_IN_EARTH);
  const mEarth = Math.max(1e-8, planet.massEarth);
  const q = mEarth / starMassEarth;
  const mu = mEarth / (starMassEarth + mEarth);

  const hillRadiusAU = rAU * Math.cbrt(mu / 3);
  const soiRadiusAU = rAU * Math.pow(q, 0.4);
  const rocheLobeAU = computeEggletonRocheLobe(rAU, q);

  const hillRadiusKm = hillRadiusAU * AU_IN_KM;
  const soiRadiusKm = soiRadiusAU * AU_IN_KM;
  const rocheLobeKm = rocheLobeAU * AU_IN_KM;

  const rocheVolumeKm3 = (4 / 3) * Math.PI * Math.pow(rocheLobeKm, 3);
  const bodyRadiusKm = Math.max(100, planet.radiusKm);
  const bodyVolumeKm3 = (4 / 3) * Math.PI * Math.pow(bodyRadiusKm, 3);

  const fluidRocheLimitKm = 2.44 * bodyRadiusKm;
  const rocheLimitToHillRatio = clamp(fluidRocheLimitKm / Math.max(1e-6, hillRadiusKm), 0.01, 0.92);
  const stabilityIntegrityPct = clamp(
    ((rocheLobeKm - fluidRocheLimitKm) / Math.max(1e-6, hillRadiusKm)) * 100,
    4,
    96
  );

  return {
    bodyId: planet.id,
    bodyName: planet.name,
    subtitle: `${planet.spectralOrClass} · r = ${rAU < 0.1 ? rAU.toFixed(4) : rAU.toFixed(3)} AU`,
    accentColor: planet.swatchColor,
    kind: 'planet',
    hillRadiusAU,
    hillRadiusKm,
    soiRadiusAU,
    soiRadiusKm,
    rocheLobeAU,
    rocheLobeKm,
    rocheVolumeKm3,
    rocheCapacityInBodyVolumes: rocheVolumeKm3 / bodyVolumeKm3,
    rocheCapacityInEarthVolumes: rocheVolumeKm3 / EARTH_VOLUME_KM3,
    fluidRocheLimitKm,
    massRatio: q,
    soiToHillRatio: clamp(soiRadiusAU / Math.max(1e-12, hillRadiusAU), 0.18, 0.96),
    rocheToHillRatio: clamp(rocheLobeAU / Math.max(1e-12, hillRadiusAU), 0.28, 0.92),
    rocheLimitToHillRatio,
    stabilityIntegrityPct,
  };
}

export function computeStarHillMetrics(system: StarSystemData): HillMeasurementMetrics {
  const starMassEarth = Math.max(1, system.starMassSolar * SOLAR_MASS_IN_EARTH);
  const refPlanet = system.planets.reduce((best, p) => {
    const score = p.massEarth / Math.max(0.01, p.semiMajorAxisAU);
    const bestScore = best.massEarth / Math.max(0.01, best.semiMajorAxisAU);
    return score > bestScore ? p : best;
  }, system.planets[0]);

  const refSepAU = refPlanet ? Math.max(0.005, refPlanet.semiMajorAxisAU) : 1;
  const refMassEarth = refPlanet ? Math.max(1e-4, refPlanet.massEarth) : 1;
  const qStar = starMassEarth / refMassEarth;

  const rocheLobeAU = computeEggletonRocheLobe(refSepAU, qStar);
  const soiRadiusAU = Math.max(rocheLobeAU, system.heliosphere.heliopauseAU);
  const hillRadiusAU = Math.max(rocheLobeAU, system.heliosphere.terminationShockAU);

  const rocheLobeKm = rocheLobeAU * AU_IN_KM;
  const soiRadiusKm = soiRadiusAU * AU_IN_KM;
  const hillRadiusKm = hillRadiusAU * AU_IN_KM;

  const rocheVolumeKm3 = (4 / 3) * Math.PI * Math.pow(rocheLobeKm, 3);
  const starRadiusKm =
    system.star.radiusKm > 0 ? system.star.radiusKm : SOLAR_RADIUS_KM * Math.pow(system.starMassSolar, 0.8);
  const starVolumeKm3 = (4 / 3) * Math.PI * Math.pow(starRadiusKm, 3);

  const fluidRocheLimitKm = 2.44 * starRadiusKm;
  const rocheLimitToHillRatio = clamp(fluidRocheLimitKm / Math.max(1e-6, hillRadiusKm), 0.01, 0.92);
  const stabilityIntegrityPct = clamp(
    ((rocheLobeKm - fluidRocheLimitKm) / Math.max(1e-6, hillRadiusKm)) * 100,
    4,
    96
  );

  return {
    bodyId: system.star.id,
    bodyName: system.star.name,
    subtitle: `${system.star.spectralOrClass} · ${system.starMassSolar.toFixed(2)} M☉`,
    accentColor: system.star.swatchColor,
    kind: 'star',
    hillRadiusAU,
    hillRadiusKm,
    soiRadiusAU,
    soiRadiusKm,
    rocheLobeAU,
    rocheLobeKm,
    rocheVolumeKm3,
    rocheCapacityInBodyVolumes: rocheVolumeKm3 / starVolumeKm3,
    rocheCapacityInEarthVolumes: rocheVolumeKm3 / EARTH_VOLUME_KM3,
    fluidRocheLimitKm,
    massRatio: qStar,
    soiToHillRatio: 0.92,
    rocheToHillRatio: 0.72,
    rocheLimitToHillRatio,
    stabilityIntegrityPct,
  };
}

export function computeMoonHillMetrics(
  planet: CelestialBodyData,
  moon: MoonSpec
): HillMeasurementMetrics {
  const known = KNOWN_MOON_PHYSICS[moon.id];
  const radiusKm = known ? known.radiusKm : Math.max(10, moon.radiusScene * 4_500);
  const massEarth = known
    ? known.massEarth
    : Math.max(1e-10, 0.0123 * Math.pow(radiusKm / 1737.4, 3));
  const semiMajorAxisKm = known
    ? known.semiMajorAxisKm
    : Math.max(planet.radiusKm * 2.5, moon.orbitRadiusScene * 120_000);

  const parentMassEarth = Math.max(1e-4, planet.massEarth);
  const q = massEarth / parentMassEarth;
  const mu = massEarth / (parentMassEarth + massEarth);

  const hillRadiusKm = semiMajorAxisKm * Math.cbrt(mu / 3);
  const soiRadiusKm = semiMajorAxisKm * Math.pow(q, 0.4);
  const rocheLobeKm = computeEggletonRocheLobe(semiMajorAxisKm, q);

  const hillRadiusAU = hillRadiusKm / AU_IN_KM;
  const soiRadiusAU = soiRadiusKm / AU_IN_KM;
  const rocheLobeAU = rocheLobeKm / AU_IN_KM;

  const rocheVolumeKm3 = (4 / 3) * Math.PI * Math.pow(rocheLobeKm, 3);
  const moonVolumeKm3 = (4 / 3) * Math.PI * Math.pow(Math.max(1, radiusKm), 3);

  const fluidRocheLimitKm = 2.44 * radiusKm;
  const rocheLimitToHillRatio = clamp(fluidRocheLimitKm / Math.max(1e-6, hillRadiusKm), 0.01, 0.92);
  const stabilityIntegrityPct = clamp(
    ((rocheLobeKm - fluidRocheLimitKm) / Math.max(1e-6, hillRadiusKm)) * 100,
    4,
    96
  );

  return {
    bodyId: planet.id,
    moonId: moon.id,
    bodyName: moon.name,
    subtitle: `${planet.name} Satellite · a = ${Math.round(semiMajorAxisKm).toLocaleString('en-US')} km`,
    accentColor: moon.color,
    kind: 'moon',
    hillRadiusAU,
    hillRadiusKm,
    soiRadiusAU,
    soiRadiusKm,
    rocheLobeAU,
    rocheLobeKm,
    rocheVolumeKm3,
    rocheCapacityInBodyVolumes: rocheVolumeKm3 / moonVolumeKm3,
    rocheCapacityInEarthVolumes: rocheVolumeKm3 / EARTH_VOLUME_KM3,
    fluidRocheLimitKm,
    massRatio: q,
    soiToHillRatio: clamp(soiRadiusKm / Math.max(1e-6, hillRadiusKm), 0.2, 0.96),
    rocheToHillRatio: clamp(rocheLobeKm / Math.max(1e-6, hillRadiusKm), 0.25, 0.92),
    rocheLimitToHillRatio,
    stabilityIntegrityPct,
  };
}

const SUPERSCRIPT_DIGITS = ['⁰', '¹', '²', '³', '⁴', '⁵', '⁶', '⁷', '⁸', '⁹'];

function toSuperscriptInt(n: number): string {
  const s = String(Math.abs(Math.trunc(n)));
  let out = n < 0 ? '⁻' : '';
  for (let i = 0; i < s.length; i++) {
    out += SUPERSCRIPT_DIGITS[Number(s[i])] ?? s[i];
  }
  return out;
}

export function formatHillDistance(km: number, au: number): string {
  if (au >= 0.05) {
    return `${au.toFixed(3)} AU`;
  }
  if (km >= 1_000_000) {
    return `${(km / 1_000_000).toFixed(2)}M km`;
  }
  if (km >= 1_000) {
    return `${Math.round(km).toLocaleString('en-US')} km`;
  }
  return `${km.toFixed(1)} km`;
}

export function formatHillSubDistance(km: number, au: number): string {
  if (au >= 0.05) {
    const mKm = km / 1_000_000;
    return mKm >= 1000 ? `${(mKm / 1000).toFixed(2)}B km` : `${mKm.toFixed(1)}M km`;
  }
  if (au >= 0.0001) {
    return `${au.toFixed(4)} AU`;
  }
  return `${au.toExponential(2)} AU`;
}

export function formatRocheCapacityVolume(km3: number): string {
  if (!Number.isFinite(km3) || km3 <= 0) return '0 km³';
  const exp = Math.floor(Math.log10(km3));
  const mantissa = km3 / Math.pow(10, exp);
  return `${mantissa.toFixed(2)} × 10${toSuperscriptInt(exp)} km³`;
}

export function formatBodyVolumeMultiple(mult: number): string {
  if (!Number.isFinite(mult) || mult <= 0) return '0×';
  if (mult >= 1e6) {
    const exp = Math.floor(Math.log10(mult));
    const mantissa = mult / Math.pow(10, exp);
    return `${mantissa.toFixed(2)} × 10${toSuperscriptInt(exp)}×`;
  }
  if (mult >= 1000) {
    return `${(mult / 1000).toFixed(1)}k×`;
  }
  return `${mult.toFixed(1)}×`;
}
