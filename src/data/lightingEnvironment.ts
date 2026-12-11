export type LightingEnvironmentPresetId =
  | 'high-contrast'
  | 'soft-diffuse'
  | 'realistic-twilight';

export interface LightingEnvironmentPreset {
  id: LightingEnvironmentPresetId;
  label: string;
  description: string;
  ambientTempK: number;
  directionalTempK: number;
  ambientColorHex: string;
  hemiSkyColorHex: string;
  hemiGroundColorHex: string;
  directionalColorHex: string;
  ambientIntensity: number;
  ambientMutedIntensity: number;
  hemiIntensity: number;
  hemiMutedIntensity: number;
  directionalIntensity: number;
  directionalPosition: readonly [number, number, number];
  starPointMultiplier: number;
  environmentIntensity: number;
  environmentMutedIntensity: number;
  toneMappingExposure: number;
  swatchColors: readonly [string, string];
  activeButtonClass: string;
}

export interface ResolvedLightingRigTargets {
  presetId: LightingEnvironmentPresetId;
  ambientColorHex: string;
  ambientIntensity: number;
  hemiSkyColorHex: string;
  hemiGroundColorHex: string;
  hemiIntensity: number;
  directionalColorHex: string;
  directionalIntensity: number;
  directionalPosition: readonly [number, number, number];
  starPointIntensity: number;
  environmentIntensity: number;
  toneMappingExposure: number;
}

