export type OverlayPresencePhase = 'unmounted' | 'entering' | 'entered' | 'exiting';

export type OverlaySlideDirection = 'right' | 'left' | 'top' | 'bottom' | 'none';

export interface OverlayTimingConfig {
  enterDurationMs: number;
  exitDurationMs: number;
}

export const DEFAULT_OVERLAY_TIMING: OverlayTimingConfig = {
  enterDurationMs: 240,
  exitDurationMs: 190,
};

/**
 * Pure transition state resolver for overlay entrance/exit lifecycles.
 * Ensures smooth reversible transitions (including mid-exit re-entry)
 * and instant zero-motion settlement when `reducedMotion` is enabled.
 */
export function resolveNextPresencePhase(
  current: OverlayPresencePhase,
  show: boolean,
  reducedMotion: boolean
): OverlayPresencePhase {
  if (reducedMotion) {
    return show ? 'entered' : 'unmounted';
  }

  if (show) {
    if (current === 'unmounted') return 'entering';
    if (current === 'exiting') return 'entered';
    return current;
  }

  if (current === 'entering' || current === 'entered') {
    return 'exiting';
  }

  return current;
}

/**
 * Returns the CSS class string corresponding to an overlay presence phase,
 * slide direction, and optional vertical stack collapse on exit.
 */
export function getOverlayPresenceClasses(
  phase: OverlayPresencePhase,
  direction: OverlaySlideDirection,
  collapseOnExit = false
): {
  outerClassName: string;
  innerClassName: string;
} {
  const dirClass = `hud-presence-dir-${direction}`;
  const stateClass =
    phase === 'entered'
      ? 'hud-presence-entered'
      : phase === 'exiting'
        ? 'hud-presence-exiting'
        : 'hud-presence-entering';

  const outerClassName = collapseOnExit
    ? `hud-presence-grid ${phase === 'exiting' ? 'hud-presence-grid-collapsed' : 'hud-presence-grid-open'}`
    : '';

  const innerClassName = `hud-presence-panel ${dirClass} ${stateClass} ${
    collapseOnExit && phase === 'exiting' ? 'overflow-hidden' : ''
  }`.trim();

  return { outerClassName, innerClassName };
}

/**
 * Detects whether the user's system requests reduced motion safely in both
 * browser and SSR/test environments.
 */
export function prefersReducedMotionMedia(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
