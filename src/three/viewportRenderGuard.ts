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
