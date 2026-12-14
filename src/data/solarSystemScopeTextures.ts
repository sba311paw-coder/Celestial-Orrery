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

/**
 * Optional higher-resolution 2K Solar System Scope (CC BY 4.0) planet maps
 * loaded strictly on demand when that planet is focused or approached closely.
 * Earth, Venus, and the Moon (Luna) are intentionally excluded so their existing
 * mission maps remain untouched.
 */
export type SscOptionalPlanetMapKey = 'jupiter' | 'saturn' | 'neptune' | 'mars';

export interface SscOptionalPlanetMapDescriptor {
  key: SscOptionalPlanetMapKey;
  localPath: string;
  isSrgb: true;
  usage: string;
}

export const SSC_OPTIONAL_PLANET_MAPS: Readonly<
  Record<SscOptionalPlanetMapKey, SscOptionalPlanetMapDescriptor>
> = {
  jupiter: {
    key: 'jupiter',
    localPath: '/textures/ssc/2k_jupiter.jpg',
    isSrgb: true,
    usage: 'Optional on-demand 2K Jupiter cloud-band albedo map (local-only, NASA fallback)',
  },
  saturn: {
    key: 'saturn',
    localPath: '/textures/ssc/2k_saturn.jpg',
    isSrgb: true,
    usage: 'Optional on-demand 2K Saturn atmospheric-band albedo map (local-only, NASA fallback)',
  },
  neptune: {
    key: 'neptune',
    localPath: '/textures/ssc/2k_neptune.jpg',
    isSrgb: true,
    usage: 'Optional on-demand 2K Neptune methane cloud albedo map (local-only, NASA fallback)',
  },
  mars: {
    key: 'mars',
    localPath: '/textures/ssc/2k_mars.jpg',
    isSrgb: true,
    usage: 'Optional on-demand 2K Mars global albedo map (local-only, NASA fallback)',
  },
};

export const SSC_OPTIONAL_PLANET_MAP_KEYS: ReadonlyArray<SscOptionalPlanetMapKey> = [
  'jupiter',
  'saturn',
  'neptune',
  'mars',
];

export function isOptionalSscPlanetMapBody(bodyId: string): bodyId is SscOptionalPlanetMapKey {
  return (
    bodyId === 'jupiter' ||
    bodyId === 'saturn' ||
    bodyId === 'neptune' ||
    bodyId === 'mars'
  );
}

/**
 * Resolves an optional local-only 2K Solar System Scope planet map path.
 * Never returns a proxy fallback; returns `null` for Earth, Venus, Luna, or other bodies.
 */
export function resolveOptionalSscPlanetMapUrl(bodyId: string): {
  primaryUrl: string;
  fallbackUrl: null;
} | null {
  if (!isOptionalSscPlanetMapBody(bodyId)) return null;
  return {
    primaryUrl: SSC_OPTIONAL_PLANET_MAPS[bodyId].localPath,
    fallbackUrl: null,
  };
}

