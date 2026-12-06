import { CelestialBodyData, PlanetTextureType, StarSystemData } from './systems';

export type TopographyColorMode = 'true-color' | 'hypsometric' | 'slope';
export type TopographyGeometryMode = 'terrain-block' | 'globe';
export type GeologicalArchetype =
  | 'terrestrial-ocean'
  | 'arid-rust'
  | 'barren-cratered'
  | 'volcanic-lava'
  | 'cryo-icy'
  | 'gas-cloud-tops';

export interface SurfaceLandmark {
  id: string;
  name: string;
  classification: string;
  u: number; // [0..1] normalized X
  v: number; // [0..1] normalized Z
  elevationKm: number;
  slopeDeg: number;
  latDeg: number;
  lonDeg: number;
}

export interface PlanetHeightmapData {
  planetId: string;
  planetName: string;
  archetype: GeologicalArchetype;
  archetypeLabel: string;
  datumLabel: string;
  gridSize: number;
  regionSpanKm: number;
  centerLatDeg: number;
  centerLonDeg: number;
  seedOffset: number;
  /** Normalized elevation [0..1] per vertex (gridSize * gridSize) */
  heightsNorm: Float32Array;
  /** Physical elevation in km relative to planetary datum */
  heightsKm: Float32Array;
  /** Local terrain slope in degrees [0..85] per vertex */
  slopesDeg: Float32Array;
  /** Sea / magma / ice datum normalized height [0..1], or null if dry/cloud-top */
  datumNorm: number | null;
  datumColorHex: string | null;
  datumEmissiveHex: string | null;
  minElevationKm: number;
  maxElevationKm: number;
  meanElevationKm: number;
  reliefKm: number;
  maxSlopeDeg: number;
  meanSlopeDeg: number;
  datumCoveragePct: number;
  /** 16-bin elevation distribution normalized [0..1] for hypsometric bar chart */
  hypsometricBins: number[];
  landmarks: SurfaceLandmark[];
}

export interface SurfaceProbeSample {
  u: number;
  v: number;
  latDeg: number;
  lonDeg: number;
  elevationNorm: number;
  elevationKm: number;
  slopeDeg: number;
  geologicalUnit: string;
}

type Rgb = [number, number, number];

