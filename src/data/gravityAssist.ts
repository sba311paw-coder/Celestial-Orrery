/**
 * Physically grounded Gravitational Slingshot (Gravity Assist) orbital mechanics solver.
 * Computes hyperbolic deflection angle δ, periapsis speed, and prograde heliocentric
 * velocity boost Δv for spacecraft flybys around any planet in any simulated star system.
 */

import { CelestialBodyData, StarSystemData } from './systems';

const G_EARTH_MU_KM3_S2 = 398600.4418; // Earth gravitational parameter μ = G·M⊕ (km³/s²)
const AU_KM = 149_597_870.7;
const SOLAR_MU_KM3_S2 = 1.3271244e11; // Sun gravitational parameter μ☉ (km³/s²)

export type GravityAssistRating =
  | 'Optimal Giant'
  | 'Strong Assist'
  | 'Moderate Assist'
  | 'Minor Assist';

export interface GravityAssistTelemetry {
  planetId: string;
  planetName: string;
  systemId: string;
  orbitalSpeedKmS: number;
  escapeSpeedKmS: number;
  approachVInfKmS: number;
  periapsisAltitudeKm: number;
  deflectionAngleDeg: number;
  deltaVGainKmS: number;
  boostPercent: number;
  rating: GravityAssistRating;
  missionNote: string;
  accentHex: string;
}

const HISTORICAL_MISSION_NOTES: Record<string, string> = {
  jupiter: 'Voyager 1/2, Galileo, Cassini & New Horizons prograde boost',
  saturn: 'Voyager 2 slingshot transfer toward Uranus & Neptune',
  venus: 'Cassini VVEJGA & Parker Solar Probe energy-shaping flybys',
  earth: 'Juno, Rosetta & Juice deep-space orbital resonance boosts',
  mars: 'Rosetta & Europa Clipper inner-system gravity assist',
  uranus: 'Voyager 2 1986 prograde deflection toward Neptune',
  neptune: 'Voyager 2 Triton encounter & southern ecliptic deflection',
  mercury: 'BepiColombo & MESSENGER resonant braking flybys',
};

/**
 * Computes real patched-conic hyperbolic gravity assist performance for a planet.
 * Uses a safe periapsis radius r_p = 1.65 * R_planet and typical interplanetary v_∞
 * scaled to the planet's orbital velocity.
 */
export function computeGravityAssistTelemetry(
  system: StarSystemData,
  planet: CelestialBodyData
): GravityAssistTelemetry {
  const starMu = SOLAR_MU_KM3_S2 * Math.max(0.05, system.starMassSolar);
  const orbitRadiusKm = Math.max(0.005, planet.semiMajorAxisAU) * AU_KM;
  const orbitalSpeedKmS = Math.sqrt(starMu / orbitRadiusKm);

  const planetMu = G_EARTH_MU_KM3_S2 * Math.max(0.01, planet.massEarth);
  const planetRadiusKm = Math.max(500, planet.radiusKm);
  const escapeSpeedKmS = Math.sqrt((2 * planetMu) / planetRadiusKm);

  // Typical deep-space arrival excess velocity relative to the planet
  const approachVInfKmS = Math.max(3.2, Math.min(18.5, orbitalSpeedKmS * 0.42));

  // Closest approach at 1.65 planetary radii (safe above atmosphere/rings)
  const periapsisRadiusKm = planetRadiusKm * 1.65;
  const periapsisAltitudeKm = periapsisRadiusKm - planetRadiusKm;

  // Hyperbolic eccentricity e = 1 + (r_p * v_∞²) / μ_p
  const hyperbolicEccentricity =
    1 + (periapsisRadiusKm * approachVInfKmS * approachVInfKmS) / planetMu;
  const sinHalfDelta = Math.max(0.02, Math.min(0.985, 1 / hyperbolicEccentricity));
  const deflectionAngleRad = 2 * Math.asin(sinHalfDelta);
  const deflectionAngleDeg = (deflectionAngleRad * 180) / Math.PI;

  // Maximum heliocentric Δv from turning v_∞ through angle δ around the trailing hemisphere
  const deltaVGainKmS = 2 * approachVInfKmS * sinHalfDelta;
  const boostPercent = (deltaVGainKmS / Math.max(0.1, orbitalSpeedKmS)) * 100;

  let rating: GravityAssistRating = 'Minor Assist';
  let accentHex = '#38bdf8';
  if (deltaVGainKmS >= 8.0) {
    rating = 'Optimal Giant';
    accentHex = '#34d399';
  } else if (deltaVGainKmS >= 4.0) {
    rating = 'Strong Assist';
    accentHex = '#22d3ee';
  } else if (deltaVGainKmS >= 1.5) {
    rating = 'Moderate Assist';
    accentHex = '#fbbf24';
  }

  const missionNote =
    HISTORICAL_MISSION_NOTES[planet.id] ??
    `Prograde hyperbolic flyby around ${planet.name} (${planet.kind.replace('-', ' ')})`;

  return {
    planetId: planet.id,
    planetName: planet.name,
    systemId: system.id,
    orbitalSpeedKmS,
    escapeSpeedKmS,
    approachVInfKmS,
    periapsisAltitudeKm,
    deflectionAngleDeg,
    deltaVGainKmS,
    boostPercent,
    rating,
    missionNote,
    accentHex,
  };
}

