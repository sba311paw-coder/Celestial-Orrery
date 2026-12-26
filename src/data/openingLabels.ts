/** Phones: what names show on the Sol System opening view. */

/** The longest leader line on the opening view; a name with no spot this close is hidden. */
export const OPENING_LEADER_MAX_PX = 50;
/** Zooming in closer than this fraction of the opening distance brings the spacecraft names back. */
export const CRAFT_NAMES_ZOOM_FRACTION = 0.75;

/** True until the user zooms in, or leaves the overview (a planet, a probe, another view). */
export function isPhoneOpeningLabelView(s: {
  isPhone: boolean;
  away: boolean;
  cameraDistance: number;
  openingDistance: number;
}): boolean {
  return s.isPhone && !s.away && s.cameraDistance >= s.openingDistance * CRAFT_NAMES_ZOOM_FRACTION;
}
