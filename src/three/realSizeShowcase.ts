/**
 * True 1:1 "Real size" Spacecraft Showcase
 *
 * Displays any of the 9 NASA spacecraft at its true real-world size in meters
 * (e.g., Hubble 13.2 m, JWST 21.2 m, Juno 20.0 m, Kepler 4.7 m, Parker ~3 m tall
 * with its 2.3 m heat shield on top, Cassini 6.8 m tall, DSCOVR 1.8 m body,
 * TESS 3.7 m span, Roman ~12.7 m tall) inside its OWN dedicated THREE.Scene —
 * completely isolated from the Solar System orrery.
 *
 * Features:
 * - Scales each spacecraft by its listed NASA reference dimension (not blindly
 *   by the longest antenna or boom).
 * - Orients upright craft (+Y up), rests floor-standing craft flush at y = 0,
 *   and supports boom-underslung craft (Parker, Cassini) on a plain display stand
 *   from y = 0 up to the solid body underside so nothing floats or sinks below the floor.
 * - Places the 1.7 m human outline >= 1.0 m from the nearest craft part on the floor
 *   and frames both with zero 2D screen-space overlap on desktop and phone portrait.
 */

import * as THREE from 'three';
import {
  NasaSpacecraftAsset,
  resolveNasaAssetUrls,
  SpacecraftRealSizeMeasureAxis,
  SpacecraftRealSizeSpec,
} from '../data/nasa3dResources';
import { disposeClonedModelTree, loadNormalizedGlbModel } from './nasaAssetLoader';

export interface RealSizeMeasurement {
  scaleFactor: number;
  boundingBox: THREE.Box3;
  measuredMaxDimMeters: number;
  measuredReferenceMeters: number;
  solidBodyMinY: number;
}

export interface RealSizeScaleOptions {
  spec?: SpacecraftRealSizeSpec;
  floorClearanceMeters?: number;
  /** If true (default when spec is passed), applies spec.upRotationRad before measuring. */
  applyUpRotation?: boolean;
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
  surfaceWalkActive?: boolean;
}): OrreryIsolationState {
  const isolated =
    params.realSizeActive || params.interiorDiveActive || Boolean(params.surfaceWalkActive);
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
  /** Optional separate craft & human boxes used to guarantee zero 2D screen-space overlap. */
  craftBox?: THREE.Box3;
  humanBox?: THREE.Box3;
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
  usesStand: boolean;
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
  /** Returns the display stand's world-space bounding box, or null if craft rests on the floor. */
  getStandBoundingBox: (out?: THREE.Box3) => THREE.Box3 | null;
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
 * "Real size: Parker Solar ~3 m tall · person 1.7 m · on a stand"
 * "Real size: Roman ~12.7 m tall · person 1.7 m · Simplified shape"
 */
export function formatRealSizeBannerText(asset: NasaSpacecraftAsset): string {
  const meters = asset.realSizeSpec?.referenceMeters ?? asset.realSizeMeters ?? 4.0;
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

  const standNote = asset.realSizeSpec?.usesStand ? ' · on a stand' : '';
  const simplifiedNote = asset.procedural || !asset.repoPath ? ' · Simplified shape' : '';
  return `Real size: ${asset.shortLabel} ${sizePhrase} · person 1.7 m${standNote}${simplifiedNote}`;
}

/**
 * Pure scale computation: computes uniform scale factor to size a mesh whose measured
 * reference dimension is `measuredDim` to `targetRealSizeMeters`.
 */
export function computeRealSizeScaleFactor(
  measuredDim: number,
  targetRealSizeMeters: number
): number {
  if (!Number.isFinite(measuredDim) || measuredDim <= 1e-6) return 1;
  if (!Number.isFinite(targetRealSizeMeters) || targetRealSizeMeters <= 0) return 1;
  return targetRealSizeMeters / measuredDim;
}

function readBoxAxisSpan(box: THREE.Box3, axis: SpacecraftRealSizeMeasureAxis): number {
  const sz = new THREE.Vector3();
  box.getSize(sz);
  if (axis === 'x') return sz.x;
  if (axis === 'y') return sz.y;
  if (axis === 'z') return sz.z;
  if (axis === 'horizontalSpan') return Math.max(sz.x, sz.z);
  return Math.max(sz.x, sz.y, sz.z);
}

/**
 * Measures the world-space bounding box of ONLY the specified named mesh(es)' own
 * geometries (never recursing into child booms or antennas parented under those nodes).
 */
export function measureNamedMeshesOwnBox(
  root: THREE.Object3D,
  partNames: ReadonlyArray<string>
): THREE.Box3 | null {
  if (partNames.length === 0) return null;
  const wanted = new Set(partNames);
  const combined = new THREE.Box3();
  const meshBox = new THREE.Box3();
  let found = false;

  root.updateMatrixWorld(true);
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.geometry) return;
    const directMatch = wanted.has(obj.name);
    const parentPrimitiveMatch =
      !directMatch &&
      Boolean(
        obj.parent &&
          wanted.has(obj.parent.name) &&
          (obj.name === '' || obj.name.startsWith(obj.parent.name))
      );
    if (!directMatch && !parentPrimitiveMatch) return;
    if (!obj.geometry.boundingBox) {
      obj.geometry.computeBoundingBox();
    }
    if (!obj.geometry.boundingBox) return;
    meshBox.copy(obj.geometry.boundingBox).applyMatrix4(obj.matrixWorld);
    combined.union(meshBox);
    found = true;
  });

  return found && !combined.isEmpty() ? combined : null;
}

