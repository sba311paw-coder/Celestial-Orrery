import { ActiveEclipseTelemetry } from './orbitalEvents';
import { CelestialBodyData, computeKeplerianState, MoonSpec, StarSystemData } from './systems';

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const TWO_PI = Math.PI * 2;

export type MoonPhaseName =
  | 'New Moon'
  | 'Waxing Crescent'
  | 'First Quarter'
  | 'Waxing Gibbous'
  | 'Full Moon'
  | 'Waning Gibbous'
  | 'Third Quarter'
  | 'Waning Crescent';

export interface MoonPhaseSnapshot {
  moon: MoonSpec;
  /** Illuminated fraction visible from the parent planet, 0 (New) to 1 (Full). */
  illumination: number;
  /** True when illuminated fraction is increasing toward Full Moon. */
  isWaxing: boolean;
  /** Continuous lunation angle in degrees [0, 360): 0 New, 90 First Qtr, 180 Full, 270 Third Qtr. */
  phaseCycleDeg: number;
  /** Astronomical phase name derived from illumination and waxing/waning direction. */
  phaseName: MoonPhaseName;
  /** Signed angle in radians [-PI, PI] relative to Planet->Sun vector in the horizontal plane (+PI/2 = CCW First Quarter). */
  sunRelativeAzimuthRad: number;
  /** Approximate synodic period in Earth days accounting for the parent planet's orbital motion. */
  synodicPeriodDays: number;
  /** Normalized orbit progression [0, 1) around parent planet. */
  orbitFraction: number;
  /** Active eclipse telemetry if this moon is currently in solar or lunar eclipse geometry. */
  activeEclipse: ActiveEclipseTelemetry | null;
}

