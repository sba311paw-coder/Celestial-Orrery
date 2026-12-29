export const PHONE_MIN_CLEAR_3D_FRACTION = 0.35;
export const PHONE_MENU_BAR_ONLY_DOCK_HEIGHT_PX = 68;
export const PHONE_SAFE_EDGE_PAD_LEFT = 'max(12px, env(safe-area-inset-left, 0px))';
export const PHONE_SAFE_EDGE_PAD_RIGHT = 'max(12px, env(safe-area-inset-right, 0px))';
export const PHONE_CARD_PEEK_HEIGHT_PX = 84;

export interface PhoneLayoutInput {
  viewportW: number;
  viewportH: number;
  hudTopPx: number;
  dockHeightPx: number;
  tickerHeightPx: number;
  cardPeekPx: number;
}

export interface PhoneLayoutResult {
  viewportW: number;
  viewportH: number;
  hudTopPx: number;
  effectiveDockHeightPx: number;
  tickerHeightPx: number;
  bottomReservedPx: number;
  freeHeightPx: number;
  cardPeekPx: number;
  cardTopPx: number;
  cardMaxHeightPx: number;
  clear3dHeightPx: number;
  clear3dFraction: number;
  collapseDockToMenuBarOnly: boolean;
  meetsMinClear3d: boolean;
}

function clampNonNegative(value: number, fallback: number): number {
  return Number.isFinite(value) ? Math.max(0, value) : fallback;
}

/**
 * Pure phone layout budget calculator (< 640 px wide).
 * Guarantees that:
 * 1) A selected card's title/peek row stays fully below hudTopPx.
 * 2) At least 35% of the viewport height stays clear for the 3D view.
 * 3) If the full dock + card peek would violate either rule, the dock collapses
 *    to its fixed menu bar only (Play/Pause, Go to, View).
 */
export function computePhoneLayout(input: PhoneLayoutInput): PhoneLayoutResult {
  const viewportW = clampNonNegative(input.viewportW, 390);
  const viewportH = Math.max(1, clampNonNegative(input.viewportH, 844));
  const hudTopPx = Math.min(viewportH, clampNonNegative(input.hudTopPx, 100));
  const dockHeightPx = clampNonNegative(input.dockHeightPx, 160);
  const tickerHeightPx = clampNonNegative(input.tickerHeightPx, 40);
  const cardPeekPx = clampNonNegative(input.cardPeekPx, PHONE_CARD_PEEK_HEIGHT_PX);

  const minClear3dPx = Math.ceil(viewportH * PHONE_MIN_CLEAR_3D_FRACTION);
  const fullBottomReservedPx = tickerHeightPx + dockHeightPx;
  const fullClear3dPx = viewportH - hudTopPx - fullBottomReservedPx - cardPeekPx;
  const fullCardTopPx = viewportH - fullBottomReservedPx - cardPeekPx;

  const collapseDockToMenuBarOnly =
    dockHeightPx > PHONE_MENU_BAR_ONLY_DOCK_HEIGHT_PX &&
    (fullClear3dPx < minClear3dPx || fullCardTopPx < hudTopPx);

  const effectiveDockHeightPx = collapseDockToMenuBarOnly
    ? PHONE_MENU_BAR_ONLY_DOCK_HEIGHT_PX
    : dockHeightPx;

  const bottomReservedPx = tickerHeightPx + effectiveDockHeightPx;
  const freeHeightPx = Math.max(0, viewportH - hudTopPx - bottomReservedPx);
  const effectivePeekPx = Math.min(cardPeekPx, freeHeightPx);
  const clear3dHeightPx = Math.max(0, freeHeightPx - effectivePeekPx);
  const clear3dFraction = clear3dHeightPx / viewportH;
  const cardTopPx = Math.max(hudTopPx, viewportH - bottomReservedPx - effectivePeekPx);
  const cardMaxHeightPx = Math.max(
    effectivePeekPx,
    Math.min(freeHeightPx, freeHeightPx - minClear3dPx)
  );

  return {
    viewportW,
    viewportH,
    hudTopPx,
    effectiveDockHeightPx,
    tickerHeightPx,
    bottomReservedPx,
    freeHeightPx,
    cardPeekPx: effectivePeekPx,
    cardTopPx,
    cardMaxHeightPx,
    clear3dHeightPx,
    clear3dFraction,
    collapseDockToMenuBarOnly,
    meetsMinClear3d: clear3dFraction >= PHONE_MIN_CLEAR_3D_FRACTION,
  };
}

export interface SheetHeightInput {
  contentPx: number;
  headerPx: number;
  minPx: number;
  maxPx: number;
}

