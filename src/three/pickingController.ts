import * as THREE from 'three';
import {
  evalOrbitPointAtTrueAnomaly,
  getOrbitalPlaneNormal,
  projectWorldPointToOrbitalPlane,
  worldPointToOrbitMeanAnomalyRad,
} from '../data/orbitalPhasing';
import { CelestialBodyData } from '../data/systems';
import { BuiltPlanet, BuiltStar } from './celestialModels';

export interface PickedCelestialTarget {
  bodyId: string;
  moonId?: string;
}

export interface PickedOrbitPathTarget {
  bodyId: string;
  meanAnomalyRad: number;
  screenDistPx: number;
}

const _pickWorld = new THREE.Vector3();
const _pickProj = new THREE.Vector3();
const _pointerNdc = new THREE.Vector2();
const _orbitPlaneNormal = new THREE.Vector3();
const _orbitPlane = new THREE.Plane();
const _orbitPlaneHit = new THREE.Vector3();
const _orbitCurvePt = new THREE.Vector3();
const _normalScratch = { x: 0, y: 1, z: 0 };
const _curveScratch = { x: 0, y: 0, z: 0 };

/**
 * Performs Layer-1 raycasting against proxy spheres followed by a screen-space
 * proximity fallback so small orbiting moons and planets remain easy to select.
 */
/** How far past a world's edge a finger still counts as touching it. */
const WORLD_TAP_SLOP_PX = 12;
/** A disc at least this far across (radius, px) is easy to hit, so it needs no wider tap area. */
const LARGE_WORLD_RADIUS_PX = 40;
const _discCentre = new THREE.Vector3();

/**
 * A world seen close up fills so much of the screen that its tap area reaches far into the sky around
 * it. True for a tap that only landed there: a large world was picked, but the tap is off its disc.
 */
export function isTapBesideLargeWorld(params: {
  event: Pick<PointerEvent, 'clientX' | 'clientY'>;
  domElement: Pick<HTMLCanvasElement, 'getBoundingClientRect'>;
  camera: THREE.PerspectiveCamera;
  builtPlanets: ReadonlyArray<{
    data: { id: string; visualRadius: number };
    root: THREE.Object3D;
    moons: ReadonlyArray<{ spec: { id: string; radiusScene: number }; mesh: THREE.Object3D }>;
  }>;
  builtStar: { data: { id: string; visualRadius: number } } | null;
  picked: PickedCelestialTarget;
}): boolean {
  const { event, domElement, camera, picked } = params;
  const moonId = picked.moonId ?? null;

  const planet = params.builtPlanets.find((bp) => bp.data.id === picked.bodyId);
  const moon = moonId ? planet?.moons.find((m) => m.spec.id === moonId) : undefined;
  let radius: number;
  if (moon) {
    moon.mesh.getWorldPosition(_discCentre);
    radius = moon.spec.radiusScene;
  } else if (planet) {
    planet.root.getWorldPosition(_discCentre);
    radius = planet.data.visualRadius;
  } else if (params.builtStar?.data.id === picked.bodyId) {
    _discCentre.set(0, 0, 0);
    radius = params.builtStar.data.visualRadius;
  } else {
    return false;
  }

  const rect = domElement.getBoundingClientRect();
  const distance = camera.position.distanceTo(_discCentre);
  const pxPerUnit = rect.height / (2 * distance * Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)));
  _discCentre.project(camera);
  const dx = event.clientX - rect.left - ((_discCentre.x + 1) / 2) * rect.width;
  const dy = event.clientY - rect.top - ((-_discCentre.y + 1) / 2) * rect.height;
  const radiusPx = radius * pxPerUnit;
  return radiusPx >= LARGE_WORLD_RADIUS_PX && Math.hypot(dx, dy) > radiusPx + WORLD_TAP_SLOP_PX;
}

