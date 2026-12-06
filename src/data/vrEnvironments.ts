import spaceStationEnvUrl from '../assets/images/vr_env_space_station_1796495913061.jpg';
import martianSurfaceEnvUrl from '../assets/images/vr_env_martian_surface_1796495915248.jpg';
import lunarObservatoryEnvUrl from '../assets/images/vr_env_lunar_observatory_1796495915629.jpg';

export type VrEnvironmentId =
  | 'deep-space'
  | 'space-station'
  | 'martian-surface'
  | 'lunar-observatory';

export const DEFAULT_VR_ENVIRONMENT: VrEnvironmentId = 'deep-space';

export interface VrEnvironmentPreset {
  id: VrEnvironmentId;
  name: string;
  shortLabel: string;
  category: string;
  description: string;
  /** High-resolution 360° equirectangular panorama texture URL (null for pure deep-space void). */
  textureUrl: string | null;
  /** Accent hex color for active UI indicators & horizon ring. */
  accentHex: string;
  /** Scene background/fog tint harmonized with the environment. */
  fogColorHex: string;
  /** Brightness tint multiplier applied to the sky dome so the 3D orrery stays high-contrast. */
  domeTintHex: string;
  /** Target opacity when active in VR or desktop preview. */
  domeOpacity: number;
  /** Yaw rotation (radians) to orient the primary vista straight ahead of the viewer. */
  yawOffsetRad: number;
  /** Subtle ambient fill tint for the celestial office atmosphere. */
  horizonRingHex: string;
  /** Zero-Broken-Image CSS gradient fallback for UI preview cards. */
  fallbackGradientCss: string;
}

export const VR_ENVIRONMENT_PRESETS: readonly VrEnvironmentPreset[] = [
  {
    id: 'deep-space',
    name: 'Open Deep Space',
    shortLabel: 'Deep Space',
    category: 'Zero-G Void',
    description: 'Unobstructed 360° cosmic starfield with zero architectural framing.',
    textureUrl: null,
    accentHex: '#38bdf8',
    fogColorHex: '#05070d',
    domeTintHex: '#ffffff',
    domeOpacity: 0,
    yawOffsetRad: 0,
    horizonRingHex: '#38bdf8',
    fallbackGradientCss:
      'radial-gradient(circle at 30% 35%, #162447 0%, #090e1d 55%, #04060b 100%)',
  },
  {
    id: 'space-station',
    name: 'Orbital Station Deck',
    shortLabel: 'Space Station',
    category: 'Orbital Habitat',
    description:
      'Panoramic carbon-titanium deep-space observation cupola overlooking the Milky Way.',
    textureUrl: spaceStationEnvUrl,
    accentHex: '#22d3ee',
    fogColorHex: '#070c16',
    domeTintHex: '#d8e8f8',
    domeOpacity: 0.88,
    yawOffsetRad: -Math.PI * 0.5,
    horizonRingHex: '#22d3ee',
    fallbackGradientCss:
      'linear-gradient(180deg, #0b1629 0%, #112238 48%, #090d16 55%, #060910 100%)',
  },
  {
    id: 'martian-surface',
    name: 'Martian Surface Sim',
    shortLabel: 'Mars Surface',
    category: 'Planetary Terrain',
    description:
      'Jezero crater-rim research terrace at Martian twilight with distant geodesic habitats.',
    textureUrl: martianSurfaceEnvUrl,
    accentHex: '#f59e0b',
    fogColorHex: '#130c0a',
    domeTintHex: '#e6d7cc',
    domeOpacity: 0.9,
    yawOffsetRad: -Math.PI * 0.5,
    horizonRingHex: '#f59e0b',
    fallbackGradientCss:
      'linear-gradient(180deg, #0b1020 0%, #2a1814 44%, #7c3b1e 56%, #2c130c 100%)',
  },
  {
    id: 'lunar-observatory',
    name: 'Lunar Observatory',
    shortLabel: 'Lunar Ridge',
    category: 'Lunar Outpost',
    description:
      'South Pole crater rim terrace with sunlit basalt terrain and Earthrise overhead.',
    textureUrl: lunarObservatoryEnvUrl,
    accentHex: '#93c5fd',
    fogColorHex: '#080a10',
    domeTintHex: '#dce6f2',
    domeOpacity: 0.9,
    yawOffsetRad: -Math.PI * 0.5,
    horizonRingHex: '#93c5fd',
    fallbackGradientCss:
      'linear-gradient(180deg, #04060c 0%, #0d1628 46%, #4b5563 56%, #181c24 100%)',
  },
];

export function getVrEnvironmentPreset(id: VrEnvironmentId): VrEnvironmentPreset {
  return (
    VR_ENVIRONMENT_PRESETS.find((preset) => preset.id === id) ?? VR_ENVIRONMENT_PRESETS[0]
  );
}

export function getNextVrEnvironmentPreset(currentId: VrEnvironmentId): VrEnvironmentPreset {
  const idx = VR_ENVIRONMENT_PRESETS.findIndex((p) => p.id === currentId);
  const nextIdx = idx < 0 ? 0 : (idx + 1) % VR_ENVIRONMENT_PRESETS.length;
  return VR_ENVIRONMENT_PRESETS[nextIdx];
}

/**
 * Determines whether the 3D Celestial Office sky dome should currently be rendered.
 * Always renders while presenting in immersive WebXR VR (unless 'deep-space'),
 * and also renders on desktop when desktop preview is enabled.
 */
export function shouldRenderVrEnvironmentDome(
  envId: VrEnvironmentId,
  isXrPresenting: boolean,
  previewOnDesktop: boolean
): boolean {
  if (envId === 'deep-space') return false;
  return isXrPresenting || previewOnDesktop;
}
