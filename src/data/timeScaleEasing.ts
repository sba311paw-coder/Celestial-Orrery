/**
 * Perceptual Time-Scale Easing Engine
 *
 * Smoothly transitions simulation playback speed across 4+ orders of magnitude
 * (0.05 d/s to 730 d/s, forward & reverse, plus pause/resume coasting) using a
 * critically-damped second-order spring in signed inverse-hyperbolic-sine
 * (`asinh`) space.
 *
 * Why `asinh(v / S0)` instead of linear damping?
 * - At large speeds (|v| >> S0), `asinh` behaves logarithmically, matching the
 *   slider's logarithmic scale so accelerating from 0.2 d/s to 365 d/s glides
 *   smoothly across decades without an abrupt frame-1 lurch.
 * - Near zero (|v| <= S0), `asinh` is C-infinity smooth and linear, allowing
 *   forward <-> reverse transitions and pause/resume braking to pass through
 *   0 d/s gracefully with zero discontinuity or overshoot.
 */

export const TIME_SCALE_MIN_ABS = 0.05;
export const TIME_SCALE_MAX_ABS = 730;

/** Knee scale (days/sec) where perceptual speed transitions from linear to logarithmic */
export const TIME_SCALE_LOG_KNEE = 0.25;

/** Default critically-damped smooth time (seconds) for slider & preset speed adjustments */
export const DEFAULT_TIME_SCALE_SMOOTH_TIME_SEC = 0.22;

/** Slightly brisker smooth time (seconds) for gentle coast-to-stop when pausing */
export const PAUSE_COAST_SMOOTH_TIME_SEC = 0.13;

/** Gentle ~1-second perceptual ease smooth time (seconds) when restoring speed after spacecraft slowdown */
export const SPACECRAFT_RESTORE_SMOOTH_TIME_SEC = 0.45;

export interface TimeScaleEaserState {
  /** Current eased simulation speed (days/sec, signed) */
  currentSpeed: number;
  /** Current perceptual coordinate u = asinh(currentSpeed / S0) */
  currentU: number;
  /** Perceptual velocity du/dt (units/sec) for C1 critically-damped spring */
  velocityU: number;
  /** Most recent target speed (days/sec, signed) */
  targetSpeed: number;
  /** True when eased speed has converged to targetSpeed */
  isSettled: boolean;
}

export interface StepTimeScaleOptions {
  /** Critically-damped smooth time constant in seconds (default 0.22s) */
  smoothTimeSec?: number;
  /** Respect prefers-reduced-motion by snapping directly to targetSpeed */
  reducedMotion?: boolean;
}

/**
 * Maps signed simulation speed (days/sec) to perceptual `asinh` space.
 */
export function timeScaleToPerceptual(daysPerSec: number): number {
  if (!Number.isFinite(daysPerSec) || daysPerSec === 0) return 0;
  return Math.asinh(daysPerSec / TIME_SCALE_LOG_KNEE);
}

/**
 * Inverse map from perceptual `asinh` coordinate back to signed days/sec.
 */
export function perceptualToTimeScale(u: number): number {
  if (!Number.isFinite(u) || u === 0) return 0;
  return TIME_SCALE_LOG_KNEE * Math.sinh(u);
}

/**
 * Allocates a reusable time-scale easer state (created once outside the render loop).
 */
export function createTimeScaleEaserState(initialSpeed: number): TimeScaleEaserState {
  const safe = Number.isFinite(initialSpeed) ? initialSpeed : 0;
  return {
    currentSpeed: safe,
    currentU: timeScaleToPerceptual(safe),
    velocityU: 0,
    targetSpeed: safe,
    isSettled: true,
  };
}

/**
 * Immediately snaps the easer state to a specific speed with zero residual velocity.
 */
export function snapTimeScaleEaser(state: TimeScaleEaserState, speed: number): void {
  const safe = Number.isFinite(speed) ? speed : 0;
  state.currentSpeed = safe;
  state.currentU = timeScaleToPerceptual(safe);
  state.velocityU = 0;
  state.targetSpeed = safe;
  state.isSettled = true;
}

/**
 * Advances the critically-damped time-scale spring in-place (zero allocations).
 *
 * Uses the exact analytical critically-damped harmonic oscillator step
 * (omega = 2 / smoothTimeSec) in perceptual `asinh` coordinates, guaranteeing
 * C1 acceleration continuity, zero overshoot, and frame-rate independence.
 */
