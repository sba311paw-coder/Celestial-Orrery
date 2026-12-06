import { CelestialBodyData, StarSystemData } from './systems';

/** Gaussian gravitational constant squared: G * M_sun in AU^3 / day^2. */
export const GM_SUN_AU3_DAY2 = 2.959122082855911e-4;

/** Earth mass / Solar mass ratio (IAU nominal). */
export const EARTH_MASS_IN_SOLAR = 3.00348959632e-6;

/** Astronomical unit in kilometers (IAU 2012 exact). */
export const AU_IN_KM = 149_597_870.7;

/** Speed of light in AU / day. */
export const C_AU_PER_DAY = 173.14463267424034;

/** Conversion from AU / day^2 to m / s^2. */
const AU_DAY2_TO_M_S2 = (AU_IN_KM * 1000) / (86400 * 86400);

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_ARCSEC = (180 / Math.PI) * 3600;

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface PerturbationModelConfig {
  includeNBody: boolean;
  includeJ2: boolean;
  includeGR: boolean;
  /** Optional override for host star J2 zonal harmonic coefficient. */
  customJ2?: number;
}

export const DEFAULT_PERTURBATION_CONFIG: PerturbationModelConfig = {
  includeNBody: true,
  includeJ2: true,
  includeGR: true,
};

export interface PerturbationSample {
  /** Index inside the rolling window [0 .. sampleCount - 1]. */
  index: number;
  /** Simulation epoch in days. */
  simDays: number;
  /** Offset in orbits relative to the window end (<= 0, 0 = live epoch). */
  orbitOffset: number;
  /** Total 3D position variance from pure Keplerian orbit (km). */
  totalDeviationKm: number;
  /** Radial component of deviation in the planet's RIC frame (km, +outward). */
  radialKm: number;
  /** Along-track (in-track) component of deviation (km, +prograde). */
  alongTrackKm: number;
  /** Cross-track (out-of-plane) component of deviation (km, +orbit normal). */
  crossTrackKm: number;
  /** Total perturbing acceleration magnitude (m/s^2). */
  accelTotalMS2: number;
  /** N-body planetary perturbing acceleration magnitude (m/s^2). */
  accelNBodyMS2: number;
  /** Stellar J2 quadrupole perturbing acceleration magnitude (m/s^2). */
  accelJ2MS2: number;
  /** 1PN General Relativity perturbing acceleration magnitude (m/s^2). */
  accelGRMS2: number;
  /** Dominant sibling perturber ID at this epoch (or null if none / disabled). */
  dominantPerturberId: string | null;
  dominantPerturberName: string | null;
}

export interface PerturbationContributorSummary {
  id: string;
  name: string;
  kind: 'planet' | 'j2' | 'gr';
  swatchColor: string;
  currentAccelMS2: number;
  meanAccelMS2: number;
  sharePct: number;
}

export interface OrbitalPerturbationSeries {
  systemId: string;
  planetId: string;
  planetName: string;
  planetColor: string;
  orbitalPeriodDays: number;
  windowOrbits: number;
  windowDays: number;
  anchorSimDays: number;
  starJ2: number;
  starRadiusAU: number;
  /** Secular apsidal precession rates (arcseconds per Julian century). */
  grPrecessionArcsecPerCentury: number;
  j2PrecessionArcsecPerCentury: number;
  samples: PerturbationSample[];
  maxTotalDeviationKm: number;
  rmsDeviationKm: number;
  maxAbsRicKm: number;
  maxAccelMS2: number;
  peakSampleIndex: number;
  contributors: PerturbationContributorSummary[];
}

/**
 * Calibrated host-star quadrupole zonal harmonic J2 values.
 * Sun: ~2.2e-7 (helioseismic measurement). Fast-rotating M-dwarfs have
 * stronger rotational flattening (~1e-5–3.5e-5).
 */
