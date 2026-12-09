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

/**
 * Standard Solar gravitational acceleration at 1 AU:
 * G * M_sun / (1 AU)^2 ≈ 5.93008e-3 m/s^2.
 */
export const SOLAR_GRAVITY_AT_1AU_MS2 = 0.00593008;

/**
 * Computes frame-rate-independent exponential damping alpha in `[0, 1]`:
 * `1 - exp(-lambda * clamp(dt, 0, 0.25))`.
 */
export function computeExpDampAlpha(lambda: number, dt: number): number {
  if (!Number.isFinite(dt) || dt <= 0) return 0;
  if (!Number.isFinite(lambda)) return lambda > 0 ? 1 : 0;
  if (lambda <= 0) return 0;
  const clampedDt = Math.min(dt, 0.25);
  return 1 - Math.exp(-lambda * clampedDt);
}

/**
 * Smoothly damps a scalar value toward `target` using exponential decay.
 */
export function dampScalar(
  current: number,
  target: number,
  lambda: number,
  dt: number
): number {
  const alpha = computeExpDampAlpha(lambda, dt);
  return current + (target - current) * alpha;
}

/**
 * Smoothly interpolates a 3D unit direction vector toward a target unit direction
 * using exponential spherical interpolation (SLERP), writing a normalized vector into `out`
 * with zero heap allocations. Safely handles near-antipodal (180°) reversals without
 * collapsing to a zero vector.
 */
export function dampUnitVector3(
  curX: number,
  curY: number,
  curZ: number,
  targetX: number,
  targetY: number,
  targetZ: number,
  lambda: number,
  dt: number,
  out: { x: number; y: number; z: number }
): void {
  const curLen = Math.hypot(curX, curY, curZ);
  const tgtLen = Math.hypot(targetX, targetY, targetZ);

  if (tgtLen < 1e-8) {
    if (curLen > 1e-8) {
      out.x = curX / curLen;
      out.y = curY / curLen;
      out.z = curZ / curLen;
    } else {
      out.x = 0;
      out.y = 0;
      out.z = 1;
    }
    return;
  }

  const tx = targetX / tgtLen;
  const ty = targetY / tgtLen;
  const tz = targetZ / tgtLen;

  const alpha = computeExpDampAlpha(lambda, dt);
  if (curLen < 1e-8 || alpha >= 0.9999) {
    out.x = tx;
    out.y = ty;
    out.z = tz;
    return;
  }

  const cx = curX / curLen;
  const cy = curY / curLen;
  const cz = curZ / curLen;

  if (alpha <= 1e-7) {
    out.x = cx;
    out.y = cy;
    out.z = cz;
    return;
  }

  const dot = clamp(cx * tx + cy * ty + cz * tz, -1, 1);

  // Nearly aligned: fast normalized linear interpolation
  if (dot > 0.9995) {
    const rx = cx + (tx - cx) * alpha;
    const ry = cy + (ty - cy) * alpha;
    const rz = cz + (tz - cz) * alpha;
    const rLen = Math.hypot(rx, ry, rz) || 1;
    out.x = rx / rLen;
    out.y = ry / rLen;
    out.z = rz / rLen;
    return;
  }

  // Near-antipodal (180° flip): pick deterministic orthogonal rotation axis
  if (dot < -0.9995) {
    let ax = 0;
    let ay = 1;
    let az = 0;
    if (Math.abs(cy) > 0.9) {
      ax = 1;
      ay = 0;
      az = 0;
    }
    // Cross(cur, axis) gives guaranteed orthogonal unit tangent
    let ox = cy * az - cz * ay;
    let oy = cz * ax - cx * az;
    let oz = cx * ay - cy * ax;
    const oLen = Math.hypot(ox, oy, oz) || 1;
    ox /= oLen;
    oy /= oLen;
    oz /= oLen;

    const theta = Math.PI * alpha;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    out.x = cx * cosT + ox * sinT;
    out.y = cy * cosT + oy * sinT;
    out.z = cz * cosT + oz * sinT;
    return;
  }

  // Exact spherical interpolation along the shortest great-circle arc
  const omega = Math.acos(dot);
  const sinOmega = Math.sin(omega);
  const w0 = Math.sin((1 - alpha) * omega) / sinOmega;
  const w1 = Math.sin(alpha * omega) / sinOmega;
  const rx = cx * w0 + tx * w1;
  const ry = cy * w0 + ty * w1;
  const rz = cz * w0 + tz * w1;
  const rLen = Math.hypot(rx, ry, rz) || 1;
  out.x = rx / rLen;
  out.y = ry / rLen;
  out.z = rz / rLen;
}

export interface VectorGlowPulseState {
  /** Combined luminous intensity multiplier (~0.82 to ~1.42) */
  glowIntensity: number;
  /** Additive outer halo radial scale multiplier (~0.92 to ~1.22) */
  haloScale: number;
  /** Normalized `[0, 1)` traveling wave phase advancing from base to tip */
  travelPhase: number;
  /** Subtle opacity shimmer multiplier (~0.84 to ~1.0) */
  shimmerOpacity: number;
}

