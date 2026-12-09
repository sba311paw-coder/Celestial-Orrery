import { getStarColorFromTemperature } from './systems';

export type SpectralClassKey = 'O' | 'B' | 'A' | 'F' | 'G' | 'K' | 'M';
export type StarClusterShellFilter = 'all' | 'nearby-25' | 'sector-60' | 'simulated' | 'exoplanets';
export type StarClusterSpectralFilter = 'all' | 'OBA' | 'FG' | 'K' | 'M';

export interface CatalogStarRecord {
  id: string;
  name: string;
  catalogId: string;
  constellation: string;
  raHours: number; // J2000 Right Ascension (0..24 decimal hours)
  decDeg: number; // J2000 Declination (-90..+90 degrees)
  distanceLy: number; // Distance from Sol in light-years
  spectralType: string;
  spectralClass: SpectralClassKey;
  tempK: number;
  luminositySolar: number;
  apparentMag: number;
  absMag: number;
  knownExoplanets: number;
  hasHabitableCandidate?: boolean;
  linkedSystemId?: string;
  notes: string;
}

export interface StarClusterNode {
  star: CatalogStarRecord;
  /** True 3D heliocentric ecliptic coordinates in light-years */
  absLyX: number;
  absLyY: number;
  absLyZ: number;
  /** Relative 3D ecliptic coordinates from the currently active star system (in light-years) */
  relLyX: number;
  relLyY: number;
  relLyZ: number;
  /** True 3D Euclidean interstellar distance from the active system */
  distanceFromOriginLy: number;
  distanceFromOriginPc: number;
  /** Unit bearing vector from active origin in Three.js ecliptic coordinates */
  dirX: number;
  dirY: number;
  dirZ: number;
  /** Ecliptic bearing azimuth [0..360) and elevation [-90..+90] degrees */
  azimuthDeg: number;
  elevationDeg: number;
  /** Mapped 3D coordinates on the navigational background volume (scene units) */
  sceneX: number;
  sceneY: number;
  sceneZ: number;
  sceneRadius: number;
  /** Physically consistent Planckian hex color */
  colorHex: string;
  /** True if this record represents the currently active orrery star */
  isCurrentOrigin: boolean;
}

export interface StarClusterLink {
  fromId: string;
  toId: string;
  separationLy: number;
}

export interface StarClusterFilters {
  shell: StarClusterShellFilter;
  spectral: StarClusterSpectralFilter;
  query: string;
}

export const DEFAULT_STAR_CLUSTER_FILTERS: StarClusterFilters = {
  shell: 'all',
  spectral: 'all',
  query: '',
};

export interface StarClusterLayerOptions {
  showNetworkLines: boolean;
  showDropStems: boolean;
  showDistanceRings: boolean;
}

export const DEFAULT_STAR_CLUSTER_OPTIONS: StarClusterLayerOptions = {
  showNetworkLines: true,
  showDropStems: true,
  showDistanceRings: true,
};

export const LY_PER_PARSEC = 3.26156;
export const CLUSTER_SHELL_MIN_RADIUS = 152;
export const CLUSTER_SHELL_MAX_RADIUS = 316;
export const CLUSTER_DISTANCE_RINGS_LY = [10, 25, 50, 100] as const;

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
// J2000 mean obliquity of the ecliptic (23.4392911 degrees)
const OBLIQUITY_RAD = 23.4392911 * DEG_TO_RAD;
const COS_OBL = Math.cos(OBLIQUITY_RAD);
const SIN_OBL = Math.sin(OBLIQUITY_RAD);

/**
 * Curated Gaia DR3 / Hipparcos / Gliese catalog of neighboring stars and
 * landmark nearby systems, including all five simulatable star systems.
 */
