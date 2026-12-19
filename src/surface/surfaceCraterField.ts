/**
 * Deterministic lunar crater field & continuous surface height evaluator.
 *
 * Uses a seeded power-law crater size–frequency distribution matching measured
 * lunar mare crater statistics N(>D) ~ D^(-beta) (beta ≈ 2.15), combined with
 * subtle mare topographic swells and spherical planetary curvature drop-off so
 * the terrain naturally forms a realistic ~2.43 km horizon without floating edges.
 */

export interface LunarCraterSpec {
  x: number;
  z: number;
  radiusM: number;
  depthM: number;
  rimHeightM: number;
  rimWidthM: number;
  /** Slight ellipticity / floor flatness factor */
  floorFlatness: number;
  /** 0 = fresh crisp rim, 1 = old eroded soft bowl */
  age?: number;
  /** Gaussian exponent controlling outer rim roll-off sharpness */
  rimSharpness?: number;
  /** Major/minor axis ratio (~0.80–1.22) for slightly oval craters */
  ellipticity?: number;
  /** Orientation angle in radians for oval craters */
  angleRad?: number;
}

export interface SurfaceTerrainField {
  bodyRadiusM: number;
  craters: readonly LunarCraterSpec[];
  groundHeightAt: (x: number, z: number) => number;
  localReliefAt: (x: number, z: number) => number;
  /** Returns 0..1 darkening weight for fresh crater bowls & ejecta aprons. */
  craterDarkeningAt: (x: number, z: number) => number;
  /** Evaluates ground height restricted to craters overlapping a rectangular box (fast detail rebuild). */
  collectCratersInBox: (
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    out: LunarCraterSpec[]
  ) => void;
  groundHeightWithSubsetAt: (x: number, z: number, subset: readonly LunarCraterSpec[]) => number;
  groundNormalAt: (x: number, z: number, out?: { x: number; y: number; z: number }) => {
    x: number;
    y: number;
    z: number;
  };
}

