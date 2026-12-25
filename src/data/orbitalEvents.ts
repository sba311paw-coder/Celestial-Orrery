import { CelestialBodyData, computeKeplerianState, MoonSpec, StarSystemData } from './systems';
import { MOON_DETAILS } from './planetaryNotes';

export type OrbitalEventKind =
  | 'conjunction'
  | 'opposition'
  | 'transit'
  | 'periapsis'
  | 'eclipse';

export type OrbitalEventCategory =
  | 'solar-transit'
  | 'solar-eclipse'
  | 'lunar-eclipse'
  | 'secondary-eclipse'
  | 'planetary-eclipse'
  | 'conjunction'
  | 'opposition'
  | 'periapsis';

export interface OrbitalEvent {
  id: string;
  kind: OrbitalEventKind;
  category: OrbitalEventCategory;
  label: string;
  title: string;
  detail: string;
  simDays: number;
  primaryBodyId: string;
  secondaryBodyId?: string;
  moonId?: string;
  impactParam?: number;
}

export type ActiveEclipseKind = 'solar-eclipse' | 'lunar-eclipse';
export type EclipseTotalityPhase = 'total' | 'annular' | 'partial' | 'penumbral';

export const ECLIPSE_IMMINENT_WINDOW_DAYS = 5 / 1440;

export type EclipseStatus = 'active' | 'imminent';

export interface ActiveEclipseTelemetry {
  id: string;
  status: EclipseStatus;
  kind: ActiveEclipseKind;
  label: 'Solar Eclipse' | 'Lunar Eclipse';
  planetId: string;
  planetName: string;
  shortPlanetName: string;
  moonId: string;
  moonName: string;
  impactParam: number;
  obscuration: number;
  phase: EclipseTotalityPhase;
  simDays: number;
  /** Days remaining until eclipse ingress (0 when already active) */
  startsInDays: number;
  /** Epoch (simDays) of first contact / eclipse ingress */
  startSimDays: number;
  /** Epoch (simDays) of last contact / eclipse egress */
  endSimDays: number;
  /** Total duration of this eclipse event in simulation days */
  totalDurationDays: number;
  /** Remaining duration from simDays until egress in simulation days */
  remainingDays: number;
}

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const AU_KM = 149_597_870.7;
const DEFAULT_STAR_RADIUS_KM = 696_340;
/**
 * Threshold for angular-size ratio thetaMoon / thetaSun to permit totality.
 * Earth's Moon has mean ratio ~0.987 (reaching ~1.05 at perigee), while Phobos (~0.62)
 * and Deimos (~0.10) are always well below this and can only be annular/partial.
 */
const TOTAL_SOLAR_ANGULAR_RATIO_THRESHOLD = 0.96;

interface RealEclipseDimensions {
  planetRadiusKm: number;
  moonRadiusKm: number;
  moonOrbitKm: number;
}

function getRealEclipseDimensions(
  planet: CelestialBodyData,
  moon: MoonSpec
): RealEclipseDimensions | null {
  if (!(planet.radiusKm > 0)) return null;
  const detail = MOON_DETAILS[moon.id];
  if (!detail) return null;
  if (detail.parentBodyId && detail.parentBodyId !== planet.id) return null;
  if (!(detail.radiusKm > 0) || !(detail.semiMajorAxisKm > planet.radiusKm)) return null;
  return {
    planetRadiusKm: planet.radiusKm,
    moonRadiusKm: detail.radiusKm,
    moonOrbitKm: detail.semiMajorAxisKm,
  };
}

export function hasRealEclipseDimensions(
  planet: CelestialBodyData,
  moon: MoonSpec
): boolean {
  return getRealEclipseDimensions(planet, moon) !== null;
}

export function evaluateSolarEclipsePhaseAndObscuration(
  b: number,
  planet: CelestialBodyData | undefined,
  moon: MoonSpec | undefined,
  starRadiusKm: number | undefined,
  distanceAU: number | undefined
): { phase: EclipseTotalityPhase; obscuration: number } {
  const realDims = planet && moon ? getRealEclipseDimensions(planet, moon) : null;
  if (realDims) {
    const rStarKm = starRadiusKm && starRadiusKm > 0 ? starRadiusKm : DEFAULT_STAR_RADIUS_KM;
    const distKm = Math.max(
      realDims.moonOrbitKm + rStarKm + 1,
      (distanceAU && distanceAU > 0 ? distanceAU : planet!.semiMajorAxisAU || 1) * AU_KM
    );
    const thetaSun = Math.atan(rStarKm / Math.max(1, distKm - realDims.moonOrbitKm));
    const moonFromSurfaceKm = Math.max(realDims.moonRadiusKm + 1, realDims.moonOrbitKm - realDims.planetRadiusKm);
    const thetaMoon = Math.atan(realDims.moonRadiusKm / moonFromSurfaceKm);
    const sizeRatio = thetaSun > 0 ? thetaMoon / thetaSun : 1;
    if (sizeRatio < TOTAL_SOLAR_ANGULAR_RATIO_THRESHOLD) {
      const maxObs = Math.min(1, sizeRatio * sizeRatio);
      const obscuration = Math.max(0, Math.min(maxObs, maxObs * (1 - b * b * 0.65)));
      const phase: EclipseTotalityPhase =
        b <= 0.45 ? 'annular' : b <= 0.85 ? 'partial' : 'penumbral';
      return { phase, obscuration };
    }
  }
  const phase: EclipseTotalityPhase =
    b <= 0.45 ? 'total' : b <= 0.85 ? 'partial' : 'penumbral';
  const obscuration = Math.max(0, Math.min(1, 1 - b * b * 0.65));
  return { phase, obscuration };
}

function wrapAngleRad(rad: number): number {
  let a = rad % (Math.PI * 2);
  if (a > Math.PI) a -= Math.PI * 2;
  if (a <= -Math.PI) a += Math.PI * 2;
  return a;
}

export function shortEventBodyName(name: string): string {
  return name
    .replace('TRAPPIST-1 ', 'T1-')
    .replace('Kepler-186 ', 'K186-')
    .replace('55 Cancri ', '55 Cnc ')
    .replace(/\s*\([^)]*\)/g, '');
}

