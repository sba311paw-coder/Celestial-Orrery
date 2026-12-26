import {
  ApparentMotionTelemetry,
  CelestialBodyData,
  computeKeplerianState,
  evalPhysicalKeplerianPosAU,
  evaluateApparentRetrograde,
  StarSystemData,
} from './systems';
import {
  AU_IN_KM,
  computeMoonHillMetrics,
  computePlanetHillMetrics,
  computeStarHillMetrics,
} from './hillSphereMetrics';
import { computeLightTimeSeconds } from './lightTravelDelay';
import { detectSystemResonances } from './resonances';
import { computeSiderealPeriodDays, SOLAR_MASS_IN_EARTH } from './telemetryFormatters';
import {
  computeLagrangePathTelemetry,
  pickLagrangePathTargetPlanet,
  solveCr3bpLagrangePoints,
} from './lagrangePath';
import { computeHaloOrbitTelemetry } from './haloOrbits';
import { shareFileInApp } from '../native/viewEvent';
import type { LiveBodyTelemetry } from '../components/OrreryViewport';

export const ORBITAL_EXPORT_SCHEMA = 'celestial-orrery.keplerian-export.v1' as const;

// Standard gravitational parameter of the Sun: GM_sun in km^3 / s^2 (IAU 2015 nominal)
const GM_SUN_KM3_S2 = 1.3271244e11;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const J2000_JD = 2451545.0;
const J2000_UTC_MS = Date.UTC(2000, 0, 1, 12, 0, 0);

export type OrbitalPathSampleResolution = 0 | 36 | 72 | 180 | 360;

export type ExportBodyScope = 'system' | 'focused';

export interface OrbitalExportOptions {
  /** Whether to export all planets in the active system or only the currently focused body */
  scope: ExportBodyScope;
  /** Number of evenly-spaced eccentric-anomaly samples along each closed Keplerian orbit (0 omits path arrays) */
  pathSamplesPerOrbit: OrbitalPathSampleResolution;
  /** Include compressed 3D viewport scene coordinates alongside physical heliocentric AU coordinates */
  includeSceneCoordinates: boolean;
  /** Include natural satellite (moon) metadata, phase telemetry, and Hill metrics */
  includeMoons: boolean;
  /** Include detected mean-motion orbital resonances for the active system */
  includeResonances: boolean;
  /** Include CR3BP L1-L5 equilibrium coordinates, Jacobi constants, and halo orbit metrics */
  includeLagrangeAndHalo: boolean;
  /** Format serialized JSON with 2-space indentation */
  prettyPrint: boolean;
}

export const DEFAULT_ORBITAL_EXPORT_OPTIONS: OrbitalExportOptions = {
  scope: 'system',
  pathSamplesPerOrbit: 72,
  includeSceneCoordinates: true,
  includeMoons: true,
  includeResonances: true,
  includeLagrangeAndHalo: true,
  prettyPrint: true,
};

export interface Vec3Tuple {
  x: number;
  y: number;
  z: number;
}

export interface OrbitalPathSamplePoint {
  index: number;
  eccentricAnomalyDeg: number;
  trueAnomalyDeg: number;
  meanAnomalyDeg: number;
  heliocentricDistanceAU: number;
  orbitalSpeedKmS: number;
  physicalAU: [number, number, number];
  sceneUnits?: [number, number, number];
}

export interface ExportedMoonTelemetry {
  id: string;
  name: string;
  orbitalPeriodDays: number;
  rotationPeriodHours: number | null;
  inclinationDeg: number;
  retrogradeOrbit: boolean;
  orbitRadiusScene: number;
  instantaneousPhaseDeg: number;
  hillRadiusKm: number;
  rocheLobeKm: number;
  fluidRocheLimitKm: number;
}

