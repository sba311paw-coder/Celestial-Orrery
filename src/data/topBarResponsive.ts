export type TopRow1UtilityId =
  | 'screenshot'
  | 'shareQr'
  | 'soundscape'
  | 'voice'
  | 'installApp';

/**
 * Order in which Row 1 utility controls overflow into the Tools menu as space
 * tightens: last-first from right to left across Screenshot, Share QR,
 * Soundscape, Voice, Install App.
 */
export const TOP_ROW1_OVERFLOW_ORDER: readonly TopRow1UtilityId[] = [
  'installApp',
  'voice',
  'soundscape',
  'shareQr',
  'screenshot',
];

export const TOP_ROW1_DISPLAY_ORDER: readonly TopRow1UtilityId[] = [
  'screenshot',
  'shareQr',
  'soundscape',
  'voice',
  'installApp',
];

export interface Row1UtilitySpec {
  id: TopRow1UtilityId;
  iconOnlyWidthPx: number;
  withLabelWidthPx: number;
}

export interface ComputeRow1LayoutInput {
  rowWidthPx: number;
  isWideDesktop?: boolean;
  isPhone?: boolean;
  hasInstallButton: boolean;
  activeToolsCount?: number;
  zenMode?: boolean;
  soundscapeAudible?: boolean;
  isVoiceListening?: boolean;
  screenshotSaved?: boolean;
  isCoarsePointer?: boolean;
}

export interface Row1LayoutResult {
  iconsOnly: boolean;
  visibleUtilityIds: TopRow1UtilityId[];
  movedToToolsIds: TopRow1UtilityId[];
}

/**
 * Computes which Row 1 utilities stay visible vs show icons-only vs move into the
 * Tools menu based strictly on Row 1's own measured container width (`rowWidthPx`).
 *
 * On phones (portrait AND landscape), all utility controls move into the Tools
 * menu so the slim top row keeps only the app name, Search, Systems, back chevron
 * (in landscape), and Tools.
 */
export function computeRow1Layout({
  rowWidthPx,
  isWideDesktop = false,
  isPhone = false,
  hasInstallButton,
  activeToolsCount = 0,
  zenMode = false,
  soundscapeAudible = false,
  isVoiceListening = false,
  screenshotSaved = false,
  isCoarsePointer = false,
}: ComputeRow1LayoutInput): Row1LayoutResult {
  const activeCandidates: TopRow1UtilityId[] = TOP_ROW1_DISPLAY_ORDER.filter(
    (id) => id !== 'installApp' || hasInstallButton
  );

  if (isPhone) {
    return {
      iconsOnly: true,
      visibleUtilityIds: [],
      movedToToolsIds: activeCandidates,
    };
  }

  // On wide desktop (>= 1420 px), Row 1 keeps its existing desktop look (Screenshot, Voice,
  // Install App labeled; Share QR and Soundscape icon-only until 2xl) unless constrained.
  if (isWideDesktop || !Number.isFinite(rowWidthPx) || rowWidthPx <= 0) {
    return {
      iconsOnly: false,
      visibleUtilityIds: activeCandidates,
      movedToToolsIds: [],
    };
  }

  const iconOnlyW = isCoarsePointer ? 44 : 36;
  const brandReservedPx = rowWidthPx < 480 ? 118 : 128;
  const toolsReservedPx = rowWidthPx < 480 || activeToolsCount > 0 ? 96 : 80;
  const zenReservedPx = zenMode ? 104 : isCoarsePointer ? 44 : rowWidthPx < 480 ? 42 : 36;
  const minBreathingGapPx = rowWidthPx < 480 ? 56 : 44; // room between brand and right utility cluster + safety margin
  const fixedReservedPx = brandReservedPx + toolsReservedPx + zenReservedPx + minBreathingGapPx;
  const availableForUtilities = Math.max(0, rowWidthPx - fixedReservedPx);

  const specs: Record<TopRow1UtilityId, Row1UtilitySpec> = {
    screenshot: {
      id: 'screenshot',
      iconOnlyWidthPx: iconOnlyW,
      withLabelWidthPx: screenshotSaved ? 78 : 98,
    },
    shareQr: {
      id: 'shareQr',
      iconOnlyWidthPx: iconOnlyW,
      withLabelWidthPx: 84,
    },
    soundscape: {
      id: 'soundscape',
      iconOnlyWidthPx: soundscapeAudible ? (isCoarsePointer ? 68 : 62) : iconOnlyW,
      withLabelWidthPx: soundscapeAudible ? 128 : 106,
    },
    voice: {
      id: 'voice',
      iconOnlyWidthPx: iconOnlyW,
      withLabelWidthPx: isVoiceListening ? 94 : 68,
    },
    installApp: {
      id: 'installApp',
      iconOnlyWidthPx: iconOnlyW,
      withLabelWidthPx: 98,
    },
  };

  const gapPx = isCoarsePointer ? 8 : 6;
  const measureGroup = (ids: readonly TopRow1UtilityId[], labeled: boolean): number => {
    if (ids.length === 0) return 0;
    let total = 0;
    for (const id of ids) {
      total += labeled ? specs[id].withLabelWidthPx : specs[id].iconOnlyWidthPx;
    }
    total += ids.length * gapPx;
    return total;
  };

  // Step 1: Try showing full labels across all utility buttons
  if (measureGroup(activeCandidates, true) <= availableForUtilities) {
    return {
      iconsOnly: false,
      visibleUtilityIds: activeCandidates,
      movedToToolsIds: [],
    };
  }

  // Step 2: Compact to icons-only first while keeping every utility button in Row 1
  if (measureGroup(activeCandidates, false) <= availableForUtilities) {
    return {
      iconsOnly: true,
      visibleUtilityIds: activeCandidates,
      movedToToolsIds: [],
    };
  }

  // Step 3: Move utility items into Tools in last-first order until remaining fit
  const visibleSet = new Set<TopRow1UtilityId>(activeCandidates);
  for (const id of TOP_ROW1_OVERFLOW_ORDER) {
    if (!visibleSet.has(id)) continue;
    if (measureGroup(activeCandidates.filter((c) => visibleSet.has(c)), false) <= availableForUtilities) {
      break;
    }
    visibleSet.delete(id);
  }

  const visibleUtilityIds = activeCandidates.filter((id) => visibleSet.has(id));
  const movedToToolsIds = activeCandidates.filter((id) => !visibleSet.has(id));

  return {
    iconsOnly: true,
    visibleUtilityIds,
    movedToToolsIds,
  };
}

