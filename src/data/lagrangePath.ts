import { CelestialBodyData, StarSystemData } from './systems';

/** Routh linear stability limit for equilateral L4/L5 points: (1 - sqrt(23/27)) / 2 ≈ 0.0385208965 */
export const ROUTH_CRITICAL_MASS_RATIO = (1 - Math.sqrt(23 / 27)) / 2;

const AU_KM = 149_597_870.7;
const SOLAR_MASS_IN_EARTH_MASSES = 332_946.0487;
const SQRT3_HALF = Math.sqrt(3) * 0.5;

export type LagrangePathFilterMode = 'all' | 'manifolds' | 'stable-zones';

export interface Cr3bpPoint2D {
  /** Normalized radial coordinate along M1 -> M2 axis (M1 at 0, M2 at 1) */
  x: number;
  /** Normalized prograde tangential coordinate in the orbital plane */
  z: number;
}

export interface Cr3bpPoint3D {
  /** Normalized radial coordinate along M1 -> M2 axis (M1 at 0, M2 at 1) */
  x: number;
  /** Normalized out-of-plane coordinate along orbital plane normal */
  y: number;
  /** Normalized prograde tangential coordinate in the orbital plane */
  z: number;
}

export interface Cr3bpLagrangePoints {
  mu: number;
  /** Barycentric x-coordinates in standard CR3BP frame (M1 at -mu, M2 at 1-mu) */
  baryX: {
    l1: number;
    l2: number;
    l3: number;
    l4: number;
    l5: number;
  };
  /** Star-centered coordinates (M1 at (0,0), M2 at (1,0)) for direct 3D scene placement */
  l1: Cr3bpPoint2D;
  l2: Cr3bpPoint2D;
  l3: Cr3bpPoint2D;
  l4: Cr3bpPoint2D;
  l5: Cr3bpPoint2D;
  /** CR3BP Jacobi constants C_J = 2 * Omega at each equilibrium point */
  jacobi: {
    l1: number;
    l2: number;
    l3: number;
    l45: number;
  };
  /** True when mu < ROUTH_CRITICAL_MASS_RATIO (L4/L5 linearly stable) */
  isL4L5Stable: boolean;
}

export type LagrangeCurveKind =
  | 'stable-manifold'
  | 'unstable-manifold'
  | 'halo-orbit'
  | 'tadpole-path'
  | 'horseshoe-path'
  | 'capture-boundary';

export interface LagrangePathCurve {
  id: string;
  label: string;
  kind: LagrangeCurveKind;
  anchor: 'L1' | 'L2' | 'L3' | 'L4' | 'L5' | 'M1' | 'M2';
  closed: boolean;
  /** Ordered 3D points in Star-centered normalized rotating frame (M1 at (0,0,0), M2 at (1,0,0)) */
  points: Cr3bpPoint3D[];
}

export interface LagrangeStabilityPolygon {
  id: string;
  kind: 'stable-basin' | 'horseshoe-zone' | 'unstable-saddle';
  anchor: 'L1' | 'L2' | 'L3' | 'L4' | 'L5';
  /** Ordered 2D polygon perimeter in Star-centered normalized frame (x radial, z tangential) */
  outline: Cr3bpPoint2D[];
  center: Cr3bpPoint2D;
}

export interface LagrangePathGeometryData {
  muVis: number;
  points: Cr3bpLagrangePoints;
  stableManifolds: LagrangePathCurve[];
  unstableManifolds: LagrangePathCurve[];
  haloOrbits: LagrangePathCurve[];
  tadpolePaths: LagrangePathCurve[];
  horseshoePath: LagrangePathCurve;
  captureBoundaries: LagrangePathCurve[];
  stableRegions: LagrangeStabilityPolygon[];
  unstableZones: LagrangeStabilityPolygon[];
}

export interface LagrangePathTelemetry {
  primaryName: string;
  secondaryName: string;
  secondaryId: string;
  muPhys: number;
  isL4L5Stable: boolean;
  l1DistanceAU: number;
  l2DistanceAU: number;
  l1DistanceKm: number;
  l2DistanceKm: number;
  jacobiL1: number;
  jacobiL2: number;
  jacobiL45: number;
  haloPeriodDays: number;
  l12StationKeepingMsYr: number;
}

/**
 * Evaluates the CR3BP pseudo-potential Omega(xi, eta) in the standard barycentric rotating frame
 * where M1 sits at (-mu, 0) and M2 sits at (1 - mu, 0).
 */
export function computeCr3bpEffectivePotential(xi: number, eta: number, mu: number): number {
  const dx1 = xi + mu;
  const dx2 = xi - (1 - mu);
  const r1 = Math.sqrt(dx1 * dx1 + eta * eta + 1e-12);
  const r2 = Math.sqrt(dx2 * dx2 + eta * eta + 1e-12);
  return 0.5 * (xi * xi + eta * eta) + (1 - mu) / r1 + mu / r2;
}

/**
 * Evaluates the conserved CR3BP Jacobi constant C_J = 2 * Omega(xi, eta) - (vx^2 + vy^2).
 */
export function computeCr3bpJacobiConstant(
  xi: number,
  eta: number,
  vx: number,
  vy: number,
  mu: number
): number {
  return 2 * computeCr3bpEffectivePotential(xi, eta, mu) - (vx * vx + vy * vy);
}

/**
 * Computes the CR3BP rotating-frame accelerations (ax, ay) at barycentric state (xi, eta, vx, vy).
 */
function evalCr3bpAcceleration(
  xi: number,
  eta: number,
  vx: number,
  vy: number,
  mu: number
): { ax: number; ay: number } {
  const dx1 = xi + mu;
  const dx2 = xi - (1 - mu);
  const r1Sq = dx1 * dx1 + eta * eta + 1e-10;
  const r2Sq = dx2 * dx2 + eta * eta + 1e-10;
  const r1Inv3 = 1 / (r1Sq * Math.sqrt(r1Sq));
  const r2Inv3 = 1 / (r2Sq * Math.sqrt(r2Sq));

  const dOmegaDx = xi - (1 - mu) * dx1 * r1Inv3 - mu * dx2 * r2Inv3;
  const dOmegaDy = eta - (1 - mu) * eta * r1Inv3 - mu * eta * r2Inv3;

  return {
    ax: 2 * vy + dOmegaDx,
    ay: -2 * vx + dOmegaDy,
  };
}

/**
 * Evaluates dOmega/dx and d2Omega/dx2 along the syzygy line (eta = 0) for Newton-Raphson solving.
 */
function evalCollinearForceAndDeriv(
  xi: number,
  mu: number
): { f: number; df: number } {
  const d1 = xi + mu;
  const d2 = xi - (1 - mu);
  const absD1 = Math.max(1e-9, Math.abs(d1));
  const absD2 = Math.max(1e-9, Math.abs(d2));
  const s1 = d1 >= 0 ? 1 : -1;
  const s2 = d2 >= 0 ? 1 : -1;

  const f = xi - ((1 - mu) * s1) / (absD1 * absD1) - (mu * s2) / (absD2 * absD2);
  const df = 1 + (2 * (1 - mu)) / (absD1 * absD1 * absD1) + (2 * mu) / (absD2 * absD2 * absD2);
  return { f, df };
}

function solveCollinearRoot(initialXi: number, mu: number, minXi: number, maxXi: number): number {
  let xi = Math.max(minXi, Math.min(maxXi, initialXi));
  for (let iter = 0; iter < 18; iter++) {
    const { f, df } = evalCollinearForceAndDeriv(xi, mu);
    if (Math.abs(f) < 1e-13) break;
    const step = f / df;
    xi = Math.max(minXi, Math.min(maxXi, xi - step));
  }
  return xi;
}

/**
 * Solves for all five CR3BP Lagrange equilibrium points (L1–L5) to machine precision using
 * Newton-Raphson on Euler's quintic collinear equilibrium equation and exact equilateral geometry.
 */
export function solveCr3bpLagrangePoints(muInput: number): Cr3bpLagrangePoints {
  const mu = Math.max(1e-9, Math.min(0.49, muInput));
  const rH = Math.cbrt(mu / 3);

  const xM1 = -mu;
  const xM2 = 1 - mu;

  // Initial asymptotic Hill guesses
  const guessL1 = xM2 - rH + (rH * rH) / 3;
  const guessL2 = xM2 + rH + (rH * rH) / 3;
  const guessL3 = -1 - (5 / 12) * mu;

  const xL1 = solveCollinearRoot(guessL1, mu, xM1 + 1e-5, xM2 - 1e-6);
  const xL2 = solveCollinearRoot(guessL2, mu, xM2 + 1e-6, 2.5);
  const xL3 = solveCollinearRoot(guessL3, mu, -2.0, xM1 - 1e-5);
  const xL4 = 0.5 - mu;
  const xL5 = 0.5 - mu;

  const cL1 = 2 * computeCr3bpEffectivePotential(xL1, 0, mu);
  const cL2 = 2 * computeCr3bpEffectivePotential(xL2, 0, mu);
  const cL3 = 2 * computeCr3bpEffectivePotential(xL3, 0, mu);
  const cL45 = 2 * computeCr3bpEffectivePotential(xL4, SQRT3_HALF, mu);

  // Convert barycentric (xi, eta) -> Star-centered (x = xi + mu, z = eta)
  return {
    mu,
    baryX: { l1: xL1, l2: xL2, l3: xL3, l4: xL4, l5: xL5 },
    l1: { x: xL1 + mu, z: 0 },
    l2: { x: xL2 + mu, z: 0 },
    l3: { x: xL3 + mu, z: 0 },
    l4: { x: 0.5, z: SQRT3_HALF },
    l5: { x: 0.5, z: -SQRT3_HALF },
    jacobi: { l1: cL1, l2: cL2, l3: cL3, l45: cL45 },
    isL4L5Stable: mu < ROUTH_CRITICAL_MASS_RATIO,
  };
}

/**
 * Calibrates a visual CR3BP mass ratio so the visual L1/L2 Roche bottlenecks sit cleanly outside
 * the secondary planet's visual sphere/rings while strictly respecting Routh stability (< 0.0385).
 */
export function computeVisualMassRatio(muPhys: number, visualHillRatio: number): number {
  const fromHill = 3 * visualHillRatio * visualHillRatio * visualHillRatio;
  const blended = 0.72 * fromHill + 0.28 * Math.pow(Math.max(1e-7, muPhys), 0.48) * 0.14;
  return Math.max(0.0055, Math.min(0.025, blended));
}

/**
 * Integrates one planar invariant manifold branch (stable W^s or unstable W^u) emerging from
 * collinear saddle L1 or L2 using 4th-order Runge-Kutta (RK4) in the CR3BP rotating frame.
 *
 * - Unstable branches (`kind === 'unstable-manifold'`) integrate forward (+dt) along ±e_u.
 * - Stable branches (`kind === 'stable-manifold'`) integrate backward (-dt) along ±e_s and
 *   reverse point order so point index 0 -> N always flows INBOUND toward the saddle!
 */