export function getHostStarJ2(system: StarSystemData): number {
  switch (system.id) {
    case 'solar':
      return 2.2e-7;
    case 'trappist1':
      return 3.2e-5;
    case 'proxima':
      return 1.2e-5;
    case 'kepler186':
      return 1.5e-5;
    case 'cancri55':
      return 3.0e-7;
    default: {
      // Scale inversely with rotation period squared when available
      const rotHours = Math.max(12, Math.abs(system.star.rotationPeriodHours || 600));
      const solarRotHours = 609.12;
      const ratio = solarRotHours / rotHours;
      return Math.min(5e-4, Math.max(1e-7, 2.2e-7 * ratio * ratio));
    }
  }
}

/**
 * Compute exact analytical Keplerian position (AU) and velocity (AU/day) in the
 * right-handed Y-up ecliptic frame for a body at simulation epoch `simDays`.
 */
export function evalPhysicalKeplerianStateAU(
  body: CelestialBodyData,
  simDays: number,
  outPos: Vec3,
  outVel: Vec3
): void {
  const period = Math.max(1e-5, Math.abs(body.orbitalPeriodDays));
  const dirSign = body.orbitalPeriodDays < 0 ? -1 : 1;
  const n = (2 * Math.PI * dirSign) / period;
  const M0 = body.meanAnomalyEpochDeg * DEG_TO_RAD;
  const twoPi = 2 * Math.PI;
  const M = (((M0 + n * simDays) % twoPi) + twoPi) % twoPi;
  const e = Math.min(Math.max(0, body.eccentricity), 0.85);

  let E = M + e * Math.sin(M);
  for (let i = 0; i < 7; i++) {
    const f = E - e * Math.sin(E) - M;
    const fp = 1 - e * Math.cos(E);
    E -= f / fp;
  }

  const cosE = Math.cos(E);
  const sinE = Math.sin(E);
  const oneMinusECosE = Math.max(1e-8, 1 - e * cosE);
  const sqrtOneMinusE2 = Math.sqrt(Math.max(0, 1 - e * e));
  const a = body.semiMajorAxisAU;

  // Perifocal coordinates (xOrb along periapsis, zOrb in orbital plane)
  const xOrb = a * (cosE - e);
  const zOrb = a * sqrtOneMinusE2 * sinE;

  // Analytical perifocal velocity (AU / day): dE/dt = n / (1 - e cos E)
  const edot = n / oneMinusECosE;
  const vxOrb = -a * sinE * edot;
  const vzOrb = a * sqrtOneMinusE2 * cosE * edot;

  const iRad = body.inclinationDeg * DEG_TO_RAD;
  const omegaRad = body.argPeriapsisDeg * DEG_TO_RAD;
  const bigOmegaRad = body.longitudeAscendingNodeDeg * DEG_TO_RAD;

  const cosW = Math.cos(omegaRad);
  const sinW = Math.sin(omegaRad);
  const cosO = Math.cos(bigOmegaRad);
  const sinO = Math.sin(bigOmegaRad);
  const cosI = Math.cos(iRad);
  const sinI = Math.sin(iRad);

  // Rotate position: arg periapsis -> inclination -> ascending node
  const x1 = xOrb * cosW - zOrb * sinW;
  const z1 = xOrb * sinW + zOrb * cosW;
  const y2 = z1 * sinI;
  const z2 = z1 * cosI;
  outPos.x = x1 * cosO - z2 * sinO;
  outPos.y = y2;
  outPos.z = x1 * sinO + z2 * cosO;

  // Rotate velocity through identical orthogonal transform
  const vx1 = vxOrb * cosW - vzOrb * sinW;
  const vz1 = vxOrb * sinW + vzOrb * cosW;
  const vy2 = vz1 * sinI;
  const vz2 = vz1 * cosI;
  outVel.x = vx1 * cosO - vz2 * sinO;
  outVel.y = vy2;
  outVel.z = vx1 * sinO + vz2 * cosO;
}

/**
 * Compute Battin's cancellation-free Encke function:
 *   f(q) = 1 - (1 + 2q)^(-3/2)
 * where q = dr . (2 r_k + dr) / (2 r_k^2).
 */
export function battinEnckeF(q: number): number {
  const u = Math.max(1e-6, 1 + 2 * q);
  const s = Math.sqrt(u);
  return (2 * q * (2 + 2 * q + s)) / (u * s * (1 + s));
}

