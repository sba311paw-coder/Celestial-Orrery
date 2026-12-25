import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { StarSystemData } from '../../data/systems';
import { formatCoordinatesLabel, getSurfaceSiteSpec } from '../../surface/surfaceSites';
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

const TITAN_PROBE_POS = { x: 0, z: 2.3, exclusionRadiusM: 1.05 };
const SPAWN_POS = { x: 0, z: 7.4 };
/** Relaxed low-gravity walk in Titan's 1.5-bar cold nitrogen air. */
export const TITAN_WALK_SPEED_MS = 1.05;
/** High, slow hop under 1.35 m/s² gravity (~2.8 m apex, noticeably higher than Moon's ~2.17 m). */
export const TITAN_JUMP_PUSH_MS = 2.75;
const TITAN_LOOK_SENSITIVITY_RAD = 0.0032;
const TITAN_KEY_TURN_RATE_RAD_S = 1.45;
const TITAN_KEY_LOOK_RATE_RAD_S = 1.1;
export const TITAN_PEBBLE_VARIANT_COUNT = 4;

export type TitanDescentStageId =
  | 'entry'
  | 'main-chute'
  | 'stabiliser-chute'
  | 'lower-descent'
  | 'touchdown';

export interface TitanDescentStageInfo {
  id: TitanDescentStageId;
  label: string;
}

/**
 * Representative ESA Huygens descent speed profile (14 January 2005):
 * high-altitude entry deceleration, main parachute (~155–115 km), smaller stabilising
 * parachute (~115 km to surface), clearing haze below 40 km, ~4.5 m/s touchdown.
 */
export const HUYGENS_EDL_SPEED_TABLE: ReadonlyArray<{ altitudeM: number; speedMs: number }> = [
  { altitudeM: 160_000, speedMs: 400 },
  { altitudeM: 155_000, speedMs: 90 },
  { altitudeM: 115_000, speedMs: 35 },
  { altitudeM: 60_000, speedMs: 12.5 },
  { altitudeM: 40_000, speedMs: 8.5 },
  { altitudeM: 20_000, speedMs: 6.2 },
  { altitudeM: 5_000, speedMs: 5.0 },
  { altitudeM: 0, speedMs: 4.5 },
];