export function integrateCr3bpManifoldBranch(params: {
  mu: number;
  xL: number;
  kind: 'stable-manifold' | 'unstable-manifold';
  directionSign: 1 | -1;
  maxTime?: number;
  dt?: number;
  maxPoints?: number;
  minRadiusFromM2?: number;
  minRadiusFromM1?: number;
  maxRadius?: number;
}): Cr3bpPoint3D[] {
  const {
    mu,
    xL,
    kind,
    directionSign,
    maxTime = 3.65,
    dt = 0.022,
    maxPoints = 120,
    minRadiusFromM2 = 0.048,
    minRadiusFromM1 = 0.16,
    maxRadius = 1.72,
  } = params;

  // Linearized CR3BP saddle eigenvalues around collinear point (xL, 0)
  const d1 = Math.abs(xL + mu);
  const d2 = Math.abs(xL - (1 - mu));
  const muBar = (1 - mu) / (d1 * d1 * d1) + mu / (d2 * d2 * d2);
  const omegaXX = 1 + 2 * muBar;
  const disc = Math.sqrt(Math.max(0, 9 * muBar * muBar - 8 * muBar));
  const lambdaMag = Math.sqrt(Math.max(1e-6, 0.5 * (muBar - 2 + disc)));

  const lambda = kind === 'unstable-manifold' ? lambdaMag : -lambdaMag;
  // Eigenvector component in (dx, dy, dvx, dvy)
  const ex = 1;
  const ey = (lambda * lambda - omegaXX) / (2 * lambda);
  const normPos = Math.hypot(ex, ey);
  const eps = 0.0045;

  let xi = xL + directionSign * (ex / normPos) * eps;
  let eta = directionSign * (ey / normPos) * eps;
  let vx = directionSign * (lambda * ex / normPos) * eps;
  let vy = directionSign * (lambda * ey / normPos) * eps;

  const h = kind === 'unstable-manifold' ? Math.abs(dt) : -Math.abs(dt);
  const steps = Math.min(260, Math.ceil(maxTime / Math.abs(dt)));
  const raw: Cr3bpPoint3D[] = [{ x: xi + mu, y: 0, z: eta }];

  for (let s = 0; s < steps; s++) {
    // RK4 step
    const a1 = evalCr3bpAcceleration(xi, eta, vx, vy, mu);
    const k1x = vx;
    const k1y = vy;
    const k1vx = a1.ax;
    const k1vy = a1.ay;

    const xi2 = xi + 0.5 * h * k1x;
    const eta2 = eta + 0.5 * h * k1y;
    const vx2 = vx + 0.5 * h * k1vx;
    const vy2 = vy + 0.5 * h * k1vy;
    const a2 = evalCr3bpAcceleration(xi2, eta2, vx2, vy2, mu);

    const xi3 = xi + 0.5 * h * vx2;
    const eta3 = eta + 0.5 * h * vy2;
    const vx3 = vx + 0.5 * h * a2.ax;
    const vy3 = vy + 0.5 * h * a2.ay;
    const a3 = evalCr3bpAcceleration(xi3, eta3, vx3, vy3, mu);

    const xi4 = xi + h * vx3;
    const eta4 = eta + h * vy3;
    const vx4 = vx + h * a3.ax;
    const vy4 = vy + h * a3.ay;
    const a4 = evalCr3bpAcceleration(xi4, eta4, vx4, vy4, mu);

    xi += (h / 6) * (k1x + 2 * vx2 + 2 * vx3 + vx4);
    eta += (h / 6) * (k1y + 2 * vy2 + 2 * vy3 + vy4);
    vx += (h / 6) * (k1vx + 2 * a2.ax + 2 * a3.ax + a4.ax);
    vy += (h / 6) * (k1vy + 2 * a2.ay + 2 * a3.ay + a4.ay);

    const r1 = Math.hypot(xi + mu, eta);
    const r2 = Math.hypot(xi - (1 - mu), eta);
    const rOrig = Math.hypot(xi + mu, eta);

    // Subtle out-of-plane halo connection lift near the saddle so manifold blends smoothly into 3D Halo
    const dSaddle = Math.hypot(xi - xL, eta);
    const haloLift = Math.exp(-dSaddle * dSaddle * 42) * 0.018 * (directionSign > 0 ? 1 : -1);

    raw.push({ x: xi + mu, y: haloLift, z: eta });

    if (r2 < minRadiusFromM2 || r1 < minRadiusFromM1 || rOrig > maxRadius) {
      break;
    }
  }

  // For stable manifolds, reverse so index 0 -> end represents natural forward-in-time approach INTO the saddle
  if (kind === 'stable-manifold') {
    raw.reverse();
  }

  if (raw.length <= maxPoints) return raw;
  const sampled: Cr3bpPoint3D[] = [];
  for (let i = 0; i < maxPoints; i++) {
    const idx = Math.round((i / (maxPoints - 1)) * (raw.length - 1));
    sampled.push(raw[idx]);
  }
  return sampled;
}

/**
 * Generates a 3D out-of-plane periodic Halo orbit around collinear saddle L1 or L2 using
 * Richardson's linearized + 2nd-order analytic Halo orbit geometry.
 */
export function computeHaloOrbitPoints3D(
  xLStarCentered: number,
  mu: number,
  anchor: 'L1' | 'L2',
  segments = 64
): Cr3bpPoint3D[] {
  const rH = Math.cbrt(mu / 3);
  const aX = rH * 0.24;
  const aZ = rH * 0.62;
  const aY = rH * 0.34;
  const tiltSign = anchor === 'L1' ? 1 : -1;

  const pts: Cr3bpPoint3D[] = [];
  for (let i = 0; i <= segments; i++) {
    const tau = (i / segments) * Math.PI * 2;
    // Slight Richardson second-order radial offset so the Halo bows realistically toward/away from M2
    const x =
      xLStarCentered -
      aX * Math.cos(tau) +
      tiltSign * 0.14 * aX * Math.cos(2 * tau);
    const z = aZ * Math.sin(tau);
    const y = tiltSign * aY * Math.cos(tau) * 0.86 + aY * 0.28 * Math.sin(tau);
    pts.push({ x, y, z });
  }
  return pts;
}

/**
 * Solves Omega(r, theta) = targetOmega for r near r = 1 along a ray from M1 (star-centered polar)
 * to extract exact inner & outer branches of CR3BP zero-velocity Tadpole & Horseshoe curves.
 */
function solveRadialPotentialBranch(
  theta: number,
  targetOmega: number,
  mu: number,
  side: 'inner' | 'outer',
  rMin: number,
  rMax: number
): number | null {
  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);

  const evalDiff = (r: number): number => {
    const xi = r * cosT - mu;
    const eta = r * sinT;
    return computeCr3bpEffectivePotential(xi, eta, mu) - targetOmega;
  };

  // At r ≈ 1 near L4/L5, Omega is at a local minimum (diff <= 0); moving inward or outward raises Omega (diff > 0)
  const rMid = 1.0;
  const fMid = evalDiff(rMid);
  if (fMid > 0) return null;

  let lo = side === 'inner' ? rMin : rMid;
  let hi = side === 'inner' ? rMid : rMax;

  const fLo = evalDiff(lo);
  const fHi = evalDiff(hi);

  if (side === 'inner') {
    if (fLo < 0) return null;
    for (let iter = 0; iter < 16; iter++) {
      const m = 0.5 * (lo + hi);
      if (evalDiff(m) > 0) lo = m;
      else hi = m;
    }
    return 0.5 * (lo + hi);
  } else {
    if (fHi < 0) return null;
    for (let iter = 0; iter < 16; iter++) {
      const m = 0.5 * (lo + hi);
      if (evalDiff(m) < 0) lo = m;
      else hi = m;
    }
    return 0.5 * (lo + hi);
  }
}

/**
 * Traces a closed CR3BP Tadpole libration loop around L4 (+1) or L5 (-1) at a fractional level
 * between Omega(L4/L5) and Omega(L3).
 */
function traceTadpoleLoop(
  mu: number,
  points: Cr3bpLagrangePoints,
  side: 1 | -1,
  levelFraction: number,
  angleSteps = 44
): Cr3bpPoint2D[] {
  const omegaL45 = points.jacobi.l45 * 0.5;
  const omegaL3 = points.jacobi.l3 * 0.5;
  const targetOmega = omegaL45 + (omegaL3 - omegaL45) * levelFraction;

  // Scan theta in [16°, 172°] on the L4 (+1) or L5 (-1) side
  const thetaMin = 0.24;
  const thetaMax = Math.PI - 0.14;
  const innerBranch: Cr3bpPoint2D[] = [];
  const outerBranch: Cr3bpPoint2D[] = [];

  for (let i = 0; i <= angleSteps; i++) {
    const thetaMag = thetaMin + (i / angleSteps) * (thetaMax - thetaMin);
    const theta = side * thetaMag;
    const rIn = solveRadialPotentialBranch(theta, targetOmega, mu, 'inner', 0.45, 1.0);
    const rOut = solveRadialPotentialBranch(theta, targetOmega, mu, 'outer', 1.0, 1.55);
    if (rIn !== null && rOut !== null && rOut > rIn + 0.004) {
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);
      innerBranch.push({ x: rIn * cosT, z: rIn * sinT });
      outerBranch.push({ x: rOut * cosT, z: rOut * sinT });
    }
  }

  if (innerBranch.length < 4) return [];

  // Combine outer (forward) + inner (reversed) into a clean closed non-self-intersecting banana loop
  const loop: Cr3bpPoint2D[] = [...outerBranch, ...innerBranch.reverse()];
  if (side < 0) {
    loop.reverse();
  }
  return loop;
}

/**
 * Traces the quasi-stable Horseshoe co-orbital corridor looping from +theta_min -> L4 -> L3 -> L5 -> -theta_min.
 */
function traceHorseshoeCorridor(
  mu: number,
  points: Cr3bpLagrangePoints,
  angleSteps = 96
): { loop3D: Cr3bpPoint3D[]; polygon2D: Cr3bpPoint2D[] } {
  const omegaL3 = points.jacobi.l3 * 0.5;
  const omegaL2 = points.jacobi.l2 * 0.5;
  // Slightly above L3 potential so the curve passes smoothly behind L3 across 180°
  const targetOmega = omegaL3 + (omegaL2 - omegaL3) * 0.22;

  const rH = Math.cbrt(mu / 3);
  const startTheta = Math.max(0.32, rH * 2.1);
  const endTheta = Math.PI * 2 - startTheta;

  const outer: Cr3bpPoint2D[] = [];
  const inner: Cr3bpPoint2D[] = [];

  for (let i = 0; i <= angleSteps; i++) {
    const theta = startTheta + (i / angleSteps) * (endTheta - startTheta);
    const rIn = solveRadialPotentialBranch(theta, targetOmega, mu, 'inner', 0.42, 1.0);
    const rOut = solveRadialPotentialBranch(theta, targetOmega, mu, 'outer', 1.0, 1.62);
    if (rIn !== null && rOut !== null && rOut > rIn + 0.005) {
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);
      outer.push({ x: rOut * cosT, z: rOut * sinT });
      inner.push({ x: rIn * cosT, z: rIn * sinT });
    }
  }

  const polygon2D = [...outer, ...inner.reverse()];
  const loop3D: Cr3bpPoint3D[] = polygon2D.map((p) => ({ x: p.x, y: 0, z: p.z }));
  if (loop3D.length > 0) {
    loop3D.push({ ...loop3D[0] });
  }
  return { loop3D, polygon2D };
}

/**
 * Builds an elliptical saddle-zone polygon around an unstable collinear point (L1, L2, or L3).
 */
function buildSaddleZonePolygon(
  center: Cr3bpPoint2D,
  rx: number,
  rz: number,
  segments = 36
): Cr3bpPoint2D[] {
  const pts: Cr3bpPoint2D[] = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    pts.push({
      x: center.x + Math.cos(a) * rx,
      z: center.z + Math.sin(a) * rz,
    });
  }
  return pts;
}

/**
 * Builds a circle curve around M1 or M2 representing the bound stable gravitational capture envelope.
 */
function buildCircleCurve3D(
  id: string,
  label: string,
  anchor: 'M1' | 'M2',
  centerX: number,
  radius: number,
  segments = 56
): LagrangePathCurve {
  const pts: Cr3bpPoint3D[] = [];
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    pts.push({
      x: centerX + Math.cos(a) * radius,
      y: 0,
      z: Math.sin(a) * radius,
    });
  }
  return {
    id,
    label,
    kind: 'capture-boundary',
    anchor,
    closed: true,
    points: pts,
  };
}

/**
 * Computes the complete normalized 3D CR3BP Lagrange Point Path dataset for a Primary–Secondary
 * body pair: L1–L5 exact equilibrium points, RK4-integrated stable (W^s) & unstable (W^u) invariant
 * manifolds, 3D out-of-plane Halo orbits, L4/L5 Tadpole stability islands & libration paths,
 * Horseshoe co-orbital corridor, and L1/L2/L3 unstable saddle zones.
 */
