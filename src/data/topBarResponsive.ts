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

export interface TopBarMeasuredWidths {
  /** Measured inner width of the top row (`rowEl.clientWidth`), excluding header horizontal padding. */
  rowWidthPx?: number;
  /** Measured flex gap between top-row items in px (defaults to 8). */
  gapPx?: number;
  /** Measured width of the brand wordmark wrapper (including its right margin). */
  brandWidthPx?: number;
  /** Measured width of the search box / icon button. */
  searchWidthPx?: number;
  /** Measured width of the Systems dropdown button wrapper. */
  systemsWidthPx?: number;
  /** Measured width of the quick buttons group when labeled. */
  quickLabeledWidthPx?: number;
  /** Measured width of the quick buttons group when icons-only. */
  quickIconsWidthPx?: number;
  /** Measured width of the system overview chip when showing full retrograde count. */
  overviewChipFullWidthPx?: number;
  /** Measured width of the system overview chip when showing name-only. */
  overviewChipNameOnlyWidthPx?: number;
  /** Measured width of the Screenshot / Share QR / Voice utility icon group. */
  utilityIconsWidthPx?: number;
  /** Measured unclipped width of the full breadcrumb path box. */
  pathFullWidthPx?: number;
  /** Measured unclipped width of the collapsed parent drop-down path box. */
  pathCollapsedWidthPx?: number;
  /** Measured width of the right zone (Tools + Hide HUD). */
  rightZoneWidthPx?: number;
  /** True when the overview chip is actually rendered in the current UI state. */
  overviewChipVisible?: boolean;
}

export interface ComputeTopBarLayoutOptions {
  /** True when the navigation trail has >= 2 steps (e.g. a planet is picked) so the path box is visible. */
  hasPath?: boolean;
  /** Number of entries currently in navigation history. */
  pathSteps?: number;
  /** Longest system shortLabel to reserve room for (defaults to "Barnard's Star"). */
  longestSystemLabel?: string;
  /** Real DOM-measured widths of the top row and its items (takes priority over estimates). */
  measured?: TopBarMeasuredWidths;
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
  rowInnerWidthPx: number;
  usedWidthPx: number;
  showSeparateSystemsRow: false;
  showSeparatePathRow: false;
  utilitiesInTools: true;
}

const DEFAULT_GAP_PX = 8;
const HEADER_HORIZONTAL_PADDING_PX = 32; // px-4 on both sides on sm+
const QUICK_LABELED_WIDTH_PX = 344;
const QUICK_ICONS_WIDTH_PX = 116;
const OVERVIEW_CHIP_FULL_WIDTH_PX = 192;
const OVERVIEW_CHIP_NAME_ONLY_WIDTH_PX = 132;
const UTILITY_ICONS_WIDTH_PX = 116;
const RIGHT_ZONE_WIDTH_PX = 126; // Tools + Hide HUD
const PATH_FULL_BASE_WIDTH_PX = 232;
const PATH_EXTRA_STEP_WIDTH_PX = 96;
const PATH_COLLAPSED_WIDTH_PX = 205;

