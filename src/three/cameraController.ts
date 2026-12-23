import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  CameraEasingId,
  computeSpringDerivedMetrics,
  DEFAULT_CAMERA_EASING,
  evaluateCameraEasing,
  evaluateCameraEasingVelocity,
  evaluateSpringArcEnvelope,
  getCameraEasingPreset,
  resolveCameraSpringParams,
  ScalarSpringStepResult,
  SpringPhysicsParams,
  stepScalarSpringExact,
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
  /** True when the active flight runs the live 3D analytical spring-physics integrator */
  springActive: boolean;
  /** Un-arced 3D spring equilibrium position (prevents orbital arc from perturbing spring damping) */
  springPos: THREE.Vector3;
  /** 3D spring look-at target */
  springTarget: THREE.Vector3;
  /** Current 3D camera position velocity (units/s) preserved across mid-flight retargets */
  posVelocity: THREE.Vector3;
  /** Current 3D look-at target velocity (units/s) preserved across mid-flight retargets */
  targetVelocity: THREE.Vector3;
  /** Previous frame moving-planet goal position for orbital pursuit feed-forward */
  prevGoalPos: THREE.Vector3;
  /** Previous frame moving-planet goal target for orbital pursuit feed-forward */
  prevGoalTarget: THREE.Vector3;
  hasPrevGoal: boolean;
  elapsedSec: number;
  /** Calibrated peak speed reference used to normalize trajectory particle intensity */
  peakSpeedRef: number;
  /** Distance-adaptive spring constants active for the current flight */
  activePosSpring: SpringPhysicsParams;
  activeTargetSpring: SpringPhysicsParams;
  /** Spring velocity (deg/s) for smooth perspective FOV breathing during interplanetary flights */
  fovVelocity: number;
  /** Spring radial velocity (units/s) for critically damped Orbit Snap distance locking */
  snapDistVelocity: number;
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
  openingCameraPos?: [number, number, number] | null;
}

// Pre-allocated scratch helpers (zero GC per frame)
const _camRadial = new THREE.Vector3();
const _camTangent = new THREE.Vector3();
const _camDelta = new THREE.Vector3();
const _moonWorld = new THREE.Vector3();
const _flightSide = new THREE.Vector3();
const _flightUp = new THREE.Vector3(0, 1, 0);
const _goalPosShift = new THREE.Vector3();
const _goalTargetShift = new THREE.Vector3();
const _prevTargetFrame = new THREE.Vector3();
const _scalarStepOut: ScalarSpringStepResult = { position: 0, velocity: 0 };

const FOV_BREATH_SPRING: SpringPhysicsParams = {
  // Critically damped (ζ = 1.0, ω0 ≈ 6.48 rad/s) for silky optical FOV swell & recovery
  stiffness: 42,
  damping: 2 * Math.sqrt(42),
  mass: 1.0,
  referenceDurationSec: 1.0,
  lateralArcFactor: 0,
  usePhysicsIntegrator: true,
};

const ORBIT_SNAP_SPRING: SpringPhysicsParams = {
  // Critically damped (ζ = 1.0, ω0 ≈ 6.78 rad/s) for smooth zero-overshoot radial distance lock
  stiffness: 46,
  damping: 2 * Math.sqrt(46),
  mass: 1.0,
  referenceDurationSec: 0.9,
  lateralArcFactor: 0,
  usePhysicsIntegrator: true,
};

/**
 * Cleanly aborts any active or pending camera flight and clears all spring momentum
 * so user drags, pinch zoom, or mode switches never inherit stale spring velocity.
 */
export function cancelCameraFlight(flight: CameraFlightState): void {
  flight.pendingInit = false;
  flight.active = false;
  flight.springActive = false;
  flight.isFastTravel = false;
  flight.flightKind = 'interplanetary';
  flight.useCustomGoal = false;
  flight.hasPrevGoal = false;
  flight.velocityNorm = 0;
  flight.elapsedSec = 0;
  flight.snapDistVelocity = 0;
  flight.posVelocity.set(0, 0, 0);
  flight.targetVelocity.set(0, 0, 0);
}

/**
 * Drives subtle, critically damped spring-physics perspective FOV breathing during
 * interplanetary camera transitions in the Three.js viewport, returning smoothly to baseFovDeg.
 */
