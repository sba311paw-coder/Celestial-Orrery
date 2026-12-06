import { CelestialBodyData, StarSystemData } from './systems';
import {
  computeCr3bpEffectivePotential,
  LagrangeTargetId,
  LAGRANGE_TARGET_IDS,
  ROUTH_CRITICAL_MASS_RATIO,
  solveCr3bpLagrangePoints,
} from './lagrangePath';

const AU_KM = 149_597_870.7;
const SOLAR_MASS_IN_EARTH_MASSES = 332_946.0487;
const SQRT3_HALF = Math.sqrt(3) * 0.5;

export interface PotentialSurfaceCell {
  row: number;
  col: number;
  /** Local offset from the selected Lagrange point in normalized CR3BP units (a = 1) */
  dXi: number;
  dEta: number;
  /** Barycentric CR3BP coordinates */
  xi: number;
  eta: number;
  /** Exact effective potential U_eff = -Omega(xi, eta) */
  uEff: number;
  /** Exact potential relative to equilibrium point: U_eff - U_eff(L_k) */
  deltaU: number;
  /** Exact Jacobi constant C_J = 2 * Omega(xi, eta) */
  jacobiC: number;
  /** Equivalent characteristic delta-v relative to L_k in km/s (signed: negative = deeper gravity well) */
  signedDeltaVKmS: number;
  /** Soft-clamped elevation in [-1, 1] centered at 0 at L_k for crisp 3D surface & contour rendering */
  displayZ: number;
}

export interface PotentialSliceSample {
  /** Normalized offset along the slice axis in [-1, 1] (fraction of windowHalfSpan) */
  t: number;
  /** Offset from L_k in CR3BP normalized units */
  offsetNorm: number;
  /** Offset from L_k in km */
  offsetKm: number;
  deltaU: number;
  jacobiC: number;
  displayZ: number;
}

export interface PotentialBodyMarker {
  id: 'M1' | 'M2';
  name: string;
  color: string;
  /** Normalized offset relative to windowHalfSpan: [-1, 1] lies inside the sampled viewport */
  u: number;
  v: number;
  inWindow: boolean;
}

export interface LagrangePointDepthSummary {
  id: LagrangeTargetId;
  jacobiC: number;
  deltaCFromL45: number;
  stabilityClass: 'Stable' | 'Unstable';
  stabilityLabel: 'Stable Well' | 'Unstable Saddle';
  characteristicDeltaVKmS: number;
}

export interface LagrangePotentialSurfaceData {
  systemId: string;
  primaryName: string;
  secondaryId: string;
  secondaryName: string;
  secondaryColor: string;
  starColor: string;
  pointId: LagrangeTargetId;
  muPhys: number;
  routhRatio: number;
  isStable: boolean;
  stabilityLabel: 'Stable Well' | 'Unstable Saddle';
  topologyDescription: string;
  /** Barycentric equilibrium coordinates */
  centerXi: number;
  centerEta: number;
  /** Equilibrium effective potential U_eff(L_k) and Jacobi constant C_J(L_k) */
  centerUEff: number;
  centerJacobiC: number;
  /** Local window half-width in CR3BP normalized units (a = 1) */
  windowHalfSpan: number;
  windowHalfSpanAU: number;
  windowHalfSpanKm: number;
  /** Hill radius in normalized units and km */
  hillRadiusNorm: number;
  hillRadiusKm: number;
  /** Orbital velocity of M2 around M1 in km/s */
  orbitalVelocityKmS: number;
  /** Quantitative depth of the local stability well / saddle barrier */
  wellDepthDeltaCJ: number;
  wellDepthDeltaVKmS: number;
  wellDepthSpecificEnergyKm2S2: number;
  /** Principal second-derivative curvatures of U_eff at L_k */
  curvatureRadial: number;
  curvatureTangential: number;
  /** Characteristic libration period (L4/L5 stable) or e-folding instability timescale (L1-L3) in days */
  timescaleDays: number;
  timescaleLabel: 'Libration Period' | 'e-Folding Drift';
  /** Reference scale used for displayZ normalization */
  localPotentialScale: number;
  /** Grid dimensions (gridSize x gridSize) */
  gridSize: number;
  /** Flat row-major grid cells (row 0 = -eta, col 0 = -xi) */
  cells: PotentialSurfaceCell[];
  /** Flat row-major displayZ values for direct ingestion by d3.contours() */
  contourValues: number[];
  minDisplayZ: number;
  maxDisplayZ: number;
  minDeltaU: number;
  maxDeltaU: number;
  /** 1D cross-section curves slicing directly through L_k */
  radialProfile: PotentialSliceSample[];
  tangentialProfile: PotentialSliceSample[];
  /** Positions of M1 and M2 relative to the local window */
  bodyMarkers: PotentialBodyMarker[];
  /** Depth comparison across all 5 Lagrange points in the active Star–Planet pair */
  comparisonPoints: LagrangePointDepthSummary[];
}