const positiveOr = (value: number | undefined, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback;

/**
 * Computes the single-row top bar configuration for iPad and desktop viewports.
 * Prefers real DOM-measured widths (`options.measured`) when provided, falling
 * back to conservative estimates before mount or in pure unit tests.
 *
 * Folding order when space is short (never cutting off Systems, path, Tools, or Hide):
 * 1. Quick buttons (Galaxy, Voyager 1 & 2, A Celestial Voyage) shrink to icons only.
 * 2. System overview chip compacts to name-only.
 * 3. Earlier path trail levels collapse into the parent drop-down ([Back] [Sol System v] > [Saturn]).
 * 4. Quick buttons fold into the Systems menu.
 * 5. Utility icons (Screenshot, Share QR, Voice) fold into Tools.
 * 6. Last resort (if still overflowing while the chip is visible): fold the chip into Systems.
 */
export function computeTopBarLayout(
  widthPx: number,
  options: ComputeTopBarLayoutOptions = {}
): TopBarLayoutResult {
  const safeWidth = Number.isFinite(widthPx) ? widthPx : 1280;
  const m = options.measured;
  const hasMeasured = Boolean(m && positiveOr(m.rowWidthPx, 0) > 0);
  const gapPx =
    m && typeof m.gapPx === 'number' && Number.isFinite(m.gapPx) && m.gapPx >= 0
      ? m.gapPx
      : DEFAULT_GAP_PX;

  const rowInnerWidthPx = Math.floor(
    positiveOr(m?.rowWidthPx, Math.max(0, safeWidth - HEADER_HORIZONTAL_PADDING_PX))
  );

  const searchMode: 'icon' | 'field' = safeWidth < 1024 ? 'icon' : 'field';
  const estSearchWidthPx =
    searchMode === 'icon'
      ? 44
      : safeWidth >= 1536
        ? 224
        : safeWidth >= 1280
          ? 184
          : 144;

  const brandW = positiveOr(m?.brandWidthPx, TOP_BAR_BRAND_ESTIMATE_PX + TOP_BAR_BRAND_GAP_PX);
  const searchW = positiveOr(m?.searchWidthPx, estSearchWidthPx);
  const systemsReservedWidthPx = Math.ceil(
    positiveOr(m?.systemsWidthPx, estimateSystemsButtonWidthPx(options.longestSystemLabel))
  );
  const rightZoneW = positiveOr(m?.rightZoneWidthPx, RIGHT_ZONE_WIDTH_PX);
  const utilityIconsW = positiveOr(m?.utilityIconsWidthPx, UTILITY_ICONS_WIDTH_PX);
  const quickLabeledW = positiveOr(m?.quickLabeledWidthPx, QUICK_LABELED_WIDTH_PX);
  const quickIconsW = positiveOr(m?.quickIconsWidthPx, QUICK_ICONS_WIDTH_PX);
  const chipFullW = positiveOr(m?.overviewChipFullWidthPx, OVERVIEW_CHIP_FULL_WIDTH_PX);
  const chipNameOnlyW = positiveOr(
    m?.overviewChipNameOnlyWidthPx,
    OVERVIEW_CHIP_NAME_ONLY_WIDTH_PX
  );

  const pathSteps = options.pathSteps ?? (options.hasPath ? 2 : 1);
  const hasPath = Boolean(options.hasPath || pathSteps >= 2);
  const chipVisible = m?.overviewChipVisible ?? !hasPath;

  const pathFullW = hasPath
    ? Math.ceil(
        positiveOr(
          m?.pathFullWidthPx,
          PATH_FULL_BASE_WIDTH_PX + Math.max(0, pathSteps - 2) * PATH_EXTRA_STEP_WIDTH_PX
        )
      )
    : 0;
  const pathCollapsedW = hasPath
    ? Math.ceil(positiveOr(m?.pathCollapsedWidthPx, PATH_COLLAPSED_WIDTH_PX))
    : 0;

  // Fixed items: brand | middle(search, systems) | rightZone => 3 inter-item gaps
  const measureCandidate = (
    utilities: TopBarUtilitiesMode,
    quick: TopBarQuickButtonsMode,
    chip: TopBarOverviewChipMode,
    path: TopBarPathMode
  ): number => {
    let total = brandW + searchW + systemsReservedWidthPx + rightZoneW + gapPx * 3;
    if (quick === 'labeled') total += quickLabeledW + gapPx;
    else if (quick === 'icons') total += quickIconsW + gapPx;
    if (chipVisible) {
      if (chip === 'full') total += chipFullW + gapPx;
      else if (chip === 'name-only') total += chipNameOnlyW + gapPx;
    }
    if (utilities === 'icons') total += utilityIconsW + gapPx;
    if (hasPath) {
      total += (path === 'collapsed-parent' ? pathCollapsedW : pathFullW) + gapPx;
    }
    return Math.ceil(total);
  };

  let topRowUtilitiesMode: TopBarUtilitiesMode = 'icons';
  let quickButtonsMode: TopBarQuickButtonsMode = 'labeled';
  let overviewChipMode: TopBarOverviewChipMode = 'full';
  let pathMode: TopBarPathMode = 'full';
  let usedWidthPx = 0;

  if (!hasPath && !hasMeasured) {
    // Pure estimate mode without path (preserves desktop/iPad first-screen breakpoints).
    if (safeWidth < 900) {
      topRowUtilitiesMode = 'tools';
      quickButtonsMode = 'menu';
      overviewChipMode = 'menu';
    } else if (safeWidth < 1024) {
      topRowUtilitiesMode = 'tools';
      quickButtonsMode = 'menu';
      overviewChipMode = 'name-only';
    } else {
      const candidates: Array<{
        utilities: TopBarUtilitiesMode;
        quick: TopBarQuickButtonsMode;
        chip: TopBarOverviewChipMode;
      }> = [
        { utilities: 'icons', quick: 'labeled', chip: 'full' },
        { utilities: 'icons', quick: 'icons', chip: 'full' },
        { utilities: 'icons', quick: 'icons', chip: 'name-only' },
        { utilities: 'icons', quick: 'menu', chip: 'name-only' },
        { utilities: 'tools', quick: 'menu', chip: 'name-only' },
        { utilities: 'tools', quick: 'menu', chip: 'menu' },
      ];
      const chosen =
        candidates.find(
          (c) => measureCandidate(c.utilities, c.quick, c.chip, 'full') <= rowInnerWidthPx
        ) ?? candidates[candidates.length - 1];
      topRowUtilitiesMode = chosen.utilities;
      quickButtonsMode = chosen.quick;
      overviewChipMode = chosen.chip;
    }
    usedWidthPx = measureCandidate(
      topRowUtilitiesMode,
      quickButtonsMode,
      overviewChipMode,
      pathMode
    );
  } else if (safeWidth < 900 && !hasMeasured) {
    topRowUtilitiesMode = 'tools';
    quickButtonsMode = 'menu';
    overviewChipMode = 'menu';
    pathMode = hasPath ? 'collapsed-parent' : 'full';
    usedWidthPx = measureCandidate(
      topRowUtilitiesMode,
      quickButtonsMode,
      overviewChipMode,
      pathMode
    );
  } else {
    // Strict folding order:
    // 1. All fit
    // 2. Shrink quick buttons (Galaxy, Voyager 1 & 2, A Celestial Voyage) to icons only
    // 3. Compact system overview chip to name-only
    // 4. Collapse earlier trail levels into parent drop-down
    // 5. Fold quick buttons into Systems menu
    // 6. Fold icons (Screenshot, Share QR, Voice) into Tools (last)
    // 7. Final fallback: fold chip into Systems menu if still overflowing
    const candidates: Array<{
      utilities: TopBarUtilitiesMode;
      quick: TopBarQuickButtonsMode;
      chip: TopBarOverviewChipMode;
      path: TopBarPathMode;
    }> = [
      { utilities: 'icons', quick: 'labeled', chip: 'full', path: 'full' },
      { utilities: 'icons', quick: 'icons', chip: 'full', path: 'full' },
    ];
    if (chipVisible) {
      candidates.push({
        utilities: 'icons',
        quick: 'icons',
        chip: 'name-only',
        path: 'full',
      });
    }
    if (hasPath) {
      candidates.push({
        utilities: 'icons',
        quick: 'icons',
        chip: chipVisible ? 'name-only' : 'full',
        path: 'collapsed-parent',
      });
    }
    candidates.push({
      utilities: 'icons',
      quick: 'menu',
      chip: chipVisible ? 'name-only' : 'full',
      path: hasPath ? 'collapsed-parent' : 'full',
    });
    candidates.push({
      utilities: 'tools',
      quick: 'menu',
      chip: chipVisible ? 'name-only' : 'full',
      path: hasPath ? 'collapsed-parent' : 'full',
    });
    if (chipVisible) {
      candidates.push({
        utilities: 'tools',
        quick: 'menu',
        chip: 'menu',
        path: hasPath ? 'collapsed-parent' : 'full',
      });
    }

    let chosen = candidates[candidates.length - 1];
    let chosenWidth = measureCandidate(
      chosen.utilities,
      chosen.quick,
      chosen.chip,
      chosen.path
    );
    for (const candidate of candidates) {
      const w = measureCandidate(
        candidate.utilities,
        candidate.quick,
        candidate.chip,
        candidate.path
      );
      if (w <= rowInnerWidthPx) {
        chosen = candidate;
        chosenWidth = w;
        break;
      }
    }

    topRowUtilitiesMode = chosen.utilities;
    quickButtonsMode = chosen.quick;
    overviewChipMode = chipVisible ? chosen.chip : safeWidth < 900 ? 'menu' : safeWidth < 1280 ? 'name-only' : 'full';
    pathMode = hasPath ? chosen.path : 'full';
    usedWidthPx = chosenWidth;
  }

  const pathReservedWidthPx = !hasPath
    ? 0
    : pathMode === 'collapsed-parent'
      ? pathCollapsedW
      : pathFullW;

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
    rowInnerWidthPx,
    usedWidthPx,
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
