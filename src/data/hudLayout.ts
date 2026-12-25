export type HudLayoutMode = 'phone-sheet' | 'tablet-single' | 'desktop';

export type HudSheetSnap = 'collapsed' | 'peek' | 'half' | 'full';

export const HUD_PHONE_MAX_WIDTH = 639;
export const HUD_SHORT_MAX_HEIGHT = 499;
export const HUD_TABLET_MAX_WIDTH = 1023;
export const HUD_DESKTOP_MIN_WIDTH = 1024;

export const HUD_SHEET_COLLAPSED_HEIGHT_PX = 46;
export const HUD_SHEET_PEEK_EXTRA_HEIGHT_PX = 84;
export const HUD_PANEL_TRANSITION_MS = 200;

export interface HudLayoutRule {
  widthPx: number;
  heightPx?: number;
  mode: HudLayoutMode;
  useBottomSheet: boolean;
  singleExpandedPanel: boolean;
  desktopOffsetsPreserved: boolean;
}

export function isShortViewport(heightPx?: number): boolean {
  return typeof heightPx === 'number' && Number.isFinite(heightPx) && heightPx > 0 && heightPx <= HUD_SHORT_MAX_HEIGHT;
}

/**
 * Pure responsive layout classification for HUD info panels:
 * - < 640 px wide OR < 500 px tall (sideways phones): phone bottom sheet (one expanded panel + title chips above)
 * - 640–1023 px (and >= 500 px tall): tablet left/right cards, single expanded panel at a time
 * - >= 1024 px (and >= 500 px tall): desktop left + right panel columns simultaneously
 */
export function getHudLayout(widthPx: number, heightPx?: number): HudLayoutRule {
  const safeWidth = Number.isFinite(widthPx) ? Math.max(0, widthPx) : HUD_DESKTOP_MIN_WIDTH;
  if (safeWidth < 640 || isShortViewport(heightPx)) {
    return {
      widthPx: safeWidth,
      heightPx,
      mode: 'phone-sheet',
      useBottomSheet: true,
      singleExpandedPanel: true,
      desktopOffsetsPreserved: false,
    };
  }
  if (safeWidth < HUD_DESKTOP_MIN_WIDTH) {
    return {
      widthPx: safeWidth,
      heightPx,
      mode: 'tablet-single',
      useBottomSheet: false,
      singleExpandedPanel: true,
      desktopOffsetsPreserved: false,
    };
  }
  return {
    widthPx: safeWidth,
    heightPx,
    mode: 'desktop',
    useBottomSheet: false,
    singleExpandedPanel: false,
    desktopOffsetsPreserved: true,
  };
}

export interface HudSheetHeights {
  freeHeight: number;
  collapsed: number;
  peek: number;
  half: number;
  full: number;
}

export function computeHudSheetHeights(
  viewportHeightPx: number,
  hudTopPx: number,
  hudBottomPx: number
): HudSheetHeights {
  const safeViewport = Number.isFinite(viewportHeightPx) ? Math.max(240, viewportHeightPx) : 844;
  const safeTop = Number.isFinite(hudTopPx) ? Math.max(0, hudTopPx) : 128;
  const safeBottom = Number.isFinite(hudBottomPx) ? Math.max(0, hudBottomPx) : 68;
  const minFree = safeViewport < 500 ? 96 : 140;
  const freeHeight = Math.max(minFree, Math.round(safeViewport - safeTop - safeBottom));
  const collapsed = Math.min(HUD_SHEET_COLLAPSED_HEIGHT_PX, freeHeight);
  const peek = Math.min(
    freeHeight,
    Math.max(collapsed, collapsed + HUD_SHEET_PEEK_EXTRA_HEIGHT_PX)
  );
  const half = Math.min(
    freeHeight,
    Math.max(peek, collapsed + (safeViewport < 500 ? 44 : 72), Math.round(freeHeight * 0.5))
  );
  return {
    freeHeight,
    collapsed,
    peek,
    half,
    full: freeHeight,
  };
}

export function getSnapHeightPx(snap: HudSheetSnap, heights: HudSheetHeights): number {
  switch (snap) {
    case 'collapsed':
      return heights.collapsed;
    case 'peek':
      return heights.peek;
    case 'half':
      return heights.half;
    case 'full':
      return heights.full;
  }
}

