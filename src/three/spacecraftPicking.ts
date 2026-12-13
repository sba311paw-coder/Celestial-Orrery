import * as THREE from 'three';
import type { NasaSpacecraftId } from '../data/nasa3dResources';

export interface SpacecraftPickCandidate {
  readonly id: NasaSpacecraftId;
  readonly worldPos: THREE.Vector3;
  /** Approximate visual radius of the spacecraft mesh/assembly in scene units. */
  readonly radiusScene: number;
  /** Optional scene object root used for close-up mesh raycasting when large on screen. */
  readonly meshRoot?: THREE.Object3D | null;
}

export interface PlanetDiskOccluder {
  readonly id: string;
  readonly worldPos: THREE.Vector3;
  readonly radiusScene: number;
}

export interface ProjectedScreenCircle {
  visible: boolean;
  screenX: number;
  screenY: number;
  radiusPx: number;
  /** Distance from camera to object center in world/scene units. */
  cameraDistance: number;
}

export interface SpacecraftScreenPickParams {
  pointerX: number;
  pointerY: number;
  viewportWidth: number;
  viewportHeight: number;
  camera: THREE.Camera;
  candidates: readonly SpacecraftPickCandidate[];
  planetOccluders?: readonly PlanetDiskOccluder[];
  isTouch?: boolean;
  hitRadiusPx?: number;
  /** When true (default), also run a mesh raycast for spacecraft whose model is large on screen. */
  enableMeshRaycast?: boolean;
}

export interface SpacecraftScreenPickHit {
  id: NasaSpacecraftId;
  distancePx: number;
  cameraDistance: number;
  viaMeshRay: boolean;
}

export interface SpacecraftWorldRayPickParams {
  ray: THREE.Ray;
  candidates: readonly SpacecraftPickCandidate[];
  planetOccluders?: readonly PlanetDiskOccluder[];
  /** Angular cone tolerance (radians) for comfortable XR pointer/pinch selection. */
  maxAngularRad?: number;
  /** Minimum world-space bounding sphere radius padding for tiny models. */
  minHitRadiusScene?: number;
}

export interface SpacecraftWorldRayPickHit {
  id: NasaSpacecraftId;
  rayDistance: number;
  angularErrorRad: number;
}

// Reusable scratch objects (zero per-pick allocations)
const _ndcCenter = new THREE.Vector3();
const _camPos = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _edgeWorld = new THREE.Vector3();
const _ndcEdge = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _pointerNdc = new THREE.Vector2();
const _rayHits: THREE.Intersection[] = [];
const _toCandidate = new THREE.Vector3();
const _planetSphere = new THREE.Sphere();
const _craftSphere = new THREE.Sphere();
const _hitPoint = new THREE.Vector3();

/**
 * Projects a world-space sphere onto the 2D viewport to compute screen coordinates
 * and approximate projected pixel radius.
 */
export function projectSphereToScreen(
  worldPos: THREE.Vector3,
  radiusScene: number,
  camera: THREE.Camera,
  viewportWidth: number,
  viewportHeight: number,
  out: ProjectedScreenCircle
): ProjectedScreenCircle {
  out.visible = false;
  out.screenX = -9999;
  out.screenY = -9999;
  out.radiusPx = 0;
  out.cameraDistance = Infinity;

  if (viewportWidth <= 0 || viewportHeight <= 0) return out;

  camera.getWorldPosition(_camPos);
  const dist = _camPos.distanceTo(worldPos);
  out.cameraDistance = dist;

  _ndcCenter.copy(worldPos).project(camera);
  // Behind camera or clipped out of near/far planes
  if (_ndcCenter.z < -1 || _ndcCenter.z > 1) {
    return out;
  }

  const sx = (_ndcCenter.x * 0.5 + 0.5) * viewportWidth;
  const sy = (-_ndcCenter.y * 0.5 + 0.5) * viewportHeight;
  out.screenX = sx;
  out.screenY = sy;

  let radiusPx = 0;
  if (radiusScene > 0 && dist > 1e-6) {
    // Camera world right vector from matrixWorld column 0
    _camRight.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
    _edgeWorld.copy(worldPos).addScaledVector(_camRight, radiusScene);
    _ndcEdge.copy(_edgeWorld).project(camera);
    const ex = (_ndcEdge.x * 0.5 + 0.5) * viewportWidth;
    const ey = (-_ndcEdge.y * 0.5 + 0.5) * viewportHeight;
    radiusPx = Math.hypot(ex - sx, ey - sy);

    // Fallback angular estimate if perspective projection gets very close to the surface
    if (!Number.isFinite(radiusPx) && camera instanceof THREE.PerspectiveCamera) {
      const halfFovRad = THREE.MathUtils.degToRad(camera.fov * 0.5);
      const tanHalfFov = Math.max(1e-4, Math.tan(halfFovRad));
      radiusPx = (radiusScene / (dist * tanHalfFov)) * (viewportHeight * 0.5);
    }
  }

  out.radiusPx = Number.isFinite(radiusPx) ? Math.max(0, radiusPx) : 0;
  out.visible =
    sx + out.radiusPx >= 0 &&
    sx - out.radiusPx <= viewportWidth &&
    sy + out.radiusPx >= 0 &&
    sy - out.radiusPx <= viewportHeight;
  return out;
}