export function computeLagrangePathGeometry(muVisInput: number): LagrangePathGeometryData {
  const muVis = Math.max(0.0045, Math.min(0.028, muVisInput));
  const points = solveCr3bpLagrangePoints(muVis);
  const rH = Math.cbrt(muVis / 3);

  // 1. Invariant Manifolds (W^s Stable Approach & W^u Unstable Departure) for L1 and L2
  const stableManifolds: LagrangePathCurve[] = [];
  const unstableManifolds: LagrangePathCurve[] = [];

  const saddleDefs: ReadonlyArray<{
    anchor: 'L1' | 'L2';
    xBary: number;
    maxT: number;
  }> = [
    { anchor: 'L1', xBary: points.baryX.l1, maxT: 3.35 },
    { anchor: 'L2', xBary: points.baryX.l2, maxT: 3.55 },
  ];

  for (const s of saddleDefs) {
    for (const dirSign of [-1, 1] as const) {
      const branchTag = dirSign > 0 ? 'ext' : 'int';
      const wsPts = integrateCr3bpManifoldBranch({
        mu: muVis,
        xL: s.xBary,
        kind: 'stable-manifold',
        directionSign: dirSign,
        maxTime: s.maxT,
        minRadiusFromM2: Math.max(0.042, rH * 0.34),
      });
      if (wsPts.length >= 4) {
        stableManifolds.push({
          id: `${s.anchor}-Ws-${branchTag}`,
          label: `${s.anchor} Stable Approach (Wˢ)`,
          kind: 'stable-manifold',
          anchor: s.anchor,
          closed: false,
          points: wsPts,
        });
      }

      const wuPts = integrateCr3bpManifoldBranch({
        mu: muVis,
        xL: s.xBary,
        kind: 'unstable-manifold',
        directionSign: dirSign,
        maxTime: s.maxT,
        minRadiusFromM2: Math.max(0.042, rH * 0.34),
      });
      if (wuPts.length >= 4) {
        unstableManifolds.push({
          id: `${s.anchor}-Wu-${branchTag}`,
          label: `${s.anchor} Unstable Departure (Wᵘ)`,
          kind: 'unstable-manifold',
          anchor: s.anchor,
          closed: false,
          points: wuPts,
        });
      }
    }
  }

  // 2. True 3D Halo Orbits around L1 and L2
  const haloOrbits: LagrangePathCurve[] = [
    {
      id: 'L1-halo',
      label: 'L1 Halo Orbit',
      kind: 'halo-orbit',
      anchor: 'L1',
      closed: true,
      points: computeHaloOrbitPoints3D(points.l1.x, muVis, 'L1', 64),
    },
    {
      id: 'L2-halo',
      label: 'L2 Halo Orbit',
      kind: 'halo-orbit',
      anchor: 'L2',
      closed: true,
      points: computeHaloOrbitPoints3D(points.l2.x, muVis, 'L2', 64),
    },
  ];

  // 3. L4 & L5 Stable Tadpole Islands + Nested Libration Paths
  const tadpolePaths: LagrangePathCurve[] = [];
  const stableRegions: LagrangeStabilityPolygon[] = [];

  for (const side of [1, -1] as const) {
    const anchor = side > 0 ? 'L4' : 'L5';
    const center = side > 0 ? points.l4 : points.l5;
    const outerLoop = traceTadpoleLoop(muVis, points, side, 0.84, 46);
    const innerLoop = traceTadpoleLoop(muVis, points, side, 0.38, 36);

    if (outerLoop.length >= 6) {
      stableRegions.push({
        id: `${anchor}-stable-basin`,
        kind: 'stable-basin',
        anchor,
        outline: outerLoop,
        center,
      });
      const outer3D = outerLoop.map((p) => ({ x: p.x, y: 0, z: p.z }));
      outer3D.push({ ...outer3D[0] });
      tadpolePaths.push({
        id: `${anchor}-tadpole-outer`,
        label: `${anchor} Tadpole Stability Boundary`,
        kind: 'tadpole-path',
        anchor,
        closed: true,
        points: outer3D,
      });
    }

    if (innerLoop.length >= 6) {
      const inner3D = innerLoop.map((p) => ({ x: p.x, y: 0, z: p.z }));
      inner3D.push({ ...inner3D[0] });
      tadpolePaths.push({
        id: `${anchor}-tadpole-inner`,
        label: `${anchor} Core Libration Path`,
        kind: 'tadpole-path',
        anchor,
        closed: true,
        points: inner3D,
      });
    }
  }

  // 4. Horseshoe Co-Orbital Corridor
  const horseshoe = traceHorseshoeCorridor(muVis, points, 96);
  const horseshoePath: LagrangePathCurve = {
    id: 'horseshoe-corridor',
    label: 'Co-Orbital Horseshoe Path',
    kind: 'horseshoe-path',
    anchor: 'L3',
    closed: true,
    points: horseshoe.loop3D,
  };
  if (horseshoe.polygon2D.length >= 8) {
    stableRegions.push({
      id: 'horseshoe-corridor-zone',
      kind: 'horseshoe-zone',
      anchor: 'L3',
      outline: horseshoe.polygon2D,
      center: points.l3,
    });
  }

  // 5. Bound Primary (M1) & Secondary (M2) Gravitational Capture Envelopes
  const captureBoundaries: LagrangePathCurve[] = [
    buildCircleCurve3D('M2-hill-capture', 'Secondary Hill Capture Basin', 'M2', 1.0, rH * 0.72, 56),
    buildCircleCurve3D('M1-inner-capture', 'Primary Inner Capture Zone', 'M1', 0.0, Math.max(0.24, 1 - rH * 2.4), 64),
  ];

  // 6. Unstable Collinear Saddle Zones around L1, L2, L3
  const unstableZones: LagrangeStabilityPolygon[] = [
    {
      id: 'L1-unstable-zone',
      kind: 'unstable-saddle',
      anchor: 'L1',
      outline: buildSaddleZonePolygon(points.l1, rH * 0.42, rH * 0.72, 32),
      center: points.l1,
    },
    {
      id: 'L2-unstable-zone',
      kind: 'unstable-saddle',
      anchor: 'L2',
      outline: buildSaddleZonePolygon(points.l2, rH * 0.44, rH * 0.76, 32),
      center: points.l2,
    },
    {
      id: 'L3-unstable-zone',
      kind: 'unstable-saddle',
      anchor: 'L3',
      outline: buildSaddleZonePolygon(points.l3, rH * 0.34, rH * 0.85, 32),
      center: points.l3,
    },
  ];

  return {
    muVis,
    points,
    stableManifolds,
    unstableManifolds,
    haloOrbits,
    tadpolePaths,
    horseshoePath,
    captureBoundaries,
    stableRegions,
    unstableZones,
  };
}

/**
 * Selects the secondary body for the Lagrange Point Path configuration:
 * uses the currently focused planet if present, otherwise Earth (for Solar System) or the
 * system's primary habitable/reference planet.
 */
export function pickLagrangePathTargetPlanet(
  system: StarSystemData,
  focusedBodyId: string | null
): CelestialBodyData | null {
  if (focusedBodyId) {
    const focused = system.planets.find((p) => p.id === focusedBodyId);
    if (focused) return focused;
  }
  const earth = system.planets.find((p) => p.id === 'earth');
  if (earth) return earth;
  // Prefer a planet inside or near the habitable zone, else the most massive planet
  const hzMid = 0.5 * (system.habitableZoneAU[0] + system.habitableZoneAU[1]);
  const sorted = [...system.planets].sort(
    (a, b) => Math.abs(a.semiMajorAxisAU - hzMid) - Math.abs(b.semiMajorAxisAU - hzMid)
  );
  return sorted[0] ?? null;
}

/**
 * Computes exact physical CR3BP mission-planning telemetry for the active Primary (Star) and
 * Secondary (Planet) pair using real physical masses and semi-major axes.
 */
export function computeLagrangePathTelemetry(
  system: StarSystemData,
  planet: CelestialBodyData
): LagrangePathTelemetry {
  const starMassEarth = Math.max(1, system.starMassSolar * SOLAR_MASS_IN_EARTH_MASSES);
  const muPhys = planet.massEarth / (starMassEarth + planet.massEarth);
  const exact = solveCr3bpLagrangePoints(muPhys);

  const aAU = Math.max(1e-4, planet.semiMajorAxisAU);
  const l1DistAU = Math.abs(1 - exact.l1.x) * aAU;
  const l2DistAU = Math.abs(exact.l2.x - 1) * aAU;

  // Halo orbit period near L1/L2 is approximately P_orbit / 2.02 in the small-mu CR3BP limit
  const haloPeriodDays = Math.max(0.1, planet.orbitalPeriodDays / 2.02);

  // Representative L1/L2 station-keeping delta-v scales with orbital speed (Sun-Earth ~2.4 m/s/yr for JWST/SOHO)
  const vOrbKmS = (2 * Math.PI * aAU * AU_KM) / Math.max(1, planet.orbitalPeriodDays * 86400);
  const l12StationKeepingMsYr = Math.max(0.4, Math.min(85, 2.4 * (vOrbKmS / 29.78)));

  return {
    primaryName: system.star.name,
    secondaryName: planet.name,
    secondaryId: planet.id,
    muPhys,
    isL4L5Stable: exact.isL4L5Stable,
    l1DistanceAU: l1DistAU,
    l2DistanceAU: l2DistAU,
    l1DistanceKm: l1DistAU * AU_KM,
    l2DistanceKm: l2DistAU * AU_KM,
    jacobiL1: exact.jacobi.l1,
    jacobiL2: exact.jacobi.l2,
    jacobiL45: exact.jacobi.l45,
    haloPeriodDays,
    l12StationKeepingMsYr,
  };
}

export function formatLagrangeDistanceKm(km: number): string {
  if (!Number.isFinite(km) || km <= 0) return '—';
  if (km >= 1e9) return `${(km / 1e9).toFixed(2)}B km`;
  if (km >= 1e6) return `${(km / 1e6).toFixed(2)}M km`;
  if (km >= 1e3) return `${(km / 1e3).toFixed(0)}k km`;
  return `${km.toFixed(0)} km`;
}

export function formatMassRatioScientific(mu: number): string {
  if (!Number.isFinite(mu) || mu <= 0) return '—';
  if (mu >= 0.01) return mu.toFixed(4);
  const exp = Math.floor(Math.log10(mu));
  const mant = mu / Math.pow(10, exp);
  return `${mant.toFixed(2)}×10${toSuperscript(exp)}`;
}

function toSuperscript(n: number): string {
  const map: Record<string, string> = {
    '-': '⁻',
    '0': '⁰',
    '1': '¹',
    '2': '²',
    '3': '³',
    '4': '⁴',
    '5': '⁵',
    '6': '⁶',
    '7': '⁷',
    '8': '⁸',
    '9': '⁹',
  };
  return String(n)
    .split('')
    .map((ch) => map[ch] ?? ch)
    .join('');
}

export interface LagrangeMarkerPulseState {
  /** Subtle breathing scale for the equilibrium nucleus core (around 1.0) */
  coreScale: number;
  /** Subtle breathing scale for the primary diamond/circle reticle */
  reticleScale: number;
  /** Modulated opacity for the primary reticle */
  reticleOpacity: number;
  /** Soft background-separating radial glow halo scale multiplier */
  haloScale: number;
  /** Soft additive radial glow halo opacity */
  haloOpacity: number;
  /** Outward-expanding subtle beacon echo ring scale */
  echoScale: number;
  /** Smoothly fading opacity for the expanding echo ring */
  echoOpacity: number;
}

/**
 * Computes a calm, subtle pulsing envelope for L1–L5 Lagrange point markers when the
 * Lagrange Point Path visualization is enabled, making equilibrium points clearly
 * distinguishable from static background stars without harsh flashing.
 *
 * - Saddle points (L1–L3) breathe at ~0.46 Hz; stable Trojan wells (L4–L5) at ~0.38 Hz.
 * - Each point receives a staggered phase offset so the 5 markers pulse organically.
 * - Honors `reducedMotion` with a steady, enhanced-contrast static state.
 */
export function computeLagrangeMarkerPulse(
  elapsedSec: number,
  pointIndex: number,
  stability: 'saddle' | 'stable',
  reducedMotion = false
): LagrangeMarkerPulseState {
  if (reducedMotion || !Number.isFinite(elapsedSec)) {
    return {
      coreScale: 1.05,
      reticleScale: 1.0,
      reticleOpacity: 0.9,
      haloScale: 1.04,
      haloOpacity: 0.34,
      echoScale: 1.22,
      echoOpacity: 0.14,
    };
  }

  const phaseOffset = pointIndex * 0.85;
  const breathFreqRad = stability === 'saddle' ? 2.85 : 2.35; // ~0.45 Hz / ~0.37 Hz
  // Smooth [0, 1] sinusoidal breathing factor
  const breath = 0.5 + 0.5 * Math.sin(elapsedSec * breathFreqRad + phaseOffset);

  // Slow expanding beacon ring (~2.9s cycle for saddles, ~3.4s for stable wells)
  const echoPeriodSec = stability === 'saddle' ? 2.9 : 3.4;
  const echoPhase = (((elapsedSec + pointIndex * 0.52) / echoPeriodSec) % 1 + 1) % 1;
  // Ease-out radial expansion from 1.0x -> 2.25x
  const easedEcho = 1 - (1 - echoPhase) * (1 - echoPhase);
  // Smooth fade-in then graceful fade-out to zero (no abrupt jump at wrap)
  const echoFadeIn = Math.min(1, echoPhase / 0.16);
  const echoFadeOut = Math.pow(Math.max(0, 1 - echoPhase), 1.45);
  const echoOpacity = 0.42 * echoFadeIn * echoFadeOut;

  return {
    coreScale: 0.94 + breath * (stability === 'saddle' ? 0.24 : 0.2),
    reticleScale: 0.96 + breath * 0.13,
    reticleOpacity: 0.72 + breath * 0.26,
    haloScale: 0.88 + breath * 0.36,
    haloOpacity: (stability === 'saddle' ? 0.24 : 0.26) + breath * 0.24,
    echoScale: 1.0 + easedEcho * 1.25,
    echoOpacity,
  };
}

export type LagrangeTargetId = 'L1' | 'L2' | 'L3' | 'L4' | 'L5';

export const LAGRANGE_TARGET_IDS: ReadonlyArray<LagrangeTargetId> = [
  'L1',
  'L2',
  'L3',
  'L4',
  'L5',
];

export interface GhostManeuverBurnNode {
  id: 'departure' | 'midcourse' | 'insertion';
  label: string;
  position: Cr3bpPoint3D;
}

export interface GhostManeuverGeometry {
  targetId: LagrangeTargetId;
  targetPoint: Cr3bpPoint3D;
  maneuverLabel: string;
  /** Ordered 3D points in Star-centered normalized rotating frame (M1 at (0,0,0), M2 at (1,0,0)) */
  points: Cr3bpPoint3D[];
  burns: GhostManeuverBurnNode[];
}

export interface GhostManeuverTelemetry {
  targetId: LagrangeTargetId;
  primaryName: string;
  secondaryName: string;
  maneuverLabel: string;
  totalDeltaVKmS: number;
  departureDeltaVKmS: number;
  insertionDeltaVKmS: number;
  tofDays: number;
}

