/**
 * True 1:1 "Real size" Spacecraft Showcase
 *
 * Displays any NASA spacecraft at its true real-world size in meters (e.g., Hubble
 * 13.2 m, JWST 21.2 m, Juno 20.0 m) resting above a clean floor reference ring,
 * alongside a 1.7 m human outline and a crisp real-size scale label.
 *
 * Works identically on desktop/phone (with OrbitControls) and in WebXR VR/AR
 * passthrough (attached to `xrRig` at 1:1 physical meters ~3 m in front of the user).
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

export interface BuiltRealSizeShowcase {
  root: THREE.Group;
  spacecraftId: string;
  realSizeMeters: number;
  /** Suggested orbit distance in meters for desktop/phone camera framing. */
  recommendedCameraDistanceMeters: number;
  /** Center point in local showcase coordinates (meters) to orbit/look at. */
  focusTargetLocal: THREE.Vector3;
  update: (elapsedSec: number) => void;
  dispose: () => void;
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
  floorClearanceMeters = 0.35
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
 * Builds a clean 1.7 m tall procedural human figure outline standing with feet at y = 0.
 */
export function buildHumanScaleSilhouette(heightMeters = 1.7): {
  group: THREE.Group;
  dispose: () => void;
} {
  const group = new THREE.Group();
  group.name = 'real-size-human-silhouette';

  const scale = heightMeters / 1.7;
  const bodyMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.72,
  });
  const outlineMat = new THREE.MeshBasicMaterial({
    color: 0xe0f2fe,
    transparent: true,
    opacity: 0.92,
    wireframe: true,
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
  addPart(new THREE.SphereGeometry(0.11 * scale, 12, 10), 0, 1.59, 0);
  // Torso (0.88..1.44 m)
  addPart(new THREE.CylinderGeometry(0.16 * scale, 0.13 * scale, 0.56 * scale, 10), 0, 1.16, 0);
  // Left & right arms
  addPart(new THREE.CylinderGeometry(0.045 * scale, 0.04 * scale, 0.56 * scale, 8), -0.22, 1.12, 0, 0.12);
  addPart(new THREE.CylinderGeometry(0.045 * scale, 0.04 * scale, 0.56 * scale, 8), 0.22, 1.12, 0, -0.12);
  // Left & right legs (feet touch y = 0)
  addPart(new THREE.CylinderGeometry(0.062 * scale, 0.048 * scale, 0.88 * scale, 8), -0.09, 0.44, 0);
  addPart(new THREE.CylinderGeometry(0.062 * scale, 0.048 * scale, 0.88 * scale, 8), 0.09, 0.44, 0);

  // Crisp height ruler bar beside the human (0..1.7 m)
  const barGeo = new THREE.CylinderGeometry(0.01 * scale, 0.01 * scale, heightMeters, 6);
  geometries.push(barGeo);
  const barMesh = new THREE.Mesh(barGeo, outlineMat);
  barMesh.position.set(-0.42 * scale, heightMeters * 0.5, 0);
  group.add(barMesh);

  // Ground ring at human feet
  const ringGeo = new THREE.RingGeometry(0.28 * scale, 0.34 * scale, 24);
  geometries.push(ringGeo);
  const ringMesh = new THREE.Mesh(ringGeo, bodyMat);
  ringMesh.rotation.x = -Math.PI / 2;
  ringMesh.position.y = 0.005;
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
  widthMeters: number
): { mesh: THREE.Mesh; dispose: () => void } {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, 1024, 256);
  ctx.fillStyle = 'rgba(7, 13, 25, 0.88)';
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(12, 12, 1000, 232, 24);
  ctx.fill();
  ctx.stroke();

  const realMeters = asset.realSizeMeters ?? 4.0;
  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 44px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${asset.shortLabel} — Real Size (1:1)`, 512, 74);

  const approxSuffix = asset.sizeApproximate ? ' (approx.)' : '';
  ctx.fillStyle = '#38bdf8';
  ctx.font = '700 38px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    `${realMeters.toFixed(1)} m span${approxSuffix}  ·  1.7 m human for scale`,
    512,
    144
  );

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '500 28px system-ui, -apple-system, sans-serif';
  ctx.fillText(asset.size ?? `${realMeters.toFixed(1)} m`, 512, 202);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;

  const h = widthMeters * 0.25;
  const geo = new THREE.PlaneGeometry(widthMeters, h);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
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
      tex.dispose();
    },
  };
}

function createPlaceholderRealSizeModel(asset: NasaSpacecraftAsset): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(asset.colorHex || '#cbd5e1'),
    metalness: 0.68,
    roughness: 0.34,
  });
  const panelMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#2563eb'),
    metalness: 0.35,
    roughness: 0.42,
  });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 1.0, 16), mat);
  body.rotation.z = Math.PI / 2;
  g.add(body);
  const wingL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.02, 0.72), panelMat);
  wingL.position.z = -0.52;
  g.add(wingL);
  const wingR = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.02, 0.72), panelMat);
  wingR.position.z = 0.52;
  g.add(wingR);
  return g;
}

export function buildRealSizeShowcase(
  asset: NasaSpacecraftAsset,
  _smoothMode = false
): BuiltRealSizeShowcase {
  const root = new THREE.Group();
  root.name = `real-size-showcase-${asset.id}`;

  let disposed = false;
  const targetMeters = Math.max(0.5, asset.realSizeMeters ?? 4.0);

  // Subtle floor ring & scale crosshairs at y = 0 (works in VR, AR passthrough, and desktop)
  const floorRadius = Math.max(3.2, targetMeters * 0.62);
  const floorRingGeo = new THREE.RingGeometry(floorRadius - 0.06, floorRadius, 48);
  const floorRingMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.32,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const floorRing = new THREE.Mesh(floorRingGeo, floorRingMat);
  floorRing.rotation.x = -Math.PI / 2;
  floorRing.position.y = 0.002;
  root.add(floorRing);

  const innerRingGeo = new THREE.RingGeometry(floorRadius * 0.48, floorRadius * 0.5, 40);
  const innerRingMat = new THREE.MeshBasicMaterial({
    color: 0x94a3b8,
    transparent: true,
    opacity: 0.18,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const innerRing = new THREE.Mesh(innerRingGeo, innerRingMat);
  innerRing.rotation.x = -Math.PI / 2;
  innerRing.position.y = 0.002;
  root.add(innerRing);

  // Spacecraft pivot holding placeholder until NASA GLB loads
  const craftHolder = new THREE.Group();
  craftHolder.name = 'real-size-craft-holder';
  root.add(craftHolder);

  const placeholder = createPlaceholderRealSizeModel(asset);
  craftHolder.add(placeholder);
  const initialMeasure = scaleObjectToRealSizeMeters(placeholder, targetMeters, 0.45);

  let loadedModel: THREE.Group | null = null;
  const focusTargetLocal = new THREE.Vector3(
    0,
    Math.max(1.2, (initialMeasure.boundingBox.min.y + initialMeasure.boundingBox.max.y) * 0.5),
    0
  );

  // 1.7 m human outline standing beside the spacecraft on the floor
  const human = buildHumanScaleSilhouette(1.7);
  const placeHumanAndBanner = (box: THREE.Box3) => {
    const halfX = Math.max(1.1, (box.max.x - box.min.x) * 0.5);
    human.group.position.set(-(halfX + 1.35), 0, 0.35);
    banner.mesh.position.set(0, Math.max(2.6, box.max.y + 0.95), 0);
    focusTargetLocal.set(0, Math.max(1.1, (box.min.y + box.max.y) * 0.5), 0);
  };
  root.add(human.group);

  // Crisp real-size banner above the spacecraft
  const bannerWidth = THREE.MathUtils.clamp(targetMeters * 0.42, 2.2, 6.2);
  const banner = createRealSizeBanner(asset, bannerWidth);
  root.add(banner.mesh);
  placeHumanAndBanner(initialMeasure.boundingBox);

  // Local showcase illumination so spacecraft foils and solar arrays read clearly at 1:1 scale
  const keyLight = new THREE.DirectionalLight(0xfffbeb, 1.8);
  keyLight.position.set(targetMeters * 1.2, targetMeters * 1.6, targetMeters * 1.4);
  root.add(keyLight);
  const fillLight = new THREE.HemisphereLight(0xbae6fd, 0x1e293b, 0.95);
  root.add(fillLight);

  // Load real NASA GLB model on demand and scale to exact realSizeMeters
  if (asset.repoPath && !asset.procedural) {
    const urls = resolveNasaAssetUrls(asset.repoPath);
    void loadNormalizedGlbModel(urls, { targetRadius: 1 }).then((model) => {
      if (!model || disposed) {
        if (model) disposeClonedModelTree(model, false);
        return;
      }
      loadedModel = model;
      placeholder.visible = false;
      craftHolder.add(model);
      const measured = scaleObjectToRealSizeMeters(model, targetMeters, 0.45);
      placeHumanAndBanner(measured.boundingBox);
    });
  }

  return {
    root,
    spacecraftId: asset.id,
    realSizeMeters: targetMeters,
    recommendedCameraDistanceMeters: Math.max(4.8, targetMeters * 1.45),
    focusTargetLocal,
    update: (_elapsedSec) => {
      // Keep spacecraft stationary for accurate 1:1 physical inspection and VR comfort
    },
    dispose: () => {
      disposed = true;
      floorRingGeo.dispose();
      floorRingMat.dispose();
      innerRingGeo.dispose();
      innerRingMat.dispose();
      human.dispose();
      banner.dispose();
      disposeClonedModelTree(placeholder, true);
      if (loadedModel) {
        disposeClonedModelTree(loadedModel, false);
      }
    },
  };
}
