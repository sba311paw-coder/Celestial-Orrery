export type SunEarthLagrangeId = 'L1' | 'L2' | 'L3' | 'L4' | 'L5';

export interface SunEarthLagrangePointMeta {
  id: SunEarthLagrangeId;
  name: string;
  stability: 'saddle' | 'stable';
  stabilityLabel: string;
  angleLabel: string;
  distanceFromEarthLabel: string;
  heliocentricAU: number;
  notableOccupants: string;
  description: string;
  colorHex: number;
  cssHex: string;
  borderClass: string;
  textClass: string;
}

/** Exact Sun–Earth mass ratio: M_earth / (M_sun + M_earth) */
export const SUN_EARTH_MASS_RATIO = 1 / (332_946.0487 + 1);

/** Physical Sun–Earth Hill radius in AU: a * (mu / 3)^(1/3) ≈ 0.01001 AU (~1.497M km) */
export const SUN_EARTH_HILL_RADIUS_AU = Math.cbrt(SUN_EARTH_MASS_RATIO / 3);

export const SUN_EARTH_LAGRANGE_POINTS: ReadonlyArray<SunEarthLagrangePointMeta> = [
  {
    id: 'L1',
    name: 'Sun–Earth L1',
    stability: 'saddle',
    stabilityLabel: 'Collinear Saddle',
    angleLabel: '0° Sunward',
    distanceFromEarthLabel: '1.50M km sunward',
    heliocentricAU: 0.99,
    notableOccupants: 'SOHO · DSCOVR · ACE',
    description:
      'Gravity-balanced point between the Sun and Earth offering an uninterrupted, shadow-free view of the Sun and incoming solar wind.',
    colorHex: 0xfcd34d,
    cssHex: '#fcd34d',
    borderClass: 'border-amber-300/45',
    textClass: 'text-amber-200',
  },
  {
    id: 'L2',
    name: 'Sun–Earth L2',
    stability: 'saddle',
    stabilityLabel: 'Collinear Saddle',
    angleLabel: '0° Anti-Sun',
    distanceFromEarthLabel: '1.50M km nightside',
    heliocentricAU: 1.01,
    notableOccupants: 'JWST · Gaia · Euclid',
    description:
      'Outer collinear balance point beyond Earth’s nightside where deep-space telescopes keep the Sun, Earth, and Moon behind a single sunshield.',
    colorHex: 0xfcd34d,
    cssHex: '#fcd34d',
    borderClass: 'border-amber-300/45',
    textClass: 'text-amber-200',
  },
  {
    id: 'L3',
    name: 'Sun–Earth L3',
    stability: 'saddle',
    stabilityLabel: 'Collinear Saddle',
    angleLabel: '180° Opposite',
    distanceFromEarthLabel: '2.00 AU across Sol',
    heliocentricAU: 1 - (7 / 12) * SUN_EARTH_MASS_RATIO,
    notableOccupants: 'Solar Far-Side Equilibrium',
    description:
      'Collinear equilibrium point directly behind the Sun opposite Earth’s orbital position, permanently occulted from direct terrestrial view.',
    colorHex: 0xfdba74,
    cssHex: '#fdba74',
    borderClass: 'border-orange-300/45',
    textClass: 'text-orange-200',
  },
  {
    id: 'L4',
    name: 'Sun–Earth L4',
    stability: 'stable',
    stabilityLabel: 'Stable Trojan Well',
    angleLabel: '+60° Leading',
    distanceFromEarthLabel: '1.00 AU ahead',
    heliocentricAU: 1.0,
    notableOccupants: 'Trojans 2010 TK7 · 2020 XL5',
    description:
      'Leading equilateral triangle equilibrium well where Coriolis forces stabilize resonant librating orbits of Earth Trojan asteroids.',
    colorHex: 0x5eead4,
    cssHex: '#5eead4',
    borderClass: 'border-teal-300/45',
    textClass: 'text-teal-200',
  },
  {
    id: 'L5',
    name: 'Sun–Earth L5',
    stability: 'stable',
    stabilityLabel: 'Stable Trojan Well',
    angleLabel: '−60° Trailing',
    distanceFromEarthLabel: '1.00 AU trailing',
    heliocentricAU: 1.0,
    notableOccupants: 'Kordylewski Dust Basin',
    description:
      'Trailing equilateral triangle gravity-balanced basin 60° behind Earth, capable of trapping interplanetary dust and long-lived Trojan bodies.',
    colorHex: 0x5eead4,
    cssHex: '#5eead4',
    borderClass: 'border-teal-300/45',
    textClass: 'text-teal-200',
  },
];

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

