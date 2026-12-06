import { StarSystemData } from './systems';

export type SurfaceMaterialSource = 'procedural' | 'albedo-map';
export type BodyMaterialOverride = 'global' | SurfaceMaterialSource;
export type AlbedoMapKind = 'photographic' | 'calibrated-photometric';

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
  /** Local high-resolution equirectangular photographic asset URL when available */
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
 * Solar System planets and 8 major natural satellites (16 major Solar System bodies).
 *
 * Earth, Jupiter, Saturn, and Mercury load local high-resolution equirectangular
 * photographic albedo maps with automatic antimeridian seam-blending and derived
 * photometric roughness/relief maps. Mars, Luna, Venus, Uranus, Neptune, and the
 * outer moons synthesize high-resolution mission-calibrated equirectangular albedo
 * maps from real planetary cartography and Voyager/Cassini/Galileo/LRO photometry.
 */
export const PLANETARY_ALBEDO_CATALOG: Readonly<Record<string, PlanetaryAlbedoDescriptor>> = {
  mercury: {
    bodyId: 'mercury',
    bodyName: 'Mercury',
    category: 'planet',
    assetUrl: '/src/assets/images/albedo_mercury_map_1796431404869.jpg',
    mapKind: 'photographic',
    missionSource: 'NASA MESSENGER MDIS Global Mosaic',
    shortDatasetLabel: 'MESSENGER MDIS',
    geometricAlbedo: 0.142,
    bondAlbedo: 0.088,
    spectralNote: 'Low-reflectance silicate regolith & Caloris smooth plains',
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
    mapKind: 'calibrated-photometric',
    missionSource: 'JAXA Akatsuki / Mariner 10 UV Cloud Albedo',
    shortDatasetLabel: 'Akatsuki UV Albedo',
    geometricAlbedo: 0.689,
    bondAlbedo: 0.76,
    spectralNote: 'High-albedo H2SO4 cloud decks with retrograde Y-wave absorbers',
    pbrCalibration: {
      roughness: 0.76,
      metalness: 0.0,
      bumpScaleFactor: 0.22,
      cloudOpacityFactor: 0.42,
      atmosphereOpacityFactor: 0.9,
    },
  },
  earth: {
    bodyId: 'earth',
    bodyName: 'Earth',
    category: 'planet',
    assetUrl: '/src/assets/images/albedo_earth_map_1796431397659.jpg',
    mapKind: 'photographic',
    missionSource: 'NASA Blue Marble Next Generation (MODIS)',
    shortDatasetLabel: 'NASA Blue Marble',
    geometricAlbedo: 0.367,
    bondAlbedo: 0.306,
    spectralNote: 'Cloud-free continental biomes, polar ice & specular bathymetry',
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
    mapKind: 'calibrated-photometric',
    missionSource: 'NASA Viking Orbiter / MGS MOC Albedo Mosaic',
    shortDatasetLabel: 'Viking / MGS MOC',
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
    assetUrl: '/src/assets/images/albedo_jupiter_map_1796431400462.jpg',
    mapKind: 'photographic',
    missionSource: 'NASA Cassini / Juno Cylindrical Global Mosaic',
    shortDatasetLabel: 'Cassini / Juno Mosaic',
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
    assetUrl: '/src/assets/images/albedo_saturn_map_1796431402201.jpg',
    mapKind: 'photographic',
    missionSource: 'NASA Cassini ISS True-Color Global Mosaic',
    shortDatasetLabel: 'Cassini ISS Mosaic',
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
    mapKind: 'calibrated-photometric',
    missionSource: 'Voyager 2 / HST Calibrated Methane Albedo',
    shortDatasetLabel: 'Voyager 2 / HST',
    geometricAlbedo: 0.488,
    bondAlbedo: 0.3,
    spectralNote: 'Red-absorbing CH4 troposphere with bright seasonal polar collar',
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
    mapKind: 'calibrated-photometric',
    missionSource: 'Voyager 2 / HST Deep-Azure Albedo Profile',
    shortDatasetLabel: 'Voyager 2 / HST',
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
    mapKind: 'calibrated-photometric',
    missionSource: 'NASA LRO LROC WAC Selenographic Albedo',
    shortDatasetLabel: 'LRO LROC WAC',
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
  io: {
    bodyId: 'io',
    bodyName: 'Io',
    category: 'moon',
    mapKind: 'calibrated-photometric',
    missionSource: 'NASA Galileo / Voyager Volcanic Albedo Map',
    shortDatasetLabel: 'Galileo SSI',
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
    mapKind: 'calibrated-photometric',
    missionSource: 'NASA Galileo SSI Global Ice Albedo',
    shortDatasetLabel: 'Galileo SSI',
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
    mapKind: 'calibrated-photometric',
    missionSource: 'NASA Galileo / Voyager Global Albedo Mosaic',
    shortDatasetLabel: 'Galileo / Voyager',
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
    mapKind: 'calibrated-photometric',
    missionSource: 'NASA Galileo / Voyager Dark-Crust Albedo',
    shortDatasetLabel: 'Galileo / Voyager',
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
    mapKind: 'calibrated-photometric',
    missionSource: 'NASA Cassini ISS / Huygens Tholin Haze Albedo',
    shortDatasetLabel: 'Cassini ISS',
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
    mapKind: 'calibrated-photometric',
    missionSource: 'NASA Cassini ISS High-Albedo Ice Mosaic',
    shortDatasetLabel: 'Cassini ISS',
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
  triton: {
    bodyId: 'triton',
    bodyName: 'Triton',
    category: 'moon',
    mapKind: 'calibrated-photometric',
    missionSource: 'NASA Voyager 2 Nitrogen-Frost Albedo',
    shortDatasetLabel: 'Voyager 2 ISS',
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
  'io',
  'europa',
  'ganymede',
  'callisto',
  'titan',
  'enceladus',
  'triton',
];

export function getPlanetaryAlbedoDescriptor(
  bodyId: string | null | undefined
): PlanetaryAlbedoDescriptor | null {
  if (!bodyId) return null;
  return PLANETARY_ALBEDO_CATALOG[bodyId] ?? null;
}

export function isAlbedoMapSupportedBody(bodyId: string | null | undefined): boolean {
  return getPlanetaryAlbedoDescriptor(bodyId) !== null;
}

/**
 * Resolves the effective surface material source for any planet or moon ID,
 * respecting per-body overrides while safely falling back to `'procedural'`
 * for exoplanets and minor bodies without real-world albedo observations.
 */
export function resolveEffectiveMaterialSource(
  bodyId: string,
  globalSource: SurfaceMaterialSource,
  overrides?: Readonly<Record<string, SurfaceMaterialSource>> | null
): SurfaceMaterialSource {
  if (!isAlbedoMapSupportedBody(bodyId)) {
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
