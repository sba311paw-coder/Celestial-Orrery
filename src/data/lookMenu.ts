import {
  DEFAULT_AMBIENT_LIGHT_INTENSITY,
  DEFAULT_DIRECTIONAL_SUNLIGHT_INTENSITY,
  DEFAULT_LIGHTING_ENVIRONMENT,
  LIGHTING_ENVIRONMENT_PRESETS,
  type LightingEnvironmentPresetId,
} from './lightingEnvironment';
import {
  DEFAULT_STAR_GLOW_INTENSITY,
  MAX_STAR_GLOW_INTENSITY,
  MIN_STAR_GLOW_INTENSITY,
} from './starGlow';
import {
  DEFAULT_DISPLAY_SETTINGS,
  type BooleanDisplaySettingKey,
  type OrreryDisplaySettings,
} from '../types/displaySettings';
import type { SurfaceMaterialSource } from './planetaryAlbedoMaps';
import type { HeadsetQualityMode, SkyBackgroundMode, StarsDisplayMode } from '../utils/uiPreferences';

export type LookSectionId = 'light' | 'surfaces' | 'sky';

export type LookItemKind = 'slider' | 'toggle' | 'choice' | 'action';

export type LookHandlerKey =
  | 'onUpdateSettings'
  | 'onToggleSetting'
  | 'onOpenLightingFineTune';

export type LookSettingKey =
  | 'sunIntensity'
  | 'starGlowIntensity'
  | 'showBloomLensFlares'
  | 'lightingEnvironment'
  | 'dynamicLighting'
  | 'ambientLightEnabled'
  | 'surfaceMaterialSource'
  | 'skyBackgroundMode'
  | 'starsMode'
  | 'headsetQuality';

export interface LookSectionMeta {
  id: LookSectionId;
  title: string;
}

export interface LookChoiceOption<T extends string = string> {
  value: T;
  label: string;
  title: string;
}

export interface LookMenuItemSpec {
  id: string;
  label: string;
  section: LookSectionId;
  kind: LookItemKind;
  handlerKey: LookHandlerKey;
  settingKey?: LookSettingKey;
  toggleKey?: BooleanDisplaySettingKey;
  min?: number;
  max?: number;
  step?: number;
  choices?: readonly LookChoiceOption[];
  description: string;
}

export interface HydratedLookMenuItem extends LookMenuItemSpec {
  value: number | boolean | string | null;
  isDefault: boolean;
}

/** Fixed display order of sections inside the phone Look menu. */
export const LOOK_MENU_SECTIONS: readonly LookSectionMeta[] = [
  { id: 'light', title: 'Light' },
  { id: 'surfaces', title: 'Surfaces' },
  { id: 'sky', title: 'Sky' },
] as const;

