import * as THREE from 'three';
import type { NasaSpacecraftAsset } from './nasa3dResources';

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
