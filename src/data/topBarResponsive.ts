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
 * Progression as `rowWidthPx` narrows:
 * 1. Full labels where space allows (preserving `>= 1440 px` desktop appearance).
 * 2. Icons-only compaction for Row 1 utility buttons before moving any item.
 * 3. Move Install App -> Voice -> Soundscape -> Share QR -> Screenshot (last first)
 *    into Tools while keeping "Celestial Orrery", Tools, and hide-labels visible.
 * 4. On a 360 px phone (`rowWidthPx <= 376 px`), only name, Tools, and hide-labels
 *    stay in Row 1, with all available utility items placed inside Tools.
 */
export function computeRow1Layout({
  rowWidthPx,
  isWideDesktop = false,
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

export const TOP_BAR_QUICK_BUTTON_IDS = ['galaxy', 'voyager', 'voyage'] as const;
export const TOP_BAR_UTILITY_ICON_IDS = ['screenshot', 'shareQr', 'voice'] as const;

/** Approximate pixel widths reserved for the 19 px semibold wordmark and breathing gap before Search. */
export const TOP_BAR_BRAND_ESTIMATE_PX = 162;
export const TOP_BAR_BRAND_GAP_PX = 18;

export interface TopBarLayoutResult {
  rowCount: 1;
  slots: TopBarSlotId[];
  searchMode: 'icon' | 'field';
  quickButtonsMode: TopBarQuickButtonsMode;
  overviewChipMode: TopBarOverviewChipMode;
  topRowUtilitiesMode: TopBarUtilitiesMode;
  pathMaxSteps: 2 | 'all';
  showSeparateSystemsRow: false;
  showSeparatePathRow: false;
  utilitiesInTools: true;
}

/**
 * Computes the single-row top bar configuration for iPad and desktop viewports.
 * Slots are always ordered left to right: app name (~19 px semibold + 18 px gap),
 * Search, "Systems" drop-down, quick buttons, system chip, utility icons,
 * inline path (Back + steps when >= 2 steps), and on the right Tools and Hide HUD.
 *
 * Folding order as width narrows:
 * 1. Utility icons (Screenshot, Share QR, Voice) fold FIRST into Tools below 1440 px
 *    (leaving ~1344 px total at 1440 px vs ~1228 px without them at 1280 px).
 * 2. Quick buttons (Galaxy, Voyager 1 & 2, A Celestial Voyage): labeled >= 1280 px,
 *    icons-only 1024-1279 px, folded into Systems menu below 1024 px.
 * 3. System overview chip: full + retro badge >= 1280 px, name-only 900-1279 px,
 *    folded into the top of the Systems menu below 900 px.
 */
export function computeTopBarLayout(widthPx: number): TopBarLayoutResult {
  const safeWidth = Number.isFinite(widthPx) ? widthPx : 1280;
  const topRowUtilitiesMode: TopBarUtilitiesMode =
    safeWidth >= 1440 ? 'icons' : 'tools';
  const quickButtonsMode: TopBarQuickButtonsMode =
    safeWidth >= 1280 ? 'labeled' : safeWidth >= 1024 ? 'icons' : 'menu';
  const overviewChipMode: TopBarOverviewChipMode =
    safeWidth >= 1280 ? 'full' : safeWidth >= 900 ? 'name-only' : 'menu';
  return {
    rowCount: 1,
    slots: ['brand', 'search', 'systems', 'path', 'tools', 'hideHud'],
    searchMode: safeWidth < 1024 ? 'icon' : 'field',
    quickButtonsMode,
    overviewChipMode,
    topRowUtilitiesMode,
    pathMaxSteps: safeWidth < 1100 ? 2 : 'all',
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
  systemChipAction?: T | null
): T[] {
  const layout = computeTopBarLayout(widthPx);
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