export function stepTimeScaleEaser(
  state: TimeScaleEaserState,
  targetSpeed: number,
  dtSec: number,
  options?: StepTimeScaleOptions
): number {
  const safeTarget = Number.isFinite(targetSpeed) ? targetSpeed : 0;
  state.targetSpeed = safeTarget;

  if (options?.reducedMotion || !Number.isFinite(dtSec) || dtSec <= 0) {
    if (options?.reducedMotion) {
      snapTimeScaleEaser(state, safeTarget);
    }
    return state.currentSpeed;
  }

  const targetU = timeScaleToPerceptual(safeTarget);
  const diffU = state.currentU - targetU;

  // Convergence check: snap cleanly to exact target value when visually indistinguishable
  if (Math.abs(diffU) < 1e-4 && Math.abs(state.velocityU) < 1e-3) {
    state.currentU = targetU;
    state.velocityU = 0;
    state.currentSpeed = safeTarget;
    state.isSettled = true;
    return state.currentSpeed;
  }

  // Clamp dt to keep integration well-behaved across background tab stalls
  const dt = Math.min(dtSec, 0.1);
  const smoothTime = Math.max(0.02, options?.smoothTimeSec ?? DEFAULT_TIME_SCALE_SMOOTH_TIME_SEC);
  const omega = 2.0 / smoothTime;
  const x = omega * dt;
  const expFactor = Math.exp(-x);

  // Exact analytical solution for x'' + 2*omega*x' + omega^2*(x - target) = 0
  const temp = (state.velocityU + omega * diffU) * dt;
  const nextVel = (state.velocityU - omega * temp) * expFactor;
  let nextU = targetU + (diffU + temp) * expFactor;

  // Guard against floating-point overshoot past targetU
  if ((targetU - state.currentU > 0) === (nextU > targetU)) {
    nextU = targetU;
    state.velocityU = 0;
    state.currentU = targetU;
    state.currentSpeed = safeTarget;
    state.isSettled = true;
    return state.currentSpeed;
  }

  state.currentU = nextU;
  state.velocityU = nextVel;
  state.currentSpeed = perceptualToTimeScale(nextU);

  if (Math.abs(nextU - targetU) < 1e-4 && Math.abs(nextVel) < 1e-3) {
    state.currentU = targetU;
    state.velocityU = 0;
    state.currentSpeed = safeTarget;
    state.isSettled = true;
  } else {
    state.isSettled = false;
  }

  return state.currentSpeed;
}

/**
 * Logarithmic slider mapping: [0.05 .. 730] days/sec <-> slider [0..100]
 */
export function speedToSlider(speed: number): number {
  const abs = Math.max(TIME_SCALE_MIN_ABS, Math.min(TIME_SCALE_MAX_ABS, Math.abs(speed)));
  return (
    ((Math.log10(abs) - Math.log10(TIME_SCALE_MIN_ABS)) /
      (Math.log10(TIME_SCALE_MAX_ABS) - Math.log10(TIME_SCALE_MIN_ABS))) *
    100
  );
}

export function sliderToSpeed(sliderVal: number): number {
  const t = Math.max(0, Math.min(100, sliderVal)) / 100;
  const minLog = Math.log10(TIME_SCALE_MIN_ABS);
  const maxLog = Math.log10(TIME_SCALE_MAX_ABS);
  return Math.pow(10, minLog + t * (maxLog - minLog));
}

export function formatTimeScale(daysPerSec: number): string {
  const sign = daysPerSec < 0 ? '-' : '';
  const abs = Math.abs(daysPerSec);
  if (abs === 0) return '0.00 d/s';
  if (abs <= 0.0002) return `${sign}Real 1×`;
  if (abs < 0.01) {
    const minsPerSec = abs * 1440;
    return `${sign}${minsPerSec.toFixed(1)} min/s`;
  }
  if (abs < 1) return `${sign}${abs.toFixed(2)} d/s`;
  if (abs < 10) return `${sign}${abs.toFixed(1)} d/s`;
  if (abs >= 360 && abs <= 370) return `${sign}1.0 yr/s`;
  if (abs > 370) return `${sign}${(abs / 365.25).toFixed(1)} yr/s`;
  return `${sign}${Math.round(abs)} d/s`;
}
