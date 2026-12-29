/**
 * Scientifically calibrated catalog of the Milky Way Galaxy (ESA Gaia DR4 / BeSSeL VLBI /
 * GRAVITY Collaboration), 36 neighboring galaxies across the Milky Way Satellite Subgroup,
 * Local Group, Nearby Galaxy Groups, Virgo & Fornax Clusters (TRGB / Cepheid / Rubin EDP2 /
 * Cosmicflows-4), and the Laniakea & Cosmic Web supercluster scale (Cosmicflows-4 / DESI /
 * Euclid DR1-Foundation / JWST Cosmic Dawn).
 */

export type CosmicScaleMode = 'milky-way' | 'local-group' | 'cosmic-web';

export type GalaxyRegionFilter =
  | 'all'
  | 'mw-satellites'
  | 'local-group'
  | 'nearby-groups'
  | 'virgo-active';

export type GalaxyMorphologyCategory =
  | 'barred-spiral'
  | 'spiral'
  | 'elliptical'
  | 'lenticular'
  | 'irregular'
  | 'dwarf-spheroidal';

export interface MilkyWaySpiralArm {
  id: string;
  name: string;
  shortLabel: string;
  isMajor: boolean;
  /** Logarithmic spiral pitch angle in degrees (Reid et al. 2019 BeSSeL) */
  pitchAngleDeg: number;
  /** Starting azimuth around Galactic Center in degrees */
  startAngleDeg: number;
  /** Starting galactocentric radius in kly */
  startRadiusKly: number;
  /** Angular sweep along the disk in degrees */
  sweepDeg: number;
  /** Arm color tint hex */
  colorHex: string;
  notes: string;
}

export type GalaxyPlanetDetectionStatus =
  | 'confirmed'
  | 'candidate'
  | 'disks-observed'
  | 'none-detected';

export type GalaxyAtmosphereDataStatus =
  | 'planetary-spectra'
  | 'ism-disk-spectra'
  | 'gas-depleted';

export interface ExtragalacticPlanetCandidate {
  name: string;
  method: string;
  estimate: string;
  reference: string;
  statusNote: string;
}

export interface GalaxyPlanetaryData {
  planetStatus: GalaxyPlanetDetectionStatus;
  planetStatusLabel: string;
  confirmedCountLabel: string;
  atmosphereStatus: GalaxyAtmosphereDataStatus;
  atmosphereStatusLabel: string;
  /** Host galaxy metallicity relative to Solar ([Fe/H] or Z/Z☉) */
  metallicityLabel: string;
  /** Real spectroscopically detected molecules, ices, or ions (planetary or ISM/disk) */
  detectedSpecies: string[];
  /** Primary spectroscopic observatories providing the gas/atmosphere data */
  spectroscopySource: string;
  /** Optional peer-reviewed extragalactic planet candidate */
  notableCandidate?: ExtragalacticPlanetCandidate;
  /** Concise scientific explanation of planet & atmosphere detectability */
  summary: string;
  /** Optional simulated star system IDs in this app that the user can jump directly into */
  explorableSystemIds?: string[];
}

export interface MilkyWayLandmarkRecord {
  id: string;
  name: string;
  category:
    | 'solar-system'
    | 'galactic-core'
    | 'globular-cluster'
    | 'star-forming'
    | 'spiral-arm'
    | 'supernova-remnant';
  /** Galactocentric coordinates in thousands of light-years (kly); Galactic Center = (0,0,0) */
  galX_kly: number;
  galY_kly: number; // height above Galactic midplane (+Y = North Galactic Pole)
  galZ_kly: number;
  distanceFromSunKly: number;
  distanceFromCenterKly: number;
  colorHex: string;
  massLabel: string;
  ageOrPeriodLabel: string;
  highlights: string;
  planetaryData: GalaxyPlanetaryData;
}

export interface NeighborGalaxyRecord {
  id: string;
  name: string;
  catalogId: string;
  region: Exclude<GalaxyRegionFilter, 'all'>;
  groupName: string;
  morphology: string;
  morphologyCategory: GalaxyMorphologyCategory;
  /** J2000 Galactic longitude l in degrees [0..360) */
  galLonDeg: number;
  /** J2000 Galactic latitude b in degrees [-90..+90] */
  galLatDeg: number;
  /** Heliocentric / Milky Way distance in millions of light-years (Mly) */
  distanceMly: number;
  /** Optical/stellar disk diameter in thousands of light-years (kly) */
  diameterKly: number;
  /** Total virial or stellar mass summary */
  massLabel: string;
  /** Estimated star count summary */
  starCountLabel: string;
  /** Heliocentric radial velocity in km/s (negative = approaching / blueshifted) */
  radialVelocityKmS: number;
  /** Visual inclination in degrees [0 = face-on, 90 = edge-on] */
  inclinationDeg: number;
  /** Position angle tilt in degrees for 3D disk orientation */
  positionAngleDeg: number;
  /** Primary visual color hex */
  colorHex: string;
  /** Secondary core/bulge color hex */
  coreColorHex: string;
  /** Optional relativistic AGN jet indicator (e.g. Centaurus A, M87) */
  hasRelativisticJet?: boolean;
  /** Optional tidal/merger interaction partner ID */
  companionId?: string;
  /** Concise latest scientific highlights (Gaia DR3, JWST, EHT, HST, Cosmicflows-4) */
  notes: string;
  /** Optional curated NASA Image Library search query override for names that return noisy matches */
  curatedImageQuery?: string;
  /** Scientifically calibrated planets, candidates, and atmospheric/ISM spectroscopy availability */
  planetaryData: GalaxyPlanetaryData;
}

export interface GalaxySceneNode {
  galaxy: NeighborGalaxyRecord;
  /** True 3D Galactic Cartesian vector in Mly (+X toward Galactic Center l=0, +Y North Galactic Pole b=90, +Z l=90) */
  absMlyX: number;
  absMlyY: number;
  absMlyZ: number;
  /** Unit direction vector from the Milky Way */
  dirX: number;
  dirY: number;
  dirZ: number;
  /** Distance in megaparsecs (Mpc) */
  distanceMpc: number;
  /** Mapped 3D scene coordinates in the Local Group / Extragalactic shell */
  sceneX: number;
  sceneY: number;
  sceneZ: number;
  sceneRadius: number;
  /** Visual 3D model scale radius in scene units */
  visualRadius: number;
  isMilkyWay: boolean;
}

export interface GalaxyGroupLink {
  fromId: string;
  toId: string;
  kind: 'satellite' | 'merger-path' | 'group-bridge' | 'supercluster';
  label: string;
}

export const GALAXY_ROTATION_SPEED_PRESETS = [0.5, 1, 2, 4] as const;

export interface GalaxyLayerOptions {
  showDistanceRings: boolean;
  showDropStems: boolean;
  showGroupFilaments: boolean;
  showArmLabels: boolean;
  showBlackHoles: boolean;
  showGalacticStructures: boolean;
  /** False-colour gamma-ray (Fermi) & X-ray (eROSITA) bubble fill view (off by default) */
  showGammaXrayBubbles: boolean;
  showCosmicFlows: boolean;
  showCosmicVoids: boolean;
  rotateGalaxies: boolean;
  rotationSpeed: number;
  turntableOrbit: boolean;
}

export const DEFAULT_GALAXY_LAYER_OPTIONS: GalaxyLayerOptions = {
  showDistanceRings: true,
  showDropStems: true,
  showGroupFilaments: true,
  showArmLabels: true,
  showBlackHoles: true,
  showGalacticStructures: true,
  showGammaXrayBubbles: false,
  showCosmicFlows: true,
  showCosmicVoids: true,
  rotateGalaxies: true,
  rotationSpeed: 1,
  turntableOrbit: false,
};

export interface GalaxyZoomBounds {
  minDist: number;
  maxDist: number;
  defaultDist: number;
}

export const GALAXY_ZOOM_BOUNDS: Record<CosmicScaleMode, GalaxyZoomBounds> = {
  'milky-way': { minDist: 22, maxDist: 720, defaultDist: 247 },
  'local-group': { minDist: 38, maxDist: 1450, defaultDist: 712 },
  'cosmic-web': { minDist: 48, maxDist: 1650, defaultDist: 760 },
};

/** Maps a camera distance (scene units) to a 0–100 logarithmic zoom slider value (0 = widest, 100 = closest). */
export function galaxyDistanceToZoomSlider(distance: number, mode: CosmicScaleMode): number {
  const { minDist, maxDist } = GALAXY_ZOOM_BOUNDS[mode];
  const clamped = Math.max(minDist, Math.min(maxDist, distance));
  const ratio = Math.log(maxDist / clamped) / Math.log(maxDist / minDist);
  return Math.round(Math.max(0, Math.min(100, ratio * 100)));
}

/** Maps a 0–100 logarithmic zoom slider value back to camera distance in scene units. */
export function galaxyZoomSliderToDistance(sliderValue: number, mode: CosmicScaleMode): number {
  const { minDist, maxDist } = GALAXY_ZOOM_BOUNDS[mode];
  const t = Math.max(0, Math.min(1, sliderValue / 100));
  return maxDist * Math.pow(minDist / maxDist, t);
}

/** Computes a human-readable relative zoom magnification vs the default overview distance (e.g. 1.0×). */
export function formatGalaxyZoomMagnification(distance: number, mode: CosmicScaleMode): string {
  const { minDist, maxDist, defaultDist } = GALAXY_ZOOM_BOUNDS[mode];
  const clamped = Math.max(minDist, Math.min(maxDist, distance));
  const mag = defaultDist / clamped;
  if (mag >= 10) return `${mag.toFixed(0)}×`;
  return `${mag.toFixed(1)}×`;
}

export interface GalaxyFilters {
  region: GalaxyRegionFilter;
  query: string;
  planetEvidenceOnly?: boolean;
}

export const DEFAULT_GALAXY_FILTERS: GalaxyFilters = {
  region: 'all',
  query: '',
  planetEvidenceOnly: false,
};

export const MLY_PER_MPC = 3.26156;
/** GRAVITY Collaboration (2023) & Gaia DR3 Galactocentric Solar radius: 8.277 kpc ≈ 26.996 kly */
export const SOLAR_GALACTOCENTRIC_RADIUS_KLY = 26.996;
/** Milky Way stellar disk visual radius in Milky Way scale scene units (~52.8 kly -> 92 scene units) */
export const MILKY_WAY_SCENE_RADIUS = 92;
export const MILKY_WAY_DISK_RADIUS_KLY = 52.85;
/** Extragalactic logarithmic shell radii in scene units */
export const GALAXY_SHELL_MIN_RADIUS = 38;
export const GALAXY_SHELL_MAX_RADIUS = 265;
export const GALAXY_DISTANCE_RINGS_MLY = [0.5, 3, 15, 60, 130] as const;
export const MILKY_WAY_DISTANCE_RINGS_KLY = [10, 27, 50, 80] as const;
export const COSMIC_WEB_SHELL_MIN_RADIUS = 44;
export const COSMIC_WEB_SHELL_MAX_RADIUS = 276;
export const COSMIC_WEB_HORIZON_RADIUS = 304;
export const COSMIC_WEB_DISTANCE_RINGS_MLY = [60, 220, 420, 700] as const;

export interface MilkyWayStructureRecord {
  id: string;
  name: string;
  scaleLabel: string;
  colorHex: string;
  source: string;
  summary: string;
}

export const MILKY_WAY_STRUCTURES: MilkyWayStructureRecord[] = [
  {
    id: 'struct-fermi-erosita',
    name: 'Fermi & eROSITA Bubbles',
    scaleLabel: '±25 to ±45 kly bipolar lobes',
    colorHex: '#f472b6',
    source: 'NASA Fermi-LAT · SRG/eROSITA',
    summary:
      'Giant twin gamma-ray and X-ray shock lobes towering above and below Sagittarius A*, inflated by an energetic Galactic Center outburst a few million years ago.',
  },
  {
    id: 'struct-local-bubble',
    name: 'Local Supernova Bubble',
    scaleLabel: '~1,000 ly cavity around Sol',
    colorHex: '#38bdf8',
    source: 'ESA Gaia DR4 · 3D Dust Tomography',
    summary:
      'Low-density, hot interstellar cavity excavated by ~15 supernovae over the past 14 Myr; nearly all nearby star-forming clouds sit on its expanding shell.',
  },
  {
    id: 'struct-radcliffe-wave',
    name: 'Radcliffe Wave',
    scaleLabel: '9,000 ly undulating gas wave',
    colorHex: '#34d399',
    source: 'ESA Gaia DR4 · Harvard/CfA',
    summary:
      'Coherent, oscillating 9,000-ly chain of interconnected star-forming molecular clouds (including Orion) rippling ~500 ly above and below the Orion Spur.',
  },
  {
    id: 'struct-sgr-stream',
    name: 'Sagittarius Polar Tidal Stream',
    scaleLabel: '~100 kly polar halo loop',
    colorHex: '#fbbf24',
    source: 'ESA Gaia DR4 · DESI · SDSS',
    summary:
      'Vast polar ribbon of stars stripped from the Sagittarius Dwarf Spheroidal over billions of years, arching high over the Galactic poles and exciting the outer disk warp.',
  },
];

export const MILKY_WAY_SUMMARY = {
  name: 'Milky Way Galaxy',
  type: 'SBbc Barred Spiral',
  diameterKly: 105.7,
  virialMassSolar: '1.15 × 10¹² M☉',
  starsEstimate: '100–400 Billion',
  smbhName: 'Sagittarius A*',
  smbhMassSolar: '4.30 × 10⁶ M☉',
  solarRadiusKly: SOLAR_GALACTOCENTRIC_RADIUS_KLY,
  solarOrbitalSpeedKmS: 232.8,
  galacticYearMyr: 225,
  barAngleDeg: 27,
  notes:
    'ESA Gaia DR4 (Dec 2026) + BeSSeL VLBI map a 27°-tilted central bar, precessing S-shaped outer disk warp, bipolar Fermi/eROSITA bubbles, and a ~1.15 trillion M☉ dark-matter halo.',
};

/**
 * Five mapped logarithmic spiral arms of the Milky Way (Reid et al. 2019 BeSSeL + Gaia DR3).
 */
export const MILKY_WAY_SPIRAL_ARMS: MilkyWaySpiralArm[] = [
  {
    id: 'arm-scutum-centaurus',
    name: 'Scutum–Centaurus Arm',
    shortLabel: 'Scutum–Centaurus',
    isMajor: true,
    pitchAngleDeg: 12.1,
    startAngleDeg: 27,
    startRadiusKly: 12.5,
    sweepDeg: 320,
    colorHex: '#93c5fd',
    notes: 'Primary dense spiral arm emerging from the near end of the Galactic Bar; hosts Westerlund 1.',
  },
  {
    id: 'arm-perseus',
    name: 'Perseus Arm',
    shortLabel: 'Perseus',
    isMajor: true,
    pitchAngleDeg: 10.8,
    startAngleDeg: 207,
    startRadiusKly: 12.5,
    sweepDeg: 315,
    colorHex: '#a5b4fc',
    notes: 'Second primary spiral arm emerging from the far end of the Galactic Bar, arching outside Sol.',
  },
  {
    id: 'arm-sagittarius-carina',
    name: 'Sagittarius–Carina Arm',
    shortLabel: 'Sagittarius–Carina',
    isMajor: false,
    pitchAngleDeg: 11.4,
    startAngleDeg: 112,
    startRadiusKly: 14.0,
    sweepDeg: 280,
    colorHex: '#7dd3fc',
    notes: 'Secondary gas-rich arm inward of the Solar System containing the Carina and Eagle Nebulae.',
  },
  {
    id: 'arm-norma-outer',
    name: 'Norma–Outer Arm',
    shortLabel: 'Norma–Outer',
    isMajor: false,
    pitchAngleDeg: 11.8,
    startAngleDeg: 292,
    startRadiusKly: 14.5,
    sweepDeg: 275,
    colorHex: '#818cf8',
    notes: 'Inner Norma segment wrapping outward into the metal-poor Outer Arm near 50 kly.',
  },
  {
    id: 'arm-orion-spur',
    name: 'Orion–Cygnus Spur',
    shortLabel: 'Orion Spur (Sol)',
    isMajor: false,
    pitchAngleDeg: 11.4,
    startAngleDeg: 146,
    startRadiusKly: 22.8,
    sweepDeg: 78,
    colorHex: '#38bdf8',
    notes: 'Local spiral arm (~3,500 ly wide, ~20,000 ly long) bridging Sagittarius and Perseus—home to the Solar System.',
  },
];

/**
 * Key Milky Way landmarks in galactocentric kly coordinates (Galactic Center at origin,
 * Solar System at (-26.996, +0.065, 0) so +X points from Sol toward Sgr A* at l = 0°).
 */