export function getEventLookaheadDays(system: StarSystemData): number {
  switch (system.id) {
    case 'solar':
      return 480;
    case 'trappist1':
      return 18;
    case 'kepler186':
      return 48;
    case 'cancri55':
      return 50;
    case 'hd189733':
      return 10;
    default: {
      const periods = system.planets.map((p) => p.orbitalPeriodDays).filter((p) => p > 0);
      const minP = periods.length > 0 ? Math.min(...periods) : 30;
      return Math.max(12, Math.min(480, minP * 6));
    }
  }
}

function bisectZero(
  fn: (t: number) => number,
  t0: number,
  t1: number,
  v0: number
): number {
  let lo = t0;
  let hi = t1;
  let flo = v0;
  for (let i = 0; i < 7; i++) {
    const mid = (lo + hi) * 0.5;
    const fmid = fn(mid);
    if ((flo <= 0 && fmid <= 0) || (flo >= 0 && fmid >= 0)) {
      lo = mid;
      flo = fmid;
    } else {
      hi = mid;
    }
  }
  return (lo + hi) * 0.5;
}

function getLonXZ(body: CelestialBodyData, simDays: number, starMassSolar: number): number {
  const s = computeKeplerianState(body, simDays, starMassSolar);
  return Math.atan2(s.x, s.z);
}

/**
 * Computes distance from point P to the ray starting at origin (0,0,0) through rayTarget.
 * Returns { perpDist, proj } along the normalized ray.
 */
function rayPerpDistanceFromOrigin(
  rx: number,
  ry: number,
  rz: number,
  px: number,
  py: number,
  pz: number
): { perpDist: number; proj: number; rayLen: number } {
  const rayLen = Math.hypot(rx, ry, rz);
  if (rayLen <= 1e-6) {
    return { perpDist: Math.hypot(px, py, pz), proj: 0, rayLen: 0 };
  }
  const ux = rx / rayLen;
  const uy = ry / rayLen;
  const uz = rz / rayLen;
  const proj = px * ux + py * uy + pz * uz;
  const dx = px - ux * proj;
  const dy = py - uy * proj;
  const dz = pz - uz * proj;
  return { perpDist: Math.hypot(dx, dy, dz), proj, rayLen };
}

function formatTransitDepth(planetRadiusKm: number, starRadiusKm: number): string {
  if (starRadiusKm <= 0 || planetRadiusKm <= 0) return '';
  const ratio = planetRadiusKm / starRadiusKm;
  const depthPct = ratio * ratio * 100;
  if (depthPct >= 0.1) return `${depthPct.toFixed(2)}%`;
  const ppm = Math.round(depthPct * 10000);
  return `${ppm.toLocaleString('en-US')} ppm`;
}

/**
 * Computes upcoming orbital, transit, and eclipse events for the active system
 * using exact 3D Keplerian orbital geometry and moon sub-orbit alignments.
 */