/** Smoothly interpolates Huygens descent speed (m/s) for any altitude (m). */
export function evaluateHuygensEdlSpeedMs(altitudeM: number): number {
  const table = HUYGENS_EDL_SPEED_TABLE;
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

/** Maps altitude (m) to the real ESA Huygens EDL sequence by height. */
export function evaluateTitanDescentStage(altitudeM: number): TitanDescentStageInfo {
  const alt = Math.max(0, altitudeM);
  if (alt <= 0) return { id: 'touchdown', label: 'Touchdown' };
  if (alt <= 40_000) return { id: 'lower-descent', label: 'Lower descent · Clearing haze' };
  if (alt <= 115_000) return { id: 'stabiliser-chute', label: 'Stabiliser parachute' };
  if (alt <= 155_000) return { id: 'main-chute', label: 'Main parachute' };
  return { id: 'entry', label: 'Entry glow' };
}

/**
 * Titan-only piecewise time-to-altitude curve over ~40 s:
 * - Entry glow (160 -> 155 km): ~5 s
 * - Main parachute (155 -> 115 km): ~5 s
 * - Stabiliser parachute in upper haze (115 -> 40 km): ~5 s (~10 s total high-haze parachute stage)
 * - Lower descent under stabiliser chute (40 -> 0 km): ~25 s (bright highlands & dark channels below)
 */
export function evaluateTitanDescentAltitudeM(elapsedSec: number, durationSec: number): number {
  const dur = Math.max(1, durationSec);
  const t = clamp(elapsedSec / dur, 0, 1);
  const tEntryEnd = 5 / 40;
  const tMainEnd = 10 / 40;
  const tStabEnd = 15 / 40;
  if (t <= tEntryEnd) {
    const u = t / tEntryEnd;
    return 160_000 - (160_000 - 155_000) * (1 - Math.pow(1 - u, 1.3));
  }
  if (t <= tMainEnd) {
    const u = (t - tEntryEnd) / (tMainEnd - tEntryEnd);
    return 155_000 - (155_000 - 115_000) * u;
  }
  if (t <= tStabEnd) {
    const u = (t - tMainEnd) / (tStabEnd - tMainEnd);
    return 115_000 - (115_000 - 40_000) * u;
  }
  const u = (t - tStabEnd) / (1 - tStabEnd);
  return 40_000 * Math.pow(1 - u, 2.0);
}

/**
 * Camera height curve for the final Titan stretch (30..37 s -> 25 m hold -> 1.7 m eye):
 * Convex log-height descent to 25 m at 37 s, holds at 25 m until 38.4 s so touchdown
 * and dust cloud are clearly visible, then eases down to eye height by 40 s.
 */
export function evaluateTitanDescentCamY(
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
    return eyeY + Math.min(evaluateTitanDescentAltitudeM(elapsedSec, dur), 4200);
  }
  if (elapsedSec <= tHoldStart) {
    const startY = eyeY + Math.min(evaluateTitanDescentAltitudeM(tFinalStart, dur), 4200);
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

function mixVal(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function createSeededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Gentle flat damp-sand plain at the Huygens landing site with soft distant swells. */
export function titanGroundHeightAt(x: number, z: number): number {
  const padMask = smoothstep(7, 32, Math.hypot(x, z - 4.0));
  const undul =
    Math.sin(x * 0.015 + z * 0.011) * 0.55 +
    Math.cos(x * 0.005 - z * 0.018 + 0.5) * 1.45 +
    Math.sin(x * 0.042 + z * 0.036) * 0.14;
  const r = Math.hypot(x, z);
  const farSwell = r > 850 ? smoothstep(850, 3000, r) * (24 + Math.sin(x * 0.0018 + z * 0.0021) * 16) : 0;
  return undul * padMask + farSwell;
}

/** Builds smooth, indexed rounded water-ice pebble geometries (mostly 5–15 cm, pale grey-white). */
export function buildTitanPebbleGeometry(variantIndex: number): THREE.BufferGeometry {
  const v = ((variantIndex % TITAN_PEBBLE_VARIANT_COUNT) + TITAN_PEBBLE_VARIANT_COUNT) % TITAN_PEBBLE_VARIANT_COUNT;
  const raw = new THREE.IcosahedronGeometry(0.5, 2);
  raw.deleteAttribute('normal');
  raw.deleteAttribute('uv');
  const geo = mergeVertices(raw, 1e-4);
  raw.dispose();

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const phase = v * 1.73 + 0.4;
  const ax = [1.22, 1.38, 1.08, 1.3][v];
  const ay = [0.68, 0.56, 0.78, 0.62][v];
  const az = [0.96, 1.04, 1.24, 0.88][v];
  const topCol = new THREE.Color(0xc8c0b4);
  const baseCol = new THREE.Color(0x8e8375);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const len = Math.hypot(x, y, z) || 1;
    const ux = x / len;
    const uy = y / len;
    const uz = z / len;
    const wobble =
      1 +
      Math.sin(ux * 2.8 + phase) * Math.cos(uz * 2.4 - phase) * 0.08 +
      Math.cos(uy * 3.2 + ux * 2.1) * 0.04;
    let py = y * ay * wobble;
    if (py < -0.18 * ay) py = -0.18 * ay + (py + 0.18 * ay) * 0.35;
    pos.setXYZ(i, x * ax * wobble, py, z * az * wobble);

    tmp.copy(baseCol).lerp(topCol, smoothstep(0.08, 0.9, (uy + 1) * 0.5));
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

/** Damp, fine dark sand ground texture with organic grain and subtle moisture variation (no grid repeat). */
function createTitanSandTextures(maxAnisotropy: number): {
  colorMap: THREE.Texture;
  detailMap: THREE.Texture;
} {
  const size = 256;
  const canvas = makeCanvas(size, size);
  const dCanvas = makeCanvas(size, size);
  if (!canvas || !dCanvas) {
    const empty = new THREE.DataTexture(new Uint8Array([84, 58, 36, 255]), 1, 1);
    empty.needsUpdate = true;
    const emptyD = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
    emptyD.needsUpdate = true;
    return { colorMap: empty, detailMap: emptyD };
  }

  const rand = createSeededRandom(20050114);
  const ctx = canvas.getContext('2d');
  const dCtx = dCanvas.getContext('2d');
  if (ctx && dCtx) {
    const img = ctx.createImageData(size, size);
    const dImg = dCtx.createImageData(size, size);
    const twoPi = Math.PI * 2;
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        // Seamless tiling multi-frequency organic damp sand ripples + soft grit
        const w1 = Math.sin(u * twoPi * 2 + Math.cos(v * twoPi * 3) * 0.8) * 5;
        const w2 = Math.cos(v * twoPi * 5 - u * twoPi * 3) * 3.5;
        const w3 = Math.sin((u + v) * twoPi * 9) * 2;
        const grit = (rand() - 0.5) * 18;
        const speck = rand() > 0.965 ? 24 : 0; // occasional tiny bright ice grain
        const base = clamp((72 + w1 + w2 + w3 + grit + speck) | 0, 42, 134);
        const idx = (y * size + x) * 4;
        img.data[idx] = clamp(base + 18, 46, 152);
        img.data[idx + 1] = clamp(base + 2, 34, 132);
        img.data[idx + 2] = clamp(base - 14, 22, 110);
        img.data[idx + 3] = 255;

        const dv = clamp((128 + (w1 + w2 + w3) * 2.2 + grit * 1.1) | 0, 88, 172);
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
  colorMap.repeat.set(420, 420);
  colorMap.anisotropy = Math.min(8, maxAnisotropy || 1);

  const detailMap = new THREE.CanvasTexture(dCanvas);
  detailMap.wrapS = THREE.RepeatWrapping;
  detailMap.wrapT = THREE.RepeatWrapping;
  detailMap.anisotropy = Math.min(8, maxAnisotropy || 1);
  return { colorMap, detailMap };
}

/** Procedural below-40 km regional map: bright icy highlands with dark branching channels into a dark plain. */
function createTitanRegionalViewTexture(): THREE.Texture {
  const size = 256;
  const canvas = makeCanvas(size, size);
  if (!canvas) {
    const empty = new THREE.DataTexture(new Uint8Array([102, 72, 42, 255]), 1, 1);
    empty.needsUpdate = true;
    return empty;
  }
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0, '#c89c60'); // bright highland
    grad.addColorStop(0.55, '#9d723e');
    grad.addColorStop(1, '#4a331d'); // darker lowland plain
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Branching dark methane-carved drainage channels flowing from highlands to plain
    const rand = createSeededRandom(14012005);
    ctx.strokeStyle = 'rgba(42, 27, 14, 0.72)';
    ctx.lineCap = 'round';
    for (let b = 0; b < 9; b++) {
      let x = 24 + b * 26 + (rand() - 0.5) * 14;
      let y = rand() * 35;
      ctx.lineWidth = 1.6 + rand() * 1.4;
      ctx.beginPath();
      ctx.moveTo(x, y);
      while (y < size * 0.85) {
        x += (rand() - 0.5) * 16;
        y += 14 + rand() * 10;
        ctx.lineTo(x, y);
        if (rand() > 0.62) {
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + (rand() - 0.5) * 32, y + 18 + rand() * 14);
          ctx.lineWidth = Math.max(0.8, ctx.lineWidth * 0.68);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineWidth = 1.8;
        }
      }
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Simple procedural ESA Huygens probe (~1.3 m flat disc, front heat-shield gone, small top instruments). */
function buildHuygensProbe(disposables: Disposable[]): THREE.Group {
  const root = new THREE.Group();
  root.name = 'huygens_probe_procedural';

  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xc29349,
    roughness: 0.44,
    metalness: 0.62,
  });
  const silverMat = new THREE.MeshStandardMaterial({
    color: 0xa2a6aa,
    roughness: 0.48,
    metalness: 0.58,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x3b3530,
    roughness: 0.66,
    metalness: 0.48,
  });
  const lensMat = new THREE.MeshStandardMaterial({
    color: 0x161412,
    roughness: 0.16,
    metalness: 0.82,
  });
  disposables.push(goldMat, silverMat, darkMat, lensMat);

  // Main flat ~1.3 m wide instrument disc (front heat-shield jettisoned)
  const discGeo = new THREE.CylinderGeometry(0.65, 0.61, 0.24, 28);
  const rimGeo = new THREE.TorusGeometry(0.64, 0.032, 8, 28);
  rimGeo.rotateX(Math.PI / 2);
  const basePlateGeo = new THREE.CylinderGeometry(0.56, 0.48, 0.08, 24);
  const topDomeGeo = new THREE.CylinderGeometry(0.32, 0.46, 0.16, 20);
  const strutGeo = new THREE.BoxGeometry(0.032, 0.035, 0.58);
  const antGeo = new THREE.CylinderGeometry(0.015, 0.022, 0.34, 8);
  const portGeo = new THREE.CylinderGeometry(0.055, 0.06, 0.14, 12);
  portGeo.rotateX(Math.PI / 2);
  const sensorGeo = new THREE.BoxGeometry(0.14, 0.09, 0.14);
  disposables.push(discGeo, rimGeo, basePlateGeo, topDomeGeo, strutGeo, antGeo, portGeo, sensorGeo);

  const disc = new THREE.Mesh(discGeo, goldMat);
  disc.position.y = 0.20;
  root.add(disc);

  const rim = new THREE.Mesh(rimGeo, silverMat);
  rim.position.y = 0.28;
  root.add(rim);

  const basePlate = new THREE.Mesh(basePlateGeo, darkMat);
  basePlate.position.y = 0.05;
  root.add(basePlate);

  const topDome = new THREE.Mesh(topDomeGeo, silverMat);
  topDome.position.y = 0.38;
  root.add(topDome);

  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    const rib = new THREE.Mesh(strutGeo, darkMat);
    rib.position.set(Math.cos(a) * 0.32, 0.34, Math.sin(a) * 0.32);
    rib.rotation.y = a;
    root.add(rib);
  }

  // Small top instruments (antennas, atmospheric inlet, DISR optical head)
  const antL = new THREE.Mesh(antGeo, silverMat);
  antL.position.set(-0.22, 0.58, -0.14);
  antL.rotation.z = 0.12;
  root.add(antL);

  const antR = new THREE.Mesh(antGeo, silverMat);
  antR.position.set(0.24, 0.56, 0.12);
  antR.rotation.x = 0.1;
  root.add(antR);

  const box1 = new THREE.Mesh(sensorGeo, darkMat);
  box1.position.set(0.16, 0.46, -0.2);
  root.add(box1);

  const disr = new THREE.Mesh(portGeo, lensMat);
  disr.position.set(0, 0.24, 0.61);
  disr.rotation.x = 0.25;
  root.add(disr);

  return root;
}

interface BuiltChuteGroup {
  group: THREE.Group;
  canopyGeo: THREE.BufferGeometry;
  canopyMat: THREE.MeshStandardMaterial;
  lineDrop: number;
}

function buildChuteGroup(
  name: string,
  radius: number,
  lineDrop: number,
  colorHex: number,
  disposables: Disposable[]
): BuiltChuteGroup {
  const grp = new THREE.Group();
  grp.name = name;
  const chuteGeo = new THREE.SphereGeometry(radius, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.48);
  const chuteMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.86,
    side: THREE.DoubleSide,
  });
  const linePts: THREE.Vector3[] = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    linePts.push(new THREE.Vector3(Math.cos(a) * radius * 0.96, 0.15, Math.sin(a) * radius * 0.96));
    linePts.push(new THREE.Vector3(Math.cos(a) * 0.35, -lineDrop, Math.sin(a) * 0.35));
  }
  const lineGeo = new THREE.BufferGeometry().setFromPoints(linePts);
  const lineMat = new THREE.LineBasicMaterial({ color: 0xe8d9b8, transparent: true, opacity: 0.65 });
  disposables.push(chuteGeo, chuteMat, lineGeo, lineMat);
  grp.add(new THREE.Mesh(chuteGeo, chuteMat));
  grp.add(new THREE.LineSegments(lineGeo, lineMat));
  grp.visible = false;
  return { group: grp, canopyGeo: chuteGeo, canopyMat: chuteMat, lineDrop };
}

