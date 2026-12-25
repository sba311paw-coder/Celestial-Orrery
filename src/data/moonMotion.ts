export type MoonDisplayMode = 'normal' | 'smooth';

export const MOON_SMOOTH_THRESHOLD_DEG_PER_FRAME = 30;

/**
 * Picks `'smooth'` when a moon would jump more than 30 degrees in one frame,
 * so fast-moving moons render as a soft orbit band instead of stuttering dots.
 */
export function moonDisplayMode(
  periodDays: number,
  daysPerSec: number,
  frameSeconds: number
): MoonDisplayMode {
  if (
    !Number.isFinite(periodDays) ||
    !Number.isFinite(daysPerSec) ||
    !Number.isFinite(frameSeconds) ||
    periodDays === 0 ||
    daysPerSec === 0 ||
    frameSeconds <= 0
  ) {
    return 'normal';
  }
  const degreesPerFrame =
    ((Math.abs(daysPerSec) * frameSeconds) / Math.abs(periodDays)) * 360;
  return degreesPerFrame > MOON_SMOOTH_THRESHOLD_DEG_PER_FRAME ? 'smooth' : 'normal';
}

/** Scales the smooth orbit band brightness by moon visual size. */
export function computeMoonBandOpacity(radiusScene: number, reducedMotion = false): number {
  const safeRadius = Number.isFinite(radiusScene) ? Math.max(0, radiusScene) : 0;
  const base = Math.min(0.68, Math.max(0.18, 0.22 + safeRadius * 1.15));
  return reducedMotion ? base * 0.78 : base;
}
