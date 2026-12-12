import { StarSystemData } from '../data/systems';

export const DOCK_COLLAPSED_STORAGE_KEY = 'celestial-orrery-controls-collapsed-v1';
export const TELEMETRY_CARD_COLLAPSED_STORAGE_KEY =
  'celestial-orrery-telemetry-card-collapsed-v1';

/**
 * Loads the persisted bottom control dock visibility preference.
 * Defaults to `true` (hidden, showing "Show Controls") on a first visit
 * so new visitors see the clean 3D view first.
 */
export function loadDockCollapsedPreference(
  storage?: Pick<Storage, 'getItem'> | null
): boolean {
  const target =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? window.localStorage
        : null;
  if (!target) return true;
  try {
    const raw = target.getItem(DOCK_COLLAPSED_STORAGE_KEY);
    if (raw === 'false') return false;
    if (raw === 'true') return true;
  } catch {
    // Ignore storage access errors and keep clean default
  }
  return true;
}

/**
 * Saves the user's last bottom control dock collapsed preference.
 */
export function saveDockCollapsedPreference(
  collapsed: boolean,
  storage?: Pick<Storage, 'setItem'> | null
): void {
  const target =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? window.localStorage
        : null;
  if (!target) return;
  try {
    target.setItem(DOCK_COLLAPSED_STORAGE_KEY, collapsed ? 'true' : 'false');
  } catch {
    // Ignore storage quota or restriction errors
  }
}

/**
 * Loads the persisted left-hand system info card (TelemetryCard) collapsed state.
 * Defaults to `true` (collapsed to header row only) on a first visit so the 3D view stays clear.
 */
export function loadTelemetryCardCollapsedPreference(
  storage?: Pick<Storage, 'getItem'> | null
): boolean {
  const target =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? window.localStorage
        : null;
  if (!target) return true;
  try {
    const raw = target.getItem(TELEMETRY_CARD_COLLAPSED_STORAGE_KEY);
    if (raw === 'false') return false;
    if (raw === 'true') return true;
  } catch {
    // Ignore storage access errors and keep clean default
  }
  return true;
}

/**
 * Saves the user's last TelemetryCard collapsed/expanded choice.
 */
export function saveTelemetryCardCollapsedPreference(
  collapsed: boolean,
  storage?: Pick<Storage, 'setItem'> | null
): void {
  const target =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? window.localStorage
        : null;
  if (!target) return;
  try {
    target.setItem(TELEMETRY_CARD_COLLAPSED_STORAGE_KEY, collapsed ? 'true' : 'false');
  } catch {
    // Ignore storage quota or restriction errors
  }
}

export type SkyBackgroundMode = 'real-photo' | 'simple-stars';

export const SKY_BACKGROUND_STORAGE_KEY = 'celestial-orrery-sky-background-v1';

/**
 * Loads the persisted sky background mode ('real-photo' ESO Milky Way panorama
 * or 'simple-stars' procedural starfield). Defaults to 'real-photo'.
 */
export function loadSkyBackgroundPreference(
  storage?: Pick<Storage, 'getItem'> | null
): SkyBackgroundMode {
  const target =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? window.localStorage
        : null;
  if (!target) return 'real-photo';
  try {
    const raw = target.getItem(SKY_BACKGROUND_STORAGE_KEY);
    if (raw === 'simple-stars') return 'simple-stars';
    if (raw === 'real-photo') return 'real-photo';
  } catch {
    // Ignore storage access errors
  }
  return 'real-photo';
}

/**
 * Saves the user's preferred sky background mode.
 */
export function saveSkyBackgroundPreference(
  mode: SkyBackgroundMode,
  storage?: Pick<Storage, 'setItem'> | null
): void {
  const target =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? window.localStorage
        : null;
  if (!target) return;
  try {
    target.setItem(SKY_BACKGROUND_STORAGE_KEY, mode);
  } catch {
    // Ignore storage quota or restriction errors
  }
}

/**
 * Returns every star system that appears after Sol System / A Celestial Voyage
 * (TRAPPIST-1, other built-in exoplanet systems, and any archive-imported systems).
 */
export function getMoreSystemsList(systems: readonly StarSystemData[]): StarSystemData[] {
  return systems.filter((sys) => sys.id !== 'solar');
}