/**
 * Orients (when `spec` is supplied) and uniformly scales `object` so its listed NASA
 * reference dimension matches `targetRealSizeMeters` (or `spec.measurePartTargetMeters`
 * when measuring a rigid sub-assembly), centers it horizontally at X=0, Z=0, and grounds
 * its lowest vertex at `y = floorClearanceMeters` (default 0.0 for floor-standing craft,
 * or 0.04 m for craft mounted on a plain display stand).
 */
export function scaleObjectToRealSizeMeters(
  object: THREE.Object3D,
  targetRealSizeMeters: number,
  floorClearanceOrOptions: number | RealSizeScaleOptions = 0
): RealSizeMeasurement {
  const opts: RealSizeScaleOptions =
    typeof floorClearanceOrOptions === 'number'
      ? { floorClearanceMeters: floorClearanceOrOptions }
      : floorClearanceOrOptions;
  const spec = opts.spec;
  const applyUpRotation = opts.applyUpRotation ?? Boolean(spec);
  const defaultClearance = spec?.usesStand ? 0.04 : 0.0;
  const floorClearanceMeters = opts.floorClearanceMeters ?? defaultClearance;

  object.scale.setScalar(1);
  object.position.set(0, 0, 0);
  if (spec && applyUpRotation) {
    object.rotation.set(
      spec.upRotationRad[0],
      spec.upRotationRad[1],
      spec.upRotationRad[2]
    );
  } else if (!spec) {
    object.rotation.set(0, 0, 0);
  }
  object.updateMatrixWorld(true);

  const initialFullBox = new THREE.Box3().setFromObject(object);
  const axis: SpacecraftRealSizeMeasureAxis = spec?.measureAxis ?? 'max';

  let usedPartBox = false;
  let initialMeasureBox = initialFullBox;
  if (spec?.measurePartNames && spec.measurePartNames.length > 0) {
    const partBox = measureNamedMeshesOwnBox(object, spec.measurePartNames);
    if (partBox && readBoxAxisSpan(partBox, axis) > 1e-6) {
      initialMeasureBox = partBox;
      usedPartBox = true;
    }
  }

  const rawMeasuredDim = readBoxAxisSpan(initialMeasureBox, axis);
  const desiredDimMeters =
    usedPartBox && spec?.measurePartTargetMeters
      ? spec.measurePartTargetMeters
      : spec?.referenceMeters ?? targetRealSizeMeters;

  const scaleFactor = computeRealSizeScaleFactor(rawMeasuredDim, desiredDimMeters);

  object.scale.setScalar(scaleFactor);
  object.updateMatrixWorld(true);

  const scaledBox = new THREE.Box3().setFromObject(object);
  const center = new THREE.Vector3();
  scaledBox.getCenter(center);

  // Center horizontally at X=0, Z=0 and ground min.y at y = floorClearanceMeters (0 for floor craft)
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

  let measuredReferenceMeters = readBoxAxisSpan(finalBox, axis);
  if (usedPartBox && spec?.measurePartNames) {
    const finalPartBox = measureNamedMeshesOwnBox(object, spec.measurePartNames);
    if (finalPartBox) {
      measuredReferenceMeters = readBoxAxisSpan(finalPartBox, axis);
    }
  }

  // Locate solid body underside so display stands support the bus rather than thin booms
  let solidBodyMinY = finalBox.min.y;
  if (spec?.usesStand) {
    let resolved = false;
    if (spec.solidBodyPartNames && spec.solidBodyPartNames.length > 0) {
      const solidBox = measureNamedMeshesOwnBox(object, spec.solidBodyPartNames);
      if (solidBox && solidBox.min.y > finalBox.min.y + 0.08) {
        solidBodyMinY = solidBox.min.y;
        resolved = true;
      }
    }
    if (!resolved) {
      const frac = THREE.MathUtils.clamp(spec.standSupportHeightFraction ?? 0.35, 0.12, 0.65);
      solidBodyMinY = finalBox.min.y + finalSize.y * frac;
    }
  }

  return {
    scaleFactor,
    boundingBox: finalBox,
    measuredMaxDimMeters,
    measuredReferenceMeters,
    solidBodyMinY,
  };
}

