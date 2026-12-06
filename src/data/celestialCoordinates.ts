/**
 * Pure J2000 astronomical coordinate conversions mapping Equatorial (RA/Dec),
 * Galactic (l/b), and Ecliptic (lambda/beta) coordinates into the orrery's
 * right-handed Y-up Ecliptic scene frame.
 *
 * Scene convention (matching `zodiacConstellations.ts` and `systems.ts`):
 *  - Ecliptic plane (beta = 0°) -> XZ plane (y = 0)
 *  - North Ecliptic Pole (beta = +90°) -> +Y
 *  - Vernal Equinox (lambda = 0°, beta = 0°; RA = 0h, Dec = 0°) -> +X
 *  - Summer Solstice (lambda = 90°, beta = 0°; RA = 6h, Dec = +23.44°) -> +Z
 */

export interface Vec3Dir {
  x: number;
  y: number;
  z: number;
}

export interface EquatorialCoordsDeg {
  raDeg: number;
  decDeg: number;
}

export interface EclipticCoordsDeg {
  lonDeg: number;
  latDeg: number;
}

export type CelestialMarkerKind = 'ra' | 'dec' | 'pole' | 'galactic' | 'equinox';

export interface CelestialSphereMarkerMeta {
  id: string;
  kind: CelestialMarkerKind;
  label: string;
  sublabel?: string;
  dir: Vec3Dir;
}

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

/** Mean obliquity of the ecliptic at J2000.0 (degrees). */
export const J2000_OBLIQUITY_DEG = 23.4392911;

/** IAU J2000 Galactic coordinate system poles & zero-point (degrees). */
export const NGP_RA_DEG = 192.85948;
export const NGP_DEC_DEG = 27.12825;
export const GALACTIC_LON_NCP_DEG = 122.93192;

/** Inclination between the Milky Way Galactic Plane and the Solar System Ecliptic (degrees). */
export const GALACTIC_TO_ECLIPTIC_TILT_DEG = 60.19;

const OBLIQUITY_RAD = J2000_OBLIQUITY_DEG * DEG_TO_RAD;
const COS_EPS = Math.cos(OBLIQUITY_RAD);
const SIN_EPS = Math.sin(OBLIQUITY_RAD);

const NGP_RA_RAD = NGP_RA_DEG * DEG_TO_RAD;
const NGP_DEC_RAD = NGP_DEC_DEG * DEG_TO_RAD;
const COS_NGP_DEC = Math.cos(NGP_DEC_RAD);
const SIN_NGP_DEC = Math.sin(NGP_DEC_RAD);
const L_NCP_RAD = GALACTIC_LON_NCP_DEG * DEG_TO_RAD;

function normalizeDeg360(deg: number): number {
  const m = deg % 360;
  return m < 0 ? m + 360 : m;
}

/**
 * Convert Ecliptic longitude/latitude (degrees) to a unit direction in the
 * Y-up scene frame.
 */
export function eclipticDegToSceneDir(lonDeg: number, latDeg: number): Vec3Dir {
  const lon = lonDeg * DEG_TO_RAD;
  const lat = latDeg * DEG_TO_RAD;
  const cosLat = Math.cos(lat);
  return {
    x: cosLat * Math.cos(lon),
    y: Math.sin(lat),
    z: cosLat * Math.sin(lon),
  };
}

/**
 * Convert J2000 Equatorial (RA in degrees [0, 360), Dec in degrees [-90, +90])
 * to a unit direction in the Y-up Ecliptic scene frame.
 */
export function equatorialDegToSceneDir(raDeg: number, decDeg: number): Vec3Dir {
  const ra = raDeg * DEG_TO_RAD;
  const dec = decDeg * DEG_TO_RAD;
  const cosDec = Math.cos(dec);

  const xEq = cosDec * Math.cos(ra);
  const yEq = cosDec * Math.sin(ra);
  const zEq = Math.sin(dec);

  // Rotate around +X (Vernal Equinox) from Equatorial to Ecliptic frame
  const xEcl = xEq;
  const yEcl = yEq * COS_EPS + zEq * SIN_EPS;
  const zEcl = -yEq * SIN_EPS + zEq * COS_EPS;

  // Map Ecliptic (xEcl, yEcl, zEcl) -> Y-up Scene (x, y, z)
  return {
    x: xEcl,
    y: zEcl,
    z: yEcl,
  };
}

/**
 * Convert J2000 Equatorial (RA, Dec) in degrees to Ecliptic (lon, lat) in degrees.
 */
export function equatorialDegToEclipticDeg(raDeg: number, decDeg: number): EclipticCoordsDeg {
  const dir = equatorialDegToSceneDir(raDeg, decDeg);
  const latDeg = Math.asin(Math.max(-1, Math.min(1, dir.y))) * RAD_TO_DEG;
  const lonDeg = normalizeDeg360(Math.atan2(dir.z, dir.x) * RAD_TO_DEG);
  return { lonDeg, latDeg };
}

/**
 * Convert IAU J2000 Galactic longitude/latitude (l, b in degrees) to
 * J2000 Equatorial (RA, Dec in degrees).
 */
