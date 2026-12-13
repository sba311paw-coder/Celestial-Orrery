/**
 * Verified NASA 3D Resources Manifest & Asset Resolver
 * Source: https://github.com/nasa/NASA-3D-Resources (Public Domain / NASA Media Usage Guidelines)
 *
 * Every path in this manifest is verified against nasa/NASA-3D-Resources (master branch)
 * and served through the server's allowlisted, disk-cached `/api/nasa-3d/*` proxy
 * so WebGL textures, GLB spacecraft/supernova models, and STL radar shape scans load
 * cleanly without CORS issues or GitHub API rate limits.
 */

import { apiUrl } from '../utils/apiUrl';
import SELF_HOSTED_NASA_ASSETS from './nasaSelfHostedAssets.json';

export interface SelfHostedNasaAssetSpec {
  id: string;
  category: 'model' | 'map' | 'shape';
  kind: 'glb' | 'jpg' | 'stl';
  repoPath: string;
  localPath: string;
}

const SELF_HOSTED_BY_REPO_PATH: ReadonlyMap<string, SelfHostedNasaAssetSpec> = new Map(
  (SELF_HOSTED_NASA_ASSETS as ReadonlyArray<SelfHostedNasaAssetSpec>).map((entry) => [
    entry.repoPath,
    entry,
  ])
);

export type NasaSpacecraftId =
  | 'voyager-probe'
  | 'jwst'
  | 'roman'
  | 'dscovr'
  | 'parker-solar-probe'
  | 'cassini-huygens'
  | 'juno'
  | 'hubble'
  | 'tess'
  | 'kepler';

export interface NasaSpacecraftAsset {
  id: NasaSpacecraftId;
  name: string;
  shortLabel: string;
  repoPath?: string;
  localPath?: string;
  /** True when the spacecraft uses a lightweight in-code simplified 3D model instead of a GLB */
  procedural?: boolean;
  /** Optional explicit model badge label (e.g. "Simplified model") */
  modelSourceLabel?: string;
  approxSizeMB: number;
  hostType: 'interstellar' | 'lagrange' | 'star' | 'planet' | 'heliocentric';
  hostId: string;
  orbitDescription: string;
  missionSummary: string;
  /** Optional plain-language mission facts shown in the spacecraft info card */
  missionFacts?: ReadonlyArray<string>;
  colorHex: string;
  /** Orbit scene scale multiplier relative to host visual radius (for planet/star orbiters) */
  orbitRadiusFactor?: number;
  /** Inclination in degrees for 3D spacecraft orbit */
  inclinationDeg?: number;
  /** Orbital period in simulation days for visual animation */
  orbitalPeriodDays?: number;
  /** Model scale factor in scene units */
  sceneScale: number;
}

export interface NasaSurfaceMapAsset {
  bodyId: string;
  bodyName: string;
  category: 'planet' | 'moon';
  repoPath: string;
  localPath?: string;
  missionSource: string;
  shortDatasetLabel: string;
  approxSizeMB: number;
}

export type NasaAsteroidShapeId =
  | 'bennu'
  | 'kleopatra'
  | 'toutatis'
  | 'eros'
  | 'itokawa'
  | 'vesta';

export interface NasaAsteroidShapeAsset {
  id: NasaAsteroidShapeId;
  name: string;
  designation: string;
  repoPath: string;
  localPath?: string;
  approxSizeMB: number;
  sourceLabel: string;
  /** Substrings used to match clicked belt asteroids or custom small bodies */
  matchTokens: readonly string[];
}

export type NasaTerrainScanId =
  | 'moon-aristarchus'
  | 'mars-valles-marineris'
  | 'mars-gale-crater'
  | 'vesta-rheasilvia';

export interface NasaTerrainScanAsset {
  id: NasaTerrainScanId;
  name: string;
  bodyId: string;
  bodyName: string;
  repoPath: string;
  approxSizeMB: number;
  instrument: string;
  coordinatesLabel: string;
  summary: string;
  colorHex: string;
  accentHex: string;
}