const _diamCircle: ProjectedScreenCircle = {
  visible: false,
  screenX: 0,
  screenY: 0,
  radiusPx: 0,
  cameraDistance: Infinity,
};

/**
 * Computes the apparent screen diameter in CSS pixels of a spacecraft model.
 * Used to decide when a spacecraft is large enough (>= ~6 px) to display its label.
 */
export function computeSpacecraftScreenDiameterPx(
  worldPos: THREE.Vector3,
  radiusScene: number,
  camera: THREE.Camera,
  viewportWidth: number,
  viewportHeight: number
): number {
  const circle = projectSphereToScreen(
    worldPos,
    radiusScene,
    camera,
    viewportWidth,
    viewportHeight,
    _diamCircle
  );
  if (!circle.visible) return 0;
  return circle.radiusPx * 2;
}

const _planetCircle: ProjectedScreenCircle = {
  visible: false,
  screenX: 0,
  screenY: 0,
  radiusPx: 0,
  cameraDistance: Infinity,
};

const _craftCircle: ProjectedScreenCircle = {
  visible: false,
  screenX: 0,
  screenY: 0,
  radiusPx: 0,
  cameraDistance: Infinity,
};

/**
 * Picks the best spacecraft at a 2D screen pointer coordinate.
 *
 * Rules:
 * - If the pointer lies inside any visible planet's projected disk, returns `null`
 *   so clicking a planet always selects the planet rather than a nearby orbiter.
 * - Otherwise picks the closest spacecraft within the screen-space hit radius
 *   (28 px desktop, 40 px touch, expanded by the craft's own screen radius when zoomed in)
 *   and also checks direct mesh raycasts when a craft model is large on screen.
 */
export function pickSpacecraftAtScreenPoint(
  params: SpacecraftScreenPickParams
): SpacecraftScreenPickHit | null {
  const {
    pointerX,
    pointerY,
    viewportWidth,
    viewportHeight,
    camera,
    candidates,
    planetOccluders,
    isTouch = false,
    hitRadiusPx = isTouch ? 40 : 28,
    enableMeshRaycast = true,
  } = params;

  if (candidates.length === 0 || viewportWidth <= 0 || viewportHeight <= 0) {
    return null;
  }

  // Planet disk precedence: if the pointer is inside any planet's visible disk, planet wins.
  if (planetOccluders && planetOccluders.length > 0) {
    for (let i = 0; i < planetOccluders.length; i += 1) {
      const planet = planetOccluders[i];
      if (planet.radiusScene <= 0) continue;
      projectSphereToScreen(
        planet.worldPos,
        planet.radiusScene,
        camera,
        viewportWidth,
        viewportHeight,
        _planetCircle
      );
      if (!_planetCircle.visible || _planetCircle.radiusPx <= 0.5) continue;
      const distToPlanetCenterPx = Math.hypot(
        pointerX - _planetCircle.screenX,
        pointerY - _planetCircle.screenY
      );
      if (distToPlanetCenterPx <= _planetCircle.radiusPx) {
        return null;
      }
    }
  }

  let best: SpacecraftScreenPickHit | null = null;
  let rayPrepared = false;

  for (let i = 0; i < candidates.length; i += 1) {
    const craft = candidates[i];
    projectSphereToScreen(
      craft.worldPos,
      craft.radiusScene,
      camera,
      viewportWidth,
      viewportHeight,
      _craftCircle
    );
    if (!_craftCircle.visible) continue;

    const distPx = Math.hypot(
      pointerX - _craftCircle.screenX,
      pointerY - _craftCircle.screenY
    );
    const effectiveRadiusPx = Math.max(hitRadiusPx, _craftCircle.radiusPx * 1.15);

    let viaMeshRay = false;
    let isHit = distPx <= effectiveRadiusPx;

    // When a spacecraft is zoomed in and big on screen, also verify exact mesh hits
    // for parts that extend past the spherical approximation (e.g., JWST sunshield or Juno arrays).
    if (
      enableMeshRaycast &&
      craft.meshRoot &&
      craft.meshRoot.visible &&
      _craftCircle.radiusPx >= 12 &&
      distPx <= Math.max(effectiveRadiusPx * 1.8, _craftCircle.radiusPx * 2.2)
    ) {
      if (!rayPrepared) {
        _pointerNdc.set(
          (pointerX / viewportWidth) * 2 - 1,
          -(pointerY / viewportHeight) * 2 + 1
        );
        _raycaster.setFromCamera(_pointerNdc, camera);
        rayPrepared = true;
      }
      _rayHits.length = 0;
      _raycaster.intersectObject(craft.meshRoot, true, _rayHits);
      if (_rayHits.length > 0) {
        isHit = true;
        viaMeshRay = true;
      }
    }

    if (!isHit) continue;

    if (!best) {
      best = {
        id: craft.id,
        distancePx: viaMeshRay ? Math.min(distPx, 1) : distPx,
        cameraDistance: _craftCircle.cameraDistance,
        viaMeshRay,
      };
      continue;
    }

    const candidateScorePx = viaMeshRay ? Math.min(distPx, 1) : distPx;
    if (
      candidateScorePx < best.distancePx - 0.5 ||
      (Math.abs(candidateScorePx - best.distancePx) <= 0.5 &&
        _craftCircle.cameraDistance < best.cameraDistance)
    ) {
      best.id = craft.id;
      best.distancePx = candidateScorePx;
      best.cameraDistance = _craftCircle.cameraDistance;
      best.viaMeshRay = viaMeshRay;
    }
  }

  return best;
}