export interface TitanSurfaceExperienceOptions {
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

export interface TitanSurfaceExperienceHandle {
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
 * Isolated, lazy-loaded Titan Huygens landing & surface walk scene.
 * Thick orange haze with NO visible Sun disc, stars, or Saturn; dim soft even light
 * brightened for viewing; damp dark sand with rounded pale water-ice pebbles;
 * single Huygens probe handoff; ~40 s EDL with ~10 s parachute stages.
 */
export function createTitanSurfaceExperience(
  options: TitanSurfaceExperienceOptions
): TitanSurfaceExperienceHandle {
  const site = getSurfaceSiteSpec('titan');
  const disposables: Disposable[] = [];
  const scene = new THREE.Scene();
  scene.name = 'titan_huygens_surface_scene';

  const horizonColor = new THREE.Color(site.skyHorizonHex ?? 0xb97128);
  const surfaceFogColor = horizonColor.clone();
  const upperHazeFogColor = new THREE.Color(0xd18a38);
  const baseFogDensity = site.fogDensity ?? 0.00058;
  const fog = new THREE.FogExp2(surfaceFogColor.getHex(), 0);
  scene.fog = fog;
  scene.background = new THREE.Color(0x050301);

  // Thick orange haze sky dome (NO Sun disc, NO stars, NO Saturn)
  const skyUniforms = {
    uZenithColor: { value: new THREE.Color(site.skyZenithHex ?? 0x6b3a12) },
    uHorizonColor: { value: horizonColor.clone() },
    uUpperHazeColor: { value: upperHazeFogColor.clone() },
    uAtmosAlpha: { value: 0.0 },
    uUpperHazeMix: { value: 0.0 },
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
      uniform vec3 uUpperHazeColor;
      uniform float uAtmosAlpha;
      uniform float uUpperHazeMix;
      varying vec3 vDir;
      void main() {
        float elev = clamp(normalize(vDir).y, 0.0, 1.0);
        vec3 surfaceSky = mix(uHorizonColor, uZenithColor, pow(elev, 0.65));
        vec3 hazeSky = mix(surfaceSky, uUpperHazeColor, clamp(uUpperHazeMix, 0.0, 1.0));
        vec3 spaceCol = vec3(0.015, 0.01, 0.006);
        gl_FragColor = vec4(mix(spaceCol, hazeSky, clamp(uAtmosAlpha, 0.0, 1.0)), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  disposables.push(skyGeo, skyMat);
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.name = 'titan_overcast_sky_dome';
  skyDome.frustumCulled = false;
  scene.add(skyDome);

  // Very dim, soft, even overcast light brightened for viewing (no sharp shadows)
  const ambientFill = new THREE.AmbientLight(0xd99247, 0.55);
  scene.add(ambientFill);
  const hemiLight = new THREE.HemisphereLight(0xe8a04c, 0x6f4a28, 1.35);
  scene.add(hemiLight);
  const topFill = new THREE.DirectionalLight(0xf0ad5d, 0.25);
  topFill.position.set(0, 60, 0);
  topFill.castShadow = false;
  scene.add(topFill);

  // Orbital proxy Titan globe textured with existing public/nasa/maps/titan.jpg
  let titanOrbitalTex: THREE.Texture;
  if (typeof document !== 'undefined') {
    titanOrbitalTex = new THREE.TextureLoader().load(site.globalMapUrl, (loaded) => {
      capTextureForDevice(loaded);
    });
  } else {
    titanOrbitalTex = new THREE.DataTexture(new Uint8Array([196, 136, 68, 255]), 1, 1);
    titanOrbitalTex.needsUpdate = true;
  }
  titanOrbitalTex.colorSpace = THREE.SRGBColorSpace;
  titanOrbitalTex.generateMipmaps = true;
  titanOrbitalTex.anisotropy = Math.min(8, options.maxAnisotropy || 1);
  disposables.push(titanOrbitalTex);

  const ORBITAL_PROXY_RADIUS_M = 3200;
  const orbitalGeo = new THREE.SphereGeometry(ORBITAL_PROXY_RADIUS_M, 48, 36);
  const orbitalMat = new THREE.MeshStandardMaterial({
    map: titanOrbitalTex,
    emissive: new THREE.Color(0x5a3a18),
    emissiveMap: titanOrbitalTex,
    emissiveIntensity: 0.42,
    roughness: 0.94,
    metalness: 0.0,
    transparent: true,
    opacity: 1,
  });
  disposables.push(orbitalGeo, orbitalMat);
  const orbitalGlobe = new THREE.Mesh(orbitalGeo, orbitalMat);
  orbitalGlobe.name = 'titan_orbital_globe';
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

  // Below-40 km regional highland & dark branching channels overlay
  const regionalTex = createTitanRegionalViewTexture();
  const regionalGeo = new THREE.PlaneGeometry(8800, 8800);
  regionalGeo.rotateX(-Math.PI / 2);
  const regionalMat = new THREE.MeshBasicMaterial({
    map: regionalTex,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  disposables.push(regionalTex, regionalGeo, regionalMat);
  const regionalPlane = new THREE.Mesh(regionalGeo, regionalMat);
  regionalPlane.name = 'titan_regional_channels_plane';
  regionalPlane.position.y = -18;
  regionalPlane.visible = false;
  scene.add(regionalPlane);

  // Damp fine dark sand terrain patch
  const { colorMap: sandColorMap, detailMap: sandDetailMap } =
    createTitanSandTextures(options.maxAnisotropy);
  disposables.push(sandColorMap, sandDetailMap);

  const segs = options.isSoftwareGl ? 64 : 112;
  const terrainGeo = new THREE.PlaneGeometry(site.patchSizeM, site.patchSizeM, segs, segs);
  terrainGeo.rotateX(-Math.PI / 2);
  const tPos = terrainGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < tPos.count; i++) {
    tPos.setY(i, titanGroundHeightAt(tPos.getX(i), tPos.getZ(i)));
  }
  terrainGeo.computeVertexNormals();

  const terrainShaderUniforms = {
    uDetailMap: { value: sandDetailMap },
    uEdgeFeatherActive: { value: 1.0 },
  };
  const terrainMat = new THREE.MeshStandardMaterial({
    map: sandColorMap,
    bumpMap: sandDetailMap,
    bumpScale: 0.035,
    roughness: 0.88,
    metalness: 0.03,
    transparent: true,
    opacity: 0,
  });
  terrainMat.onBeforeCompile = (shader) => {
    shader.uniforms.uDetailMap = terrainShaderUniforms.uDetailMap;
    shader.uniforms.uEdgeFeatherActive = terrainShaderUniforms.uEdgeFeatherActive;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vTitanWorldPos;`)
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>\nvTitanWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nuniform sampler2D uDetailMap;\nuniform float uEdgeFeatherActive;\nvarying vec3 vTitanWorldPos;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 wp = vTitanWorldPos.xz;
        vec2 r1 = vec2(wp.x * 0.81 - wp.y * 0.59, wp.x * 0.59 + wp.y * 0.81) * 0.068;
        vec2 r2 = vec2(wp.x * 0.94 + wp.y * 0.34, -wp.x * 0.34 + wp.y * 0.94) * 0.017;
        float mMacro = texture2D(uDetailMap, r1).r - 0.5;
        float mBroad = texture2D(uDetailMap, r2).r - 0.5;
        diffuseColor.rgb *= clamp(1.0 + mMacro * 0.14 + mBroad * 0.10, 0.86, 1.14);`
      )
      .replace(
        '#include <dithering_fragment>',
        `if (uEdgeFeatherActive > 0.01) {
          float r = length(vTitanWorldPos.xz);
          gl_FragColor.a *= mix(1.0, 1.0 - smoothstep(2200.0, 4200.0, r), uEdgeFeatherActive);
        }
        #include <dithering_fragment>`
      );
  };
  disposables.push(terrainGeo, terrainMat);
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  scene.add(terrainMesh);

  // Many rounded pale water-ice pebbles (mostly 5–15 cm, matching Huygens photo)
  const pebbleGeos: THREE.BufferGeometry[] = [];
  const pebbleMinYs: number[] = [];
  for (let v = 0; v < TITAN_PEBBLE_VARIANT_COUNT; v++) {
    const pg = buildTitanPebbleGeometry(v);
    pebbleGeos.push(pg);
    pebbleMinYs.push(pg.boundingBox!.min.y);
    disposables.push(pg);
  }
  const pebbleMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.72,
    metalness: 0.02,
  });
  disposables.push(pebbleMat);

  const pebbleCount = options.isSoftwareGl ? 180 : 420;
  const vMats: THREE.Matrix4[][] = Array.from({ length: TITAN_PEBBLE_VARIANT_COUNT }, () => []);
  const vCols: THREE.Color[][] = Array.from({ length: TITAN_PEBBLE_VARIANT_COUNT }, () => []);
  const dummy = new THREE.Object3D();
  const pRand = createSeededRandom(192341057);
  const tints = [0xd4cbbc, 0xc4b8a6, 0xe0d7c9, 0xb6a895];
  let placed = 0;
  let attempts = 0;
  while (placed < pebbleCount && attempts < pebbleCount * 8) {
    attempts++;
    const dist = 0.9 + Math.pow(pRand(), 1.65) * 42;
    const ang = pRand() * Math.PI * 2;
    const rx = Math.cos(ang) * dist;
    const rz = Math.sin(ang) * dist + 3.2;
    if (Math.hypot(rx - TITAN_PROBE_POS.x, rz - TITAN_PROBE_POS.z) < 0.95) continue;
    const vIdx = placed % TITAN_PEBBLE_VARIANT_COUNT;
    // Mostly 5–15 cm rounded cobbles with a few larger ~22 cm stones
    const size = 0.055 + Math.pow(pRand(), 1.6) * 0.16;
    const gy = titanGroundHeightAt(rx, rz);
    dummy.position.set(rx, gy - pebbleMinYs[vIdx] * size - size * 0.12, rz);
    dummy.rotation.set((pRand() - 0.5) * 0.25, pRand() * Math.PI * 2, (pRand() - 0.5) * 0.25);
    dummy.scale.set(size * (0.9 + pRand() * 0.3), size, size * (0.9 + pRand() * 0.3));
    dummy.updateMatrix();
    vMats[vIdx].push(dummy.matrix.clone());
    vCols[vIdx].push(new THREE.Color(tints[Math.floor(pRand() * tints.length)]));
    placed++;
  }
  for (let v = 0; v < TITAN_PEBBLE_VARIANT_COUNT; v++) {
    const mats = vMats[v];
    if (mats.length === 0) continue;
    const mesh = new THREE.InstancedMesh(pebbleGeos[v], pebbleMat, mats.length);
    mesh.name = `titan_ice_pebbles_${v}`;
    for (let i = 0; i < mats.length; i++) {
      mesh.setMatrixAt(i, mats[i]);
      mesh.setColorAt(i, vCols[v][i]);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    scene.add(mesh);
  }

  terrainMesh.updateMatrixWorld(true);
  const _terrainRaycaster = new THREE.Raycaster();
  const _rayOrigin = new THREE.Vector3();
  const _rayDown = new THREE.Vector3(0, -1, 0);
  const sampleTerrainMeshHeight = (x: number, z: number): number => {
    _rayOrigin.set(x, 200, z);
    _terrainRaycaster.set(_rayOrigin, _rayDown);
    const hits = _terrainRaycaster.intersectObject(terrainMesh, false);
    return hits.length > 0 ? hits[0].point.y : titanGroundHeightAt(x, z);
  };
  const sampleMaxTerrainMeshHeight = (cx: number, cz: number, radiusM: number, rimSamples = 8): number => {
    let maxY = sampleTerrainMeshHeight(cx, cz);
    for (let i = 0; i < rimSamples; i++) {
      const a = (i / rimSamples) * Math.PI * 2;
      const y = sampleTerrainMeshHeight(cx + Math.cos(a) * radiusM, cz + Math.sin(a) * radiusM);
      if (y > maxY) maxY = y;
    }
    return maxY;
  };

  // Grounded Huygens probe (hidden until touchdown so only one probe is ever visible)
  const probeGroundY = sampleMaxTerrainMeshHeight(TITAN_PROBE_POS.x, TITAN_PROBE_POS.z, 0.65, 8);
  const probe = buildHuygensProbe(disposables);
  probe.rotation.y = 0.35;
  probe.updateMatrixWorld(true);
  const probeLocalMinY = new THREE.Box3().setFromObject(probe).min.y;
  probe.position.set(TITAN_PROBE_POS.x, probeGroundY - probeLocalMinY, TITAN_PROBE_POS.z);
  probe.visible = false;
  scene.add(probe);

  // Subtle soft contact darkening strictly under the 1.3 m Huygens disc
  let aoMesh: THREE.Mesh | null = null;
  const aoCanvas = makeCanvas(64, 64);
  if (aoCanvas) {
    const aoCtx = aoCanvas.getContext('2d');
    if (aoCtx) {
      const grad = aoCtx.createRadialGradient(32, 32, 4, 32, 32, 30);
      grad.addColorStop(0, 'rgba(18, 12, 6, 0.24)');
      grad.addColorStop(0.55, 'rgba(18, 12, 6, 0.08)');
      grad.addColorStop(1, 'rgba(18, 12, 6, 0.0)');
      aoCtx.fillStyle = grad;
      aoCtx.fillRect(0, 0, 64, 64);
    }
    const aoTex = new THREE.CanvasTexture(aoCanvas);
    const aoGeo = new THREE.PlaneGeometry(1.55, 1.55);
    aoGeo.rotateX(-Math.PI / 2);
    const aoMat = new THREE.MeshBasicMaterial({
      map: aoTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.9,
    });
    disposables.push(aoTex, aoGeo, aoMat);
    aoMesh = new THREE.Mesh(aoGeo, aoMat);
    aoMesh.position.set(TITAN_PROBE_POS.x, probeGroundY + 0.02, TITAN_PROBE_POS.z);
    aoMesh.visible = false;
    scene.add(aoMesh);
  }

  // Entry plasma glow (above 155 km)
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
        vec3 col = mix(vec3(1.0,0.58,0.16), vec3(1.0,0.9,0.58), smoothstep(0.55,0.92,r));
        gl_FragColor = vec4(col*(0.85+0.15*sin(uTime*18.0+c.x*6.0)), ring*uIntensity);
      }
    `,
  });
  disposables.push(entryGlowGeo, entryGlowMat);
  const entryGlowMesh = new THREE.Mesh(entryGlowGeo, entryGlowMat);
  entryGlowMesh.visible = false;
  scene.add(entryGlowMesh);

  // Main parachute (155–115 km) and smaller stabilising parachute (115 km–touchdown)
  const STAB_CHUTE_RADIUS = 3.4;
  const STAB_CHUTE_LINE_LEN = 7.6;
  const mainChuteBuilt = buildChuteGroup('titan_main_parachute', 8.3, 14.0, 0xe8d7ad, disposables);
  const stabChuteBuilt = buildChuteGroup('titan_stabiliser_parachute', STAB_CHUTE_RADIUS, STAB_CHUTE_LINE_LEN, 0xdcc591, disposables);
  const mainChuteGroup = mainChuteBuilt.group;
  const stabiliserChuteGroup = stabChuteBuilt.group;
  scene.add(mainChuteGroup);
  scene.add(stabiliserChuteGroup);

  // First contact spot (~0.35 m short along -X so slide/tilt read side-on from hold camera)
  const SLIDE_DIST_M = 0.35;
  const CONTACT_POS = { x: TITAN_PROBE_POS.x - SLIDE_DIST_M, z: TITAN_PROBE_POS.z };
  const contactGroundY = sampleTerrainMeshHeight(CONTACT_POS.x, CONTACT_POS.z);
  const probeRestPos = {
    x: TITAN_PROBE_POS.x,
    y: probeGroundY - probeLocalMinY,
    z: TITAN_PROBE_POS.z,
  };
  const probeRestRotY = probe.rotation.y;

  // Small soft dark impact dent decal (~0.5 m wide) at first contact spot
  let dentMesh: THREE.Mesh | null = null;
  let dentMat: THREE.MeshBasicMaterial | null = null;
  const dentCanvas = makeCanvas(64, 64);
  if (dentCanvas) {
    const dCtx = dentCanvas.getContext('2d');
    if (dCtx) {
      const grad = dCtx.createRadialGradient(32, 32, 5, 32, 32, 29);
      grad.addColorStop(0, 'rgba(16, 10, 5, 0.38)');
      grad.addColorStop(0.55, 'rgba(12, 8, 4, 0.45)');
      grad.addColorStop(0.82, 'rgba(30, 20, 10, 0.2)');
      grad.addColorStop(1, 'rgba(30, 20, 10, 0.0)');
      dCtx.fillStyle = grad;
      dCtx.fillRect(0, 0, 64, 64);
    }
    const dentTex = new THREE.CanvasTexture(dentCanvas);
    const dentGeo = new THREE.PlaneGeometry(0.52, 0.52);
    dentGeo.rotateX(-Math.PI / 2);
    dentMat = new THREE.MeshBasicMaterial({
      map: dentTex,
      transparent: true,
      depthWrite: false,
      opacity: 0,
    });
    disposables.push(dentTex, dentGeo, dentMat);
    dentMesh = new THREE.Mesh(dentGeo, dentMat);
    dentMesh.name = 'titan_impact_dent';
    dentMesh.position.set(CONTACT_POS.x, Math.max(contactGroundY, probeGroundY) + 0.016, CONTACT_POS.z);
    dentMesh.visible = false;
    scene.add(dentMesh);
  }

  // Fluffy organic touchdown dust cloud (18 camera-facing puffs, 1 draw call, lingers ~4 s)
  const DUST_PUFF_COUNT = 18;
  const DUST_DURATION_SEC = 4.0;
  const dustRand = createSeededRandom(20050115);
  const dustPosArr = new Float32Array(DUST_PUFF_COUNT * 3);
  const dustSizeArr = new Float32Array(DUST_PUFF_COUNT);
  const dustSeeds: Array<{ cos: number; sin: number; maxR: number; maxH: number; baseSize: number }> = [];
  for (let i = 0; i < DUST_PUFF_COUNT; i++) {
    const ang = (i / DUST_PUFF_COUNT) * Math.PI * 2 + (dustRand() - 0.5) * 0.3;
    dustSeeds.push({
      cos: Math.cos(ang),
      sin: Math.sin(ang),
      maxR: 2.8 + dustRand() * 0.9,
      maxH: 1.05 + dustRand() * 0.95,
      baseSize: 1.7 + dustRand() * 1.3,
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
      uScale: { value: 440 },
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
        float soft = smoothstep(1.0, 0.14, r);
        // Dull brown-grey Titan organic haze/dust puffs
        vec3 col = mix(vec3(0.30, 0.23, 0.16), vec3(0.47, 0.38, 0.27), soft);
        gl_FragColor = vec4(col, soft * soft * uOpacity);
      }
    `,
  });
  disposables.push(dustGeo, dustMat);
  const dustMesh = new THREE.Points(dustGeo, dustMat);
  dustMesh.name = 'titan_touchdown_dust';
  dustMesh.position.set(CONTACT_POS.x, Math.max(contactGroundY, probeGroundY), CONTACT_POS.z);
  dustMesh.frustumCulled = false;
  dustMesh.visible = false;
  scene.add(dustMesh);

