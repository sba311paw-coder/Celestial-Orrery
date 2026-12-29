/**
 * The in-app Safari view (external links, and VR on iPad and Vision Pro) sits on top of the web view.
 * The render loop stops while it is open and starts again when it closes (see viewReturn.ts).
 */
export const RENDER_RESUME_EVENT = 'orrery:render-resume';

export const RENDER_PAUSE_EVENT = 'orrery:render-pause';

let paused = false;

export function isRenderPaused(): boolean {
  return paused;
}

export function setRenderPaused(next: boolean, win: Pick<Window, 'dispatchEvent'> = window): void {
  if (paused === next) return;
  paused = next;
  win.dispatchEvent(new Event(next ? RENDER_PAUSE_EVENT : RENDER_RESUME_EVENT));
}