export function stepFlightDynamicFov(
  camera: THREE.PerspectiveCamera,
  flight: CameraFlightState,
  baseFovDeg: number,
  dt: number,
  prefersReducedMotion: boolean
): void {
  if (prefersReducedMotion) {
    flight.fovVelocity = 0;
    if (Math.abs(camera.fov - baseFovDeg) > 0.02) {
      camera.fov = baseFovDeg;
      camera.updateProjectionMatrix();
    }
    return;
  }

  const distFactor = THREE.MathUtils.clamp((flight.travelDist - 3) / 36, 0, 1);
  const targetFov =
    flight.active && flight.velocityNorm > 0.01 && distFactor > 0
      ? baseFovDeg + Math.min(4.8, flight.velocityNorm * distFactor * 4.5)
      : baseFovDeg;

  const fovDelta = Math.abs(camera.fov - targetFov);
  if (fovDelta < 0.015 && Math.abs(flight.fovVelocity) < 0.05) {
    if (camera.fov !== targetFov) {
      camera.fov = targetFov;
      camera.updateProjectionMatrix();
    }
    flight.fovVelocity = 0;
    return;
  }

  const safeDt = Math.min(Math.max(Number.isFinite(dt) ? dt : 0.016, 1e-4), 0.1);
  stepScalarSpringExact(
    camera.fov,
    flight.fovVelocity,
    targetFov,
    safeDt,
    FOV_BREATH_SPRING,
    _scalarStepOut
  );
  camera.fov = THREE.MathUtils.clamp(_scalarStepOut.position, baseFovDeg - 1, baseFovDeg + 6);
  flight.fovVelocity = _scalarStepOut.velocity;
  camera.updateProjectionMatrix();
}

/**
 * Integrates a 3D Vector3 position & velocity toward `target` using the exact closed-form
 * second-order spring-damper solution along each axis with zero heap allocations.
 */
export function stepVector3SpringExact(
  position: THREE.Vector3,
  velocity: THREE.Vector3,
  target: THREE.Vector3,
  dt: number,
  params: SpringPhysicsParams
): void {
  stepScalarSpringExact(position.x, velocity.x, target.x, dt, params, _scalarStepOut);
  position.x = _scalarStepOut.position;
  velocity.x = _scalarStepOut.velocity;

  stepScalarSpringExact(position.y, velocity.y, target.y, dt, params, _scalarStepOut);
  position.y = _scalarStepOut.position;
  velocity.y = _scalarStepOut.velocity;

  stepScalarSpringExact(position.z, velocity.z, target.z, dt, params, _scalarStepOut);
  position.z = _scalarStepOut.position;
  velocity.z = _scalarStepOut.velocity;
}

function cloneSpringParams(src: SpringPhysicsParams): SpringPhysicsParams {
  return {
    stiffness: src.stiffness,
    damping: src.damping,
    mass: src.mass,
    referenceDurationSec: src.referenceDurationSec,
    lateralArcFactor: src.lateralArcFactor,
    usePhysicsIntegrator: src.usePhysicsIntegrator,
  };
}

/**
 * Scales spring stiffness & damping while preserving exact damping ratio ζ = c / (2*sqrt(k*m)).
 * Ensures short moon hops stay snappy while cross-system planetary crossings feel weighty and graceful.
 */
function configureAdaptiveSpringParams(
  base: SpringPhysicsParams,
  travelDist: number,
  isFastTravel: boolean,
  flightKind: CameraFlightKind,
  outPos: SpringPhysicsParams,
  outTarget: SpringPhysicsParams
): void {
  // Shorter distances use slightly brisker ω0; wide cross-system hops relax ω0 gently for cinematic weight
  const distFactor = THREE.MathUtils.clamp(
    1.14 - Math.log10(Math.max(1, travelDist) + 1) * 0.19,
    0.72,
    1.16
  );
  const modeScale =
    flightKind === 'scale-shift' ? 0.84 : isFastTravel ? 0.94 : 1.0;
  const omegaScale = distFactor * modeScale;
  // Scaling ω0 by s requires k -> k * s^2 and c -> c * s to keep ζ invariant
  const kScale = omegaScale * omegaScale;

  outPos.stiffness = base.stiffness * kScale;
  outPos.damping = base.damping * omegaScale;
  outPos.mass = base.mass;
  outPos.referenceDurationSec = base.referenceDurationSec / omegaScale;
  outPos.lateralArcFactor = base.lateralArcFactor;
  outPos.usePhysicsIntegrator = base.usePhysicsIntegrator;

  // Look-at target leads camera position by ~18% higher ω0 so the destination planet centers smoothly ahead of arrival
  const targetLead = 1.18;
  outTarget.stiffness = outPos.stiffness * targetLead * targetLead;
  outTarget.damping = outPos.damping * targetLead;
  outTarget.mass = base.mass;
  outTarget.referenceDurationSec = outPos.referenceDurationSec / targetLead;
  outTarget.lateralArcFactor = 0;
  outTarget.usePhysicsIntegrator = base.usePhysicsIntegrator;
}