/**
 * Evaluates exact analytical second partial derivatives of Omega(xi, eta) at (xi, eta),
 * returning the curvature of U_eff = -Omega along radial (xi) and tangential (eta) directions.
 */
function computeEffectivePotentialCurvature(
  xi: number,
  eta: number,
  mu: number
): { curvatureRadial: number; curvatureTangential: number } {
  const dx1 = xi + mu;
  const dx2 = xi - (1 - mu);
  const r1Sq = dx1 * dx1 + eta * eta + 1e-12;
  const r2Sq = dx2 * dx2 + eta * eta + 1e-12;
  const r1 = Math.sqrt(r1Sq);
  const r2 = Math.sqrt(r2Sq);
  const r1Inv3 = 1 / (r1Sq * r1);
  const r2Inv3 = 1 / (r2Sq * r2);
  const r1Inv5 = r1Inv3 / r1Sq;
  const r2Inv5 = r2Inv3 / r2Sq;

  const omegaXiXi =
    1 -
    (1 - mu) * (r1Inv3 - 3 * dx1 * dx1 * r1Inv5) -
    mu * (r2Inv3 - 3 * dx2 * dx2 * r2Inv5);
  const omegaEtaEta =
    1 -
    (1 - mu) * (r1Inv3 - 3 * eta * eta * r1Inv5) -
    mu * (r2Inv3 - 3 * eta * eta * r2Inv5);

  // U_eff = -Omega => d^2 U_eff / d xi^2 = -Omega_xixi
  return {
    curvatureRadial: -omegaXiXi,
    curvatureTangential: -omegaEtaEta,
  };
}

/**
 * Computes the CR3BP linear instability e-folding timescale (for collinear saddles L1–L3)
 * or Trojan tadpole libration period (for linearly stable equilateral points L4–L5) in days.
 */
function computeEquilibriumTimescale(
  pointId: LagrangeTargetId,
  xi: number,
  mu: number,
  orbitalPeriodDays: number
): { timescaleDays: number; timescaleLabel: 'Libration Period' | 'e-Folding Drift' } {
  const safePeriod = Math.max(0.05, Number.isFinite(orbitalPeriodDays) ? orbitalPeriodDays : 365.25);
  if (pointId === 'L4' || pointId === 'L5') {
    const disc = 1 - 27 * mu * (1 - mu);
    if (disc > 0) {
      const omegaLong = Math.sqrt(Math.max(1e-8, 0.5 * (1 - Math.sqrt(disc))));
      return {
        timescaleDays: safePeriod / omegaLong,
        timescaleLabel: 'Libration Period',
      };
    }
    const growthRate = Math.sqrt(Math.max(1e-6, 0.5 * (Math.sqrt(-disc) - 1)));
    return {
      timescaleDays: safePeriod / (2 * Math.PI * Math.max(0.05, growthRate)),
      timescaleLabel: 'e-Folding Drift',
    };
  }

  // Collinear saddle eigenvalue lambda_1 from c2 = (1 - mu)/|xi + mu|^3 + mu/|xi - (1 - mu)|^3
  const r1 = Math.max(1e-5, Math.abs(xi + mu));
  const r2 = Math.max(1e-5, Math.abs(xi - (1 - mu)));
  const c2 = (1 - mu) / (r1 * r1 * r1) + mu / (r2 * r2 * r2);
  const lambdaSq = 0.5 * (c2 - 2 + Math.sqrt(Math.max(0, 9 * c2 * c2 - 8 * c2)));
  const lambda1 = Math.sqrt(Math.max(1e-6, lambdaSq));
  return {
    timescaleDays: safePeriod / (2 * Math.PI * lambda1),
    timescaleLabel: 'e-Folding Drift',
  };
}