export interface ExportedPlanetRecord {
  id: string;
  name: string;
  designation: string;
  kind: CelestialBodyData['kind'];
  spectralOrClass: string;
  inHabitableZone: boolean;
  physical: {
    radiusKm: number;
    massEarth: number;
    meanTempK: number;
    gravityG: number;
    axialTiltDeg: number;
    rotationPeriodHours: number;
    hasRings: boolean;
    moonCount: number;
  };
  keplerianElements: {
    semiMajorAxisAU: number;
    eccentricity: number;
    inclinationDeg: number;
    longitudeAscendingNodeDeg: number;
    argumentOfPeriapsisDeg: number;
    meanAnomalyAtJ2000Deg: number;
    orbitalPeriodDays: number;
    keplerThirdLawPeriodDays: number;
    meanMotionDegPerDay: number;
    meanMotionRadPerDay: number;
    periapsisAU: number;
    apoapsisAU: number;
    semiMinorAxisAU: number;
    semiLatusRectumAU: number;
    specificOrbitalEnergyKm2S2: number;
    specificAngularMomentumKm2S: number;
    meanOrbitalSpeedKmS: number;
    periapsisSpeedKmS: number;
    apoapsisSpeedKmS: number;
  };
  instantaneousTelemetry: {
    meanAnomalyDeg: number;
    eccentricAnomalyDeg: number;
    trueAnomalyDeg: number;
    heliocentricDistanceAU: number;
    heliocentricDistanceKm: number;
    orbitalSpeedKmS: number;
    lightTravelTimeSec: number;
    positionPhysicalAU: Vec3Tuple;
    velocityPhysicalKmS: Vec3Tuple;
    positionSceneUnits?: Vec3Tuple;
    apparentMotion: ApparentMotionTelemetry | null;
    transitPhaseNorm: number | null;
    gravitationalZones: {
      hillRadiusAU: number;
      hillRadiusKm: number;
      laplaceSoiRadiusAU: number;
      laplaceSoiRadiusKm: number;
      rocheLobeAU: number;
      rocheLobeKm: number;
      fluidRocheLimitKm: number;
      stabilityIntegrityPct: number;
    };
  };
  orbitalPath?: {
    sampleCount: number;
    closedLoop: boolean;
    samplingParameter: 'eccentricAnomaly';
    physicalUnits: 'AU';
    sceneUnitsIncluded: boolean;
    points: OrbitalPathSamplePoint[];
  };
  moons?: ExportedMoonTelemetry[];
}

export interface ExportedResonanceRecord {
  id: string;
  innerBodyId: string;
  innerBodyName: string;
  outerBodyId: string;
  outerBodyName: string;
  ratioLabel: string;
  p: number;
  q: number;
  actualPeriodRatio: number;
  deviationPct: number;
  isAdjacent: boolean;
}

export interface ExportedLagrangeAndHaloData {
  primaryBodyName: string;
  secondaryBodyId: string;
  secondaryBodyName: string;
  massRatioMu: number;
  isL4L5LinearlyStable: boolean;
  jacobiConstants: {
    L1: number;
    L2: number;
    L3: number;
    L4_L5: number;
  };
  starCenteredNormalizedPoints: {
    L1: { x: number; z: number };
    L2: { x: number; z: number };
    L3: { x: number; z: number };
    L4: { x: number; z: number };
    L5: { x: number; z: number };
  };
  collinearDistancesFromSecondaryKm: {
    L1: number;
    L2: number;
  };
  hillRadiusKm: number;
  haloOrbits: {
    L1: {
      periodDays: number;
      azAmplitudeKm: number;
      ayAmplitudeKm: number;
      axAmplitudeKm: number;
      characteristicSpeedMs: number;
      stationKeepingMsYr: number;
    };
    L2: {
      periodDays: number;
      azAmplitudeKm: number;
      ayAmplitudeKm: number;
      axAmplitudeKm: number;
      characteristicSpeedMs: number;
      stationKeepingMsYr: number;
    };
    L3: {
      periodDays: number;
      azAmplitudeKm: number;
      ayAmplitudeKm: number;
      axAmplitudeKm: number;
      characteristicSpeedMs: number;
      stationKeepingMsYr: number;
    };
  };
}

export interface OrbitalSystemExportPayload {
  schema: typeof ORBITAL_EXPORT_SCHEMA;
  exportedAtUtc: string;
  simulation: {
    epochUtc: string | null;
    epochSimDaysJ2000: number;
    julianDate: number;
    isPlaying: boolean;
    targetTimeScaleDaysPerSec: number;
    effectiveTimeScaleDaysPerSec: number;
    focusedBodyId: string | null;
    focusedMoonId: string | null;
    exportScope: ExportBodyScope;
    coordinateFrames: {
      physicalAU: string;
      velocityKmS: string;
      sceneUnits: string;
    };
  };
  system: {
    id: string;
    name: string;
    shortLabel: string;
    constellation: string;
    distanceLightYears: number;
    starMassSolar: number;
    starLuminositySolar: number;
    starTempK: number;
    habitableZoneAU: [number, number];
    heliosphereAU: {
      terminationShockAU: number;
      heliopauseAU: number;
    };
    planetCountTotal: number;
    planetCountExported: number;
  };
  star: {
    id: string;
    name: string;
    designation: string;
    spectralOrClass: string;
    radiusKm: number;
    massEarth: number;
    massSolar: number;
    meanTempK: number;
    gravityG: number;
    axialTiltDeg: number;
    rotationPeriodHours: number;
    galacticHillRadiusAU: number;
    fluidRocheLimitKm: number;
  };
  bodies: ExportedPlanetRecord[];
  resonances?: ExportedResonanceRecord[];
  lagrangeAndHalo?: ExportedLagrangeAndHaloData | null;
}