  // Collapsed stabiliser parachute lying ~4 m downwind after touchdown
  // Clones canopy geometry once at build time to add soft fabric folds/wrinkles; reuses canopyMat.
  const COLLAPSED_CHUTE_POS = { x: TITAN_PROBE_POS.x + 3.6, z: TITAN_PROBE_POS.z - 1.6 };
  const COLLAPSED_CHUTE_REST_Y = sampleMaxTerrainMeshHeight(
    COLLAPSED_CHUTE_POS.x,
    COLLAPSED_CHUTE_POS.z,
    1.55,
    8
  );
  const COLLAPSE_DURATION_SEC = 2.5;
  const foldedCanopyGeo = stabChuteBuilt.canopyGeo.clone();
  const fcPos = foldedCanopyGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < fcPos.count; i++) {
    const x = fcPos.getX(i);
    const y = fcPos.getY(i);
    const z = fcPos.getZ(i);
    const r = Math.hypot(x, z);
    const rNorm = clamp(r / STAB_CHUTE_RADIUS, 0, 1);
    const ang = Math.atan2(z, x);
    // 3 soft fabric ridges plus low organic ripples (keeps rim height modest)
    const ridges = Math.pow(Math.abs(Math.sin(ang * 1.5 + 0.45)), 0.7) * 0.65;
    const ripples = Math.sin(x * 1.45 + z * 1.15) * 0.22 + Math.cos(ang * 5.0 - rNorm * 3.0) * 0.14;
    const foldLift = (ridges + ripples) * (0.25 + 0.75 * rNorm);
    fcPos.setY(i, y + foldLift);
    fcPos.setX(i, x * (1 + Math.sin(ang * 3.0 + 0.2) * 0.06 * rNorm));
    fcPos.setZ(i, z * (1 + Math.cos(ang * 2.0 - 0.3) * 0.07 * rNorm));
  }
  foldedCanopyGeo.computeVertexNormals();
  foldedCanopyGeo.computeBoundingBox();
  disposables.push(foldedCanopyGeo);

