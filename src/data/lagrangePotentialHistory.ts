import {
  computeCr3bpEffectivePotential,
  LAGRANGE_TARGET_IDS,
  LagrangeTargetId,
  solveCr3bpLagrangePoints,
} from './lagrangePath';
import { getOrbitalPlaneNormal } from './orbitalPhasing';
import { CelestialBodyData, StarSystemData } from './systems';

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const TWO_PI = Math.PI * 2;
const AU_KM = 149_597_870.7;
const SOLAR_MASS_IN_EARTH_MASSES = 332_946.0487;
const SQRT3_HALF = Math.sqrt(3) * 0.5;

/** Default number of orbits evaluated in the rolling historical sparkline window */
export const LAGRANGE_HISTORY_ORBITS = 100;

/**
 * Prime-interval sample count (319 intervals = 320 samples) prevents Nyquist aliasing
 * with 1:1, 2:1, 3:2, 4:3, and 5:2 orbital harmonics across the 100-orbit window.
 */
export const DEFAULT_LAGRANGE_HISTORY_SAMPLES = 320;

export type SparklineSignalMode = 'total' | 'nbody';

export interface LagrangePointSeriesSample {
  sampleIndex: number;
  orbitOffset: number;
  simDays: number;
  /** Instantaneous effective potential U_eff(L_k, t) in dimensionless CR3BP units */
  totalPotential: number;
  /** Deviation from circular CR3BP equilibrium potential: U_eff(t) - U_0(L_k) */
  totalDeltaU: number;
  /** Pure N-body third-body disturbing potential shift (excluding target planet eccentricity) */
  nbodyDeltaU: number;
  /** Target planet eccentricity breathing potential shift */
  eccentricityDeltaU: number;
  /** Relative total potential deviation in parts per million (ppm) */
  totalDeltaPpm: number;
  /** Relative N-body potential deviation in parts per million (ppm) */
  nbodyDeltaPpm: number;
  /** ID of the perturbing planet producing the strongest gravitational shift at this L-point */
  dominantPerturberId: string | null;
  dominantPerturberName: string | null;
  dominantPerturberColor: string | null;
  dominantPerturberDistAU: number | null;
  dominantPerturberAngleDeg: number | null;
}

export interface LagrangePointSparklineSeries {
  pointId: LagrangeTargetId;
  color: string;
  stabilityLabel: 'Stable Well' | 'Unstable Saddle';
  isStable: boolean;
  /** Reference circular CR3BP effective potential U_0 = -Omega(L_k) */
  basePotential: number;
  /** Reference circular CR3BP Jacobi constant C_J = 2 * Omega(L_k) */
  baseJacobiC: number;
  samples: LagrangePointSeriesSample[];
  minTotalDeltaU: number;
  maxTotalDeltaU: number;
  minNbodyDeltaU: number;
  maxNbodyDeltaU: number;
  /** Sample index with the largest |totalDeltaU| excursion over the 100 orbits */
  peakTotalIndex: number;
  /** Sample index with the largest |nbodyDeltaU| planetary perturbation over the 100 orbits */
  peakNbodyIndex: number;
  /** Root-mean-square total perturbation amplitude in ppm */
  rmsTotalPpm: number;
  /** Root-mean-square N-body perturbation amplitude in ppm */
  rmsNbodyPpm: number;
}

export interface SnapshotPlanetPosition {
  id: string;
  name: string;
  color: string;
  isTarget: boolean;
  semiMajorAxisAU: number;
  radiusAU: number;
  longitudeDeg: number;
  /** Log-compressed radial coordinate in [0.22, 0.94] for crisp polar mini-orrery plotting */
  dialRadius: number;
}

