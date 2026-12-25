import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { StarSystemData } from '../../data/systems';
import {
  formatCoordinatesLabel,
  getSurfaceSiteSpec,
} from '../../surface/surfaceSites';
import {
  createInitialAstronautState,
  evaluateDescentProfile,
  stepAstronautLocomotion,
} from '../../surface/surfaceLocomotion';
import {
  SurfaceWalkCommandBridge,
  SurfaceWalkTelemetry,
} from '../../surface/surfaceTypes';
import { isSurfaceWalkMovementCode } from '../../surface/surfaceWalkKeys';
import { capTextureForDevice } from '../realSkySphere';

const VENUS_LANDER_POS = { x: 0, z: 2.2, exclusionRadiusM: 1.85 };
const SPAWN_POS = { x: 0, z: 8.8 };
/** Slower walking speed in Venus's dense ~92-bar CO₂ atmosphere. */
export const VENUS_WALK_SPEED_MS = 0.72;
/** Short, heavy hop push velocity under 8.87 m/s² gravity and thick atmospheric drag. */
export const VENUS_JUMP_PUSH_MS = 2.15;
const VENUS_LOOK_SENSITIVITY_RAD = 0.0032;
const VENUS_KEY_TURN_RATE_RAD_S = 1.4;
const VENUS_KEY_LOOK_RATE_RAD_S = 1.1;
export const VENUS_SLAB_VARIANT_COUNT = 3;

export type VenusDescentStageId = 'entry' | 'parachute' | 'aerobrake' | 'touchdown';

export interface VenusDescentStageInfo {
  id: VenusDescentStageId;
  label: string;
}

/**
 * Representative Venera 13 descent speed profile (1 March 1982):
 * ~11.2 km/s atmospheric entry, parachute through bright yellow-white clouds (~70–48 km),
 * chute released near 47 km for aerobrake freefall, ~7.5 m/s touchdown in dense 92-bar air.
 */
export const VENERA13_EDL_SPEED_TABLE: ReadonlyArray<{ altitudeM: number; speedMs: number }> = [
  { altitudeM: 120_000, speedMs: 11_200 },
  { altitudeM: 90_000, speedMs: 4_800 },
  { altitudeM: 70_000, speedMs: 65 },
  { altitudeM: 58_000, speedMs: 36 },
  { altitudeM: 47_000, speedMs: 28 },
  { altitudeM: 30_000, speedMs: 19 },
  { altitudeM: 15_000, speedMs: 12.5 },
  { altitudeM: 5_000, speedMs: 9.0 },
  { altitudeM: 0, speedMs: 7.5 },
];

/** Smoothly interpolates Venera 13 descent speed (m/s) for any altitude (m). */
export function evaluateVenera13EdlSpeedMs(altitudeM: number): number {
  const table = VENERA13_EDL_SPEED_TABLE;
  const alt = Math.max(0, altitudeM);
  if (alt >= table[0].altitudeM) return table[0].speedMs;
  if (alt <= table[table.length - 1].altitudeM) return table[table.length - 1].speedMs;
  for (let i = 0; i < table.length - 1; i++) {
    const hi = table[i];
    const lo = table[i + 1];
    if (alt <= hi.altitudeM && alt >= lo.altitudeM) {
      const span = hi.altitudeM - lo.altitudeM || 1;
      const t = (alt - lo.altitudeM) / span;
      return lo.speedMs + (hi.speedMs - lo.speedMs) * t;
    }
  }
  return table[table.length - 1].speedMs;
}

/** Maps altitude (m) to the real Venera 13 EDL sequence by height. */
export function evaluateVenusDescentStage(altitudeM: number): VenusDescentStageInfo {
  const alt = Math.max(0, altitudeM);
  if (alt <= 0) return { id: 'touchdown', label: 'Touchdown' };
  if (alt <= 47_000) return { id: 'aerobrake', label: 'Aerobrake free fall' };
  if (alt <= 70_000) return { id: 'parachute', label: 'Parachute · Cloud deck' };
  return { id: 'entry', label: 'Entry glow' };
}

/**
 * Venus-only piecewise time-to-altitude curve over 40 s:
 * - Entry glow (120 -> 70 km): 0..6 s
 * - Parachute · Cloud deck (70 -> 47 km): 6..16 s (~10 s)
 * - Aerobrake free fall (47 -> 2 km): 16..30 s (14 s)
 * - Slow final stretch (2 -> 0 km): 30..40 s (10 s)
 */
export function evaluateVenusDescentAltitudeM(elapsedSec: number, durationSec: number): number {
  const dur = Math.max(1, durationSec);
  const t = clamp(elapsedSec / dur, 0, 1);
  const tEntryEnd = 6 / 40;
  const tChuteEnd = 16 / 40;
  const tFinalStart = 30 / 40;
  if (t <= tEntryEnd) {
    const u = t / tEntryEnd;
    return 120_000 - (120_000 - 70_000) * (1 - Math.pow(1 - u, 1.35));
  }
  if (t <= tChuteEnd) {
    const u = (t - tEntryEnd) / (tChuteEnd - tEntryEnd);
    return 70_000 - (70_000 - 47_000) * u;
  }
  if (t <= tFinalStart) {
    const u = (t - tChuteEnd) / (tFinalStart - tChuteEnd);
    const span = (tFinalStart - tChuteEnd) * dur;
    const r0 = 2_300 / 47_000;
    const r1 = 1.65 / (dur * (1 - tFinalStart));
    const E = Math.log(47_000 / 2_000) / span - 0.5 * (r0 + r1);
    const intR =
      r0 * u +
      0.5 * (r1 - r0) * u * u +
      E * (u - Math.sin(2 * Math.PI * u) / (2 * Math.PI));
    return Math.exp(Math.log(47_000) - span * intR);
  }
  const u = (t - tFinalStart) / (1 - tFinalStart);
  return 2_000 * Math.pow(1 - u, 1.65);
}

/**
 * 21b2e camera height curve for the final stretch (30..37 s -> 25 m hold -> 1.7 m eye):
 * Convex log-height descent to 25 m at 37 s, holds at 25 m until 38.4 s so the touchdown
 * and dust cloud are clearly visible, then eases down to eye height by 40 s.
 */
export function evaluateVenusDescentCamY(
  elapsedSec: number,
  durationSec: number,
  groundYSpawn: number,
  eyeHeightM: number,
  holdCamY: number
): number {
  const dur = Math.max(1, durationSec);
  const tFinalStart = dur * (30 / 40);
  const tHoldStart = dur * (37 / 40);
  const tTouchVisual = dur * (38.4 / 40);
  const eyeY = groundYSpawn + eyeHeightM;
  if (elapsedSec <= tFinalStart) {
    return eyeY + Math.min(evaluateVenusDescentAltitudeM(elapsedSec, dur), 4200);
  }
  if (elapsedSec <= tHoldStart) {
    const startY = eyeY + evaluateVenusDescentAltitudeM(tFinalStart, dur);
    const u = clamp((elapsedSec - tFinalStart) / (tHoldStart - tFinalStart || 1), 0, 1);
    return holdCamY * Math.pow(startY / holdCamY, Math.pow(1 - u, 1.2));
  }
  if (elapsedSec <= tTouchVisual) return holdCamY;
  return mixVal(holdCamY, eyeY, smoothstep(tTouchVisual, dur, elapsedSec));
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0 || 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
}

function createSeededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Gentle undulating basaltic slab plain at Phoebe Regio, flat around the Venera 13 lander. */
export function venusGroundHeightAt(x: number, z: number): number {
  const padMask = smoothstep(8, 36, Math.hypot(x, z - 4.5));
  const undul =
    Math.sin(x * 0.017 + z * 0.012) * 0.8 +
    Math.cos(x * 0.006 - z * 0.019 + 0.7) * 1.9 +
    Math.sin(x * 0.044 + z * 0.038) * 0.22;
  const r = Math.hypot(x, z);
  const farSwell = r > 900 ? smoothstep(900, 3200, r) * (28 + Math.sin(x * 0.002 + z * 0.0024) * 18) : 0;
  return undul * padMask + farSwell;
}