export type TopBarSlotId =
  | 'brand'
  | 'search'
  | 'systems'
  | 'path'
  | 'tools'
  | 'hideHud';

export type TopBarQuickButtonsMode = 'labeled' | 'icons' | 'menu';
export type TopBarOverviewChipMode = 'full' | 'name-only' | 'menu';
export type TopBarUtilitiesMode = 'icons' | 'tools';
export type TopBarPathMode = 'full' | 'collapsed-parent';

export const TOP_BAR_QUICK_BUTTON_IDS = ['galaxy', 'voyager', 'voyage'] as const;
export const TOP_BAR_UTILITY_ICON_IDS = ['screenshot', 'shareQr', 'voice'] as const;

/** Approximate pixel widths reserved for the 19 px semibold wordmark and breathing gap before Search. */
export const TOP_BAR_BRAND_ESTIMATE_PX = 162;
export const TOP_BAR_BRAND_GAP_PX = 18;
/** Longest built-in system shortLabel ("Barnard's Star"). */
export const DEFAULT_LONGEST_SYSTEM_SHORT_LABEL = "Barnard's Star";

/**
 * Conservative pixel width for the desktop/iPad "Systems: <label>" button at 13 px
 * medium font plus padding, gap, and chevron so the label never truncates with an ellipsis.
 */
export function estimateSystemsButtonWidthPx(
  systemShortLabel: string = DEFAULT_LONGEST_SYSTEM_SHORT_LABEL
): number {
  const fullLabel = `Systems: ${systemShortLabel}`;
  // ~7.2 px per glyph at 13 px font-medium + 20 px horizontal padding + 12 px chevron + 6 px gap + 6 px safety buffer
  return Math.ceil(fullLabel.length * 7.2 + 44);
}

export interface ComputeTopBarLayoutOptions {
  /** True when the navigation trail has >= 2 steps (e.g. a planet is picked) so the path box is visible. */
  hasPath?: boolean;
  /** Number of entries currently in navigation history. */
  pathSteps?: number;
  /** Longest system shortLabel to reserve room for (defaults to "Barnard's Star"). */
  longestSystemLabel?: string;
}