export function computeUpcomingOrbitalEvents(
  system: StarSystemData,
  startSimDays: number,
  maxEvents = 24
): OrbitalEvent[] {
  const planets = system.planets;
  if (planets.length === 0) return [];

  const horizonDays = getEventLookaheadDays(system);
  const periods = planets.map((p) => p.orbitalPeriodDays).filter((p) => p > 0);
  const minPeriod = periods.length > 0 ? Math.min(...periods) : 30;

  const rawStep = Math.min(horizonDays / 240, minPeriod / 14);
  const numSteps = Math.min(1100, Math.max(200, Math.ceil(horizonDays / Math.max(0.01, rawStep))));
  const dt = horizonDays / numSteps;

  const rawEvents: OrbitalEvent[] = [];
  const starMass = system.starMassSolar;
  const starVisR = Math.max(0.2, system.star.visualRadius);

  // Sample positions across [startSimDays, startSimDays + horizonDays]
  const lonGrid: number[][] = Array.from({ length: planets.length }, () => new Array(numSteps + 1));
  const nuGrid: number[][] = Array.from({ length: planets.length }, () => new Array(numSteps + 1));

  for (let s = 0; s <= numSteps; s++) {
    const t = startSimDays + s * dt;
    for (let p = 0; p < planets.length; p++) {
      const k = computeKeplerianState(planets[p], t, starMass);
      lonGrid[p][s] = Math.atan2(k.x, k.z);
      nuGrid[p][s] = wrapAngleRad(k.trueAnomalyRad);
    }
  }

  // 1. Pairwise Planetary Conjunctions, Oppositions, Solar Transits (inner-Earth) & Mutual Planetary Eclipses
  for (let i = 0; i < planets.length; i++) {
    for (let j = i + 1; j < planets.length; j++) {
      const pA = planets[i];
      const pB = planets[j];
      let prevDiff = wrapAngleRad(lonGrid[i][0] - lonGrid[j][0]);

      for (let s = 1; s <= numSteps; s++) {
        const curDiff = wrapAngleRad(lonGrid[i][s] - lonGrid[j][s]);
        if (
          Math.abs(curDiff - prevDiff) < Math.PI * 0.7 &&
          ((prevDiff < 0 && curDiff >= 0) || (prevDiff > 0 && curDiff <= 0))
        ) {
          const t0 = startSimDays + (s - 1) * dt;
          const t1 = startSimDays + s * dt;
          const exactT = bisectZero(
            (t) => wrapAngleRad(getLonXZ(pA, t, starMass) - getLonXZ(pB, t, starMass)),
            t0,
            t1,
            prevDiff
          );

          const stateA = computeKeplerianState(pA, exactT, starMass);
          const stateB = computeKeplerianState(pB, exactT, starMass);
          const innerIsA = stateA.distanceAU <= stateB.distanceAU;
          const innerP = innerIsA ? pA : pB;
          const outerP = innerIsA ? pB : pA;
          const innerState = innerIsA ? stateA : stateB;
          const outerState = innerIsA ? stateB : stateA;

          const nameInner = shortEventBodyName(innerP.name);
          const nameOuter = shortEventBodyName(outerP.name);

          // 3D angular separation between inner & outer planet vectors from host star
          const lenIn = Math.hypot(innerState.x, innerState.y, innerState.z);
          const lenOut = Math.hypot(outerState.x, outerState.y, outerState.z);
          const cosAngle =
            lenIn > 1e-6 && lenOut > 1e-6
              ? Math.max(
                  -1,
                  Math.min(
                    1,
                    (innerState.x * outerState.x +
                      innerState.y * outerState.y +
                      innerState.z * outerState.z) /
                      (lenIn * lenOut)
                  )
                )
              : 1;
          const sepDeg = Math.acos(cosAngle) * RAD_TO_DEG;

          // Star -> inner planet shadow ray to outer planet
          const { perpDist } = rayPerpDistanceFromOrigin(
            innerState.x,
            innerState.y,
            innerState.z,
            outerState.x,
            outerState.y,
            outerState.z
          );
          const mutualShadowR = innerP.visualRadius + outerP.visualRadius * 0.55;
          const bMutual = perpDist / Math.max(0.1, mutualShadowR);

          let kind: OrbitalEventKind = 'conjunction';
          let category: OrbitalEventCategory = 'conjunction';
          let label = 'Conjunction';
          let title = `${nameInner} · ${nameOuter}`;
          let detail = `${innerState.distanceAU.toFixed(2)} / ${outerState.distanceAU.toFixed(2)} AU · Δ${sepDeg.toFixed(1)}°`;
          let impactParam: number | undefined;

          if (system.id === 'solar' && (pA.id === 'earth' || pB.id === 'earth')) {
            if (innerP.id === 'mercury' || innerP.id === 'venus') {
              // Check if Earth -> InnerPlanet sightline intersects solar disc
              const vx = innerState.x - outerState.x;
              const vy = innerState.y - outerState.y;
              const vz = innerState.z - outerState.z;
              const vLen = Math.hypot(vx, vy, vz);
              const crossX = outerState.y * vz - outerState.z * vy;
              const crossY = outerState.z * vx - outerState.x * vz;
              const crossZ = outerState.x * vy - outerState.y * vx;
              const dStar = vLen > 1e-6 ? Math.hypot(crossX, crossY, crossZ) / vLen : 99;
              const bSolar = dStar / (starVisR * 0.45);

              if (bSolar <= 1.05 || sepDeg <= 1.15) {
                kind = 'transit';
                category = 'solar-transit';
                label = 'Solar Transit';
                title = `${nameInner} across Sol`;
                impactParam = bSolar;
                detail = `b=${bSolar.toFixed(2)} · Δ${sepDeg.toFixed(2)}°`;
              } else {
                kind = 'conjunction';
                category = 'conjunction';
                label = 'Inferior Conj.';
                title = `${nameInner} · Earth`;
                detail = `Δβ ${sepDeg.toFixed(1)}° · ${innerState.distanceAU.toFixed(2)} AU`;
              }
            } else {
              kind = 'opposition';
              category = 'opposition';
              label = 'Opposition';
              title = `${nameOuter} · Earth`;
              detail = `${outerState.distanceAU.toFixed(2)} AU · Δ${sepDeg.toFixed(1)}°`;
            }
          } else if (bMutual <= 0.65 && sepDeg <= 0.65) {
            kind = 'eclipse';
            category = 'planetary-eclipse';
            label = 'Planetary Eclipse';
            title = `${nameInner} → ${nameOuter}`;
            impactParam = bMutual;
            detail = `b=${bMutual.toFixed(2)} · Δ${sepDeg.toFixed(2)}°`;
          }

          rawEvents.push({
            id: `${category}-${innerP.id}-${outerP.id}-${exactT.toFixed(3)}`,
            kind,
            category,
            label,
            title,
            detail,
            simDays: exactT,
            primaryBodyId: outerP.id,
            secondaryBodyId: innerP.id,
            impactParam,
          });
        }
        prevDiff = curDiff;
      }
    }
  }

  // 2. Exoplanet Observer-Line Solar Transits (+Z) & Secondary Eclipses (-Z) checked against 3D stellar disk geometry
  if (system.id !== 'solar') {
    for (let i = 0; i < planets.length; i++) {
      const p = planets[i];
      if (p.orbitalPeriodDays > horizonDays * 2.5) continue;

      let prevLon = lonGrid[i][0];
      let prevBack = wrapAngleRad(lonGrid[i][0] - Math.PI);
      const depthStr = formatTransitDepth(p.radiusKm, system.star.radiusKm);

      for (let s = 1; s <= numSteps; s++) {
        const curLon = lonGrid[i][s];
        const t0 = startSimDays + (s - 1) * dt;
        const t1 = startSimDays + s * dt;

        // Primary Solar Transit (+Z observer sightline crossing)
        if (
          Math.abs(curLon - prevLon) < Math.PI * 0.7 &&
          ((prevLon < 0 && curLon >= 0) || (prevLon > 0 && curLon <= 0))
        ) {
          const exactT = bisectZero((t) => getLonXZ(p, t, starMass), t0, t1, prevLon);
          const k = computeKeplerianState(p, exactT, starMass);
          const impactParam = Math.abs(k.y) / starVisR;
          if (impactParam <= 1.05) {
            rawEvents.push({
              id: `solar-transit-${p.id}-${exactT.toFixed(3)}`,
              kind: 'transit',
              category: 'solar-transit',
              label: 'Solar Transit',
              title: shortEventBodyName(p.name),
              detail: depthStr
                ? `b=${impactParam.toFixed(2)} · ${depthStr}`
                : `b=${impactParam.toFixed(2)} · ${k.distanceAU.toFixed(3)} AU`,
              simDays: exactT,
              primaryBodyId: p.id,
              impactParam,
            });
          }
        }

        // Secondary Eclipse (planet occulted behind host star along -Z)
        const curBack = wrapAngleRad(curLon - Math.PI);
        if (
          (planets.length <= 2 || p.meanTempK >= 320 || p.orbitalPeriodDays <= 15) &&
          Math.abs(curBack - prevBack) < Math.PI * 0.7 &&
          ((prevBack < 0 && curBack >= 0) || (prevBack > 0 && curBack <= 0))
        ) {
          const exactT = bisectZero(
            (t) => wrapAngleRad(getLonXZ(p, t, starMass) - Math.PI),
            t0,
            t1,
            prevBack
          );
          const k = computeKeplerianState(p, exactT, starMass);
          const impactParam = Math.abs(k.y) / starVisR;
          if (impactParam <= 1.05) {
            rawEvents.push({
              id: `secondary-eclipse-${p.id}-${exactT.toFixed(3)}`,
              kind: 'eclipse',
              category: 'secondary-eclipse',
              label: 'Secondary Eclipse',
              title: shortEventBodyName(p.name),
              detail: `Occultation · b=${impactParam.toFixed(2)}`,
              simDays: exactT,
              primaryBodyId: p.id,
              impactParam,
            });
          }
        }

        prevLon = curLon;
        prevBack = curBack;
      }
    }
  }

  // 3. Planet–Moon Solar & Lunar Eclipses (3D Star-Moon-Planet syzygy & shadow cone intersection)
  for (let i = 0; i < planets.length; i++) {
    const p = planets[i];
    if (!p.moons || p.moons.length === 0) continue;

    for (let mIdx = 0; mIdx < p.moons.length; mIdx++) {
      const m = p.moons[mIdx];
      const absPeriod = Math.abs(m.orbitalPeriodDays);
      if (absPeriod < 0.05) continue;

      const moonHorizon = Math.min(horizonDays, Math.max(absPeriod * 2.6, 36));
      const moonSteps = Math.min(180, Math.max(36, Math.ceil((moonHorizon / absPeriod) * 14)));
      const mDt = moonHorizon / moonSteps;
      const nMoon = (Math.PI * 2) / m.orbitalPeriodDays;
      const inclRad = m.inclinationDeg * DEG_TO_RAD;
      const cosIncl = Math.cos(inclRad);
      const sinIncl = Math.sin(inclRad);

      // Solar Eclipse phase: moon between Star & Planet -> ang = atan2(pz, -px)
      const evalSolarPhase = (t: number) => {
        const ks = computeKeplerianState(p, t, starMass);
        const targetAng = Math.atan2(ks.z, -ks.x);
        return wrapAngleRad(t * nMoon - targetAng);
      };

      // Lunar Eclipse phase: moon behind Planet in umbra -> ang = atan2(-pz, px)
      const evalLunarPhase = (t: number) => {
        const ks = computeKeplerianState(p, t, starMass);
        const targetAng = Math.atan2(-ks.z, ks.x);
        return wrapAngleRad(t * nMoon - targetAng);
      };

      let prevSol = evalSolarPhase(startSimDays);
      let prevLun = evalLunarPhase(startSimDays);
      let addedSolar = false;
      let addedLunar = false;

      for (let s = 1; s <= moonSteps; s++) {
        const t0 = startSimDays + (s - 1) * mDt;
        const t1 = startSimDays + s * mDt;
        const curSol = evalSolarPhase(t1);
        const curLun = evalLunarPhase(t1);

        if (
          !addedSolar &&
          Math.abs(curSol - prevSol) < Math.PI * 0.7 &&
          ((prevSol < 0 && curSol >= 0) || (prevSol > 0 && curSol <= 0))
        ) {
          const exactT = bisectZero(evalSolarPhase, t0, t1, prevSol);
          const kp = computeKeplerianState(p, exactT, starMass);
          const ang = exactT * nMoon;
          const mx = kp.x + m.orbitRadiusScene * cosIncl * Math.cos(ang);
          const my = kp.y + m.orbitRadiusScene * sinIncl;
          const mz = kp.z - m.orbitRadiusScene * cosIncl * Math.sin(ang);

          const { perpDist, proj, rayLen } = rayPerpDistanceFromOrigin(mx, my, mz, kp.x, kp.y, kp.z);
          const hitRadius = p.visualRadius + m.radiusScene * 0.55;
          const bEclipse = perpDist / Math.max(0.05, hitRadius);

          if (proj > rayLen && bEclipse <= 1.0) {
            addedSolar = true;
            rawEvents.push({
              id: `solar-eclipse-${p.id}-${m.id}-${exactT.toFixed(3)}`,
              kind: 'eclipse',
              category: 'solar-eclipse',
              label: 'Solar Eclipse',
              title: `${shortEventBodyName(p.name)} · ${m.name}`,
              detail: `Umbra b=${bEclipse.toFixed(2)}`,
              simDays: exactT,
              primaryBodyId: p.id,
              moonId: m.id,
              impactParam: bEclipse,
            });
          }
        }

        if (
          !addedLunar &&
          Math.abs(curLun - prevLun) < Math.PI * 0.7 &&
          ((prevLun < 0 && curLun >= 0) || (prevLun > 0 && curLun <= 0))
        ) {
          const exactT = bisectZero(evalLunarPhase, t0, t1, prevLun);
          const kp = computeKeplerianState(p, exactT, starMass);
          const ang = exactT * nMoon;
          const mx = kp.x + m.orbitRadiusScene * cosIncl * Math.cos(ang);
          const my = kp.y + m.orbitRadiusScene * sinIncl;
          const mz = kp.z - m.orbitRadiusScene * cosIncl * Math.sin(ang);

          const { perpDist, proj, rayLen } = rayPerpDistanceFromOrigin(kp.x, kp.y, kp.z, mx, my, mz);
          const hitRadius = p.visualRadius + m.radiusScene * 0.55;
          const bEclipse = perpDist / Math.max(0.05, hitRadius);

          if (proj > rayLen && bEclipse <= 1.0) {
            addedLunar = true;
            rawEvents.push({
              id: `lunar-eclipse-${p.id}-${m.id}-${exactT.toFixed(3)}`,
              kind: 'eclipse',
              category: 'lunar-eclipse',
              label: 'Lunar Eclipse',
              title: `${shortEventBodyName(p.name)} · ${m.name}`,
              detail: `Shadow b=${bEclipse.toFixed(2)}`,
              simDays: exactT,
              primaryBodyId: p.id,
              moonId: m.id,
              impactParam: bEclipse,
            });
          }
        }

        prevSol = curSol;
        prevLun = curLun;
        if (addedSolar && addedLunar) break;
      }
    }
  }

  // 4. Eccentric Periapsis / Perihelion Passages
  for (let i = 0; i < planets.length; i++) {
    const p = planets[i];
    if (p.eccentricity < 0.045 || p.orbitalPeriodDays > horizonDays * 2) continue;

    let prevNu = nuGrid[i][0];
    for (let s = 1; s <= numSteps; s++) {
      const curNu = nuGrid[i][s];
      if (Math.abs(curNu - prevNu) < Math.PI * 0.7 && prevNu < 0 && curNu >= 0) {
        const t0 = startSimDays + (s - 1) * dt;
        const t1 = startSimDays + s * dt;
        const exactT = bisectZero(
          (t) => wrapAngleRad(computeKeplerianState(p, t, starMass).trueAnomalyRad),
          t0,
          t1,
          prevNu
        );
        const k = computeKeplerianState(p, exactT, starMass);
        rawEvents.push({
          id: `periapsis-${p.id}-${exactT.toFixed(3)}`,
          kind: 'periapsis',
          category: 'periapsis',
          label: system.id === 'solar' ? 'Perihelion' : 'Periapsis',
          title: shortEventBodyName(p.name),
          detail: `${k.distanceAU.toFixed(3)} AU · ${k.velocityKmS.toFixed(1)} km/s`,
          simDays: exactT,
          primaryBodyId: p.id,
        });
      }
      prevNu = curNu;
    }
  }

  // Sort chronologically and enforce category/body diversity so fast inner moons/planets never crowd out Earth or outer alignments
  rawEvents.sort((a, b) => a.simDays - b.simDays);

  const perKeyCount = new Map<string, number>();
  const perCategoryCount = new Map<string, number>();
  const perPlanetMoonEclipseCount = new Map<string, number>();
  const diverse: OrbitalEvent[] = [];

  for (const ev of rawEvents) {
    if (ev.simDays < startSimDays) continue;
    const key = `${ev.category}:${ev.primaryBodyId}:${ev.secondaryBodyId ?? ''}:${ev.moonId ?? ''}`;
    const count = perKeyCount.get(key) ?? 0;
    const keyLimit = planets.length <= 2 ? 3 : ev.moonId ? 1 : 2;
    if (count >= keyLimit) continue;

    if (ev.moonId) {
      const pmKey = `${ev.primaryBodyId}:${ev.category}`;
      const pmCount = perPlanetMoonEclipseCount.get(pmKey) ?? 0;
      if (pmCount >= 1) continue;
      perPlanetMoonEclipseCount.set(pmKey, pmCount + 1);
    }

    const catCount = perCategoryCount.get(ev.category) ?? 0;
    const isEarthMoon = ev.primaryBodyId === 'earth' && Boolean(ev.moonId);
    const catLimit =
      ev.category === 'solar-eclipse' || ev.category === 'lunar-eclipse'
        ? isEarthMoon
          ? 6
          : 3
        : ev.category === 'planetary-eclipse'
          ? 3
          : ev.category === 'secondary-eclipse'
            ? 4
            : planets.length <= 2
              ? 8
              : 6;
    if (catCount >= catLimit) continue;

    perKeyCount.set(key, count + 1);
    perCategoryCount.set(ev.category, catCount + 1);
    diverse.push(ev);
    if (diverse.length >= maxEvents) break;
  }

  return diverse;
}

