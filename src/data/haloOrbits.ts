import { CelestialBodyData, StarSystemData } from './systems';
import {
  Cr3bpPoint3D,
  solveCr3bpLagrangePoints,
} from './lagrangePath';

const AU_KM = 149_597_870.7;
const SOLAR_MASS_IN_EARTH_MASSES = 332_946.0487;

export type HaloLagrangePointId = 'L1' | 'L2' | 'L3';
export type HaloPointFilterMode = 'all' | HaloLagrangePointId;
export type HaloFamilyBranch = 'both' | 'northern' | 'southern';
export type HaloTierKind = 'inner' | 'nominal' | 'outer';

export const HALO_POINT_IDS: ReadonlyArray<HaloLagrangePointId> = ['L1', 'L2', 'L3'];

export interface HaloOrbitCurve {
  id: string;
  pointId: HaloLagrangePointId;
  hemisphere: 'northern' | 'southern';
  tier: HaloTierKind;
  /** Out-of-plane amplitude in normalized CR3BP units (M1–M2 = 1) */
  azNorm: number;
  /** Out-of-plane apex point for vertical Z-excursion drop line */
  apexPoint: Cr3bpPoint3D;
  /** Closed 3D loop points in Star-centered normalized rotating frame (M1 at (0,0,0), M2 at (1,0,0)) */
  points: Cr3bpPoint3D[];
  /** Projected footprint on the orbital plane (y = 0) */
  footprintPoints: Cr3bpPoint3D[];
}

export interface HaloOrbitAnchor {
  pointId: HaloLagrangePointId;
  center: Cr3bpPoint3D;
  accentHex: string;
}

export interface HaloOrbitFamilyGeometry {
  muVis: number;
  anchors: HaloOrbitAnchor[];
  orbits: HaloOrbitCurve[];
}

export interface HaloPointTelemetry {
  pointId: HaloLagrangePointId;
  periodDays: number;
  azAmplitudeKm: number;
  ayAmplitudeKm: number;
  axAmplitudeKm: number;
  characteristicSpeedMs: number;
  stationKeepingMsYr: number;
  distanceFromSecondaryKm: number;
}

export interface HaloOrbitSystemTelemetry {
  systemId: string;
  primaryName: string;
  secondaryId: string;
  secondaryName: string;
  muPhys: number;
  hillRadiusKm: number;
  points: Record<HaloLagrangePointId, HaloPointTelemetry>;
}

interface RichardsonLinearParams {
  xStarCentered: number;
  gamma: number;
  c2: number;
  omegaP: number;
  kappa: number;
}

/**
 * Computes linear Richardson CR3BP frequency & amplitude coupling ratios around a
 * collinear equilibrium point (L1, L2, or L3) for mass ratio mu.
 */
function computeCollinearRichardsonParams(
  pointId: HaloLagrangePointId,
  mu: number
): RichardsonLinearParams {
  const pts = solveCr3bpLagrangePoints(mu);
  const xBary =
    pointId === 'L1' ? pts.baryX.l1 : pointId === 'L2' ? pts.baryX.l2 : pts.baryX.l3;
  const xStarCentered =
    pointId === 'L1' ? pts.l1.x : pointId === 'L2' ? pts.l2.x : pts.l3.x;

  const r1 = Math.max(1e-5, Math.abs(xBary + mu));
  const r2 = Math.max(1e-5, Math.abs(xBary - (1 - mu)));
  const gamma = pointId === 'L3' ? Math.max(0.25, r1) : Math.max(1e-4, r2);

  // Legendre c2 coefficient in the collinear local Hill coordinate frame
  const c2 = (1 - mu) / (r1 * r1 * r1) + mu / (r2 * r2 * r2);

  // In-plane & out-of-plane coupled halo frequency omega_p
  const disc = Math.max(0, 9 * c2 * c2 - 8 * c2);
  const omegaSq = Math.max(0.25, 0.5 * (2 - c2 + Math.sqrt(disc)));
  const omegaP = Math.sqrt(omegaSq);

  // Tangential-to-radial elongation factor kappa = (omega_p^2 + 1 + 2*c2) / (2*omega_p)
  const kappa = Math.max(1.5, Math.min(4.2, (omegaSq + 1 + 2 * c2) / (2 * omegaP)));

  return { xStarCentered, gamma, c2, omegaP, kappa };
}

/**
 * Generates a single 3D Richardson-expanded CR3BP Halo Orbit around L1, L2, or L3 in
 * Star-centered normalized coordinates (M1 at (0,0,0), M2 at (1,0,0), orbital normal along +Y).
 *
 * Includes 2nd-order nonlinear saddle-bending terms that produce the authentic curved,
 * tilted 3D halo profile (arched above the ecliptic for Northern halos and below for Southern).
 */
