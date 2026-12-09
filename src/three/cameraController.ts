import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  CameraEasingId,
  DEFAULT_CAMERA_EASING,
  evaluateCameraEasing,
  evaluateCameraEasingVelocity,
} from '../data/cameraEasing';
import { computeOrbitSnapDistance, StarSystemData } from '../data/systems';
import { BuiltMoon, BuiltPlanet, BuiltStar } from './celestialModels';

export type CameraViewMode = 'top-down' | 'isometric' | 'system-follow';
export type CameraFlightKind = 'interplanetary' | 'scale-shift';

export interface CameraFlightState {
  pendingInit: boolean;
  active: boolean;
  isFastTravel: boolean;
  flightKind: CameraFlightKind;
  progress: number;
  duration: number;
  arcHeight: number;
  lateralArc: number;
  travelDist: number;
  velocityNorm: number;
  startPos: THREE.Vector3;
  startTarget: THREE.Vector3;
  prevFramePos: THREE.Vector3;
  travelTangent: THREE.Vector3;
  useCustomGoal: boolean;
  customGoalPos: THREE.Vector3;
  customGoalTarget: THREE.Vector3;
}

export interface CameraGoalInput {
  system: StarSystemData;
  viewMode: CameraViewMode;
  focusedBodyId: string | null;
  focusedPlanet: BuiltPlanet | null;
  focusedMoon: BuiltMoon | null;
  builtStar: BuiltStar | null;
  showHillSphere: boolean;
  showHeliopause: boolean;
  showVelocityVectors: boolean;
  showTidalForces: boolean;
  showRings: boolean;
  showPlanetInterior?: boolean;
  orbitSnap?: boolean;
  focusedParallaxStarPos?: THREE.Vector3 | null;
  focusedParallaxViewDist?: number;
  hillRadiusScene: number;
}

// Pre-allocated scratch vectors (zero GC per frame)
const _camRadial = new THREE.Vector3();
const _camTangent = new THREE.Vector3();
const _camDelta = new THREE.Vector3();
const _moonWorld = new THREE.Vector3();
const _flightSide = new THREE.Vector3();
const _flightUp = new THREE.Vector3(0, 1, 0);

export function createCameraFlightState(): CameraFlightState {
  return {
    pendingInit: false,
    active: false,
    isFastTravel: false,
    flightKind: 'interplanetary',
    progress: 0,
    duration: 1.2,
    arcHeight: 0,
    lateralArc: 0,
    travelDist: 0,
    velocityNorm: 0,
    startPos: new THREE.Vector3(),
    startTarget: new THREE.Vector3(),
    prevFramePos: new THREE.Vector3(),
    travelTangent: new THREE.Vector3(0, 0, -1),
    useCustomGoal: false,
    customGoalPos: new THREE.Vector3(),
    customGoalTarget: new THREE.Vector3(),
  };
}

export function computeFastTravelFlightParams(
  travelDist: number,
  targetShift: number,
  prefersReducedMotion: boolean
): { duration: number; arcHeight: number } {
  if (prefersReducedMotion) {
    return { duration: 0.28, arcHeight: 0 };
  }
  const duration = THREE.MathUtils.clamp(1.05 + travelDist * 0.011, 1.1, 1.85);
  const arcHeight = targetShift < 2 ? 0 : Math.min(travelDist * 0.17, 18);
  return { duration, arcHeight };
}