const COS_60 = 0.5;
const SIN_60 = Math.sqrt(3) * 0.5;

/**
 * Computes the 3D scene-space locations of Sun–Earth L1–L5 in Earth's instantaneous
 * orbital plane with zero allocations. L1 and L2 use a clean visual clearance outside
 * Earth and Luna's orbit while preserving exact collinearity along the Sun–Earth line;
 * L3 sits at 180° opposite Earth; L4 and L5 form exact equilateral ±60° triangles.
 */
export function computeSunEarthLagrangePositions(
  earthPos: Vec3Like,
  earthAheadPos: Vec3Like,
  earthVisualRadius: number,
  lunaOrbitRadiusScene: number,
  outPositions: ReadonlyArray<Vec3Like>
): boolean {
  const rScene = Math.hypot(earthPos.x, earthPos.y, earthPos.z);
  if (rScene < 1e-4 || outPositions.length < 5) return false;

  // Radial unit vector u (Sun -> Earth)
  const ux = earthPos.x / rScene;
  const uy = earthPos.y / rScene;
  const uz = earthPos.z / rScene;

  // Orbital plane normal n = normalize(u x earthAheadPos)
  let nx = uy * earthAheadPos.z - uz * earthAheadPos.y;
  let ny = uz * earthAheadPos.x - ux * earthAheadPos.z;
  let nz = ux * earthAheadPos.y - uy * earthAheadPos.x;
  const nLen = Math.hypot(nx, ny, nz);
  if (nLen < 1e-6) {
    nx = 0;
    ny = 1;
    nz = 0;
  } else {
    nx /= nLen;
    ny /= nLen;
    nz /= nLen;
  }

  // Leading prograde unit tangent t = n x u
  const tx = ny * uz - nz * uy;
  const ty = nz * ux - nx * uz;
  const tz = nx * uy - ny * ux;

  // Visual L1/L2 offset keeps markers cleanly outside both Earth and Luna's orbit
  const minClearance = Math.max(earthVisualRadius * 2.5, lunaOrbitRadiusScene + 1.05);
  const visualHillOffset = Math.min(rScene * 0.24, Math.max(minClearance, rScene * 0.175));

  // L1 (sunward collinear saddle)
  outPositions[0].x = earthPos.x - ux * visualHillOffset * 0.98;
  outPositions[0].y = earthPos.y - uy * visualHillOffset * 0.98;
  outPositions[0].z = earthPos.z - uz * visualHillOffset * 0.98;

  // L2 (anti-sun collinear saddle)
  outPositions[1].x = earthPos.x + ux * visualHillOffset * 1.02;
  outPositions[1].y = earthPos.y + uy * visualHillOffset * 1.02;
  outPositions[1].z = earthPos.z + uz * visualHillOffset * 1.02;

  // L3 (anti-orbital collinear saddle, 180 deg behind Sun)
  const rL3 = rScene * (1 - (7 / 12) * SUN_EARTH_MASS_RATIO);
  outPositions[2].x = -ux * rL3;
  outPositions[2].y = -uy * rL3;
  outPositions[2].z = -uz * rL3;

  // L4 (+60 deg leading equilateral triangle vertex)
  outPositions[3].x = (ux * COS_60 + tx * SIN_60) * rScene;
  outPositions[3].y = (uy * COS_60 + ty * SIN_60) * rScene;
  outPositions[3].z = (uz * COS_60 + tz * SIN_60) * rScene;

  // L5 (-60 deg trailing equilateral triangle vertex)
  outPositions[4].x = (ux * COS_60 - tx * SIN_60) * rScene;
  outPositions[4].y = (uy * COS_60 - ty * SIN_60) * rScene;
  outPositions[4].z = (uz * COS_60 - tz * SIN_60) * rScene;

  return true;
}