export interface TopBarLayoutResult {
  rowCount: 1;
  slots: TopBarSlotId[];
  searchMode: 'icon' | 'field';
  quickButtonsMode: TopBarQuickButtonsMode;
  overviewChipMode: TopBarOverviewChipMode;
  topRowUtilitiesMode: TopBarUtilitiesMode;
  pathMode: TopBarPathMode;
  pathMaxSteps: 2 | 'all';
  systemsReservedWidthPx: number;
  pathReservedWidthPx: number;
  showSeparateSystemsRow: false;
  showSeparatePathRow: false;
  utilitiesInTools: true;
}

const QUICK_LABELED_WIDTH_PX = 344;
const QUICK_ICONS_WIDTH_PX = 116;
const OVERVIEW_CHIP_FULL_WIDTH_PX = 192;
const OVERVIEW_CHIP_NAME_ONLY_WIDTH_PX = 132;
const UTILITY_ICONS_WIDTH_PX = 116;
const RIGHT_ZONE_WIDTH_PX = 126; // Tools + Hide HUD
const OUTER_PADDING_AND_GAPS_PX = 80;
const PATH_FULL_BASE_WIDTH_PX = 232;
const PATH_EXTRA_STEP_WIDTH_PX = 96;
const PATH_COLLAPSED_WIDTH_PX = 205;

/**
 * Computes the single-row top bar configuration for iPad and desktop viewports.
 * Reserves the full width of the "Systems: <longest label>" button and, when a
 * body is picked (`hasPath`), counts the path box width too.
 *
 * Folding order when space is short (never truncating Systems or path):
 * 1. Utility icons (Screenshot, Share QR, Voice) fold FIRST into Tools.
 * 2. Quick buttons (Galaxy, Voyager 1 & 2, A Celestial Voyage) compact to icons
 *    or fold into the Systems menu.
 * 3. System overview chip compacts to name-only or folds into Systems below 900 px.
 * 4. If the path trail still exceeds the remaining width, earlier levels collapse
 *    into a parent drop-down ([Back] [Sol System v] > [Earth]).
 */