export function computeCameraGoalPose(
  input: CameraGoalInput,
  outTarget: THREE.Vector3,
  outPos: THREE.Vector3
): void {
  const {
    system,
    viewMode,
    focusedBodyId,
    focusedPlanet,
    focusedMoon,
    builtStar,
    showHillSphere,
    showHeliopause,
    showVelocityVectors,
    showTidalForces,
    showRings,
    showPlanetInterior = false,
    orbitSnap = false,
    focusedParallaxStarPos = null,
    focusedParallaxViewDist = 34,
    hillRadiusScene,
  } = input;

  if (focusedParallaxStarPos) {
    outTarget.copy(focusedParallaxStarPos);
    _camRadial.copy(focusedParallaxStarPos).normalize();
    if (_camRadial.lengthSq() < 0.001) _camRadial.set(0, 0, 1);
    _camTangent.set(-_camRadial.z, 0, _camRadial.x);
    if (_camTangent.lengthSq() < 0.001) _camTangent.set(1, 0, 0);
    _camTangent.normalize();
    const viewDist = THREE.MathUtils.clamp(focusedParallaxViewDist, 16, 78);
    // Position camera inside the celestial sphere looking directly at the star and its parallax ellipse
    outPos
      .copy(focusedParallaxStarPos)
      .addScaledVector(_camRadial, -viewDist)
      .addScaledVector(_camTangent, viewDist * 0.16);
    outPos.y += viewDist * 0.1;
    return;
  }

  if (focusedMoon && focusedPlanet && !showHillSphere) {
    focusedPlanet.root.updateMatrixWorld(true);
    focusedMoon.mesh.getWorldPosition(_moonWorld);
    outTarget.copy(_moonWorld);
    const mDist = orbitSnap
      ? computeOrbitSnapDistance({
          kind: 'moon',
          system,
          planet: focusedPlanet.data,
          moon: focusedMoon.spec,
          showRings,
        })
      : Math.max(focusedMoon.spec.radiusScene * 9.5, 2.15);

    if (viewMode === 'top-down') {
      outPos.set(_moonWorld.x, _moonWorld.y + mDist * 1.45, _moonWorld.z + 0.01);
    } else if (viewMode === 'isometric') {
      outPos.set(
        _moonWorld.x + mDist * 0.82,
        _moonWorld.y + mDist * 0.68,
        _moonWorld.z + mDist * 0.82
      );
    } else {
      _camRadial.copy(_moonWorld).normalize();
      if (_camRadial.lengthSq() < 0.001) _camRadial.set(0, 0, 1);
      _camTangent.set(-_camRadial.z, 0, _camRadial.x).normalize();
      outPos
        .copy(_moonWorld)
        .addScaledVector(_camRadial, mDist * 0.62)
        .addScaledVector(_camTangent, mDist * 0.72);
      outPos.y += mDist * 0.34;
    }
    return;
  }

  if (focusedPlanet) {
    const curPos = focusedPlanet.root.position;
    outTarget.copy(curPos);
    const ringFactor =
      focusedPlanet.data.rings && showRings
        ? focusedPlanet.data.rings.outerScale * 1.15
        : 1.0;
    const interiorCloseUp =
      showPlanetInterior &&
      !showHillSphere &&
      !showVelocityVectors &&
      !showTidalForces;
    const baseDist = interiorCloseUp
      ? Math.max(
          focusedPlanet.data.visualRadius *
            2.95 *
            (ringFactor > 1 ? Math.min(ringFactor, 1.32) : 1),
          2.55
        )
      : Math.max(focusedPlanet.data.visualRadius * 3.8 * ringFactor, 3.1);
    const velDistMin = showVelocityVectors
      ? focusedPlanet.data.visualRadius * 3.2 + 5.8
      : 0;
    const maxMoonOrbit = focusedPlanet.moons.reduce(
      (maxR, m) => Math.max(maxR, m.spec.orbitRadiusScene),
      0
    );
    const tidalDistMin = showTidalForces
      ? Math.max(focusedPlanet.data.visualRadius * 4.2 + 3.6, maxMoonOrbit * 1.65)
      : 0;
    const dist = orbitSnap
      ? computeOrbitSnapDistance({
          kind: 'planet',
          system,
          planet: focusedPlanet.data,
          showRings,
          hillRadiusScene,
          velocityMinDist: Math.max(velDistMin, tidalDistMin),
        })
      : Math.max(baseDist, hillRadiusScene * 2.85, velDistMin, tidalDistMin);

    if (viewMode === 'top-down') {
      outPos.set(curPos.x, curPos.y + dist * 1.45, curPos.z + 0.01);
    } else if (viewMode === 'isometric') {
      outPos.set(
        curPos.x + dist * 0.82,
        curPos.y + dist * (interiorCloseUp ? 0.68 : 0.72),
        curPos.z + dist * 0.82
      );
    } else {
      _camRadial.copy(curPos).normalize();
      if (_camRadial.lengthSq() < 0.001) _camRadial.set(0, 0, 1);
      _camTangent.set(-_camRadial.z, 0, _camRadial.x).normalize();

      outPos
        .copy(curPos)
        .addScaledVector(_camRadial, dist * 0.64)
        .addScaledVector(_camTangent, dist * 0.68);
      outPos.y += dist * (interiorCloseUp ? 0.46 : 0.36);
    }
    return;
  }

  if (focusedBodyId && builtStar && focusedBodyId === builtStar.data.id) {
    outTarget.set(0, 0, 0);
    const starDist = orbitSnap
      ? computeOrbitSnapDistance({ kind: 'star', system })
      : builtStar.data.visualRadius * 4.6;
    if (viewMode === 'top-down') {
      outPos.set(0, starDist * 1.35, 0.01);
    } else if (viewMode === 'isometric') {
      outPos.set(starDist * 0.74, starDist * 0.64, starDist * 0.74);
    } else {
      outPos.set(0, starDist * 0.42, starDist);
    }
    return;
  }

  outTarget.set(0, 0, 0);
  const hpR = system.heliosphere.heliopauseScene;
  if (viewMode === 'top-down') {
    const topY = showHeliopause
      ? Math.max(system.orreryOuterRadius * 1.85, hpR * 2.95)
      : system.orreryOuterRadius * 1.85;
    outPos.set(0, topY, 0.01);
  } else if (viewMode === 'isometric') {
    const isoDist = showHeliopause
      ? Math.max(system.orreryOuterRadius * 0.98, hpR * 1.68)
      : system.orreryOuterRadius * 0.98;
    outPos.set(isoDist, isoDist * 0.82, isoDist);
  } else {
    const [dx, dy, dz] = system.defaultCameraPos;
    if (showHeliopause) {
      const baseLen = Math.max(1, Math.hypot(dx, dy, dz));
      const scale = Math.max(1.25, (hpR * 2.85) / baseLen);
      outPos.set(dx * scale, dy * scale, dz * scale);
    } else {
      outPos.set(dx, dy, dz);
    }
  }
}