export interface PlanetMoonPhasesSummary {
  planetId: string;
  planetName: string;
  starName: string;
  simDays: number;
  planetDistanceAU: number;
  moons: MoonPhaseSnapshot[];
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function classifyMoonPhase(illumination: number, isWaxing: boolean): MoonPhaseName {
  if (illumination <= 0.025) return 'New Moon';
  if (illumination >= 0.975) return 'Full Moon';
  if (illumination >= 0.44 && illumination <= 0.56) {
    return isWaxing ? 'First Quarter' : 'Third Quarter';
  }
  if (isWaxing) {
    return illumination < 0.44 ? 'Waxing Crescent' : 'Waxing Gibbous';
  }
  return illumination > 0.56 ? 'Waning Gibbous' : 'Waning Crescent';
}

function computeMoonOffsetVector(
  moon: MoonSpec,
  simDays: number
): { x: number; y: number; z: number } {
  const ang = (simDays / moon.orbitalPeriodDays) * TWO_PI;
  const inclRad = moon.inclinationDeg * DEG_TO_RAD;
  const cosIncl = Math.cos(inclRad);
  const sinIncl = Math.sin(inclRad);
  return {
    x: moon.orbitRadiusScene * cosIncl * Math.cos(ang),
    y: moon.orbitRadiusScene * sinIncl,
    z: -moon.orbitRadiusScene * cosIncl * Math.sin(ang),
  };
}

function computeSynodicPeriodDays(moonPeriodDays: number, planetPeriodDays: number): number {
  const denom = 1 / moonPeriodDays - 1 / planetPeriodDays;
  if (Math.abs(denom) < 1e-6) return Math.abs(moonPeriodDays);
  return Math.abs(1 / denom);
}

/**
 * Computes sun-relative moon phases for every moon orbiting a focused planet at `simDays`.
 * Uses the exact same 3D Keplerian planet + moon sub-pivot geometry as `OrreryViewport` and `orbitalEvents`.
 */
export function computePlanetMoonPhases(
  system: StarSystemData,
  planet: CelestialBodyData,
  simDays: number,
  activeEclipses: ActiveEclipseTelemetry[] = []
): PlanetMoonPhasesSummary | null {
  if (!planet.moons || planet.moons.length === 0) return null;

  const starMass = system.starMassSolar;
  const kpNow = computeKeplerianState(planet, simDays, starMass);

  // Unit vector from planet toward host star (star is at scene origin)
  const psx = -kpNow.x;
  const psy = -kpNow.y;
  const psz = -kpNow.z;
  const psLen = Math.hypot(psx, psy, psz) || 1;
  const uPsX = psx / psLen;
  const uPsY = psy / psLen;
  const uPsZ = psz / psLen;

  // Horizontal unit projection for top-down Sun-relative azimuth compass
  const psHorizLen = Math.hypot(uPsX, uPsZ) || 1;
  const hPsX = uPsX / psHorizLen;
  const hPsZ = uPsZ / psHorizLen;

  const moons: MoonPhaseSnapshot[] = planet.moons.map((moon) => {
    const pmNow = computeMoonOffsetVector(moon, simDays);
    const pmLen = Math.hypot(pmNow.x, pmNow.y, pmNow.z) || 1;
    const uPmX = pmNow.x / pmLen;
    const uPmY = pmNow.y / pmLen;
    const uPmZ = pmNow.z / pmLen;

    // dot(u_PS, u_PM): +1 when moon is directly sunward (New), -1 when opposite Sun (Full)
    const cosElong = clamp(uPsX * uPmX + uPsY * uPmY + uPsZ * uPmZ, -1, 1);
    const illumination = clamp((1 - cosElong) * 0.5, 0, 1);

    // Sample a tiny forward timestep to determine Waxing vs. Waning cleanly for both prograde and retrograde moons
    const dt = Math.min(0.02, Math.max(1e-4, Math.abs(moon.orbitalPeriodDays) * 0.002));
    const kpNext = computeKeplerianState(planet, simDays + dt, starMass);
    const psNextLen = Math.hypot(-kpNext.x, -kpNext.y, -kpNext.z) || 1;
    const uPsNextX = -kpNext.x / psNextLen;
    const uPsNextY = -kpNext.y / psNextLen;
    const uPsNextZ = -kpNext.z / psNextLen;

    const pmNext = computeMoonOffsetVector(moon, simDays + dt);
    const pmNextLen = Math.hypot(pmNext.x, pmNext.y, pmNext.z) || 1;
    const cosElongNext = clamp(
      (uPsNextX * pmNext.x + uPsNextY * pmNext.y + uPsNextZ * pmNext.z) / pmNextLen,
      -1,
      1
    );
    const illuminationNext = clamp((1 - cosElongNext) * 0.5, 0, 1);
    const isWaxing = illuminationNext >= illumination;

    const elongationDeg = Math.acos(cosElong) * RAD_TO_DEG;
    const phaseCycleDeg = isWaxing ? elongationDeg : (360 - elongationDeg) % 360;

    // Signed azimuth in horizontal plane: +PI/2 when prograde moon reaches First Quarter (9 o'clock)
    const pmHorizLen = Math.hypot(uPmX, uPmZ) || 1;
    const hPmX = uPmX / pmHorizLen;
    const hPmZ = uPmZ / pmHorizLen;
    const dotH = clamp(hPsX * hPmX + hPsZ * hPmZ, -1, 1);
    const crossY = hPsZ * hPmX - hPsX * hPmZ;
    const sunRelativeAzimuthRad = Math.atan2(crossY, dotH);

    const rawCycle = (simDays / moon.orbitalPeriodDays) % 1;
    const orbitFraction = rawCycle < 0 ? rawCycle + 1 : rawCycle;

    const matchedEclipse =
      activeEclipses.find((ev) => ev.planetId === planet.id && ev.moonId === moon.id) ?? null;

    return {
      moon,
      illumination,
      isWaxing,
      phaseCycleDeg,
      phaseName: classifyMoonPhase(illumination, isWaxing),
      sunRelativeAzimuthRad,
      synodicPeriodDays: computeSynodicPeriodDays(moon.orbitalPeriodDays, planet.orbitalPeriodDays),
      orbitFraction,
      activeEclipse: matchedEclipse,
    };
  });

  return {
    planetId: planet.id,
    planetName: planet.name,
    starName: system.star.name,
    simDays,
    planetDistanceAU: kpNow.distanceAU,
    moons,
  };
}