/** Builds smooth, indexed flat basalt slab plates inspired by Venera 13 panoramas. */
export function buildVenusSlabGeometry(variantIndex: number): THREE.BufferGeometry {
  const v = ((variantIndex % VENUS_SLAB_VARIANT_COUNT) + VENUS_SLAB_VARIANT_COUNT) % VENUS_SLAB_VARIANT_COUNT;
  const raw = new THREE.IcosahedronGeometry(0.5, 2);
  raw.deleteAttribute('normal');
  raw.deleteAttribute('uv');
  const geo = mergeVertices(raw, 1e-4);
  raw.dispose();

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const phase = v * 2.09 + 0.5;
  const aspectX = [1.35, 1.55, 1.15][v];
  const aspectY = [0.24, 0.19, 0.29][v];
  const aspectZ = [1.08, 0.92, 1.32][v];
  const topCol = new THREE.Color(0x5c4f41);
  const sideCol = new THREE.Color(0x3b3229);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const len = Math.hypot(x, y, z) || 1;
    const ux = x / len;
    const uy = y / len;
    const uz = z / len;
    const ridge = Math.sin(ux * 3.1 + phase) * Math.cos(uz * 2.7 - phase) * 0.12;
    const edge = 1 + ridge + Math.cos(ux * 5.2 + uz * 4.4) * 0.05;
    let py = y * aspectY * edge;
    // Flat slab top and base
    if (py > 0.08 * aspectY) py = 0.08 * aspectY + (py - 0.08 * aspectY) * 0.25;
    if (py < -0.08 * aspectY) py = -0.08 * aspectY + (py + 0.08 * aspectY) * 0.25;
    pos.setXYZ(i, x * aspectX * edge, py, z * aspectZ * edge);

    tmp.copy(sideCol).lerp(topCol, smoothstep(0.1, 0.85, (uy + 1) * 0.5));
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  return geo;
}

interface Disposable {
  dispose: () => void;
}

