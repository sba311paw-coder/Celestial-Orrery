import { flushSync } from 'react-dom';

/** Height-only changes (browser bars, keyboard) wait this long to stop moving. */
export const VIEWPORT_SETTLE_MS = 150;

interface ViewportWindow {
  innerWidth: number;
  innerHeight: number;
  addEventListener: (type: string, listener: () => void) => void;
  removeEventListener: (type: string, listener: () => void) => void;
}

/** The stored size itself when nothing changed, so React skips the re-render. */
export function nextViewportSize(
  prev: { w: number; h: number },
  win: { innerWidth: number; innerHeight: number }
): { w: number; h: number } {
  return prev.w === win.innerWidth && prev.h === win.innerHeight
    ? prev
    : { w: win.innerWidth, h: win.innerHeight };
}

/**
 * Applies a rotation inside the resize event itself. CSS already sees the new size there,
 * so waiting for React's next render would paint one frame of the old layout.
 * Events that leave the size alone are ignored; other size changes are debounced.
 */
export function watchViewport(
  win: ViewportWindow,
  apply: () => void,
  commit: (fn: () => void) => void = flushSync
): () => void {
  let width = win.innerWidth;
  let height = win.innerHeight;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const run = () => {
    width = win.innerWidth;
    height = win.innerHeight;
    commit(apply);
  };
  const onChange = () => {
    clearTimeout(timer);
    if (win.innerWidth === width && win.innerHeight === height) return;
    if (win.innerWidth > win.innerHeight !== width > height) run();
    else timer = setTimeout(run, VIEWPORT_SETTLE_MS);
  };
  win.addEventListener('resize', onChange);
  win.addEventListener('orientationchange', onChange);
  return () => {
    clearTimeout(timer);
    win.removeEventListener('resize', onChange);
    win.removeEventListener('orientationchange', onChange);
  };
}