function evalCubicBezier3D(
  p0: Cr3bpPoint3D,
  p1: Cr3bpPoint3D,
  p2: Cr3bpPoint3D,
  p3: Cr3bpPoint3D,
  t: number
): Cr3bpPoint3D {
  const u = 1 - t;
  const u2 = u * u;
  const u3 = u2 * u;
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x: u3 * p0.x + 3 * u2 * t * p1.x + 3 * u * t2 * p2.x + t3 * p3.x,
    y: u3 * p0.y + 3 * u2 * t * p1.y + 3 * u * t2 * p2.y + t3 * p3.y,
    z: u3 * p0.z + 3 * u2 * t * p1.z + 3 * u * t2 * p2.z + t3 * p3.z,
  };
}

/**
 * Generates a realistic co-rotating CR3BP ghost spacecraft maneuver trajectory connecting
 * the secondary body (at x = 1, z = 0) to a selected Lagrange point (L1–L5):
 * - L1 / L2: Coriolis-deflected ballistic manifold transfer curving onto the 3D Halo orbit.
 * - L3: Inner faster phasing arc advancing 180° around the primary star into L3.
 * - L4 (+60°): Faster inner phasing drift arc advancing prograde into the leading Trojan well.
 * - L5 (−60°): Slower outer phasing drift arc drifting retrograde into the trailing Trojan well.
 */
export function computeGhostManeuverGeometry(
  muVisInput: number,
  targetId: LagrangeTargetId,
  departureRadiusNorm = 0.032,
  segments = 96
): GhostManeuverGeometry {
  const muVis = Math.max(0.0045, Math.min(0.028, muVisInput));
  const eq = solveCr3bpLagrangePoints(muVis);
  const rH = Math.cbrt(muVis / 3);
  const depR = Math.max(0.024, Math.min(rH * 0.42, departureRadiusNorm));

  const points: Cr3bpPoint3D[] = [];
  let targetPoint: Cr3bpPoint3D;
  let maneuverLabel: string;

  if (targetId === 'L1' || targetId === 'L2') {
    const isL1 = targetId === 'L1';
    const sign = isL1 ? -1 : 1; // -1 = sunward (L1), +1 = anti-solar (L2)
    const xL = isL1 ? eq.l1.x : eq.l2.x;
    // Join the 3D Halo orbit at its natural manifold tangency elevation
    const haloY = (isL1 ? 1 : -1) * rH * 0.24;
    const haloZ = sign * rH * 0.16;
    targetPoint = { x: xL, y: haloY, z: haloZ };
    maneuverLabel = isL1 ? 'Sunward Manifold Halo Transfer' : 'Anti-Solar Halo Transfer';

    // Depart tangentially from a low parking orbit around M2 (1, 0, 0)
    const p0: Cr3bpPoint3D = {
      x: 1 + sign * depR * 0.72,
      y: 0,
      z: -sign * depR * 0.85,
    };
    // Coriolis deflection bows prograde/retrograde during cruise before curving cleanly into Halo
    const spanX = xL - 1;
    const p1: Cr3bpPoint3D = {
      x: 1 + spanX * 0.34,
      y: haloY * 0.18,
      z: -sign * rH * 0.52,
    };
    const p2: Cr3bpPoint3D = {
      x: 1 + spanX * 0.82,
      y: haloY * 0.88,
      z: -sign * rH * 0.24,
    };
    const p3: Cr3bpPoint3D = targetPoint;

    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      points.push(evalCubicBezier3D(p0, p1, p2, p3, t));
    }
  } else if (targetId === 'L4' || targetId === 'L5') {
    const isL4 = targetId === 'L4';
    const side = isL4 ? 1 : -1;
    const eqPt = isL4 ? eq.l4 : eq.l5;
    targetPoint = { x: eqPt.x, y: 0, z: eqPt.z };
    maneuverLabel = isL4 ? 'Leading Trojan Phasing Drift' : 'Trailing Trojan Phasing Drift';

    // L4 (+60°): drop slightly inside r < 1 (faster inner phasing orbit) to catch up prograde
    // L5 (-60°): rise slightly outside r > 1 (slower outer phasing orbit) to drift trailing
    const startTheta = side * Math.max(0.035, depR * 0.95);
    const endTheta = side * (Math.PI / 3);
    const radialDip = isL4 ? -Math.max(0.11, rH * 0.65) : Math.max(0.115, rH * 0.68);
    const maxLiftY = rH * 0.12 * side;

    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      // Smooth S-curve angular drift + bell-shaped radial phasing excursion
      const smoothT = t * t * (3 - 2 * t);
      const theta = startTheta + (endTheta - startTheta) * (0.25 * t + 0.75 * smoothT);
      const radialEnv = Math.sin(Math.PI * t);
      // Slight elliptical phasing ripple (2 half-loops) evoking real synodic transfer loops
      const epicycle = 0.024 * Math.sin(2 * Math.PI * t) * radialEnv;
      const r = 1 + radialDip * Math.pow(radialEnv, 0.88) + epicycle;
      const y = maxLiftY * Math.sin(Math.PI * t);
      points.push({
        x: Math.cos(theta) * r,
        y,
        z: Math.sin(theta) * r,
      });
    }
    // Snap exact endpoints
    points[points.length - 1] = { ...targetPoint };
  } else {
    // L3 (180° opposite across host star): inner prograde resonant phasing orbit
    targetPoint = { x: eq.l3.x, y: 0, z: eq.l3.z };
    maneuverLabel = 'Inner Resonant Phasing Transfer';

    const startTheta = Math.max(0.04, depR * 0.95);
    const endTheta = Math.PI;
    const rTarget = Math.abs(eq.l3.x);
    const innerDip = -Math.max(0.155, rH * 0.82);

    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const theta = startTheta + (endTheta - startTheta) * t;
      const baseR = 1 + (rTarget - 1) * t;
      const env = Math.sin(Math.PI * t);
      const phasingRipple = 0.032 * Math.sin(3 * Math.PI * t) * env;
      const r = baseR + innerDip * Math.pow(env, 0.82) + phasingRipple;
      const y = rH * 0.14 * Math.sin(Math.PI * t);
      points.push({
        x: Math.cos(theta) * r,
        y,
        z: Math.sin(theta) * r,
      });
    }
    points[points.length - 1] = { ...targetPoint };
  }

  const midIdx = Math.floor(points.length * 0.5);
  const burns: GhostManeuverBurnNode[] = [
    {
      id: 'departure',
      label: 'Departure Burn',
      position: { ...points[0] },
    },
    {
      id: 'midcourse',
      label: 'Mid-Course Correction',
      position: { ...points[midIdx] },
    },
    {
      id: 'insertion',
      label: `${targetId} Insertion`,
      position: { ...points[points.length - 1] },
    },
  ];

  return {
    targetId,
    targetPoint,
    maneuverLabel,
    points,
    burns,
  };
}

/**
 * Computes physical mission-planning estimates (Δv in km/s and Time of Flight in days)
 * for a hypothetical spacecraft transfer from the secondary body's parking/SOI boundary
 * to the selected Lagrange point (L1–L5).
 */
export function computeGhostManeuverTelemetry(
  system: StarSystemData,
  planet: CelestialBodyData,
  targetId: LagrangeTargetId
): GhostManeuverTelemetry {
  const aAU = Math.max(1e-4, planet.semiMajorAxisAU);
  const periodDays = Math.max(0.05, planet.orbitalPeriodDays);
  const vOrbKmS = (2 * Math.PI * aAU * AU_KM) / (periodDays * 86400);

  let depFrac: number;
  let insFrac: number;
  let tofPeriodFrac: number;
  let maneuverLabel: string;

  switch (targetId) {
    case 'L1':
      // Low-energy manifold transfer from planetary SOI boundary (~115 m/s for Earth-Sun L1)
      depFrac = 0.0028;
      insFrac = 0.0011;
      tofPeriodFrac = 0.082; // ~30 days for Earth
      maneuverLabel = 'Sunward Manifold Halo';
      break;
    case 'L2':
      // JWST-class direct/manifold L2 Halo transfer (~125 m/s post-escape, ~29-30d cruise)
      depFrac = 0.0031;
      insFrac = 0.0012;
      tofPeriodFrac = 0.081; // ~29.6 days for Earth
      maneuverLabel = 'Anti-Solar Halo Transfer';
      break;
    case 'L4':
      // Direct 2-burn inner phasing transfer to +60° leading Trojan well
      depFrac = 0.026;
      insFrac = 0.025;
      tofPeriodFrac = 0.56; // ~205 days for Earth
      maneuverLabel = 'Leading Trojan Drift';
      break;
    case 'L5':
      // Direct 2-burn outer phasing transfer to -60° trailing Trojan well
      depFrac = 0.027;
      insFrac = 0.026;
      tofPeriodFrac = 0.62; // ~226 days for Earth
      maneuverLabel = 'Trailing Trojan Drift';
      break;
    case 'L3':
    default:
      // Opposite-side 180° inner resonant phasing transfer across host star
      depFrac = 0.056;
      insFrac = 0.054;
      tofPeriodFrac = 0.92; // ~336 days for Earth
      maneuverLabel = 'Inner Resonant Phasing';
      break;
  }

  const departureDeltaVKmS = vOrbKmS * depFrac;
  const insertionDeltaVKmS = vOrbKmS * insFrac;

  return {
    targetId,
    primaryName: system.star.name,
    secondaryName: planet.name,
    maneuverLabel,
    totalDeltaVKmS: departureDeltaVKmS + insertionDeltaVKmS,
    departureDeltaVKmS,
    insertionDeltaVKmS,
    tofDays: periodDays * tofPeriodFrac,
  };
}

export function formatManeuverDeltaV(deltaVKmS: number): string {
  if (!Number.isFinite(deltaVKmS) || deltaVKmS <= 0) return '—';
  if (deltaVKmS < 1.0) {
    return `${Math.round(deltaVKmS * 1000)} m/s`;
  }
  return `${deltaVKmS.toFixed(2)} km/s`;
}

export function formatManeuverTofDays(days: number): string {
  if (!Number.isFinite(days) || days <= 0) return '—';
  if (days < 2) return `${(days * 24).toFixed(1)} h`;
  if (days < 120) return `${days.toFixed(0)} d`;
  if (days < 730) return `${(days / 30.4375).toFixed(1)} mo`;
  return `${(days / 365.25).toFixed(2)} yr`;
}

export interface LagrangePointTooltipData {
  pointId: LagrangeTargetId;
  pointRole: string;
  primaryName: string;
  secondaryName: string;
  stabilityType: 'Stable' | 'Unstable';
  stabilityDetail: string;
  distanceFromPrimaryAU: number;
  distanceFromPrimaryKm: number;
  distanceFromSecondaryAU: number;
  distanceFromSecondaryKm: number;
  jacobiConstant: number;
  accentHex: string;
}

const LAGRANGE_POINT_ROLES: Record<LagrangeTargetId, string> = {
  L1: 'Inner Collinear',
  L2: 'Outer Collinear',
  L3: 'Opposite Collinear',
  L4: 'Leading Trojan (+60°)',
  L5: 'Trailing Trojan (−60°)',
};

/**
 * Computes exact CR3BP stability classification and instantaneous physical distances from the
 * primary (host star) and secondary (planet) bodies for a hovered L1–L5 Lagrange point marker.
 */
export function computeLagrangePointTooltipData(
  system: StarSystemData,
  planet: CelestialBodyData,
  pointId: LagrangeTargetId,
  instantaneousSeparationAU?: number
): LagrangePointTooltipData {
  const starMassEarth = Math.max(1, system.starMassSolar * SOLAR_MASS_IN_EARTH_MASSES);
  const muPhys = planet.massEarth / (starMassEarth + planet.massEarth);
  const pts = solveCr3bpLagrangePoints(muPhys);

  const sepAU =
    instantaneousSeparationAU !== undefined &&
    Number.isFinite(instantaneousSeparationAU) &&
    instantaneousSeparationAU > 0
      ? instantaneousSeparationAU
      : Math.max(1e-4, planet.semiMajorAxisAU);

  let ptCoord: Cr3bpPoint2D;
  let jacobiConstant: number;
  let isStable: boolean;
  let stabilityDetail: string;
  let accentHex: string;

  switch (pointId) {
    case 'L1':
      ptCoord = pts.l1;
      jacobiConstant = pts.jacobi.l1;
      isStable = false;
      stabilityDetail = 'Collinear saddle · station-keeping required';
      accentHex = '#fbbf24';
      break;
    case 'L2':
      ptCoord = pts.l2;
      jacobiConstant = pts.jacobi.l2;
      isStable = false;
      stabilityDetail = 'Collinear saddle · station-keeping required';
      accentHex = '#fbbf24';
      break;
    case 'L3':
      ptCoord = pts.l3;
      jacobiConstant = pts.jacobi.l3;
      isStable = false;
      stabilityDetail = 'Anti-orbital saddle · resonant drift';
      accentHex = '#fb7185';
      break;
    case 'L4':
      ptCoord = pts.l4;
      jacobiConstant = pts.jacobi.l45;
      isStable = pts.isL4L5Stable;
      stabilityDetail = isStable
        ? 'Coriolis-bound Trojan equilibrium'
        : 'Unstable · μ exceeds Routh limit';
      accentHex = isStable ? '#34d399' : '#fb7185';
      break;
    case 'L5':
    default:
      ptCoord = pts.l5;
      jacobiConstant = pts.jacobi.l45;
      isStable = pts.isL4L5Stable;
      stabilityDetail = isStable
        ? 'Coriolis-bound Trojan equilibrium'
        : 'Unstable · μ exceeds Routh limit';
      accentHex = isStable ? '#34d399' : '#fb7185';
      break;
  }

  // Star-centered normalized frame places Primary (M1) at (0, 0) and Secondary (M2) at (1, 0)
  const normDistPrimary = Math.hypot(ptCoord.x, ptCoord.z);
  const normDistSecondary = Math.hypot(ptCoord.x - 1, ptCoord.z);

  const distanceFromPrimaryAU = normDistPrimary * sepAU;
  const distanceFromPrimaryKm = distanceFromPrimaryAU * AU_KM;
  const distanceFromSecondaryAU = normDistSecondary * sepAU;
  const distanceFromSecondaryKm = distanceFromSecondaryAU * AU_KM;

  return {
    pointId,
    pointRole: LAGRANGE_POINT_ROLES[pointId],
    primaryName: system.star.name,
    secondaryName: planet.name,
    stabilityType: isStable ? 'Stable' : 'Unstable',
    stabilityDetail,
    distanceFromPrimaryAU,
    distanceFromPrimaryKm,
    distanceFromSecondaryAU,
    distanceFromSecondaryKm,
    jacobiConstant,
    accentHex,
  };
}

