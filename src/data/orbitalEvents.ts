import { CelestialBodyData, computeKeplerianState, StarSystemData } from './systems';

export type OrbitalEventKind =
  | 'conjunction'
  | 'opposition'
  | 'transit'
  | 'periapsis'
  | 'eclipse';

export interface OrbitalEvent {
  id: string;
  kind: OrbitalEventKind;
  label: string;
  title: string;
  detail: string;
  simDays: number;
  primaryBodyId: string;
  secondaryBodyId?: string;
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
      return 16;
    case 'kepler186':
      return 48;
    case 'cancri55':
      return 50;
    case 'hd189733':
      return 9;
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
  for (let i = 0; i < 6; i++) {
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
 * Computes upcoming orbital events (conjunctions, oppositions, transits, periapses)
 * for the active planetary system using the exact Keplerian solver.
 */
export function computeUpcomingOrbitalEvents(
  system: StarSystemData,
  startSimDays: number,
  maxEvents = 12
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

  // 1. Pairwise Planetary Conjunctions (and Earth Oppositions / Inferior Conjunctions in Sol)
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

          let kind: OrbitalEventKind = 'conjunction';
          let label = 'Conjunction';
          if (system.id === 'solar') {
            if (pA.id === 'earth' || pB.id === 'earth') {
              const other = pA.id === 'earth' ? pB : pA;
              if (other.id === 'mercury' || other.id === 'venus') {
                label = 'Inferior Conj.';
              } else {
                kind = 'opposition';
                label = 'Opposition';
              }
            }
          }

          const stateA = computeKeplerianState(pA, exactT, starMass);
          const stateB = computeKeplerianState(pB, exactT, starMass);
          const nameA = shortEventBodyName(pA.name);
          const nameB = shortEventBodyName(pB.name);

          rawEvents.push({
            id: `${kind}-${pA.id}-${pB.id}-${exactT.toFixed(3)}`,
            kind,
            label,
            title: `${nameA} · ${nameB}`,
            detail: `${stateA.distanceAU.toFixed(2)} / ${stateB.distanceAU.toFixed(2)} AU`,
            simDays: exactT,
            primaryBodyId: pA.id,
            secondaryBodyId: pB.id,
          });
        }
        prevDiff = curDiff;
      }
    }
  }

  // 2. Observer-Line Transits (+Z crossing) & Secondary Eclipses (single-planet systems)
  for (let i = 0; i < planets.length; i++) {
    const p = planets[i];
    if (p.orbitalPeriodDays > horizonDays * 2.5) continue;

    let prevLon = lonGrid[i][0];
    let prevBack = wrapAngleRad(lonGrid[i][0] - Math.PI);

    for (let s = 1; s <= numSteps; s++) {
      const curLon = lonGrid[i][s];
      const t0 = startSimDays + (s - 1) * dt;
      const t1 = startSimDays + s * dt;

      // Primary Transit (+Z line of sight crossing, lon crosses 0)
      if (
        Math.abs(curLon - prevLon) < Math.PI * 0.7 &&
        ((prevLon < 0 && curLon >= 0) || (prevLon > 0 && curLon <= 0))
      ) {
        const exactT = bisectZero((t) => getLonXZ(p, t, starMass), t0, t1, prevLon);
        const k = computeKeplerianState(p, exactT, starMass);
        rawEvents.push({
          id: `transit-${p.id}-${exactT.toFixed(3)}`,
          kind: 'transit',
          label: system.id === 'solar' ? 'Meridian Transit' : 'Transit',
          title: shortEventBodyName(p.name),
          detail: `${k.distanceAU.toFixed(3)} AU`,
          simDays: exactT,
          primaryBodyId: p.id,
        });
      }

      // Secondary Eclipse for single-planet systems (e.g. HD 189733 b)
      const curBack = wrapAngleRad(curLon - Math.PI);
      if (
        planets.length === 1 &&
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
        rawEvents.push({
          id: `eclipse-${p.id}-${exactT.toFixed(3)}`,
          kind: 'eclipse',
          label: 'Secondary Eclipse',
          title: shortEventBodyName(p.name),
          detail: `${k.distanceAU.toFixed(3)} AU`,
          simDays: exactT,
          primaryBodyId: p.id,
        });
      }

      prevLon = curLon;
      prevBack = curBack;
    }
  }

  // 3. Eccentric Periapsis / Perihelion Passages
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

  // Sort chronologically and enforce diversity so rapid inner worlds don't crowd out outer events
  rawEvents.sort((a, b) => a.simDays - b.simDays);

  const perKeyCount = new Map<string, number>();
  const diverse: OrbitalEvent[] = [];
  for (const ev of rawEvents) {
    if (ev.simDays < startSimDays) continue;
    const key = `${ev.kind}:${ev.primaryBodyId}:${ev.secondaryBodyId ?? ''}`;
    const count = perKeyCount.get(key) ?? 0;
    const limit = planets.length <= 2 ? 3 : 2;
    if (count >= limit) continue;
    perKeyCount.set(key, count + 1);
    diverse.push(ev);
    if (diverse.length >= maxEvents) break;
  }

  return diverse;
}