export interface BuildOrbitalExportInput {
  system: StarSystemData;
  simDays: number;
  isPlaying: boolean;
  targetTimeScaleDaysPerSec: number;
  effectiveTimeScaleDaysPerSec: number;
  focusedBodyId: string | null;
  focusedMoonId: string | null;
  liveTelemetry?: Record<string, LiveBodyTelemetry>;
  options?: Partial<OrbitalExportOptions>;
  exportedAt?: Date;
}

function roundNum(value: number, digits = 6): number {
  if (!Number.isFinite(value)) return 0;
  const factor = Math.pow(10, digits);
  return Math.round(value * factor) / factor;
}

function normalizeDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

function formatEpochUtcIso(simDays: number): string | null {
  const ms = J2000_UTC_MS + simDays * 86400000;
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return null;
  const year = date.getUTCFullYear();
  if (year < 1 || year > 9999) return null;
  return date.toISOString();
}

/**
 * Evaluates a single point along a body's Keplerian ellipse at eccentric anomaly E (radians)
 * in both physical heliocentric AU and compressed 3D viewport scene units.
 */
function sampleOrbitAtEccentricAnomaly(
  body: CelestialBodyData,
  eccentricAnomalyRad: number,
  starMassSolar: number,
  includeSceneCoordinates: boolean
): {
  trueAnomalyDeg: number;
  meanAnomalyDeg: number;
  heliocentricDistanceAU: number;
  orbitalSpeedKmS: number;
  physicalAU: [number, number, number];
  sceneUnits?: [number, number, number];
} {
  const e = Math.min(body.eccentricity, 0.85);
  const cosE = Math.cos(eccentricAnomalyRad);
  const sinE = Math.sin(eccentricAnomalyRad);
  const sqrtOneMinusE2 = Math.sqrt(Math.max(0, 1 - e * e));

  const trueAnomalyRad = Math.atan2(sqrtOneMinusE2 * sinE, cosE - e);
  const meanAnomalyRad = eccentricAnomalyRad - e * sinE;

  const iRad = body.inclinationDeg * DEG_TO_RAD;
  const omegaRad = body.argPeriapsisDeg * DEG_TO_RAD;
  const bigOmegaRad = body.longitudeAscendingNodeDeg * DEG_TO_RAD;

  const cosW = Math.cos(omegaRad);
  const sinW = Math.sin(omegaRad);
  const cosO = Math.cos(bigOmegaRad);
  const sinO = Math.sin(bigOmegaRad);
  const cosI = Math.cos(iRad);
  const sinI = Math.sin(iRad);

  // Physical AU coordinates in ecliptic Y-up heliocentric frame
  const a = body.semiMajorAxisAU;
  const xOrbPhys = a * (cosE - e);
  const zOrbPhys = a * sqrtOneMinusE2 * sinE;

  const x1Phys = xOrbPhys * cosW - zOrbPhys * sinW;
  const z1Phys = xOrbPhys * sinW + zOrbPhys * cosW;
  const y2Phys = z1Phys * sinI;
  const z2Phys = z1Phys * cosI;

  const px = x1Phys * cosO - z2Phys * sinO;
  const py = y2Phys;
  const pz = x1Phys * sinO + z2Phys * cosO;

  const rRealAU = Math.max(1e-6, a * (1 - e * cosE));
  const visVivaKmS =
    29.7847 * Math.sqrt(Math.max(0, starMassSolar * (2 / rRealAU - 1 / Math.max(1e-6, a))));

  let sceneUnits: [number, number, number] | undefined;
  if (includeSceneCoordinates) {
    const eVisual = Math.min(e, 0.28);
    const xOrbScene = body.orbitRadiusScene * (cosE - eVisual);
    const zOrbScene = body.orbitRadiusScene * Math.sqrt(Math.max(0, 1 - eVisual * eVisual)) * sinE;
    const x1Scene = xOrbScene * cosW - zOrbScene * sinW;
    const z1Scene = xOrbScene * sinW + zOrbScene * cosW;
    const y2Scene = z1Scene * sinI;
    const z2Scene = z1Scene * cosI;
    sceneUnits = [
      roundNum(x1Scene * cosO - z2Scene * sinO, 4),
      roundNum(y2Scene, 4),
      roundNum(x1Scene * sinO + z2Scene * cosO, 4),
    ];
  }

  return {
    trueAnomalyDeg: roundNum(normalizeDeg(trueAnomalyRad * RAD_TO_DEG), 4),
    meanAnomalyDeg: roundNum(normalizeDeg(meanAnomalyRad * RAD_TO_DEG), 4),
    heliocentricDistanceAU: roundNum(rRealAU, 6),
    orbitalSpeedKmS: roundNum(visVivaKmS, 4),
    physicalAU: [roundNum(px, 6), roundNum(py, 6), roundNum(pz, 6)],
    ...(sceneUnits ? { sceneUnits } : {}),
  };
}