export const MILKY_WAY_LANDMARKS: MilkyWayLandmarkRecord[] = [
  {
    id: 'mw-solar-system',
    name: 'Solar System (Orion Spur)',
    category: 'solar-system',
    galX_kly: -SOLAR_GALACTOCENTRIC_RADIUS_KLY,
    galY_kly: 0.065,
    galZ_kly: 0,
    distanceFromSunKly: 0,
    distanceFromCenterKly: SOLAR_GALACTOCENTRIC_RADIUS_KLY,
    colorHex: '#38bdf8',
    massLabel: '1.0014 M☉',
    ageOrPeriodLabel: '225 Myr Galactic Year',
    highlights:
      'Located 26,996 ly from Sgr A* on the inner edge of the Orion–Cygnus Spur, orbiting at 232.8 km/s ~65 ly north of the Galactic midplane.',
    planetaryData: {
      planetStatus: 'confirmed',
      planetStatusLabel: '8 Planets + 6,476 Local Exoplanets',
      confirmedCountLabel: '8 Solar planets · 6,476 confirmed exoplanets (NASA Archive, Dec 2026)',
      atmosphereStatus: 'planetary-spectra',
      atmosphereStatusLabel: 'Planetary Atmospheres Available',
      metallicityLabel: '1.0 Z☉ ([Fe/H] = 0.00)',
      detectedSpecies: ['N₂', 'O₂', 'H₂O', 'CO₂', 'CH₄', 'H₂', 'He', 'NH₃', 'SO₂'],
      spectroscopySource: 'In-situ probes, JWST, HST, VLT',
      summary:
        'Only known galactic neighborhood with direct in-situ planetary probes and JWST/HST exoplanet transmission spectroscopy. Jump into any of the 6 simulated star systems below to inspect worlds and atmospheres.',
      explorableSystemIds: ['solar', 'barnard', 'trappist1', 'kepler186', 'cancri55', 'hd189733'],
    },
  },
  {
    id: 'mw-sgr-a',
    name: 'Sagittarius A* (Galactic Center)',
    category: 'galactic-core',
    galX_kly: 0,
    galY_kly: 0,
    galZ_kly: 0,
    distanceFromSunKly: SOLAR_GALACTOCENTRIC_RADIUS_KLY,
    distanceFromCenterKly: 0,
    colorHex: '#fbbf24',
    massLabel: '4.30 × 10⁶ M☉ SMBH',
    ageOrPeriodLabel: 'Event Horizon ~24M km',
    highlights:
      'Supermassive black hole directly imaged by the Event Horizon Telescope (2022) and precision-weighed by VLTI GRAVITY stellar orbits (S2).',
    planetaryData: {
      planetStatus: 'none-detected',
      planetStatusLabel: 'None Confirmed (Hostile Core)',
      confirmedCountLabel: '0 confirmed near Sgr A* (bulge microlensing farther out)',
      atmosphereStatus: 'ism-disk-spectra',
      atmosphereStatusLabel: 'No Planet Spectra · Circumnuclear Gas',
      metallicityLabel: '~1.5–2.0 Z☉ (metal-rich core)',
      detectedSpecies: ['HCN', 'CO', 'CS', 'H₂', 'SiO', 'Ionized Plasma'],
      spectroscopySource: 'ALMA, VLTI GRAVITY, Chandra',
      summary:
        'Extreme tidal shear, stellar flybys, and X-ray flares disrupt wide planetary orbits within the inner parsec, though ALMA resolves dense molecular gas rings in the Central Molecular Zone.',
    },
  },
  {
    id: 'mw-carina',
    name: 'Carina Nebula Complex',
    category: 'star-forming',
    galX_kly: -24.1,
    galY_kly: -0.09,
    galZ_kly: -7.9,
    distanceFromSunKly: 8.5,
    distanceFromCenterKly: 25.4,
    colorHex: '#f472b6',
    massLabel: '~9 × 10⁵ M☉ gas & stars',
    ageOrPeriodLabel: '~3 Myr OB Association',
    highlights:
      'Massive H II star-forming complex along the Sagittarius–Carina Arm hosting Eta Carinae and JWST Cosmic Cliffs.',
    planetaryData: {
      planetStatus: 'disks-observed',
      planetStatusLabel: 'Protoplanetary Disks Observed',
      confirmedCountLabel: '0 mature planets · Dozens of photoevaporating proplyds',
      atmosphereStatus: 'ism-disk-spectra',
      atmosphereStatusLabel: 'No Planet Spectra · Nursery Gas & Disks',
      metallicityLabel: '~1.0 Z☉',
      detectedSpecies: ['H₂', 'CO', 'PAH', 'H₂O vapor', '[O III]', '[S II]'],
      spectroscopySource: 'JWST NIRCam/MIRI, ALMA, HST',
      summary:
        'Too young (~3 Myr) for mature planets, but JWST and ALMA observe active planet-forming dust disks being sculpted by intense UV radiation from nearby O-type stars.',
    },
  },
  {
    id: 'mw-westerlund1',
    name: 'Westerlund 1 Super Cluster',
    category: 'star-forming',
    galX_kly: -14.1,
    galY_kly: -0.09,
    galZ_kly: -4.9,
    distanceFromSunKly: 13.8,
    distanceFromCenterKly: 14.9,
    colorHex: '#c084fc',
    massLabel: '~10⁵ M☉ young stars',
    ageOrPeriodLabel: '~4.5 Myr',
    highlights:
      'Most massive compact young super star cluster in the Milky Way, anchored near the Scutum–Centaurus Arm bar junction.',
    planetaryData: {
      planetStatus: 'none-detected',
      planetStatusLabel: 'None Confirmed (UV-Stripped Disks)',
      confirmedCountLabel: '0 confirmed planets',
      atmosphereStatus: 'ism-disk-spectra',
      atmosphereStatusLabel: 'No Planet Spectra · Cluster Winds',
      metallicityLabel: '~1.2–1.5 Z☉',
      detectedSpecies: ['Ionized Hα', 'He I', 'CO', 'Silicate Dust'],
      spectroscopySource: 'JWST EWOCS, VLT, ALMA',
      summary:
        'Extreme ultraviolet flux from hundreds of massive Wolf–Rayet and OB stars rapidly photoevaporates outer protoplanetary disks around low-mass cluster members.',
    },
  },
  {
    id: 'mw-omega-cen',
    name: 'Omega Centauri (NGC 5139)',
    category: 'globular-cluster',
    galX_kly: -16.8,
    galY_kly: 4.4,
    galZ_kly: -12.9,
    distanceFromSunKly: 17.1,
    distanceFromCenterKly: 21.6,
    colorHex: '#fde68a',
    massLabel: '4.0 × 10⁶ M☉ (~10M stars)',
    ageOrPeriodLabel: '11.5 Gyr',
    highlights:
      'Largest Milky Way globular cluster; Hubble 2024 proper-motion data revealed fast-moving core stars pointing to an ~8,200 M☉ intermediate-mass black hole.',
    planetaryData: {
      planetStatus: 'none-detected',
      planetStatusLabel: 'None Confirmed (Metal-Poor)',
      confirmedCountLabel: '0 confirmed planets in HST transit searches',
      atmosphereStatus: 'gas-depleted',
      atmosphereStatusLabel: 'No Planet Spectra · Gas-Depleted',
      metallicityLabel: '~0.03 Z☉ ([Fe/H] ≈ −1.5)',
      detectedSpecies: ['Trace Ca II', 'Stellar Na/O/Al anomalies'],
      spectroscopySource: 'HST, VLT MUSE, Gaia DR3',
      summary:
        'Ancient stripped dwarf-galaxy core with very low heavy-element abundance and frequent close stellar encounters that strongly suppress giant-planet survival.',
    },
  },
  {
    id: 'mw-perseus-double',
    name: 'Perseus Double Cluster (h & χ Per)',
    category: 'spiral-arm',
    galX_kly: -32.2,
    galY_kly: -0.45,
    galZ_kly: 5.3,
    distanceFromSunKly: 7.5,
    distanceFromCenterKly: 32.6,
    colorHex: '#93c5fd',
    massLabel: '~2 × 10⁴ M☉',
    ageOrPeriodLabel: '12.8 Myr',
    highlights:
      'Twin luminous open star clusters tracing the outer Perseus Major Spiral Arm beyond the Solar Circle.',
    planetaryData: {
      planetStatus: 'disks-observed',
      planetStatusLabel: 'Debris Disks Observed (13 Myr)',
      confirmedCountLabel: '0 confirmed planets · Spitzer infrared debris disks',
      atmosphereStatus: 'ism-disk-spectra',
      atmosphereStatusLabel: 'No Planet Spectra · Warm Dust Disks',
      metallicityLabel: '~0.85 Z☉ ([Fe/H] ≈ −0.07)',
      detectedSpecies: ['Silicate Dust', 'Cold CO', 'H I'],
      spectroscopySource: 'Spitzer MIPS/IRAC, Gaia DR3',
      summary:
        'At 12.8 Myr old, Spitzer observations detect warm terrestrial-zone debris disks indicative of ongoing rocky planetesimal collisions around Sun-like cluster stars.',
    },
  },
  {
    id: 'mw-orion-nebula',
    name: 'Orion Nebula (M42)',
    category: 'star-forming',
    galX_kly: -28.14,
    galY_kly: -0.43,
    galZ_kly: -0.62,
    distanceFromSunKly: 1.34,
    distanceFromCenterKly: 28.15,
    colorHex: '#fb7185',
    massLabel: '~2,000 M☉ ionized cloud',
    ageOrPeriodLabel: '~1–3 Myr Trapezium',
    highlights:
      'Closest massive star-forming region to Earth along the Radcliffe Wave; JWST NIRCam resolved hundreds of protoplanetary disks (proplyds) and Jupiter-mass binary objects. STORM 58, a young ~8 Jupiter-mass world here, may have 3 moons (JWST, ApJL, Dec 9 2026; candidates, not confirmed).',
    planetaryData: {
      planetStatus: 'disks-observed',
      planetStatusLabel: '180+ Proplyd Disks Imaged',
      confirmedCountLabel: '0 mature planets · 180+ HST/JWST protoplanetary disks',
      atmosphereStatus: 'ism-disk-spectra',
      atmosphereStatusLabel: 'No Planet Spectra · Proplyd & PDR Gas',
      metallicityLabel: '~0.95 Z☉',
      detectedSpecies: ['H₂O', 'CO', 'CH₃⁺', 'PAH', 'H₂', '[O III]'],
      spectroscopySource: 'JWST PDRs4All, HST, ALMA',
      summary:
        'JWST detected the pivotal methyl cation (CH₃⁺) inside disk d203-506, showing UV photochemistry helps seed organic carbon chemistry during planet formation.',
    },
  },
  {
    id: 'mw-vela-pulsar',
    name: 'Vela Supernova Remnant',
    category: 'star-forming',
    galX_kly: -27.1,
    galY_kly: -0.05,
    galZ_kly: -0.92,
    distanceFromSunKly: 0.93,
    distanceFromCenterKly: 27.12,
    colorHex: '#22d3ee',
    massLabel: '~1.4 M☉ Pulsar + 100 ly Shell',
    ageOrPeriodLabel: '~11,000 yr Remnant',
    highlights:
      'One of the closest known core-collapse supernova remnants, powered by a rapidly spinning 89 ms pulsar launching relativistic X-ray jets inside the Gum Nebula.',
    planetaryData: {
      planetStatus: 'none-detected',
      planetStatusLabel: 'None Confirmed (Pulsar Shock)',
      confirmedCountLabel: '0 confirmed pulsar planets',
      atmosphereStatus: 'ism-disk-spectra',
      atmosphereStatusLabel: 'No Planet Spectra · Supernova Ejecta',
      metallicityLabel: 'O/Ne/Mg-enriched ejecta',
      detectedSpecies: ['Shocked O/Ne/Si', 'Hα filaments', 'Synchrotron Plasma'],
      spectroscopySource: 'NASA Chandra, IXPE, Fermi-LAT, H.E.S.S.',
      summary:
        'Expanding blast waves enrich the surrounding Orion Spur ISM with heavy elements forged in the progenitor star, seeding future generations of rocky planets.',
    },
  },
  {
    id: 'mw-cygnus-x',
    name: 'Cygnus X Star-Forming Complex',
    category: 'star-forming',
    galX_kly: -26.2,
    galY_kly: 0.06,
    galZ_kly: 4.53,
    distanceFromSunKly: 4.6,
    distanceFromCenterKly: 26.6,
    colorHex: '#f472b6',
    massLabel: '~3 × 10⁶ M☉ molecular gas',
    ageOrPeriodLabel: '~3–5 Myr Cygnus OB2',
    highlights:
      'Richest nearby giant molecular cloud and massive-star incubator along the Orion–Cygnus Spur, hosting the Cygnus OB2 super-association and intense gamma-ray superbubble.',
    planetaryData: {
      planetStatus: 'disks-observed',
      planetStatusLabel: 'Massive Protostellar Disks',
      confirmedCountLabel: '0 mature planets · Dense ALMA/JWST protoclusters',
      atmosphereStatus: 'ism-disk-spectra',
      atmosphereStatusLabel: 'No Planet Spectra · Dense Molecular Gas',
      metallicityLabel: '~1.0 Z☉',
      detectedSpecies: ['CO', 'NH₃', 'H₂CO', 'CH₃OH', 'SiO', 'PAH'],
      spectroscopySource: 'ALMA, Herschel, Spitzer, Fermi-LAT',
      summary:
        'One of the Milky Way’s largest nearby factories of OB stars and rocky planet-building dust, sculpted by intense stellar winds into pillar-lined cavities.',
    },
  },
  {
    id: 'mw-crab-nebula',
    name: 'Crab Nebula (M1 / SN 1054)',
    category: 'spiral-arm',
    galX_kly: -33.48,
    galY_kly: -0.65,
    galZ_kly: -0.5,
    distanceFromSunKly: 6.5,
    distanceFromCenterKly: 33.49,
    colorHex: '#38bdf8',
    massLabel: '~4.6 M☉ Ejecta + 30 Hz Pulsar',
    ageOrPeriodLabel: '972 yr (SN 1054 CE)',
    highlights:
      'Iconic pulsar wind nebula in the outer Perseus direction; JWST NIRCam & MIRI resolved glowing dust grains and doubly ionized sulfur filaments sculpted by synchrotron wind.',
    planetaryData: {
      planetStatus: 'none-detected',
      planetStatusLabel: 'None Confirmed (Supernova Core)',
      confirmedCountLabel: '0 confirmed planets',
      atmosphereStatus: 'ism-disk-spectra',
      atmosphereStatusLabel: 'No Planet Spectra · Synchrotron Filaments',
      metallicityLabel: 'He/S/Fe-enriched ejecta',
      detectedSpecies: ['[Fe II]', '[S III]', 'H₂', 'Fresh Silicate Dust', 'Synchrotron Plasma'],
      spectroscopySource: 'JWST NIRCam/MIRI, NASA Chandra, IXPE',
      summary:
        'Freshly condensed supernova dust mapped by JWST demonstrates how dying stars replenish the interstellar grains needed to assemble future terrestrial worlds.',
    },
  },
  {
    id: 'mw-47-tuc',
    name: '47 Tucanae (NGC 104)',
    category: 'globular-cluster',
    galX_kly: -20.4,
    galY_kly: -10.2,
    galZ_kly: -8.4,
    distanceFromSunKly: 14.5,
    distanceFromCenterKly: 24.3,
    colorHex: '#fde68a',
    massLabel: '1.0 × 10⁶ M☉ (~2M stars)',
    ageOrPeriodLabel: '11.8 Gyr',
    highlights:
      'Second-brightest globular cluster in the sky, floating 10.2 kly below the Galactic midplane; hosts over 30 millisecond pulsars and a landmark HST exoplanet non-detection benchmark.',
    planetaryData: {
      planetStatus: 'none-detected',
      planetStatusLabel: 'None Confirmed (HST Benchmark)',
      confirmedCountLabel: '0 hot Jupiters found across 34,000 stars (HST)',
      atmosphereStatus: 'gas-depleted',
      atmosphereStatusLabel: 'No Planet Spectra · Gas-Depleted',
      metallicityLabel: '~0.18 Z☉ ([Fe/H] ≈ −0.72)',
      detectedSpecies: ['Trace ionized intracluster gas', 'CN/CH stellar bands'],
      spectroscopySource: 'HST, JWST, Chandra, MeerKAT',
      summary:
        'A famous Hubble survey of 34,000 stars in 47 Tucanae found zero hot Jupiters, proving dense stellar crowding and low metallicity strongly suppress close-in gas giants.',
    },
  },
  {
    id: 'mw-rubin-gc1',
    name: 'Rubin-GC1 (Outer Halo Cluster)',
    category: 'globular-cluster',
    galX_kly: 67.3,
    galY_kly: 36.2,
    galZ_kly: -1.6,
    distanceFromSunKly: 101.0,
    distanceFromCenterKly: 76.4,
    colorHex: '#a78bfa',
    massLabel: '~10⁴ M☉ ultra-faint cluster',
    ageOrPeriodLabel: '>12 Gyr (Rubin EDP2 · 2026)',
    highlights:
      'Ultra-faint outer-halo globular cluster discovered in Vera C. Rubin Observatory Early Data Preview 2 (2026) at ~101 kly, tracing ancient accreted Milky Way halo assembly.',
    planetaryData: {
      planetStatus: 'none-detected',
      planetStatusLabel: 'None Confirmed (Ancient Halo)',
      confirmedCountLabel: '0 confirmed planets at 101 kly',
      atmosphereStatus: 'gas-depleted',
      atmosphereStatusLabel: 'No Planet Spectra · Gas-Depleted',
      metallicityLabel: '~0.02 Z☉ (metal-poor halo)',
      detectedSpecies: ['Ancient red-giant metal lines'],
      spectroscopySource: 'Vera C. Rubin Observatory LSST EDP2 (2026)',
      summary:
        'First generation of faint outer-halo clusters unlocked by Rubin’s wide-field survey; extreme age, low metallicity, and 101 kly distance place planets beyond reach.',
    },
  },
  {
    id: 'mw-pillars-of-creation',
    name: 'Pillars of Creation (Eagle Nebula M16)',
    category: 'star-forming',
    galX_kly: -21.2,
    galY_kly: 0.09,
    galZ_kly: 1.9,
    distanceFromSunKly: 6.5,
    distanceFromCenterKly: 21.3,
    colorHex: '#f59e0b',
    massLabel: '~1.2 × 10⁴ M☉ molecular pillars',
    ageOrPeriodLabel: '~1–2 Myr (JWST NIRCam/MIRI)',
    highlights:
      'Iconic multi-light-year molecular dust pillars in the Sagittarius–Carina Arm; JWST NIRCam & MIRI penetrated the dense trunks to reveal embedded protostars, outflow jets, and protoplanetary disks.',
    planetaryData: {
      planetStatus: 'disks-observed',
      planetStatusLabel: 'Embedded Protostars & EGG Disks',
      confirmedCountLabel: '0 mature planets · Dozens of JWST protostellar disks',
      atmosphereStatus: 'ism-disk-spectra',
      atmosphereStatusLabel: 'No Planet Spectra · PAH & Silicate Dust',
      metallicityLabel: '~1.1 Z☉',
      detectedSpecies: ['H₂', 'CO', 'PAH', 'H₂O Ice', 'Silicate Dust', '[Fe II] Jets'],
      spectroscopySource: 'JWST NIRCam/MIRI, HST, VLT MUSE',
      summary:
        'Dense evaporating gaseous globules (EGGs) at the tips of M16’s pillars shelter nascent solar systems and planetesimal dust disks while UV winds from NGC 6611 sculpt the surrounding cavity.',
    },
  },
  {
    id: 'mw-cassiopeia-a',
    name: 'Cassiopeia A (NASA 3D Supernova)',
    category: 'supernova-remnant',
    galX_kly: -31.0,
    galY_kly: -0.4,
    galZ_kly: 10.2,
    distanceFromSunKly: 11.0,
    distanceFromCenterKly: 32.6,
    colorHex: '#34d399',
    massLabel: '~3 M☉ Ejecta + Neutron Star',
    ageOrPeriodLabel: '~340 yr (SN ~1680 CE)',
    highlights:
      'Youngest known core-collapse supernova remnant in the Milky Way, rendered with NASA’s 2025 Chandra + JWST volumetric 3D ejecta shell featuring the "Green Monster" filamentary wall and fresh silicate dust factories.',
    planetaryData: {
      planetStatus: 'none-detected',
      planetStatusLabel: 'None (Fresh Planet-Building Dust)',
      confirmedCountLabel: '0 planets · ~0.5 M☉ freshly forged dust',
      atmosphereStatus: 'ism-disk-spectra',
      atmosphereStatusLabel: 'No Planet Spectra · Supernova Ejecta',
      metallicityLabel: 'O/Si/Ar/Fe-rich ejecta',
      detectedSpecies: ['[Ar II]', '[Ne II]', '[O IV]', 'CO', 'Silicate & Carbon Dust'],
      spectroscopySource: 'NASA Chandra + JWST NIRCam/MIRI (2025), IXPE',
      summary:
        'Click Fly To to orbit NASA’s real 3D volumetric tomography of Cassiopeia A, resolving shock-heated shells of oxygen, argon, neon, and freshly condensed rocky dust.',
    },
  },
  {
    id: 'mw-cygnus-loop',
    name: 'Cygnus Loop / Veil Nebula (NASA 3D)',
    category: 'supernova-remnant',
    galX_kly: -26.35,
    galY_kly: -0.3,
    galZ_kly: 2.28,
    distanceFromSunKly: 2.4,
    distanceFromCenterKly: 26.5,
    colorHex: '#38bdf8',
    massLabel: '~20 M☉ Progenitor · 130 ly Shell',
    ageOrPeriodLabel: '~20,000 yr Remnant',
    highlights:
      'Vast, glowing multi-wavelength blast bubble in Cygnus (the Veil Nebula), rendered with NASA’s volumetric 3D supernova shell where expanding shock waves sculpt ionized oxygen and hydrogen arcs across 130 light-years.',
    planetaryData: {
      planetStatus: 'none-detected',
      planetStatusLabel: 'None (Expanding Shock Front)',
      confirmedCountLabel: '0 planets · 130 ly shock-compressed ISM shell',
      atmosphereStatus: 'ism-disk-spectra',
      atmosphereStatusLabel: 'No Planet Spectra · Ionized Shock Gas',
      metallicityLabel: 'Shock-heated O/S/H filaments',
      detectedSpecies: ['[O III]', 'Hα', '[S II]', 'UV Shock Plasma', 'X-ray Thermal Shell'],
      spectroscopySource: 'NASA Chandra, Hubble, GALEX, ROSAT',
      summary:
        'At just 2,400 light-years away along the Orion–Cygnus Spur, the Cygnus Loop’s blast wave compresses surrounding molecular clouds—triggering new generations of star and planet formation.',
    },
  },
  {
    id: 'mw-g292',
    name: 'G292.0+1.8 Remnant (NASA 3D)',
    category: 'supernova-remnant',
    galX_kly: -19.51,
    galY_kly: 0.7,
    galZ_kly: -18.53,
    distanceFromSunKly: 20.0,
    distanceFromCenterKly: 26.9,
    colorHex: '#a78bfa',
    massLabel: '~25–35 M☉ Progenitor + Pulsar',
    ageOrPeriodLabel: '~3,000 yr Oxygen-Rich SNR',
    highlights:
      'One of only three known oxygen-rich core-collapse supernova remnants in the Milky Way, visualized with NASA Chandra’s 3D X-ray tomography showing an asymmetric expanding shell of oxygen, neon, magnesium, and silicon.',
    planetaryData: {
      planetStatus: 'none-detected',
      planetStatusLabel: 'None (Oxygen-Rich Ejecta Factory)',
      confirmedCountLabel: '0 planets · Massive O/Ne/Mg/Si synthesis site',
      atmosphereStatus: 'ism-disk-spectra',
      atmosphereStatusLabel: 'No Planet Spectra · X-Ray Ejecta Shell',
      metallicityLabel: 'Extreme O/Ne/Mg/Si enrichment',
      detectedSpecies: ['O VII/VIII', 'Ne IX/X', 'Mg XI', 'Si XIII', 'Pulsar Wind Torus'],
      spectroscopySource: 'NASA Chandra X-ray Observatory 3D Model',
      summary:
        'Explosions like G292.0+1.8 forge the vast majority of the oxygen, silicon, and magnesium required to build rocky mantles and breathable planetary atmospheres across the Milky Way.',
    },
  },
  {
    id: 'mw-euclid-bulge',
    name: 'Euclid Milky Way Bulge Field',
    category: 'galactic-core',
    galX_kly: -2.1,
    galY_kly: -0.45,
    galZ_kly: 0.4,
    distanceFromSunKly: 25.0,
    distanceFromCenterKly: 2.2,
    colorHex: '#38bdf8',
    massLabel: '~60M+ stars surveyed (Euclid)',
    ageOrPeriodLabel: '8–11 Gyr Galactic Bar',
    highlights:
      'Deep wide-field near-infrared census of the dense Milky Way Bulge and Baade’s Window captured by ESA Euclid (2025–2026), resolving tens of millions of stars and microlensing sightlines.',
    planetaryData: {
      planetStatus: 'confirmed',
      planetStatusLabel: 'Microlensing Exoplanet Sightlines',
      confirmedCountLabel: '100+ gravitational microlensing planets along bulge line of sight',
      atmosphereStatus: 'ism-disk-spectra',
      atmosphereStatusLabel: 'Bulge Stellar & ISM Dust Extinction',
      metallicityLabel: '~0.6–2.0 Z☉ (broad bulge spread)',
      detectedSpecies: ['CO', 'Silicate Dust', 'H I', 'Fe/α-enhanced Bulge Stars'],
      spectroscopySource: 'ESA Euclid (2025–2026), OGLE, KMTNet, Gaia DR4',
      summary:
        'Euclid’s razor-sharp infrared mosaic through low-extinction bulge windows maps stellar populations and lays the astrometric baseline for Roman & Euclid microlensing exoplanet discoveries.',
    },
  },
  {
    id: 'mw-sgr-b2',
    name: 'Sagittarius B2 Molecular Cloud',
    category: 'galactic-core',
    galX_kly: 0.28,
    galY_kly: -0.02,
    galZ_kly: 0.27,
    distanceFromSunKly: 26.8,
    distanceFromCenterKly: 0.39,
    colorHex: '#fb923c',
    massLabel: '3.0 × 10⁶ M☉ dense gas',
    ageOrPeriodLabel: 'Central Molecular Zone Nursery',
    highlights:
      'Most massive star-forming giant molecular cloud near the Galactic Center, famed as the richest known reservoir of complex prebiotic organic molecules in the Milky Way.',
    planetaryData: {
      planetStatus: 'disks-observed',
      planetStatusLabel: 'Hyper-Compact Protostellar Cores',
      confirmedCountLabel: '0 mature planets · 50+ ALMA hot molecular cores',
      atmosphereStatus: 'ism-disk-spectra',
      atmosphereStatusLabel: 'No Planet Spectra · Prebiotic Organics',
      metallicityLabel: '~1.6–2.0 Z☉ (metal-rich CMZ)',
      detectedSpecies: ['H₂O', 'CH₃OH', 'Ethyl Formate', 'Glycolaldehyde', 'Amino Acetonitrile', 'CO'],
      spectroscopySource: 'ALMA, JWST, Green Bank Telescope, Herschel',
      summary:
        'ALMA and radio telescopes have detected over 100 distinct organic species—including amino-acid precursors and sugar-related molecules—seeded directly into nascent protoplanetary envelopes.',
    },
  },
];

