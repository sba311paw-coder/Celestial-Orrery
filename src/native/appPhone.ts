/**
 * The iPhone layout of the app. Nothing here applies to the website or to iPad.
 */
import type { Row1LayoutResult } from '../data/topBarResponsive';
import { isNativeApp } from './viewEvent';

/** iPhones are at most 440 points on their short side; the smallest iPad is 744. */
const PHONE_MAX_SHORT_SIDE_PT = 500;

/** The screen, not the window, so rotation and iPad split view do not change the answer. */
export function isAppPhone(): boolean {
  if (typeof window === 'undefined' || !window.location || !window.screen) return false;
  if (!isNativeApp()) return false;
  return Math.min(window.screen.width, window.screen.height) < PHONE_MAX_SHORT_SIDE_PT;
}

/** The camera stays in the top bar; the other utility buttons are listed in Tools. */
export const APP_PHONE_ROW1_LAYOUT: Row1LayoutResult = {
  iconsOnly: true,
  visibleUtilityIds: ['screenshot'],
  movedToToolsIds: ['shareQr', 'soundscape', 'voice'],
};

export function isAwayFromSol(view: {
  systemId: string;
  bodyId: string | null;
  moonId: string | null;
  craftId: string | null;
  galaxyView: boolean;
  starClusterView: boolean;
  voyagerView: boolean;
  voyageActive: boolean;
}): boolean {
  return (
    view.systemId !== 'solar' ||
    view.bodyId !== null ||
    view.moonId !== null ||
    view.craftId !== null ||
    view.galaxyView ||
    view.starClusterView ||
    view.voyagerView ||
    view.voyageActive
  );
}

/** The part of the screen the keyboard has not covered. */
export interface AppViewport {
  width: number;
  height: number;
  offsetTop: number;
}

const RESULTS_EDGE_PT = 8;
const RESULTS_SIDE_MARGIN_PT = 12;
const RESULTS_MAX_WIDTH_PT = 372;
const RESULTS_MIN_HEIGHT_PT = 96;

/**
 * Where the search results go. Portrait: under the box. Landscape: beside it, over the
 * full visible height, because the keyboard leaves too little room under the box.
 */
export function appSearchResultsBox(
  input: { left: number; right: number; top: number; bottom: number },
  viewport: AppViewport
): { left: number; top: number; width: number; maxHeight: number } {
  const landscape = viewport.width > viewport.height;
  const visibleBottom = viewport.offsetTop + viewport.height;
  if (landscape) {
    const left = Math.min(input.right + RESULTS_EDGE_PT, viewport.width - 200);
    const top = viewport.offsetTop + RESULTS_EDGE_PT;
    return {
      left,
      top,
      width: Math.min(RESULTS_MAX_WIDTH_PT, viewport.width - left - RESULTS_SIDE_MARGIN_PT),
      maxHeight: Math.max(RESULTS_MIN_HEIGHT_PT, viewport.height - RESULTS_EDGE_PT * 2),
    };
  }
  const width = Math.min(RESULTS_MAX_WIDTH_PT, viewport.width - RESULTS_SIDE_MARGIN_PT * 2);
  const top = input.bottom + 6;
  return {
    left: Math.max(RESULTS_SIDE_MARGIN_PT, Math.min(input.left, viewport.width - width - RESULTS_SIDE_MARGIN_PT)),
    top,
    width,
    maxHeight: Math.max(RESULTS_MIN_HEIGHT_PT, visibleBottom - top - RESULTS_EDGE_PT),
  };
}

/** A keystroke that moves the focus off the box, with the panel still open, puts it back. */
export function shouldRestoreSearchFocus(state: {
  panelOpen: boolean;
  boxHadFocus: boolean;
  boxHasFocus: boolean;
}): boolean {
  return state.panelOpen && state.boxHadFocus && !state.boxHasFocus;
}

const INFO_SIDE_MAX_WIDTH_PT = 400;
const SHEET_COLLAPSED_PT = 46;

/** The landscape info sheet: up to 40% of the width, at most 400pt. */
export function appInfoSideWidth(viewportWidth: number): number {
  return Math.min(INFO_SIDE_MAX_WIDTH_PT, Math.round(viewportWidth * 0.4));
}

/**
 * Portrait info card heights: a peek at 30% of the screen (the 'half' snap) and an
 * expanded card at 75% (the 'full' snap), never taller than the space between the bars.
 */
export function appSheetHeights(
  viewportHeight: number,
  hudTop: number,
  hudBottom: number
): { collapsed: number; half: number; full: number; freeHeight: number } {
  const freeHeight = Math.max(140, Math.round(viewportHeight - hudTop - hudBottom));
  const full = Math.min(freeHeight, Math.round(viewportHeight * 0.75));
  const half = Math.min(full, Math.round(viewportHeight * 0.3));
  return { collapsed: Math.min(SHEET_COLLAPSED_PT, half), half, full, freeHeight };
}

/**
 * The portrait card's real height: the snap height, minus how far a finger has pulled it down
 * (plus how far it has pushed it up), kept between the slim header and the expanded card.
 */
export function appSheetLiveHeight(
  snapHeightPx: number,
  dragDeltaYPx: number,
  heights: { collapsed: number; full: number }
): number {
  return Math.min(heights.full, Math.max(heights.collapsed, snapHeightPx - dragDeltaYPx));
}

/** Landscape side sheet top: 8pt under the title/button row; the back arrow is on the left, so it does not matter. */
export function appSideSheetTop(topRowBottomPx: number, hudTopPx: number): number {
  return Number.isFinite(topRowBottomPx) && topRowBottomPx > 0 ? Math.round(topRowBottomPx + 8) : hudTopPx;
}

/** Spacecraft labels look exactly like planet labels on the phone. */
export function appCraftLabelClass(): string {
  return 'px-2 py-0.5 rounded text-[11px] font-medium tracking-wide';
}

/** A spacecraft must be this big on screen before its label shows, so it cannot crowd a planet. */
const APP_CRAFT_LABEL_MIN_DIAMETER_PX = 16;

export function appCraftLabelVisible(screenDiameterPx: number, selected: boolean): boolean {
  return selected || screenDiameterPx >= APP_CRAFT_LABEL_MIN_DIAMETER_PX;
}