export function computeTopBarLayout(
  widthPx: number,
  options: ComputeTopBarLayoutOptions = {}
): TopBarLayoutResult {
  const safeWidth = Number.isFinite(widthPx) ? widthPx : 1280;
  const searchMode: 'icon' | 'field' = safeWidth < 1024 ? 'icon' : 'field';
  const searchWidthPx =
    searchMode === 'icon'
      ? 44
      : safeWidth >= 1536
        ? 224
        : safeWidth >= 1280
          ? 184
          : 144;

  const systemsReservedWidthPx = estimateSystemsButtonWidthPx(options.longestSystemLabel);
  const pathSteps = options.pathSteps ?? (options.hasPath ? 2 : 1);
  const hasPath = Boolean(options.hasPath || pathSteps >= 2);
  const fullPathWidthPx = hasPath
    ? PATH_FULL_BASE_WIDTH_PX + Math.max(0, pathSteps - 2) * PATH_EXTRA_STEP_WIDTH_PX
    : 0;
  const collapsedPathWidthPx = hasPath ? PATH_COLLAPSED_WIDTH_PX : 0;

  const fixedWidthPx =
    TOP_BAR_BRAND_ESTIMATE_PX +
    TOP_BAR_BRAND_GAP_PX +
    searchWidthPx +
    systemsReservedWidthPx +
    RIGHT_ZONE_WIDTH_PX +
    OUTER_PADDING_AND_GAPS_PX;
  const availablePx = Math.max(0, safeWidth - fixedWidthPx);

  let topRowUtilitiesMode: TopBarUtilitiesMode = 'icons';
  let quickButtonsMode: TopBarQuickButtonsMode = 'labeled';
  let overviewChipMode: TopBarOverviewChipMode = 'full';
  let pathMode: TopBarPathMode = 'full';
  let pathReservedWidthPx = fullPathWidthPx;

  if (!hasPath) {
    // No body picked: overview chip sits in the row when >= 900 px.
    if (safeWidth < 900) {
      topRowUtilitiesMode = 'tools';
      quickButtonsMode = 'menu';
      overviewChipMode = 'menu';
    } else if (safeWidth < 1024) {
      topRowUtilitiesMode = 'tools';
      quickButtonsMode = 'menu';
      overviewChipMode = 'name-only';
    } else if (
      UTILITY_ICONS_WIDTH_PX + QUICK_LABELED_WIDTH_PX + OVERVIEW_CHIP_FULL_WIDTH_PX <=
      availablePx
    ) {
      topRowUtilitiesMode = 'icons';
      quickButtonsMode = 'labeled';
      overviewChipMode = 'full';
    } else if (QUICK_LABELED_WIDTH_PX + OVERVIEW_CHIP_FULL_WIDTH_PX <= availablePx) {
      // Fold utility icons first.
      topRowUtilitiesMode = 'tools';
      quickButtonsMode = 'labeled';
      overviewChipMode = 'full';
    } else if (QUICK_ICONS_WIDTH_PX + OVERVIEW_CHIP_FULL_WIDTH_PX <= availablePx) {
      // Keep Systems full label intact by folding quick buttons to icons-only.
      topRowUtilitiesMode = 'tools';
      quickButtonsMode = 'icons';
      overviewChipMode = 'full';
    } else if (QUICK_ICONS_WIDTH_PX + OVERVIEW_CHIP_NAME_ONLY_WIDTH_PX <= availablePx) {
      topRowUtilitiesMode = 'tools';
      quickButtonsMode = 'icons';
      overviewChipMode = 'name-only';
    } else {
      topRowUtilitiesMode = 'tools';
      quickButtonsMode = 'menu';
      overviewChipMode = OVERVIEW_CHIP_NAME_ONLY_WIDTH_PX <= availablePx ? 'name-only' : 'menu';
    }
  } else {
    // Body picked: system chip is hidden (body card shows instead), so budget goes to path box.
    overviewChipMode = safeWidth < 900 ? 'menu' : safeWidth < 1280 ? 'name-only' : 'full';
    if (UTILITY_ICONS_WIDTH_PX + QUICK_LABELED_WIDTH_PX + fullPathWidthPx <= availablePx) {
      topRowUtilitiesMode = 'icons';
      quickButtonsMode = 'labeled';
      pathMode = 'full';
      pathReservedWidthPx = fullPathWidthPx;
    } else if (QUICK_LABELED_WIDTH_PX + fullPathWidthPx <= availablePx) {
      // Fold utility icons first into Tools.
      topRowUtilitiesMode = 'tools';
      quickButtonsMode = 'labeled';
      pathMode = 'full';
      pathReservedWidthPx = fullPathWidthPx;
    } else if (QUICK_LABELED_WIDTH_PX + collapsedPathWidthPx <= availablePx) {
      // Fold utility icons and collapse earlier path levels into a parent drop-down.
      topRowUtilitiesMode = 'tools';
      quickButtonsMode = 'labeled';
      pathMode = 'collapsed-parent';
      pathReservedWidthPx = collapsedPathWidthPx;
    } else if (QUICK_ICONS_WIDTH_PX + collapsedPathWidthPx <= availablePx) {
      // Fold quick buttons down to make room for the collapsed path box.
      topRowUtilitiesMode = 'tools';
      quickButtonsMode = 'menu';
      pathMode = 'collapsed-parent';
      pathReservedWidthPx = collapsedPathWidthPx;
    } else {
      topRowUtilitiesMode = 'tools';
      quickButtonsMode = 'menu';
      pathMode = 'collapsed-parent';
      pathReservedWidthPx = collapsedPathWidthPx;
    }
  }

  return {
    rowCount: 1,
    slots: ['brand', 'search', 'systems', 'path', 'tools', 'hideHud'],
    searchMode,
    quickButtonsMode,
    overviewChipMode,
    topRowUtilitiesMode,
    pathMode,
    pathMaxSteps: pathMode === 'collapsed-parent' || safeWidth < 1100 ? 2 : 'all',
    systemsReservedWidthPx,
    pathReservedWidthPx,
    showSeparateSystemsRow: false,
    showSeparatePathRow: false,
    utilitiesInTools: true,
  };
}

/**
 * Filters overflow navigation actions for the desktop/iPad Systems menu so items
 * already visible in the top row are never listed twice, while folded items stay
 * reachable inside the menu (with the folded system chip placed first).
 */
export function filterDesktopSystemsMenuActions<T extends { id: string }>(
  actions: readonly T[],
  widthPx: number,
  systemChipAction?: T | null,
  options?: ComputeTopBarLayoutOptions
): T[] {
  const layout = computeTopBarLayout(widthPx, options);
  const quickInRow = layout.quickButtonsMode !== 'menu';
  const quickIdSet = new Set<string>(TOP_BAR_QUICK_BUTTON_IDS);
  const filtered = actions.filter((action) => {
    if (quickInRow && quickIdSet.has(action.id)) {
      return false;
    }
    return true;
  });
  if (layout.overviewChipMode === 'menu' && systemChipAction) {
    return [systemChipAction, ...filtered];
  }
  return filtered;
}