/**
 * Curated 44-galaxy catalog centered on the Milky Way spanning MW Satellites (including
 * 2024–2026 Rubin/DELVE/UNIONS ultra-faint dwarfs), the full Local Group, Nearby Galaxy
 * Groups, Virgo/Fornax/PHANGS-JWST spirals, and landmark Euclid & JWST deep galaxies.
 * Kept strictly sorted by ascending heliocentric distanceMly.
 */
export const NEIGHBOR_GALAXIES_CATALOG: NeighborGalaxyRecord[] = [
  {
    id: 'gal-milky-way',
    name: 'Milky Way Galaxy',
    catalogId: 'Home Galaxy · SBbc',
    region: 'local-group',
    groupName: 'Local Group (Milky Way Subgroup)',
    morphology: 'SBbc Barred Spiral',
    morphologyCategory: 'barred-spiral',
    galLonDeg: 0,
    galLatDeg: 0,
    distanceMly: 0,
    diameterKly: 105.7,
    massLabel: '1.15 × 10¹² M☉',
    starCountLabel: '100–400B stars',
    radialVelocityKmS: 0,
    inclinationDeg: 0,
    positionAngleDeg: 0,
    colorHex: '#93c5fd',
    coreColorHex: '#fef3c7',
    notes:
      'Our barred spiral home galaxy; ESA Gaia DR4 (Dec 2026) maps its 27° central bar, precessing outer disk warp, and the Solar System 27.0 kly from Sgr A*.',
    planetaryData: {
      planetStatus: 'confirmed',
      planetStatusLabel: '6,476 Confirmed Exoplanets',
      confirmedCountLabel: '8 Solar planets · 6,476 confirmed exoplanets (NASA Archive, Dec 2026)',
      atmosphereStatus: 'planetary-spectra',
      atmosphereStatusLabel: 'Planetary Atmospheres Available',
      metallicityLabel: '~1.0 Z☉ (disk [Fe/H] ≈ −0.5 to +0.4)',
      detectedSpecies: ['H₂O', 'CO₂', 'CH₄', 'CO', 'SO₂', 'Na', 'K', 'N₂', 'O₂', 'H₂'],
      spectroscopySource: 'In-situ spacecraft, JWST, HST, VLT, Kepler/TESS',
      summary:
        'The only galaxy with confirmed exoplanets and directly measured planetary atmospheres (Solar System probes plus JWST/HST transmission & emission spectra across dozens of exoplanets).',
      explorableSystemIds: ['solar', 'barnard', 'trappist1', 'kepler186', 'cancri55', 'hd189733'],
    },
  },
  // --- Milky Way Satellite Subgroup ---
  {
    id: 'gal-uma3',
    name: 'Ursa Major III / UNIONS 1',
    catalogId: 'UMa III · UNIONS 1',
    region: 'mw-satellites',
    groupName: 'Milky Way Satellites',
    morphology: 'Ultra-Faint Dwarf / Cluster',
    morphologyCategory: 'dwarf-spheroidal',
    galLonDeg: 194.6,
    galLatDeg: 73.7,
    distanceMly: 0.0326,
    diameterKly: 0.02,
    massLabel: '~16 M☉ stars (dark-halo candidate)',
    starCountLabel: '~60 stars',
    radialVelocityKmS: 88,
    inclinationDeg: 35,
    positionAngleDeg: 62,
    colorHex: '#c4b5fd',
    coreColorHex: '#f5f3ff',
    companionId: 'gal-milky-way',
    notes:
      'Faintest Milky Way satellite ever discovered (~60 ancient stars at 32.6 kly, UNIONS/Keck 2024); tests the minimum dark-matter halo mass required to survive Galactic tides.',
    planetaryData: {
      planetStatus: 'none-detected',
      planetStatusLabel: 'No Confirmed Planets',
      confirmedCountLabel: '0 confirmed across ~60 ancient stars',
      atmosphereStatus: 'gas-depleted',
      atmosphereStatusLabel: 'No Planet Spectra · Gas-Depleted',
      metallicityLabel: '~0.006 Z☉ ([Fe/H] ≈ −2.2)',
      detectedSpecies: ['Gas-free ancient stars'],
      spectroscopySource: 'CFHT/Pan-STARRS UNIONS, Keck DEIMOS',
      summary:
        'Ultra-metal-poor ancient stellar system stripped of all interstellar gas; represents the faintest boundary between globular clusters and dark-matter-dominated dwarf galaxies.',
    },
  },
  {
    id: 'gal-sgr-dsph',
    name: 'Sagittarius Dwarf Spheroidal',
    catalogId: 'Sgr dSph · ESO 594-4',
    region: 'mw-satellites',
    groupName: 'Milky Way Satellites',
    morphology: 'dSph(t) Tidal Dwarf',
    morphologyCategory: 'dwarf-spheroidal',
    galLonDeg: 5.6,
    galLatDeg: -14.1,
    distanceMly: 0.065,
    diameterKly: 10.0,
    massLabel: '4.0 × 10⁸ M☉',
    starCountLabel: '~100M stars',
    radialVelocityKmS: 140,
    inclinationDeg: 62,
    positionAngleDeg: 18,
    colorHex: '#fcd34d',
    coreColorHex: '#fef3c7',
    companionId: 'gal-milky-way',
    notes:
      'Currently plunging through the Milky Way disk, stretching into a polar tidal stream whose repeated passages helped trigger Solar System formation ~4.6 Gyr ago.',
    planetaryData: {
      planetStatus: 'none-detected',
      planetStatusLabel: 'No Confirmed Planets',
      confirmedCountLabel: '0 confirmed (earlier stream claim HIP 13044 b refuted)',
      atmosphereStatus: 'gas-depleted',
      atmosphereStatusLabel: 'No Planet Spectra · Gas-Depleted',
      metallicityLabel: '~0.25 Z☉ ([Fe/H] ≈ −0.6 in core)',
      detectedSpecies: ['Stripped H I (<10⁴ M☉)', 'Stellar Fe/α-elements'],
      spectroscopySource: 'APOGEE, Gaia DR3, Parkes H I survey',
      summary:
        'At 65 kly, individual planetary transits and atmospheres are beyond current sensitivity; ram-pressure stripping by the Milky Way halo removed nearly all interstellar gas.',
    },
  },
  {
    id: 'gal-lmc',
    name: 'Large Magellanic Cloud',
    catalogId: 'LMC · ESO 56-115',
    region: 'mw-satellites',
    groupName: 'Milky Way Satellites',
    morphology: 'SB(s)m Magellanic Spiral',
    morphologyCategory: 'irregular',
    galLonDeg: 280.47,
    galLatDeg: -32.89,
    distanceMly: 0.163,
    diameterKly: 32.2,
    massLabel: '1.38 × 10¹¹ M☉',
    starCountLabel: '~30B stars',
    radialVelocityKmS: 262,
    inclinationDeg: 35,
    positionAngleDeg: 122,
    colorHex: '#60a5fa',
    coreColorHex: '#e0f2fe',
    companionId: 'gal-smc',
    notes:
      'Most massive Milky Way satellite; ESA Gaia DR4 (Dec 2026) mapped its warped "potato-chip" disk in 3D alongside the Tarantula Nebula.',
    planetaryData: {
      planetStatus: 'disks-observed',
      planetStatusLabel: 'None Confirmed · Planet Disks Seen',
      confirmedCountLabel: '0 confirmed planets · Extragalactic accretion disks imaged',
      atmosphereStatus: 'ism-disk-spectra',
      atmosphereStatusLabel: 'No Planet Spectra · Disk & Ice Spectra',
      metallicityLabel: '~0.50 Z☉ ([Fe/H] ≈ −0.3)',
      detectedSpecies: ['H₂O ice', 'CO₂ ice', 'CO', 'CH₃OH', 'NH₃', 'SO₂', 'HCN', 'PAH'],
      spectroscopySource: 'JWST MIRI/NIRSpec (2024–2025), ALMA',
      summary:
        'No individual planets resolved yet at 163 kly, but ALMA directly imaged the first extragalactic rotating Keplerian disk (HH 1177) and JWST detected complex organic ices around young protostars.',
    },
  },
  {
    id: 'gal-smc',
    name: 'Small Magellanic Cloud',
    catalogId: 'SMC · NGC 292',
    region: 'mw-satellites',
    groupName: 'Milky Way Satellites',
    morphology: 'SB(s)m pec Irregular',
    morphologyCategory: 'irregular',
    galLonDeg: 302.81,
    galLatDeg: -44.33,
    distanceMly: 0.204,
    diameterKly: 18.9,
    massLabel: '7.0 × 10⁹ M☉',
    starCountLabel: '~3B stars',
    radialVelocityKmS: 146,
    inclinationDeg: 58,
    positionAngleDeg: 45,
    colorHex: '#7dd3fc',
    coreColorHex: '#f0f9ff',
    companionId: 'gal-lmc',
    notes:
      'Low-metallicity dwarf galaxy tidally linked to the LMC via the HI Magellanic Bridge; Gaia DR4 confirms tidal disruption pulling its eastern wing directly toward the LMC.',
    planetaryData: {
      planetStatus: 'disks-observed',
      planetStatusLabel: 'None Confirmed · JWST Disks (NGC 346)',
      confirmedCountLabel: '0 confirmed planets · Long-lived planet-forming disks',
      atmosphereStatus: 'ism-disk-spectra',
      atmosphereStatusLabel: 'No Planet Spectra · Protostellar Gas',
      metallicityLabel: '~0.20 Z☉ ([Fe/H] ≈ −0.7)',
      detectedSpecies: ['H₂', 'CO', 'H₂O', 'Silicate Dust', 'PAH', '[O III]'],
      spectroscopySource: 'JWST NIRSpec/MIRI (2023–2024), HST',
      summary:
        'No planets detected individually, yet JWST spectra of star cluster NGC 346 proved dusty planet-forming disks survive 20–30 Myr even in low-metallicity, early-universe-like gas.',
    },
  },
  {
    id: 'gal-draco',
    name: 'Draco Dwarf',
    catalogId: 'Draco dSph · UGC 10822',
    region: 'mw-satellites',
    groupName: 'Milky Way Satellites',
    morphology: 'dSph',
    morphologyCategory: 'dwarf-spheroidal',
    galLonDeg: 86.37,
    galLatDeg: 34.72,
    distanceMly: 0.248,
    diameterKly: 2.7,
    massLabel: '2.2 × 10⁷ M☉',
    starCountLabel: '~1M stars',
    radialVelocityKmS: -291,
    inclinationDeg: 40,
    positionAngleDeg: 89,
    colorHex: '#fde68a',
    coreColorHex: '#fffbeb',
    companionId: 'gal-milky-way',
    notes:
      'One of the most dark-matter-dominated galaxies known (mass-to-light ratio > 300), providing a key laboratory for dark matter halo profiles.',
    planetaryData: {
      planetStatus: 'none-detected',
      planetStatusLabel: 'No Confirmed Planets',
      confirmedCountLabel: '0 confirmed planets',
      atmosphereStatus: 'gas-depleted',
      atmosphereStatusLabel: 'No Planet Spectra · Gas-Depleted',
      metallicityLabel: '~0.01 Z☉ ([Fe/H] ≈ −1.93)',
      detectedSpecies: ['No H I detected', 'Ancient stellar Mg/Fe'],
      spectroscopySource: 'Keck DEIMOS, Gaia DR3, VLA upper limits',
      summary:
        'Extremely metal-poor ancient stellar population (~1% solar heavy elements) makes gas-giant formation unlikely; no interstellar gas or planetary atmospheres are detectable.',
    },
  },
  {
    id: 'gal-sculptor-dsph',
    name: 'Sculptor Dwarf',
    catalogId: 'Sculptor dSph · ESO 351-30',
    region: 'mw-satellites',
    groupName: 'Milky Way Satellites',
    morphology: 'dSph',
    morphologyCategory: 'dwarf-spheroidal',
    galLonDeg: 287.53,
    galLatDeg: -83.16,
    distanceMly: 0.274,
    diameterKly: 5.5,
    massLabel: '3.0 × 10⁷ M☉',
    starCountLabel: '~3M stars',
    radialVelocityKmS: 111,
    inclinationDeg: 32,
    positionAngleDeg: 99,
    colorHex: '#fed7aa',
    coreColorHex: '#fef3c7',
    companionId: 'gal-milky-way',
    notes:
      'Ancient satellite hovering almost directly below the South Galactic Pole; preserves pristine 12+ Gyr metal-poor stars.',
    planetaryData: {
      planetStatus: 'none-detected',
      planetStatusLabel: 'No Confirmed Planets',
      confirmedCountLabel: '0 confirmed planets',
      atmosphereStatus: 'gas-depleted',
      atmosphereStatusLabel: 'No Planet Spectra · Gas-Depleted',
      metallicityLabel: '~0.02 Z☉ ([Fe/H] ≈ −1.68)',
      detectedSpecies: ['Gas-free (<10⁵ M☉ H I)', 'Stellar Ba/Eu/Fe'],
      spectroscopySource: 'VLT FLAMES, Gaia DR3',
      summary:
        'Star formation quenched over 10 Gyr ago and all cold interstellar gas has been lost; rocky planets around rare higher-metallicity stars cannot be resolved at 274 kly.',
    },
  },
  {
    id: 'gal-aquarius4',
    name: 'Aquarius IV (Rubin EDP2)',
    catalogId: 'Rubin J2201−0234 · UFD',
    region: 'mw-satellites',
    groupName: 'Milky Way Satellites',
    morphology: 'Ultra-Faint Dwarf',
    morphologyCategory: 'dwarf-spheroidal',
    galLonDeg: 57.4,
    galLatDeg: -42.5,
    distanceMly: 0.355,
    diameterKly: 0.5,
    massLabel: '~10⁶ M☉ dark halo',
    starCountLabel: '~2,000 stars',
    radialVelocityKmS: -95,
    inclinationDeg: 36,
    positionAngleDeg: 74,
    colorHex: '#a78bfa',
    coreColorHex: '#ede9fe',
    companionId: 'gal-milky-way',
    notes:
      'First ultra-faint Milky Way dwarf galaxy uncovered in Vera C. Rubin Observatory Early Data Preview 2 (2026) at 355 kly, opening the census of hidden halo satellites.',
    planetaryData: {
      planetStatus: 'none-detected',
      planetStatusLabel: 'No Confirmed Planets',
      confirmedCountLabel: '0 confirmed planets at 355 kly',
      atmosphereStatus: 'gas-depleted',
      atmosphereStatusLabel: 'No Planet Spectra · Gas-Depleted',
      metallicityLabel: '~0.005 Z☉ (ancient UFD)',
      detectedSpecies: ['Gas-free metal-poor red giants'],
      spectroscopySource: 'Vera C. Rubin Observatory LSST EDP2 (2026)',
      summary:
        'Quenched during cosmic reionization over 12 Gyr ago with negligible heavy elements; no interstellar gas or planetary detections are possible.',
    },
  },
  {
    id: 'gal-leo6',
    name: 'Leo VI',
    catalogId: 'DELVE J1124+2452 · UFD',
    region: 'mw-satellites',
    groupName: 'Milky Way Satellites',
    morphology: 'Ultra-Faint Dwarf',
    morphologyCategory: 'dwarf-spheroidal',
    galLonDeg: 215.0,
    galLatDeg: 62.5,
    distanceMly: 0.362,
    diameterKly: 0.6,
    massLabel: '~10⁶ M☉ dark halo',
    starCountLabel: '~3,000 stars',
    radialVelocityKmS: 170,
    inclinationDeg: 44,
    positionAngleDeg: 112,
    colorHex: '#fcd34d',
    coreColorHex: '#fef3c7',
    companionId: 'gal-milky-way',
    notes:
      'Ultra-faint Milky Way satellite discovered in DECam DELVE survey data (2024–2025) at 362 kly, showing elongated morphology suggestive of tidal stretching.',
    planetaryData: {
      planetStatus: 'none-detected',
      planetStatusLabel: 'No Confirmed Planets',
      confirmedCountLabel: '0 confirmed planets at 362 kly',
      atmosphereStatus: 'gas-depleted',
      atmosphereStatusLabel: 'No Planet Spectra · Gas-Depleted',
      metallicityLabel: '~0.004 Z☉ ([Fe/H] ≈ −2.4)',
      detectedSpecies: ['Gas-free ancient stars'],
      spectroscopySource: 'DECam DELVE Survey, Keck DEIMOS',
      summary:
        'Pristine fossil galaxy from the first billion years after the Big Bang; extreme metal poverty and 362 kly distance preclude planet detections.',
    },
  },
  {
    id: 'gal-sextans2',
    name: 'Sextans II',
    catalogId: 'KiDS-UFD-1 · HSC',
    region: 'mw-satellites',
    groupName: 'Milky Way Satellites',
    morphology: 'Ultra-Faint Dwarf',
    morphologyCategory: 'dwarf-spheroidal',
    galLonDeg: 243.4,
    galLatDeg: 45.9,
    distanceMly: 0.41,
    diameterKly: 1.1,
    massLabel: '~3 × 10⁶ M☉ dark halo',
    starCountLabel: '~4,500 stars',
    radialVelocityKmS: 218,
    inclinationDeg: 48,
    positionAngleDeg: 108,
    colorHex: '#fed7aa',
    coreColorHex: '#fffbeb',
    companionId: 'gal-milky-way',
    notes:
      'Faint outer Milky Way dwarf confirmed via Subaru Hyper Suprime-Cam & KiDS (2024) at ~410 kly, populating the sparsely mapped Leo–Sextans halo sector.',
    planetaryData: {
      planetStatus: 'none-detected',
      planetStatusLabel: 'No Confirmed Planets',
      confirmedCountLabel: '0 confirmed planets at 410 kly',
      atmosphereStatus: 'gas-depleted',
      atmosphereStatusLabel: 'No Planet Spectra · Gas-Depleted',
      metallicityLabel: '~0.005 Z☉ ([Fe/H] ≈ −2.3)',
      detectedSpecies: ['Gas-free ancient stellar halo'],
      spectroscopySource: 'Subaru HSC, VLT KiDS',
      summary:
        'Old, gas-stripped outer halo satellite confirming a rich population of ultra-faint dark-matter subhalos orbiting the Milky Way.',
    },
  },
  {
    id: 'gal-fornax',
    name: 'Fornax Dwarf',
    catalogId: 'Fornax dSph · ESO 356-04',
    region: 'mw-satellites',
    groupName: 'Milky Way Satellites',
    morphology: 'dSph',
    morphologyCategory: 'dwarf-spheroidal',
    galLonDeg: 237.1,
    galLatDeg: -65.65,
    distanceMly: 0.48,
    diameterKly: 6.6,
    massLabel: '1.6 × 10⁸ M☉',
    starCountLabel: '~20M stars',
    radialVelocityKmS: 55,
    inclinationDeg: 41,
    positionAngleDeg: 48,
    colorHex: '#fbbf24',
    coreColorHex: '#fef9c3',
    companionId: 'gal-milky-way',
    notes:
      'Luminous Milky Way satellite hosting six intact globular clusters that challenge classical dynamical-friction core cusp models.',
    planetaryData: {
      planetStatus: 'none-detected',
      planetStatusLabel: 'No Confirmed Planets',
      confirmedCountLabel: '0 confirmed planets',
      atmosphereStatus: 'gas-depleted',
      atmosphereStatusLabel: 'No Planet Spectra · Gas-Depleted',
      metallicityLabel: '~0.10 Z☉ ([Fe/H] ≈ −1.0)',
      detectedSpecies: ['Trace H I shell (displaced)', 'Carbon stars (C₂/CN)'],
      spectroscopySource: 'VLT, Magellan, ATCA H I',
      summary:
        'More metal-enriched than Draco/Sculptor due to extended star formation until ~200 Myr ago, allowing small-planet formation in principle, though no planets or planetary spectra are detectable at 480 kly.',
    },
  },
  {
    id: 'gal-leo1',
    name: 'Leo I Dwarf Spheroidal',
    catalogId: 'Leo I · DDO 74 · Overmassive SMBH Dwarf',
    region: 'mw-satellites',
    groupName: 'Milky Way Outer Halo',
    morphology: 'dSph (Overmassive Core BH)',
    morphologyCategory: 'dwarf-spheroidal',
    galLonDeg: 225.99,
    galLatDeg: 49.11,
    distanceMly: 0.82,
    diameterKly: 2.0,
    massLabel: '2.2 × 10⁷ M☉ (+3.3M M☉ BH)',
    starCountLabel: '~5M stars',
    radialVelocityKmS: 283,
    inclinationDeg: 38,
    positionAngleDeg: 79,
    colorHex: '#fbbf24',
    coreColorHex: '#fef3c7',
    companionId: 'gal-milky-way',
    notes:
      'Most distant classical Milky Way dwarf satellite; McDonald/VLT kinematics revealed an astonishing ~3.3 × 10⁶ M☉ central black hole nearly as massive as Sagittarius A* inside a tiny dwarf.',
    planetaryData: {
      planetStatus: 'none-detected',
      planetStatusLabel: 'No Confirmed Planets',
      confirmedCountLabel: '0 confirmed planets at 820 kly',
      atmosphereStatus: 'gas-depleted',
      atmosphereStatusLabel: 'No Planet Spectra · Gas-Depleted',
      metallicityLabel: '~0.04 Z☉ ([Fe/H] ≈ −1.4)',
      detectedSpecies: ['Red-giant stellar Fe/α lines', 'Tidal debris halo'],
      spectroscopySource: 'VLT, Keck, HST, Chandra',
      summary:
        'Ram-pressure stripping during a past Milky Way pericenter passage removed its neutral gas, leaving an astonishingly overmassive central black hole surrounded by old stars.',
    },
  },
  // --- Local Group Major Galaxies & M31 Subgroup ---
  {
    id: 'gal-ngc6822',
    name: "Barnard's Galaxy",
    catalogId: 'NGC 6822 · IC 4895',
    region: 'local-group',
    groupName: 'Local Group (Isolated)',
    morphology: 'IB(s)m Barred Irregular',
    morphologyCategory: 'irregular',
    galLonDeg: 25.34,
    galLatDeg: -18.39,
    distanceMly: 1.63,
    diameterKly: 7.0,
    massLabel: '1.0 × 10⁹ M☉',
    starCountLabel: '~10M stars',
    radialVelocityKmS: -57,
    inclinationDeg: 58,
    positionAngleDeg: 10,
    colorHex: '#67e8f9',
    coreColorHex: '#ecfeff',
    notes:
      'Closest non-satellite Local Group galaxy; JWST NIRCam & MIRI resolved its low-metallicity dust and ancient AGB stars as a local analog for early-universe galaxies.',
    planetaryData: {
      planetStatus: 'none-detected',
      planetStatusLabel: 'No Confirmed Planets',
      confirmedCountLabel: '0 confirmed planets at 1.63 Mly',
      atmosphereStatus: 'ism-disk-spectra',
      atmosphereStatusLabel: 'No Planet Spectra · ISM Gas Mapped',
      metallicityLabel: '~0.25 Z☉ ([Fe/H] ≈ −0.6)',
      detectedSpecies: ['H I envelope', 'CO', 'PAH', '[O III]', 'Hα', 'Silicate Dust'],
      spectroscopySource: 'JWST NIRCam/MIRI, ALMA, VLA',
      summary:
        'Individual exoplanets and planetary atmospheres cannot be resolved at 1.63 Mly; JWST and ALMA instead characterize its vast neutral-hydrogen envelope and metal-poor star-forming clouds.',
    },
  },
  {
    id: 'gal-ic1613',
    name: 'IC 1613',
    catalogId: 'UGC 668 · Caldwell 51',
    region: 'local-group',
    groupName: 'Local Group (Isolated)',
    morphology: 'IB(s)m Dwarf Irregular',
    morphologyCategory: 'irregular',
    galLonDeg: 129.74,
    galLatDeg: -60.58,
    distanceMly: 2.38,
    diameterKly: 12.0,
    massLabel: '1.0 × 10⁸ M☉',
    starCountLabel: '~100M stars',
    radialVelocityKmS: -233,
    inclinationDeg: 38,
    positionAngleDeg: 58,
    colorHex: '#7dd3fc',
    coreColorHex: '#e0f2fe',
    notes:
      'Remarkably dust-free isolated Local Group dwarf serving as a gold-standard Cepheid & RR Lyrae anchor for calibrating the cosmic distance ladder.',
    planetaryData: {
      planetStatus: 'none-detected',
      planetStatusLabel: 'No Confirmed Planets',
      confirmedCountLabel: '0 confirmed planets at 2.38 Mly',
      atmosphereStatus: 'ism-disk-spectra',
      atmosphereStatusLabel: 'No Planet Spectra · H I / H II Gas',
      metallicityLabel: '~0.10 Z☉ ([Fe/H] ≈ −1.0)',
      detectedSpecies: ['H I', 'Hα', '[O III]', 'Sparse CO'],
      spectroscopySource: 'VLA LITTLE THINGS, HST, Spitzer',
      summary:
        'Extremely low dust and heavy-element content limit planet-building solids; no exoplanets or planetary atmospheres are detectable at 2.38 Mly.',
    },
  },
  {
    id: 'gal-m32',
    name: 'Messier 32',
    catalogId: 'M32 · NGC 221',
    region: 'local-group',
    groupName: 'Andromeda Subgroup',
    morphology: 'cE2 Compact Elliptical',
    morphologyCategory: 'elliptical',
    galLonDeg: 121.15,
    galLatDeg: -21.98,
    distanceMly: 2.49,
    diameterKly: 6.5,
    massLabel: '3.0 × 10⁹ M☉',
    starCountLabel: '~3B stars',
    radialVelocityKmS: -200,
    inclinationDeg: 45,
    positionAngleDeg: 160,
    colorHex: '#fde68a',
    coreColorHex: '#fffbeb',
    companionId: 'gal-andromeda',
    notes:
      'Ultra-dense compact elliptical orbiting Andromeda; widely interpreted as the tidally stripped core of a once-larger spiral galaxy.',
    planetaryData: {
      planetStatus: 'none-detected',
      planetStatusLabel: 'No Confirmed Planets',
      confirmedCountLabel: '0 confirmed planets at 2.49 Mly',
      atmosphereStatus: 'gas-depleted',
      atmosphereStatusLabel: 'No Planet Spectra · Gas-Depleted',
      metallicityLabel: '~1.0 Z☉ (solar-metallicity core)',
      detectedSpecies: ['Planetary nebulae [O III]', 'Trace warm dust'],
      spectroscopySource: 'HST, Keck, Spitzer',
      summary:
        'Solar-like metallicity implies billions of planets likely formed around its ~3 billion stars, though dense core crowding and 2.49 Mly distance prevent individual planet or atmospheric detections.',
    },
  },
  {
    id: 'gal-andromeda',
    name: 'Andromeda Galaxy (M31)',
    catalogId: 'M31 · NGC 224',
    region: 'local-group',
    groupName: 'Local Group (M31 Subgroup)',
    morphology: 'SA(s)b Grand Spiral',
    morphologyCategory: 'spiral',
    galLonDeg: 121.17,
    galLatDeg: -21.57,
    distanceMly: 2.537,
    diameterKly: 152.0,
    massLabel: '1.5 × 10¹² M☉',
    starCountLabel: '~1 Trillion stars',
    radialVelocityKmS: -301,
    inclinationDeg: 77,
    positionAngleDeg: 38,
    colorHex: '#a5b4fc',
    coreColorHex: '#fef3c7',
    companionId: 'gal-milky-way',
    notes:
      'Largest Local Group galaxy, approaching at −301 km/s heliocentric (~−110 km/s galactocentric). ESA Gaia DR4 (Dec 2026) measured the positions and motions of tens of thousands of M31 stars, alongside a ~50% MW–M31 merger probability within 10 Gyr.',
    planetaryData: {
      planetStatus: 'candidate',
      planetStatusLabel: '1 Candidate (PA-99-N2 b)',
      confirmedCountLabel: '0 confirmed · 1 microlensing candidate (~1T stars)',
      atmosphereStatus: 'ism-disk-spectra',
      atmosphereStatusLabel: 'No Planet Spectra · ISM Gas Mapped',
      metallicityLabel: '~1.2–1.6 Z☉ (metal-rich disk)',
      detectedSpecies: ['H I', 'CO', 'H₂', '[C II]', '[O III]', 'PAH Dust Rings'],
      spectroscopySource: 'Herschel, Spitzer, IRAM/NOEMA, HST PHAT',
      notableCandidate: {
        name: 'PA-99-N2 b',
        method: 'Gravitational Pixel Microlensing',
        estimate: '~6.34 MJ gas giant (unconfirmed)',
        reference: 'Ingrosso et al. (2009), MNRAS',
        statusNote: 'Single non-repeating lensing event; cannot be re-observed for atmospheric spectroscopy.',
      },
      summary:
        'With ~1 trillion stars and super-solar disk metallicity, Andromeda statistically hosts trillions of planets, including unconfirmed microlensing candidate PA-99-N2 b—but planetary atmospheres cannot be resolved at 2.54 Mly.',
    },
  },
  {
    id: 'gal-m110',
    name: 'Messier 110',
    catalogId: 'M110 · NGC 205',
    region: 'local-group',
    groupName: 'Andromeda Subgroup',
    morphology: 'E5 pec Dwarf Elliptical',
    morphologyCategory: 'elliptical',
    galLonDeg: 120.72,
    galLatDeg: -21.14,
    distanceMly: 2.69,
    diameterKly: 17.0,
    massLabel: '3.6 × 10⁹ M☉',
    starCountLabel: '~10B stars',
    radialVelocityKmS: -241,
    inclinationDeg: 60,
    positionAngleDeg: 170,
    colorHex: '#fef08a',
    coreColorHex: '#fffbeb',
    companionId: 'gal-andromeda',
    notes:
      'Brightest dwarf elliptical companion of M31, containing unexpected dust clouds and a young blue stellar core.',
    planetaryData: {
      planetStatus: 'none-detected',
      planetStatusLabel: 'No Confirmed Planets',
      confirmedCountLabel: '0 confirmed planets at 2.69 Mly',
      atmosphereStatus: 'ism-disk-spectra',
      atmosphereStatusLabel: 'No Planet Spectra · Nuclear Dust/Gas',
      metallicityLabel: '~0.20 Z☉ ([Fe/H] ≈ −0.7)',
      detectedSpecies: ['H I', 'CO clouds', 'Cold Dust'],
      spectroscopySource: 'Spitzer, Herschel, VLA',
      summary:
        'Unlike typical gas-free dwarf ellipticals, M110 retains central molecular CO and dust clouds fueling minor recent star formation; no individual planets or planetary atmospheres are resolvable at 2.69 Mly.',
    },
  },
  {
    id: 'gal-triangulum',
    name: 'Triangulum Galaxy (M33)',
    catalogId: 'M33 · NGC 598',
    region: 'local-group',
    groupName: 'Local Group (M31 Subgroup)',
    morphology: 'SA(s)cd Spiral',
    morphologyCategory: 'spiral',
    galLonDeg: 133.61,
    galLatDeg: -31.33,
    distanceMly: 2.73,
    diameterKly: 61.1,
    massLabel: '5.0 × 10¹⁰ M☉',
    starCountLabel: '~40B stars',
    radialVelocityKmS: -179,
    inclinationDeg: 54,
    positionAngleDeg: 23,
    colorHex: '#38bdf8',
    coreColorHex: '#e0f2fe',
    companionId: 'gal-andromeda',
    notes:
      'Third-largest Local Group member; ESA Gaia DR4 (Dec 2026) measured the positions and motions of tens of thousands of M33 stars on its first infall toward Andromeda.',
    planetaryData: {
      planetStatus: 'none-detected',
      planetStatusLabel: 'No Confirmed Planets',
      confirmedCountLabel: '0 confirmed · Billions expected across 40B stars',
      atmosphereStatus: 'ism-disk-spectra',
      atmosphereStatusLabel: 'No Planet Spectra · Rich ISM Gas',
      metallicityLabel: '~0.50–0.85 Z☉ (radial gradient)',
      detectedSpecies: ['H₂', 'CO', 'HCN', 'H I', '[O III]', '[C II]', 'PAH'],
      spectroscopySource: 'JWST (NGC 604), ALMA, Herschel, IRAM',
      summary:
        'Active spiral star formation and moderate metallicity favor abundant rocky and giant planets, though individual planets and their atmospheres remain below detection limits at 2.73 Mly.',
    },
  },
  {
    id: 'gal-wlm',
    name: 'Wolf–Lundmark–Melotte',
    catalogId: 'WLM · DDO 221',
    region: 'local-group',
    groupName: 'Local Group (Isolated)',
    morphology: 'IB(s)m Irregular',
    morphologyCategory: 'irregular',
    galLonDeg: 75.86,
    galLatDeg: -73.62,
    distanceMly: 3.04,
    diameterKly: 11.5,
    massLabel: '4.3 × 10⁷ M☉',
    starCountLabel: '~50M stars',
    radialVelocityKmS: -130,
    inclinationDeg: 70,
    positionAngleDeg: 4,
    colorHex: '#93c5fd',
    coreColorHex: '#eff6ff',
    notes:
      'Isolated, pristine Local Group dwarf near the outer boundary; JWST NIRCam benchmark target revealing 13-Gyr star-formation history undisturbed by giant neighbors.',
    planetaryData: {
      planetStatus: 'none-detected',
      planetStatusLabel: 'No Confirmed Planets',
      confirmedCountLabel: '0 confirmed planets at 3.04 Mly',
      atmosphereStatus: 'ism-disk-spectra',
      atmosphereStatusLabel: 'No Planet Spectra · Metal-Poor ISM',
      metallicityLabel: '~0.13 Z☉ ([Fe/H] ≈ −0.9)',
      detectedSpecies: ['H I', 'Compact CO cores', '[C II]', 'Hα'],
      spectroscopySource: 'JWST NIRCam, ALMA, Herschel',
      summary:
        'ALMA identified tiny CO molecular cores embedded in WLM’s neutral hydrogen disk, but its low heavy-element abundance and 3.04 Mly distance preclude planetary or atmospheric detection.',
    },
  },
  {
    id: 'gal-ngc3109',
    name: 'NGC 3109',
    catalogId: 'ESO 499-36 · UGCA 194',
    region: 'local-group',
    groupName: 'Antlia–Sextans Subgroup',
    morphology: 'SB(s)m Magellanic Spiral',
    morphologyCategory: 'irregular',
    galLonDeg: 262.1,
    galLatDeg: 23.07,
    distanceMly: 4.34,
    diameterKly: 25.0,
    massLabel: '2.3 × 10⁹ M☉',
    starCountLabel: '~2B stars',
    radialVelocityKmS: 403,
    inclinationDeg: 75,
    positionAngleDeg: 93,
    colorHex: '#60a5fa',
    coreColorHex: '#dbeafe',
    notes:
      'Anchors the Antlia–Sextans dwarf association sitting just past the Local Group zero-velocity surface.',
    planetaryData: {
      planetStatus: 'none-detected',
      planetStatusLabel: 'No Confirmed Planets',
      confirmedCountLabel: '0 confirmed planets at 4.34 Mly',
      atmosphereStatus: 'ism-disk-spectra',
      atmosphereStatusLabel: 'No Planet Spectra · H I Disk Gas',
      metallicityLabel: '~0.15 Z☉ (SMC-like)',
      detectedSpecies: ['H I', 'Hα', '[O III]', '[N II]'],
      spectroscopySource: 'VLA, VLT FORS, HST',
      summary:
        'Gas-rich, dark-matter-dominated Magellanic spiral with SMC-like metallicity; no individual planets or planetary atmospheric spectra are detectable at 4.34 Mly.',
    },
  },
  // --- Nearby Extragalactic Groups (Local Sheet) ---
  {
    id: 'gal-ic342',
    name: 'Hidden Galaxy (IC 342)',
    catalogId: 'IC 342 · Caldwell 5',
    region: 'nearby-groups',
    groupName: 'IC 342 / Maffei Group',
    morphology: 'SAB(rs)cd Face-On Spiral',
    morphologyCategory: 'spiral',
    galLonDeg: 138.17,
    galLatDeg: 10.58,
    distanceMly: 10.7,
    diameterKly: 75.0,
    massLabel: '1.0 × 10¹¹ M☉',
    starCountLabel: '~100B stars',
    radialVelocityKmS: 31,
    inclinationDeg: 31,
    positionAngleDeg: 37,
    colorHex: '#c084fc',
    coreColorHex: '#fef3c7',
    notes:
      'Bright grand-design spiral heavily dimmed by Milky Way equatorial dust in Camelopardalis; one of the closest giant spirals beyond the Local Group.',
    planetaryData: {
      planetStatus: 'none-detected',
      planetStatusLabel: 'No Confirmed Planets',
      confirmedCountLabel: '0 confirmed planets at 10.7 Mly',
      atmosphereStatus: 'ism-disk-spectra',
      atmosphereStatusLabel: 'No Planet Spectra · Nuclear Molecular Gas',
      metallicityLabel: '~1.1 Z☉ (solar-like spiral)',
      detectedSpecies: ['CO', 'HCN', 'NH₃', 'HNCO', 'CH₃OH', 'H₂'],
      spectroscopySource: 'NOEMA, VLA, Herschel, JWST',
      summary:
        'A prolific extragalactic astrochemistry laboratory rich in organic ISM molecules like ammonia and methanol, yet at 10.7 Mly behind Milky Way dust no individual planets or planetary atmospheres can be observed.',
    },
  },
  {
    id: 'gal-ngc253',
    name: 'Sculptor Galaxy (NGC 253)',
    catalogId: 'NGC 253 · Silver Dollar',
    region: 'nearby-groups',
    groupName: 'Sculptor Group',
    morphology: 'SAB(s)c Starburst Spiral',
    morphologyCategory: 'spiral',
    galLonDeg: 97.37,
    galLatDeg: -87.96,
    distanceMly: 11.4,
    diameterKly: 90.0,
    massLabel: '1.4 × 10¹¹ M☉',
    starCountLabel: '~150B stars',
    radialVelocityKmS: 243,
    inclinationDeg: 78,
    positionAngleDeg: 52,
    colorHex: '#fb923c',
    coreColorHex: '#fef3c7',
    notes:
      'Brightest member of the loose Sculptor filament near the South Galactic Pole; ALMA & JWST map intense nuclear starburst molecular outflows.',
    planetaryData: {
      planetStatus: 'none-detected',
      planetStatusLabel: 'No Confirmed Planets',
      confirmedCountLabel: '0 confirmed planets at 11.4 Mly',
      atmosphereStatus: 'ism-disk-spectra',
      atmosphereStatusLabel: 'No Planet Spectra · 100+ ISM Molecules',
      metallicityLabel: '~1.2 Z☉ (super-solar core)',
      detectedSpecies: ['CO', 'HCN', 'H₂O', 'NH₃', 'CH₃OH', 'HC₃N', 'SO₂', 'PAH'],
      spectroscopySource: 'ALMA ALCHEMI survey, JWST MIRI',
      summary:
        'The ALMA ALCHEMI survey cataloged over 100 distinct gas-phase molecules in NGC 253’s nuclear starburst—extraordinary galactic chemistry, though individual planets and planetary atmospheres are unresolvable at 11.4 Mly.',
    },
  },
  {
    id: 'gal-m81',
    name: "Bode's Galaxy (M81)",
    catalogId: 'M81 · NGC 3031',
    region: 'nearby-groups',
    groupName: 'M81 Group',
    morphology: 'SA(s)ab Grand Spiral',
    morphologyCategory: 'spiral',
    galLonDeg: 142.09,
    galLatDeg: 40.9,
    distanceMly: 11.8,
    diameterKly: 96.0,
    massLabel: '2.5 × 10¹¹ M☉',
    starCountLabel: '~250B stars',
    radialVelocityKmS: -34,
    inclinationDeg: 58,
    positionAngleDeg: 157,
    colorHex: '#93c5fd',
    coreColorHex: '#fde68a',
    companionId: 'gal-m82',
    notes:
      'Symmetrical grand-design spiral anchoring the M81 Group; tidal encounter with M82 ~200 Myr ago stripped vast neutral-hydrogen bridges between them.',
    planetaryData: {
      planetStatus: 'none-detected',
      planetStatusLabel: 'No Confirmed Planets',
      confirmedCountLabel: '0 confirmed · Hundreds of billions expected',
      atmosphereStatus: 'ism-disk-spectra',
      atmosphereStatusLabel: 'No Planet Spectra · ISM & Tidal H I',
      metallicityLabel: '~1.1 Z☉ (Milky Way-like)',
      detectedSpecies: ['H I tidal bridge', 'CO', 'H₂', 'PAH', '[O III]'],
      spectroscopySource: 'VLA, Spitzer, Herschel, HST',
      summary:
        'A close Milky Way analog in mass and metallicity (~250B stars), making planetary systems statistically abundant; however, 11.8 Mly distance prevents individual planet or atmospheric spectroscopy.',
    },
  },
  {
    id: 'gal-m82',
    name: 'Cigar Galaxy (M82)',
    catalogId: 'M82 · NGC 3034',
    region: 'nearby-groups',
    groupName: 'M81 Group',
    morphology: 'I0 Edge-On Starburst',
    morphologyCategory: 'irregular',
    galLonDeg: 141.41,
    galLatDeg: 40.57,
    distanceMly: 11.9,
    diameterKly: 40.8,
    massLabel: '5.0 × 10¹⁰ M☉',
    starCountLabel: '~30B stars',
    radialVelocityKmS: 203,
    inclinationDeg: 80,
    positionAngleDeg: 65,
    colorHex: '#f472b6',
    coreColorHex: '#fecdd3',
    companionId: 'gal-m81',
    notes:
      'Archetypal nearby starburst galaxy forming stars 10× faster than the Milky Way; JWST NIRCam (2024) resolved razor-sharp PAH galactic superwind tendrils.',
    planetaryData: {
      planetStatus: 'none-detected',
      planetStatusLabel: 'No Confirmed Planets',
      confirmedCountLabel: '0 confirmed planets at 11.9 Mly',
      atmosphereStatus: 'ism-disk-spectra',
      atmosphereStatusLabel: 'No Planet Spectra · Starburst Superwind',
      metallicityLabel: '~1.2 Z☉ (supernova-enriched)',
      detectedSpecies: ['PAH', 'CO', 'HCN', 'HCO⁺', 'H₂', 'Hα', 'X-ray O/Mg/Fe'],
      spectroscopySource: 'JWST NIRCam/MIRI (2024), Chandra, NOEMA',
      summary:
        'Intense supernova winds blast PAH organics and heavy elements out of the disk; no individual planets or planetary atmospheres are detectable at 11.9 Mly.',
    },
  },
  {
    id: 'gal-cena',
    name: 'Centaurus A',
    catalogId: 'NGC 5128 · Arp 153',
    region: 'virgo-active',
    groupName: 'Centaurus A / M83 Group',
    morphology: 'S0 pec Active Radio Galaxy',
    morphologyCategory: 'lenticular',
    galLonDeg: 309.52,
    galLatDeg: 19.42,
    distanceMly: 12.4,
    diameterKly: 60.0,
    massLabel: '1.0 × 10¹² M☉',
    starCountLabel: '~100B stars',
    radialVelocityKmS: 547,
    inclinationDeg: 70,
    positionAngleDeg: 120,
    colorHex: '#f59e0b',
    coreColorHex: '#fef3c7',
    hasRelativisticJet: true,
    notes:
      'Closest active galactic nucleus & post-merger lenticular galaxy; Event Horizon Telescope imaged edge-brightened plasma jets launched by its 5.5 × 10⁷ M☉ SMBH.',
    planetaryData: {
      planetStatus: 'none-detected',
      planetStatusLabel: 'No Confirmed Planets',
      confirmedCountLabel: '0 confirmed planets at 12.4 Mly',
      atmosphereStatus: 'ism-disk-spectra',
      atmosphereStatusLabel: 'No Planet Spectra · AGN Dust Lane Gas',
      metallicityLabel: '~1.0 Z☉ (post-merger)',
      detectedSpecies: ['CO', 'HCN', 'HCO⁺', 'H₂', 'C I', 'Silicate Dust'],
      spectroscopySource: 'ALMA, EHT, Chandra, Spitzer',
      summary:
        'ALMA maps warped molecular gas disks and molecular outflows along the merger dust lane, while AGN radiation affects inner regions; individual planets and planetary atmospheres are unresolvable at 12.4 Mly.',
    },
  },
  {
    id: 'gal-m83',
    name: 'Southern Pinwheel (M83)',
    catalogId: 'M83 · NGC 5236',
    region: 'nearby-groups',
    groupName: 'Centaurus A / M83 Group',
    morphology: 'SAB(s)c Barred Spiral',
    morphologyCategory: 'barred-spiral',
    galLonDeg: 314.58,
    galLatDeg: 31.97,
    distanceMly: 15.2,
    diameterKly: 55.5,
    massLabel: '1.0 × 10¹¹ M☉',
    starCountLabel: '~40B stars',
    radialVelocityKmS: 513,
    inclinationDeg: 24,
    positionAngleDeg: 45,
    colorHex: '#f472b6',
    coreColorHex: '#fef3c7',
    companionId: 'gal-cena',
    notes:
      'Vibrant face-on barred spiral anchoring the southern subgroup of the Centaurus A/M83 complex; famous for six observed supernovae and starburst nuclear rings.',
    planetaryData: {
      planetStatus: 'none-detected',
      planetStatusLabel: 'No Confirmed Planets',
      confirmedCountLabel: '0 confirmed planets at 15.2 Mly',
      atmosphereStatus: 'ism-disk-spectra',
      atmosphereStatusLabel: 'No Planet Spectra · Super-Solar Starburst ISM',
      metallicityLabel: '~1.4–1.8 Z☉ (very metal-rich)',
      detectedSpecies: ['CO', 'HCN', 'H₂', 'PAH', '[O III]', 'Hα'],
      spectroscopySource: 'JWST, ALMA, HST, VLT MUSE',
      summary:
        'Among the most metal-rich nearby spiral disks—ideal raw material for giant and rocky planet formation—though 15.2 Mly distance places individual worlds beyond reach.',
    },
  },
  {
    id: 'gal-m64',
    name: 'Black Eye Galaxy (M64)',
    catalogId: 'M64 · NGC 4826',
    region: 'nearby-groups',
    groupName: 'M94 / Canes Venatici Cloud',
    morphology: '(R)SA(rs)ab Spiral',
    morphologyCategory: 'spiral',
    galLonDeg: 315.68,
    galLatDeg: 84.42,
    distanceMly: 17.3,
    diameterKly: 54.0,
    massLabel: '1.1 × 10¹¹ M☉',
    starCountLabel: '~100B stars',
    radialVelocityKmS: 408,
    inclinationDeg: 60,
    positionAngleDeg: 115,
    colorHex: '#fbbf24',
    coreColorHex: '#fffbeb',
    notes:
      'Distinctive spiral famous for its dark absorbing dust band and counter-rotating outer gas disk—a smoking gun of a retrograde satellite galaxy merger ~1 Gyr ago.',
    planetaryData: {
      planetStatus: 'none-detected',
      planetStatusLabel: 'No Confirmed Planets',
      confirmedCountLabel: '0 confirmed planets at 17.3 Mly',
      atmosphereStatus: 'ism-disk-spectra',
      atmosphereStatusLabel: 'No Planet Spectra · Counter-Rotating Gas',
      metallicityLabel: '~1.1 Z☉',
      detectedSpecies: ['Counter-rotating H I', 'CO', 'Silicate Dust', 'Hα'],
      spectroscopySource: 'HST, VLA, ALMA',
      summary:
        'Shear between M64’s inner prograde disk and outer retrograde gas triggers vigorous star formation along the boundary; no individual planets can be resolved at 17.3 Mly.',
    },
  },
  {
    id: 'gal-m101',
    name: 'Pinwheel Galaxy (M101)',
    catalogId: 'M101 · NGC 5457',
    region: 'nearby-groups',
    groupName: 'M101 Group',
    morphology: 'SAB(rs)cd Giant Spiral',
    morphologyCategory: 'spiral',
    galLonDeg: 102.04,
    galLatDeg: 59.77,
    distanceMly: 21.0,
    diameterKly: 170.0,
    massLabel: '1.0 × 10¹² M☉',
    starCountLabel: '~1 Trillion stars',
    radialVelocityKmS: 241,
    inclinationDeg: 18,
    positionAngleDeg: 39,
    colorHex: '#60a5fa',
    coreColorHex: '#fef3c7',
    notes:
      'Colossal face-on spiral nearly twice the Milky Way width, lopsided from companion tides and host to the landmark Type II supernova SN 2023ixf.',
    planetaryData: {
      planetStatus: 'none-detected',
      planetStatusLabel: 'No Confirmed Planets',
      confirmedCountLabel: '0 confirmed · ~1T stars (trillions expected)',
      atmosphereStatus: 'ism-disk-spectra',
      atmosphereStatusLabel: 'No Planet Spectra · H II & CO Mapped',
      metallicityLabel: '~0.3–1.4 Z☉ (steep disk gradient)',
      detectedSpecies: ['CO', 'H I', 'Hα', '[O III]', '[N II]', 'PAH'],
      spectroscopySource: 'JWST, HST, CHAOS/LBT, VLA',
      summary:
        'One of the best-studied extragalactic metallicity gradients across ~1 trillion stars, providing fertile planet-forming zones across its inner arms—but no planets or planetary atmospheres can be resolved at 21 Mly.',
    },
  },
  {
    id: 'gal-m106',
    name: 'Messier 106 (NGC 4258)',
    catalogId: 'M106 · NGC 4258',
    region: 'nearby-groups',
    groupName: 'Canes Venatici II Group',
    morphology: 'SAB(s)bc Seyfert Spiral',
    morphologyCategory: 'barred-spiral',
    galLonDeg: 138.32,
    galLatDeg: 68.84,
    distanceMly: 24.4,
    diameterKly: 135.0,
    massLabel: '4.0 × 10¹¹ M☉',
    starCountLabel: '~400B stars',
    radialVelocityKmS: 448,
    inclinationDeg: 67,
    positionAngleDeg: 150,
    colorHex: '#38bdf8',
    coreColorHex: '#fef3c7',
    hasRelativisticJet: true,
    notes:
      'Cosmic distance-ladder anchor: VLBA observations of water megamasers orbiting its 3.9 × 10⁷ M☉ SMBH yield a ~1% geometric distance and shock-heated anomalous radio arms.',
    planetaryData: {
      planetStatus: 'none-detected',
      planetStatusLabel: 'No Confirmed Planets',
      confirmedCountLabel: '0 confirmed planets at 24.4 Mly',
      atmosphereStatus: 'ism-disk-spectra',
      atmosphereStatusLabel: 'No Planet Spectra · H₂O Megamaser Disk',
      metallicityLabel: '~1.1 Z☉',
      detectedSpecies: ['H₂O 22 GHz Megamaser', 'CO', 'H₂', 'X-ray Shock Gas', 'PAH'],
      spectroscopySource: 'NRAO VLBA, JWST, Chandra, HST',
      summary:
        'Hosts the cleanest geometric water-maser accretion disk in the universe and jet-shocked anomalous spiral arms; individual planets remain unresolved at 24.4 Mly.',
    },
  },
  {
    id: 'gal-m51',
    name: 'Whirlpool Galaxy (M51)',
    catalogId: 'M51 · NGC 5194/5195',
    region: 'nearby-groups',
    groupName: 'M51 Group',
    morphology: 'SA(s)bc pec Grand Spiral',
    morphologyCategory: 'spiral',
    galLonDeg: 104.85,
    galLatDeg: 68.56,
    distanceMly: 28.0,
    diameterKly: 76.9,
    massLabel: '1.6 × 10¹¹ M☉',
    starCountLabel: '~160B stars',
    radialVelocityKmS: 463,
    inclinationDeg: 22,
    positionAngleDeg: 172,
    colorHex: '#818cf8',
    coreColorHex: '#fde68a',
    notes:
      'Iconic interacting grand-design spiral paired with dwarf NGC 5195; JWST FEAST observations mapped nested molecular dust filaments along its density-wave arms.',
    planetaryData: {
      planetStatus: 'candidate',
      planetStatusLabel: '1 Candidate (M51-ULS-1b)',
      confirmedCountLabel: '0 confirmed · 1 strong X-ray transit candidate',
      atmosphereStatus: 'ism-disk-spectra',
      atmosphereStatusLabel: 'No Planet Spectra · Molecular Arms Mapped',
      metallicityLabel: '~1.1–1.3 Z☉ (metal-rich arms)',
      detectedSpecies: ['CO', 'HCN', 'HCO⁺', 'H₂', 'PAH', '[O III]'],
      spectroscopySource: 'Chandra X-ray, JWST FEAST, NOEMA PAWS',
      notableCandidate: {
        name: 'M51-ULS-1b',
        method: 'Chandra X-ray Binary Eclipse Transit',
        estimate: '~Saturn-sized (~0.7–1.0 RJ), ~70-year orbit',
        reference: 'Di Stefano et al. (2021), Nature Astronomy',
        statusNote: 'First compelling extragalactic planet candidate; next transit expected in ~70 years, and atmospheric spectroscopy is not possible at 28 Mly.',
      },
      summary:
        'Home to the landmark extragalactic planet candidate M51-ULS-1b detected via a 3-hour Chandra X-ray eclipse; JWST FEAST maps its spiral molecular filaments, though planetary atmospheres remain unresolvable at 28 Mly.',
    },
  },
  {
    id: 'gal-m63',
    name: 'Sunflower Galaxy (M63)',
    catalogId: 'M63 · NGC 5055',
    region: 'nearby-groups',
    groupName: 'M51 Group',
    morphology: 'SA(rs)bc Flocculent Spiral',
    morphologyCategory: 'spiral',
    galLonDeg: 106.0,
    galLatDeg: 74.3,
    distanceMly: 29.3,
    diameterKly: 98.0,
    massLabel: '2.0 × 10¹¹ M☉',
    starCountLabel: '~400B stars',
    radialVelocityKmS: 484,
    inclinationDeg: 55,
    positionAngleDeg: 105,
    colorHex: '#93c5fd',
    coreColorHex: '#fde68a',
    companionId: 'gal-m51',
    notes:
      'Archetypal flocculent spiral in the M51 Group wrapped in faint giant stellar tidal loops from past dwarf-galaxy accretion and an extended warped H I gas disk.',
    planetaryData: {
      planetStatus: 'none-detected',
      planetStatusLabel: 'No Confirmed Planets',
      confirmedCountLabel: '0 confirmed planets at 29.3 Mly',
      atmosphereStatus: 'ism-disk-spectra',
      atmosphereStatusLabel: 'No Planet Spectra · Extended H I & CO',
      metallicityLabel: '~1.1 Z☉',
      detectedSpecies: ['Warped H I Disk', 'CO', 'PAH', 'Hα'],
      spectroscopySource: 'HST, Spitzer, VLA THINGS',
    summary:
        'Multiple feathery spiral arm segments house ~400 billion stars with solar-like metallicity, but 29.3 Mly distance prevents resolving individual planets.',
    },
  },
  {
    id: 'gal-ngc6744',
    name: 'NGC 6744 (Milky Way Twin)',
    catalogId: 'NGC 6744 · ESA Euclid ERO Showcase',
    region: 'nearby-groups',
    groupName: 'Virgo II Southern Cloud',
    morphology: 'SAB(r)bc Milky Way Analog',
    morphologyCategory: 'barred-spiral',
    galLonDeg: 332.22,
    galLatDeg: -26.15,
    distanceMly: 31.0,
    diameterKly: 175.0,
    massLabel: '6.0 × 10¹¹ M☉',
    starCountLabel: '~400B stars',
    radialVelocityKmS: 841,
    inclinationDeg: 50,
    positionAngleDeg: 15,
    colorHex: '#60a5fa',
    coreColorHex: '#fef3c7',
    notes:
      'Closest structural look-alike to the Milky Way in the nearby universe; ESA Euclid Early Release Observations resolved its dusty bar, feathery spiral arms, and companion dwarf NGC 6744A.',
    planetaryData: {
      planetStatus: 'none-detected',
      planetStatusLabel: 'No Confirmed Planets',
      confirmedCountLabel: '0 confirmed · Closest Milky Way structural twin',
      atmosphereStatus: 'ism-disk-spectra',
      atmosphereStatusLabel: 'No Planet Spectra · Dust & H II Arms',
      metallicityLabel: '~1.0 Z☉ (solar-like spiral)',
      detectedSpecies: ['H I', 'CO', 'Hα Star-Forming Knots', 'PAH Dust'],
      spectroscopySource: 'ESA Euclid ERO (2024–2025), ESO/MPG, ATCA',
      summary:
        'Euclid mapped dust lanes and hundreds of thousands of star clusters across this Milky Way twin, showing abundant solar-metallicity zones for rocky planets at 31 Mly.',
    },
  },
  {
    id: 'gal-m104',
    name: 'Sombrero Galaxy (M104)',
    catalogId: 'M104 · NGC 4594',
    region: 'virgo-active',
    groupName: 'Virgo II Filament',
    morphology: 'SA(s)a Unbarred Spiral',
    morphologyCategory: 'spiral',
    galLonDeg: 298.46,
    galLatDeg: 51.15,
    distanceMly: 31.1,
    diameterKly: 49.0,
    massLabel: '8.0 × 10¹¹ M☉',
    starCountLabel: '~100B stars',
    radialVelocityKmS: 1024,
    inclinationDeg: 84,
    positionAngleDeg: 89,
    colorHex: '#fbbf24',
    coreColorHex: '#fffbeb',
    notes:
      'Nearly edge-on luminous bulge encircled by a crisp equatorial dust ring (JWST MIRI 2024) and ~2,000 globular clusters around a 10⁹ M☉ central black hole.',
    planetaryData: {
      planetStatus: 'none-detected',
      planetStatusLabel: 'No Confirmed Planets',
      confirmedCountLabel: '0 confirmed planets at 31.1 Mly',
      atmosphereStatus: 'ism-disk-spectra',
      atmosphereStatusLabel: 'No Planet Spectra · Dust Ring & Halo Gas',
      metallicityLabel: '~1.0–1.3 Z☉ (bulge/ring)',
      detectedSpecies: ['PAH Dust Ring', 'CO', 'H I', 'Hot X-ray Halo'],
      spectroscopySource: 'JWST MIRI (2024), ALMA, Chandra',
      summary:
        'JWST MIRI resolved smooth clumpy PAH dust knots along its iconic outer ring, while no individual planets or planetary atmospheres can be detected at 31.1 Mly.',
    },
  },
  {
    id: 'gal-ngc628',
    name: 'Phantom Galaxy (M74 / NGC 628)',
    catalogId: 'M74 · NGC 628 · PHANGS-JWST Flagship',
    region: 'nearby-groups',
    groupName: 'M74 Group (Pisces)',
    morphology: 'SA(s)c Grand-Design Face-On Spiral',
    morphologyCategory: 'spiral',
    galLonDeg: 138.62,
    galLatDeg: -45.7,
    distanceMly: 32.0,
    diameterKly: 95.0,
    massLabel: '1.5 × 10¹¹ M☉',
    starCountLabel: '~100B stars',
    radialVelocityKmS: 657,
    inclinationDeg: 9,
    positionAngleDeg: 25,
    colorHex: '#c084fc',
    coreColorHex: '#f5d0fe',
    notes:
      'Near-perfect face-on grand-design spiral; JWST MIRI & NIRCam stripped away starlight to unveil a luminous skeletal lattice of gas bubbles, supernova cavities, and dusty spiral arms.',
    planetaryData: {
      planetStatus: 'none-detected',
      planetStatusLabel: 'No Confirmed Planets',
      confirmedCountLabel: '0 confirmed · ~100B stars',
      atmosphereStatus: 'ism-disk-spectra',
      atmosphereStatusLabel: 'No Planet Spectra · JWST PAH Filament Web',
      metallicityLabel: '~1.0 Z☉',
      detectedSpecies: ['PAH Filaments', 'CO', 'H₂', '[O III]', 'Hα Bubbles'],
      spectroscopySource: 'JWST PHANGS (MIRI/NIRCam), ALMA, VLT MUSE, HST',
      summary:
        'PHANGS-JWST mapped thousands of young embedded star clusters and superbubble cavities carving the interstellar medium where rocky planetesimals form.',
    },
  },
  {
    id: 'gal-m87',
    name: 'Virgo A (Messier 87)',
    catalogId: 'M87 · NGC 4486',
    region: 'virgo-active',
    groupName: 'Virgo Cluster Core',
    morphology: 'E+0-1 pec Supergiant Elliptical',
    morphologyCategory: 'elliptical',
    galLonDeg: 283.78,
    galLatDeg: 74.49,
    distanceMly: 53.5,
    diameterKly: 132.0,
    massLabel: '2.4 × 10¹² M☉',
    starCountLabel: '~1 Trillion stars',
    radialVelocityKmS: 1284,
    inclinationDeg: 28,
    positionAngleDeg: 155,
    colorHex: '#f59e0b',
    coreColorHex: '#fef3c7',
    hasRelativisticJet: true,
    notes:
      'Supergiant elliptical heart of the Virgo Supercluster (~12,000 globular clusters); hosts the 6.5 × 10⁹ M☉ EHT-imaged black hole M87* launching a 5,000-ly relativistic jet.',
    planetaryData: {
      planetStatus: 'none-detected',
      planetStatusLabel: 'No Confirmed Planets',
      confirmedCountLabel: '0 confirmed planets at 53.5 Mly',
      atmosphereStatus: 'ism-disk-spectra',
      atmosphereStatusLabel: 'No Planet Spectra · Hot X-ray Plasma',
      metallicityLabel: '~1.3–1.6 Z☉ (old metal-rich core)',
      detectedSpecies: ['Hot X-ray Halo (Fe, O, Si, Mg)', 'Hα filaments', 'Trace CO'],
      spectroscopySource: 'Chandra, XMM-Newton, EHT, JWST',
      summary:
        'Despite hosting ~1 trillion metal-rich old stars that likely retain ancient planetary systems, 53.5 Mly distance and its hot X-ray intracluster atmosphere place planetary detection and atmospheres far beyond current instruments.',
    },
  },
  {
    id: 'gal-ngc1365',
    name: 'Great Barred Spiral (NGC 1365)',
    catalogId: 'NGC 1365 · Fornax Flagship Barred Spiral',
    region: 'virgo-active',
    groupName: 'Fornax Cluster',
    morphology: 'SB(s)b Seyfert Barred Spiral',
    morphologyCategory: 'barred-spiral',
    galLonDeg: 237.95,
    galLatDeg: -54.6,
    distanceMly: 56.0,
    diameterKly: 200.0,
    massLabel: '4.0 × 10¹¹ M☉',
    starCountLabel: '~300B stars',
    radialVelocityKmS: 1636,
    inclinationDeg: 40,
    positionAngleDeg: 32,
    colorHex: '#38bdf8',
    coreColorHex: '#fde68a',
    hasRelativisticJet: true,
    companionId: 'gal-ngc1316',
    notes:
      'Colossal double-barred spiral in the Fornax Cluster; JWST PHANGS resolved cavern-like dusty starburst rings feeding a rapidly spinning ~2 × 10⁶ M☉ active supermassive black hole.',
    planetaryData: {
      planetStatus: 'none-detected',
      planetStatusLabel: 'No Confirmed Planets',
      confirmedCountLabel: '0 confirmed planets at 56.0 Mly',
      atmosphereStatus: 'ism-disk-spectra',
      atmosphereStatusLabel: 'No Planet Spectra · Starburst Bar & AGN',
      metallicityLabel: '~1.2 Z☉ (metal-rich nuclear ring)',
      detectedSpecies: ['CO', 'PAH', 'HCN', 'X-ray Relativistic Fe Kα'],
      spectroscopySource: 'JWST PHANGS, NuSTAR, XMM-Newton, ALMA',
      summary:
        'JWST revealed dozens of super-star clusters igniting along its inner starburst ring while X-ray reflection spectroscopy measured its central black hole spinning near the relativistic limit.',
    },
  },
  {
    id: 'gal-ngc1300',
    name: 'NGC 1300',
    catalogId: 'NGC 1300 · Eridanus Barred Spiral',
    region: 'virgo-active',
    groupName: 'Eridanus / Fornax Cloud',
    morphology: 'SB(rs)bc Grand Barred Spiral',
    morphologyCategory: 'barred-spiral',
    galLonDeg: 207.0,
    galLatDeg: -55.2,
    distanceMly: 61.3,
    diameterKly: 110.0,
    massLabel: '1.8 × 10¹¹ M☉',
    starCountLabel: '~200B stars',
    radialVelocityKmS: 1577,
    inclinationDeg: 35,
    positionAngleDeg: 106,
    colorHex: '#60a5fa',
    coreColorHex: '#fef3c7',
    companionId: 'gal-ngc1316',
    notes:
      'Textbook grand-design barred spiral in the Eridanus Cluster; JWST PHANGS-JWST mapped its filamentary dust lanes funneling molecular gas into a 3,300-ly nuclear grand-design spiral.',
    planetaryData: {
      planetStatus: 'none-detected',
      planetStatusLabel: 'No Confirmed Planets',
      confirmedCountLabel: '0 confirmed planets at 61.3 Mly',
      atmosphereStatus: 'ism-disk-spectra',
      atmosphereStatusLabel: 'No Planet Spectra · PHANGS Molecular Gas',
      metallicityLabel: '~1.0 Z☉',
      detectedSpecies: ['CO', 'PAH Dust Web', 'Hα', '[O III]'],
      spectroscopySource: 'JWST PHANGS, ALMA, VLT MUSE, HST',
      summary:
        'Benchmark PHANGS-JWST spiral showing how galactic bars channel cold molecular gas into star-forming rings; individual exoplanets are unresolvable at 61.3 Mly.',
    },
  },
  {
    id: 'gal-ngc1316',
    name: 'Fornax A (NGC 1316)',
    catalogId: 'NGC 1316 · Fornax A',
    region: 'virgo-active',
    groupName: 'Fornax Cluster',
    morphology: 'SAB0 pec Post-Merger Radio',
    morphologyCategory: 'lenticular',
    galLonDeg: 240.16,
    galLatDeg: -56.69,
    distanceMly: 62.0,
    diameterKly: 185.0,
    massLabel: '1.5 × 10¹² M☉',
    starCountLabel: '~500B stars',
    radialVelocityKmS: 1760,
    inclinationDeg: 46,
    positionAngleDeg: 50,
    colorHex: '#fb923c',
    coreColorHex: '#fef3c7',
    hasRelativisticJet: true,
    notes:
      'Giant post-merger lenticular anchoring the Fornax Cluster outskirts; fourth-brightest radio source in the sky with >1 Mly twin radio lobes powered by a 1.5 × 10⁸ M☉ SMBH.',
    planetaryData: {
      planetStatus: 'none-detected',
      planetStatusLabel: 'No Confirmed Planets',
      confirmedCountLabel: '0 confirmed planets at 62.0 Mly',
      atmosphereStatus: 'ism-disk-spectra',
      atmosphereStatusLabel: 'No Planet Spectra · Merger Dust & Radio Plasma',
      metallicityLabel: '~1.2 Z☉ (merger-enriched)',
      detectedSpecies: ['CO dust lanes', 'Hot X-ray Halo', 'Synchrotron Radio Lobes'],
      spectroscopySource: 'ALMA, MeerKAT, Chandra, HST',
      summary:
        'Swallowed a gas-rich spiral ~3 Gyr ago, leaving striking shells and dust lanes around a 150 million M☉ SMBH; individual worlds cannot be resolved at 62 Mly.',
    },
  },
  {
    id: 'gal-antennae',
    name: 'Antennae Galaxies',
    catalogId: 'NGC 4038 / 4039 · Arp 244',
    region: 'virgo-active',
    groupName: 'NGC 4038 Group (Virgo South)',
    morphology: 'SB(s)m pec Merging Spirals',
    morphologyCategory: 'irregular',
    galLonDeg: 287.0,
    galLatDeg: 42.5,
    distanceMly: 65.0,
    diameterKly: 350.0,
    massLabel: '4.0 × 10¹¹ M☉',
    starCountLabel: '~200B stars',
    radialVelocityKmS: 1642,
    inclinationDeg: 52,
    positionAngleDeg: 132,
    colorHex: '#f472b6',
    coreColorHex: '#fecdd3',
    notes:
      'Closest major spiral-spiral galaxy collision, launching twin 350-kly tidal tails and sparking super-star clusters in a luminous overlap starburst—a live preview of a future MW–M31 merger.',
    planetaryData: {
      planetStatus: 'none-detected',
      planetStatusLabel: 'No Confirmed Planets',
      confirmedCountLabel: '0 confirmed planets at 65.0 Mly',
      atmosphereStatus: 'ism-disk-spectra',
      atmosphereStatusLabel: 'No Planet Spectra · Merger Starburst Gas',
      metallicityLabel: '~1.0 Z☉',
      detectedSpecies: ['Shocked H₂', 'CO', 'HCN', 'PAH', 'X-ray Superbubbles'],
      spectroscopySource: 'ALMA, JWST, HST, Chandra',
      summary:
        'Billions of new stars and massive globular-cluster precursors are igniting inside colliding gas clouds; 65 Mly distance places individual planetary systems beyond detection.',
    },
  },
  {
    id: 'gal-ngc4993',
    name: 'NGC 4993 (GW170817 Host)',
    catalogId: 'NGC 4993 · ESO 508-18',
    region: 'virgo-active',
    groupName: 'Hydra–Centaurus Wall',
    morphology: 'E/S0 Lenticular',
    morphologyCategory: 'lenticular',
    galLonDeg: 308.4,
    galLatDeg: 38.4,
    distanceMly: 130.0,
    diameterKly: 46.0,
    massLabel: '1.2 × 10¹¹ M☉',
    starCountLabel: '~100B stars',
    radialVelocityKmS: 2916,
    inclinationDeg: 38,
    positionAngleDeg: 14,
    colorHex: '#c084fc',
    coreColorHex: '#f3e8ff',
    notes:
      'Historic host galaxy of GW170817 / AT 2017gfo—the first binary neutron-star merger observed simultaneously in LIGO/Virgo gravitational waves and across the electromagnetic spectrum.',
    planetaryData: {
      planetStatus: 'none-detected',
      planetStatusLabel: 'No Confirmed Planets',
      confirmedCountLabel: '0 confirmed planets at 130 Mly',
      atmosphereStatus: 'ism-disk-spectra',
      atmosphereStatusLabel: 'No Planet Spectra · Kilonova r-Process',
      metallicityLabel: '~1.0 Z☉ + fresh lanthanides',
      detectedSpecies: ['Strontium (Sr II)', 'Lanthanide r-process ejecta', 'Dust Shell'],
      spectroscopySource: 'LIGO/Virgo, VLT X-Shooter, HST, Chandra',
      summary:
        'Spectroscopy of kilonova AT 2017gfo inside NGC 4993 proved neutron-star mergers forge heavy r-process elements like gold, platinum, and strontium that enrich rocky planets.',
    },
  },
  {
    id: 'gal-arp220',
    name: 'Arp 220 (Ultra-Luminous Merger)',
    catalogId: 'Arp 220 · IC 4553 · JWST ULIRG',
    region: 'virgo-active',
    groupName: 'Serpens Deep Merger Shell',
    morphology: 'ULIRG Dual-Core Merger',
    morphologyCategory: 'irregular',
    galLonDeg: 36.63,
    galLatDeg: 53.03,
    distanceMly: 250.0,
    diameterKly: 95.0,
    massLabel: '4.5 × 10¹¹ M☉',
    starCountLabel: '~200B stars (200+ starburst clusters)',
    radialVelocityKmS: 5434,
    inclinationDeg: 58,
    positionAngleDeg: 95,
    colorHex: '#fb7185',
    coreColorHex: '#fff1f2',
    hasRelativisticJet: true,
    notes:
      'Nearest ultra-luminous infrared galaxy (>10¹² L☉): two colliding spiral nuclei separated by just 1,200 ly blaze behind thick dust rings imaged in dazzling diffraction spikes by JWST NIRCam & MIRI.',
    planetaryData: {
      planetStatus: 'none-detected',
      planetStatusLabel: 'No Confirmed Planets',
      confirmedCountLabel: '0 confirmed · Extreme starburst merger at 250 Mly',
      atmosphereStatus: 'ism-disk-spectra',
      atmosphereStatusLabel: 'No Planet Spectra · Dense Dust & Megamasers',
      metallicityLabel: '~1.4 Z☉ (supernova-enriched)',
      detectedSpecies: ['OH Megamaser', 'CO', 'HCN', 'H₂O Vapor', 'PAH'],
      spectroscopySource: 'JWST NIRCam/MIRI, ALMA, VLBI',
      summary:
        'Compressed gas equal to the entire Milky Way’s molecular reservoir is packed into a 5,000-ly core, igniting stars at >100× the Milky Way rate.',
    },
  },
  {
    id: 'gal-stephans-quintet',
    name: "Stephan's Quintet (NGC 7317–7320)",
    catalogId: 'HCG 92 · JWST Compact Group',
    region: 'virgo-active',
    groupName: 'Pegasus Compact Group',
    morphology: 'Colliding 5-Galaxy Compact Group',
    morphologyCategory: 'spiral',
    galLonDeg: 93.26,
    galLatDeg: -21.0,
    distanceMly: 290.0,
    diameterKly: 280.0,
    massLabel: '1.8 × 10¹² M☉ (Group)',
    starCountLabel: '~500B stars across 5 galaxies',
    radialVelocityKmS: 6600,
    inclinationDeg: 45,
    positionAngleDeg: 120,
    colorHex: '#f59e0b',
    coreColorHex: '#fef3c7',
    hasRelativisticJet: true,
    notes:
      'Iconic compact galaxy group mapped in JWST’s largest early mosaic: intruder NGC 7318b slams through intergalactic gas at >800 km/s, igniting a 120-kly shockwave beside NGC 7319’s 24M M☉ feeding AGN.',
    planetaryData: {
      planetStatus: 'none-detected',
      planetStatusLabel: 'No Confirmed Planets',
      confirmedCountLabel: '0 confirmed planets at 290 Mly',
      atmosphereStatus: 'ism-disk-spectra',
      atmosphereStatusLabel: 'No Planet Spectra · Giant Intergalactic Shock',
      metallicityLabel: '~1.0 Z☉',
      detectedSpecies: ['Shocked Warm H₂', 'CO', 'Hot X-ray Plasma', 'Ionized Fe/Ne AGN Wind'],
      spectroscopySource: 'JWST NIRCam/MIRI/NIRSpec, Chandra, ALMA',
      summary:
        'JWST NIRSpec probed ionized gas outflows around NGC 7319’s active black hole and mapped molecular hydrogen cooling behind the intergalactic sonic boom.',
    },
  },
  {
    id: 'gal-cartwheel',
    name: 'Cartwheel Galaxy (ESO 350-40)',
    catalogId: 'ESO 350-40 · JWST Collisional Ring',
    region: 'virgo-active',
    groupName: 'Cartwheel Group (Sculptor)',
    morphology: 'S pec Collisional Ring Galaxy',
    morphologyCategory: 'spiral',
    galLonDeg: 263.5,
    galLatDeg: -82.7,
    distanceMly: 500.0,
    diameterKly: 144.0,
    massLabel: '4.0 × 10¹¹ M☉',
    starCountLabel: '~300B stars',
    radialVelocityKmS: 9050,
    inclinationDeg: 42,
    positionAngleDeg: 165,
    colorHex: '#38bdf8',
    coreColorHex: '#fde68a',
    notes:
      'Bullseye galaxy forged ~400 Myr ago when a smaller intruder punched straight through its disk; JWST NIRCam & MIRI resolved glowing hydrocarbon-dust spokes and an outer starburst ring expanding at ~200 km/s.',
    planetaryData: {
      planetStatus: 'none-detected',
      planetStatusLabel: 'No Confirmed Planets',
      confirmedCountLabel: '0 confirmed planets at 500 Mly',
      atmosphereStatus: 'ism-disk-spectra',
      atmosphereStatusLabel: 'No Planet Spectra · Hydrocarbon Spokes & Ring',
      metallicityLabel: '~0.4–0.9 Z☉ (pristine outer ring)',
      detectedSpecies: ['Hydrocarbon Silicate Dust', 'Hα Starburst Ring', 'X-ray Binaries', 'CO'],
      spectroscopySource: 'JWST NIRCam/MIRI, Chandra, HST',
      summary:
        'Dozens of ultraluminous X-ray black-hole binaries light up the expanding outer ring as shock waves compress pristine gas into new generations of stars and planets.',
    },
  },
  {
    id: 'gal-ngc6505',
    name: 'NGC 6505 (Euclid Einstein Ring)',
    catalogId: 'NGC 6505 · ESA Euclid 2025 Lens',
    region: 'virgo-active',
    groupName: 'Draco Strong-Lens Foreground',
    morphology: 'E/S0 Elliptical + Perfect Einstein Ring',
    morphologyCategory: 'elliptical',
    galLonDeg: 95.32,
    galLatDeg: 30.89,
    distanceMly: 590.0,
    diameterKly: 72.0,
    massLabel: '5.5 × 10¹¹ M☉ (Lens Core)',
    starCountLabel: '~150B stars (+ z=0.406 lensed ring)',
    radialVelocityKmS: 12600,
    inclinationDeg: 20,
    positionAngleDeg: 40,
    colorHex: '#22d3ee',
    coreColorHex: '#fef3c7',
    notes:
      'Headline 2025 ESA Euclid discovery: despite being cataloged since 1884 just 590 Mly away, Euclid’s sharp optics revealed a near-perfect Einstein Ring warping light from a 4.4-billion-ly background galaxy.',
    planetaryData: {
      planetStatus: 'none-detected',
      planetStatusLabel: 'No Confirmed Planets',
      confirmedCountLabel: '0 confirmed planets · Dark-matter lens benchmark',
      atmosphereStatus: 'ism-disk-spectra',
      atmosphereStatusLabel: 'No Planet Spectra · Gravitationally Lensed Arc',
      metallicityLabel: '~1.2 Z☉ (elliptical lens)',
      detectedSpecies: ['Lensed [O II]/Hα (z=0.406)', 'Old Elliptical Stellar Continuum'],
      spectroscopySource: 'ESA Euclid VIS/NISP (2025), Keck KCWI, DESI',
      summary:
        'Precisely measures dark-matter mass distribution in the core of NGC 6505 (~11% dark matter inside the Einstein radius) while magnifying an unnamed background galaxy 4.4 billion light-years away.',
    },
  },
];