  const collapsedChuteGroup = new THREE.Group();
  collapsedChuteGroup.name = 'titan_collapsed_parachute';
  collapsedChuteGroup.position.set(
    COLLAPSED_CHUTE_POS.x,
    COLLAPSED_CHUTE_REST_Y,
    COLLAPSED_CHUTE_POS.z
  );
  const collapsedCanopy = new THREE.Mesh(foldedCanopyGeo, stabChuteBuilt.canopyMat);
  collapsedChuteGroup.add(collapsedCanopy);

  const COLLAPSED_LINE_COUNT = 6;
  const COLLAPSED_LINE_SEGS = 4;
  const collapsedLinePosArr = new Float32Array(COLLAPSED_LINE_COUNT * COLLAPSED_LINE_SEGS * 2 * 3);
  const collapsedLineGeo = new THREE.BufferGeometry();
  collapsedLineGeo.setAttribute('position', new THREE.BufferAttribute(collapsedLinePosArr, 3));
  const collapsedLineMat = new THREE.LineBasicMaterial({
    color: 0xe8d9b8,
    transparent: true,
    opacity: 0.62,
  });
  disposables.push(collapsedLineGeo, collapsedLineMat);
  const collapsedLines = new THREE.LineSegments(collapsedLineGeo, collapsedLineMat);
  collapsedChuteGroup.add(collapsedLines);
  collapsedChuteGroup.visible = false;
  scene.add(collapsedChuteGroup);

  const _cBox = new THREE.Box3();
  const _cStart = new THREE.Vector3();
  const _cEnd = new THREE.Vector3();
  const _cPrev = new THREE.Vector3();
  const _cCur = new THREE.Vector3();
  const _cEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  const probeTopWorldY = probeRestPos.y + 0.44;
  const applyCollapsedChutePose = (progress: number) => {
    const t = clamp(progress, 0, 1);
    const uHoriz = 1 - Math.pow(1 - t, 3);
    const uVert = smoothstep(0, 1, t);
    const uFlat = smoothstep(0.15, 1, t);

    const startLocalX = CONTACT_POS.x - COLLAPSED_CHUTE_POS.x;
    const startLocalY = probeRestPos.y + STAB_CHUTE_LINE_LEN + 0.52 - COLLAPSED_CHUTE_REST_Y;
    const startLocalZ = CONTACT_POS.z - COLLAPSED_CHUTE_POS.z;

    const sx = mixVal(1.0, 0.46, uFlat);
    const sy = mixVal(1.0, 0.085, smoothstep(0.2, 1, t));
    const sz = mixVal(1.0, 0.41, uFlat);
    collapsedCanopy.scale.set(sx, sy, sz);

    const rx = mixVal(0, 0.04, t) + Math.sin(t * Math.PI) * 0.16;
    const ry = mixVal(0, 0.55, uHoriz);
    const rz = mixVal(0, -0.06, t) - Math.sin(t * Math.PI) * 0.52;
    collapsedCanopy.rotation.set(rx, ry, rz);

    // Compute exact local resting height so no part of the canopy drops below the ground
    collapsedCanopy.position.set(0, 0, 0);
    collapsedCanopy.updateMatrixWorld(true);
    collapsedChuteGroup.updateMatrixWorld(true);
    _cBox.setFromObject(collapsedCanopy);
    const worldMinYAtZero = _cBox.min.y;
    const minLocalYForTerrain = COLLAPSED_CHUTE_REST_Y - worldMinYAtZero + 0.008;

    const cx = mixVal(startLocalX, 0, uHoriz);
    const cz = mixVal(startLocalZ, 0, uHoriz);
    const rawCy = mixVal(startLocalY, minLocalYForTerrain, uVert);
    const groundHere = sampleTerrainMeshHeight(
      COLLAPSED_CHUTE_POS.x + cx,
      COLLAPSED_CHUTE_POS.z + cz
    );
    const cyFloor = Math.max(COLLAPSED_CHUTE_REST_Y, groundHere) - worldMinYAtZero + 0.008;
    collapsedCanopy.position.set(cx, Math.max(rawCy, cyFloor), cz);
    collapsedCanopy.updateMatrixWorld(true);

    // Update slack lines running from the canopy rim to the probe top, clamped above terrain
    const attr = collapsedLineGeo.attributes.position as THREE.BufferAttribute;
    const sag = mixVal(0.02, 0.2, t);
    let ptr = 0;
    for (let i = 0; i < COLLAPSED_LINE_COUNT; i++) {
      const a = (i / COLLAPSED_LINE_COUNT) * Math.PI * 2 + 0.3;
      _cStart.set(
        Math.cos(a) * STAB_CHUTE_RADIUS * 0.96,
        0.22,
        Math.sin(a) * STAB_CHUTE_RADIUS * 0.96
      );
      collapsedCanopy.localToWorld(_cStart);
      _cStart.sub(collapsedChuteGroup.position);

      _cEnd.set(
        probeRestPos.x + Math.cos(a) * 0.34 - COLLAPSED_CHUTE_POS.x,
        probeTopWorldY - COLLAPSED_CHUTE_REST_Y,
        probeRestPos.z + Math.sin(a) * 0.34 - COLLAPSED_CHUTE_POS.z
      );

      for (let s = 0; s < COLLAPSED_LINE_SEGS; s++) {
        const f0 = s / COLLAPSED_LINE_SEGS;
        const f1 = (s + 1) / COLLAPSED_LINE_SEGS;
        _cPrev.lerpVectors(_cStart, _cEnd, f0);
        _cCur.lerpVectors(_cStart, _cEnd, f1);
        _cPrev.y -= Math.sin(f0 * Math.PI) * sag;
        _cCur.y -= Math.sin(f1 * Math.PI) * sag;

        const g0 = sampleTerrainMeshHeight(
          COLLAPSED_CHUTE_POS.x + _cPrev.x,
          COLLAPSED_CHUTE_POS.z + _cPrev.z
        );
        const g1 = sampleTerrainMeshHeight(
          COLLAPSED_CHUTE_POS.x + _cCur.x,
          COLLAPSED_CHUTE_POS.z + _cCur.z
        );
        const minY0 = Math.max(COLLAPSED_CHUTE_REST_Y, g0) - COLLAPSED_CHUTE_REST_Y + 0.02;
        const minY1 = Math.max(COLLAPSED_CHUTE_REST_Y, g1) - COLLAPSED_CHUTE_REST_Y + 0.02;
        if (_cPrev.y < minY0) _cPrev.y = minY0;
        if (_cCur.y < minY1) _cCur.y = minY1;

        attr.setXYZ(ptr++, _cPrev.x, _cPrev.y, _cPrev.z);
        attr.setXYZ(ptr++, _cCur.x, _cCur.y, _cCur.z);
      }
    }
    attr.needsUpdate = true;
    collapsedLineGeo.computeBoundingBox();
    collapsedLineGeo.computeBoundingSphere();
  };
  applyCollapsedChutePose(1);

