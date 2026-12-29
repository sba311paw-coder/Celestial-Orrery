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

export type SpacecraftStatusKind =
  | 'operating'
  | 'commissioning'
  | 'retired'
  | 'ended'
  | 'unconfirmed';

export type SpacecraftRealSizeDimension = 'height' | 'length' | 'span' | 'bodyHeight';

export type SpacecraftRealSizeMeasureAxis = 'x' | 'y' | 'z' | 'max' | 'horizontalSpan';

export interface SpacecraftRealSizeSpec {
  /** Which physical dimension is the NASA reference measurement. */
  readonly referenceDimension: SpacecraftRealSizeDimension;
  /** Short plain-language dimension label (e.g. "height (bus + heat shield)", "solar array span"). */
  readonly referenceLabel: string;
  /** Published NASA/mission reference value in meters. */
  readonly referenceMeters: number;
  /** Authoritative agency/mission source for the reference dimension. */
  readonly referenceSource: string;
  /** Euler XYZ rotation in radians applied to the raw GLB so it stands upright (+Y up). */
  readonly upRotationRad: readonly [number, number, number];
  /** Plain-language upright direction note for reports and tests. */
  readonly upDirectionLabel: string;
  /** Axis measured on the oriented model to compute the true scale factor. */
  readonly measureAxis: SpacecraftRealSizeMeasureAxis;
  /** Optional named mesh(es) measured instead of global bounds so thin booms do not shrink the craft. */
  readonly measurePartNames?: ReadonlyArray<string>;
  /** Optional target meters for `measurePartNames` when scaling from a known rigid sub-assembly. */
  readonly measurePartTargetMeters?: number;
  /** True when the craft sits on a plain display stand: its lowest point rests on the stand top. */
  readonly usesStand: boolean;
  /** Wire antennas in the GLB that look like stray lines; hidden in Real size only. */
  readonly hiddenPartNames?: ReadonlyArray<string>;
  /** Long booms: still shown, but left out when centring the craft over its stand or floor spot. */
  readonly boomPartNames?: ReadonlyArray<string>;
}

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
  /** Short plain-language craft category (e.g. "Space telescope", "Solar probe") */
  kind?: string;
  /** Operating agencies/institutions */
  operator?: string;
  /** Launch date and rocket */
  launch?: string;
  /** Where the spacecraft is now (plain language) */
  location?: string;
  /** Human-readable physical size summary (marks approx. where approximate) */
  size?: string;
  /** Primary reference dimension in meters, used for 1:1 Real size view */
  realSizeMeters?: number;
  /** Structured NASA reference dimension, upright orientation, and display stand spec for 1:1 Real size view */
  realSizeSpec?: SpacecraftRealSizeSpec;
  /** True when realSizeMeters / size is approximate */
  sizeApproximate?: boolean;
  /** Key science instruments carried by the spacecraft */
  instruments?: ReadonlyArray<string>;
  /** One or two plain sentences explaining what the spacecraft does */
  whatItDoes?: string;
  /** Two to four short plain-language key discoveries or goals */
  keyDiscoveries?: ReadonlyArray<string>;
  /** Current operational status including an "as of" or confirmation date */
  status?: string;
  /** Visual status category for badge styling */
  statusKind?: SpacecraftStatusKind;
  /** Short authoritative source names */
  sources?: ReadonlyArray<string>;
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
  /** Short plain-language source shown on cards, e.g. "OSIRIS-REx" */
  shortSourceLabel: string;
  /** Published real 3-axis dimensions shown on cards */
  realSizeLabel: string;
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
    kind: 'Interstellar probe',
    operator: 'NASA (JPL)',
    launch: '20 August & 5 September 1977 on Titan IIIE/Centaur',
    location: 'Interstellar space, more than 140 AU beyond the Sun',
    size: '3.7 m dish; ~13 m magnetometer boom (approx.)',
    realSizeMeters: 13.0,
    realSizeSpec: {
      referenceDimension: 'span',
      referenceLabel: 'magnetometer boom span',
      referenceMeters: 13.0,
      referenceSource: 'NASA JPL',
      upRotationRad: [0, 0, 0],
      upDirectionLabel: '+Y (native GLB)',
      measureAxis: 'max',
      usesStand: false,
    },
    sizeApproximate: true,
    instruments: [
      'Cosmic Ray Subsystem',
      'Low-Energy Charged Particles',
      'Magnetometer',
      'Plasma Wave Subsystem',
    ],
    whatItDoes:
      'Explored the outer giant planets and now measures particles and magnetic fields in the space between stars.',
    keyDiscoveries: [
      'Active volcanoes on Jupiter’s moon Io and icy plains on Europa',
      'Only spacecraft to visit Uranus and Neptune up close (Voyager 2)',
      'First human-made spacecraft to cross into interstellar space',
    ],
    status: 'Operating (as of Dec 2026; limited power, select instruments active)',
    statusKind: 'operating',
    sources: ['NASA JPL Voyager Mission'],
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
    kind: 'Infrared space telescope',
    operator: 'NASA with ESA and CSA',
    launch: '25 December 2021 on Ariane 5 from Kourou',
    location: 'Sun–Earth L2 point, about 1.5 million km from Earth',
    size: '21.2 × 14.2 m five-layer sunshield (tennis-court size); 6.5 m gold-coated mirror (18 segments)',
    realSizeMeters: 21.2,
    realSizeSpec: {
      referenceDimension: 'length',
      referenceLabel: 'sunshield length',
      referenceMeters: 21.2,
      referenceSource: 'NASA / ESA / CSA',
      upRotationRad: [0, 0, 0],
      upDirectionLabel: '+Y (mirror above sunshield; native GLB)',
      measureAxis: 'z',
      usesStand: false,
    },
    instruments: [
      'NIRCam',
      'NIRSpec',
      'MIRI',
      'NIRISS with Fine Guidance Sensor',
    ],
    whatItDoes:
      'Captures faint infrared heat light from the earliest galaxies, star nurseries, and distant exoplanet atmospheres behind a giant sunshield.',
    keyDiscoveries: [
      'Spotted galaxies shining less than 300 million years after the Big Bang (including JADES-GS-z14-0)',
      'Made the first clear detection of carbon dioxide in an exoplanet’s atmosphere (WASP-39 b, 2022)',
      'Peered through thick cosmic dust to reveal newborn stars and planet-forming disks',
    ],
    status: 'Operating (as of Dec 2026)',
    statusKind: 'operating',
    sources: ['NASA', 'ESA', 'CSA', 'STScI'],
    colorHex: '#f59e0b',
    orbitalPeriodDays: 180,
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
    kind: 'Wide-field infrared space telescope',
    operator: 'NASA',
    launch: '30 August 2026 on SpaceX Falcon Heavy',
    location: 'Sun–Earth L2 point, about 1.5 million km from Earth',
    size: '~12.7 m tall × 4 m wide (approx., deployed sunshield and solar panels); 2.4 m mirror',
    realSizeMeters: 12.7,
    realSizeSpec: {
      referenceDimension: 'height',
      referenceLabel: 'height',
      referenceMeters: 12.7,
      referenceSource: 'NASA Goddard',
      upRotationRad: [0, 0, 0],
      upDirectionLabel: '+Y (upright telescope; procedural)',
      measureAxis: 'y',
      usesStand: false,
    },
    sizeApproximate: true,
    instruments: [
      '300-megapixel Wide Field Instrument (~100× Hubble’s view)',
      'Coronagraph Instrument (tech demo to image planets beside bright stars)',
    ],
    whatItDoes:
      'Takes giant wide-angle infrared pictures of the sky to study dark energy, map billions of galaxies, and find thousands of exoplanets by gravitational microlensing.',
    keyDiscoveries: [
      'First images shown 7 December 2026: Carina Nebula “Cosmic Cliffs” and Milky Way centre (~300 million stars)',
      'Will survey billions of galaxies to measure how dark energy shapes the cosmos',
      'Will test a starlight-blocking coronagraph for imaging planets next to bright stars',
    ],
    status: 'Commissioning; science starts January 2027 (as of Dec 2026)',
    statusKind: 'commissioning',
    sources: ['NASA Goddard', 'STScI'],
    colorHex: '#c084fc',
    orbitalPeriodDays: 180,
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
    kind: 'Space weather & Earth observatory',
    operator: 'NOAA with NASA and the US Air Force',
    launch: '11 February 2015 on SpaceX Falcon 9',
    location: 'Sun–Earth L1 point, about 1.5 million km toward the Sun',
    size: '~1.8 m main body; ~5.0 m solar array span (approx.)',
    realSizeMeters: 1.8,
    realSizeSpec: {
      referenceDimension: 'bodyHeight',
      referenceLabel: 'body height',
      referenceMeters: 1.8,
      referenceSource: 'NOAA / NASA',
      upRotationRad: [0, 0, 0],
      upDirectionLabel: '+Y (upright bus; native GLB)',
      measureAxis: 'y',
      usesStand: false,
    },
    sizeApproximate: true,
    instruments: [
      'PlasMag solar-wind magnetometer & Faraday cup',
      'EPIC full-disk sunlit Earth colour camera',
      'NISTAR Earth energy-balance radiometer',
    ],
    whatItDoes:
      'Watches the solar wind streaming from the Sun to give Earth early warning of space weather storms, while snapping full-disk colour pictures of Earth’s sunlit side.',
    keyDiscoveries: [
      'Gives 15 to 60 minutes of advance warning before geomagnetic storms hit satellites and power grids',
      'Captures daily sunlit views of Earth’s clouds, dust plumes, ozone, and solar eclipses from space',
    ],
    status: 'Check NOAA for current status (data written Dec 2026)',
    statusKind: 'unconfirmed',
    sources: ['NOAA SWPC', 'NASA EPIC'],
    colorHex: '#38bdf8',
    orbitalPeriodDays: 180,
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
    kind: 'Solar corona probe',
    operator: 'NASA (built and run by Johns Hopkins APL)',
    launch: '12 August 2018 on Delta IV Heavy',
    location: 'Sun-grazing orbit shaped by seven Venus flybys',
    size: '~3 m tall with a 2.3 m wide, 11.4 cm thick carbon-composite heat shield (approx.)',
    realSizeMeters: 3.0,
    realSizeSpec: {
      referenceDimension: 'height',
      referenceLabel: 'height (bus + heat shield)',
      referenceMeters: 3.0,
      referenceSource: 'NASA / Johns Hopkins APL',
      upRotationRad: [Math.PI / 2, 0, 0],
      upDirectionLabel: '+Y (heat shield on top; +90° X from -Z)',
      measureAxis: 'y',
      measurePartNames: ['BUS'],
      usesStand: true,
      hiddenPartNames: ['electricAntennas', 'boom'],
    },
    sizeApproximate: true,
    instruments: ['FIELDS', 'IS☉IS', 'SWEAP', 'WISPR'],
    whatItDoes:
      'Flies straight into the Sun’s outer atmosphere (corona) behind a tough carbon heat shield to learn how the solar wind starts and why the corona is hotter than the Sun’s surface.',
    keyDiscoveries: [
      'On 24 December 2024 passed ~6.1 million km from the Sun’s surface at ~692,000 km/h — the closest and fastest human-made object',
      'Found zig-zagging magnetic “switchbacks” that help energize the solar wind',
      'First spacecraft to fly directly through the Sun’s outer corona',
    ],
    status: 'Operating (as of Dec 2026)',
    statusKind: 'operating',
    sources: ['NASA', 'Johns Hopkins APL'],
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
    orbitDescription: 'Low Earth Orbit (~515 km · 28.5° incl. · ~95 min lap)',
    missionSummary:
      '2.4m UV/optical/near-IR space telescope operating in Low Earth Orbit since 1990 with over 1.6 million observations.',
    kind: 'Space telescope',
    operator: 'NASA with ESA',
    launch: '24 April 1990 on Space Shuttle Discovery (STS-31)',
    location: 'Low Earth orbit ~515 km up (slowly sinking), 28.5° tilt, one lap every ~95 minutes',
    size: '13.2 m long; 2.4 m main mirror',
    realSizeMeters: 13.2,
    realSizeSpec: {
      referenceDimension: 'length',
      referenceLabel: 'length',
      referenceMeters: 13.2,
      referenceSource: 'NASA / ESA',
      upRotationRad: [0, 0, 0],
      upDirectionLabel: '+Y (barrel horizontal on side; native GLB)',
      measureAxis: 'max',
      usesStand: false,
    },
    instruments: [
      'Wide Field Camera 3',
      'Advanced Camera for Surveys',
      'Cosmic Origins Spectrograph',
      'Space Telescope Imaging Spectrograph',
      'Fine Guidance Sensors',
    ],
    whatItDoes:
      'Takes crisp pictures of planets, stars, and faraway galaxies from above Earth’s blurry air; astronauts upgraded it five times between 1993 and 2009.',
    keyDiscoveries: [
      'Measured how fast the universe is expanding',
      'Hubble Deep Field (1995) revealed thousands of galaxies in one tiny patch of sky',
      'Helped show the universe’s expansion is speeding up (dark energy)',
      'First detection of an exoplanet’s atmosphere (2001)',
    ],
    status: 'Operating (one-gyro pointing mode since June 2024; as of Dec 2026)',
    statusKind: 'operating',
    sources: ['NASA', 'ESA', 'STScI'],
    colorHex: '#60a5fa',
    orbitRadiusFactor: 1.14,
    inclinationDeg: 28.5,
    orbitalPeriodDays: 95 / 1440,
    sceneScale: 0.56,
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
    kind: 'Exoplanet survey telescope',
    operator: 'NASA, led by MIT',
    launch: '18 April 2018 on SpaceX Falcon 9',
    location: '13.7-day high Earth orbit in a 2:1 step with the Moon',
    size: '~3.7 m across with solar panels (approx.)',
    realSizeMeters: 3.7,
    realSizeSpec: {
      referenceDimension: 'span',
      referenceLabel: 'solar array span',
      referenceMeters: 3.7,
      referenceSource: 'NASA / MIT',
      upRotationRad: [0, 0, 0],
      upDirectionLabel: '+Y (cameras on top; native GLB)',
      measureAxis: 'x',
      usesStand: false,
    },
    sizeApproximate: true,
    instruments: ['Four wide-field cameras (each 24° × 24°)'],
    whatItDoes:
      'Watches nearby bright stars across almost the whole sky for tiny dips in starlight when a planet passes in front.',
    keyDiscoveries: [
      'Found thousands of planet candidates and hundreds of confirmed exoplanets',
      'Pinpointed nearby worlds close enough for James Webb to study their atmospheres',
    ],
    status: 'Operating in extended mission (as of Dec 2026)',
    statusKind: 'operating',
    sources: ['NASA', 'MIT TESS Mission'],
    colorHex: '#2dd4bf',
    orbitRadiusFactor: 1.94,
    inclinationDeg: 37,
    orbitalPeriodDays: 13.7,
    sceneScale: 0.68,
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
      'Pioneering NASA transit photometer that discovered over 2,600 confirmed exoplanets, proving planets outnumber stars.',
    kind: 'Exoplanet space telescope',
    operator: 'NASA',
    launch: '7 March 2009 on Delta II',
    location: 'Earth-trailing orbit around the Sun',
    size: '4.7 m tall; 0.95 m mirror',
    realSizeMeters: 4.7,
    realSizeSpec: {
      referenceDimension: 'height',
      referenceLabel: 'height',
      referenceMeters: 4.7,
      referenceSource: 'NASA Ames',
      upRotationRad: [0, 0, 0],
      upDirectionLabel: '+Y (aperture on top; native GLB)',
      measureAxis: 'y',
      usesStand: false,
    },
    instruments: ['Photometer camera with 42 CCD chips'],
    whatItDoes:
      'Stared steadily at one patch of sky in Cygnus and Lyra — and later scanned along the ecliptic in the K2 mission (2014–2018) — to catch planets crossing in front of stars.',
    keyDiscoveries: [
      'Discovered over 2,600 confirmed exoplanets',
      'Showed that most stars in our galaxy have planets orbiting them',
      'Found Earth-sized worlds orbiting inside their stars’ habitable zones',
    ],
    status: 'Retired 30 October 2018 (ran out of fuel; still drifts around the Sun)',
    statusKind: 'retired',
    sources: ['NASA Ames', 'NASA Exoplanet Archive'],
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
    kind: 'Jupiter polar orbiter',
    operator: 'NASA (run by JPL)',
    launch: '5 August 2011 on Atlas V (arrived at Jupiter 4 July 2016)',
    location: 'Polar orbit around Jupiter',
    size: '~20 m across its three solar arrays (approx.)',
    realSizeMeters: 20.0,
    realSizeSpec: {
      referenceDimension: 'span',
      referenceLabel: 'solar array span',
      referenceMeters: 20.0,
      referenceSource: 'NASA JPL',
      upRotationRad: [0, 0, 0],
      upDirectionLabel: '+Y (antenna on top; native GLB)',
      measureAxis: 'horizontalSpan',
      usesStand: false,
    },
    sizeApproximate: true,
    instruments: [
      'Microwave Radiometer',
      'JIRAM infrared imager',
      'JunoCam',
      'Magnetometer',
      'Gravity Science',
    ],
    whatItDoes:
      'Swoops over Jupiter’s poles to peer beneath its thick clouds, map its gravity and magnetic field, and study its giant moons up close.',
    keyDiscoveries: [
      'Revealed Jupiter’s core is “fuzzy” (dilute), not a small solid rock ball',
      'Photographed rings of giant cyclones swirling around Jupiter’s north and south poles',
      'Made close flybys of Ganymede, Europa, and volcanic Io',
    ],
    status: 'Status after September 2025 not confirmed in this app (extended mission planned through Sep 2025)',
    statusKind: 'unconfirmed',
    sources: ['NASA JPL', 'SwRI Juno Mission'],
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
    kind: 'Saturn orbiter & Titan lander',
    operator: 'NASA with ESA and the Italian Space Agency (ASI)',
    launch: '15 October 1997 on Titan IVB/Centaur (reached Saturn 1 July 2004)',
    location: 'Historic Saturn mission; ended in Saturn’s atmosphere',
    size: '6.8 m tall; 4.0 m high-gain antenna dish',
    realSizeMeters: 6.8,
    realSizeSpec: {
      referenceDimension: 'height',
      referenceLabel: 'height (main stack; 4.0 m dish)',
      referenceMeters: 6.8,
      referenceSource: 'NASA JPL / ESA / ASI',
      upRotationRad: [-Math.PI / 2, 0, 0],
      upDirectionLabel: '+Y (4.0 m HGA dish on top; -90° X from +Z)',
      measureAxis: 'x',
      measurePartNames: ['Mesh #29-2'],
      measurePartTargetMeters: 4.0,
      usesStand: true,
      hiddenPartNames: [
        'Mesh #13-1', 'Mesh #14-1', 'Mesh #15-1', 'Mesh #16-1', 'Mesh #17-1', 'Mesh #18-1',
      ],
      boomPartNames: [
        '119', '123', 'Mesh #91-1', 'Mesh #92-1', 'Mesh #93-1', 'Mesh #94-1',
        'Mesh #95-1', 'Mesh #96-1', 'Mesh #97-1', 'Mesh #98-1',
      ],
    },
    instruments: [
      'Imaging Science Subsystem cameras',
      'VIMS & CIRS spectrometers',
      'Radar & Magnetometer',
      'Huygens Titan Lander (ESA)',
    ],
    whatItDoes:
      'Studied Saturn, its icy rings, and its moons for 13 years, and sent the Huygens probe down to land on Titan on 14 January 2005 — the farthest landing ever.',
    keyDiscoveries: [
      'Discovered icy water jets erupting from Enceladus’s south pole',
      'Mapped liquid methane lakes and seas on Titan',
      'Uncovered fine wave and spoke details across Saturn’s rings and moons',
    ],
    status: 'Mission ended 15 September 2017 (planned dive into Saturn)',
    statusKind: 'ended',
    sources: ['NASA JPL', 'ESA', 'ASI'],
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
    shortSourceLabel: 'OSIRIS-REx',
    realSizeLabel: '565 × 535 × 508 m',
    matchTokens: ['bennu', '101955'],
  },
  kleopatra: {
    id: 'kleopatra',
    name: '216 Kleopatra',
    designation: '(216) Kleopatra',
    repoPath: '3D Printing/Asteroid 216 Kleopatra/Asteroid 216 Kleopatra.stl',
    localPath: '/nasa/shapes/kleopatra.stl',
    approxSizeMB: 0.2,
    sourceLabel: 'Arecibo Delay-Doppler Radar & VLT/SPHERE Dog-Bone Shape Model',
    shortSourceLabel: 'radar and VLT/SPHERE',
    realSizeLabel: '~270 km long (dog-bone)',
    matchTokens: ['kleopatra', '216'],
  },
  toutatis: {
    id: 'toutatis',
    name: '4179 Toutatis',
    designation: '(4179) Toutatis',
    repoPath: '3D Printing/Asteroid 4179 Toutatis/Asteroid 4179 Toutatis.stl',
    localPath: '/nasa/shapes/toutatis.stl',
    approxSizeMB: 0.61,
    sourceLabel: 'NASA Goldstone Radar & Chang’e 2 Flyby Shape Model',
    shortSourceLabel: 'Goldstone radar, Chang’e 2 flyby',
    realSizeLabel: '4.75 × 2.4 × 1.95 km',
    matchTokens: ['toutatis', '4179'],
  },
  eros: {
    id: 'eros',
    name: '433 Eros',
    designation: '(433) Eros',
    repoPath: '3D Printing/Asteroid 433 Eros/Asteroid 433 Eros.stl',
    localPath: '/nasa/shapes/eros.glb',
    approxSizeMB: 0.69,
    sourceLabel: 'NASA NEAR Shoemaker Laser Rangefinder Shape Model',
    shortSourceLabel: 'NEAR Shoemaker',
    realSizeLabel: '34.4 × 11.2 × 11.2 km',
    matchTokens: ['eros', '433'],
  },
  itokawa: {
    id: 'itokawa',
    name: '25143 Itokawa',
    designation: '(25143) Itokawa',
    repoPath: '3D Printing/Asteroid 25143 Itokawa/Asteroid 25143 Itokawa.stl',
    localPath: '/nasa/shapes/itokawa.glb',
    approxSizeMB: 0.69,
    sourceLabel: 'JAXA Hayabusa / NASA PDS Rubble-Pile Shape Model',
    shortSourceLabel: 'Hayabusa',
    realSizeLabel: '535 × 294 × 209 m',
    matchTokens: ['itokawa', '25143'],
  },
  vesta: {
    id: 'vesta',
    name: '4 Vesta',
    designation: '(4) Vesta',
    repoPath: '3D Printing/Vesta - Rheasilvia/Vesta - Rheasilvia.stl',
    localPath: '/nasa/shapes/vesta.glb',
    approxSizeMB: 0.76,
    sourceLabel: 'NASA Dawn Framing Camera Global Shape Model',
    shortSourceLabel: 'Dawn',
    realSizeLabel: '573 × 557 × 446 km',
    matchTokens: ['vesta'],
  },
};

/**
 * Resolves the local-first URL for an asteroid shape model (supporting both
 * self-hosted `.stl` and simplified `.glb` files under `/nasa/shapes/`),
 * with proxy fallback to NASA-3D-Resources if a local copy is absent.
 */
export function resolveAsteroidShapeUrls(
  shape: NasaAsteroidShapeAsset
): ResolvedNasaAssetUrls {
  const proxyUrl = buildNasaAssetProxyUrl(shape.repoPath);
  if (shape.localPath) {
    return { primaryUrl: shape.localPath, fallbackUrl: proxyUrl };
  }
  return resolveNasaAssetUrls(shape.repoPath);
}

/**
 * Formats the plain-language shape source label for asteroid cards:
 * - "Shape: NASA shape model (<source>)" for scanned asteroids
 * - "Shape: illustrative" for procedural asteroids without a real shape model
 */
export function formatAsteroidShapeLine(
  shape: NasaAsteroidShapeAsset | null | undefined
): string {
  if (!shape) return 'Shape: illustrative';
  return `Shape: NASA shape model (${shape.shortSourceLabel})`;
}

/**
 * Matches any asteroid name or IAU designation against NASA's verified 3D shape models.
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