export const GALAXY_GROUP_LINKS: GalaxyGroupLink[] = [
  { fromId: 'gal-milky-way', toId: 'gal-uma3', kind: 'satellite', label: 'UNIONS 1 Ultra-Faint Orbit' },
  { fromId: 'gal-milky-way', toId: 'gal-sgr-dsph', kind: 'satellite', label: 'Sagittarius Tidal Stream' },
  { fromId: 'gal-milky-way', toId: 'gal-lmc', kind: 'satellite', label: 'Magellanic Infall' },
  { fromId: 'gal-lmc', toId: 'gal-smc', kind: 'satellite', label: 'Magellanic Bridge' },
  { fromId: 'gal-milky-way', toId: 'gal-aquarius4', kind: 'satellite', label: 'Rubin EDP2 Halo Satellite' },
  { fromId: 'gal-milky-way', toId: 'gal-fornax', kind: 'satellite', label: 'Outer MW Halo' },
  { fromId: 'gal-milky-way', toId: 'gal-leo1', kind: 'satellite', label: 'Leo I Outer Halo Orbit' },
  { fromId: 'gal-milky-way', toId: 'gal-andromeda', kind: 'merger-path', label: 'MW–M31 Gravitational Bridge' },
  { fromId: 'gal-andromeda', toId: 'gal-triangulum', kind: 'group-bridge', label: 'M31–M33 Subgroup' },
  { fromId: 'gal-andromeda', toId: 'gal-m32', kind: 'satellite', label: 'M31 Satellite' },
  { fromId: 'gal-andromeda', toId: 'gal-m110', kind: 'satellite', label: 'M31 Satellite' },
  { fromId: 'gal-m81', toId: 'gal-m82', kind: 'group-bridge', label: 'M81–M82 HI Tidal Bridge' },
  { fromId: 'gal-cena', toId: 'gal-m83', kind: 'group-bridge', label: 'Centaurus A / M83 Subgroup' },
  { fromId: 'gal-m51', toId: 'gal-m63', kind: 'group-bridge', label: 'M51 Group' },
  { fromId: 'gal-milky-way', toId: 'gal-m87', kind: 'supercluster', label: 'Local Sheet → Virgo Core' },
  { fromId: 'gal-ngc1316', toId: 'gal-ngc1300', kind: 'group-bridge', label: 'Fornax–Eridanus Cloud' },
  { fromId: 'gal-ngc1316', toId: 'gal-ngc1365', kind: 'group-bridge', label: 'Fornax Cluster Core' },
  { fromId: 'gal-m87', toId: 'gal-antennae', kind: 'supercluster', label: 'Southern Virgo Extension' },
  { fromId: 'gal-m87', toId: 'gal-ngc6505', kind: 'supercluster', label: 'Euclid Deep Lens Sightline' },
];

