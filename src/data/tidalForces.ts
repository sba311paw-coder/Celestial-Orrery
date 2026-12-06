import { CelestialBodyData, MoonSpec, StarSystemData } from './systems';

const G_SI = 6.6743e-11; // m^3 kg^-1 s^-2
const SOLAR_MASS_KG = 1.98847e30; // kg
const AU_METERS = 1.495978707e11; // m

export interface MoonPhysicalSpec {
  massKg: number;
  semiMajorAxisKm: number;
}

/**
 * Verified NASA/JPL physical masses and semi-major axes for all simulated moons,
 * enabling physically exact inverse-cube (2 * G * M * R_p / d^3) tidal acceleration.
 */
export const MOON_PHYSICAL_DATA: Record<string, MoonPhysicalSpec> = {
  moon: { massKg: 7.342e22, semiMajorAxisKm: 384_400 },
  phobos: { massKg: 1.0659e16, semiMajorAxisKm: 9_376 },
  deimos: { massKg: 1.4762e15, semiMajorAxisKm: 23_463 },
  io: { massKg: 8.9319e22, semiMajorAxisKm: 421_700 },
  europa: { massKg: 4.7998e22, semiMajorAxisKm: 671_034 },
  ganymede: { massKg: 1.4819e23, semiMajorAxisKm: 1_070_412 },
  callisto: { massKg: 1.0759e23, semiMajorAxisKm: 1_882_709 },
  enceladus: { massKg: 1.0802e20, semiMajorAxisKm: 237_948 },
  titan: { massKg: 1.3452e23, semiMajorAxisKm: 1_221_870 },
  titania: { massKg: 3.4e21, semiMajorAxisKm: 435_910 },
  triton: { massKg: 2.139e22, semiMajorAxisKm: 354_759 },
};

export interface TidalSourceVector {
  id: string;
  name: string;
  kind: 'star' | 'moon';
  /** Unit 3D direction from the focused planet center toward the perturbing body */
  dirX: number;
  dirY: number;
  dirZ: number;
  /** Peak surface tidal acceleration 2 * G * M * R_p / d^3 in m/s^2 */
  accelMs2: number;
}

export type TidalAlignmentPhase = 'spring' | 'neap' | 'intermediate' | 'stellar-only';

export interface TidalPhaseAssessment {
  phase: TidalAlignmentPhase;
  label: string;
  /** 0% = perfect quadrature (Neap), 100% = perfect syzygy (Spring) */
  alignmentPct: number;
  /** |cos(deltaTheta)| between star direction and dominant moon direction */
  cosAlignment: number;
}

export interface TidalLegendItem {
  id: 'star' | 'moon' | 'stretch' | 'compression';
  label: string;
  cssHex: string;
  colorHex: number;
}

export const TIDAL_FORCE_LEGEND_ITEMS: ReadonlyArray<TidalLegendItem> = [
  { id: 'star', label: 'Star Tide', cssHex: '#fbbf24', colorHex: 0xfbbf24 },
  { id: 'moon', label: 'Moon Tide', cssHex: '#38bdf8', colorHex: 0x38bdf8 },
  { id: 'stretch', label: 'Net Stretch', cssHex: '#e879f9', colorHex: 0xe879f9 },
  { id: 'compression', label: 'Compression', cssHex: '#60a5fa', colorHex: 0x60a5fa },
];

/**
 * Resolves physical mass (kg) and orbital distance (km) for a moon, with a
 * density-scaled fallback if a catalog entry is not explicitly listed.
 */
export function getMoonPhysicalSpec(moon: MoonSpec, hostPlanet: CelestialBodyData): MoonPhysicalSpec {
  const known = MOON_PHYSICAL_DATA[moon.id];
  if (known) return known;

  const radiusScale = Math.max(0.02, moon.radiusScene / Math.max(0.2, hostPlanet.visualRadius));
  const estRadiusM = hostPlanet.radiusKm * 1000 * radiusScale;
  const estMassKg = (4 / 3) * Math.PI * Math.pow(estRadiusM, 3) * 2200;
  const orbitRatio = Math.max(1.5, moon.orbitRadiusScene / Math.max(0.2, hostPlanet.visualRadius));
  const estSemiMajorKm = hostPlanet.radiusKm * orbitRatio * 6;
  return { massKg: estMassKg, semiMajorAxisKm: estSemiMajorKm };
}