/**
 * Computes instantaneous 3D heliocentric physical velocity vector (km/s) aligned with the
 * exact Keplerian tangent in the physical AU frame and scaled to the vis-viva orbital speed.
 */
function computePhysicalVelocityVectorKmS(
  body: CelestialBodyData,
  simDays: number,
  speedKmS: number
): Vec3Tuple {
  if (body.orbitalPeriodDays === 0 || body.semiMajorAxisAU <= 0 || speedKmS <= 0) {
    return { x: 0, y: 0, z: 0 };
  }
  const eps = Math.max(1e-5, Math.min(0.05, Math.abs(body.orbitalPeriodDays) * 0.0002));
  const prev = { x: 0, y: 0, z: 0 };
  const next = { x: 0, y: 0, z: 0 };
  evalPhysicalKeplerianPosAU(body, simDays - eps, prev);
  evalPhysicalKeplerianPosAU(body, simDays + eps, next);

  const dx = next.x - prev.x;
  const dy = next.y - prev.y;
  const dz = next.z - prev.z;
  const len = Math.hypot(dx, dy, dz);
  if (len <= 1e-12) {
    return { x: 0, y: 0, z: 0 };
  }
  const scale = speedKmS / len;
  return {
    x: roundNum(dx * scale, 4),
    y: roundNum(dy * scale, 4),
    z: roundNum(dz * scale, 4),
  };
}