export type NasaSupernovaGlbId = 'cas-a' | 'cygnus-loop' | 'g292';

export interface NasaSupernovaRemnantAsset {
  id: NasaSupernovaGlbId;
  landmarkId: string;
  name: string;
  repoPath: string;
  approxSizeMB: number;
  observatorySource: string;
  sceneRadius: number;
  emissiveBoost: number;
}

const NASA_PROXY_PREFIX = apiUrl('/api/nasa-3d/');

/**
 * Builds a properly segment-encoded local proxy URL for any NASA-3D-Resources repo path.
 */
export function buildNasaAssetProxyUrl(repoPath: string): string {
  const cleaned = repoPath.replace(/^\/+/, '');
  const encoded = cleaned
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  return `${NASA_PROXY_PREFIX}${encoded}`;
}

/**
 * Returns the self-hosted static path (e.g. `/nasa/models/hubble.glb`) if this NASA asset
 * is bundled under `public/nasa/`, or `null` if it is served via the `/api/nasa-3d/*` proxy.
 */
export function getSelfHostedNasaPath(repoPath: string | undefined): string | null {
  if (!repoPath) return null;
  const cleaned = repoPath.replace(/^\/+/, '');
  return SELF_HOSTED_BY_REPO_PATH.get(cleaned)?.localPath ?? null;
}

export interface ResolvedNasaAssetUrls {
  primaryUrl: string;
  fallbackUrl: string | null;
}

/**
 * Resolves a NASA-3D-Resources repo path into a local-first static URL with automatic
 * fallback to `/api/nasa-3d/*` if the local copy is missing. Large scans, supernovas,
 * and non-bundled shapes resolve directly to the proxy URL with `fallbackUrl: null`.
 */
export function resolveNasaAssetUrls(repoPath: string): ResolvedNasaAssetUrls {
  const proxyUrl = buildNasaAssetProxyUrl(repoPath);
  const localPath = getSelfHostedNasaPath(repoPath);
  if (localPath) {
    return { primaryUrl: localPath, fallbackUrl: proxyUrl };
  }
  return { primaryUrl: proxyUrl, fallbackUrl: null };
}

