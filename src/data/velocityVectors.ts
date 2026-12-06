import { CelestialBodyData, computeKeplerianState, StarSystemData } from './systems';

export interface VelocityColorRgb {
  r: number;
  g: number;
  b: number;
  hex: string;
}

export interface SystemVelocityRange {
  minKmS: number;
  maxKmS: number;
  slowestName: string;
  fastestName: string;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * Normalizes an orbiting body's instantaneous speed `velocityKmS` against the
 * active star system's `[minKmS, maxKmS]` speed range into `[0, 1]` using a
 * smooth square-root compression so both rapid inner worlds and slow outer
 * worlds remain clearly distinguishable.
 */
export function computeRelativeSpeedNorm(
  velocityKmS: number,
  minKmS: number,
  maxKmS: number
): number {
  if (!Number.isFinite(velocityKmS) || velocityKmS <= 0) return 0;
  const safeMax = Math.max(0.001, maxKmS);
  const safeMin = Math.max(0, Math.min(minKmS, safeMax));
  if (safeMax - safeMin < 1e-4) {
    return 0.65;
  }
  const linear = clamp((velocityKmS - safeMin) / (safeMax - safeMin), 0, 1);
  return Math.sqrt(linear);
}

/**
 * Computes the 3D scene arrow geometry dimensions (origin offset from body
 * center, shaft length, arrowhead scale) proportional to the body's relative
 * speed norm `[0, 1]` and visual radius.
 */
export function computeVelocityArrowDimensions(
  bodyRadiusScene: number,
  speedNorm: number,
  isMoon = false
): {
  startOffset: number;
  shaftLength: number;
  headLength: number;
  headRadius: number;
  shaftRadius: number;
} {
  const norm = clamp(speedNorm, 0, 1);
  if (isMoon) {
    const startOffset = bodyRadiusScene * 1.18;
    const shaftLength = bodyRadiusScene * 0.45 + 0.42 + 0.95 * norm;
    const headLength = clamp(0.24 + bodyRadiusScene * 0.35, 0.22, 0.42);
    const headRadius = headLength * 0.42;
    const shaftRadius = headRadius * 0.32;
    return { startOffset, shaftLength, headLength, headRadius, shaftRadius };
  }

  const startOffset = bodyRadiusScene * 1.16;
  const shaftLength = bodyRadiusScene * 0.52 + 1.15 + 4.85 * norm;
  const headLength = clamp(0.42 + bodyRadiusScene * 0.24 + 0.16 * norm, 0.42, 0.98);
  const headRadius = headLength * 0.42;
  const shaftRadius = headRadius * 0.32;
  return { startOffset, shaftLength, headLength, headRadius, shaftRadius };
}

/**
 * Maps normalized relative orbital speed `[0, 1]` onto a calibrated
 * cool-to-warm astrophysical velocity spectrum:
 *  - 0.0 (Slow outer orbit): Sky Blue (#38bdf8)
 *  - 0.5 (Mid-system orbit): Emerald Teal (#2dd4bf)
 *  - 1.0 (Fast inner / perihelion orbit): Warm Amber-Orange (#f59e0b)
 */
export function speedNormToVelocityColor(speedNorm: number): VelocityColorRgb {
  const t = clamp(speedNorm, 0, 1);
  let r: number;
  let g: number;
  let b: number;

  if (t <= 0.5) {
    const u = t * 2;
    // #38bdf8 (56, 189, 248) -> #34d399 (52, 211, 153)
    r = (56 + (52 - 56) * u) / 255;
    g = (189 + (211 - 189) * u) / 255;
    b = (248 + (153 - 248) * u) / 255;
  } else {
    const u = (t - 0.5) * 2;
    // #34d399 (52, 211, 153) -> #f59e0b (245, 158, 11)
    r = (52 + (245 - 52) * u) / 255;
    g = (211 + (158 - 211) * u) / 255;
    b = (153 + (11 - 153) * u) / 255;
  }

  const toHex = (c: number) =>
    Math.max(0, Math.min(255, Math.round(c * 255)))
      .toString(16)
      .padStart(2, '0');

  return {
    r,
    g,
    b,
    hex: `#${toHex(r)}${toHex(g)}${toHex(b)}`,
  };
}

/**
 * Estimates a moon's relative speed norm `[0, 1]` from its orbital radius and
 * period in scene units (`2π r / |P|`), normalized across a realistic range of
 * moon orbital speeds in the orrery.
 */
export function computeMoonRelativeSpeedNorm(
  orbitRadiusScene: number,
  orbitalPeriodDays: number
): number {
  const absP = Math.max(0.05, Math.abs(orbitalPeriodDays));
  const sceneSpeed = (2 * Math.PI * Math.max(0.1, orbitRadiusScene)) / absP;
  // Calibrated across Phobos/Io (fast ~3-12) down to Luna/Titan/Triton (slow ~0.3-1.0)
  return clamp(Math.log10(1 + sceneSpeed * 2.4) / 1.4, 0.2, 0.95);
}

/**
 * Computes the active star system's instantaneous minimum and maximum planetary
 * orbital velocities (km/s) at `simDays` using the vis-viva Keplerian solver.
 */
export function computeSystemVelocityRangeAtEpoch(
  system: StarSystemData,
  simDays: number
): SystemVelocityRange {
  if (system.planets.length === 0) {
    return { minKmS: 0, maxKmS: 0, slowestName: '—', fastestName: '—' };
  }

  let minKmS = Infinity;
  let maxKmS = -Infinity;
  let slowestName = system.planets[0].name;
  let fastestName = system.planets[0].name;

  for (let i = 0; i < system.planets.length; i++) {
    const p: CelestialBodyData = system.planets[i];
    const v = computeKeplerianState(p, simDays, system.starMassSolar).velocityKmS;
    if (v < minKmS) {
      minKmS = v;
      slowestName = p.name;
    }
    if (v > maxKmS) {
      maxKmS = v;
      fastestName = p.name;
    }
  }

  return {
    minKmS: Number.isFinite(minKmS) ? minKmS : 0,
    maxKmS: Number.isFinite(maxKmS) ? maxKmS : 0,
    slowestName,
    fastestName,
  };
}

export function formatVelocityKmS(velocityKmS: number): string {
  if (!Number.isFinite(velocityKmS) || velocityKmS <= 0) return '0.0 km/s';
  if (velocityKmS >= 100) return `${velocityKmS.toFixed(0)} km/s`;
  if (velocityKmS >= 10) return `${velocityKmS.toFixed(1)} km/s`;
  return `${velocityKmS.toFixed(2)} km/s`;
}