export const LOOK_MENU_ITEMS: readonly LookMenuItemSpec[] = [
  // Light (7)
  {
    id: 'sun-intensity',
    label: 'Sun',
    section: 'light',
    kind: 'slider',
    handlerKey: 'onUpdateSettings',
    settingKey: 'sunIntensity',
    min: 0,
    max: 2.5,
    step: 0.05,
    description: 'Adjust primary star light intensity',
  },
  {
    id: 'star-glow-intensity',
    label: 'Star Glow',
    section: 'light',
    kind: 'slider',
    handlerKey: 'onUpdateSettings',
    settingKey: 'starGlowIntensity',
    min: MIN_STAR_GLOW_INTENSITY,
    max: MAX_STAR_GLOW_INTENSITY,
    step: 0.05,
    description: 'Adjust spectral corona glow intensity',
  },
  {
    id: 'bloom-lens-flares',
    label: 'Bloom & Flares',
    section: 'light',
    kind: 'toggle',
    handlerKey: 'onToggleSetting',
    settingKey: 'showBloomLensFlares',
    toggleKey: 'showBloomLensFlares',
    description: 'HDR post-processing bloom and lens flares',
  },
  {
    id: 'lighting-environment',
    label: 'Lighting environment',
    section: 'light',
    kind: 'choice',
    handlerKey: 'onUpdateSettings',
    settingKey: 'lightingEnvironment',
    choices: LIGHTING_ENVIRONMENT_PRESETS.map((preset) => ({
      value: preset.id,
      label: preset.label,
      title: preset.description,
    })),
    description: 'Overall lighting mood and fill balance',
  },
  {
    id: 'dynamic-lighting',
    label: 'Dynamic Lighting',
    section: 'light',
    kind: 'toggle',
    handlerKey: 'onToggleSetting',
    settingKey: 'dynamicLighting',
    toggleKey: 'dynamicLighting',
    description: 'Ray-traced planetary, ring, and moon eclipse shadows',
  },
  {
    id: 'ambient-starlight',
    label: 'Ambient Starlight',
    section: 'light',
    kind: 'toggle',
    handlerKey: 'onToggleSetting',
    settingKey: 'ambientLightEnabled',
    toggleKey: 'ambientLightEnabled',
    description: 'Soft ambient fill on planet night sides',
  },
  {
    id: 'lighting-fine-tune',
    label: 'Fine-Tune',
    section: 'light',
    kind: 'action',
    handlerKey: 'onOpenLightingFineTune',
    description: 'Calibrate ambient fill and directional sunlight multipliers',
  },
  // Surfaces (1)
  {
    id: 'surface-material-source',
    label: 'Surface maps',
    section: 'surfaces',
    kind: 'choice',
    handlerKey: 'onUpdateSettings',
    settingKey: 'surfaceMaterialSource',
    choices: [
      {
        value: 'procedural',
        label: 'Procedural',
        title: 'Use real-time procedural planetary surface textures (Shift+M)',
      },
      {
        value: 'albedo-map',
        label: 'Real Albedo Maps',
        title: 'Switch major Solar System planets and moons to real-world albedo maps (Shift+M)',
      },
    ],
    description: 'Procedural textures or real planetary albedo maps',
  },
  // Sky (3)
  {
    id: 'sky-background-mode',
    label: 'Sky',
    section: 'sky',
    kind: 'choice',
    handlerKey: 'onUpdateSettings',
    settingKey: 'skyBackgroundMode',
    choices: [
      {
        value: 'real-photo',
        label: 'Real photo',
        title: 'Real ESO Milky Way all-sky panorama (Credit: ESO/S. Brunier, CC BY 4.0)',
      },
      {
        value: 'simple-stars',
        label: 'Simple stars',
        title: 'Lightweight procedural starfield backdrop',
      },
    ],
    description: 'Milky Way panorama or simple starfield backdrop',
  },
  {
    id: 'stars-mode',
    label: 'Stars',
    section: 'sky',
    kind: 'choice',
    handlerKey: 'onUpdateSettings',
    settingKey: 'starsMode',
    choices: [
      { value: 'off', label: 'Off', title: 'Hide background stars' },
      {
        value: 'bright',
        label: 'Bright',
        title: 'Real naked-eye stars from HYG v4.4 (magnitude <= 6.5, ~8,900 stars)',
      },
      {
        value: 'all',
        label: 'All',
        title: 'Full HYG v4.4 catalogue (~120,000 real stars; capped at Bright in headset Smooth mode)',
      },
    ],
    description: 'Real star catalogue density',
  },
  {
    id: 'headset-quality',
    label: 'Headset',
    section: 'sky',
    kind: 'choice',
    handlerKey: 'onUpdateSettings',
    settingKey: 'headsetQuality',
    choices: [
      {
        value: 'smooth',
        label: 'Smooth',
        title: 'Hides heavy optional overlays and caps planet & sky textures to 2048 px in VR/AR',
      },
      {
        value: 'full',
        label: 'Full',
        title: 'Keeps all overlays and full desktop texture resolution in VR/AR',
      },
    ],
    description: 'VR/AR headset rendering quality',
  },
] as const;

export const DEFAULT_LOOK_SETTINGS_PATCH: Pick<
  OrreryDisplaySettings,
  | 'sunIntensity'
  | 'starGlowIntensity'
  | 'showBloomLensFlares'
  | 'lightingEnvironment'
  | 'dynamicLighting'
  | 'ambientLightEnabled'
  | 'ambientLightIntensity'
  | 'directionalSunlightIntensity'
  | 'surfaceMaterialSource'
  | 'skyBackgroundMode'
  | 'starsMode'
  | 'headsetQuality'