export function createCameraFlightState(): CameraFlightState {
  const defaultSpring = getCameraEasingPreset(DEFAULT_CAMERA_EASING).spring;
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
    springActive: false,
    springPos: new THREE.Vector3(),
    springTarget: new THREE.Vector3(),
    posVelocity: new THREE.Vector3(),
    targetVelocity: new THREE.Vector3(),
    prevGoalPos: new THREE.Vector3(),
    prevGoalTarget: new THREE.Vector3(),
    hasPrevGoal: false,
    elapsedSec: 0,
    peakSpeedRef: 1,
    activePosSpring: cloneSpringParams(defaultSpring),
    activeTargetSpring: cloneSpringParams(defaultSpring),
    fovVelocity: 0,
    snapDistVelocity: 0,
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
    const [dx, dy, dz] =
      system.id === 'solar' && input.openingCameraPos
        ? input.openingCameraPos
        : system.defaultCameraPos;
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
  springStiffness?: number | null;
  springDamping?: number | null;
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
    springStiffness = null,
    springDamping = null,
    prevPlanetPos,
    prevMoonPos,
    goalTargetScratch,
    goalPosScratch,
    onFastTravelComplete,
  } = params;

  const effectiveSpring = resolveCameraSpringParams(
    easingCurve,
    springStiffness,
    springDamping
  );

  if (flight.pendingInit) {
    flight.pendingInit = false;
    const wasAlreadyFlying = flight.active;
    if (flight.useCustomGoal) {
      goalTargetScratch.copy(flight.customGoalTarget);
      goalPosScratch.copy(flight.customGoalPos);
    } else {
      computeCameraGoalPose(goalInput, goalTargetScratch, goalPosScratch);
    }
    flight.startPos.copy(camera.position);
    flight.startTarget.copy(controls.target);
    flight.prevFramePos.copy(camera.position);
    flight.springPos.copy(camera.position);
    flight.springTarget.copy(controls.target);
    flight.prevGoalPos.copy(goalPosScratch);
    flight.prevGoalTarget.copy(goalTargetScratch);
    flight.hasPrevGoal = true;
    flight.elapsedSec = 0;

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
      flight.springActive = false;
      flight.isFastTravel = false;
      flight.flightKind = 'interplanetary';
      flight.velocityNorm = 0;
      flight.posVelocity.set(0, 0, 0);
      flight.targetVelocity.set(0, 0, 0);
      flight.hasPrevGoal = false;
      flight.useCustomGoal = false;
      if (wasFastTravel) {
        onFastTravelComplete?.();
      }
    } else {
      flight.active = true;
      flight.progress = 0;
      flight.velocityNorm = 0;

      // Preserve existing 3D momentum on mid-flight retargets for C1 velocity-continuous turns;
      // zero velocities when departing from stationary orbit inspection.
      if (wasAlreadyFlying) {
        const maxCarrySpeed = Math.max(12, travelDist * 2.4);
        if (flight.posVelocity.lengthSq() > maxCarrySpeed * maxCarrySpeed) {
          flight.posVelocity.setLength(maxCarrySpeed);
        }
        if (flight.targetVelocity.lengthSq() > maxCarrySpeed * maxCarrySpeed) {
          flight.targetVelocity.setLength(maxCarrySpeed);
        }
      } else {
        flight.posVelocity.set(0, 0, 0);
        flight.targetVelocity.set(0, 0, 0);
      }

      _camDelta.subVectors(goalPosScratch, flight.startPos);
      if (_camDelta.lengthSq() > 1e-6) {
        flight.travelTangent.copy(_camDelta).normalize();
      } else {
        flight.travelTangent.set(0, 0, -1);
      }

      const curveLateralMult = effectiveSpring.lateralArcFactor;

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

      // Engage live 3D analytical spring-physics integrator for spring-backed presets or custom stiffness/damping
      flight.springActive = !prefersReducedMotion && effectiveSpring.usePhysicsIntegrator;
      if (flight.springActive) {
        configureAdaptiveSpringParams(
          effectiveSpring,
          travelDist,
          flight.isFastTravel,
          flight.flightKind,
          flight.activePosSpring,
          flight.activeTargetSpring
        );
        const metrics = computeSpringDerivedMetrics(flight.activePosSpring);
        // Theoretical critically damped peak speed = (1/e) * ω0 * distance (~0.368 * ω0 * D)
        flight.peakSpeedRef = Math.max(0.5, 0.37 * metrics.omega0 * Math.max(travelDist, 1));
        flight.duration = THREE.MathUtils.clamp(metrics.settlingTimeSec * 0.92, 0.75, 2.6);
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

    const safeDt = Math.min(Math.max(Number.isFinite(dt) ? dt : 0.016, 1e-4), 0.1);
    flight.prevFramePos.copy(camera.position);
    _prevTargetFrame.copy(controls.target);
    flight.elapsedSec += safeDt;

    if (flight.springActive && !prefersReducedMotion) {
      // Keep active spring parameters responsive if the user drags stiffness/damping sliders mid-flight
      configureAdaptiveSpringParams(
        effectiveSpring,
        flight.travelDist,
        flight.isFastTravel,
        flight.flightKind,
        flight.activePosSpring,
        flight.activeTargetSpring
      );

      // Moving planetary body pursuit: advance spring equilibrium seamlessly alongside orbiting bodies
      // with C2 quintic smootherstep weight so fast inner planets (e.g. Mercury, TRAPPIST-1b) lock cleanly.
      if (flight.hasPrevGoal) {
        _goalPosShift.subVectors(goalPosScratch, flight.prevGoalPos);
        _goalTargetShift.subVectors(goalTargetScratch, flight.prevGoalTarget);
        const pursuitU = THREE.MathUtils.clamp(flight.progress / 0.85, 0, 1);
        const pursuitWeight = pursuitU * pursuitU * pursuitU * (pursuitU * (pursuitU * 6 - 15) + 10);
        if (_goalPosShift.lengthSq() > 1e-9 && pursuitWeight > 0) {
          flight.springPos.addScaledVector(_goalPosShift, pursuitWeight);
        }
        if (_goalTargetShift.lengthSq() > 1e-9 && pursuitWeight > 0) {
          flight.springTarget.addScaledVector(_goalTargetShift, pursuitWeight);
        }
      }
      flight.prevGoalPos.copy(goalPosScratch);
      flight.prevGoalTarget.copy(goalTargetScratch);
      flight.hasPrevGoal = true;

      // Exact closed-form 3D spring integration for camera position and look-at target
      stepVector3SpringExact(
        flight.springPos,
        flight.posVelocity,
        goalPosScratch,
        safeDt,
        flight.activePosSpring
      );
      stepVector3SpringExact(
        flight.springTarget,
        flight.targetVelocity,
        goalTargetScratch,
        safeDt,
        flight.activeTargetSpring
      );

      // Compute smooth normalized flight progress from elapsed time & spatial convergence
      const posErr = flight.springPos.distanceTo(goalPosScratch);
      const targetErr = flight.springTarget.distanceTo(goalTargetScratch);
      const spatialProgress =
        flight.travelDist > 1e-4
          ? THREE.MathUtils.clamp(1 - posErr / flight.travelDist, 0, 1)
          : 1;
      const timeProgress = THREE.MathUtils.clamp(flight.elapsedSec / Math.max(0.3, flight.duration), 0, 1);
      flight.progress = Math.max(flight.progress, timeProgress * 0.55 + spatialProgress * 0.45);

      controls.target.copy(flight.springTarget);
      camera.position.copy(flight.springPos);

      // C2 spring-coupled orbital sweep arc peaking near max spring speed and decaying exponentially
      // at the camera spring's natural frequency ω0 (zero arrival velocity kink, zero premature snap).
      const activeOmega0 = Math.sqrt(
        Math.max(1e-4, flight.activePosSpring.stiffness) /
          Math.max(1e-4, flight.activePosSpring.mass)
      );
      const arcEnvelope = evaluateSpringArcEnvelope(flight.elapsedSec, activeOmega0);
      let arcOffsetY = 0;
      let arcOffsetLat = 0;
      if (flight.arcHeight > 0 && arcEnvelope > 1e-5) {
        arcOffsetY = arcEnvelope * flight.arcHeight;
        camera.position.y += arcOffsetY;
      }
      if (flight.lateralArc > 0 && arcEnvelope > 1e-5) {
        _camDelta.subVectors(goalPosScratch, flight.startPos);
        if (_camDelta.lengthSq() > 1e-4) {
          _flightSide.crossVectors(_camDelta, _flightUp);
          if (_flightSide.lengthSq() > 1e-4) {
            _flightSide.normalize();
            arcOffsetLat = arcEnvelope * flight.lateralArc;
            camera.position.addScaledVector(_flightSide, arcOffsetLat);
          }
        }
      }

      _camDelta.subVectors(camera.position, flight.prevFramePos);
      const instSpeed = _camDelta.length() / safeDt;
      if (_camDelta.lengthSq() > 1e-7) {
        flight.travelTangent.copy(_camDelta).normalize();
      }
      flight.velocityNorm = THREE.MathUtils.clamp(
        instSpeed / Math.max(flight.peakSpeedRef, 1e-4),
        0,
        1
      );

      controls.minDistance = goalInput.focusedParallaxStarPos ? 4 : 1.5;
      controls.maxPolarAngle = goalInput.focusedParallaxStarPos ? Math.PI * 0.985 : Math.PI * 0.92;
      controls.enableDamping = false;
      controls.update();

      const posSpeed = flight.posVelocity.length();
      const targetSpeed = flight.targetVelocity.length();
      const arcResidual = Math.hypot(arcOffsetY, arcOffsetLat);
      const posTol = Math.max(0.01, flight.travelDist * 0.0005);
      const velTol = Math.max(0.035, flight.travelDist * 0.0018);
      const settled =
        flight.elapsedSec >= 0.22 &&
        posErr <= posTol &&
        targetErr <= posTol &&
        arcResidual <= posTol &&
        posSpeed <= velTol &&
        targetSpeed <= velTol;
      const timedOut = flight.elapsedSec >= Math.max(flight.duration * 2.6, 3.8);

      if (settled || timedOut) {
        const wasFastTravel = flight.isFastTravel;
        controls.target.copy(goalTargetScratch);
        camera.position.copy(goalPosScratch);
        controls.update();
        flight.active = false;
        flight.springActive = false;
        flight.progress = 1;
        flight.isFastTravel = false;
        flight.flightKind = 'interplanetary';
        flight.velocityNorm = 0;
        flight.posVelocity.set(0, 0, 0);
        flight.targetVelocity.set(0, 0, 0);
        flight.hasPrevGoal = false;
        flight.useCustomGoal = false;
        controls.enableDamping = !isSoftwareGl;
        if (wasFastTravel) {
          onFastTravelComplete?.();
        }
      }
      return;
    }

    // Deterministic parametric curve flight (stylized presets & prefers-reduced-motion)
    flight.progress = Math.min(1, flight.progress + safeDt / flight.duration);
    const t = flight.progress;
    const eased = prefersReducedMotion
      ? t * t * (3 - 2 * t)
      : evaluateCameraEasing(easingCurve, t);
    flight.velocityNorm = prefersReducedMotion
      ? 0
      : evaluateCameraEasingVelocity(easingCurve, t);

    controls.target.lerpVectors(flight.startTarget, goalTargetScratch, eased);
    camera.position.lerpVectors(flight.startPos, goalPosScratch, eased);

    // C1-smooth squared sine arc envelope so departure and arrival slopes vanish cleanly
    const sinArc = Math.sin(Math.PI * THREE.MathUtils.clamp(eased, 0, 1));
    const arcEnvelope = sinArc * sinArc;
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

    // Track instantaneous velocity so switching to a spring preset mid-flight preserves momentum
    _camDelta.subVectors(camera.position, flight.prevFramePos);
    flight.posVelocity.copy(_camDelta).divideScalar(safeDt);
    flight.targetVelocity.subVectors(controls.target, _prevTargetFrame).divideScalar(safeDt);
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
      flight.springActive = false;
      flight.isFastTravel = false;
      flight.flightKind = 'interplanetary';
      flight.velocityNorm = 0;
      flight.posVelocity.set(0, 0, 0);
      flight.targetVelocity.set(0, 0, 0);
      flight.hasPrevGoal = false;
      flight.useCustomGoal = false;
      controls.enableDamping = !isSoftwareGl;
      if (wasFastTravel) {
        onFastTravelComplete?.();
      }
    }
    return;
  }

  // Idle / user-controlled orbit tracking: keep spring velocity clean for next transition
  flight.velocityNorm = 0;
  flight.springActive = false;
  flight.hasPrevGoal = false;
  if (flight.posVelocity.lengthSq() > 0) flight.posVelocity.set(0, 0, 0);
  if (flight.targetVelocity.lengthSq() > 0) flight.targetVelocity.set(0, 0, 0);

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
    const safeIdleDt = Math.min(Math.max(Number.isFinite(dt) ? dt : 0.016, 1e-4), 0.1);
    controls.target.lerp(focusedParallaxStarPos, 1 - Math.exp(-8 * safeIdleDt));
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
    if (curDist > 1e-4) {
      if (prefersReducedMotion) {
        flight.snapDistVelocity = 0;
        if (Math.abs(curDist - targetSnapDist) > 0.01) {
          _camDelta.multiplyScalar(targetSnapDist / curDist);
          camera.position.copy(controls.target).add(_camDelta);
        }
      } else if (Math.abs(curDist - targetSnapDist) > 0.015 || Math.abs(flight.snapDistVelocity) > 0.04) {
        const safeSnapDt = Math.min(Math.max(Number.isFinite(dt) ? dt : 0.016, 1e-4), 0.1);
        stepScalarSpringExact(
          curDist,
          flight.snapDistVelocity,
          targetSnapDist,
          safeSnapDt,
          ORBIT_SNAP_SPRING,
          _scalarStepOut
        );
        const nextDist = Math.max(controls.minDistance, _scalarStepOut.position);
        flight.snapDistVelocity = _scalarStepOut.velocity;
        _camDelta.multiplyScalar(nextDist / curDist);
        camera.position.copy(controls.target).add(_camDelta);
      } else {
        flight.snapDistVelocity = 0;
      }
    }
  } else {
    flight.snapDistVelocity = 0;
  }

  controls.enableDamping = !isSoftwareGl;
  controls.update();
}

