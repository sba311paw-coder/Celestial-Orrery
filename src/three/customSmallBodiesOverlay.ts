/**
 * 3D Procedural Renderer for Custom Keplerian Asteroids & Comets
 *
 * Renders user-defined asteroids (tumbling irregular rocky multi-lobe nuclei)
 * and comets (icy nucleus + insolation-reactive glowing coma + anti-solar
 * Type-I plasma ion tail + curved Type-II dust tail), together with their
 * full 3D Keplerian orbit curves, apsides markers, ecliptic drop lines,
 * fading orbital trails, and live dashed draft preview trajectories.
 */

import * as THREE from 'three';
import {
  buildCustomOrbitCurvePoints,
  computeCustomBodyState,
  computeCustomOrbitApsides,
  CustomBodyLiveState,
  CustomSmallBody,
  CustomSmallBodyDraft,
  createCustomBodyFromDraft,
} from '../data/customSmallBodies';
import { StarSystemData } from '../data/systems';
import {
  appendOrbitalTrailPoint,
  createOrbitalTrail,
  OrbitalTrail,
  resetOrbitalTrail,
  syncOrbitalTrailAppearance,
  syncOrbitalTrailDepthUniforms,
} from './celestialModels';
import { matchNasaAsteroidShape, resolveAsteroidShapeUrls } from '../data/nasa3dResources';
import { loadNormalizedAsteroidShapeGeometry } from './nasaAssetLoader';
import {
  createSelectionBracketMarker,
  updateCornerBracketMesh,
} from './selectionBracketMarker';

export interface CustomSmallBodiesUpdateParams {
  system: StarSystemData;
  bodies: CustomSmallBody[];
  draftPreview: CustomSmallBodyDraft | null;
  simDays: number;
  dt: number;
  elapsedSec: number;
  selectedBodyId: string | null;
  hoveredBodyId?: string | null;
  camera?: THREE.Camera;
  isXrActive?: boolean;
  showOrbits: boolean;
  fadeOrbit: boolean;
  trailFadeStrength: number;
  trailLengthFraction: number;
  orbitDepthDecay: boolean;
  depthNear: number;
  depthFar: number;
  /** True in Smooth mode or XR on phones: uses icosahedron detail 2 instead of detail 4 */
  lowDetailMode?: boolean;
}

export interface BuiltCustomSmallBodiesOverlay {
  root: THREE.Group;
  update: (params: CustomSmallBodiesUpdateParams) => void;
  getBodyPosition: (id: string, out: THREE.Vector3) => boolean;
  getSnapshots: () => Record<string, CustomBodyLiveState>;
  resetTrails: () => void;
  dispose: () => void;
}

const ORBIT_SEGMENTS = 220;
const _antiSunDir = new THREE.Vector3();
const _velDir = new THREE.Vector3();
const _dustDir = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);
const _tailQuat = new THREE.Quaternion();

const COMET_TAIL_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  void main() {
    vUv = uv;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormalView = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const COMET_TAIL_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  void main() {
    // vUv.y = 0 at nucleus tip, 1 at far tail end (after cone geometry orientation)
    float axialFade = pow(clamp(1.0 - vUv.y, 0.0, 1.0), 1.65);
    float headSoft = smoothstep(0.0, 0.08, vUv.y);
    float fresnel = pow(abs(dot(normalize(vNormalView), normalize(vViewDir))), 1.15);
    float shimmer = 0.88 + 0.12 * sin(vUv.y * 18.0 - uTime * 3.4 + vUv.x * 6.2831);
    float alpha = clamp(uOpacity * axialFade * headSoft * fresnel * shimmer, 0.0, 1.0);
    gl_FragColor = vec4(uColor, alpha);
  }
`;

function hashStringToSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

function createComaTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const c = size / 2;
    const grad = ctx.createRadialGradient(c, c, 0, c, c, c);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    grad.addColorStop(0.22, 'rgba(215, 245, 255, 0.82)');
    grad.addColorStop(0.5, 'rgba(110, 215, 255, 0.28)');
    grad.addColorStop(0.8, 'rgba(56, 189, 248, 0.06)');
    grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export interface AsteroidSurfaceShading {
  taxonomy: 'C-type' | 'S-type' | 'M-type' | 'unknown';
  colorHex: string;
  roughness: number;
  metalness: number;
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${clamp(r)}${clamp(g)}${clamp(b)}`;
}

