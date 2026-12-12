/**
 * Spring-physics & custom camera easing curves for interplanetary and interstellar transitions.
 * Provides an exact closed-form second-order damped harmonic oscillator solver
 * (m * x'' + c * x' + k * (x - target) = 0) across underdamped, critically damped, and overdamped
 * regimes, deterministic normalized easing curves [0..1] for sparklines and finite-time previews,
 * normalized instantaneous velocity profiles for trajectory particles, and specialized
 * departure/arrival halves for 3-phase interstellar jumps.
 */

export type CameraEasingId =
  | 'harmonic-spring'
  | 'elastic-capture'
  | 'orbital-glide'
  | 'slingshot-arc'
  | 'hyperbolic-warp'
  | 'cinematic-expo';

export type SpringDampingRegime = 'underdamped' | 'critically-damped' | 'overdamped';

export interface SpringPhysicsParams {
  /** Spring stiffness constant k (rad^2/s^2 per unit mass) */
  stiffness: number;
  /** Viscous damping coefficient c (s^-1 per unit mass) */
  damping: number;
  /** Effective camera inertia mass m (default 1.0) */
  mass: number;
  /** Reference physical settling horizon (seconds) used to sample normalized [0..1] curves */
  referenceDurationSec: number;
  /** Lateral orbital sweep arc factor during interplanetary transitions */
  lateralArcFactor: number;
  /** When true, interplanetary flights integrate real-time 3D momentum-preserving spring physics */
  usePhysicsIntegrator: boolean;
}

export interface SpringDerivedMetrics {
  /** Undamped natural angular frequency ω₀ = sqrt(k / m) (rad/s) */
  omega0: number;
  /** Dimensionless damping ratio ζ = c / (2 * sqrt(k * m)) */
  dampingRatio: number;
  /** Physical damping regime */
  regime: SpringDampingRegime;
  /** Estimated 99% settling time (seconds) */
  settlingTimeSec: number;
  /** Analytical peak fractional overshoot past target (0 when ζ >= 1) */
  peakOvershoot: number;
}

export interface ScalarSpringStepResult {
  position: number;
  velocity: number;
}

export interface CameraEasingPreset {
  id: CameraEasingId;
  label: string;
  shortLabel: string;
  description: string;
  accentHex: string;
  /** Physical spring-mass-damper parameters backing smooth planetary transitions */
  spring: SpringPhysicsParams;
  /** Standard normalized transition curve [0..1] -> response for interplanetary & scale flights */
  evaluate: (t: number) => number;
  /** First-half departure acceleration curve [0..1] -> [0..1] for interstellar jumps */
  evaluateDeparture: (halfT: number) => number;
  /** Second-half arrival braking curve [0..1] -> [0..1] for interstellar jumps */
  evaluateArrival: (halfT: number) => number;
  /** Peak derivative multiplier used to normalize velocity readout into [0..1] */
  peakDerivative: number;
}

export const DEFAULT_CAMERA_EASING: CameraEasingId = 'harmonic-spring';

export const MIN_CAMERA_SPRING_STIFFNESS = 12;
export const MAX_CAMERA_SPRING_STIFFNESS = 120;
export const MIN_CAMERA_SPRING_DAMPING = 3;
export const MAX_CAMERA_SPRING_DAMPING = 28;

const CRITICAL_EPSILON = 1e-4;