/**
 * Reusable zero-GC 3D spring-physics camera transition state for secondary viewports
 * (such as the Planetary Surface Topography & Landmark Inspector modal).
 */
export interface SurfaceCameraSpringState {
  active: boolean;
  elapsedSec: number;
  goalPos: THREE.Vector3;
  goalTarget: THREE.Vector3;
  posVelocity: THREE.Vector3;
  targetVelocity: THREE.Vector3;
  posSpring: SpringPhysicsParams;
  targetSpring: SpringPhysicsParams;
}

export function createSurfaceCameraSpringState(): SurfaceCameraSpringState {
  const defaultSpring = getCameraEasingPreset(DEFAULT_CAMERA_EASING).spring;
  return {
    active: false,
    elapsedSec: 0,
    goalPos: new THREE.Vector3(),
    goalTarget: new THREE.Vector3(),
    posVelocity: new THREE.Vector3(),
    targetVelocity: new THREE.Vector3(),
    posSpring: cloneSpringParams(defaultSpring),
    targetSpring: cloneSpringParams(defaultSpring),
  };
}

export function cancelSurfaceCameraSpring(state: SurfaceCameraSpringState): void {
  state.active = false;
  state.elapsedSec = 0;
  state.posVelocity.set(0, 0, 0);
  state.targetVelocity.set(0, 0, 0);
}