export interface EclipseContactWindow {
  startSimDays: number;
  endSimDays: number;
  totalDurationDays: number;
  remainingDays: number;
}

/**
 * Finds the exact syzygy alignment epoch nearest `simDays` by bisecting the same
 * wrapped solar/lunar phase function used by `computeUpcomingOrbitalEvents`.
 */
export function findEclipseAlignmentTime(
  planet: CelestialBodyData,
  moon: MoonSpec,
  starMassSolar: number,
  simDays: number,
  kind: ActiveEclipseKind
): number {
  const absPeriod = Math.max(0.05, Math.abs(moon.orbitalPeriodDays));
  const nMoon = (Math.PI * 2) / moon.orbitalPeriodDays;

  const evalPhase = (t: number): number => {
    const ks = computeKeplerianState(planet, t, starMassSolar);
    const targetAng =
      kind === 'solar-eclipse'
        ? Math.atan2(ks.z, -ks.x)
        : Math.atan2(-ks.z, ks.x);
    return wrapAngleRad(t * nMoon - targetAng);
  };

  const phase0 = evalPhase(simDays);
  let tEst = simDays - phase0 / nMoon;

  const halfSpan = absPeriod * 0.04;
  let lo = tEst - halfSpan;
  let hi = tEst + halfSpan;
  let flo = evalPhase(lo);
  let fhi = evalPhase(hi);

  if (
    ((flo <= 0 && fhi <= 0) || (flo >= 0 && fhi >= 0)) ||
    Math.abs(fhi - flo) > Math.PI * 1.4
  ) {
    tEst = tEst - evalPhase(tEst) / nMoon;
    const tight = absPeriod * 0.015;
    lo = tEst - tight;
    hi = tEst + tight;
    flo = evalPhase(lo);
    fhi = evalPhase(hi);
  }

  if (
    !((flo < 0 && fhi < 0) || (flo > 0 && fhi > 0)) &&
    Math.abs(fhi - flo) <= Math.PI * 1.4
  ) {
    for (let i = 0; i < 20; i++) {
      const mid = (lo + hi) * 0.5;
      const fmid = evalPhase(mid);
      if ((flo <= 0 && fmid <= 0) || (flo >= 0 && fmid >= 0)) {
        lo = mid;
        flo = fmid;
      } else {
        hi = mid;
      }
    }
    return (lo + hi) * 0.5;
  }

  return tEst;
}

