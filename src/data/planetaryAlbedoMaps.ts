import { StarSystemData } from './systems';
import { buildNasaAssetProxyUrl, NASA_SURFACE_MAPS } from './nasa3dResources';
import { SSC_TEXTURES } from './solarSystemScopeTextures';

function nasaMapUrl(bodyId: string): string | undefined {
  const entry = NASA_SURFACE_MAPS[bodyId];
  return entry ? buildNasaAssetProxyUrl(entry.repoPath) : undefined;
}

export type SurfaceMaterialSource = 'procedural' | 'albedo-map';
export type BodyMaterialOverride = 'global' | SurfaceMaterialSource;
export type AlbedoMapKind = 'photographic' | 'calibrated-photometric' | 'procedural';

export interface AlbedoPbrCalibration {
  /** Base surface roughness when real-world albedo map is active (0..1) */
  roughness: number;
  /** Base surface metalness (0..1) */
  metalness: number;
  /** Multiplier applied to procedural bumpScale so real albedo shading stays crisp */
  bumpScaleFactor: number;
  /** Multiplier applied to planet cloud layer opacity in real albedo mode */
  cloudOpacityFactor: number;
  /** Multiplier applied to atmospheric limb halo opacity in real albedo mode */
  atmosphereOpacityFactor: number;
}

export interface PlanetaryAlbedoDescriptor {
  bodyId: string;
  bodyName: string;
  category: 'planet' | 'moon';
  /** High-resolution equirectangular photographic asset URL when available */
  assetUrl?: string;
  mapKind: AlbedoMapKind;
  missionSource: string;
  shortDatasetLabel: string;
  /** Real NASA planetary fact sheet visual geometric albedo (Ag) */
  geometricAlbedo: number;
  /** Real NASA planetary fact sheet Bond albedo (AB) */
  bondAlbedo: number;
  /** Surface reflectance notes */
  spectralNote: string;
  pbrCalibration: AlbedoPbrCalibration;
}

/**
 * Curated catalog of real-world planetary albedo map descriptors for all 8 major
 * Solar System planets and all 11 simulated Solar System moons (19 Solar System bodies).
 *
 * Earth, Venus, Mars, Jupiter, Saturn, Neptune, Luna, Phobos, Deimos, Io, Europa,
 * Ganymede, Callisto, Titan, Enceladus, Titania, and Triton load authentic NASA 3D
 * Resources photographic equirectangular maps via `/api/nasa-3d/`.
 * Mercury and Uranus do not have bundled/proxied NASA mosaics and remain honestly
 * labelled as `Procedural (artist's model)`.
 */