/** Fast deterministic 32-bit PRNG (Mulberry32). */
function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth 2D value-noise helper for natural non-periodic mare undulations. */
function hash2(ix: number, iz: number): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function smoothNoise2(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Generates craters following a lunar mare cumulative power-law SFD N(>D) ∝ D^(-beta),
 * plus historic Apollo 11 Tranquility Base craters placed from mission maps:
 * - Little West Crater (~33 m wide, ~60 m east of LM)
 * - West Crater (~190 m wide, ~400 m east of LM)
 */
export function generateLunarCraterCatalog(patchHalfExtentM: number): LunarCraterSpec[] {
  const rng = createSeededRng(19690720);
  const craters: LunarCraterSpec[] = [];

  // Historic Apollo 11 landmarks (+X is East, -Z is North):
  // Little West Crater: ~33 m wide (radius 16.5 m), ~60 m east of LM
  const littleWest: LunarCraterSpec = {
    x: 60,
    z: 0,
    radiusM: 16.5,
    depthM: 3.6,
    rimHeightM: 0.86,
    rimWidthM: 6.5,
    floorFlatness: 0.22,
  };
  // West Crater: ~190 m wide (radius 95 m), ~400 m east of LM
  const westCrater: LunarCraterSpec = {
    x: 400,
    z: 0,
    radiusM: 95.0,
    depthM: 18.0,
    rimHeightM: 3.6,
    rimWidthM: 30.0,
    floorFlatness: 0.26,
  };
  // Double / medium mare crater West-Southwest
  const doubleCrater: LunarCraterSpec = {
    x: -95,
    z: 42,
    radiusM: 22.0,
    depthM: 4.1,
    rimHeightM: 0.94,
    rimWidthM: 8.5,
    floorFlatness: 0.24,
  };

  craters.push(littleWest, westCrater, doubleCrater);

  const addPowerLawTier = (
    count: number,
    minRadiusM: number,
    maxRadiusM: number,
    maxDistM: number,
    minDistM: number,
    beta: number
  ) => {
    const rMinRatio = Math.pow(minRadiusM / maxRadiusM, beta);
    for (let i = 0; i < count; i++) {
      const u = rng();
      const radiusM = minRadiusM * Math.pow(1 - u * (1 - rMinRatio), -1 / beta);
      const angle = rng() * Math.PI * 2;
      const distSq =
        minDistM * minDistM + rng() * (maxDistM * maxDistM - minDistM * minDistM);
      const dist = Math.sqrt(distSq);
      const rawX = Math.cos(angle) * dist;
      const rawZ = Math.sin(angle) * dist;
      // Gentle non-uniform clustering so craters form natural groups & occasional overlaps
      const clusterAngle = Math.floor(rng() * 5) * 1.2566 + 0.3;
      const pull = rng() < 0.38 ? 0.12 + rng() * 0.18 : 0;
      const cx = rawX + Math.cos(clusterAngle) * radiusM * pull * 4.5;
      const cz = rawZ + Math.sin(clusterAngle) * radiusM * pull * 4.5;

      // Keep landing pad clear within 7.5 m of LM origin, plus Flag, EASEP, & astronaut spawn
      if (Math.hypot(cx, cz) < radiusM + 7.5) continue;
      if (Math.hypot(cx + 6.8, cz + 4.2) < radiusM + 2.4) continue;
      if (Math.hypot(cx + 15.0, cz - 11.2) < radiusM + 3.2) continue;
      if (Math.hypot(cx, cz - 11.5) < radiusM + 2.2) continue;

      // Preserve Little West (~60 m E) and West Crater (~400 m E) shapes cleanly
      if (radiusM > 2.5 && Math.hypot(cx - littleWest.x, cz - littleWest.z) < radiusM + littleWest.radiusM * 0.92) {
        continue;
      }
      if (radiusM > 8.0 && Math.hypot(cx - westCrater.x, cz - westCrater.z) < radiusM + westCrater.radiusM * 0.85) {
        continue;
      }

      // Skewed age distribution: most craters old and soft, a minority fresh with crisp rims
      const age = Math.pow(rng(), 0.52);
      const freshness = 1 - age * 0.72;
      const depthJitter = 0.72 + rng() * 0.62;
      const depthM = radiusM * (0.12 + 0.30 * freshness) * depthJitter;
      const rimHeightM = radiusM * (0.012 + 0.088 * freshness * freshness) * (0.78 + rng() * 0.48);
      const rimWidthM = Math.max(0.85, radiusM * (0.32 + 0.60 * age));
      const rimSharpness = 1.05 + freshness * 2.85;
      const ellipticity = rng() < 0.52 ? 0.8 + rng() * 0.44 : 1.0;
      const angleRad = rng() * Math.PI;

      craters.push({
        x: cx,
        z: cz,
        radiusM,
        depthM,
        rimHeightM,
        rimWidthM,
        floorFlatness: 0.1 + rng() * 0.28,
        age,
        rimSharpness,
        ellipticity,
        angleRad,
      });
    }
  };

  // Near-field dense small craters (0.45 m - 6.8 m radius within 180 m -> wide variety of sizes & ages!)
  addPowerLawTier(175, 0.45, 6.8, 180, 8.2, 2.05);
  // Mid-field 4.5 m - 22 m radius craters (9 m - 44 m diameter) around 32 - 480 m
  addPowerLawTier(75, 4.5, 22.0, 480, 32, 2.05);
  // Outer horizon mare craters (22 m - 185 m radius)
  addPowerLawTier(65, 22.0, 185.0, Math.max(1500, patchHalfExtentM - 150), 240, 2.05);

  return craters;
}

function evalCraterHeight(crater: LunarCraterSpec, dx: number, dz: number): number {
  const outerBound = (crater.radiusM + crater.rimWidthM * 1.65) * 1.25;
  const distSq = dx * dx + dz * dz;
  if (distSq >= outerBound * outerBound) return 0;

  let effDist = Math.sqrt(distSq);
  const ellip = crater.ellipticity;
  if (ellip !== undefined && ellip !== 1) {
    const ang = crater.angleRad ?? 0;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const lx = (dx * ca + dz * sa) / ellip;
    const lz = (-dx * sa + dz * ca) * ellip;
    effDist = Math.hypot(lx, lz);
  }
  const normR = effDist / crater.radiusM;
  const rimStart = crater.age !== undefined ? 0.68 + (1 - crater.age) * 0.14 : 0.75;

  if (normR < 1.0) {
    const t = Math.max(0, (normR - crater.floorFlatness) / (1 - crater.floorFlatness));
    const bowl = -crater.depthM * (1 - t * t);
    const rimBlend = smoothstep(rimStart, 1.0, normR) * crater.rimHeightM;
    return bowl + rimBlend;
  }

  const rimDist = (effDist - crater.radiusM) / crater.rimWidthM;
  return crater.rimHeightM * Math.exp(-rimDist * rimDist * (crater.rimSharpness ?? 2.2));
}

/**
 * Evaluates gentle non-periodic Mare Tranquillitatis topographic swells (no striped grid pattern).
 */
function evalMareSwell(x: number, z: number): number {
  // Rotated coordinates avoid axis-aligned grid artifacts
  const rx1 = x * 0.866 - z * 0.5;
  const rz1 = x * 0.5 + z * 0.866;
  const rx2 = x * 0.643 + z * 0.766;
  const rz2 = -x * 0.766 + z * 0.643;
  const swell =
    (smoothNoise2(rx1 * 0.0031 + 11.3, rz1 * 0.0031 - 4.7) - 0.5) * 2.5 +
    (smoothNoise2(rx2 * 0.015 - 3.1, rz2 * 0.015 + 7.4) - 0.5) * 0.48 +
    (smoothNoise2(rx1 * 0.062 + 2.9, rz2 * 0.062 - 1.8) - 0.5) * 0.1;

  const distFromOrigin = Math.hypot(x, z);
  const padWeight = smoothstep(3.2, 8.5, distFromOrigin);
  return swell * (0.25 + 0.75 * padWeight);
}

/**
 * Creates a fast lunar surface terrain field with power-law craters, mare undulations,
 * spherical horizon curvature, and exact analytical normal evaluation.
 */
export function createLunarTerrainField(
  bodyRadiusM = 1_737_400,
  patchHalfExtentM = 3_200
): SurfaceTerrainField {
  const craters = generateLunarCraterCatalog(patchHalfExtentM);

  const innerRadiusCutoff = 30;
  const localCraters: LunarCraterSpec[] = [];
  const distantCraters: LunarCraterSpec[] = [];
  for (let i = 0; i < craters.length; i++) {
    const c = craters[i];
    if (c.radiusM <= innerRadiusCutoff && Math.hypot(c.x, c.z) < 520) {
      localCraters.push(c);
    } else {
      distantCraters.push(c);
    }
  }

  const invTwoR = 1 / (2 * Math.max(1000, bodyRadiusM));

  const localReliefAt = (x: number, z: number): number => {
    let h = evalMareSwell(x, z);
    const distFromOrigin = Math.hypot(x, z);
    if (distFromOrigin < 560) {
      for (let i = 0; i < localCraters.length; i++) {
        const c = localCraters[i];
        h += evalCraterHeight(c, x - c.x, z - c.z);
      }
    }
    for (let i = 0; i < distantCraters.length; i++) {
      const c = distantCraters[i];
      h += evalCraterHeight(c, x - c.x, z - c.z);
    }
    return h;
  };

  const groundHeightAt = (x: number, z: number): number => {
    return localReliefAt(x, z) - (x * x + z * z) * invTwoR;
  };

  const collectCratersInBox = (
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    out: LunarCraterSpec[]
  ) => {
    out.length = 0;
    for (let i = 0; i < craters.length; i++) {
      const c = craters[i];
      const pad = c.radiusM + c.rimWidthM * 1.7;
      if (
        c.x + pad >= minX &&
        c.x - pad <= maxX &&
        c.z + pad >= minZ &&
        c.z - pad <= maxZ
      ) {
        out.push(c);
      }
    }
  };

  const groundHeightWithSubsetAt = (
    x: number,
    z: number,
    subset: readonly LunarCraterSpec[]
  ): number => {
    let h = evalMareSwell(x, z);
    for (let i = 0; i < subset.length; i++) {
      const c = subset[i];
      h += evalCraterHeight(c, x - c.x, z - c.z);
    }
    return h - (x * x + z * z) * invTwoR;
  };

  const craterDarkeningAt = (x: number, z: number): number => {
    let dark = 0;
    for (let i = 0; i < craters.length; i++) {
      const c = craters[i];
      const maxR = (c.radiusM + c.rimWidthM * 1.25) * 1.25;
      const dx = x - c.x;
      const dz = z - c.z;
      const dSq = dx * dx + dz * dz;
      if (dSq >= maxR * maxR) continue;
      let r = Math.sqrt(dSq);
      const ellip = c.ellipticity;
      if (ellip !== undefined && ellip !== 1) {
        const ang = c.angleRad ?? 0;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        r = Math.hypot((dx * ca + dz * sa) / ellip, (-dx * sa + dz * ca) * ellip);
      }
      const norm = r / c.radiusM;
      const rimRatio = (r - c.radiusM) / Math.max(0.8, c.rimWidthM);
      const freshWeight = 1 - (c.age ?? 0.35) * 0.58;
      // Bowls slightly darker & fresh rim ejecta noticeably darker than old worn mare dust
      const w =
        (norm < 1.0
          ? 0.24 * (1 - norm * 0.55)
          : 0.28 * Math.exp(-rimRatio * rimRatio * (c.rimSharpness ?? 2.4))) * freshWeight;
      if (w > dark) dark = w;
    }
    return Math.min(0.35, dark);
  };

  const groundNormalAt = (
    x: number,
    z: number,
    out: { x: number; y: number; z: number } = { x: 0, y: 1, z: 0 }
  ) => {
    const eps = 0.25;
    const hL = groundHeightAt(x - eps, z);
    const hR = groundHeightAt(x + eps, z);
    const hD = groundHeightAt(x, z - eps);
    const hU = groundHeightAt(x, z + eps);
    const nx = hL - hR;
    const ny = 2 * eps;
    const nz = hD - hU;
    const len = Math.hypot(nx, ny, nz) || 1;
    out.x = nx / len;
    out.y = ny / len;
    out.z = nz / len;
    return out;
  };

  return {
    bodyRadiusM,
    craters,
    groundHeightAt,
    localReliefAt,
    craterDarkeningAt,
    collectCratersInBox,
    groundHeightWithSubsetAt,
    groundNormalAt,
  };
}
