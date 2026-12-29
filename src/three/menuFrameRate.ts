/**
 * While the phone Menu covers the 3D view, stop drawing so the list can paint and scroll at once.
 * One frame is still drawn when lastDrawMs is -Infinity (first frame, or the canvas was just cleared).
 */
export function shouldDrawFrame(_nowMs: number, lastDrawMs: number, covered: boolean | undefined): boolean {
  return !covered || lastDrawMs === -Infinity;
}

export interface PhoneMenuOnScreen {
  isPhone: boolean;
  open: boolean;
  /** The Menu is in the page: a surface walk, for one, removes the whole top row. */
  mounted: boolean;
  sheetFolded: boolean;
  controlsFolded: boolean;
}

/** The view counts as covered only while the Menu can really be seen. */
export function menuCoversView(menu: PhoneMenuOnScreen): boolean {
  return menu.isPhone && menu.open && menu.mounted && !menu.sheetFolded && !menu.controlsFolded;
}

/** The most one skipped tick may add, so a long gap (the app in the background) is not counted twice. */
const MAX_COVERED_TICK_MS = 100;

/** Time spent covered, added up so a Real time clock can catch up once the view is drawn again. */
export function addCoveredMs(totalMs: number, sinceLastTickMs: number): number {
  return totalMs + Math.min(sinceLastTickMs, MAX_COVERED_TICK_MS);
}