/**
 * Maps real asteroid geometric albedo and/or taxonomic spectral type (from SBDB)
 * to realistic rock reflectance colors:
 * - C-type / dark carbonaceous (albedo ~0.03-0.10): dark grey-brown
 * - S-type / stony silicate (albedo ~0.15-0.30): lighter neutral grey
 * - M-type / metallic: medium cool grey with slight metallic sheen
 * - Unknown: dark neutral grey (never green, tan, or pastel)
 */
export function resolveAsteroidAlbedoColor(params: {
  albedo?: number | null;
  spectralType?: string | null;
  name?: string | null;
}): AsteroidSurfaceShading {
  const spec = (params.spectralType ?? '').trim().toUpperCase();
  const albedo =
    typeof params.albedo === 'number' && Number.isFinite(params.albedo) && params.albedo >= 0
      ? params.albedo
      : null;
  const nameLower = (params.name ?? '').toLowerCase();

  const isCTypeSpec = /^[CBGFDPT]/.test(spec);
  const isSTypeSpec = /^[SQVAKLR]/.test(spec);
  const isMTypeSpec = /^[MEX]/.test(spec) || nameLower.includes('kleopatra');

  if (isMTypeSpec) {
    const t = albedo !== null ? Math.max(0, Math.min(1, (albedo - 0.1) / 0.2)) : 0.5;
    const base = 118 + t * 24;
    return {
      taxonomy: 'M-type',
      colorHex: rgbToHex(base * 0.98, base * 1.0, base * 1.03),
      roughness: 0.56,
      metalness: 0.48,
    };
  }

  if (isCTypeSpec || (albedo !== null && albedo <= 0.11 && !isSTypeSpec)) {
    const a = albedo !== null ? Math.max(0.03, Math.min(0.11, albedo)) : 0.055;
    const t = (a - 0.03) / 0.08;
    // Dark grey-brown carbonaceous regolith (#36322f .. #4f4a45)
    const r = 54 + t * 25;
    const g = 50 + t * 24;
    const b = 47 + t * 22;
    return {
      taxonomy: 'C-type',
      colorHex: rgbToHex(r, g, b),
      roughness: 0.94,
      metalness: 0.06,
    };
  }

  if (isSTypeSpec || (albedo !== null && albedo >= 0.14)) {
    const a = albedo !== null ? Math.max(0.14, Math.min(0.32, albedo)) : 0.21;
    const t = (a - 0.14) / 0.18;
    // Lighter neutral stony grey (#7a7875 .. #9b9995)
    const r = 122 + t * 33;
    const g = 120 + t * 33;
    const b = 117 + t * 32;
    return {
      taxonomy: 'S-type',
      colorHex: rgbToHex(r, g, b),
      roughness: 0.87,
      metalness: 0.11,
    };
  }

  if (albedo !== null) {
    const t = Math.max(0, Math.min(1, (albedo - 0.11) / 0.03));
    const v = 84 + t * 28;
    return {
      taxonomy: 'unknown',
      colorHex: rgbToHex(v + 2, v, v - 2),
      roughness: 0.91,
      metalness: 0.08,
    };
  }

  // Unknown spectral type & albedo: dark neutral grey
  return {
    taxonomy: 'unknown',
    colorHex: '#52504e',
    roughness: 0.92,
    metalness: 0.08,
  };
}

