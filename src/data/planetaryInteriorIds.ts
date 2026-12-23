import type { CelestialBodyData } from './systems';

export const INTERIOR_MODEL_DISCLAIMER =
  'Interior view is a scientific model, not a photograph.';

export const PROFILED_SOLAR_MOON_IDS = new Set<string>([
  'moon',
  'io',
  'europa',
  'ganymede',
  'callisto',
  'enceladus',
  'titan',
  'titania',
  'triton',
]);

/**
 * Returns true when a planet (non-star) has a scientific interior model.
 */
export function hasInteriorProfileForPlanet(
  body: CelestialBodyData | null | undefined
): boolean {
  return Boolean(body && body.kind !== 'star');
}

/**
 * Returns true when a natural satellite has a published scientific interior model
 * (tiny irregular rubble-pile moons like Phobos and Deimos return false).
 */
export function hasInteriorProfileForMoon(moonId: string | null | undefined): boolean {
  return Boolean(moonId && PROFILED_SOLAR_MOON_IDS.has(moonId));
}

/**
 * Returns interior layers ordered from the surface down to the center (for guided
 * "Journey inside" step-by-step descent).
 */
export function getJourneyLayersSurfaceToCore<T>(profile: { layers: T[] }): T[] {
  return [...profile.layers].reverse();
}
