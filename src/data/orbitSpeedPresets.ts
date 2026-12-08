/**
 * Curated and system-adaptive Orbit Speed Presets for Celestial-Orrery.
 * Covers real-time 1x motion, eclipse slow-motion, planetary daily/weekly/monthly
 * cadences, multi-year outer-system inspection, and body-synchronized orbital loops.
 */

import { StarSystemData } from './systems';

export type OrbitSpeedPresetGroup = 'precision' | 'planetary' | 'deep-time' | 'synced';

export interface OrbitSpeedPreset {
  id: string;
  label: string;
  shortLabel: string;
  /** Magnitude in simulation days per real-world second */
  daysPerSec: number;
  /** Compact human-readable cadence caption */
  cadenceLabel: string;
  /** Short astronomy use-case description */
  description: string;
  group: OrbitSpeedPresetGroup;
  /** Whether shown directly in the compact inline dock strip */
  inlineQuick?: boolean;
}

/** Real-time 1 second per second in days/sec (1 / 86400) */
export const REAL_TIME_DAYS_PER_SEC = 1 / 86400;

export const ORBIT_SPEED_PRESETS: readonly OrbitSpeedPreset[] = [
  {
    id: 'realtime',
    label: 'Real-Time (1×)',
    shortLabel: 'Real',
    daysPerSec: REAL_TIME_DAYS_PER_SEC,
    cadenceLabel: '1 sec / s',
    description: 'True physical clock rate — observe live planetary rotation & eclipses',
    group: 'precision',
    inlineQuick: true,
  },
  {
    id: 'eclipse-slow',
    label: 'Eclipse Slow-Mo',
    shortLabel: '0.05d',
    daysPerSec: 0.05,
    cadenceLabel: '1.2 hr / s',
    description: 'Smooth umbra transit & lunar eclipse inspection',
    group: 'precision',
    inlineQuick: true,
  },
  {
    id: 'six-hours',
    label: '6 Hours / sec',
    shortLabel: '6h/s',
    daysPerSec: 0.25,
    cadenceLabel: '6 hr / s',
    description: 'Ideal for fast moons, Galilean transits & close exoplanets',
    group: 'precision',
  },
  {
    id: 'daily',
    label: '1 Day / sec',
    shortLabel: '1d/s',
    daysPerSec: 1,
    cadenceLabel: '1 day / s',
    description: 'Balanced cadence for inner rocky planets & synodic rhythms',
    group: 'planetary',
    inlineQuick: true,
  },
  {
    id: 'weekly',
    label: '1 Week / sec',
    shortLabel: '1w/s',
    daysPerSec: 7,
    cadenceLabel: '7 days / s',
    description: 'Crisp inner Solar System motion & Mars oppositions',
    group: 'planetary',
    inlineQuick: true,
  },
  {
    id: 'monthly',
    label: '1 Month / sec',
    shortLabel: '1mo/s',
    daysPerSec: 30.4375,
    cadenceLabel: '30.4 d / s',
    description: 'Watch Earth complete an orbit every 12 seconds',
    group: 'planetary',
    inlineQuick: true,
  },
  {
    id: 'quarterly',
    label: '1 Quarter / sec',
    shortLabel: '3mo/s',
    daysPerSec: 91.3125,
    cadenceLabel: '91.3 d / s',
    description: 'Survey Jupiter & Asteroid Belt orbital patterns',
    group: 'deep-time',
  },
  {
    id: 'yearly',
    label: '1 Year / sec',
    shortLabel: '1yr/s',
    daysPerSec: 365.25,
    cadenceLabel: '1 yr / s',
    description: 'Follow Saturn, Uranus & outer giant resonances',
    group: 'deep-time',
    inlineQuick: true,
  },
  {
    id: 'hyper-two-yr',
    label: '2 Years / sec',
    shortLabel: '2yr/s',
    daysPerSec: 730,
    cadenceLabel: '2 yr / s',
    description: 'Maximum orbital sweep for Neptune, Pluto & Kuiper trajectories',
    group: 'deep-time',
  },
];

export const INLINE_ORBIT_SPEED_PRESETS: readonly OrbitSpeedPreset[] =
  ORBIT_SPEED_PRESETS.filter((preset) => preset.inlineQuick);

/**
 * Builds system-adaptive orbital speed presets synchronized to the active system's
 * focused planet (or habitable/inner reference planet) and outermost planet so a full
 * revolution completes cleanly in ~12s or ~20s.
 */
export function buildSystemOrbitSpeedPresets(
  system: StarSystemData,
  focusedBodyId: string | null
): OrbitSpeedPreset[] {
  if (system.planets.length === 0) return [];

  const focusedPlanet = focusedBodyId
    ? system.planets.find((p) => p.id === focusedBodyId) ?? null
    : null;
  const referencePlanet =
    focusedPlanet ??
    system.planets.find((p) => p.inHabitableZone) ??
    system.planets[Math.min(1, system.planets.length - 1)];

  const outerPlanet = system.planets[system.planets.length - 1];
  const results: OrbitSpeedPreset[] = [];

  if (referencePlanet && referencePlanet.orbitalPeriodDays > 0) {
    const rawSpeed = referencePlanet.orbitalPeriodDays / 12;
    const clamped = Math.max(REAL_TIME_DAYS_PER_SEC, Math.min(730, rawSpeed));
    results.push({
      id: `sync-focus-${referencePlanet.id}`,
      label: `${referencePlanet.name} Orbit Sync`,
      shortLabel: 'Orbit×12s',
      daysPerSec: clamped,
      cadenceLabel: `1 orbit / ${(referencePlanet.orbitalPeriodDays / clamped).toFixed(1)}s`,
      description: `Matches ${referencePlanet.name}'s ${referencePlanet.orbitalPeriodDays.toFixed(
        referencePlanet.orbitalPeriodDays < 10 ? 2 : 1
      )}d period`,
      group: 'synced',
    });
  }

  if (
    outerPlanet &&
    outerPlanet.id !== referencePlanet?.id &&
    outerPlanet.orbitalPeriodDays > 0
  ) {
    const rawSpeed = outerPlanet.orbitalPeriodDays / 20;
    const clamped = Math.max(REAL_TIME_DAYS_PER_SEC, Math.min(730, rawSpeed));
    results.push({
      id: `sync-outer-${outerPlanet.id}`,
      label: `${outerPlanet.name} Outer Sweep`,
      shortLabel: 'Outer×20s',
      daysPerSec: clamped,
      cadenceLabel: `1 orbit / ${(outerPlanet.orbitalPeriodDays / clamped).toFixed(1)}s`,
      description: `Full system sweep tuned to outermost world ${outerPlanet.name}`,
      group: 'synced',
    });
  }

  return results;
}

/**
 * Finds the matching preset for a given absolute time scale (days/sec) within
 * a relative tolerance, or returns null when using a custom slider value.
 */
export function findMatchingOrbitSpeedPreset(
  absDaysPerSec: number,
  presets: readonly OrbitSpeedPreset[] = ORBIT_SPEED_PRESETS
): OrbitSpeedPreset | null {
  if (!Number.isFinite(absDaysPerSec) || absDaysPerSec <= 0) return null;
  for (const preset of presets) {
    const relErr = Math.abs(absDaysPerSec - preset.daysPerSec) / Math.max(preset.daysPerSec, 1e-9);
    if (relErr < 0.08) {
      return preset;
    }
  }
  return null;
}