export const PLANETARY_ALBEDO_CATALOG: Readonly<Record<string, PlanetaryAlbedoDescriptor>> = {
  mercury: {
    bodyId: 'mercury',
    bodyName: 'Mercury',
    category: 'planet',
    assetUrl: SSC_TEXTURES.mercury.localPath,
    mapKind: 'photographic',
    missionSource: 'Solar System Scope (NASA MESSENGER mosaic, CC BY 4.0)',
    shortDatasetLabel: 'SSC / MESSENGER',
    geometricAlbedo: 0.142,
    bondAlbedo: 0.088,
    spectralNote: 'Cratered silicate regolith & Caloris Basin mapped from NASA MESSENGER (CC BY 4.0)',
    pbrCalibration: {
      roughness: 0.94,
      metalness: 0.03,
      bumpScaleFactor: 0.85,
      cloudOpacityFactor: 1.0,
      atmosphereOpacityFactor: 1.0,
    },
  },
  venus: {
    bodyId: 'venus',
    bodyName: 'Venus',
    category: 'planet',
    assetUrl: nasaMapUrl('venus'),
    mapKind: 'photographic',
    missionSource: 'NASA Magellan / Mariner 10 Global Mosaic (NASA 3D Resources)',
    shortDatasetLabel: 'NASA Magellan',
    geometricAlbedo: 0.689,
    bondAlbedo: 0.76,
    spectralNote: 'High-albedo H2SO4 cloud decks & radar-mapped volcanic highlands',
    pbrCalibration: {
      roughness: 0.76,
      metalness: 0.0,
      bumpScaleFactor: 0.28,
      cloudOpacityFactor: 0.42,
      atmosphereOpacityFactor: 0.9,
    },
  },
  earth: {
    bodyId: 'earth',
    bodyName: 'Earth',
    category: 'planet',
    assetUrl: nasaMapUrl('earth'),
    mapKind: 'photographic',
    missionSource: 'NASA Blue Marble Global Map (NASA 3D Resources)',
    shortDatasetLabel: 'NASA Earth (A)',
    geometricAlbedo: 0.367,
    bondAlbedo: 0.306,
    spectralNote: 'Global continental biomes, polar ice & oceans from NASA 3D Resources',
    pbrCalibration: {
      roughness: 0.88,
      metalness: 0.04,
      bumpScaleFactor: 0.68,
      cloudOpacityFactor: 0.48,
      atmosphereOpacityFactor: 0.95,
    },
  },
  mars: {
    bodyId: 'mars',
    bodyName: 'Mars',
    category: 'planet',
    assetUrl: nasaMapUrl('mars'),
    mapKind: 'photographic',
    missionSource: 'NASA Viking / MGS Global Color Mosaic (NASA 3D Resources)',
    shortDatasetLabel: 'NASA Viking/MGS',
    geometricAlbedo: 0.17,
    bondAlbedo: 0.25,
    spectralNote: 'Ferric-oxide dust provinces, dark basaltic Syrtis Major & MOLA relief',
    pbrCalibration: {
      roughness: 0.92,
      metalness: 0.02,
      bumpScaleFactor: 0.95,
      cloudOpacityFactor: 1.0,
      atmosphereOpacityFactor: 0.9,
    },
  },
  jupiter: {
    bodyId: 'jupiter',
    bodyName: 'Jupiter',
    category: 'planet',
    assetUrl: nasaMapUrl('jupiter'),
    mapKind: 'photographic',
    missionSource: 'NASA Cassini / Hubble Global Map (NASA 3D Resources)',
    shortDatasetLabel: 'NASA Jupiter',
    geometricAlbedo: 0.538,
    bondAlbedo: 0.503,
    spectralNote: 'Ammonia-cloud zonal belts, festoons & Great Red Spot anticyclone',
    pbrCalibration: {
      roughness: 0.72,
      metalness: 0.0,
      bumpScaleFactor: 0.24,
      cloudOpacityFactor: 0.25,
      atmosphereOpacityFactor: 0.85,
    },
  },
  saturn: {
    bodyId: 'saturn',
    bodyName: 'Saturn',
    category: 'planet',
    assetUrl: nasaMapUrl('saturn'),
    mapKind: 'photographic',
    missionSource: 'NASA Cassini / Voyager Global Map (NASA 3D Resources)',
    shortDatasetLabel: 'NASA Saturn',
    geometricAlbedo: 0.499,
    bondAlbedo: 0.342,
    spectralNote: 'Silky butterscotch ammonia haze bands & polar vortex hood',
    pbrCalibration: {
      roughness: 0.74,
      metalness: 0.0,
      bumpScaleFactor: 0.2,
      cloudOpacityFactor: 0.3,
      atmosphereOpacityFactor: 0.85,
    },
  },
  uranus: {
    bodyId: 'uranus',
    bodyName: 'Uranus',
    category: 'planet',
    assetUrl: SSC_TEXTURES.uranus.localPath,
    mapKind: 'photographic',
    missionSource: 'Solar System Scope (NASA Voyager 2 mosaic, CC BY 4.0)',
    shortDatasetLabel: 'SSC / Voyager 2',
    geometricAlbedo: 0.488,
    bondAlbedo: 0.3,
    spectralNote: 'Cyan-aquamarine methane haze & subtle polar hood from Solar System Scope (CC BY 4.0)',
    pbrCalibration: {
      roughness: 0.72,
      metalness: 0.0,
      bumpScaleFactor: 0.14,
      cloudOpacityFactor: 0.4,
      atmosphereOpacityFactor: 0.92,
    },
  },
  neptune: {
    bodyId: 'neptune',
    bodyName: 'Neptune',
    category: 'planet',
    assetUrl: nasaMapUrl('neptune'),
    mapKind: 'photographic',
    missionSource: 'NASA Voyager 2 Global Mosaic (NASA 3D Resources)',
    shortDatasetLabel: 'NASA Voyager 2',
    geometricAlbedo: 0.442,
    bondAlbedo: 0.29,
    spectralNote: 'Deep azure CH4 cloud deck, Great Dark Spot & high-altitude cirrus',
    pbrCalibration: {
      roughness: 0.7,
      metalness: 0.0,
      bumpScaleFactor: 0.18,
      cloudOpacityFactor: 0.38,
      atmosphereOpacityFactor: 0.92,
    },
  },
  moon: {
    bodyId: 'moon',
    bodyName: 'Luna',
    category: 'moon',
    assetUrl: nasaMapUrl('moon'),
    mapKind: 'photographic',
    missionSource: 'NASA LRO LROC Global Albedo Mosaic (NASA 3D Resources)',
    shortDatasetLabel: 'NASA LRO LROC',
    geometricAlbedo: 0.136,
    bondAlbedo: 0.11,
    spectralNote: 'Dark basaltic lunar maria vs. bright anorthositic highlands & Tycho rays',
    pbrCalibration: {
      roughness: 0.95,
      metalness: 0.01,
      bumpScaleFactor: 1.0,
      cloudOpacityFactor: 1.0,
      atmosphereOpacityFactor: 1.0,
    },
  },
  phobos: {
    bodyId: 'phobos',
    bodyName: 'Phobos',
    category: 'moon',
    assetUrl: nasaMapUrl('phobos'),
    mapKind: 'photographic',
    missionSource: 'NASA Viking / MRO HiRISE Global Mosaic (NASA 3D Resources)',
    shortDatasetLabel: 'NASA Viking/MRO',
    geometricAlbedo: 0.071,
    bondAlbedo: 0.021,
    spectralNote: 'Dark carbonaceous regolith scarred by Stickney Crater and tidal grooves',
    pbrCalibration: {
      roughness: 0.96,
      metalness: 0.02,
      bumpScaleFactor: 1.05,
      cloudOpacityFactor: 1.0,
      atmosphereOpacityFactor: 1.0,
    },
  },
  deimos: {
    bodyId: 'deimos',
    bodyName: 'Deimos',
    category: 'moon',
    assetUrl: nasaMapUrl('deimos'),
    mapKind: 'photographic',
    missionSource: 'NASA Viking / MRO Global Mosaic (NASA 3D Resources)',
    shortDatasetLabel: 'NASA Viking/MRO',
    geometricAlbedo: 0.068,
    bondAlbedo: 0.025,
    spectralNote: 'Smooth dust-blanketed dark C/D-type outer Martian moon',
    pbrCalibration: {
      roughness: 0.95,
      metalness: 0.02,
      bumpScaleFactor: 0.9,
      cloudOpacityFactor: 1.0,
      atmosphereOpacityFactor: 1.0,
    },
  },
  io: {
    bodyId: 'io',
    bodyName: 'Io',
    category: 'moon',
    assetUrl: nasaMapUrl('io'),
    mapKind: 'photographic',
    missionSource: 'NASA Galileo / Voyager Global Mosaic (NASA 3D Resources)',
    shortDatasetLabel: 'NASA Galileo',
    geometricAlbedo: 0.63,
    bondAlbedo: 0.52,
    spectralNote: 'Sulfur-allotrope frost plains, dark silicate patera & Pele plume ring',
    pbrCalibration: {
      roughness: 0.86,
      metalness: 0.02,
      bumpScaleFactor: 0.8,
      cloudOpacityFactor: 1.0,
      atmosphereOpacityFactor: 1.0,
    },
  },
  europa: {
    bodyId: 'europa',
    bodyName: 'Europa',
    category: 'moon',
    assetUrl: nasaMapUrl('europa'),
    mapKind: 'photographic',
    missionSource: 'NASA Galileo SSI Global Ice Mosaic (NASA 3D Resources)',
    shortDatasetLabel: 'NASA Galileo SSI',
    geometricAlbedo: 0.67,
    bondAlbedo: 0.68,
    spectralNote: 'High-albedo water-ice shell laced with hydrated-salt lineae',
    pbrCalibration: {
      roughness: 0.42,
      metalness: 0.04,
      bumpScaleFactor: 0.65,
      cloudOpacityFactor: 1.0,
      atmosphereOpacityFactor: 1.0,
    },
  },
  ganymede: {
    bodyId: 'ganymede',
    bodyName: 'Ganymede',
    category: 'moon',
    assetUrl: nasaMapUrl('ganymede'),
    mapKind: 'photographic',
    missionSource: 'NASA Galileo / Voyager Global Mosaic (NASA 3D Resources)',
    shortDatasetLabel: 'NASA Galileo',
    geometricAlbedo: 0.43,
    bondAlbedo: 0.43,
    spectralNote: 'Dark cratered Galileo Regio contrasted with bright grooved sulci',
    pbrCalibration: {
      roughness: 0.78,
      metalness: 0.02,
      bumpScaleFactor: 0.85,
      cloudOpacityFactor: 1.0,
      atmosphereOpacityFactor: 1.0,
    },
  },
  callisto: {
    bodyId: 'callisto',
    bodyName: 'Callisto',
    category: 'moon',
    assetUrl: nasaMapUrl('callisto'),
    mapKind: 'photographic',
    missionSource: 'NASA Galileo / Voyager Global Mosaic (NASA 3D Resources)',
    shortDatasetLabel: 'NASA Galileo',
    geometricAlbedo: 0.22,
    bondAlbedo: 0.17,
    spectralNote: 'Ancient dark carbonaceous crust & bright Valhalla ice-impact rings',
    pbrCalibration: {
      roughness: 0.9,
      metalness: 0.02,
      bumpScaleFactor: 0.95,
      cloudOpacityFactor: 1.0,
      atmosphereOpacityFactor: 1.0,
    },
  },
  titan: {
    bodyId: 'titan',
    bodyName: 'Titan',
    category: 'moon',
    assetUrl: nasaMapUrl('titan'),
    mapKind: 'photographic',
    missionSource: 'NASA Cassini ISS / RADAR Mosaic (NASA 3D Resources)',
    shortDatasetLabel: 'NASA Cassini ISS',
    geometricAlbedo: 0.22,
    bondAlbedo: 0.27,
    spectralNote: 'Dense golden-amber organic tholin haze with north polar hood',
    pbrCalibration: {
      roughness: 0.68,
      metalness: 0.0,
      bumpScaleFactor: 0.15,
      cloudOpacityFactor: 1.0,
      atmosphereOpacityFactor: 1.0,
    },
  },
  enceladus: {
    bodyId: 'enceladus',
    bodyName: 'Enceladus',
    category: 'moon',
    assetUrl: nasaMapUrl('enceladus'),
    mapKind: 'photographic',
    missionSource: 'NASA Cassini ISS Global Mosaic (NASA 3D Resources)',
    shortDatasetLabel: 'NASA Cassini ISS',
    geometricAlbedo: 1.375,
    bondAlbedo: 0.81,
    spectralNote: 'Fresh cryo-plume water-ice frost & cyan south-polar tiger stripes',
    pbrCalibration: {
      roughness: 0.34,
      metalness: 0.05,
      bumpScaleFactor: 0.55,
      cloudOpacityFactor: 1.0,
      atmosphereOpacityFactor: 1.0,
    },
  },
  titania: {
    bodyId: 'titania',
    bodyName: 'Titania',
    category: 'moon',
    assetUrl: nasaMapUrl('titania'),
    mapKind: 'photographic',
    missionSource: 'NASA Voyager 2 Global Mosaic (NASA 3D Resources)',
    shortDatasetLabel: 'NASA Voyager 2',
    geometricAlbedo: 0.27,
    bondAlbedo: 0.17,
    spectralNote: 'Water-ice and silicate crust riven by Messina Chasma fault canyons',
    pbrCalibration: {
      roughness: 0.72,
      metalness: 0.02,
      bumpScaleFactor: 0.8,
      cloudOpacityFactor: 1.0,
      atmosphereOpacityFactor: 1.0,
    },
  },
  triton: {
    bodyId: 'triton',
    bodyName: 'Triton',
    category: 'moon',
    assetUrl: nasaMapUrl('triton'),
    mapKind: 'photographic',
    missionSource: 'NASA Voyager 2 Global Mosaic (NASA 3D Resources)',
    shortDatasetLabel: 'NASA Voyager 2',
    geometricAlbedo: 0.76,
    bondAlbedo: 0.72,
    spectralNote: 'Pinkish N2/CH4 cantaloupe terrain & dark cryovolcanic streaks',
    pbrCalibration: {
      roughness: 0.62,
      metalness: 0.02,
      bumpScaleFactor: 0.72,
      cloudOpacityFactor: 1.0,
      atmosphereOpacityFactor: 1.0,
    },
  },
};

