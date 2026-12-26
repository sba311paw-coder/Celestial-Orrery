import type { StarSystemData } from './systems';

export interface PlanetFocusInput {
  /** The focused planet with moons, or null */
  planetId: string | null;
  systemId: string;
  speed: number;
  isPlaying: boolean;
}

export type PlanetFocusHold = {
  planetId: string;
  systemId: string;
  /** Speed from before the focus */
  before: number;
  /** Speed at the last step, to tell when a new system set its own */
  seen: number;
};

/** The speed a phone slows to while a planet with moons is focused, in days per second. */
export const PLANET_FOCUS_DAYS_PER_SEC = 0.25;

export function slowPlanetForFocus(system: StarSystemData, bodyId: string | null, phone: boolean): string | null {
  if (!phone) return null;
  return system.planets.find((p) => p.id === bodyId && p.moons?.length)?.id ?? null;
}

/**
 * Slows once on arriving at a planet and restores on leaving. Staying put never touches the speed,
 * so a speed the user picks there is kept. A returned speed of null means no change.
 */
export function stepPlanetFocusSpeed(
  hold: PlanetFocusHold | null,
  { planetId, systemId, speed, isPlaying }: PlanetFocusInput
): { hold: PlanetFocusHold | null; speed: number | null } {
  if (hold && hold.planetId === planetId && hold.systemId === systemId) {
    return { hold: { ...hold, seen: speed }, speed: null };
  }
  // A system switch may set that system's own speed; keep it rather than restoring over it.
  const newSystemSpeed = hold !== null && hold.systemId !== systemId && hold.seen !== speed;
  const before = hold && !newSystemSpeed ? hold.before : speed;
  if (planetId === null) {
    return { hold: null, speed: before === speed ? null : before };
  }
  let next = speed; // paused time is left as it is
  if (isPlaying) {
    next = Math.abs(before) > PLANET_FOCUS_DAYS_PER_SEC ? Math.sign(before) * PLANET_FOCUS_DAYS_PER_SEC : before;
  }
  return { hold: { planetId, systemId, before, seen: next }, speed: next === speed ? null : next };
}
