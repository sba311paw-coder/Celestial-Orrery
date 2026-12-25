import type { CSSProperties } from 'react';

/** Below this the viewport change is browser chrome, not the on-screen keyboard. */
const KEYBOARD_MIN_INSET_PX = 120;
/** Room left above a lifted sheet for the status bar / Dynamic Island. */
const SHEET_TOP_GAP_PX = 60;

interface VisibleArea {
  height: number;
  offsetTop: number;
}

interface KeyboardWindow {
  innerHeight: number;
  visualViewport?:
    | (VisibleArea & {
        addEventListener: (type: string, listener: () => void) => void;
        removeEventListener: (type: string, listener: () => void) => void;
      })
    | null;
}

/** Style that lifts a bottom or side sheet above the keyboard; undefined while it is closed. */
export function computeKeyboardSheetStyle(
  innerHeight: number,
  vv: VisibleArea | null | undefined
): CSSProperties | undefined {
  if (!vv) return undefined;
  const inset = Math.round(innerHeight - vv.offsetTop - vv.height);
  if (innerHeight - vv.height < KEYBOARD_MIN_INSET_PX || inset <= 0) return undefined;
  return {
    bottom: `${inset}px`,
    maxHeight: `${Math.round(vv.height - SHEET_TOP_GAP_PX)}px`,
    paddingBottom: '0px',
  };
}

export function watchKeyboard(
  win: KeyboardWindow,
  onChange: (style: CSSProperties | undefined) => void
): () => void {
  const vv = win.visualViewport;
  if (!vv) return () => {};
  const sync = () => onChange(computeKeyboardSheetStyle(win.innerHeight, vv));
  sync();
  vv.addEventListener('resize', sync);
  vv.addEventListener('scroll', sync);
  return () => {
    vv.removeEventListener('resize', sync);
    vv.removeEventListener('scroll', sync);
  };
}