export const MAJOR_ALBEDO_PLANET_IDS: ReadonlyArray<string> = [
  'mercury',
  'venus',
  'earth',
  'mars',
  'jupiter',
  'saturn',
  'uranus',
  'neptune',
];

export const MAJOR_ALBEDO_MOON_IDS: ReadonlyArray<string> = [
  'moon',
  'phobos',
  'deimos',
  'io',
  'europa',
  'ganymede',
  'callisto',
  'titan',
  'enceladus',
  'titania',
  'triton',
];

export function getPlanetaryAlbedoDescriptor(
  bodyId: string | null | undefined
): PlanetaryAlbedoDescriptor | null {
  if (!bodyId) return null;
  return PLANETARY_ALBEDO_CATALOG[bodyId] ?? null;
}

export function hasRealSurfaceMap(bodyId: string | null | undefined): boolean {
  const desc = getPlanetaryAlbedoDescriptor(bodyId);
  return Boolean(desc && desc.mapKind === 'photographic' && desc.assetUrl);
}

export function isAlbedoMapSupportedBody(bodyId: string | null | undefined): boolean {
  return getPlanetaryAlbedoDescriptor(bodyId) !== null;
}

/**
 * Resolves the effective surface material source for any planet or moon ID,
 * respecting per-body overrides while safely falling back to `'procedural'`
 * for bodies without a real photographic surface map (e.g., Mercury, Uranus,
 * exoplanets, and minor bodies).
 */