// Deterministic integer hash (consistent across all platforms & tests)
function hashString(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function hash2(ix: number, iy: number, seed: number): number {
  let h =
    Math.imul(ix ^ 0x9e3779b9, 0x85ebca6b) ^
    Math.imul(iy ^ seed, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return (h >>> 0) / 4294967296;
}

function valueNoise2D(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, seed);
  const b = hash2(ix + 1, iy, seed);
  const c = hash2(ix, iy + 1, seed);
  const d = hash2(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm2D(x: number, y: number, seed: number, octaves = 5): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1.0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise2D(x * freq, y * freq, seed + i * 3137);
    norm += amp;
    freq *= 2.04;
    amp *= 0.5;
  }
  return sum / norm;
}

function ridgedFbm2D(x: number, y: number, seed: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.55;
  let freq = 1.0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = valueNoise2D(x * freq, y * freq, seed + i * 4729);
    const ridge = 1 - Math.abs(2 * n - 1);
    sum += amp * ridge * ridge;
    norm += amp;
    freq *= 2.1;
    amp *= 0.48;
  }
  return sum / norm;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function sampleRamp(t: number, stops: ReadonlyArray<[number, Rgb]>): Rgb {
  const c = clamp(t, 0, 1);
  for (let i = 0; i < stops.length - 1; i++) {
    const [t0, c0] = stops[i];
    const [t1, c1] = stops[i + 1];
    if (c >= t0 && c <= t1) {
      const f = (c - t0) / Math.max(1e-6, t1 - t0);
      return [lerp(c0[0], c1[0], f), lerp(c0[1], c1[1], f), lerp(c0[2], c1[2], f)];
    }
  }
  return stops[stops.length - 1][1];
}

/**
 * Classifies a planet's geological topography archetype from its texture, kind, and surface temperature.
 */
export function resolveGeologicalArchetype(planet: CelestialBodyData): {
  archetype: GeologicalArchetype;
  label: string;
  datumLabel: string;
} {
  const isGiant =
    planet.kind === 'gas-giant' ||
    planet.kind === 'ice-giant' ||
    planet.kind === 'hot-jupiter';
  if (isGiant) {
    return {
      archetype: 'gas-cloud-tops',
      label: 'Baroclinic Cloud-Top Deck',
      datumLabel: '1-Bar Pressure Datum',
    };
  }

  const tex: PlanetTextureType = planet.textureType;
  if (tex === 'lava' || planet.meanTempK >= 680) {
    return {
      archetype: 'volcanic-lava',
      label: 'Tectonic Volcanic & Magma Rifts',
      datumLabel: 'Magma Lake Datum',
    };
  }
  if (tex === 'earth' || tex === 'temperate') {
    return {
      archetype: 'terrestrial-ocean',
      label: 'Oceanic & Continental Crust',
      datumLabel: 'Mean Sea Level',
    };
  }
  if (tex === 'ice-world' || planet.meanTempK <= 205) {
    return {
      archetype: 'cryo-icy',
      label: 'Cryovolcanic & Glacial Crust',
      datumLabel: 'Frozen Basin Datum',
    };
  }
  if (tex === 'mars' || tex === 'venus' || tex === 'super-earth') {
    return {
      archetype: 'arid-rust',
      label: 'Volcanic Highlands & Rift Canyons',
      datumLabel: 'Mean Areoid Datum',
    };
  }
  return {
    archetype: 'barren-cratered',
    label: 'Heavily Cratered Silicate Regolith',
    datumLabel: 'Mean Geoid Datum',
  };
}

interface ProceduralCrater {
  u: number;
  v: number;
  radius: number;
  depth: number;
  rimHeight: number;
  hasPeak: boolean;
}

function buildCraterList(count: number, seed: number): ProceduralCrater[] {
  const list: ProceduralCrater[] = [];
  for (let i = 0; i < count; i++) {
    const rNorm = hash2(i, 19, seed);
    const radius = 0.032 + Math.pow(rNorm, 2.3) * 0.145;
    list.push({
      u: 0.08 + hash2(i, 3, seed) * 0.84,
      v: 0.08 + hash2(i, 11, seed) * 0.84,
      radius,
      depth: 0.09 + radius * 1.15,
      rimHeight: 0.045 + radius * 0.42,
      hasPeak: radius > 0.085,
    });
  }
  return list;
}

function evaluateCraterField(
  u: number,
  v: number,
  craters: readonly ProceduralCrater[]
): number {
  let delta = 0;
  for (let i = 0; i < craters.length; i++) {
    const c = craters[i];
    const du = u - c.u;
    const dv = v - c.v;
    const d2 = du * du + dv * dv;
    const outerR = c.radius * 1.48;
    if (d2 >= outerR * outerR) continue;
    const r = Math.sqrt(d2) / c.radius;
    if (r < 1.0) {
      // Smooth parabolic impact bowl + optional central rebound peak
      const bowl = (1 - r * r) * c.depth;
      const peak = c.hasPeak && r < 0.28 ? Math.cos((r / 0.28) * Math.PI * 0.5) * c.depth * 0.38 : 0;
      delta += -bowl + peak;
    } else {
      // Raised ejecta rim decaying exponentially outward
      const rimT = (r - 1.0) / 0.48;
      const rim = Math.exp(-rimT * rimT * 4.5) * (1 - rimT) * c.rimHeight;
      delta += rim;
    }
  }
  return delta;
}

/**
 * Generates a deterministic procedural heightmap, physical elevation field (km),
 * terrain slope angles, hypsometric distribution, and prominent landmarks for
 * any selected planet in the star catalog.
 */
export function generatePlanetHeightmap(
  planet: CelestialBodyData,
  gridSize = 112,
  seedOffset = 0
): PlanetHeightmapData {
  const N = clamp(Math.round(gridSize), 32, 160);
  const { archetype, label: archetypeLabel, datumLabel } = resolveGeologicalArchetype(planet);
  const baseSeed = (hashString(planet.id) + Math.imul(seedOffset + 1, 2654435761)) >>> 0;

  // Regional survey patch center coordinates derived from seedOffset
  const centerLatDeg = Number(((hash2(seedOffset, 7, baseSeed) - 0.5) * 110).toFixed(1));
  const centerLonDeg = Number(((hash2(seedOffset, 23, baseSeed) - 0.5) * 320).toFixed(1));
  const regionSpanKm = Math.round(clamp(planet.radiusKm * 0.22, 180, 4200));

  // Isostatic vertical relief scales inversely with gravity (Mars 0.38g has ~26 km relief; Earth 1g ~19 km; Super-Earths ~10–14 km)
  const gravFactor = clamp(1 / Math.pow(Math.max(0.25, planet.gravityG), 0.52), 0.45, 1.85);
  let targetReliefKm: number;
  let datumNorm: number | null = null;
  let datumColorHex: string | null = null;
  let datumEmissiveHex: string | null = null;

  switch (archetype) {
    case 'terrestrial-ocean':
      targetReliefKm = 18.5 * gravFactor;
      datumNorm = planet.id === 'earth' ? 0.48 : 0.44;
      datumColorHex = '#0c4a6e';
      datumEmissiveHex = '#082f49';
      break;
    case 'arid-rust':
      targetReliefKm = 21.5 * gravFactor;
      datumNorm = null;
      break;
    case 'volcanic-lava':
      targetReliefKm = 14.5 * gravFactor;
      datumNorm = planet.meanTempK > 1000 ? 0.31 : 0.22;
      datumColorHex = '#ea580c';
      datumEmissiveHex = '#f97316';
      break;
    case 'cryo-icy':
      targetReliefKm = 12.0 * gravFactor;
      datumNorm = 0.28;
      datumColorHex = '#1e3a5f';
      datumEmissiveHex = '#0f172a';
      break;
    case 'gas-cloud-tops':
      targetReliefKm = 68.0; // Multi-bar upper tropospheric cloud-top altitude span
      datumNorm = null;
      break;
    case 'barren-cratered':
    default:
      targetReliefKm = 16.0 * gravFactor;
      datumNorm = null;
      break;
  }

  const craterCount =
    archetype === 'barren-cratered'
      ? 24
      : archetype === 'arid-rust'
        ? 14
        : archetype === 'cryo-icy'
          ? 10
          : archetype === 'volcanic-lava'
            ? 8
            : archetype === 'terrestrial-ocean'
              ? 3
              : 0;
  const craters = buildCraterList(craterCount, baseSeed + 911);

  const rawHeights = new Float32Array(N * N);
  let rawMin = Infinity;
  let rawMax = -Infinity;

  const offX = hash2(1, 5, baseSeed) * 14;
  const offY = hash2(2, 9, baseSeed) * 14;

  // Optional shield volcano or storm vortex anchor
  const featureU = 0.3 + hash2(17, 31, baseSeed) * 0.4;
  const featureV = 0.3 + hash2(29, 43, baseSeed) * 0.4;

  for (let iy = 0; iy < N; iy++) {
    const v = iy / (N - 1);
    for (let ix = 0; ix < N; ix++) {
      const u = ix / (N - 1);
      const sx = u * 3.8 + offX;
      const sy = v * 3.8 + offY;

      // Domain warp for organic tectonic belts and basins
      const warpX = (fbm2D(sx * 0.9 + 5.2, sy * 0.9 + 1.3, baseSeed + 101, 3) - 0.5) * 0.72;
      const warpY = (fbm2D(sx * 0.9 + 9.7, sy * 0.9 + 4.1, baseSeed + 211, 3) - 0.5) * 0.72;
      const wx = sx + warpX;
      const wy = sy + warpY;

      let h = 0.5;
      if (archetype === 'terrestrial-ocean') {
        const cont = fbm2D(wx * 0.72, wy * 0.72, baseSeed, 5);
        const mountains = ridgedFbm2D(wx * 1.45, wy * 1.45, baseSeed + 503, 4);
        const fine = fbm2D(sx * 4.5, sy * 4.5, baseSeed + 809, 3);
        const landMask = clamp((cont - 0.43) * 3.1, 0, 1);
        h = cont * 0.72 + landMask * mountains * 0.38 + fine * 0.08;
      } else if (archetype === 'arid-rust') {
        const macro = fbm2D(wx * 0.78, wy * 0.78, baseSeed, 5);
        const ridges = ridgedFbm2D(wx * 1.35, wy * 1.35, baseSeed + 409, 4);
        // Rift valley trench cutting diagonally across terrain
        const riftDist = Math.abs((u - 0.5) * 0.75 + (v - 0.5) * 0.66 + (macro - 0.5) * 0.25);
        const riftCut = Math.exp(-Math.pow(riftDist / 0.055, 2)) * 0.34;
        // Shield volcano caldera dome
        const dVol = Math.hypot(u - featureU, v - featureV);
        const volcano =
          Math.exp(-Math.pow(dVol / 0.16, 2)) * 0.36 -
          Math.exp(-Math.pow(dVol / 0.032, 2)) * 0.14;
        h = macro * 0.58 + ridges * 0.26 + volcano - riftCut;
      } else if (archetype === 'volcanic-lava') {
        const basalt = fbm2D(wx * 1.05, wy * 1.05, baseSeed, 5);
        const fissure = ridgedFbm2D(wx * 1.9, wy * 1.9, baseSeed + 613, 4);
        // Deep magma graben fissures where ridged inverse drops
        const graben = Math.pow(1 - fissure, 3.2) * 0.42;
        const dome = Math.exp(-Math.pow(Math.hypot(u - featureU, v - featureV) / 0.19, 2)) * 0.25;
        h = basalt * 0.62 + fissure * 0.3 + dome - graben;
      } else if (archetype === 'cryo-icy') {
        const icePlate = fbm2D(wx * 0.9, wy * 0.9, baseSeed, 5);
        const lineae = ridgedFbm2D(sx * 2.3 + warpX * 0.6, sy * 2.3 + warpY * 0.6, baseSeed + 701, 4);
        // Crisp tectonic double-ridges & frozen fracture troughs
        const trough = Math.pow(clamp(1 - lineae * 1.15, 0, 1), 2.4) * 0.22;
        h = icePlate * 0.55 + lineae * 0.35 - trough;
      } else if (archetype === 'gas-cloud-tops') {
        // Zonal jet-stream bands + oval anticyclonic vortex dome
        const bandWave = Math.sin((v * 5.5 + warpY * 0.55) * Math.PI * 2) * 0.24;
        const subBand = Math.cos((v * 11.0 + warpX * 0.35) * Math.PI * 2) * 0.1;
        const turb = fbm2D(sx * 2.2, sy * 1.4, baseSeed + 331, 4) * 0.28;
        const vx = (u - featureU) / 0.18;
        const vy = (v - featureV) / 0.11;
        const vortex = Math.exp(-(vx * vx + vy * vy)) * 0.38;
        h = 0.5 + bandWave + subBand + turb + vortex;
      } else {
        // Heavily cratered silicate regolith
        const base = fbm2D(wx * 1.1, wy * 1.1, baseSeed, 5);
        const scarps = ridgedFbm2D(wx * 1.8, wy * 1.8, baseSeed + 577, 3);
        h = base * 0.58 + scarps * 0.22;
      }

      if (craters.length > 0) {
        h += evaluateCraterField(u, v, craters);
      }

      const idx = iy * N + ix;
      rawHeights[idx] = h;
      if (h < rawMin) rawMin = h;
      if (h > rawMax) rawMax = h;
    }
  }

  const rawSpan = Math.max(1e-5, rawMax - rawMin);
  const heightsNorm = new Float32Array(N * N);
  const heightsKm = new Float32Array(N * N);
  const slopesDeg = new Float32Array(N * N);
  const datumRef = datumNorm ?? 0.45;
  const binCounts = new Array<number>(16).fill(0);

  let sumKm = 0;
  let minKm = Infinity;
  let maxKm = -Infinity;
  let datumCount = 0;

  for (let i = 0; i < N * N; i++) {
    const norm = (rawHeights[i] - rawMin) / rawSpan;
    heightsNorm[i] = norm;
    const km = (norm - datumRef) * targetReliefKm;
    heightsKm[i] = km;
    sumKm += km;
    if (km < minKm) minKm = km;
    if (km > maxKm) maxKm = km;
    if (datumNorm !== null && norm <= datumNorm) datumCount++;
    const bin = Math.min(15, Math.floor(norm * 16));
    binCounts[bin]++;
  }

  // Compute physical slope angle in degrees using finite differences
  const cellKm = regionSpanKm / Math.max(1, N - 1);
  let maxSlopeDeg = 0;
  let sumSlopeDeg = 0;
  for (let iy = 0; iy < N; iy++) {
    const yPrev = Math.max(0, iy - 1);
    const yNext = Math.min(N - 1, iy + 1);
    const dyKm = Math.max(1e-3, (yNext - yPrev) * cellKm);
    for (let ix = 0; ix < N; ix++) {
      const xPrev = Math.max(0, ix - 1);
      const xNext = Math.min(N - 1, ix + 1);
      const dxKm = Math.max(1e-3, (xNext - xPrev) * cellKm);
      const dzdx = (heightsKm[iy * N + xNext] - heightsKm[iy * N + xPrev]) / dxKm;
      const dzdy = (heightsKm[yNext * N + ix] - heightsKm[yPrev * N + ix]) / dyKm;
      const grad = Math.hypot(dzdx, dzdy);
      // Exaggerate local micro-relief gradient slightly to reflect sub-pixel cliff walls
      const slope = clamp((Math.atan(grad * 3.5) * 180) / Math.PI, 0, 82);
      slopesDeg[iy * N + ix] = slope;
      if (slope > maxSlopeDeg) maxSlopeDeg = slope;
      sumSlopeDeg += slope;
    }
  }

  const maxBin = Math.max(1, ...binCounts);
  const hypsometricBins = binCounts.map((c) => Number((c / maxBin).toFixed(3)));

  // Identify 3 notable surface landmarks (highest peak, deepest basin/rift, steepest scarp)
  const landmarks = extractNotableLandmarks(
    N,
    heightsNorm,
    heightsKm,
    slopesDeg,
    archetype,
    centerLatDeg,
    centerLonDeg,
    regionSpanKm,
    planet.radiusKm
  );

  return {
    planetId: planet.id,
    planetName: planet.name,
    archetype,
    archetypeLabel,
    datumLabel,
    gridSize: N,
    regionSpanKm,
    centerLatDeg,
    centerLonDeg,
    seedOffset,
    heightsNorm,
    heightsKm,
    slopesDeg,
    datumNorm,
    datumColorHex,
    datumEmissiveHex,
    minElevationKm: Number(minKm.toFixed(2)),
    maxElevationKm: Number(maxKm.toFixed(2)),
    meanElevationKm: Number((sumKm / (N * N)).toFixed(2)),
    reliefKm: Number((maxKm - minKm).toFixed(2)),
    maxSlopeDeg: Number(maxSlopeDeg.toFixed(1)),
    meanSlopeDeg: Number((sumSlopeDeg / (N * N)).toFixed(1)),
    datumCoveragePct:
      datumNorm !== null ? Number(((datumCount / (N * N)) * 100).toFixed(1)) : 0,
    hypsometricBins,
    landmarks,
  };
}

function extractNotableLandmarks(
  N: number,
  heightsNorm: Float32Array,
  heightsKm: Float32Array,
  slopesDeg: Float32Array,
  archetype: GeologicalArchetype,
  centerLatDeg: number,
  centerLonDeg: number,
  regionSpanKm: number,
  radiusKm: number
): SurfaceLandmark[] {
  const degPerKm = 180 / (Math.PI * Math.max(500, radiusKm));
  const halfSpanDeg = regionSpanKm * 0.5 * degPerKm;
  const margin = Math.max(2, Math.floor(N * 0.08));

  let peakIdx = margin * N + margin;
  let lowIdx = margin * N + margin;
  let steepIdx = margin * N + margin;

  for (let iy = margin; iy < N - margin; iy++) {
    for (let ix = margin; ix < N - margin; ix++) {
      const idx = iy * N + ix;
      if (heightsNorm[idx] > heightsNorm[peakIdx]) peakIdx = idx;
      if (heightsNorm[idx] < heightsNorm[lowIdx]) lowIdx = idx;
      if (slopesDeg[idx] > slopesDeg[steepIdx]) steepIdx = idx;
    }
  }

  const toLandmark = (
    id: string,
    name: string,
    classification: string,
    idx: number
  ): SurfaceLandmark => {
    const iy = Math.floor(idx / N);
    const ix = idx % N;
    const u = ix / (N - 1);
    const v = iy / (N - 1);
    return {
      id,
      name,
      classification,
      u,
      v,
      elevationKm: Number(heightsKm[idx].toFixed(2)),
      slopeDeg: Number(slopesDeg[idx].toFixed(1)),
      latDeg: Number(clamp(centerLatDeg + (0.5 - v) * 2 * halfSpanDeg, -89, 89).toFixed(1)),
      lonDeg: Number((centerLonDeg + (u - 0.5) * 2 * halfSpanDeg).toFixed(1)),
    };
  };

  const labels: Record<
    GeologicalArchetype,
    { peak: [string, string]; low: [string, string]; steep: [string, string] }
  > = {
    'terrestrial-ocean': {
      peak: ['Alpine Massif', 'Orogenic Peak'],
      low: ['Abyssal Trench', 'Subduction Basin'],
      steep: ['Continental Escarpment', 'Tectonic Scarp'],
    },
    'arid-rust': {
      peak: ['Shield Mons', 'Volcanic Summit'],
      low: ['Chasma Floor', 'Tectonic Rift'],
      steep: ['Canyon Wall', 'Fault Escarpment'],
    },
    'barren-cratered': {
      peak: ['Ejecta Rim Crest', 'Impact Massif'],
      low: ['Impact Basin Floor', 'Crater Depression'],
      steep: ['Lobate Rupes', 'Thrust Scarp'],
    },
    'volcanic-lava': {
      peak: ['Obsidian Shield', 'Basaltic Dome'],
      low: ['Magma Graben', 'Active Lava Rift'],
      steep: ['Caldera Rim', 'Volcanic Cliff'],
    },
    'cryo-icy': {
      peak: ['Cryo-Dome Summit', 'Ice Massif'],
      low: ['Glacial Sulcus', 'Cryo-Tectonic Trough'],
      steep: ['Ice Fault Scarp', 'Lineae Ridge'],
    },
    'gas-cloud-tops': {
      peak: ['Anticyclone Crest', 'High-Altitude Storm'],
      low: ['Cyclonic Belt', 'Deep Tropospheric Clear'],
      steep: ['Jet Shear Front', 'Baroclinic Gradient'],
    },
  };

  const l = labels[archetype];
  return [
    toLandmark('peak', l.peak[0], l.peak[1], peakIdx),
    toLandmark('basin', l.low[0], l.low[1], lowIdx),
    toLandmark('scarp', l.steep[0], l.steep[1], steepIdx),
  ];
}

/**
 * Classifies the geological terrain unit at a sampled point for live hover telemetry.
 */
export function classifyGeologicalUnit(
  archetype: GeologicalArchetype,
  elevationNorm: number,
  slopeDeg: number,
  datumNorm: number | null
): string {
  if (archetype === 'gas-cloud-tops') {
    if (elevationNorm > 0.72) return 'High Ammonia / Hazes Dome';
    if (elevationNorm < 0.3) return 'Deep Tropospheric Belt';
    return slopeDeg > 14 ? 'Zonal Jet Shear Layer' : 'Stratified Cloud Deck';
  }
  if (archetype === 'terrestrial-ocean') {
    const sea = datumNorm ?? 0.46;
    if (elevationNorm < sea - 0.14) return 'Abyssal Ocean Trench';
    if (elevationNorm <= sea) return 'Continental Shelf / Sea';
    if (elevationNorm > 0.84) return 'Alpine Glacial Peak';
    if (slopeDeg > 18) return 'Orogenic Ridge Scarp';
    return elevationNorm > 0.66 ? 'Upland Tectonic Plateau' : 'Coastal Alluvial Basin';
  }
  if (archetype === 'volcanic-lava') {
    const lava = datumNorm ?? 0.25;
    if (elevationNorm <= lava) return 'Molten Silicate Rift';
    if (slopeDeg > 20) return 'Basaltic Caldera Wall';
    return elevationNorm > 0.7 ? 'Volcanic Shield Highland' : 'Cooled Basalt Flow Plain';
  }
  if (archetype === 'cryo-icy') {
    const ice = datumNorm ?? 0.28;
    if (elevationNorm <= ice) return 'Frozen Cryo-Basin';
    if (slopeDeg > 16) return 'Tectonic Ice Lineae';
    return elevationNorm > 0.72 ? 'Water-Ice Ridge Crest' : 'Glacial Regolith Plain';
  }
  if (archetype === 'arid-rust') {
    if (elevationNorm < 0.24) return 'Rift Chasma Floor';
    if (elevationNorm > 0.78) return 'Shield Volcano Summit';
    if (slopeDeg > 18) return 'Erosional Canyon Wall';
    return 'Oxidized Basalt Highlands';
  }
  // barren-cratered
  if (elevationNorm < 0.26) return 'Impact Crater Basin';
  if (elevationNorm > 0.74) return 'Ejecta Rim Highland';
  if (slopeDeg > 18) return 'Lobate Thrust Scarp';
  return 'Cratered Silicate Plains';
}

/**
 * Samples interpolated elevation, slope, coordinates, and geological classification
 * at normalized surface UV coordinates [0..1, 0..1].
 */
export function sampleHeightmapAtUV(
  data: PlanetHeightmapData,
  u: number,
  v: number,
  planetRadiusKm: number
): SurfaceProbeSample {
  const N = data.gridSize;
  const cu = clamp(u, 0, 1);
  const cv = clamp(v, 0, 1);
  const ix = Math.min(N - 1, Math.round(cu * (N - 1)));
  const iy = Math.min(N - 1, Math.round(cv * (N - 1)));
  const idx = iy * N + ix;

  const degPerKm = 180 / (Math.PI * Math.max(500, planetRadiusKm));
  const halfSpanDeg = data.regionSpanKm * 0.5 * degPerKm;
  const latDeg = clamp(data.centerLatDeg + (0.5 - cv) * 2 * halfSpanDeg, -89.9, 89.9);
  const lonDeg = data.centerLonDeg + (cu - 0.5) * 2 * halfSpanDeg;

  const elevationNorm = data.heightsNorm[idx];
  const elevationKm = data.heightsKm[idx];
  const slopeDeg = data.slopesDeg[idx];

  return {
    u: cu,
    v: cv,
    latDeg: Number(latDeg.toFixed(2)),
    lonDeg: Number(lonDeg.toFixed(2)),
    elevationNorm,
    elevationKm: Number(elevationKm.toFixed(2)),
    slopeDeg: Number(slopeDeg.toFixed(1)),
    geologicalUnit: classifyGeologicalUnit(
      data.archetype,
      elevationNorm,
      slopeDeg,
      data.datumNorm
    ),
  };
}

const HYPSOMETRIC_STOPS: ReadonlyArray<[number, Rgb]> = [
  [0.0, [0.06, 0.14, 0.36]],
  [0.22, [0.06, 0.42, 0.62]],
  [0.42, [0.11, 0.64, 0.52]],
  [0.62, [0.76, 0.72, 0.28]],
  [0.82, [0.82, 0.34, 0.21]],
  [1.0, [0.95, 0.96, 0.98]],
];

const SLOPE_STOPS: ReadonlyArray<[number, Rgb]> = [
  [0.0, [0.13, 0.18, 0.27]],
  [0.25, [0.12, 0.48, 0.62]],
  [0.55, [0.92, 0.66, 0.16]],
  [0.85, [0.94, 0.28, 0.35]],
  [1.0, [0.99, 0.72, 0.76]],
];

const TRUE_COLOR_STOPS: Record<GeologicalArchetype, ReadonlyArray<[number, Rgb]>> = {
  'terrestrial-ocean': [
    [0.0, [0.04, 0.14, 0.31]],
    [0.42, [0.08, 0.32, 0.52]],
    [0.47, [0.22, 0.52, 0.46]],
    [0.54, [0.26, 0.48, 0.26]],
    [0.72, [0.46, 0.44, 0.34]],
    [0.86, [0.55, 0.53, 0.51]],
    [1.0, [0.91, 0.94, 0.97]],
  ],
  'arid-rust': [
    [0.0, [0.29, 0.14, 0.09]],
    [0.3, [0.49, 0.24, 0.14]],
    [0.58, [0.68, 0.35, 0.2]],
    [0.8, [0.78, 0.47, 0.29]],
    [1.0, [0.85, 0.66, 0.51]],
  ],
  'barren-cratered': [
    [0.0, [0.18, 0.18, 0.2]],
    [0.35, [0.33, 0.33, 0.35]],
    [0.65, [0.5, 0.49, 0.48]],
    [0.88, [0.66, 0.64, 0.61]],
    [1.0, [0.78, 0.76, 0.72]],
  ],
  'volcanic-lava': [
    [0.0, [0.96, 0.38, 0.08]],
    [0.24, [0.82, 0.22, 0.07]],
    [0.32, [0.16, 0.12, 0.13]],
    [0.6, [0.26, 0.21, 0.2]],
    [0.85, [0.39, 0.33, 0.31]],
    [1.0, [0.54, 0.47, 0.42]],
  ],
  'cryo-icy': [
    [0.0, [0.14, 0.24, 0.38]],
    [0.32, [0.32, 0.48, 0.64]],
    [0.6, [0.58, 0.72, 0.84]],
    [0.82, [0.78, 0.87, 0.94]],
    [1.0, [0.93, 0.97, 1.0]],
  ],
  'gas-cloud-tops': [
    [0.0, [0.24, 0.31, 0.48]],
    [0.3, [0.52, 0.4, 0.32]],
    [0.58, [0.76, 0.62, 0.46]],
    [0.82, [0.86, 0.77, 0.63]],
    [1.0, [0.94, 0.9, 0.82]],
  ],
};

/**
 * Evaluates linear sRGB vertex color [r, g, b] in [0..1] for a terrain vertex
 * given the active visualization mode, elevation, slope, and optional topographic contour lines.
 */
export function evaluateTerrainVertexColor(
  archetype: GeologicalArchetype,
  colorMode: TopographyColorMode,
  elevationNorm: number,
  slopeDeg: number,
  showContours: boolean
): Rgb {
  let rgb: Rgb;
  if (colorMode === 'hypsometric') {
    rgb = sampleRamp(elevationNorm, HYPSOMETRIC_STOPS);
  } else if (colorMode === 'slope') {
    rgb = sampleRamp(clamp(slopeDeg / 38, 0, 1), SLOPE_STOPS);
  } else {
    rgb = sampleRamp(elevationNorm, TRUE_COLOR_STOPS[archetype]);
  }

  if (showContours) {
    const bandPhase = (clamp(elevationNorm, 0, 1) * 14) % 1;
    if (bandPhase < 0.055 || bandPhase > 0.945) {
      const dark = colorMode === 'hypsometric' ? 0.62 : 0.72;
      return [rgb[0] * dark, rgb[1] * dark, rgb[2] * dark];
    }
  }
  return rgb;
}

export function pickDefaultSurfacePlanet(
  system: StarSystemData,
  focusedBodyId: string | null
): CelestialBodyData | null {
  if (focusedBodyId) {
    const match = system.planets.find((p) => p.id === focusedBodyId);
    if (match) return match;
  }
  const hzRocky = system.planets.find(
    (p) => p.inHabitableZone && (p.kind === 'terrestrial' || p.kind === 'super-earth')
  );
  if (hzRocky) return hzRocky;
  const anyRocky = system.planets.find(
    (p) => p.kind === 'terrestrial' || p.kind === 'super-earth'
  );
  return anyRocky ?? system.planets[0] ?? null;
}