/**
 * Picks a spacecraft along a 3D world-space ray (WebXR controllers, hand pinch,
 * and Apple Vision Pro transient-pointer).
 *
 * Respects planet sphere intersections: if the ray directly strikes a planet sphere
 * closer than (or without hitting) the spacecraft, returns `null` so the planet wins.
 */
export function pickSpacecraftFromWorldRay(
  params: SpacecraftWorldRayPickParams
): SpacecraftWorldRayPickHit | null {
  const {
    ray,
    candidates,
    planetOccluders,
    maxAngularRad = 0.068,
    minHitRadiusScene = 0.25,
  } = params;

  if (candidates.length === 0) return null;

  // Check if the ray directly hits any planet sphere; record closest planet hit distance.
  let closestPlanetHitDist = Infinity;
  if (planetOccluders && planetOccluders.length > 0) {
    for (let i = 0; i < planetOccluders.length; i += 1) {
      const planet = planetOccluders[i];
      if (planet.radiusScene <= 0) continue;
      _planetSphere.center.copy(planet.worldPos);
      _planetSphere.radius = planet.radiusScene;
      if (ray.intersectSphere(_planetSphere, _hitPoint)) {
        const d = ray.origin.distanceTo(_hitPoint);
        if (d < closestPlanetHitDist) {
          closestPlanetHitDist = d;
        }
      }
    }
  }

  let best: SpacecraftWorldRayPickHit | null = null;
  const rayDir = ray.direction;

  for (let i = 0; i < candidates.length; i += 1) {
    const craft = candidates[i];
    _toCandidate.subVectors(craft.worldPos, ray.origin);
    const alongRay = _toCandidate.dot(rayDir);
    if (alongRay <= 0.02) continue;

    // If a planet is directly struck by the ray, planet wins unless the spacecraft
    // itself is directly hit strictly closer in front of the planet.
    const distToCenter = _toCandidate.length();
    if (distToCenter <= 1e-6) continue;

    const cosAngle = THREE.MathUtils.clamp(alongRay / distToCenter, -1, 1);
    const angularErrorRad = Math.acos(cosAngle);

    const hitRadius = Math.max(minHitRadiusScene, craft.radiusScene * 1.45);
    _craftSphere.center.copy(craft.worldPos);
    _craftSphere.radius = hitRadius;
    const directSphereHit = ray.intersectSphere(_craftSphere, _hitPoint) !== null;

    // Direct planet hit always wins unless craft is strictly in front and directly hit
    if (closestPlanetHitDist < Infinity) {
      if (!directSphereHit || distToCenter >= closestPlanetHitDist) {
        continue;
      }
    }

    if (!directSphereHit && angularErrorRad > maxAngularRad) {
      continue;
    }

    if (
      !best ||
      angularErrorRad < best.angularErrorRad - 0.004 ||
      (Math.abs(angularErrorRad - best.angularErrorRad) <= 0.004 &&
        distToCenter < best.rayDistance)
    ) {
      best = {
        id: craft.id,
        rayDistance: distToCenter,
        angularErrorRad: directSphereHit ? Math.min(angularErrorRad, 0.002) : angularErrorRad,
      };
    }
  }

  return best;
}
