/**
 * Pure guards & helpers for WebGL viewport resizing and single-pass render target safety.
 */

export interface ViewportResizeCheckParams {
  nextWidth: number;
  nextHeight: number;
  nextDpr: number;
  prevWidth: number;
  prevHeight: number;
  prevDpr: number;
  isXrPresenting: boolean;
}

/**
 * Returns true only when the canvas CSS size or pixel ratio genuinely changed
 * and we are NOT presenting in WebXR. Prevents redundant `renderer.setSize` /
 * `composer.setSize` calls that clear WebGL framebuffers and reallocate FBOs.
 */
export function shouldResizeViewport({
  nextWidth,
  nextHeight,
  nextDpr,
  prevWidth,
  prevHeight,
  prevDpr,
  isXrPresenting,
}: ViewportResizeCheckParams): boolean {
  if (isXrPresenting) return false;
  if (
    !Number.isFinite(nextWidth) ||
    !Number.isFinite(nextHeight) ||
    !Number.isFinite(nextDpr) ||
    nextWidth <= 0 ||
    nextHeight <= 0 ||
    nextDpr <= 0
  ) {
    return false;
  }
  const sizeChanged = nextWidth !== prevWidth || nextHeight !== prevHeight;
  const dprChanged = Math.abs(nextDpr - prevDpr) > 1e-4;
  return sizeChanged || dprChanged;
}

export function computeEffectiveCanvasDpr(
  isSoftwareGl: boolean,
  devicePixelRatio: number | undefined
): number {
  if (isSoftwareGl) return 1;
  const raw = typeof devicePixelRatio === 'number' && Number.isFinite(devicePixelRatio)
    ? devicePixelRatio
    : 1;
  return Math.min(Math.max(1, raw), 2);
}

/**
 * Schmitt-trigger hysteresis for thresholded boolean render switches.
 * Turns ON when `value >= enterThreshold` and stays ON until `value <= exitThreshold`.
 */
export function stepHysteresisHigh(
  current: boolean,
  value: number,
  enterThreshold: number,
  exitThreshold: number
): boolean {
  if (!Number.isFinite(value)) return current;
  return current ? value > exitThreshold : value >= enterThreshold;
}

/**
 * Schmitt-trigger hysteresis for lower-bound switches (ON when value is small).
 * Turns ON when `value <= enterThreshold` and stays ON until `value >= exitThreshold`.
 */
export function stepHysteresisLow(
  current: boolean,
  value: number,
  enterThreshold: number,
  exitThreshold: number
): boolean {
  if (!Number.isFinite(value)) return current;
  return current ? value < exitThreshold : value <= enterThreshold;
}

export type ActiveRenderPath = 'isolated' | 'composer' | 'direct';

export interface FrameStabilitySnapshot {
  frames: number;
  renderPathChanges: number;
  bloomToggleCount: number;
  resizeCount: number;
}

export interface FrameStabilityTracker {
  record: (renderPath: ActiveRenderPath, bloomEnabled: boolean) => void;
  recordResize: () => void;
  getSnapshot: () => FrameStabilitySnapshot;
  reset: () => void;
}

export function createFrameStabilityTracker(): FrameStabilityTracker {
  let frames = 0;
  let renderPathChanges = 0;
  let bloomToggleCount = 0;
  let resizeCount = 0;
  let lastPath: ActiveRenderPath | null = null;
  let lastBloom: boolean | null = null;

  return {
    record(renderPath, bloomEnabled) {
      frames++;
      if (lastPath !== null && renderPath !== lastPath) renderPathChanges++;
      if (lastBloom !== null && bloomEnabled !== lastBloom) bloomToggleCount++;
      lastPath = renderPath;
      lastBloom = bloomEnabled;
    },
    recordResize() {
      resizeCount++;
    },
    getSnapshot() {
      return { frames, renderPathChanges, bloomToggleCount, resizeCount };
    },
    reset() {
      frames = 0;
      renderPathChanges = 0;
      bloomToggleCount = 0;
      resizeCount = 0;
      lastPath = null;
      lastBloom = null;
    },
  };
}