function buildPlanetExportRecord(
  system: StarSystemData,
  body: CelestialBodyData,
  simDays: number,
  liveEntry: LiveBodyTelemetry | undefined,
  opts: OrbitalExportOptions
): ExportedPlanetRecord {
  const kep = computeKeplerianState(body, simDays, system.starMassSolar);
  const physPos = { x: 0, y: 0, z: 0 };
  evalPhysicalKeplerianPosAU(body, simDays, physPos);

  const e = Math.min(body.eccentricity, 0.85);
  const a = Math.max(1e-6, body.semiMajorAxisAU);
  const periapsisAU = a * (1 - e);
  const apoapsisAU = a * (1 + e);
  const semiMinorAxisAU = a * Math.sqrt(Math.max(0, 1 - e * e));
  const semiLatusRectumAU = a * (1 - e * e);

  const meanMotionDegPerDay = body.orbitalPeriodDays !== 0 ? 360 / body.orbitalPeriodDays : 0;
  const meanMotionRadPerDay = meanMotionDegPerDay * DEG_TO_RAD;
  const meanAnomalyDeg = normalizeDeg(body.meanAnomalyEpochDeg + meanMotionDegPerDay * simDays);
  const keplerThirdLawPeriodDays = computeSiderealPeriodDays(body, system.starMassSolar);

  const muKm3S2 = GM_SUN_KM3_S2 * Math.max(1e-6, system.starMassSolar + body.massEarth / SOLAR_MASS_IN_EARTH);
  const aKm = a * AU_IN_KM;
  const specificOrbitalEnergyKm2S2 = -muKm3S2 / (2 * aKm);
  const specificAngularMomentumKm2S = Math.sqrt(Math.max(0, muKm3S2 * aKm * (1 - e * e)));

  const meanOrbitalSpeedKmS =
    body.orbitalPeriodDays > 0
      ? (2 * Math.PI * aKm) / (body.orbitalPeriodDays * 86400)
      : 0;
  const periapsisSpeedKmS =
    29.7847 * Math.sqrt(Math.max(0, system.starMassSolar * (2 / Math.max(1e-6, periapsisAU) - 1 / a)));
  const apoapsisSpeedKmS =
    29.7847 * Math.sqrt(Math.max(0, system.starMassSolar * (2 / Math.max(1e-6, apoapsisAU) - 1 / a)));

  const velocityPhysicalKmS = computePhysicalVelocityVectorKmS(body, simDays, kep.velocityKmS);
  const apparentMotion = evaluateApparentRetrograde(system, body, simDays);
  const hillMetrics = computePlanetHillMetrics(system, body, kep.distanceAU);
  const lightTravelTimeSec = computeLightTimeSeconds(kep.distanceAU);

  let orbitalPath: ExportedPlanetRecord['orbitalPath'];
  if (opts.pathSamplesPerOrbit > 0) {
    const count = opts.pathSamplesPerOrbit;
    const points: OrbitalPathSamplePoint[] = [];
    for (let i = 0; i <= count; i++) {
      const E = (i / count) * Math.PI * 2;
      const sample = sampleOrbitAtEccentricAnomaly(
        body,
        E,
        system.starMassSolar,
        opts.includeSceneCoordinates
      );
      points.push({
        index: i,
        eccentricAnomalyDeg: roundNum((i / count) * 360, 4),
        trueAnomalyDeg: sample.trueAnomalyDeg,
        meanAnomalyDeg: sample.meanAnomalyDeg,
        heliocentricDistanceAU: sample.heliocentricDistanceAU,
        orbitalSpeedKmS: sample.orbitalSpeedKmS,
        physicalAU: sample.physicalAU,
        ...(sample.sceneUnits ? { sceneUnits: sample.sceneUnits } : {}),
      });
    }
    orbitalPath = {
      sampleCount: points.length,
      closedLoop: true,
      samplingParameter: 'eccentricAnomaly',
      physicalUnits: 'AU',
      sceneUnitsIncluded: opts.includeSceneCoordinates,
      points,
    };
  }

  let moons: ExportedMoonTelemetry[] | undefined;
  if (opts.includeMoons && body.moons && body.moons.length > 0) {
    moons = body.moons.map((moon, idx) => {
      const period = moon.orbitalPeriodDays;
      const rawPhaseRad = period !== 0 ? ((simDays / period) * Math.PI * 2 + idx * 1.1) : 0;
      const moonHill = computeMoonHillMetrics(body, moon);
      return {
        id: moon.id,
        name: moon.name,
        orbitalPeriodDays: moon.orbitalPeriodDays,
        rotationPeriodHours: moon.rotationPeriodHours ?? null,
        inclinationDeg: moon.inclinationDeg,
        retrogradeOrbit: moon.orbitalPeriodDays < 0,
        orbitRadiusScene: moon.orbitRadiusScene,
        instantaneousPhaseDeg: roundNum(normalizeDeg(rawPhaseRad * RAD_TO_DEG), 3),
        hillRadiusKm: roundNum(moonHill.hillRadiusKm, 2),
        rocheLobeKm: roundNum(moonHill.rocheLobeKm, 2),
        fluidRocheLimitKm: roundNum(moonHill.fluidRocheLimitKm, 2),
      };
    });
  }

  return {
    id: body.id,
    name: body.name,
    designation: body.designation,
    kind: body.kind,
    spectralOrClass: body.spectralOrClass,
    inHabitableZone: Boolean(body.inHabitableZone),
    physical: {
      radiusKm: body.radiusKm,
      massEarth: body.massEarth,
      meanTempK: body.meanTempK,
      gravityG: body.gravityG,
      axialTiltDeg: body.axialTiltDeg,
      rotationPeriodHours: body.rotationPeriodHours,
      hasRings: Boolean(body.rings),
      moonCount: body.moons?.length ?? 0,
    },
    keplerianElements: {
      semiMajorAxisAU: body.semiMajorAxisAU,
      eccentricity: body.eccentricity,
      inclinationDeg: body.inclinationDeg,
      longitudeAscendingNodeDeg: body.longitudeAscendingNodeDeg,
      argumentOfPeriapsisDeg: body.argPeriapsisDeg,
      meanAnomalyAtJ2000Deg: body.meanAnomalyEpochDeg,
      orbitalPeriodDays: body.orbitalPeriodDays,
      keplerThirdLawPeriodDays: roundNum(keplerThirdLawPeriodDays, 4),
      meanMotionDegPerDay: roundNum(meanMotionDegPerDay, 6),
      meanMotionRadPerDay: roundNum(meanMotionRadPerDay, 8),
      periapsisAU: roundNum(periapsisAU, 6),
      apoapsisAU: roundNum(apoapsisAU, 6),
      semiMinorAxisAU: roundNum(semiMinorAxisAU, 6),
      semiLatusRectumAU: roundNum(semiLatusRectumAU, 6),
      specificOrbitalEnergyKm2S2: roundNum(specificOrbitalEnergyKm2S2, 4),
      specificAngularMomentumKm2S: roundNum(specificAngularMomentumKm2S, 2),
      meanOrbitalSpeedKmS: roundNum(meanOrbitalSpeedKmS, 4),
      periapsisSpeedKmS: roundNum(periapsisSpeedKmS, 4),
      apoapsisSpeedKmS: roundNum(apoapsisSpeedKmS, 4),
    },
    instantaneousTelemetry: {
      meanAnomalyDeg: roundNum(meanAnomalyDeg, 4),
      eccentricAnomalyDeg: roundNum(normalizeDeg(kep.eccentricAnomalyRad * RAD_TO_DEG), 4),
      trueAnomalyDeg: roundNum(normalizeDeg(kep.trueAnomalyRad * RAD_TO_DEG), 4),
      heliocentricDistanceAU: roundNum(kep.distanceAU, 6),
      heliocentricDistanceKm: roundNum(kep.distanceAU * AU_IN_KM, 1),
      orbitalSpeedKmS: roundNum(kep.velocityKmS, 4),
      lightTravelTimeSec: roundNum(lightTravelTimeSec, 3),
      positionPhysicalAU: {
        x: roundNum(physPos.x, 6),
        y: roundNum(physPos.y, 6),
        z: roundNum(physPos.z, 6),
      },
      velocityPhysicalKmS,
      ...(opts.includeSceneCoordinates
        ? {
            positionSceneUnits: {
              x: roundNum(kep.x, 4),
              y: roundNum(kep.y, 4),
              z: roundNum(kep.z, 4),
            },
          }
        : {}),
      apparentMotion,
      transitPhaseNorm: liveEntry?.transitPhaseNorm ?? null,
      gravitationalZones: {
        hillRadiusAU: roundNum(hillMetrics.hillRadiusAU, 6),
        hillRadiusKm: roundNum(hillMetrics.hillRadiusKm, 1),
        laplaceSoiRadiusAU: roundNum(hillMetrics.soiRadiusAU, 6),
        laplaceSoiRadiusKm: roundNum(hillMetrics.soiRadiusKm, 1),
        rocheLobeAU: roundNum(hillMetrics.rocheLobeAU, 6),
        rocheLobeKm: roundNum(hillMetrics.rocheLobeKm, 1),
        fluidRocheLimitKm: roundNum(hillMetrics.fluidRocheLimitKm, 1),
        stabilityIntegrityPct: roundNum(hillMetrics.stabilityIntegrityPct, 2),
      },
    },
    ...(orbitalPath ? { orbitalPath } : {}),
    ...(moons ? { moons } : {}),
  };
}