/**
 * Selects which planet(s) should display 3D Gravity Assist indicators:
 * - When a specific planet is focused, displays that planet's slingshot telemetry.
 * - Otherwise selects up to `maxCount` highest-Δv worlds in the system (e.g. Jupiter & Saturn).
 */
export function selectGravityAssistTargets(
  system: StarSystemData,
  focusedBodyId: string | null,
  maxCount = 2
): GravityAssistTelemetry[] {
  if (focusedBodyId) {
    const focusedPlanet = system.planets.find((p) => p.id === focusedBodyId);
    if (focusedPlanet) {
      return [computeGravityAssistTelemetry(system, focusedPlanet)];
    }
  }

  return system.planets
    .map((p) => computeGravityAssistTelemetry(system, p))
    .sort((a, b) => b.deltaVGainKmS - a.deltaVGainKmS)
    .slice(0, Math.max(1, maxCount));
}

export interface LocalSlingshotSample {
  /** Local coordinates in planet-centered frame where +X = radial outward, +Z = prograde velocity */
  x: number;
  y: number;
  z: number;
  /** 0..0.5 incoming asymptote -> periapsis, 0.5..1.0 periapsis -> boosted outgoing */
  t: number;
}

/**
 * Samples a smooth, scientifically oriented prograde hyperbolic slingshot arc
 * in planet-local coordinates:
 *   +X = radially outward from host star
 *   +Z = planet's prograde orbital velocity direction
 * Passing behind the trailing hemisphere (-Z) bends the incoming spacecraft trajectory
 * toward +Z, imparting a positive heliocentric +Δv boost!
 */
export function sampleLocalGravityAssistCurve(
  periapsisScene: number,
  deflectionAngleDeg: number,
  sampleCount = 48
): LocalSlingshotSample[] {
  const halfDeflectionRad = Math.max(
    0.18,
    Math.min(1.22, ((deflectionAngleDeg * Math.PI) / 180) * 0.5)
  );
  // Hyperbola eccentricity matching deflection angle: e = 1 / sin(δ/2)
  const e = 1 / Math.sin(halfDeflectionRad);
  const a = periapsisScene / Math.max(0.15, e - 1);
  const b = a * Math.sqrt(Math.max(0.1, e * e - 1));

  // Orient hyperbola symmetry axis along -Z (trailing hemisphere) rotated slightly inward
  // so incoming arrives from inner orbit (-X, -Z) and exits boosted along (+Z, +X)
  const symmetryAngleRad = -Math.PI * 0.5 - halfDeflectionRad * 0.22;
  const cosS = Math.cos(symmetryAngleRad);
  const sinS = Math.sin(symmetryAngleRad);

  const maxH = 1.65;
  const samples: LocalSlingshotSample[] = [];
  for (let i = 0; i <= sampleCount; i++) {
    const t = i / sampleCount;
    const h = (t * 2 - 1) * maxH;
    // Standard hyperbola branch with vertex at (periapsisScene, 0) along symmetry axis
    const u = a * Math.cosh(h) - a * e; // vertex at h=0 => u = a(1 - e) = -periapsisScene
    const v = b * Math.sinh(h);
    // Flip sign so vertex sits at +periapsisScene along the symmetry axis
    const localForward = -u;
    const localSide = v;

    const x = localForward * cosS - localSide * sinS;
    const z = localForward * sinS + localSide * cosS;
    const y = Math.sin(t * Math.PI) * periapsisScene * 0.08;
    samples.push({ x, y, z, t });
  }

  return samples;
}