const DEG_TO_RAD = Math.PI / 180;

/**
 * Converts J2000 Galactic coordinates (l, b in degrees, distance in Mly) into
 * 3D Galactic Cartesian coordinates aligned with the Three.js XZ Galactic plane:
 * +X -> Galactic Center (l = 0°, b = 0°),
 * +Y -> North Galactic Pole (b = +90°),
 * +Z -> Galactic rotation direction (l = 90°, b = 0°).
 */
export function galacticToCartesianMly(
  galLonDeg: number,
  galLatDeg: number,
  distanceMly: number
): { x: number; y: number; z: number } {
  if (distanceMly <= 0) return { x: 0, y: 0, z: 0 };
  const lRad = galLonDeg * DEG_TO_RAD;
  const bRad = galLatDeg * DEG_TO_RAD;
  const cosB = Math.cos(bRad);
  return {
    x: distanceMly * cosB * Math.cos(lRad),
    y: distanceMly * Math.sin(bRad),
    z: distanceMly * cosB * Math.sin(lRad),
  };
}

/**
 * Maps physical extragalactic distance (0.03 Mly .. 600 Mly) monotonically onto the
 * 3D navigable Local Group & Extragalactic shell [GALAXY_SHELL_MIN_RADIUS .. GALAXY_SHELL_MAX_RADIUS]
 * using a logarithmic distance compression so MW satellites, M31/M33, Nearby Groups, Virgo,
 * Fornax, Cartwheel, and NGC 6505 remain simultaneously legible in 3D space without colliding with the Milky Way.
 */