export interface EpochCorrelationSnapshot {
  sampleIndex: number;
  orbitOffset: number;
  simDays: number;
  targetRadiusAU: number;
  targetTrueAnomalyDeg: number;
  targetLongitudeDeg: number;
  orbitalPhaseLabel: 'Periapsis' | 'Outbound' | 'Apoapsis' | 'Inbound';
  planets: SnapshotPlanetPosition[];
  lagrangeCoords: Record<
    LagrangeTargetId,
    {
      longitudeDeg: number;
      dialRadius: number;
      xAU: number;
      zAU: number;
    }
  >;
}

export interface LagrangePotentialHistoryData {
  systemId: string;
  systemName: string;
  starName: string;
  starColor: string;
  targetPlanetId: string;
  targetPlanetName: string;
  targetPlanetColor: string;
  targetPeriodDays: number;
  targetEccentricity: number;
  targetSemiMajorAxisAU: number;
  orbitalVelocityKmS: number;
  muPhys: number;
  isL4L5Stable: boolean;
  orbitSpan: number;
  anchorSimDays: number;
  sampleCount: number;
  perturberCount: number;
  seriesByPoint: Record<LagrangeTargetId, LagrangePointSparklineSeries>;
  seriesList: LagrangePointSparklineSeries[];
  snapshots: EpochCorrelationSnapshot[];
  /** Overall peak perturbation event across all 5 Lagrange points (total mode) */
  globalPeakTotal: { pointId: LagrangeTargetId; sampleIndex: number; absDeltaPpm: number };
  /** Overall peak planetary conjunction perturbation across all 5 Lagrange points (nbody mode) */
  globalPeakNbody: { pointId: LagrangeTargetId; sampleIndex: number; absDeltaPpm: number };
}

export const LAGRANGE_SPARKLINE_COLORS: Record<LagrangeTargetId, string> = {
  L1: '#38bdf8', // Sky cyan (inner collinear saddle)
  L2: '#fbbf24', // Telemetry amber (outer collinear saddle)
  L3: '#fb7185', // Coral rose (far-side collinear saddle)
  L4: '#34d399', // Emerald (leading Trojan stable well)
  L5: '#2dd4bf', // Teal (trailing Trojan stable well)
};

interface PhysicalHelioPos {
  x: number;
  y: number;
  z: number;
  rAU: number;
  trueAnomalyRad: number;
  longitudeDeg: number;
}

/**
 * Evaluates true physical 3D heliocentric coordinates in Astronomical Units (AU)
 * using full Keplerian orbital elements (uncompressed eccentricity for exact ER3BP/N-body physics).
 */
export function evalPhysicalHeliocentricAU(
  body: CelestialBodyData,
  simDays: number,
  out: PhysicalHelioPos
): PhysicalHelioPos {
  const a = Math.max(1e-5, body.semiMajorAxisAU);
  const period = Math.max(1e-4, body.orbitalPeriodDays);
  const e = Math.min(Math.max(0, body.eccentricity), 0.92);

  const n = TWO_PI / period;
  const M0 = body.meanAnomalyEpochDeg * DEG_TO_RAD;
  const M = (((M0 + n * simDays) % TWO_PI) + TWO_PI) % TWO_PI;

  let E = M + e * Math.sin(M);
  for (let i = 0; i < 6; i++) {
    const f = E - e * Math.sin(E) - M;
    const fp = 1 - e * Math.cos(E);
    E -= f / Math.max(1e-8, fp);
  }

  const cosE = Math.cos(E);
  const sinE = Math.sin(E);
  const sqrtOneMinusE2 = Math.sqrt(Math.max(0, 1 - e * e));

  const xOrb = a * (cosE - e);
  const zOrb = a * sqrtOneMinusE2 * sinE;
  const rAU = Math.max(1e-6, a * (1 - e * cosE));
  const nu = (((Math.atan2(sqrtOneMinusE2 * sinE, cosE - e) % TWO_PI) + TWO_PI) % TWO_PI);

  const iRad = body.inclinationDeg * DEG_TO_RAD;
  const omegaRad = body.argPeriapsisDeg * DEG_TO_RAD;
  const bigOmegaRad = body.longitudeAscendingNodeDeg * DEG_TO_RAD;

  const cosW = Math.cos(omegaRad);
  const sinW = Math.sin(omegaRad);
  const cosO = Math.cos(bigOmegaRad);
  const sinO = Math.sin(bigOmegaRad);
  const cosI = Math.cos(iRad);
  const sinI = Math.sin(iRad);

  const x1 = xOrb * cosW - zOrb * sinW;
  const z1 = xOrb * sinW + zOrb * cosW;
  const y2 = z1 * sinI;
  const z2 = z1 * cosI;

  const x = x1 * cosO - z2 * sinO;
  const y = y2;
  const z = x1 * sinO + z2 * cosO;

  out.x = x;
  out.y = y;
  out.z = z;
  out.rAU = rAU;
  out.trueAnomalyRad = nu;
  out.longitudeDeg = ((((Math.atan2(z, x) * RAD_TO_DEG) % 360) + 360) % 360);
  return out;
}