export function generateRichardsonHaloLoop(params: {
  pointId: HaloLagrangePointId;
  muVis: number;
  hemisphere: 'northern' | 'southern';
  tier: HaloTierKind;
  segments?: number;
}): HaloOrbitCurve {
  const { pointId, muVis, hemisphere, tier, segments = 76 } = params;
  const rich = computeCollinearRichardsonParams(pointId, muVis);

  // Visual Hill scale factor tailored for clear 3D readability without colliding with M2
  const rH = Math.cbrt(muVis / 3);
  const tierScale = tier === 'inner' ? 0.62 : tier === 'outer' ? 1.38 : 1.0;

  // Radial (Ax), tangential (Ay), and out-of-plane (Az) visual amplitudes in normalized CR3BP units
  let ax: number;
  let az: number;
  if (pointId === 'L3') {
    ax = Math.max(0.032, Math.min(0.088, 0.048 * tierScale));
    az = Math.max(0.045, Math.min(0.145, 0.082 * tierScale));
  } else {
    const baseAx = Math.max(0.022, Math.min(0.078, rH * 0.34));
    const baseAz = Math.max(0.034, Math.min(0.135, rH * 0.56));
    ax = baseAx * tierScale;
    az = baseAz * tierScale;
  }

  // Tangential elongation constrained so adjacent L1/L2 halos stay well-proportioned
  const ay = Math.min(ax * Math.min(rich.kappa, 2.85), pointId === 'L3' ? 0.21 : rH * 1.12 * tierScale);

  // Hemisphere sign (+1 = Northern apex above ecliptic +Y, -1 = Southern apex below ecliptic -Y)
  const hemiSign = hemisphere === 'northern' ? 1 : -1;
  // Direction sign distinguishes L1 (leans toward M1/M2 symmetrically) vs L2 (leans opposite)
  const saddleSign = pointId === 'L1' ? 1 : pointId === 'L2' ? -1 : -0.65;

  // 2nd-order Richardson harmonic bending coefficients (authentic curved halo saddle tilt)
  const a21 = 0.24 * saddleSign * (az * az) / Math.max(0.04, ax + az);
  const a22 = 0.16 * saddleSign * ax;
  const b21 = -0.14 * saddleSign * ay * 0.45;
  const d21 = 0.22 * hemiSign * az;

  const points: Cr3bpPoint3D[] = [];
  const footprintPoints: Cr3bpPoint3D[] = [];
  let apexPoint: Cr3bpPoint3D = { x: rich.xStarCentered, y: 0, z: 0 };
  let maxAbsY = -1;

  for (let i = 0; i <= segments; i++) {
    const tau = (i / segments) * Math.PI * 2;
    const cosT = Math.cos(tau);
    const sinT = Math.sin(tau);
    const cos2T = Math.cos(2 * tau);
    const sin2T = Math.sin(2 * tau);

    // 1st + 2nd order Richardson displacement around collinear equilibrium L_k
    const dx = -ax * cosT + a21 + a22 * cos2T;
    const dz = ay * sinT + b21 * sin2T;
    const dy = hemiSign * az * cosT + d21 * (cos2T - 0.55) * 0.38;

    const pt: Cr3bpPoint3D = {
      x: rich.xStarCentered + dx,
      y: dy,
      z: dz,
    };
    points.push(pt);
    footprintPoints.push({ x: pt.x, y: 0, z: pt.z });

    if (i < segments && Math.abs(dy) > maxAbsY) {
      maxAbsY = Math.abs(dy);
      apexPoint = pt;
    }
  }

  return {
    id: `${pointId}-${hemisphere}-${tier}`,
    pointId,
    hemisphere,
    tier,
    azNorm: az,
    apexPoint,
    points,
    footprintPoints,
  };
}

/**
 * Generates the complete 3D Halo Orbit families around L1, L2, and L3 (Northern & Southern,
 * 3 nested amplitude tiers each) in Star-centered normalized CR3BP coordinates.
 */
export function computeHaloOrbitFamilies(muVisInput: number): HaloOrbitFamilyGeometry {
  const muVis = Math.max(0.0045, Math.min(0.028, Number.isFinite(muVisInput) ? muVisInput : 0.014));
  const pts = solveCr3bpLagrangePoints(muVis);

  const anchors: HaloOrbitAnchor[] = [
    { pointId: 'L1', center: { x: pts.l1.x, y: 0, z: 0 }, accentHex: '#38bdf8' },
    { pointId: 'L2', center: { x: pts.l2.x, y: 0, z: 0 }, accentHex: '#fbbf24' },
    { pointId: 'L3', center: { x: pts.l3.x, y: 0, z: 0 }, accentHex: '#fb7185' },
  ];

  const orbits: HaloOrbitCurve[] = [];
  const tiers: ReadonlyArray<HaloTierKind> = ['inner', 'nominal', 'outer'];
  const hemispheres: ReadonlyArray<'northern' | 'southern'> = ['northern', 'southern'];

  for (const pointId of HALO_POINT_IDS) {
    for (const hemisphere of hemispheres) {
      for (const tier of tiers) {
        orbits.push(
          generateRichardsonHaloLoop({
            pointId,
            muVis,
            hemisphere,
            tier,
            segments: tier === 'nominal' ? 84 : 64,
          })
        );
      }
    }
  }

  return {
    muVis,
    anchors,
    orbits,
  };
}