export const NASA_SPACECRAFT_ASSETS: Readonly<Record<NasaSpacecraftId, NasaSpacecraftAsset>> = {
  'voyager-probe': {
    id: 'voyager-probe',
    name: 'Voyager 1 & 2 Interstellar Probes',
    shortLabel: 'Voyager',
    repoPath: '3D Models/Voyager Probe (A)/Voyager Probe (A).glb',
    localPath: '/nasa/models/voyager-probe.glb',
    approxSizeMB: 0.27,
    hostType: 'interstellar',
    hostId: 'sol',
    orbitDescription: 'Hyperbolic Interstellar Escape Trajectories (>140 AU)',
    missionSummary:
      'Twin NASA JPL deep-space probes operating beyond the heliopause in interstellar space.',
    colorHex: '#fbbf24',
    sceneScale: 2.35,
  },
  jwst: {
    id: 'jwst',
    name: 'James Webb Space Telescope',
    shortLabel: 'JWST',
    repoPath: '3D Models/James Webb Space Telescope (B)/James Webb Space Telescope (B).glb',
    localPath: '/nasa/models/jwst.glb',
    approxSizeMB: 0.96,
    hostType: 'lagrange',
    hostId: 'L2',
    orbitDescription: 'Sun–Earth L2 Halo Orbit (~1.5M km anti-sunward)',
    missionSummary:
      '6.5m gold-coated beryllium infrared observatory shielded by a 5-layer Kapton sunshield at Sun–Earth L2.',
    colorHex: '#f59e0b',
    sceneScale: 1.55,
  },
  roman: {
    id: 'roman',
    name: 'Nancy Grace Roman Space Telescope',
    shortLabel: 'Roman',
    procedural: true,
    modelSourceLabel: 'Simplified model',
    approxSizeMB: 0,
    hostType: 'lagrange',
    hostId: 'L2',
    orbitDescription: 'Sun–Earth L2 Halo Orbit (~1.5 million km from Earth)',
    missionSummary:
      'NASA wide-field infrared space telescope launched 30 August 2026 on a SpaceX Falcon Heavy to Sun–Earth L2 (~1.5 million km from Earth). Its 2.4 m mirror matches Hubble in size while capturing a ~100× larger field of view with a 300-megapixel Wide Field Instrument and a Coronagraph Instrument. NASA revealed Roman’s first images on 7 December 2026 — including a 1.3-billion-pixel view of the Carina Nebula’s Cosmic Cliffs and a view toward the Milky Way center holding ~300 million stars — ahead of science operations starting January 2027.',
    missionFacts: [
      'Launched 30 August 2026 on a SpaceX Falcon Heavy to Sun–Earth L2 (~1.5 million km from Earth).',
      '2.4 m mirror (same size as Hubble’s) with a ~100× larger field of view.',
      'Carries a 300-megapixel Wide Field Instrument and a Coronagraph Instrument.',
      'First images revealed 7 December 2026: 1.3-billion-pixel Carina Nebula Cosmic Cliffs and Milky Way center (~300 million stars).',
      'Primary science mission planned to begin January 2027.',
    ],
    colorHex: '#c084fc',
    sceneScale: 1.4,
  },
  dscovr: {
    id: 'dscovr',
    name: 'DSCOVR (Deep Space Climate Observatory)',
    shortLabel: 'DSCOVR',
    repoPath:
      '3D Models/Deep Space Climate Observatory (DSCOVR) (Triana)/Deep Space Climate Observatory (DSCOVR) (Triana).glb',
    localPath: '/nasa/models/dscovr.glb',
    approxSizeMB: 0.11,
    hostType: 'lagrange',
    hostId: 'L1',
    orbitDescription: 'Sun–Earth L1 Lissajous Orbit (~1.5M km sunward)',
    missionSummary:
      'NOAA/NASA space weather sentinel monitoring solar wind storms and full-disk sunlit Earth from L1.',
    colorHex: '#38bdf8',
    sceneScale: 1.2,
  },
  'parker-solar-probe': {
    id: 'parker-solar-probe',
    name: 'Parker Solar Probe',
    shortLabel: 'Parker Solar',
    repoPath: '3D Models/Parker Solar Probe/Parker Solar Probe.glb',
    localPath: '/nasa/models/parker-solar-probe.glb',
    approxSizeMB: 0.42,
    hostType: 'star',
    hostId: 'sol',
    orbitDescription: 'Inner Corona Perihelion Flyby (~6.1M km / 9.86 R☉)',
    missionSummary:
      'Fastest human-made object (~692,000 km/h), diving directly through the solar corona behind its carbon-composite heat shield.',
    colorHex: '#fb923c',
    orbitRadiusFactor: 1.56,
    inclinationDeg: 3.4,
    orbitalPeriodDays: 88,
    sceneScale: 1.05,
  },
  hubble: {
    id: 'hubble',
    name: 'Hubble Space Telescope',
    shortLabel: 'Hubble',
    repoPath: '3D Models/Hubble Space Telescope (A)/Hubble Space Telescope (A).glb',
    localPath: '/nasa/models/hubble.glb',
    approxSizeMB: 1.62,
    hostType: 'planet',
    hostId: 'earth',
    orbitDescription: 'Low Earth Orbit (535 km · 28.5° incl.)',
    missionSummary:
      '2.4m UV/optical/near-IR space telescope operating in Low Earth Orbit since 1990 with over 1.6 million observations.',
    colorHex: '#60a5fa',
    orbitRadiusFactor: 1.52,
    inclinationDeg: 28.5,
    orbitalPeriodDays: 1.8,
    sceneScale: 0.62,
  },
  tess: {
    id: 'tess',
    name: 'TESS (Transiting Exoplanet Survey Satellite)',
    shortLabel: 'TESS',
    repoPath:
      '3D Models/Transiting Exoplanet Survey Satellite (TESS) (B)/Transiting Exoplanet Survey Satellite (TESS) (B).glb',
    localPath: '/nasa/models/tess.glb',
    approxSizeMB: 1.62,
    hostType: 'planet',
    hostId: 'earth',
    orbitDescription: '2:1 Lunar-Resonant High Earth Orbit (13.7d)',
    missionSummary:
      'All-sky NASA exoplanet hunter using four wide-field cameras to detect transiting worlds around nearby bright stars.',
    colorHex: '#2dd4bf',
    orbitRadiusFactor: 2.95,
    inclinationDeg: 37,
    orbitalPeriodDays: 13.7,
    sceneScale: 0.7,
  },
  kepler: {
    id: 'kepler',
    name: 'Kepler Space Telescope',
    shortLabel: 'Kepler',
    repoPath: '3D Models/Kepler (B)/Kepler (B).glb',
    localPath: '/nasa/models/kepler.glb',
    approxSizeMB: 0.01,
    hostType: 'heliocentric',
    hostId: 'earth',
    orbitDescription: 'Earth-Trailing Heliocentric Orbit (1.013 AU · 372.5d)',
    missionSummary:
      'Pioneering NASA transit photometer that discovered over 2,700 confirmed exoplanets, proving planets outnumber stars.',
    colorHex: '#a78bfa',
    orbitRadiusFactor: 1.0,
    inclinationDeg: 0.45,
    orbitalPeriodDays: 372.5,
    sceneScale: 0.85,
  },
  juno: {
    id: 'juno',
    name: 'Juno Jupiter Orbiter',
    shortLabel: 'Juno',
    repoPath: '3D Models/Juno (B)/Juno (B).glb',
    localPath: '/nasa/models/juno.glb',
    approxSizeMB: 0.25,
    hostType: 'planet',
    hostId: 'jupiter',
    orbitDescription: 'Jupiter Polar Orbit (89.8° incl. · 33d)',
    missionSummary:
      'Solar-powered polar orbiter probing Jupiter’s deep magnetosphere, water abundance, and polar cyclones with three massive 9m arrays.',
    colorHex: '#fdba74',
    orbitRadiusFactor: 1.48,
    inclinationDeg: 89.8,
    orbitalPeriodDays: 33,
    sceneScale: 0.95,
  },
  'cassini-huygens': {
    id: 'cassini-huygens',
    name: 'Cassini–Huygens Saturn Orbiter',
    shortLabel: 'Cassini',
    repoPath: '3D Models/Cassini-Huygens (B)/Cassini-Huygens (B).glb',
    localPath: '/nasa/models/cassini-huygens.glb',
    approxSizeMB: 0.39,
    hostType: 'planet',
    hostId: 'saturn',
    orbitDescription: 'Saturnian Ring-Grazing Orbit (Grand Finale)',
    missionSummary:
      'Flagship NASA/ESA/ASI orbiter that studied Saturn for 13 years, discovered Enceladus cryo-plumes, and deployed Huygens to Titan.',
    colorHex: '#fde047',
    orbitRadiusFactor: 2.68,
    inclinationDeg: 61.7,
    orbitalPeriodDays: 6.5,
    sceneScale: 0.88,
  },
};

