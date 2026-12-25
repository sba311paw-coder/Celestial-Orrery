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
  LUNAR_BOUNCE_PUSH_MS,
  LUNAR_WALK_SPEED_MS,
  stepAstronautLocomotion,
} from '../../surface/surfaceLocomotion';
import {
  SurfaceWalkCommandBridge,
  SurfaceWalkTelemetry,
} from '../../surface/surfaceTypes';
import { isSurfaceWalkMovementCode } from '../../surface/surfaceWalkKeys';
import { capTextureForDevice } from '../realSkySphere';
import { isPhoneViewport } from '../../data/phoneLayout';

const DEG_TO_RAD = Math.PI / 180;
const EARTH_SUN_ANGULAR_DIAMETER_DEG = 0.533;
const MARS_ROVER_POS = { x: -3.2, z: 2.0, exclusionRadiusM: 2.3 };
const MARS_HELI_POS = { x: 3.1, z: 4.0, exclusionRadiusM: 0.9 };
const SPAWN_POS = { x: 0, z: 9.5 };
const MARS_ROCK_BASE_SINK_FRAC = 0.22;
export const MARS_ROCK_VARIANT_COUNT = 3;

/**
 * Samples realistic Jezero Crater rock diameter (meters) from u in [0, 1]:
 * - ~62% small pebbles (0.05 – 0.20 m)
 * - ~28% mid-sized stones (0.20 – 0.60 m)
 * - ~10% boulders (0.60 – 1.05 m)
 */
export function sampleMarsRockDiameterM(u: number): number {
  const t = clamp(u, 0, 1);
  if (t < 0.62) {
    return 0.05 + (t / 0.62) * 0.15;
  }
  if (t < 0.9) {
    return 0.2 + ((t - 0.62) / 0.28) * 0.4;
  }
  return 0.6 + ((t - 0.9) / 0.1) * 0.45;
}

/**
 * Builds one of 3 smooth, indexed Jezero sedimentary/rounded rock geometries.
 * Strips flat normals/UVs before BufferGeometryUtils.mergeVertices so shared corners
 * move together under smooth positional noise (no cracked shards or flat facets).
 */
export function buildMarsRockGeometry(variantIndex: number): THREE.BufferGeometry {
  const v = ((variantIndex % MARS_ROCK_VARIANT_COUNT) + MARS_ROCK_VARIANT_COUNT) % MARS_ROCK_VARIANT_COUNT;
  const raw = new THREE.IcosahedronGeometry(0.5, 2);
  raw.deleteAttribute('normal');
  raw.deleteAttribute('uv');
  const geo = mergeVertices(raw, 1e-4);
  raw.dispose();

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const phaseA = v * 2.13 + 0.35;
  const phaseB = v * 3.07 + 1.15;
  const aspectX = [1.14, 1.32, 0.96][v];
  const aspectY = [0.64, 0.50, 0.78][v];
  const aspectZ = [0.96, 1.08, 1.18][v];

  // Dusty butterscotch top / warm tan mid / darker rust-brown underside (paired with bright warm tints)
  const topDust = new THREE.Color(0xf2d9b8);
  const midRock = new THREE.Color(0xd6ac82);
  const baseDark = new THREE.Color(0x7d573e);
  const cTmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const len = Math.hypot(x, y, z) || 1;
    const ux = x / len;
    const uy = y / len;
    const uz = z / len;

    // Smooth continuous positional noise + gentle sedimentary layering bands
    const n1 = Math.sin(ux * 2.6 + phaseA) * Math.cos(uy * 2.3 - phaseB) * Math.sin(uz * 2.5 + 0.6);
    const n2 = Math.cos(ux * 4.9 - uz * 3.8 + phaseB) * Math.sin(uy * 4.2 + phaseA);
    const strata = Math.sin(uy * 9.5 + phaseA * 0.7) * 0.032;
    const disp = 1.0 + n1 * 0.16 + n2 * 0.07 + strata;

    let px = x * disp * aspectX;
    let py = y * disp * aspectY;
    let pz = z * disp * aspectZ;

    // Gently flatten the underside so each stone rests naturally in sand
    const basePlane = -0.15 * aspectY;
    if (py < basePlane) {
      py = basePlane + (py - basePlane) * 0.38;
    }

    pos.setXYZ(i, px, py, pz);

    // Lighter dusty ochre-grey top, darker shadowed bottom
    const hT = clamp((uy + 1) * 0.5, 0, 1);
    cTmp.copy(baseDark).lerp(midRock, smoothstep(0.05, 0.52, hT));
    cTmp.lerp(topDust, smoothstep(0.55, 0.96, hT));
    colors[i * 3] = cTmp.r;
    colors[i * 3 + 1] = cTmp.g;
    colors[i * 3 + 2] = cTmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  return geo;
}

const MARS_LOOK_SENSITIVITY_RAD = 0.0032;
const MARS_KEY_TURN_RATE_RAD_S = 1.45;
const MARS_KEY_LOOK_RATE_RAD_S = 1.15;

export type MarsDescentStageId = 'entry' | 'parachute' | 'skycrane' | 'touchdown';

export interface MarsDescentStageInfo {
  id: MarsDescentStageId;
  label: string;
}

/**
 * Real Perseverance Mars 2020 EDL speed profile (altitude in m -> speed in m/s),
 * 18 Feb 2021 mission records: ~5.4 km/s entry, ~420 m/s chute open at 11 km,
 * ~90 m/s powered descent at 2.1 km, ~0.75 m/s touchdown.
 */
export const PERSEVERANCE_EDL_SPEED_TABLE: ReadonlyArray<{ altitudeM: number; speedMs: number }> = [
  { altitudeM: 125_000, speedMs: 5400 },
  { altitudeM: 50_000, speedMs: 3200 },
  { altitudeM: 20_000, speedMs: 1100 },
  { altitudeM: 11_000, speedMs: 420 },
  { altitudeM: 6_000, speedMs: 210 },
  { altitudeM: 2_100, speedMs: 90 },
  { altitudeM: 500, speedMs: 35 },
  { altitudeM: 100, speedMs: 12 },
  { altitudeM: 20, speedMs: 2.5 },
  { altitudeM: 0, speedMs: 0.75 },
];