/**
 * Formats astronomical distance from the primary star with enough precision to distinguish
 * collinear L1/L2 offsets from the secondary orbit across both compact exoplanets and outer giants.
 */
export function formatPrimaryDistanceAU(au: number): string {
  if (!Number.isFinite(au) || au <= 0) return '—';
  if (au >= 10) return `${au.toFixed(3)} AU`;
  return `${au.toFixed(4)} AU`;
}

export function formatPrimaryDistanceKm(km: number): string {
  if (!Number.isFinite(km) || km <= 0) return '—';
  if (km >= 1e9) return `${(km / 1e9).toFixed(2)}B km`;
  if (km >= 1e6) return `${(km / 1e6).toFixed(2)}M km`;
  if (km >= 1e3) return `${Math.round(km).toLocaleString('en-US')} km`;
  return `${km.toFixed(0)} km`;
}

export interface GhostPathArrivalTelemetry {
  targetId: LagrangeTargetId;
  primaryName: string;
  secondaryName: string;
  maneuverLabel: string;
  /** Instantaneous orbital velocity of the departing body (km/s) */
  orbitalVelocityKmS: number;
  /** Mean circular orbital velocity of the departing body (km/s) */
  meanOrbitalVelocityKmS: number;
  /** Effective velocity-adjusted total transfer time in physical mission days */
  missionTofDays: number;
  /** Remaining mission days from current probe progress (0..1) to Lagrange arrival */
  remainingMissionDays: number;
  /** Total estimated transfer path length (km) */
  transferDistanceKm: number;
  /** Total maneuver Δv (km/s) */
  totalDeltaVKmS: number;
  /** Active simulated time scale (simulated days per real second) */
  timeScaleDaysPerSec: number;
  /** Whether simulation clock is currently advancing */
  isPlaying: boolean;
  /** Current spacecraft transit progress fraction along the ghost arc (0..1) */
  progress01: number;
  /** Wall-clock seconds for the full transfer at the active simulated time scale */
  simRealSecondsTotal: number;
  /** Wall-clock seconds remaining until arrival at the active simulated time scale */
  simRealSecondsRemaining: number;
}

/**
 * Computes spacecraft time-to-arrival for the active ghost maneuver path based on the
 * departing body's instantaneous orbital velocity and the active simulation time scale
 * (simulated days per real second).
 */
export function computeGhostPathArrivalTelemetry(params: {
  system: StarSystemData;
  planet: CelestialBodyData;
  targetId: LagrangeTargetId;
  currentOrbitalVelocityKmS?: number;
  timeScaleDaysPerSec: number;
  isPlaying: boolean;
  progress01?: number;
  gravityAssistEnabled?: boolean;
}): GhostPathArrivalTelemetry {
  const {
    system,
    planet,
    targetId,
    currentOrbitalVelocityKmS,
    timeScaleDaysPerSec,
    isPlaying,
    progress01 = 0,
    gravityAssistEnabled = false,
  } = params;

  const base = computeGhostManeuverTelemetry(system, planet, targetId);
  const assist = gravityAssistEnabled
    ? computeGravityAssistTelemetry(system, planet, targetId)
    : null;
  const activeDepartureDv = assist ? assist.assistedDepartureDeltaVKmS : base.departureDeltaVKmS;
  const activeTotalDv = assist ? assist.assistedTotalDeltaVKmS : base.totalDeltaVKmS;
  const activeTofDays = assist ? assist.assistedTofDays : base.tofDays;
  const activeLabel = assist ? assist.maneuverLabel : base.maneuverLabel;

  const aAU = Math.max(1e-4, planet.semiMajorAxisAU);
  const periodDays = Math.max(0.05, planet.orbitalPeriodDays);
  const meanOrbitalVelocityKmS = (2 * Math.PI * aAU * AU_KM) / (periodDays * 86400);

  const orbitalVelocityKmS =
    currentOrbitalVelocityKmS !== undefined &&
    Number.isFinite(currentOrbitalVelocityKmS) &&
    currentOrbitalVelocityKmS > 0.01
      ? currentOrbitalVelocityKmS
      : meanOrbitalVelocityKmS;

  // Higher instantaneous orbital velocity (e.g., near perihelion) shortens transfer transit time
  const velocityScale =
    (meanOrbitalVelocityKmS + activeDepartureDv) /
    (orbitalVelocityKmS + activeDepartureDv);
  const missionTofDays = Math.max(0.01, activeTofDays * velocityScale);

  const clampedProgress = Math.max(0, Math.min(1, Number.isFinite(progress01) ? progress01 : 0));
  const remainingMissionDays = missionTofDays * (1 - clampedProgress);
  const transferDistanceKm =
    (orbitalVelocityKmS + activeDepartureDv) * (missionTofDays * 86400);

  const absRate = Math.max(1e-6, Math.abs(timeScaleDaysPerSec));
  const simRealSecondsTotal = missionTofDays / absRate;
  const simRealSecondsRemaining = remainingMissionDays / absRate;

  return {
    targetId,
    primaryName: base.primaryName,
    secondaryName: base.secondaryName,
    maneuverLabel: activeLabel,
    orbitalVelocityKmS,
    meanOrbitalVelocityKmS,
    missionTofDays,
    remainingMissionDays,
    transferDistanceKm,
    totalDeltaVKmS: activeTotalDv,
    timeScaleDaysPerSec,
    isPlaying,
    progress01: clampedProgress,
    simRealSecondsTotal,
    simRealSecondsRemaining,
  };
}

/**
 * Formats a real-time simulation arrival duration in seconds into concise, readable units.
 */
export function formatSimRealDurationSec(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '—';
  if (seconds < 0.05) return '<0.1 s';
  if (seconds < 60) return `${seconds.toFixed(1)} s`;
  if (seconds < 3600) {
    const mins = Math.floor(seconds / 60);
    const secs = Math.round(seconds % 60);
    if (secs === 60) return `${mins + 1}m 00s`;
    return `${mins}m ${secs.toString().padStart(2, '0')}s`;
  }
  if (seconds < 86400) {
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    return `${hrs}h ${mins.toString().padStart(2, '0')}m`;
  }
  const days = seconds / 86400;
  if (days < 365) return `${days.toFixed(1)} d`;
  return `${(days / 365.25).toFixed(2)} yr`;
}