function clampByte(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

function toHexByte(value: number): string {
  return clampByte(value).toString(16).padStart(2, '0');
}

/**
 * Convert a correlated color temperature in Kelvin (1000K–20000K)
 * into an sRGB hex color string using Tanner Helland's blackbody approximation.
 */
export function kelvinToHexColor(kelvin: number): string {
  const clampedK = Math.max(1000, Math.min(20000, kelvin));
  const temp = clampedK / 100;

  let red: number;
  let green: number;
  let blue: number;

  if (temp <= 66) {
    red = 255;
    green = 99.4708025861 * Math.log(temp) - 161.1195681661;
    blue = temp <= 19 ? 0 : 138.5177312231 * Math.log(temp - 10) - 305.0447927307;
  } else {
    red = 329.698727446 * Math.pow(temp - 60, -0.1332047592);
    green = 288.1221695283 * Math.pow(temp - 60, -0.0755148492);
    blue = 255;
  }

  return `#${toHexByte(red)}${toHexByte(green)}${toHexByte(blue)}`;
}

export const DEFAULT_LIGHTING_ENVIRONMENT: LightingEnvironmentPresetId = 'realistic-twilight';

export const LIGHTING_ENVIRONMENT_PRESETS: readonly LightingEnvironmentPreset[] = [
  {
    id: 'high-contrast',
    label: 'High Contrast',
    description:
      'Stark orbital vacuum lighting with crisp 6200K directional key light and minimal 9500K deep-space ambient fill',
    ambientTempK: 9500,
    directionalTempK: 6200,
    ambientColorHex: kelvinToHexColor(9500),
    hemiSkyColorHex: '#93c5fd',
    hemiGroundColorHex: '#050814',
    directionalColorHex: kelvinToHexColor(6200),
    ambientIntensity: 0.04,
    ambientMutedIntensity: 0.006,
    hemiIntensity: 0.14,
    hemiMutedIntensity: 0.02,
    directionalIntensity: 1.35,
    directionalPosition: [28, 46, 20],
    starPointMultiplier: 1.34,
    environmentIntensity: 0.09,
    environmentMutedIntensity: 0.015,
    toneMappingExposure: 1.16,
    swatchColors: ['#f8fafc', '#1e3a5f'],
    activeButtonClass: 'bg-sky-500/20 text-sky-100 border border-sky-400/55',
  },
  {
    id: 'soft-diffuse',
    label: 'Soft Diffuse',
    description:
      'Broad observatory fill with 5400K neutral ambient wrap and gentle 5000K directional key for inspecting night-side topography',
    ambientTempK: 5400,
    directionalTempK: 5000,
    ambientColorHex: kelvinToHexColor(5400),
    hemiSkyColorHex: '#e2e8f0',
    hemiGroundColorHex: '#334155',
    directionalColorHex: kelvinToHexColor(5000),
    ambientIntensity: 0.44,
    ambientMutedIntensity: 0.09,
    hemiIntensity: 0.56,
    hemiMutedIntensity: 0.1,
    directionalIntensity: 0.58,
    directionalPosition: [18, 38, 30],
    starPointMultiplier: 1.0,
    environmentIntensity: 0.28,
    environmentMutedIntensity: 0.06,
    toneMappingExposure: 1.09,
    swatchColors: ['#fde68a', '#94a3b8'],
    activeButtonClass: 'bg-cyan-500/20 text-cyan-100 border border-cyan-400/55',
  },
  {
    id: 'realistic-twilight',
    label: 'Realistic Twilight',
    description:
      'Golden-hour grazing 3400K warm directional rays balanced against cool 12000K cobalt-indigo twilight ambient scatter',
    ambientTempK: 12000,
    directionalTempK: 3400,
    ambientColorHex: '#6b8fd6',
    hemiSkyColorHex: '#6389db',
    hemiGroundColorHex: '#1b1636',
    directionalColorHex: kelvinToHexColor(3400),
    ambientIntensity: 0.22,
    ambientMutedIntensity: 0.03,
    hemiIntensity: 0.34,
    hemiMutedIntensity: 0.04,
    directionalIntensity: 0.92,
    directionalPosition: [38, 17, 22],
    starPointMultiplier: 1.15,
    environmentIntensity: 0.16,
    environmentMutedIntensity: 0.025,
    toneMappingExposure: 1.13,
    swatchColors: ['#fbbf24', '#4f46e5'],
    activeButtonClass: 'bg-amber-500/20 text-amber-100 border border-amber-400/55',
  },
] as const;

export function getLightingEnvironmentPreset(
  id: LightingEnvironmentPresetId
): LightingEnvironmentPreset {
  return (
    LIGHTING_ENVIRONMENT_PRESETS.find((preset) => preset.id === id) ??
    LIGHTING_ENVIRONMENT_PRESETS[2]
  );
}

export function getNextLightingEnvironmentPreset(
  current: LightingEnvironmentPresetId
): LightingEnvironmentPresetId {
  const idx = LIGHTING_ENVIRONMENT_PRESETS.findIndex((preset) => preset.id === current);
  if (idx < 0) return LIGHTING_ENVIRONMENT_PRESETS[0].id;
  return LIGHTING_ENVIRONMENT_PRESETS[(idx + 1) % LIGHTING_ENVIRONMENT_PRESETS.length].id;
}

export const MIN_AMBIENT_LIGHT_INTENSITY = 0.0;
export const MAX_AMBIENT_LIGHT_INTENSITY = 2.5;
export const DEFAULT_AMBIENT_LIGHT_INTENSITY = 1.0;

export const MIN_DIRECTIONAL_SUNLIGHT_INTENSITY = 0.0;
export const MAX_DIRECTIONAL_SUNLIGHT_INTENSITY = 2.5;
export const DEFAULT_DIRECTIONAL_SUNLIGHT_INTENSITY = 1.0;

export function clampLightingIntensity(
  value: number,
  min = 0.0,
  max = 2.5,
  fallback = 1.0
): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

/**
 * Resolve exact target Three.js lighting rig values for a given lighting
 * environment preset, ambient starlight toggle, sun intensity scalar, and
 * optional fine-tuned ambient / directional sunlight multipliers.
 */
export function resolveLightingRigTargets(
  presetId: LightingEnvironmentPresetId,
  ambientLightEnabled: boolean,
  sunIntensity: number,
  baseStarIntensity: number,
  ambientIntensityScale = DEFAULT_AMBIENT_LIGHT_INTENSITY,
  directionalSunlightScale = DEFAULT_DIRECTIONAL_SUNLIGHT_INTENSITY
): ResolvedLightingRigTargets {
  const preset = getLightingEnvironmentPreset(presetId);
  const clampedSun = Math.max(0, sunIntensity);
  const clampedBase = Math.max(0, baseStarIntensity);
  const clampedAmbientScale = clampLightingIntensity(
    ambientIntensityScale,
    MIN_AMBIENT_LIGHT_INTENSITY,
    MAX_AMBIENT_LIGHT_INTENSITY,
    DEFAULT_AMBIENT_LIGHT_INTENSITY
  );
  const clampedDirectionalScale = clampLightingIntensity(
    directionalSunlightScale,
    MIN_DIRECTIONAL_SUNLIGHT_INTENSITY,
    MAX_DIRECTIONAL_SUNLIGHT_INTENSITY,
    DEFAULT_DIRECTIONAL_SUNLIGHT_INTENSITY
  );
  // Keep subtle directional rim even at low sun settings while scaling smoothly with Sun slider
  const dirSunFactor = (0.25 + 0.75 * clampedSun) * clampedDirectionalScale;

  return {
    presetId: preset.id,
    ambientColorHex: preset.ambientColorHex,
    ambientIntensity: ambientLightEnabled
      ? preset.ambientIntensity * clampedAmbientScale
      : preset.ambientMutedIntensity,
    hemiSkyColorHex: preset.hemiSkyColorHex,
    hemiGroundColorHex: preset.hemiGroundColorHex,
    hemiIntensity: ambientLightEnabled
      ? preset.hemiIntensity * clampedAmbientScale
      : preset.hemiMutedIntensity,
    directionalColorHex: preset.directionalColorHex,
    directionalIntensity: preset.directionalIntensity * dirSunFactor,
    directionalPosition: preset.directionalPosition,
    starPointIntensity:
      clampedBase *
      preset.starPointMultiplier *
      clampedSun *
      (0.4 + 0.6 * clampedDirectionalScale),
    environmentIntensity: ambientLightEnabled
      ? preset.environmentIntensity * clampedAmbientScale
      : preset.environmentMutedIntensity,
    toneMappingExposure: preset.toneMappingExposure,
  };
}
