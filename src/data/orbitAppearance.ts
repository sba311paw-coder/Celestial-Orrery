import { CelestialBodyData, StarSystemData } from './systems';

export interface OrbitColorSwatch {
  hex: string;
  label: string;
}

/**
 * High-contrast, dark-space-legible astronomy palette for differentiating
 * planetary orbital paths and motion trails in dense multi-planet systems.
 */
export const ORBIT_COLOR_SWATCHES: readonly OrbitColorSwatch[] = [
  { hex: '#38bdf8', label: 'Cyan' },
  { hex: '#34d399', label: 'Emerald' },
  { hex: '#f59e0b', label: 'Amber' },
  { hex: '#f472b6', label: 'Magenta' },
  { hex: '#a78bfa', label: 'Violet' },
  { hex: '#fb7185', label: 'Crimson' },
  { hex: '#2dd4bf', label: 'Teal' },
  { hex: '#facc15', label: 'Gold' },
  { hex: '#fb923c', label: 'Coral' },
  { hex: '#818cf8', label: 'Indigo' },
];

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function isValidHexColor(value: string | undefined | null): value is string {
  return typeof value === 'string' && HEX_COLOR_RE.test(value.trim());
}

export function normalizeHexColor(hex: string): string {
  return hex.trim().toLowerCase();
}

/**
 * Default orbit and trail hex color for a planet when no custom override is set.
 * Habitable-zone planets default to emerald (#34d399); all others use their swatch color.
 */
export function getDefaultOrbitColorHex(
  body: Pick<CelestialBodyData, 'inHabitableZone' | 'swatchColor'>
): string {
  if (body.inHabitableZone) return '#34d399';
  return isValidHexColor(body.swatchColor) ? normalizeHexColor(body.swatchColor) : '#38bdf8';
}

/**
 * Resolves the active orbit/trail hex color for a planet, applying any valid
 * user override from `customColors` and falling back to the planet's default color.
 */
export function resolveOrbitColorHex(
  body: Pick<CelestialBodyData, 'id' | 'inHabitableZone' | 'swatchColor'>,
  customColors: Record<string, string> | undefined
): string {
  const custom = customColors?.[body.id];
  if (isValidHexColor(custom)) {
    return normalizeHexColor(custom);
  }
  return getDefaultOrbitColorHex(body);
}

/**
 * Returns true if the planet currently has a valid custom color that differs
 * from its default orbital color.
 */
export function hasCustomOrbitColor(
  body: Pick<CelestialBodyData, 'id' | 'inHabitableZone' | 'swatchColor'>,
  customColors: Record<string, string> | undefined
): boolean {
  const custom = customColors?.[body.id];
  if (!isValidHexColor(custom)) return false;
  return normalizeHexColor(custom) !== getDefaultOrbitColorHex(body);
}

/**
 * Counts how many planets in the given star system have customized orbit colors.
 */
export function countCustomizedOrbitsInSystem(
  system: StarSystemData,
  customColors: Record<string, string> | undefined
): number {
  if (!customColors) return 0;
  let count = 0;
  for (let i = 0; i < system.planets.length; i++) {
    if (hasCustomOrbitColor(system.planets[i], customColors)) {
      count++;
    }
  }
  return count;
}

/**
 * Assigns a distinct high-contrast swatch to every planet in `system` while
 * preserving existing custom overrides for planets in other star systems.
 */
export function generateHighContrastSystemOrbitColors(
  system: StarSystemData,
  existingColors: Record<string, string> = {}
): Record<string, string> {
  const next: Record<string, string> = { ...existingColors };
  const paletteLen = ORBIT_COLOR_SWATCHES.length;
  for (let i = 0; i < system.planets.length; i++) {
    const planet = system.planets[i];
    next[planet.id] = ORBIT_COLOR_SWATCHES[i % paletteLen].hex;
  }
  return next;
}

/**
 * Clears all custom orbit color overrides for planets in `system` while
 * preserving overrides belonging to other star systems.
 */
