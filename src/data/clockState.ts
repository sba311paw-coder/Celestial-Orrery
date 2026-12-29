import type { NasaSpacecraftId } from './nasa3dResources';
import {
  computeSpacecraftFocusTimeScale,
  evaluateSpacecraftFollowState,
  resolveRestoreSpacecraftSpeed,
  type SpacecraftSpeedOverride,
} from '../three/spacecraftPicking';
import { findMatchingOrbitSpeedPreset, ORBIT_SPEED_PRESETS, OrbitSpeedPreset } from './orbitSpeedPresets';
import { formatShortSpeedReadout, formatSpeedForReadout } from './timeMenu';
import { speedToSlider } from './timeScaleEasing';

/** The speed the app and website open with, on every screen size, in days per second. */
export const OPENING_DAYS_PER_SEC = 1;

export interface ClockInput {
  isPlaying: boolean;
  /** Chosen speed in days per second; negative runs backwards. */
  speed: number;
  /** Slower speed the clock really runs at during an eclipse, on a phone. */
  eclipseSpeed?: number | null;
  presets?: readonly OrbitSpeedPreset[];
}

/**
 * Everything the screen says about the clock: the bottom bar, the Speed label, the slider and
 * the highlighted preset all read this, so they cannot disagree.
 */
export function readClock({ isPlaying, speed, eclipseSpeed = null, presets = ORBIT_SPEED_PRESETS }: ClockInput) {
  const shownSpeed = isPlaying && eclipseSpeed !== null ? eclipseSpeed : speed;
  const label = formatSpeedForReadout(shownSpeed, isPlaying);
  const presetId = isPlaying ? findMatchingOrbitSpeedPreset(Math.abs(shownSpeed), presets)?.id ?? null : null;
  return {
    shownSpeed,
    label,
    shortLabel: formatShortSpeedReadout(label),
    presetId,
    isRealtime: presetId === 'realtime',
    sliderValue: isPlaying ? speedToSlider(Math.abs(shownSpeed)) : 0,
  };
}

/**
 * Restore speed: the speed from before following, plus the craft the user has released, so the
 * app does not slow time for it again straight away. Null when nothing was slowed.
 */
export function restoreFollowSpeed(override: SpacecraftSpeedOverride | null) {
  const speed = resolveRestoreSpacecraftSpeed(override);
  if (!override || speed === null) return null;
  return { speed, releasedCraftId: override.craftId };
}

/**
 * Re-check after a speed, play or selection change: the slowdown to apply for the followed
 * craft, or null to leave the clock alone.
 */
export function followSlowdownOnTick(params: {
  craftId: NasaSpacecraftId;
  speed: number;
  isPlaying: boolean;
  override: SpacecraftSpeedOverride | null;
  releasedCraftId: NasaSpacecraftId | null;
}): SpacecraftSpeedOverride | null {
  const { craftId, speed, isPlaying, override, releasedCraftId } = params;
  if (!isPlaying || craftId === releasedCraftId) return null;
  const followEval = evaluateSpacecraftFollowState({
    craftId,
    timeScaleDaysPerSec: speed,
    isPlaying: true,
  });
  if (!followEval?.tooFastToFollow) return null;
  const plan = computeSpacecraftFocusTimeScale(craftId, speed);
  if (!plan.shouldSlow) return null;
  return {
    craftId,
    craftName: plan.craftName,
    orbitPeriodLabel: plan.orbitPeriodLabel,
    previousTimeScaleDaysPerSec: override?.previousTimeScaleDaysPerSec ?? speed,
    slowedTimeScaleDaysPerSec: plan.targetTimeScaleDaysPerSec,
  };
}

/** Picking a speed starts a paused clock. Reversing direction leaves it as it was. */
export function speedChoiceStartsClock(nextSpeed: number, currentSpeed: number): boolean {
  return nextSpeed !== -currentSpeed;
}