export const STAR_CLUSTER_CATALOG: CatalogStarRecord[] = [
  {
    id: 'cat-sol',
    name: 'Sol (Sun)',
    catalogId: 'GSC Sol · G2V',
    constellation: 'Origin',
    raHours: 0,
    decDeg: 0,
    distanceLy: 0,
    spectralType: 'G2V',
    spectralClass: 'G',
    tempK: 5772,
    luminositySolar: 1.0,
    apparentMag: -26.74,
    absMag: 4.83,
    knownExoplanets: 8,
    hasHabitableCandidate: true,
    linkedSystemId: 'solar',
    notes: 'Home G-type main-sequence star anchoring the Local Interstellar Cloud.',
  },
  {
    id: 'cat-proxima',
    name: 'Proxima Centauri',
    catalogId: 'HIP 70890 · GJ 551',
    constellation: 'Centaurus',
    raHours: 14.4953,
    decDeg: -62.6795,
    distanceLy: 4.2465,
    spectralType: 'M5.5Ve',
    spectralClass: 'M',
    tempK: 3042,
    luminositySolar: 0.00155,
    apparentMag: 11.13,
    absMag: 15.6,
    knownExoplanets: 2,
    hasHabitableCandidate: true,
    notes: 'Closest known star to Sol; hosts temperate terrestrial candidate Proxima b.',
  },
  {
    id: 'cat-alpha-cen',
    name: 'Alpha Centauri AB',
    catalogId: 'HIP 71683 · GJ 559',
    constellation: 'Centaurus',
    raHours: 14.6601,
    decDeg: -60.834,
    distanceLy: 4.344,
    spectralType: 'G2V + K1V',
    spectralClass: 'G',
    tempK: 5790,
    luminositySolar: 1.52,
    apparentMag: -0.27,
    absMag: 4.38,
    knownExoplanets: 0,
    hasHabitableCandidate: true,
    notes:
      'Nearest Sun-like binary pair; JWST MIRI (2025–2026) directly imaged strong evidence for a Saturn-class giant candidate in Alpha Centauri A’s habitable zone.',
  },
  {
    id: 'cat-barnard',
    name: "Barnard's Star",
    catalogId: 'HIP 87937 · GJ 699',
    constellation: 'Ophiuchus',
    raHours: 17.9635,
    decDeg: 4.6934,
    distanceLy: 5.963,
    spectralType: 'M4Ve',
    spectralClass: 'M',
    tempK: 3134,
    luminositySolar: 0.0035,
    apparentMag: 9.51,
    absMag: 13.22,
    knownExoplanets: 4,
    linkedSystemId: 'barnard',
    notes:
      'Fastest proper-motion star in Earth skies; MAROON-X & ESPRESSO confirmed four tight sub-Earth rocky planets (d, b, c, e) with magnesium-rich mantles.',
  },
  {
    id: 'cat-wolf-359',
    name: 'Wolf 359',
    catalogId: 'GJ 406 · CN Leo',
    constellation: 'Leo',
    raHours: 10.9413,
    decDeg: 7.0147,
    distanceLy: 7.856,
    spectralType: 'M6.5Ve',
    spectralClass: 'M',
    tempK: 2800,
    luminositySolar: 0.00106,
    apparentMag: 13.54,
    absMag: 16.65,
    knownExoplanets: 0,
    notes: 'Ultra-cool flare dwarf in Leo and one of the faintest solar neighbors.',
  },
  {
    id: 'cat-lalande-21185',
    name: 'Lalande 21185',
    catalogId: 'HIP 54035 · GJ 411',
    constellation: 'Ursa Major',
    raHours: 11.0557,
    decDeg: 35.9699,
    distanceLy: 8.304,
    spectralType: 'M2V',
    spectralClass: 'M',
    tempK: 3547,
    luminositySolar: 0.0195,
    apparentMag: 7.52,
    absMag: 10.48,
    knownExoplanets: 2,
    notes: 'Brightest red dwarf in the northern celestial hemisphere with two confirmed planets.',
  },
  {
    id: 'cat-sirius',
    name: 'Sirius A',
    catalogId: 'HIP 32349 · α CMa',
    constellation: 'Canis Major',
    raHours: 6.7525,
    decDeg: -16.7161,
    distanceLy: 8.6,
    spectralType: 'A1V',
    spectralClass: 'A',
    tempK: 9940,
    luminositySolar: 25.4,
    apparentMag: -1.46,
    absMag: 1.43,
    knownExoplanets: 0,
    notes: 'Brightest star in Earth night sky, orbited by white dwarf companion Sirius B.',
  },
  {
    id: 'cat-luyten-726',
    name: 'Luyten 726-8',
    catalogId: 'GJ 65 · UV Ceti',
    constellation: 'Cetus',
    raHours: 1.6504,
    decDeg: -17.9504,
    distanceLy: 8.728,
    spectralType: 'M5.5Ve',
    spectralClass: 'M',
    tempK: 2720,
    luminositySolar: 0.0012,
    apparentMag: 12.54,
    absMag: 15.4,
    knownExoplanets: 0,
    notes: 'Prototype binary flare-star system capable of sudden five-magnitude eruptions.',
  },
  {
    id: 'cat-ross-154',
    name: 'Ross 154',
    catalogId: 'HIP 92403 · GJ 729',
    constellation: 'Sagittarius',
    raHours: 18.8303,
    decDeg: -23.8362,
    distanceLy: 9.706,
    spectralType: 'M3.5Ve',
    spectralClass: 'M',
    tempK: 3240,
    luminositySolar: 0.0038,
    apparentMag: 10.49,
    absMag: 13.14,
    knownExoplanets: 0,
    notes: 'Active flare red dwarf positioned toward the Galactic Center direction.',
  },
  {
    id: 'cat-eps-eridani',
    name: 'Epsilon Eridani',
    catalogId: 'HIP 16537 · ε Eri',
    constellation: 'Eridanus',
    raHours: 3.5489,
    decDeg: -9.4583,
    distanceLy: 10.475,
    spectralType: 'K2V',
    spectralClass: 'K',
    tempK: 5084,
    luminositySolar: 0.34,
    apparentMag: 3.73,
    absMag: 6.19,
    knownExoplanets: 1,
    notes: 'Young orange dwarf hosting debris belts and Jupiter-class planet AEgir.',
  },
  {
    id: 'cat-lacaille-9352',
    name: 'Lacaille 9352',
    catalogId: 'HIP 114046 · GJ 887',
    constellation: 'Piscis Austrinus',
    raHours: 23.0978,
    decDeg: -35.8531,
    distanceLy: 10.724,
    spectralType: 'M0.5V',
    spectralClass: 'M',
    tempK: 3688,
    luminositySolar: 0.031,
    apparentMag: 7.34,
    absMag: 9.76,
    knownExoplanets: 2,
    notes: 'Unusually quiet red dwarf hosting two super-Earths near the habitable zone inner edge.',
  },
  {
    id: 'cat-ross-128',
    name: 'Ross 128',
    catalogId: 'HIP 57548 · GJ 447',
    constellation: 'Virgo',
    raHours: 11.7956,
    decDeg: 0.8046,
    distanceLy: 11.007,
    spectralType: 'M4V',
    spectralClass: 'M',
    tempK: 3192,
    luminositySolar: 0.0036,
    apparentMag: 11.15,
    absMag: 13.51,
    knownExoplanets: 1,
    hasHabitableCandidate: true,
    notes: 'Quiet nearby red dwarf orbited by temperate Earth-mass world Ross 128 b.',
  },
  {
    id: 'cat-procyon',
    name: 'Procyon A',
    catalogId: 'HIP 37279 · α CMi',
    constellation: 'Canis Minor',
    raHours: 7.655,
    decDeg: 5.225,
    distanceLy: 11.46,
    spectralType: 'F5IV-V',
    spectralClass: 'F',
    tempK: 6530,
    luminositySolar: 6.93,
    apparentMag: 0.34,
    absMag: 2.66,
    knownExoplanets: 0,
    notes: 'Bright yellow-white subgiant anchoring the Winter Triangle asterism.',
  },
  {
    id: 'cat-61-cygni',
    name: '61 Cygni A',
    catalogId: 'HIP 104214 · GJ 820A',
    constellation: 'Cygnus',
    raHours: 21.1153,
    decDeg: 38.7494,
    distanceLy: 11.404,
    spectralType: 'K5V',
    spectralClass: 'K',
    tempK: 4526,
    luminositySolar: 0.153,
    apparentMag: 5.21,
    absMag: 7.49,
    knownExoplanets: 0,
    notes: 'First star besides the Sun to have its distance measured via stellar parallax (1838).',
  },
  {
    id: 'cat-eps-indi',
    name: 'Epsilon Indi A',
    catalogId: 'HIP 108870 · ε Ind',
    constellation: 'Indus',
    raHours: 22.056,
    decDeg: -56.786,
    distanceLy: 11.867,
    spectralType: 'K5V',
    spectralClass: 'K',
    tempK: 4649,
    luminositySolar: 0.22,
    apparentMag: 4.69,
    absMag: 6.89,
    knownExoplanets: 1,
    notes: 'Orange dwarf accompanied by a cool super-Jupiter and a pair of brown dwarfs.',
  },
  {
    id: 'cat-tau-ceti',
    name: 'Tau Ceti',
    catalogId: 'HIP 8102 · τ Cet',
    constellation: 'Cetus',
    raHours: 1.7345,
    decDeg: -15.9375,
    distanceLy: 11.912,
    spectralType: 'G8V',
    spectralClass: 'G',
    tempK: 5344,
    luminositySolar: 0.52,
    apparentMag: 3.5,
    absMag: 5.69,
    knownExoplanets: 4,
    hasHabitableCandidate: true,
    notes: 'Nearest single Sun-like star; surrounded by a dense debris disk and candidate super-Earths.',
  },
  {
    id: 'cat-luyten-star',
    name: "Luyten's Star",
    catalogId: 'HIP 36208 · GJ 273',
    constellation: 'Canis Minor',
    raHours: 7.4567,
    decDeg: 5.2258,
    distanceLy: 12.348,
    spectralType: 'M3.5V',
    spectralClass: 'M',
    tempK: 3382,
    luminositySolar: 0.0088,
    apparentMag: 9.87,
    absMag: 11.98,
    knownExoplanets: 2,
    hasHabitableCandidate: true,
    notes: 'Hosts GJ 273 b, a super-Earth orbiting near the inner edge of the habitable zone.',
  },
  {
    id: 'cat-teegarden',
    name: "Teegarden's Star",
    catalogId: 'GAT 1370 · SO 0253',
    constellation: 'Aries',
    raHours: 2.8836,
    decDeg: 16.8813,
    distanceLy: 12.497,
    spectralType: 'M7V',
    spectralClass: 'M',
    tempK: 2904,
    luminositySolar: 0.00073,
    apparentMag: 15.14,
    absMag: 17.22,
    knownExoplanets: 3,
    hasHabitableCandidate: true,
    notes: 'Ultra-cool dwarf with two high-ESI Earth-sized worlds inside its habitable zone.',
  },
  {
    id: 'cat-kapteyn',
    name: "Kapteyn's Star",
    catalogId: 'HIP 24186 · GJ 191',
    constellation: 'Pictor',
    raHours: 5.1946,
    decDeg: -45.0184,
    distanceLy: 12.831,
    spectralType: 'M1VI',
    spectralClass: 'M',
    tempK: 3570,
    luminositySolar: 0.012,
    apparentMag: 8.85,
    absMag: 10.87,
    knownExoplanets: 0,
    notes: 'Retrograde halo subdwarf likely stripped from the Omega Centauri dwarf galaxy.',
  },
  {
    id: 'cat-groombridge-34',
    name: 'Groombridge 34',
    catalogId: 'HIP 1475 · GJ 15A',
    constellation: 'Andromeda',
    raHours: 0.3064,
    decDeg: 44.0229,
    distanceLy: 11.619,
    spectralType: 'M1.5V',
    spectralClass: 'M',
    tempK: 3607,
    luminositySolar: 0.022,
    apparentMag: 8.08,
    absMag: 10.33,
    knownExoplanets: 2,
    notes: 'Binary red dwarf in Andromeda hosting a short-period super-Earth and cold Saturn-mass planet.',
  },
  {
    id: 'cat-wolf-1061',
    name: 'Wolf 1061',
    catalogId: 'HIP 80824 · GJ 628',
    constellation: 'Ophiuchus',
    raHours: 16.505,
    decDeg: -12.6626,
    distanceLy: 14.05,
    spectralType: 'M3V',
    spectralClass: 'M',
    tempK: 3342,
    luminositySolar: 0.0102,
    apparentMag: 10.07,
    absMag: 11.9,
    knownExoplanets: 3,
    hasHabitableCandidate: true,
    notes: 'Red dwarf with three rocky super-Earths, including habitable-zone world Wolf 1061c.',
  },
  {
    id: 'cat-altair',
    name: 'Altair',
    catalogId: 'HIP 97649 · α Aql',
    constellation: 'Aquila',
    raHours: 19.8464,
    decDeg: 8.8683,
    distanceLy: 16.73,
    spectralType: 'A7V',
    spectralClass: 'A',
    tempK: 7550,
    luminositySolar: 10.6,
    apparentMag: 0.76,
    absMag: 2.21,
    knownExoplanets: 0,
    notes: 'Rapidly spinning A-type star flattened ~20% at its poles with an 8.9-hour rotation.',
  },
  {
    id: 'cat-sigma-dra',
    name: 'Sigma Draconis',
    catalogId: 'HIP 96100 · σ Dra',
    constellation: 'Draco',
    raHours: 19.5393,
    decDeg: 69.6612,
    distanceLy: 18.79,
    spectralType: 'K0V',
    spectralClass: 'K',
    tempK: 5299,
    luminositySolar: 0.43,
    apparentMag: 4.67,
    absMag: 5.87,
    knownExoplanets: 0,
    notes: 'Nearby stable K0V star situated close to the North Ecliptic Pole.',
  },
  {
    id: 'cat-eta-cas',
    name: 'Eta Cassiopeiae',
    catalogId: 'HIP 3821 · η Cas',
    constellation: 'Cassiopeia',
    raHours: 0.8183,
    decDeg: 57.8152,
    distanceLy: 19.33,
    spectralType: 'G0V',
    spectralClass: 'G',
    tempK: 5973,
    luminositySolar: 1.23,
    apparentMag: 3.44,
    absMag: 4.59,
    knownExoplanets: 0,
    notes: 'Close solar-analog binary visible to the naked eye in northern Cassiopeia.',
  },
  {
    id: 'cat-82-eridani',
    name: '82 Eridani',
    catalogId: 'HIP 15510 · HD 20794',
    constellation: 'Eridanus',
    raHours: 3.3316,
    decDeg: -43.0698,
    distanceLy: 19.7,
    spectralType: 'G8V',
    spectralClass: 'G',
    tempK: 5401,
    luminositySolar: 0.65,
    apparentMag: 4.26,
    absMag: 5.35,
    knownExoplanets: 3,
    notes: 'High-velocity G-type star hosting at least three tightly packed low-mass super-Earths.',
  },
  {
    id: 'cat-delta-pav',
    name: 'Delta Pavonis',
    catalogId: 'HIP 99240 · δ Pav',
    constellation: 'Pavo',
    raHours: 20.1455,
    decDeg: -66.1821,
    distanceLy: 19.89,
    spectralType: 'G8IV',
    spectralClass: 'G',
    tempK: 5604,
    luminositySolar: 1.22,
    apparentMag: 3.55,
    absMag: 4.62,
    knownExoplanets: 0,
    notes: 'Metal-rich evolved Sun-like subgiant and prime SETI/direct-imaging benchmark.',
  },
  {
    id: 'cat-gliese-581',
    name: 'Gliese 581',
    catalogId: 'HIP 74995 · GJ 581',
    constellation: 'Libra',
    raHours: 15.324,
    decDeg: -7.7223,
    distanceLy: 20.55,
    spectralType: 'M3V',
    spectralClass: 'M',
    tempK: 3480,
    luminositySolar: 0.013,
    apparentMag: 10.56,
    absMag: 11.56,
    knownExoplanets: 3,
    notes: 'Historic exoplanet red dwarf hosting a compact multi-planet Neptune/super-Earth architecture.',
  },
  {
    id: 'cat-gliese-667c',
    name: 'Gliese 667 C',
    catalogId: 'GJ 667 C · HR 6426C',
    constellation: 'Scorpius',
    raHours: 17.3161,
    decDeg: -34.9898,
    distanceLy: 23.62,
    spectralType: 'M1.5V',
    spectralClass: 'M',
    tempK: 3350,
    luminositySolar: 0.0137,
    apparentMag: 10.22,
    absMag: 10.92,
    knownExoplanets: 2,
    hasHabitableCandidate: true,
    notes: 'Red dwarf in a triple system orbited by temperate super-Earth Gliese 667 Cc.',
  },
  {
    id: 'cat-vega',
    name: 'Vega',
    catalogId: 'HIP 91262 · α Lyr',
    constellation: 'Lyra',
    raHours: 18.6156,
    decDeg: 38.7837,
    distanceLy: 25.04,
    spectralType: 'A0Va',
    spectralClass: 'A',
    tempK: 9602,
    luminositySolar: 40.12,
    apparentMag: 0.03,
    absMag: 0.58,
    knownExoplanets: 0,
    notes: 'Photometric zero-magnitude benchmark star near the Solar Apex of galactic motion.',
  },
  {
    id: 'cat-fomalhaut',
    name: 'Fomalhaut',
    catalogId: 'HIP 113368 · α PsA',
    constellation: 'Piscis Austrinus',
    raHours: 22.9608,
    decDeg: -29.6222,
    distanceLy: 25.13,
    spectralType: 'A3V',
    spectralClass: 'A',
    tempK: 8590,
    luminositySolar: 16.6,
    apparentMag: 1.16,
    absMag: 1.72,
    knownExoplanets: 0,
    notes: 'Young A-type star framed by a sharp, directly imaged icy debris ring.',
  },
  {
    id: 'cat-beta-hydri',
    name: 'Beta Hydri',
    catalogId: 'HIP 2021 · β Hyi',
    constellation: 'Hydrus',
    raHours: 0.4292,
    decDeg: -77.2542,
    distanceLy: 24.33,
    spectralType: 'G2IV',
    spectralClass: 'G',
    tempK: 5872,
    luminositySolar: 3.49,
    apparentMag: 2.8,
    absMag: 3.43,
    knownExoplanets: 0,
    notes: 'Nearest evolved solar-mass subgiant offering a preview of the Sun 2 billion years ahead.',
  },
  {
    id: 'cat-pollux',
    name: 'Pollux',
    catalogId: 'HIP 37826 · β Gem',
    constellation: 'Gemini',
    raHours: 7.7553,
    decDeg: 28.0262,
    distanceLy: 33.78,
    spectralType: 'K0III',
    spectralClass: 'K',
    tempK: 4666,
    luminositySolar: 32.7,
    apparentMag: 1.14,
    absMag: 1.08,
    knownExoplanets: 1,
    notes: 'Closest giant star to Sol, orbited by 2.3 Jupiter-mass planet Thestias.',
  },
  {
    id: 'cat-denebola',
    name: 'Denebola',
    catalogId: 'HIP 57632 · β Leo',
    constellation: 'Leo',
    raHours: 11.8177,
    decDeg: 14.5721,
    distanceLy: 35.88,
    spectralType: 'A3Va',
    spectralClass: 'A',
    tempK: 8500,
    luminositySolar: 15.0,
    apparentMag: 2.14,
    absMag: 1.93,
    knownExoplanets: 0,
    notes: 'Dust-ringed A-type star marking the tail of Leo and a member of the IC 2391 supercluster.',
  },
  {
    id: 'cat-arcturus',
    name: 'Arcturus',
    catalogId: 'HIP 69673 · α Boo',
    constellation: 'Boötes',
    raHours: 14.261,
    decDeg: 19.1824,
    distanceLy: 36.7,
    spectralType: 'K1.5III',
    spectralClass: 'K',
    tempK: 4286,
    luminositySolar: 170,
    apparentMag: -0.05,
    absMag: -0.31,
    knownExoplanets: 0,
    notes: 'Brightest northern-hemisphere star; thick-disk red giant plunging through the galactic plane.',
  },
  {
    id: 'cat-zeta-ret',
    name: 'Zeta Reticuli',
    catalogId: 'HIP 15371 · ζ² Ret',
    constellation: 'Reticulum',
    raHours: 3.3036,
    decDeg: -62.5064,
    distanceLy: 39.27,
    spectralType: 'G1V + G2V',
    spectralClass: 'G',
    tempK: 5859,
    luminositySolar: 0.99,
    apparentMag: 5.22,
    absMag: 4.83,
    knownExoplanets: 0,
    notes: 'Wide binary pair of twin solar-analog stars with a cold outer Kuiper-like debris belt.',
  },
  {
    id: 'cat-trappist1',
    name: 'TRAPPIST-1',
    catalogId: '2MASS J23062928-0502285',
    constellation: 'Aquarius',
    raHours: 23.1081,
    decDeg: -5.0413,
    distanceLy: 40.66,
    spectralType: 'M8V',
    spectralClass: 'M',
    tempK: 2566,
    luminositySolar: 0.000553,
    apparentMag: 18.8,
    absMag: 18.4,
    knownExoplanets: 7,
    hasHabitableCandidate: true,
    linkedSystemId: 'trappist1',
    notes: 'Ultra-cool dwarf with seven resonant Earth-sized worlds, three in the habitable zone.',
  },
  {
    id: 'cat-cancri55',
    name: '55 Cancri (Copernicus)',
    catalogId: 'HIP 43587 · ρ¹ Cnc',
    constellation: 'Cancer',
    raHours: 8.8766,
    decDeg: 28.3308,
    distanceLy: 41.06,
    spectralType: 'G8V / K0IV-V',
    spectralClass: 'K',
    tempK: 5196,
    luminositySolar: 0.582,
    apparentMag: 5.95,
    absMag: 5.47,
    knownExoplanets: 5,
    hasHabitableCandidate: true,
    linkedSystemId: 'cancri55',
    notes: 'Metal-rich dwarf hosting lava super-Earth Janssen and habitable-zone giant Harriot.',
  },
  {
    id: 'cat-hd40307',
    name: 'HD 40307',
    catalogId: 'HIP 27887 · GJ 2046',
    constellation: 'Pictor',
    raHours: 5.9012,
    decDeg: -60.0235,
    distanceLy: 42.2,
    spectralType: 'K2.5V',
    spectralClass: 'K',
    tempK: 4977,
    luminositySolar: 0.23,
    apparentMag: 7.17,
    absMag: 6.63,
    knownExoplanets: 4,
    hasHabitableCandidate: true,
    notes: 'Compact orange-dwarf system with multiple super-Earths extending toward its habitable zone.',
  },
  {
    id: 'cat-capella',
    name: 'Capella',
    catalogId: 'HIP 24608 · α Aur',
    constellation: 'Auriga',
    raHours: 5.2782,
    decDeg: 45.998,
    distanceLy: 42.92,
    spectralType: 'G8III + G0III',
    spectralClass: 'G',
    tempK: 4970,
    luminositySolar: 156,
    apparentMag: 0.08,
    absMag: -0.51,
    knownExoplanets: 0,
    notes: 'Quadruple system dominated by two luminous yellow giant stars in a 104-day orbit.',
  },
  {
    id: 'cat-gamma-cep',
    name: 'Gamma Cephei (Errai)',
    catalogId: 'HIP 116727 · γ Cep',
    constellation: 'Cepheus',
    raHours: 23.6559,
    decDeg: 77.6323,
    distanceLy: 44.98,
    spectralType: 'K1IV',
    spectralClass: 'K',
    tempK: 4792,
    luminositySolar: 11.4,
    apparentMag: 3.21,
    absMag: 2.51,
    knownExoplanets: 1,
    notes: 'Orange subgiant that will replace Polaris as Earth northern pole star around 4000 CE.',
  },
  {
    id: 'cat-18-scorpii',
    name: '18 Scorpii',
    catalogId: 'HIP 79672 · HR 6060',
    constellation: 'Scorpius',
    raHours: 16.2604,
    decDeg: -8.3682,
    distanceLy: 46.13,
    spectralType: 'G2Va',
    spectralClass: 'G',
    tempK: 5817,
    luminositySolar: 1.06,
    apparentMag: 5.5,
    absMag: 4.76,
    knownExoplanets: 0,
    notes: 'Closest true solar twin in mass, radius, metallicity, magnetic cycle, and surface temperature.',
  },
  {
    id: 'cat-51-pegasi',
    name: '51 Pegasi (Helvetios)',
    catalogId: 'HIP 113357 · 51 Peg',
    constellation: 'Pegasus',
    raHours: 22.9577,
    decDeg: 20.7688,
    distanceLy: 50.61,
    spectralType: 'G2IV',
    spectralClass: 'G',
    tempK: 5793,
    luminositySolar: 1.36,
    apparentMag: 5.46,
    absMag: 4.51,
    knownExoplanets: 1,
    notes: 'Host of 51 Pegasi b (Dimidium), the first exoplanet discovered around a Sun-like star (1995).',
  },
  {
    id: 'cat-castor',
    name: 'Castor',
    catalogId: 'HIP 36850 · α Gem',
    constellation: 'Gemini',
    raHours: 7.5767,
    decDeg: 31.8883,
    distanceLy: 51.0,
    spectralType: 'A1V + A2Vm',
    spectralClass: 'A',
    tempK: 10286,
    luminositySolar: 52.4,
    apparentMag: 1.58,
    absMag: 0.59,
    knownExoplanets: 0,
    notes: 'Sextuple star system composed of three spectroscopic binaries orbiting a common barycenter.',
  },
  {
    id: 'cat-beta-pic',
    name: 'Beta Pictoris',
    catalogId: 'HIP 27321 · β Pic',
    constellation: 'Pictor',
    raHours: 5.7882,
    decDeg: -51.0665,
    distanceLy: 63.4,
    spectralType: 'A6V',
    spectralClass: 'A',
    tempK: 8052,
    luminositySolar: 8.7,
    apparentMag: 3.86,
    absMag: 2.42,
    knownExoplanets: 2,
    notes: '23-Myr-old debris-disk benchmark system with two directly imaged giant planets.',
  },
  {
    id: 'cat-hd189733',
    name: 'HD 189733',
    catalogId: 'HIP 98505 · V452 Vul',
    constellation: 'Vulpecula',
    raHours: 20.0121,
    decDeg: 22.7109,
    distanceLy: 64.5,
    spectralType: 'K1.5V',
    spectralClass: 'K',
    tempK: 5052,
    luminositySolar: 0.34,
    apparentMag: 7.67,
    absMag: 6.26,
    knownExoplanets: 1,
    linkedSystemId: 'hd189733',
    notes: 'Active orange dwarf orbited by deep-cobalt hot Jupiter HD 189733 b.',
  },
  {
    id: 'cat-aldebaran',
    name: 'Aldebaran',
    catalogId: 'HIP 21421 · α Tau',
    constellation: 'Taurus',
    raHours: 4.5987,
    decDeg: 16.5093,
    distanceLy: 65.3,
    spectralType: 'K5III',
    spectralClass: 'K',
    tempK: 3910,
    luminositySolar: 439,
    apparentMag: 0.86,
    absMag: -0.64,
    knownExoplanets: 0,
    notes: 'Foreground red giant positioned along the line of sight to the Hyades open cluster.',
  },
  {
    id: 'cat-regulus',
    name: 'Regulus',
    catalogId: 'HIP 49669 · α Leo',
    constellation: 'Leo',
    raHours: 10.1395,
    decDeg: 11.9672,
    distanceLy: 79.3,
    spectralType: 'B8IVn',
    spectralClass: 'B',
    tempK: 12460,
    luminositySolar: 316,
    apparentMag: 1.35,
    absMag: -0.57,
    knownExoplanets: 0,
    notes: 'Blue-white quadruple star sitting within half a degree of the Solar System ecliptic.',
  },
  {
    id: 'cat-hyades',
    name: 'Theta² Tauri (Hyades)',
    catalogId: 'HIP 20894 · Hyades Core',
    constellation: 'Taurus',
    raHours: 4.4777,
    decDeg: 15.8709,
    distanceLy: 153.0,
    spectralType: 'A7III',
    spectralClass: 'A',
    tempK: 8200,
    luminositySolar: 69,
    apparentMag: 3.4,
    absMag: 0.05,
    knownExoplanets: 0,
    notes: 'Brightest anchor of the Hyades—the nearest open star cluster to the Solar System.',
  },
  {
    id: 'cat-spica',
    name: 'Spica',
    catalogId: 'HIP 65474 · α Vir',
    constellation: 'Virgo',
    raHours: 13.4199,
    decDeg: -11.1613,
    distanceLy: 250.0,
    spectralType: 'B1III-IV',
    spectralClass: 'B',
    tempK: 25300,
    luminositySolar: 20500,
    apparentMag: 0.97,
    absMag: -3.55,
    knownExoplanets: 0,
    notes: 'Luminous blue-white close binary giant pair tidally distorted into ellipsoids.',
  },
  {
    id: 'cat-pleiades',
    name: 'Alcyone (Pleiades M45)',
    catalogId: 'HIP 17702 · η Tau',
    constellation: 'Taurus',
    raHours: 3.7914,
    decDeg: 24.1051,
    distanceLy: 444.0,
    spectralType: 'B7IIIe',
    spectralClass: 'B',
    tempK: 12300,
    luminositySolar: 2400,
    apparentMag: 2.87,
    absMag: -2.8,
    knownExoplanets: 0,
    notes: 'Brightest blue giant of the Pleiades (M45) reflection-nebula open star cluster.',
  },
  {
    id: 'cat-kepler186',
    name: 'Kepler-186',
    catalogId: 'KIC 8120608 · Cygnus Field',
    constellation: 'Cygnus',
    raHours: 19.9102,
    decDeg: 43.9551,
    distanceLy: 582.0,
    spectralType: 'M1V',
    spectralClass: 'M',
    tempK: 3755,
    luminositySolar: 0.055,
    apparentMag: 14.62,
    absMag: 8.36,
    knownExoplanets: 5,
    hasHabitableCandidate: true,
    linkedSystemId: 'kepler186',
    notes: 'Red dwarf hosting Kepler-186 f, the first validated Earth-sized planet in a habitable zone.',
  },
];

