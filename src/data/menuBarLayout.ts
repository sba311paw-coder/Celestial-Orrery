/**
 * Pure layout helper for the fixed dock menu bar so buttons stay readable and
 * meet Apple's 44 × 44 pt minimum tap target across phone and desktop widths.
 */
export const MENU_BAR_BREAKPOINT_PX = 480;
export const MENU_BAR_MIN_BUTTON_PX = 44;
export const MENU_BAR_GAP_PX = 8;

export type MenuBarLayoutMode = 'stacked' | 'inline';

export interface MenuBarLayout {
  mode: MenuBarLayoutMode;
  gapPx: number;
  buttonMinWidthPx: number;
  perButtonWidthPx: number;
  fits: boolean;
}

/**
 * Computes whether the fixed dock menu bar renders buttons as stacked
 * (icon above short word, below 480 px) or inline (icon beside word, >= 480 px),
 * along with the equal per-button width available for `buttonCount` items.
 */
export function computeMenuBarLayout(
  barWidthPx: number,
  buttonCount: number
): MenuBarLayout {
  const safeCount = Math.max(1, Math.floor(buttonCount));
  const safeWidth = Number.isFinite(barWidthPx) ? Math.max(0, barWidthPx) : 0;
  const mode: MenuBarLayoutMode =
    safeWidth < MENU_BAR_BREAKPOINT_PX ? 'stacked' : 'inline';
  const gapPx = MENU_BAR_GAP_PX;
  const totalGapPx = gapPx * (safeCount - 1);
  const perButtonWidthPx = (safeWidth - totalGapPx) / safeCount;
  const buttonMinWidthPx = MENU_BAR_MIN_BUTTON_PX;

  return {
    mode,
    gapPx,
    buttonMinWidthPx,
    perButtonWidthPx,
    fits: perButtonWidthPx >= buttonMinWidthPx,
  };
}
