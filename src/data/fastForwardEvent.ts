/**
 * Fast Forward Event Planner & Smooth Time-Warp Kinematics for Celestial-Orrery.
 * Finds the next upcoming orbital event by category (Transits/Eclipses, Conjunctions,
 * Oppositions, Periapsis, or Any) and computes smooth ease-in-out time-warp steps so
 * planets visibly accelerate along their orbits and land accurately at mid-event.
 */

import { OrbitalEvent } from './orbitalEvents';

export type FastForwardEventCategory =
  | 'any'
  | 'transit-eclipse'
  | 'conjunction'
  | 'opposition'
  | 'periapsis';

export type FastForwardWarpSpeedId = 'cinematic' | 'rapid' | 'hyper';

export interface FastForwardWarpPreset {
  id: FastForwardWarpSpeedId;
  label: string;
  shortLabel: string;
  /** Target real-time wall-clock duration to traverse the time span (seconds) */
  targetDurationSec: number;
}

export const FAST_FORWARD_WARP_PRESETS: FastForwardWarpPreset[] = [
  { id: 'cinematic', label: '1× Cinematic', shortLabel: '1×', targetDurationSec: 4.5 },
  { id: 'rapid', label: '2× Rapid', shortLabel: '2×', targetDurationSec: 2.6 },
  { id: 'hyper', label: '4× Hyper', shortLabel: '4×', targetDurationSec: 1.4 },
];

export const FAST_FORWARD_CATEGORIES: Array<{
  id: FastForwardEventCategory;
  label: string;
  shortLabel: string;
}> = [
  { id: 'any', label: 'Any Event', shortLabel: 'Any' },
  { id: 'transit-eclipse', label: 'Transits & Eclipses', shortLabel: 'Transits' },
  { id: 'conjunction', label: 'Conjunctions', shortLabel: 'Conjunction' },
  { id: 'opposition', label: 'Oppositions', shortLabel: 'Opposition' },
  { id: 'periapsis', label: 'Periapsis', shortLabel: 'Periapsis' },
];

export interface ActiveFastForwardState {
  event: OrbitalEvent;
  startSimDays: number;
  targetSimDays: number;
  totalDeltaDays: number;
  warpPresetId: FastForwardWarpSpeedId;
  startedAtMs: number;
  durationMs: number;
  autoFocusBody: boolean;
}

export function matchesFastForwardCategory(
  event: OrbitalEvent,
  category: FastForwardEventCategory
): boolean {
  switch (category) {
    case 'any':
      return true;
    case 'transit-eclipse':
      return event.kind === 'transit' || event.kind === 'eclipse';
    case 'conjunction':
      return event.kind === 'conjunction';
    case 'opposition':
      return event.kind === 'opposition';
    case 'periapsis':
      return event.kind === 'periapsis';
  }
}

/**
 * Returns strictly future events matching the chosen category, sorted chronologically.
 */
export function filterFutureEventsForFastForward(
  events: OrbitalEvent[],
  currentSimDays: number,
  category: FastForwardEventCategory
): OrbitalEvent[] {
  return events
    .filter(
      (ev) => ev.simDays > currentSimDays + 0.005 && matchesFastForwardCategory(ev, category)
    )
    .sort((a, b) => a.simDays - b.simDays);
}

/**
 * Selects the single next future event matching the category.
 * When `preferBodyId` is provided and matches an upcoming event within the next 3 matching
 * events, prioritizes it so focused exploration feels responsive.
 */
export function findNextEventForFastForward(
  events: OrbitalEvent[],
  currentSimDays: number,
  category: FastForwardEventCategory,
  preferBodyId?: string | null
): OrbitalEvent | null {
  const candidates = filterFutureEventsForFastForward(events, currentSimDays, category);
  if (candidates.length === 0) return null;
  if (preferBodyId) {
    const preferred = candidates
      .slice(0, 4)
      .find((ev) => ev.primaryBodyId === preferBodyId || ev.secondaryBodyId === preferBodyId);
    if (preferred) return preferred;
  }
  return candidates[0];
}

export function getWarpPresetById(id: FastForwardWarpSpeedId): FastForwardWarpPreset {
  return FAST_FORWARD_WARP_PRESETS.find((p) => p.id === id) ?? FAST_FORWARD_WARP_PRESETS[1];
}

/**
 * Computes a smooth S-curve (quintic ease-in-out) interpolation along [0, 1]
 * and its instantaneous derivative for live warp speed display (days/sec).
 */
export function evaluateFastForwardProgress(
  elapsedMs: number,
  durationMs: number,
  startSimDays: number,
  targetSimDays: number
): {
  simDays: number;
  progress: number;
  remainingDays: number;
  instantaneousRateDaysPerSec: number;
  completed: boolean;
} {
  const safeDurationMs = Math.max(250, durationMs);
  const rawT = Math.max(0, Math.min(1, elapsedMs / safeDurationMs));
  // Smoothstep quintic: 6t^5 - 15t^4 + 10t^3 (zero velocity at start & arrival)
  const eased = rawT * rawT * rawT * (rawT * (rawT * 6 - 15) + 10);
  // Derivative: 30t^4 - 60t^3 + 30t^2 = 30 * t^2 * (1-t)^2
  const deriv = 30 * rawT * rawT * (1 - rawT) * (1 - rawT);

  const totalDelta = targetSimDays - startSimDays;
  const simDays = rawT >= 1 ? targetSimDays : startSimDays + totalDelta * eased;
  const remainingDays = Math.max(0, targetSimDays - simDays);
  const instantaneousRateDaysPerSec =
    rawT >= 1 ? 0 : Math.abs(totalDelta) * (deriv / (safeDurationMs / 1000));

  return {
    simDays,
    progress: rawT,
    remainingDays,
    instantaneousRateDaysPerSec,
    completed: rawT >= 1,
  };
}

export function formatFastForwardCountdown(days: number): string {
  const safe = Math.max(0, days);
  if (safe < 0.01) return 'T-0.0h';
  if (safe < 1) return `T-${(safe * 24).toFixed(1)}h`;
  if (safe < 100) return `T-${safe.toFixed(1)}d`;
  return `T-${Math.round(safe)}d`;
}

export function formatFastForwardRate(daysPerSec: number): string {
  if (!Number.isFinite(daysPerSec) || daysPerSec < 0.05) return '0.0 d/s';
  if (daysPerSec >= 365.25) return `${(daysPerSec / 365.25).toFixed(1)} yr/s`;
  if (daysPerSec >= 10) return `${Math.round(daysPerSec)} d/s`;
  return `${daysPerSec.toFixed(1)} d/s`;
}