/**
 * Initiates a momentum-preserving 3D spring camera transition toward `(goalPos, goalTarget)`.
 * Under `immediate` or `prefersReducedMotion`, snaps cleanly with zero residual velocity.
 */
export function startSurfaceCameraSpring(params: {
  state: SurfaceCameraSpringState;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  goalPos: THREE.Vector3;
  goalTarget: THREE.Vector3;
  easingCurve?: CameraEasingId;
  springStiffness?: number | null;
  springDamping?: number | null;
  prefersReducedMotion?: boolean;
  immediate?: boolean;
}): boolean {
  const {
    state,
    camera,
    controls,
    goalPos,
    goalTarget,
    easingCurve = DEFAULT_CAMERA_EASING,
    springStiffness = null,
    springDamping = null,
    prefersReducedMotion = false,
    immediate = false,
  } = params;

  const travelDist = camera.position.distanceTo(goalPos);
  const targetShift = controls.target.distanceTo(goalTarget);

  if (immediate || prefersReducedMotion || (travelDist < 0.02 && targetShift < 0.02)) {
    cancelSurfaceCameraSpring(state);
    camera.position.copy(goalPos);
    controls.target.copy(goalTarget);
    controls.update();
    return false;
  }

  const wasActive = state.active;
  state.goalPos.copy(goalPos);
  state.goalTarget.copy(goalTarget);
  state.elapsedSec = 0;
  state.active = true;

  if (wasActive) {
    const maxCarrySpeed = Math.max(8, travelDist * 2.2);
    if (state.posVelocity.lengthSq() > maxCarrySpeed * maxCarrySpeed) {
      state.posVelocity.setLength(maxCarrySpeed);
    }
    if (state.targetVelocity.lengthSq() > maxCarrySpeed * maxCarrySpeed) {
      state.targetVelocity.setLength(maxCarrySpeed);
    }
  } else {
    state.posVelocity.set(0, 0, 0);
    state.targetVelocity.set(0, 0, 0);
  }

  const effective = resolveCameraSpringParams(easingCurve, springStiffness, springDamping);
  configureAdaptiveSpringParams(
    effective,
    Math.max(4, travelDist),
    false,
    'interplanetary',
    state.posSpring,
    state.targetSpring
  );
  return true;
}