/**
 * Computes physical mission telemetry for Halo Orbit families around L1, L2, and L3
 * in any selected star system and planet pair.
 */
export function computeHaloOrbitTelemetry(
  system: StarSystemData,
  planet: CelestialBodyData
): HaloOrbitSystemTelemetry {
  const starMassEarth = Math.max(1, system.starMassSolar * SOLAR_MASS_IN_EARTH_MASSES);
  const muPhys = Math.max(
    1e-9,
    Math.min(0.49, planet.massEarth / (starMassEarth + planet.massEarth))
  );
  const pts = solveCr3bpLagrangePoints(muPhys);
  const hillRadiusNorm = Math.cbrt(muPhys / 3);
  const aKm = Math.max(1e-4, planet.semiMajorAxisAU) * AU_KM;
  const hillRadiusKm = hillRadiusNorm * aKm;
  const orbitalPeriodDays = Math.max(0.05, planet.orbitalPeriodDays);
  const orbitalSpeedKmS = (2 * Math.PI * aKm) / (orbitalPeriodDays * 86400);

  const buildPointTelemetry = (pointId: HaloLagrangePointId): HaloPointTelemetry => {
    const rich = computeCollinearRichardsonParams(pointId, muPhys);
    // Physical Halo period T_halo = P_orbit / omega_p (~178 days for Sun–Earth L1/L2)
    const periodDays = orbitalPeriodDays / Math.max(0.8, rich.omegaP);

    // Nominal mission Halo amplitudes (calibrated to JWST/SOHO class: Az ~ 0.25 r_H for L1/L2, ~0.06 a for L3)
    const axNorm = pointId === 'L3' ? 0.032 : hillRadiusNorm * 0.16;
    const azNorm = pointId === 'L3' ? 0.055 : hillRadiusNorm * 0.27;
    const ayNorm = axNorm * Math.min(rich.kappa, 3.25);

    const axAmplitudeKm = axNorm * aKm;
    const ayAmplitudeKm = ayNorm * aKm;
    const azAmplitudeKm = azNorm * aKm;

    // Characteristic rotating-frame halo orbital speed ~ 2*pi*Ay / T_halo
    const periodSec = Math.max(1, periodDays * 86400);
    const characteristicSpeedMs = ((2 * Math.PI * ayAmplitudeKm) / periodSec) * 1000;

    // Representative station-keeping delta-v scales with orbital speed and saddle instability
    const l3Factor = pointId === 'L3' ? 0.45 : 1.0;
    const stationKeepingMsYr = Math.max(
      0.2,
      Math.min(180, (orbitalSpeedKmS / 29.78) * 2.4 * l3Factor)
    );

    const xStar =
      pointId === 'L1' ? pts.l1.x : pointId === 'L2' ? pts.l2.x : pts.l3.x;
    const distanceFromSecondaryKm = Math.abs(xStar - 1) * aKm;

    return {
      pointId,
      periodDays,
      azAmplitudeKm,
      ayAmplitudeKm,
      axAmplitudeKm,
      characteristicSpeedMs,
      stationKeepingMsYr,
      distanceFromSecondaryKm,
    };
  };

  return {
    systemId: system.id,
    primaryName: system.star.name,
    secondaryId: planet.id,
    secondaryName: planet.name,
    muPhys,
    hillRadiusKm,
    points: {
      L1: buildPointTelemetry('L1'),
      L2: buildPointTelemetry('L2'),
      L3: buildPointTelemetry('L3'),
    },
  };
}

export function formatHaloSpeed(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '—';
  if (ms >= 1000) return `${(ms / 1000).toFixed(2)} km/s`;
  return `${ms.toFixed(0)} m/s`;
}

export function formatHaloPeriodDays(days: number): string {
  if (!Number.isFinite(days) || days <= 0) return '—';
  if (days >= 365.25 * 2) return `${(days / 365.25).toFixed(2)} yr`;
  if (days >= 10) return `${days.toFixed(1)} d`;
  if (days >= 1) return `${days.toFixed(2)} d`;
  return `${(days * 24).toFixed(1)} hr`;
}
