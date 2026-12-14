/**
 * True 1:1 "Real size" Spacecraft Showcase
 *
 * Displays any of the 9 NASA spacecraft at its true real-world size in meters
 * (e.g., Hubble 13.2 m, JWST 21.2 m, Juno 20.0 m, Kepler 4.7 m, Roman ~12.7 m)
 * inside its OWN dedicated THREE.Scene — completely isolated from the Solar System
 * orrery so planets, the Sun, orbits, belts, asteroids, and orrery labels never appear.
 *
 * Features:
 * - Faint starfield dome (disabled in AR passthrough so real room shows through).
 * - 1 m × 1 m floor grid for instant visual scale.
 * - 1.7 m human outline standing beside the craft on the floor, guaranteed never overlapping.
 * - Studio fill + warm Sun-direction key light so metallic foils and solar panels read clearly.
 * - Responsive camera framing that fits both craft and person with ~15% margin on
 *   both desktop (landscape) and phone (portrait).
 */

import * as THREE from 'three';
import {
  NasaSpacecraftAsset,
  resolveNasaAssetUrls,
} from '../data/nasa3dResources';
import { disposeClonedModelTree, loadNormalizedGlbModel } from './nasaAssetLoader';

export interface RealSizeMeasurement {
  scaleFactor: number;
  boundingBox: THREE.Box3;
  measuredMaxDimMeters: number;
}

export interface OrreryIsolationState {
  renderOrreryScene: boolean;
  showOrreryLabels: boolean;
  showSpacecraftOverlays: boolean;
  showBeltAndOrbits: boolean;
}

/**
 * Pure visibility state resolver shared by viewport rendering, DOM label hiding,
 * and automated unit tests.
 */
export function computeOrreryIsolationState(params: {
  realSizeActive: boolean;
  interiorDiveActive: boolean;
}): OrreryIsolationState {
  const isolated = params.realSizeActive || params.interiorDiveActive;
  return {
    renderOrreryScene: !isolated,
    showOrreryLabels: !isolated,
    showSpacecraftOverlays: !isolated,
    showBeltAndOrbits: !isolated,
  };
}

export interface RealSizeCameraFramingParams {
  combinedBox: THREE.Box3;
  fovDeg: number;
  aspect: number;
  /** Target screen-edge margin fraction per side (default 0.15 = 15% margin). */
  marginFraction?: number;
}

export interface RealSizeCameraFraming {
  position: THREE.Vector3;
  target: THREE.Vector3;
  distance: number;
  minDistance: number;
  maxDistance: number;
}

export interface BuiltRealSizeShowcase {
  /** Dedicated isolated scene rendered instead of the Solar System orrery. */
  scene: THREE.Scene;
  /** Showcase content root inside `scene` (repositionable for VR/AR floor placement). */
  root: THREE.Group;
  spacecraftId: string;
  realSizeMeters: number;
  isSimplifiedShape: boolean;
  bannerText: string;
  /** Suggested orbit distance in meters for desktop/phone camera framing. */
  recommendedCameraDistanceMeters: number;
  /** Center point in local showcase coordinates (meters) to orbit/look at. */
  focusTargetLocal: THREE.Vector3;
  /** Returns the spacecraft's world-space bounding box (in showcase coordinates). */
  getCraftBoundingBox: (out?: THREE.Box3) => THREE.Box3;
  /** Returns the 1.7 m human outline's world-space bounding box. */
  getHumanBoundingBox: (out?: THREE.Box3) => THREE.Box3;
  /** Returns the union bounding box of spacecraft + 1.7 m human outline. */
  getCombinedBoundingBox: (out?: THREE.Box3) => THREE.Box3;
  /** Toggles transparent background / hides stars & opaque floor disc for AR passthrough. */
  setArPassthrough: (enabled: boolean) => void;
  /** Shows or hides the in-world 3D banner (useful when desktop uses HTML banner). */
  setBannerVisible: (visible: boolean) => void;
  update: (elapsedSec: number) => void;
  dispose: () => void;
}

/**
 * Formats the concise banner text shown in Real size view, e.g.:
 * "Real size: Hubble 13.2 m long · person 1.7 m"
 * "Real size: Roman ~12.7 m · person 1.7 m · Simplified shape"
 */
