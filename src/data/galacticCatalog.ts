/**
 * Scientifically calibrated catalog of the Milky Way Galaxy (Gaia DR3 / BeSSeL VLBI /
 * GRAVITY Collaboration) and neighboring galaxies across the Milky Way Satellite Subgroup,
 * Local Group, Nearby Galaxy Groups, and Virgo Cluster (TRGB / Cepheid / Cosmicflows-4).
 */

export type CosmicScaleMode = 'milky-way' | 'local-group';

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
  category: 'solar-system' | 'galactic-core' | 'globular-cluster' | 'star-forming' | 'spiral-arm';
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
export const GALAXY_DISTANCE_RINGS_MLY = [0.5, 3, 15, 55] as const;
export const MILKY_WAY_DISTANCE_RINGS_KLY = [10, 27, 50, 80] as const;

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
    'Gaia DR3 + BeSSeL VLBI reveal a 27°-tilted central bar, two primary spiral arms (Scutum–Centaurus & Perseus), and a revised virial mass near 1.15 trillion M☉.',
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
        'Only known galactic neighborhood with direct in-situ planetary probes and JWST/HST exoplanet transmission spectroscopy. Jump into any of the 5 simulated star systems below to inspect worlds and atmospheres.',
      explorableSystemIds: ['solar', 'trappist1', 'kepler186', 'cancri55', 'hd189733'],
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
];

/**
 * Curated 24-galaxy catalog centered on the Milky Way spanning MW Satellites,
 * the full Local Group (M31, M33, NGC 6822, WLM), Nearby Galaxy Groups (M81/M82,
 * Sculptor, Centaurus A, M101, M51, M104), out to the Virgo Cluster core (M87).
 * Coordinates use J2000 Galactic (l, b) and latest TRGB / Cepheid / Cosmicflows-4 distances.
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
      'Our barred spiral home galaxy; hosts the Solar System 27.0 kly from Sgr A* in the Orion–Cygnus Spur.',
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
      explorableSystemIds: ['solar', 'trappist1', 'kepler186', 'cancri55', 'hd189733'],
    },
  },
  // --- Milky Way Satellite Subgroup ---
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
      'Most massive Milky Way satellite (first infall per Gaia DR3); its massive dark-matter halo reflexively tugs the Milky Way center and hosts the Tarantula Nebula.',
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
      'Low-metallicity dwarf galaxy tidally linked to the LMC via the HI Magellanic Bridge; Gaia/APOGEE show two overlapping stellar substructures.',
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
      'Largest Local Group galaxy, approaching at −301 km/s heliocentric (~−110 km/s galactocentric). Gaia/HST & Sawala et al. (2025) refine a ~50% MW–M31 merger chance within 10 Gyr.',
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
      'Third-largest Local Group member; Gaia DR2/DR3 proper motions indicate M33 is likely on its first infall toward Andromeda and hosts the giant H II nebula NGC 604.',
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
];

export const GALAXY_GROUP_LINKS: GalaxyGroupLink[] = [
  { fromId: 'gal-milky-way', toId: 'gal-sgr-dsph', kind: 'satellite', label: 'Sagittarius Tidal Stream' },
  { fromId: 'gal-milky-way', toId: 'gal-lmc', kind: 'satellite', label: 'Magellanic Infall' },
  { fromId: 'gal-lmc', toId: 'gal-smc', kind: 'satellite', label: 'Magellanic Bridge' },
  { fromId: 'gal-milky-way', toId: 'gal-fornax', kind: 'satellite', label: 'Outer MW Halo' },
  { fromId: 'gal-milky-way', toId: 'gal-andromeda', kind: 'merger-path', label: 'MW–M31 Gravitational Bridge' },
  { fromId: 'gal-andromeda', toId: 'gal-triangulum', kind: 'group-bridge', label: 'M31–M33 Subgroup' },
  { fromId: 'gal-andromeda', toId: 'gal-m32', kind: 'satellite', label: 'M31 Satellite' },
  { fromId: 'gal-andromeda', toId: 'gal-m110', kind: 'satellite', label: 'M31 Satellite' },
  { fromId: 'gal-m81', toId: 'gal-m82', kind: 'group-bridge', label: 'M81–M82 HI Tidal Bridge' },
  { fromId: 'gal-milky-way', toId: 'gal-m87', kind: 'supercluster', label: 'Local Sheet → Virgo Core' },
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
 * Maps physical extragalactic distance (0.06 Mly .. 55 Mly) monotonically onto the
 * 3D navigable Local Group & Extragalactic shell [GALAXY_SHELL_MIN_RADIUS .. GALAXY_SHELL_MAX_RADIUS]
 * using a logarithmic distance compression so MW satellites, M31/M33, Nearby Groups, and M87
 * remain simultaneously legible in 3D space without colliding with the central Milky Way disk.
 */
export function mapDistanceMlyToSceneRadius(distanceMly: number): number {
  if (distanceMly <= 0) return 0;
  const minLog = Math.log10(0.04 + 0.05);
  const maxLog = Math.log10(60 + 0.05);
  const valLog = Math.log10(distanceMly + 0.05);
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