/**
 * Exact peak Newtonian tidal acceleration exerted by the primary star on a planet's
 * sub-stellar and anti-stellar points:
 *   a_tidal = 2 * G * M_star * R_planet / d^3   [m/s^2]
 */
export function computeStarTidalAccelerationMs2(
  starMassSolar: number,
  planetRadiusKm: number,
  distanceAU: number
): number {
  if (starMassSolar <= 0 || planetRadiusKm <= 0 || distanceAU <= 0) return 0;
  const starMassKg = starMassSolar * SOLAR_MASS_KG;
  const planetRadiusM = planetRadiusKm * 1000;
  const distM = distanceAU * AU_METERS;
  return (2 * G_SI * starMassKg * planetRadiusM) / (distM * distM * distM);
}

/**
 * Exact peak Newtonian tidal acceleration exerted by a nearby moon on its host planet:
 *   a_tidal = 2 * G * M_moon * R_planet / d_moon^3   [m/s^2]
 */
export function computeMoonTidalAccelerationMs2(
  moon: MoonSpec,
  hostPlanet: CelestialBodyData
): number {
  if (hostPlanet.radiusKm <= 0) return 0;
  const phys = getMoonPhysicalSpec(moon, hostPlanet);
  if (phys.massKg <= 0 || phys.semiMajorAxisKm <= 0) return 0;
  const planetRadiusM = hostPlanet.radiusKm * 1000;
  const distM = phys.semiMajorAxisKm * 1000;
  return (2 * G_SI * phys.massKg * planetRadiusM) / (distM * distM * distM);
}

/**
 * Evaluates the exact superposed 3D quadrupole tidal acceleration vector at a
 * unit outward surface normal (nx, ny, nz) on the focused planet:
 *   a_vec(n) = sum_k (a_peak_k / 2) * (3 * (n . u_k) * u_k - n)
 * Writes into `outVec` (zero allocations) and returns the radial projection (a_vec . n),
 * which is positive for outward tidal stretching and negative for inward compression.
 */
export function evaluateQuadrupoleFieldAtNormal(
  nx: number,
  ny: number,
  nz: number,
  sources: ReadonlyArray<TidalSourceVector>,
  sourceCount: number,
  outVec: { x: number; y: number; z: number }
): number {
  let ax = 0;
  let ay = 0;
  let az = 0;

  for (let i = 0; i < sourceCount; i++) {
    const src = sources[i];
    const halfPeak = src.accelMs2 * 0.5;
    if (halfPeak <= 0) continue;
    const dot = nx * src.dirX + ny * src.dirY + nz * src.dirZ;
    const threeDot = 3 * dot;
    ax += halfPeak * (threeDot * src.dirX - nx);
    ay += halfPeak * (threeDot * src.dirY - ny);
    az += halfPeak * (threeDot * src.dirZ - nz);
  }

  outVec.x = ax;
  outVec.y = ay;
  outVec.z = az;
  return ax * nx + ay * ny + az * nz;
}

/**
 * Evaluates the dimensionless superposed quadrupole tidal potential P2(cos theta) = 0.5*(3*cos^2 - 1),
 * weighted by each perturbing body's tidal strength, for smooth 3D tidal bulge contour deformation.
 */
export function evaluateNormalizedTidalBulgePotential(
  nx: number,
  ny: number,
  nz: number,
  sources: ReadonlyArray<TidalSourceVector>,
  sourceCount: number,
  totalPeakMs2: number
): number {
  if (totalPeakMs2 <= 0 || sourceCount <= 0) return 0;
  let sum = 0;
  for (let i = 0; i < sourceCount; i++) {
    const src = sources[i];
    const w = src.accelMs2 / totalPeakMs2;
    if (w <= 0) continue;
    const dot = nx * src.dirX + ny * src.dirY + nz * src.dirZ;
    sum += w * 0.5 * (3 * dot * dot - 1);
  }
  return sum;
}

