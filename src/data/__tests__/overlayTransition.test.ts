import { describe, expect, it } from 'vitest';
import {
  DEFAULT_OVERLAY_TIMING,
  getOverlayPresenceClasses,
  resolveNextPresencePhase,
} from '../overlayTransition';

describe('HUD overlay entrance & exit transition state machine', () => {
  it('transitions smoothly through unmounted -> entering -> entered -> exiting lifecycle', () => {
    expect(resolveNextPresencePhase('unmounted', true, false)).toBe('entering');
    expect(resolveNextPresencePhase('entering', true, false)).toBe('entering');
    expect(resolveNextPresencePhase('entered', true, false)).toBe('entered');
    expect(resolveNextPresencePhase('entered', false, false)).toBe('exiting');
    expect(resolveNextPresencePhase('entering', false, false)).toBe('exiting');
    expect(resolveNextPresencePhase('unmounted', false, false)).toBe('unmounted');
  });

  it('reverses smoothly back to entered if reopened mid-exit without flicker', () => {
    expect(resolveNextPresencePhase('exiting', true, false)).toBe('entered');
    expect(resolveNextPresencePhase('exiting', false, false)).toBe('exiting');
  });

  it('settles immediately when reduced motion is enabled', () => {
    expect(resolveNextPresencePhase('unmounted', true, true)).toBe('entered');
    expect(resolveNextPresencePhase('entering', true, true)).toBe('entered');
    expect(resolveNextPresencePhase('entered', false, true)).toBe('unmounted');
    expect(resolveNextPresencePhase('exiting', false, true)).toBe('unmounted');
  });

  it('maps phases and directions to compositor-only classes with optional stack exit collapse', () => {
    const rightEnter = getOverlayPresenceClasses('entering', 'right', true);
    expect(rightEnter.outerClassName).toContain('hud-presence-grid-open');
    expect(rightEnter.innerClassName).toContain('hud-presence-dir-right');
    expect(rightEnter.innerClassName).toContain('hud-presence-entering');

    const rightExit = getOverlayPresenceClasses('exiting', 'right', true);
    expect(rightExit.outerClassName).toContain('hud-presence-grid-collapsed');
    expect(rightExit.innerClassName).toContain('hud-presence-exiting');
    expect(rightExit.innerClassName).toContain('overflow-hidden');

    const leftEntered = getOverlayPresenceClasses('entered', 'left', false);
    expect(leftEntered.outerClassName).toBe('');
    expect(leftEntered.innerClassName).toContain('hud-presence-dir-left');
    expect(leftEntered.innerClassName).toContain('hud-presence-entered');

    expect(DEFAULT_OVERLAY_TIMING.enterDurationMs).toBeGreaterThan(0);
    expect(DEFAULT_OVERLAY_TIMING.exitDurationMs).toBeGreaterThan(0);
    expect(DEFAULT_OVERLAY_TIMING.exitDurationMs).toBeLessThanOrEqual(
      DEFAULT_OVERLAY_TIMING.enterDurationMs
    );
  });
});