export interface GravityAssistLeg {
  fromBodyId: string;
  toBodyId: string;
  fromName: string;
  toName: string;
  deltaVGainKmS: number;
  deflectionAngleDeg: number;
  colorHex: string;
}

export interface GravityAssistMissionPath {
  id: string;
  systemId: string;
  name: string;
  shortLabel: string;
  summary: string;
  planetIds: string[];
  legs: GravityAssistLeg[];
  totalDeltaVKmS: number;
  totalDeflectionDeg: number;
}

const LEG_PALETTE = ['#38bdf8', '#22d3ee', '#34d399', '#fbbf24', '#f97316'];

function buildMissionPathFromPlanetIds(
  system: StarSystemData,
  id: string,
  name: string,
  shortLabel: string,
  summary: string,
  candidateIds: string[]
): GravityAssistMissionPath | null {
  const planets = candidateIds
    .map((pid) => system.planets.find((p) => p.id === pid))
    .filter((p): p is CelestialBodyData => Boolean(p));

  if (planets.length < 2) return null;

  const legs: GravityAssistLeg[] = [];
  let totalDeltaVKmS = 0;
  let totalDeflectionDeg = 0;

  for (let i = 0; i < planets.length - 1; i++) {
    const fromP = planets[i];
    const toP = planets[i + 1];
    const assistTelemetry = computeGravityAssistTelemetry(system, toP);
    totalDeltaVKmS += assistTelemetry.deltaVGainKmS;
    totalDeflectionDeg += assistTelemetry.deflectionAngleDeg;
    legs.push({
      fromBodyId: fromP.id,
      toBodyId: toP.id,
      fromName: fromP.name,
      toName: toP.name,
      deltaVGainKmS: assistTelemetry.deltaVGainKmS,
      deflectionAngleDeg: assistTelemetry.deflectionAngleDeg,
      colorHex: LEG_PALETTE[i % LEG_PALETTE.length],
    });
  }

  return {
    id,
    systemId: system.id,
    name,
    shortLabel,
    summary,
    planetIds: planets.map((p) => p.id),
    legs,
    totalDeltaVKmS,
    totalDeflectionDeg,
  };
}

/**
 * Returns physically grounded multi-planet Gravity Assist transfer routes for the active system.
 * Solar System features historic Grand Tour, Cassini VVEJGA, and Europa/Juno MGA routes;
 * exoplanet systems synthesize optimal outward slingshot tours across their confirmed worlds.
 */
export function getGravityAssistPathsForSystem(
  system: StarSystemData
): GravityAssistMissionPath[] {
  if (system.id === 'solar') {
    const routes = [
      buildMissionPathFromPlanetIds(
        system,
        'solar-grand-tour',
        'Voyager Grand Tour',
        'Grand Tour (E→J→S→U→N)',
        'Outer-giant prograde gravity assist chain boosting to interstellar escape velocity.',
        ['earth', 'jupiter', 'saturn', 'uranus', 'neptune']
      ),
      buildMissionPathFromPlanetIds(
        system,
        'solar-cassini',
        'Cassini Inner-Outer Slingshot',
        'Cassini Route (E→V→J→S)',
        'Venus inward energy harvest followed by a massive Jupiter slingshot toward Saturn.',
        ['earth', 'venus', 'jupiter', 'saturn']
      ),
      buildMissionPathFromPlanetIds(
        system,
        'solar-europa-juno',
        'Mars–Jupiter Express',
        'Mars–Jupiter (E→M→J)',
        'Inner-system resonant flyby around Mars into Jupiter’s deep gravity well.',
        ['earth', 'mars', 'jupiter']
      ),
    ];
    return routes.filter((r): r is GravityAssistMissionPath => r !== null);
  }

  if (system.planets.length < 2) return [];

  const sortedByOrbit = [...system.planets].sort(
    (a, b) => a.semiMajorAxisAU - b.semiMajorAxisAU
  );
  const fullChainIds = sortedByOrbit.slice(0, Math.min(5, sortedByOrbit.length)).map((p) => p.id);

  const routes: Array<GravityAssistMissionPath | null> = [
    buildMissionPathFromPlanetIds(
      system,
      `${system.id}-grand-tour`,
      `${system.shortLabel} Slingshot Tour`,
      `System Tour (${fullChainIds.length} worlds)`,
      `Sequential outward prograde gravity assist trajectory across ${system.name}.`,
      fullChainIds
    ),
  ];

  if (sortedByOrbit.length >= 3) {
    const strongest = [...sortedByOrbit]
      .slice(1)
      .sort(
        (a, b) =>
          computeGravityAssistTelemetry(system, b).deltaVGainKmS -
          computeGravityAssistTelemetry(system, a).deltaVGainKmS
      )[0];
    const outer = sortedByOrbit[sortedByOrbit.length - 1];
    const expressIds = Array.from(new Set([sortedByOrbit[0].id, strongest.id, outer.id]));
    if (expressIds.length >= 2) {
      routes.push(
        buildMissionPathFromPlanetIds(
          system,
          `${system.id}-express`,
          `${strongest.name} Express Boost`,
          `Express (${expressIds.length} worlds)`,
          `Direct high-Δv slingshot utilizing ${strongest.name}'s gravity well.`,
          expressIds
        )
      );
    }
  }

  return routes.filter((r): r is GravityAssistMissionPath => r !== null);
}