export function galacticDegToEquatorialDeg(lDeg: number, bDeg: number): EquatorialCoordsDeg {
  const l = lDeg * DEG_TO_RAD;
  const b = bDeg * DEG_TO_RAD;
  const sinB = Math.sin(b);
  const cosB = Math.cos(b);
  const dl = L_NCP_RAD - l;
  const cosDl = Math.cos(dl);
  const sinDl = Math.sin(dl);

  const sinDec = Math.max(-1, Math.min(1, sinB * SIN_NGP_DEC + cosB * COS_NGP_DEC * cosDl));
  const decRad = Math.asin(sinDec);

  const y = cosB * sinDl;
  const x = sinB * COS_NGP_DEC - cosB * SIN_NGP_DEC * cosDl;
  const raDeg = normalizeDeg360((NGP_RA_RAD + Math.atan2(y, x)) * RAD_TO_DEG);
  const decDeg = decRad * RAD_TO_DEG;

  return { raDeg, decDeg };
}

/**
 * Convert IAU J2000 Galactic (l, b in degrees) directly to a unit direction in
 * the Y-up Ecliptic scene frame.
 */
export function galacticDegToSceneDir(lDeg: number, bDeg: number): Vec3Dir {
  const { raDeg, decDeg } = galacticDegToEquatorialDeg(lDeg, bDeg);
  return equatorialDegToSceneDir(raDeg, decDeg);
}

/** Format an angle in degrees as Right Ascension hours (e.g. `18h` or `17h46m`). */
export function formatRaHours(raDeg: number, includeMinutes = false): string {
  const norm = normalizeDeg360(raDeg);
  const totalMinutes = Math.round((norm / 15) * 60);
  const hours = Math.floor(totalMinutes / 60) % 24;
  const minutes = totalMinutes % 60;
  if (!includeMinutes || minutes === 0) {
    return `${hours}h`;
  }
  return `${hours}h${String(minutes).padStart(2, '0')}m`;
}

/** Format a Declination angle in degrees with explicit sign (e.g. `+30°`, `0°`, `−60°`). */
export function formatDecDeg(decDeg: number): string {
  const rounded = Math.round(decDeg);
  if (rounded === 0) return '0°';
  return rounded > 0 ? `+${rounded}°` : `−${Math.abs(rounded)}°`;
}

function buildCelestialSphereMarkers(): CelestialSphereMarkerMeta[] {
  const markers: CelestialSphereMarkerMeta[] = [];

  // 1. Right Ascension hour markers along the Celestial Equator (every 2h)
  for (let hour = 0; hour < 24; hour += 2) {
    const raDeg = hour * 15;
    if (hour === 0) {
      markers.push({
        id: 'equinox-vernal',
        kind: 'equinox',
        label: '0h ♈',
        sublabel: 'Vernal Equinox',
        dir: equatorialDegToSceneDir(0, 0),
      });
    } else {
      markers.push({
        id: `ra-${hour}h`,
        kind: 'ra',
        label: `${hour}h`,
        dir: equatorialDegToSceneDir(raDeg, 0),
      });
    }
  }

  // 2. Declination parallel labels placed along the 0h and 12h primary colures
  for (const decDeg of [-60, -30, 30, 60]) {
    const label = formatDecDeg(decDeg);
    markers.push({
      id: `dec-0h-${decDeg}`,
      kind: 'dec',
      label,
      dir: equatorialDegToSceneDir(0, decDeg),
    });
    markers.push({
      id: `dec-12h-${decDeg}`,
      kind: 'dec',
      label,
      dir: equatorialDegToSceneDir(180, decDeg),
    });
  }

  // 3. Celestial Poles (J2000 Earth rotational axis projection)
  markers.push({
    id: 'pole-ncp',
    kind: 'pole',
    label: 'NCP +90°',
    sublabel: 'Polaris Axis',
    dir: equatorialDegToSceneDir(0, 90),
  });
  markers.push({
    id: 'pole-scp',
    kind: 'pole',
    label: 'SCP −90°',
    sublabel: 'South Celestial Pole',
    dir: equatorialDegToSceneDir(0, -90),
  });

  // 4. Galactic Frame Landmarks (showing Solar System orientation in the Milky Way)
  markers.push({
    id: 'gal-center',
    kind: 'galactic',
    label: 'Galactic Center',
    sublabel: 'Sgr A* · l=0° b=0°',
    dir: galacticDegToSceneDir(0, 0),
  });
  markers.push({
    id: 'gal-apex',
    kind: 'galactic',
    label: 'Solar Orbit Direction',
    sublabel: 'l=90° · ~230 km/s',
    dir: galacticDegToSceneDir(90, 0),
  });
  markers.push({
    id: 'gal-anticenter',
    kind: 'galactic',
    label: 'Galactic Anticenter',
    sublabel: 'l=180° b=0°',
    dir: galacticDegToSceneDir(180, 0),
  });
  markers.push({
    id: 'gal-l270',
    kind: 'galactic',
    label: 'l=270°',
    sublabel: 'Galactic Equator',
    dir: galacticDegToSceneDir(270, 0),
  });
  markers.push({
    id: 'gal-ngp',
    kind: 'galactic',
    label: 'NGP b=+90°',
    sublabel: '60.2° to Ecliptic',
    dir: galacticDegToSceneDir(0, 90),
  });
  markers.push({
    id: 'gal-sgp',
    kind: 'galactic',
    label: 'SGP b=−90°',
    sublabel: 'South Galactic Pole',
    dir: galacticDegToSceneDir(0, -90),
  });

  return markers;
}

/** Precomputed immutable catalog of RA/Dec & Galactic markers on the celestial sphere. */
export const CELESTIAL_SPHERE_MARKERS: readonly CelestialSphereMarkerMeta[] =
  buildCelestialSphereMarkers();