/**
 * Converts J2000 equatorial coordinates (RA in decimal hours, Dec in degrees, distance in ly)
 * into heliocentric ecliptic Cartesian coordinates in light-years aligned with the Three.js XZ ecliptic plane
 * (+X vernal equinox, +Y north ecliptic pole, +Z 90 deg ecliptic longitude).
 */
export function equatorialToEclipticCartesianLy(
  raHours: number,
  decDeg: number,
  distanceLy: number
): { x: number; y: number; z: number } {
  if (distanceLy <= 0) {
    return { x: 0, y: 0, z: 0 };
  }
  const raRad = raHours * 15 * DEG_TO_RAD;
  const decRad = decDeg * DEG_TO_RAD;
  const cosDec = Math.cos(decRad);

  // Equatorial Cartesian: X -> vernal equinox, Y -> RA 6h, Z -> North Celestial Pole
  const eqX = distanceLy * cosDec * Math.cos(raRad);
  const eqY = distanceLy * cosDec * Math.sin(raRad);
  const eqZ = distanceLy * Math.sin(decRad);

  // Rotate around X-axis by obliquity into Ecliptic Cartesian
  const eclLonY = eqY * COS_OBL + eqZ * SIN_OBL;
  const eclPoleZ = -eqY * SIN_OBL + eqZ * COS_OBL;

  // Map ecliptic plane onto Three.js XZ plane (+Y up = North Ecliptic Pole)
  return {
    x: eqX,
    y: eclPoleZ,
    z: eclLonY,
  };
}