export function mapDistanceMlyToSceneRadius(distanceMly: number): number {
  if (distanceMly <= 0) return 0;
  const minLog = Math.log10(0.02 + 0.04);
  const maxLog = Math.log10(600 + 0.04);
  const valLog = Math.log10(distanceMly + 0.04);
  const norm = Math.min(1, Math.max(0, (valLog - minLog) / (maxLog - minLog)));
  const shaped = Math.pow(norm, 0.92);
  return GALAXY_SHELL_MIN_RADIUS + shaped * (GALAXY_SHELL_MAX_RADIUS - GALAXY_SHELL_MIN_RADIUS);
}

/**
 * Converts a Milky Way galactocentric coordinate in kly into Milky Way view scene units.
 */
export function mapMilkyWayKlyToScene(kly: number): number {
  return (kly / MILKY_WAY_DISK_RADIUS_KLY) * MILKY_WAY_SCENE_RADIUS;
}

/**
 * Evaluates a point along a logarithmic spiral arm of the Milky Way in scene units.
 */
export function evaluateSpiralArmPoint(
  arm: MilkyWaySpiralArm,
  t: number
): { x: number; z: number; radiusKly: number } {
  const clampedT = Math.min(1, Math.max(0, t));
  const thetaDeg = arm.startAngleDeg + clampedT * arm.sweepDeg;
  const thetaRad = thetaDeg * DEG_TO_RAD;
  const deltaRad = clampedT * arm.sweepDeg * DEG_TO_RAD;
  const k = Math.tan(arm.pitchAngleDeg * DEG_TO_RAD);
  const radiusKly = Math.min(
    MILKY_WAY_DISK_RADIUS_KLY * 0.98,
    arm.startRadiusKly * Math.exp(k * deltaRad)
  );
  const rScene = mapMilkyWayKlyToScene(radiusKly);
  return {
    x: Math.cos(thetaRad) * rScene,
    z: Math.sin(thetaRad) * rScene,
    radiusKly,
  };
}