/**
 * Fits a phone bottom sheet to its measured content height while staying
 * clamped between `minPx` and `maxPx` (so short cards like Sol System end
 * right after their last row with no empty space underneath).
 */
export function computeSheetHeightPx({
  contentPx,
  headerPx,
  minPx,
  maxPx,
}: SheetHeightInput): number {
  const safeMax = Number.isFinite(maxPx) ? Math.max(0, Math.round(maxPx)) : 0;
  const safeMin = Number.isFinite(minPx)
    ? Math.max(0, Math.min(safeMax, Math.round(minPx)))
    : 0;
  const safeHeader = Number.isFinite(headerPx) ? Math.max(0, Math.round(headerPx)) : 0;
  const safeContent = Number.isFinite(contentPx) ? Math.max(0, Math.round(contentPx)) : 0;
  return Math.min(safeMax, Math.max(safeMin, safeHeader + safeContent));
}

export const PHONE_SHORT_SIDE_MAX_PX = 499;
export const PHONE_MAX_WIDTH_PX = 639;
/** Unfolded foldable phones are under this on their short side; the smallest iPad is 744. */
export const FOLDABLE_SHORT_SIDE_MAX_PX = 743;

/**
 * A touch device whose screen is too small to be an iPad, such as an unfolded foldable phone.
 * The screen, not the window, so rotation and iPad split view do not change the answer.
 * src/index.css has the same rule as media queries.
 */
export function isFoldablePhoneScreen(): boolean {
  if (typeof window === 'undefined' || !window.screen || !window.matchMedia) return false;
  if (!window.matchMedia('(pointer: coarse)').matches) return false;
  return Math.min(window.screen.width, window.screen.height) <= FOLDABLE_SHORT_SIDE_MAX_PX;
}

/**
 * Single phone rule shared by layout code, hooks, and tests: at most 639 px wide,
 * or under 500 px tall (sideways phones), or an unfolded foldable phone.
 * False for iPad 744 x 1133 / 1180 x 820 and desktop 1440 x 900.
 */
export function isPhoneViewport(widthPx: number, heightPx: number): boolean {
  if (!Number.isFinite(widthPx) || !Number.isFinite(heightPx) || widthPx <= 0 || heightPx <= 0) {
    return false;
  }
  return (
    widthPx <= PHONE_MAX_WIDTH_PX || heightPx <= PHONE_SHORT_SIDE_MAX_PX || isFoldablePhoneScreen()
  );
}

export function isPhoneLandscapeViewport(widthPx: number, heightPx: number): boolean {
  return isLandscapePhone(widthPx, heightPx);
}

/**
 * Single landscape-phone rule shared across layout code, hooks, and tests:
 * true when the viewport is a phone (see isPhoneViewport) and wider than tall.
 */
export function isLandscapePhone(widthPx: number, heightPx: number): boolean {
  return isPhoneViewport(widthPx, heightPx) && widthPx > heightPx;
}

export const SIDE_PANEL_MAX_WIDTH_PX = 360;
export const SIDE_PANEL_WIDTH_FRACTION = 0.46;

/**
 * Width of the right-docked card panel on landscape phones: min(360 px, 46% of viewport width).
 */
export function computeSidePanelWidthPx(viewportW: number): number {
  if (!Number.isFinite(viewportW) || viewportW <= 0) return SIDE_PANEL_MAX_WIDTH_PX;
  return Math.round(Math.min(SIDE_PANEL_MAX_WIDTH_PX, viewportW * SIDE_PANEL_WIDTH_FRACTION));
}

export const PHONE_TWO_ROW_TOP_HEIGHT_PX = 44;
export const PHONE_TWO_ROW_LANDSCAPE_BOTTOM_HEIGHT_PX = 44;
export const PHONE_TWO_ROW_PORTRAIT_BOTTOM_HEIGHT_PX = 44;
export const PHONE_TWO_ROW_MAX_HEIGHT_FRACTION = 0.28;
export const PHONE_TWO_ROW_MIN_FREE_3D_FRACTION = 0.72;

export function computePhoneTwoRowBudget(viewportW: number, viewportH: number): {
  topRowPx: number;
  bottomRowPx: number;
  totalRowsPx: number;
  rowsFraction: number;
  free3dPx: number;
  free3dFraction: number;
} {
  const safeH = Number.isFinite(viewportH) && viewportH > 0 ? viewportH : 375;
  const isLandscape = isLandscapePhone(viewportW, safeH);
  const topRowPx = PHONE_TWO_ROW_TOP_HEIGHT_PX;
  const bottomRowPx = isLandscape
    ? PHONE_TWO_ROW_LANDSCAPE_BOTTOM_HEIGHT_PX
    : PHONE_TWO_ROW_PORTRAIT_BOTTOM_HEIGHT_PX;
  const totalRowsPx = topRowPx + bottomRowPx;
  const free3dPx = Math.max(0, safeH - totalRowsPx);
  return {
    topRowPx,
    bottomRowPx,
    totalRowsPx,
    rowsFraction: totalRowsPx / safeH,
    free3dPx,
    free3dFraction: free3dPx / safeH,
  };
}