function hash3(ix: number, iy: number, iz: number, seed: number): number {
  let h =
    Math.imul(ix ^ 0x9e3779b9, 0x85ebca6b) ^
    Math.imul(iy ^ 0xc2b2ae35, 0x27d4eb2f) ^
    Math.imul(iz ^ seed, 0x165667b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

function valueNoise3D(x: number, y: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const uz = fz * fz * (3 - 2 * fz);

  const n000 = hash3(ix, iy, iz, seed);
  const n100 = hash3(ix + 1, iy, iz, seed);
  const n010 = hash3(ix, iy + 1, iz, seed);
  const n110 = hash3(ix + 1, iy + 1, iz, seed);
  const n001 = hash3(ix, iy, iz + 1, seed);
  const n101 = hash3(ix + 1, iy, iz + 1, seed);
  const n011 = hash3(ix, iy + 1, iz + 1, seed);
  const n111 = hash3(ix + 1, iy + 1, iz + 1, seed);

  const x00 = n000 + (n100 - n000) * ux;
  const x10 = n010 + (n110 - n010) * ux;
  const x01 = n001 + (n101 - n001) * ux;
  const x11 = n011 + (n111 - n011) * ux;
  const y0 = x00 + (x10 - x00) * uy;
  const y1 = x01 + (x11 - x01) * uy;
  return y0 + (y1 - y0) * uz;
}

function fbm3D(x: number, y: number, z: number, seed: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1.0;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * (valueNoise3D(x * freq, y * freq, z * freq, seed + o * 1013) * 2 - 1);
    norm += amp;
    freq *= 2.05;
    amp *= 0.5;
  }
  return norm > 0 ? sum / norm : 0;
}

/**
 * Generates a smooth, irregular, cratered asteroid mesh using an IcosahedronGeometry
 * (detail 4 on desktop/full, detail 2 in Smooth mode or XR on phones), 4 octaves of
 * seeded 3D noise, and 6-12 crater bowls with slightly raised rims, plus smooth vertex normals.
 */
export function createSmoothCrateredAsteroidGeometry(
  baseRadius: number,
  seedStr: string,
  detail = 4
): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(baseRadius, detail);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const seedUnit = hashStringToSeed(seedStr);
  const seedInt = Math.floor(seedUnit * 0x7fffffff) | 1;

  // Deterministic triaxial elongation for realistic irregular small-body silhouettes
  const stretchX = 1.08 + 0.24 * Math.sin(seedUnit * 19.3);
  const stretchY = 0.74 + 0.16 * Math.cos(seedUnit * 31.7);
  const stretchZ = 0.88 + 0.2 * Math.sin(seedUnit * 47.1);

  // Place 6 to 12 deterministic impact craters on the unit sphere
  const craterCount = 6 + (seedInt % 7);
  const craters: Array<{
    dx: number;
    dy: number;
    dz: number;
    angRadius: number;
    depth: number;
  }> = [];

  for (let c = 0; c < craterCount; c++) {
    const u1 = hash3(c, 1, 7, seedInt);
    const u2 = hash3(c, 3, 13, seedInt);
    const u3 = hash3(c, 5, 29, seedInt);
    const zDir = u1 * 2 - 1;
    const phi = u2 * Math.PI * 2;
    const rHoriz = Math.sqrt(Math.max(0, 1 - zDir * zDir));
    craters.push({
      dx: rHoriz * Math.cos(phi),
      dy: zDir,
      dz: rHoriz * Math.sin(phi),
      angRadius: 0.22 + u3 * 0.26,
      depth: 0.055 + u3 * 0.065,
    });
  }

  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const r = Math.hypot(vx, vy, vz) || 1;
    const nx = vx / r;
    const ny = vy / r;
    const nz = vz / r;

    // 4-octave seeded 3D fBM noise for smooth irregular lobes + regolith relief
    const broadLobe = fbm3D(nx * 1.45, ny * 1.45, nz * 1.45, seedInt, 4) * 0.22;
    const fineRelief = fbm3D(nx * 4.4, ny * 4.4, nz * 4.4, seedInt + 7919, 3) * 0.045;

    // Smooth crater bowls with slightly raised rims
    let craterDisp = 0;
    for (let c = 0; c < craters.length; c++) {
      const cr = craters[c];
      const dot = Math.max(-1, Math.min(1, nx * cr.dx + ny * cr.dy + nz * cr.dz));
      const ang = Math.acos(dot);
      if (ang < cr.angRadius * 1.38) {
        const u = ang / cr.angRadius;
        if (u < 1.0) {
          // Smooth parabolic/cosine bowl floor
          const bowl = -cr.depth * (1 - u * u) * (1 - 0.25 * u * u);
          craterDisp += bowl;
        } else {
          // Slightly raised ejecta rim collar between 1.0 and 1.38 crater radii
          const rimT = (u - 1.0) / 0.38;
          const rim = Math.sin(rimT * Math.PI) * cr.depth * 0.24;
          craterDisp += rim;
        }
      }
    }

    const radialScale = Math.max(0.58, 1.0 + broadLobe + fineRelief + craterDisp);
    pos.setXYZ(
      i,
      nx * baseRadius * stretchX * radialScale,
      ny * baseRadius * stretchY * radialScale,
      nz * baseRadius * stretchZ * radialScale
    );
  }

  pos.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Creates a tapered open cone extending from y = 0 (at the comet nucleus) to
 * y = +1 (far tail end) with UV.y = 0 at nucleus and UV.y = 1 at tip.
 */
function createCometTailConeGeometry(tipRadius: number, endRadius: number): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(endRadius, tipRadius, 1.0, 20, 12, true);
  // Shift so base (tipRadius, v=0) sits at origin and far end (endRadius, v=1) sits at y = +1
  geo.translate(0, 0.5, 0);
  // CylinderGeometry UV.y goes 0 at bottom (y=0) to 1 at top (y=1), which matches our shader!
  return geo;
}