function signedAngleDiffDeg(aDeg: number, bDeg: number): number {
  let diff = ((aDeg - bDeg + 540) % 360) - 180;
  if (diff <= -180) diff += 360;
  return diff;
}

function classifyOrbitalPhase(trueAnomalyDeg: number): 'Periapsis' | 'Outbound' | 'Apoapsis' | 'Inbound' {
  const deg = ((trueAnomalyDeg % 360) + 360) % 360;
  if (deg <= 35 || deg >= 325) return 'Periapsis';
  if (deg >= 145 && deg <= 215) return 'Apoapsis';
  return deg < 180 ? 'Outbound' : 'Inbound';
}

function computeDialRadius(rAU: number, minLogA: number, maxLogA: number): number {
  const safeR = Math.max(1e-4, rAU);
  const logR = Math.log10(safeR);
  const span = Math.max(0.25, maxLogA - minLogA);
  const t = Math.max(0, Math.min(1, (logR - minLogA) / span));
  return 0.22 + t * 0.7;
}

/**
 * Computes the time-evolution of L1–L5 effective potential values over the last `orbitSpan`
 * orbits (default 100 orbits) for the selected Star–Planet pair, incorporating both:
 * 1. ER3BP orbital eccentricity breathing (pulsating star–planet separation r(t))
 * 2. Exact 3D N-body third-body disturbing potentials from every other planet in the system
 *
 * Returns synchronized sparkline series for L1–L5 plus full planetary-position correlation
 * snapshots for every sample timestamp.
 */
