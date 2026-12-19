import type { ActiveLagrangeNotification } from './lagrangeNotifications';
import type { ActiveResonanceNotification } from './resonanceNotifications';
import type { ActiveTransitOrbitAlert } from './transitOrbitAlerts';

export const ALERT_POPUPS_STORAGE_KEY = 'celestial-orrery:show-alert-popups';
export const ALERT_POPUP_AUTO_CLOSE_MS = 6000;

export interface AlertPopupHoldState {
  toolsMenuOpen: boolean;
  moreSystemsMenuOpen: boolean;
  alertsPopoverOpen: boolean;
  archiveModalOpen: boolean;
  searchResultsOpen: boolean;
  tickerFilterMenuOpen?: boolean;
  phoneSheetExpanded: boolean;
}

/**
 * Determines whether floating alert/resonance pop-ups should be held back
 * because a menu/popover is open or a phone bottom sheet is expanded above its title bar.
 * Held events still accumulate in the Alerts list and badge count, and re-appear once closed.
 */
export function shouldHoldAlertPopups(state: AlertPopupHoldState): boolean {
  return Boolean(
    state.toolsMenuOpen ||
      state.moreSystemsMenuOpen ||
      state.alertsPopoverOpen ||
      state.tickerFilterMenuOpen ||
      state.archiveModalOpen ||
      state.searchResultsOpen ||
      state.phoneSheetExpanded
  );
}

/**
 * Loads the user's preference for automatic alert pop-ups.
 * Defaults to `false` (quiet mode) until the user switches "Show alert pop-ups" On.
 */
