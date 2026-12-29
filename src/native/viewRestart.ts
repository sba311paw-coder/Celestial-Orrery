import { setRenderPaused } from './renderPause';

export interface ReloadViewDeps {
  doc: Document;
  win?: Pick<Window, 'dispatchEvent'>;
  remount: () => void;
  reloadPage: () => void;
}

/** Rebuilds the 3D view in place; reloads the page only when no new 3D context can be made. */
export function reloadView({ doc, win, remount, reloadPage }: ReloadViewDeps): void {
  setRenderPaused(false, win);
  const gl = doc.createElement('canvas').getContext('webgl2');
  if (!gl) {
    reloadPage();
    return;
  }
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  remount();
}