export function clearSystemOrbitColors(
  system: StarSystemData,
  existingColors: Record<string, string> = {}
): Record<string, string> {
  const next: Record<string, string> = { ...existingColors };
  for (let i = 0; i < system.planets.length; i++) {
    delete next[system.planets[i].id];
  }
  return next;
}

/**
 * Computes the opacity multiplier (0..1) along a closed elliptical orbit path
 * as a function of orbital age behind the planet (`ageFraction` in [0, 1),
 * where 0 = planet's current position and values approaching 1 = oldest path segment).
 *
 * Matches the GLSL fragment shader in `buildPlanetGroup`.
 */
export function computeFadeOrbitPathAlpha(ageFraction: number, fadeOrbit: boolean): number {
  if (!fadeOrbit) return 1.0;
  const wrapped = ((ageFraction % 1) + 1) % 1;
  return 0.04 + 0.96 * Math.exp(-wrapped * 3.8);
}

/**
 * Computes the vertex intensity/opacity weight (0..1) for a swept orbital motion trail
 * where `tNorm = 0` is the oldest recorded sample and `tNorm = 1` is the planet's
 * current position.
 *
 * When `fadeOrbit` is enabled, older segments decay sharply to 0 for clean visual
 * clarity during long-term simulations.
 */
export function computeFadeOrbitTrailWeight(tNorm: number, fadeOrbit: boolean): number {
  const t = Math.max(0, Math.min(1, tNorm));
  if (!fadeOrbit) {
    return 0.04 + 0.96 * t * t;
  }
  return Math.pow(t, 3.8);
}

export const DEFAULT_TRAIL_FADE_STRENGTH = 0.72;
export const DEFAULT_TRAIL_LENGTH_FRACTION = 0.85;
export const MIN_TRAIL_LENGTH_FRACTION = 0.25;
export const MAX_TRAIL_LENGTH_FRACTION = 1.0;

export type OrbitTrailFadePresetId = 'uniform' | 'subtle' | 'balanced' | 'comet';

export interface OrbitTrailFadePreset {
  id: OrbitTrailFadePresetId;
  label: string;
  description: string;
  fadeOrbit: boolean;
  fadeStrength: number;
  lengthFraction: number;
}

export const ORBIT_TRAIL_FADE_PRESETS: readonly OrbitTrailFadePreset[] = [
  {
    id: 'uniform',
    label: 'Uniform',
    description: 'Full-length trail with minimal tail attenuation',
    fadeOrbit: false,
    fadeStrength: 0.0,
    lengthFraction: 1.0,
  },
  {
    id: 'subtle',
    label: 'Subtle',
    description: 'Gentle exponential fade across the full swept arc',
    fadeOrbit: true,
    fadeStrength: 0.35,
    lengthFraction: 1.0,
  },
  {
    id: 'balanced',
    label: 'Balanced',
    description: 'Smooth observatory fade tail with bright leading wake',
    fadeOrbit: true,
    fadeStrength: DEFAULT_TRAIL_FADE_STRENGTH,
    lengthFraction: DEFAULT_TRAIL_LENGTH_FRACTION,
  },
  {
    id: 'comet',
    label: 'Comet',
    description: 'High-contrast luminous head tapering rapidly into space',
    fadeOrbit: true,
    fadeStrength: 0.95,
    lengthFraction: 0.58,
  },
];

/**
 * Computes per-vertex alpha (0..1) along a swept orbital motion trail where
 * `tNorm = 0` is the oldest visible trail sample and `tNorm = 1` is the planet's
 * current position.
 */
export function computeTrailFadeAlpha(
  tNorm: number,
  fadeStrength: number,
  fadeOrbit: boolean
): number {
  const t = Math.max(0, Math.min(1, tNorm));
  const s = Math.max(0, Math.min(1, Number.isFinite(fadeStrength) ? fadeStrength : DEFAULT_TRAIL_FADE_STRENGTH));

  if (!fadeOrbit && s <= 0.001) {
    return 0.25 + 0.75 * Math.pow(t, 0.9);
  }

  const exponent = 1.15 + s * 4.2 + (fadeOrbit ? 0.65 : 0);
  const tailFloor = fadeOrbit ? 0.0 : (1 - s) * 0.22;
  return Math.max(0, Math.min(1, tailFloor + (1 - tailFloor) * Math.pow(t, exponent)));
}

