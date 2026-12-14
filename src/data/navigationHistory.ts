/**
 * Navigation History stack helpers for tracking user traversal across
 * star systems, planetary bodies, Voyager interstellar view, Star Cluster,
 * Milky Way landmarks/black holes, and extragalactic Local Group galaxies.
 */

import { CosmicScaleMode } from './galacticCatalog';
import { VoyagerId } from './voyagerMissions';

export type NavigationLocationKind =
  | 'system'
  | 'body'
  | 'voyager'
  | 'star-cluster'
  | 'milky-way'
  | 'local-group'
  | 'cosmic-web';

export interface NavigationHistoryEntry {
  /** Stable deduplication key representing this exact view state */
  key: string;
  kind: NavigationLocationKind;
  /** Primary concise crumb label (e.g. "Sol System", "Earth", "Andromeda (M31)") */
  label: string;
  /** Optional parent context shown on tooltip or secondary label */
  contextLabel?: string;
  /** Target state to restore when clicked */
  systemId: string;
  bodyId: string | null;
  moonId?: string | null;
  galaxyView: boolean;
  galaxyScaleMode: CosmicScaleMode;
  selectedGalaxyId: string | null;
  selectedLandmarkId: string | null;
  selectedBlackHoleId: string | null;
  selectedCosmicWebId?: string | null;
  showVoyagerTrajectories: boolean;
  selectedVoyagerId: VoyagerId;
  starClusterView: boolean;
}

export interface NavigationHistoryState {
  entries: NavigationHistoryEntry[];
  /** Index of the currently active entry in `entries` */
  cursor: number;
}

export const MAX_NAVIGATION_HISTORY = 16;

export function createInitialNavigationHistory(
  initialEntry: NavigationHistoryEntry
): NavigationHistoryState {
  return {
    entries: [initialEntry],
    cursor: 0,
  };
}

/**
 * Records a newly visited destination onto the navigation stack.
 * - Ignores duplicate consecutive pushes with the same `key`.
 * - Truncates forward entries when navigating after stepping backward.
 * - Caps total retained entries to MAX_NAVIGATION_HISTORY.
 */
export function pushNavigationHistory(
  state: NavigationHistoryState,
  entry: NavigationHistoryEntry,
  maxEntries: number = MAX_NAVIGATION_HISTORY
): NavigationHistoryState {
  const current = state.entries[state.cursor];
  if (current && current.key === entry.key) {
    return state;
  }

  // Truncate forward entries and remove any earlier occurrence of this exact destination
  // so breadcrumbs never display repeated entries like "Sol System > Earth > Sol System > Earth".
  const base = state.entries
    .slice(0, state.cursor + 1)
    .filter((existing) => existing.key !== entry.key);
  const appended = [...base, entry];
  const overflow = Math.max(0, appended.length - maxEntries);
  const trimmed = overflow > 0 ? appended.slice(overflow) : appended;

  return {
    entries: trimmed,
    cursor: trimmed.length - 1,
  };
}

export function canStepBack(state: NavigationHistoryState): boolean {
  return state.cursor > 0;
}

export function canStepForward(state: NavigationHistoryState): boolean {
  return state.cursor < state.entries.length - 1;
}

export function stepBackNavigation(
  state: NavigationHistoryState
): { nextState: NavigationHistoryState; target: NavigationHistoryEntry | null } {
  if (!canStepBack(state)) {
    return { nextState: state, target: null };
  }
  const nextCursor = state.cursor - 1;
  return {
    nextState: { ...state, cursor: nextCursor },
    target: state.entries[nextCursor] ?? null,
  };
}

export function stepForwardNavigation(
  state: NavigationHistoryState
): { nextState: NavigationHistoryState; target: NavigationHistoryEntry | null } {
  if (!canStepForward(state)) {
    return { nextState: state, target: null };
  }
  const nextCursor = state.cursor + 1;
  return {
    nextState: { ...state, cursor: nextCursor },
    target: state.entries[nextCursor] ?? null,
  };
}

export function jumpToNavigationIndex(
  state: NavigationHistoryState,
  index: number
): { nextState: NavigationHistoryState; target: NavigationHistoryEntry | null } {
  if (index < 0 || index >= state.entries.length || index === state.cursor) {
    return { nextState: state, target: null };
  }
  return {
    nextState: { ...state, cursor: index },
    target: state.entries[index] ?? null,
  };
}

export function clearNavigationHistory(
  state: NavigationHistoryState
): NavigationHistoryState {
  const current = state.entries[state.cursor];
  if (!current) return state;
  return {
    entries: [current],
    cursor: 0,
  };
}