> = {
  sunIntensity: DEFAULT_DISPLAY_SETTINGS.sunIntensity,
  starGlowIntensity: DEFAULT_STAR_GLOW_INTENSITY,
  showBloomLensFlares: DEFAULT_DISPLAY_SETTINGS.showBloomLensFlares,
  lightingEnvironment: DEFAULT_LIGHTING_ENVIRONMENT,
  dynamicLighting: DEFAULT_DISPLAY_SETTINGS.dynamicLighting,
  ambientLightEnabled: DEFAULT_DISPLAY_SETTINGS.ambientLightEnabled,
  ambientLightIntensity: DEFAULT_AMBIENT_LIGHT_INTENSITY,
  directionalSunlightIntensity: DEFAULT_DIRECTIONAL_SUNLIGHT_INTENSITY,
  surfaceMaterialSource: DEFAULT_DISPLAY_SETTINGS.surfaceMaterialSource,
  skyBackgroundMode: DEFAULT_DISPLAY_SETTINGS.skyBackgroundMode,
  starsMode: DEFAULT_DISPLAY_SETTINGS.starsMode,
  headsetQuality: DEFAULT_DISPLAY_SETTINGS.headsetQuality,
};

export function getResetLookPatch(): Partial<OrreryDisplaySettings> {
  return { ...DEFAULT_LOOK_SETTINGS_PATCH };
}

export function isLightingFineTuneCustomized(settings: OrreryDisplaySettings): boolean {
  return (
    Math.abs(settings.ambientLightIntensity - DEFAULT_AMBIENT_LIGHT_INTENSITY) > 0.01 ||
    Math.abs(settings.directionalSunlightIntensity - DEFAULT_DIRECTIONAL_SUNLIGHT_INTENSITY) > 0.01
  );
}

/** True when any setting in the Look menu differs from its default value. */
export function hasCustomLookSettings(settings: OrreryDisplaySettings): boolean {
  return (
    Math.abs(settings.sunIntensity - DEFAULT_DISPLAY_SETTINGS.sunIntensity) > 0.005 ||
    Math.abs(settings.starGlowIntensity - DEFAULT_STAR_GLOW_INTENSITY) > 0.005 ||
    settings.showBloomLensFlares !== DEFAULT_DISPLAY_SETTINGS.showBloomLensFlares ||
    settings.lightingEnvironment !== DEFAULT_LIGHTING_ENVIRONMENT ||
    settings.dynamicLighting !== DEFAULT_DISPLAY_SETTINGS.dynamicLighting ||
    settings.ambientLightEnabled !== DEFAULT_DISPLAY_SETTINGS.ambientLightEnabled ||
    isLightingFineTuneCustomized(settings) ||
    settings.surfaceMaterialSource !== DEFAULT_DISPLAY_SETTINGS.surfaceMaterialSource ||
    settings.skyBackgroundMode !== DEFAULT_DISPLAY_SETTINGS.skyBackgroundMode ||
    settings.starsMode !== DEFAULT_DISPLAY_SETTINGS.starsMode ||
    settings.headsetQuality !== DEFAULT_DISPLAY_SETTINGS.headsetQuality
  );
}

/** Returns Look menu items hydrated with each control's live value and default state. */
export function getLookMenuItems(settings: OrreryDisplaySettings): HydratedLookMenuItem[] {
  return LOOK_MENU_ITEMS.map((item) => {
    if (item.id === 'lighting-fine-tune') {
      const customized = isLightingFineTuneCustomized(settings);
      return {
        ...item,
        value: customized
          ? `${Math.round(settings.ambientLightIntensity * 100)}/${Math.round(
              settings.directionalSunlightIntensity * 100
            )}`
          : null,
        isDefault: !customized,
      };
    }
    const key = item.settingKey!;
    const rawValue = settings[key];
    const defaultValue = DEFAULT_DISPLAY_SETTINGS[key];
    const isDefault =
      typeof rawValue === 'number' && typeof defaultValue === 'number'
        ? Math.abs(rawValue - defaultValue) <= 0.005
        : rawValue === defaultValue;
    return {
      ...item,
      value: rawValue,
      isDefault,
    };
  });
}

export function buildSurfaceMaterialPatch(
  source: SurfaceMaterialSource,
  currentSurfaceColorMode: OrreryDisplaySettings['surfaceColorMode']
): Partial<OrreryDisplaySettings> {
  if (source === 'procedural') {
    return {
      surfaceMaterialSource: 'procedural',
      ...(currentSurfaceColorMode === 'false-albedo' ? { surfaceColorMode: 'true-color' } : {}),
    };
  }
  return {
    surfaceMaterialSource: 'albedo-map',
    surfaceColorMode: 'true-color',
  };
}

export type LookChoiceValue =
  | LightingEnvironmentPresetId
  | SurfaceMaterialSource
  | SkyBackgroundMode
  | StarsDisplayMode
  | HeadsetQualityMode;