  // Single falling Huygens probe hung beneath whichever parachute is active
  const descentProbe = buildHuygensProbe(disposables);
  descentProbe.name = 'titan_descent_probe';
  descentProbe.scale.setScalar(1.45);
  descentProbe.visible = false;
  scene.add(descentProbe);
  const _lineAnchor = new THREE.Vector3();
  const _chuteOffset = new THREE.Vector3();

  // ESA Huygens post-touchdown dynamics (Schröder et al. 2012):
  // ~0.1 m bounce, 0.35 m slide tilted ~10 deg, 5 shrinking wobbles over ~10 s.
  const TOUCHDOWN_MOTION_SEC = 10.0;
  const TILT_MAX_RAD = (10 * Math.PI) / 180;
  const applyProbeTouchdownPose = (elapsedSec: number) => {
    if (elapsedSec >= TOUCHDOWN_MOTION_SEC) {
      probe.position.set(probeRestPos.x, probeRestPos.y, probeRestPos.z);
      probe.rotation.set(0, probeRestRotY, 0);
      if (aoMesh) aoMesh.position.set(probeRestPos.x, probeGroundY + 0.02, probeRestPos.z);
      return;
    }
    const t = Math.max(0, elapsedSec);
    let px = CONTACT_POS.x;
    let py = probeRestPos.y;
    let rotZ = 0;

    if (t < 0.38) {
      // Single small ~0.1 m bounce immediately after first contact
      const u = t / 0.38;
      py = probeRestPos.y + 0.1 * Math.sin(u * Math.PI);
      px = mixVal(CONTACT_POS.x, CONTACT_POS.x + 0.08, u);
      rotZ = -TILT_MAX_RAD * 0.45 * u;
    } else if (t < 1.2) {
      // Slide remaining distance to final rest spot, leaning ~10 deg in direction of motion (+X)
      const u = (t - 0.38) / (1.2 - 0.38);
      const easeSlide = 1 - Math.pow(1 - u, 2);
      px = mixVal(CONTACT_POS.x + 0.08, probeRestPos.x, easeSlide);
      rotZ = mixVal(-TILT_MAX_RAD * 0.45, -TILT_MAX_RAD, smoothstep(0, 1, u));
    } else {
      // Five rocking oscillations at the rest spot, each halving in amplitude
      const u = clamp((t - 1.2) / (TOUCHDOWN_MOTION_SEC - 1.2), 0, 1);
      px = probeRestPos.x;
      const decay = Math.pow(0.5, u * 5) * (1 - smoothstep(0.88, 1.0, u));
      rotZ = -TILT_MAX_RAD * Math.cos(u * 5 * Math.PI * 2) * decay;
    }

    probe.position.set(px, py, probeRestPos.z);
    probe.rotation.set(0, probeRestRotY, rotZ);
    if (aoMesh) aoMesh.position.set(px, probeGroundY + 0.02, probeRestPos.z);
  };

  const astronaut = createInitialAstronautState(SPAWN_POS.x, SPAWN_POS.z, 0.0, 0.02);
  let phase: 'descending' | 'surface' | 'ascending' = 'descending';
  let descentElapsedSec = 0;
  let visualTouchdownDone = false;
  let touchdownElapsedSec = -1;
  let dustElapsedSec = -1;
  let collapseElapsedSec = -1;
  let ascentElapsedSec = 0;
  const ascentDurationSec = 4.2;
  let lastAltitudeM = site.orbitAltitudeM;
  let lastVerticalSpeedMs = 0;
  let lastDescentProgress = 0;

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
    astronaut.yawRad -= dx * TITAN_LOOK_SENSITIVITY_RAD;
    astronaut.pitchRad = clamp(astronaut.pitchRad - dy * TITAN_LOOK_SENSITIVITY_RAD, -1.28, 1.28);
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
    const stageInfo = evaluateTitanDescentStage(phase === 'surface' ? 0 : lastAltitudeM);
    const probeDist = Math.max(0, Math.hypot(astronaut.x - TITAN_PROBE_POS.x, astronaut.z - TITAN_PROBE_POS.z) - 0.65);
    options.onTelemetry({
      siteId: 'titan',
      siteLabel: `${site.siteName} · ${site.bodyName}`,
      coordinatesLabel,
      landingDateLabel: site.landingDateLabel,
      attributionLine: site.attributionLine,
      phase,
      altitudeM: phase === 'surface' ? 0 : lastAltitudeM,
      verticalSpeedMs: phase === 'surface' ? 0 : lastVerticalSpeedMs,
      descentProgress: lastDescentProgress,
      distanceWalkedM: astronaut.distanceWalkedM,
      landerDistanceM: probeDist,
      sunElevationDeg: 0,
      sunAzimuthDeg: 0,
      earthLitFraction: 0,
      moonLitFraction: 0,
      isAirborne: !astronaut.grounded,
      starsVisible: false,
      apollo11LightActive: false,
      isLunarNight: false,
      descentStageLabel: phase === 'descending' ? stageInfo.label : undefined,
      hardwareLabel: site.hardwareLabel ?? 'Probe',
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
        mainChuteGroup.visible = false;
        stabiliserChuteGroup.visible = false;
        regionalPlane.visible = false;
        descentProbe.visible = false;
        visualTouchdownDone = true;
        touchdownElapsedSec = TOUCHDOWN_MOTION_SEC;
        applyProbeTouchdownPose(TOUCHDOWN_MOTION_SEC);
        probe.visible = true;
        if (aoMesh) aoMesh.visible = true;
        if (dentMesh && dentMat) {
          dentMat.opacity = 0.72;
          dentMesh.visible = true;
        }
        dustElapsedSec = -1;
        dustMesh.visible = false;
        collapseElapsedSec = COLLAPSE_DURATION_SEC;
        applyCollapsedChutePose(1);
        collapsedChuteGroup.visible = true;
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
      mainChuteGroup.visible = false;
      stabiliserChuteGroup.visible = false;
      descentProbe.visible = false;
      probe.visible = true;
      if (aoMesh) aoMesh.visible = true;
      collapsedChuteGroup.visible = true;
      emitTelemetry();
    },
    setTouchMoveVector: (x, y) => { touchMoveX = clamp(x, -1, 1); touchMoveY = clamp(y, -1, 1); },
    addLookDelta: (dx, dy) => {
      if (phase !== 'surface') return;
      astronaut.yawRad -= dx * TITAN_LOOK_SENSITIVITY_RAD;
      astronaut.pitchRad = clamp(astronaut.pitchRad - dy * TITAN_LOOK_SENSITIVITY_RAD, -1.28, 1.28);
    },
  };