export function resolveEffectiveMaterialSource(
  bodyId: string,
  globalSource: SurfaceMaterialSource,
  overrides?: Readonly<Record<string, SurfaceMaterialSource>> | null
): SurfaceMaterialSource {
  if (!hasRealSurfaceMap(bodyId)) {
    return 'procedural';
  }
  const override = overrides?.[bodyId];
  return override ?? globalSource;
}

export interface SystemAlbedoCoverage {
  supportedPlanets: number;
  supportedMoons: number;
  supportedCount: number;
  totalBodies: number;
  supportedBodyIds: string[];
}

export function getSystemAlbedoCoverage(system: StarSystemData): SystemAlbedoCoverage {
  let supportedPlanets = 0;
  let supportedMoons = 0;
  let totalBodies = 0;
  const supportedBodyIds: string[] = [];

  for (const planet of system.planets) {
    totalBodies += 1;
    if (isAlbedoMapSupportedBody(planet.id)) {
      supportedPlanets += 1;
      supportedBodyIds.push(planet.id);
    }
    if (planet.moons) {
      for (const moon of planet.moons) {
        totalBodies += 1;
        if (isAlbedoMapSupportedBody(moon.id)) {
          supportedMoons += 1;
          supportedBodyIds.push(moon.id);
        }
      }
    }
  }

  return {
    supportedPlanets,
    supportedMoons,
    supportedCount: supportedPlanets + supportedMoons,
    totalBodies,
    supportedBodyIds,
  };
}

export function formatAlbedoValue(value: number): string {
  if (!Number.isFinite(value) || value < 0) return '—';
  return value.toFixed(3);
}
