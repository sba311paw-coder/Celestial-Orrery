import * as THREE from 'three';
import { PlanetTextureType, RingSpec } from '../data/systems';
import { getEarthGeography, getMarsGeography } from './planetaryGeography';
import { isLowMemoryOrMobileDevice } from './realSkySphere';

// Fast deterministic integer hash & 2D fractal value noise for planetary textures
function hash2(ix: number, iy: number, seedInt: number): number {
  let h = Math.imul(ix ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(iy ^ seedInt, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return (h >>> 0) / 4294967296;
}

function smoothNoise(x: number, y: number, seedInt: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const a = hash2(ix, iy, seedInt);
  const b = hash2(ix + 1, iy, seedInt);
  const c = hash2(ix, iy + 1, seedInt);
  const d = hash2(ix + 1, iy + 1, seedInt);

  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x: number, y: number, seed: number, octaves = 5): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  const baseSeed = Math.floor(seed * 131);
  for (let i = 0; i < octaves; i++) {
    value += amp * smoothNoise(x * freq, y * freq, baseSeed + i * 2531);
    freq *= 2.02;
    amp *= 0.5;
  }
  return value;
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

type RgbTuple = [number, number, number];

function sampleColorRamp(t: number, stops: Array<[number, RgbTuple]>): RgbTuple {
  const clamped = Math.max(0, Math.min(1, t));
  for (let i = 0; i < stops.length - 1; i++) {
    const [t0, c0] = stops[i];
    const [t1, c1] = stops[i + 1];
    if (clamped >= t0 && clamped <= t1) {
      const span = Math.max(1e-5, t1 - t0);
      const f = (clamped - t0) / span;
      return [
        lerp(c0[0], c1[0], f),
        lerp(c0[1], c1[1], f),
        lerp(c0[2], c1[2], f),
      ];
    }
  }
  return stops[stops.length - 1][1];
}

function contourShade(elev: number, bands = 9, darkness = 0.82): number {
  const phase = (Math.max(0, Math.min(1, elev)) * bands) % 1;
  return Math.abs(phase - 0.5) < 0.042 ? darkness : 1.0;
}

interface SeededCrater {
  cx: number;
  cy: number;
  cz: number;
  radius: number;
  hasRays: boolean;
}

function buildCraterField(count: number, seed: number): SeededCrater[] {
  const craters: SeededCrater[] = [];
  const sInt = Math.floor(seed * 97);
  for (let i = 0; i < count; i++) {
    const u = hash2(i, 11, sInt);
    const v = hash2(i, 37, sInt);
    const rHash = hash2(i, 73, sInt);
    const lon = u * Math.PI * 2;
    const lat = Math.asin(v * 2 - 1);
    craters.push({
      cx: Math.cos(lat) * Math.cos(lon),
      cy: Math.sin(lat),
      cz: Math.cos(lat) * Math.sin(lon),
      radius: 0.055 + Math.pow(rHash, 2.2) * 0.22,
      hasRays: i % 5 === 0,
    });
  }
  return craters;
}

function evaluateCraters(
  sx: number,
  sy: number,
  sz: number,
  craters: SeededCrater[]
): { bowl: number; rim: number; rays: number } {
  let bowl = 0;
  let rim = 0;
  let rays = 0;
  for (let i = 0; i < craters.length; i++) {
    const c = craters[i];
    const dx = sx - c.cx;
    const dy = sy - c.cy;
    const dz = sz - c.cz;
    const distSq = dx * dx + dy * dy + dz * dz;
    const maxR = c.hasRays ? c.radius * 2.5 : c.radius * 1.35;
    if (distSq > maxR * maxR) continue;

    const d = Math.sqrt(distSq) / c.radius;
    if (d < 0.88) {
      const floorT = d / 0.88;
      bowl = Math.max(bowl, (1 - floorT * floorT) * 0.85);
    }
    const rimDist = Math.abs(d - 0.96);
    if (rimDist < 0.24) {
      rim = Math.max(rim, 1 - rimDist / 0.24);
    }
    if (c.hasRays && d > 0.95 && d < 2.45) {
      const rayFalloff = 1 - (d - 0.95) / 1.5;
      rays = Math.max(rays, rayFalloff * 0.45);
    }
  }
  return { bowl, rim, rays };
}

function sphericalBlob(
  lonDeg: number,
  latDeg: number,
  cLon: number,
  cLat: number,
  rx: number,
  ry: number
): number {
  let dLon = lonDeg - cLon;
  if (dLon > 180) dLon -= 360;
  if (dLon < -180) dLon += 360;
  const dLat = latDeg - cLat;
  const d2 = (dLon * dLon) / (rx * rx) + (dLat * dLat) / (ry * ry);
  return d2 < 5 ? Math.exp(-d2) : 0;
}

export type SurfaceColorMode = 'true-color' | 'false-albedo';

export interface PlanetTextureSet {
  map: THREE.CanvasTexture;
  getFalseAlbedoMap: () => THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  nightLightsMap?: THREE.CanvasTexture;
}

export class ProceduralTextureLibrary {
  private planetCache = new Map<string, PlanetTextureSet>();
  private falseAlbedoCache = new Map<string, THREE.CanvasTexture>();
  private moonCache = new Map<string, THREE.CanvasTexture>();
  private ringCache = new Map<string, THREE.CanvasTexture>();
  private cloudCache = new Map<string, THREE.CanvasTexture>();
  private dialTexture: THREE.CanvasTexture | null = null;
  private hzTexture: THREE.CanvasTexture | null = null;
  private glowTexture: THREE.CanvasTexture | null = null;
  private maxAnisotropy: number;

  constructor(maxAnisotropy: number) {
    this.maxAnisotropy = Math.max(1, maxAnisotropy);
  }

  public getPlanetTextures(type: PlanetTextureType, variantSeed = 1): PlanetTextureSet {
    const key = `${type}_${variantSeed}`;
    const cached = this.planetCache.get(key);
    if (cached) return cached;

    const { map, bumpMap, roughnessMap, nightLightsMap } = this.synthesizePlanetMaps(
      type,
      variantSeed,
      'base'
    );

    const set: PlanetTextureSet = {
      map: map!,
      getFalseAlbedoMap: () => this.getPlanetFalseAlbedoTexture(type, variantSeed),
      bumpMap: bumpMap!,
      roughnessMap: roughnessMap!,
      nightLightsMap,
    };
    this.planetCache.set(key, set);
    return set;
  }

  public getPlanetFalseAlbedoTexture(
    type: PlanetTextureType,
    variantSeed = 1
  ): THREE.CanvasTexture {
    const key = `${type}_${variantSeed}`;
    const cached = this.falseAlbedoCache.get(key);
    if (cached) return cached;

    const { falseAlbedoMap } = this.synthesizePlanetMaps(
      type,
      variantSeed,
      'false-albedo'
    );
    const tex = falseAlbedoMap!;
    this.falseAlbedoCache.set(key, tex);
    return tex;
  }

  private synthesizePlanetMaps(
    type: PlanetTextureType,
    variantSeed: number,
    target: 'base' | 'false-albedo'
  ): {
    map?: THREE.CanvasTexture;
    falseAlbedoMap?: THREE.CanvasTexture;
    bumpMap?: THREE.CanvasTexture;
    roughnessMap?: THREE.CanvasTexture;
    nightLightsMap?: THREE.CanvasTexture;
  } {
    const buildBase = target === 'base';
    const buildFalse = target === 'false-albedo';

    // Earth & Mars get crisp 2048x1024 geographic maps on desktop; phones keep compact 512x256 fallbacks
    const isPhone = isLowMemoryOrMobileDevice();
    const w = isPhone ? 512 : type === 'earth' || type === 'mars' ? 2048 : 1024;
    const h = isPhone ? 256 : type === 'earth' || type === 'mars' ? 1024 : 512;

    let colorCanvas: HTMLCanvasElement | null = null;
    let cCtx: CanvasRenderingContext2D | null = null;
    let cImg: ImageData | null = null;
    let bumpCanvas: HTMLCanvasElement | null = null;
    let bCtx: CanvasRenderingContext2D | null = null;
    let bImg: ImageData | null = null;
    let roughCanvas: HTMLCanvasElement | null = null;
    let rCtx: CanvasRenderingContext2D | null = null;
    let rImg: ImageData | null = null;
    let nightCanvas: HTMLCanvasElement | null = null;
    let nCtx: CanvasRenderingContext2D | null = null;
    let nImg: ImageData | null = null;

    if (buildBase) {
      colorCanvas = document.createElement('canvas');
      colorCanvas.width = w;
      colorCanvas.height = h;
      cCtx = colorCanvas.getContext('2d')!;
      cImg = cCtx.createImageData(w, h);

      bumpCanvas = document.createElement('canvas');
      bumpCanvas.width = w;
      bumpCanvas.height = h;
      bCtx = bumpCanvas.getContext('2d')!;
      bImg = bCtx.createImageData(w, h);

      roughCanvas = document.createElement('canvas');
      roughCanvas.width = w;
      roughCanvas.height = h;
      rCtx = roughCanvas.getContext('2d')!;
      rImg = rCtx.createImageData(w, h);

      if (type === 'earth') {
        nightCanvas = document.createElement('canvas');
        nightCanvas.width = w;
        nightCanvas.height = h;
        nCtx = nightCanvas.getContext('2d')!;
        nImg = nCtx.createImageData(w, h);
      }
    }

    let falseCanvas: HTMLCanvasElement | null = null;
    let fCtx: CanvasRenderingContext2D | null = null;
    let fImg: ImageData | null = null;
    if (buildFalse) {
      falseCanvas = document.createElement('canvas');
      falseCanvas.width = w;
      falseCanvas.height = h;
      fCtx = falseCanvas.getContext('2d')!;
      fImg = fCtx.createImageData(w, h);
    }

    const earthGeo = type === 'earth' ? getEarthGeography(w, h) : null;
    const marsGeo = type === 'mars' ? getMarsGeography(w, h) : null;

    const seed = variantSeed * 17.3 + type.length * 5.7;
    const craters =
      type === 'mercury'
        ? buildCraterField(48, seed)
        : type === 'mars'
          ? buildCraterField(28, seed + 3.1)
          : null;

    // Precompute spherical trig tables matching Three.js SphereGeometry equirectangular UVs:
    // u = 0..1 -> lon = -180..+180 deg; y = 0 -> +90N (North Pole), y = h-1 -> -90S (South Pole)
    const cosLon = new Float32Array(w);
    const sinLon = new Float32Array(w);
    for (let x = 0; x < w; x++) {
      const lon = (x / w) * Math.PI * 2 - Math.PI;
      cosLon[x] = Math.cos(lon);
      sinLon[x] = Math.sin(lon);
    }

    const cosLat = new Float32Array(h);
    const sinLat = new Float32Array(h);
    for (let y = 0; y < h; y++) {
      const lat = (0.5 - y / (h - 1)) * Math.PI;
      cosLat[y] = Math.cos(lat);
      sinLat[y] = Math.sin(lat);
    }

    for (let y = 0; y < h; y++) {
      const v = y / (h - 1); // 0 at North Pole, 1 at South Pole
      const latDeg = 90 - v * 180;
      const polarFactor = Math.abs(latDeg) / 90;
      const cLat = cosLat[y];
      const sLat = sinLat[y];
      const rowOffset = y * w;

      for (let x = 0; x < w; x++) {
        const u = x / w;
        const lonDeg = u * 360 - 180;
        const pxIdx = rowOffset + x;

        const sx = cosLon[x] * cLat;
        const sy = sLat;
        const sz = sinLon[x] * cLat;

        const nx = sx * 2.65 + 4.0;
        const ny = sz * 2.65 + 4.0;
        const nz = sy * 2.65 + 4.0;

        const n1 = fbm(nx + nz * 0.45, ny - nz * 0.35, seed, 5);
        const n2 = fbm(nx * 2.35 - n1 * 1.1, ny * 2.35 + nz * 0.9, seed + 7.1, 4);
        const micro = fbm(nx * 7.2 + 1.3, ny * 7.2 - nz * 2.1, seed + 19.7, 3);

        let r = 128;
        let g = 128;
        let b = 128;
        let fr = 128;
        let fg = 128;
        let fb = 128;
        let bump = n1;
        let rough = 0.75;
        let nightR = 0;
        let nightG = 0;
        let nightB = 0;

        switch (type) {
          case 'sun': {
            const gran = fbm(nx * 4.5, ny * 4.5 + nz * 3.1, seed, 4);
            const cell = Math.pow(gran, 1.3);
            r = lerp(235, 255, cell);
            g = lerp(120, 228, cell);
            b = lerp(22, 110, cell * cell);
            bump = cell;
            rough = 0.9;
            break;
          }
          case 'red-dwarf': {
            const gran = fbm(nx * 4.0, ny * 4.0 + nz * 2.5, seed, 4);
            const spot = gran < 0.36 ? 0.55 : 1.0;
            r = lerp(175, 255, gran) * spot;
            g = lerp(42, 118, gran * gran) * spot;
            b = lerp(25, 58, gran * gran) * spot;
            bump = gran;
            rough = 0.9;
            break;
          }
          case 'orange-dwarf': {
            const gran = fbm(nx * 4.2, ny * 4.2 + nz * 2.8, seed, 4);
            r = lerp(215, 255, gran);
            g = lerp(95, 185, gran);
            b = lerp(28, 76, gran * gran);
            bump = gran;
            rough = 0.9;
            break;
          }
          case 'mercury': {
            // MESSENGER MDIS authentic warm grey-taupe regolith + Caloris smooth plains + rayed craters
            const cRes = craters ? evaluateCraters(sx, sy, sz, craters) : { bowl: 0, rim: 0, rays: 0 };
            const caloris = sphericalBlob(lonDeg, latDeg, -170, 30.5, 19, 15);
            const mareBasin = Math.max(smoothstep(0.42, 0.24, n1), caloris * 0.85);
            const regolith = n1 * 0.56 + n2 * 0.26 + micro * 0.18;
            const baseShade = lerp(82, 156, regolith) * (1 - mareBasin * 0.24) + caloris * 18;
            const shade = Math.min(228, baseShade - cRes.bowl * 28 + cRes.rim * 42 + cRes.rays * 58);
            // Warm brownish-slate tint observed by MESSENGER
            r = shade * 1.04;
            g = shade * 0.99;
            b = shade * 0.91;
            bump = Math.max(0, Math.min(1, n1 * 0.45 + micro * 0.2 - cRes.bowl * 0.45 + cRes.rim * 0.48));
            rough = 0.94;

            const geoIndex = Math.max(0, Math.min(1, n1 * 0.62 + cRes.rim * 0.32 - cRes.bowl * 0.28));
            const ramp = sampleColorRamp(geoIndex, [
              [0.0, [30, 27, 75]],
              [0.28, [2, 132, 199]],
              [0.52, [16, 185, 129]],
              [0.76, [245, 158, 11]],
              [1.0, [254, 240, 138]],
            ]);
            const iso = contourShade(geoIndex, 10, 0.8);
            const ejectaBoost = Math.min(1, cRes.rim * 0.55 + cRes.rays * 0.85);
            fr = lerp(ramp[0] * iso, 254, ejectaBoost);
            fg = lerp(ramp[1] * iso, 249, ejectaBoost);
            fb = lerp(ramp[2] * iso, 195, ejectaBoost);
            break;
          }
          case 'venus': {
            // Mariner/Akatsuki ivory-cream sulfuric clouds with Y/V chevron waves
            const chevronShift = Math.cos((v - 0.5) * Math.PI) * 0.35;
            const chevronWave = Math.sin((u + chevronShift) * Math.PI * 4 + n1 * 4.8) * 0.5 + 0.5;
            const streak = Math.sin(v * 20 + n2 * 4.2 + u * 2.0) * 0.5 + 0.5;
            const polarCollar = smoothstep(0.68, 0.93, polarFactor);
            const band = lerp(n1 * 0.55 + chevronWave * 0.45, streak, 0.35);
            r = lerp(lerp(202, 244, band), 248, polarCollar * 0.42);
            g = lerp(lerp(168, 222, band), 232, polarCollar * 0.42);
            b = lerp(lerp(108, 168, band), 192, polarCollar * 0.42);
            bump = n1 * 0.5 + n2 * 0.5;
            rough = 0.65;

            // Magellan radar topography: Ishtar Terra (northern highland), Aphrodite Terra (equatorial)
            const ishtar = sphericalBlob(lonDeg, latDeg, 12, 68, 32, 12);
            const aphrodite = sphericalBlob(lonDeg, latDeg, 105, -6, 48, 12);
            const topo = Math.min(1, Math.max(0, n1 * 0.48 + n2 * 0.22 + ishtar * 0.55 + aphrodite * 0.48));
            const rift = Math.pow(Math.max(0, 1 - Math.abs(n2 - 0.5) * 6.5), 1.5);
            const ramp = sampleColorRamp(topo, [
              [0.0, [30, 58, 138]],
              [0.32, [13, 148, 136]],
              [0.58, [132, 204, 22]],
              [0.8, [249, 115, 22]],
              [1.0, [254, 240, 138]],
            ]);
            const iso = contourShade(topo, 9, 0.82);
            fr = lerp(ramp[0] * iso, 244, rift * 0.8);
            fg = lerp(ramp[1] * iso, 63, rift * 0.8);
            fb = lerp(ramp[2] * iso, 94, rift * 0.8);
            break;
          }
          case 'earth': {
            const eg = earthGeo!;
            const rawDist = eg.coastDist[pxIdx];
            // Fine coastal fractal perturbation for natural bays, fjords & islands without distorting continents
            const perturbedDist = rawDist + (micro - 0.5) * 2.1 + (n2 - 0.5) * 1.4;
            const landBlend = smoothstep(-0.75, 0.75, perturbedDist);

            // Arctic sea ice pack (>79N)
            const arcticPack = latDeg > 78.5 - n2 * 4.5 ? smoothstep(77, 83, latDeg + n2 * 3) : 0;

            if (landBlend > 0.48) {
              const inlandT = smoothstep(0, 18, Math.max(0, perturbedDist));
              const mtn = eg.mountainMask[pxIdx];
              const desert = eg.desertMask[pxIdx];
              const forest = eg.rainforestMask[pxIdx];
              const iceSheet = eg.iceSheetMask[pxIdx];

              const elev = Math.min(
                1,
                0.08 + inlandT * 0.2 + mtn * 0.68 + (n2 - 0.5) * 0.14 + (micro - 0.5) * 0.08
              );
              const absLat = Math.abs(latDeg);
              const borealFactor = smoothstep(49, 64, absLat);
              const tundraFactor = smoothstep(63, 73, absLat);
              const highPeakSnow = smoothstep(0.62, 0.84, elev + micro * 0.08);
              const totalIce = Math.min(1, Math.max(iceSheet, highPeakSnow, arcticPack * 0.85));

              // Base biome color: temperate green -> boreal dark pine -> tundra -> desert -> granite mountain -> ice
              let landR = lerp(42, 30, borealFactor);
              let landG = lerp(94, 62, borealFactor);
              let landB = lerp(44, 38, borealFactor);

              // Tropical rainforest richness
              landR = lerp(landR, 20, forest * 0.85);
              landG = lerp(landG, 72, forest * 0.85);
              landB = lerp(landB, 28, forest * 0.85);

              // Sub-arctic tundra olive-brown
              landR = lerp(landR, 94, tundraFactor * 0.72);
              landG = lerp(landG, 96, tundraFactor * 0.72);
              landB = lerp(landB, 72, tundraFactor * 0.72);

              // Warm arid deserts (Sahara, Arabia, Australia, Gobi, SW NA)
              const duneShade = 0.88 + micro * 0.24;
              const isAusOutback = lonDeg > 112 && lonDeg < 152 && latDeg < -12 && latDeg > -38;
              const desR = (isAusOutback ? 188 : 204) * duneShade;
              const desG = (isAusOutback ? 112 : 172) * duneShade;
              const desB = (isAusOutback ? 68 : 118) * duneShade;
              landR = lerp(landR, desR, Math.min(1, desert * 1.05));
              landG = lerp(landG, desG, Math.min(1, desert * 1.05));
              landB = lerp(landB, desB, Math.min(1, desert * 1.05));

              // Exposed rocky alpine ridges & plateaus (Himalayas, Andes, Rockies)
              const rockMix = smoothstep(0.42, 0.72, elev) * (1 - totalIce * 0.8);
              landR = lerp(landR, 118 + micro * 24, rockMix * 0.75);
              landG = lerp(landG, 108 + micro * 22, rockMix * 0.75);
              landB = lerp(landB, 96 + micro * 20, rockMix * 0.75);

              // Glacial snow & polar ice sheets
              const snowTex = 0.94 + micro * 0.06;
              r = lerp(landR, 236 * snowTex, totalIce);
              g = lerp(landG, 243 * snowTex, totalIce);
              b = lerp(landB, 250 * snowTex, totalIce);

              bump = 0.42 + elev * 0.5 + micro * 0.08;
              rough = lerp(0.86, 0.56, totalIce);

              // Realistic urban city lights on dark hemisphere
              if (nImg && totalIce < 0.3 && mtn < 0.7) {
                const urbanCorridor = eg.cityMask[pxIdx];
                const coastalBonus = rawDist < 5 ? 1.25 : 0.9;
                const filament = smoothstep(0.46, 0.78, micro) * smoothstep(0.36, 0.74, n2);
                const cityGlow = urbanCorridor * coastalBonus * filament;
                if (cityGlow > 0.06) {
                  nightR = Math.min(255, cityGlow * 255 * 1.45);
                  nightG = Math.min(255, cityGlow * 198 * 1.35);
                  nightB = Math.min(255, cityGlow * 98 * 1.2);
                }
              }

              // Hypsometric False-Color Elevation Ramp
              if (totalIce > 0.65) {
                const iceTone = n2 * 0.35 + 0.65;
                fr = lerp(103, 236, iceTone);
                fg = lerp(232, 254, iceTone);
                fb = 255;
              } else {
                const ramp = sampleColorRamp(elev, [
                  [0.0, [16, 185, 129]],
                  [0.25, [163, 230, 53]],
                  [0.52, [245, 158, 11]],
                  [0.78, [239, 68, 68]],
                  [1.0, [244, 114, 182]],
                ]);
                const iso = contourShade(elev, 9, 0.82);
                fr = ramp[0] * iso;
                fg = ramp[1] * iso;
                fb = ramp[2] * iso;
              }
            } else {
              // Deep sapphire-navy Earth oceans + turquoise continental shelves
              const seaDist = Math.max(0, -perturbedDist);
              const shelf = Math.exp(-seaDist / 5.2);
              const ridgeNoise = n1 * 0.6 + n2 * 0.4;
              // Mid-Atlantic Ridge approximation around -30W
              const midAtlantic = sphericalBlob(lonDeg, latDeg, -30, 5, 6, 48) * 0.45;
              const depthNorm = Math.max(
                0,
                Math.min(1, 1 - Math.min(1, seaDist / 26) * 0.75 + (ridgeNoise - 0.5) * 0.2 + midAtlantic)
              );

              const deepR = lerp(6, 14, depthNorm);
              const deepG = lerp(24, 58, depthNorm);
              const deepB = lerp(66, 126, depthNorm);

              let oceanR = lerp(deepR, 26, shelf * 0.82);
              let oceanG = lerp(deepG, 134, shelf * 0.82);
              let oceanB = lerp(deepB, 168, shelf * 0.82);

              // Arctic sea-ice cover
              if (arcticPack > 0.05) {
                oceanR = lerp(oceanR, 232, arcticPack);
                oceanG = lerp(oceanG, 240, arcticPack);
                oceanB = lerp(oceanB, 248, arcticPack);
              }

              r = oceanR;
              g = oceanG;
              b = oceanB;
              bump = lerp(0.12, 0.45, arcticPack);
              rough = lerp(0.24, 0.58, arcticPack);

              const bathy = sampleColorRamp(depthNorm, [
                [0.0, [23, 21, 68]],
                [0.52, [29, 78, 216]],
                [0.85, [6, 182, 212]],
                [1.0, [34, 211, 238]],
              ]);
              fr = lerp(bathy[0], 165, arcticPack * 0.75);
              fg = lerp(bathy[1], 243, arcticPack * 0.75);
              fb = lerp(bathy[2], 252, arcticPack * 0.75);
            }
            break;
          }
          case 'mars': {
            const mg = marsGeo!;
            const cRes = craters ? evaluateCraters(sx, sy, sz, craters) : { bowl: 0, rim: 0, rays: 0 };
            // North polar cap (>81N with Chasma Boreale notch) & South polar cap (<-82S)
            const spiralNotch = Math.sin(u * Math.PI * 6 + polarFactor * 22) * 0.5 + 0.5;
            const northIce = latDeg > 80.5 - n2 * 2.5 && !(latDeg < 84 && spiralNotch > 0.78);
            const southIce = latDeg < -82.0 + n2 * 2.5;
            if (northIce || southIce) {
              const capShade = 0.92 + spiralNotch * 0.08;
              r = 240 * capShade;
              g = 232 * capShade;
              b = 224 * capShade;
              bump = 0.62;
              rough = 0.54;

              fr = 125;
              fg = 232;
              fb = 252;
            } else {
              const geoElev = mg.elevation[pxIdx];
              const basalt = mg.basaltAlbedo[pxIdx];
              const canyon = mg.canyonMask[pxIdx];
              const dustBasin = mg.basinDust[pxIdx];

              const localDust = Math.max(0, Math.min(1, 0.5 + geoElev * 0.25 + (n1 - 0.5) * 0.4 + (micro - 0.5) * 0.18 + dustBasin * 0.25));
              const darkFactor = Math.min(0.68, basalt * 0.62 + smoothstep(0.62, 0.85, n2) * 0.16);

              r = lerp(128, 216, localDust) * (1 - darkFactor * 0.56) * (1 - canyon * 0.52);
              g = lerp(62, 114, localDust) * (1 - darkFactor * 0.54) * (1 - canyon * 0.58);
              b = lerp(42, 74, localDust) * (1 - darkFactor * 0.48) * (1 - canyon * 0.52);

              r = Math.max(24, r - cRes.bowl * 16 + cRes.rim * 22);
              g = Math.max(18, g - cRes.bowl * 10 + cRes.rim * 14);
              b = Math.max(16, b - cRes.bowl * 6 + cRes.rim * 10);

              const normElev = Math.max(0, Math.min(1, (geoElev + 1) * 0.5 + (n1 - 0.5) * 0.16 + (micro - 0.5) * 0.08));
              bump = Math.max(0, Math.min(1, normElev - canyon * 0.55 - cRes.bowl * 0.35 + cRes.rim * 0.32));
              rough = 0.91;

              // MOLA False-Color Hypsometric Elevation
              const ramp = sampleColorRamp(normElev, [
                [0.0, [30, 58, 138]],
                [0.28, [13, 148, 136]],
                [0.54, [132, 204, 22]],
                [0.76, [245, 158, 11]],
                [1.0, [244, 63, 94]],
              ]);
              const iso = contourShade(normElev, 11, 0.82);
              fr = lerp(ramp[0] * iso, 56, canyon * 0.82);
              fg = lerp(ramp[1] * iso, 189, canyon * 0.82);
              fb = lerp(ramp[2] * iso, 248, canyon * 0.82);
            }
            break;
          }
          case 'jupiter': {
            // Scientifically named Jovian belts & zones + Great Red Spot at ~22S
            const turb = (n1 - 0.5) * 0.085 + (n2 - 0.5) * 0.045 + (micro - 0.5) * 0.02;
            const lAdj = latDeg + turb * 90;

            // Latitude-accurate belts (positive = dark russet belt, 0 = cream ammonia zone)
            const neb = Math.exp(-Math.pow((lAdj - 12) / 5.5, 2)); // North Equatorial Belt
            const seb = Math.exp(-Math.pow((lAdj + 14) / 6.2, 2)); // South Equatorial Belt
            const ntb = Math.exp(-Math.pow((lAdj - 28) / 3.4, 2)) * 0.72; // North Temperate Belt
            const stb = Math.exp(-Math.pow((lAdj + 30) / 3.2, 2)) * 0.68; // South Temperate Belt
            const polarHood = smoothstep(56, 82, Math.abs(lAdj));
            const fineStripes = Math.sin(lAdj * 0.85 + n2 * 3.0) * 0.5 + 0.5;
            const festoon = Math.sin(u * Math.PI * 22 + n1 * 4.5) * 0.5 + 0.5;

            const beltMask = Math.min(1, neb + seb + ntb + stb + fineStripes * 0.18);
            const zoneVal = 1 - beltMask;

            // Great Red Spot at 22S (~52E)
            const spotDist = Math.hypot(((lonDeg - 45) / 17), ((latDeg + 21) / 8.5));
            if (spotDist < 1.0) {
              const spotT = 1 - spotDist;
              const swirl = Math.sin(spotDist * 18 + Math.atan2(latDeg + 21, lonDeg - 45) * 2.0) * 0.5 + 0.5;
              r = lerp(226, lerp(188, 224, swirl), spotT);
              g = lerp(164, lerp(72, 106, swirl), spotT);
              b = lerp(124, lerp(44, 66, swirl), spotT);

              fr = lerp(244, 255, spotT);
              fg = lerp(63, 45, spotT);
              fb = lerp(94, 178, spotT);
            } else {
              const jupCol = sampleColorRamp(zoneVal, [
                [0.0, [138, 82, 54]],
                [0.28, [182, 118, 80]],
                [0.58, [224, 198, 166]],
                [0.82, [240, 230, 208]],
                [1.0, [248, 240, 222]],
              ]);
              // Dusky bluish-slate polar regions & NEB equatorial festoons
              const blueFestoons = Math.exp(-Math.pow((lAdj - 6) / 3.8, 2)) * festoon * 0.28;
              r = lerp(lerp(jupCol[0], 116, blueFestoons), 132, polarHood * 0.65);
              g = lerp(lerp(jupCol[1], 134, blueFestoons), 132, polarHood * 0.65);
              b = lerp(lerp(jupCol[2], 158, blueFestoons), 138, polarHood * 0.65);

              const ramp = sampleColorRamp(zoneVal, [
                [0.0, [49, 46, 129]],
                [0.35, [6, 182, 212]],
                [0.68, [163, 230, 53]],
                [1.0, [250, 204, 21]],
              ]);
              fr = ramp[0];
              fg = ramp[1];
              fb = ramp[2];
            }
            bump = zoneVal * 0.24;
            rough = 0.54;
            break;
          }
          case 'saturn': {
            // Cassini-faithful soft butterscotch-champagne bands + North Polar Hexagon (~78N)
            const turb = (n1 - 0.5) * 0.04 + (micro - 0.5) * 0.015;
            const yBand = v + turb;
            const zone = Math.sin(yBand * Math.PI * 16) * 0.5 + 0.5;
            const fine = Math.sin(yBand * Math.PI * 38) * 0.5 + 0.5;
            const bandVal = zone * 0.78 + fine * 0.22;

            // North polar hexagonal jet stream (v near 0 -> +90N)
            const northPoleDist = (90 - latDeg) / 90 * 2.0; // 0 at North Pole
            const hexRadius = 0.24 + 0.028 * Math.cos((u * Math.PI * 2) * 6);
            const inHexagon = latDeg > 0 && northPoleDist < hexRadius;
            const hexEdge = latDeg > 0 && Math.abs(northPoleDist - hexRadius) < 0.024;
            const polarShade = polarFactor > 0.76 ? 0.78 : 1.0;

            if (inHexagon) {
              const inner = northPoleDist / Math.max(0.01, hexRadius);
              r = lerp(118, 166, inner);
              g = lerp(136, 164, inner);
              b = lerp(144, 136, inner);
            } else {
              r = lerp(196, 238, bandVal) * polarShade * (hexEdge ? 0.85 : 1.0);
              g = lerp(174, 218, bandVal) * polarShade * (hexEdge ? 0.88 : 1.0);
              b = lerp(128, 174, bandVal) * polarShade;
            }
            bump = bandVal * 0.18;
            rough = 0.58;

            const satRamp = sampleColorRamp(bandVal, [
              [0.0, [55, 48, 163]],
              [0.4, [20, 184, 166]],
              [0.75, [234, 179, 8]],
              [1.0, [251, 146, 60]],
            ]);
            fr = inHexagon ? 244 : satRamp[0] * (polarFactor > 0.78 ? 0.75 : 1.0);
            fg = inHexagon ? 63 : satRamp[1] * (polarFactor > 0.78 ? 0.92 : 1.0);
            fb = inHexagon ? 94 : satRamp[2] * (polarFactor > 0.78 ? 1.15 : 1.0);
            break;
          }
          case 'uranus': {
            // Voyager 2 / JWST pale cyan-aquamarine methane atmosphere + seasonal polar hood
            const band = Math.sin((v + n1 * 0.035) * Math.PI * 10) * 0.5 + 0.5;
            const polarHood = smoothstep(45, 84, latDeg);
            r = lerp(lerp(136, 168, band), 204, polarHood * 0.55);
            g = lerp(lerp(212, 234, band), 240, polarHood * 0.55);
            b = lerp(lerp(222, 242, band), 246, polarHood * 0.55);
            bump = band * 0.12;
            rough = 0.44;

            const uraRamp = sampleColorRamp(band, [
              [0.0, [30, 64, 175]],
              [0.5, [6, 182, 212]],
              [1.0, [163, 230, 53]],
            ]);
            fr = uraRamp[0];
            fg = uraRamp[1];
            fb = uraRamp[2];
            break;
          }
          case 'neptune': {
            // Deep azure-cerulean Neptune + Great Dark Spot (~22S) + companion white methane cirrus
            const band = Math.sin((v + n1 * 0.09) * Math.PI * 12) * 0.5 + 0.5;
            const spotDist = Math.hypot(((lonDeg + 55) / 19), ((latDeg + 22) / 9));
            const isStorm = spotDist < 1.0;
            const companionCirrus =
              spotDist >= 0.85 && spotDist < 1.45 && latDeg > -22 && n2 > 0.42 ? 0.78 : 0;
            const highCirrus =
              Math.pow(Math.max(0, Math.sin(v * 26 + n2 * 5.0) * 0.5 + 0.5), 6.0) *
              smoothstep(0.52, 0.74, n1);
            const cirrus = Math.min(1, companionCirrus + highCirrus * 0.75);
            const storm = isStorm ? 0.64 : 1.0;

            r = lerp(lerp(36, 72, band) * storm, 222, cirrus);
            g = lerp(lerp(84, 146, band) * storm, 238, cirrus);
            b = lerp(lerp(186, 238, band) * storm, 255, cirrus);
            bump = band * 0.22 + cirrus * 0.15;
            rough = 0.42;

            if (isStorm) {
              fr = 244;
              fg = 63;
              fb = 94;
            } else {
              const nepRamp = sampleColorRamp(Math.min(1, band * 0.8 + cirrus * 0.3), [
                [0.0, [49, 46, 129]],
                [0.45, [14, 165, 233]],
                [0.8, [45, 212, 191]],
                [1.0, [250, 204, 21]],
              ]);
              fr = nepRamp[0];
              fg = nepRamp[1];
              fb = nepRamp[2];
            }
            break;
          }
          case 'lava': {
            const crack = Math.abs(n1 - 0.5) * 2;
            const molten = Math.pow(Math.max(0, 1 - crack * 3.4), 1.6);
            r = lerp(38, 255, molten);
            g = lerp(32, 126, molten * molten);
            b = lerp(36, 28, molten * molten * molten);
            bump = crack;
            rough = lerp(0.92, 0.35, molten);

            const plateTone = sampleColorRamp(crack, [
              [0.0, [244, 63, 94]],
              [0.35, [245, 158, 11]],
              [0.65, [6, 182, 212]],
              [1.0, [30, 58, 138]],
            ]);
            fr = lerp(plateTone[0], 255, molten);
            fg = lerp(plateTone[1], 240, molten);
            fb = lerp(plateTone[2], 245, molten);
            break;
          }
          case 'temperate': {
            const ice = polarFactor > 0.8 - n2 * 0.07;
            if (ice) {
              r = 228;
              g = 240;
              b = 248;
              bump = 0.55;
              rough = 0.55;

              fr = 103;
              fg = 232;
              fb = 249;
            } else if (n1 > 0.48) {
              const elev = (n1 - 0.48) / 0.52;
              r = lerp(42, 134, elev);
              g = lerp(128, 146, elev);
              b = lerp(88, 108, elev);
              bump = 0.55 + elev * 0.45;
              rough = 0.82;

              const ramp = sampleColorRamp(elev, [
                [0.0, [16, 185, 129]],
                [0.35, [163, 230, 53]],
                [0.68, [245, 158, 11]],
                [1.0, [244, 63, 94]],
              ]);
              const iso = contourShade(elev, 8, 0.82);
              fr = ramp[0] * iso;
              fg = ramp[1] * iso;
              fb = ramp[2] * iso;
            } else {
              const depth = n1 / 0.48;
              r = lerp(12, 34, depth);
              g = lerp(66, 138, depth);
              b = lerp(112, 172, depth);
              bump = 0.18;
              rough = 0.18;

              const bathy = sampleColorRamp(depth, [
                [0.0, [23, 21, 68]],
                [0.6, [37, 99, 235]],
                [1.0, [34, 211, 238]],
              ]);
              fr = bathy[0];
              fg = bathy[1];
              fb = bathy[2];
            }
            break;
          }
          case 'ice-world': {
            const fissure = Math.abs(n2 - 0.5) * 2;
            const ridge = Math.min(1, fissure * 2.2);
            r = lerp(118, 218, ridge * 0.6 + n1 * 0.4);
            g = lerp(156, 234, ridge * 0.6 + n1 * 0.4);
            b = lerp(206, 250, ridge * 0.5 + n1 * 0.5);
            bump = 1 - fissure * 0.5;
            rough = lerp(0.32, 0.68, n1);

            const lineae = Math.pow(Math.max(0, 1 - fissure * 3.0), 1.5);
            const iceRamp = sampleColorRamp(n1, [
              [0.0, [30, 58, 138]],
              [0.5, [14, 165, 233]],
              [1.0, [52, 211, 153]],
            ]);
            fr = lerp(iceRamp[0], 249, lineae * 0.9);
            fg = lerp(iceRamp[1], 115, lineae * 0.9);
            fb = lerp(iceRamp[2], 22, lineae * 0.9);
            break;
          }
          case 'cobalt-giant': {
            const turb = (n1 - 0.5) * 0.22 + (n2 - 0.5) * 0.1;
            const band = Math.sin((v + turb) * Math.PI * 14) * 0.5 + 0.5;
            r = lerp(24, 96, band);
            g = lerp(74, 168, band);
            b = lerp(178, 255, band);
            bump = band * 0.3;
            rough = 0.36;

            const cobRamp = sampleColorRamp(band, [
              [0.0, [49, 46, 129]],
              [0.4, [6, 182, 212]],
              [0.78, [163, 230, 53]],
              [1.0, [244, 63, 94]],
            ]);
            fr = cobRamp[0];
            fg = cobRamp[1];
            fb = cobRamp[2];
            break;
          }
          case 'super-earth': {
            const highland = n1 * 0.7 + n2 * 0.3;
            r = lerp(108, 198, highland);
            g = lerp(76, 146, highland);
            b = lerp(62, 114, highland);
            bump = highland;
            rough = 0.84;

            const seRamp = sampleColorRamp(highland, [
              [0.0, [30, 58, 138]],
              [0.28, [8, 145, 178]],
              [0.55, [101, 163, 13]],
              [0.78, [245, 158, 11]],
              [1.0, [225, 29, 72]],
            ]);
            const iso = contourShade(highland, 10, 0.82);
            fr = seRamp[0] * iso;
            fg = seRamp[1] * iso;
            fb = seRamp[2] * iso;
            break;
          }
        }

        const idx = pxIdx * 4;
        if (cImg && bImg && rImg) {
          cImg.data[idx] = clampByte(r);
          cImg.data[idx + 1] = clampByte(g);
          cImg.data[idx + 2] = clampByte(b);
          cImg.data[idx + 3] = 255;

          const bByte = clampByte(bump * 255);
          bImg.data[idx] = bByte;
          bImg.data[idx + 1] = bByte;
          bImg.data[idx + 2] = bByte;
          bImg.data[idx + 3] = 255;

          const rByte = clampByte(rough * 255);
          rImg.data[idx] = rByte;
          rImg.data[idx + 1] = rByte;
          rImg.data[idx + 2] = rByte;
          rImg.data[idx + 3] = 255;

          if (nImg) {
            nImg.data[idx] = clampByte(nightR);
            nImg.data[idx + 1] = clampByte(nightG);
            nImg.data[idx + 2] = clampByte(nightB);
            nImg.data[idx + 3] = 255;
          }
        }

        if (fImg) {
          fImg.data[idx] = clampByte(fr);
          fImg.data[idx + 1] = clampByte(fg);
          fImg.data[idx + 2] = clampByte(fb);
          fImg.data[idx + 3] = 255;
        }
      }
    }

    let map: THREE.CanvasTexture | undefined;
    let bumpMap: THREE.CanvasTexture | undefined;
    let roughnessMap: THREE.CanvasTexture | undefined;
    let nightLightsMap: THREE.CanvasTexture | undefined;
    let falseAlbedoMap: THREE.CanvasTexture | undefined;

    if (buildBase && colorCanvas && cCtx && cImg && bumpCanvas && bCtx && bImg && roughCanvas && rCtx && rImg) {
      cCtx.putImageData(cImg, 0, 0);
      bCtx.putImageData(bImg, 0, 0);
      rCtx.putImageData(rImg, 0, 0);

      map = new THREE.CanvasTexture(colorCanvas);
      map.colorSpace = THREE.SRGBColorSpace;
      map.wrapS = THREE.RepeatWrapping;
      map.wrapT = THREE.ClampToEdgeWrapping;
      map.anisotropy = this.maxAnisotropy;

      bumpMap = new THREE.CanvasTexture(bumpCanvas);
      bumpMap.wrapS = THREE.RepeatWrapping;
      bumpMap.wrapT = THREE.ClampToEdgeWrapping;
      bumpMap.anisotropy = this.maxAnisotropy;

      roughnessMap = new THREE.CanvasTexture(roughCanvas);
      roughnessMap.wrapS = THREE.RepeatWrapping;
      roughnessMap.wrapT = THREE.ClampToEdgeWrapping;
      roughnessMap.anisotropy = this.maxAnisotropy;

      if (nightCanvas && nCtx && nImg) {
        nCtx.putImageData(nImg, 0, 0);
        nightLightsMap = new THREE.CanvasTexture(nightCanvas);
        nightLightsMap.colorSpace = THREE.SRGBColorSpace;
        nightLightsMap.wrapS = THREE.RepeatWrapping;
        nightLightsMap.wrapT = THREE.ClampToEdgeWrapping;
        nightLightsMap.anisotropy = this.maxAnisotropy;
      }
    }

    if (buildFalse && falseCanvas && fCtx && fImg) {
      fCtx.putImageData(fImg, 0, 0);
      falseAlbedoMap = new THREE.CanvasTexture(falseCanvas);
      falseAlbedoMap.colorSpace = THREE.SRGBColorSpace;
      falseAlbedoMap.wrapS = THREE.RepeatWrapping;
      falseAlbedoMap.wrapT = THREE.ClampToEdgeWrapping;
      falseAlbedoMap.anisotropy = this.maxAnisotropy;
    }

    return {
      map,
      falseAlbedoMap,
      bumpMap,
      roughnessMap,
      nightLightsMap,
    };
  }

  public getMoonTexture(moonId: string, baseColorHex: string): THREE.CanvasTexture {
    const key = `${moonId}_${baseColorHex}`;
    const cached = this.moonCache.get(key);
    if (cached) return cached;

    const isPhone = isLowMemoryOrMobileDevice();
    const w = isPhone ? 256 : 512;
    const h = isPhone ? 128 : 256;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(w, h);

    const baseCol = new THREE.Color(baseColorHex);
    const seed = moonId.length * 13.7 + 4.1;
    const craters =
      moonId === 'moon' || moonId === 'callisto' || moonId === 'ganymede' || moonId === 'titania'
        ? buildCraterField(32, seed)
        : null;

    for (let y = 0; y < h; y++) {
      const lat = (0.5 - y / (h - 1)) * Math.PI;
      const latDeg = (lat * 180) / Math.PI;
      const cLat = Math.cos(lat);
      const sLat = Math.sin(lat);
      for (let x = 0; x < w; x++) {
        const lon = (x / w) * Math.PI * 2 - Math.PI;
        const lonDeg = (lon * 180) / Math.PI;
        const sx = Math.cos(lon) * cLat;
        const sy = sLat;
        const sz = Math.sin(lon) * cLat;

        const n1 = fbm(sx * 3.0 + 4.0, sz * 3.0 + sy * 2.5 + 4.0, seed, 4);
        const n2 = fbm(sx * 7.0 + 9.0, sz * 7.0 - sy * 4.0 + 9.0, seed + 5.2, 3);
        const cRes = craters ? evaluateCraters(sx, sy, sz, craters) : { bowl: 0, rim: 0, rays: 0 };

        let r = baseCol.r * 255;
        let g = baseCol.g * 255;
        let b = baseCol.b * 255;

        if (moonId === 'moon') {
          // Near-side Lunar Maria (Imbrium, Serenitatis, Tranquillitatis, Procellarum)
          const mare = Math.max(
            sphericalBlob(lonDeg, latDeg, -20, 32, 22, 16),
            sphericalBlob(lonDeg, latDeg, 18, 26, 14, 12),
            sphericalBlob(lonDeg, latDeg, 30, 8, 16, 12),
            sphericalBlob(lonDeg, latDeg, -45, 16, 20, 22),
            smoothstep(0.45, 0.25, n1) * 0.65
          );
          const shade = lerp(188, 92, Math.min(1, mare)) * (0.85 + n2 * 0.25) - cRes.bowl * 18 + cRes.rim * 28 + cRes.rays * 48;
          r = shade;
          g = shade * 0.99;
          b = shade * 0.96;
        } else if (moonId === 'io') {
          // Sulfur yellow/orange/white volcanic surface + dark calderas
          const caldera = smoothstep(0.76, 0.88, n2);
          r = lerp(lerp(220, 248, n1), 42, caldera);
          g = lerp(lerp(136, 224, n1), 32, caldera);
          b = lerp(lerp(42, 82, n1), 24, caldera);
        } else if (moonId === 'europa') {
          // Icy white shell with rusty-brown lineae ridges
          const lineae = Math.pow(Math.max(0, 1 - Math.abs(n2 - 0.5) * 9.5), 1.5);
          r = lerp(236, 152, lineae);
          g = lerp(232, 102, lineae);
          b = lerp(224, 78, lineae);
        } else if (moonId === 'enceladus') {
          // Bright snowy water-ice with pale cyan south-polar tiger stripes
          const stripes = latDeg < -55 ? Math.pow(Math.sin(lon * 4 + lat * 18) * 0.5 + 0.5, 4) * 0.45 : 0;
          r = lerp(240, 160, stripes);
          g = lerp(246, 218, stripes);
          b = lerp(252, 248, stripes);
        } else if (moonId === 'titan') {
          // Thick golden-orange tholin haze
          const band = Math.sin(lat * 4 + n1 * 2.0) * 0.5 + 0.5;
          r = lerp(208, 240, band);
          g = lerp(142, 178, band);
          b = lerp(58, 86, band);
        } else if (moonId === 'triton') {
          // Cantaloupe pink-taupe terrain + dark nitrogen plumes
          const cantaloupe = 0.78 + n2 * 0.28;
          r = 212 * cantaloupe;
          g = 192 * cantaloupe;
          b = 188 * cantaloupe;
        } else {
          const shade = (0.7 + n1 * 0.45) - cRes.bowl * 0.18 + cRes.rim * 0.25;
          r *= shade;
          g *= shade;
          b *= shade;
        }

        const idx = (y * w + x) * 4;
        img.data[idx] = clampByte(r);
        img.data[idx + 1] = clampByte(g);
        img.data[idx + 2] = clampByte(b);
        img.data[idx + 3] = 255;
      }
    }

    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.anisotropy = this.maxAnisotropy;
    this.moonCache.set(key, tex);
    return tex;
  }

  public getCloudTexture(tint = '#ffffff', seed = 3, planetType?: PlanetTextureType): THREE.CanvasTexture {
    const key = `${tint}_${seed}_${planetType ?? 'generic'}`;
    const cached = this.cloudCache.get(key);
    if (cached) return cached;

    const isEarth = planetType === 'earth';
    const isPhone = isLowMemoryOrMobileDevice();
    const w = isPhone ? 512 : isEarth ? 2048 : 1024;
    const h = isPhone ? 256 : isEarth ? 1024 : 512;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(w, h);

    const c = new THREE.Color(tint);
    const cr = Math.round(c.r * 255);
    const cg = Math.round(c.g * 255);
    const cb = Math.round(c.b * 255);

    const cosLon = new Float32Array(w);
    const sinLon = new Float32Array(w);
    for (let x = 0; x < w; x++) {
      const lon = (x / w) * Math.PI * 2 - Math.PI;
      cosLon[x] = Math.cos(lon);
      sinLon[x] = Math.sin(lon);
    }
    const cosLat = new Float32Array(h);
    const sinLat = new Float32Array(h);
    for (let y = 0; y < h; y++) {
      const lat = (0.5 - y / (h - 1)) * Math.PI;
      cosLat[y] = Math.cos(lat);
      sinLat[y] = Math.sin(lat);
    }

    for (let y = 0; y < h; y++) {
      const cLat = cosLat[y];
      const sLat = sinLat[y];
      const absLat = Math.abs(sLat);
      // Realistic Earth latitude cloud belts: ITCZ near equator, clear subtropics ~22-30deg, storm tracks ~45-62deg
      const itcz = Math.exp(-Math.pow((sLat - 0.06) / 0.14, 2)) * 0.16;
      const stormTrack = Math.exp(-Math.pow((absLat - 0.72) / 0.18, 2)) * 0.18;
      const subtropicalClear = Math.exp(-Math.pow((absLat - 0.4) / 0.13, 2)) * 0.14;

      for (let x = 0; x < w; x++) {
        const sx = cosLon[x] * cLat;
        const sy = sinLon[x] * cLat;
        const sz = sLat;
        const swirlShift = isEarth ? sLat * 0.45 : 0;
        const nx = (sx * Math.cos(swirlShift) - sy * Math.sin(swirlShift)) * 3.4 + 7;
        const ny = (sx * Math.sin(swirlShift) + sy * Math.cos(swirlShift)) * 3.4 + 7;
        const nz = sz * 3.4 + 7;

        const warp = fbm(nx + nz * 0.4, ny - nz * 0.4, seed * 11, 3);
        const swirl = fbm(nx + warp * 1.65, ny - warp * 1.25 + nz * 0.5, seed * 17, 5);

        let alpha: number;
        if (isEarth) {
          const density = swirl + itcz + stormTrack - subtropicalClear;
          alpha = smoothstep(0.51, 0.84, density);
        } else {
          alpha = Math.max(0, (swirl - 0.45) / 0.55);
        }

        const idx = (y * w + x) * 4;
        img.data[idx] = cr;
        img.data[idx + 1] = cg;
        img.data[idx + 2] = cb;
        img.data[idx + 3] = clampByte(Math.pow(alpha, 1.15) * (isEarth ? 215 : 224));
      }
    }

    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.anisotropy = this.maxAnisotropy;
    this.cloudCache.set(key, tex);
    return tex;
  }

  public getRingTexture(palette: RingSpec['palette']): THREE.CanvasTexture {
    const cached = this.ringCache.get(palette);
    if (cached) return cached;

    const w = 1024;
    const h = 32;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(w, h);

    for (let x = 0; x < w; x++) {
      const t = x / (w - 1);
      let r = 210;
      let g = 195;
      let b = 170;
      let alpha = 0;

      if (palette === 'saturn') {
        const edgeFade = Math.sin(Math.min(1, t / 0.96) * Math.PI);
        const fineRinglet = 0.62 + 0.38 * Math.sin(t * 210) * Math.cos(t * 53);
        const wave = 0.8 + 0.2 * Math.sin(t * 95);
        // C-Ring (inner translucent crepe ring)
        const cRing = t < 0.22 ? 0.28 : t < 0.24 ? 0.45 : 1.0;
        // Dense bright B-Ring (0.24 - 0.60)
        const bRingBoost = t >= 0.24 && t <= 0.6 ? 1.15 : 0.86;
        // Cassini Division (0.61 - 0.675)
        const cassini = t > 0.61 && t < 0.675 ? 0.05 : 1.0;
        // Encke Gap (0.858 - 0.874)
        const encke = t > 0.858 && t < 0.874 ? 0.1 : 1.0;
        // Narrow outer F-Ring strand (0.955 - 0.985)
        const fRing = t > 0.955 && t < 0.985 ? 0.42 : 0.0;

        alpha = Math.min(1, edgeFade * fineRinglet * wave * cRing * bRingBoost * cassini * encke) * (t >= 0.955 ? 0 : 1) + fRing;
        r = lerp(186, 242, fineRinglet);
        g = lerp(168, 218, fineRinglet);
        b = lerp(140, 184, fineRinglet);
      } else if (palette === 'uranus') {
        const band = Math.sin(t * 92) > 0.52 ? 0.78 : 0.08;
        alpha = Math.sin(t * Math.PI) * band * 0.68;
        r = 148;
        g = 212;
        b = 228;
      } else if (palette === 'jupiter') {
        // Inner dusty halo, sharper Main Ring (0.42..0.55), and broad faint Gossamer envelope
        const halo = t < 0.42 ? Math.sin((t / 0.42) * Math.PI) * 0.24 : 0;
        const mainRing = t >= 0.42 && t <= 0.55 ? 0.72 + 0.22 * Math.sin(t * 140) : 0;
        const gossamer =
          t > 0.55 ? Math.max(0, 1 - (t - 0.55) / 0.45) * (0.28 + 0.08 * Math.sin(t * 60)) : 0;
        alpha = Math.min(1, halo + mainRing + gossamer) * Math.sin(t * Math.PI);
        r = lerp(192, 228, mainRing > 0 ? 0.85 : 0.35);
        g = lerp(158, 192, mainRing > 0 ? 0.8 : 0.3);
        b = lerp(128, 156, mainRing > 0 ? 0.75 : 0.25);
      } else if (palette === 'neptune') {
        // Galle (0.14), Le Verrier (0.50), Lassell faint sheet (0.52..0.72), Arago (0.74), Adams (0.91)
        const galle = Math.exp(-Math.pow((t - 0.14) / 0.032, 2)) * 0.38;
        const leVerrier = Math.exp(-Math.pow((t - 0.50) / 0.022, 2)) * 0.72;
        const lassell = t >= 0.50 && t <= 0.74 ? 0.18 : 0;
        const arago = Math.exp(-Math.pow((t - 0.74) / 0.018, 2)) * 0.48;
        const adams = Math.exp(-Math.pow((t - 0.91) / 0.024, 2)) * 0.84;
        alpha = Math.min(1, galle + leVerrier + lassell + arago + adams) * Math.sin(t * Math.PI);
        r = lerp(136, 178, adams + leVerrier);
        g = lerp(172, 214, adams + leVerrier);
        b = lerp(222, 248, adams + leVerrier);
      } else {
        const band = 0.5 + 0.5 * Math.sin(t * 64);
        alpha = Math.sin(t * Math.PI) * band * 0.65;
        r = 164;
        g = 186;
        b = 220;
      }

      for (let y = 0; y < h; y++) {
        const idx = (y * w + x) * 4;
        img.data[idx] = clampByte(r);
        img.data[idx + 1] = clampByte(g);
        img.data[idx + 2] = clampByte(b);
        img.data[idx + 3] = clampByte(alpha * 255);
      }
    }

    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.maxAnisotropy;
    this.ringCache.set(palette, tex);
    return tex;
  }

  public getOrreryDialTexture(): THREE.CanvasTexture {
    if (this.dialTexture) return this.dialTexture;

    const size = isLowMemoryOrMobileDevice() ? 512 : 1024;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const cx = size / 2;
    const cy = size / 2;

    ctx.clearRect(0, 0, size, size);

    const radii = [0.22, 0.4, 0.58, 0.76, 0.92, 0.96];
    radii.forEach((rf, idx) => {
      ctx.beginPath();
      ctx.arc(cx, cy, cx * rf, 0, Math.PI * 2);
      ctx.strokeStyle =
        idx >= 4 ? 'rgba(56, 189, 248, 0.24)' : 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = idx >= 4 ? 2 : 1.25;
      ctx.stroke();
    });

    for (let deg = 0; deg < 360; deg += 2) {
      const rad = (deg * Math.PI) / 180;
      const isMajor = deg % 30 === 0;
      const isMid = deg % 10 === 0;
      const rOuter = cx * 0.96;
      const rInner = cx * (isMajor ? 0.9 : isMid ? 0.925 : 0.942);

      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(rad) * rInner, cy + Math.sin(rad) * rInner);
      ctx.lineTo(cx + Math.cos(rad) * rOuter, cy + Math.sin(rad) * rOuter);
      ctx.strokeStyle = isMajor
        ? 'rgba(56, 189, 248, 0.55)'
        : isMid
          ? 'rgba(148, 163, 184, 0.32)'
          : 'rgba(148, 163, 184, 0.16)';
      ctx.lineWidth = isMajor ? 2.2 : 1.1;
      ctx.stroke();

      if (isMajor) {
        const labelR = cx * 0.86;
        ctx.save();
        ctx.translate(cx + Math.cos(rad) * labelR, cy + Math.sin(rad) * labelR);
        ctx.rotate(rad + Math.PI / 2);
        ctx.fillStyle = 'rgba(186, 230, 253, 0.55)';
        ctx.font = '600 18px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${deg}°`, 0, 0);
        ctx.restore();
      }
    }

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
    ctx.lineWidth = 1.2;
    for (let a = 0; a < 4; a++) {
      const rad = (a * Math.PI) / 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(rad) * cx * 0.12, cy + Math.sin(rad) * cx * 0.12);
      ctx.lineTo(cx + Math.cos(rad) * cx * 0.89, cy + Math.sin(rad) * cx * 0.89);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.maxAnisotropy;
    this.dialTexture = tex;
    return tex;
  }

  public getHabitableZoneTexture(): THREE.CanvasTexture {
    if (this.hzTexture) return this.hzTexture;

    const w = 256;
    const h = 4;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0.0, 'rgba(16, 185, 129, 0.0)');
    grad.addColorStop(0.18, 'rgba(16, 185, 129, 0.22)');
    grad.addColorStop(0.5, 'rgba(6, 182, 212, 0.26)');
    grad.addColorStop(0.82, 'rgba(16, 185, 129, 0.22)');
    grad.addColorStop(1.0, 'rgba(16, 185, 129, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.maxAnisotropy;
    this.hzTexture = tex;
    return tex;
  }

  public getGlowTexture(): THREE.CanvasTexture {
    if (this.glowTexture) return this.glowTexture;

    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const cx = size / 2;
    const grad = ctx.createRadialGradient(cx, cx, 0, cx, cx, cx);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    grad.addColorStop(0.18, 'rgba(255, 238, 196, 0.72)');
    grad.addColorStop(0.45, 'rgba(255, 190, 110, 0.22)');
    grad.addColorStop(1.0, 'rgba(255, 160, 80, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.glowTexture = tex;
    return tex;
  }

  public dispose(): void {
    this.planetCache.forEach((s) => {
      s.map.dispose();
      s.bumpMap.dispose();
      s.roughnessMap.dispose();
      s.nightLightsMap?.dispose();
    });
    this.planetCache.clear();
    this.falseAlbedoCache.forEach((t) => t.dispose());
    this.falseAlbedoCache.clear();
    this.moonCache.forEach((t) => t.dispose());
    this.moonCache.clear();
    this.cloudCache.forEach((t) => t.dispose());
    this.cloudCache.clear();
    this.ringCache.forEach((t) => t.dispose());
    this.ringCache.clear();
    this.dialTexture?.dispose();
    this.hzTexture?.dispose();
    this.glowTexture?.dispose();
  }
}