function buildLagrangeAndHaloExport(
  system: StarSystemData,
  focusedBodyId: string | null
): ExportedLagrangeAndHaloData | null {
  const secondary = pickLagrangePathTargetPlanet(system, focusedBodyId);
  if (!secondary) return null;

  const lagrangeTelemetry = computeLagrangePathTelemetry(system, secondary);
  const cr3bp = solveCr3bpLagrangePoints(lagrangeTelemetry.muPhys);
  const haloTelemetry = computeHaloOrbitTelemetry(system, secondary);

  return {
    primaryBodyName: lagrangeTelemetry.primaryName,
    secondaryBodyId: secondary.id,
    secondaryBodyName: secondary.name,
    massRatioMu: lagrangeTelemetry.muPhys,
    isL4L5LinearlyStable: lagrangeTelemetry.isL4L5Stable,
    jacobiConstants: {
      L1: roundNum(cr3bp.jacobi.l1, 6),
      L2: roundNum(cr3bp.jacobi.l2, 6),
      L3: roundNum(cr3bp.jacobi.l3, 6),
      L4_L5: roundNum(cr3bp.jacobi.l45, 6),
    },
    starCenteredNormalizedPoints: {
      L1: { x: roundNum(cr3bp.l1.x, 6), z: roundNum(cr3bp.l1.z, 6) },
      L2: { x: roundNum(cr3bp.l2.x, 6), z: roundNum(cr3bp.l2.z, 6) },
      L3: { x: roundNum(cr3bp.l3.x, 6), z: roundNum(cr3bp.l3.z, 6) },
      L4: { x: roundNum(cr3bp.l4.x, 6), z: roundNum(cr3bp.l4.z, 6) },
      L5: { x: roundNum(cr3bp.l5.x, 6), z: roundNum(cr3bp.l5.z, 6) },
    },
    collinearDistancesFromSecondaryKm: {
      L1: roundNum(lagrangeTelemetry.l1DistanceKm, 1),
      L2: roundNum(lagrangeTelemetry.l2DistanceKm, 1),
    },
    hillRadiusKm: roundNum(haloTelemetry.hillRadiusKm, 1),
    haloOrbits: {
      L1: {
        periodDays: roundNum(haloTelemetry.points.L1.periodDays, 3),
        azAmplitudeKm: roundNum(haloTelemetry.points.L1.azAmplitudeKm, 1),
        ayAmplitudeKm: roundNum(haloTelemetry.points.L1.ayAmplitudeKm, 1),
        axAmplitudeKm: roundNum(haloTelemetry.points.L1.axAmplitudeKm, 1),
        characteristicSpeedMs: roundNum(haloTelemetry.points.L1.characteristicSpeedMs, 2),
        stationKeepingMsYr: roundNum(haloTelemetry.points.L1.stationKeepingMsYr, 2),
      },
      L2: {
        periodDays: roundNum(haloTelemetry.points.L2.periodDays, 3),
        azAmplitudeKm: roundNum(haloTelemetry.points.L2.azAmplitudeKm, 1),
        ayAmplitudeKm: roundNum(haloTelemetry.points.L2.ayAmplitudeKm, 1),
        axAmplitudeKm: roundNum(haloTelemetry.points.L2.axAmplitudeKm, 1),
        characteristicSpeedMs: roundNum(haloTelemetry.points.L2.characteristicSpeedMs, 2),
        stationKeepingMsYr: roundNum(haloTelemetry.points.L2.stationKeepingMsYr, 2),
      },
      L3: {
        periodDays: roundNum(haloTelemetry.points.L3.periodDays, 3),
        azAmplitudeKm: roundNum(haloTelemetry.points.L3.azAmplitudeKm, 1),
        ayAmplitudeKm: roundNum(haloTelemetry.points.L3.ayAmplitudeKm, 1),
        axAmplitudeKm: roundNum(haloTelemetry.points.L3.axAmplitudeKm, 1),
        characteristicSpeedMs: roundNum(haloTelemetry.points.L3.characteristicSpeedMs, 2),
        stationKeepingMsYr: roundNum(haloTelemetry.points.L3.stationKeepingMsYr, 2),
      },
    },
  };
}