export function formatRealSizeBannerText(asset: NasaSpacecraftAsset): string {
  const meters = asset.realSizeMeters ?? 4.0;
  const approxPrefix = asset.sizeApproximate ? '~' : '';
  const sizeNum = Number.isInteger(meters) ? `${meters}` : meters.toFixed(1);

  let sizePhrase = `${approxPrefix}${sizeNum} m`;
  if (asset.id === 'hubble') {
    sizePhrase = '13.2 m long';
  } else if (asset.id === 'jwst') {
    sizePhrase = '21.2 × 14.2 m sunshield';
  } else if (asset.id === 'juno') {
    sizePhrase = '~20 m across';
  } else if (asset.id === 'kepler') {
    sizePhrase = '4.7 m tall';
  } else if (asset.id === 'cassini-huygens') {
    sizePhrase = '6.8 m tall';
  } else if (asset.id === 'parker-solar-probe') {
    sizePhrase = '~3 m tall';
  } else if (asset.id === 'tess') {
    sizePhrase = '~3.7 m across';
  } else if (asset.id === 'dscovr') {
    sizePhrase = '~1.8 m body';
  } else if (asset.id === 'roman') {
    sizePhrase = '~12.7 m tall';
  }

  const simplifiedNote = asset.procedural || !asset.repoPath ? ' · Simplified shape' : '';
  return `Real size: ${asset.shortLabel} ${sizePhrase} · person 1.7 m${simplifiedNote}`;
}

/**
 * Pure scale computation: computes uniform scale factor to size a mesh whose largest
 * bounding-box dimension is `measuredMaxDim` to `targetRealSizeMeters`.
 */
export function computeRealSizeScaleFactor(
  measuredMaxDim: number,
  targetRealSizeMeters: number
): number {
  if (!Number.isFinite(measuredMaxDim) || measuredMaxDim <= 1e-6) return 1;
  if (!Number.isFinite(targetRealSizeMeters) || targetRealSizeMeters <= 0) return 1;
  return targetRealSizeMeters / measuredMaxDim;
}

/**
 * Uniformly scales `object` so its largest bounding-box axis matches `targetRealSizeMeters`,
 * and repositions its local bottom to `y = floorClearanceMeters`.
 */
export function scaleObjectToRealSizeMeters(
  object: THREE.Object3D,
  targetRealSizeMeters: number,
  floorClearanceMeters = 0.25
): RealSizeMeasurement {
  object.scale.setScalar(1);
  object.position.set(0, 0, 0);
  object.updateMatrixWorld(true);

  const initialBox = new THREE.Box3().setFromObject(object);
  const initialSize = new THREE.Vector3();
  initialBox.getSize(initialSize);
  const initialMaxDim = Math.max(initialSize.x, initialSize.y, initialSize.z);
  const scaleFactor = computeRealSizeScaleFactor(initialMaxDim, targetRealSizeMeters);

  object.scale.setScalar(scaleFactor);
  object.updateMatrixWorld(true);

  const scaledBox = new THREE.Box3().setFromObject(object);
  const center = new THREE.Vector3();
  scaledBox.getCenter(center);

  // Center horizontally at X=0, Z=0 and rest cleanly above the floor at y = floorClearanceMeters
  object.position.set(
    -center.x,
    floorClearanceMeters - scaledBox.min.y,
    -center.z
  );
  object.updateMatrixWorld(true);

  const finalBox = new THREE.Box3().setFromObject(object);
  const finalSize = new THREE.Vector3();
  finalBox.getSize(finalSize);
  const measuredMaxDimMeters = Math.max(finalSize.x, finalSize.y, finalSize.z);

  return {
    scaleFactor,
    boundingBox: finalBox,
    measuredMaxDimMeters,
  };
}

/**
 * Computes exact camera position and orbit target so all 8 corners of `combinedBox`
 * (spacecraft + 1.7 m person) fit cleanly inside the viewport with ~15% margin on
 * both desktop (landscape) and phone (portrait), looking slightly down from a
 * human-scale side vantage point.
 */