/**
 * Computes exact ingress (`startSimDays`), egress (`endSimDays`), `totalDurationDays`,
 * and `remainingDays` for an active solar or lunar eclipse.
 * When real physical dimensions exist in MOON_DETAILS and planet.radiusKm, centres the
 * real-size contact window on the exact phase-alignment zero crossing near `simDays`.
 */
export function computeEclipseContactWindow(
  planet: CelestialBodyData,
  moon: MoonSpec,
  starMassSolar: number,
  simDays: number,
  kind: ActiveEclipseKind
): EclipseContactWindow {
  const absPeriod = Math.max(0.05, Math.abs(moon.orbitalPeriodDays));
  const hitRadius = Math.max(0.05, planet.visualRadius + moon.radiusScene * 0.55);
  const inclRad = moon.inclinationDeg * DEG_TO_RAD;
  const cosIncl = Math.cos(inclRad);
  const sinIncl = Math.sin(inclRad);
  const nMoon = (Math.PI * 2) / moon.orbitalPeriodDays;

  const realDims = getRealEclipseDimensions(planet, moon);
  if (realDims) {
    const tAlign = findEclipseAlignmentTime(planet, moon, starMassSolar, simDays, kind);
    const kpMid = computeKeplerianState(planet, tAlign, starMassSolar);
    const angMid = tAlign * nMoon;
    const mxMid = kpMid.x + moon.orbitRadiusScene * cosIncl * Math.cos(angMid);
    const myMid = kpMid.y + moon.orbitRadiusScene * sinIncl;
    const mzMid = kpMid.z - moon.orbitRadiusScene * cosIncl * Math.sin(angMid);
    const checkMid =
      kind === 'solar-eclipse'
        ? rayPerpDistanceFromOrigin(mxMid, myMid, mzMid, kpMid.x, kpMid.y, kpMid.z)
        : rayPerpDistanceFromOrigin(kpMid.x, kpMid.y, kpMid.z, mxMid, myMid, mzMid);
    const bMid = Math.max(0, Math.min(0.99, checkMid.perpDist / hitRadius));
    const chordFactor = Math.sqrt(Math.max(0.02, 1 - bMid * bMid));
    const sinHalf = Math.min(
      0.999,
      ((realDims.planetRadiusKm + realDims.moonRadiusKm * 0.55) / realDims.moonOrbitKm) *
        chordFactor
    );
    const halfDurDays = (Math.asin(sinHalf) / (Math.PI * 2)) * absPeriod;
    const startSimDays = tAlign - halfDurDays;
    const endSimDays = tAlign + halfDurDays;
    const totalDurationDays = Math.max(1e-5, endSimDays - startSimDays);
    const remainingDays = Math.max(0, Math.min(totalDurationDays, endSimDays - simDays));
    return {
      startSimDays,
      endSimDays,
      totalDurationDays,
      remainingDays,
    };
  }

  const evalEclipseMargin = (t: number): number => {
    const kp = computeKeplerianState(planet, t, starMassSolar);
    const ang = t * nMoon;
    const mx = kp.x + moon.orbitRadiusScene * cosIncl * Math.cos(ang);
    const my = kp.y + moon.orbitRadiusScene * sinIncl;
    const mz = kp.z - moon.orbitRadiusScene * cosIncl * Math.sin(ang);

    const check =
      kind === 'solar-eclipse'
        ? rayPerpDistanceFromOrigin(mx, my, mz, kp.x, kp.y, kp.z)
        : rayPerpDistanceFromOrigin(kp.x, kp.y, kp.z, mx, my, mz);
    if (check.proj <= check.rayLen) {
      return -hitRadius;
    }
    return hitRadius - check.perpDist;
  };

  const step = Math.max(1e-4, absPeriod * 0.008);
  const maxSteps = 40;

  let tInBack = simDays;
  let tOutBack = simDays - step;
  for (let s = 0; s < maxSteps; s++) {
    if (evalEclipseMargin(tOutBack) <= 0) break;
    tInBack = tOutBack;
    tOutBack -= step;
  }

  let lo = tOutBack;
  let hi = tInBack;
  for (let b = 0; b < 9; b++) {
    const mid = (lo + hi) * 0.5;
    if (evalEclipseMargin(mid) > 0) {
      hi = mid;
    } else {
      lo = mid;
    }
  }
  const sceneStart = Math.min(simDays, (lo + hi) * 0.5);

  let tInFwd = simDays;
  let tOutFwd = simDays + step;
  for (let s = 0; s < maxSteps; s++) {
    if (evalEclipseMargin(tOutFwd) <= 0) break;
    tInFwd = tOutFwd;
    tOutFwd += step;
  }

  lo = tInFwd;
  hi = tOutFwd;
  for (let b = 0; b < 9; b++) {
    const mid = (lo + hi) * 0.5;
    if (evalEclipseMargin(mid) > 0) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  const sceneEnd = Math.max(simDays, (lo + hi) * 0.5);
  const totalDurationDays = Math.max(1e-5, sceneEnd - sceneStart);
  const remainingDays = Math.max(0, sceneEnd - simDays);

  return {
    startSimDays: sceneStart,
    endSimDays: sceneEnd,
    totalDurationDays,
    remainingDays,
  };
}

/**
 * Evaluates live 3D star-moon-planet syzygy geometry for an active solar or lunar eclipse.
 * Matches the orbital event solver and GPU eclipse shadow shader cones.
 */
export function evaluatePlanetMoonEclipse(
  planetId: string,
  planetName: string,
  planetVisualRadius: number,
  px: number,
  py: number,
  pz: number,
  moonId: string,
  moonName: string,
  moonRadiusScene: number,
  mx: number,
  my: number,
  mz: number,
  simDays: number,
  context?: {
    planet: CelestialBodyData;
    moon: MoonSpec;
    starMassSolar: number;
    starRadiusKm?: number;
  }
): ActiveEclipseTelemetry | null {
  const hitRadius = Math.max(0.05, planetVisualRadius + moonRadiusScene * 0.55);

  const resolveWindow = (kind: ActiveEclipseKind, b: number): EclipseContactWindow => {
    if (context) {
      return computeEclipseContactWindow(
        context.planet,
        context.moon,
        context.starMassSolar,
        simDays,
        kind
      );
    }
    const chordFrac = Math.sqrt(Math.max(0.04, 1 - Math.min(0.99, b * b)));
    const fallbackTotal = 0.08 * chordFrac;
    return {
      startSimDays: simDays - fallbackTotal * 0.5,
      endSimDays: simDays + fallbackTotal * 0.5,
      totalDurationDays: fallbackTotal,
      remainingDays: fallbackTotal * 0.5,
    };
  };

  const hasRealDims = Boolean(context && getRealEclipseDimensions(context.planet, context.moon));

  const classifyRealWindow = (
    win: EclipseContactWindow
  ): { status: EclipseStatus; startsInDays: number; remainingDays: number } | null => {
    if (!hasRealDims) {
      return {
        status: 'active',
        startsInDays: 0,
        remainingDays: Math.max(0, Math.min(win.totalDurationDays, win.remainingDays)),
      };
    }
    if (simDays > win.endSimDays) {
      return null;
    }
    if (simDays < win.startSimDays) {
      const startsIn = win.startSimDays - simDays;
      if (startsIn <= ECLIPSE_IMMINENT_WINDOW_DAYS) {
        return {
          status: 'imminent',
          startsInDays: startsIn,
          remainingDays: win.totalDurationDays,
        };
      }
      return null;
    }
    return {
      status: 'active',
      startsInDays: 0,
      remainingDays: Math.max(0, Math.min(win.totalDurationDays, win.endSimDays - simDays)),
    };
  };

  // 1. Solar Eclipse: moon passes between host star (origin) and planet
  const solarCheck = rayPerpDistanceFromOrigin(mx, my, mz, px, py, pz);
  if (solarCheck.proj > solarCheck.rayLen && solarCheck.perpDist <= hitRadius) {
    const b = solarCheck.perpDist / hitRadius;
    const win = resolveWindow('solar-eclipse', b);
    const classified = classifyRealWindow(win);
    if (!classified) {
      return null;
    }
    const distAU = context
      ? computeKeplerianState(context.planet, simDays, context.starMassSolar).distanceAU
      : undefined;
    const { phase, obscuration } = evaluateSolarEclipsePhaseAndObscuration(
      b,
      context?.planet,
      context?.moon,
      context?.starRadiusKm,
      distAU
    );
    return {
      id: `${classified.status === 'imminent' ? 'imminent' : 'live'}-solar-eclipse-${planetId}-${moonId}`,
      status: classified.status,
      kind: 'solar-eclipse',
      label: 'Solar Eclipse',
      planetId,
      planetName,
      shortPlanetName: shortEventBodyName(planetName),
      moonId,
      moonName,
      impactParam: b,
      obscuration,
      phase,
      simDays,
      startsInDays: classified.startsInDays,
      startSimDays: win.startSimDays,
      endSimDays: win.endSimDays,
      totalDurationDays: win.totalDurationDays,
      remainingDays: classified.remainingDays,
    };
  }

  // 2. Lunar Eclipse: moon passes behind planet inside planetary umbra/penumbra cone
  const lunarCheck = rayPerpDistanceFromOrigin(px, py, pz, mx, my, mz);
  if (lunarCheck.proj > lunarCheck.rayLen && lunarCheck.perpDist <= hitRadius) {
    const b = lunarCheck.perpDist / hitRadius;
    const win = resolveWindow('lunar-eclipse', b);
    const classified = classifyRealWindow(win);
    if (!classified) {
      return null;
    }
    const totalRadius = Math.max(0.02, planetVisualRadius - moonRadiusScene * 0.35);
    const phase: EclipseTotalityPhase =
      lunarCheck.perpDist <= totalRadius
        ? 'total'
        : b <= 0.85
          ? 'partial'
          : 'penumbral';
    const obscuration = Math.max(0, Math.min(1, 1 - b * b * 0.65));
    return {
      id: `${classified.status === 'imminent' ? 'imminent' : 'live'}-lunar-eclipse-${planetId}-${moonId}`,
      status: classified.status,
      kind: 'lunar-eclipse',
      label: 'Lunar Eclipse',
      planetId,
      planetName,
      shortPlanetName: shortEventBodyName(planetName),
      moonId,
      moonName,
      impactParam: b,
      obscuration,
      phase,
      simDays,
      startsInDays: classified.startsInDays,
      startSimDays: win.startSimDays,
      endSimDays: win.endSimDays,
      totalDurationDays: win.totalDurationDays,
      remainingDays: classified.remainingDays,
    };
  }

  // 3. Imminent Eclipse Check: detect an eclipse starting within 5 simulation minutes
  if (context) {
    const absPeriod = Math.max(0.05, Math.abs(context.moon.orbitalPeriodDays));
    const dTheta = (ECLIPSE_IMMINENT_WINDOW_DAYS / absPeriod) * Math.PI * 2;
    const maxShift = context.moon.orbitRadiusScene * Math.min(1.0, dTheta * 1.45) + 0.08;

    if (
      solarCheck.perpDist <= hitRadius + maxShift ||
      lunarCheck.perpDist <= hitRadius + maxShift
    ) {
      const inclRad = context.moon.inclinationDeg * DEG_TO_RAD;
      const cosIncl = Math.cos(inclRad);
      const sinIncl = Math.sin(inclRad);
      const nMoon = (Math.PI * 2) / context.moon.orbitalPeriodDays;

      const probeOffsets = [ECLIPSE_IMMINENT_WINDOW_DAYS * 0.5, ECLIPSE_IMMINENT_WINDOW_DAYS];
      for (let idx = 0; idx < probeOffsets.length; idx++) {
        const tProbe = simDays + probeOffsets[idx];
        const kp = computeKeplerianState(context.planet, tProbe, context.starMassSolar);
        const ang = tProbe * nMoon;
        const fmx = kp.x + context.moon.orbitRadiusScene * cosIncl * Math.cos(ang);
        const fmy = kp.y + context.moon.orbitRadiusScene * sinIncl;
        const fmz = kp.z - context.moon.orbitRadiusScene * cosIncl * Math.sin(ang);

        const fSolar = rayPerpDistanceFromOrigin(fmx, fmy, fmz, kp.x, kp.y, kp.z);
        if (fSolar.proj > fSolar.rayLen && fSolar.perpDist <= hitRadius) {
          const win = computeEclipseContactWindow(
            context.planet,
            context.moon,
            context.starMassSolar,
            tProbe,
            'solar-eclipse'
          );
          const startsIn = win.startSimDays - simDays;
          if (startsIn > 0 && startsIn <= ECLIPSE_IMMINENT_WINDOW_DAYS) {
            const b = fSolar.perpDist / hitRadius;
            const { phase, obscuration } = evaluateSolarEclipsePhaseAndObscuration(
              b,
              context.planet,
              context.moon,
              context.starRadiusKm,
              kp.distanceAU
            );
            return {
              id: `imminent-solar-eclipse-${planetId}-${moonId}`,
              status: 'imminent',
              kind: 'solar-eclipse',
              label: 'Solar Eclipse',
              planetId,
              planetName,
              shortPlanetName: shortEventBodyName(planetName),
              moonId,
              moonName,
              impactParam: b,
              obscuration,
              phase,
              simDays,
              startsInDays: startsIn,
              startSimDays: win.startSimDays,
              endSimDays: win.endSimDays,
              totalDurationDays: win.totalDurationDays,
              remainingDays: win.totalDurationDays,
            };
          }
        }

        const fLunar = rayPerpDistanceFromOrigin(kp.x, kp.y, kp.z, fmx, fmy, fmz);
        if (fLunar.proj > fLunar.rayLen && fLunar.perpDist <= hitRadius) {
          const win = computeEclipseContactWindow(
            context.planet,
            context.moon,
            context.starMassSolar,
            tProbe,
            'lunar-eclipse'
          );
          const startsIn = win.startSimDays - simDays;
          if (startsIn > 0 && startsIn <= ECLIPSE_IMMINENT_WINDOW_DAYS) {
            const b = fLunar.perpDist / hitRadius;
            const totalRadius = Math.max(0.02, planetVisualRadius - moonRadiusScene * 0.35);
            const phase: EclipseTotalityPhase =
              fLunar.perpDist <= totalRadius
                ? 'total'
                : b <= 0.85
                  ? 'partial'
                  : 'penumbral';
            return {
              id: `imminent-lunar-eclipse-${planetId}-${moonId}`,
              status: 'imminent',
              kind: 'lunar-eclipse',
              label: 'Lunar Eclipse',
              planetId,
              planetName,
              shortPlanetName: shortEventBodyName(planetName),
              moonId,
              moonName,
              impactParam: b,
              obscuration: Math.max(0, Math.min(1, 1 - b * b * 0.65)),
              phase,
              simDays,
              startsInDays: startsIn,
              startSimDays: win.startSimDays,
              endSimDays: win.endSimDays,
              totalDurationDays: win.totalDurationDays,
              remainingDays: win.totalDurationDays,
            };
          }
        }
      }
    }
  }

  return null;
}

/**
 * Analytical Keplerian detector for solar and lunar eclipses occurring at a given epoch.
 */
export function detectActiveEclipses(
  system: StarSystemData,
  simDays: number
): ActiveEclipseTelemetry[] {
  const active: ActiveEclipseTelemetry[] = [];
  const starMass = system.starMassSolar;

  for (let i = 0; i < system.planets.length; i++) {
    const p = system.planets[i];
    if (!p.moons || p.moons.length === 0) continue;

    const kp = computeKeplerianState(p, simDays, starMass);
    for (let mIdx = 0; mIdx < p.moons.length; mIdx++) {
      const m = p.moons[mIdx];
      if (Math.abs(m.orbitalPeriodDays) < 0.05) continue;

      const ang = (simDays / m.orbitalPeriodDays) * Math.PI * 2;
      const inclRad = m.inclinationDeg * DEG_TO_RAD;
      const cosIncl = Math.cos(inclRad);
      const mx = kp.x + m.orbitRadiusScene * cosIncl * Math.cos(ang);
      const my = kp.y + m.orbitRadiusScene * Math.sin(inclRad);
      const mz = kp.z - m.orbitRadiusScene * cosIncl * Math.sin(ang);

      const detected = evaluatePlanetMoonEclipse(
        p.id,
        p.name,
        p.visualRadius,
        kp.x,
        kp.y,
        kp.z,
        m.id,
        m.name,
        m.radiusScene,
        mx,
        my,
        mz,
        simDays,
        { planet: p, moon: m, starMassSolar: starMass, starRadiusKm: system.star.radiusKm }
      );
      if (detected) {
        active.push(detected);
      }
    }
  }

  active.sort((a, b) => a.impactParam - b.impactParam);
  return active;
}

/**
 * Evaluates all moon solar/lunar eclipses for a single planet at a given epoch.
 * Used both for sub-frame focused eclipse detection and real-time slow-mo dilation.
 */
export function evaluatePlanetEclipsesAtEpoch(
  system: StarSystemData,
  planet: CelestialBodyData,
  simDays: number
): ActiveEclipseTelemetry[] {
  if (!planet.moons || planet.moons.length === 0) return [];
  const starMass = system.starMassSolar;
  const kp = computeKeplerianState(planet, simDays, starMass);
  const found: ActiveEclipseTelemetry[] = [];

  for (let mIdx = 0; mIdx < planet.moons.length; mIdx++) {
    const m = planet.moons[mIdx];
    if (Math.abs(m.orbitalPeriodDays) < 0.05) continue;

    const ang = (simDays / m.orbitalPeriodDays) * Math.PI * 2;
    const inclRad = m.inclinationDeg * DEG_TO_RAD;
    const cosIncl = Math.cos(inclRad);
    const mx = kp.x + m.orbitRadiusScene * cosIncl * Math.cos(ang);
    const my = kp.y + m.orbitRadiusScene * Math.sin(inclRad);
    const mz = kp.z - m.orbitRadiusScene * cosIncl * Math.sin(ang);

    const detected = evaluatePlanetMoonEclipse(
      planet.id,
      planet.name,
      planet.visualRadius,
      kp.x,
      kp.y,
      kp.z,
      m.id,
      m.name,
      m.radiusScene,
      mx,
      my,
      mz,
      simDays,
      { planet, moon: m, starMassSolar: starMass, starRadiusKm: system.star.radiusKm }
    );
    if (detected) {
      found.push(detected);
    }
  }

  found.sort((a, b) => a.impactParam - b.impactParam);
  return found;
}