/**
 * Projects all 8 corners of `box` through `cam` and returns its 2D screen NDC X/Y bounds.
 */
export function projectBoxToNdcBounds(
  box: THREE.Box3,
  cam: THREE.PerspectiveCamera
): { minX: number; maxX: number; minY: number; maxY: number } {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const corner = new THREE.Vector3();
  for (let ix = 0; ix < 2; ix++) {
    const cx = ix === 0 ? box.min.x : box.max.x;
    for (let iy = 0; iy < 2; iy++) {
      const cy = iy === 0 ? box.min.y : box.max.y;
      for (let iz = 0; iz < 2; iz++) {
        const cz = iz === 0 ? box.min.z : box.max.z;
        corner.set(cx, cy, cz).project(cam);
        if (corner.x < minX) minX = corner.x;
        if (corner.x > maxX) maxX = corner.x;
        if (corner.y < minY) minY = corner.y;
        if (corner.y > maxY) maxY = corner.y;
      }
    }
  }
  return { minX, maxX, minY, maxY };
}

/**
 * Computes exact camera position and orbit target so all 8 corners of `combinedBox`
 * (spacecraft + 1.7 m person) fit cleanly inside the viewport with ~15% margin on
 * both desktop (landscape) and phone (portrait), while guaranteeing the person
 * stands visibly beside the spacecraft with zero 2D screen-space overlap.
 */