interface BuiltCustomBodyNode {
  id: string;
  geometrySig: string;
  bodyType: 'asteroid' | 'comet';
  root: THREE.Group;
  bodyGroup: THREE.Group;
  nucleusPivot: THREE.Group;
  orbitLine: THREE.Line;
  orbitPosAttr: THREE.BufferAttribute;
  orbitMat: THREE.LineBasicMaterial;
  dropLine: THREE.Line;
  dropPosAttr: THREE.BufferAttribute;
  dropMat: THREE.LineBasicMaterial;
  focusRing: THREE.Mesh;
  focusRingMat: THREE.MeshBasicMaterial;
  periapsisPip: THREE.Mesh;
  apoapsisPip: THREE.Mesh;
  trail: OrbitalTrail;
  comaSprite?: THREE.Sprite;
  comaMat?: THREE.SpriteMaterial;
  ionTailMesh?: THREE.Mesh;
  ionTailMat?: THREE.ShaderMaterial;
  dustTailMesh?: THREE.Mesh;
  dustTailMat?: THREE.ShaderMaterial;
  spinSpeedRadPerSec: number;
  lastSimDays: number;
}

function buildGeometrySignature(
  body: CustomSmallBody,
  systemId: string,
  detailLevel: number
): string {
  return [
    systemId,
    body.bodyType,
    body.semiMajorAxisAU.toFixed(5),
    body.eccentricity.toFixed(5),
    body.inclinationDeg.toFixed(3),
    body.longitudeAscendingNodeDeg.toFixed(3),
    body.argPeriapsisDeg.toFixed(3),
    body.colorHex,
    body.diameterKm.toFixed(2),
    body.albedo ?? '',
    body.spectralType ?? '',
    detailLevel,
  ].join('|');
}

function disposeObjectTree(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry && !child.userData?.usesSharedGeometry) {
      mesh.geometry.dispose();
    }
    const mat = mesh.material;
    if (Array.isArray(mat)) {
      mat.forEach((m) => m.dispose());
    } else if (mat) {
      mat.dispose();
    }
  });
}

