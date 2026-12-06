import {
  eclipticDegToSceneDir,
  equatorialDegToSceneDir,
  type Vec3Dir,
} from './celestialCoordinates';

export type ConstellationRegion = 'ecliptic' | 'north' | 'equatorial' | 'south';
export type ConstellationStarHue = 'warm' | 'cool' | 'white';

export interface ConstellationStarCatalogEntry {
  name: string;
  /** Ecliptic longitude/latitude (degrees) for zodiac constellations. */
  lonDeg?: number;
  latDeg?: number;
  /** J2000 Equatorial Right Ascension / Declination (degrees) for full-sky constellations. */
  raDeg?: number;
  decDeg?: number;
  /** Apparent visual magnitude V (lower = brighter). */
  mag: number;
  hue?: ConstellationStarHue;
  labelStar?: boolean;
}

export interface ConstellationCatalogEntry {
  id: string;
  name: string;
  /** Zodiac glyph (e.g. ♈) or IAU 3-letter code (e.g. Ori, UMa). */
  symbol: string;
  /** Subtitle badge: ecliptic longitude band for zodiac or sky region note. */
  eclipticLonRange: string;
  region: ConstellationRegion;
  stars: ConstellationStarCatalogEntry[];
  segments: Array<[number, number]>;
}

export interface ConstellationLabelMeta {
  id: string;
  name: string;
  symbol: string;
  eclipticLonRange: string;
  region: ConstellationRegion;
}

export interface ConstellationStarLabelMeta {
  id: string;
  name: string;
  constellationId: string;
  constellationName: string;
  mag: number;
  hue: ConstellationStarHue;
}

/**
 * Resolve a catalog star's unit direction in the Y-up Ecliptic scene frame.
 * Equatorial (J2000 RA/Dec) stars are transformed through the exact J2000
 * obliquity rotation so they align arcminute-for-arcminute with the Celestial
 * Sphere RA/Dec grid and Milky Way Galactic Plane.
 */
export function resolveConstellationStarDir(star: ConstellationStarCatalogEntry): Vec3Dir {
  if (typeof star.raDeg === 'number' && typeof star.decDeg === 'number') {
    return equatorialDegToSceneDir(star.raDeg, star.decDeg);
  }
  return eclipticDegToSceneDir(star.lonDeg ?? 0, star.latDeg ?? 0);
}

/**
 * Compute a clean label direction slightly offset above a constellation's
 * spherical centroid so the name clears asterism stick-figure lines everywhere
 * on the celestial sphere, including near the ecliptic and celestial poles.
 */
export function computeConstellationLabelDir(starDirs: readonly Vec3Dir[]): Vec3Dir {
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (let i = 0; i < starDirs.length; i++) {
    cx += starDirs[i].x;
    cy += starDirs[i].y;
    cz += starDirs[i].z;
  }
  const len = Math.hypot(cx, cy, cz) || 1;
  cx /= len;
  cy /= len;
  cz /= len;

  // Tangent "up" vector avoiding degeneracy near +/-Y ecliptic poles
  const refX = Math.abs(cy) > 0.94 ? 1 : 0;
  const refY = Math.abs(cy) > 0.94 ? 0 : 1;
  const refZ = 0;

  const dot = refX * cx + refY * cy + refZ * cz;
  let tx = refX - cx * dot;
  let ty = refY - cy * dot;
  let tz = refZ - cz * dot;
  const tLen = Math.hypot(tx, ty, tz) || 1;
  tx /= tLen;
  ty /= tLen;
  tz /= tLen;

  const offsetRad = (3.2 * Math.PI) / 180;
  const ox = cx + tx * Math.sin(offsetRad);
  const oy = cy + ty * Math.sin(offsetRad);
  const oz = cz + tz * Math.sin(offsetRad);
  const oLen = Math.hypot(ox, oy, oz) || 1;

  return { x: ox / oLen, y: oy / oLen, z: oz / oLen };
}

/**
 * Full-sky constellation catalog combining all 12 Ecliptic Zodiac constellations
 * plus 14 major Northern, Equatorial, and Southern hemisphere constellations
 * positioned at real J2000 coordinates.
 */
