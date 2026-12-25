export type ControlsFoldPhase = 'shown' | 'folded';

export const CONTROLS_FOLD_DRAG_THRESHOLD_PX = 8;
export const CONTROLS_FOLD_UNFOLD_DELAY_MS = 1200;
export const CONTROLS_FOLD_TRANSITION_MS = 200;
export const CONTROLS_FOLD_REDUCED_FADE_MS = 180;

export const KEEP_CONTROLS_VISIBLE_STORAGE_KEY = 'celestial-orrery-keep-controls-visible';
export const KEEP_CONTROLS_VISIBLE_EVENT = 'celestial-keep-controls-visible-change';

export interface ControlsFoldGuards {
  isPhone: boolean;
  keepControlsVisible: boolean;
  menuOpen: boolean;
  cardOpen: boolean;
  sidePanelOpen: boolean;
  eventsOpen: boolean;
  searchOpen: boolean;
  surfaceWalkActive: boolean;
  landingActive: boolean;
  celestialVoyageActive: boolean;
  xrActive: boolean;
}

export interface ControlsFoldGestureEvent {
  type: 'start' | 'move' | 'end';
  clientX?: number;
  clientY?: number;
  pointerId?: number;
  isMultiTouch?: boolean;
  pinchDeltaPx?: number;
  nowMs?: number;
}

export type ControlsFoldEvent =
  | {
      type: 'gesture-start';
      clientX: number;
      clientY: number;
      pointerId?: number;
      isMultiTouch?: boolean;
    }
  | {
      type: 'gesture-move';
      clientX: number;
      clientY: number;
      pointerId?: number;
      isMultiTouch?: boolean;
      pinchDeltaPx?: number;
    }
  | {
      type: 'gesture-end';
      pointerId?: number;
      nowMs?: number;
    }
  | { type: 'unfold-timeout' }
  | { type: 'capsule-tap' }
  | { type: 'focus-inside' }
  | { type: 'guard-change' };

export interface ControlsFoldState {
  phase: ControlsFoldPhase;
  gestureActive: boolean;
  primaryPointerId: number | null;
  startX: number;
  startY: number;
  movedPastThreshold: boolean;
  activePointerIds: number[];
  unfoldAtMs: number | null;
}

export function createInitialControlsFoldState(): ControlsFoldState {
  return {
    phase: 'shown',
    gestureActive: false,
    primaryPointerId: null,
    startX: 0,
    startY: 0,
    movedPastThreshold: false,
    activePointerIds: [],
    unfoldAtMs: null,
  };
}

/**
 * Pure guard deciding whether phone controls are allowed to fold right now.
 * Returns false on iPad/desktop, when "Keep controls visible" is on, or while
 * any menu, card, side panel, Events panel, search, surface walk, landing,
 * Celestial Voyage, or VR/AR session is active.
 */
export function canFoldControls(guards: ControlsFoldGuards): boolean {
  if (!guards.isPhone || guards.keepControlsVisible) return false;
  return !(
    guards.menuOpen ||
    guards.cardOpen ||
    guards.sidePanelOpen ||
    guards.eventsOpen ||
    guards.searchOpen ||
    guards.surfaceWalkActive ||
    guards.landingActive ||
    guards.celestialVoyageActive ||
    guards.xrActive
  );
}

function resetToShown(activePointerIds: number[] = []): ControlsFoldState {
  return {
    phase: 'shown',
    gestureActive: false,
    primaryPointerId: null,
    startX: 0,
    startY: 0,
    movedPastThreshold: false,
    activePointerIds,
    unfoldAtMs: null,
  };
}

/**
 * Pure state machine moving phone controls between `'shown'` and `'folded'`.
 *
 * - Drag, pinch, or rotate moving strictly more than 8 px folds the rows.
 * - Single taps (<= 8 px) never fold.
 * - Releasing the last touch schedules unfold for 1200 ms later.
 * - Tapping a folded capsule, focusing inside controls, or triggering any
 *   never-fold guard unfolds immediately.
 */
export function stepControlsFold(
  state: ControlsFoldState,
  event: ControlsFoldEvent,
  guards: ControlsFoldGuards
): ControlsFoldState {
  if (!canFoldControls(guards)) {
    if (
      state.phase === 'shown' &&
      !state.gestureActive &&
      !state.movedPastThreshold &&
      state.unfoldAtMs === null &&
      state.activePointerIds.length === 0
    ) {
      return state;
    }
    return resetToShown();
  }

  switch (event.type) {
    case 'guard-change':
      return state;

    case 'capsule-tap':
    case 'focus-inside':
      return resetToShown();

    case 'unfold-timeout':
      if (state.gestureActive) return state;
      if (state.phase === 'shown' && state.unfoldAtMs === null) return state;
      return resetToShown();

    case 'gesture-start': {
      const pid = event.pointerId ?? 0;
      const nextIds = state.activePointerIds.includes(pid)
        ? state.activePointerIds
        : [...state.activePointerIds, pid];
      // Preserve an active folded state if the user resumes touching within the 1.2 s delay.
      const keepStart = state.gestureActive && state.primaryPointerId !== null;
      return {
        ...state,
        gestureActive: true,
        primaryPointerId: keepStart ? state.primaryPointerId : pid,
        startX: keepStart ? state.startX : event.clientX,
        startY: keepStart ? state.startY : event.clientY,
        movedPastThreshold: keepStart ? state.movedPastThreshold : false,
        activePointerIds: nextIds,
        unfoldAtMs: null,
      };
    }

    case 'gesture-move': {
      const pid = event.pointerId ?? 0;
      if (!state.gestureActive && !event.isMultiTouch) {
        return state;
      }
      const dist = Math.hypot(event.clientX - state.startX, event.clientY - state.startY);
      const pinchDist =
        typeof event.pinchDeltaPx === 'number' && Number.isFinite(event.pinchDeltaPx)
          ? Math.abs(event.pinchDeltaPx)
          : 0;
      const isPrimaryMove = state.primaryPointerId === null || state.primaryPointerId === pid;
      const crossed =
        (isPrimaryMove && dist > CONTROLS_FOLD_DRAG_THRESHOLD_PX) ||
        pinchDist > CONTROLS_FOLD_DRAG_THRESHOLD_PX ||
        (Boolean(event.isMultiTouch) && dist > CONTROLS_FOLD_DRAG_THRESHOLD_PX);

      if (!crossed) {
        return state;
      }
      return {
        ...state,
        gestureActive: true,
        movedPastThreshold: true,
        phase: 'folded',
        unfoldAtMs: null,
      };
    }

    case 'gesture-end': {
      const pid = event.pointerId;
      const nextIds =
        typeof pid === 'number'
          ? state.activePointerIds.filter((id) => id !== pid)
          : [];
      if (nextIds.length > 0) {
        return {
          ...state,
          activePointerIds: nextIds,
        };
      }
      const now = typeof event.nowMs === 'number' && Number.isFinite(event.nowMs) ? event.nowMs : 0;
      if (state.phase === 'folded') {
        return {
          ...state,
          gestureActive: false,
          primaryPointerId: null,
          activePointerIds: [],
          unfoldAtMs: now + CONTROLS_FOLD_UNFOLD_DELAY_MS,
        };
      }
      return resetToShown();
    }

    default:
      return state;
  }
}

export function getInitialKeepControlsVisible(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(KEEP_CONTROLS_VISIBLE_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveKeepControlsVisible(keepVisible: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(KEEP_CONTROLS_VISIBLE_STORAGE_KEY, keepVisible ? 'true' : 'false');
  } catch {
    // Ignore storage quota or privacy-mode failures
  }
}