export function buildCustomSmallBodiesOverlay(): BuiltCustomSmallBodiesOverlay {
  const root = new THREE.Group();
  root.name = 'custom-small-bodies-overlay';

  const comaTexture = createComaTexture();
  const nodes = new Map<string, BuiltCustomBodyNode>();
  const snapshots: Record<string, CustomBodyLiveState> = {};
  let overlayDisposed = false;
  let lastSelectedCustomId: string | null = null;
  let selectedCustomAtElapsedSec = 0;

  // Reusable draft preview orbit (dashed ghost line + periapsis pip)
  const draftPositions = new Float32Array((ORBIT_SEGMENTS + 1) * 3);
  const draftGeo = new THREE.BufferGeometry();
  const draftPosAttr = new THREE.BufferAttribute(draftPositions, 3);
  draftPosAttr.setUsage(THREE.DynamicDrawUsage);
  draftGeo.setAttribute('position', draftPosAttr);
  const draftMat = new THREE.LineDashedMaterial({
    color: 0x38bdf8,
    dashSize: 0.9,
    gapSize: 0.55,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const draftLine = new THREE.Line(draftGeo, draftMat);
  draftLine.visible = false;
  draftLine.frustumCulled = false;
  root.add(draftLine);

  const draftPeriGeo = new THREE.OctahedronGeometry(0.32, 0);
  const draftPeriMat = new THREE.MeshBasicMaterial({
    color: 0x7dd3fc,
    transparent: true,
    opacity: 0.9,
  });
  const draftPeriPip = new THREE.Mesh(draftPeriGeo, draftPeriMat);
  draftPeriPip.visible = false;
  root.add(draftPeriPip);

  let lastDraftSig = '';

  function createNodeForBody(
    body: CustomSmallBody,
    system: StarSystemData,
    detailLevel: number
  ): BuiltCustomBodyNode {
    const nodeRoot = new THREE.Group();
    nodeRoot.name = `custom-body-${body.id}`;

    // 1. Full 3D Keplerian orbit path line
    const orbitPositions = new Float32Array((ORBIT_SEGMENTS + 1) * 3);
    const orbitGeo = new THREE.BufferGeometry();
    const orbitPosAttr = new THREE.BufferAttribute(orbitPositions, 3);
    orbitPosAttr.setUsage(THREE.DynamicDrawUsage);
    orbitGeo.setAttribute('position', orbitPosAttr);
    const orbitMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(body.colorHex),
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });
    const orbitLine = new THREE.Line(orbitGeo, orbitMat);
    orbitLine.frustumCulled = false;
    nodeRoot.add(orbitLine);

    // 2. Ecliptic inclination vertical drop line
    const dropPositions = new Float32Array(6);
    const dropGeo = new THREE.BufferGeometry();
    const dropPosAttr = new THREE.BufferAttribute(dropPositions, 3);
    dropPosAttr.setUsage(THREE.DynamicDrawUsage);
    dropGeo.setAttribute('position', dropPosAttr);
    const dropMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(body.colorHex),
      transparent: true,
      opacity: 0.25,
      depthWrite: false,
    });
    const dropLine = new THREE.Line(dropGeo, dropMat);
    dropLine.frustumCulled = false;
    nodeRoot.add(dropLine);

    // 3. Periapsis (q) and Apoapsis (Q) diamond markers
    const pipGeo = new THREE.OctahedronGeometry(0.26, 0);
    const periMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(body.colorHex),
      transparent: true,
      opacity: 0.85,
    });
    const apoMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(body.colorHex),
      transparent: true,
      opacity: 0.45,
    });
    const periapsisPip = new THREE.Mesh(pipGeo, periMat);
    const apoapsisPip = new THREE.Mesh(pipGeo.clone(), apoMat);
    periapsisPip.visible = false;
    apoapsisPip.visible = false;
    nodeRoot.add(periapsisPip);
    nodeRoot.add(apoapsisPip);

    // 4. Composite procedural 3D body group
    const bodyGroup = new THREE.Group();
    const nucleusPivot = new THREE.Group();
    bodyGroup.add(nucleusPivot);

    const visualScale = THREE.MathUtils.clamp(
      0.72 + Math.log10(Math.max(0.2, body.diameterKm) + 1) * 0.24,
      0.72,
      1.48
    );

    if (body.bodyType === 'asteroid') {
      const shading = resolveAsteroidAlbedoColor({
        albedo: body.albedo,
        spectralType: body.spectralType,
        name: body.name,
      });

      // Smooth cratered irregular asteroid mesh (detail 4 desktop / detail 2 Smooth or XR phone)
      const mainGeo = createSmoothCrateredAsteroidGeometry(
        0.5 * visualScale,
        body.id,
        detailLevel
      );
      const mainMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(shading.colorHex),
        roughness: shading.roughness,
        metalness: shading.metalness,
        flatShading: false,
      });
      const mainMesh = new THREE.Mesh(mainGeo, mainMat);
      nucleusPivot.add(mainMesh);

      // If this asteroid matches a verified NASA 3D shape model (Bennu, Kleopatra, Toutatis .stl;
      // Eros, Itokawa, Vesta simplified .glb), upgrade to the real NASA 3D shape mesh.
      const nasaShape = matchNasaAsteroidShape(body.name);
      if (nasaShape) {
        const bodyId = body.id;
        const shapeUrls = resolveAsteroidShapeUrls(nasaShape);
        void loadNormalizedAsteroidShapeGeometry(shapeUrls).then((shapeGeo) => {
          if (!shapeGeo || overlayDisposed || !nodes.has(bodyId)) {
            shapeGeo?.dispose();
            return;
          }
          const shapeShading = resolveAsteroidAlbedoColor({
            albedo: body.albedo,
            spectralType: body.spectralType ?? (nasaShape.id === 'kleopatra' ? 'M' : undefined),
            name: body.name,
          });
          const shapeMat = new THREE.MeshStandardMaterial({
            color: new THREE.Color(shapeShading.colorHex),
            roughness: shapeShading.roughness,
            metalness: shapeShading.metalness,
            flatShading: false,
          });
          const shapeMesh = new THREE.Mesh(shapeGeo, shapeMat);
          shapeMesh.castShadow = true;
          shapeMesh.receiveShadow = true;
          shapeMesh.scale.setScalar(0.62 * visualScale);
          mainMesh.visible = false;
          nucleusPivot.add(shapeMesh);
        });
      }
    } else {
      // Dark porous carbonaceous comet nucleus (smooth irregular cratered shape)
      const nucGeo = createSmoothCrateredAsteroidGeometry(
        0.36 * visualScale,
        body.id,
        detailLevel
      );
      const nucMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color('#3a3b3e'),
        roughness: 0.94,
        metalness: 0.06,
        flatShading: false,
      });
      const nucMesh = new THREE.Mesh(nucGeo, nucMat);
      nucleusPivot.add(nucMesh);
    }

    // Shared corner-bracket selection marker
    const focusBracket = createSelectionBracketMarker({
      baseRadius: 1.05 * visualScale,
      name: `custom-body-selection-brackets-${body.id}`,
      renderOrder: 18,
    });
    const focusRing = focusBracket.mesh;
    const focusRingMat = focusBracket.material;
    focusRing.visible = false;
    bodyGroup.add(focusRing);

    // Comet coma + Type-I ion tail + Type-II dust tail
    let comaSprite: THREE.Sprite | undefined;
    let comaMat: THREE.SpriteMaterial | undefined;
    let ionTailMesh: THREE.Mesh | undefined;
    let ionTailMat: THREE.ShaderMaterial | undefined;
    let dustTailMesh: THREE.Mesh | undefined;
    let dustTailMat: THREE.ShaderMaterial | undefined;

    if (body.bodyType === 'comet') {
      comaMat = new THREE.SpriteMaterial({
        map: comaTexture,
        color: new THREE.Color(body.colorHex).lerp(new THREE.Color('#e0f7ff'), 0.45),
        transparent: true,
        opacity: 0.82,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      comaSprite = new THREE.Sprite(comaMat);
      comaSprite.scale.setScalar(2.4);
      bodyGroup.add(comaSprite);

      // Type-I straight anti-solar ion plasma tail
      const ionGeo = createCometTailConeGeometry(0.12, 0.72);
      ionTailMat = new THREE.ShaderMaterial({
        uniforms: {
          uColor: {
            value: new THREE.Color(body.colorHex).lerp(new THREE.Color('#7dd3fc'), 0.55),
          },
          uOpacity: { value: 0.68 },
          uTime: { value: 0 },
        },
        vertexShader: COMET_TAIL_VERTEX_SHADER,
        fragmentShader: COMET_TAIL_FRAGMENT_SHADER,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      ionTailMesh = new THREE.Mesh(ionGeo, ionTailMat);
      ionTailMesh.frustumCulled = false;
      bodyGroup.add(ionTailMesh);

      // Type-II broader golden-white curved dust tail
      const dustGeo = createCometTailConeGeometry(0.16, 1.38);
      dustTailMat = new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: new THREE.Color('#fde68a').lerp(new THREE.Color('#ffffff'), 0.35) },
          uOpacity: { value: 0.44 },
          uTime: { value: 0 },
        },
        vertexShader: COMET_TAIL_VERTEX_SHADER,
        fragmentShader: COMET_TAIL_FRAGMENT_SHADER,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      dustTailMesh = new THREE.Mesh(dustGeo, dustTailMat);
      dustTailMesh.frustumCulled = false;
      bodyGroup.add(dustTailMesh);
    }

    nodeRoot.add(bodyGroup);

    // 5. Fading orbital trail
    const trail = createOrbitalTrail(body.colorHex, 150, 0.22, 0.9);
    nodeRoot.add(trail.line);

    const node: BuiltCustomBodyNode = {
      id: body.id,
      geometrySig: '',
      bodyType: body.bodyType,
      root: nodeRoot,
      bodyGroup,
      nucleusPivot,
      orbitLine,
      orbitPosAttr,
      orbitMat,
      dropLine,
      dropPosAttr,
      dropMat,
      focusRing,
      focusRingMat,
      periapsisPip,
      apoapsisPip,
      trail,
      comaSprite,
      comaMat,
      ionTailMesh,
      ionTailMat,
      dustTailMesh,
      dustTailMat,
      spinSpeedRadPerSec: 0.55 + hashStringToSeed(body.id) * 1.1,
      lastSimDays: Number.NaN,
    };

    refreshNodeOrbitGeometry(node, body, system, detailLevel);
    root.add(nodeRoot);
    return node;
  }

  function refreshNodeOrbitGeometry(
    node: BuiltCustomBodyNode,
    body: CustomSmallBody,
    system: StarSystemData,
    detailLevel: number
  ): void {
    const curve = buildCustomOrbitCurvePoints(body, system, ORBIT_SEGMENTS);
    node.orbitPosAttr.array.set(curve.points);
    node.orbitPosAttr.needsUpdate = true;
    node.orbitLine.geometry.computeBoundingSphere();

    node.orbitMat.color.set(body.colorHex);
    node.dropMat.color.set(body.colorHex);
    (node.periapsisPip.material as THREE.MeshBasicMaterial).color.set(body.colorHex);
    (node.apoapsisPip.material as THREE.MeshBasicMaterial).color.set(body.colorHex);

    const apsides = computeCustomOrbitApsides(body, system);
    node.periapsisPip.position.set(
      apsides.periapsis.x,
      apsides.periapsis.y,
      apsides.periapsis.z
    );
    if (apsides.apoapsis) {
      node.apoapsisPip.position.set(
        apsides.apoapsis.x,
        apsides.apoapsis.y,
        apsides.apoapsis.z
      );
      node.apoapsisPip.userData.hasApoapsis = true;
    } else {
      node.apoapsisPip.userData.hasApoapsis = false;
    }

    node.geometrySig = buildGeometrySignature(body, system.id, detailLevel);
    node.lastSimDays = Number.NaN;
  }

  function removeNode(id: string): void {
    const existing = nodes.get(id);
    if (!existing) return;
    root.remove(existing.root);
    disposeObjectTree(existing.root);
    nodes.delete(id);
    delete snapshots[id];
  }

  function update(params: CustomSmallBodiesUpdateParams): void {
    const {
      system,
      bodies,
      draftPreview,
      simDays,
      dt,
      elapsedSec,
      selectedBodyId,
      hoveredBodyId = null,
      camera,
      isXrActive = false,
      showOrbits,
      fadeOrbit,
      trailFadeStrength,
      trailLengthFraction,
      orbitDepthDecay,
      depthNear,
      depthFar,
      lowDetailMode = false,
    } = params;
    const detailLevel = lowDetailMode ? 2 : 4;
    if (selectedBodyId !== lastSelectedCustomId) {
      lastSelectedCustomId = selectedBodyId;
      selectedCustomAtElapsedSec = elapsedSec;
    }

    // 1. Update live dashed draft preview orbit when editing in the panel
    if (draftPreview && draftPreview.semiMajorAxisAU > 0) {
      const previewBody = createCustomBodyFromDraft(system.id, draftPreview, '__draft__');
      const sig = buildGeometrySignature(previewBody, system.id, detailLevel);
      if (sig !== lastDraftSig) {
        const curve = buildCustomOrbitCurvePoints(previewBody, system, ORBIT_SEGMENTS);
        draftPosAttr.array.set(curve.points);
        draftPosAttr.needsUpdate = true;
        draftLine.computeLineDistances();
        draftGeo.computeBoundingSphere();
        draftMat.color.set(previewBody.colorHex);

        const apsides = computeCustomOrbitApsides(previewBody, system);
        draftPeriPip.position.set(
          apsides.periapsis.x,
          apsides.periapsis.y,
          apsides.periapsis.z
        );
        draftPeriMat.color.set(previewBody.colorHex);
        lastDraftSig = sig;
      }
      draftLine.visible = true;
      draftPeriPip.visible = true;
    } else {
      draftLine.visible = false;
      draftPeriPip.visible = false;
    }

    // 2. Reconcile active bodies for this star system
    const activeIds = new Set<string>();
    for (let i = 0; i < bodies.length; i++) {
      const body = bodies[i];
      if (body.systemId !== system.id) continue;
      activeIds.add(body.id);

      let node = nodes.get(body.id);
      if (node && node.bodyType !== body.bodyType) {
        removeNode(body.id);
        node = undefined;
      }
      if (!node) {
        node = createNodeForBody(body, system, detailLevel);
        nodes.set(body.id, node);
      } else {
        const nextSig = buildGeometrySignature(body, system.id, detailLevel);
        if (node.geometrySig !== nextSig) {
          refreshNodeOrbitGeometry(node, body, system, detailLevel);
        }
      }

      node.root.visible = body.visible;
      if (!body.visible) {
        delete snapshots[body.id];
        continue;
      }

      const state = computeCustomBodyState(body, system, simDays);
      snapshots[body.id] = state;

      // Update body position & axial tumble
      node.bodyGroup.position.set(state.x, state.y, state.z);
      node.nucleusPivot.rotation.y += dt * node.spinSpeedRadPerSec;
      node.nucleusPivot.rotation.x += dt * node.spinSpeedRadPerSec * 0.42;

      const isSelected = selectedBodyId === body.id;
      const isHovered = hoveredBodyId === body.id;
      node.focusRing.visible = isSelected;
      if (isSelected && camera) {
        updateCornerBracketMesh(node.focusRing, {
          camera,
          elapsedSinceSelectSec: Math.max(0, elapsedSec - selectedCustomAtElapsedSec),
          isHovered,
          isXr: isXrActive,
        });
      }

      // Orbit curve & apsides visibility
      node.orbitLine.visible = showOrbits || isSelected;
      node.orbitMat.opacity = isSelected ? 0.92 : 0.48;
      node.periapsisPip.visible = isSelected || showOrbits;
      node.apoapsisPip.visible =
        Boolean(node.apoapsisPip.userData.hasApoapsis) && isSelected;

      // Ecliptic inclination vertical drop line
      const hasVerticalOffset = Math.abs(state.y) > 0.35;
      node.dropLine.visible = hasVerticalOffset && (showOrbits || isSelected);
      if (node.dropLine.visible) {
        node.dropPosAttr.setXYZ(0, state.x, state.y, state.z);
        node.dropPosAttr.setXYZ(1, state.x, 0, state.z);
        node.dropPosAttr.needsUpdate = true;
        node.dropMat.opacity = isSelected ? 0.45 : 0.2;
      }

      // Update fading orbital trail
      syncOrbitalTrailAppearance(
        node.trail,
        body.colorHex,
        fadeOrbit,
        trailFadeStrength,
        trailLengthFraction
      );
      syncOrbitalTrailDepthUniforms(
        node.trail,
        orbitDepthDecay,
        depthNear,
        depthFar,
        isSelected ? 0.98 : 0.82
      );
      node.trail.line.visible = showOrbits || isSelected;

      // Reset trail cleanly if user scrubbed epoch backwards or jumped far in time
      if (
        !Number.isFinite(node.lastSimDays) ||
        Math.abs(simDays - node.lastSimDays) > 450 ||
        simDays < node.lastSimDays - 0.5
      ) {
        resetOrbitalTrail(node.trail, state.x, state.y, state.z);
      } else {
        appendOrbitalTrailPoint(node.trail, state.x, state.y, state.z);
      }
      node.lastSimDays = simDays;

      // Update comet coma + physically oriented anti-solar ion & dust tails
      if (body.bodyType === 'comet' && node.comaSprite && node.comaMat) {
        const act = state.cometActivity;
        const comaSize = 1.15 + act * 3.1;
        node.comaSprite.scale.setScalar(comaSize);
        node.comaMat.opacity = 0.28 + act * 0.68;

        // Anti-solar unit vector points radially away from the host star at origin
        _antiSunDir.set(state.x, state.y, state.z);
        if (_antiSunDir.lengthSq() > 1e-6) {
          _antiSunDir.normalize();
        } else {
          _antiSunDir.set(1, 0, 0);
        }

        if (node.ionTailMesh && node.ionTailMat) {
          const ionLen = 1.6 + act * 9.8;
          const ionWidth = 0.65 + act * 0.85;
          _tailQuat.setFromUnitVectors(_upAxis, _antiSunDir);
          node.ionTailMesh.quaternion.copy(_tailQuat);
          node.ionTailMesh.scale.set(ionWidth, ionLen, ionWidth);
          node.ionTailMat.uniforms.uOpacity.value = 0.14 + act * 0.64;
          node.ionTailMat.uniforms.uTime.value = elapsedSec;
        }

        if (node.dustTailMesh && node.dustTailMat) {
          // Dust tail lags behind the anti-solar line along the negative orbital velocity vector
          _velDir.set(state.vxDir, state.vyDir, state.vzDir);
          _dustDir
            .copy(_antiSunDir)
            .multiplyScalar(0.76)
            .addScaledVector(_velDir, -0.44);
          if (_dustDir.lengthSq() > 1e-6) {
            _dustDir.normalize();
          } else {
            _dustDir.copy(_antiSunDir);
          }
          const dustLen = 1.1 + act * 6.8;
          const dustWidth = 0.72 + act * 1.1;
          _tailQuat.setFromUnitVectors(_upAxis, _dustDir);
          node.dustTailMesh.quaternion.copy(_tailQuat);
          node.dustTailMesh.scale.set(dustWidth, dustLen, dustWidth);
          node.dustTailMat.uniforms.uOpacity.value = 0.08 + act * 0.42;
          node.dustTailMat.uniforms.uTime.value = elapsedSec;
        }
      }
    }

    // Remove stale nodes belonging to deleted bodies or another star system
    for (const existingId of Array.from(nodes.keys())) {
      if (!activeIds.has(existingId)) {
        removeNode(existingId);
      }
    }
  }

  function getBodyPosition(id: string, out: THREE.Vector3): boolean {
    const node = nodes.get(id);
    if (!node || !node.root.visible) return false;
    out.copy(node.bodyGroup.position);
    return true;
  }

  function getSnapshots(): Record<string, CustomBodyLiveState> {
    return snapshots;
  }

  function resetTrails(): void {
    nodes.forEach((node) => {
      node.lastSimDays = Number.NaN;
      const p = node.bodyGroup.position;
      resetOrbitalTrail(node.trail, p.x, p.y, p.z);
    });
  }

  function dispose(): void {
    overlayDisposed = true;
    for (const id of Array.from(nodes.keys())) {
      removeNode(id);
    }
    draftGeo.dispose();
    draftMat.dispose();
    draftPeriGeo.dispose();
    draftPeriMat.dispose();
    comaTexture.dispose();
  }

  return {
    root,
    update,
    getBodyPosition,
    getSnapshots,
    resetTrails,
    dispose,
  };
}