export function pickCelestialTargetAtPointer(params: {
  event: PointerEvent;
  domElement: HTMLCanvasElement;
  camera: THREE.PerspectiveCamera;
  raycaster: THREE.Raycaster;
  rayTargets: THREE.Object3D[];
  builtPlanets: BuiltPlanet[];
  builtStar: BuiltStar | null;
  focusedBodyId: string | null;
}): PickedCelestialTarget | null {
  const {
    event,
    domElement,
    camera,
    raycaster,
    rayTargets,
    builtPlanets,
    builtStar,
    focusedBodyId,
  } = params;

  const rect = domElement.getBoundingClientRect();
  _pointerNdc.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  _pointerNdc.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

  raycaster.setFromCamera(_pointerNdc, camera);
  const hits = raycaster.intersectObjects(rayTargets, false);

  if (hits.length > 0) {
    const moonHit = hits.find((h) => {
      const mId = h.object.userData.moonId as string | undefined;
      const bId = h.object.userData.bodyId as string | undefined;
      if (!mId || !bId) return false;
      return focusedBodyId === bId || h.distance < 22;
    });
    if (moonHit) {
      return {
        bodyId: moonHit.object.userData.bodyId as string,
        moonId: moonHit.object.userData.moonId as string,
      };
    }

    const planetOrStarHit = hits.find(
      (h) => !h.object.userData.moonId && h.object.userData.bodyId
    );
    if (planetOrStarHit) {
      return { bodyId: planetOrStarHit.object.userData.bodyId as string };
    }

    const firstBodyId = hits[0].object.userData.bodyId as string | undefined;
    if (firstBodyId) {
      return { bodyId: firstBodyId };
    }
  }

  const clickX = event.clientX - rect.left;
  const clickY = event.clientY - rect.top;
  const halfFovTan = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));

  if (focusedBodyId) {
    const curBp = builtPlanets.find((bp) => bp.data.id === focusedBodyId);
    if (curBp && curBp.moons.length > 0) {
      curBp.root.updateMatrixWorld(true);
      let bestMoonId: string | null = null;
      let bestMoonDistPx = Infinity;
      for (let m = 0; m < curBp.moons.length; m++) {
        const bm = curBp.moons[m];
        bm.mesh.getWorldPosition(_pickWorld);
        _pickProj.copy(_pickWorld).project(camera);
        if (_pickProj.z < -1 || _pickProj.z > 1) continue;
        const sx = ((_pickProj.x + 1) / 2) * rect.width;
        const sy = ((-_pickProj.y + 1) / 2) * rect.height;
        const dPx = Math.hypot(clickX - sx, clickY - sy);
        const camDist = Math.max(0.5, camera.position.distanceTo(_pickWorld));
        const pxPerUnit = rect.height / (2 * camDist * halfFovTan);
        const hitR = Math.max(18, bm.spec.radiusScene * pxPerUnit * 2.1 + 8);
        if (dPx <= hitR && dPx < bestMoonDistPx) {
          bestMoonDistPx = dPx;
          bestMoonId = bm.spec.id;
        }
      }
      if (bestMoonId) {
        return { bodyId: curBp.data.id, moonId: bestMoonId };
      }
    }
  }

  let bestId: string | null = null;
  let bestDistPx = Infinity;

  const testCandidate = (id: string, wx: number, wy: number, wz: number, visRadius: number) => {
    _pickProj.set(wx, wy, wz).project(camera);
    if (_pickProj.z < -1 || _pickProj.z > 1) return;

    const sx = ((_pickProj.x + 1) / 2) * rect.width;
    const sy = ((-_pickProj.y + 1) / 2) * rect.height;
    const dPx = Math.hypot(clickX - sx, clickY - sy);

    const camDist = Math.max(0.5, camera.position.distanceTo(_pickWorld.set(wx, wy, wz)));
    const pxPerUnit = rect.height / (2 * camDist * halfFovTan);
    const hitRadiusPx = Math.max(24, visRadius * pxPerUnit * 1.65 + 10);

    if (dPx <= hitRadiusPx && dPx < bestDistPx) {
      bestDistPx = dPx;
      bestId = id;
    }
  };

  for (let i = 0; i < builtPlanets.length; i++) {
    const bp = builtPlanets[i];
    const p = bp.root.position;
    testCandidate(bp.data.id, p.x, p.y, p.z, bp.data.visualRadius);
  }
  if (builtStar) {
    testCandidate(builtStar.data.id, 0, 0, 0, builtStar.data.visualRadius);
  }

  return bestId ? { bodyId: bestId } : null;
}

/**
 * Intersects the current pointer ray with a specific planet's inclined 3D
 * orbital plane passing through the host star `(0, 0, 0)`. Returns `false` if
 * the camera ray is nearly edge-on to the plane or hits behind the camera.
 */