export const NASA_ORBITING_FLEET_IDS: ReadonlyArray<NasaSpacecraftId> = [
  'parker-solar-probe',
  'hubble',
  'tess',
  'kepler',
  'juno',
  'cassini-huygens',
];

export const NASA_LAGRANGE_SPACECRAFT_IDS: ReadonlyArray<NasaSpacecraftId> = [
  'dscovr',
  'jwst',
  'roman',
];

export const NASA_SURFACE_MAPS: Readonly<Record<string, NasaSurfaceMapAsset>> = {
  venus: {
    bodyId: 'venus',
    bodyName: 'Venus',
    category: 'planet',
    repoPath: 'Images and Textures/Venus/Venus.jpg',
    missionSource: 'NASA Magellan / Mariner 10 Global Mosaic (NASA 3D Resources)',
    shortDatasetLabel: 'NASA Magellan',
    approxSizeMB: 1.11,
  },
  earth: {
    bodyId: 'earth',
    bodyName: 'Earth',
    category: 'planet',
    repoPath: 'Images and Textures/Earth (A)/Earth (A).jpg',
    missionSource: 'NASA Blue Marble Global Map (NASA 3D Resources)',
    shortDatasetLabel: 'NASA Earth (A)',
    approxSizeMB: 1.4,
  },
  mars: {
    bodyId: 'mars',
    bodyName: 'Mars',
    category: 'planet',
    repoPath: 'Images and Textures/Mars/Mars.jpg',
    missionSource: 'NASA Viking / MGS Global Color Mosaic (NASA 3D Resources)',
    shortDatasetLabel: 'NASA Viking/MGS',
    approxSizeMB: 0.93,
  },
  jupiter: {
    bodyId: 'jupiter',
    bodyName: 'Jupiter',
    category: 'planet',
    repoPath: 'Images and Textures/Jupiter/Jupiter.jpg',
    missionSource: 'NASA Cassini / Hubble Global Map (NASA 3D Resources)',
    shortDatasetLabel: 'NASA Jupiter',
    approxSizeMB: 0.23,
  },
  saturn: {
    bodyId: 'saturn',
    bodyName: 'Saturn',
    category: 'planet',
    repoPath: 'Images and Textures/Saturn/Saturn.jpg',
    missionSource: 'NASA Cassini / Voyager Global Map (NASA 3D Resources)',
    shortDatasetLabel: 'NASA Saturn',
    approxSizeMB: 0.28,
  },
  neptune: {
    bodyId: 'neptune',
    bodyName: 'Neptune',
    category: 'planet',
    repoPath: 'Images and Textures/Neptune/Neptune.jpg',
    missionSource: 'NASA Voyager 2 Global Mosaic (NASA 3D Resources)',
    shortDatasetLabel: 'NASA Voyager 2',
    approxSizeMB: 0.2,
  },
  moon: {
    bodyId: 'moon',
    bodyName: 'Luna',
    category: 'moon',
    repoPath: 'Images and Textures/Moon/Moon.jpg',
    missionSource: 'NASA LRO LROC Global Albedo Mosaic (NASA 3D Resources)',
    shortDatasetLabel: 'NASA LRO LROC',
    approxSizeMB: 2.82,
  },
  phobos: {
    bodyId: 'phobos',
    bodyName: 'Phobos',
    category: 'moon',
    repoPath: 'Images and Textures/Mars - Phobos/Mars - Phobos.jpg',
    missionSource: 'NASA Viking / MRO HiRISE Global Mosaic (NASA 3D Resources)',
    shortDatasetLabel: 'NASA Viking/MRO',
    approxSizeMB: 0.57,
  },
  deimos: {
    bodyId: 'deimos',
    bodyName: 'Deimos',
    category: 'moon',
    repoPath: 'Images and Textures/Mars - Deimos/Mars - Deimos.jpg',
    missionSource: 'NASA Viking / MRO Global Mosaic (NASA 3D Resources)',
    shortDatasetLabel: 'NASA Viking/MRO',
    approxSizeMB: 0.46,
  },
  io: {
    bodyId: 'io',
    bodyName: 'Io',
    category: 'moon',
    repoPath: 'Images and Textures/Jupiter - Io (A)/Jupiter - Io (A).jpg',
    missionSource: 'NASA Galileo / Voyager Global Mosaic (NASA 3D Resources)',
    shortDatasetLabel: 'NASA Galileo',
    approxSizeMB: 0.67,
  },
  europa: {
    bodyId: 'europa',
    bodyName: 'Europa',
    category: 'moon',
    repoPath: 'Images and Textures/Jupiter - Europa/Jupiter - Europa.jpg',
    missionSource: 'NASA Galileo SSI Global Ice Mosaic (NASA 3D Resources)',
    shortDatasetLabel: 'NASA Galileo SSI',
    approxSizeMB: 0.58,
  },
  ganymede: {
    bodyId: 'ganymede',
    bodyName: 'Ganymede',
    category: 'moon',
    repoPath: 'Images and Textures/Jupiter - Ganymede/Jupiter - Ganymede.jpg',
    missionSource: 'NASA Galileo / Voyager Global Mosaic (NASA 3D Resources)',
    shortDatasetLabel: 'NASA Galileo',
    approxSizeMB: 0.68,
  },
  callisto: {
    bodyId: 'callisto',
    bodyName: 'Callisto',
    category: 'moon',
    repoPath: 'Images and Textures/Jupiter - Callisto/Jupiter - Callisto.jpg',
    missionSource: 'NASA Galileo / Voyager Global Mosaic (NASA 3D Resources)',
    shortDatasetLabel: 'NASA Galileo',
    approxSizeMB: 0.75,
  },
  enceladus: {
    bodyId: 'enceladus',
    bodyName: 'Enceladus',
    category: 'moon',
    repoPath: 'Images and Textures/Saturn - Enceladus/Saturn - Enceladus.jpg',
    missionSource: 'NASA Cassini ISS Global Mosaic (NASA 3D Resources)',
    shortDatasetLabel: 'NASA Cassini ISS',
    approxSizeMB: 0.45,
  },
  titan: {
    bodyId: 'titan',
    bodyName: 'Titan',
    category: 'moon',
    repoPath: 'Images and Textures/Saturn - Titan/Saturn - Titan.jpg',
    missionSource: 'NASA Cassini ISS / RADAR Mosaic (NASA 3D Resources)',
    shortDatasetLabel: 'NASA Cassini ISS',
    approxSizeMB: 0.05,
  },
  titania: {
    bodyId: 'titania',
    bodyName: 'Titania',
    category: 'moon',
    repoPath: 'Images and Textures/Uranus - Titania/Uranus - Titania.jpg',
    missionSource: 'NASA Voyager 2 Global Mosaic (NASA 3D Resources)',
    shortDatasetLabel: 'NASA Voyager 2',
    approxSizeMB: 0.27,
  },
  triton: {
    bodyId: 'triton',
    bodyName: 'Triton',
    category: 'moon',
    repoPath: 'Images and Textures/Neptune - Triton/Neptune - Triton.jpg',
    missionSource: 'NASA Voyager 2 Global Mosaic (NASA 3D Resources)',
    shortDatasetLabel: 'NASA Voyager 2',
    approxSizeMB: 0.23,
  },
};

