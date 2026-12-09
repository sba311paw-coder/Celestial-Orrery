/**
 * Custom camera easing curves for interplanetary and interstellar star system transitions.
 * Every curve provides deterministic position easing [0..1] -> [0..1], instantaneous
 * normalized velocity profiles (used to drive camera trajectory particle stretch, glow,
 * and dynamic FOV swell), and specialized departure/arrival halves for 3-phase interstellar jumps.
 */

export type CameraEasingId =
  | 'orbital-glide'
  | 'slingshot-arc'
  | 'hyperbolic-warp'
  | 'cinematic-expo'
  | 'harmonic-spring';

export interface CameraEasingPreset {
  id: CameraEasingId;
  label: string;
  shortLabel: string;
  description: string;
  accentHex: string;
  /** Standard normalized transition curve [0..1] -> [0..1] for interplanetary & scale flights */
  evaluate: (t: number) => number;
  /** First-half departure acceleration curve [0..1] -> [0..1] for interstellar jumps */
  evaluateDeparture: (halfT: number) => number;
  /** Second-half arrival braking curve [0..1] -> [0..1] for interstellar jumps */
  evaluateArrival: (halfT: number) => number;
  /** Peak derivative multiplier used to normalize velocity readout into [0..1] */
  peakDerivative: number;
}

export const DEFAULT_CAMERA_EASING: CameraEasingId = 'orbital-glide';