export const LANDSCAPE_MIN_CLEAR_3D_FRACTION = 0.55;
export const LANDSCAPE_MAX_DOCK_FRACTION = 0.30;

export interface LandscapeBudgetInput {
  viewportW: number;
  viewportH: number;
  topPx: number;
  dockPx: number;
  tickerPx: number;
}

export interface LandscapeBudgetResult {
  viewportW: number;
  viewportH: number;
  topPx: number;
  tickerPx: number;
  maxDockPx: number;
  effectiveDockPx: number;
  clear3dHeightPx: number;
  clear3dFraction: number;
  meetsMinClear3d: boolean;
  dockWithinCap: boolean;
}

/**
 * Computes the open-dock vertical budget for landscape phones (e.g. 844 x 390, 932 x 430):
 * caps the open dock at min(30% of viewport height, remaining space that keeps >= 55%
 * of the viewport height clear for the 3D scene).
 */
export function computeLandscapeBudget(input: LandscapeBudgetInput): LandscapeBudgetResult {
  const viewportW = clampNonNegative(input.viewportW, 844);
  const viewportH = Math.max(1, clampNonNegative(input.viewportH, 390));
  const topPx = Math.min(viewportH, clampNonNegative(input.topPx, 52));
  const tickerPx = Math.min(viewportH, clampNonNegative(input.tickerPx, 36));
  const dockPx = clampNonNegative(input.dockPx, 160);

  const dockCapByPercentPx = Math.floor(viewportH * LANDSCAPE_MAX_DOCK_FRACTION);
  const maxAllowedForClear3dPx = Math.max(
    0,
    Math.floor(viewportH * (1 - LANDSCAPE_MIN_CLEAR_3D_FRACTION) - topPx - tickerPx)
  );
  const maxDockPx = Math.min(dockCapByPercentPx, maxAllowedForClear3dPx);
  const effectiveDockPx = Math.min(dockPx, maxDockPx);

  const clear3dHeightPx = Math.max(0, viewportH - topPx - effectiveDockPx - tickerPx);
  const clear3dFraction = clear3dHeightPx / viewportH;

  return {
    viewportW,
    viewportH,
    topPx,
    tickerPx,
    maxDockPx,
    effectiveDockPx,
    clear3dHeightPx,
    clear3dFraction,
    meetsMinClear3d: clear3dFraction >= LANDSCAPE_MIN_CLEAR_3D_FRACTION,
    dockWithinCap: effectiveDockPx <= dockCapByPercentPx,
  };
}

export interface CollapsedTabTopInput {
  viewportH: number;
  tickerTopPx: number;
  tabHeightPx: number;
  gapPx?: number;
}

/**
 * Computes the expected viewport Y coordinate of the top edge of the
 * collapsed "Show Controls" tab so it sits flush above the events bar.
 */
export function computeCollapsedTabTopPx({
  viewportH,
  tickerTopPx,
  tabHeightPx,
  gapPx = 0,
}: CollapsedTabTopInput): number {
  const safeViewportH = Number.isFinite(viewportH) ? Math.max(0, viewportH) : 0;
  const safeTickerTop = Number.isFinite(tickerTopPx)
    ? Math.max(0, Math.min(safeViewportH, tickerTopPx))
    : safeViewportH;
  const safeTabH = Number.isFinite(tabHeightPx) ? Math.max(0, tabHeightPx) : 0;
  const safeGap = Number.isFinite(gapPx) ? Math.max(0, gapPx) : 0;
  return Math.max(0, Math.round(safeTickerTop - safeGap - safeTabH));
}

/**
 * Picks the app wordmark text for phones so it never truncates with an ellipsis:
 * full "Celestial Orrery" when width allows, or "Orrery" (with full aria-label)
 * on very narrow phones (<= 375 px wide).
 */
export function resolvePhoneBrandLabel(
  viewportWidthPx: number,
  isPhone: boolean
): { text: string; ariaLabel: string } {
  if (isPhone && Number.isFinite(viewportWidthPx) && viewportWidthPx > 0 && viewportWidthPx <= 375) {
    return { text: 'Orrery', ariaLabel: 'Celestial Orrery' };
  }
  return { text: 'Celestial Orrery', ariaLabel: 'Celestial Orrery' };
}


