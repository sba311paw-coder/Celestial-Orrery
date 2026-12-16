import {
  computeSpringDerivedMetrics,
  SpringDerivedMetrics,
  SpringPhysicsParams,
  stepScalarSpringExact,
} from './cameraEasing';

/**
 * Spring physics parameters for expanding the BottomControlDock:
 * slightly underdamped (zeta ~ 0.70, ~4.7% gentle overshoot) for a responsive, buoyant lift.
 */
export const DOCK_EXPAND_SPRING: SpringPhysicsParams = {
  stiffness: 360,
  damping: 26.5,
  mass: 1,
  referenceDurationSec: 0.36,
  lateralArcFactor: 0,
  usePhysicsIntegrator: true,
};

/**
 * Spring physics parameters for collapsing the BottomControlDock:
 * near-critically damped (zeta ~ 0.93) for a fast, crisp tuck without bouncing back up.
 */
export const DOCK_COLLAPSE_SPRING: SpringPhysicsParams = {
  stiffness: 440,
  damping: 39,
  mass: 1,
  referenceDurationSec: 0.24,
  lateralArcFactor: 0,
  usePhysicsIntegrator: true,
};

export const DOCK_SPRING_POSITION_EPSILON = 0.0008;
export const DOCK_SPRING_VELOCITY_EPSILON = 0.004;
export const DOCK_SPRING_MAX_DT_SEC = 0.05;

export interface DockSpringState {
  /** Normalized openness where 0 = collapsed and 1 = expanded (may slightly overshoot > 1). */
  position: number;
  /** Instantaneous openness velocity in units per second. */
  velocity: number;
  /** Target openness (0 or 1). */
  target: 0 | 1;
  /** True once position and velocity have settled within epsilon of target. */
  settled: boolean;
}

export interface DockVisualTransform {
  /** Vertical translation in px (0 when expanded, +collapsedOffsetPx when collapsed, slightly <0 on overshoot). */
  translateYPx: number;
  /** Subtle scale depth factor applied to the main dock panel container. */
  panelScale: number;
  /** Smooth opacity factor applied to the main dock panel container. */
  panelOpacity: number;
  /** Toggle chevron rotation in degrees (0 = pointing up when collapsed, 180 = pointing down when expanded). */
  chevronDeg: number;
  /** True while transitioning or collapsed so bottom clip-path prevents overlapping the event ticker. */
  clipActive: boolean;
  /** True when fully hidden at rest (openness <= 0.005). */
  panelHidden: boolean;
}

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return v < min ? min : v > max ? max : v;
}

export function createDockSpringState(collapsed: boolean): DockSpringState {
  const initial: 0 | 1 = collapsed ? 0 : 1;
  return {
    position: initial,
    velocity: 0,
    target: initial,
    settled: true,
  };
}

export function getDockSpringMetrics(mode: 'expand' | 'collapse'): SpringDerivedMetrics {
  return computeSpringDerivedMetrics(
    mode === 'expand' ? DOCK_EXPAND_SPRING : DOCK_COLLAPSE_SPRING
  );
}

/**
 * Advances the BottomControlDock second-order damped harmonic oscillator by `dtSec`.
 * Preserves momentum cleanly if `target` flips mid-flight, and snaps immediately
 * when `reducedMotion` is enabled.
 */
export function stepDockSpring(
  current: DockSpringState,
  collapsed: boolean,
  dtSec: number,
  reducedMotion: boolean
): DockSpringState {
  const target: 0 | 1 = collapsed ? 0 : 1;

  if (reducedMotion) {
    return {
      position: target,
      velocity: 0,
      target,
      settled: true,
    };
  }

  const dt = clamp(dtSec, 0, DOCK_SPRING_MAX_DT_SEC);
  if (dt === 0) {
    const isSettled =
      current.target === target &&
      Math.abs(current.position - target) <= DOCK_SPRING_POSITION_EPSILON &&
      Math.abs(current.velocity) <= DOCK_SPRING_VELOCITY_EPSILON;
    return isSettled && current.settled
      ? current
      : {
          position: current.position,
          velocity: current.velocity,
          target,
          settled: isSettled,
        };
  }

  const params = target === 1 ? DOCK_EXPAND_SPRING : DOCK_COLLAPSE_SPRING;
  const next = stepScalarSpringExact(
    current.position,
    current.velocity,
    target,
    dt,
    params
  );

  // Prevent dipping noticeably below the resting collapsed floor when closing
  const clampedPos = target === 0 ? Math.max(-0.005, next.position) : next.position;

  const isSettled =
    Math.abs(clampedPos - target) <= DOCK_SPRING_POSITION_EPSILON &&
    Math.abs(next.velocity) <= DOCK_SPRING_VELOCITY_EPSILON;

  if (isSettled) {
    return {
      position: target,
      velocity: 0,
      target,
      settled: true,
    };
  }

  return {
    position: clampedPos,
    velocity: next.velocity,
    target,
    settled: false,
  };
}

/**
 * Maps continuous spring openness (0..1+) and measured panel offset into
 * compositor-friendly transform, scale, opacity, chevron rotation, and clipping flags.
 */
export function computeDockVisualTransform(
  openness: number,
  collapsedOffsetPx: number,
  settled: boolean
): DockVisualTransform {
  const safeOffset = Math.max(0, Number.isFinite(collapsedOffsetPx) ? collapsedOffsetPx : 0);
  const safeOpenness = Number.isFinite(openness) ? openness : 0;
  const clamped01 = clamp(safeOpenness, 0, 1);

  const translateYPx = (1 - safeOpenness) * safeOffset;
  const panelScale = 0.968 + 0.032 * clamp(safeOpenness, 0, 1.03);
  const panelOpacity = clamp((safeOpenness - 0.04) / 0.72, 0, 1);
  const chevronDeg = clamped01 * 180;
  const clipActive = !settled || Math.abs(safeOpenness - 1) > 0.001;
  const panelHidden = settled && safeOpenness <= 0.005;

  return {
    translateYPx,
    panelScale,
    panelOpacity,
    chevronDeg,
    clipActive,
    panelHidden,
  };
}