  const xrBackGeo = new THREE.PlaneGeometry(0.46, 0.14);
  const xrBackMat = new THREE.MeshBasicMaterial({ color: 0x3b2414, transparent: true, opacity: 0.85 });
  disposables.push(xrBackGeo, xrBackMat);
  const xrBackHit = new THREE.Mesh(xrBackGeo, xrBackMat);
  xrBackHit.visible = false;
  scene.add(xrBackHit);
  const _xrRaycaster = new THREE.Raycaster();

  const updateFrame: TitanSurfaceExperienceHandle['updateFrame'] = ({ dtSec, isXrPresenting, xrRig }) => {
    const dt = clamp(dtSec, 0, 0.05);
    edlClock += dt;
    let altM = 0;
    let atmosBlend = 1;
    let upperHazeMix = 0;

    if (phase === 'descending') {
      descentElapsedSec = Math.min(site.descentDurationSec, descentElapsedSec + dt);
      const sample = evaluateDescentProfile(descentElapsedSec, site.descentDurationSec, site.orbitAltitudeM);
      altM = evaluateTitanDescentAltitudeM(descentElapsedSec, site.descentDurationSec);
      lastAltitudeM = altM;
      lastVerticalSpeedMs = evaluateHuygensEdlSpeedMs(altM);
      lastDescentProgress = sample.progress;

      const stage = evaluateTitanDescentStage(altM);
      atmosBlend = smoothstep(158_000, 118_000, altM);
      // Thick high orange haze between ~150 km and ~40 km; thins below 40 km
      upperHazeMix = smoothstep(38_000, 62_000, altM) * smoothstep(156_000, 130_000, altM);

      const terrainAlpha = smoothstep(site.blendAltitudeM * 1.1, site.blendAltitudeM * 0.2, altM);
      terrainMat.opacity = terrainAlpha;
      terrainMat.transparent = terrainAlpha < 0.99;
      terrainMat.depthWrite = terrainAlpha > 0.35;
      terrainShaderUniforms.uEdgeFeatherActive.value = 1 - smoothstep(0.65, 0.99, terrainAlpha);
      orbitalMat.opacity = 1 - terrainAlpha;
      orbitalGlobe.visible = terrainAlpha < 0.985;
      orbitalGlobe.position.set(0, -ORBITAL_PROXY_RADIUS_M - Math.max(12, Math.min(altM * 0.03, 1600)), 0);

      // Show bright highlands & dark branching channels below ~40 km until local terrain takes over
      const regVis = smoothstep(42_000, 28_000, altM) * (1 - terrainAlpha);
      regionalPlane.visible = regVis > 0.01;
      regionalMat.opacity = regVis * 0.92;

      const camBaseX = SPAWN_POS.x + Math.sin(sample.progress * 1.1) * Math.min(sample.downrangeOffsetM * 0.012, 95);
      const camBaseZ = SPAWN_POS.z + Math.min(sample.downrangeOffsetM * 0.06, 520);
      const groundYSpawn = titanGroundHeightAt(SPAWN_POS.x, SPAWN_POS.z);
      const tHoldStart = site.descentDurationSec * (37 / 40);
      const tTouchVisual = site.descentDurationSec * (38.4 / 40);
      const toHold = smoothstep(site.descentDurationSec * (30 / 40), tHoldStart, descentElapsedSec);
      const toEye = smoothstep(tTouchVisual, site.descentDurationSec, descentElapsedSec);

      const holdCamX = TITAN_PROBE_POS.x;
      const holdCamY = probeGroundY + 25;
      const holdCamZ = TITAN_PROBE_POS.z + 24;
      const camX = mixVal(mixVal(camBaseX, holdCamX, toHold), SPAWN_POS.x, toEye);
      const camY = evaluateTitanDescentCamY(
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
        entryGlowMat.uniforms.uIntensity.value = 0.65 * Math.sin(smoothstep(0, 0.125, sample.progress) * Math.PI);
        entryGlowMat.uniforms.uTime.value = edlClock;
        _camFwd.set(0, 0, -2.1).applyQuaternion(options.camera.quaternion);
        entryGlowMesh.position.copy(options.camera.position).add(_camFwd);
        entryGlowMesh.quaternion.copy(options.camera.quaternion);
      }

      const showMainChute = stage.id === 'main-chute';
      const showStabChute =
        (stage.id === 'stabiliser-chute' || stage.id === 'lower-descent') && !visualTouchdownDone;

      if (showStabChute && descentElapsedSec >= tTouchVisual) {
        visualTouchdownDone = true;
        touchdownElapsedSec = 0;
        dustElapsedSec = 0;
        collapseElapsedSec = 0;
        applyProbeTouchdownPose(0);
        applyCollapsedChutePose(0);
        if (dentMesh) dentMesh.visible = true;
      }

      if (visualTouchdownDone) {
        mainChuteGroup.visible = false;
        stabiliserChuteGroup.visible = false;
        descentProbe.visible = false;
        probe.visible = true;
        if (aoMesh) aoMesh.visible = true;
        collapsedChuteGroup.visible = true;
      } else {
        probe.visible = false;
        if (aoMesh) aoMesh.visible = false;
        mainChuteGroup.visible = showMainChute;
        stabiliserChuteGroup.visible = showStabChute;
        collapsedChuteGroup.visible = false;
        descentProbe.visible = showMainChute || showStabChute;

        if (showMainChute) {
          descentProbe.scale.setScalar(1.45);
          mainChuteGroup.position.set(camX + Math.sin(edlClock * 1.2) * 1.4, camY - 10.5, camZ - 34);
          mainChuteGroup.rotation.set(0.18, edlClock * 0.05, Math.sin(edlClock * 1.4) * 0.07);
          mainChuteGroup.updateMatrixWorld(true);
          _lineAnchor.set(0, -14.0 - 0.52 * descentProbe.scale.y, 0);
          mainChuteGroup.localToWorld(_lineAnchor);
          descentProbe.position.copy(_lineAnchor);
          descentProbe.quaternion.copy(mainChuteGroup.quaternion);
        } else if (showStabChute) {
          const dropFrac = clamp((descentElapsedSec - tHoldStart) / (tTouchVisual - tHoldStart || 1), 0, 1);
          const probeScale = mixVal(1.45, 1.0, toHold);
          descentProbe.scale.setScalar(probeScale);

          const chuteRotX = mixVal(0.14, 0, toHold);
          const chuteRotY = edlClock * 0.08;
          const chuteRotZ = mixVal(Math.sin(edlClock * 1.6) * 0.06, Math.sin(edlClock * 2.1) * 0.04, toHold);
          _cEuler.set(chuteRotX, chuteRotY, chuteRotZ, 'XYZ');
          stabiliserChuteGroup.rotation.copy(_cEuler);

          const freeChuteX = camX + Math.sin(edlClock * 1.4) * 1.0;
          const freeChuteY = camY - 5.5;
          const freeChuteZ = camZ - 22;

          _chuteOffset.set(0, -(STAB_CHUTE_LINE_LEN + 0.52 * probeScale), 0).applyEuler(_cEuler);
          const freeProbeX = freeChuteX + _chuteOffset.x;
          const freeProbeY = freeChuteY + _chuteOffset.y;
          const freeProbeZ = freeChuteZ + _chuteOffset.z;

          // Drop the last ~6.3 m steadily at ~4.5 m/s during the 1.4 s camera hold (37..38.4 s)
          const dropProbeY = probeRestPos.y + 6.3 * (1 - dropFrac);
          const targetProbeX = mixVal(freeProbeX, CONTACT_POS.x, toHold);
          const targetProbeY = Math.max(mixVal(freeProbeY, dropProbeY, toHold), probeRestPos.y);
          const targetProbeZ = mixVal(freeProbeZ, CONTACT_POS.z, toHold);

          // Keep stabiliser chute anchored directly above descentProbe and never below ground + 7.6 m
          const chuteX = targetProbeX - _chuteOffset.x;
          const chuteZ = targetProbeZ - _chuteOffset.z;
          const groundUnderChute = titanGroundHeightAt(chuteX, chuteZ);
          const minChuteY = Math.max(groundUnderChute, probeGroundY) + STAB_CHUTE_LINE_LEN + 0.25;
          const chuteY = Math.max(targetProbeY - _chuteOffset.y, minChuteY);

          stabiliserChuteGroup.position.set(chuteX, chuteY, chuteZ);
          stabiliserChuteGroup.updateMatrixWorld(true);
          descentProbe.position.set(targetProbeX, targetProbeY, targetProbeZ);
          descentProbe.rotation.set(
            mixVal(stabiliserChuteGroup.rotation.x, 0, toHold),
            mixVal(stabiliserChuteGroup.rotation.y, probeRestRotY, toHold),
            mixVal(stabiliserChuteGroup.rotation.z, 0, toHold)
          );
        }
      }

      if (sample.progress >= 1) {
        phase = 'surface';
        entryGlowMesh.visible = false;
        mainChuteGroup.visible = false;
        stabiliserChuteGroup.visible = false;
        regionalPlane.visible = false;
        descentProbe.visible = false;
        probe.visible = true;
        if (aoMesh) aoMesh.visible = true;
        if (!visualTouchdownDone) {
          visualTouchdownDone = true;
          touchdownElapsedSec = 0;
          dustElapsedSec = 0;
          collapseElapsedSec = 0;
          applyProbeTouchdownPose(0);
          applyCollapsedChutePose(0);
          if (dentMesh) dentMesh.visible = true;
        }
        collapsedChuteGroup.visible = true;
        emitTelemetry();
      }
    } else if (phase === 'ascending') {
      entryGlowMesh.visible = false;
      mainChuteGroup.visible = false;
      stabiliserChuteGroup.visible = false;
      regionalPlane.visible = false;
      descentProbe.visible = false;
      probe.visible = true;
      if (aoMesh) aoMesh.visible = true;
      collapsedChuteGroup.visible = true;
      ascentElapsedSec += dt;
      const t = clamp(ascentElapsedSec / ascentDurationSec, 0, 1);
      altM = site.orbitAltitudeM * Math.pow(t, 2.4);
      lastAltitudeM = altM;
      lastVerticalSpeedMs = evaluateHuygensEdlSpeedMs(altM);
      atmosBlend = 1 - smoothstep(118_000, 158_000, altM);
      upperHazeMix = smoothstep(38_000, 62_000, altM) * smoothstep(156_000, 130_000, altM);
      const terrainAlpha = 1 - smoothstep(800, 5200, altM);
      terrainMat.opacity = terrainAlpha;
      terrainMat.transparent = terrainAlpha < 0.99;
      terrainShaderUniforms.uEdgeFeatherActive.value = 1 - smoothstep(0.65, 0.99, terrainAlpha);
      orbitalMat.opacity = 1 - terrainAlpha;
      orbitalGlobe.visible = terrainAlpha < 0.985;
      orbitalGlobe.position.set(0, -ORBITAL_PROXY_RADIUS_M - Math.max(12, Math.min(altM * 0.03, 1600)), 0);
      const camY = titanGroundHeightAt(astronaut.x, astronaut.z) + site.eyeHeightM + Math.min(altM, 4200);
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
      upperHazeMix = 0;
      orbitalGlobe.visible = false;
      regionalPlane.visible = false;
      terrainMat.opacity = 1;
      terrainMat.transparent = false;
      terrainMat.depthWrite = true;
      terrainShaderUniforms.uEdgeFeatherActive.value = 0;
      entryGlowMesh.visible = false;
      mainChuteGroup.visible = false;
      stabiliserChuteGroup.visible = false;
      descentProbe.visible = false;
      probe.visible = true;
      if (aoMesh) aoMesh.visible = true;
      collapsedChuteGroup.visible = true;

      const turnInput =
        (pressedCodes.has('KeyQ') || pressedCodes.has('ArrowLeft') ? 1 : 0) -
        (pressedCodes.has('KeyE') || pressedCodes.has('ArrowRight') ? 1 : 0);
      if (turnInput !== 0) astronaut.yawRad += turnInput * TITAN_KEY_TURN_RATE_RAD_S * dt;
      const lookInput = (pressedCodes.has('KeyR') ? 1 : 0) - (pressedCodes.has('KeyF') ? 1 : 0);
      if (lookInput !== 0) {
        astronaut.pitchRad = clamp(astronaut.pitchRad + lookInput * TITAN_KEY_LOOK_RATE_RAD_S * dt, -1.28, 1.28);
      }
      const keyFwd =
        (pressedCodes.has('KeyW') || pressedCodes.has('ArrowUp') ? 1 : 0) -
        (pressedCodes.has('KeyS') || pressedCodes.has('ArrowDown') ? 1 : 0);
      const keyRight = (pressedCodes.has('KeyD') ? 1 : 0) - (pressedCodes.has('KeyA') ? 1 : 0);

      stepAstronautLocomotion(astronaut, {
        dtSec: dt,
        gravityMs2: site.gravityMs2,
        walkSpeedMs: TITAN_WALK_SPEED_MS,
        jumpPushVelocityMs: TITAN_JUMP_PUSH_MS,
        moveForward: clamp(keyFwd + touchMoveY, -1, 1),
        moveRight: clamp(keyRight + touchMoveX, -1, 1),
        jumpRequested: pendingBounce,
        walkableRadiusM: site.walkableRadiusM,
        lmCenter: TITAN_PROBE_POS,
      });
      pendingBounce = false;

      const groundY = titanGroundHeightAt(astronaut.x, astronaut.z);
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
    skyUniforms.uUpperHazeMix.value = upperHazeMix;
    fog.color.copy(surfaceFogColor).lerp(upperHazeFogColor, upperHazeMix);
    fog.density = baseFogDensity * atmosBlend * (1 + upperHazeMix * 1.1);
    hemiLight.intensity = 0.25 + 1.1 * atmosBlend + upperHazeMix * 0.4;

    if (touchdownElapsedSec >= 0 && touchdownElapsedSec < TOUCHDOWN_MOTION_SEC) {
      touchdownElapsedSec = Math.min(TOUCHDOWN_MOTION_SEC, touchdownElapsedSec + dt);
      applyProbeTouchdownPose(touchdownElapsedSec);
      if (dentMesh && dentMat) {
        dentMat.opacity = 0.72 * smoothstep(0, 0.15, touchdownElapsedSec);
        dentMesh.visible = true;
      }
    }
    if (collapseElapsedSec >= 0 && collapseElapsedSec < COLLAPSE_DURATION_SEC) {
      collapseElapsedSec = Math.min(COLLAPSE_DURATION_SEC, collapseElapsedSec + dt);
      applyCollapsedChutePose(collapseElapsedSec / COLLAPSE_DURATION_SEC);
    }
    if (dustElapsedSec >= 0) {
      dustElapsedSec += dt;
      if (dustElapsedSec >= DUST_DURATION_SEC) {
        dustMesh.visible = false;
        dustElapsedSec = -1;
      } else {
        const u = dustElapsedSec / DUST_DURATION_SEC;
        const spread = 1 - Math.pow(1 - u, 1.9);
        const rise = Math.sin(Math.pow(u, 0.55) * Math.PI * 0.72);
        for (let i = 0; i < DUST_PUFF_COUNT; i++) {
          const s = dustSeeds[i];
          const r = 0.55 + (s.maxR - 0.55) * spread;
          dustPosArr[i * 3] = s.cos * r;
          dustPosArr[i * 3 + 1] = 0.16 + s.maxH * rise;
          dustPosArr[i * 3 + 2] = s.sin * r;
        }
        dustPosAttr.needsUpdate = true;
        dustMat.uniforms.uOpacity.value = 0.65 * smoothstep(0, 0.08, u) * Math.pow(1 - u, 1.25);
        dustMesh.visible = true;
      }
    }

    telAccum += dt;
    if (telAccum >= 0.12) {
      telAccum = 0;
      emitTelemetry();
    }
  };

  const raycastXrAction: TitanSurfaceExperienceHandle['raycastXrAction'] = (ray) => {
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
      y: titanGroundHeightAt(astronaut.x, astronaut.z) + site.eyeHeightM + astronaut.airborneOffsetM,
      z: astronaut.z,
      yawRad: astronaut.yawRad,
      pitchRad: astronaut.pitchRad,
      phase,
    }),
    dispose,
  };
}