/**
 * Computes a readable 3D visual vector length (in scene units) that faithfully
 * reflects relative strength between the star and moons while keeping sub-dominant
 * sources clearly visible across many orders of magnitude.
 */
export function computeTidalVectorLength(
  accelMs2: number,
  dominantAccelMs2: number,
  bodyVisualRadius: number
): number {
  if (accelMs2 <= 0 || dominantAccelMs2 <= 0) return 0;
  const maxLen = Math.max(bodyVisualRadius * 2.15, 1.85);
  const minLen = Math.max(bodyVisualRadius * 0.62, 0.58);
  const ratio = Math.max(1e-6, Math.min(1, accelMs2 / dominantAccelMs2));

  // Blend linear ratio (accurate for 1:2..1:5 comparisons like Earth's Sun vs Moon)
  // with log compression so even 1:100+ secondary sources remain legible.
  const linearWeight = Math.pow(ratio, 0.58);
  const logWeight = Math.max(0, 1 + Math.log10(ratio) / 4.2);
  const blended = Math.max(0, Math.min(1, linearWeight * 0.68 + logWeight * 0.32));
  return minLen + (maxLen - minLen) * blended;
}

/**
 * Classifies the instantaneous syzygy vs. quadrature tidal alignment between the
 * primary star and the dominant orbiting moon.
 */
export function classifyTidalPhase(
  starDir: { x: number; y: number; z: number },
  dominantMoonDir: { x: number; y: number; z: number } | null
): TidalPhaseAssessment {
  if (!dominantMoonDir) {
    return {
      phase: 'stellar-only',
      label: 'Stellar Tide',
      alignmentPct: 100,
      cosAlignment: 1,
    };
  }
  const dot = Math.abs(
    starDir.x * dominantMoonDir.x +
      starDir.y * dominantMoonDir.y +
      starDir.z * dominantMoonDir.z
  );
  const cosAlignment = Math.max(0, Math.min(1, dot));
  const alignmentPct = Math.round(cosAlignment * 100);

  if (cosAlignment >= 0.85) {
    return {
      phase: 'spring',
      label: 'Spring Tide',
      alignmentPct,
      cosAlignment,
    };
  }
  if (cosAlignment <= 0.35) {
    return {
      phase: 'neap',
      label: 'Neap Tide',
      alignmentPct,
      cosAlignment,
    };
  }
  return {
    phase: 'intermediate',
    label: 'Transitional',
    alignmentPct,
    cosAlignment,
  };
}

/**
 * Picks the best showcase planet to auto-focus if the user enables Tidal Forces
 * while in System Overview or focused on the star.
 */
export function pickDefaultTidalFocusPlanet(system: StarSystemData): CelestialBodyData | null {
  if (system.planets.length === 0) return null;
  if (system.id === 'solar') {
    const earth = system.planets.find((p) => p.id === 'earth');
    if (earth) return earth;
  }
  const withMoons = system.planets.find((p) => p.moons && p.moons.length > 0);
  return withMoons ?? system.planets[0];
}

/**
 * Formats tidal acceleration in concise scientific notation for tabular HUD readouts.
 */
export function formatTidalAcceleration(accelMs2: number): string {
  if (!Number.isFinite(accelMs2) || accelMs2 <= 0) return '0 m/s²';
  if (accelMs2 >= 10) return `${accelMs2.toFixed(1)} m/s²`;
  if (accelMs2 >= 0.1) return `${accelMs2.toFixed(2)} m/s²`;
  if (accelMs2 >= 0.001) return `${(accelMs2 * 1000).toFixed(2)} mm/s²`;
  const exp = Math.floor(Math.log10(accelMs2));
  const mantissa = accelMs2 / Math.pow(10, exp);
  return `${mantissa.toFixed(2)}e${exp} m/s²`;
}