/**
 * Smooth monotonic logarithmic mapping from physical interstellar distance (ly)
 * into the surrounding 3D navigational shell [CLUSTER_SHELL_MIN_RADIUS .. CLUSTER_SHELL_MAX_RADIUS].
 * Keeps all neighboring stars cleanly outside the planetary orrery while preserving 3D parallax depth.
 */
export function mapDistanceLyToSceneRadius(distanceLy: number): number {
  if (distanceLy <= 0) return 0;
  const maxLog = Math.log10(650 + 1);
  const norm = Math.min(1, Math.max(0, Math.log10(distanceLy + 1) / maxLog));
  // Slight curve so immediate neighbors (4-25 ly) spread comfortably across inner navigational rings
  const shaped = Math.pow(norm, 0.86);
  return CLUSTER_SHELL_MIN_RADIUS + shaped * (CLUSTER_SHELL_MAX_RADIUS - CLUSTER_SHELL_MIN_RADIUS);
}

export function getOriginCatalogStar(originSystemId: string): CatalogStarRecord {
  return (
    STAR_CLUSTER_CATALOG.find((s) => s.linkedSystemId === originSystemId) ??
    STAR_CLUSTER_CATALOG[0]
  );
}

/**
 * Re-centers the star catalogue around the currently active star system,
 * computing true 3D Euclidean interstellar separations, ecliptic bearing angles,
 * and navigational 3D shell positions.
 */