export function computeRealSizeCameraFraming({
  combinedBox,
  fovDeg,
  aspect,
  marginFraction = 0.15,
  craftBox,
  humanBox,
}: RealSizeCameraFramingParams): RealSizeCameraFraming {
  const safeAspect = Number.isFinite(aspect) && aspect > 0.1 ? aspect : 16 / 9;
  const safeFovDeg = THREE.MathUtils.clamp(Number.isFinite(fovDeg) ? fovDeg : 48, 20, 95);
  const clampedMargin = THREE.MathUtils.clamp(marginFraction, 0.05, 0.35);

  const target = new THREE.Vector3();
  const size = new THREE.Vector3();
  combinedBox.getCenter(target);
  combinedBox.getSize(size);
  const maxSpan = Math.max(2.0, size.x, size.y, size.z);

  const vHalfTan = Math.tan(THREE.MathUtils.degToRad(safeFovDeg * 0.5));
  const hHalfTan = vHalfTan * safeAspect;
  const usableFraction = Math.max(0.55, 1 - clampedMargin * 1.45);
  const effV = vHalfTan * usableFraction;
  const effH = hHalfTan * usableFraction;

  const worldUp = new THREE.Vector3(0, 1, 0);
  const rightAxis = new THREE.Vector3();
  const upAxis = new THREE.Vector3();
  const viewDir = new THREE.Vector3();
  const corner = new THREE.Vector3();
  const rel = new THREE.Vector3();

  const solveForAngles = (azDeg: number, elDeg: number): THREE.Vector3 => {
    const az = THREE.MathUtils.degToRad(azDeg);
    const el = THREE.MathUtils.degToRad(elDeg);
    viewDir
      .set(
        Math.sin(az) * Math.cos(el),
        Math.sin(el),
        Math.cos(az) * Math.cos(el)
      )
      .normalize();

    rightAxis.crossVectors(worldUp, viewDir).normalize();
    upAxis.crossVectors(viewDir, rightAxis).normalize();

    let requiredDist = 3.2;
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
          const zTowardCam = rel.dot(viewDir);
          const dH = xCam / Math.max(1e-4, effH) + zTowardCam;
          const dV = yCam / Math.max(1e-4, effV) + zTowardCam;
          requiredDist = Math.max(requiredDist, dH, dV);
        }
      }
    }

    const pos = target.clone().addScaledVector(viewDir, requiredDist);
    // Keep camera at least near human eye height (1.65 m) looking slightly down
    if (pos.y < 1.65) {
      pos.y = 1.65;
    }
    return pos;
  };

  // Near-front elevation angle so deep craft never project sideways across the person
  let position = solveForAngles(4, 10);

  if (craftBox && humanBox) {
    const testCam = new THREE.PerspectiveCamera(safeFovDeg, safeAspect, 0.05, 1000);
    const candidateAzimuths = [4, 2, 0];
    let separated = false;
    for (const az of candidateAzimuths) {
      const candPos = solveForAngles(az, 10);
      testCam.position.copy(candPos);
      testCam.lookAt(target);
      testCam.updateMatrixWorld(true);
      testCam.updateProjectionMatrix();
      const hBounds = projectBoxToNdcBounds(humanBox, testCam);
      const cBounds = projectBoxToNdcBounds(craftBox, testCam);
      position = candPos;
      if (hBounds.maxX < cBounds.minX - 0.01) {
        separated = true;
        break;
      }
    }
    // If extreme craft depth causes perspective foreshortening overlap even at 0° azimuth,
    // pull the camera slightly further back along the front view ray until cleanly separated.
    if (!separated) {
      const baseOffset = position.clone().sub(target);
      for (const mult of [1.18, 1.38, 1.65, 2.0]) {
        const candPos = target.clone().addScaledVector(baseOffset, mult);
        if (candPos.y < 1.65) candPos.y = 1.65;
        testCam.position.copy(candPos);
        testCam.lookAt(target);
        testCam.updateMatrixWorld(true);
        testCam.updateProjectionMatrix();
        const hBounds = projectBoxToNdcBounds(humanBox, testCam);
        const cBounds = projectBoxToNdcBounds(craftBox, testCam);
        position = candPos;
        if (hBounds.maxX < cBounds.minX - 0.01) {
          break;
        }
      }
    }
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
 * Builds a clean, plain matte dark museum display stand rising from y = 0.0
 * up to `supportTopY` so boom-underslung spacecraft (Parker, Cassini) never float.
 */
function buildPlainDisplayStand(
  supportTopY: number,
  bodyWidthMeters: number
): { group: THREE.Group; dispose: () => void } {
  const group = new THREE.Group();
  group.name = 'real-size-display-stand';

  const safeTopY = Math.max(0.18, supportTopY);
  const baseRadius = THREE.MathUtils.clamp(bodyWidthMeters * 0.28, 0.45, 0.95);
  const baseHeight = 0.05;
  const collarHeight = 0.06;
  const collarRadius = THREE.MathUtils.clamp(bodyWidthMeters * 0.2, 0.26, 0.58);
  const postRadius = THREE.MathUtils.clamp(bodyWidthMeters * 0.055, 0.065, 0.14);

  const standMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.35,
    roughness: 0.72,
  });
  const collarMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.45,
    roughness: 0.62,
  });

  const geometries: THREE.BufferGeometry[] = [];

  // Circular base plate resting flush on floor y = 0.0
  const baseGeo = new THREE.CylinderGeometry(baseRadius * 0.92, baseRadius, baseHeight, 28);
  geometries.push(baseGeo);
  const baseMesh = new THREE.Mesh(baseGeo, standMat);
  baseMesh.position.y = baseHeight * 0.5;
  group.add(baseMesh);

  // Vertical support column
  const postHeight = Math.max(0.08, safeTopY - baseHeight - collarHeight * 0.5);
  const postGeo = new THREE.CylinderGeometry(postRadius * 0.9, postRadius, postHeight, 18);
  geometries.push(postGeo);
  const postMesh = new THREE.Mesh(postGeo, standMat);
  postMesh.position.y = baseHeight + postHeight * 0.5;
  group.add(postMesh);

  // Top cradle collar meeting the solid spacecraft underside cleanly
  const collarGeo = new THREE.CylinderGeometry(collarRadius, collarRadius * 0.76, collarHeight, 24);
  geometries.push(collarGeo);
  const collarMesh = new THREE.Mesh(collarGeo, collarMat);
  collarMesh.position.y = safeTopY - collarHeight * 0.5;
  group.add(collarMesh);

  return {
    group,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      standMat.dispose();
      collarMat.dispose();
    },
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
 * Built already upright (+Y up) in authentic proportions for each spacecraft.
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
  const whiteShieldMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    metalness: 0.08,
    roughness: 0.78,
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

  if (asset.id === 'parker-solar-probe') {
    // Upright Parker Solar Probe: white 2.3 m hexagonal TPS heat shield on top (+Y),
    // 3.0 m bus stack beneath, cooling wings, and aft magnetometer boom hanging down.
    const shield = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.18, 0.12, 6), whiteShieldMat);
    shield.name = 'heatShield_Mounting';
    shield.position.set(0, 1.44, 0);
    g.add(shield);

    const bus = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.62, 2.88, 6), goldFoilMat);
    bus.name = 'BUS';
    bus.position.set(0, -0.06, 0);
    g.add(bus);

    const wingL = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.04, 0.55), panelMat);
    wingL.position.set(-0.98, 0.35, 0);
    g.add(wingL);

    const wingR = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.04, 0.55), panelMat);
    wingR.position.set(0.98, 0.35, 0);
    g.add(wingR);

    const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.9, 8), bodyMat);
    boom.name = 'boom';
    boom.position.set(0, -2.95, 0);
    g.add(boom);
    return g;
  }

  if (asset.id === 'cassini-huygens') {
    // Upright Cassini-Huygens: white 4.0 m HGA dish on top (+Y), 6.8 m main stack, Huygens side probe
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 0.45, 0.55, 24), whiteShieldMat);
    dish.name = 'Mesh #29-2';
    dish.position.set(0, 3.1, 0);
    g.add(dish);

    const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.85, 5.9, 12), goldFoilMat);
    stack.position.set(0, -0.1, 0);
    g.add(stack);

    const huygens = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.35, 0.5, 20), bodyMat);
    huygens.rotation.z = Math.PI / 2;
    huygens.position.set(1.25, 0.2, 0);
    g.add(huygens);

    const rpws = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.6, 8), bodyMat);
    rpws.position.set(0, -4.3, 0);
    g.add(rpws);
    return g;
  }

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

  if (asset.id === 'jwst') {
    // Upright JWST: 21.2 m diamond sunshield along Z, 6.5 m gold mirror on top (+Y)
    const shield = new THREE.Mesh(new THREE.BoxGeometry(14.2, 0.45, 21.2), bodyMat);
    shield.position.set(0, 0, 0);
    g.add(shield);
    const mirror = new THREE.Mesh(new THREE.CylinderGeometry(3.25, 3.25, 0.5, 6), goldFoilMat);
    mirror.rotation.x = Math.PI / 2;
    mirror.position.set(0, 4.4, -1.2);
    g.add(mirror);
    return g;
  }

  if (asset.id === 'juno') {
    // Upright Juno: hexagonal body + three 9 m radial solar wings spanning 20 m
    const body = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.75, 3.5, 6), goldFoilMat);
    g.add(body);
    for (let k = 0; k < 3; k++) {
      const ang = (k * Math.PI * 2) / 3;
      const wing = new THREE.Mesh(new THREE.BoxGeometry(8.9, 0.14, 2.65), panelMat);
      wing.position.set(Math.cos(ang) * 5.6, 0, Math.sin(ang) * 5.6);
      wing.rotation.y = -ang;
      g.add(wing);
    }
    return g;
  }

  if (asset.id === 'kepler') {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.25, 4.7, 14), bodyMat);
    g.add(body);
    const shield = new THREE.Mesh(new THREE.BoxGeometry(2.4, 3.8, 0.14), panelMat);
    shield.position.set(0, -0.2, 1.35);
    g.add(shield);
    return g;
  }

  if (asset.id === 'tess' || asset.id === 'dscovr') {
    const bodyH = asset.id === 'dscovr' ? 1.8 : 1.5;
    const spanX = asset.id === 'dscovr' ? 4.9 : 3.7;
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.65, bodyH, 8), goldFoilMat);
    g.add(body);
    const wings = new THREE.Mesh(new THREE.BoxGeometry(spanX, 0.06, 0.7), panelMat);
    g.add(wings);
    return g;
  }

  // Hubble / generic crisp multi-part telescope silhouette (horizontal barrel)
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
  const spec = asset.realSizeSpec;
  const targetMeters = Math.max(0.5, spec?.referenceMeters ?? asset.realSizeMeters ?? 4.0);
  const isSimplifiedShape = Boolean(asset.procedural || !asset.repoPath);
  const usesStand = Boolean(spec?.usesStand);
  const bannerText = formatRealSizeBannerText(asset);

  // 1 m × 1 m floor grid sized as an even integer of meters so every square is exactly 1 m
  const gridSizeMeters = Math.max(14, Math.ceil((targetMeters + 12) / 2) * 2);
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

  const standHolder = new THREE.Group();
  standHolder.name = 'real-size-stand-holder';
  root.add(standHolder);
  let activeStand: { group: THREE.Group; dispose: () => void } | null = null;

  const rebuildStandForMeasurement = (measurement: RealSizeMeasurement) => {
    if (activeStand) {
      standHolder.remove(activeStand.group);
      activeStand.dispose();
      activeStand = null;
    }
    if (!usesStand) return;
    const sz = new THREE.Vector3();
    measurement.boundingBox.getSize(sz);
    const bodyWidth = Math.max(1.2, Math.min(sz.x, sz.z));
    activeStand = buildPlainDisplayStand(measurement.solidBodyMinY, bodyWidth);
    standHolder.add(activeStand.group);
  };

  const placeholder = createProceduralRealSizeModel(asset);
  craftHolder.add(placeholder);
  let activeCraftObj: THREE.Object3D = placeholder;
  // Procedural placeholders are authored already upright (+Y up), so do not double-rotate them
  const initialMeasure = scaleObjectToRealSizeMeters(placeholder, targetMeters, {
    spec,
    applyUpRotation: false,
  });
  rebuildStandForMeasurement(initialMeasure);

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
    out.copy(cBox).union(hBox);
    if (activeStand) {
      out.union(new THREE.Box3().setFromObject(activeStand.group));
    }
    return out;
  };

  const getStandBoundingBox = (out = new THREE.Box3()): THREE.Box3 | null => {
    if (!activeStand) return null;
    root.updateMatrixWorld(true);
    return out.setFromObject(activeStand.group);
  };

  const placeHumanAndBanner = (craftBox: THREE.Box3) => {
    const craftSize = new THREE.Vector3();
    craftBox.getSize(craftSize);
    // Guarantee >= 1.2 m clear separation (and scale up for deep craft like Juno/JWST so
    // perspective foreshortening never projects a front-left craft corner across the person)
    const gapMeters = Math.max(
      1.2,
      Math.min(4.2, craftSize.x * 0.12 + craftSize.z * 0.22 + 0.85)
    );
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

  // Load real NASA GLB model on demand, orient upright, scale by listed reference dimension, and ground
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
        const measured = scaleObjectToRealSizeMeters(model, targetMeters, {
          spec,
          applyUpRotation: true,
        });
        rebuildStandForMeasurement(measured);
        placeHumanAndBanner(measured.boundingBox);
        opts.onBoundsUpdated?.(getCombinedBoundingBox(new THREE.Box3()));
      })
      .catch(() => {
        // Keep procedural fallback if model load fails
      });
  }

  const initialFraming = computeRealSizeCameraFraming({
    combinedBox: getCombinedBoundingBox(new THREE.Box3()),
    craftBox: getCraftBoundingBox(new THREE.Box3()),
    humanBox: getHumanBoundingBox(new THREE.Box3()),
    fovDeg: 48,
    aspect: 16 / 9,
  });

  return {
    scene: showcaseScene,
    root,
    spacecraftId: asset.id,
    realSizeMeters: targetMeters,
    isSimplifiedShape,
    usesStand,
    bannerText,
    recommendedCameraDistanceMeters: initialFraming.distance,
    focusTargetLocal,
    getCraftBoundingBox,
    getHumanBoundingBox,
    getCombinedBoundingBox,
    getStandBoundingBox,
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
      if (activeStand) {
        activeStand.dispose();
        activeStand = null;
      }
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