export const NASA_ASTEROID_SHAPE_MODELS: Readonly<
  Record<NasaAsteroidShapeId, NasaAsteroidShapeAsset>
> = {
  bennu: {
    id: 'bennu',
    name: '101955 Bennu',
    designation: '(101955) Bennu',
    repoPath: '3D Printing/Asteroid 101955 Bennu/Asteroid 101955 Bennu.stl',
    localPath: '/nasa/shapes/bennu.stl',
    approxSizeMB: 2.34,
    sourceLabel: 'NASA OSIRIS-REx OLA Laser Altimetry Shape Model',
    matchTokens: ['bennu', '101955'],
  },
  kleopatra: {
    id: 'kleopatra',
    name: '216 Kleopatra',
    designation: '(216) Kleopatra',
    repoPath: '3D Printing/Asteroid 216 Kleopatra/Asteroid 216 Kleopatra.stl',
    localPath: '/nasa/shapes/kleopatra.stl',
    approxSizeMB: 0.2,
    sourceLabel: 'Arecibo Delay-Doppler Radar Dog-Bone Shape Model',
    matchTokens: ['kleopatra', '216'],
  },
  toutatis: {
    id: 'toutatis',
    name: '4179 Toutatis',
    designation: '(4179) Toutatis',
    repoPath: '3D Printing/Asteroid 4179 Toutatis/Asteroid 4179 Toutatis.stl',
    localPath: '/nasa/shapes/toutatis.stl',
    approxSizeMB: 0.61,
    sourceLabel: 'NASA Goldstone/Arecibo Radar Shape Model',
    matchTokens: ['toutatis', '4179'],
  },
  eros: {
    id: 'eros',
    name: '433 Eros',
    designation: '(433) Eros',
    repoPath: '3D Printing/Asteroid 433 Eros/Asteroid 433 Eros.stl',
    approxSizeMB: 9.58,
    sourceLabel: 'NASA NEAR Shoemaker Laser Rangefinder Shape Model',
    matchTokens: ['eros', '433'],
  },
  itokawa: {
    id: 'itokawa',
    name: '25143 Itokawa',
    designation: '(25143) Itokawa',
    repoPath: '3D Printing/Asteroid 25143 Itokawa/Asteroid 25143 Itokawa.stl',
    approxSizeMB: 9.55,
    sourceLabel: 'JAXA Hayabusa / NASA PDS Rubble-Pile Shape Model',
    matchTokens: ['itokawa', '25143'],
  },
  vesta: {
    id: 'vesta',
    name: '4 Vesta (Rheasilvia Basin)',
    designation: '(4) Vesta',
    repoPath: '3D Printing/Vesta - Rheasilvia/Vesta - Rheasilvia.stl',
    approxSizeMB: 19.07,
    sourceLabel: 'NASA Dawn Framing Camera Stereo Topography',
    matchTokens: ['vesta'],
  },
};

