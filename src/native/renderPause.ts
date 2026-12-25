/**
 * The in-app Safari view (used for VR on iPad and Vision Pro) sits on top of the web view.
 * The render loop stops while it is open and starts again when it closes.
 */
export const RENDER_RESUME_EVENT = 'orrery:render-resume';

let paused = false;

export function isRenderPaused(): boolean {
  return paused;
}

export function setRenderPaused(next: boolean, win: Pick<Window, 'dispatchEvent'> = window): void {
  if (paused === next) return;
  paused = next;
  if (!next) win.dispatchEvent(new Event(RENDER_RESUME_EVENT));
}
