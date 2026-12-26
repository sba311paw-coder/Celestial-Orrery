/**
 * Shared visibility context for Solar-System-only projected HTML screen labels.
 *
 * Ensures resonance badges, gravity assist telemetry, Lagrange markers,
 * proximity/close-approach callouts, and planet/moon/spacecraft labels are
 * completely hidden in Milky Way, Local Group, Cosmic Web, and Star Cluster
 * views, as well as when the camera pulls outside the heliosphere.
 */

export interface SolarSystemLabelContextInput {
  /** True when Milky Way / Local Group / Cosmic Web galaxy view is active */
  galaxyView: boolean;
  /** True when Nearby Star Cluster view is active */
  starClusterView?: boolean;
  /** Smoothed galaxy transition opacity [0..1] */
  galaxyOpacity?: number;
  /** Smoothed star-cluster transition opacity [0..1] */
  starClusterOpacity?: number;
  /** Camera distance from the host star (origin) in scene units */
  cameraDistanceFromSun: number;
  /** Heliosphere boundary radius in scene units */
  heliosphereRadiusScene: number;
  /** Optional multiplier applied to heliosphere radius (default 1.0) */
  heliosphereCutoffFactor?: number;
  /** Labels stay on at least this far out (the phone opening view stands past the heliopause) */
  minCutoffDistanceScene?: number;
}

/** Default viewing envelope multiplier around the heliopause radius (scene units). */
export const DEFAULT_HELIOSPHERE_CUTOFF_FACTOR = 3.5;

/** Fallback heliosphere boundary radius in scene units if the heliosphere mesh is not built. */
export const DEFAULT_HELIOSPHERE_LABEL_CUTOFF_SCENE = 80;

/**
 * Returns `true` only when the viewport is genuinely showing the Solar System /
 * local planetary system inside the heliosphere viewing envelope.
 */
export function isSolarSystemLabelContextActive(
  input: SolarSystemLabelContextInput
): boolean {
  if (input.galaxyView) return false;
  if (input.starClusterView) return false;
  if ((input.galaxyOpacity ?? 0) > 0.05) return false;
  if ((input.starClusterOpacity ?? 0) > 0.05) return false;

  const helioRadius =
    Number.isFinite(input.heliosphereRadiusScene) && input.heliosphereRadiusScene > 0
      ? input.heliosphereRadiusScene
      : DEFAULT_HELIOSPHERE_LABEL_CUTOFF_SCENE;
  const maxAllowedDist = Math.max(
    helioRadius * (input.heliosphereCutoffFactor ?? DEFAULT_HELIOSPHERE_CUTOFF_FACTOR),
    input.minCutoffDistanceScene ?? 0
  );

  if (
    !Number.isFinite(input.cameraDistanceFromSun) ||
    input.cameraDistanceFromSun > maxAllowedDist
  ) {
    return false;
  }

  return true;
}