/**
 * Computes deterministic, physically motivated pulsing glow parameters for
 * 3D gravitational velocity vectors and acceleration arrows.
 * Higher orbital energy / gravitational pull (`energyNorm` in `[0, 1]`) gently
 * increases pulse cadence and glow amplitude; `reducedMotion` yields a calm steady glow.
 */
export function computeVectorGlowPulse(
  elapsedSec: number,
  phaseOffset = 0,
  energyNorm = 0.5,
  reducedMotion = false
): VectorGlowPulseState {
  const e = clamp(Number.isFinite(energyNorm) ? energyNorm : 0.5, 0, 1);
  if (reducedMotion || !Number.isFinite(elapsedSec)) {
    return {
      glowIntensity: 0.96 + 0.16 * e,
      haloScale: 1.0,
      travelPhase: 0.5,
      shimmerOpacity: 0.94,
    };
  }

  const angularFreq = 2.1 + 1.9 * e;
  const primaryWave = 0.5 + 0.5 * Math.sin(elapsedSec * angularFreq + phaseOffset);
  const harmonicWave = 0.5 + 0.5 * Math.sin(elapsedSec * angularFreq * 1.85 + phaseOffset * 1.7 + 0.9);
  const pulse = primaryWave * 0.72 + harmonicWave * 0.28;

  const travelSpeed = 0.72 + 0.88 * e;
  const rawTravel = (elapsedSec * travelSpeed + phaseOffset * 0.15915494) % 1;
  const travelPhase = rawTravel < 0 ? rawTravel + 1 : rawTravel;

  return {
    glowIntensity: 0.84 + (0.34 + 0.22 * e) * pulse,
    haloScale: 0.94 + (0.18 + 0.1 * e) * pulse,
    travelPhase,
    shimmerOpacity: 0.84 + 0.16 * pulse,
  };
}

/**
 * Computes Newtonian host-star gravitational acceleration `g = G M / r^2` in m/s^2
 * and a perceptually compressed `[0, 1]` norm suitable for 3D acceleration arrow sizing.
 */
export function computeGravitationalAccelNorm(
  distanceAU: number,
  starMassSolar: number
): { accelMs2: number; accelNorm: number } {
  const safeR = Math.max(0.015, Number.isFinite(distanceAU) ? distanceAU : 1);
  const safeM = Math.max(0.02, Number.isFinite(starMassSolar) ? starMassSolar : 1);
  const accelMs2 = (SOLAR_GRAVITY_AT_1AU_MS2 * safeM) / (safeR * safeR);
  // Log-compressed across ~6 orders of magnitude (outer Neptune ~6.6e-6 m/s^2 -> hot exoplanet ~1.5 m/s^2)
  const logVal = Math.log10(Math.max(1e-7, accelMs2));
  // -5.8 (outer giant) -> 0.08, -2.2 (Earth 0.0059) -> ~0.58, -0.4 (hot close-in) -> ~0.95
  const accelNorm = clamp((logVal + 6.0) / 6.2, 0.08, 1.0);
  return { accelMs2, accelNorm };
}

/**
 * Computes 3D scene arrow geometry dimensions for gravitational centripetal
 * acceleration arrows pointing radially inward toward the host body.
 */
export function computeGravityAccelArrowDimensions(
  bodyRadiusScene: number,
  accelNorm: number,
  isMoon = false
): {
  startOffset: number;
  shaftLength: number;
  headLength: number;
  headRadius: number;
  shaftRadius: number;
} {
  const norm = clamp(accelNorm, 0, 1);
  if (isMoon) {
    const startOffset = bodyRadiusScene * 1.16;
    const shaftLength = bodyRadiusScene * 0.36 + 0.28 + 0.62 * norm;
    const headLength = clamp(0.19 + bodyRadiusScene * 0.28, 0.18, 0.34);
    const headRadius = headLength * 0.44;
    const shaftRadius = headRadius * 0.3;
    return { startOffset, shaftLength, headLength, headRadius, shaftRadius };
  }

  const startOffset = bodyRadiusScene * 1.15;
  const shaftLength = bodyRadiusScene * 0.44 + 0.85 + 2.85 * norm;
  const headLength = clamp(0.36 + bodyRadiusScene * 0.22 + 0.14 * norm, 0.36, 0.82);
  const headRadius = headLength * 0.44;
  const shaftRadius = headRadius * 0.3;
  return { startOffset, shaftLength, headLength, headRadius, shaftRadius };
}

/**
 * Deterministic hash-based phase offset in `[0, 2π)` from a body ID string,
 * so neighboring velocity and acceleration arrows pulse organically out of phase.
 */
export function hashBodyIdToPhase(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) / 4294967295) * Math.PI * 2;
}