function clamp01(x: number): number {
  if (!Number.isFinite(x)) return 0;
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

/**
 * Solves a 1D cubic Bezier curve B_y(u) for input x = B_x(u) via Newton-Raphson + bisection fallback.
 * Guarantees exact endpoints (0 -> 0, 1 -> 1) and C1 continuity.
 */
export function evaluateCubicBezier(
  t: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const x = clamp01(t);
  if (x <= 0) return 0;
  if (x >= 1) return 1;

  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;

  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;

  const sampleX = (u: number) => ((ax * u + bx) * u + cx) * u;
  const sampleY = (u: number) => ((ay * u + by) * u + cy) * u;
  const sampleDerivX = (u: number) => (3 * ax * u + 2 * bx) * u + cx;

  let u = x;
  for (let i = 0; i < 6; i++) {
    const err = sampleX(u) - x;
    if (Math.abs(err) < 1e-6) break;
    const dx = sampleDerivX(u);
    if (Math.abs(dx) < 1e-6) break;
    u -= err / dx;
  }

  if (u < 0 || u > 1 || Math.abs(sampleX(u) - x) > 1e-4) {
    let lo = 0;
    let hi = 1;
    u = x;
    for (let i = 0; i < 14; i++) {
      const midVal = sampleX(u);
      if (Math.abs(midVal - x) < 1e-6) break;
      if (midVal < x) lo = u;
      else hi = u;
      u = 0.5 * (lo + hi);
    }
  }

  return clamp01(sampleY(u));
}

function easeOrbitalGlide(t: number): number {
  const u = clamp01(t);
  // Smooth asymmetric orbital capture: quintic lift-off blending into cubic Bezier (0.22, 1, 0.36, 1)
  const bez = evaluateCubicBezier(u, 0.28, 0.92, 0.24, 1.0);
  const quintic = u * u * u * (u * (u * 6 - 15) + 10);
  return clamp01(quintic * 0.45 + bez * 0.55);
}

function easeSlingshotArc(t: number): number {
  const u = clamp01(t);
  // Gravitational slingshot: measured initial pull-in followed by rapid periapsis whip and crisp settle
  return evaluateCubicBezier(u, 0.72, 0.04, 0.18, 1.0);
}

function easeHyperbolicWarp(t: number): number {
  const u = clamp01(t);
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  // Steep exponential sigmoid S-curve for relativistic warp surge at transit midpoint
  return u < 0.5
    ? Math.pow(2, 16 * u - 8) * 0.5
    : 1 - Math.pow(2, -16 * u + 8) * 0.5;
}

function easeCinematicExpo(t: number): number {
  const u = clamp01(t);
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  // Balanced documentary exponential ease-in-out
  return u < 0.5
    ? Math.pow(2, 10 * u - 5) * 0.5
    : 1 - Math.pow(2, -10 * u + 5) * 0.5;
}

function easeHarmonicSpring(t: number): number {
  const u = clamp01(t);
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  // Critically damped harmonic response with silky tail (zero overshoot past 1.0)
  const decay = Math.exp(-7.2 * u);
  const base = 1 - decay * (1 + 7.2 * u + 12.5 * u * u * (1 - u));
  // Normalize exact endpoint so f(1) === 1
  const endVal = 1 - Math.exp(-7.2) * (1 + 7.2);
  const smoothStart = u * u * (3 - 2 * u);
  return clamp01((base / endVal) * (0.35 + 0.65 * smoothStart) + smoothStart * 0.0);
}

export const CAMERA_EASING_PRESETS: readonly CameraEasingPreset[] = [
  {
    id: 'orbital-glide',
    label: 'Orbital Glide',
    shortLabel: 'Orbital',
    description: 'Smooth asymmetric capture with weightless departure and zero-jerk orbital lock',
    accentHex: '#38bdf8',
    evaluate: easeOrbitalGlide,
    evaluateDeparture: (halfT) => Math.pow(clamp01(halfT), 1.65),
    evaluateArrival: (halfT) => {
      const inv = 1 - clamp01(halfT);
      return 1 - inv * inv * inv * inv;
    },
    peakDerivative: 1.95,
  },
  {
    id: 'slingshot-arc',
    label: 'Gravitational Slingshot',
    shortLabel: 'Slingshot',
    description: 'Periapsis whip acceleration with dramatic mid-flight surge and crisp braking',
    accentHex: '#f59e0b',
    evaluate: easeSlingshotArc,
    evaluateDeparture: (halfT) => evaluateCubicBezier(halfT, 0.78, 0.02, 0.92, 0.35),
    evaluateArrival: (halfT) => evaluateCubicBezier(halfT, 0.08, 0.86, 0.22, 1.0),
    peakDerivative: 2.65,
  },
  {
    id: 'hyperbolic-warp',
    label: 'Hyperbolic Warp',
    shortLabel: 'Hyperbolic',
    description: 'Steep relativistic S-curve surging rapidly through interstellar handoff',
    accentHex: '#a78bfa',
    evaluate: easeHyperbolicWarp,
    evaluateDeparture: (halfT) => {
      const u = clamp01(halfT);
      return u <= 0 ? 0 : Math.pow(2, 8 * (u - 1));
    },
    evaluateArrival: (halfT) => {
      const u = clamp01(halfT);
      return u >= 1 ? 1 : 1 - Math.pow(2, -8 * u);
    },
    peakDerivative: 4.5,
  },
  {
    id: 'cinematic-expo',
    label: 'Cinematic Expo',
    shortLabel: 'Cinematic',
    description: 'Balanced documentary exponential sweep for panoramic system transitions',
    accentHex: '#2dd4bf',
    evaluate: easeCinematicExpo,
    evaluateDeparture: (halfT) => {
      const u = clamp01(halfT);
      return u * u * u;
    },
    evaluateArrival: (halfT) => {
      const inv = 1 - clamp01(halfT);
      return 1 - inv * inv * inv;
    },
    peakDerivative: 3.1,
  },
  {
    id: 'harmonic-spring',
    label: 'Harmonic Spring',
    shortLabel: 'Harmonic',
    description: 'Critically damped orbital spring with rapid launch and delicate settling',
    accentHex: '#34d399',
    evaluate: easeHarmonicSpring,
    evaluateDeparture: (halfT) => {
      const u = clamp01(halfT);
      return 1 - Math.cos(u * Math.PI * 0.5);
    },
    evaluateArrival: (halfT) => {
      const u = clamp01(halfT);
      return Math.sin(u * Math.PI * 0.5);
    },
    peakDerivative: 2.3,
  },
] as const;

export function getCameraEasingPreset(id: CameraEasingId | undefined): CameraEasingPreset {
  if (!id) return CAMERA_EASING_PRESETS[0];
  return CAMERA_EASING_PRESETS.find((p) => p.id === id) ?? CAMERA_EASING_PRESETS[0];
}

export function evaluateCameraEasing(id: CameraEasingId | undefined, t: number): number {
  return getCameraEasingPreset(id).evaluate(t);
}

/**
 * Computes normalized instantaneous camera velocity [0..1] along the chosen easing curve
 * using central finite differences. Peaks at the fastest part of the trajectory so
 * trajectory particles stretch, brighten, and intensify in sync with camera momentum.
 */
export function evaluateCameraEasingVelocity(id: CameraEasingId | undefined, t: number): number {
  const preset = getCameraEasingPreset(id);
  const u = clamp01(t);
  if (u <= 0.001 || u >= 0.999) return 0;
  const eps = 0.005;
  const y0 = preset.evaluate(Math.max(0, u - eps));
  const y1 = preset.evaluate(Math.min(1, u + eps));
  const deriv = Math.abs(y1 - y0) / Math.max(1e-5, Math.min(1, u + eps) - Math.max(0, u - eps));
  return clamp01(deriv / preset.peakDerivative);
}

/**
 * Evaluates the departure or arrival half of a 3-phase interstellar star-system jump.
 */
export function evaluateInterstellarEasingHalf(
  id: CameraEasingId | undefined,
  phase: 'departing' | 'approaching',
  halfT: number
): number {
  const preset = getCameraEasingPreset(id);
  return phase === 'departing'
    ? clamp01(preset.evaluateDeparture(halfT))
    : clamp01(preset.evaluateArrival(halfT));
}

/**
 * Samples an easing curve into an array of normalized [0..1] heights for UI sparkline previews.
 */
export function sampleCameraEasingSparkline(
  id: CameraEasingId | undefined,
  steps = 20
): number[] {
  const count = Math.max(4, Math.floor(steps));
  const preset = getCameraEasingPreset(id);
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    out.push(preset.evaluate(t));
  }
  return out;
}