export function computeLagrangePotentialHistory(
  system: StarSystemData,
  targetPlanet: CelestialBodyData,
  anchorSimDays: number,
  orbitSpan = LAGRANGE_HISTORY_ORBITS,
  sampleCount = DEFAULT_LAGRANGE_HISTORY_SAMPLES
): LagrangePotentialHistoryData {
  const safeOrbits = Math.max(1, orbitSpan);
  const safeSamples = Math.max(24, Math.min(600, Math.round(sampleCount)));
  const periodDays = Math.max(0.05, targetPlanet.orbitalPeriodDays);
  const aAU = Math.max(1e-4, targetPlanet.semiMajorAxisAU);
  const periodSec = periodDays * 86400;
  const orbitalVelocityKmS = (TWO_PI * aAU * AU_KM) / Math.max(1, periodSec);

  const starMassEarth = Math.max(1, system.starMassSolar * SOLAR_MASS_IN_EARTH_MASSES);
  const systemPrimaryTotalMassEarth = starMassEarth + targetPlanet.massEarth;
  const muPhys = Math.max(
    1e-9,
    Math.min(0.49, targetPlanet.massEarth / systemPrimaryTotalMassEarth)
  );

  const cr3bp = solveCr3bpLagrangePoints(muPhys);

  // CR3BP heliocentric radial & tangential multipliers for L1..L5
  const pointMeta: Record<
    LagrangeTargetId,
    {
      fRad: number;
      fTan: number;
      basePotential: number;
      baseJacobiC: number;
      isStable: boolean;
    }
  > = {
    L1: {
      fRad: cr3bp.baryX.l1 + muPhys,
      fTan: 0,
      basePotential: -computeCr3bpEffectivePotential(cr3bp.baryX.l1, 0, muPhys),
      baseJacobiC: cr3bp.jacobi.l1,
      isStable: false,
    },
    L2: {
      fRad: cr3bp.baryX.l2 + muPhys,
      fTan: 0,
      basePotential: -computeCr3bpEffectivePotential(cr3bp.baryX.l2, 0, muPhys),
      baseJacobiC: cr3bp.jacobi.l2,
      isStable: false,
    },
    L3: {
      fRad: cr3bp.baryX.l3 + muPhys,
      fTan: 0,
      basePotential: -computeCr3bpEffectivePotential(cr3bp.baryX.l3, 0, muPhys),
      baseJacobiC: cr3bp.jacobi.l3,
      isStable: false,
    },
    L4: {
      fRad: cr3bp.baryX.l4 + muPhys,
      fTan: SQRT3_HALF,
      basePotential: -computeCr3bpEffectivePotential(cr3bp.baryX.l4, SQRT3_HALF, muPhys),
      baseJacobiC: cr3bp.jacobi.l45,
      isStable: cr3bp.isL4L5Stable,
    },
    L5: {
      fRad: cr3bp.baryX.l5 + muPhys,
      fTan: -SQRT3_HALF,
      basePotential: -computeCr3bpEffectivePotential(cr3bp.baryX.l5, -SQRT3_HALF, muPhys),
      baseJacobiC: cr3bp.jacobi.l45,
      isStable: cr3bp.isL4L5Stable,
    },
  };

  // Precompute orbital plane normal for the target planet so L4/L5 lie strictly in its inclined orbital plane
  const planeNormal = getOrbitalPlaneNormal(targetPlanet, { x: 0, y: 1, z: 0 });
  const otherPlanets = system.planets.filter(
    (p) => p.id !== targetPlanet.id && p.orbitalPeriodDays > 0 && p.semiMajorAxisAU > 0
  );
  const otherMassRatios = otherPlanets.map((p) => p.massEarth / systemPrimaryTotalMassEarth);

  // Log-radial bounds for consistent polar mini-orrery scaling
  const allSemiMajorAxes = system.planets
    .map((p) => Math.max(1e-4, p.semiMajorAxisAU))
    .filter((v) => Number.isFinite(v));
  const minLogA = Math.log10(Math.min(...allSemiMajorAxes) * 0.72);
  const maxLogA = Math.log10(Math.max(...allSemiMajorAxes) * 1.28);

  const samplesByPoint: Record<LagrangeTargetId, LagrangePointSeriesSample[]> = {
    L1: new Array(safeSamples),
    L2: new Array(safeSamples),
    L3: new Array(safeSamples),
    L4: new Array(safeSamples),
    L5: new Array(safeSamples),
  };

  const snapshots: EpochCorrelationSnapshot[] = new Array(safeSamples);

  // Scratch vectors to avoid hot-loop object churn
  const targetPos: PhysicalHelioPos = {
    x: 0,
    y: 0,
    z: 0,
    rAU: aAU,
    trueAnomalyRad: 0,
    longitudeDeg: 0,
  };
  const otherPositions: PhysicalHelioPos[] = otherPlanets.map(() => ({
    x: 0,
    y: 0,
    z: 0,
    rAU: 1,
    trueAnomalyRad: 0,
    longitudeDeg: 0,
  }));

  const softeningAU = Math.max(1e-4, aAU * 0.015);
  const startSimDays = anchorSimDays - safeOrbits * periodDays;
  const totalSpanDays = safeOrbits * periodDays;

  for (let i = 0; i < safeSamples; i++) {
    const frac = safeSamples > 1 ? i / (safeSamples - 1) : 1;
    const orbitOffset = -safeOrbits + frac * safeOrbits;
    const simDays = startSimDays + frac * totalSpanDays;

    evalPhysicalHeliocentricAU(targetPlanet, simDays, targetPos);

    // Target planet unit radial & prograde tangential basis in its orbital plane
    const invR = 1 / Math.max(1e-6, targetPos.rAU);
    const urX = targetPos.x * invR;
    const urY = targetPos.y * invR;
    const urZ = targetPos.z * invR;

    // Prograde tangential vector: u_tan = u_r x n_plane (verified right-handed Y-up)
    let utX = urY * planeNormal.z - urZ * planeNormal.y;
    let utY = urZ * planeNormal.x - urX * planeNormal.z;
    let utZ = urX * planeNormal.y - urY * planeNormal.x;
    const utLen = Math.hypot(utX, utY, utZ);
    if (utLen > 1e-6) {
      utX /= utLen;
      utY /= utLen;
      utZ /= utLen;
    } else {
      utX = 0;
      utY = 0;
      utZ = 1;
    }

    // Evaluate all perturbing planets at this timestamp
    for (let j = 0; j < otherPlanets.length; j++) {
      evalPhysicalHeliocentricAU(otherPlanets[j], simDays, otherPositions[j]);
    }

    // ER3BP pulsating separation multiplier: a_p / r_p(t) - 1
    const eccFactor = aAU / Math.max(1e-6, targetPos.rAU) - 1;

    const lagrangeCoords = {} as EpochCorrelationSnapshot['lagrangeCoords'];

    for (const pointId of LAGRANGE_TARGET_IDS) {
      const meta = pointMeta[pointId];
      // Heliocentric 3D AU coordinates of L_k(t)
      const lx = targetPos.rAU * (meta.fRad * urX + meta.fTan * utX);
      const ly = targetPos.rAU * (meta.fRad * urY + meta.fTan * utY);
      const lz = targetPos.rAU * (meta.fRad * urZ + meta.fTan * utZ);
      const lRadAU = Math.hypot(lx, ly, lz);
      const lLonDeg = ((((Math.atan2(lz, lx) * RAD_TO_DEG) % 360) + 360) % 360);

      lagrangeCoords[pointId] = {
        longitudeDeg: lLonDeg,
        dialRadius: computeDialRadius(lRadAU, minLogA, maxLogA),
        xAU: lx,
        zAU: lz,
      };

      const eccentricityDeltaU = meta.basePotential * eccFactor;

      // Exact N-body third-body disturbing potential:
      // Delta U_j = -mu_j * a_p * (1 / |r_Lk - r_j| - (r_Lk . r_j) / r_j^3)
      let nbodyDeltaU = 0;
      let domIdx = -1;
      let domAbsContrib = -1;
      let domDistAU = 0;

      for (let j = 0; j < otherPlanets.length; j++) {
        const op = otherPositions[j];
        const dx = lx - op.x;
        const dy = ly - op.y;
        const dz = lz - op.z;
        const dist = Math.max(softeningAU, Math.hypot(dx, dy, dz));
        const rj = Math.max(1e-5, op.rAU);
        const dot = lx * op.x + ly * op.y + lz * op.z;
        const directTerm = 1 / dist;
        const indirectTerm = dot / (rj * rj * rj);
        const contrib = -otherMassRatios[j] * aAU * (directTerm - indirectTerm);
        nbodyDeltaU += contrib;

        const absC = Math.abs(contrib);
        if (absC > domAbsContrib) {
          domAbsContrib = absC;
          domIdx = j;
          domDistAU = dist;
        }
      }

      const totalDeltaU = eccentricityDeltaU + nbodyDeltaU;
      const totalPotential = meta.basePotential + totalDeltaU;
      const invAbsBase = 1 / Math.max(1e-6, Math.abs(meta.basePotential));

      const domPlanet = domIdx >= 0 ? otherPlanets[domIdx] : null;
      const domPos = domIdx >= 0 ? otherPositions[domIdx] : null;

      samplesByPoint[pointId][i] = {
        sampleIndex: i,
        orbitOffset,
        simDays,
        totalPotential,
        totalDeltaU,
        nbodyDeltaU,
        eccentricityDeltaU,
        totalDeltaPpm: totalDeltaU * invAbsBase * 1e6,
        nbodyDeltaPpm: nbodyDeltaU * invAbsBase * 1e6,
        dominantPerturberId: domPlanet ? domPlanet.id : null,
        dominantPerturberName: domPlanet ? domPlanet.name : null,
        dominantPerturberColor: domPlanet ? domPlanet.swatchColor : null,
        dominantPerturberDistAU: domPlanet ? domDistAU : null,
        dominantPerturberAngleDeg: domPos ? signedAngleDiffDeg(domPos.longitudeDeg, lLonDeg) : null,
      };
    }

    // Build compact planetary snapshot for the polar correlation dial
    const snapshotPlanets: SnapshotPlanetPosition[] = [
      {
        id: targetPlanet.id,
        name: targetPlanet.name,
        color: targetPlanet.swatchColor,
        isTarget: true,
        semiMajorAxisAU: targetPlanet.semiMajorAxisAU,
        radiusAU: targetPos.rAU,
        longitudeDeg: targetPos.longitudeDeg,
        dialRadius: computeDialRadius(targetPos.rAU, minLogA, maxLogA),
      },
      ...otherPlanets.map((op, j) => ({
        id: op.id,
        name: op.name,
        color: op.swatchColor,
        isTarget: false,
        semiMajorAxisAU: op.semiMajorAxisAU,
        radiusAU: otherPositions[j].rAU,
        longitudeDeg: otherPositions[j].longitudeDeg,
        dialRadius: computeDialRadius(otherPositions[j].rAU, minLogA, maxLogA),
      })),
    ];

    const targetTrueAnomalyDeg = targetPos.trueAnomalyRad * RAD_TO_DEG;
    snapshots[i] = {
      sampleIndex: i,
      orbitOffset,
      simDays,
      targetRadiusAU: targetPos.rAU,
      targetTrueAnomalyDeg,
      targetLongitudeDeg: targetPos.longitudeDeg,
      orbitalPhaseLabel: classifyOrbitalPhase(targetTrueAnomalyDeg),
      planets: snapshotPlanets,
      lagrangeCoords,
    };
  }

  // Aggregate series statistics and global peaks
  const seriesByPoint = {} as Record<LagrangeTargetId, LagrangePointSparklineSeries>;
  const seriesList: LagrangePointSparklineSeries[] = [];

  let globalPeakTotal = { pointId: 'L1' as LagrangeTargetId, sampleIndex: 0, absDeltaPpm: -1 };
  let globalPeakNbody = { pointId: 'L1' as LagrangeTargetId, sampleIndex: 0, absDeltaPpm: -1 };

  for (const pointId of LAGRANGE_TARGET_IDS) {
    const samples = samplesByPoint[pointId];
    const meta = pointMeta[pointId];
    let minTotalDeltaU = Infinity;
    let maxTotalDeltaU = -Infinity;
    let minNbodyDeltaU = Infinity;
    let maxNbodyDeltaU = -Infinity;
    let peakTotalIndex = 0;
    let peakTotalAbs = -1;
    let peakNbodyIndex = 0;
    let peakNbodyAbs = -1;
    let sumSqTotalPpm = 0;
    let sumSqNbodyPpm = 0;

    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      if (s.totalDeltaU < minTotalDeltaU) minTotalDeltaU = s.totalDeltaU;
      if (s.totalDeltaU > maxTotalDeltaU) maxTotalDeltaU = s.totalDeltaU;
      if (s.nbodyDeltaU < minNbodyDeltaU) minNbodyDeltaU = s.nbodyDeltaU;
      if (s.nbodyDeltaU > maxNbodyDeltaU) maxNbodyDeltaU = s.nbodyDeltaU;

      const absTot = Math.abs(s.totalDeltaPpm);
      const absNb = Math.abs(s.nbodyDeltaPpm);
      sumSqTotalPpm += s.totalDeltaPpm * s.totalDeltaPpm;
      sumSqNbodyPpm += s.nbodyDeltaPpm * s.nbodyDeltaPpm;

      if (absTot > peakTotalAbs) {
        peakTotalAbs = absTot;
        peakTotalIndex = i;
      }
      if (absNb > peakNbodyAbs) {
        peakNbodyAbs = absNb;
        peakNbodyIndex = i;
      }
    }

    if (peakTotalAbs > globalPeakTotal.absDeltaPpm) {
      globalPeakTotal = { pointId, sampleIndex: peakTotalIndex, absDeltaPpm: peakTotalAbs };
    }
    if (peakNbodyAbs > globalPeakNbody.absDeltaPpm) {
      globalPeakNbody = { pointId, sampleIndex: peakNbodyIndex, absDeltaPpm: peakNbodyAbs };
    }

    const series: LagrangePointSparklineSeries = {
      pointId,
      color: LAGRANGE_SPARKLINE_COLORS[pointId],
      stabilityLabel: meta.isStable ? 'Stable Well' : 'Unstable Saddle',
      isStable: meta.isStable,
      basePotential: meta.basePotential,
      baseJacobiC: meta.baseJacobiC,
      samples,
      minTotalDeltaU,
      maxTotalDeltaU,
      minNbodyDeltaU,
      maxNbodyDeltaU,
      peakTotalIndex,
      peakNbodyIndex,
      rmsTotalPpm: Math.sqrt(sumSqTotalPpm / Math.max(1, samples.length)),
      rmsNbodyPpm: Math.sqrt(sumSqNbodyPpm / Math.max(1, samples.length)),
    };

    seriesByPoint[pointId] = series;
    seriesList.push(series);
  }

  return {
    systemId: system.id,
    systemName: system.name,
    starName: system.star.name,
    starColor: system.star.swatchColor,
    targetPlanetId: targetPlanet.id,
    targetPlanetName: targetPlanet.name,
    targetPlanetColor: targetPlanet.swatchColor,
    targetPeriodDays: periodDays,
    targetEccentricity: targetPlanet.eccentricity,
    targetSemiMajorAxisAU: aAU,
    orbitalVelocityKmS,
    muPhys,
    isL4L5Stable: cr3bp.isL4L5Stable,
    orbitSpan: safeOrbits,
    anchorSimDays,
    sampleCount: safeSamples,
    perturberCount: otherPlanets.length,
    seriesByPoint,
    seriesList,
    snapshots,
    globalPeakTotal,
    globalPeakNbody,
  };
}

/**
 * Formats a potential deviation in parts per million (ppm) or percent (%) cleanly with explicit sign.
 */
export function formatPotentialShiftPpm(ppm: number): string {
  if (!Number.isFinite(ppm)) return '—';
  const abs = Math.abs(ppm);
  const sign = ppm >= 0 ? '+' : '−';
  if (abs < 0.05) return '0.0 ppm';
  if (abs >= 10_000) {
    return `${sign}${(abs / 10_000).toFixed(2)}%`;
  }
  if (abs >= 100) {
    return `${sign}${abs.toFixed(0)} ppm`;
  }
  if (abs >= 10) {
    return `${sign}${abs.toFixed(1)} ppm`;
  }
  return `${sign}${abs.toFixed(2)} ppm`;
}

/**
 * Formats an orbit offset along the 100-orbit window (e.g. "Now", "−42.6 orb").
 */
export function formatOrbitOffset(orbitOffset: number): string {
  if (!Number.isFinite(orbitOffset)) return '—';
  if (Math.abs(orbitOffset) < 0.05) return 'Now (0 orb)';
  return `−${Math.abs(orbitOffset).toFixed(1)} orb`;
}
