/**
 * Watches the 3D view across leaving and coming back: an external page over the app, or the app or
 * tab hidden. Missing frames do not count while away. On return a lost 3D context gets one restart,
 * and the "3D view paused" card waits until the loop has had time to draw again.
 */
import { RENDER_PAUSE_EVENT, RENDER_RESUME_EVENT, isRenderPaused } from './renderPause';

export const RETURN_GRACE_MS = 3000;

/** 'away' also covers the wait just after coming back. */
export type ViewState = 'ok' | 'away' | 'stalled';

export function showsStoppedCard(state: ViewState, contextLost: boolean): boolean {
  return state === 'stalled' || (state === 'ok' && contextLost);
}

export interface ViewReturnDeps {
  win: Pick<Window, 'addEventListener' | 'removeEventListener' | 'setTimeout' | 'clearTimeout'>;
  doc: Pick<Document, 'addEventListener' | 'removeEventListener' | 'visibilityState'>;
  /** Passes of the draw loop so far, including ones that skip drawing behind the Menu. */
  frameCount: () => number;
  isContextLost: () => boolean;
  restartView: () => void;
  onState: (state: ViewState) => void;
}

export function watchViewReturn(deps: ViewReturnDeps): () => void {
  const { win, doc } = deps;
  let left = false;
  let restarted = false;
  let timer: number | undefined;

  const restartIfLost = (): boolean => {
    if (restarted || !deps.isContextLost()) return false;
    restarted = true;
    deps.restartView();
    return true;
  };

  const leave = (): void => {
    left = true;
    restarted = false;
    win.clearTimeout(timer);
    deps.onState('away');
  };

  const check = (framesAtReturn: number): void => {
    timer = win.setTimeout(() => {
      // The context can be reported lost a moment after the page is visible again
      if (restartIfLost()) check(deps.frameCount());
      // One pass can be the last one; two show the loop is running
      else deps.onState(deps.frameCount() - framesAtReturn >= 2 ? 'ok' : 'stalled');
    }, RETURN_GRACE_MS);
  };

  const comeBack = (): void => {
    if (!left || isRenderPaused() || doc.visibilityState === 'hidden') return;
    left = false;
    win.clearTimeout(timer);
    check(deps.frameCount());
    restartIfLost();
  };

  const onVisibility = (): void => (doc.visibilityState === 'hidden' ? leave() : comeBack());

  doc.addEventListener('visibilitychange', onVisibility);
  win.addEventListener(RENDER_PAUSE_EVENT, leave);
  win.addEventListener(RENDER_RESUME_EVENT, comeBack);
  if (isRenderPaused() || doc.visibilityState === 'hidden') leave();

  return () => {
    win.clearTimeout(timer);
    doc.removeEventListener('visibilitychange', onVisibility);
    win.removeEventListener(RENDER_PAUSE_EVENT, leave);
    win.removeEventListener(RENDER_RESUME_EVENT, comeBack);
  };
}