export function intersectPointerWithOrbitPlane(params: {
  event: PointerEvent;
  domElement: HTMLCanvasElement;
  camera: THREE.PerspectiveCamera;
  raycaster: THREE.Raycaster;
  body: CelestialBodyData;
  outPoint: THREE.Vector3;
}): boolean {
  const { event, domElement, camera, raycaster, body, outPoint } = params;
  const rect = domElement.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;

  _pointerNdc.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  _pointerNdc.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(_pointerNdc, camera);

  getOrbitalPlaneNormal(body, _normalScratch);
  _orbitPlaneNormal.set(_normalScratch.x, _normalScratch.y, _normalScratch.z);
  // Reject grazing rays nearly parallel to the orbital plane to prevent wild jumps
  if (Math.abs(raycaster.ray.direction.dot(_orbitPlaneNormal)) < 0.04) {
    return false;
  }
  _orbitPlane.set(_orbitPlaneNormal, 0);
  const hit = raycaster.ray.intersectPlane(_orbitPlane, outPoint);
  return hit !== null && outPoint.lengthSq() > 1e-4;
}

/**
 * Finds the closest visible planetary orbital ellipse path under the pointer
 * within `maxScreenDistPx` screen pixels, returning its `bodyId` and the exact
 * Keplerian mean anomaly at the grabbed point along the orbit.
 */
export function pickOrbitPathAtPointer(params: {
  event: PointerEvent;
  domElement: HTMLCanvasElement;
  camera: THREE.PerspectiveCamera;
  raycaster: THREE.Raycaster;
  builtPlanets: BuiltPlanet[];
  maxScreenDistPx?: number;
}): PickedOrbitPathTarget | null {
  const {
    event,
    domElement,
    camera,
    raycaster,
    builtPlanets,
    maxScreenDistPx = 12,
  } = params;

  const rect = domElement.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;

  const ptrX = event.clientX - rect.left;
  const ptrY = event.clientY - rect.top;
  _pointerNdc.x = (ptrX / rect.width) * 2 - 1;
  _pointerNdc.y = -(ptrY / rect.height) * 2 + 1;
  raycaster.setFromCamera(_pointerNdc, camera);

  let best: PickedOrbitPathTarget | null = null;

  for (let i = 0; i < builtPlanets.length; i++) {
    const bp = builtPlanets[i];
    if (!bp.orbitLine.visible || bp.data.orbitalPeriodDays <= 0) continue;

    getOrbitalPlaneNormal(bp.data, _normalScratch);
    _orbitPlaneNormal.set(_normalScratch.x, _normalScratch.y, _normalScratch.z);
    if (Math.abs(raycaster.ray.direction.dot(_orbitPlaneNormal)) < 0.045) continue;

    _orbitPlane.set(_orbitPlaneNormal, 0);
    const hit = raycaster.ray.intersectPlane(_orbitPlane, _orbitPlaneHit);
    if (!hit || _orbitPlaneHit.lengthSq() < 1e-4) continue;

    const { xOrb, zOrb } = projectWorldPointToOrbitalPlane(
      bp.data,
      _orbitPlaneHit.x,
      _orbitPlaneHit.y,
      _orbitPlaneHit.z
    );
    const nu = Math.atan2(zOrb, xOrb);
    evalOrbitPointAtTrueAnomaly(bp.data, nu, _curveScratch);
    _orbitCurvePt.set(_curveScratch.x, _curveScratch.y, _curveScratch.z);
    _pickProj.copy(_orbitCurvePt).project(camera);
    if (_pickProj.z < -1 || _pickProj.z > 1) continue;

    const sx = ((_pickProj.x + 1) / 2) * rect.width;
    const sy = ((-_pickProj.y + 1) / 2) * rect.height;
    const dPx = Math.hypot(ptrX - sx, ptrY - sy);

    if (dPx <= maxScreenDistPx && (!best || dPx < best.screenDistPx)) {
      const meanAnomalyRad = worldPointToOrbitMeanAnomalyRad(
        bp.data,
        _orbitPlaneHit.x,
        _orbitPlaneHit.y,
        _orbitPlaneHit.z
      );
      best = {
        bodyId: bp.data.id,
        meanAnomalyRad,
        screenDistPx: dPx,
      };
    }
  }

  return best;
}

