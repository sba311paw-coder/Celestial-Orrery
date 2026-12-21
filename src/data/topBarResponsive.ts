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
