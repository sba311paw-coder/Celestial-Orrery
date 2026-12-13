/**
 * Screen-space label decluttering with priority ordering, greedy non-overlapping
 * placement, optional vertical offset fallbacks, and cached label dimensions.
 *
 * Designed for 60 fps animation loops with zero per-frame DOM layout reads
 * (`getBoundingClientRect()` is never called).
 */

export interface ScreenBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface DeclutterLabelCandidate {
  id: string;
  /** Anchor screen X in CSS pixels */
  x: number;
  /** Anchor screen Y in CSS pixels */
  y: number;
  /** Cached label width in CSS pixels */
  width: number;
  /** Cached label height in CSS pixels */
  height: number;
  /** Horizontal anchor fraction: 0.5 = centered (-50%), 0 = left edge */
  anchorX?: number;
  /** Vertical anchor fraction: 1.0 = above anchor (-100%), 0.5 = centered, 0 = below anchor */
  anchorY?: number;
  /** Higher priority always wins placement */
  priority: number;
  /** Distance from camera in scene units (closer wins tie-breaks) */
  distance: number;
  /** Selected/hovered labels bypass the soft visible count cap */
  bypassCap?: boolean;
  /** Optional vertical pixel offsets to try if the primary position collides */
  fallbackOffsetY?: readonly number[];
}

export interface DeclutterPlacement {
  id: string;
  visible: boolean;
  x: number;
  y: number;
  offsetY: number;
  box: ScreenBox | null;
}

export interface DeclutterOptions {
  /** Minimum pixel clearance between any two placed label boxes (default 4) */
  paddingPx?: number;
  /** Maximum number of visible non-bypassCap labels (undefined = no cap) */
  maxVisible?: number;
  /** Optional viewport width for validating shifted fallback positions */
  viewportWidth?: number;
  /** Optional viewport height for validating shifted fallback positions */
  viewportHeight?: number;
  marginX?: number;
  marginTop?: number;
  marginBottom?: number;
}

export interface CachedLabelDimensions {
  width: number;
  height: number;
}

/**
 * Computes the screen-space bounding box of a label given its anchor and size.
 */
export function computeLabelBox(
  x: number,
  y: number,
  width: number,
  height: number,
  anchorX = 0.5,
  anchorY = 1.0
): ScreenBox {
  const left = x - width * anchorX;
  const top = y - height * anchorY;
  return {
    left,
    top,
    right: left + width,
    bottom: top + height,
  };
}

/**
 * Returns true if two screen boxes overlap when inflated by `paddingPx` on every side.
 */
export function boxesOverlapWithPadding(
  a: ScreenBox,
  b: ScreenBox,
  paddingPx = 4
): boolean {
  return !(
    a.right + paddingPx <= b.left ||
    b.right + paddingPx <= a.left ||
    a.bottom + paddingPx <= b.top ||
    b.bottom + paddingPx <= a.top
  );
}

function isBoxWithinViewport(
  box: ScreenBox,
  options: DeclutterOptions
): boolean {
  const vw = options.viewportWidth;
  const vh = options.viewportHeight;
  if (typeof vw !== 'number' || typeof vh !== 'number') return true;
  const mx = options.marginX ?? 8;
  const mt = options.marginTop ?? 42;
  const mb = options.marginBottom ?? 48;
  return (
    box.left >= mx &&
    box.right <= vw - mx &&
    box.top >= mt &&
    box.bottom <= vh - mb
  );
}

/**
 * Greedily places screen-space labels in priority order (then nearest camera distance),
 * ensuring no two visible labels overlap within `paddingPx` pixels.
 *
 * Returns a Map keyed by candidate `id` for O(1) lookup in the animation loop.
 */
export function declutterScreenLabels(
  candidates: readonly DeclutterLabelCandidate[],
  options: DeclutterOptions = {}
): Map<string, DeclutterPlacement> {
  const paddingPx = options.paddingPx ?? 4;
  const maxVisible = options.maxVisible;
  const result = new Map<string, DeclutterPlacement>();

  if (candidates.length === 0) return result;

  // Sort a shallow copy by descending priority, then ascending camera distance
  const sorted = candidates.slice().sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    if (a.distance !== b.distance) return a.distance - b.distance;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });

  const placedBoxes: ScreenBox[] = [];
  let nonBypassCount = 0;

  for (let i = 0; i < sorted.length; i++) {
    const c = sorted[i];
    const ax = c.anchorX ?? 0.5;
    const ay = c.anchorY ?? 1.0;

    if (
      !c.bypassCap &&
      typeof maxVisible === 'number' &&
      nonBypassCount >= maxVisible
    ) {
      result.set(c.id, {
        id: c.id,
        visible: false,
        x: c.x,
        y: c.y,
        offsetY: 0,
        box: null,
      });
      continue;
    }

    const offsetsToTry = c.fallbackOffsetY && c.fallbackOffsetY.length > 0
      ? [0, ...c.fallbackOffsetY]
      : [0];

    let placed = false;
    for (let oi = 0; oi < offsetsToTry.length; oi++) {
      const dy = offsetsToTry[oi];
      const box = computeLabelBox(c.x, c.y + dy, c.width, c.height, ax, ay);

      // For shifted fallbacks, keep inside viewport bounds
      if (dy !== 0 && !isBoxWithinViewport(box, options)) {
        continue;
      }

      let collides = false;
      for (let j = 0; j < placedBoxes.length; j++) {
        if (boxesOverlapWithPadding(box, placedBoxes[j], paddingPx)) {
          collides = true;
          break;
        }
      }

      if (!collides) {
        placedBoxes.push(box);
        if (!c.bypassCap) {
          nonBypassCount++;
        }
        result.set(c.id, {
          id: c.id,
          visible: true,
          x: c.x,
          y: c.y + dy,
          offsetY: dy,
          box,
        });
        placed = true;
        break;
      }
    }

    if (!placed) {
      result.set(c.id, {
        id: c.id,
        visible: false,
        x: c.x,
        y: c.y,
        offsetY: 0,
        box: null,
      });
    }
  }

  return result;
}

/**
 * Reads and caches an HTML element's intrinsic layout box once without calling
 * `getBoundingClientRect()` on every animation frame.
 */
export function getCachedLabelDimensions(
  el: HTMLElement,
  cache: WeakMap<HTMLElement, CachedLabelDimensions>,
  fallbackWidth: number,
  fallbackHeight: number
): CachedLabelDimensions {
  const existing = cache.get(el);
  if (existing) return existing;

  const w = el.offsetWidth;
  const h = el.offsetHeight;
  if (w > 4 && h > 4) {
    const dims = { width: w, height: h };
    cache.set(el, dims);
    return dims;
  }

  return { width: fallbackWidth, height: fallbackHeight };
}