export function loadAlertPopupsEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(ALERT_POPUPS_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveAlertPopupsEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ALERT_POPUPS_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function dedupeAlertsByKeyAndSignature<T>(
  items: readonly T[],
  getKey: (item: T) => string,
  getSignature?: (item: T) => string
): T[] {
  const seenKeys = new Set<string>();
  const seenSigs = new Set<string>();
  const result: T[] = [];
  for (let i = items.length - 1; i >= 0; i -= 1) {
    const item = items[i];
    const key = getKey(item);
    if (seenKeys.has(key)) continue;
    const sig = getSignature ? getSignature(item) : '';
    if (sig && seenSigs.has(sig)) continue;
    seenKeys.add(key);
    if (sig) seenSigs.add(sig);
    result.push(item);
  }
  result.reverse();
  return result;
}

export function resonanceMatchesFocusedBody(
  item: ActiveResonanceNotification,
  focusedBodyId: string | null
): boolean {
  if (!focusedBodyId) return false;
  return (
    item.focusBodyId === focusedBodyId ||
    item.bodies.some((b) => b.id === focusedBodyId)
  );
}

export function lagrangeMatchesFocusedBody(
  item: ActiveLagrangeNotification,
  focusedBodyId: string | null
): boolean {
  if (!focusedBodyId) return false;
  return (
    item.secondaryBodyId === focusedBodyId ||
    item.entityId === focusedBodyId ||
    item.parentPlanetId === focusedBodyId
  );
}

export function transitMatchesFocusedBody(
  item: ActiveTransitOrbitAlert,
  focusedBodyId: string | null,
  focusedMoonId: string | null = null
): boolean {
  if (!focusedBodyId && !focusedMoonId) return false;
  if (focusedMoonId && item.moonId === focusedMoonId) return true;
  if (!focusedBodyId) return false;
  if (item.primaryBodyId === focusedBodyId || item.moonId === focusedBodyId) return true;
  return item.key.split(':').includes(focusedBodyId);
}

export interface AlertPopupSelectionInput {
  resonanceNotifications: ActiveResonanceNotification[];
  lagrangeNotifications: ActiveLagrangeNotification[];
  transitAlerts: ActiveTransitOrbitAlert[];
  showAlertPopups: boolean;
  focusedBodyId: string | null;
  focusedMoonId?: string | null;
  isXrPresenting?: boolean;
  blockedByMenu?: boolean;
}

export interface AlertPopupSelectionResult {
  resonanceNotifications: ActiveResonanceNotification[];
  lagrangeNotifications: ActiveLagrangeNotification[];
  transitAlerts: ActiveTransitOrbitAlert[];
}

const EMPTY_RESULT: AlertPopupSelectionResult = {
  resonanceNotifications: [],
  lagrangeNotifications: [],
  transitAlerts: [],
};

/**
 * Selects which floating alert pop-ups may be shown right now.
 * - Held behind any open menu, search dropdown, popover, or expanded phone sheet.
 * - Deduplicated so the same alert never stacks twice.
 * - When `showAlertPopups` is `false` (default), XR shows no pop-ups, desktop/phone only
 *   shows an alert involving the currently focused/selected body, and at most one pop-up
 *   is displayed at a time.
 */
export function selectVisibleAlertPopups(
  input: AlertPopupSelectionInput
): AlertPopupSelectionResult {
  if (input.blockedByMenu) return EMPTY_RESULT;

  const dedupedResonance = dedupeAlertsByKeyAndSignature(
    input.resonanceNotifications,
    (n) => n.key,
    (n) => `${n.ratioLabel}|${n.bodies.map((b) => b.id).sort().join(',')}`
  );
  const dedupedLagrange = dedupeAlertsByKeyAndSignature(
    input.lagrangeNotifications,
    (n) => n.key,
    (n) => `${n.pointId}|${n.entityId}|${n.secondaryBodyId}`
  );
  const dedupedTransit = dedupeAlertsByKeyAndSignature(
    input.transitAlerts,
    (a) => a.key,
    (a) => `${a.badgeLabel}|${a.title}`
  );

  if (input.showAlertPopups) {
    return {
      resonanceNotifications: dedupedResonance,
      lagrangeNotifications: dedupedLagrange,
      transitAlerts: dedupedTransit,
    };
  }

  // Quiet default mode in XR: keep alerts inside the Alerts list only.
  if (input.isXrPresenting) return EMPTY_RESULT;

  const matchingResonance = dedupedResonance.filter((n) =>
    resonanceMatchesFocusedBody(n, input.focusedBodyId)
  );
  const matchingLagrange = dedupedLagrange.filter((n) =>
    lagrangeMatchesFocusedBody(n, input.focusedBodyId)
  );
  const matchingTransit = dedupedTransit.filter((a) =>
    transitMatchesFocusedBody(a, input.focusedBodyId, input.focusedMoonId ?? null)
  );

  // Pick at most one pop-up — the most recently triggered match.
  let bestKind: 'resonance' | 'lagrange' | 'transit' | null = null;
  let bestTime = -Infinity;
  let bestResonance: ActiveResonanceNotification | null = null;
  let bestLagrange: ActiveLagrangeNotification | null = null;
  let bestTransit: ActiveTransitOrbitAlert | null = null;

  for (const a of matchingTransit) {
    if (a.triggeredAtMs >= bestTime) {
      bestTime = a.triggeredAtMs;
      bestKind = 'transit';
      bestTransit = a;
    }
  }
  for (const n of matchingLagrange) {
    if (n.triggeredAtMs >= bestTime) {
      bestTime = n.triggeredAtMs;
      bestKind = 'lagrange';
      bestLagrange = n;
    }
  }
  for (const n of matchingResonance) {
    if (n.triggeredAtMs >= bestTime) {
      bestTime = n.triggeredAtMs;
      bestKind = 'resonance';
      bestResonance = n;
    }
  }

  if (bestKind === 'transit' && bestTransit) {
    return { resonanceNotifications: [], lagrangeNotifications: [], transitAlerts: [bestTransit] };
  }
  if (bestKind === 'lagrange' && bestLagrange) {
    return {
      resonanceNotifications: [],
      lagrangeNotifications: [bestLagrange],
      transitAlerts: [],
    };
  }
  if (bestKind === 'resonance' && bestResonance) {
    return {
      resonanceNotifications: [bestResonance],
      lagrangeNotifications: [],
      transitAlerts: [],
    };
  }

  return EMPTY_RESULT;
}