export function computeRealSizeCameraFraming({
  combinedBox,
  fovDeg,
  aspect,
  marginFraction = 0.15,
}: RealSizeCameraFramingParams): RealSizeCameraFraming {
  const safeAspect = Number.isFinite(aspect) && aspect > 0.1 ? aspect : 16 / 9;
  const safeFovDeg = THREE.MathUtils.clamp(Number.isFinite(fovDeg) ? fovDeg : 48, 20, 95);
  const clampedMargin = THREE.MathUtils.clamp(marginFraction, 0.05, 0.35);

  const target = new THREE.Vector3();
  const size = new THREE.Vector3();
  combinedBox.getCenter(target);
  combinedBox.getSize(size);
  const maxSpan = Math.max(2.0, size.x, size.y, size.z);

  // Side-three-quarter angle looking slightly down from near human eye height
  const azimuthRad = THREE.MathUtils.degToRad(20);
  const elevationRad = THREE.MathUtils.degToRad(13);
  const viewDir = new THREE.Vector3(
    Math.sin(azimuthRad) * Math.cos(elevationRad),
    Math.sin(elevationRad),
    Math.cos(azimuthRad) * Math.cos(elevationRad)
  ).normalize();

  const worldUp = new THREE.Vector3(0, 1, 0);
  const rightAxis = new THREE.Vector3().crossVectors(worldUp, viewDir).normalize();
  const upAxis = new THREE.Vector3().crossVectors(viewDir, rightAxis).normalize();

  const vHalfTan = Math.tan(THREE.MathUtils.degToRad(safeFovDeg * 0.5));
  const hHalfTan = vHalfTan * safeAspect;
  // Require projected corners to stay within (1 - 2 * marginFraction) of the half-extents?
  // Note: NDC spans [-1, +1] (total 2.0), so 15% margin on each edge means |ndc| <= 1 - 2*0.15 = 0.70,
  // or 15% of half-height (~0.85 NDC) when margin is measured per half. Using (1 - margin * 1.4)
  // gives a generous ~14–16% margin on both edges while keeping craft large and detailed.
  const usableFraction = Math.max(0.55, 1 - clampedMargin * 1.45);
  const effV = vHalfTan * usableFraction;
  const effH = hHalfTan * usableFraction;

  // Test all 8 corners of the combined bounding box in camera basis
  let requiredDist = 3.2;
  const corner = new THREE.Vector3();
  const rel = new THREE.Vector3();
  for (let ix = 0; ix < 2; ix++) {
    const cx = ix === 0 ? combinedBox.min.x : combinedBox.max.x;
    for (let iy = 0; iy < 2; iy++) {
      const cy = iy === 0 ? combinedBox.min.y : combinedBox.max.y;
      for (let iz = 0; iz < 2; iz++) {
        const cz = iz === 0 ? combinedBox.min.z : combinedBox.max.z;
        corner.set(cx, cy, cz);
        rel.subVectors(corner, target);
        const xCam = Math.abs(rel.dot(rightAxis));
        const yCam = Math.abs(rel.dot(upAxis));
        // Positive zTowardCam means corner is closer to camera than `target`
        const zTowardCam = rel.dot(viewDir);
        const dH = xCam / Math.max(1e-4, effH) + zTowardCam;
        const dV = yCam / Math.max(1e-4, effV) + zTowardCam;
        requiredDist = Math.max(requiredDist, dH, dV);
      }
    }
  }

  const position = target.clone().addScaledVector(viewDir, requiredDist);
  // Keep camera at least near human eye height (1.65 m) looking slightly down
  if (position.y < 1.65) {
    position.y = 1.65;
  }

  const distance = position.distanceTo(target);
  return {
    position,
    target,
    distance,
    minDistance: Math.max(1.2, maxSpan * 0.22),
    maxDistance: Math.max(24, distance * 4.2),
  };
}

/**
 * Builds a clean 1.7 m tall procedural human figure outline standing with feet at y = 0.
 */
