/**
 * Registry of the 7 Solar System Scope (CC BY 4.0) 2K textures stored under
 * `public/textures/ssc/`.
 *
 * Loaded strictly on demand from local static hosting (no server proxy fallback).
 * If any texture file is unavailable or fails to decode, the renderer automatically
 * falls back to the procedural surface / ring / cloud / night-lights shader.
 */

export const SSC_ATTRIBUTION_LINE = 'Textures: Solar System Scope, CC BY 4.0';
export const SSC_LICENSE = 'CC BY 4.0';
export const SSC_SOURCE_URL = 'https://www.solarsystemscope.com/textures';

export type SscTextureKey =
  | 'sun'
  | 'mercury'
  | 'uranus'
  | 'saturnRing'
  | 'venusAtmosphere'
  | 'earthNight'
  | 'earthClouds';

export interface SscTextureDescriptor {
  key: SscTextureKey;
  localPath: string;
  /** True for color/albedo/emissive maps (sRGB); false for greyscale alpha masks */
  isSrgb: boolean;
  usage: string;
}

export const SSC_TEXTURES: Readonly<Record<SscTextureKey, SscTextureDescriptor>> = {
  sun: {
    key: 'sun',
    localPath: '/textures/ssc/2k_sun.jpg',
    isSrgb: true,
    usage: 'Sun emissive photosphere map under the animated limb darkening and corona glow',
  },
  mercury: {
    key: 'mercury',
    localPath: '/textures/ssc/2k_mercury.jpg',
    isSrgb: true,
    usage: 'Mercury global albedo map when Real Maps is enabled',
  },
  uranus: {
    key: 'uranus',
    localPath: '/textures/ssc/2k_uranus.jpg',
    isSrgb: true,
    usage: 'Uranus global albedo map when Real Maps is enabled',
  },
  saturnRing: {
    key: 'saturnRing',
    localPath: '/textures/ssc/2k_saturn_ring_alpha.png',
    isSrgb: true,
    usage: 'Saturn 2048x125 RGBA radial ring color and opacity map (74,658 to 136,775 km)',
  },
  venusAtmosphere: {
    key: 'venusAtmosphere',
    localPath: '/textures/ssc/2k_venus_atmosphere.jpg',
    isSrgb: true,
    usage: 'Venus cloud-top atmosphere layer (default view, toggleable to Magellan radar surface)',
  },
  earthNight: {
    key: 'earthNight',
    localPath: '/textures/ssc/2k_earth_nightmap.jpg',
    isSrgb: true,
    usage: 'Earth night-side city lights emissive map (masked strictly to the night hemisphere)',
  },
  earthClouds: {
    key: 'earthClouds',
    localPath: '/textures/ssc/2k_earth_clouds.jpg',
    isSrgb: false,
    usage: 'Earth greyscale cloud alpha map applied to a white rotating cloud shell',
  },
};

export const SSC_TEXTURE_KEYS: ReadonlyArray<SscTextureKey> = [
  'sun',
  'mercury',
  'uranus',
  'saturnRing',
  'venusAtmosphere',
  'earthNight',
  'earthClouds',
];

/**
 * Resolves a Solar System Scope texture URL.
 * Always local-first with NO remote proxy fallback (returns procedural fallback if missing).
 */
export function resolveSscTextureUrl(key: SscTextureKey): {
  primaryUrl: string;
  fallbackUrl: null;
} {
  return {
    primaryUrl: SSC_TEXTURES[key].localPath,
    fallbackUrl: null,
  };
}