/**
 * Matches any asteroid name or IAU designation against NASA's verified 3D STL shape models.
 */
export function matchNasaAsteroidShape(
  nameOrDesignation: string | null | undefined
): NasaAsteroidShapeAsset | null {
  if (!nameOrDesignation) return null;
  const lower = nameOrDesignation.toLowerCase();
  for (const asset of Object.values(NASA_ASTEROID_SHAPE_MODELS)) {
    for (const token of asset.matchTokens) {
      if (token === '216' || token === '433' || token === '4179' || token === '25143' || token === '101955') {
        const re = new RegExp(`(?:^|[^0-9])${token}(?:[^0-9]|$)`);
        if (re.test(lower)) return asset;
      } else if (lower.includes(token)) {
        return asset;
      }
    }
  }
  return null;
}

export const NASA_TERRAIN_SCAN_MODELS: ReadonlyArray<NasaTerrainScanAsset> = [
  {
    id: 'moon-aristarchus',
    name: 'Moon — Aristarchus Crater & Plateau',
    bodyId: 'earth',
    bodyName: 'Luna (Earth)',
    repoPath: '3D Printing/Moon - Aristarchus Region/Moon - Aristarchus Region.stl',
    approxSizeMB: 6.19,
    instrument: 'NASA LRO LOLA Laser Altimeter',
    coordinatesLabel: '23.7°N, 47.4°W · 40 km bright rayed crater',
    summary:
      'Real Lunar Reconnaissance Orbiter elevation mesh of the brightest large formation on the Moon—a young 3.7-km-deep impact crater perched beside the volcanic Aristarchus Plateau.',
    colorHex: '#cbd5e1',
    accentHex: '#38bdf8',
  },
  {
    id: 'mars-valles-marineris',
    name: 'Mars — Valles Marineris Canyon',
    bodyId: 'mars',
    bodyName: 'Mars',
    repoPath: '3D Printing/Mars - Valles Marineris (C)/Mars - Valles Marineris (C).stl',
    approxSizeMB: 11.79,
    instrument: 'NASA Mars Global Surveyor MOLA',
    coordinatesLabel: '13.9°S, 59.2°W · 7 km deep tectonic rift',
    summary:
      'Authentic MOLA laser-altimetry relief mesh spanning the central chasmata of Valles Marineris—the Solar System’s grandest canyon system.',
    colorHex: '#c26d47',
    accentHex: '#fb923c',
  },
  {
    id: 'mars-gale-crater',
    name: 'Mars — Gale Crater & Mount Sharp',
    bodyId: 'mars',
    bodyName: 'Mars',
    repoPath: '3D Printing/Mars - Gale Crater/Mars - Gale Crater.stl',
    approxSizeMB: 19.07,
    instrument: 'NASA MRO HiRISE / MOLA · Curiosity Site',
    coordinatesLabel: '5.4°S, 137.8°E · 154 km ancient lakebed',
    summary:
      'True orbital elevation scan of Gale Crater and its 5.5-km central layered peak Aeolis Mons (Mount Sharp), currently traversed by NASA’s Curiosity rover.',
    colorHex: '#b8623d',
    accentHex: '#f59e0b',
  },
  {
    id: 'vesta-rheasilvia',
    name: '4 Vesta — Rheasilvia South-Pole Basin',
    bodyId: 'mars',
    bodyName: '4 Vesta (Main Belt)',
    repoPath: '3D Printing/Vesta - Rheasilvia/Vesta - Rheasilvia.stl',
    approxSizeMB: 19.07,
    instrument: 'NASA Dawn Framing Camera',
    coordinatesLabel: '75°S, 301°E · 505 km basin · 22 km central peak',
    summary:
      'Stereo-topography scan of the colossal south-polar impact crater on protoplanet (4) Vesta, featuring a central peak towering 22 km above the basin floor.',
    colorHex: '#94a3b8',
    accentHex: '#a78bfa',
  },
];