export function buildHumanScaleSilhouette(heightMeters = 1.7): {
  group: THREE.Group;
  dispose: () => void;
} {
  const group = new THREE.Group();
  group.name = 'real-size-human-silhouette';

  const scale = heightMeters / 1.7;
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 0.45,
    roughness: 0.42,
    metalness: 0.15,
    transparent: true,
    opacity: 0.86,
  });
  const outlineMat = new THREE.MeshBasicMaterial({
    color: 0xe0f2fe,
    transparent: true,
    opacity: 0.92,
  });

  const geometries: THREE.BufferGeometry[] = [];
  const addPart = (
    geo: THREE.BufferGeometry,
    x: number,
    y: number,
    z: number,
    rotZ = 0
  ) => {
    geometries.push(geo);
    const mesh = new THREE.Mesh(geo, bodyMat);
    mesh.position.set(x * scale, y * scale, z * scale);
    mesh.rotation.z = rotZ;
    group.add(mesh);
  };

  // Head (top at 1.70 m: center 1.59, radius 0.11)
  addPart(new THREE.SphereGeometry(0.11 * scale, 14, 12), 0, 1.59, 0);
  // Neck
  addPart(new THREE.CylinderGeometry(0.052 * scale, 0.06 * scale, 0.08 * scale, 10), 0, 1.46, 0);
  // Torso (0.88..1.44 m)
  addPart(new THREE.CylinderGeometry(0.17 * scale, 0.13 * scale, 0.56 * scale, 12), 0, 1.16, 0);
  // Left & right arms
  addPart(new THREE.CylinderGeometry(0.045 * scale, 0.038 * scale, 0.56 * scale, 8), -0.23, 1.12, 0, 0.12);
  addPart(new THREE.CylinderGeometry(0.045 * scale, 0.038 * scale, 0.56 * scale, 8), 0.23, 1.12, 0, -0.12);
  // Left & right legs (feet touch y = 0)
  addPart(new THREE.CylinderGeometry(0.064 * scale, 0.048 * scale, 0.88 * scale, 10), -0.09, 0.44, 0);
  addPart(new THREE.CylinderGeometry(0.064 * scale, 0.048 * scale, 0.88 * scale, 10), 0.09, 0.44, 0);

  // Crisp height ruler bar beside the human (0..1.7 m) with top/bottom ticks
  const barGeo = new THREE.CylinderGeometry(0.012 * scale, 0.012 * scale, heightMeters, 6);
  geometries.push(barGeo);
  const barMesh = new THREE.Mesh(barGeo, outlineMat);
  barMesh.position.set(-0.42 * scale, heightMeters * 0.5, 0);
  group.add(barMesh);

  const tickGeo = new THREE.BoxGeometry(0.16 * scale, 0.018 * scale, 0.018 * scale);
  geometries.push(tickGeo);
  const topTick = new THREE.Mesh(tickGeo, outlineMat);
  topTick.position.set(-0.36 * scale, heightMeters, 0);
  group.add(topTick);
  const botTick = new THREE.Mesh(tickGeo, outlineMat);
  botTick.position.set(-0.36 * scale, 0.01, 0);
  group.add(botTick);

  // Ground ring at human feet
  const ringGeo = new THREE.RingGeometry(0.28 * scale, 0.34 * scale, 24);
  geometries.push(ringGeo);
  const ringMesh = new THREE.Mesh(ringGeo, outlineMat);
  ringMesh.rotation.x = -Math.PI / 2;
  ringMesh.position.y = 0.008;
  group.add(ringMesh);

  return {
    group,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      bodyMat.dispose();
      outlineMat.dispose();
    },
  };
}

function createRealSizeBanner(
  asset: NasaSpacecraftAsset,
  bannerText: string,
  widthMeters: number
): { mesh: THREE.Mesh; dispose: () => void } {
  let tex: THREE.CanvasTexture | null = null;
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 240;
    const ctx = canvas.getContext('2d');

    if (ctx) {
      ctx.clearRect(0, 0, 1024, 240);
      ctx.fillStyle = 'rgba(7, 13, 25, 0.90)';
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(12, 12, 1000, 216, 24);
      } else {
        ctx.rect(12, 12, 1000, 216);
      }
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 40px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(bannerText, 512, 92, 940);

      ctx.fillStyle = '#94a3b8';
      ctx.font = '500 28px system-ui, -apple-system, sans-serif';
      ctx.fillText(asset.size ?? `${(asset.realSizeMeters ?? 4.0).toFixed(1)} m`, 512, 166, 940);
    }

    tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
  }

  const h = widthMeters * (240 / 1024);
  const geo = new THREE.PlaneGeometry(widthMeters, h);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    color: tex ? 0xffffff : 0x0f172a,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'real-size-banner';

  return {
    mesh,
    dispose: () => {
      geo.dispose();
      mat.dispose();
      tex?.dispose();
    },
  };
}

