import { computeKeplerianState, StarSystemData } from '../data/systems';

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const TWO_PI = Math.PI * 2;

export const EARTH_RADIUS_KM = 6371.0;
export const EARTH_MOON_MEAN_DISTANCE_KM = 384400.0;
export const EARTH_SURFACE_GRAVITY_MS2 = 9.80665;
export const MOON_SURFACE_GRAVITY_MS2 = 1.62;
export const J2000_EPOCH_UTC_MS = Date.UTC(2000, 0, 1, 12, 0, 0);
/** Apollo 11 first step on the Moon: ~02:56 UTC on 21 July 1969. */
export const APOLLO11_FIRST_STEP_UTC_MS = Date.UTC(1969, 6, 21, 2, 56, 0);
export const APOLLO11_FIRST_STEP_SIM_DAYS =
  (APOLLO11_FIRST_STEP_UTC_MS - J2000_EPOCH_UTC_MS) / 86_400_000;

/**
 * Computes real lunar & opposite Earth illuminated fraction at any UTC timestamp
 * using Meeus Ch. 47/48 mean elongation and equation of center (zero external libs).
 */
export function computeRealEarthLitFractionAtUtcMs(utcMs: number): number {
  const daysFromJ2000 = (utcMs - J2000_EPOCH_UTC_MS) / 86_400_000;
  const t = daysFromJ2000 / 36_525;
  const normDeg = (deg: number) => ((deg % 360) + 360) % 360;
  const dDeg = normDeg(297.8501921 + 445_267.1114034 * t);
  const mDeg = normDeg(357.5291092 + 35_999.0502909 * t);
  const mpDeg = normDeg(134.9633964 + 477_198.8675055 * t);
  const phaseAngleDeg =
    180 -
    dDeg -
    6.289 * Math.sin(mpDeg * DEG_TO_RAD) +
    2.1 * Math.sin(mDeg * DEG_TO_RAD) -
    1.274 * Math.sin((2 * dDeg - mpDeg) * DEG_TO_RAD) -
    0.658 * Math.sin(2 * dDeg * DEG_TO_RAD);
  const moonLit = clamp((1 + Math.cos(phaseAngleDeg * DEG_TO_RAD)) * 0.5, 0, 1);
  return clamp(1 - moonLit, 0, 1);
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Formats the date label shown in SurfaceWalkHud so it always matches the sky actually rendered. */
export function formatSurfaceSkyDateLabel(
  simDays: number,
  apollo11LightActive: boolean,
  apolloDateLabel: string
): string {
  if (apollo11LightActive) {
    return apolloDateLabel;
  }
  const dt = new Date(J2000_EPOCH_UTC_MS + simDays * 86_400_000);
  const day = dt.getUTCDate();
  const mon = SHORT_MONTHS[dt.getUTCMonth()] ?? 'Jan';
  const yr = dt.getUTCFullYear();
  const hh = String(dt.getUTCHours()).padStart(2, '0');
  const mm = String(dt.getUTCMinutes()).padStart(2, '0');
  return `${day} ${mon} ${yr} · ${hh}:${mm} UTC`;
}

export interface Vec3Tuple {
  x: number;
  y: number;
  z: number;
}

export interface LunarSurfaceSkyState {
  /** Unit vector from landing site toward the Sun in local scene axes (+X East, +Y Up, +Z South). */
  sunDirLocal: Vec3Tuple;
  /** Sun elevation above local tangent horizon in degrees (-90..+90). */
  sunElevationDeg: number;
  /** Sun compass azimuth clockwise from North in degrees [0..360). */
  sunAzimuthDeg: number;
  /** Unit vector from landing site toward Earth in local scene axes (+X East, +Y Up, +Z South). */
  earthDirLocal: Vec3Tuple;
  /** Angular diameter of Earth as seen from the lunar surface in degrees (~1.9 deg). */
  earthAngularDiameterDeg: number;
  /** Illuminated fraction of the Moon as seen from Earth (0..1). */
  moonLitFraction: number;
  /** Illuminated fraction of Earth as seen from the Moon (exact opposite phase = 1 - moonLitFraction). */
  earthLitFraction: number;
  /**
   * Unit vector pointing from Earth toward the Sun in local sky coordinates,
   * used to orient illumination on the Earth sphere in the lunar sky.
   */
  sunFromEarthDirLocal: Vec3Tuple;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Geometric horizon distance d = sqrt(2 * R * h + h^2) for a sphere of radius R and eye height h.
 * At h = 1.7 m on the Moon (R = 1,737,400 m), this is ~2,430.5 m (~2.43 km).
 */
export function computeHorizonDistanceMeters(bodyRadiusM: number, eyeHeightM: number): number {
  const safeR = Math.max(1, bodyRadiusM);
  const safeH = Math.max(0, eyeHeightM);
  return Math.sqrt(2 * safeR * safeH + safeH * safeH);
}

/**
 * Peak vertical height reached for an initial upward push velocity v0 under gravity g.
 */
export function computeJumpHeightMeters(upwardVelocityMs: number, gravityMs2: number): number {
  if (upwardVelocityMs <= 0 || gravityMs2 <= 0) return 0;
  return (upwardVelocityMs * upwardVelocityMs) / (2 * gravityMs2);
}

/**
 * Computes angular diameter of a spherical world of radiusKm at distanceKm in degrees.
 */
export function computeAngularDiameterDeg(radiusKm: number, distanceKm: number): number {
  const ratio = clamp(radiusKm / Math.max(1, distanceKm), 0, 0.999);
  return 2 * Math.asin(ratio) * RAD_TO_DEG;
}

/**
 * Transforms a unit direction vector from selenocentric near-side equatorial frame:
 *   +X = toward Earth (0°N, 0°E sub-Earth point)
 *   +Y = toward 90°E (lunar East at prime meridian)
 *   +Z = toward lunar North pole
 * into the local tangent horizon frame at (latDeg, lonDeg):
 *   scene +X = East, scene +Y = Up (zenith), scene +Z = South (-North)
 */
export function selenocentricToLocalScene(
  vec: Vec3Tuple,
  latDeg: number,
  lonDeg: number
): Vec3Tuple {
  const lat = latDeg * DEG_TO_RAD;
  const lon = lonDeg * DEG_TO_RAD;
  const cosLat = Math.cos(lat);
  const sinLat = Math.sin(lat);
  const cosLon = Math.cos(lon);
  const sinLon = Math.sin(lon);

  // Basis vectors in selenocentric equatorial frame:
  // East = (-sinLon, cosLon, 0)
  // Up   = (cosLat * cosLon, cosLat * sinLon, sinLat)
  // North = (-sinLat * cosLon, -sinLat * sinLon, cosLat)
  // South = -North = (sinLat * cosLon, sinLat * sinLon, -cosLat)
  const east = -sinLon * vec.x + cosLon * vec.y;
  const up = cosLat * cosLon * vec.x + cosLat * sinLon * vec.y + sinLat * vec.z;
  const south = sinLat * cosLon * vec.x + sinLat * sinLon * vec.y - cosLat * vec.z;

  const len = Math.hypot(east, up, south) || 1;
  return {
    x: east / len,
    y: up / len,
    z: south / len,
  };
}

/**
 * Computes the Sun direction, Earth direction, angular size (~1.9 deg),
 * and mutually opposite illumination phases for a lunar landing site at `simDays`.
 *
 * Uses the exact same Earth Keplerian orbit and Moon orbital period as `moonPhases.ts`
 * and `OrreryViewport.tsx`, keeping sky geometry consistent with the Solar System view.
 */
export function computeLunarSurfaceSkyState(
  system: StarSystemData,
  simDays: number,
  latDeg: number,
  lonDeg: number
): LunarSurfaceSkyState {
  const earth = system.planets.find((p) => p.id === 'earth') ?? system.planets[2] ?? system.planets[0];
  const moon = earth?.moons?.find((m) => m.id === 'moon') ?? earth?.moons?.[0];

  const kpEarth = computeKeplerianState(earth, simDays, system.starMassSolar);
  // Unit vector Earth -> Sun in Orrery world space (Sun is at origin)
  const esLen = Math.hypot(-kpEarth.x, -kpEarth.y, -kpEarth.z) || 1;
  const uEsX = -kpEarth.x / esLen;
  const uEsY = -kpEarth.y / esLen;
  const uEsZ = -kpEarth.z / esLen;

  // Unit vector Earth -> Moon in Orrery world space
  const moonPeriod = moon?.orbitalPeriodDays ?? 27.32;
  const moonInclRad = (moon?.inclinationDeg ?? 5.14) * DEG_TO_RAD;
  const moonAng = (simDays / moonPeriod) * TWO_PI;
  const emX = Math.cos(moonInclRad) * Math.cos(moonAng);
  const emY = Math.sin(moonInclRad);
  const emZ = -Math.cos(moonInclRad) * Math.sin(moonAng);
  const emLen = Math.hypot(emX, emY, emZ) || 1;
  const uEmX = emX / emLen;
  const uEmY = emY / emLen;
  const uEmZ = emZ / emLen;

  // Moon lit fraction from Earth: (1 - dot(u_ES, u_EM)) / 2
  // When u_EM == u_ES (Moon between Earth & Sun): dot = +1 -> Moon lit = 0 (New Moon), Earth lit = 1 (Full Earth)
  // When u_EM == -u_ES (Moon opposite Sun): dot = -1 -> Moon lit = 1 (Full Moon), Earth lit = 0 (New Earth)
  const cosElong = clamp(uEsX * uEmX + uEsY * uEmY + uEsZ * uEmZ, -1, 1);
  const moonLitFraction = clamp((1 - cosElong) * 0.5, 0, 1);
  const earthLitFraction = clamp(1 - moonLitFraction, 0, 1);

  // Build tidally locked selenocentric basis in Orrery world space:
  // Selenocentric +X (toward Earth) = -u_EM
  const selX_x = -uEmX;
  const selX_y = -uEmY;
  const selX_z = -uEmZ;

  // Lunar orbital pole ~ ecliptic +Y tilted slightly; cross(selX, upY) gives prograde East
  // Notice in Orrery space, prograde motion d(u_EM)/dt is along (-sin, 0, -cos) in XZ;
  // at u_EM = (+1, 0, 0), prograde velocity is (0, 0, -1). Since selX = (-1, 0, 0),
  // cross(North(+Y), selX) = cross((0,1,0), (-1,0,0)) = (0,0,+1) — lunar East (90 deg E)
  // is opposite the orbital trailing direction (lunar West / 90 deg W leads in orbit;
  // Mare Tranquillitatis at 23.47 E lies on the lunar eastern / waxing-lit hemisphere).
  // Wait: from Earth looking at Moon, East on the Moon (Mare Tranquillitatis) is illuminated FIRST
  // during Waxing phases! Let's verify: when Moon moves from New toward First Quarter (ang increases 0 -> +PI/2),
  // u_EM rotates toward (0,0,-1) while Sun is along u_ES. Let's compute selenocentric East directly from
  // orbit angular momentum pole N_pole = normalize(cross(u_EM, orbitalVel)):
  const dAng = 0.01;
  const nextX = Math.cos(moonInclRad) * Math.cos(moonAng + dAng);
  const nextY = Math.sin(moonInclRad);
  const nextZ = -Math.cos(moonInclRad) * Math.sin(moonAng + dAng);
  const vX = nextX - emX;
  const vY = nextY - emY;
  const vZ = nextZ - emZ;
  // Angular momentum pole H = u_EM x v (Wait: at ang=0, u_EM=(1,0,0), v=(0,0,-1) -> u_EM x v = (0,+1,0) = North!)
  let nX = uEmY * vZ - uEmZ * vY;
  let nY = uEmZ * vX - uEmX * vZ;
  let nZ = uEmX * vY - uEmY * vX;
  const nLen = Math.hypot(nX, nY, nZ) || 1;
  nX /= nLen;
  nY /= nLen;
  nZ /= nLen;

  // Selenocentric +Z (North) = N_pole
  const selZ_x = nX;
  const selZ_y = nY;
  const selZ_z = nZ;

  // Right-handed Selenocentric +Y (90 deg East): cross(North, EarthDir) = selZ x selX
  // Check at ang=0: selZ=(0,1,0), selX=(-1,0,0) -> (0,1,0) x (-1,0,0) = (0,0,+1).
  // Check First Quarter (Earth->Sun is at +X=(1,0,0), Moon moves to u_EM=(0,0,-1)):
  // Then selX = (0,0,+1), selZ=(0,1,0), selZ x selX = (+1,0,0) = Sun direction!
  // That means at First Quarter, the Sun is over +90°E (lunar East), lighting Mare Tranquillitatis (23°E) in morning!
  let selY_x = selZ_y * selX_z - selZ_z * selX_y;
  let selY_y = selZ_z * selX_x - selZ_x * selX_z;
  let selY_z = selZ_x * selX_y - selZ_y * selX_x;
  const yLen = Math.hypot(selY_x, selY_y, selY_z) || 1;
  selY_x /= yLen;
  selY_y /= yLen;
  selY_z /= yLen;

  // Project Sun direction (u_ES) into selenocentric (selX, selY, selZ)
  const sunSelenocentric: Vec3Tuple = {
    x: uEsX * selX_x + uEsY * selX_y + uEsZ * selX_z,
    y: uEsX * selY_x + uEsY * selY_y + uEsZ * selY_z,
    z: uEsX * selZ_x + uEsY * selZ_y + uEsZ * selZ_z,
  };

  // Earth is along selenocentric +X (1, 0, 0)
  const earthSelenocentric: Vec3Tuple = { x: 1, y: 0, z: 0 };

  const sunDirLocal = selenocentricToLocalScene(sunSelenocentric, latDeg, lonDeg);
  const earthDirLocal = selenocentricToLocalScene(earthSelenocentric, latDeg, lonDeg);

  // Elevation: asin(up)
  const sunElevationDeg = Math.asin(clamp(sunDirLocal.y, -1, 1)) * RAD_TO_DEG;
  // Azimuth clockwise from North (-Z): atan2(East, North) = atan2(x, -z)
  const sunAzimuthDeg = ((Math.atan2(sunDirLocal.x, -sunDirLocal.z) * RAD_TO_DEG) + 360) % 360;

  // Sun direction as seen from Earth (for shading Earth mesh in the lunar sky):
  // Essentially parallel to sunDirLocal because Earth-Sun (1 AU) >> Earth-Moon (384,400 km),
  // with exact phase vector dot(-earthDirLocal, sunFromEarthDirLocal) matching moonLitFraction:
  // Wait: illuminated fraction of Earth seen by lunar observer looking along earthDirLocal
  // is (1 + dot(-earthDirLocal, sunDirLocal)) / 2 = (1 - dot(earthDirLocal, sunDirLocal)) / 2?
  // Let's check! Look vector from Earth toward Moon is -earthDirLocal.
  // A sphere centered at Earth is lit by sunDirLocal. The side facing Moon has normal n_to_moon = -earthDirLocal.
  // Phase illumination of Earth seen from Moon = (1 + dot(n_to_moon, sunDirLocal)) / 2 = (1 - dot(earthDirLocal, sunDirLocal)) / 2?
  // Check at New Moon: Moon is between Earth & Sun -> Sun & Moon are in same direction from Earth,
  // so from Moon, Earth is in one direction (+X) and Sun is in the opposite (-X): dot(earthDir, sunDir) = -1 ->
  // (1 - (-1)) / 2 = 1.0 (Full Earth)!
  // Check at Full Moon: from Moon, Sun and Earth are in the SAME direction (+X): dot(earthDir, sunDir) = +1 ->
  // (1 - (+1)) / 2 = 0.0 (New Earth)!
  // That matches `earthLitFraction = 1 - moonLitFraction` identically!
  const sunFromEarthDirLocal = sunDirLocal;

  return {
    sunDirLocal,
    sunElevationDeg,
    sunAzimuthDeg,
    earthDirLocal,
    earthAngularDiameterDeg: computeAngularDiameterDeg(EARTH_RADIUS_KM, EARTH_MOON_MEAN_DISTANCE_KM),
    moonLitFraction,
    earthLitFraction,
    sunFromEarthDirLocal,
  };
}