/**
 * Builds the full 3D Local Group & Neighboring Galaxies layout centered on the Milky Way.
 */
export function buildGalaxySceneNodes(): GalaxySceneNode[] {
  return NEIGHBOR_GALAXIES_CATALOG.map((galaxy) => {
    const isMilkyWay = galaxy.id === 'gal-milky-way' || galaxy.distanceMly <= 0;
    const abs = galacticToCartesianMly(galaxy.galLonDeg, galaxy.galLatDeg, galaxy.distanceMly);
    const dist = Math.hypot(abs.x, abs.y, abs.z);

    let dirX = 0;
    let dirY = 0;
    let dirZ = 0;
    let sceneRadius = 0;

    if (!isMilkyWay && dist > 1e-6) {
      dirX = abs.x / dist;
      dirY = abs.y / dist;
      dirZ = abs.z / dist;
      sceneRadius = mapDistanceMlyToSceneRadius(galaxy.distanceMly);
    }

    // Visual radius scaled gently by physical diameter so giant spirals (M31, M101, M87) stand out over dwarfs
    const diameterFactor = Math.pow(Math.max(2.5, galaxy.diameterKly) / 105.7, 0.42);
    const visualRadius = isMilkyWay ? 20 : Math.min(26, Math.max(3.6, 17.5 * diameterFactor));

    return {
      galaxy,
      absMlyX: abs.x,
      absMlyY: abs.y,
      absMlyZ: abs.z,
      dirX,
      dirY,
      dirZ,
      distanceMpc: galaxy.distanceMly / MLY_PER_MPC,
      sceneX: dirX * sceneRadius,
      sceneY: dirY * sceneRadius,
      sceneZ: dirZ * sceneRadius,
      sceneRadius,
      visualRadius,
      isMilkyWay,
    };
  });
}

export function hasPlanetEvidence(planetaryData: GalaxyPlanetaryData): boolean {
  return (
    planetaryData.planetStatus === 'confirmed' ||
    planetaryData.planetStatus === 'candidate' ||
    planetaryData.planetStatus === 'disks-observed'
  );
}

export function formatPlanetStatusCompact(planetaryData: GalaxyPlanetaryData): string {
  switch (planetaryData.planetStatus) {
    case 'confirmed':
      return '6,476 exoplanets';
    case 'candidate':
      return planetaryData.notableCandidate
        ? `Candidate: ${planetaryData.notableCandidate.name}`
        : 'Planet candidate';
    case 'disks-observed':
      return 'Planet disks';
    case 'none-detected':
      return 'No planets';
  }
}

export function formatAtmosphereStatusCompact(planetaryData: GalaxyPlanetaryData): string {
  switch (planetaryData.atmosphereStatus) {
    case 'planetary-spectra':
      return 'Planetary atmo';
    case 'ism-disk-spectra':
      return 'ISM gas spectra';
    case 'gas-depleted':
      return 'Gas-depleted';
  }
}