export interface TransferPathPoint {
  x: number;
  y: number;
  z: number;
  legIndex: number;
  /** Normalized progress along this leg in [0, 1] */
  legT: number;
}

/**
 * Generates smooth curved heliocentric prograde transfer arcs connecting a sequence
 * of live 3D planet positions (curving around the host star in polar coordinates
 * rather than cutting straight through the star), plus a final boosted escape tail.
 */
export function sampleInterplanetaryAssistPath(
  waypoints: Array<{ x: number; y: number; z: number }>,
  samplesPerLeg = 28
): TransferPathPoint[] {
  if (waypoints.length < 2) return [];

  const result: TransferPathPoint[] = [];

  for (let leg = 0; leg < waypoints.length - 1; leg++) {
    const p0 = waypoints[leg];
    const p1 = waypoints[leg + 1];

    const r0 = Math.max(0.5, Math.hypot(p0.x, p0.z));
    const r1 = Math.max(0.5, Math.hypot(p1.x, p1.z));
    const a0 = Math.atan2(p0.z, p0.x);
    const a1 = Math.atan2(p1.z, p1.x);

    // Choose a smooth prograde-favoring angular sweep around the host star
    let dAngle = a1 - a0;
    while (dAngle <= -Math.PI) dAngle += Math.PI * 2;
    while (dAngle > Math.PI) dAngle -= Math.PI * 2;
    // If planets are nearly opposite or very close in angle, ensure a graceful curved transfer arc
    if (Math.abs(dAngle) < 0.22) {
      dAngle = dAngle >= 0 ? dAngle + 0.55 : dAngle - 0.55;
    }

    const archLift = Math.min(2.4, Math.abs(r1 - r0) * 0.06 + 0.35) * (leg % 2 === 0 ? 1 : -0.65);

    const startStep = leg === 0 ? 0 : 1;
    for (let s = startStep; s <= samplesPerLeg; s++) {
      const t = s / samplesPerLeg;
      // Smooth Hohmann-inspired radial ease (slow departure, sweeping outward curve)
      const rEase = 0.5 - 0.5 * Math.cos(Math.PI * t);
      const r = r0 + (r1 - r0) * rEase;
      const angle = a0 + dAngle * t;
      const y = p0.y + (p1.y - p0.y) * t + Math.sin(Math.PI * t) * archLift;

      result.push({
        x: Math.cos(angle) * r,
        y,
        z: Math.sin(angle) * r,
        legIndex: leg,
        legT: t,
      });
    }
  }

  // Add a final prograde boosted departure tail leaving the final flyby planet
  const last = waypoints[waypoints.length - 1];
  const prev = result[Math.max(0, result.length - 2)];
  const dirX = last.x - prev.x;
  const dirY = last.y - prev.y;
  const dirZ = last.z - prev.z;
  const dirLen = Math.max(1e-4, Math.hypot(dirX, dirY, dirZ));
  const lastR = Math.hypot(last.x, last.z);
  const tailLen = Math.max(4.5, Math.min(18, lastR * 0.26));

  const tailSteps = 12;
  for (let s = 1; s <= tailSteps; s++) {
    const t = s / tailSteps;
    result.push({
      x: last.x + (dirX / dirLen) * tailLen * t,
      y: last.y + (dirY / dirLen) * tailLen * t + Math.sin(t * Math.PI * 0.5) * 0.6,
      z: last.z + (dirZ / dirLen) * tailLen * t,
      legIndex: waypoints.length - 1,
      legT: t,
    });
  }

  return result;
}