const TWO_PI = Math.PI * 2;

/**
 * Evaluates a C-infinity smooth, seam-free dual-harmonic raised-cosine pulse wave
 * traveling from base (`axialT = 0`) to arrowhead tip (`axialT = 1`).
 * Matches the GLSL smooth pulse formulation in `vectorFlowShaders.ts`.
 */
export function evaluateSmoothPulseWave(
  axialT: number,
  elapsedSec: number,
  phaseOffset = 0,
  energyNorm = 0.5,
  reducedMotion = false
): {
  waveLuminance: number;
  breathEnvelope: number;
  combinedGlow: number;
} {
  const t = clamp(Number.isFinite(axialT) ? axialT : 0, 0, 1);
  const e = clamp(Number.isFinite(energyNorm) ? energyNorm : 0.5, 0, 1);

  if (reducedMotion || !Number.isFinite(elapsedSec)) {
    const gentleAxial = 0.28 + 0.34 * t * t * (3 - 2 * t);
    return {
      waveLuminance: gentleAxial,
      breathEnvelope: 0.96,
      combinedGlow: 0.96 * (0.85 + 0.3 * gentleAxial),
    };
  }

  const speed = 0.58 + 0.72 * e;
  // Primary smooth periodic Gaussian-cosine wave (zero seam discontinuity)
  const theta1 = TWO_PI * (t - elapsedSec * speed) + phaseOffset;
  const wave1 = Math.exp(-3.4 * (1 - Math.cos(theta1)));

  // Overlapping secondary harmonic wave for continuous liquid-flux motion
  const theta2 = TWO_PI * (t * 2.0 - elapsedSec * speed * 1.45) + phaseOffset * 1.618;
  const wave2 = Math.exp(-4.2 * (1 - Math.cos(theta2)));

  const waveLuminance = clamp(wave1 * 0.74 + wave2 * 0.38, 0, 1);

  // Golden-ratio dual-harmonic organic breathing (never metronomic or abrupt)
  const bFreq = 1.55 + 1.25 * e;
  const b1 = 0.5 - 0.5 * Math.cos(elapsedSec * bFreq + phaseOffset);
  const b2 = 0.5 - 0.5 * Math.cos(elapsedSec * bFreq * 0.6180339 + phaseOffset * 1.3 + 1.1);
  const breathEnvelope = 0.86 + (0.2 + 0.08 * e) * (b1 * 0.68 + b2 * 0.32);

  return {
    waveLuminance,
    breathEnvelope,
    combinedGlow: breathEnvelope * (0.82 + 0.46 * waveLuminance),
  };
}

export interface FlowParticleSample {
  /** Normalized position along arrow shaft from base (0) to tip (1) */
  axialT: number;
  /** Local perpendicular helical X offset factor */
  swirlX: number;
  /** Local perpendicular helical Y offset factor */
  swirlY: number;
  /** Smooth birth/death alpha envelope (0 at endpoints, peak through mid-shaft) */
  alpha: number;
  /** Relative point size scale (converges gracefully at tip) */
  sizeFactor: number;
}

/**
 * Evaluates a single particle's normalized helical stream coordinates and smooth
 * birth/death alpha along a gravitational velocity or acceleration arrow.
 * Mirrors the GPU vertex shader kinematics in `vectorFlowShaders.ts`.
 */
export function evaluateFlowParticleSample(
  seedT: number,
  radialAngle: number,
  radialFactor: number,
  elapsedSec: number,
  energyNorm = 0.5,
  reducedMotion = false
): FlowParticleSample {
  const e = clamp(Number.isFinite(energyNorm) ? energyNorm : 0.5, 0, 1);
  const safeSeed = ((seedT % 1) + 1) % 1;
  const flowSpeed = 0.48 + 0.62 * e;

  const axialT =
    reducedMotion || !Number.isFinite(elapsedSec)
      ? safeSeed
      : (((safeSeed + elapsedSec * flowSpeed) % 1) + 1) % 1;

  // Smooth zero-pop fade-in and fade-out at endpoints via sin(pi * t)
  const sinEnv = Math.sin(axialT * Math.PI);
  const alpha = Math.pow(Math.max(0, sinEnv), 0.72);

  // Taper radial spread smoothly toward arrowhead tip for aerodynamic convergence
  const tipConvergence = 1.0 - 0.68 * axialT * axialT;
  const swirlAngle =
    radialAngle + (reducedMotion ? axialT * 3.1 : axialT * 4.4 - elapsedSec * (1.6 + 1.4 * e));
  const r = clamp(radialFactor, 0, 1) * tipConvergence * (0.35 + 0.65 * sinEnv);

  return {
    axialT,
    swirlX: Math.cos(swirlAngle) * r,
    swirlY: Math.sin(swirlAngle) * r,
    alpha,
    sizeFactor: 0.62 + 0.58 * sinEnv * (0.85 + 0.3 * e),
  };
}