/**
 * Builds the complete structured Keplerian orbital paths & live telemetry payload
 * for the active star system at the current simulation epoch.
 */
export function buildOrbitalSystemExportPayload(
  input: BuildOrbitalExportInput
): OrbitalSystemExportPayload {
  const opts: OrbitalExportOptions = {
    ...DEFAULT_ORBITAL_EXPORT_OPTIONS,
    ...input.options,
  };

  const { system, simDays, focusedBodyId, focusedMoonId, liveTelemetry } = input;
  const focusedPlanet = focusedBodyId
    ? system.planets.find((p) => p.id === focusedBodyId) ?? null
    : null;
  const effectiveScope: ExportBodyScope =
    opts.scope === 'focused' && focusedPlanet ? 'focused' : 'system';

  const targetPlanets =
    effectiveScope === 'focused' && focusedPlanet ? [focusedPlanet] : system.planets;

  const starHill = computeStarHillMetrics(system);

  const bodies = targetPlanets.map((planet) =>
    buildPlanetExportRecord(system, planet, simDays, liveTelemetry?.[planet.id], opts)
  );

  const resonances: ExportedResonanceRecord[] | undefined = opts.includeResonances
    ? detectSystemResonances(system, 2.5).map((r) => ({
        id: r.id,
        innerBodyId: r.innerBody.id,
        innerBodyName: r.innerBody.name,
        outerBodyId: r.outerBody.id,
        outerBodyName: r.outerBody.name,
        ratioLabel: r.ratioLabel,
        p: r.p,
        q: r.q,
        actualPeriodRatio: roundNum(r.actualRatio, 5),
        deviationPct: roundNum(r.deviationPct, 3),
        isAdjacent: r.isAdjacent,
      }))
    : undefined;

  const lagrangeAndHalo = opts.includeLagrangeAndHalo
    ? buildLagrangeAndHaloExport(system, focusedBodyId)
    : undefined;

  return {
    schema: ORBITAL_EXPORT_SCHEMA,
    exportedAtUtc: (input.exportedAt ?? new Date()).toISOString(),
    simulation: {
      epochUtc: formatEpochUtcIso(simDays),
      epochSimDaysJ2000: roundNum(simDays, 6),
      julianDate: roundNum(J2000_JD + simDays, 6),
      isPlaying: input.isPlaying,
      targetTimeScaleDaysPerSec: roundNum(input.targetTimeScaleDaysPerSec, 4),
      effectiveTimeScaleDaysPerSec: roundNum(input.effectiveTimeScaleDaysPerSec, 4),
      focusedBodyId,
      focusedMoonId,
      exportScope: effectiveScope,
      coordinateFrames: {
        physicalAU:
          'Heliocentric ecliptic right-handed Cartesian coordinates in Astronomical Units (Y-up orbital normal, X-Z reference plane).',
        velocityKmS:
          'Instantaneous 3D heliocentric orbital velocity vector in km/s aligned with the Keplerian ellipse tangent and scaled by the vis-viva equation.',
        sceneUnits:
          'Compressed 3D orrery viewport coordinates (logarithmic/aesthetic orbital radii with eccentricity capped at 0.28 for visual legibility).',
      },
    },
    system: {
      id: system.id,
      name: system.name,
      shortLabel: system.shortLabel,
      constellation: system.constellation,
      distanceLightYears: system.distanceLightYears,
      starMassSolar: system.starMassSolar,
      starLuminositySolar: system.starLuminositySolar,
      starTempK: system.starTempK,
      habitableZoneAU: [...system.habitableZoneAU] as [number, number],
      heliosphereAU: {
        terminationShockAU: system.heliosphere.terminationShockAU,
        heliopauseAU: system.heliosphere.heliopauseAU,
      },
      planetCountTotal: system.planets.length,
      planetCountExported: bodies.length,
    },
    star: {
      id: system.star.id,
      name: system.star.name,
      designation: system.star.designation,
      spectralOrClass: system.star.spectralOrClass,
      radiusKm: system.star.radiusKm,
      massEarth: system.star.massEarth,
      massSolar: system.starMassSolar,
      meanTempK: system.star.meanTempK,
      gravityG: system.star.gravityG,
      axialTiltDeg: system.star.axialTiltDeg,
      rotationPeriodHours: system.star.rotationPeriodHours,
      galacticHillRadiusAU: roundNum(starHill.hillRadiusAU, 2),
      fluidRocheLimitKm: roundNum(starHill.fluidRocheLimitKm, 1),
    },
    bodies,
    ...(resonances !== undefined ? { resonances } : {}),
    ...(lagrangeAndHalo !== undefined ? { lagrangeAndHalo } : {}),
  };
}