/**
 * Advances an active `SurfaceCameraSpringState` by `dt` seconds using exact closed-form
 * 2nd-order damped harmonic integration. Returns `true` while still converging, `false` once settled.
 */
export function stepSurfaceCameraSpring(params: {
  state: SurfaceCameraSpringState;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  dt: number;
  isSoftwareGl: boolean;
  easingCurve?: CameraEasingId;
  springStiffness?: number | null;
  springDamping?: number | null;
}): boolean {
  const {
    state,
    camera,
    controls,
    dt,
    isSoftwareGl,
    easingCurve = DEFAULT_CAMERA_EASING,
    springStiffness = null,
    springDamping = null,
  } = params;

  if (!state.active) return false;

  const safeDt = Math.min(Math.max(Number.isFinite(dt) ? dt : 0.016, 1e-4), 0.1);
  state.elapsedSec += safeDt;

  const effective = resolveCameraSpringParams(easingCurve, springStiffness, springDamping);
  configureAdaptiveSpringParams(
    effective,
    Math.max(4, camera.position.distanceTo(state.goalPos)),
    false,
    'interplanetary',
    state.posSpring,
    state.targetSpring
  );

  stepVector3SpringExact(
    camera.position,
    state.posVelocity,
    state.goalPos,
    safeDt,
    state.posSpring
  );
  stepVector3SpringExact(
    controls.target,
    state.targetVelocity,
    state.goalTarget,
    safeDt,
    state.targetSpring
  );

  controls.enableDamping = false;
  controls.update();

  const posErr = camera.position.distanceTo(state.goalPos);
  const targetErr = controls.target.distanceTo(state.goalTarget);
  const posSpeed = state.posVelocity.length();
  const targetSpeed = state.targetVelocity.length();

  const settled =
    state.elapsedSec >= 0.16 &&
    posErr <= 0.012 &&
    targetErr <= 0.012 &&
    posSpeed <= 0.035 &&
    targetSpeed <= 0.035;
  const timedOut = state.elapsedSec >= 3.2;

  if (settled || timedOut) {
    camera.position.copy(state.goalPos);
    controls.target.copy(state.goalTarget);
    cancelSurfaceCameraSpring(state);
    controls.enableDamping = !isSoftwareGl;
    controls.update();
    return false;
  }

  return true;
}