/**
 * Procedural multi-part spacecraft shape used immediately while GLBs load
 * and permanently as the "Simplified shape" for spacecraft without a GLB (e.g. Roman).
 */
function createProceduralRealSizeModel(asset: NasaSpacecraftAsset): THREE.Group {
  const g = new THREE.Group();
  g.name = `real-size-procedural-${asset.id}`;

  const bodyMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(asset.colorHex || '#cbd5e1'),
    metalness: 0.72,
    roughness: 0.32,
  });
  const goldFoilMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    metalness: 0.82,
    roughness: 0.28,
  });
  const panelMat = new THREE.MeshStandardMaterial({
    color: 0x1d4ed8,
    metalness: 0.35,
    roughness: 0.44,
  });
  const darkApertureMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    metalness: 0.25,
    roughness: 0.55,
  });

  if (asset.id === 'roman') {
    // Nancy Grace Roman Space Telescope simplified shape (~12.7 m tall, sunshield + optical barrel + bus)
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.21, 0.72, 20), bodyMat);
    barrel.position.set(0, 0.1, 0);
    g.add(barrel);

    const aperture = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.06, 20), darkApertureMat);
    aperture.position.set(0, 0.46, 0);
    g.add(aperture);

    const bus = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.22, 0.26, 6), goldFoilMat);
    bus.position.set(0, -0.34, 0);
    g.add(bus);

    // Sunshield / solar array wall along sunward side
    const sunshield = new THREE.Mesh(new THREE.BoxGeometry(0.46, 1.0, 0.03), panelMat);
    sunshield.position.set(0, 0.02, 0.26);
    g.add(sunshield);

    const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.04, 0.05, 16), bodyMat);
    dish.rotation.x = Math.PI / 2;
    dish.position.set(0, -0.34, -0.26);
    g.add(dish);
    return g;
  }

  // Generic crisp multi-part telescope/probe silhouette while GLB streams in
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.2, 1.0, 18), bodyMat);
  barrel.rotation.z = Math.PI / 2;
  g.add(barrel);

  const busRing = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.26, 12), goldFoilMat);
  busRing.rotation.z = Math.PI / 2;
  busRing.position.x = -0.18;
  g.add(busRing);

  const wingL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.025, 0.74), panelMat);
  wingL.position.z = -0.54;
  g.add(wingL);

  const wingR = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.025, 0.74), panelMat);
  wingR.position.z = 0.54;
  g.add(wingR);

  return g;
}

/**
 * Builds a subtle, low-cost starfield dome for the isolated showcase scene.
 */