/**
 * Evaluate the stellar J2 quadrupole acceleration vector (AU / day^2) in the
 * Y-up ecliptic frame (star spin axis along +Y).
 */
export function evalJ2AccelerationAU(
  pos: Vec3,
  muStarAU3Day2: number,
  j2: number,
  starRadiusAU: number,
  out: Vec3
): void {
  if (j2 <= 0 || starRadiusAU <= 0) {
    out.x = 0;
    out.y = 0;
    out.z = 0;
    return;
  }
  const r2 = pos.x * pos.x + pos.y * pos.y + pos.z * pos.z;
  const r = Math.sqrt(r2);
  if (r < 1e-8) {
    out.x = 0;
    out.y = 0;
    out.z = 0;
    return;
  }
  const r5 = r2 * r2 * r;
  const yOverR2 = (pos.y * pos.y) / r2;
  const factor = (-1.5 * j2 * muStarAU3Day2 * starRadiusAU * starRadiusAU) / r5;
  const eqFactor = 1 - 5 * yOverR2;
  const polarFactor = 3 - 5 * yOverR2;

  out.x = factor * pos.x * eqFactor || 0;
  out.y = factor * pos.y * polarFactor || 0;
  out.z = factor * pos.z * eqFactor || 0;
}

/**
 * Evaluate the 1PN General Relativity perturbing acceleration (AU / day^2).
 */
export function evalGRAccelerationAU(
  pos: Vec3,
  vel: Vec3,
  muStarAU3Day2: number,
  out: Vec3
): void {
  const r2 = pos.x * pos.x + pos.y * pos.y + pos.z * pos.z;
  const r = Math.sqrt(r2);
  if (r < 1e-8) {
    out.x = 0;
    out.y = 0;
    out.z = 0;
    return;
  }
  const v2 = vel.x * vel.x + vel.y * vel.y + vel.z * vel.z;
  const rDotV = pos.x * vel.x + pos.y * vel.y + pos.z * vel.z;
  const coeff = muStarAU3Day2 / (C_AU_PER_DAY * C_AU_PER_DAY * r2 * r);
  const radialTerm = (4 * muStarAU3Day2) / r - v2;
  const velTerm = 4 * rDotV;

  out.x = coeff * (radialTerm * pos.x + velTerm * vel.x);
  out.y = coeff * (radialTerm * pos.y + velTerm * vel.y);
  out.z = coeff * (radialTerm * pos.z + velTerm * vel.z);
}

interface SiblingState {
  planet: CelestialBodyData;
  gmAU3Day2: number;
}

/**
 * Evaluate direct + indirect N-body gravitational perturbation acceleration
 * (AU / day^2) exerted on `targetPos` by all sibling planets at epoch `simDays`.
 */
function evalNBodyAccelerationAU(
  targetPos: Vec3,
  siblings: readonly SiblingState[],
  simDays: number,
  out: Vec3,
  perBodyMagAU?: Float64Array
): { dominantIdx: number; dominantMag: number } {
  let ax = 0;
  let ay = 0;
  let az = 0;
  let dominantIdx = -1;
  let dominantMag = 0;

  const sibPos: Vec3 = { x: 0, y: 0, z: 0 };
  const sibVel: Vec3 = { x: 0, y: 0, z: 0 };

  for (let i = 0; i < siblings.length; i++) {
    const s = siblings[i];
    evalPhysicalKeplerianStateAU(s.planet, simDays, sibPos, sibVel);

    // Direct term: G m_j (r_j - r_p) / |r_j - r_p|^3
    const dx = sibPos.x - targetPos.x;
    const dy = sibPos.y - targetPos.y;
    const dz = sibPos.z - targetPos.z;
    const d2 = dx * dx + dy * dy + dz * dz + 1e-12; // tiny softening prevents NaN on coincident test orbits
    const invD3 = 1 / (d2 * Math.sqrt(d2));

    // Indirect term: -G m_j r_j / |r_j|^3 (reflex of host star)
    const rj2 = sibPos.x * sibPos.x + sibPos.y * sibPos.y + sibPos.z * sibPos.z + 1e-12;
    const invRj3 = 1 / (rj2 * Math.sqrt(rj2));

    const bx = s.gmAU3Day2 * (dx * invD3 - sibPos.x * invRj3);
    const by = s.gmAU3Day2 * (dy * invD3 - sibPos.y * invRj3);
    const bz = s.gmAU3Day2 * (dz * invD3 - sibPos.z * invRj3);

    ax += bx;
    ay += by;
    az += bz;

    const bMag = Math.hypot(bx, by, bz);
    if (perBodyMagAU) perBodyMagAU[i] = bMag;
    if (bMag > dominantMag) {
      dominantMag = bMag;
      dominantIdx = i;
    }
  }

  out.x = ax;
  out.y = ay;
  out.z = az;
  return { dominantIdx, dominantMag };
}