/**
 * Computes a complete CR3BP stability potential surface U_eff(xi, eta) = -Omega(xi, eta)
 * centered on a selected Lagrange point (L1–L5) for the active Star–Planet pair.
 *
 * Includes a regular 2D grid for D3 3D isometric surface projection and d3.contours(),
 * exact 1D radial/tangential cross-section profiles, and physical well-depth telemetry.
 */
export function computeLagrangePotentialSurface(
  system: StarSystemData,
  planet: CelestialBodyData,
  pointId: LagrangeTargetId,
  gridSize = 37
): LagrangePotentialSurfaceData {
  const safeGrid = Math.max(15, gridSize % 2 === 1 ? gridSize : gridSize + 1);
  const starMassEarth = Math.max(1, system.starMassSolar * SOLAR_MASS_IN_EARTH_MASSES);
  const muPhys = Math.max(
    1e-9,
    Math.min(0.49, planet.massEarth / (starMassEarth + planet.massEarth))
  );
  const pts = solveCr3bpLagrangePoints(muPhys);
  const hillRadiusNorm = Math.cbrt(muPhys / 3);

  const aAU = Math.max(1e-4, planet.semiMajorAxisAU);
  const aKm = aAU * AU_KM;
  const periodSec = Math.max(1, planet.orbitalPeriodDays * 86400);
  const orbitalVelocityKmS = (2 * Math.PI * aKm) / periodSec;
  const hillRadiusKm = hillRadiusNorm * aKm;

  let centerXi = pts.baryX.l1;
  let centerEta = 0;
  if (pointId === 'L2') {
    centerXi = pts.baryX.l2;
  } else if (pointId === 'L3') {
    centerXi = pts.baryX.l3;
  } else if (pointId === 'L4') {
    centerXi = pts.baryX.l4;
    centerEta = SQRT3_HALF;
  } else if (pointId === 'L5') {
    centerXi = pts.baryX.l5;
    centerEta = -SQRT3_HALF;
  }

  const centerOmega = computeCr3bpEffectivePotential(centerXi, centerEta, muPhys);
  const centerUEff = -centerOmega;
  const centerJacobiC = 2 * centerOmega;

  // Adaptive sampling window tailored to each equilibrium point's physical Hill scale
  const windowHalfSpan =
    pointId === 'L1' || pointId === 'L2'
      ? Math.max(0.0035, Math.min(0.32, hillRadiusNorm * 2.1))
      : pointId === 'L3'
        ? Math.max(0.24, Math.min(0.54, Math.max(0.26, hillRadiusNorm * 5.0)))
        : 0.56;

  const windowHalfSpanAU = windowHalfSpan * aAU;
  const windowHalfSpanKm = windowHalfSpanAU * AU_KM;

  // First pass: evaluate exact deltaU across the grid and compute a robust local elevation scale
  // that captures the saddle/well geometry without being compressed flat by the 1/r body singularity.
  const rawGrid: Array<{
    row: number;
    col: number;
    dXi: number;
    dEta: number;
    xi: number;
    eta: number;
    uEff: number;
    deltaU: number;
    jacobiC: number;
  }> = [];
  const scaleSamples: number[] = [];

  for (let row = 0; row < safeGrid; row++) {
    const v = (row / (safeGrid - 1)) * 2 - 1; // -1..+1
    const dEta = v * windowHalfSpan;
    const eta = centerEta + dEta;

    for (let col = 0; col < safeGrid; col++) {
      const u = (col / (safeGrid - 1)) * 2 - 1; // -1..+1
      const dXi = u * windowHalfSpan;
      const xi = centerXi + dXi;

      const omega = computeCr3bpEffectivePotential(xi, eta, muPhys);
      const uEff = -omega;
      const deltaU = uEff - centerUEff;
      const jacobiC = 2 * omega;

      rawGrid.push({ row, col, dXi, dEta, xi, eta, uEff, deltaU, jacobiC });

      // Exclude points deep inside primary/secondary gravitational singularities when calibrating scale
      const distM1 = Math.hypot(xi + muPhys, eta);
      const distM2 = Math.hypot(xi - (1 - muPhys), eta);
      const safeFromBodies =
        distM1 > 0.22 && distM2 > Math.max(0.001, hillRadiusNorm * 0.42);
      if (safeFromBodies && (Math.abs(u) > 0.25 || Math.abs(v) > 0.25)) {
        scaleSamples.push(Math.abs(deltaU));
      }
    }
  }

  scaleSamples.sort((a, b) => a - b);
  const p78 =
    scaleSamples.length > 0
      ? scaleSamples[Math.min(scaleSamples.length - 1, Math.floor(scaleSamples.length * 0.78))]
      : 1e-4;
  const localPotentialScale = Math.max(1e-9, p78);

  const normalizeDisplayZ = (deltaU: number): number => {
    const scaled = deltaU / localPotentialScale;
    // Smooth odd saturation preserving linear fidelity near deltaU = 0 while bounding 1/r wells to [-1, 1]
    return Math.tanh(scaled * 0.85);
  };

  let minDisplayZ = Infinity;
  let maxDisplayZ = -Infinity;
  let minDeltaU = Infinity;
  let maxDeltaU = -Infinity;

  const cells: PotentialSurfaceCell[] = new Array(rawGrid.length);
  const contourValues: number[] = new Array(rawGrid.length);

  for (let i = 0; i < rawGrid.length; i++) {
    const g = rawGrid[i];
    const displayZ = normalizeDisplayZ(g.deltaU);
    const sign = g.deltaU >= 0 ? 1 : -1;
    const signedDeltaVKmS = sign * orbitalVelocityKmS * Math.sqrt(Math.abs(2 * g.deltaU));

    cells[i] = {
      ...g,
      signedDeltaVKmS,
      displayZ,
    };
    contourValues[i] = displayZ;

    if (displayZ < minDisplayZ) minDisplayZ = displayZ;
    if (displayZ > maxDisplayZ) maxDisplayZ = displayZ;
    if (g.deltaU < minDeltaU) minDeltaU = g.deltaU;
    if (g.deltaU > maxDeltaU) maxDeltaU = g.deltaU;
  }

  // High-resolution 1D cross-sections slicing straight through L_k along radial (xi) and tangential (eta) axes
  const SLICE_SAMPLES = 65;
  const radialProfile: PotentialSliceSample[] = [];
  const tangentialProfile: PotentialSliceSample[] = [];

  for (let i = 0; i < SLICE_SAMPLES; i++) {
    const t = (i / (SLICE_SAMPLES - 1)) * 2 - 1;
    const offsetNorm = t * windowHalfSpan;
    const offsetKm = offsetNorm * aKm;

    const omegaRad = computeCr3bpEffectivePotential(centerXi + offsetNorm, centerEta, muPhys);
    const deltaURad = -omegaRad - centerUEff;
    radialProfile.push({
      t,
      offsetNorm,
      offsetKm,
      deltaU: deltaURad,
      jacobiC: 2 * omegaRad,
      displayZ: normalizeDisplayZ(deltaURad),
    });

    const omegaTan = computeCr3bpEffectivePotential(centerXi, centerEta + offsetNorm, muPhys);
    const deltaUTan = -omegaTan - centerUEff;
    tangentialProfile.push({
      t,
      offsetNorm,
      offsetKm,
      deltaU: deltaUTan,
      jacobiC: 2 * omegaTan,
      displayZ: normalizeDisplayZ(deltaUTan),
    });
  }

  // Quantitative depth of the stability well / saddle barrier
  const l1ToL45Barrier = Math.max(1e-11, pts.jacobi.l1 - pts.jacobi.l45);
  const l1ToL2Gap = Math.max(1e-11, Math.abs(pts.jacobi.l1 - pts.jacobi.l2));
  const l1ToL3Gap = Math.max(1e-11, Math.abs(pts.jacobi.l1 - pts.jacobi.l3));

  // For L1/L2, local tangential saddle wall depth at ±1 r_H measures the confining valley depth
  const tanEdgeOmega = computeCr3bpEffectivePotential(
    centerXi,
    centerEta + Math.min(windowHalfSpan * 0.72, hillRadiusNorm),
    muPhys
  );
  const saddleValleyDeltaCJ = Math.max(1e-11, Math.abs(2 * (-tanEdgeOmega - centerUEff)));

  const wellDepthDeltaCJ =
    pointId === 'L4' || pointId === 'L5'
      ? l1ToL45Barrier
      : pointId === 'L3'
        ? l1ToL3Gap
        : Math.max(l1ToL2Gap, saddleValleyDeltaCJ);

  const wellDepthDeltaVKmS = orbitalVelocityKmS * Math.sqrt(wellDepthDeltaCJ);
  const wellDepthSpecificEnergyKm2S2 = 0.5 * wellDepthDeltaVKmS * wellDepthDeltaVKmS;

  const { curvatureRadial, curvatureTangential } = computeEffectivePotentialCurvature(
    centerXi,
    centerEta,
    muPhys
  );
  const { timescaleDays, timescaleLabel } = computeEquilibriumTimescale(
    pointId,
    centerXi,
    muPhys,
    planet.orbitalPeriodDays
  );

  const isStable = (pointId === 'L4' || pointId === 'L5') && pts.isL4L5Stable;
  const stabilityLabel: 'Stable Well' | 'Unstable Saddle' = isStable
    ? 'Stable Well'
    : 'Unstable Saddle';

  const topologyDescription =
    pointId === 'L1'
      ? 'Inner collinear saddle pass between Star and Planet; radial ridge descends steeply into both gravity wells.'
      : pointId === 'L2'
        ? 'Outer collinear saddle pass beyond Planet; narrow Halo valley flanked by escape slope outward and planetary well inward.'
        : pointId === 'L3'
          ? 'Far-side collinear saddle opposite Planet; ultra-shallow energy ridge across the primary star.'
          : isStable
            ? 'Broad equilateral potential plateau dynamically stabilized by the Coriolis force (μ < 0.03852), forming a trapped Trojan basin.'
            : 'Equilateral potential maximum exceeding Routh’s critical mass ratio (μ ≥ 0.03852); Coriolis restoring force is insufficient for linear stability.';

  // Body positions mapped into local window coordinates [-1, 1]
  const m1U = (-muPhys - centerXi) / windowHalfSpan;
  const m1V = (0 - centerEta) / windowHalfSpan;
  const m2U = (1 - muPhys - centerXi) / windowHalfSpan;
  const m2V = (0 - centerEta) / windowHalfSpan;

  const bodyMarkers: PotentialBodyMarker[] = [
    {
      id: 'M1',
      name: system.star.name,
      color: system.star.swatchColor,
      u: m1U,
      v: m1V,
      inWindow: Math.abs(m1U) <= 1.02 && Math.abs(m1V) <= 1.02,
    },
    {
      id: 'M2',
      name: planet.name,
      color: planet.swatchColor,
      u: m2U,
      v: m2V,
      inWindow: Math.abs(m2U) <= 1.02 && Math.abs(m2V) <= 1.02,
    },
  ];

  // Comparison across all 5 Lagrange points in this Star–Planet pair
  const comparisonPoints: LagrangePointDepthSummary[] = LAGRANGE_TARGET_IDS.map((id) => {
    const cj =
      id === 'L1'
        ? pts.jacobi.l1
        : id === 'L2'
          ? pts.jacobi.l2
          : id === 'L3'
            ? pts.jacobi.l3
            : pts.jacobi.l45;
    const deltaCFromL45 = Math.max(0, cj - pts.jacobi.l45);
    const ptStable = (id === 'L4' || id === 'L5') && pts.isL4L5Stable;
    const refBarrier = id === 'L4' || id === 'L5' ? l1ToL45Barrier : deltaCFromL45;
    return {
      id,
      jacobiC: cj,
      deltaCFromL45,
      stabilityClass: ptStable ? 'Stable' : 'Unstable',
      stabilityLabel: ptStable ? 'Stable Well' : 'Unstable Saddle',
      characteristicDeltaVKmS: orbitalVelocityKmS * Math.sqrt(Math.max(0, refBarrier)),
    };
  });

  return {
    systemId: system.id,
    primaryName: system.star.name,
    secondaryId: planet.id,
    secondaryName: planet.name,
    secondaryColor: planet.swatchColor,
    starColor: system.star.swatchColor,
    pointId,
    muPhys,
    routhRatio: muPhys / ROUTH_CRITICAL_MASS_RATIO,
    isStable,
    stabilityLabel,
    topologyDescription,
    centerXi,
    centerEta,
    centerUEff,
    centerJacobiC,
    windowHalfSpan,
    windowHalfSpanAU,
    windowHalfSpanKm,
    hillRadiusNorm,
    hillRadiusKm,
    orbitalVelocityKmS,
    wellDepthDeltaCJ,
    wellDepthDeltaVKmS,
    wellDepthSpecificEnergyKm2S2,
    curvatureRadial,
    curvatureTangential,
    timescaleDays,
    timescaleLabel,
    localPotentialScale,
    gridSize: safeGrid,
    cells,
    contourValues,
    minDisplayZ,
    maxDisplayZ,
    minDeltaU,
    maxDeltaU,
    radialProfile,
    tangentialProfile,
    bodyMarkers,
    comparisonPoints,
  };
}

export function formatPotentialDeltaV(kmS: number): string {
  if (!Number.isFinite(kmS)) return '—';
  const abs = Math.abs(kmS);
  const sign = kmS < 0 ? '−' : '';
  if (abs < 0.001) return `${sign}${(abs * 1000).toFixed(2)} m/s`;
  if (abs < 1) return `${sign}${(abs * 1000).toFixed(1)} m/s`;
  if (abs < 100) return `${sign}${abs.toFixed(2)} km/s`;
  return `${sign}${abs.toFixed(1)} km/s`;
}

export function formatPotentialScientific(value: number): string {
  if (!Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs === 0) return '0.000';
  if (abs >= 0.01 && abs < 1000) return value.toFixed(4);
  return value.toExponential(2);
}

export function formatTimescaleDays(days: number): string {
  if (!Number.isFinite(days) || days <= 0) return '—';
  if (days >= 365.25 * 2) return `${(days / 365.25).toFixed(1)} yr`;
  if (days >= 10) return `${days.toFixed(1)} d`;
  if (days >= 1) return `${days.toFixed(2)} d`;
  return `${(days * 24).toFixed(1)} hr`;
}
