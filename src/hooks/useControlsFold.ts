import { useCallback, useEffect, useRef, useState } from 'react';
import {
  canFoldControls,
  CONTROLS_FOLD_UNFOLD_DELAY_MS,
  createInitialControlsFoldState,
  stepControlsFold,
  type ControlsFoldEvent,
  type ControlsFoldGestureEvent,
  type ControlsFoldGuards,
  type ControlsFoldPhase,
  type ControlsFoldState,
} from '../data/controlsFold';

export interface UseControlsFoldResult {
  foldPhase: ControlsFoldPhase;
  isFolded: boolean;
  onCanvasGesture: (gesture: ControlsFoldGestureEvent) => void;
  unfoldNow: () => void;
  onControlsFocusCapture: () => void;
}

/**
 * Connects the pure `controlsFold` state machine to canvas pointer/pinch
 * gestures, the 1.2 s post-gesture unfold timer, and all never-fold guards.
 */
export function useControlsFold(guards: ControlsFoldGuards): UseControlsFoldResult {
  const guardsRef = useRef<ControlsFoldGuards>(guards);
  guardsRef.current = guards;

  const stateRef = useRef<ControlsFoldState>(createInitialControlsFoldState());
  const unfoldTimerRef = useRef<number | null>(null);
  const [foldPhase, setFoldPhase] = useState<ControlsFoldPhase>('shown');

  const clearUnfoldTimer = useCallback(() => {
    if (unfoldTimerRef.current !== null) {
      window.clearTimeout(unfoldTimerRef.current);
      unfoldTimerRef.current = null;
    }
  }, []);

  const dispatch = useCallback(
    (event: ControlsFoldEvent) => {
      const prev = stateRef.current;
      const next = stepControlsFold(prev, event, guardsRef.current);
      stateRef.current = next;

      if (next.unfoldAtMs === null) {
        clearUnfoldTimer();
      } else if (prev.unfoldAtMs !== next.unfoldAtMs) {
        clearUnfoldTimer();
        unfoldTimerRef.current = window.setTimeout(() => {
          unfoldTimerRef.current = null;
          const after = stepControlsFold(
            stateRef.current,
            { type: 'unfold-timeout' },
            guardsRef.current
          );
          stateRef.current = after;
          setFoldPhase(after.phase);
        }, CONTROLS_FOLD_UNFOLD_DELAY_MS);
      }

      if (next.phase !== prev.phase) {
        setFoldPhase(next.phase);
      }
    },
    [clearUnfoldTimer]
  );

  const allowed = canFoldControls(guards);

  useEffect(() => {
    if (!allowed) {
      dispatch({ type: 'guard-change' });
    }
  }, [allowed, dispatch]);

  useEffect(() => clearUnfoldTimer, [clearUnfoldTimer]);

  const onCanvasGesture = useCallback(
    (gesture: ControlsFoldGestureEvent) => {
      if (gesture.type === 'start') {
        dispatch({
          type: 'gesture-start',
          clientX: gesture.clientX ?? 0,
          clientY: gesture.clientY ?? 0,
          pointerId: gesture.pointerId,
          isMultiTouch: gesture.isMultiTouch,
        });
      } else if (gesture.type === 'move') {
        dispatch({
          type: 'gesture-move',
          clientX: gesture.clientX ?? 0,
          clientY: gesture.clientY ?? 0,
          pointerId: gesture.pointerId,
          isMultiTouch: gesture.isMultiTouch,
          pinchDeltaPx: gesture.pinchDeltaPx,
        });
      } else {
        dispatch({
          type: 'gesture-end',
          pointerId: gesture.pointerId,
          nowMs: gesture.nowMs ?? (typeof performance !== 'undefined' ? performance.now() : Date.now()),
        });
      }
    },
    [dispatch]
  );

  const unfoldNow = useCallback(() => {
    dispatch({ type: 'capsule-tap' });
  }, [dispatch]);

  const onControlsFocusCapture = useCallback(() => {
    if (stateRef.current.phase === 'folded') {
      dispatch({ type: 'focus-inside' });
    }
  }, [dispatch]);

  return {
    foldPhase: allowed ? foldPhase : 'shown',
    isFolded: allowed && foldPhase === 'folded',
    onCanvasGesture,
    unfoldNow,
    onControlsFocusCapture,
  };
}
