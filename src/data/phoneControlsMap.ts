export type PhoneRowLocation =
  | 'top-row'
  | 'bottom-row'
  | 'menu'
  | 'more'
  | 'events';

export type PhonePreviousSurface =
  | 'top-row'
  | 'dock'
  | 'look-menu'
  | 'events-bar'
  | 'quick-buttons'
  | 'utility-icons';

export interface PhoneControlEntry {
  id: string;
  label: string;
  previousSurface: PhonePreviousSurface;
  newSurface: PhoneRowLocation;
  section?: string;
  /** Number of taps to reach this control from the default 3D screen (0 = visible directly, 1 = inside one menu/panel). */
  tapsFromScreen: 0 | 1;
  /** True when the control is also promoted directly to the top/bottom row when screen width allows. */
  promotedWhenRoom?: boolean;
  note?: string;
}

/**
 * Pure control inventory mapping every control shown on phones before 26f12
 * (top row, dock, Look menu, events bar, quick buttons, and utility icons)
 * to its exact location in the two-row phone layout.
 *
 * Every single control is reachable in at most 1 tap from the screen (0 taps
 * when directly visible in the top or bottom row, 1 tap inside Menu, More,
 * or Events).
 */
export const PHONE_CONTROLS_MAP: readonly PhoneControlEntry[] = [
  // Top row (direct)
  { id: 'brand', label: 'Orrery (Celestial Orrery)', previousSurface: 'top-row', newSurface: 'top-row', tapsFromScreen: 0, note: 'Short wordmark with full aria-label; taps reset overview.' },
  { id: 'breadcrumb', label: 'Back & location', previousSurface: 'top-row', newSurface: 'top-row', tapsFromScreen: 0, note: 'Inline in top row both sideways and upright.' },
  { id: 'search', label: 'Search', previousSurface: 'top-row', newSurface: 'top-row', tapsFromScreen: 0 },

  // Menu (merges Systems first, then Tools & utilities)
  { id: 'systems', label: 'Systems list', previousSurface: 'top-row', newSurface: 'menu', section: 'Systems', tapsFromScreen: 1 },
  { id: 'quick-solar', label: 'Sol System', previousSurface: 'quick-buttons', newSurface: 'menu', section: 'Systems', tapsFromScreen: 1 },
  { id: 'quick-galaxy', label: 'Galaxy', previousSurface: 'quick-buttons', newSurface: 'menu', section: 'Systems', tapsFromScreen: 1 },
  { id: 'quick-voyager', label: 'Voyager 1 & 2', previousSurface: 'quick-buttons', newSurface: 'menu', section: 'Systems', tapsFromScreen: 1 },
  { id: 'quick-voyage', label: 'A Celestial Voyage', previousSurface: 'quick-buttons', newSurface: 'menu', section: 'Systems', tapsFromScreen: 1 },
  { id: 'quick-archive', label: 'Archive', previousSurface: 'quick-buttons', newSurface: 'menu', section: 'Systems', tapsFromScreen: 1 },

  // Utility icons (always in Menu; Screenshot, Share QR, and Voice also appear in top row when room permits)
  { id: 'screenshot', label: 'Screenshot', previousSurface: 'utility-icons', newSurface: 'menu', section: 'Quick actions', tapsFromScreen: 1, promotedWhenRoom: true },
  { id: 'share-qr', label: 'Share QR', previousSurface: 'utility-icons', newSurface: 'menu', section: 'Quick actions', tapsFromScreen: 1, promotedWhenRoom: true },
  { id: 'voice', label: 'Voice', previousSurface: 'utility-icons', newSurface: 'menu', section: 'Quick actions', tapsFromScreen: 1, promotedWhenRoom: true },
  { id: 'soundscape', label: 'Soundscape', previousSurface: 'utility-icons', newSurface: 'menu', section: 'Quick actions', tapsFromScreen: 1 },
  { id: 'install-app', label: 'Install App', previousSurface: 'utility-icons', newSurface: 'menu', section: 'Quick actions', tapsFromScreen: 1 },
  { id: 'hide-hud', label: 'Hide HUD', previousSurface: 'top-row', newSurface: 'menu', section: 'Quick actions', tapsFromScreen: 1 },

  // Tools contents inside Menu
  { id: 'tools-epoch', label: 'Epoch (UTC)', previousSurface: 'top-row', newSurface: 'menu', section: 'Epoch', tapsFromScreen: 1 },
  { id: 'tools-discovery', label: 'Discovery', previousSurface: 'top-row', newSurface: 'menu', section: 'Analysis & Visualizations', tapsFromScreen: 1 },
  { id: 'tools-scale', label: 'Scale', previousSurface: 'top-row', newSurface: 'menu', section: 'Analysis & Visualizations', tapsFromScreen: 1 },
  { id: 'tools-potential-well', label: 'Potential Well', previousSurface: 'top-row', newSurface: 'menu', section: 'Analysis & Visualizations', tapsFromScreen: 1 },
  { id: 'tools-light-curve', label: 'Light Curve', previousSurface: 'top-row', newSurface: 'menu', section: 'Analysis & Visualizations', tapsFromScreen: 1 },
  { id: 'tools-surface-3d', label: 'Surface 3D', previousSurface: 'top-row', newSurface: 'menu', section: 'Analysis & Visualizations', tapsFromScreen: 1 },
  { id: 'tools-hz-chart', label: 'HZ Chart', previousSurface: 'top-row', newSurface: 'menu', section: 'Analysis & Visualizations', tapsFromScreen: 1 },
  { id: 'tools-black-holes', label: 'Black Holes', previousSurface: 'top-row', newSurface: 'menu', section: 'Analysis & Visualizations', tapsFromScreen: 1 },
  { id: 'tools-compare', label: 'Compare', previousSurface: 'top-row', newSurface: 'menu', section: 'Analysis & Visualizations', tapsFromScreen: 1 },
  { id: 'tools-doppler', label: 'Doppler Shift', previousSurface: 'top-row', newSurface: 'menu', section: 'Analysis & Visualizations', tapsFromScreen: 1 },
  { id: 'tools-fast-forward', label: 'Fast Forward', previousSurface: 'top-row', newSurface: 'menu', section: 'Analysis & Visualizations', tapsFromScreen: 1 },
  { id: 'tools-custom-bodies', label: 'Custom Asteroids & Comets', previousSurface: 'top-row', newSurface: 'menu', section: 'Analysis & Visualizations', tapsFromScreen: 1 },
  { id: 'tools-close-approaches', label: 'Earth Close Approaches', previousSurface: 'top-row', newSurface: 'menu', section: 'Analysis & Visualizations', tapsFromScreen: 1 },
  { id: 'tools-live-eclipse', label: 'Live Eclipse Data', previousSurface: 'top-row', newSurface: 'menu', section: 'Analysis & Visualizations', tapsFromScreen: 1 },
  { id: 'tools-transit-log', label: 'Transit & Eclipse Event Log', previousSurface: 'top-row', newSurface: 'menu', section: 'Analysis & Visualizations', tapsFromScreen: 1 },
  { id: 'tools-xr-guide', label: 'VR, AR & visionOS Setup Guide', previousSurface: 'top-row', newSurface: 'menu', section: 'Export & Reference', tapsFromScreen: 1 },
  { id: 'tools-glossary', label: 'Astronomy Glossary & Resources', previousSurface: 'top-row', newSurface: 'menu', section: 'Export & Reference', tapsFromScreen: 1 },
  { id: 'tools-star-cluster', label: 'Star Cluster', previousSurface: 'top-row', newSurface: 'menu', section: 'Export & Reference', tapsFromScreen: 1 },
  { id: 'tools-string-theory', label: 'String Theory', previousSurface: 'top-row', newSurface: 'menu', section: 'Export & Reference', tapsFromScreen: 1 },
  { id: 'tools-beyond-galaxies', label: 'Beyond the Galaxies & Horizon', previousSurface: 'top-row', newSurface: 'menu', section: 'Export & Reference', tapsFromScreen: 1 },
  { id: 'tools-share-orbit-qr', label: 'Share Orbit Path & QR Code', previousSurface: 'top-row', newSurface: 'menu', section: 'Export & Reference', tapsFromScreen: 1 },
  { id: 'tools-auto-animate', label: 'Auto-Animate Orbital Transitions', previousSurface: 'top-row', newSurface: 'menu', section: 'Export & Reference', tapsFromScreen: 1 },
  { id: 'tools-export-data', label: 'Export Orbital Data (JSON / PDF)', previousSurface: 'top-row', newSurface: 'menu', section: 'Export & Reference', tapsFromScreen: 1 },
  { id: 'tools-download-pdf', label: 'Download PDF Data Report', previousSurface: 'top-row', newSurface: 'menu', section: 'Export & Reference', tapsFromScreen: 1 },
  { id: 'tools-notes', label: 'Review & Reference Notes', previousSurface: 'top-row', newSurface: 'menu', section: 'Export & Reference', tapsFromScreen: 1 },
  { id: 'tools-exoplanet-archive', label: 'Live NASA Exoplanet Archive', previousSurface: 'top-row', newSurface: 'menu', section: 'Export & Reference', tapsFromScreen: 1 },
  { id: 'tools-shortcuts', label: 'Keyboard Shortcuts', previousSurface: 'top-row', newSurface: 'menu', section: 'Export & Reference', tapsFromScreen: 1 },
  { id: 'tools-privacy', label: 'Privacy', previousSurface: 'top-row', newSurface: 'menu', section: 'Export & Reference', tapsFromScreen: 1 },

  // Bottom row (direct: Pause, Speed, Go to, Events, More)
  { id: 'play-pause', label: 'Pause / Play', previousSurface: 'dock', newSurface: 'bottom-row', tapsFromScreen: 0 },
  { id: 'speed-time', label: 'Speed (Time menu)', previousSurface: 'dock', newSurface: 'bottom-row', tapsFromScreen: 0 },
  { id: 'go-to', label: 'Go to', previousSurface: 'dock', newSurface: 'bottom-row', tapsFromScreen: 0 },
  { id: 'events', label: 'Events', previousSurface: 'events-bar', newSurface: 'bottom-row', tapsFromScreen: 0, note: 'Opens unified Events panel.' },
  { id: 'more', label: 'More', previousSurface: 'dock', newSurface: 'bottom-row', tapsFromScreen: 0, note: 'Last button; opens View, Layers, and Look.' },

  // More panel (View, Layers, Look)
  { id: 'view', label: 'View', previousSurface: 'dock', newSurface: 'more', section: 'View', tapsFromScreen: 1 },
  { id: 'layers', label: 'Layers', previousSurface: 'dock', newSurface: 'more', section: 'Layers', tapsFromScreen: 1 },
  { id: 'look', label: 'Look', previousSurface: 'look-menu', newSurface: 'more', section: 'Look', tapsFromScreen: 1 },
  { id: 'look-lighting', label: 'Lighting & Glow', previousSurface: 'look-menu', newSurface: 'more', section: 'Look', tapsFromScreen: 1 },
  { id: 'look-surfaces', label: 'Surfaces, Sky & Stars', previousSurface: 'look-menu', newSurface: 'more', section: 'Look', tapsFromScreen: 1 },
  { id: 'look-glass', label: 'Glass style', previousSurface: 'look-menu', newSurface: 'more', section: 'Look', tapsFromScreen: 1 },

  // Events panel (replaces separate events bar on phones)
  { id: 'events-alerts', label: 'Alerts', previousSurface: 'events-bar', newSurface: 'events', section: 'Alerts', tapsFromScreen: 1 },
  { id: 'events-log', label: 'Log', previousSurface: 'events-bar', newSurface: 'events', section: 'Log & Filter', tapsFromScreen: 1 },
  { id: 'events-filter', label: 'Filter (All / Eclipses)', previousSurface: 'events-bar', newSurface: 'events', section: 'Log & Filter', tapsFromScreen: 1 },
  { id: 'events-fast-forward', label: 'Fast Forward', previousSurface: 'events-bar', newSurface: 'events', section: 'Log & Filter', tapsFromScreen: 1 },
  { id: 'events-next', label: 'Next event', previousSurface: 'events-bar', newSurface: 'events', section: 'Next event', tapsFromScreen: 1, promotedWhenRoom: true },
] as const;