/** Smoothly interpolates real Perseverance EDL speed (m/s) for any altitude (m). */
export function evaluatePerseveranceEdlSpeedMs(altitudeM: number): number {
  const table = PERSEVERANCE_EDL_SPEED_TABLE;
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

/** Maps normalized 0..1 descent progress to Perseverance EDL stage names. */
export function evaluateMarsDescentStage(progress: number): MarsDescentStageInfo {
  const t = Math.max(0, Math.min(1, progress));
  if (t >= 0.99) {
    return { id: 'touchdown', label: 'Touchdown' };
  }
  if (t >= 0.72) {
    return { id: 'skycrane', label: 'Sky crane' };
  }
  if (t >= 0.34) {
    return { id: 'parachute', label: 'Parachute' };
  }
  return { id: 'entry', label: 'Entry glow' };
}

/** Deterministic PRNG for rocks, ripples, and terrain relief. */
function createSeededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0 || 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Deterministic Jezero Crater heightfield in meters:
 * - Level landing pad around Perseverance, Ingenuity, and spawn origin
 * - Gentle dusty wind ripples & low sandy swells across crater floor
 * - Ancient Jezero river delta cliff/scarp rising north-northwest (z < -700 m)
 * - Soft distant crater rim hills framing the 3.4 km horizon
 */
export function marsGroundHeightAt(x: number, z: number): number {
  // Flat clearing around rover, helicopter, and spawn so hardware seats cleanly
  const dOrigin = Math.hypot(x, z - 4.5);
  const padMask = smoothstep(10, 42, dOrigin);

  // Rolling floor undulations and wind-blown sand dunes
  const dunes =
    Math.sin(x * 0.021 + z * 0.011) * 0.65 +
    Math.sin(x * 0.008 - z * 0.016 + 1.2) * 1.15 +
    Math.cos(x * 0.052 + z * 0.044) * 0.18;

  const macro =
    Math.sin(x * 0.0019 + 0.4) * Math.cos(z * 0.0021 - 0.7) * 8.5 +
    Math.sin(x * 0.0041 - z * 0.0033) * 3.2;

  let h = (dunes + macro * 0.45) * padMask;

  // Jezero ancient river delta cliff/scarp curving across north-northwest
  const deltaArcZ =
    -1120 +
    Math.sin(x * 0.0016 + 0.3) * 190 +
    Math.cos(x * 0.0037 - 0.5) * 65 +
    (x * x) * 0.00014;
  const distPastScarp = deltaArcZ - z;
  if (distPastScarp > -140) {
    const face = smoothstep(-140, 210, distPastScarp);
    // Stepped sedimentary benches along the delta front
    const stepLedge =
      Math.floor(face * 4.5) * 0.08 + smoothstep(0.35, 0.48, face) * 0.16;
    const lobeVar =
      0.86 +
      0.22 * Math.sin(x * 0.0031 + 0.8) +
      0.1 * Math.cos(x * 0.0085 - 0.4);
    const deltaMask = smoothstep(-2600, -1400, x) * (1 - smoothstep(1300, 2500, x));
    const ridgeTop =
      Math.sin(x * 0.005 + z * 0.004) * 11 + Math.cos(x * 0.011) * 4.5;
    h += (face * 138 + stepLedge * 22 + face * ridgeTop) * lobeVar * deltaMask;
  }

  // Broad distant crater rim hills around perimeter beyond ~2.1 km
  const r = Math.hypot(x, z);
  if (r > 1950) {
    const rimT = smoothstep(1950, 3950, r);
    const az = Math.atan2(z, x);
    const rimUndulation =
      0.7 +
      0.32 * Math.sin(az * 3.0 + 0.6) +
      0.18 * Math.cos(az * 7.0 - 1.1) +
      0.12 * Math.sin(az * 13.0 + 2.0);
    h += rimT * rimT * 115 * rimUndulation;
  }

  return h;
}

/**
 * Phone landing view: a standing spot and look angles that put the whole rover in the middle of
 * the screen, far enough back to fit its width (upright) or height (sideways).
 */
function computeMarsPhoneLandingView(
  camera: THREE.PerspectiveCamera,
  rover: THREE.Box3,
  eyeHeightM: number
): { x: number; z: number; yawRad: number; pitchRad: number } {
  const center = rover.getCenter(new THREE.Vector3());
  const size = rover.getSize(new THREE.Vector3());
  // Unit vector from the rover toward the spawn point.
  const toSpawnX = SPAWN_POS.x - center.x;
  const toSpawnZ = SPAWN_POS.z - center.z;
  const len = Math.hypot(toSpawnX, toSpawnZ);
  const ux = toSpawnX / len;
  const uz = toSpawnZ / len;
  const across = size.x * Math.abs(uz) + size.z * Math.abs(ux);
  const along = size.x * Math.abs(ux) + size.z * Math.abs(uz);
  const tanV = Math.tan(camera.fov * 0.5 * DEG_TO_RAD);
  const dist =
    along / 2 +
    Math.max(across / (2 * tanV * camera.aspect * 0.78), size.y / (2 * tanV * 0.42));
  const x = center.x + ux * dist;
  const z = center.z + uz * dist;
  const eyeY = marsGroundHeightAt(x, z) + eyeHeightM;
  return { x, z, yawRad: Math.atan2(ux, uz), pitchRad: Math.atan2(center.y - eyeY, dist) };
}

export interface MarsSurfaceExperienceOptions {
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

export interface MarsSurfaceExperienceHandle {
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

interface Disposable {
  dispose: () => void;
}

function makeCanvas(w: number, h: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

/** Procedural red-brown Martian sand/regolith albedo & bump maps (zero network cost). */
function createMarsGroundTextures(maxAnisotropy: number): {
  colorMap: THREE.Texture;
  bumpMap: THREE.Texture;
} {
  const size = 512;
  const colorCanvas = makeCanvas(size, size);
  const bumpCanvas = makeCanvas(size, size);

  if (!colorCanvas || !bumpCanvas) {
    const empty = new THREE.DataTexture(new Uint8Array([156, 98, 66, 255]), 1, 1);
    empty.needsUpdate = true;
    const emptyBump = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
    emptyBump.needsUpdate = true;
    return { colorMap: empty, bumpMap: emptyBump };
  }

  const cCtx = colorCanvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');
  const rand = createSeededRandom(20210218);

  if (cCtx && bCtx) {
    const cImg = cCtx.createImageData(size, size);
    const bImg = bCtx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      const ny = (y / size) * Math.PI * 2;
      for (let x = 0; x < size; x++) {
        const nx = (x / size) * Math.PI * 2;
        const ripple =
          Math.sin(nx * 6 + ny * 2 + Math.sin(ny * 3) * 0.8) * 0.5 +
          Math.sin(nx * 14 - ny * 4) * 0.25;
        const grain = (rand() - 0.5) * 28;
        const patch =
          Math.sin(nx * 2 + 0.5) * Math.cos(ny * 2 - 0.8) * 14 +
          Math.cos(nx * 3 - ny * 3) * 9;
        const darkPebble = rand() > 0.992 ? -36 : rand() > 0.982 ? -18 : 0;

        const r = clamp(188 + ripple * 18 + patch + grain * 0.9 + darkPebble, 96, 228);
        const g = clamp(128 + ripple * 13 + patch * 0.7 + grain * 0.65 + darkPebble * 0.8, 66, 174);
        const b = clamp(86 + ripple * 8 + patch * 0.5 + grain * 0.45 + darkPebble * 0.6, 44, 128);

        const idx = (y * size + x) * 4;
        cImg.data[idx] = r;
        cImg.data[idx + 1] = g;
        cImg.data[idx + 2] = b;
        cImg.data[idx + 3] = 255;

        const hVal = clamp(128 + ripple * 42 + grain * 1.4 + darkPebble * 1.5, 0, 255);
        bImg.data[idx] = hVal;
        bImg.data[idx + 1] = hVal;
        bImg.data[idx + 2] = hVal;
        bImg.data[idx + 3] = 255;
      }
    }
    cCtx.putImageData(cImg, 0, 0);
    bCtx.putImageData(bImg, 0, 0);
  }

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.repeat.set(96, 96);
  colorMap.anisotropy = Math.min(8, maxAnisotropy || 1);

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(96, 96);
  bumpMap.anisotropy = Math.min(8, maxAnisotropy || 1);

  return { colorMap, bumpMap };
}

/** Crisp tiling fine-sand, small-ripple, and pebble detail texture blended near the walker. */
function createMarsDetailTexture(maxAnisotropy: number): THREE.Texture {
  const size = 256;
  const canvas = makeCanvas(size, size);
  if (!canvas) {
    const empty = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
    empty.needsUpdate = true;
    return empty;
  }
  const ctx = canvas.getContext('2d');
  const rand = createSeededRandom(7745118);
  if (ctx) {
    const img = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      const ny = (y / size) * Math.PI * 2;
      for (let x = 0; x < size; x++) {
        const nx = (x / size) * Math.PI * 2;
        const microRipple =
          Math.sin(nx * 5.0 + ny * 2.0 + Math.sin(ny * 2.0) * 0.65) * 0.55 +
          Math.sin(nx * 13.0 - ny * 4.0) * 0.25;
        const grit = (rand() - 0.5) * 44;
        const pebble = rand() > 0.986 ? -48 : rand() > 0.972 ? 32 : 0;
        const v = clamp(128 + microRipple * 22 + grit + pebble, 28, 232);
        const idx = (y * size + x) * 4;
        img.data[idx] = v;
        img.data[idx + 1] = v;
        img.data[idx + 2] = v;
        img.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(8, maxAnisotropy || 1);
  return tex;
}

/** Simple procedural Perseverance backshell cone (heat shield already dropped) hung below parachute. */
function buildPerseveranceBackshell(disposables: Disposable[]): THREE.Group {
  const group = new THREE.Group();
  group.name = 'perseverance_backshell_procedural';

  const shellMat = new THREE.MeshStandardMaterial({
    color: 0xe8dfd1,
    roughness: 0.62,
    metalness: 0.08,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0x3a2f29,
    roughness: 0.85,
    metalness: 0.25,
  });
  const bayMat = new THREE.MeshStandardMaterial({
    color: 0x9b7e50,
    roughness: 0.45,
    metalness: 0.65,
  });
  const collarMat = new THREE.MeshStandardMaterial({
    color: 0xb8b0a4,
    roughness: 0.5,
    metalness: 0.55,
  });
  disposables.push(shellMat, rimMat, bayMat, collarMat);

  // Upper parachute mortar collar where the 12 suspension lines attach
  const collarGeo = new THREE.CylinderGeometry(0.68, 0.92, 0.42, 20);
  const coneGeo = new THREE.CylinderGeometry(0.92, 2.28, 1.55, 24);
  const lowerRimGeo = new THREE.TorusGeometry(2.26, 0.09, 10, 28);
  lowerRimGeo.rotateX(Math.PI / 2);
  const innerBayGeo = new THREE.CylinderGeometry(1.15, 0.95, 0.48, 12);
  disposables.push(collarGeo, coneGeo, lowerRimGeo, innerBayGeo);

  const collar = new THREE.Mesh(collarGeo, collarMat);
  collar.position.y = 0.05;
  group.add(collar);

  const cone = new THREE.Mesh(coneGeo, shellMat);
  cone.position.y = -0.92;
  group.add(cone);

  const rim = new THREE.Mesh(lowerRimGeo, rimMat);
  rim.position.y = -1.68;
  group.add(rim);

  // Exposed underside cavity suggesting rover + descent stage tucked inside after heat shield release
  const bay = new THREE.Mesh(innerBayGeo, bayMat);
  bay.position.y = -1.78;
  group.add(bay);

  return group;
}

/** Procedural red-and-white Perseverance supersonic parachute canopy stripe texture. */
function createParachuteTexture(): THREE.Texture {
  const w = 512;
  const h = 256;
  const canvas = makeCanvas(w, h);
  if (!canvas) {
    const t = new THREE.DataTexture(new Uint8Array([220, 75, 45, 255]), 1, 1);
    t.needsUpdate = true;
    return t;
  }
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#efe6da';
    ctx.fillRect(0, 0, w, h);
    const gores = 16;
    const goreW = w / gores;
    for (let i = 0; i < gores; i++) {
      const x = i * goreW;
      // Outer orange-red ring band
      if (i % 2 === 0 || i % 5 === 0) {
        ctx.fillStyle = '#c84b2c';
        ctx.fillRect(x, h * 0.14, goreW * 0.85, h * 0.24);
      }
      if (i % 3 !== 1) {
        ctx.fillStyle = '#c84b2c';
        ctx.fillRect(x, h * 0.56, goreW * 0.9, h * 0.28);
      }
    }
    ctx.fillStyle = '#c84b2c';
    ctx.fillRect(0, h * 0.86, w, h * 0.14);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/** Simple procedural Perseverance rover model (composite multi-part THREE.Group). */
function buildPerseveranceRover(disposables: Disposable[]): THREE.Group {
  const root = new THREE.Group();
  root.name = 'perseverance_rover_procedural';

  const whiteDeckMat = new THREE.MeshStandardMaterial({
    color: 0xdccbb6,
    roughness: 0.48,
    metalness: 0.18,
  });
  const goldFoilMat = new THREE.MeshStandardMaterial({
    color: 0xb68634,
    roughness: 0.36,
    metalness: 0.72,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x2c2b29,
    roughness: 0.55,
    metalness: 0.65,
  });
  const strutMat = new THREE.MeshStandardMaterial({
    color: 0x8f877f,
    roughness: 0.45,
    metalness: 0.58,
  });
  const lensMat = new THREE.MeshStandardMaterial({
    color: 0x111722,
    roughness: 0.12,
    metalness: 0.9,
  });
  const rtgFinMat = new THREE.MeshStandardMaterial({
    color: 0xbeb5a8,
    roughness: 0.52,
    metalness: 0.35,
  });
  const trackMat = new THREE.MeshStandardMaterial({
    color: 0x5c3625,
    roughness: 0.98,
    metalness: 0.0,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  disposables.push(whiteDeckMat, goldFoilMat, darkMetalMat, strutMat, lensMat, rtgFinMat, trackMat);

  // Subtle wheel track shadows trailing behind rover
  const trackGeo = new THREE.PlaneGeometry(0.46, 7.5);
  trackGeo.rotateX(-Math.PI / 2);
  disposables.push(trackGeo);
  for (const side of [-1, 1]) {
    const track = new THREE.Mesh(trackGeo, trackMat);
    track.position.set(side * 1.05, 0.015, -3.4);
    root.add(track);
  }

  // Main chassis electronics box (WEB)
  const bodyGeo = new THREE.BoxGeometry(1.55, 0.74, 2.35);
  const deckGeo = new THREE.BoxGeometry(1.78, 0.1, 2.5);
  const panelGeo = new THREE.BoxGeometry(1.22, 0.06, 0.75);
  disposables.push(bodyGeo, deckGeo, panelGeo);

  const body = new THREE.Mesh(bodyGeo, whiteDeckMat);
  body.position.set(0, 1.02, 0);
  body.castShadow = true;
  body.receiveShadow = true;
  root.add(body);

  const deck = new THREE.Mesh(deckGeo, goldFoilMat);
  deck.position.set(0, 1.4, 0);
  deck.castShadow = true;
  root.add(deck);

  const rearPanel = new THREE.Mesh(panelGeo, whiteDeckMat);
  rearPanel.position.set(0, 1.46, -0.55);
  root.add(rearPanel);

  // 6 wheels + rocker-bogie suspension struts
  const wheelGeo = new THREE.CylinderGeometry(0.265, 0.265, 0.4, 18);
  wheelGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.42, 12);
  hubGeo.rotateZ(Math.PI / 2);
  const legGeo = new THREE.BoxGeometry(0.08, 0.68, 0.08);
  const beamGeo = new THREE.BoxGeometry(0.09, 0.09, 2.18);
  disposables.push(wheelGeo, hubGeo, legGeo, beamGeo);

  const wheelZPositions = [-1.08, -0.02, 1.06];
  for (const side of [-1, 1]) {
    const beam = new THREE.Mesh(beamGeo, strutMat);
    beam.position.set(side * 0.94, 0.8, 0);
    beam.castShadow = true;
    root.add(beam);

    for (const wz of wheelZPositions) {
      const wheel = new THREE.Mesh(wheelGeo, darkMetalMat);
      wheel.position.set(side * 1.05, 0.265, wz);
      wheel.castShadow = true;
      wheel.receiveShadow = true;
      root.add(wheel);

      const hub = new THREE.Mesh(hubGeo, strutMat);
      hub.position.copy(wheel.position);
      root.add(hub);

      const leg = new THREE.Mesh(legGeo, strutMat);
      leg.position.set(side * 0.98, 0.56, wz);
      leg.rotation.z = side * -0.14;
      leg.castShadow = true;
      root.add(leg);
    }
  }

  // Rear MMRTG nuclear power source
  const rtgGeo = new THREE.CylinderGeometry(0.28, 0.32, 0.72, 12);
  const rtgFinGeo = new THREE.BoxGeometry(0.76, 0.64, 0.04);
  disposables.push(rtgGeo, rtgFinGeo);
  const rtgGroup = new THREE.Group();
  rtgGroup.position.set(0, 1.24, -1.48);
  rtgGroup.rotation.x = 0.52;
  const rtgCore = new THREE.Mesh(rtgGeo, rtgFinMat);
  rtgCore.castShadow = true;
  rtgGroup.add(rtgCore);
  for (let i = 0; i < 4; i++) {
    const fin = new THREE.Mesh(rtgFinGeo, rtgFinMat);
    fin.rotation.y = (i * Math.PI) / 4;
    rtgGroup.add(fin);
  }
  root.add(rtgGroup);

  // High-gain antenna dish
  const hgaGeo = new THREE.CylinderGeometry(0.26, 0.2, 0.08, 16);
  const hgaStemGeo = new THREE.CylinderGeometry(0.035, 0.04, 0.42, 8);
  disposables.push(hgaGeo, hgaStemGeo);
  const hgaStem = new THREE.Mesh(hgaStemGeo, strutMat);
  hgaStem.position.set(-0.56, 1.62, -0.78);
  root.add(hgaStem);
  const hgaDish = new THREE.Mesh(hgaGeo, whiteDeckMat);
  hgaDish.position.set(-0.56, 1.84, -0.78);
  hgaDish.rotation.x = -0.35;
  hgaDish.rotation.z = 0.25;
  hgaDish.castShadow = true;
  root.add(hgaDish);

  // Tall Remote Sensing Mast + SuperCam head
  const mastGeo = new THREE.CylinderGeometry(0.055, 0.072, 0.88, 12);
  const headGeo = new THREE.BoxGeometry(0.42, 0.26, 0.34);
  const eyeGeo = new THREE.CylinderGeometry(0.058, 0.058, 0.06, 16);
  eyeGeo.rotateX(Math.PI / 2);
  const stereoGeo = new THREE.BoxGeometry(0.08, 0.06, 0.06);
  disposables.push(mastGeo, headGeo, eyeGeo, stereoGeo);

  const mast = new THREE.Mesh(mastGeo, whiteDeckMat);
  mast.position.set(0.44, 1.84, 0.72);
  mast.castShadow = true;
  root.add(mast);

  const head = new THREE.Mesh(headGeo, whiteDeckMat);
  head.position.set(0.44, 2.26, 0.76);
  head.rotation.y = 0.18;
  head.castShadow = true;
  root.add(head);

  const superCamEye = new THREE.Mesh(eyeGeo, lensMat);
  superCamEye.position.set(0.44, 2.28, 0.94);
  root.add(superCamEye);

  for (const dx of [-0.12, 0.12]) {
    const cam = new THREE.Mesh(stereoGeo, lensMat);
    cam.position.set(0.44 + dx, 2.19, 0.94);
    root.add(cam);
  }

  // Front robotic arm + drill turret
  const armUpperGeo = new THREE.BoxGeometry(0.09, 0.09, 0.92);
  const armForeGeo = new THREE.BoxGeometry(0.08, 0.08, 0.78);
  const turretGeo = new THREE.CylinderGeometry(0.18, 0.22, 0.26, 8);
  disposables.push(armUpperGeo, armForeGeo, turretGeo);

  const armUpper = new THREE.Mesh(armUpperGeo, strutMat);
  armUpper.position.set(-0.28, 1.0, 1.56);
  armUpper.rotation.x = 0.24;
  armUpper.rotation.y = -0.18;
  armUpper.castShadow = true;
  root.add(armUpper);

  const armFore = new THREE.Mesh(armForeGeo, whiteDeckMat);
  armFore.position.set(-0.1, 0.8, 1.98);
  armFore.rotation.x = 0.55;
  armFore.rotation.y = 0.26;
  armFore.castShadow = true;
  root.add(armFore);

  const turret = new THREE.Mesh(turretGeo, darkMetalMat);
  turret.position.set(0.05, 0.56, 2.16);
  turret.rotation.x = Math.PI / 2;
  turret.castShadow = true;
  root.add(turret);

  return root;
}

/** Simple procedural Ingenuity Mars helicopter model (composite multi-part THREE.Group). */
function buildIngenuityHelicopter(disposables: Disposable[]): {
  group: THREE.Group;
  upperRotor: THREE.Mesh;
  lowerRotor: THREE.Mesh;
} {
  const root = new THREE.Group();
  root.name = 'ingenuity_helicopter_procedural';

  const foilMat = new THREE.MeshStandardMaterial({
    color: 0xc99c42,
    roughness: 0.34,
    metalness: 0.78,
  });
  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x1e1f22,
    roughness: 0.45,
    metalness: 0.5,
  });
  const solarMat = new THREE.MeshStandardMaterial({
    color: 0x162c4a,
    roughness: 0.24,
    metalness: 0.65,
  });
  disposables.push(foilMat, carbonMat, solarMat);

  const bodyGeo = new THREE.BoxGeometry(0.22, 0.2, 0.22);
  const mastGeo = new THREE.CylinderGeometry(0.014, 0.016, 0.44, 8);
  const solarGeo = new THREE.BoxGeometry(0.38, 0.014, 0.19);
  const bladeGeo = new THREE.BoxGeometry(1.22, 0.008, 0.068);
  const legGeo = new THREE.CylinderGeometry(0.009, 0.009, 0.48, 6);
  const footGeo = new THREE.CylinderGeometry(0.025, 0.032, 0.018, 8);
  disposables.push(bodyGeo, mastGeo, solarGeo, bladeGeo, legGeo, footGeo);

  const fuselage = new THREE.Mesh(bodyGeo, foilMat);
  fuselage.position.set(0, 0.38, 0);
  fuselage.castShadow = true;
  root.add(fuselage);

  const mast = new THREE.Mesh(mastGeo, carbonMat);
  mast.position.set(0, 0.62, 0);
  root.add(mast);

  const solarPanel = new THREE.Mesh(solarGeo, solarMat);
  solarPanel.position.set(0, 0.85, 0);
  solarPanel.castShadow = true;
  root.add(solarPanel);

  const upperRotor = new THREE.Mesh(bladeGeo, carbonMat);
  upperRotor.position.set(0, 0.77, 0);
  upperRotor.rotation.y = 0.4;
  upperRotor.castShadow = true;
  root.add(upperRotor);

  const lowerRotor = new THREE.Mesh(bladeGeo, carbonMat);
  lowerRotor.position.set(0, 0.67, 0);
  lowerRotor.rotation.y = 1.95;
  lowerRotor.castShadow = true;
  root.add(lowerRotor);

  const legOffsets = [
    { x: 0.18, z: 0.18 },
    { x: -0.18, z: 0.18 },
    { x: 0.18, z: -0.18 },
    { x: -0.18, z: -0.18 },
  ];
  for (const lo of legOffsets) {
    const leg = new THREE.Mesh(legGeo, carbonMat);
    leg.position.set(lo.x * 0.7, 0.21, lo.z * 0.7);
    leg.rotation.z = lo.x > 0 ? 0.56 : -0.56;
    leg.rotation.x = lo.z > 0 ? -0.56 : 0.56;
    root.add(leg);

    const foot = new THREE.Mesh(footGeo, carbonMat);
    foot.position.set(lo.x * 1.32, 0.01, lo.z * 1.32);
    root.add(foot);
  }

  return { group: root, upperRotor, lowerRotor };
}

/** Sky crane descent stage + bridle lines + thruster glow cones for final EDL stage. */
function buildSkyCraneAssembly(disposables: Disposable[]): {
  group: THREE.Group;
  plumeMats: THREE.MeshBasicMaterial[];
  dustRing: THREE.Mesh;
  dustRingMat: THREE.MeshBasicMaterial;
} {
  const group = new THREE.Group();
  group.name = 'mars_sky_crane_procedural';

  const frameMat = new THREE.MeshStandardMaterial({
    color: 0xc2b9ae,
    roughness: 0.46,
    metalness: 0.62,
  });
  const tankMat = new THREE.MeshStandardMaterial({
    color: 0x3b3835,
    roughness: 0.55,
    metalness: 0.6,
  });
  const lineMat = new THREE.LineBasicMaterial({
    color: 0xe6ddd2,
    transparent: true,
    opacity: 0.72,
  });
  disposables.push(frameMat, tankMat, lineMat);

  const deckGeo = new THREE.CylinderGeometry(1.4, 1.55, 0.55, 8);
  const tankGeo = new THREE.SphereGeometry(0.45, 12, 10);
  const plumeGeo = new THREE.ConeGeometry(0.32, 4.6, 12, 1, true);
  disposables.push(deckGeo, tankGeo, plumeGeo);

  const deck = new THREE.Mesh(deckGeo, frameMat);
  deck.position.y = 0;
  group.add(deck);

  const plumeMats: THREE.MeshBasicMaterial[] = [];
  const thrusterOffsets = [
    { x: 1.55, z: 1.05 },
    { x: -1.55, z: 1.05 },
    { x: 1.55, z: -1.05 },
    { x: -1.55, z: -1.05 },
  ];
  for (const off of thrusterOffsets) {
    const tank = new THREE.Mesh(tankGeo, tankMat);
    tank.position.set(off.x * 0.65, 0.1, off.z * 0.65);
    group.add(tank);

    const pMat = new THREE.MeshBasicMaterial({
      color: 0xbde0ff,
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    disposables.push(pMat);
    plumeMats.push(pMat);

    const plume = new THREE.Mesh(plumeGeo, pMat);
    plume.position.set(off.x, -2.5, off.z);
    plume.rotation.z = off.x > 0 ? 0.24 : -0.24;
    plume.rotation.x = off.z > 0 ? -0.18 : 0.18;
    group.add(plume);
  }

  // Three nylon bridle lines connecting down to rover (rover Y offset dynamically updated via scale)
  const bridleCoords = [
    new THREE.Vector3(0.45, -0.25, 0.45),
    new THREE.Vector3(0.45, -7.2, 0.45),
    new THREE.Vector3(-0.45, -0.25, 0.45),
    new THREE.Vector3(-0.45, -7.2, 0.45),
    new THREE.Vector3(0, -0.25, -0.5),
    new THREE.Vector3(0, -7.2, -0.5),
  ];
  const bridleGeo = new THREE.BufferGeometry().setFromPoints(bridleCoords);
  disposables.push(bridleGeo);
  const bridles = new THREE.LineSegments(bridleGeo, lineMat);
  group.add(bridles);

  // Expanding dusty swirl ring on the sand directly below
  const ringGeo = new THREE.RingGeometry(1.2, 5.2, 32);
  ringGeo.rotateX(-Math.PI / 2);
  const dustRingMat = new THREE.MeshBasicMaterial({
    color: 0xc89162,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  disposables.push(ringGeo, dustRingMat);
  const dustRing = new THREE.Mesh(ringGeo, dustRingMat);

  return { group, plumeMats, dustRing, dustRingMat };
}

/**
 * Creates the isolated, lazy-loaded Mars Jezero Crater landing & surface walk scene.
 * Reuses shared locomotion, key guard, and HUD bridge contracts from the Moon walk.
 */
export function createMarsSurfaceExperience(
  options: MarsSurfaceExperienceOptions
): MarsSurfaceExperienceHandle {
  const site = getSurfaceSiteSpec('mars');
  const disposables: Disposable[] = [];
  const scene = new THREE.Scene();
  scene.name = 'mars_jezero_surface_scene';

  const fogColor = new THREE.Color(site.fogColorHex ?? 0xc99c6e);
  const baseFogDensity = site.fogDensity ?? 0.00024;
  const fog = new THREE.FogExp2(fogColor.getHex(), 0);
  scene.fog = fog;
  scene.background = new THREE.Color(0x040304);

  // Sun geometry on Mars: dramatic late-afternoon elevation (~14.5°) in NNW sky above delta cliff
  // so butterscotch sky, bluish forward-scattering Mie halo around Sun, and 2/3-size Sun disc show clearly.
  const sunElevationDeg = 14.5;
  const sunAzimuthDeg = 334; // NNW clockwise from North
  const sunElevRad = sunElevationDeg * DEG_TO_RAD;
  const sunAzRad = sunAzimuthDeg * DEG_TO_RAD;
  const sunDir = new THREE.Vector3(
    Math.cos(sunElevRad) * Math.sin(sunAzRad),
    Math.sin(sunElevRad),
    -Math.cos(sunElevRad) * Math.cos(sunAzRad)
  ).normalize();

  // Mars apparent Sun diameter is ~0.66x Earth's (~0.352 deg)
  const marsSunAngularDiamDeg =
    EARTH_SUN_ANGULAR_DIAMETER_DEG * (site.sunDiskScale ?? 0.66);
  const sunAngularRadiusRad = (marsSunAngularDiamDeg * 0.5) * DEG_TO_RAD;
  const sunCosInner = Math.cos(sunAngularRadiusRad * 0.85);
  const sunCosOuter = Math.cos(sunAngularRadiusRad * 1.45);

  // Butterscotch dusty sky dome with bluish Mie scattering halo around the Sun near sunset
  const skyUniforms = {
    uZenithColor: { value: new THREE.Color(site.skyZenithHex ?? 0x7d5a3f) },
    uHorizonColor: { value: new THREE.Color(site.skyHorizonHex ?? 0xcfa072) },
    uSunDir: { value: sunDir.clone() },
    uAtmosAlpha: { value: 0.0 },
    uSunCosInner: { value: sunCosInner },
    uSunCosOuter: { value: sunCosOuter },
  };
  const skyGeo = new THREE.SphereGeometry(7200, 48, 28);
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
      uniform vec3 uSunDir;
      uniform float uAtmosAlpha;
      uniform float uSunCosInner;
      uniform float uSunCosOuter;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float elev = clamp(d.y, 0.0, 1.0);
        float grad = pow(elev, 0.58);
        vec3 marsSky = mix(uHorizonColor, uZenithColor, grad);

        // Warm dust glow near the horizon
        float horizonBand = exp(-max(d.y, 0.0) * 6.5);
        marsSky += vec3(0.11, 0.06, 0.02) * horizonBand;

        // Real Mars fine-dust forward scattering creates a soft bluish halo around the Sun near sunset
        float cosSun = dot(d, normalize(uSunDir));
        float sunsetBoost = 1.0 - smoothstep(0.05, 0.45, max(uSunDir.y, 0.0));
        float blueHalo = pow(max(cosSun, 0.0), 16.0) * (0.42 + 0.55 * sunsetBoost);
        float innerBlue = pow(max(cosSun, 0.0), 64.0) * (0.35 + 0.4 * sunsetBoost);
        vec3 coolGlow = vec3(0.54, 0.72, 0.94);
        marsSky = mix(marsSky, coolGlow * 1.15, clamp(blueHalo * 0.58 + innerBlue * 0.4, 0.0, 0.72));

        // Subtle pale cool-cream Sun disc scaled to ~2/3 of Earth's apparent size
        float sunDisc = smoothstep(uSunCosOuter, uSunCosInner, cosSun);
        vec3 sunColor = vec3(1.0, 0.96, 0.90) * 1.65;
        vec3 spaceSky = mix(vec3(0.015, 0.012, 0.014), sunColor, sunDisc);
        vec3 finalCol = mix(spaceSky, mix(marsSky, sunColor, sunDisc), clamp(uAtmosAlpha, 0.0, 1.0));
        gl_FragColor = vec4(finalCol, 1.0);
      }
    `,
  });
  disposables.push(skyGeo, skyMat);
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.frustumCulled = false;
  scene.add(skyDome);

  // Lighting: dusty warm directional sunlight + warm butterscotch hemisphere fill
  const sunLight = new THREE.DirectionalLight(0xffdfb8, 2.35);
  sunLight.position.copy(sunDir).multiplyScalar(90);
  sunLight.castShadow = !options.isSoftwareGl;
  sunLight.shadow.mapSize.set(1024, 1024);
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 220;
  sunLight.shadow.camera.left = -26;
  sunLight.shadow.camera.right = 26;
  sunLight.shadow.camera.top = 26;
  sunLight.shadow.camera.bottom = -26;
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.normalBias = 0.04;
  scene.add(sunLight);
  scene.add(sunLight.target);

  const hemiLight = new THREE.HemisphereLight(0xd9a87c, 0x6b3a24, 0.78);
  scene.add(hemiLight);

  // Orbital Mars proxy globe textured with public/nasa/maps/mars.jpg
  // Uses a 3,200 m proxy sphere aligned exactly so Jezero Crater (18.445°N, 77.451°E)
  // sits directly beneath the descending camera inside camera.far (no clipped chord / flat block).
  let marsOrbitalTex: THREE.Texture;
  if (typeof document !== 'undefined') {
    const texLoader = new THREE.TextureLoader();
    marsOrbitalTex = texLoader.load(site.globalMapUrl, (loaded) => {
      capTextureForDevice(loaded);
    });
  } else {
    marsOrbitalTex = new THREE.DataTexture(new Uint8Array([186, 102, 68, 255]), 1, 1);
    marsOrbitalTex.needsUpdate = true;
  }
  marsOrbitalTex.colorSpace = THREE.SRGBColorSpace;
  marsOrbitalTex.generateMipmaps = true;
  marsOrbitalTex.anisotropy = Math.min(8, options.maxAnisotropy || 1);
  disposables.push(marsOrbitalTex);

  const ORBITAL_PROXY_RADIUS_M = 3200;
  const orbitalGeo = new THREE.SphereGeometry(ORBITAL_PROXY_RADIUS_M, 64, 48);
  const orbitalMat = new THREE.MeshStandardMaterial({
    map: marsOrbitalTex,
    emissive: new THREE.Color(0x6e432b),
    emissiveMap: marsOrbitalTex,
    emissiveIntensity: 0.42,
    roughness: 0.94,
    metalness: 0.0,
    transparent: true,
    opacity: 1,
  });
  disposables.push(orbitalGeo, orbitalMat);
  const orbitalGlobe = new THREE.Mesh(orbitalGeo, orbitalMat);
  orbitalGlobe.name = 'mars_orbital_globe';
  // Compute exact Three.js SphereGeometry unit normal for Jezero (latDeg, lonDeg) and rotate it to +Y
  const phi = ((site.lonDeg + 180) / 360) * Math.PI * 2;
  const theta = (1 - (site.latDeg + 90) / 180) * Math.PI;
  const jezeroNormal = new THREE.Vector3(
    -Math.cos(phi) * Math.sin(theta),
    Math.cos(theta),
    Math.sin(phi) * Math.sin(theta)
  ).normalize();
  orbitalGlobe.quaternion.setFromUnitVectors(jezeroNormal, new THREE.Vector3(0, 1, 0));
  orbitalGlobe.position.set(0, -ORBITAL_PROXY_RADIUS_M - 180, 0);
  scene.add(orbitalGlobe);

  // Local Jezero Crater terrain patch extending well past 3.4 km horizon
  const { colorMap: groundColorMap, bumpMap: groundBumpMap } =
    createMarsGroundTextures(options.maxAnisotropy);
  const groundDetailMap = createMarsDetailTexture(options.maxAnisotropy);
  disposables.push(groundColorMap, groundBumpMap, groundDetailMap);

  const patchSize = site.patchSizeM;
  const segs = options.isSoftwareGl ? 96 : 168;
  const terrainGeo = new THREE.PlaneGeometry(patchSize, patchSize, segs, segs);
  terrainGeo.rotateX(-Math.PI / 2);

  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);
  const cFloor = new THREE.Color(0xcfa078);
  const cStrataA = new THREE.Color(0xb8744d);
  const cStrataB = new THREE.Color(0x8e563c);
  const cStrataC = new THREE.Color(0xdcb084);
  const cTemp = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    const vy = marsGroundHeightAt(vx, vz);
    posAttr.setY(i, vy);

    // Subtle sedimentary strata bands on elevated delta cliff & distant rim
    if (vy > 14) {
      const band = Math.sin(vy * 0.31) * 0.5 + 0.5;
      const band2 = Math.cos(vy * 0.14 + vx * 0.002) * 0.5 + 0.5;
      cTemp.copy(cStrataA).lerp(cStrataB, band * 0.65).lerp(cStrataC, band2 * 0.45);
      const blend = smoothstep(14, 48, vy);
      cTemp.lerp(cFloor, 1 - blend);
    } else {
      cTemp.copy(cFloor);
    }
    colors[i * 3] = cTemp.r;
    colors[i * 3 + 1] = cTemp.g;
    colors[i * 3 + 2] = cTemp.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const terrainShaderUniforms = {
    uDetailMap: { value: groundDetailMap },
    uEdgeFeatherActive: { value: 1.0 },
  };
  const terrainMat = new THREE.MeshStandardMaterial({
    map: groundColorMap,
    bumpMap: groundBumpMap,
    bumpScale: 0.34,
    vertexColors: true,
    roughness: 0.96,
    metalness: 0.0,
    transparent: true,
    opacity: 0,
  });
  terrainMat.userData.detailMap = groundDetailMap;
  terrainMat.onBeforeCompile = (shader) => {
    shader.uniforms.uDetailMap = terrainShaderUniforms.uDetailMap;
    shader.uniforms.uEdgeFeatherActive = terrainShaderUniforms.uEdgeFeatherActive;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\nvarying vec3 vMarsWorldPos;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>\nvMarsWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nuniform sampler2D uDetailMap;\nuniform float uEdgeFeatherActive;\nvarying vec3 vMarsWorldPos;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float camDist = length(cameraPosition - vMarsWorldPos);
        float detailFade = 1.0 - smoothstep(22.0, 125.0, camDist);
        if (detailFade > 0.005) {
          float gFine = texture2D(uDetailMap, vMarsWorldPos.xz * 0.42).r - 0.5;
          float gMed = texture2D(uDetailMap, vMarsWorldPos.xz * 0.095 + vec2(0.37, 0.19)).r - 0.5;
          float micro = (gFine * 0.28 + gMed * 0.18) * detailFade;
          diffuseColor.rgb *= clamp(1.0 + micro, 0.72, 1.32);
        }`
      )
      .replace(
        '#include <dithering_fragment>',
        `if (uEdgeFeatherActive > 0.01) {
          float radial = length(vMarsWorldPos.xz);
          float edgeMask = 1.0 - smoothstep(2500.0, 4400.0, radial);
          gl_FragColor.a *= mix(1.0, edgeMask, uEdgeFeatherActive);
        }
        #include <dithering_fragment>`
      );
  };
  disposables.push(terrainGeo, terrainMat);
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  scene.add(terrainMesh);

  // Instanced smooth, rounded dusty Jezero stones & pebbles across 3 shared indexed shapes
  const rockGeos: THREE.BufferGeometry[] = [];
  const rockMinYs: number[] = [];
  const rockHeights: number[] = [];
  const rockHalfSpans: number[] = [];
  for (let v = 0; v < MARS_ROCK_VARIANT_COUNT; v++) {
    const rg = buildMarsRockGeometry(v);
    const bb = rg.boundingBox!;
    rockGeos.push(rg);
    rockMinYs.push(bb.min.y);
    rockHeights.push(bb.max.y - bb.min.y);
    rockHalfSpans.push(Math.max(Math.abs(bb.min.x), Math.abs(bb.max.x), Math.abs(bb.min.z), Math.abs(bb.max.z)));
    disposables.push(rg);
  }

  const rockMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.96,
    metalness: 0.0,
  });
  disposables.push(rockMat);

  const rockCount = options.isSoftwareGl ? 120 : 220;
  const variantMatrices: THREE.Matrix4[][] = Array.from({ length: MARS_ROCK_VARIANT_COUNT }, () => []);
  const variantColors: THREE.Color[][] = Array.from({ length: MARS_ROCK_VARIANT_COUNT }, () => []);
  const dummy = new THREE.Object3D();
  const scatterRand = createSeededRandom(1844577451);
  const marsRockTints = [0xfff3e6, 0xf5ddc2, 0xeccca8, 0xe2be98, 0xd8b28d];
  let placed = 0;
  let attempts = 0;
  while (placed < rockCount && attempts < rockCount * 14) {
    attempts++;
    // Keep foreground pebbles & stones clearly visible around rover/astronaut
    const dist = 2.8 + Math.pow(scatterRand(), 1.9) * 130;
    const angle = scatterRand() * Math.PI * 2;
    const rx = Math.cos(angle) * dist;
    const rz = Math.sin(angle) * dist;
    // Keep clear of rover, helicopter, and spawn point
    if (
      Math.hypot(rx - MARS_ROVER_POS.x, rz - MARS_ROVER_POS.z) < 3.4 ||
      Math.hypot(rx - MARS_HELI_POS.x, rz - MARS_HELI_POS.z) < 2.0 ||
      Math.hypot(rx - SPAWN_POS.x, rz - SPAWN_POS.z) < 2.0
    ) {
      continue;
    }

    const vIdx = placed % MARS_ROCK_VARIANT_COUNT;
    const targetDiam = sampleMarsRockDiameterM(scatterRand());
    const sx = targetDiam * (0.88 + scatterRand() * 0.28);
    const sy = targetDiam * (0.76 + scatterRand() * 0.34);
    const sz = targetDiam * (0.88 + scatterRand() * 0.28);
    const tiltX = (scatterRand() - 0.5) * 0.26;
    const tiltZ = (scatterRand() - 0.5) * 0.26;

    const gy = marsGroundHeightAt(rx, rz);
    const localMinY = rockMinYs[vIdx];
    const rockHeightM = rockHeights[vIdx] * sy;
    const tiltDropM = Math.max(Math.abs(tiltX), Math.abs(tiltZ)) * rockHalfSpans[vIdx] * Math.max(sx, sz);
    // Sink rock firmly into the red sand so base stays at or below ground even when tilted
    const posY = gy - localMinY * sy - rockHeightM * MARS_ROCK_BASE_SINK_FRAC - tiltDropM * 0.5;

    dummy.position.set(rx, posY, rz);
    dummy.rotation.set(tiltX, scatterRand() * Math.PI * 2, tiltZ);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();

    variantMatrices[vIdx].push(dummy.matrix.clone());
    const baseTint = marsRockTints[Math.floor(scatterRand() * marsRockTints.length)];
    const tint = new THREE.Color(baseTint);
    tint.offsetHSL(
      (scatterRand() - 0.5) * 0.02,
      (scatterRand() - 0.5) * 0.06,
      (scatterRand() - 0.5) * 0.07
    );
    variantColors[vIdx].push(tint);
    placed++;
  }

  for (let v = 0; v < MARS_ROCK_VARIANT_COUNT; v++) {
    const mats = variantMatrices[v];
    if (mats.length === 0) continue;
    const mesh = new THREE.InstancedMesh(rockGeos[v], rockMat, mats.length);
    mesh.name = `mars_rocks_variant_${v}`;
    mesh.castShadow = !options.isSoftwareGl;
    mesh.receiveShadow = true;
    for (let i = 0; i < mats.length; i++) {
      mesh.setMatrixAt(i, mats[i]);
      mesh.setColorAt(i, variantColors[v][i]);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    scene.add(mesh);
  }

  // Perseverance rover & Ingenuity helicopter placed a few meters ahead of spawn
  const roverGroundY = marsGroundHeightAt(MARS_ROVER_POS.x, MARS_ROVER_POS.z);
  const rover = buildPerseveranceRover(disposables);
  rover.position.set(MARS_ROVER_POS.x, roverGroundY, MARS_ROVER_POS.z);
  rover.rotation.y = 0.58;
  scene.add(rover);
  // Bounds of the rover itself, leaving out the long wheel tracks behind it.
  rover.updateMatrixWorld(true);
  const roverBounds = new THREE.Box3();
  rover.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh && !(mesh.material as THREE.Material).transparent) roverBounds.expandByObject(mesh, true);
  });

  const heliGroundY = marsGroundHeightAt(MARS_HELI_POS.x, MARS_HELI_POS.z);
  const helicopter = buildIngenuityHelicopter(disposables);
  helicopter.group.position.set(MARS_HELI_POS.x, heliGroundY, MARS_HELI_POS.z);
  helicopter.group.rotation.y = -0.45;
  scene.add(helicopter.group);

  // EDL Stage 1: Atmospheric entry plasma bow-shock glow shell attached to camera rig
  const entryGlowMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uIntensity: { value: 0 },
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uIntensity;
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vec2 c = vUv * 2.0 - 1.0;
        float r = length(c);
        float ring = smoothstep(0.42, 0.96, r) * (1.0 - smoothstep(0.95, 1.18, r));
        float flicker = 0.85 + 0.15 * sin(uTime * 19.0 + c.x * 7.0 + c.y * 5.0);
        vec3 col = mix(vec3(1.0, 0.52, 0.12), vec3(1.0, 0.86, 0.55), smoothstep(0.55, 0.92, r));
        gl_FragColor = vec4(col * flicker, ring * uIntensity);
      }
    `,
  });
  const entryGlowGeo = new THREE.PlaneGeometry(5.6, 3.6);
  disposables.push(entryGlowGeo, entryGlowMat);
  const entryGlowMesh = new THREE.Mesh(entryGlowGeo, entryGlowMat);
  entryGlowMesh.position.set(0, 0, -2.1);
  entryGlowMesh.visible = false;
  scene.add(entryGlowMesh);

  // EDL Stage 2: Supersonic striped parachute canopy + Perseverance backshell hanging below
  const parachuteGroup = new THREE.Group();
  const chuteTex = createParachuteTexture();
  const chuteGeo = new THREE.SphereGeometry(
    10.5,
    32,
    14,
    0,
    Math.PI * 2,
    0,
    Math.PI * 0.48
  );
  const chuteMat = new THREE.MeshStandardMaterial({
    map: chuteTex,
    roughness: 0.82,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const chuteLineMat = new THREE.LineBasicMaterial({
    color: 0xe8dfd4,
    transparent: true,
    opacity: 0.65,
  });
  const linePts: THREE.Vector3[] = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    linePts.push(new THREE.Vector3(Math.cos(a) * 10.2, 0.3, Math.sin(a) * 10.2));
    linePts.push(new THREE.Vector3(Math.cos(a) * 0.62, -17.85, Math.sin(a) * 0.62));
  }
  const chuteLineGeo = new THREE.BufferGeometry().setFromPoints(linePts);
  disposables.push(chuteTex, chuteGeo, chuteMat, chuteLineMat, chuteLineGeo);
  parachuteGroup.add(new THREE.Mesh(chuteGeo, chuteMat));
  parachuteGroup.add(new THREE.LineSegments(chuteLineGeo, chuteLineMat));
  const backshell = buildPerseveranceBackshell(disposables);
  backshell.position.set(0, -18, 0);
  parachuteGroup.add(backshell);
  parachuteGroup.visible = false;
  scene.add(parachuteGroup);

  // EDL Stage 3: Sky crane descent stage + thruster cones + dust ring
  const skyCrane = buildSkyCraneAssembly(disposables);
  skyCrane.group.visible = false;
  skyCrane.dustRing.visible = false;
  scene.add(skyCrane.group);
  scene.add(skyCrane.dustRing);

  // Locomotion & phase state
  const astronaut = createInitialAstronautState(
    SPAWN_POS.x,
    SPAWN_POS.z,
    0.04,
    0.04
  );
  let phase: 'descending' | 'surface' | 'ascending' = 'descending';
  let descentElapsedSec = 0;
  let ascentElapsedSec = 0;
  const ascentDurationSec = 4.2;
  let lastAltitudeM = site.orbitAltitudeM;
  let lastVerticalSpeedMs = 0;
  let lastDescentProgress = 0;

  // Phones only: the view is re-fitted on rotation until the user looks or walks away from it.
  const isPhoneScreen = () =>
    isPhoneViewport(options.domElement.clientWidth, options.domElement.clientHeight);
  let landingView: ReturnType<typeof computeMarsPhoneLandingView> | null = null;
  let landingViewAspect = 0;
  const phoneLandingView = () =>
    computeMarsPhoneLandingView(options.camera, roverBounds, site.eyeHeightM);
  const applyLandingView = () => {
    if (!isPhoneScreen()) return;
    landingView = phoneLandingView();
    landingViewAspect = options.camera.aspect;
    astronaut.x = landingView.x;
    astronaut.z = landingView.z;
    astronaut.yawRad = landingView.yawRad;
    astronaut.pitchRad = landingView.pitchRad;
  };

  // Input state (matching Moon walk bindings: WASD/Arrows, Q/E turn, R/F look, Space hop, drag look, touch stick)
  const pressedCodes = new Set<string>();
  let pendingBounce = false;
  let touchMoveX = 0;
  let touchMoveY = 0;
  let activePointerId: number | null = null;
  let lastPointerX = 0;
  let lastPointerY = 0;

  const isTypingTarget = (ev: Event): boolean => {
    const t = ev.target as HTMLElement | null;
    if (!t) return false;
    const tag = t.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t.isContentEditable;
  };

  const onKeyDown = (ev: KeyboardEvent) => {
    if (isTypingTarget(ev)) return;
    if (isSurfaceWalkMovementCode(ev.code)) {
      ev.preventDefault();
      pressedCodes.add(ev.code);
      if (ev.code === 'Space' && !ev.repeat) {
        pendingBounce = true;
      }
    }
  };
  const onKeyUp = (ev: KeyboardEvent) => {
    pressedCodes.delete(ev.code);
  };
  const onWindowBlur = () => {
    pressedCodes.clear();
    touchMoveX = 0;
    touchMoveY = 0;
    activePointerId = null;
  };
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
    astronaut.yawRad -= dx * MARS_LOOK_SENSITIVITY_RAD;
    astronaut.pitchRad = clamp(
      astronaut.pitchRad - dy * MARS_LOOK_SENSITIVITY_RAD,
      -1.28,
      1.28
    );
  };
  const onPointerUp = (ev: PointerEvent) => {
    if (activePointerId === ev.pointerId) {
      activePointerId = null;
    }
  };

  const prevTabIndex = options.domElement.getAttribute?.('tabindex') ?? null;
  options.domElement.setAttribute?.('tabindex', '0');

  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('blur', onWindowBlur);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
  }
  options.domElement.addEventListener('pointerdown', onPointerDown);

  const coordinatesLabel = formatCoordinatesLabel(site.latDeg, site.lonDeg);

  const emitTelemetry = (force = false) => {
    const stageInfo = evaluateMarsDescentStage(lastDescentProgress);
    const roverDistM = Math.max(
      0,
      Math.hypot(astronaut.x - MARS_ROVER_POS.x, astronaut.z - MARS_ROVER_POS.z) - 1.5
    );
    const snapshot: SurfaceWalkTelemetry = {
      siteId: 'mars',
      siteLabel: `${site.siteName} · ${site.bodyName}`,
      coordinatesLabel,
      landingDateLabel: site.landingDateLabel,
      attributionLine: site.attributionLine,
      phase,
      altitudeM: phase === 'surface' ? 0 : lastAltitudeM,
      verticalSpeedMs: phase === 'surface' ? 0 : lastVerticalSpeedMs,
      descentProgress: lastDescentProgress,
      distanceWalkedM: astronaut.distanceWalkedM,
      landerDistanceM: roverDistM,
      sunElevationDeg,
      sunAzimuthDeg,
      earthLitFraction: 0,
      moonLitFraction: 0,
      isAirborne: !astronaut.grounded,
      starsVisible: false,
      apollo11LightActive: false,
      isLunarNight: false,
      descentStageLabel: phase === 'descending' ? stageInfo.label : undefined,
      hardwareLabel: site.hardwareLabel ?? 'Rover',
      surfaceNotice: site.surfaceNotice,
      mapAttributionLine: site.globalMapAttributionLine,
      hideEarthPhase: true,
      hasLightOverride: false,
      hasStarsToggle: false,
      descentTitle: site.descentTitle,
      ascentTitle: site.ascentTitle,
    };
    if (force || typeof options.onTelemetry === 'function') {
      options.onTelemetry(snapshot);
    }
  };

  let telemetryAccumSec = 0;
  let edlClockSec = 0;
  emitTelemetry(true);

  const _lookQuat = new THREE.Quaternion();
  const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
  const _camForward = new THREE.Vector3();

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
        skyCrane.group.visible = false;
        skyCrane.dustRing.visible = false;
        rover.position.y = roverGroundY;
        applyLandingView();
        emitTelemetry(true);
      }
    },
    triggerBounce: () => {
      if (phase === 'surface') {
        pendingBounce = true;
      }
    },
    toggleStars: () => false,
    toggleApollo11Light: () => false,
    requestBackToOrbit: () => {
      if (phase === 'ascending') {
        options.onCompleteExit();
        return;
      }
      if (phase === 'descending') {
        options.onCompleteExit();
        return;
      }
      phase = 'ascending';
      ascentElapsedSec = 0;
      emitTelemetry(true);
    },
    setTouchMoveVector: (x: number, y: number) => {
      touchMoveX = clamp(x, -1, 1);
      touchMoveY = clamp(y, -1, 1);
    },
    addLookDelta: (dxPx: number, dyPx: number) => {
      if (phase !== 'surface') return;
      astronaut.yawRad -= dxPx * MARS_LOOK_SENSITIVITY_RAD;
      astronaut.pitchRad = clamp(
        astronaut.pitchRad - dyPx * MARS_LOOK_SENSITIVITY_RAD,
        -1.28,
        1.28
      );
    },
  };

  // Optional XR "Back to orbit" action chip for WebXR sessions
  const xrBackGeo = new THREE.PlaneGeometry(0.46, 0.14);
  const xrBackMat = new THREE.MeshBasicMaterial({
    color: 0x0f2a44,
    transparent: true,
    opacity: 0.85,
  });
  disposables.push(xrBackGeo, xrBackMat);
  const xrBackHit = new THREE.Mesh(xrBackGeo, xrBackMat);
  xrBackHit.visible = false;
  scene.add(xrBackHit);
  const _xrRaycaster = new THREE.Raycaster();

  const updateFrame: MarsSurfaceExperienceHandle['updateFrame'] = ({
    dtSec,
    isXrPresenting,
    xrRig,
  }) => {
    const dt = clamp(dtSec, 0, 0.05);
    edlClockSec += dt;

    let altM = 0;
    let atmosBlend = 1;

    if (phase === 'descending') {
      descentElapsedSec = Math.min(site.descentDurationSec, descentElapsedSec + dt);
      const sample = evaluateDescentProfile(
        descentElapsedSec,
        site.descentDurationSec,
        site.orbitAltitudeM
      );
      altM = sample.altitudeM;
      lastAltitudeM = sample.altitudeM;
      lastVerticalSpeedMs = evaluatePerseveranceEdlSpeedMs(sample.altitudeM);
      lastDescentProgress = sample.progress;

      const stage = evaluateMarsDescentStage(sample.progress);
      atmosBlend = smoothstep(58_000, 6_500, altM);

      // Smooth crossfade from real Jezero orbital Mars globe into radially feathered local terrain
      const terrainAlpha = smoothstep(site.blendAltitudeM * 1.1, site.blendAltitudeM * 0.18, altM);
      terrainMat.opacity = terrainAlpha;
      terrainMat.transparent = terrainAlpha < 0.99;
      terrainMat.depthWrite = terrainAlpha > 0.35;
      terrainShaderUniforms.uEdgeFeatherActive.value = 1 - smoothstep(0.65, 0.99, terrainAlpha);
      orbitalMat.opacity = 1 - terrainAlpha;
      orbitalGlobe.visible = terrainAlpha < 0.985;
      orbitalGlobe.position.set(
        0,
        -ORBITAL_PROXY_RADIUS_M - Math.max(12, Math.min(altM * 0.04, 1600)),
        0
      );

      // Camera swoops down along approach track toward Jezero landing pad
      let camX = SPAWN_POS.x + Math.sin(sample.progress * 1.4) * Math.min(sample.downrangeOffsetM * 0.02, 160);
      let camZ = SPAWN_POS.z + Math.min(sample.downrangeOffsetM * 0.12, 850) + (1 - sample.progress) * 18;
      let yawRad = 0.04;
      let pitchRad = -sample.pitchDownRad;
      if (isPhoneScreen()) {
        // Ease onto the rover framing while the sky crane lowers it.
        const view = phoneLandingView();
        const ease = smoothstep(0.72, 0.99, sample.progress);
        camX += (view.x - SPAWN_POS.x) * ease;
        camZ += (view.z - SPAWN_POS.z) * ease;
        yawRad += (view.yawRad - yawRad) * ease;
        pitchRad += (view.pitchRad - pitchRad) * ease;
      }
      const camY = marsGroundHeightAt(SPAWN_POS.x, SPAWN_POS.z) + site.eyeHeightM + Math.min(altM, 4200);

      options.camera.near = altM > 150 ? 1.5 : 0.15;
      options.camera.far = altM > 1800 ? 24000 : 12000;
      options.camera.updateProjectionMatrix();

      if (isXrPresenting) {
        xrRig.position.set(camX, camY - site.eyeHeightM, camZ);
      } else {
        options.camera.position.set(camX, camY, camZ);
        _euler.set(pitchRad, yawRad, 0, 'YXZ');
        _lookQuat.setFromEuler(_euler);
        options.camera.quaternion.copy(_lookQuat);
      }

      // EDL Stage 1: Entry plasma glow
      const showEntry = stage.id === 'entry';
      entryGlowMesh.visible = showEntry;
      if (showEntry) {
        const entryPulse = Math.sin(smoothstep(0, 0.34, sample.progress) * Math.PI);
        entryGlowMat.uniforms.uIntensity.value = 0.72 * entryPulse;
        entryGlowMat.uniforms.uTime.value = edlClockSec;
        _camForward.set(0, 0, -2.1).applyQuaternion(options.camera.quaternion);
        entryGlowMesh.position.copy(options.camera.position).add(_camForward);
        entryGlowMesh.quaternion.copy(options.camera.quaternion);
      }

      // EDL Stage 2: Supersonic parachute canopy visible overhead/ahead
      const showChute = stage.id === 'parachute';
      parachuteGroup.visible = showChute;
      if (showChute) {
        const chuteSway = Math.sin(edlClockSec * 1.8) * 0.09;
        parachuteGroup.position.set(
          camX + Math.sin(edlClockSec * 1.1) * 2.2,
          camY + 14.5,
          camZ - 18
        );
        parachuteGroup.rotation.set(0.32, edlClockSec * 0.08, chuteSway);
      }

      // EDL Stage 3: Sky crane hovering & lowering Perseverance on bridle lines
      const showCrane = stage.id === 'skycrane';
      skyCrane.group.visible = showCrane;
      skyCrane.dustRing.visible = showCrane && altM < 90;
      if (showCrane) {
        const craneProgress = smoothstep(0.72, 0.99, sample.progress);
        const roverDropOffset = (1 - craneProgress) * 6.5;
        rover.position.set(MARS_ROVER_POS.x, roverGroundY + roverDropOffset, MARS_ROVER_POS.z);
        skyCrane.group.position.set(
          MARS_ROVER_POS.x,
          roverGroundY + roverDropOffset + 7.2,
          MARS_ROVER_POS.z
        );
        for (const pMat of skyCrane.plumeMats) {
          pMat.opacity = 0.35 + Math.sin(edlClockSec * 38.0) * 0.12;
        }
        const dustAlpha = smoothstep(90, 6, altM) * 0.45;
        skyCrane.dustRingMat.opacity = dustAlpha;
        skyCrane.dustRing.position.set(MARS_ROVER_POS.x, roverGroundY + 0.08, MARS_ROVER_POS.z);
        const ringScale = 0.7 + smoothstep(90, 0, altM) * 2.4;
        skyCrane.dustRing.scale.set(ringScale, 1, ringScale);
      } else {
        rover.position.y = roverGroundY;
      }

      if (sample.progress >= 1) {
        phase = 'surface';
        entryGlowMesh.visible = false;
        parachuteGroup.visible = false;
        skyCrane.group.visible = false;
        skyCrane.dustRing.visible = false;
        rover.position.y = roverGroundY;
        applyLandingView();
        emitTelemetry(true);
      }
    } else if (phase === 'ascending') {
      ascentElapsedSec += dt;
      const t = clamp(ascentElapsedSec / ascentDurationSec, 0, 1);
      altM = site.orbitAltitudeM * Math.pow(t, 2.4);
      lastAltitudeM = altM;
      lastVerticalSpeedMs = altM / Math.max(0.1, ascentElapsedSec);
      atmosBlend = 1 - smoothstep(8_000, 60_000, altM);

      const terrainAlpha = 1 - smoothstep(800, 4800, altM);
      terrainMat.opacity = terrainAlpha;
      terrainMat.transparent = terrainAlpha < 0.99;
      terrainShaderUniforms.uEdgeFeatherActive.value = 1 - smoothstep(0.65, 0.99, terrainAlpha);
      orbitalMat.opacity = 1 - terrainAlpha;
      orbitalGlobe.visible = terrainAlpha < 0.985;
      orbitalGlobe.position.set(
        0,
        -ORBITAL_PROXY_RADIUS_M - Math.max(12, Math.min(altM * 0.04, 1600)),
        0
      );

      const camY = marsGroundHeightAt(astronaut.x, astronaut.z) + site.eyeHeightM + Math.min(altM, 4200);
      if (isXrPresenting) {
        xrRig.position.set(astronaut.x, camY - site.eyeHeightM, astronaut.z);
      } else {
        options.camera.position.set(astronaut.x, camY, astronaut.z);
        _euler.set(-0.2 - t * 0.5, astronaut.yawRad, 0, 'YXZ');
        options.camera.quaternion.setFromEuler(_euler);
      }

      if (t >= 1) {
        options.onCompleteExit();
        return;
      }
    } else {
      // Surface walking at eye height (1.7 m, horizon ~3.4 km)
      altM = 0;
      atmosBlend = 1;
      orbitalGlobe.visible = false;
      terrainMat.opacity = 1;
      terrainMat.transparent = false;
      terrainMat.depthWrite = true;
      terrainShaderUniforms.uEdgeFeatherActive.value = 0;
      entryGlowMesh.visible = false;
      parachuteGroup.visible = false;
      skyCrane.group.visible = false;
      skyCrane.dustRing.visible = false;
      rover.position.y = roverGroundY;

      if (
        landingView &&
        options.camera.aspect !== landingViewAspect &&
        astronaut.x === landingView.x &&
        astronaut.z === landingView.z &&
        astronaut.yawRad === landingView.yawRad &&
        astronaut.pitchRad === landingView.pitchRad
      ) {
        applyLandingView();
      }

      // Keyboard turn (Q/E or Left/Right) & look (R/F)
      const turnInput =
        (pressedCodes.has('KeyQ') || pressedCodes.has('ArrowLeft') ? 1 : 0) -
        (pressedCodes.has('KeyE') || pressedCodes.has('ArrowRight') ? 1 : 0);
      if (turnInput !== 0) {
        astronaut.yawRad += turnInput * MARS_KEY_TURN_RATE_RAD_S * dt;
      }
      const lookInput =
        (pressedCodes.has('KeyR') ? 1 : 0) - (pressedCodes.has('KeyF') ? 1 : 0);
      if (lookInput !== 0) {
        astronaut.pitchRad = clamp(
          astronaut.pitchRad + lookInput * MARS_KEY_LOOK_RATE_RAD_S * dt,
          -1.28,
          1.28
        );
      }

      // Walk input (WASD + Up/Down + touch thumbstick)
      const keyFwd =
        (pressedCodes.has('KeyW') || pressedCodes.has('ArrowUp') ? 1 : 0) -
        (pressedCodes.has('KeyS') || pressedCodes.has('ArrowDown') ? 1 : 0);
      const keyRight =
        (pressedCodes.has('KeyD') ? 1 : 0) - (pressedCodes.has('KeyA') ? 1 : 0);

      stepAstronautLocomotion(astronaut, {
        dtSec: dt,
        gravityMs2: site.gravityMs2,
        walkSpeedMs: LUNAR_WALK_SPEED_MS,
        jumpPushVelocityMs: LUNAR_BOUNCE_PUSH_MS,
        moveForward: clamp(keyFwd + touchMoveY, -1, 1),
        moveRight: clamp(keyRight + touchMoveX, -1, 1),
        jumpRequested: pendingBounce,
        walkableRadiusM: site.walkableRadiusM,
        lmCenter: MARS_ROVER_POS,
      });
      pendingBounce = false;

      const groundY = marsGroundHeightAt(astronaut.x, astronaut.z);
      const eyeY = groundY + site.eyeHeightM + astronaut.airborneOffsetM;

      options.camera.near = 0.15;
      options.camera.far = 9000;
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

    // Keep sky dome & shadow frustum centered near viewer
    skyDome.position.copy(options.camera.position);
    skyUniforms.uAtmosAlpha.value = atmosBlend;
    fog.density = baseFogDensity * atmosBlend;
    hemiLight.intensity = 0.12 + 0.72 * atmosBlend;

    sunLight.target.position.set(astronaut.x, roverGroundY, astronaut.z - 4);
    sunLight.position
      .copy(sunLight.target.position)
      .addScaledVector(sunDir, 90);

    telemetryAccumSec += dt;
    if (telemetryAccumSec >= 0.12) {
      telemetryAccumSec = 0;
      emitTelemetry();
    }
  };

  const raycastXrAction: MarsSurfaceExperienceHandle['raycastXrAction'] = (ray) => {
    if (!xrBackHit.visible) return null;
    xrBackHit.updateMatrixWorld(true);
    _xrRaycaster.ray.copy(ray);
    return _xrRaycaster.intersectObject(xrBackHit, false).length > 0
      ? 'back-to-orbit'
      : null;
  };

  const dispose = () => {
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('blur', onWindowBlur);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    }
    options.domElement.removeEventListener('pointerdown', onPointerDown);
    if (prevTabIndex === null) {
      options.domElement.removeAttribute?.('tabindex');
    } else {
      options.domElement.setAttribute?.('tabindex', prevTabIndex);
    }
    scene.clear();
    for (const d of disposables) {
      d.dispose();
    }
  };

  return {
    scene,
    commands,
    updateFrame,
    raycastXrAction,
    getCameraSnapshotForDebug: () => ({
      x: astronaut.x,
      y: marsGroundHeightAt(astronaut.x, astronaut.z) + site.eyeHeightM + astronaut.airborneOffsetM,
      z: astronaut.z,
      yawRad: astronaut.yawRad,
      pitchRad: astronaut.pitchRad,
      phase,
    }),
    dispose,
  };
}