/**
 * Computes the active slice `[startIndex, startIndex + drawCount)` of a trail's
 * ring buffer for a requested `lengthFraction` (0.25..1.0) without reallocating GPU buffers.
 */
export function computeEffectiveTrailWindow(
  totalCount: number,
  maxPoints: number,
  lengthFraction: number
): { startIndex: number; drawCount: number } {
  if (totalCount <= 0 || maxPoints <= 0) {
    return { startIndex: 0, drawCount: 0 };
  }
  const clampedFrac = Math.max(
    MIN_TRAIL_LENGTH_FRACTION,
    Math.min(MAX_TRAIL_LENGTH_FRACTION, Number.isFinite(lengthFraction) ? lengthFraction : DEFAULT_TRAIL_LENGTH_FRACTION)
  );
  const visibleCap = Math.max(2, Math.round(maxPoints * clampedFrac));
  const drawCount = Math.min(totalCount, visibleCap);
  const startIndex = Math.max(0, totalCount - drawCount);
  return { startIndex, drawCount };
}

export interface TrailDepthDecayRange {
  near: number;
  far: number;
}

/** Default minimum opacity multiplier at the far edge of the depth field so distant arcs stay legible */
export const DEFAULT_TRAIL_DEPTH_MIN_FACTOR = 0.16;

/** Foreground clarity boost at the near edge of the depth field */
export const DEFAULT_TRAIL_DEPTH_NEAR_BOOST = 1.12;

/**
 * Computes an adaptive camera-space `[near, far]` depth window for 3D orbital trails
 * and paths based on the camera's distance to its active orbit target and the system's
 * outer orbital radius.
 *
 * Adapts seamlessly from wide system overview (e.g. Neptune spanning 50–210 units) down
 * to close planetary moon inspection (e.g. Saturn's moons spanning 3–25 units).
 */
export function computeTrailDepthDecayRange(
  cameraDistToTarget: number,
  systemOuterRadius: number,
  focusBodyRadius = 0,
  out: TrailDepthDecayRange = { near: 1, far: 100 }
): TrailDepthDecayRange {
  const safeCamDist = Math.max(0.5, Number.isFinite(cameraDistToTarget) ? cameraDistToTarget : 80);
  const safeOuter = Math.max(4, Number.isFinite(systemOuterRadius) ? systemOuterRadius : 60);
  const safeFocus = Math.max(0, Number.isFinite(focusBodyRadius) ? focusBodyRadius : 0);

  const adaptiveSpan = Math.max(
    safeFocus * 2.4,
    Math.min(safeOuter * 1.08, safeCamDist * 0.88)
  );
  const near = Math.max(0.25, safeCamDist - adaptiveSpan * 0.92);
  const far = Math.max(near + 1.0, safeCamDist + adaptiveSpan * 1.08);

  out.near = near;
  out.far = far;
  return out;
}

/**
 * Evaluates the smooth depth-based opacity multiplier for a trail/orbit fragment at
 * view-space distance `viewDist` from the camera.
 *
 * Matches the GLSL fragment shader used on `OrbitalTrail` and `orbitMaterial`:
 * closer segments stay crisp (up to 1.12x) while distant segments behind the star
 * decay smoothly down to `minFactor` (default 0.16x) for intuitive 3D depth perception.
 */
export function computeDepthOpacityAttenuation(
  viewDist: number,
  depthNear: number,
  depthFar: number,
  enabled: boolean,
  minFactor = DEFAULT_TRAIL_DEPTH_MIN_FACTOR
): number {
  if (!enabled) return 1.0;
  const span = Math.max(0.001, depthFar - depthNear);
  const t = Math.max(0, Math.min(1, (viewDist - depthNear) / span));
  const smoothT = t * t * (3 - 2 * t);
  const curved = Math.pow(smoothT, 0.85);
  return DEFAULT_TRAIL_DEPTH_NEAR_BOOST * (1 - curved) + minFactor * curved;
}