export function stepCameraFlightAndTracking(params: {
  flight: CameraFlightState;
  goalInput: CameraGoalInput;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  dt: number;
  isSoftwareGl: boolean;
  prefersReducedMotion: boolean;
  easingCurve?: CameraEasingId;
  prevPlanetPos: Map<string, THREE.Vector3>;
  prevMoonPos: Map<string, THREE.Vector3>;
  goalTargetScratch: THREE.Vector3;
  goalPosScratch: THREE.Vector3;
  onFastTravelComplete?: () => void;
}): void {
  const {
    flight,
    goalInput,
    camera,
    controls,
    dt,
    isSoftwareGl,
    prefersReducedMotion,
    easingCurve = DEFAULT_CAMERA_EASING,
    prevPlanetPos,
    prevMoonPos,
    goalTargetScratch,
    goalPosScratch,
    onFastTravelComplete,
  } = params;

  if (flight.pendingInit) {
    flight.pendingInit = false;
    if (flight.useCustomGoal) {
      goalTargetScratch.copy(flight.customGoalTarget);
      goalPosScratch.copy(flight.customGoalPos);
    } else {
      computeCameraGoalPose(goalInput, goalTargetScratch, goalPosScratch);
    }
    flight.startPos.copy(camera.position);
    flight.startTarget.copy(controls.target);
    flight.prevFramePos.copy(camera.position);
    const travelDist = flight.startPos.distanceTo(goalPosScratch);
    const targetShift = flight.startTarget.distanceTo(goalTargetScratch);
    flight.travelDist = travelDist;
    const epsilon = flight.isFastTravel ? 0.02 : 0.05;

    if (travelDist < epsilon && targetShift < epsilon) {
      const wasFastTravel = flight.isFastTravel;
      controls.target.copy(goalTargetScratch);
      camera.position.copy(goalPosScratch);
      controls.update();
      flight.active = false;
      flight.isFastTravel = false;
      flight.flightKind = 'interplanetary';
      flight.velocityNorm = 0;
      flight.useCustomGoal = false;
      if (wasFastTravel) {
        onFastTravelComplete?.();
      }
    } else {
      flight.active = true;
      flight.progress = 0;
      flight.velocityNorm = 0;
      _camDelta.subVectors(goalPosScratch, flight.startPos);
      if (_camDelta.lengthSq() > 1e-6) {
        flight.travelTangent.copy(_camDelta).normalize();
      } else {
        flight.travelTangent.set(0, 0, -1);
      }

      const curveLateralMult =
        easingCurve === 'slingshot-arc'
          ? 0.14
          : easingCurve === 'orbital-glide'
            ? 0.075
            : easingCurve === 'harmonic-spring'
              ? 0.045
              : 0;

      if (flight.isFastTravel) {
        const fastParams = computeFastTravelFlightParams(
          travelDist,
          targetShift,
          prefersReducedMotion
        );
        flight.duration = fastParams.duration;
        flight.arcHeight = fastParams.arcHeight;
        flight.lateralArc = prefersReducedMotion
          ? 0
          : Math.min(travelDist * curveLateralMult, 14);
      } else {
        const scaleShiftBonus = flight.flightKind === 'scale-shift' ? 0.25 : 0;
        flight.duration = prefersReducedMotion
          ? 0.25
          : THREE.MathUtils.clamp(0.85 + travelDist * 0.011 + scaleShiftBonus, 0.95, 1.85);
        flight.arcHeight =
          prefersReducedMotion || (targetShift < 4 && flight.flightKind !== 'scale-shift')
            ? 0
            : Math.min(travelDist * 0.14, 15);
        flight.lateralArc =
          prefersReducedMotion || targetShift < 3
            ? 0
            : Math.min(travelDist * curveLateralMult, 11);
      }
    }
  }

  if (flight.active) {
    if (flight.useCustomGoal) {
      goalTargetScratch.copy(flight.customGoalTarget);
      goalPosScratch.copy(flight.customGoalPos);
    } else {
      computeCameraGoalPose(goalInput, goalTargetScratch, goalPosScratch);
    }
    flight.prevFramePos.copy(camera.position);
    flight.progress = Math.min(1, flight.progress + dt / flight.duration);
    const t = flight.progress;
    const eased = prefersReducedMotion
      ? t * t * (3 - 2 * t)
      : evaluateCameraEasing(easingCurve, t);
    flight.velocityNorm = prefersReducedMotion
      ? 0
      : evaluateCameraEasingVelocity(easingCurve, t);

    controls.target.lerpVectors(flight.startTarget, goalTargetScratch, eased);
    camera.position.lerpVectors(flight.startPos, goalPosScratch, eased);

    const arcEnvelope = Math.sin(Math.PI * eased);
    if (flight.arcHeight > 0) {
      camera.position.y += arcEnvelope * flight.arcHeight;
    }
    if (flight.lateralArc > 0) {
      _camDelta.subVectors(goalPosScratch, flight.startPos);
      if (_camDelta.lengthSq() > 1e-4) {
        _flightSide.crossVectors(_camDelta, _flightUp);
        if (_flightSide.lengthSq() > 1e-4) {
          _flightSide.normalize();
          camera.position.addScaledVector(_flightSide, arcEnvelope * flight.lateralArc);
        }
      }
    }

    _camDelta.subVectors(camera.position, flight.prevFramePos);
    if (_camDelta.lengthSq() > 1e-7) {
      flight.travelTangent.copy(_camDelta).normalize();
    }

    controls.minDistance = goalInput.focusedParallaxStarPos ? 4 : 1.5;
    controls.maxPolarAngle = goalInput.focusedParallaxStarPos ? Math.PI * 0.985 : Math.PI * 0.92;
    controls.enableDamping = false;
    controls.update();

    if (t >= 1) {
      const wasFastTravel = flight.isFastTravel;
      // Lock exact centered pose on arrival frame
      controls.target.copy(goalTargetScratch);
      camera.position.copy(goalPosScratch);
      controls.update();
      flight.active = false;
      flight.isFastTravel = false;
      flight.flightKind = 'interplanetary';
      flight.velocityNorm = 0;
      flight.useCustomGoal = false;
      controls.enableDamping = !isSoftwareGl;
      if (wasFastTravel) {
        onFastTravelComplete?.();
      }
    }
    return;
  }

  flight.velocityNorm = 0;

  const {
    focusedMoon,
    focusedPlanet,
    showHillSphere,
    orbitSnap = false,
    focusedParallaxStarPos = null,
  } = goalInput;
  controls.minDistance = focusedParallaxStarPos ? 4 : 1.5;
  controls.maxPolarAngle = focusedParallaxStarPos ? Math.PI * 0.985 : Math.PI * 0.92;
  if (focusedParallaxStarPos) {
    controls.target.lerp(focusedParallaxStarPos, Math.min(1, dt * 8));
  } else if (focusedMoon && focusedPlanet && !showHillSphere) {
    focusedMoon.mesh.getWorldPosition(_moonWorld);
    const prevM = prevMoonPos.get(focusedMoon.spec.id);
    if (prevM) {
      _camDelta.copy(_moonWorld).sub(prevM);
      controls.target.add(_camDelta);
      camera.position.add(_camDelta);
    }
  } else if (focusedPlanet) {
    const curPos = focusedPlanet.root.position;
    const prev = prevPlanetPos.get(focusedPlanet.data.id);
    if (prev) {
      _camDelta.copy(curPos).sub(prev);
      controls.target.add(_camDelta);
      camera.position.add(_camDelta);
    }
  }

  // Enforce Orbit Snap distance lock when active (allows orbiting around target while keeping radial distance fixed)
  const snapLocked = Boolean(orbitSnap && !focusedParallaxStarPos);
  controls.enableZoom = !snapLocked;
  if (snapLocked) {
    const targetSnapDist = computeOrbitSnapDistance({
      kind: focusedMoon
        ? 'moon'
        : focusedPlanet
          ? 'planet'
          : goalInput.focusedBodyId && goalInput.builtStar && goalInput.focusedBodyId === goalInput.builtStar.data.id
            ? 'star'
            : 'overview',
      system: goalInput.system,
      planet: focusedPlanet?.data,
      moon: focusedMoon?.spec,
      showRings: goalInput.showRings,
      hillRadiusScene: goalInput.hillRadiusScene,
      showHeliopause: goalInput.showHeliopause,
    });
    _camDelta.copy(camera.position).sub(controls.target);
    const curDist = _camDelta.length();
    if (curDist > 1e-4 && Math.abs(curDist - targetSnapDist) > 0.02) {
      const nextDist = THREE.MathUtils.damp(curDist, targetSnapDist, 7.5, dt);
      _camDelta.multiplyScalar(nextDist / curDist);
      camera.position.copy(controls.target).add(_camDelta);
    }
  }

  controls.enableDamping = !isSoftwareGl;
  controls.update();
}
