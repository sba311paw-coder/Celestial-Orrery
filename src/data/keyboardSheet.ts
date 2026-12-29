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

/**
 * Style that lifts a bottom or side sheet above the keyboard; undefined while it is closed.
 * A sideways side sheet has so little room that it takes exactly the visible area.
 */
export function computeKeyboardSheetStyle(
  innerHeight: number,
  vv: VisibleArea | null | undefined,
  side = false
): CSSProperties | undefined {
  if (!vv) return undefined;
  const inset = Math.round(innerHeight - vv.offsetTop - vv.height);
  if (innerHeight - vv.height < KEYBOARD_MIN_INSET_PX) return undefined;
  if (side) {
    // iOS may scroll the page to the focused box (offsetTop > 0), so anchor the top there too.
    return {
      top: `${Math.round(vv.offsetTop)}px`,
      bottom: `${Math.max(0, inset)}px`,
      maxHeight: `${Math.round(vv.height)}px`,
      paddingBottom: '0px',
    };
  }
  if (inset <= 0) return undefined;
  return {
    bottom: `${inset}px`,
    maxHeight: `${Math.round(vv.height - SHEET_TOP_GAP_PX)}px`,
    paddingBottom: '0px',
  };
}

/** True for a field that brings up the on-screen keyboard when focused. */
export function opensKeyboard(el: { tagName: string; type?: string }): boolean {
  if (el.tagName === 'TEXTAREA') return true;
  return el.tagName === 'INPUT' && !/^(range|checkbox|radio|button|submit|color|file)$/.test(el.type ?? '');
}

export function watchKeyboard(
  win: KeyboardWindow,
  onChange: (style: CSSProperties | undefined) => void,
  side = false
): () => void {
  const vv = win.visualViewport;
  if (!vv) return () => {};
  let last: string | undefined;
  // The visual viewport also reports while things merely scroll: pass on real changes only.
  const sync = () => {
    const style = computeKeyboardSheetStyle(win.innerHeight, vv, side);
    const key = JSON.stringify(style) ?? '';
    if (key === last) return;
    last = key;
    onChange(style);
  };
  sync();
  vv.addEventListener('resize', sync);
  vv.addEventListener('scroll', sync);
  return () => {
    vv.removeEventListener('resize', sync);
    vv.removeEventListener('scroll', sync);
  };
}