function buildShowcaseStarDome(smoothMode: boolean): {
  points: THREE.Points;
  dispose: () => void;
} {
  const count = smoothMode ? 450 : 900;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const radius = 240;

  // Deterministic pseudo-random stars (no flicker or drift)
  let seed = 133791;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < count; i++) {
    const u = rand() * 2 - 1;
    const theta = rand() * Math.PI * 2;
    const s = Math.sqrt(Math.max(0, 1 - u * u));
    positions[i * 3] = radius * s * Math.cos(theta);
    positions[i * 3 + 1] = radius * u;
    positions[i * 3 + 2] = radius * s * Math.sin(theta);

    const b = 0.28 + rand() * 0.42;
    const tint = rand();
    colors[i * 3] = b * (tint > 0.75 ? 1.0 : 0.86);
    colors[i * 3 + 1] = b * 0.92;
    colors[i * 3 + 2] = b * (tint < 0.35 ? 1.0 : 0.88);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const mat = new THREE.PointsMaterial({
    size: 1.45,
    sizeAttenuation: false,
    vertexColors: true,
    transparent: true,
    opacity: 0.58,
    depthWrite: false,
  });

  const points = new THREE.Points(geo, mat);
  points.name = 'real-size-star-dome';
  points.frustumCulled = false;

  return {
    points,
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}

export interface BuildRealSizeShowcaseOptions {
  smoothMode?: boolean;
  environment?: THREE.Texture | null;
  /** Called if an async NASA GLB finishes loading and updates the craft bounding box. */
  onBoundsUpdated?: (combinedBox: THREE.Box3) => void;
}

export function buildRealSizeShowcase(
  asset: NasaSpacecraftAsset,
  options: boolean | BuildRealSizeShowcaseOptions = false
): BuiltRealSizeShowcase {
  const opts: BuildRealSizeShowcaseOptions =
    typeof options === 'boolean' ? { smoothMode: options } : options;
  const smoothMode = Boolean(opts.smoothMode);

  const showcaseScene = new THREE.Scene();
  showcaseScene.name = `real-size-scene-${asset.id}`;
  const opaqueBgColor = new THREE.Color(0x050811);
  showcaseScene.background = opaqueBgColor;
  if (opts.environment) {
    showcaseScene.environment = opts.environment;
  }

  const starDome = buildShowcaseStarDome(smoothMode);
  showcaseScene.add(starDome.points);

  const root = new THREE.Group();
  root.name = `real-size-showcase-${asset.id}`;
  showcaseScene.add(root);

  let disposed = false;
  const targetMeters = Math.max(0.5, asset.realSizeMeters ?? 4.0);
  const isSimplifiedShape = Boolean(asset.procedural || !asset.repoPath);
  const bannerText = formatRealSizeBannerText(asset);

  // 1 m × 1 m floor grid sized as an even integer of meters so every square is exactly 1 m
  const gridSizeMeters = Math.max(12, Math.ceil((targetMeters + 10) / 2) * 2);
  const floorGrid = new THREE.GridHelper(
    gridSizeMeters,
    gridSizeMeters,
    0x38bdf8,
    0x1e3a5f
  );
  floorGrid.name = 'real-size-1m-floor-grid';
  floorGrid.position.y = 0.002;
  const gridMats = Array.isArray(floorGrid.material)
    ? floorGrid.material
    : [floorGrid.material];
  for (const gm of gridMats) {
    gm.transparent = true;
    gm.opacity = 0.42;
    gm.depthWrite = false;
  }
  root.add(floorGrid);

  // Subtle dark floor pad beneath the 1 m grid (hidden in AR passthrough)
  const floorDiscGeo = new THREE.CircleGeometry(gridSizeMeters * 0.62, 48);
  const floorDiscMat = new THREE.MeshStandardMaterial({
    color: 0x070d19,
    roughness: 0.92,
    metalness: 0.05,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const floorDisc = new THREE.Mesh(floorDiscGeo, floorDiscMat);
  floorDisc.name = 'real-size-floor-disc';
  floorDisc.rotation.x = -Math.PI / 2;
  floorDisc.position.y = -0.004;
  root.add(floorDisc);

  // Spacecraft pivot holding procedural model (or placeholder until NASA GLB loads)
  const craftHolder = new THREE.Group();
  craftHolder.name = 'real-size-craft-holder';
  root.add(craftHolder);

  const placeholder = createProceduralRealSizeModel(asset);
  craftHolder.add(placeholder);
  const floorClearance = targetMeters <= 3.5 ? 0.15 : 0.28;
  let activeCraftObj: THREE.Object3D = placeholder;
  const initialMeasure = scaleObjectToRealSizeMeters(placeholder, targetMeters, floorClearance);

  let loadedModel: THREE.Group | null = null;
  const focusTargetLocal = new THREE.Vector3();

  // 1.7 m human outline standing cleanly beside the spacecraft on the floor (y = 0)
  const human = buildHumanScaleSilhouette(1.7);
  root.add(human.group);

  // Measure human local half-width once so placement is guaranteed non-overlapping
  human.group.updateMatrixWorld(true);
  const humanLocalBox = new THREE.Box3().setFromObject(human.group);
  const humanHalfWidth = Math.max(0.45, (humanLocalBox.max.x - humanLocalBox.min.x) * 0.5);
  const humanCenterOffsetX = (humanLocalBox.min.x + humanLocalBox.max.x) * 0.5;

  // Crisp in-world 3D banner above the spacecraft (primarily for VR/AR headsets)
  const bannerWidth = THREE.MathUtils.clamp(targetMeters * 0.52, 2.4, 7.0);
  const banner = createRealSizeBanner(asset, bannerText, bannerWidth);
  root.add(banner.mesh);

  const getCraftBoundingBox = (out = new THREE.Box3()): THREE.Box3 => {
    root.updateMatrixWorld(true);
    return out.setFromObject(activeCraftObj);
  };

  const getHumanBoundingBox = (out = new THREE.Box3()): THREE.Box3 => {
    root.updateMatrixWorld(true);
    return out.setFromObject(human.group);
  };

  const getCombinedBoundingBox = (out = new THREE.Box3()): THREE.Box3 => {
    const cBox = getCraftBoundingBox(new THREE.Box3());
    const hBox = getHumanBoundingBox(new THREE.Box3());
    return out.copy(cBox).union(hBox);
  };

  const placeHumanAndBanner = (craftBox: THREE.Box3) => {
    const gapMeters = Math.max(0.85, Math.min(2.2, targetMeters * 0.1));
    // Guarantee human's rightmost edge (max.x) sits strictly to the left of craftBox.min.x by gapMeters
    const humanX = craftBox.min.x - gapMeters - humanHalfWidth - humanCenterOffsetX;
    human.group.position.set(humanX, 0, 0);
    human.group.updateMatrixWorld(true);

    const combined = getCombinedBoundingBox(new THREE.Box3());
    const combinedCenter = new THREE.Vector3();
    combined.getCenter(combinedCenter);
    focusTargetLocal.copy(combinedCenter);

    banner.mesh.position.set(
      combinedCenter.x,
      Math.max(2.5, combined.max.y + 0.75),
      0
    );
  };

  placeHumanAndBanner(initialMeasure.boundingBox);

  // Studio illumination + one warm key light from the Sun's direction
  const keyLight = new THREE.DirectionalLight(0xfffbeb, 2.15);
  keyLight.position.set(targetMeters * 1.4 + 4, targetMeters * 1.5 + 5, targetMeters * 1.2 + 4);
  root.add(keyLight);

  const studioHemi = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 1.05);
  root.add(studioHemi);

  const rimFillLight = new THREE.DirectionalLight(0x93c5fd, 0.58);
  rimFillLight.position.set(-(targetMeters + 4), targetMeters * 0.7 + 2, -(targetMeters + 3));
  root.add(rimFillLight);

  // Load real NASA GLB model on demand and scale to exact realSizeMeters
  if (asset.repoPath && !asset.procedural && typeof window !== 'undefined') {
    const urls = resolveNasaAssetUrls(asset.repoPath);
    void loadNormalizedGlbModel(urls, { targetRadius: 1 })
      .then((model) => {
        if (!model || disposed) {
          if (model) disposeClonedModelTree(model, false);
          return;
        }
        loadedModel = model;
        placeholder.visible = false;
        craftHolder.add(model);
        activeCraftObj = model;
        const measured = scaleObjectToRealSizeMeters(model, targetMeters, floorClearance);
        placeHumanAndBanner(measured.boundingBox);
        opts.onBoundsUpdated?.(getCombinedBoundingBox(new THREE.Box3()));
      })
      .catch(() => {
        // Keep procedural fallback if model load fails
      });
  }

  const initialFraming = computeRealSizeCameraFraming({
    combinedBox: getCombinedBoundingBox(new THREE.Box3()),
    fovDeg: 48,
    aspect: 16 / 9,
  });

  return {
    scene: showcaseScene,
    root,
    spacecraftId: asset.id,
    realSizeMeters: targetMeters,
    isSimplifiedShape,
    bannerText,
    recommendedCameraDistanceMeters: initialFraming.distance,
    focusTargetLocal,
    getCraftBoundingBox,
    getHumanBoundingBox,
    getCombinedBoundingBox,
    setArPassthrough: (enabled: boolean) => {
      showcaseScene.background = enabled ? null : opaqueBgColor;
      starDome.points.visible = !enabled;
      floorDisc.visible = !enabled;
    },
    setBannerVisible: (visible: boolean) => {
      banner.mesh.visible = visible;
    },
    update: (_elapsedSec) => {
      // Keep spacecraft stationary for accurate 1:1 physical inspection and VR comfort
    },
    dispose: () => {
      disposed = true;
      starDome.dispose();
      floorGrid.geometry.dispose();
      for (const gm of gridMats) {
        gm.dispose();
      }
      floorDiscGeo.dispose();
      floorDiscMat.dispose();
      human.dispose();
      banner.dispose();
      disposeClonedModelTree(placeholder, true);
      if (loadedModel) {
        disposeClonedModelTree(loadedModel, false);
      }
      showcaseScene.clear();
    },
  };
}