export function computeStarRelativeLayout(originSystemId: string): StarClusterNode[] {
  const originStar = getOriginCatalogStar(originSystemId);
  const originPos = equatorialToEclipticCartesianLy(
    originStar.raHours,
    originStar.decDeg,
    originStar.distanceLy
  );

  const nodes: StarClusterNode[] = STAR_CLUSTER_CATALOG.map((star) => {
    const abs = equatorialToEclipticCartesianLy(star.raHours, star.decDeg, star.distanceLy);
    const relX = abs.x - originPos.x;
    const relY = abs.y - originPos.y;
    const relZ = abs.z - originPos.z;
    const distLy = Math.hypot(relX, relY, relZ);
    const isCurrentOrigin = star.id === originStar.id || distLy < 1e-6;

    let dirX = 0;
    let dirY = 0;
    let dirZ = 0;
    let azimuthDeg = 0;
    let elevationDeg = 0;
    let sceneRadius = 0;

    if (!isCurrentOrigin && distLy > 1e-6) {
      dirX = relX / distLy;
      dirY = relY / distLy;
      dirZ = relZ / distLy;
      azimuthDeg = ((Math.atan2(dirZ, dirX) * RAD_TO_DEG) % 360 + 360) % 360;
      elevationDeg = Math.asin(Math.max(-1, Math.min(1, dirY))) * RAD_TO_DEG;
      sceneRadius = mapDistanceLyToSceneRadius(distLy);
    }

    const colorProfile = getStarColorFromTemperature(star.tempK);

    return {
      star,
      absLyX: abs.x,
      absLyY: abs.y,
      absLyZ: abs.z,
      relLyX: relX,
      relLyY: relY,
      relLyZ: relZ,
      distanceFromOriginLy: isCurrentOrigin ? 0 : distLy,
      distanceFromOriginPc: isCurrentOrigin ? 0 : distLy / LY_PER_PARSEC,
      dirX,
      dirY,
      dirZ,
      azimuthDeg,
      elevationDeg,
      sceneX: dirX * sceneRadius,
      sceneY: dirY * sceneRadius,
      sceneZ: dirZ * sceneRadius,
      sceneRadius,
      colorHex: colorProfile.swatchHex,
      isCurrentOrigin,
    };
  });

  nodes.sort((a, b) => a.distanceFromOriginLy - b.distanceFromOriginLy);
  return nodes;
}