export function serializeOrbitalExport(
  payload: OrbitalSystemExportPayload,
  prettyPrint = true
): string {
  return prettyPrint ? JSON.stringify(payload, null, 2) : JSON.stringify(payload);
}

export function buildOrbitalExportFilename(
  systemId: string,
  epochLabel: string,
  focusedBodyId?: string | null,
  scope: ExportBodyScope = 'system'
): string {
  const safeSys = systemId.replace(/[^a-zA-Z0-9_-]/g, '-').toLowerCase();
  const safeEpoch = (epochLabel || 'snapshot').replace(/[^0-9A-Za-z_-]/g, '-');
  if (scope === 'focused' && focusedBodyId) {
    const safeBody = focusedBodyId.replace(/[^a-zA-Z0-9_-]/g, '-').toLowerCase();
    return `celestial-orrery-${safeSys}-${safeBody}-keplerian-${safeEpoch}.json`;
  }
  return `celestial-orrery-${safeSys}-keplerian-${safeEpoch}.json`;
}

export function buildOrbitalPdfFilename(
  systemId: string,
  epochLabel: string,
  focusedBodyId?: string | null,
  scope: ExportBodyScope = 'system'
): string {
  const safeSys = systemId.replace(/[^a-zA-Z0-9_-]/g, '-').toLowerCase();
  const safeEpoch = (epochLabel || 'snapshot').replace(/[^0-9A-Za-z_-]/g, '-');
  if (scope === 'focused' && focusedBodyId) {
    const safeBody = focusedBodyId.replace(/[^a-zA-Z0-9_-]/g, '-').toLowerCase();
    return `celestial-orrery-${safeSys}-${safeBody}-report-${safeEpoch}.pdf`;
  }
  return `celestial-orrery-${safeSys}-report-${safeEpoch}.pdf`;
}

export function formatExportByteSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Triggers a client-side JSON file download via Blob URL.
 */
export function triggerJsonFileDownload(jsonText: string, filename: string): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return false;
  }
  try {
    const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
    if (shareFileInApp(blob, filename)) return true;
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  } catch {
    return false;
  }
}