/**
 * Project a 3D perturbation deviation vector (AU) onto the planet's instantaneous
 * Radial / In-Track (Along-Track) / Cross-Track (RIC) orthonormal basis (km).
 */
function projectDeviationToRIC(
  rKep: Vec3,
  vKep: Vec3,
  dr: Vec3
): { radialKm: number; alongTrackKm: number; crossTrackKm: number } {
  const rLen = Math.hypot(rKep.x, rKep.y, rKep.z) || 1;
  // Unit radial R_hat
  const rx = rKep.x / rLen;
  const ry = rKep.y / rLen;
  const rz = rKep.z / rLen;

  // Angular momentum h = r x v -> Cross-track unit vector C_hat
  let cx = rKep.y * vKep.z - rKep.z * vKep.y;
  let cy = rKep.z * vKep.x - rKep.x * vKep.z;
  let cz = rKep.x * vKep.y - rKep.y * vKep.x;
  const cLen = Math.hypot(cx, cy, cz) || 1;
  cx /= cLen;
  cy /= cLen;
  cz /= cLen;

  // Along-track unit vector I_hat = C_hat x R_hat (prograde direction)
  const ix = cy * rz - cz * ry;
  const iy = cz * rx - cx * rz;
  const iz = cx * ry - cy * rx;

  return {
    radialKm: (dr.x * rx + dr.y * ry + dr.z * rz) * AU_IN_KM || 0,
    alongTrackKm: (dr.x * ix + dr.y * iy + dr.z * iz) * AU_IN_KM || 0,
    crossTrackKm: (dr.x * cx + dr.y * cy + dr.z * cz) * AU_IN_KM || 0,
  };
}

/**
 * Compute real-time N-body, J2 oblateness, and 1PN General Relativity orbital
 * perturbation time-series for a selected planet using cancellation-free
 * Encke RK4 integration over a rolling orbital window ending at `anchorSimDays`.
 */