export const CONSTELLATION_CATALOG: readonly ConstellationCatalogEntry[] = [
  // =========================================================================
  // 12 ECLIPTIC ZODIAC CONSTELLATIONS (0°–360° Ecliptic Band)
  // =========================================================================
  {
    id: 'aries',
    name: 'Aries',
    symbol: '♈',
    eclipticLonRange: '0°–30°',
    region: 'ecliptic',
    stars: [
      { name: 'Mesarthim', lonDeg: 33.1, latDeg: 7.1, mag: 3.8, hue: 'white' },
      { name: 'Sheratan', lonDeg: 34.0, latDeg: 8.5, mag: 2.6, hue: 'white', labelStar: true },
      { name: 'Hamal', lonDeg: 37.6, latDeg: 10.0, mag: 2.0, hue: 'warm', labelStar: true },
      { name: '41 Ari', lonDeg: 48.1, latDeg: 10.4, mag: 3.6, hue: 'cool' },
    ],
    segments: [
      [0, 1],
      [1, 2],
      [2, 3],
    ],
  },
  {
    id: 'taurus',
    name: 'Taurus',
    symbol: '♉',
    eclipticLonRange: '30°–60°',
    region: 'ecliptic',
    stars: [
      { name: 'Aldebaran', lonDeg: 69.8, latDeg: -5.5, mag: 0.85, hue: 'warm', labelStar: true },
      { name: 'Ain', lonDeg: 68.5, latDeg: -2.6, mag: 3.5, hue: 'warm' },
      { name: 'Hyadum I', lonDeg: 65.8, latDeg: -4.0, mag: 3.6, hue: 'white' },
      { name: 'Theta Tau', lonDeg: 67.3, latDeg: -5.8, mag: 3.8, hue: 'white' },
      { name: 'Elnath', lonDeg: 82.6, latDeg: 5.4, mag: 1.65, hue: 'cool', labelStar: true },
      { name: 'Tianguan', lonDeg: 84.8, latDeg: -2.2, mag: 3.0, hue: 'cool' },
      { name: 'Alcyone', lonDeg: 60.0, latDeg: 4.0, mag: 2.8, hue: 'cool', labelStar: true },
      { name: 'Lambda Tau', lonDeg: 57.5, latDeg: -7.5, mag: 3.9, hue: 'white' },
    ],
    segments: [
      [0, 3],
      [3, 2],
      [2, 1],
      [1, 4],
      [0, 5],
      [2, 7],
      [1, 6],
    ],
  },
  {
    id: 'gemini',
    name: 'Gemini',
    symbol: '♊',
    eclipticLonRange: '60°–90°',
    region: 'ecliptic',
    stars: [
      { name: 'Castor', lonDeg: 110.2, latDeg: 10.1, mag: 1.58, hue: 'white', labelStar: true },
      { name: 'Pollux', lonDeg: 113.2, latDeg: 6.7, mag: 1.14, hue: 'warm', labelStar: true },
      { name: 'Mebsuta', lonDeg: 100.0, latDeg: 3.1, mag: 3.0, hue: 'warm' },
      { name: 'Tejat', lonDeg: 93.5, latDeg: -0.9, mag: 2.9, hue: 'warm' },
      { name: 'Wasat', lonDeg: 108.5, latDeg: -0.2, mag: 3.5, hue: 'white' },
      { name: 'Alhena', lonDeg: 99.1, latDeg: -6.8, mag: 1.9, hue: 'white', labelStar: true },
      { name: 'Mekbuda', lonDeg: 105.0, latDeg: -2.0, mag: 3.8, hue: 'warm' },
    ],
    segments: [
      [0, 2],
      [2, 3],
      [0, 1],
      [1, 4],
      [4, 6],
      [6, 5],
      [2, 4],
    ],
  },
  {
    id: 'cancer',
    name: 'Cancer',
    symbol: '♋',
    eclipticLonRange: '90°–120°',
    region: 'ecliptic',
    stars: [
      { name: 'Iota Cnc', lonDeg: 126.2, latDeg: 10.4, mag: 4.0, hue: 'warm' },
      { name: 'Asellus Borealis', lonDeg: 127.5, latDeg: 3.2, mag: 4.6, hue: 'warm' },
      { name: 'Asellus Australis', lonDeg: 128.7, latDeg: 0.1, mag: 3.9, hue: 'warm' },
      { name: 'Al Tarf', lonDeg: 124.2, latDeg: -10.3, mag: 3.5, hue: 'warm', labelStar: true },
      { name: 'Acubens', lonDeg: 133.6, latDeg: -5.1, mag: 4.2, hue: 'white', labelStar: true },
    ],
    segments: [
      [0, 1],
      [1, 2],
      [2, 3],
      [2, 4],
    ],
  },
  {
    id: 'leo',
    name: 'Leo',
    symbol: '♌',
    eclipticLonRange: '120°–150°',
    region: 'ecliptic',
    stars: [
      { name: 'Regulus', lonDeg: 149.8, latDeg: 0.5, mag: 1.35, hue: 'cool', labelStar: true },
      { name: 'Eta Leo', lonDeg: 147.8, latDeg: 4.9, mag: 3.5, hue: 'cool' },
      { name: 'Algieba', lonDeg: 149.6, latDeg: 8.8, mag: 2.0, hue: 'warm', labelStar: true },
      { name: 'Adhafera', lonDeg: 147.6, latDeg: 11.9, mag: 3.4, hue: 'white' },
      { name: 'Rasalas', lonDeg: 140.7, latDeg: 9.7, mag: 3.9, hue: 'warm' },
      { name: 'Zosma', lonDeg: 161.3, latDeg: 14.3, mag: 2.56, hue: 'white' },
      { name: 'Chertan', lonDeg: 163.4, latDeg: 9.7, mag: 3.3, hue: 'white' },
      { name: 'Denebola', lonDeg: 171.6, latDeg: 12.3, mag: 2.14, hue: 'white', labelStar: true },
    ],
    segments: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [2, 5],
      [5, 7],
      [7, 6],
      [6, 0],
      [5, 6],
    ],
  },
  {
    id: 'virgo',
    name: 'Virgo',
    symbol: '♍',
    eclipticLonRange: '150°–180°',
    region: 'ecliptic',
    stars: [
      { name: 'Spica', lonDeg: 203.8, latDeg: -2.1, mag: 0.98, hue: 'cool', labelStar: true },
      { name: 'Porrima', lonDeg: 190.2, latDeg: 2.8, mag: 2.74, hue: 'white', labelStar: true },
      { name: 'Zaniah', lonDeg: 185.0, latDeg: 1.4, mag: 3.9, hue: 'white' },
      { name: 'Zavijava', lonDeg: 177.2, latDeg: 0.7, mag: 3.6, hue: 'white' },
      { name: 'Vindemiatrix', lonDeg: 189.9, latDeg: 16.2, mag: 2.83, hue: 'warm', labelStar: true },
      { name: 'Heze', lonDeg: 202.2, latDeg: 8.7, mag: 3.38, hue: 'white' },
      { name: 'Syrma', lonDeg: 214.0, latDeg: 7.3, mag: 4.1, hue: 'warm' },
    ],
    segments: [
      [3, 2],
      [2, 1],
      [1, 4],
      [1, 5],
      [5, 0],
      [0, 1],
      [5, 6],
    ],
  },
  {
    id: 'libra',
    name: 'Libra',
    symbol: '♎',
    eclipticLonRange: '180°–210°',
    region: 'ecliptic',
    stars: [
      { name: 'Zubenelgenubi', lonDeg: 225.1, latDeg: 0.3, mag: 2.75, hue: 'white', labelStar: true },
      { name: 'Zubeneschamali', lonDeg: 229.4, latDeg: 8.5, mag: 2.61, hue: 'cool', labelStar: true },
      { name: 'Zubenelakrab', lonDeg: 235.2, latDeg: -4.4, mag: 3.9, hue: 'warm' },
      { name: 'Brachium', lonDeg: 231.0, latDeg: -7.6, mag: 3.29, hue: 'warm' },
    ],
    segments: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 0],
      [0, 2],
    ],
  },
  {
    id: 'scorpio',
    name: 'Scorpio',
    symbol: '♏',
    eclipticLonRange: '210°–240°',
    region: 'ecliptic',
    stars: [
      { name: 'Graffias', lonDeg: 243.2, latDeg: 1.0, mag: 2.62, hue: 'cool' },
      { name: 'Dschubba', lonDeg: 242.6, latDeg: -1.9, mag: 2.32, hue: 'cool' },
      { name: 'Pi Sco', lonDeg: 242.9, latDeg: -5.4, mag: 2.89, hue: 'cool' },
      { name: 'Antares', lonDeg: 249.8, latDeg: -4.6, mag: 0.96, hue: 'warm', labelStar: true },
      { name: 'Larawag', lonDeg: 255.4, latDeg: -11.7, mag: 2.29, hue: 'warm' },
      { name: 'Sargas', lonDeg: 263.6, latDeg: -19.6, mag: 1.87, hue: 'white' },
      { name: 'Shaula', lonDeg: 264.6, latDeg: -13.8, mag: 1.63, hue: 'cool', labelStar: true },
    ],
    segments: [
      [0, 1],
      [1, 2],
      [1, 3],
      [3, 4],
      [4, 5],
      [5, 6],
    ],
  },
  {
    id: 'sagittarius',
    name: 'Sagittarius',
    symbol: '♐',
    eclipticLonRange: '240°–270°',
    region: 'ecliptic',
    stars: [
      { name: 'Alnasl', lonDeg: 271.2, latDeg: -7.1, mag: 2.99, hue: 'warm' },
      { name: 'Kaus Media', lonDeg: 274.6, latDeg: -6.5, mag: 2.7, hue: 'warm' },
      { name: 'Kaus Australis', lonDeg: 275.1, latDeg: -11.0, mag: 1.85, hue: 'cool', labelStar: true },
      { name: 'Kaus Borealis', lonDeg: 276.3, latDeg: -2.1, mag: 2.81, hue: 'warm' },
      { name: 'Nunki', lonDeg: 282.4, latDeg: -3.4, mag: 2.02, hue: 'cool', labelStar: true },
      { name: 'Ascella', lonDeg: 283.6, latDeg: -7.2, mag: 2.6, hue: 'white' },
      { name: 'Tau Sgr', lonDeg: 284.8, latDeg: -5.0, mag: 3.3, hue: 'warm' },
    ],
    segments: [
      [0, 1],
      [1, 2],
      [2, 5],
      [5, 1],
      [1, 3],
      [3, 4],
      [4, 6],
      [6, 5],
    ],
  },
  {
    id: 'capricornus',
    name: 'Capricornus',
    symbol: '♑',
    eclipticLonRange: '270°–300°',
    region: 'ecliptic',
    stars: [
      { name: 'Algedi', lonDeg: 303.8, latDeg: 6.9, mag: 3.57, hue: 'warm' },
      { name: 'Dabih', lonDeg: 304.0, latDeg: 4.6, mag: 3.08, hue: 'warm', labelStar: true },
      { name: 'Omega Cap', lonDeg: 313.5, latDeg: -10.3, mag: 4.1, hue: 'warm' },
      { name: 'Zeta Cap', lonDeg: 317.8, latDeg: -7.0, mag: 3.74, hue: 'warm' },
      { name: 'Nashira', lonDeg: 321.8, latDeg: -2.5, mag: 3.68, hue: 'white' },
      { name: 'Deneb Algedi', lonDeg: 323.5, latDeg: -2.6, mag: 2.87, hue: 'white', labelStar: true },
    ],
    segments: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 5],
      [5, 4],
      [4, 1],
    ],
  },
  {
    id: 'aquarius',
    name: 'Aquarius',
    symbol: '♒',
    eclipticLonRange: '300°–330°',
    region: 'ecliptic',
    stars: [
      { name: 'Sadalsuud', lonDeg: 323.4, latDeg: 8.6, mag: 2.91, hue: 'warm', labelStar: true },
      { name: 'Sadalmelik', lonDeg: 333.4, latDeg: 10.7, mag: 2.96, hue: 'warm', labelStar: true },
      { name: 'Sadachbia', lonDeg: 336.7, latDeg: 8.2, mag: 3.84, hue: 'white' },
      { name: 'Skat', lonDeg: 338.9, latDeg: -8.2, mag: 3.27, hue: 'white' },
      { name: 'Phi Aqr', lonDeg: 344.2, latDeg: -1.1, mag: 3.74, hue: 'warm' },
    ],
    segments: [
      [0, 1],
      [1, 2],
      [2, 4],
      [4, 3],
      [1, 4],
    ],
  },
  {
    id: 'pisces',
    name: 'Pisces',
    symbol: '♓',
    eclipticLonRange: '330°–360°',
    region: 'ecliptic',
    stars: [
      { name: 'Gamma Psc', lonDeg: 350.0, latDeg: 7.4, mag: 3.7, hue: 'warm' },
      { name: 'Theta Psc', lonDeg: 354.5, latDeg: 9.2, mag: 4.1, hue: 'white' },
      { name: 'Lambda Psc', lonDeg: 355.0, latDeg: 5.5, mag: 4.0, hue: 'white' },
      { name: 'Epsilon Psc', lonDeg: 16.0, latDeg: -2.8, mag: 4.1, hue: 'white' },
      { name: 'Alrescha', lonDeg: 29.4, latDeg: -9.1, mag: 3.82, hue: 'white', labelStar: true },
      { name: 'Alpherg', lonDeg: 26.9, latDeg: 5.4, mag: 3.62, hue: 'warm', labelStar: true },
    ],
    segments: [
      [0, 1],
      [1, 2],
      [2, 0],
      [2, 3],
      [3, 4],
      [4, 5],
    ],
  },

  // =========================================================================
  // 8 MAJOR NORTHERN SKY CONSTELLATIONS (J2000 Equatorial RA/Dec)
  // =========================================================================
  {
    id: 'ursa-major',
    name: 'Ursa Major',
    symbol: 'UMa',
    eclipticLonRange: 'North · Big Dipper',
    region: 'north',
    stars: [
      { name: 'Dubhe', raDeg: 165.93, decDeg: 61.75, mag: 1.79, hue: 'warm', labelStar: true },
      { name: 'Merak', raDeg: 165.46, decDeg: 56.38, mag: 2.37, hue: 'cool' },
      { name: 'Phecda', raDeg: 178.46, decDeg: 53.69, mag: 2.44, hue: 'cool' },
      { name: 'Megrez', raDeg: 183.86, decDeg: 57.03, mag: 3.31, hue: 'white' },
      { name: 'Alioth', raDeg: 193.51, decDeg: 55.96, mag: 1.77, hue: 'white', labelStar: true },
      { name: 'Mizar', raDeg: 200.98, decDeg: 54.93, mag: 2.23, hue: 'white' },
      { name: 'Alkaid', raDeg: 206.89, decDeg: 49.31, mag: 1.86, hue: 'cool', labelStar: true },
    ],
    segments: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 0],
      [3, 4],
      [4, 5],
      [5, 6],
    ],
  },
  {
    id: 'ursa-minor',
    name: 'Ursa Minor',
    symbol: 'UMi',
    eclipticLonRange: 'North Pole',
    region: 'north',
    stars: [
      { name: 'Polaris', raDeg: 37.95, decDeg: 89.26, mag: 1.98, hue: 'warm', labelStar: true },
      { name: 'Yildun', raDeg: 263.05, decDeg: 86.59, mag: 4.36, hue: 'white' },
      { name: 'Epsilon UMi', raDeg: 251.49, decDeg: 82.04, mag: 4.23, hue: 'warm' },
      { name: 'Zeta UMi', raDeg: 236.01, decDeg: 77.79, mag: 4.32, hue: 'white' },
      { name: 'Kochab', raDeg: 222.68, decDeg: 74.16, mag: 2.08, hue: 'warm', labelStar: true },
      { name: 'Pherkad', raDeg: 230.18, decDeg: 71.83, mag: 3.05, hue: 'white' },
      { name: 'Eta UMi', raDeg: 244.38, decDeg: 75.76, mag: 4.95, hue: 'white' },
    ],
    segments: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 5],
      [5, 6],
      [6, 3],
    ],
  },
  {
    id: 'cassiopeia',
    name: 'Cassiopeia',
    symbol: 'Cas',
    eclipticLonRange: 'North · Milky Way',
    region: 'north',
    stars: [
      { name: 'Caph', raDeg: 2.29, decDeg: 59.15, mag: 2.27, hue: 'white' },
      { name: 'Schedar', raDeg: 10.13, decDeg: 56.54, mag: 2.23, hue: 'warm', labelStar: true },
      { name: 'Navi', raDeg: 14.18, decDeg: 60.72, mag: 2.47, hue: 'cool' },
      { name: 'Ruchbah', raDeg: 21.45, decDeg: 60.24, mag: 2.68, hue: 'white' },
      { name: 'Segin', raDeg: 28.60, decDeg: 63.67, mag: 3.38, hue: 'cool' },
    ],
    segments: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
    ],
  },
  {
    id: 'cygnus',
    name: 'Cygnus',
    symbol: 'Cyg',
    eclipticLonRange: 'North · Galactic Plane',
    region: 'north',
    stars: [
      { name: 'Deneb', raDeg: 310.36, decDeg: 45.28, mag: 1.25, hue: 'white', labelStar: true },
      { name: 'Sadr', raDeg: 305.56, decDeg: 40.26, mag: 2.20, hue: 'warm' },
      { name: 'Albireo', raDeg: 292.68, decDeg: 27.96, mag: 3.08, hue: 'warm', labelStar: true },
      { name: 'Gienah', raDeg: 311.55, decDeg: 33.97, mag: 2.46, hue: 'warm' },
      { name: 'Fawaris', raDeg: 296.24, decDeg: 45.13, mag: 2.87, hue: 'cool' },
    ],
    segments: [
      [0, 1],
      [1, 2],
      [3, 1],
      [1, 4],
    ],
  },
  {
    id: 'lyra',
    name: 'Lyra',
    symbol: 'Lyr',
    eclipticLonRange: 'North · Summer Sky',
    region: 'north',
    stars: [
      { name: 'Vega', raDeg: 279.23, decDeg: 38.78, mag: 0.03, hue: 'cool', labelStar: true },
      { name: 'Epsilon Lyr', raDeg: 281.08, decDeg: 39.67, mag: 4.67, hue: 'white' },
      { name: 'Zeta Lyr', raDeg: 281.19, decDeg: 37.60, mag: 4.36, hue: 'white' },
      { name: 'Sheliak', raDeg: 282.52, decDeg: 33.36, mag: 3.52, hue: 'cool' },
      { name: 'Sulafat', raDeg: 284.74, decDeg: 32.69, mag: 3.24, hue: 'cool' },
      { name: 'Delta Lyr', raDeg: 283.63, decDeg: 36.90, mag: 4.30, hue: 'warm' },
    ],
    segments: [
      [0, 1],
      [1, 2],
      [2, 0],
      [2, 3],
      [3, 4],
      [4, 5],
      [5, 2],
    ],
  },
  {
    id: 'bootes',
    name: 'Boötes',
    symbol: 'Boo',
    eclipticLonRange: 'North · Spring Sky',
    region: 'north',
    stars: [
      { name: 'Arcturus', raDeg: 213.92, decDeg: 19.18, mag: -0.05, hue: 'warm', labelStar: true },
      { name: 'Muphrid', raDeg: 208.67, decDeg: 18.40, mag: 2.68, hue: 'warm' },
      { name: 'Izar', raDeg: 221.25, decDeg: 27.07, mag: 2.37, hue: 'warm' },
      { name: 'Delta Boo', raDeg: 228.88, decDeg: 33.31, mag: 3.47, hue: 'warm' },
      { name: 'Nekkar', raDeg: 225.49, decDeg: 40.39, mag: 3.50, hue: 'warm' },
      { name: 'Seginus', raDeg: 218.02, decDeg: 38.31, mag: 3.03, hue: 'white' },
      { name: 'Rho Boo', raDeg: 217.96, decDeg: 30.37, mag: 3.58, hue: 'warm' },
    ],
    segments: [
      [0, 1],
      [0, 2],
      [2, 3],
      [3, 4],
      [4, 5],
      [5, 6],
      [6, 0],
    ],
  },
  {
    id: 'auriga',
    name: 'Auriga',
    symbol: 'Aur',
    eclipticLonRange: 'North · Winter Sky',
    region: 'north',
    stars: [
      { name: 'Capella', raDeg: 79.17, decDeg: 46.00, mag: 0.08, hue: 'warm', labelStar: true },
      { name: 'Menkalinan', raDeg: 89.88, decDeg: 44.95, mag: 1.90, hue: 'white' },
      { name: 'Mahasim', raDeg: 89.93, decDeg: 37.21, mag: 2.62, hue: 'cool' },
      { name: 'Hassaleh', raDeg: 74.25, decDeg: 33.17, mag: 2.69, hue: 'warm' },
      { name: 'Almaaz', raDeg: 75.49, decDeg: 43.82, mag: 2.99, hue: 'white' },
    ],
    segments: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 0],
    ],
  },
  {
    id: 'pegasus',
    name: 'Pegasus',
    symbol: 'Peg',
    eclipticLonRange: 'North · Great Square',
    region: 'north',
    stars: [
      { name: 'Markab', raDeg: 346.19, decDeg: 15.21, mag: 2.49, hue: 'cool', labelStar: true },
      { name: 'Scheat', raDeg: 345.94, decDeg: 28.08, mag: 2.42, hue: 'warm' },
      { name: 'Algenib', raDeg: 3.31, decDeg: 15.18, mag: 2.83, hue: 'cool' },
      { name: 'Alpheratz', raDeg: 2.10, decDeg: 29.09, mag: 2.06, hue: 'cool', labelStar: true },
      { name: 'Enif', raDeg: 326.05, decDeg: 9.88, mag: 2.39, hue: 'warm' },
      { name: 'Biham', raDeg: 332.55, decDeg: 6.20, mag: 3.53, hue: 'white' },
    ],
    segments: [
      [0, 1],
      [1, 3],
      [3, 2],
      [2, 0],
      [0, 5],
      [5, 4],
    ],
  },

  // =========================================================================
  // 3 MAJOR EQUATORIAL CONSTELLATIONS (J2000 Equatorial RA/Dec)
  // =========================================================================
  {
    id: 'orion',
    name: 'Orion',
    symbol: 'Ori',
    eclipticLonRange: 'Equatorial · Winter',
    region: 'equatorial',
    stars: [
      { name: 'Betelgeuse', raDeg: 88.79, decDeg: 7.41, mag: 0.50, hue: 'warm', labelStar: true },
      { name: 'Bellatrix', raDeg: 81.28, decDeg: 6.35, mag: 1.64, hue: 'cool' },
      { name: 'Mintaka', raDeg: 83.00, decDeg: -0.30, mag: 2.23, hue: 'cool' },
      { name: 'Alnilam', raDeg: 84.05, decDeg: -1.20, mag: 1.69, hue: 'cool' },
      { name: 'Alnitak', raDeg: 85.19, decDeg: -1.94, mag: 1.77, hue: 'cool' },
      { name: 'Saiph', raDeg: 86.94, decDeg: -9.67, mag: 2.06, hue: 'cool' },
      { name: 'Rigel', raDeg: 78.63, decDeg: -8.20, mag: 0.13, hue: 'cool', labelStar: true },
      { name: 'Meissa', raDeg: 83.78, decDeg: 9.93, mag: 3.39, hue: 'cool' },
    ],
    segments: [
      [0, 7],
      [7, 1],
      [0, 1],
      [1, 2],
      [0, 4],
      [2, 3],
      [3, 4],
      [2, 6],
      [4, 5],
      [6, 5],
    ],
  },
  {
    id: 'canis-major',
    name: 'Canis Major',
    symbol: 'CMa',
    eclipticLonRange: 'Equatorial · Sirius',
    region: 'equatorial',
    stars: [
      { name: 'Sirius', raDeg: 101.29, decDeg: -16.72, mag: -1.46, hue: 'cool', labelStar: true },
      { name: 'Mirzam', raDeg: 95.67, decDeg: -17.96, mag: 1.98, hue: 'cool' },
      { name: 'Muliphein', raDeg: 105.94, decDeg: -15.63, mag: 4.11, hue: 'cool' },
      { name: 'Wezen', raDeg: 107.10, decDeg: -26.39, mag: 1.84, hue: 'warm' },
      { name: 'Adhara', raDeg: 104.66, decDeg: -28.97, mag: 1.50, hue: 'cool', labelStar: true },
      { name: 'Aludra', raDeg: 111.02, decDeg: -29.30, mag: 2.45, hue: 'cool' },
    ],
    segments: [
      [1, 0],
      [0, 2],
      [0, 3],
      [3, 4],
      [3, 5],
    ],
  },
  {
    id: 'aquila',
    name: 'Aquila',
    symbol: 'Aql',
    eclipticLonRange: 'Equatorial · Summer',
    region: 'equatorial',
    stars: [
      { name: 'Altair', raDeg: 297.70, decDeg: 8.87, mag: 0.77, hue: 'white', labelStar: true },
      { name: 'Tarazed', raDeg: 296.56, decDeg: 10.61, mag: 2.72, hue: 'warm' },
      { name: 'Alshain', raDeg: 298.83, decDeg: 6.41, mag: 3.71, hue: 'warm' },
      { name: 'Delta Aql', raDeg: 291.37, decDeg: 3.11, mag: 3.36, hue: 'white' },
      { name: 'Okab', raDeg: 286.35, decDeg: 13.86, mag: 2.99, hue: 'cool' },
      { name: 'Theta Aql', raDeg: 302.83, decDeg: -0.82, mag: 3.23, hue: 'cool' },
      { name: 'Lambda Aql', raDeg: 286.56, decDeg: -4.88, mag: 3.44, hue: 'cool' },
    ],
    segments: [
      [1, 0],
      [0, 2],
      [1, 4],
      [0, 3],
      [3, 6],
      [2, 5],
      [3, 5],
    ],
  },

  // =========================================================================
  // 3 MAJOR SOUTHERN SKY CONSTELLATIONS (J2000 Equatorial RA/Dec)
  // =========================================================================
  {
    id: 'crux',
    name: 'Crux',
    symbol: 'Cru',
    eclipticLonRange: 'South · Cross',
    region: 'south',
    stars: [
      { name: 'Acrux', raDeg: 186.65, decDeg: -63.10, mag: 0.76, hue: 'cool', labelStar: true },
      { name: 'Gacrux', raDeg: 187.79, decDeg: -57.11, mag: 1.63, hue: 'warm' },
      { name: 'Mimosa', raDeg: 191.93, decDeg: -59.69, mag: 1.25, hue: 'cool', labelStar: true },
      { name: 'Imai', raDeg: 183.79, decDeg: -58.75, mag: 2.79, hue: 'cool' },
    ],
    segments: [
      [0, 1],
      [2, 3],
    ],
  },
  {
    id: 'centaurus',
    name: 'Centaurus',
    symbol: 'Cen',
    eclipticLonRange: 'South · α Cen',
    region: 'south',
    stars: [
      { name: 'Rigil Kentaurus', raDeg: 219.90, decDeg: -60.83, mag: -0.01, hue: 'warm', labelStar: true },
      { name: 'Hadar', raDeg: 210.96, decDeg: -60.37, mag: 0.61, hue: 'cool', labelStar: true },
      { name: 'Menkent', raDeg: 211.67, decDeg: -36.37, mag: 2.06, hue: 'warm' },
      { name: 'Muhlifain', raDeg: 190.38, decDeg: -48.96, mag: 2.17, hue: 'white' },
      { name: 'Epsilon Cen', raDeg: 204.97, decDeg: -53.47, mag: 2.30, hue: 'cool' },
      { name: 'Zeta Cen', raDeg: 208.88, decDeg: -47.29, mag: 2.55, hue: 'cool' },
      { name: 'Eta Cen', raDeg: 218.88, decDeg: -42.16, mag: 2.31, hue: 'cool' },
    ],
    segments: [
      [0, 1],
      [1, 4],
      [4, 3],
      [4, 5],
      [5, 6],
      [6, 2],
      [2, 5],
    ],
  },
  {
    id: 'carina',
    name: 'Carina',
    symbol: 'Car',
    eclipticLonRange: 'South · Canopus',
    region: 'south',
    stars: [
      { name: 'Canopus', raDeg: 95.99, decDeg: -52.70, mag: -0.74, hue: 'white', labelStar: true },
      { name: 'Miaplacidus', raDeg: 138.30, decDeg: -69.72, mag: 1.68, hue: 'cool', labelStar: true },
      { name: 'Avior', raDeg: 125.63, decDeg: -59.51, mag: 1.86, hue: 'warm' },
      { name: 'Aspidiske', raDeg: 139.27, decDeg: -59.28, mag: 2.25, hue: 'white' },
      { name: 'Theta Car', raDeg: 160.74, decDeg: -64.39, mag: 2.76, hue: 'cool' },
      { name: 'Omega Car', raDeg: 153.43, decDeg: -70.04, mag: 3.32, hue: 'cool' },
    ],
    segments: [
      [0, 2],
      [2, 3],
      [3, 4],
      [4, 5],
      [5, 1],
      [1, 2],
    ],
  },
];

export const CONSTELLATION_LABELS: readonly ConstellationLabelMeta[] = CONSTELLATION_CATALOG.map(
  ({ id, name, symbol, eclipticLonRange, region }) => ({
    id,
    name,
    symbol,
    eclipticLonRange,
    region,
  })
);

export const CONSTELLATION_NAMED_STARS: readonly ConstellationStarLabelMeta[] =
  CONSTELLATION_CATALOG.flatMap((cDef) =>
    cDef.stars
      .map((s, idx) => ({ star: s, idx }))
      .filter(({ star }) => Boolean(star.labelStar))
      .map(({ star, idx }) => ({
        id: `${cDef.id}-star-${idx}`,
        name: star.name,
        constellationId: cDef.id,
        constellationName: cDef.name,
        mag: star.mag,
        hue: star.hue ?? 'white',
      }))
  );