export function computeHudSheetTranslateYPx(
  snap: HudSheetSnap,
  heights: HudSheetHeights,
  dragDeltaY = 0
): number {
  const targetHeight = getSnapHeightPx(snap, heights);
  const baseTranslateY = Math.max(0, heights.full - targetHeight);
  const minTranslate = 0;
  const maxTranslate = Math.max(0, heights.full - heights.collapsed);
  return Math.min(maxTranslate, Math.max(minTranslate, baseTranslateY + dragDeltaY));
}

export function resolveNextSnapOnTitleTap(current: HudSheetSnap): HudSheetSnap {
  if (current === 'collapsed' || current === 'peek') return 'half';
  if (current === 'half') return 'full';
  return 'collapsed';
}

export function resolveNextSnapOnDrag(
  startSnap: HudSheetSnap,
  deltaY: number,
  velocityYPxPerMs: number,
  heights: HudSheetHeights
): HudSheetSnap {
  const startHeight = getSnapHeightPx(startSnap, heights);
  const projectedHeight = Math.min(
    heights.full,
    Math.max(heights.collapsed, startHeight - deltaY - velocityYPxPerMs * 110)
  );

  const candidates: Array<{ snap: HudSheetSnap; height: number }> = [
    { snap: 'collapsed', height: heights.collapsed },
    { snap: 'peek', height: heights.peek },
    { snap: 'half', height: heights.half },
    { snap: 'full', height: heights.full },
  ];

  let best = candidates[0];
  let bestDist = Infinity;
  for (const c of candidates) {
    const d = Math.abs(c.height - projectedHeight);
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return best.snap;
}

export function getHudPanelTransitionMs(reducedMotion: boolean): number {
  return reducedMotion ? 0 : HUD_PANEL_TRANSITION_MS;
}

/**
 * Resolves which single panel ID should be expanded below 1024 px.
 * When new panel IDs appear, the most recently opened non-telemetry panel (or newly added panel)
 * automatically becomes active and all other open panels shrink to clickable chips.
 */
export function resolveNextActivePanelId(params: {
  openIds: string[];
  prevOpenIds: string[];
  currentActiveId: string | null;
}): string | null {
  const { openIds, prevOpenIds, currentActiveId } = params;
  if (openIds.length === 0) return null;

  const prevSet = new Set(prevOpenIds);
  const newlyOpened = openIds.filter((id) => !prevSet.has(id));
  if (newlyOpened.length > 0) {
    const nonTelemetryNew = newlyOpened.filter((id) => id !== 'telemetry');
    return nonTelemetryNew.length > 0
      ? nonTelemetryNew[nonTelemetryNew.length - 1]
      : newlyOpened[newlyOpened.length - 1];
  }

  if (currentActiveId && openIds.includes(currentActiveId)) {
    return currentActiveId;
  }

  // Prefer keeping telemetry or first available open panel when active panel closes
  if (openIds.includes('telemetry')) return 'telemetry';
  return openIds[0];
}

export interface FitDebugSheetSnapshot {
  layout: string | null;
  snap: string | null;
  sheetHeightPx: number | null;
  bodyHeightPx: number | null;
  contentHeightPx: number | null;
  hasTransform?: boolean;
  hudTop: string;
  hudBottom: string;
}

export function formatFitDebugSheetLine(s: FitDebugSheetSnapshot): string {
  const px = (n: number | null) =>
    n === null || !Number.isFinite(n) ? 'n/a' : `${Math.round(n)}px`;
  const xform = s.hasTransform ? 'yes' : 'no';
  const card = s.layout
    ? `sheet: ${s.layout} snap=${s.snap ?? 'n/a'} h=${px(s.sheetHeightPx)} body=${px(s.bodyHeightPx)} content=${px(s.contentHeightPx)} xform=${xform}`
    : 'sheet: none';
  return `${card} hudTop=${s.hudTop || 'n/a'} hudBot=${s.hudBottom || 'n/a'}`;
}

export const SCROLL_CUE_THRESHOLD_PX = 8;
export const SCROLL_CUE_FADE_HEIGHT_PX = 16;
export const SCROLL_CUE_TOP_FADE_HEIGHT_PX = 16;
export const SCROLL_CUE_TOP_PAD_PX = 16;
export const SCROLL_CUE_BOTTOM_FADE_HEIGHT_PX = 24;
export const SCROLL_CUE_MORE_BUTTON_HEIGHT_PX = 44;
export const SCROLL_CUE_MORE_BOTTOM_OFFSET_PX = 8;
export const SCROLL_TRACK_WIDTH_PX = 3;
export const SCROLL_TRACK_RIGHT_OFFSET_PX = 4;
export const SCROLL_CUE_MORE_TRACK_GAP_PX = 12;
export const SCROLL_CUE_MORE_RIGHT_OFFSET_PX =
  SCROLL_TRACK_RIGHT_OFFSET_PX + SCROLL_TRACK_WIDTH_PX + SCROLL_CUE_MORE_TRACK_GAP_PX;
export const SCROLL_CUE_MORE_BOTTOM_PAD_PX =
  SCROLL_CUE_MORE_BUTTON_HEIGHT_PX + SCROLL_CUE_MORE_BOTTOM_OFFSET_PX;
export const SCROLL_CUE_MORE_STEP_FRACTION = 0.8;
export const SCROLL_CUE_PEEK_DISTANCE_PX = 24;
export const SCROLL_CUE_PEEK_DURATION_MS = 600;
export const SCROLL_TRACK_COLOR = 'rgba(45, 212, 191, 0.15)';
export const SCROLL_THUMB_COLOR = 'rgba(45, 212, 191, 0.8)';

export interface ScrollCueInput {
  scrollTop: number;
  clientHeight: number;
  scrollHeight: number;
  /** When true, the user has scrolled this card at least once so the corner "More below" button hides. */
  hasUserScrolled?: boolean;
}

export interface ScrollCueState {
  showBottomFade: boolean;
  showTopFade: boolean;
  showMoreButton: boolean;
}

/**
 * Pure scroll cue calculator for phone sheets and sideways side panels.
 * - Bottom fade shows whenever > 8 px of content sits below the visible viewport.
 * - "More below" corner button shows until the user scrolls the current card at least once.
 * - Top fade shows once scrolled > 8 px past the top.
 */
export function getScrollCue({
  scrollTop,
  clientHeight,
  scrollHeight,
  hasUserScrolled = false,
}: ScrollCueInput): ScrollCueState {
  const safeClient = Number.isFinite(clientHeight) ? Math.max(0, clientHeight) : 0;
  const safeScroll = Number.isFinite(scrollHeight) ? Math.max(0, scrollHeight) : 0;
  const safeTop = Number.isFinite(scrollTop) ? Math.max(0, scrollTop) : 0;

  if (safeClient <= 0 || safeScroll <= safeClient + 1) {
    return {
      showBottomFade: false,
      showTopFade: false,
      showMoreButton: false,
    };
  }

  const hiddenBelow = safeScroll - safeClient - safeTop;
  const hasMoreBelow = hiddenBelow > SCROLL_CUE_THRESHOLD_PX;
  return {
    showBottomFade: hasMoreBelow,
    showTopFade: safeTop > SCROLL_CUE_THRESHOLD_PX,
    showMoreButton: hasMoreBelow && !hasUserScrolled,
  };
}

export interface ScrollThumbMetrics {
  visible: boolean;
  thumbHeightPct: number;
  thumbTopPct: number;
}

/**
 * Computes proportional height and vertical position (%) for the always-visible
 * 3 px custom scroll track drawn on overflowing phone card bodies.
 */
export function computeScrollThumbMetrics({
  scrollTop,
  clientHeight,
  scrollHeight,
}: ScrollCueInput): ScrollThumbMetrics {
  const safeClient = Number.isFinite(clientHeight) ? Math.max(0, clientHeight) : 0;
  const safeScroll = Number.isFinite(scrollHeight) ? Math.max(0, scrollHeight) : 0;
  const safeTop = Number.isFinite(scrollTop) ? Math.max(0, scrollTop) : 0;

  if (safeClient <= 0 || safeScroll <= safeClient + 1) {
    return {
      visible: false,
      thumbHeightPct: 100,
      thumbTopPct: 0,
    };
  }

  const rawHeightPct = (safeClient / safeScroll) * 100;
  const thumbHeightPct = Math.max(12, Math.min(100, rawHeightPct));
  const maxScroll = Math.max(1, safeScroll - safeClient);
  const progress = Math.max(0, Math.min(1, safeTop / maxScroll));
  const thumbTopPct = progress * (100 - thumbHeightPct);

  return {
    visible: true,
    thumbHeightPct,
    thumbTopPct,
  };
}

export function computeScrollStepPx(
  clientHeight: number,
  fraction = SCROLL_CUE_MORE_STEP_FRACTION
): number {
  const safeClient = Number.isFinite(clientHeight) ? Math.max(0, clientHeight) : 0;
  const safeFraction = Number.isFinite(fraction) ? Math.max(0.1, Math.min(1, fraction)) : 0.8;
  return Math.max(44, Math.round(safeClient * safeFraction));
}