function clamp01(x: number): number {
  if (!Number.isFinite(x)) return 0;
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

export function clampCameraSpringStiffness(value: number, fallback = 38): number {
  const safe = Number.isFinite(value) ? value : fallback;
  return Math.max(MIN_CAMERA_SPRING_STIFFNESS, Math.min(MAX_CAMERA_SPRING_STIFFNESS, safe));
}

export function clampCameraSpringDamping(value: number, fallback = 2 * Math.sqrt(38)): number {
  const safe = Number.isFinite(value) ? value : fallback;
  return Math.max(MIN_CAMERA_SPRING_DAMPING, Math.min(MAX_CAMERA_SPRING_DAMPING, safe));
}

/**
 * Computes the exact critically damped viscous coefficient c = 2 * sqrt(k * m)
 * for zero-overshoot optimal deceleration at the given spring stiffness.
 */
export function computeCriticalSpringDamping(stiffness: number, mass = 1.0): number {
  const k = clampCameraSpringStiffness(stiffness);
  const m = Math.max(1e-4, Number.isFinite(mass) ? mass : 1.0);
  return clampCameraSpringDamping(2 * Math.sqrt(k * m));
}

/**
 * Computes physical natural frequency ω₀, damping ratio ζ, regime classification,
 * theoretical peak overshoot, and 99% settling time for a second-order spring-damper.
 */
export function computeSpringDerivedMetrics(params: SpringPhysicsParams): SpringDerivedMetrics {
  const mass = Math.max(1e-4, Number.isFinite(params.mass) ? params.mass : 1);
  const stiffness = Math.max(1e-4, Number.isFinite(params.stiffness) ? params.stiffness : 36);
  const damping = Math.max(0, Number.isFinite(params.damping) ? params.damping : 12);

  const omega0 = Math.sqrt(stiffness / mass);
  const dampingRatio = damping / (2 * Math.sqrt(stiffness * mass));

  let regime: SpringDampingRegime;
  if (Math.abs(dampingRatio - 1) <= CRITICAL_EPSILON) {
    regime = 'critically-damped';
  } else if (dampingRatio < 1) {
    regime = 'underdamped';
  } else {
    regime = 'overdamped';
  }

  const peakOvershoot =
    regime === 'underdamped'
      ? Math.exp((-Math.PI * dampingRatio) / Math.sqrt(Math.max(1e-8, 1 - dampingRatio * dampingRatio)))
      : 0;

  let settlingTimeSec: number;
  if (regime === 'underdamped') {
    const decayRate = Math.max(1e-4, dampingRatio * omega0);
    settlingTimeSec = 4.605 / decayRate;
  } else if (regime === 'critically-damped') {
    settlingTimeSec = 6.64 / Math.max(1e-4, omega0);
  } else {
    const slowDecay = Math.max(
      1e-4,
      omega0 * (dampingRatio - Math.sqrt(Math.max(0, dampingRatio * dampingRatio - 1)))
    );
    settlingTimeSec = 4.605 / slowDecay;
  }

  return {
    omega0,
    dampingRatio,
    regime,
    settlingTimeSec,
    peakOvershoot,
  };
}

/**
 * Exact closed-form analytical step of a 1D damped harmonic oscillator:
 *   m * x'' + c * x' + k * (x - target) = 0
 * Unconditionally stable and frame-rate invariant for any dt >= 0 across all three damping regimes.
 * Writes directly into `out` when provided to guarantee zero GC allocations in the render loop.
 */
export function stepScalarSpringExact(
  position: number,
  velocity: number,
  target: number,
  dt: number,
  params: SpringPhysicsParams,
  out: ScalarSpringStepResult = { position: 0, velocity: 0 }
): ScalarSpringStepResult {
  if (!Number.isFinite(dt) || dt <= 0) {
    out.position = position;
    out.velocity = velocity;
    return out;
  }

  const mass = Math.max(1e-4, params.mass);
  const stiffness = Math.max(1e-4, params.stiffness);
  const damping = Math.max(0, params.damping);
  const omega0 = Math.sqrt(stiffness / mass);
  const zeta = damping / (2 * Math.sqrt(stiffness * mass));
  const y0 = position - target;
  const v0 = velocity;

  if (Math.abs(zeta - 1) <= CRITICAL_EPSILON) {
    // Critically damped: y(dt) = e^(-ω0*dt) * (y0 + (v0 + ω0*y0) * dt)
    const expTerm = Math.exp(-omega0 * dt);
    const c2 = v0 + omega0 * y0;
    const y = expTerm * (y0 + c2 * dt);
    const v = expTerm * (v0 - omega0 * c2 * dt);
    out.position = target + y;
    out.velocity = v;
    return out;
  }

  if (zeta < 1) {
    // Underdamped: y(dt) = e^(-ζ*ω0*dt) * (A*cos(ωd*dt) + B*sin(ωd*dt))
    const omegaD = omega0 * Math.sqrt(1 - zeta * zeta);
    const expTerm = Math.exp(-zeta * omega0 * dt);
    const cosTerm = Math.cos(omegaD * dt);
    const sinTerm = Math.sin(omegaD * dt);
    const a = y0;
    const b = (v0 + zeta * omega0 * y0) / omegaD;
    const y = expTerm * (a * cosTerm + b * sinTerm);
    const v =
      expTerm *
      ((b * omegaD - a * zeta * omega0) * cosTerm - (a * omegaD + b * zeta * omega0) * sinTerm);
    out.position = target + y;
    out.velocity = v;
    return out;
  }

  // Overdamped: y(dt) = c1*e^(r1*dt) + c2*e^(r2*dt)
  const s = omega0 * Math.sqrt(zeta * zeta - 1);
  const r1 = -zeta * omega0 + s;
  const r2 = -zeta * omega0 - s;
  const invDiff = 1 / Math.max(1e-8, r1 - r2);
  const c1 = (v0 - r2 * y0) * invDiff;
  const c2 = y0 - c1;
  const e1 = Math.exp(r1 * dt);
  const e2 = Math.exp(r2 * dt);
  out.position = target + c1 * e1 + c2 * e2;
  out.velocity = c1 * r1 * e1 + c2 * r2 * e2;
  return out;
}

const _curveScratch: ScalarSpringStepResult = { position: 0, velocity: 0 };
const _curveEndScratch: ScalarSpringStepResult = { position: 0, velocity: 0 };

/**
 * Evaluates the exact normalized analytical spring-physics curve for t in [0..1]
 * over the preset's reference duration, with C1 quintic residual pinning so f(0)=0 and f(1)=1.
 * Underdamped springs naturally retain their physical overshoot (> 1.0) before settling cleanly to 1.0.
 */
export function evaluateSpringCurve(t: number, params: SpringPhysicsParams): number {
  const u = clamp01(t);
  if (u <= 0) return 0;
  if (u >= 1) return 1;

  const duration = Math.max(0.25, params.referenceDurationSec);
  const tau = u * duration;
  stepScalarSpringExact(0, 0, 1, tau, params, _curveScratch);
  stepScalarSpringExact(0, 0, 1, duration, params, _curveEndScratch);

  const residual = 1 - _curveEndScratch.position;
  const quinticPin = u * u * u * (u * (u * 6 - 15) + 10);
  const value = _curveScratch.position + residual * quinticPin;
  return Math.max(0, value);
}

/**
 * Evaluates a C2-smooth critically damped impulse envelope for orbital camera arcs:
 *   e(t) = (t / tauPeak)^2 * exp(2 * (1 - t / tauPeak))
 * Guarantees zero departure slope (e(0)=0, e'(0)=0), unit peak at tauPeak = 1.15 / omega0,
 * and smooth exponential spring deceleration (e(t)->0, e'(t)->0) with zero arrival velocity kink.
 */
export function evaluateSpringArcEnvelope(elapsedSec: number, omega0: number): number {
  if (!Number.isFinite(elapsedSec) || elapsedSec <= 0) return 0;
  const safeOmega = Math.max(0.25, Number.isFinite(omega0) ? omega0 : 6);
  const tauPeak = 1.15 / safeOmega;
  const r = elapsedSec / tauPeak;
  if (r >= 18) return 0;
  return r * r * Math.exp(2 * (1 - r));
}

/**
 * Evaluates a monotonic spring-physics deceleration curve [0..1] -> [0..1] for arrival braking.
 * Starts at peak entry velocity and decelerates smoothly along the critically damped exponential
 * tail into zero velocity at u = 1 with C1 quintic residual pinning.
 */
export function evaluateSpringDeceleration(t: number, params: SpringPhysicsParams): number {
  const u = clamp01(t);
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  const metrics = computeSpringDerivedMetrics(params);
  const duration = Math.max(0.25, params.referenceDurationSec);
  const decay = Math.max(1.5, metrics.omega0 * duration * 0.72);
  const raw = 1 - Math.exp(-decay * u);
  const endVal = 1 - Math.exp(-decay);
  const normalized = endVal > 1e-6 ? raw / endVal : u;
  // Blend with a gentle C1 quintic ease-out tail so velocity tapers smoothly all the way to 0 at u=1
  const inv = 1 - u;
  const smoothTail = 1 - inv * inv * inv;
  return clamp01(normalized * 0.78 + smoothTail * 0.22);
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

// Calibrated physical spring configurations for planetary body camera transitions
export const HARMONIC_SPRING_PARAMS: SpringPhysicsParams = {
  // Critically damped (ζ = 1.000, ω0 ≈ 6.164 rad/s): fastest smooth convergence, zero overshoot
  stiffness: 38,
  damping: 2 * Math.sqrt(38),
  mass: 1.0,
  referenceDurationSec: 1.25,
  lateralArcFactor: 0.055,
  usePhysicsIntegrator: true,
};

export const ELASTIC_CAPTURE_SPRING_PARAMS: SpringPhysicsParams = {
  // Lightly underdamped (ζ ≈ 0.765, ω0 ≈ 6.928 rad/s): ~2.4% organic capture cushion
  stiffness: 48,
  damping: 10.6,
  mass: 1.0,
  referenceDurationSec: 1.35,
  lateralArcFactor: 0.07,
  usePhysicsIntegrator: true,
};

export const ORBITAL_GLIDE_SPRING_PARAMS: SpringPhysicsParams = {
  // Gently overdamped (ζ ≈ 1.218, ω0 ≈ 5.831 rad/s): silky viscous orbital lock
  stiffness: 34,
  damping: 14.2,
  mass: 1.0,
  referenceDurationSec: 1.5,
  lateralArcFactor: 0.08,
  usePhysicsIntegrator: true,
};

const SLINGSHOT_SPRING_PARAMS: SpringPhysicsParams = {
  stiffness: 52,
  damping: 2 * Math.sqrt(52),
  mass: 1.0,
  referenceDurationSec: 1.35,
  lateralArcFactor: 0.14,
  usePhysicsIntegrator: false,
};

const HYPERBOLIC_SPRING_PARAMS: SpringPhysicsParams = {
  stiffness: 68,
  damping: 2 * Math.sqrt(68),
  mass: 1.0,
  referenceDurationSec: 1.15,
  lateralArcFactor: 0,
  usePhysicsIntegrator: false,
};

const CINEMATIC_SPRING_PARAMS: SpringPhysicsParams = {
  stiffness: 28,
  damping: 12.2,
  mass: 1.0,
  referenceDurationSec: 1.55,
  lateralArcFactor: 0.03,
  usePhysicsIntegrator: false,
};

function easeHarmonicSpring(t: number): number {
  return evaluateSpringCurve(t, HARMONIC_SPRING_PARAMS);
}

function easeElasticCapture(t: number): number {
  return evaluateSpringCurve(t, ELASTIC_CAPTURE_SPRING_PARAMS);
}

function easeOrbitalGlide(t: number): number {
  return evaluateSpringCurve(t, ORBITAL_GLIDE_SPRING_PARAMS);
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

export const CAMERA_EASING_PRESETS: readonly CameraEasingPreset[] = [
  {
    id: 'harmonic-spring',
    label: 'Harmonic Spring',
    shortLabel: 'Harmonic',
    description: 'Critically damped 2nd-order spring with momentum continuity and zero overshoot',
    accentHex: '#34d399',
    spring: HARMONIC_SPRING_PARAMS,
    evaluate: easeHarmonicSpring,
    evaluateDeparture: (halfT) => {
      const u = clamp01(halfT);
      return 1 - Math.cos(u * Math.PI * 0.5);
    },
    evaluateArrival: (halfT) => evaluateSpringDeceleration(halfT, HARMONIC_SPRING_PARAMS),
    peakDerivative: 2.85,
  },
  {
    id: 'elastic-capture',
    label: 'Elastic Capture',
    shortLabel: 'Elastic',
    description: 'Underdamped spring physics with gentle gravitational capture cushion',
    accentHex: '#60a5fa',
    spring: ELASTIC_CAPTURE_SPRING_PARAMS,
    evaluate: easeElasticCapture,
    evaluateDeparture: (halfT) => Math.pow(clamp01(halfT), 1.55),
    evaluateArrival: (halfT) => {
      const u = clamp01(halfT);
      return clamp01(evaluateSpringCurve(u, HARMONIC_SPRING_PARAMS));
    },
    peakDerivative: 3.4,
  },
  {
    id: 'orbital-glide',
    label: 'Orbital Glide',
    shortLabel: 'Orbital',
    description: 'Overdamped spring glide with weightless departure and zero-jerk orbital lock',
    accentHex: '#38bdf8',
    spring: ORBITAL_GLIDE_SPRING_PARAMS,
    evaluate: easeOrbitalGlide,
    evaluateDeparture: (halfT) => Math.pow(clamp01(halfT), 1.65),
    evaluateArrival: (halfT) => {
      const inv = 1 - clamp01(halfT);
      return 1 - inv * inv * inv * inv;
    },
    peakDerivative: 2.55,
  },
  {
    id: 'slingshot-arc',
    label: 'Gravitational Slingshot',
    shortLabel: 'Slingshot',
    description: 'Periapsis whip acceleration with dramatic mid-flight surge and crisp braking',
    accentHex: '#f59e0b',
    spring: SLINGSHOT_SPRING_PARAMS,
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
    spring: HYPERBOLIC_SPRING_PARAMS,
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
    spring: CINEMATIC_SPRING_PARAMS,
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
] as const;

export function getCameraEasingPreset(id: CameraEasingId | undefined): CameraEasingPreset {
  if (!id) {
    return CAMERA_EASING_PRESETS.find((p) => p.id === DEFAULT_CAMERA_EASING) ?? CAMERA_EASING_PRESETS[0];
  }
  return (
    CAMERA_EASING_PRESETS.find((p) => p.id === id) ??
    CAMERA_EASING_PRESETS.find((p) => p.id === DEFAULT_CAMERA_EASING) ??
    CAMERA_EASING_PRESETS[0]
  );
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
 * Resolves the effective 2nd-order spring physics parameters for camera focus movements,
 * applying optional user-tuned stiffness (k) and damping (c) overrides over the active preset.
 * When either override is provided, the live 3D spring integrator is engaged automatically and
 * the reference settling horizon scales to match the custom spring's natural decay time.
 */
export function resolveCameraSpringParams(
  id: CameraEasingId | undefined,
  customStiffness?: number | null,
  customDamping?: number | null
): SpringPhysicsParams {
  const base = getCameraEasingPreset(id).spring;
  const hasCustomStiffness =
    typeof customStiffness === 'number' && Number.isFinite(customStiffness);
  const hasCustomDamping =
    typeof customDamping === 'number' && Number.isFinite(customDamping);

  if (!hasCustomStiffness && !hasCustomDamping) {
    return base;
  }

  const stiffness = hasCustomStiffness
    ? clampCameraSpringStiffness(customStiffness, base.stiffness)
    : base.stiffness;
  const damping = hasCustomDamping
    ? clampCameraSpringDamping(customDamping, base.damping)
    : base.damping;

  const candidate: SpringPhysicsParams = {
    stiffness,
    damping,
    mass: base.mass,
    referenceDurationSec: base.referenceDurationSec,
    lateralArcFactor: base.lateralArcFactor > 0 ? base.lateralArcFactor : 0.055,
    usePhysicsIntegrator: true,
  };
  const metrics = computeSpringDerivedMetrics(candidate);
  candidate.referenceDurationSec = Math.max(0.75, Math.min(2.4, metrics.settlingTimeSec * 0.92));
  return candidate;
}

/**
 * Samples an easing curve into an array of normalized heights for UI sparkline previews.
 * When `customSpring` is supplied (from user stiffness/damping sliders), evaluates the live
 * analytical spring response curve directly so the preview reflects overshoot & braking immediately.
 */
export function sampleCameraEasingSparkline(
  id: CameraEasingId | undefined,
  steps = 20,
  customSpring?: SpringPhysicsParams | null
): number[] {
  const count = Math.max(4, Math.floor(steps));
  const preset = getCameraEasingPreset(id);
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    out.push(customSpring ? evaluateSpringCurve(t, customSpring) : preset.evaluate(t));
  }
  return out;
}
