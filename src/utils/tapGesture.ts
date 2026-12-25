/**
 * Pure true-tap detector for canvas interactions (especially touch/iPhone Safari).
 * A gesture counts as a tap ONLY when:
 * - it used a single pointer (never while a second finger is down or part of a multi-touch/pinch),
 * - it is not right after a pinch gesture finished,
 * - maximum pointer travel stayed below `TAP_MAX_MOVE_PX`, and
 * - total press duration stayed below `TAP_MAX_DURATION_MS`.
 */
export const TAP_MAX_MOVE_PX = 10;
export const TAP_MAX_DURATION_MS = 300;
export const TAP_POST_PINCH_GUARD_MS = 350;

export interface TapGestureState {
  activePointerIds: Set<number>;
  primaryPointerId: number | null;
  downX: number;
  downY: number;
  downTimeMs: number;
  maxMovePx: number;
  hadMultiTouch: boolean;
  lastPinchEndMs: number;
}

export function createTapGestureState(): TapGestureState {
  return {
    activePointerIds: new Set<number>(),
    primaryPointerId: null,
    downX: 0,
    downY: 0,
    downTimeMs: 0,
    maxMovePx: 0,
    hadMultiTouch: false,
    lastPinchEndMs: -Infinity,
  };
}

export function recordTapPointerDown(
  state: TapGestureState,
  pointerId: number,
  clientX: number,
  clientY: number,
  nowMs: number
): void {
  state.activePointerIds.add(pointerId);
  if (state.activePointerIds.size === 1) {
    state.primaryPointerId = pointerId;
    state.downX = clientX;
    state.downY = clientY;
    state.downTimeMs = nowMs;
    state.maxMovePx = 0;
    state.hadMultiTouch = false;
  } else {
    state.hadMultiTouch = true;
    state.lastPinchEndMs = nowMs;
  }
}

export function recordTapPointerMove(
  state: TapGestureState,
  pointerId: number,
  clientX: number,
  clientY: number
): void {
  if (state.primaryPointerId !== pointerId || state.hadMultiTouch) return;
  const dist = Math.hypot(clientX - state.downX, clientY - state.downY);
  if (dist > state.maxMovePx) {
    state.maxMovePx = dist;
  }
}

export function recordTapPinchGesture(state: TapGestureState, nowMs: number): void {
  state.hadMultiTouch = true;
  state.lastPinchEndMs = nowMs;
}

export function recordTapPointerCancel(
  state: TapGestureState,
  pointerId: number,
  nowMs: number
): void {
  if (state.hadMultiTouch || state.activePointerIds.size > 1) {
    state.lastPinchEndMs = nowMs;
  }
  state.activePointerIds.delete(pointerId);
  if (state.primaryPointerId === pointerId) {
    state.primaryPointerId = null;
  }
  if (state.activePointerIds.size === 0) {
    state.hadMultiTouch = false;
  }
}

export function finishTapPointerUp(
  state: TapGestureState,
  pointerId: number,
  clientX: number,
  clientY: number,
  nowMs: number
): boolean {
  if (state.primaryPointerId === pointerId) {
    const dist = Math.hypot(clientX - state.downX, clientY - state.downY);
    if (dist > state.maxMovePx) {
      state.maxMovePx = dist;
    }
  }
  const wasMulti = state.hadMultiTouch || state.activePointerIds.size > 1;
  state.activePointerIds.delete(pointerId);

  if (wasMulti || state.activePointerIds.size > 0) {
    state.lastPinchEndMs = nowMs;
    if (state.activePointerIds.size === 0) {
      state.primaryPointerId = null;
      state.hadMultiTouch = false;
    }
    return false;
  }

  const matchesPrimary = state.primaryPointerId === pointerId;
  const durationMs = nowMs - state.downTimeMs;
  const movePx = state.maxMovePx;
  const sincePinchMs = nowMs - state.lastPinchEndMs;

  state.primaryPointerId = null;
  state.hadMultiTouch = false;

  if (!matchesPrimary) return false;
  if (sincePinchMs < TAP_POST_PINCH_GUARD_MS) return false;
  return movePx < TAP_MAX_MOVE_PX && durationMs >= 0 && durationMs < TAP_MAX_DURATION_MS;
}

/**
 * Pure helper evaluating whether an isolated Real size / interior tap-outside
 * should exit the view. Identical threshold rules as canvas true taps.
 */
export function isTrueTapOutside(params: {
  movePx: number;
  durationMs: number;
  activeTouchCount?: number;
  hadMultiTouch?: boolean;
  msSincePinchEnd?: number;
}): boolean {
  if ((params.activeTouchCount ?? 0) > 1) return false;
  if (params.hadMultiTouch) return false;
  if (
    typeof params.msSincePinchEnd === 'number' &&
    params.msSincePinchEnd < TAP_POST_PINCH_GUARD_MS
  ) {
    return false;
  }
  return (
    params.movePx < TAP_MAX_MOVE_PX &&
    params.durationMs >= 0 &&
    params.durationMs < TAP_MAX_DURATION_MS
  );
}