export function computeOrbitalPerturbationSeries(
  system: StarSystemData,
  planet: CelestialBodyData,
  anchorSimDays: number,
  windowOrbits = 1.0,
  sampleCount = 96,
  config: PerturbationModelConfig = DEFAULT_PERTURBATION_CONFIG
): OrbitalPerturbationSeries {
  const clampedOrbits = Math.max(0.25, Math.min(10, windowOrbits));
  const count = Math.max(24, Math.min(200, Math.round(sampleCount)));
  const periodDays = Math.max(0.1, Math.abs(planet.orbitalPeriodDays));
  const windowDays = periodDays * clampedOrbits;
  const startDays = anchorSimDays - windowDays;
  const dt = windowDays / (count - 1);

  // Two-body gravitational parameter matching the planet's Keplerian elements:
  // mu_eff = n^2 * a^3 guarantees the reference Keplerian orbit satisfies r'' = -mu_eff r / r^3 exactly.
  const nRadDay = (2 * Math.PI) / periodDays;
  const aAU = Math.max(1e-4, planet.semiMajorAxisAU);
  const muEffAU3Day2 = nRadDay * nRadDay * aAU * aAU * aAU;
  const muStarPhysical = GM_SUN_AU3_DAY2 * Math.max(0.05, system.starMassSolar);

  const starJ2 =
    typeof config.customJ2 === 'number' && Number.isFinite(config.customJ2)
      ? Math.max(0, config.customJ2)
      : getHostStarJ2(system);
  const starRadiusAU = Math.max(1e4, system.star.radiusKm) / AU_IN_KM;

  const siblings: SiblingState[] = system.planets
    .filter((p) => p.id !== planet.id && p.semiMajorAxisAU > 0 && p.orbitalPeriodDays !== 0)
    .map((p) => ({
      planet: p,
      gmAU3Day2: GM_SUN_AU3_DAY2 * Math.max(0, p.massEarth) * EARTH_MASS_IN_SOLAR,
    }));

  // Secular apsidal precession estimates (arcsec / Julian century)
  const e = Math.min(Math.max(0, planet.eccentricity), 0.85);
  const oneMinusE2 = Math.max(0.05, 1 - e * e);
  const daysPerCentury = 36525;
  const grRadPerDay =
    (3 * muStarPhysical * nRadDay) / (aAU * C_AU_PER_DAY * C_AU_PER_DAY * oneMinusE2);
  const grPrecessionArcsecPerCentury = grRadPerDay * daysPerCentury * RAD_TO_ARCSEC;

  const rStarOverP = starRadiusAU / (aAU * oneMinusE2);
  const j2RadPerDay = 1.5 * nRadDay * starJ2 * rStarOverP * rStarOverP;
  const j2PrecessionArcsecPerCentury = j2RadPerDay * daysPerCentury * RAD_TO_ARCSEC;

  // Scratch vectors for RK4 Encke integration
  const rKep: Vec3 = { x: 0, y: 0, z: 0 };
  const vKep: Vec3 = { x: 0, y: 0, z: 0 };
  const rPert: Vec3 = { x: 0, y: 0, z: 0 };
  const vPert: Vec3 = { x: 0, y: 0, z: 0 };
  const aNBody: Vec3 = { x: 0, y: 0, z: 0 };
  const aJ2: Vec3 = { x: 0, y: 0, z: 0 };
  const aGR: Vec3 = { x: 0, y: 0, z: 0 };

  const evalEnckeDerivative = (
    tDays: number,
    dr: Vec3,
    dv: Vec3,
    outAcc: Vec3
  ): void => {
    evalPhysicalKeplerianStateAU(planet, tDays, rKep, vKep);
    rPert.x = rKep.x + dr.x;
    rPert.y = rKep.y + dr.y;
    rPert.z = rKep.z + dr.z;
    vPert.x = vKep.x + dv.x;
    vPert.y = vKep.y + dv.y;
    vPert.z = vKep.z + dv.z;

    // Encke two-body tidal differential term: -(mu/r_k^3) * (dr - f(q) * r_pert)
    const rk2 = rKep.x * rKep.x + rKep.y * rKep.y + rKep.z * rKep.z;
    const rk3 = rk2 * Math.sqrt(rk2);
    const q =
      (dr.x * (2 * rKep.x + dr.x) +
        dr.y * (2 * rKep.y + dr.y) +
        dr.z * (2 * rKep.z + dr.z)) /
      (2 * rk2);
    const fq = battinEnckeF(q);
    const invRk3 = -muEffAU3Day2 / rk3;

    let ax = invRk3 * (dr.x - fq * rPert.x);
    let ay = invRk3 * (dr.y - fq * rPert.y);
    let az = invRk3 * (dr.z - fq * rPert.z);

    if (config.includeNBody && siblings.length > 0) {
      evalNBodyAccelerationAU(rPert, siblings, tDays, aNBody);
      ax += aNBody.x;
      ay += aNBody.y;
      az += aNBody.z;
    }
    if (config.includeJ2) {
      evalJ2AccelerationAU(rPert, muStarPhysical, starJ2, starRadiusAU, aJ2);
      ax += aJ2.x;
      ay += aJ2.y;
      az += aJ2.z;
    }
    if (config.includeGR) {
      evalGRAccelerationAU(rPert, vPert, muStarPhysical, aGR);
      ax += aGR.x;
      ay += aGR.y;
      az += aGR.z;
    }

    outAcc.x = ax;
    outAcc.y = ay;
    outAcc.z = az;
  };

  // Encke state starts at zero deviation from the osculating Keplerian orbit at window start
  const dr: Vec3 = { x: 0, y: 0, z: 0 };
  const dv: Vec3 = { x: 0, y: 0, z: 0 };

  const k1v: Vec3 = { x: 0, y: 0, z: 0 };
  const k2v: Vec3 = { x: 0, y: 0, z: 0 };
  const k3v: Vec3 = { x: 0, y: 0, z: 0 };
  const k4v: Vec3 = { x: 0, y: 0, z: 0 };
  const tmpDr: Vec3 = { x: 0, y: 0, z: 0 };
  const tmpDv: Vec3 = { x: 0, y: 0, z: 0 };

  const samples: PerturbationSample[] = new Array(count);
  const perBodyMagAU = new Float64Array(siblings.length);
  const perBodySumMS2 = new Float64Array(siblings.length);
  const perBodyLastMS2 = new Float64Array(siblings.length);
  let j2SumMS2 = 0;
  let j2LastMS2 = 0;
  let grSumMS2 = 0;
  let grLastMS2 = 0;

  let maxTotalDeviationKm = 0;
  let sumDevSqKm = 0;
  let maxAbsRicKm = 0;
  let maxAccelMS2 = 0;
  let peakSampleIndex = 0;

  for (let i = 0; i < count; i++) {
    const tDays = startDays + i * dt;

    // Evaluate instantaneous perturbing accelerations at current state for diagnostics
    evalPhysicalKeplerianStateAU(planet, tDays, rKep, vKep);
    rPert.x = rKep.x + dr.x;
    rPert.y = rKep.y + dr.y;
    rPert.z = rKep.z + dr.z;
    vPert.x = vKep.x + dv.x;
    vPert.y = vKep.y + dv.y;
    vPert.z = vKep.z + dv.z;

    let dominantPerturberId: string | null = null;
    let dominantPerturberName: string | null = null;

    if (config.includeNBody && siblings.length > 0) {
      const nb = evalNBodyAccelerationAU(rPert, siblings, tDays, aNBody, perBodyMagAU);
      if (nb.dominantIdx >= 0) {
        dominantPerturberId = siblings[nb.dominantIdx].planet.id;
        dominantPerturberName = siblings[nb.dominantIdx].planet.name;
      }
      for (let s = 0; s < siblings.length; s++) {
        const ms2 = perBodyMagAU[s] * AU_DAY2_TO_M_S2;
        perBodySumMS2[s] += ms2;
        if (i === count - 1) perBodyLastMS2[s] = ms2;
      }
    } else {
      aNBody.x = 0;
      aNBody.y = 0;
      aNBody.z = 0;
    }

    if (config.includeJ2) {
      evalJ2AccelerationAU(rPert, muStarPhysical, starJ2, starRadiusAU, aJ2);
    } else {
      aJ2.x = 0;
      aJ2.y = 0;
      aJ2.z = 0;
    }

    if (config.includeGR) {
      evalGRAccelerationAU(rPert, vPert, muStarPhysical, aGR);
    } else {
      aGR.x = 0;
      aGR.y = 0;
      aGR.z = 0;
    }

    const accelNBodyMS2 = Math.hypot(aNBody.x, aNBody.y, aNBody.z) * AU_DAY2_TO_M_S2;
    const accelJ2MS2 = Math.hypot(aJ2.x, aJ2.y, aJ2.z) * AU_DAY2_TO_M_S2;
    const accelGRMS2 = Math.hypot(aGR.x, aGR.y, aGR.z) * AU_DAY2_TO_M_S2;
    const accelTotalMS2 =
      Math.hypot(aNBody.x + aJ2.x + aGR.x, aNBody.y + aJ2.y + aGR.y, aNBody.z + aJ2.z + aGR.z) *
      AU_DAY2_TO_M_S2;

    j2SumMS2 += accelJ2MS2;
    grSumMS2 += accelGRMS2;
    if (i === count - 1) {
      j2LastMS2 = accelJ2MS2;
      grLastMS2 = accelGRMS2;
    }

    const totalDeviationKm = Math.hypot(dr.x, dr.y, dr.z) * AU_IN_KM;
    const ric = projectDeviationToRIC(rKep, vKep, dr);

    if (totalDeviationKm >= maxTotalDeviationKm) {
      maxTotalDeviationKm = totalDeviationKm;
      peakSampleIndex = i;
    }
    sumDevSqKm += totalDeviationKm * totalDeviationKm;
    maxAbsRicKm = Math.max(
      maxAbsRicKm,
      Math.abs(ric.radialKm),
      Math.abs(ric.alongTrackKm),
      Math.abs(ric.crossTrackKm)
    );
    if (accelTotalMS2 > maxAccelMS2) {
      maxAccelMS2 = accelTotalMS2;
    }

    samples[i] = {
      index: i,
      simDays: tDays,
      orbitOffset: (tDays - anchorSimDays) / periodDays,
      totalDeviationKm,
      radialKm: ric.radialKm,
      alongTrackKm: ric.alongTrackKm,
      crossTrackKm: ric.crossTrackKm,
      accelTotalMS2,
      accelNBodyMS2,
      accelJ2MS2,
      accelGRMS2,
      dominantPerturberId,
      dominantPerturberName,
    };

    // Advance Encke state via 4th-order Runge-Kutta (sub-stepped when dt > 0.04 orbits)
    if (i < count - 1) {
      const subSteps = clampedOrbits >= 2 ? 2 : 1;
      const h = dt / subSteps;
      let tSub = tDays;

      for (let step = 0; step < subSteps; step++) {
        // k1
        const k1rx = dv.x;
        const k1ry = dv.y;
        const k1rz = dv.z;
        evalEnckeDerivative(tSub, dr, dv, k1v);

        // k2
        tmpDr.x = dr.x + 0.5 * h * k1rx;
        tmpDr.y = dr.y + 0.5 * h * k1ry;
        tmpDr.z = dr.z + 0.5 * h * k1rz;
        tmpDv.x = dv.x + 0.5 * h * k1v.x;
        tmpDv.y = dv.y + 0.5 * h * k1v.y;
        tmpDv.z = dv.z + 0.5 * h * k1v.z;
        const k2rx = tmpDv.x;
        const k2ry = tmpDv.y;
        const k2rz = tmpDv.z;
        evalEnckeDerivative(tSub + 0.5 * h, tmpDr, tmpDv, k2v);

        // k3
        tmpDr.x = dr.x + 0.5 * h * k2rx;
        tmpDr.y = dr.y + 0.5 * h * k2ry;
        tmpDr.z = dr.z + 0.5 * h * k2rz;
        tmpDv.x = dv.x + 0.5 * h * k2v.x;
        tmpDv.y = dv.y + 0.5 * h * k2v.y;
        tmpDv.z = dv.z + 0.5 * h * k2v.z;
        const k3rx = tmpDv.x;
        const k3ry = tmpDv.y;
        const k3rz = tmpDv.z;
        evalEnckeDerivative(tSub + 0.5 * h, tmpDr, tmpDv, k3v);

        // k4
        tmpDr.x = dr.x + h * k3rx;
        tmpDr.y = dr.y + h * k3ry;
        tmpDr.z = dr.z + h * k3rz;
        tmpDv.x = dv.x + h * k3v.x;
        tmpDv.y = dv.y + h * k3v.y;
        tmpDv.z = dv.z + h * k3v.z;
        const k4rx = tmpDv.x;
        const k4ry = tmpDv.y;
        const k4rz = tmpDv.z;
        evalEnckeDerivative(tSub + h, tmpDr, tmpDv, k4v);

        const sixth = h / 6;
        dr.x += sixth * (k1rx + 2 * k2rx + 2 * k3rx + k4rx);
        dr.y += sixth * (k1ry + 2 * k2ry + 2 * k3ry + k4ry);
        dr.z += sixth * (k1rz + 2 * k2rz + 2 * k3rz + k4rz);
        dv.x += sixth * (k1v.x + 2 * k2v.x + 2 * k3v.x + k4v.x);
        dv.y += sixth * (k1v.y + 2 * k2v.y + 2 * k3v.y + k4v.y);
        dv.z += sixth * (k1v.z + 2 * k2v.z + 2 * k3v.z + k4v.z);

        tSub += h;
      }
    }
  }

  // Build contributor breakdown sorted by mean perturbing acceleration
  const rawContributors: Array<Omit<PerturbationContributorSummary, 'sharePct'>> = [];
  if (config.includeNBody) {
    for (let s = 0; s < siblings.length; s++) {
      rawContributors.push({
        id: siblings[s].planet.id,
        name: siblings[s].planet.name,
        kind: 'planet',
        swatchColor: siblings[s].planet.swatchColor,
        currentAccelMS2: perBodyLastMS2[s],
        meanAccelMS2: perBodySumMS2[s] / count,
      });
    }
  }
  if (config.includeJ2) {
    rawContributors.push({
      id: 'term-j2',
      name: `Stellar J₂ (${starJ2.toExponential(1)})`,
      kind: 'j2',
      swatchColor: '#f59e0b',
      currentAccelMS2: j2LastMS2,
      meanAccelMS2: j2SumMS2 / count,
    });
  }
  if (config.includeGR) {
    rawContributors.push({
      id: 'term-gr',
      name: '1PN General Relativity',
      kind: 'gr',
      swatchColor: '#a78bfa',
      currentAccelMS2: grLastMS2,
      meanAccelMS2: grSumMS2 / count,
    });
  }

  const totalMeanAccel = rawContributors.reduce((acc, c) => acc + c.meanAccelMS2, 0);
  const contributors: PerturbationContributorSummary[] = rawContributors
    .map((c) => ({
      ...c,
      sharePct: totalMeanAccel > 0 ? (c.meanAccelMS2 / totalMeanAccel) * 100 : 0,
    }))
    .sort((a, b) => b.meanAccelMS2 - a.meanAccelMS2);

  return {
    systemId: system.id,
    planetId: planet.id,
    planetName: planet.name,
    planetColor: planet.swatchColor,
    orbitalPeriodDays: periodDays,
    windowOrbits: clampedOrbits,
    windowDays,
    anchorSimDays,
    starJ2,
    starRadiusAU,
    grPrecessionArcsecPerCentury,
    j2PrecessionArcsecPerCentury,
    samples,
    maxTotalDeviationKm,
    rmsDeviationKm: Math.sqrt(sumDevSqKm / count),
    maxAbsRicKm,
    maxAccelMS2,
    peakSampleIndex,
    contributors,
  };
}