function makeCanvas(w: number, h: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export interface VenusSlabCell {
  x: number;
  y: number;
  tone: number;
  weight: number;
  isSoil: boolean;
}

/** Fast deterministic tiling 2-layer Voronoi cell generator (mixed sizes, angular cracks, soil patches). */
export function generateVenusSlabGrid(gridN: number, seed: number, soilChance: number): VenusSlabCell[] {
  const rand = createSeededRandom(seed);
  const cells: VenusSlabCell[] = new Array(gridN * gridN);
  for (let gy = 0; gy < gridN; gy++) {
    for (let gx = 0; gx < gridN; gx++) {
      const idx = gy * gridN + gx;
      // Wide mix of weights creates small chips beside large flat slabs
      const r = rand();
      const weight = 0.62 + r * r * 1.15;
      cells[idx] = {
        x: gx + 0.1 + rand() * 0.8,
        y: gy + 0.1 + rand() * 0.8,
        tone: (rand() - 0.5) * 32,
        weight,
        isSoil: rand() < soilChance,
      };
    }
  }
  return cells;
}

function sampleSlabLayer(
  u: number,
  v: number,
  gridN: number,
  cells: VenusSlabCell[],
  angleCos: number,
  angleSin: number
): { edge: number; tone: number; isSoil: boolean } {
  const sx = u * gridN;
  const sy = v * gridN;
  const ix = Math.floor(sx);
  const iy = Math.floor(sy);
  let d1 = 99;
  let d2 = 99;
  let tone = 0;
  let isSoil = false;

  for (let oy = -1; oy <= 1; oy++) {
    const cy = ((iy + oy) % gridN + gridN) % gridN;
    for (let ox = -1; ox <= 1; ox++) {
      const cx = ((ix + ox) % gridN + gridN) % gridN;
      const cell = cells[cy * gridN + cx];
      const rx = cell.x + (ix + ox - cx) - sx;
      const ry = cell.y + (iy + oy - cy) - sy;
      // Blend Euclidean with rotated Chebyshev/Manhattan for crisp straight angular cracks
      const ax = Math.abs(rx * angleCos - ry * angleSin);
      const ay = Math.abs(rx * angleSin + ry * angleCos);
      const angDist = Math.max(ax, ay) * 0.72 + (ax + ay) * 0.28;
      const euclDist = Math.hypot(rx, ry);
      const dist = (euclDist * 0.45 + angDist * 0.55) / cell.weight;
      if (dist < d1) {
        d2 = d1;
        d1 = dist;
        tone = cell.tone;
        isSoil = cell.isSoil;
      } else if (dist < d2) {
        d2 = dist;
      }
    }
  }
  return { edge: d2 - d1, tone, isSoil };
}

/** Computes one procedural ground pixel (slabs with thin dark seams and small edge soil pockets). */
export function evaluateVenusGroundPixel(
  u: number,
  v: number,
  macroN: number,
  macroCells: VenusSlabCell[],
  microN: number,
  microCells: VenusSlabCell[],
  grain: number
): { base: number; dv: number; isDarkSoil: boolean } {
  const m1 = sampleSlabLayer(u, v, macroN, macroCells, 0.94, 0.34);
  // Non-aligned rotated second layer breaks slabs into mixed-size angular plates
  const u2 = ((u * 1.0 + v * 0.28) % 1 + 1) % 1;
  const v2 = ((v * 1.0 - u * 0.17) % 1 + 1) % 1;
  const m2 = sampleSlabLayer(u2, v2, microN, microCells, 0.78, -0.62);

  const crack1 = smoothstep(0.004, 0.018, m1.edge);
  const crack2 = smoothstep(0.004, 0.018, m2.edge);
  const rimStep = smoothstep(0.015, 0.042, m1.edge) * (1 - smoothstep(0.042, 0.085, m1.edge));
  // Soil only fills thin seams and small pockets along slab edges (no big dark blobs)
  const pocket = m1.isSoil ? 1 - smoothstep(0.012, 0.068, m1.edge) : 0;
  const slabCover = crack1 * (1 - pocket * 0.55);
  const fineCrack = mixVal(0.8, 1.0, crack2);
  const soilVal = 66 + grain * 0.6;
  const slabVal = 82 + m1.tone * 0.65 + m2.tone * 0.28 + rimStep * 11 + grain;
  const shade = mixVal(soilVal, slabVal, slabCover) * fineCrack;
  const base = clamp(shade | 0, 44, 138);
  const dv = clamp((128 + (slabCover * fineCrack - 0.85) * 32 + rimStep * 10 + grain * 0.8) | 0, 96, 164);
  return { base, dv, isDarkSoil: base < 64 };
}

/** Procedural Venera 13 ground: thin flat layered rock slabs of mixed sizes with thin dark soil seams. */
function createVenusGroundTextures(maxAnisotropy: number): {
  colorMap: THREE.Texture;
  detailMap: THREE.Texture;
} {
  const size = 256;
  const canvas = makeCanvas(size, size);
  const dCanvas = makeCanvas(size, size);
  if (!canvas || !dCanvas) {
    const empty = new THREE.DataTexture(new Uint8Array([72, 62, 50, 255]), 1, 1);
    empty.needsUpdate = true;
    const emptyD = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
    emptyD.needsUpdate = true;
    return { colorMap: empty, detailMap: emptyD };
  }

  const macroN = 7;
  const microN = 12;
  const macroCells = generateVenusSlabGrid(macroN, 19820301, 0.06);
  const microCells = generateVenusSlabGrid(microN, 30307513, 0.05);
  const rand = createSeededRandom(491982);

  const ctx = canvas.getContext('2d');
  const dCtx = dCanvas.getContext('2d');
  if (ctx && dCtx) {
    const img = ctx.createImageData(size, size);
    const dImg = dCtx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const grain = (rand() - 0.5) * 14;
        const { base, dv } = evaluateVenusGroundPixel(u, v, macroN, macroCells, microN, microCells, grain);
        const idx = (y * size + x) * 4;
        img.data[idx] = clamp(base + 14, 42, 152);
        img.data[idx + 1] = clamp(base + 5, 36, 140);
        img.data[idx + 2] = clamp(base - 6, 28, 122);
        img.data[idx + 3] = 255;

        dImg.data[idx] = dv;
        dImg.data[idx + 1] = dv;
        dImg.data[idx + 2] = dv;
        dImg.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    dCtx.putImageData(dImg, 0, 0);
  }

  const colorMap = new THREE.CanvasTexture(canvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;
  // ~10 m per tile -> slabs ~0.2 m–1.5 m and fine angular chips, broken up further in world space
  colorMap.repeat.set(920, 920);
  colorMap.anisotropy = Math.min(8, maxAnisotropy || 1);

  const detailMap = new THREE.CanvasTexture(dCanvas);
  detailMap.wrapS = THREE.RepeatWrapping;
  detailMap.wrapT = THREE.RepeatWrapping;
  detailMap.anisotropy = Math.min(8, maxAnisotropy || 1);
  return { colorMap, detailMap };
}

function mixVal(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Simple procedural Venera 13 lander (landing ring, pressure hull, aerobrake disc, camera ports). */
function buildVenera13Lander(disposables: Disposable[]): THREE.Group {
  const root = new THREE.Group();
  root.name = 'venera13_lander_procedural';

  const metalMat = new THREE.MeshStandardMaterial({
    color: 0xa99272,
    roughness: 0.56,
    metalness: 0.45,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x3b3127,
    roughness: 0.62,
    metalness: 0.55,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xb98a42,
    roughness: 0.4,
    metalness: 0.68,
  });
  const lensMat = new THREE.MeshStandardMaterial({
    color: 0x161412,
    roughness: 0.16,
    metalness: 0.85,
  });
  disposables.push(metalMat, darkMetalMat, goldMat, lensMat);

  // Round serrated/toothed landing shock ring
  const ringGeo = new THREE.TorusGeometry(0.95, 0.085, 10, 28);
  ringGeo.rotateX(Math.PI / 2);
  const strutGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.55, 6);
  const bodyGeo = new THREE.CylinderGeometry(0.58, 0.62, 1.08, 22);
  const beltGeo = new THREE.TorusGeometry(0.61, 0.04, 8, 24);
  beltGeo.rotateX(Math.PI / 2);
  const aerobrakeGeo = new THREE.CylinderGeometry(1.12, 1.15, 0.055, 32);
  const aeroRimGeo = new THREE.TorusGeometry(1.13, 0.035, 8, 32);
  aeroRimGeo.rotateX(Math.PI / 2);
  const antennaGeo = new THREE.CylinderGeometry(0.28, 0.34, 0.52, 16);
  const portGeo = new THREE.CylinderGeometry(0.075, 0.085, 0.16, 12);
  portGeo.rotateX(Math.PI / 2);
  disposables.push(ringGeo, strutGeo, bodyGeo, beltGeo, aerobrakeGeo, aeroRimGeo, antennaGeo, portGeo);

  const landingRing = new THREE.Mesh(ringGeo, darkMetalMat);
  landingRing.position.y = 0.085;
  root.add(landingRing);

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const leg = new THREE.Mesh(strutGeo, darkMetalMat);
    leg.position.set(Math.cos(a) * 0.72, 0.29, Math.sin(a) * 0.72);
    leg.rotation.z = Math.cos(a) * 0.52;
    leg.rotation.x = -Math.sin(a) * 0.52;
    root.add(leg);
  }

  // Cylindrical titanium pressure hull
  const hull = new THREE.Mesh(bodyGeo, metalMat);
  hull.position.y = 0.88;
  root.add(hull);

  for (const by of [0.62, 0.92, 1.24]) {
    const belt = new THREE.Mesh(beltGeo, goldMat);
    belt.position.y = by;
    root.add(belt);
  }

  // Wide disc-shaped aerobrake on top
  const aerobrake = new THREE.Mesh(aerobrakeGeo, metalMat);
  aerobrake.position.y = 1.48;
  root.add(aerobrake);
  const aeroRim = new THREE.Mesh(aeroRimGeo, darkMetalMat);
  aeroRim.position.y = 1.48;
  root.add(aeroRim);

  // Top helical antenna housing
  const antenna = new THREE.Mesh(antennaGeo, goldMat);
  antenna.position.y = 1.76;
  root.add(antenna);

  // Panoramic camera ports
  for (const side of [-1, 1]) {
    const port = new THREE.Mesh(portGeo, lensMat);
    port.position.set(0, 1.12, side * 0.62);
    port.rotation.x = side * 0.35;
    root.add(port);
  }

  // Simple soil-drilling boom resting toward the flat ground
  const armGeo = new THREE.BoxGeometry(0.055, 0.055, 0.95);
  disposables.push(armGeo);
  const arm = new THREE.Mesh(armGeo, darkMetalMat);
  arm.position.set(0.68, 0.34, 0.52);
  arm.rotation.x = 0.52;
  arm.rotation.y = 0.38;
  root.add(arm);

  return root;
}

export interface VenusSurfaceExperienceOptions {
  system: StarSystemData;
  simDays: number;
  camera: THREE.PerspectiveCamera;
  domElement: HTMLElement;
  maxAnisotropy: number;
  isSoftwareGl: boolean;
  environmentTexture: THREE.Texture | null;
  onTelemetry: (snapshot: SurfaceWalkTelemetry) => void;
  onCompleteExit: () => void;
}

export interface VenusSurfaceExperienceHandle {
  scene: THREE.Scene;
  commands: SurfaceWalkCommandBridge;
  updateFrame: (params: {
    dtSec: number;
    simDays: number;
    system: StarSystemData;
    isXrPresenting: boolean;
    xrSession: XRSession | null;
    xrRig: THREE.Group;
    xrCamera: THREE.Camera | null;
  }) => void;
  raycastXrAction: (ray: THREE.Ray) => 'back-to-orbit' | 'bounce' | null;
  getCameraSnapshotForDebug?: () => {
    x: number;
    y: number;
    z: number;
    yawRad: number;
    pitchRad: number;
    phase: string;
  };
  dispose: () => void;
}

/**
 * Isolated, lazy-loaded Venus Venera 13 landing & surface walk scene.
 * Dim orange overcast sky with NO visible Sun disc and NO stars, dense orange haze,
 * cracked dark-grey basaltic plates, procedural Venera 13 lander, and 40 s EDL descent.
 */
export function createVenusSurfaceExperience(
  options: VenusSurfaceExperienceOptions
): VenusSurfaceExperienceHandle {
  const site = getSurfaceSiteSpec('venus');
  const disposables: Disposable[] = [];
  const scene = new THREE.Scene();
  scene.name = 'venus_venera13_surface_scene';

  const horizonColor = new THREE.Color(site.skyHorizonHex ?? 0xc97622);
  const surfaceFogColor = horizonColor.clone();
  const cloudDeckFogColor = new THREE.Color(0xf2e09d);
  const baseFogDensity = site.fogDensity ?? 0.00115;
  const fog = new THREE.FogExp2(surfaceFogColor.getHex(), 0);
  scene.fog = fog;
  scene.background = new THREE.Color(0x040302);

  // Overcast orange sky dome (NO Sun disc, NO stars — thick sulfuric-acid cloud cover)
  const skyUniforms = {
    uZenithColor: { value: new THREE.Color(site.skyZenithHex ?? 0x7c4311) },
    uHorizonColor: { value: horizonColor.clone() },
    uCloudDeckColor: { value: cloudDeckFogColor.clone() },
    uAtmosAlpha: { value: 0.0 },
    uCloudDeckMix: { value: 0.0 },
  };
  const skyGeo = new THREE.SphereGeometry(5500, 36, 22);
  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uZenithColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uCloudDeckColor;
      uniform float uAtmosAlpha;
      uniform float uCloudDeckMix;
      varying vec3 vDir;
      void main() {
        float elev = clamp(normalize(vDir).y, 0.0, 1.0);
        vec3 surfaceSky = mix(uHorizonColor, uZenithColor, pow(elev, 0.65));
        vec3 overcastSky = mix(surfaceSky, uCloudDeckColor, clamp(uCloudDeckMix, 0.0, 1.0));
        vec3 spaceCol = vec3(0.015, 0.012, 0.01);
        gl_FragColor = vec4(mix(spaceCol, overcastSky, clamp(uAtmosAlpha, 0.0, 1.0)), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  disposables.push(skyGeo, skyMat);
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.name = 'venus_overcast_sky_dome';
  skyDome.frustumCulled = false;
  scene.add(skyDome);

  // Soft even diffuse overcast light from all directions (no shadows, no harsh dark bands)
  const ambientFill = new THREE.AmbientLight(0xd99247, 0.42);
  scene.add(ambientFill);
  const hemiLight = new THREE.HemisphereLight(0xe69c48, 0x8f6237, 1.25);
  scene.add(hemiLight);
  const topFill = new THREE.DirectionalLight(0xf2ae5a, 0.32);
  topFill.position.set(0, 60, 0);
  topFill.castShadow = false;
  scene.add(topFill);

  // Orbital proxy Venus globe textured with existing public/nasa/maps/venus.jpg
  let venusOrbitalTex: THREE.Texture;
  if (typeof document !== 'undefined') {
    venusOrbitalTex = new THREE.TextureLoader().load(site.globalMapUrl, (loaded) => {
      capTextureForDevice(loaded);
    });
  } else {
    venusOrbitalTex = new THREE.DataTexture(new Uint8Array([212, 168, 102, 255]), 1, 1);
    venusOrbitalTex.needsUpdate = true;
  }
  venusOrbitalTex.colorSpace = THREE.SRGBColorSpace;
  venusOrbitalTex.generateMipmaps = true;
  venusOrbitalTex.anisotropy = Math.min(8, options.maxAnisotropy || 1);
  disposables.push(venusOrbitalTex);

  const ORBITAL_PROXY_RADIUS_M = 3200;
  const orbitalGeo = new THREE.SphereGeometry(ORBITAL_PROXY_RADIUS_M, 48, 36);
  const orbitalMat = new THREE.MeshStandardMaterial({
    map: venusOrbitalTex,
    emissive: new THREE.Color(0x5c421c),
    emissiveMap: venusOrbitalTex,
    emissiveIntensity: 0.4,
    roughness: 0.94,
    metalness: 0.0,
    transparent: true,
    opacity: 1,
  });
  disposables.push(orbitalGeo, orbitalMat);
  const orbitalGlobe = new THREE.Mesh(orbitalGeo, orbitalMat);
  orbitalGlobe.name = 'venus_orbital_globe';
  const phi = ((site.lonDeg + 180) / 360) * Math.PI * 2;
  const theta = (1 - (site.latDeg + 90) / 180) * Math.PI;
  const siteNormal = new THREE.Vector3(
    -Math.cos(phi) * Math.sin(theta),
    Math.cos(theta),
    Math.sin(phi) * Math.sin(theta)
  ).normalize();
  orbitalGlobe.quaternion.setFromUnitVectors(siteNormal, new THREE.Vector3(0, 1, 0));
  orbitalGlobe.position.set(0, -ORBITAL_PROXY_RADIUS_M - 180, 0);
  scene.add(orbitalGlobe);

  // Local cracked basalt plate ground
  const { colorMap: groundColorMap, detailMap: groundDetailMap } =
    createVenusGroundTextures(options.maxAnisotropy);
  disposables.push(groundColorMap, groundDetailMap);

  const segs = options.isSoftwareGl ? 64 : 112;
  const terrainGeo = new THREE.PlaneGeometry(site.patchSizeM, site.patchSizeM, segs, segs);
  terrainGeo.rotateX(-Math.PI / 2);
  const tPos = terrainGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < tPos.count; i++) {
    tPos.setY(i, venusGroundHeightAt(tPos.getX(i), tPos.getZ(i)));
  }
  terrainGeo.computeVertexNormals();

  const terrainShaderUniforms = {
    uDetailMap: { value: groundDetailMap },
    uEdgeFeatherActive: { value: 1.0 },
  };
  const terrainMat = new THREE.MeshStandardMaterial({
    map: groundColorMap,
    bumpMap: groundDetailMap,
    bumpScale: 0.04,
    roughness: 0.96,
    metalness: 0.02,
    transparent: true,
    opacity: 0,
  });
  terrainMat.userData.detailMap = groundDetailMap;
  terrainMat.onBeforeCompile = (shader) => {
    shader.uniforms.uDetailMap = terrainShaderUniforms.uDetailMap;
    shader.uniforms.uEdgeFeatherActive = terrainShaderUniforms.uEdgeFeatherActive;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vVenusWorldPos;`)
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>\nvVenusWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nuniform sampler2D uDetailMap;\nuniform float uEdgeFeatherActive;\nvarying vec3 vVenusWorldPos;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 wp = vVenusWorldPos.xz;
        // Two rotated non-aligned world-space octaves break up slab tiling repeat
        vec2 r1 = vec2(wp.x * 0.80 - wp.y * 0.60, wp.x * 0.60 + wp.y * 0.80) * 0.072;
        vec2 r2 = vec2(wp.x * 0.93 + wp.y * 0.36, -wp.x * 0.36 + wp.y * 0.93) * 0.019;
        float mMacro = texture2D(uDetailMap, r1).r - 0.5;
        float mBroad = texture2D(uDetailMap, r2).r - 0.5;
        float dist = length(cameraPosition - vVenusWorldPos);
        float dFade = 1.0 - smoothstep(14.0, 120.0, dist);
        float dMicro = dFade > 0.005 ? (texture2D(uDetailMap, wp * 0.24 + r1 * 0.2).r - 0.5) * dFade : 0.0;
        diffuseColor.rgb *= clamp(1.0 + mMacro * 0.12 + mBroad * 0.08 + dMicro * 0.14, 0.88, 1.12);`
      )
      .replace(
        '#include <dithering_fragment>',
        `if (uEdgeFeatherActive > 0.01) {
          float r = length(vVenusWorldPos.xz);
          gl_FragColor.a *= mix(1.0, 1.0 - smoothstep(2200.0, 4200.0, r), uEdgeFeatherActive);
        }
        #include <dithering_fragment>`
      );
  };
  disposables.push(terrainGeo, terrainMat);
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  scene.add(terrainMesh);

  // Flat cracked dark-grey rock plates scattered around Venera 13
  const slabGeos: THREE.BufferGeometry[] = [];
  const slabMinYs: number[] = [];
  for (let v = 0; v < VENUS_SLAB_VARIANT_COUNT; v++) {
    const sg = buildVenusSlabGeometry(v);
    slabGeos.push(sg);
    slabMinYs.push(sg.boundingBox!.min.y);
    disposables.push(sg);
  }
  const slabMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.04,
  });
  disposables.push(slabMat);

  const slabCount = options.isSoftwareGl ? 90 : 180;
  const vMats: THREE.Matrix4[][] = Array.from({ length: VENUS_SLAB_VARIANT_COUNT }, () => []);
  const vCols: THREE.Color[][] = Array.from({ length: VENUS_SLAB_VARIANT_COUNT }, () => []);
  const dummy = new THREE.Object3D();
  const sRand = createSeededRandom(3030751982);
  const tints = [0xc9b498, 0xb8a287, 0xd8c3a5, 0xa89279];
  let placed = 0;
  let attempts = 0;
  while (placed < slabCount && attempts < slabCount * 12) {
    attempts++;
    const dist = 2.6 + Math.pow(sRand(), 1.75) * 95;
    const ang = sRand() * Math.PI * 2;
    const rx = Math.cos(ang) * dist;
    const rz = Math.sin(ang) * dist;
    if (
      Math.hypot(rx - VENUS_LANDER_POS.x, rz - VENUS_LANDER_POS.z) < 2.3 ||
      Math.hypot(rx - SPAWN_POS.x, rz - SPAWN_POS.z) < 1.8
    ) {
      continue;
    }
    const vIdx = placed % VENUS_SLAB_VARIANT_COUNT;
    const size = 0.25 + Math.pow(sRand(), 1.8) * 1.35;
    const gy = venusGroundHeightAt(rx, rz);
    dummy.position.set(rx, gy - slabMinYs[vIdx] * size - size * 0.06, rz);
    dummy.rotation.set((sRand() - 0.5) * 0.14, sRand() * Math.PI * 2, (sRand() - 0.5) * 0.14);
    dummy.scale.set(size * (0.9 + sRand() * 0.35), size, size * (0.9 + sRand() * 0.35));
    dummy.updateMatrix();
    vMats[vIdx].push(dummy.matrix.clone());
    vCols[vIdx].push(new THREE.Color(tints[Math.floor(sRand() * tints.length)]));
    placed++;
  }
  for (let v = 0; v < VENUS_SLAB_VARIANT_COUNT; v++) {
    const mats = vMats[v];
    if (mats.length === 0) continue;
    const mesh = new THREE.InstancedMesh(slabGeos[v], slabMat, mats.length);
    mesh.name = `venus_slabs_variant_${v}`;
    for (let i = 0; i < mats.length; i++) {
      mesh.setMatrixAt(i, mats[i]);
      mesh.setColorAt(i, vCols[v][i]);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    scene.add(mesh);
  }

  // Venera 13 lander placed a few metres ahead of spawn (hidden until touchdown so only one lander is ever visible)
  const landerGroundY = venusGroundHeightAt(VENUS_LANDER_POS.x, VENUS_LANDER_POS.z);
  const lander = buildVenera13Lander(disposables);
  lander.position.set(VENUS_LANDER_POS.x, landerGroundY, VENUS_LANDER_POS.z);
  lander.rotation.y = 0.4;
  lander.visible = false;
  scene.add(lander);

  // Faint soft contact darkening strictly under the lander's landing ring (radius ~0.95 m)
  let aoMesh: THREE.Mesh | null = null;
  const aoCanvas = makeCanvas(64, 64);
  if (aoCanvas) {
    const aoCtx = aoCanvas.getContext('2d');
    if (aoCtx) {
      const grad = aoCtx.createRadialGradient(32, 32, 4, 32, 32, 30);
      grad.addColorStop(0, 'rgba(18, 12, 6, 0.22)');
      grad.addColorStop(0.55, 'rgba(18, 12, 6, 0.08)');
      grad.addColorStop(1, 'rgba(18, 12, 6, 0.0)');
      aoCtx.fillStyle = grad;
      aoCtx.fillRect(0, 0, 64, 64);
    }
    const aoTex = new THREE.CanvasTexture(aoCanvas);
    const aoGeo = new THREE.PlaneGeometry(2.05, 2.05);
    aoGeo.rotateX(-Math.PI / 2);
    const aoMat = new THREE.MeshBasicMaterial({
      map: aoTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.9,
    });
    disposables.push(aoTex, aoGeo, aoMat);
    aoMesh = new THREE.Mesh(aoGeo, aoMat);
    aoMesh.position.set(VENUS_LANDER_POS.x, landerGroundY + 0.02, VENUS_LANDER_POS.z);
    aoMesh.visible = false;
    scene.add(aoMesh);
  }

  // Low soft touchdown soil dust cloud (18 camera-facing puffs, 1 draw call, no extra textures, ~3 s)
  const DUST_PUFF_COUNT = 18;
  const dustRand = createSeededRandom(19820302);
  const dustPosArr = new Float32Array(DUST_PUFF_COUNT * 3);
  const dustSizeArr = new Float32Array(DUST_PUFF_COUNT);
  const dustSeeds: Array<{ cos: number; sin: number; maxR: number; maxH: number; baseSize: number }> = [];
  for (let i = 0; i < DUST_PUFF_COUNT; i++) {
    const ang = (i / DUST_PUFF_COUNT) * Math.PI * 2 + (dustRand() - 0.5) * 0.28;
    dustSeeds.push({
      cos: Math.cos(ang),
      sin: Math.sin(ang),
      maxR: 3.35 + dustRand() * 0.85,
      maxH: 1.05 + dustRand() * 0.9,
      baseSize: 1.9 + dustRand() * 1.4,
    });
    dustSizeArr[i] = dustSeeds[i].baseSize;
  }
  const dustGeo = new THREE.BufferGeometry();
  const dustPosAttr = new THREE.BufferAttribute(dustPosArr, 3);
  dustGeo.setAttribute('position', dustPosAttr);
  dustGeo.setAttribute('aSize', new THREE.BufferAttribute(dustSizeArr, 1));
  const dustMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uOpacity: { value: 0 },
      uScale: { value: 460 },
    },
    vertexShader: `
      attribute float aSize;
      uniform float uScale;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = clamp(uScale * aSize / max(1.0, -mv.z), 8.0, 220.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      void main() {
        vec2 c = gl_PointCoord * 2.0 - 1.0;
        float r = length(c);
        if (r > 1.0) discard;
        float soft = smoothstep(1.0, 0.12, r);
        // Warm brown-grey Venusian soil dust lit by diffuse orange overcast air
        vec3 col = mix(vec3(0.46, 0.34, 0.22), vec3(0.66, 0.48, 0.30), soft);
        gl_FragColor = vec4(col, soft * soft * uOpacity);
      }
    `,
  });
  disposables.push(dustGeo, dustMat);
  const dustMesh = new THREE.Points(dustGeo, dustMat);
  dustMesh.name = 'venus_touchdown_dust';
  dustMesh.position.set(VENUS_LANDER_POS.x, landerGroundY, VENUS_LANDER_POS.z);
  dustMesh.frustumCulled = false;
  dustMesh.visible = false;
  scene.add(dustMesh);

  // Entry plasma glow (high up)
  const entryGlowGeo = new THREE.PlaneGeometry(5.6, 3.6);
  const entryGlowMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { uIntensity: { value: 0 }, uTime: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `
      uniform float uIntensity; uniform float uTime; varying vec2 vUv;
      void main(){
        vec2 c = vUv*2.0-1.0; float r = length(c);
        float ring = smoothstep(0.4,0.95,r)*(1.0-smoothstep(0.94,1.18,r));
        vec3 col = mix(vec3(1.0,0.55,0.12), vec3(1.0,0.88,0.5), smoothstep(0.55,0.92,r));
        gl_FragColor = vec4(col*(0.85+0.15*sin(uTime*18.0+c.x*6.0)), ring*uIntensity);
      }
    `,
  });
  disposables.push(entryGlowGeo, entryGlowMat);
  const entryGlowMesh = new THREE.Mesh(entryGlowGeo, entryGlowMat);
  entryGlowMesh.visible = false;
  scene.add(entryGlowMesh);

  // Parachute (yellow-white cloud deck stage, ~70 km down to ~47 km)
  const parachuteGroup = new THREE.Group();
  parachuteGroup.name = 'venus_parachute_group';
  const chuteGeo = new THREE.SphereGeometry(8.5, 28, 12, 0, Math.PI * 2, 0, Math.PI * 0.48);
  const chuteMat = new THREE.MeshStandardMaterial({
    color: 0xe6d3a3,
    roughness: 0.85,
    side: THREE.DoubleSide,
  });
  const linePts: THREE.Vector3[] = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    linePts.push(new THREE.Vector3(Math.cos(a) * 8.3, 0.2, Math.sin(a) * 8.3));
    linePts.push(new THREE.Vector3(Math.cos(a) * 0.4, -14.5, Math.sin(a) * 0.4));
  }
  const chuteLineGeo = new THREE.BufferGeometry().setFromPoints(linePts);
  const chuteLineMat = new THREE.LineBasicMaterial({ color: 0xede2c2, transparent: true, opacity: 0.65 });
  disposables.push(chuteGeo, chuteMat, chuteLineGeo, chuteLineMat);
  parachuteGroup.add(new THREE.Mesh(chuteGeo, chuteMat));
  parachuteGroup.add(new THREE.LineSegments(chuteLineGeo, chuteLineMat));
  parachuteGroup.visible = false;
  scene.add(parachuteGroup);

  // Venera 13 descent lander: hangs directly at the chute line ends (~70-47 km),
  // then falls alone with its aerobrake disc on top during aerobrake free fall (47 km-0 m).
  const descentLander = buildVenera13Lander(disposables);
  descentLander.name = 'venus_descent_lander';
  descentLander.scale.setScalar(1.35);
  descentLander.visible = false;
  scene.add(descentLander);
  const _lineAnchor = new THREE.Vector3();
  const _chuteReleasePos = new THREE.Vector3();
  const CHUTE_RELEASE_DRIFT_SEC = 1.5;
  const CHUTE_RELEASE_HUD_SEC = 2.0;

  const astronaut = createInitialAstronautState(SPAWN_POS.x, SPAWN_POS.z, 0.0, 0.02);
  let phase: 'descending' | 'surface' | 'ascending' = 'descending';
  let descentElapsedSec = 0;
  let ascentElapsedSec = 0;
  const ascentDurationSec = 4.2;
  let lastAltitudeM = site.orbitAltitudeM;
  let lastVerticalSpeedMs = 0;
  let lastDescentProgress = 0;
  let visualTouchdownDone = false;
  let chuteReleased = false;
  let chuteReleaseElapsedSec = -1;
  let dustElapsedSec = -1;
  const DUST_DURATION_SEC = 3.0;

  const pressedCodes = new Set<string>();
  let pendingBounce = false;
  let touchMoveX = 0;
  let touchMoveY = 0;
  let activePointerId: number | null = null;
  let lastPointerX = 0;
  let lastPointerY = 0;

  const isTyping = (ev: Event): boolean => {
    const t = ev.target as HTMLElement | null;
    if (!t) return false;
    return t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable;
  };
  const onKeyDown = (ev: KeyboardEvent) => {
    if (isTyping(ev)) return;
    if (isSurfaceWalkMovementCode(ev.code)) {
      ev.preventDefault();
      pressedCodes.add(ev.code);
      if (ev.code === 'Space' && !ev.repeat) pendingBounce = true;
    }
  };
  const onKeyUp = (ev: KeyboardEvent) => { pressedCodes.delete(ev.code); };
  const onBlur = () => { pressedCodes.clear(); touchMoveX = 0; touchMoveY = 0; activePointerId = null; };
  const onPointerDown = (ev: PointerEvent) => {
    if (ev.button !== 0 || phase !== 'surface') return;
    activePointerId = ev.pointerId;
    lastPointerX = ev.clientX;
    lastPointerY = ev.clientY;
  };
  const onPointerMove = (ev: PointerEvent) => {
    if (activePointerId !== ev.pointerId || phase !== 'surface') return;
    const dx = ev.clientX - lastPointerX;
    const dy = ev.clientY - lastPointerY;
    lastPointerX = ev.clientX;
    lastPointerY = ev.clientY;
    astronaut.yawRad -= dx * VENUS_LOOK_SENSITIVITY_RAD;
    astronaut.pitchRad = clamp(astronaut.pitchRad - dy * VENUS_LOOK_SENSITIVITY_RAD, -1.28, 1.28);
  };
  const onPointerUp = (ev: PointerEvent) => { if (activePointerId === ev.pointerId) activePointerId = null; };

  const prevTabIndex = options.domElement.getAttribute?.('tabindex') ?? null;
  options.domElement.setAttribute?.('tabindex', '0');
  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('blur', onBlur);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
  }
  options.domElement.addEventListener('pointerdown', onPointerDown);

  const coordinatesLabel = formatCoordinatesLabel(site.latDeg, site.lonDeg);
  const emitTelemetry = () => {
    const showReleaseStage =
      phase === 'descending' && chuteReleaseElapsedSec >= 0 && chuteReleaseElapsedSec < CHUTE_RELEASE_HUD_SEC;
    const stageInfo = showReleaseStage
      ? { id: 'aerobrake' as const, label: 'Parachute released · 47 km' }
      : evaluateVenusDescentStage(phase === 'surface' ? 0 : lastAltitudeM);
    const landerDist = Math.max(0, Math.hypot(astronaut.x - VENUS_LANDER_POS.x, astronaut.z - VENUS_LANDER_POS.z) - 1.15);
    options.onTelemetry({
      siteId: 'venus',
      siteLabel: `${site.siteName} · ${site.bodyName}`,
      coordinatesLabel,
      landingDateLabel: site.landingDateLabel,
      attributionLine: site.attributionLine,
      phase,
      altitudeM: phase === 'surface' ? 0 : lastAltitudeM,
      verticalSpeedMs: phase === 'surface' ? 0 : lastVerticalSpeedMs,
      descentProgress: lastDescentProgress,
      distanceWalkedM: astronaut.distanceWalkedM,
      landerDistanceM: landerDist,
      sunElevationDeg: 0,
      sunAzimuthDeg: 0,
      earthLitFraction: 0,
      moonLitFraction: 0,
      isAirborne: !astronaut.grounded,
      starsVisible: false,
      apollo11LightActive: false,
      isLunarNight: false,
      descentStageLabel: phase === 'descending' ? stageInfo.label : undefined,
      hardwareLabel: site.hardwareLabel ?? 'Lander',
      surfaceNotice: site.surfaceNotice,
      mapAttributionLine: site.globalMapAttributionLine,
      hideEarthPhase: true,
      hasLightOverride: false,
      hasStarsToggle: false,
      hideSunElevation: true,
      descentTitle: site.descentTitle,
      ascentTitle: site.ascentTitle,
    });
  };

  let telAccum = 0;
  let edlClock = 0;
  emitTelemetry();

  const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
  const _camFwd = new THREE.Vector3();
  const commands: SurfaceWalkCommandBridge = {
    skipToSurface: () => {
      if (phase === 'descending') {
        descentElapsedSec = site.descentDurationSec;
        lastDescentProgress = 1;
        lastAltitudeM = 0;
        lastVerticalSpeedMs = 0;
        phase = 'surface';
        entryGlowMesh.visible = false;
        parachuteGroup.visible = false;
        descentLander.visible = false;
        lander.visible = true;
        if (aoMesh) aoMesh.visible = true;
        dustMesh.visible = false;
        visualTouchdownDone = true;
        chuteReleased = true;
        chuteReleaseElapsedSec = -1;
        dustElapsedSec = -1;
        emitTelemetry();
      }
    },
    triggerBounce: () => { if (phase === 'surface') pendingBounce = true; },
    toggleStars: () => false,
    toggleApollo11Light: () => false,
    requestBackToOrbit: () => {
      if (phase === 'descending' || phase === 'ascending') {
        options.onCompleteExit();
        return;
      }
      phase = 'ascending';
      ascentElapsedSec = 0;
      descentLander.visible = false;
      parachuteGroup.visible = false;
      chuteReleaseElapsedSec = -1;
      lander.visible = true;
      if (aoMesh) aoMesh.visible = true;
      emitTelemetry();
    },
    setTouchMoveVector: (x, y) => { touchMoveX = clamp(x, -1, 1); touchMoveY = clamp(y, -1, 1); },
    addLookDelta: (dx, dy) => {
      if (phase !== 'surface') return;
      astronaut.yawRad -= dx * VENUS_LOOK_SENSITIVITY_RAD;
      astronaut.pitchRad = clamp(astronaut.pitchRad - dy * VENUS_LOOK_SENSITIVITY_RAD, -1.28, 1.28);
    },
  };

  const xrBackGeo = new THREE.PlaneGeometry(0.46, 0.14);
  const xrBackMat = new THREE.MeshBasicMaterial({ color: 0x3b2414, transparent: true, opacity: 0.85 });
  disposables.push(xrBackGeo, xrBackMat);
  const xrBackHit = new THREE.Mesh(xrBackGeo, xrBackMat);
  xrBackHit.visible = false;
  scene.add(xrBackHit);
  const _xrRaycaster = new THREE.Raycaster();

  const updateFrame: VenusSurfaceExperienceHandle['updateFrame'] = ({ dtSec, isXrPresenting, xrRig }) => {
    const dt = clamp(dtSec, 0, 0.05);
    edlClock += dt;
    let altM = 0;
    let atmosBlend = 1;
    let cloudDeckMix = 0;

    if (phase === 'descending') {
      descentElapsedSec = Math.min(site.descentDurationSec, descentElapsedSec + dt);
      const sample = evaluateDescentProfile(descentElapsedSec, site.descentDurationSec, site.orbitAltitudeM);
      altM = evaluateVenusDescentAltitudeM(descentElapsedSec, site.descentDurationSec);
      lastAltitudeM = altM;
      lastVerticalSpeedMs = evaluateVenera13EdlSpeedMs(altM);
      lastDescentProgress = sample.progress;

      const stage = evaluateVenusDescentStage(altM);
      atmosBlend = smoothstep(82_000, 45_000, altM);
      // Bright yellow-white cloud deck spans roughly 70 km down to 47 km; fades out cleanly below
      cloudDeckMix =
        smoothstep(74_000, 64_000, altM) * smoothstep(46_500, 52_000, altM);

      const terrainAlpha = smoothstep(site.blendAltitudeM * 1.1, site.blendAltitudeM * 0.2, altM);
      terrainMat.opacity = terrainAlpha;
      terrainMat.transparent = terrainAlpha < 0.99;
      terrainMat.depthWrite = terrainAlpha > 0.35;
      terrainShaderUniforms.uEdgeFeatherActive.value = 1 - smoothstep(0.65, 0.99, terrainAlpha);
      orbitalMat.opacity = 1 - terrainAlpha;
      orbitalGlobe.visible = terrainAlpha < 0.985;
      orbitalGlobe.position.set(0, -ORBITAL_PROXY_RADIUS_M - Math.max(12, Math.min(altM * 0.04, 1600)), 0);

      const camBaseX = SPAWN_POS.x + Math.sin(sample.progress * 1.2) * Math.min(sample.downrangeOffsetM * 0.015, 110);
      const camBaseZ = SPAWN_POS.z + Math.min(sample.downrangeOffsetM * 0.08, 600);
      const groundYSpawn = venusGroundHeightAt(SPAWN_POS.x, SPAWN_POS.z);
      const tHoldStart = site.descentDurationSec * (37 / 40);
      const tTouchVisual = site.descentDurationSec * (38.4 / 40);
      const toHold = smoothstep(site.descentDurationSec * (30 / 40), tHoldStart, descentElapsedSec);
      const toEye = smoothstep(tTouchVisual, site.descentDurationSec, descentElapsedSec);

      const holdCamX = VENUS_LANDER_POS.x;
      const holdCamY = landerGroundY + 25;
      const holdCamZ = SPAWN_POS.z + 24;
      const camX = mixVal(mixVal(camBaseX, holdCamX, toHold), SPAWN_POS.x, toEye);
      const camY = evaluateVenusDescentCamY(
        descentElapsedSec,
        site.descentDurationSec,
        groundYSpawn,
        site.eyeHeightM,
        holdCamY
      );
      const camZ = mixVal(mixVal(camBaseZ, holdCamZ, toHold), SPAWN_POS.z, toEye);
      const camPitch = mixVal(mixVal(-sample.pitchDownRad, -0.68, toHold), 0.02, toEye);

      options.camera.near = altM > 150 && toHold < 0.7 ? 1.5 : 0.15;
      options.camera.far = altM > 1800 ? 24000 : 12000;
      options.camera.updateProjectionMatrix();

      if (isXrPresenting) {
        xrRig.position.set(camX, camY - site.eyeHeightM, camZ);
      } else {
        options.camera.position.set(camX, camY, camZ);
        _euler.set(camPitch, 0, 0, 'YXZ');
        options.camera.quaternion.setFromEuler(_euler);
      }

      const showEntry = stage.id === 'entry';
      entryGlowMesh.visible = showEntry;
      if (showEntry) {
        entryGlowMat.uniforms.uIntensity.value = 0.72 * Math.sin(smoothstep(0, 0.3, sample.progress) * Math.PI);
        entryGlowMat.uniforms.uTime.value = edlClock;
        _camFwd.set(0, 0, -2.1).applyQuaternion(options.camera.quaternion);
        entryGlowMesh.position.copy(options.camera.position).add(_camFwd);
        entryGlowMesh.quaternion.copy(options.camera.quaternion);
      }

      const showChute = stage.id === 'parachute';
      const showFreefallLander = stage.id === 'aerobrake' && !visualTouchdownDone;
      if (showChute) {
        chuteReleased = false;
        chuteReleaseElapsedSec = -1;
      } else if (showFreefallLander) {
        if (!chuteReleased) {
          chuteReleased = true;
          chuteReleaseElapsedSec = 0;
          telAccum = 1;
        } else if (chuteReleaseElapsedSec >= 0) {
          chuteReleaseElapsedSec += dt;
        }
      }
      const showChuteRelease =
        showFreefallLander && chuteReleaseElapsedSec >= 0 && chuteReleaseElapsedSec < CHUTE_RELEASE_DRIFT_SEC;
      if (showFreefallLander && descentElapsedSec >= tTouchVisual) {
        visualTouchdownDone = true;
        dustElapsedSec = 0;
      }

      if (visualTouchdownDone) {
        parachuteGroup.visible = false;
        descentLander.visible = false;
        lander.visible = true;
        if (aoMesh) aoMesh.visible = true;
      } else {
        lander.visible = false;
        if (aoMesh) aoMesh.visible = false;
        parachuteGroup.visible = showChute || showChuteRelease;
        descentLander.visible = showChute || showFreefallLander;
        if (showChute) {
          chuteMat.transparent = false;
          chuteMat.depthWrite = true;
          chuteMat.opacity = 1;
          chuteLineMat.opacity = 0.65;
          descentLander.scale.setScalar(1.35);
          parachuteGroup.position.set(camX + Math.sin(edlClock * 1.3) * 1.6, camY - 11.0, camZ - 36);
          parachuteGroup.rotation.set(0.2, edlClock * 0.06, Math.sin(edlClock * 1.6) * 0.07);
          parachuteGroup.updateMatrixWorld(true);
          // Align lander top aerobrake/antenna right at the chute line convergence (0, -14.5, 0)
          _lineAnchor.set(0, -14.5 - 1.55 * descentLander.scale.y, 0);
          parachuteGroup.localToWorld(_lineAnchor);
          descentLander.position.copy(_lineAnchor);
          descentLander.quaternion.copy(parachuteGroup.quaternion);
        } else if (showFreefallLander) {
          const releaseU = showChuteRelease
            ? clamp(chuteReleaseElapsedSec / CHUTE_RELEASE_DRIFT_SEC, 0, 1)
            : 1;
          if (showChuteRelease) {
            const fade = 1 - releaseU;
            chuteMat.transparent = true;
            chuteMat.depthWrite = fade > 0.4;
            chuteMat.opacity = fade * fade;
            chuteLineMat.opacity = 0.65 * fade;
            parachuteGroup.position.set(
              camX + Math.sin(edlClock * 1.3) * 1.6 + releaseU * 10,
              camY - 11.0 + releaseU * 42,
              camZ - 36 - releaseU * 36
            );
            parachuteGroup.rotation.set(
              0.2 + releaseU * 0.5,
              edlClock * 0.06 + releaseU * 0.35,
              Math.sin(edlClock * 1.6) * 0.07 + releaseU * 0.35
            );
          }
          const approachFrac = smoothstep(site.descentDurationSec * (30 / 40), tHoldStart, descentElapsedSec);
          const dropFrac = smoothstep(tHoldStart, tTouchVisual, descentElapsedSec);
          _lineAnchor.set(Math.sin(edlClock * 0.9) * 0.75, -1.6, -12.5);
          _lineAnchor.applyQuaternion(options.camera.quaternion);
          descentLander.position.copy(options.camera.position).add(_lineAnchor);
          if (showChuteRelease) {
            _chuteReleasePos.set(
              camX + Math.sin(edlClock * 1.3) * 1.6,
              camY - 11.0 - (14.5 + 1.55 * 1.35),
              camZ - 36
            );
            descentLander.position.lerpVectors(_chuteReleasePos, descentLander.position, releaseU);
          }
          const dropStartY = landerGroundY + 18 * (1 - dropFrac);
          _camFwd.set(VENUS_LANDER_POS.x, dropStartY, VENUS_LANDER_POS.z);
          descentLander.position.lerp(_camFwd, approachFrac);
          const s = mixVal(1.35, 1.0, approachFrac);
          descentLander.scale.setScalar(s);
          descentLander.rotation.set(
            mixVal(Math.sin(edlClock * 1.1) * 0.06, 0, approachFrac),
            mixVal(edlClock * 0.14, lander.rotation.y, approachFrac),
            mixVal(Math.cos(edlClock * 0.9) * 0.06, 0, approachFrac)
          );
        }
      }

      if (sample.progress >= 1) {
        phase = 'surface';
        entryGlowMesh.visible = false;
        parachuteGroup.visible = false;
        descentLander.visible = false;
        chuteReleaseElapsedSec = -1;
        lander.visible = true;
        if (aoMesh) aoMesh.visible = true;
        visualTouchdownDone = true;
        emitTelemetry();
      }
    } else if (phase === 'ascending') {
      entryGlowMesh.visible = false;
      parachuteGroup.visible = false;
      descentLander.visible = false;
      lander.visible = true;
      if (aoMesh) aoMesh.visible = true;
      ascentElapsedSec += dt;
      const t = clamp(ascentElapsedSec / ascentDurationSec, 0, 1);
      altM = site.orbitAltitudeM * Math.pow(t, 2.4);
      lastAltitudeM = altM;
      lastVerticalSpeedMs = evaluateVenera13EdlSpeedMs(altM);
      atmosBlend = 1 - smoothstep(40_000, 82_000, altM);
      cloudDeckMix = smoothstep(42_000, 50_000, altM) * (1 - smoothstep(62_000, 74_000, altM));
      const terrainAlpha = 1 - smoothstep(800, 4800, altM);
      terrainMat.opacity = terrainAlpha;
      terrainMat.transparent = terrainAlpha < 0.99;
      terrainShaderUniforms.uEdgeFeatherActive.value = 1 - smoothstep(0.65, 0.99, terrainAlpha);
      orbitalMat.opacity = 1 - terrainAlpha;
      orbitalGlobe.visible = terrainAlpha < 0.985;
      orbitalGlobe.position.set(0, -ORBITAL_PROXY_RADIUS_M - Math.max(12, Math.min(altM * 0.04, 1600)), 0);
      const camY = venusGroundHeightAt(astronaut.x, astronaut.z) + site.eyeHeightM + Math.min(altM, 4200);
      if (!isXrPresenting) {
        options.camera.position.set(astronaut.x, camY, astronaut.z);
        _euler.set(-0.2 - t * 0.5, astronaut.yawRad, 0, 'YXZ');
        options.camera.quaternion.setFromEuler(_euler);
      } else {
        xrRig.position.set(astronaut.x, camY - site.eyeHeightM, astronaut.z);
      }
      if (t >= 1) {
        options.onCompleteExit();
        return;
      }
    } else {
      altM = 0;
      atmosBlend = 1;
      cloudDeckMix = 0;
      orbitalGlobe.visible = false;
      terrainMat.opacity = 1;
      terrainMat.transparent = false;
      terrainMat.depthWrite = true;
      terrainShaderUniforms.uEdgeFeatherActive.value = 0;
      entryGlowMesh.visible = false;
      parachuteGroup.visible = false;
      descentLander.visible = false;
      lander.visible = true;
      if (aoMesh) aoMesh.visible = true;

      const turnInput =
        (pressedCodes.has('KeyQ') || pressedCodes.has('ArrowLeft') ? 1 : 0) -
        (pressedCodes.has('KeyE') || pressedCodes.has('ArrowRight') ? 1 : 0);
      if (turnInput !== 0) astronaut.yawRad += turnInput * VENUS_KEY_TURN_RATE_RAD_S * dt;
      const lookInput = (pressedCodes.has('KeyR') ? 1 : 0) - (pressedCodes.has('KeyF') ? 1 : 0);
      if (lookInput !== 0) {
        astronaut.pitchRad = clamp(astronaut.pitchRad + lookInput * VENUS_KEY_LOOK_RATE_RAD_S * dt, -1.28, 1.28);
      }
      const keyFwd =
        (pressedCodes.has('KeyW') || pressedCodes.has('ArrowUp') ? 1 : 0) -
        (pressedCodes.has('KeyS') || pressedCodes.has('ArrowDown') ? 1 : 0);
      const keyRight = (pressedCodes.has('KeyD') ? 1 : 0) - (pressedCodes.has('KeyA') ? 1 : 0);

      // Extra vertical drag from crushing 92-bar CO₂ atmosphere makes hops short & heavy
      if (!astronaut.grounded) {
        astronaut.vy *= Math.exp(-1.6 * dt);
      }
      stepAstronautLocomotion(astronaut, {
        dtSec: dt,
        gravityMs2: site.gravityMs2,
        walkSpeedMs: VENUS_WALK_SPEED_MS,
        jumpPushVelocityMs: VENUS_JUMP_PUSH_MS,
        moveForward: clamp(keyFwd + touchMoveY, -1, 1),
        moveRight: clamp(keyRight + touchMoveX, -1, 1),
        jumpRequested: pendingBounce,
        walkableRadiusM: site.walkableRadiusM,
        lmCenter: VENUS_LANDER_POS,
      });
      pendingBounce = false;

      const groundY = venusGroundHeightAt(astronaut.x, astronaut.z);
      const eyeY = groundY + site.eyeHeightM + astronaut.airborneOffsetM;
      options.camera.near = 0.15;
      options.camera.far = 6500;
      options.camera.updateProjectionMatrix();

      if (isXrPresenting) {
        xrRig.position.set(astronaut.x, groundY + astronaut.airborneOffsetM, astronaut.z);
        xrBackHit.visible = true;
        xrBackHit.position.set(astronaut.x, eyeY + 0.35, astronaut.z - 2.2);
      } else {
        xrBackHit.visible = false;
        options.camera.position.set(astronaut.x, eyeY, astronaut.z);
        _euler.set(astronaut.pitchRad, astronaut.yawRad, 0, 'YXZ');
        options.camera.quaternion.setFromEuler(_euler);
      }
    }

    skyDome.position.copy(options.camera.position);
    skyUniforms.uAtmosAlpha.value = atmosBlend;
    skyUniforms.uCloudDeckMix.value = cloudDeckMix;
    fog.color.copy(surfaceFogColor).lerp(cloudDeckFogColor, cloudDeckMix);
    fog.density = baseFogDensity * atmosBlend * (1 + cloudDeckMix * 1.4);
    hemiLight.intensity = 0.25 + 1.0 * atmosBlend + cloudDeckMix * 0.55;

    if (dustElapsedSec >= 0) {
      dustElapsedSec += dt;
      if (dustElapsedSec >= DUST_DURATION_SEC) {
        dustMesh.visible = false;
        dustElapsedSec = -1;
      } else {
        const u = dustElapsedSec / DUST_DURATION_SEC;
        const spread = 1 - Math.pow(1 - u, 2.2);
        const rise = Math.sin(Math.pow(u, 0.72) * Math.PI);
        for (let i = 0; i < DUST_PUFF_COUNT; i++) {
          const s = dustSeeds[i];
          const r = 0.75 + (s.maxR - 0.75) * spread;
          dustPosArr[i * 3] = s.cos * r;
          dustPosArr[i * 3 + 1] = 0.22 + s.maxH * rise;
          dustPosArr[i * 3 + 2] = s.sin * r;
        }
        dustPosAttr.needsUpdate = true;
        dustMat.uniforms.uOpacity.value = 0.62 * smoothstep(0, 0.09, u) * Math.pow(1 - u, 1.35);
        dustMesh.visible = true;
      }
    }

    telAccum += dt;
    if (telAccum >= 0.12) {
      telAccum = 0;
      emitTelemetry();
    }
  };

  const raycastXrAction: VenusSurfaceExperienceHandle['raycastXrAction'] = (ray) => {
    if (!xrBackHit.visible) return null;
    xrBackHit.updateMatrixWorld(true);
    _xrRaycaster.ray.copy(ray);
    return _xrRaycaster.intersectObject(xrBackHit, false).length > 0 ? 'back-to-orbit' : null;
  };

  const dispose = () => {
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    }
    options.domElement.removeEventListener('pointerdown', onPointerDown);
    if (prevTabIndex === null) options.domElement.removeAttribute?.('tabindex');
    else options.domElement.setAttribute?.('tabindex', prevTabIndex);
    scene.clear();
    for (const d of disposables) d.dispose();
  };

  return {
    scene,
    commands,
    updateFrame,
    raycastXrAction,
    getCameraSnapshotForDebug: () => ({
      x: astronaut.x,
      y: venusGroundHeightAt(astronaut.x, astronaut.z) + site.eyeHeightM + astronaut.airborneOffsetM,
      z: astronaut.z,
      yawRad: astronaut.yawRad,
      pitchRad: astronaut.pitchRad,
      phase,
    }),
    dispose,
  };
}