export const PHONE_TOP_ROW_UTILITY_ROOM_MIN_WIDTH_PX = 700;
export const PHONE_BOTTOM_ROW_NEXT_EVENT_MIN_WIDTH_PX = 780;

/**
 * Pure helper deciding which utility icons (Screenshot, Share QR, Voice) also
 * show directly in the phone top row when width permits. They always stay
 * inside the Menu drop-down regardless of width.
 */
export function getPhoneTopRowUtilityIds(
  viewportW: number,
  isLandscape: boolean
): readonly ('screenshot' | 'shareQr' | 'voice')[] {
  if (!isLandscape || !Number.isFinite(viewportW)) return [];
  if (viewportW >= PHONE_TOP_ROW_UTILITY_ROOM_MIN_WIDTH_PX) {
    return ['screenshot', 'shareQr', 'voice'];
  }
  return [];
}

/**
 * Pure helper deciding whether the single-line "Next: ..." summary fits inline
 * inside the phone bottom row without crowding or cutting any button.
 * When false, the Next event line renders inside the Events panel.
 */
export function shouldShowNextEventInPhoneBottomRow(
  viewportW: number,
  isLandscape: boolean
): boolean {
  if (!isLandscape || !Number.isFinite(viewportW)) return false;
  return viewportW >= PHONE_BOTTOM_ROW_NEXT_EVENT_MIN_WIDTH_PX;
}