/** Format orbital position variance cleanly with adaptive distance units. */
export function formatDeviationKm(km: number, signed = false): string {
  const abs = Math.abs(km);
  const sign = signed ? (km > 1e-6 ? '+' : km < -1e-6 ? '−' : '') : '';
  if (abs < 0.001) return `${sign}${(abs * 1000).toFixed(2)} m`;
  if (abs < 1) return `${sign}${(abs * 1000).toFixed(0)} m`;
  if (abs < 1000) return `${sign}${abs.toFixed(1)} km`;
  if (abs < 1e6) return `${sign}${(abs / 1000).toFixed(2)}×10³ km`;
  return `${sign}${(abs / 1e6).toFixed(3)}×10⁶ km`;
}

/** Format perturbing acceleration magnitude cleanly across orders of magnitude. */
export function formatAccelMS2(ms2: number): string {
  const abs = Math.abs(ms2);
  if (abs === 0) return '0 m/s²';
  if (abs >= 1e-3) return `${(abs * 1e3).toFixed(2)} mm/s²`;
  if (abs >= 1e-6) return `${(abs * 1e6).toFixed(2)} μm/s²`;
  if (abs >= 1e-9) return `${(abs * 1e9).toFixed(2)} nm/s²`;
  return `${abs.toExponential(2)} m/s²`;
}

/** Format apsidal precession rate (arcsec/century or deg/century for compact exoplanets). */
export function formatPrecessionRate(arcsecPerCentury: number): string {
  const abs = Math.abs(arcsecPerCentury);
  if (abs >= 3600) {
    return `${(arcsecPerCentury / 3600).toFixed(2)}°/cy`;
  }
  if (abs >= 0.1) {
    return `${arcsecPerCentury.toFixed(2)}″/cy`;
  }
  if (abs >= 1e-4) {
    return `${arcsecPerCentury.toFixed(4)}″/cy`;
  }
  return `${arcsecPerCentury.toExponential(1)}″/cy`;
}
