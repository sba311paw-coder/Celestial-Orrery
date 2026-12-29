import { findMatchingOrbitSpeedPreset, ORBIT_SPEED_PRESETS, OrbitSpeedPreset } from './orbitSpeedPresets';
import { formatShortSpeedReadout, formatSpeedForReadout } from './timeMenu';
import { speedToSlider } from './timeScaleEasing';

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

/** Picking a speed starts a paused clock. Reversing direction leaves it as it was. */
export function speedChoiceStartsClock(nextSpeed: number, currentSpeed: number): boolean {
  return nextSpeed !== -currentSpeed;
}