export function filterGalaxyNodes(
  nodes: GalaxySceneNode[],
  filters: GalaxyFilters
): GalaxySceneNode[] {
  const q = filters.query.trim().toLowerCase();
  return nodes.filter((node) => {
    if (filters.region !== 'all' && !node.isMilkyWay && node.galaxy.region !== filters.region) {
      return false;
    }
    if (filters.planetEvidenceOnly && !hasPlanetEvidence(node.galaxy.planetaryData)) {
      return false;
    }
    if (q.length > 0) {
      const pd = node.galaxy.planetaryData;
      const hay = [
        node.galaxy.name,
        node.galaxy.catalogId,
        node.galaxy.groupName,
        node.galaxy.morphology,
        pd.planetStatusLabel,
        pd.atmosphereStatusLabel,
        pd.notableCandidate?.name ?? '',
        pd.detectedSpecies.join(' '),
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function formatGalacticDistance(distanceMly: number): string {
  if (distanceMly <= 0) return '0 ly (Home)';
  if (distanceMly < 1) {
    const kly = distanceMly * 1000;
    return kly < 100 ? `${kly.toFixed(0)} kly` : `${Math.round(kly)} kly`;
  }
  if (distanceMly < 10) return `${distanceMly.toFixed(2)} Mly`;
  return `${distanceMly.toFixed(1)} Mly`;
}

export function formatRadialVelocity(kmS: number): string {
  if (kmS === 0) return '0 km/s (Reference)';
  if (kmS < 0) return `${kmS} km/s (Approaching)`;
  return `+${kmS} km/s (Receding)`;
}

// =============================================================================
// Laniakea Supercluster & Cosmic Web Scale (50 Mly – 800 Mly & JWST Horizon)
// Sources: Cosmicflows-4 (Tully et al.), DESI 5-Yr Survey (2026),
// ESA Euclid DR1-Foundation (Nov 2026), NASA/ESA/CSA JWST Cosmic Dawn
// =============================================================================

export type CosmicWebCategory = 'supercluster' | 'cluster' | 'void' | 'jwst-horizon';
export type CosmicWebFilterCategory = 'all' | CosmicWebCategory;

export interface CosmicWebRecord {
  id: string;
  name: string;
  catalogId: string;
  category: CosmicWebCategory;
  categoryLabel: string;
  basinLabel: string;
  /** J2000 Galactic longitude l in degrees */
  galLonDeg: number;
  /** J2000 Galactic latitude b in degrees */
  galLatDeg: number;
  /** Distance in millions of light-years (local Hubble/CF4 Mly, or comoving Mly for JWST horizon) */
  distanceMly: number;
  /** Formatted distance / redshift label */
  distanceLabel: string;
  /** Optional cosmological redshift z */
  redshift?: number;
  /** Physical diameter in Mly (used to scale cluster/void volumes) */
  diameterMly: number;
  /** Mass or density contrast label */
  massOrDensityLabel: string;
  /** Peculiar velocity or cosmic flow summary */
  flowSummary: string;
  /** Primary visual color hex */
  colorHex: string;
  /** Secondary highlight hex */
  coreColorHex: string;
  /** Scientific overview */
  notes: string;
  /** Open-science / public-domain data provenance */
  dataSource: string;
}

export interface CosmicWebSceneNode {
  record: CosmicWebRecord;
  dirX: number;
  dirY: number;
  dirZ: number;
  sceneX: number;
  sceneY: number;
  sceneZ: number;
  sceneRadius: number;
  visualRadius: number;
  isOrigin: boolean;
}

export interface CosmicWebFlowLink {
  fromId: string;
  toId: string;
  kind: 'laniakea-stream' | 'cosmic-filament' | 'void-repulsion' | 'horizon-ray';
  label: string;
}

export interface CosmicWebFilters {
  category: CosmicWebFilterCategory;
  query: string;
}

export const DEFAULT_COSMIC_WEB_FILTERS: CosmicWebFilters = {
  category: 'all',
  query: '',
};

export const COSMIC_WEB_ATTRIBUTION =
  'Cosmicflows-4 · DESI 5-Yr Survey (2026) · ESA Euclid DR1-Foundation (Nov 2026) · JWST Cosmic Dawn';

export const COSMIC_WEB_NODES: CosmicWebRecord[] = [
  {
    id: 'cw-local-group',
    name: 'Local Group (Milky Way & M31)',
    catalogId: 'Laniakea Outskirts · Origin',
    category: 'cluster',
    categoryLabel: 'Home Galaxy Group',
    basinLabel: 'Laniakea Supercluster',
    galLonDeg: 0,
    galLatDeg: 0,
    distanceMly: 0,
    distanceLabel: '0 Mly (Home)',
    diameterMly: 10,
    massOrDensityLabel: '~3.2 × 10¹² M☉',
    flowSummary: '630 km/s bulk flow toward Great Attractor & Shapley',
    colorHex: '#38bdf8',
    coreColorHex: '#e0f2fe',
    notes:
      'Our ~10-Mly home group rides an outer filament of the Laniakea Supercluster, pushed outward from the Local Void while streaming toward the Norma/Great Attractor basin.',
    dataSource: 'Cosmicflows-4 · ESA Gaia DR4',
  },
  {
    id: 'cw-virgo',
    name: 'Virgo Cluster Core',
    catalogId: 'Virgo A / M87 · ~2,000 Galaxies',
    category: 'cluster',
    categoryLabel: 'Rich Galaxy Cluster',
    basinLabel: 'Laniakea (Virgo Filament)',
    galLonDeg: 283.78,
    galLatDeg: 74.49,
    distanceMly: 54,
    distanceLabel: '54 Mly · z = 0.0038',
    redshift: 0.0038,
    diameterMly: 15,
    massOrDensityLabel: '1.2 × 10¹⁵ M☉',
    flowSummary: 'Primary local gravity well deflecting Local Group infall',
    colorHex: '#fbbf24',
    coreColorHex: '#fef3c7',
    notes:
      'Dominant nearby rich cluster centered on M87; acts as the gravitational waypoint channeling the Local Sheet onto the larger Laniakea river toward Hydra–Centaurus.',
    dataSource: 'Cosmicflows-4 · Chandra · HST',
  },
  {
    id: 'cw-fornax',
    name: 'Fornax Cluster',
    catalogId: 'ACO S373 · NGC 1399 / Fornax A',
    category: 'cluster',
    categoryLabel: 'Rich Galaxy Cluster',
    basinLabel: 'Laniakea Southern Arm',
    galLonDeg: 236.7,
    galLatDeg: -53.6,
    distanceMly: 65,
    distanceLabel: '65 Mly · z = 0.0046',
    redshift: 0.0046,
    diameterMly: 12,
    massOrDensityLabel: '7.0 × 10¹³ M☉',
    flowSummary: 'Southern filament feeding the Eridanus–Hydra bridge',
    colorHex: '#fb923c',
    coreColorHex: '#ffedd5',
    notes:
      'Second-richest galaxy cluster within 100 Mly; compact elliptical-rich core flanked by the infalling Fornax A (NGC 1316) radio subgroup.',
    dataSource: 'Cosmicflows-4 · VLT Fornax Deep Survey',
  },
  {
    id: 'cw-local-void',
    name: 'Local Void',
    catalogId: 'Tully Local Void · Underdensity',
    category: 'void',
    categoryLabel: 'Cosmic Void',
    basinLabel: 'Repulsive Underdensity',
    galLonDeg: 30.0,
    galLatDeg: 15.0,
    distanceMly: 75,
    distanceLabel: '~75 Mly Center · Ø 150 Mly',
    diameterMly: 150,
    massOrDensityLabel: 'δ ≈ −0.8 (Nearly Empty)',
    flowSummary: 'Pushes the Local Group away at ~260 km/s',
    colorHex: '#6366f1',
    coreColorHex: '#312e81',
    notes:
      'Vast, nearly empty cosmic desert bordering our Local Sheet; Cosmicflows-4 shows its gravitational deficit supplies nearly half of the Local Group’s net peculiar motion.',
    dataSource: 'Cosmicflows-4 (Tully et al.)',
  },
  {
    id: 'cw-hydra',
    name: 'Hydra Cluster (Abell 1060)',
    catalogId: 'Abell 1060 · NGC 3311',
    category: 'cluster',
    categoryLabel: 'Rich Galaxy Cluster',
    basinLabel: 'Laniakea (Hydra–Centaurus)',
    galLonDeg: 269.6,
    galLatDeg: 26.5,
    distanceMly: 158,
    distanceLabel: '158 Mly · z = 0.0126',
    redshift: 0.0126,
    diameterMly: 16,
    massOrDensityLabel: '3.0 × 10¹⁴ M☉',
    flowSummary: 'Streams into the Norma / Great Attractor valley',
    colorHex: '#f59e0b',
    coreColorHex: '#fef3c7',
    notes:
      'Rich cluster of over 150 bright galaxies anchoring the western lobe of the Hydra–Centaurus Supercluster inside Laniakea.',
    dataSource: 'Cosmicflows-4 · XMM-Newton',
  },
  {
    id: 'cw-centaurus',
    name: 'Centaurus Cluster (Abell 3526)',
    catalogId: 'Abell 3526 · NGC 4696',
    category: 'cluster',
    categoryLabel: 'Rich Galaxy Cluster',
    basinLabel: 'Laniakea Core Gateway',
    galLonDeg: 302.4,
    galLatDeg: 21.6,
    distanceMly: 170,
    distanceLabel: '170 Mly · z = 0.0114',
    redshift: 0.0114,
    diameterMly: 18,
    massOrDensityLabel: '5.0 × 10¹⁴ M☉',
    flowSummary: 'Direct high-speed inflow toward Norma & Shapley',
    colorHex: '#fbbf24',
    coreColorHex: '#fef9c3',
    notes:
      'Bimodal merging cluster sitting directly along the line of sight to the Great Attractor, with hot X-ray gas sculpted by AGN feedback in NGC 4696.',
    dataSource: 'Cosmicflows-4 · XRISM / Chandra',
  },
  {
    id: 'cw-great-attractor',
    name: 'Great Attractor (Norma Cluster)',
    catalogId: 'ACO 3627 · Laniakea Heart',
    category: 'supercluster',
    categoryLabel: 'Gravitational Basin Core',
    basinLabel: 'Laniakea Supercluster',
    galLonDeg: 325.3,
    galLatDeg: -7.2,
    distanceMly: 220,
    distanceLabel: '220 Mly · z = 0.0162',
    redshift: 0.0162,
    diameterMly: 65,
    massOrDensityLabel: '~10¹⁶ M☉ Basin (~100k Galaxies)',
    flowSummary: 'Central gravitational valley of the 520-Mly Laniakea watershed',
    colorHex: '#f97316',
    coreColorHex: '#ffedd5',
    notes:
      'Hidden behind the Milky Way’s Zone of Avoidance, the Norma Cluster sits at the gravitational bottom of the Laniakea Supercluster toward which our galaxy flows.',
    dataSource: 'Cosmicflows-4 · ESO/VLT · Parkes HI',
  },
  {
    id: 'cw-perseus-pisces',
    name: 'Perseus–Pisces Supercluster',
    catalogId: 'Abell 426 · Rival Basin',
    category: 'supercluster',
    categoryLabel: 'Supercluster Wall',
    basinLabel: 'Perseus–Pisces Basin',
    galLonDeg: 150.5,
    galLatDeg: -13.3,
    distanceMly: 250,
    distanceLabel: '250 Mly · z = 0.0179',
    redshift: 0.0179,
    diameterMly: 300,
    massOrDensityLabel: '~10¹⁶ M☉ Filament Wall',
    flowSummary: 'Adjacent competing gravitational watershed opposite Laniakea',
    colorHex: '#60a5fa',
    coreColorHex: '#dbeafe',
    notes:
      'One of the longest coherent galaxy chains in the nearby universe (~300 Mly long), defining the major gravitational boundary bordering Laniakea on the opposite sky.',
    dataSource: 'Cosmicflows-4 · DESI · XRISM (Perseus Core)',
  },
  {
    id: 'cw-coma',
    name: 'Coma Cluster & CfA2 Great Wall',
    catalogId: 'Abell 1656 · >1,000 Galaxies',
    category: 'supercluster',
    categoryLabel: 'Supercluster Hub',
    basinLabel: 'Coma Supercluster',
    galLonDeg: 58.1,
    galLatDeg: 88.0,
    distanceMly: 321,
    distanceLabel: '321 Mly · z = 0.0231',
    redshift: 0.0231,
    diameterMly: 120,
    massOrDensityLabel: '1.4 × 10¹⁵ M☉ (Core)',
    flowSummary: 'North Galactic Pole supercluster hub & dark-matter benchmark',
    colorHex: '#fcd34d',
    coreColorHex: '#fffbeb',
    notes:
      'Where Fritz Zwicky first inferred dark matter in 1933; anchors the 500-Mly CfA2 Great Wall arching high above the North Galactic Pole.',
    dataSource: 'DESI 5-Yr · Cosmicflows-4 · HST',
  },
  {
    id: 'cw-vela',
    name: 'Vela Supercluster',
    catalogId: 'VSCL · Zone of Avoidance',
    category: 'supercluster',
    categoryLabel: 'Supercluster Wall',
    basinLabel: 'Vela–Shapley Corridor',
    galLonDeg: 272.5,
    galLatDeg: 0.5,
    distanceMly: 375,
    distanceLabel: '~375–800 Mly · z ≈ 0.06',
    redshift: 0.06,
    diameterMly: 280,
    massOrDensityLabel: '~10¹⁶ M☉ Multi-Wall',
    flowSummary: 'Adds hidden bulk-flow pull behind the Milky Way plane',
    colorHex: '#fb7185',
    coreColorHex: '#ffe4e6',
    notes:
      'Colossal multi-wall supercluster concealed directly behind the Milky Way’s dusty plane, helping explain the residual bulk velocity of the Local Group relative to the CMB.',
    dataSource: 'SALT / AAOmega · Cosmicflows-4',
  },
  {
    id: 'cw-shapley',
    name: 'Shapley Concentration',
    catalogId: 'Abell 3558 · Largest Local Basin',
    category: 'supercluster',
    categoryLabel: 'Supercluster Core',
    basinLabel: 'Shapley Supercluster',
    galLonDeg: 311.9,
    galLatDeg: 30.7,
    distanceMly: 650,
    distanceLabel: '650 Mly · z = 0.048',
    redshift: 0.048,
    diameterMly: 220,
    massOrDensityLabel: '>10¹⁶ M☉ (20+ Rich Clusters)',
    flowSummary: 'Dominant macro-basin pulling Laniakea & Great Attractor (CF4/DESI)',
    colorHex: '#f59e0b',
    coreColorHex: '#fef3c7',
    notes:
      'Densest concentration of rich galaxy clusters in the nearby universe; 2024–2026 Cosmicflows-4 & DESI basin reconstructions suggest Laniakea itself may drain into Shapley.',
    dataSource: 'Cosmicflows-4 · DESI 5-Yr Survey (2026)',
  },
  {
    id: 'cw-bootes-void',
    name: 'Boötes Supervoid',
    catalogId: 'Great Nothing · Ø 330 Mly',
    category: 'void',
    categoryLabel: 'Giant Cosmic Void',
    basinLabel: 'Inter-Filament Supervoid',
    galLonDeg: 58.0,
    galLatDeg: 68.0,
    distanceMly: 700,
    distanceLabel: '700 Mly · Ø 330 Mly',
    redshift: 0.052,
    diameterMly: 330,
    massOrDensityLabel: '~60 Galaxies (vs ~2,000 avg)',
    flowSummary: 'Colossal underdense bubble bounded by DESI galaxy filaments',
    colorHex: '#818cf8',
    coreColorHex: '#1e1b4b',
    notes:
      'One of the largest known cosmic voids—a 330-Mly-wide spherical emptiness where galaxies sit only along delicate internal gossamer tendrils.',
    dataSource: 'DESI 5-Yr Survey (2026) · SDSS',
  },
  {
    id: 'cw-abell-3128',
    name: 'Abell 3128 (Euclid DR1-Foundation)',
    catalogId: 'Abell 3128 · Horologium–Reticulum',
    category: 'cluster',
    categoryLabel: 'Euclid Lensing Cluster',
    basinLabel: 'Horologium–Reticulum Supercluster',
    galLonDeg: 264.8,
    galLatDeg: -51.1,
    distanceMly: 790,
    distanceLabel: '790 Mly · z = 0.060',
    redshift: 0.06,
    diameterMly: 38,
    massOrDensityLabel: '1.1 × 10¹⁵ M☉ (Lensing)',
    flowSummary: 'Flagship dark-matter lensing & cosmic-web node in Euclid DR1',
    colorHex: '#22d3ee',
    coreColorHex: '#cffafe',
    notes:
      'Showcased in ESA Euclid DR1-Foundation (Nov 2026): wide-field weak-lensing maps trace invisible dark-matter bridges connecting Abell 3128 to the Horologium–Reticulum web. The release holds over 900 million galaxies and about 15,000 strong gravitational lens candidates (released Nov 12 2026).',
    dataSource: 'ESA Euclid DR1-Foundation (Nov 2026)',
  },
  {
    id: 'cw-lap1b',
    name: 'LAP1-B / AMORE6 (Pop III Frontier)',
    catalogId: 'JWST Lensed Pop III · z ≈ 6.6',
    category: 'jwst-horizon',
    categoryLabel: 'JWST Deep Horizon',
    basinLabel: 'Cosmic Reionization (~800 Myr)',
    galLonDeg: 165.0,
    galLatDeg: -48.0,
    distanceMly: 28200,
    distanceLabel: 'z ≈ 6.6 · 13.0 Gyr Lookback',
    redshift: 6.6,
    diameterMly: 12,
    massOrDensityLabel: 'Pristine Metal-Free Gas Candidate',
    flowSummary: 'Outer cosmological horizon beacon (~28.2 Gly comoving)',
    colorHex: '#34d399',
    coreColorHex: '#d1fae5',
    notes:
      'Gravitationally lensed JWST discovery (2025–2026): shows virtually zero oxygen/metal lines in a low-mass halo, emerging as a leading candidate for primordial Population III stars.',
    dataSource: 'NASA/ESA/CSA JWST NIRSpec (2025–2026)',
  },
  {
    id: 'cw-mom-z14',
    name: 'MoM-z14 (Cosmic Dawn Record)',
    catalogId: 'MoM-z14 · z = 14.44 · 280 Myr',
    category: 'jwst-horizon',
    categoryLabel: 'JWST Cosmic Dawn',
    basinLabel: 'Observable Universe Frontier',
    galLonDeg: 242.0,
    galLatDeg: 52.0,
    distanceMly: 33800,
    distanceLabel: 'z = 14.44 · 280 Myr Post-Big Bang',
    redshift: 14.44,
    diameterMly: 15,
    massOrDensityLabel: '~10⁸ M☉ Primordial Starburst',
    flowSummary: 'Farthest spectroscopically confirmed galaxy (~33.8 Gly comoving)',
    colorHex: '#f43f5e',
    coreColorHex: '#ffe4e6',
    notes:
      'Spectroscopically confirmed by JWST NIRSpec (2025–2026) at redshift z = 14.44—observed just 280 million years after the Big Bang, surprisingly bright and nitrogen-enriched.',
    dataSource: 'NASA/ESA/CSA JWST Mirage or Miracle (MoM)',
  },
  {
    id: 'cw-euclid-edf-s',
    name: 'Euclid Deep Field South (EDF-S Web)',
    catalogId: 'ESA Euclid Q1 / DR1 · 26M Galaxies',
    category: 'supercluster',
    categoryLabel: 'Euclid Deep Web',
    basinLabel: 'Southern Cosmic Web Filament',
    galLonDeg: 250.2,
    galLatDeg: -48.6,
    distanceMly: 840,
    distanceLabel: '840 Mly – z > 2 · 23 deg²',
    redshift: 0.065,
    diameterMly: 180,
    massOrDensityLabel: '26M+ Galaxies & 500+ Strong Lenses',
    flowSummary: 'Maps dark-energy growth across billions of years of cosmic filaments',
    colorHex: '#38bdf8',
    coreColorHex: '#e0f2fe',
    notes:
      'Released in ESA Euclid Quick Release 1 (2025) & DR1: deep wide-field mosaic tracing dark-matter filaments, galaxy clusters, and hundreds of newly discovered strong gravitational lenses.',
    dataSource: 'ESA Euclid Q1 / DR1 (2025–2026)',
  },
  {
    id: 'cw-abell-2744-lrd',
    name: 'Abell 2744-QSO1 ("Little Red Dot")',
    catalogId: 'JWST Overmassive SMBH · z = 7.04',
    category: 'jwst-horizon',
    categoryLabel: 'JWST Little Red Dot',
    basinLabel: 'Early Black Hole Frontier (~750 Myr)',
    galLonDeg: 9.0,
    galLatDeg: -81.2,
    distanceMly: 29100,
    distanceLabel: 'z = 7.04 · 13.0 Gyr Lookback',
    redshift: 7.04,
    diameterMly: 10,
    massOrDensityLabel: '~4 × 10⁷ M☉ SMBH (10–30% Host Mass)',
    flowSummary: 'Triply lensed JWST "Little Red Dot" compact early black-hole galaxy',
    colorHex: '#fb7185',
    coreColorHex: '#ffe4e6',
    notes:
      'Signature JWST 2024–2026 discovery: compact dust-reddened "Little Red Dot" hosting an overmassive black hole weighing a huge fraction of its host galaxy’s stellar mass, challenging early SMBH seeding theories.',
    dataSource: 'NASA/ESA/CSA JWST UNCOVER / NIRSpec (2024–2026)',
  },
  {
    id: 'cw-jades-z14',
    name: 'JADES-GS-z14-0 (ALMA Oxygen Dawn)',
    catalogId: 'JADES-GS-z14-0 · z = 14.18 · 290 Myr',
    category: 'jwst-horizon',
    categoryLabel: 'JWST + ALMA Dawn',
    basinLabel: 'Early Metal-Enriched Universe',
    galLonDeg: 223.6,
    galLatDeg: -54.4,
    distanceMly: 33600,
    distanceLabel: 'z = 14.18 · 290 Myr Post-Big Bang',
    redshift: 14.18,
    diameterMly: 14,
    massOrDensityLabel: '~5 × 10⁸ M☉ + Confirmed [O III]',
    flowSummary: 'ALMA 2025 confirmed oxygen just 290 Myr after the Big Bang (~33.6 Gly)',
    colorHex: '#f59e0b',
    coreColorHex: '#fef3c7',
    notes:
      'Breakthrough 2025 ALMA follow-up of JWST’s luminous z = 14.18 galaxy detected doubly ionized oxygen [O III], proving heavy planet-building elements formed 10× faster than predicted.',
    dataSource: 'JWST JADES & ESO/NAOJ/NRAO ALMA (2025)',
  },
];

export const COSMIC_WEB_FLOWS: CosmicWebFlowLink[] = [
  // Laniakea Cosmicflows-4 peculiar-velocity streamlines
  { fromId: 'cw-local-group', toId: 'cw-virgo', kind: 'laniakea-stream', label: 'Local Sheet → Virgo Flow' },
  { fromId: 'cw-virgo', toId: 'cw-centaurus', kind: 'laniakea-stream', label: 'Virgo → Centaurus Stream' },
  { fromId: 'cw-centaurus', toId: 'cw-great-attractor', kind: 'laniakea-stream', label: 'Great Attractor Infall' },
  { fromId: 'cw-local-group', toId: 'cw-fornax', kind: 'laniakea-stream', label: 'Southern Laniakea Arm' },
  { fromId: 'cw-fornax', toId: 'cw-hydra', kind: 'laniakea-stream', label: 'Fornax → Hydra Stream' },
  { fromId: 'cw-hydra', toId: 'cw-great-attractor', kind: 'laniakea-stream', label: 'Hydra → Norma Convergence' },
  { fromId: 'cw-great-attractor', toId: 'cw-shapley', kind: 'laniakea-stream', label: 'Laniakea → Shapley Bulk Flow' },
  { fromId: 'cw-great-attractor', toId: 'cw-vela', kind: 'laniakea-stream', label: 'Zone-of-Avoidance Pull' },
  // Inter-supercluster cosmic web filaments (DESI / Euclid)
  { fromId: 'cw-virgo', toId: 'cw-coma', kind: 'cosmic-filament', label: 'Virgo–Coma Great Wall Filament' },
  { fromId: 'cw-local-group', toId: 'cw-perseus-pisces', kind: 'cosmic-filament', label: 'Perseus–Pisces Watershed Bridge' },
  { fromId: 'cw-fornax', toId: 'cw-abell-3128', kind: 'cosmic-filament', label: 'Euclid Southern Filament' },
  { fromId: 'cw-abell-3128', toId: 'cw-euclid-edf-s', kind: 'cosmic-filament', label: 'Euclid EDF-S Deep Web' },
  { fromId: 'cw-coma', toId: 'cw-shapley', kind: 'cosmic-filament', label: 'Northern Supercluster Web' },
  // Repulsive Local Void push
  { fromId: 'cw-local-void', toId: 'cw-local-group', kind: 'void-repulsion', label: 'Local Void Repulsion (~260 km/s)' },
  // Deep JWST Cosmic Dawn sightlines
  { fromId: 'cw-local-group', toId: 'cw-mom-z14', kind: 'horizon-ray', label: 'JWST z=14.44 Sightline' },
  { fromId: 'cw-local-group', toId: 'cw-jades-z14', kind: 'horizon-ray', label: 'JWST + ALMA z=14.18 Sightline' },
  { fromId: 'cw-local-group', toId: 'cw-abell-2744-lrd', kind: 'horizon-ray', label: 'JWST Little Red Dot Sightline' },
  { fromId: 'cw-local-group', toId: 'cw-lap1b', kind: 'horizon-ray', label: 'JWST Pop III Sightline' },
];

/**
 * Maps physical Cosmic Web distance (50 Mly .. 850 Mly) monotonically onto
 * [COSMIC_WEB_SHELL_MIN_RADIUS .. COSMIC_WEB_SHELL_MAX_RADIUS].
 * Ultra-deep JWST Cosmic Dawn beacons (> 5,000 Mly comoving) map cleanly onto the
 * outer cosmological horizon shell at COSMIC_WEB_HORIZON_RADIUS.
 */
export function mapCosmicWebMlyToSceneRadius(distanceMly: number): number {
  if (distanceMly <= 0) return 0;
  if (distanceMly >= 5000) {
    return COSMIC_WEB_HORIZON_RADIUS;
  }
  const minLog = Math.log10(35);
  const maxLog = Math.log10(850);
  const valLog = Math.log10(Math.max(35, Math.min(850, distanceMly)));
  const norm = Math.min(1, Math.max(0, (valLog - minLog) / (maxLog - minLog)));
  return (
    COSMIC_WEB_SHELL_MIN_RADIUS +
    Math.pow(norm, 0.9) * (COSMIC_WEB_SHELL_MAX_RADIUS - COSMIC_WEB_SHELL_MIN_RADIUS)
  );
}

/**
 * Builds the 3D Laniakea & Cosmic Web scene layout centered on the Local Group.
 */
export function buildCosmicWebSceneNodes(): CosmicWebSceneNode[] {
  return COSMIC_WEB_NODES.map((record) => {
    const isOrigin = record.id === 'cw-local-group' || record.distanceMly <= 0;
    const abs = galacticToCartesianMly(record.galLonDeg, record.galLatDeg, Math.max(1, record.distanceMly));
    const dist = Math.hypot(abs.x, abs.y, abs.z);

    let dirX = 0;
    let dirY = 0;
    let dirZ = 0;
    let sceneRadius = 0;

    if (!isOrigin && dist > 1e-6) {
      dirX = abs.x / dist;
      dirY = abs.y / dist;
      dirZ = abs.z / dist;
      sceneRadius = mapCosmicWebMlyToSceneRadius(record.distanceMly);
    }

    let visualRadius: number;
    if (isOrigin) {
      visualRadius = 15;
    } else if (record.category === 'void') {
      visualRadius = Math.min(46, Math.max(24, 14 + Math.sqrt(record.diameterMly) * 1.55));
    } else if (record.category === 'jwst-horizon') {
      visualRadius = 11.5;
    } else if (record.category === 'supercluster') {
      visualRadius = Math.min(30, Math.max(16, 10 + Math.pow(record.diameterMly, 0.42) * 1.7));
    } else {
      visualRadius = Math.min(20, Math.max(11, 8 + Math.pow(record.diameterMly, 0.4) * 1.6));
    }

    return {
      record,
      dirX,
      dirY,
      dirZ,
      sceneX: dirX * sceneRadius,
      sceneY: dirY * sceneRadius,
      sceneZ: dirZ * sceneRadius,
      sceneRadius,
      visualRadius,
      isOrigin,
    };
  });
}

export function filterCosmicWebNodes(
  nodes: CosmicWebSceneNode[],
  filters: CosmicWebFilters
): CosmicWebSceneNode[] {
  const q = filters.query.trim().toLowerCase();
  return nodes.filter((node) => {
    if (filters.category !== 'all' && !node.isOrigin && node.record.category !== filters.category) {
      return false;
    }
    if (q.length > 0) {
      const r = node.record;
      const hay = [
        r.name,
        r.catalogId,
        r.categoryLabel,
        r.basinLabel,
        r.flowSummary,
        r.dataSource,
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

/**
 * Curated NASA Image Library search query overrides for galaxies whose catalog
 * names or parentheticals return noisy or off-target matches.
 */
export const GALAXY_CURATED_IMAGE_QUERIES: Record<string, string> = {
  'gal-milky-way': 'Milky Way galaxy',
  'gal-lmc': 'Large Magellanic Cloud galaxy',
  'gal-smc': 'Small Magellanic Cloud galaxy',
  'gal-sgr-dsph': 'Sagittarius Dwarf galaxy',
  'gal-sculptor-dsph': 'Sculptor Dwarf galaxy',
  'gal-fornax': 'Fornax Dwarf galaxy',
  'gal-leo1': 'Leo I dwarf galaxy',
  'gal-ngc6822': 'NGC 6822 Barnard galaxy',
  'gal-ic1613': 'IC 1613 galaxy',
  'gal-m32': 'Messier 32 galaxy',
  'gal-andromeda': 'Andromeda galaxy',
  'gal-m110': 'Messier 110 galaxy',
  'gal-triangulum': 'Triangulum galaxy M33',
  'gal-wlm': 'WLM galaxy',
  'gal-ic342': 'IC 342 galaxy',
  'gal-ngc253': 'Sculptor galaxy NGC 253',
  'gal-m81': 'M81 galaxy',
  'gal-m82': 'M82 Cigar galaxy',
  'gal-cena': 'Centaurus A galaxy',
  'gal-m83': 'M83 galaxy',
  'gal-m64': 'Black Eye galaxy M64',
  'gal-m101': 'Pinwheel galaxy M101',
  'gal-m106': 'M106 galaxy',
  'gal-m51': 'Whirlpool galaxy M51',
  'gal-m63': 'Sunflower galaxy M63',
  'gal-ngc6744': 'NGC 6744 galaxy',
  'gal-m104': 'Sombrero galaxy M104',
  'gal-ngc628': 'Phantom galaxy M74 NGC 628',
  'gal-m87': 'M87 galaxy',
  'gal-ngc1365': 'NGC 1365 galaxy',
  'gal-ngc1300': 'NGC 1300 galaxy',
  'gal-ngc1316': 'Fornax A NGC 1316 galaxy',
  'gal-antennae': 'Antennae galaxies',
  'gal-ngc4993': 'NGC 4993',
  'gal-arp220': 'Arp 220 galaxy',
  'gal-stephans-quintet': 'Stephan Quintet galaxy',
  'gal-cartwheel': 'Cartwheel galaxy',
};

/**
 * Resolves the NASA Image Library search query for a catalog galaxy:
 * uses an explicit `curatedImageQuery` on the record, then the curated override map,
 * and otherwise strips parentheticals and appends "galaxy" if not already present.
 */
export function getGalaxyImageSearchQuery(
  galaxy: Pick<NeighborGalaxyRecord, 'id' | 'name' | 'curatedImageQuery'>
): string {
  if (galaxy.curatedImageQuery && galaxy.curatedImageQuery.trim().length > 0) {
    return galaxy.curatedImageQuery.trim();
  }
  const curated = GALAXY_CURATED_IMAGE_QUERIES[galaxy.id];
  if (curated) return curated;
  const cleanName = galaxy.name.replace(/\s*\([^)]*\)/g, '').trim();
  return /galax/i.test(cleanName) ? cleanName : `${cleanName} galaxy`;
}