export const NASA_SUPERNOVA_REMNANTS: Readonly<
  Record<NasaSupernovaGlbId, NasaSupernovaRemnantAsset>
> = {
  'cas-a': {
    id: 'cas-a',
    landmarkId: 'mw-cassiopeia-a',
    name: 'Cassiopeia A Supernova Remnant (2025)',
    repoPath:
      '3D Models/Cassiopeia A Supernova (C) (2025)/Cassiopeia A Supernova (C) (2025).glb',
    approxSizeMB: 8.11,
    observatorySource: 'NASA Chandra X-ray + JWST NIRCam/MIRI 3D Tomography (2025)',
    sceneRadius: 7.4,
    emissiveBoost: 0.72,
  },
  'cygnus-loop': {
    id: 'cygnus-loop',
    landmarkId: 'mw-cygnus-loop',
    name: 'Cygnus Loop (Veil Nebula) Supernova',
    repoPath: '3D Models/Cygnus Loop Supernova/Cygnus Loop Supernova.glb',
    approxSizeMB: 2.75,
    observatorySource: 'NASA Chandra / Hubble / GALEX 3D Shell Reconstruction',
    sceneRadius: 6.4,
    emissiveBoost: 0.68,
  },
  g292: {
    id: 'g292',
    landmarkId: 'mw-g292',
    name: 'G292.0+1.8 Oxygen-Rich Supernova Remnant',
    repoPath: '3D Models/G292.0+1.8 Supernova Remnant/G292.0+1.8 Supernova Remnant.glb',
    approxSizeMB: 1.14,
    observatorySource: 'NASA Chandra X-ray Observatory 3D Ejecta Model',
    sceneRadius: 6.0,
    emissiveBoost: 0.74,
  },
};

export function getNasaSupernovaAssetByLandmarkId(
  landmarkId: string | null | undefined
): NasaSupernovaRemnantAsset | null {
  if (!landmarkId) return null;
  for (const item of Object.values(NASA_SUPERNOVA_REMNANTS)) {
    if (item.landmarkId === landmarkId) return item;
  }
  return null;
}