export function formatSimTimeScaleRate(daysPerSec: number): string {
  if (!Number.isFinite(daysPerSec) || daysPerSec === 0) return '0 d/s';
  const abs = Math.abs(daysPerSec);
  const sign = daysPerSec < 0 ? '−' : '';
  if (abs < 0.1) return `${sign}${abs.toFixed(3)} d/s`;
  if (abs < 10) return `${sign}${Number(abs.toFixed(2))} d/s`;
  if (abs < 1000) return `${sign}${Math.round(abs)} d/s`;
  return `${sign}${(abs / 365.25).toFixed(1)} yr/s`;
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Generates a safe lowercase filename for exporting a Lagrange maneuver trajectory CSV.
 */
export function buildLagrangeManeuverCsvFilename(
  systemId: string,
  planetId: string,
  targetId: LagrangeTargetId
): string {
  const slug = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'body';
  return `${slug(systemId)}-${slug(planetId)}-to-${targetId.toLowerCase()}-trajectory.csv`;
}

/**
 * Generates an RFC 4180 CSV dataset of the planned 3D co-rotating maneuver trajectory from a
 * secondary body to a Lagrange point (L1–L5) for external flight dynamics & mission analysis.
 */
export function buildLagrangeManeuverTrajectoryCsv(params: {
  system: StarSystemData;
  planet: CelestialBodyData;
  targetId: LagrangeTargetId;
  muVis?: number;
  departureRadiusNorm?: number;
  instantaneousSeparationAU?: number;
  currentOrbitalVelocityKmS?: number;
  timeScaleDaysPerSec?: number;
  isPlaying?: boolean;
  segments?: number;
  gravityAssistEnabled?: boolean;
}): string {
  const {
    system,
    planet,
    targetId,
    muVis = 0.014,
    departureRadiusNorm = 0.032,
    instantaneousSeparationAU,
    currentOrbitalVelocityKmS,
    timeScaleDaysPerSec = 1,
    isPlaying = true,
    segments = 96,
    gravityAssistEnabled = false,
  } = params;

  const sepAU =
    instantaneousSeparationAU !== undefined &&
    Number.isFinite(instantaneousSeparationAU) &&
    instantaneousSeparationAU > 0
      ? instantaneousSeparationAU
      : Math.max(1e-4, planet.semiMajorAxisAU);

  const assistTele = gravityAssistEnabled
    ? computeGravityAssistTelemetry(system, planet, targetId)
    : null;
  const assistPlan =
    gravityAssistEnabled && assistTele
      ? computeGravityAssistManeuverGeometry({
          muVisInput: muVis,
          targetId,
          assistBody: assistTele.assistBody,
          departureRadiusNorm,
          segments,
        })
      : null;
  const plan =
    assistPlan ?? computeGhostManeuverGeometry(muVis, targetId, departureRadiusNorm, segments);
  const tooltipInfo = computeLagrangePointTooltipData(system, planet, targetId, sepAU);
  const baseManeuver = computeGhostManeuverTelemetry(system, planet, targetId);
  const depBurnDv = assistTele
    ? assistTele.assistedDepartureDeltaVKmS
    : baseManeuver.departureDeltaVKmS;
  const insBurnDv = assistTele
    ? assistTele.assistedInsertionDeltaVKmS
    : baseManeuver.insertionDeltaVKmS;
  const totBurnDv = assistTele
    ? assistTele.assistedTotalDeltaVKmS
    : baseManeuver.totalDeltaVKmS;
  const arrival = computeGhostPathArrivalTelemetry({
    system,
    planet,
    targetId,
    currentOrbitalVelocityKmS,
    timeScaleDaysPerSec,
    isPlaying,
    progress01: 0,
    gravityAssistEnabled,
  });

  const n = plan.points.length;
  const midIdx = assistPlan ? assistPlan.flybyIndex : Math.floor(n * 0.5);
  const totalTofDays = arrival.missionTofDays;
  const totalSimSec = arrival.simRealSecondsTotal;

  // Compute cumulative arc length in normalized rotating coordinates for segment speed estimation
  const cumLen: number[] = new Array(n).fill(0);
  for (let i = 1; i < n; i++) {
    const a = plan.points[i - 1];
    const b = plan.points[i];
    cumLen[i] = cumLen[i - 1] + Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  }
  const totalArcNorm = Math.max(1e-9, cumLen[n - 1]);
  const totalArcKm = totalArcNorm * sepAU * AU_KM;
  const avgRelSpeedKmS = totalArcKm / Math.max(1, totalTofDays * 86400);

  const header = [
    'step',
    'progress_fraction',
    'mission_elapsed_days',
    'mission_elapsed_hours',
    'sim_real_time_sec',
    'phase_event',
    'x_rot_norm',
    'y_rot_norm',
    'z_rot_norm',
    'x_rot_au',
    'y_rot_au',
    'z_rot_au',
    'x_rot_km',
    'y_rot_km',
    'z_rot_km',
    'dist_primary_au',
    'dist_primary_km',
    'dist_secondary_km',
    'rel_transfer_speed_kms',
    'burn_delta_v_kms',
    'system_name',
    'primary_body',
    'secondary_body',
    'target_lagrange_point',
    'stability_type',
    'maneuver_profile',
  ];

  const rows: string[] = [header.join(',')];

  for (let i = 0; i < n; i++) {
    const pt = plan.points[i];
    const frac = n > 1 ? i / (n - 1) : 1;
    const elapsedDays = frac * totalTofDays;
    const elapsedHours = elapsedDays * 24;
    const simRealSec = frac * totalSimSec;

    let phaseEvent = 'Cruise';
    let burnDeltaV = 0;
    if (i === 0) {
      phaseEvent = 'Departure Burn';
      burnDeltaV = depBurnDv;
    } else if (i === midIdx) {
      phaseEvent = assistTele
        ? `${assistTele.assistBody.name} Gravity Assist`
        : 'Mid-Course Correction';
      burnDeltaV = assistTele ? 0 : totBurnDv * 0.04;
    } else if (i === n - 1) {
      phaseEvent = `${targetId} Insertion`;
      burnDeltaV = insBurnDv;
    }

    const xAU = pt.x * sepAU;
    const yAU = pt.y * sepAU;
    const zAU = pt.z * sepAU;
    const xKm = xAU * AU_KM;
    const yKm = yAU * AU_KM;
    const zKm = zAU * AU_KM;

    const distPrimaryAU = Math.hypot(xAU, yAU, zAU);
    const distPrimaryKm = distPrimaryAU * AU_KM;
    const distSecondaryKm = Math.hypot(pt.x - 1, pt.y, pt.z) * sepAU * AU_KM;

    // Local relative transfer velocity via central/one-sided finite difference scaled to physical ToF
    const iPrev = Math.max(0, i - 1);
    const iNext = Math.min(n - 1, i + 1);
    const segNorm = Math.hypot(
      plan.points[iNext].x - plan.points[iPrev].x,
      plan.points[iNext].y - plan.points[iPrev].y,
      plan.points[iNext].z - plan.points[iPrev].z
    );
    const dtSec = ((iNext - iPrev) / Math.max(1, n - 1)) * totalTofDays * 86400;
    const relSpeedKmS = dtSec > 0 ? (segNorm * sepAU * AU_KM) / dtSec : avgRelSpeedKmS;

    rows.push(
      [
        i,
        frac.toFixed(6),
        elapsedDays.toFixed(4),
        elapsedHours.toFixed(2),
        simRealSec.toFixed(3),
        escapeCsvCell(phaseEvent),
        pt.x.toFixed(6),
        pt.y.toFixed(6),
        pt.z.toFixed(6),
        xAU.toFixed(6),
        yAU.toFixed(6),
        zAU.toFixed(6),
        xKm.toFixed(1),
        yKm.toFixed(1),
        zKm.toFixed(1),
        distPrimaryAU.toFixed(6),
        distPrimaryKm.toFixed(1),
        distSecondaryKm.toFixed(1),
        relSpeedKmS.toFixed(4),
        burnDeltaV.toFixed(5),
        escapeCsvCell(system.name),
        escapeCsvCell(tooltipInfo.primaryName),
        escapeCsvCell(tooltipInfo.secondaryName),
        targetId,
        tooltipInfo.stabilityType,
        escapeCsvCell(plan.maneuverLabel),
      ].join(',')
    );
  }

  return rows.join('\n');
}

export interface GhostPathShimmerSpec {
  dashPeriod: number;
  dashDuty: number;
  dashSpeedNorm: number;
  shimmerWaveCount: number;
  shimmerSpeed: number;
  haloRadiusNorm: number;
}

export interface GhostPathShimmerSample {
  dashMask: number;
  shimmerPulse: number;
  probeWake: number;
  intensity: number;
  alpha: number;
}

function fract01(x: number): number {
  const f = x - Math.floor(x);
  return f < 0 ? f + 1 : f;
}

function smoothstep01(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x >= edge1 ? 1 : 0;
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Computes arc-length-aware shimmer and directional travel parameters for the ghost
 * maneuver trajectory so both short L1/L2 manifold arcs and long L3/L4/L5 phasing arcs
 * exhibit consistent, restrained directional motion toward the target Lagrange point.
 */
export function computeGhostPathShimmerSpec(
  totalArcLenNorm: number,
  targetId: LagrangeTargetId
): GhostPathShimmerSpec {
  const safeArc = Math.max(0.04, totalArcLenNorm);
  const isLongArc = targetId === 'L3' || targetId === 'L4' || targetId === 'L5';
  return {
    dashPeriod: isLongArc ? 0.056 : 0.034,
    dashDuty: 0.62,
    dashSpeedNorm: isLongArc ? 0.095 : 0.052,
    shimmerWaveCount: isLongArc ? 3.0 : 2.0,
    shimmerSpeed: isLongArc ? 0.34 : 0.44,
    haloRadiusNorm: Math.max(0.0022, Math.min(0.0042, safeArc * (isLongArc ? 0.0028 : 0.015))),
  };
}

/**
 * Evaluates the directional travel dash mask, forward-propagating shimmer wave, and
 * spacecraft wake illumination at a point along the ghost trajectory (matching the GLSL shaders).
 */
export function evaluateGhostPathShimmer(params: {
  progress01: number;
  arcDistNorm: number;
  totalArcLenNorm: number;
  targetId: LagrangeTargetId;
  elapsedSec: number;
  probeProgress01: number;
  reducedMotion?: boolean;
  hovered?: boolean;
}): GhostPathShimmerSample {
  const {
    progress01,
    arcDistNorm,
    totalArcLenNorm,
    targetId,
    elapsedSec,
    probeProgress01,
    reducedMotion = false,
    hovered = false,
  } = params;

  const spec = computeGhostPathShimmerSpec(totalArcLenNorm, targetId);
  const u = Math.max(0, Math.min(1, progress01));
  const t = reducedMotion ? 0 : elapsedSec;

  // Forward-marching soft dashes (crests move from departure u=0 toward Lagrange point u=1)
  const dashPhase = fract01((arcDistNorm - t * spec.dashSpeedNorm) / spec.dashPeriod);
  const dashIn = smoothstep01(0.0, 0.14, dashPhase);
  const dashOut = 1 - smoothstep01(spec.dashDuty - 0.1, spec.dashDuty + 0.06, dashPhase);
  const dashMask = dashIn * dashOut;

  // Asymmetric directional shimmer wave (soft trailing tail behind crest, crisp leading front)
  const peakPos = 0.82;
  const shimmerPhase = fract01(u * spec.shimmerWaveCount - t * spec.shimmerSpeed);
  const leadMask = 1 - smoothstep01(peakPos, 1.0, shimmerPhase);
  const tailMask = Math.pow(smoothstep01(0.0, peakPos, shimmerPhase), 2.3);
  const shimmerPulse = reducedMotion ? 0.35 * (0.5 + 0.5 * Math.sin(u * Math.PI)) : leadMask * tailMask;

  // Luminous wake trailing directly behind the gliding ghost spacecraft probe
  const behindDist = probeProgress01 - u;
  const aheadDist = u - probeProgress01;
  const wakeTail =
    behindDist >= 0 && behindDist < 0.24 ? Math.pow(1 - behindDist / 0.24, 2.0) : 0;
  const probeHalo =
    aheadDist >= 0 && aheadDist < 0.055 ? Math.pow(1 - aheadDist / 0.055, 2.0) * 0.55 : 0;
  const probeWake = Math.max(wakeTail, probeHalo);

  // Subtle endpoint taper so departure & insertion nodes stay legible
  const endFade = smoothstep01(0.0, 0.035, u) * smoothstep01(1.0, 0.965, u);
  const hoverGain = hovered ? 1.24 : 1.0;

  const intensity = Math.min(
    1.6,
    (0.45 + 0.55 * dashMask + 0.42 * shimmerPulse + 0.48 * probeWake) * hoverGain
  );
  const alpha = Math.min(
    1.0,
    (0.24 + 0.52 * dashMask + 0.24 * shimmerPulse + 0.22 * probeWake) *
      (0.35 + 0.65 * endFade) *
      (hovered ? 1.15 : 1.0)
  );

  return {
    dashMask,
    shimmerPulse,
    probeWake,
    intensity,
    alpha,
  };
}

export interface DepartureThrustVectorSpec {
  targetId: LagrangeTargetId;
  origin: Cr3bpPoint3D;
  direction: Cr3bpPoint3D;
  tip: Cr3bpPoint3D;
  /** Physical departure burn magnitude in km/s */
  departureDeltaVKmS: number;
  /** Normalized visual magnitude factor in [0, 1] for scaling & tick density */
  magnitudeFactor01: number;
  /** Visual vector length in normalized co-rotating frame units */
  visualLengthNorm: number;
  /** Number of calibrated graduation ticks along the thrust shaft (2–5) */
  tickCount: number;
  /** In-plane azimuth angle from local Prograde (+Z) toward Radial-Out (+X) in degrees (-180..+180] */
  azimuthDeg: number;
  /** Out-of-plane pitch elevation above the orbital plane (+Y) in degrees [-90..+90] */
  pitchDeg: number;
  /** Normalized RTN thrust components: radial (+X out), tangential (+Z prograde), normal (+Y) */
  rtn: { radial: number; tangential: number; normal: number };
  orientationLabel: string;
  magnitudeTier: 'Low-Energy' | 'Moderate' | 'High-Impulse';
  accentHex: string;
}

/**
 * Formats an in-plane burn azimuth angle relative to local Prograde (+Z) as a signed degree string.
 */
export function formatThrustAzimuth(azimuthDeg: number): string {
  if (!Number.isFinite(azimuthDeg)) return '0°';
  const rounded = Math.round(azimuthDeg);
  if (rounded === 0 || rounded === -0) return '0°';
  return rounded > 0 ? `+${rounded}°` : `${rounded}°`;
}

/**
 * Computes the orientation, RTN components, azimuth/pitch angles, and visual magnitude scaling
 * for the departure thrust vector required at the starting body to initiate a Lagrange transfer.
 */
export function computeDepartureThrustVector(params: {
  points: Cr3bpPoint3D[];
  targetId: LagrangeTargetId;
  departureDeltaVKmS: number;
}): DepartureThrustVectorSpec {
  const { points, targetId, departureDeltaVKmS } = params;
  const origin: Cr3bpPoint3D =
    points.length > 0 ? { ...points[0] } : { x: 1.03, y: 0, z: 0 };

  // Compute smooth initial tangent chord from departure burn point along trajectory
  const sampleIdx = Math.min(Math.max(1, points.length - 1), 3);
  const ahead: Cr3bpPoint3D =
    points.length > sampleIdx ? points[sampleIdx] : { x: origin.x + 0.05, y: origin.y, z: origin.z };

  let dx = ahead.x - origin.x;
  let dy = ahead.y - origin.y;
  let dz = ahead.z - origin.z;
  const len = Math.hypot(dx, dy, dz);
  if (len > 1e-9) {
    dx /= len;
    dy /= len;
    dz /= len;
  } else {
    dx = targetId === 'L1' ? -1 : 1;
    dy = 0;
    dz = 0;
  }

  const safeDv = Math.max(0.001, Number.isFinite(departureDeltaVKmS) ? departureDeltaVKmS : 0.1);
  // Smooth log-compressed magnitude mapping so low-energy L1/L2 burns vs phasing L3/L4/L5 burns
  // have immediately distinguishable arrow lengths without cluttering the rotating frame
  const magnitudeFactor01 = Math.max(
    0,
    Math.min(1, Math.log10(1 + safeDv * 12) / Math.log10(1 + 4.5 * 12))
  );
  const visualLengthNorm = 0.072 + magnitudeFactor01 * 0.165;
  const tickCount = Math.max(2, Math.min(5, Math.round(2 + magnitudeFactor01 * 3)));

  // Azimuth measured from local Prograde (+Z) toward Radial-Out (+X)
  const azimuthDeg = (Math.atan2(dx, dz) * 180) / Math.PI;
  const pitchDeg = (Math.asin(Math.max(-1, Math.min(1, dy))) * 180) / Math.PI;

  const absR = Math.abs(dx);
  const absT = Math.abs(dz);
  const rWord = dx >= 0 ? 'Rad-Out' : 'Rad-In';
  const tWord = dz >= 0 ? 'Prograde' : 'Retro';
  let orientationLabel: string;
  if (absT >= 0.85) {
    orientationLabel = dz >= 0 ? 'Prograde' : 'Retrograde';
  } else if (absR >= 0.85) {
    orientationLabel = dx >= 0 ? 'Radial-Out' : 'Radial-In';
  } else if (absR >= absT) {
    orientationLabel = `${rWord} · ${tWord}`;
  } else {
    orientationLabel = `${tWord} · ${rWord}`;
  }

  let magnitudeTier: 'Low-Energy' | 'Moderate' | 'High-Impulse';
  let accentHex: string;
  if (safeDv < 0.25) {
    magnitudeTier = 'Low-Energy';
    accentHex = '#fbbf24'; // Telemetry amber
  } else if (safeDv < 1.1) {
    magnitudeTier = 'Moderate';
    accentHex = '#fb923c'; // Thrust orange
  } else {
    magnitudeTier = 'High-Impulse';
    accentHex = '#f97316'; // High-impulse solar orange
  }

  return {
    targetId,
    origin,
    direction: { x: dx, y: dy, z: dz },
    tip: {
      x: origin.x + dx * visualLengthNorm,
      y: origin.y + dy * visualLengthNorm,
      z: origin.z + dz * visualLengthNorm,
    },
    departureDeltaVKmS: safeDv,
    magnitudeFactor01,
    visualLengthNorm,
    tickCount,
    azimuthDeg,
    pitchDeg,
    rtn: { radial: dx, tangential: dz, normal: dy },
    orientationLabel,
    magnitudeTier,
    accentHex,
  };
}

export interface GravityAssistBodyInfo {
  id: string;
  name: string;
  kind: 'moon' | 'planet' | 'oberth';
  swatchColor: string;
  orbitalRadiusRatio: number;
  massEarth: number;
  assistRole: string;
}

export interface GravityAssistTelemetry {
  targetId: LagrangeTargetId;
  assistBody: GravityAssistBodyInfo;
  directTotalDeltaVKmS: number;
  directDepartureDeltaVKmS: number;
  directInsertionDeltaVKmS: number;
  directTofDays: number;
  assistedTotalDeltaVKmS: number;
  assistedDepartureDeltaVKmS: number;
  assistedInsertionDeltaVKmS: number;
  assistedTofDays: number;
  deltaVSavedKmS: number;
  deltaVSavedPct: number;
  flybySpeedGainKmS: number;
  deflectionAngleDeg: number;
  maneuverLabel: string;
}

export interface GravityAssistManeuverGeometry extends GhostManeuverGeometry {
  directPoints: Cr3bpPoint3D[];
  assistBody: GravityAssistBodyInfo;
  flybyIndex: number;
  flybyBodyPos: Cr3bpPoint3D;
  periapsisPos: Cr3bpPoint3D;
  soiRadiusNorm: number;
  incomingDir: Cr3bpPoint3D;
  outgoingDir: Cr3bpPoint3D;
  boostDir: Cr3bpPoint3D;
}

/**
 * Selects the most physically relevant secondary moon or neighboring planet to provide a
 * gravity-assist slingshot along a transfer from `planet` to `targetId` (L1–L5).
 */
export function pickGravityAssistBody(
  system: StarSystemData,
  planet: CelestialBodyData,
  targetId: LagrangeTargetId
): GravityAssistBodyInfo {
  const moons = planet.moons ?? [];
  let bestMoon = moons.length > 0 ? moons[0] : null;
  for (let i = 1; i < moons.length; i++) {
    if (moons[i].radiusScene > (bestMoon?.radiusScene ?? 0)) {
      bestMoon = moons[i];
    }
  }

  const others = system.planets.filter((p) => p.id !== planet.id);
  const inner = others
    .filter((p) => p.semiMajorAxisAU < planet.semiMajorAxisAU)
    .sort((a, b) => b.semiMajorAxisAU - a.semiMajorAxisAU);
  const outer = others
    .filter((p) => p.semiMajorAxisAU > planet.semiMajorAxisAU)
    .sort((a, b) => a.semiMajorAxisAU - b.semiMajorAxisAU);

  const makeMoonInfo = (m: NonNullable<typeof bestMoon>): GravityAssistBodyInfo => {
    const sizeRatio = m.radiusScene / Math.max(0.18, planet.visualRadius);
    const estMassEarth = Math.max(0.0005, planet.massEarth * Math.pow(sizeRatio, 3) * 0.65);
    return {
      id: m.id,
      name: m.name,
      kind: 'moon',
      swatchColor: m.color || '#cbd5e1',
      orbitalRadiusRatio: 1.0,
      massEarth: estMassEarth,
      assistRole: `${m.name} Flyby`,
    };
  };

  const makePlanetInfo = (p: CelestialBodyData): GravityAssistBodyInfo => ({
    id: p.id,
    name: p.name,
    kind: 'planet',
    swatchColor: p.swatchColor,
    orbitalRadiusRatio: p.semiMajorAxisAU / Math.max(1e-4, planet.semiMajorAxisAU),
    massEarth: p.massEarth,
    assistRole: `${p.name} Slingshot`,
  });

  // L1 & L2 local transfers prefer a secondary moon flyby (e.g. WMAP lunar gravity assist)
  if (targetId === 'L1' || targetId === 'L2') {
    if (bestMoon) return makeMoonInfo(bestMoon);
    if (targetId === 'L1' && inner.length > 0) return makePlanetInfo(inner[0]);
    if (targetId === 'L2' && outer.length > 0) return makePlanetInfo(outer[0]);
    if (inner.length > 0) return makePlanetInfo(inner[0]);
    if (outer.length > 0) return makePlanetInfo(outer[0]);
  } else if (targetId === 'L5') {
    // L5 outer phasing drift prefers an outer neighboring planet, falling back to inner or moon
    if (outer.length > 0) return makePlanetInfo(outer[0]);
    if (inner.length > 0) return makePlanetInfo(inner[0]);
    if (bestMoon) return makeMoonInfo(bestMoon);
  } else {
    // L4 (+60° inner phasing) and L3 (180° inner resonant) prefer an inner neighboring planet
    if (inner.length > 0) return makePlanetInfo(inner[0]);
    if (outer.length > 0) return makePlanetInfo(outer[0]);
    if (bestMoon) return makeMoonInfo(bestMoon);
  }

  return {
    id: `${planet.id}-oberth`,
    name: planet.name,
    kind: 'oberth',
    swatchColor: planet.swatchColor,
    orbitalRadiusRatio: 1.0,
    massEarth: planet.massEarth,
    assistRole: 'Oberth Periapsis Assist',
  };
}

/**
 * Computes direct vs gravity-assisted propellant Δv requirements, Δv savings, flyby velocity
 * boost, hyperbolic deflection angle, and Time-of-Flight tradeoff for a Lagrange transfer.
 */
export function computeGravityAssistTelemetry(
  system: StarSystemData,
  planet: CelestialBodyData,
  targetId: LagrangeTargetId
): GravityAssistTelemetry {
  const direct = computeGhostManeuverTelemetry(system, planet, targetId);
  const assistBody = pickGravityAssistBody(system, planet, targetId);

  let savingsFrac: number;
  let tofPenaltyFrac: number;
  let deflectionAngleDeg: number;

  if (assistBody.kind === 'moon') {
    const moonSpec = (planet.moons ?? []).find((m) => m.id === assistBody.id);
    const sizeRatio = moonSpec
      ? Math.min(0.45, moonSpec.radiusScene / Math.max(0.2, planet.visualRadius))
      : 0.25;
    savingsFrac = Math.min(0.35, Math.max(0.15, 0.14 + sizeRatio * 0.48));
    tofPenaltyFrac = 0.15 + savingsFrac * 0.35;
    deflectionAngleDeg = 18 + savingsFrac * 74;
  } else if (assistBody.kind === 'planet') {
    const proximity = 1 / (1 + Math.abs(assistBody.orbitalRadiusRatio - 1) * 1.15);
    const massTerm = Math.min(1, Math.log10(1 + Math.max(0.05, assistBody.massEarth) * 2.5) / 2.6);
    savingsFrac = Math.min(0.45, Math.max(0.20, 0.19 + massTerm * 0.17 + proximity * 0.11));
    tofPenaltyFrac = 0.14 + savingsFrac * 0.32;
    deflectionAngleDeg = 22 + massTerm * 28 + proximity * 12;
  } else {
    savingsFrac = 0.16;
    tofPenaltyFrac = 0.12;
    deflectionAngleDeg = 24;
  }

  const assistedDepartureDeltaVKmS =
    direct.departureDeltaVKmS * Math.max(0.42, 1 - savingsFrac * 1.08);
  const assistedInsertionDeltaVKmS =
    direct.insertionDeltaVKmS * Math.max(0.48, 1 - savingsFrac * 0.84);
  const assistedTotalDeltaVKmS = assistedDepartureDeltaVKmS + assistedInsertionDeltaVKmS;
  const deltaVSavedKmS = Math.max(0.0005, direct.totalDeltaVKmS - assistedTotalDeltaVKmS);
  const deltaVSavedPct = (deltaVSavedKmS / Math.max(1e-6, direct.totalDeltaVKmS)) * 100;
  const flybySpeedGainKmS = deltaVSavedKmS * 1.14;
  const assistedTofDays = direct.tofDays * (1 + tofPenaltyFrac);

  return {
    targetId,
    assistBody,
    directTotalDeltaVKmS: direct.totalDeltaVKmS,
    directDepartureDeltaVKmS: direct.departureDeltaVKmS,
    directInsertionDeltaVKmS: direct.insertionDeltaVKmS,
    directTofDays: direct.tofDays,
    assistedTotalDeltaVKmS,
    assistedDepartureDeltaVKmS,
    assistedInsertionDeltaVKmS,
    assistedTofDays,
    deltaVSavedKmS,
    deltaVSavedPct,
    flybySpeedGainKmS,
    deflectionAngleDeg,
    maneuverLabel: `${assistBody.assistRole} → ${targetId}`,
  };
}

/**
 * Generates a C1-continuous 2-leg gravity-assist slingshot trajectory in the normalized
 * co-rotating frame that swings tightly around a secondary moon or neighboring planet before
 * inserting into the selected Lagrange point, alongside the direct path for comparison.
 */
export function computeGravityAssistManeuverGeometry(params: {
  muVisInput: number;
  targetId: LagrangeTargetId;
  assistBody: GravityAssistBodyInfo;
  departureRadiusNorm?: number;
  segments?: number;
}): GravityAssistManeuverGeometry {
  const {
    muVisInput,
    targetId,
    assistBody,
    departureRadiusNorm = 0.032,
    segments = 96,
  } = params;

  const muVis = Math.max(0.0045, Math.min(0.028, muVisInput));
  const rH = Math.cbrt(muVis / 3);
  const depR = Math.max(0.024, Math.min(rH * 0.42, departureRadiusNorm));
  const directPlan = computeGhostManeuverGeometry(muVis, targetId, depR, segments);
  const targetPoint = { ...directPlan.targetPoint };

  let flybyBodyPos: Cr3bpPoint3D;
  let periapsisPos: Cr3bpPoint3D;
  let soiRadiusNorm: number;
  let p0: Cr3bpPoint3D;

  if (assistBody.kind === 'moon' && (targetId === 'L1' || targetId === 'L2')) {
    const isL1 = targetId === 'L1';
    const sign = isL1 ? -1 : 1;
    soiRadiusNorm = Math.max(0.028, Math.min(0.056, rH * 0.26));
    // Place lunar/satellite encounter laterally inside the Hill sphere so the slingshot arc is crisp
    flybyBodyPos = {
      x: 1 + sign * rH * 0.34,
      y: (isL1 ? 1 : -1) * rH * 0.04,
      z: -sign * rH * 0.56,
    };
    const outX = -sign * 0.28;
    const outZ = -sign * 0.96;
    periapsisPos = {
      x: flybyBodyPos.x + outX * soiRadiusNorm * 0.72,
      y: flybyBodyPos.y,
      z: flybyBodyPos.z + outZ * soiRadiusNorm * 0.72,
    };
    // Re-oriented departure burn aimed cleanly toward the lunar gravity-assist corridor
    p0 = {
      x: 1 + sign * depR * 0.35,
      y: 0,
      z: -sign * depR * 0.98,
    };
  } else if (assistBody.kind === 'planet') {
    let rEnc = Math.max(0.56, Math.min(1.42, assistBody.orbitalRadiusRatio));
    if (Math.abs(rEnc - 1.0) < 0.16) {
      rEnc = assistBody.orbitalRadiusRatio < 1 ? 0.78 : 1.22;
    }
    const thetaEnc =
      targetId === 'L4'
        ? 0.46
        : targetId === 'L5'
          ? -0.46
          : targetId === 'L3'
            ? 1.32
            : targetId === 'L1'
              ? 0.24
              : -0.24;

    soiRadiusNorm = Math.max(
      0.046,
      Math.min(0.088, 0.05 + Math.log10(1 + Math.max(0.1, assistBody.massEarth)) * 0.017)
    );
    flybyBodyPos = {
      x: Math.cos(thetaEnc) * rEnc,
      y: rH * 0.06 * (thetaEnc >= 0 ? 1 : -1),
      z: Math.sin(thetaEnc) * rEnc,
    };
    const radialSide = rEnc < 1 ? -1 : 1;
    periapsisPos = {
      x: flybyBodyPos.x + Math.cos(thetaEnc) * radialSide * soiRadiusNorm * 0.74,
      y: flybyBodyPos.y,
      z: flybyBodyPos.z + Math.sin(thetaEnc) * radialSide * soiRadiusNorm * 0.74,
    };
    const depSign = thetaEnc >= 0 ? 1 : -1;
    p0 = {
      x: 1 + radialSide * depR * 0.65,
      y: 0,
      z: depSign * depR * 0.82,
    };
  } else {
    // Oberth periapsis assist or moon slingshot for long L3/L4/L5 arcs
    const side = targetId === 'L5' ? -1 : 1;
    soiRadiusNorm = Math.max(0.032, Math.min(0.06, rH * 0.28));
    flybyBodyPos = {
      x: 1 - (targetId === 'L5' ? -1 : 1) * rH * 0.42,
      y: 0,
      z: side * rH * 0.44,
    };
    periapsisPos = {
      x: flybyBodyPos.x - (targetId === 'L5' ? -1 : 1) * soiRadiusNorm * 0.72,
      y: 0,
      z: flybyBodyPos.z + side * soiRadiusNorm * 0.45,
    };
    p0 = {
      x: 1,
      y: 0,
      z: side * depR * 1.02,
    };
  }

  // Construct C1-continuous tangent T_peri at periapsis perpendicular to (periapsis - flybyBody)
  const radX = periapsisPos.x - flybyBodyPos.x;
  const radZ = periapsisPos.z - flybyBodyPos.z;
  const radLen = Math.max(1e-6, Math.hypot(radX, radZ));
  let tanX = -radZ / radLen;
  let tanZ = radX / radLen;
  // Orient tangent along the general chord from departure -> targetPoint
  const chordX = targetPoint.x - p0.x;
  const chordZ = targetPoint.z - p0.z;
  if (tanX * chordX + tanZ * chordZ < 0) {
    tanX = -tanX;
    tanZ = -tanZ;
  }
  const tanY = (targetPoint.y - p0.y) * 0.25;
  const tanLen = Math.max(1e-6, Math.hypot(tanX, tanY, tanZ));
  const tPeri: Cr3bpPoint3D = { x: tanX / tanLen, y: tanY / tanLen, z: tanZ / tanLen };

  const leg1Dist = Math.hypot(
    periapsisPos.x - p0.x,
    periapsisPos.y - p0.y,
    periapsisPos.z - p0.z
  );
  const leg2Dist = Math.hypot(
    targetPoint.x - periapsisPos.x,
    targetPoint.y - periapsisPos.y,
    targetPoint.z - periapsisPos.z
  );
  const h1 = Math.max(0.03, leg1Dist * 0.36);
  const h2 = Math.max(0.03, leg2Dist * 0.36);

  // Leg 1 control points: p0 -> c1 -> c2 -> periapsisPos
  const c1: Cr3bpPoint3D = {
    x: p0.x + (periapsisPos.x - p0.x) * 0.42 - tPeri.x * h1 * 0.22,
    y: p0.y + (periapsisPos.y - p0.y) * 0.35,
    z: p0.z + (periapsisPos.z - p0.z) * 0.42 - tPeri.z * h1 * 0.22,
  };
  const c2: Cr3bpPoint3D = {
    x: periapsisPos.x - tPeri.x * h1,
    y: periapsisPos.y - tPeri.y * h1,
    z: periapsisPos.z - tPeri.z * h1,
  };

  // Leg 2 control points: periapsisPos -> c3 -> c4 -> targetPoint
  const c3: Cr3bpPoint3D = {
    x: periapsisPos.x + tPeri.x * h2,
    y: periapsisPos.y + tPeri.y * h2,
    z: periapsisPos.z + tPeri.z * h2,
  };
  const c4: Cr3bpPoint3D = {
    x: targetPoint.x - (targetPoint.x - periapsisPos.x) * 0.32 + tPeri.x * h2 * 0.14,
    y: targetPoint.y - (targetPoint.y - periapsisPos.y) * 0.22,
    z: targetPoint.z - (targetPoint.z - periapsisPos.z) * 0.32 + tPeri.z * h2 * 0.14,
  };

  const leg1Segs = Math.max(12, Math.round(segments * (leg1Dist / Math.max(1e-6, leg1Dist + leg2Dist))));
  const leg2Segs = Math.max(12, segments - leg1Segs);
  const points: Cr3bpPoint3D[] = [];

  for (let i = 0; i <= leg1Segs; i++) {
    points.push(evalCubicBezier3D(p0, c1, c2, periapsisPos, i / leg1Segs));
  }
  const flybyIndex = points.length - 1;
  for (let i = 1; i <= leg2Segs; i++) {
    points.push(evalCubicBezier3D(periapsisPos, c3, c4, targetPoint, i / leg2Segs));
  }
  points[points.length - 1] = { ...targetPoint };

  // Measure incoming & outgoing directions around the flyby periapsis for slingshot boost vector
  const prePt = points[Math.max(0, flybyIndex - Math.max(3, Math.floor(leg1Segs * 0.25)))];
  const postPt = points[Math.min(points.length - 1, flybyIndex + Math.max(3, Math.floor(leg2Segs * 0.25)))];
  const inRaw = {
    x: periapsisPos.x - prePt.x,
    y: periapsisPos.y - prePt.y,
    z: periapsisPos.z - prePt.z,
  };
  const inLen = Math.max(1e-6, Math.hypot(inRaw.x, inRaw.y, inRaw.z));
  const incomingDir: Cr3bpPoint3D = { x: inRaw.x / inLen, y: inRaw.y / inLen, z: inRaw.z / inLen };

  const outRaw = {
    x: postPt.x - periapsisPos.x,
    y: postPt.y - periapsisPos.y,
    z: postPt.z - periapsisPos.z,
  };
  const outLen = Math.max(1e-6, Math.hypot(outRaw.x, outRaw.y, outRaw.z));
  const outgoingDir: Cr3bpPoint3D = { x: outRaw.x / outLen, y: outRaw.y / outLen, z: outRaw.z / outLen };

  let bx = outgoingDir.x - incomingDir.x;
  let by = outgoingDir.y - incomingDir.y;
  let bz = outgoingDir.z - incomingDir.z;
  const bLen = Math.hypot(bx, by, bz);
  const boostDir: Cr3bpPoint3D =
    bLen > 1e-4 ? { x: bx / bLen, y: by / bLen, z: bz / bLen } : { ...tPeri };

  const burns: GhostManeuverBurnNode[] = [
    {
      id: 'departure',
      label: 'Assisted Departure Burn',
      position: { ...points[0] },
    },
    {
      id: 'midcourse',
      label: `${assistBody.name} Gravity Assist`,
      position: { ...periapsisPos },
    },
    {
      id: 'insertion',
      label: `${targetId} Insertion`,
      position: { ...points[points.length - 1] },
    },
  ];

  return {
    targetId,
    targetPoint,
    maneuverLabel: `${assistBody.assistRole} → ${targetId}`,
    points,
    burns,
    directPoints: directPlan.points,
    assistBody,
    flybyIndex,
    flybyBodyPos,
    periapsisPos,
    soiRadiusNorm,
    incomingDir,
    outgoingDir,
    boostDir,
  };
}

export type GhostBufferSeverity = 'critical' | 'caution' | 'advisory';

export interface GhostBufferCandidateBody {
  id: string;
  name: string;
  kind: 'star' | 'planet' | 'moon';
  parentPlanetId?: string;
  colorHex: string;
  visualRadius: number;
  scenePos: Cr3bpPoint3D;
}

export interface GhostPathProximityAlert {
  bodyId: string;
  bodyName: string;
  bodyKind: 'star' | 'planet' | 'moon';
  parentPlanetId?: string;
  colorHex: string;
  visualRadius: number;
  severity: GhostBufferSeverity;
  severityLabel: 'Critical' | 'Caution' | 'Buffer Watch';
  severityGlyph: '✖' | '▲' | '◈';
  accentHex: string;
  closestPathPoint: Cr3bpPoint3D;
  bodyPos: Cr3bpPoint3D;
  pathProgress01: number;
  centerDistanceScene: number;
  clearanceScene: number;
  bufferRadiusScene: number;
  clearanceKm: number;
  intrusion01: number;
}

export interface GhostPathBufferEvaluation {
  bufferRadiusNorm: number;
  bufferRadiusScene: number;
  alerts: GhostPathProximityAlert[];
  highestSeverity: GhostBufferSeverity | null;
}

/**
 * Computes the normalized safety corridor radius around the ghost spacecraft maneuver path
 * in the co-rotating frame (fraction of instantaneous Primary–Secondary separation rScene).
 */
export function computeGhostPathBufferRadiusNorm(
  targetId: LagrangeTargetId,
  muVisInput: number
): number {
  const muVis = Math.max(0.0045, Math.min(0.028, muVisInput));
  const rH = Math.cbrt(muVis / 3);
  if (targetId === 'L1' || targetId === 'L2') {
    return Math.max(0.068, Math.min(0.115, rH * 0.44));
  }
  return 0.115;
}

/**
 * Automatically scans candidate celestial bodies (moons, neighboring planets, host star) against
 * the 3D ghost maneuver trajectory's cylindrical safety buffer zone, returning all intruding
 * bodies sorted by highest hazard intrusion with exact closest-approach geometry.
 */
export function evaluateGhostPathBufferProximity(params: {
  pathWorldPoints: ReadonlyArray<Cr3bpPoint3D>;
  sampleCount?: number;
  candidates: ReadonlyArray<GhostBufferCandidateBody>;
  excludeBodyId?: string | null;
  bufferRadiusNorm: number;
  rScene: number;
  separationAU: number;
}): GhostPathBufferEvaluation {
  const {
    pathWorldPoints,
    candidates,
    excludeBodyId = null,
    bufferRadiusNorm,
    rScene,
    separationAU,
  } = params;

  const n = Math.min(pathWorldPoints.length, params.sampleCount ?? pathWorldPoints.length);
  const safeRScene = Math.max(0.01, rScene);
  const bufferRadiusScene = Math.max(0.05, bufferRadiusNorm * safeRScene);

  if (n < 2 || candidates.length === 0) {
    return {
      bufferRadiusNorm,
      bufferRadiusScene,
      alerts: [],
      highestSeverity: null,
    };
  }

  const kmPerSceneUnit = (Math.max(1e-5, separationAU) * AU_KM) / safeRScene;
  const alerts: GhostPathProximityAlert[] = [];

  for (let c = 0; c < candidates.length; c++) {
    const body = candidates[c];
    if (excludeBodyId && body.id === excludeBodyId) continue;

    const bx = body.scenePos.x;
    const by = body.scenePos.y;
    const bz = body.scenePos.z;
    const bodyVisR = Math.max(0.05, body.visualRadius);
    const hitLimit = bufferRadiusScene + bodyVisR;
    const hitLimitSq = hitLimit * hitLimit;

    let minDistSq = Infinity;
    let bestCx = 0;
    let bestCy = 0;
    let bestCz = 0;
    let bestProgress01 = 0;

    for (let i = 0; i < n - 1; i++) {
      const a = pathWorldPoints[i];
      const b = pathWorldPoints[i + 1];
      const abx = b.x - a.x;
      const aby = b.y - a.y;
      const abz = b.z - a.z;
      const abLenSq = abx * abx + aby * aby + abz * abz;
      let t = 0;
      if (abLenSq > 1e-10) {
        t = ((bx - a.x) * abx + (by - a.y) * aby + (bz - a.z) * abz) / abLenSq;
        if (t < 0) t = 0;
        else if (t > 1) t = 1;
      }
      const cx = a.x + abx * t;
      const cy = a.y + aby * t;
      const cz = a.z + abz * t;
      const dx = bx - cx;
      const dy = by - cy;
      const dz = bz - cz;
      const dSq = dx * dx + dy * dy + dz * dz;
      if (dSq < minDistSq) {
        minDistSq = dSq;
        bestCx = cx;
        bestCy = cy;
        bestCz = cz;
        bestProgress01 = (i + t) / (n - 1);
      }
    }

    if (minDistSq > hitLimitSq) continue;

    const centerDistanceScene = Math.sqrt(minDistSq);
    const clearanceScene = Math.max(0, centerDistanceScene - bodyVisR);
    const intrusion01 = Math.max(
      0,
      Math.min(1, 1 - clearanceScene / Math.max(1e-5, bufferRadiusScene))
    );

    let severity: GhostBufferSeverity;
    let severityLabel: 'Critical' | 'Caution' | 'Buffer Watch';
    let severityGlyph: '✖' | '▲' | '◈';
    let accentHex: string;

    if (intrusion01 >= 0.65) {
      severity = 'critical';
      severityLabel = 'Critical';
      severityGlyph = '✖';
      accentHex = '#f43f5e';
    } else if (intrusion01 >= 0.32) {
      severity = 'caution';
      severityLabel = 'Caution';
      severityGlyph = '▲';
      accentHex = '#f59e0b';
    } else {
      severity = 'advisory';
      severityLabel = 'Buffer Watch';
      severityGlyph = '◈';
      accentHex = '#22d3ee';
    }

    alerts.push({
      bodyId: body.id,
      bodyName: body.name,
      bodyKind: body.kind,
      parentPlanetId: body.parentPlanetId,
      colorHex: body.colorHex,
      visualRadius: bodyVisR,
      severity,
      severityLabel,
      severityGlyph,
      accentHex,
      closestPathPoint: { x: bestCx, y: bestCy, z: bestCz },
      bodyPos: { x: bx, y: by, z: bz },
      pathProgress01: bestProgress01,
      centerDistanceScene,
      clearanceScene,
      bufferRadiusScene,
      clearanceKm: clearanceScene * kmPerSceneUnit,
      intrusion01,
    });
  }

  alerts.sort((a, b) => {
    if (b.intrusion01 !== a.intrusion01) return b.intrusion01 - a.intrusion01;
    return a.clearanceScene - b.clearanceScene;
  });

  const highestSeverity = alerts.length > 0 ? alerts[0].severity : null;

  return {
    bufferRadiusNorm,
    bufferRadiusScene,
    alerts,
    highestSeverity,
  };
}

export function formatBufferClearanceKm(km: number): string {
  if (!Number.isFinite(km) || km <= 0) return '< 1k km';
  if (km < 1000) return `${Math.round(km)} km`;
  if (km < 1_000_000) return `${Math.round(km / 1000)}k km`;
  if (km < 15_000_000) return `${(km / 1_000_000).toFixed(2)}M km`;
  return `${(km / AU_KM).toFixed(2)} AU`;
}