export function matchesSpectralGroup(
  spectralClass: SpectralClassKey,
  filter: StarClusterSpectralFilter
): boolean {
  if (filter === 'all') return true;
  if (filter === 'OBA') {
    return spectralClass === 'O' || spectralClass === 'B' || spectralClass === 'A';
  }
  if (filter === 'FG') {
    return spectralClass === 'F' || spectralClass === 'G';
  }
  return spectralClass === filter;
}

export function filterStarClusterNodes(
  nodes: StarClusterNode[],
  filters: StarClusterFilters
): StarClusterNode[] {
  const q = filters.query.trim().toLowerCase();
  return nodes.filter((node) => {
    if (node.isCurrentOrigin) return false;

    if (filters.shell === 'nearby-25' && node.distanceFromOriginLy > 25) return false;
    if (filters.shell === 'sector-60' && node.distanceFromOriginLy > 60) return false;
    if (filters.shell === 'simulated' && !node.star.linkedSystemId) return false;
    if (filters.shell === 'exoplanets' && node.star.knownExoplanets <= 0) return false;

    if (!matchesSpectralGroup(node.star.spectralClass, filters.spectral)) return false;

    if (q.length > 0) {
      const hay =
        `${node.star.name} ${node.star.catalogId} ${node.star.constellation} ${node.star.spectralType}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }

    return true;
  });
}

/**
 * Builds a clean 3D nearest-neighbor interstellar navigation web across catalog stars
 * using true 3D light-year separations so neighboring stellar groups form coherent spatial chains.
 */
export function buildStarClusterLinks(
  nodes: StarClusterNode[],
  maxLinksPerStar = 2
): StarClusterLink[] {
  const activeNodes = nodes.filter((n) => !n.isCurrentOrigin);
  if (activeNodes.length < 2) return [];

  const seen = new Set<string>();
  const links: StarClusterLink[] = [];

  for (let i = 0; i < activeNodes.length; i++) {
    const a = activeNodes[i];
    const candidates: Array<{ node: StarClusterNode; dist: number }> = [];

    for (let j = 0; j < activeNodes.length; j++) {
      if (i === j) continue;
      const b = activeNodes[j];
      const dist = Math.hypot(
        a.absLyX - b.absLyX,
        a.absLyY - b.absLyY,
        a.absLyZ - b.absLyZ
      );
      // Cap excessively long cross-sector chords unless connecting distant outliers
      const maxSpan = Math.max(22, Math.min(220, a.distanceFromOriginLy * 0.72));
      if (dist <= maxSpan) {
        candidates.push({ node: b, dist });
      }
    }

    candidates.sort((x, y) => x.dist - y.dist);
    const limit = Math.min(maxLinksPerStar, candidates.length);
    for (let k = 0; k < limit; k++) {
      const b = candidates[k].node;
      const key =
        a.star.id < b.star.id ? `${a.star.id}|${b.star.id}` : `${b.star.id}|${a.star.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      links.push({
        fromId: a.star.id,
        toId: b.star.id,
        separationLy: candidates[k].dist,
      });
    }
  }

  return links;
}

export function formatRightAscension(raHours: number): string {
  const norm = ((raHours % 24) + 24) % 24;
  const h = Math.floor(norm);
  const m = Math.round((norm - h) * 60);
  if (m === 60) {
    return `${String((h + 1) % 24).padStart(2, '0')}h 00m`;
  }
  return `${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m`;
}

export function formatDeclination(decDeg: number): string {
  const sign = decDeg < 0 ? '−' : '+';
  const abs = Math.abs(decDeg);
  const d = Math.floor(abs);
  const m = Math.round((abs - d) * 60);
  if (m === 60) {
    return `${sign}${String(d + 1).padStart(2, '0')}° 00′`;
  }
  return `${sign}${String(d).padStart(2, '0')}° ${String(m).padStart(2, '0')}′`;
}

export function formatLightYears(ly: number): string {
  if (ly < 10) return `${ly.toFixed(2)} ly`;
  if (ly < 100) return `${ly.toFixed(1)} ly`;
  return `${Math.round(ly).toLocaleString('en-US')} ly`;
}
