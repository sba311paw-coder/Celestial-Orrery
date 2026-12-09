import * as THREE from 'three';
import {
  CameraEasingId,
  DEFAULT_CAMERA_EASING,
  evaluateCameraEasingVelocity,
  evaluateInterstellarEasingHalf,
} from '../data/cameraEasing';
import {
  equatorialToEclipticCartesianLy,
  getOriginCatalogStar,
} from '../data/starClusterCatalog';

export const BASE_CAMERA_FOV_DEG = 46;
export const PEAK_WARP_FOV_DEG = 68;
export const INTERSTELLAR_SWAP_PROGRESS = 0.48;

export interface InterstellarFastTravelRequest {
  id: number;
  fromSystemId: string;
  toSystemId: string;
  targetPlanetId: string | null;
  distanceLy: number;
  travelDir: [number, number, number];
  fromStarColorHex: string;
  toStarColorHex: string;
  easingCurve?: CameraEasingId;
}

export interface InterstellarTrajectory {
  travelDir: [number, number, number];
  distanceLy: number;
}

export interface InterstellarPhaseSample {
  phase: 'departing' | 'approaching';
  shouldSwap: boolean;
  /** Normalized progress within the active half [0..1] */
  halfT: number;
  /** Smooth dynamic perspective FOV in degrees */
  fovDeg: number;
  /** Warp streak & velocity cue intensity [0..1], peaking at swap midpoint */
  warpIntensity: number;
  /** Instantaneous normalized easing velocity [0..1] for trajectory particle dynamics */
  velocityNorm: number;
  /** Smooth scale applied to systemRoot so origin recedes and destination emerges without popping */
  systemScale: number;
  /** Subtle luminous starlight atmospheric crossfade opacity [0..0.38] right around the midpoint handoff */
  veilOpacity: number;
  /** Color blend from origin star tint (0) to destination star tint (1) */
  veilTintMix: number;
}

export interface InterstellarTransitionState {
  active: boolean;
  requestId: number;
  fromSystemId: string;
  toSystemId: string;
  targetPlanetId: string | null;
  distanceLy: number;
  fromStarColorHex: string;
  toStarColorHex: string;
  easingCurve: CameraEasingId;
  progress: number;
  duration: number;
  swapped: boolean;
  startPos: THREE.Vector3;
  startTarget: THREE.Vector3;
  travelDir: THREE.Vector3;
  rightAxis: THREE.Vector3;
  upAxis: THREE.Vector3;
  departPullPos: THREE.Vector3;
  departExitPos: THREE.Vector3;
  departExitTarget: THREE.Vector3;
  arrivalEntryPos: THREE.Vector3;
  arrivalMidPos: THREE.Vector3;
  arrivalEntryTarget: THREE.Vector3;
}

export interface BuiltInterstellarWarpField {
  root: THREE.Group;
  lines: THREE.LineSegments;
  update: (params: {
    cameraPos: THREE.Vector3;
    forwardDir: THREE.Vector3;
    warpIntensity: number;
    dt: number;
    fromColorHex: string;
    toColorHex: string;
    tintMix: number;
  }) => void;
  hide: () => void;
  dispose: () => void;
}

// Pre-allocated scratch helpers (Zero GC inside render loop)
const _worldUp = new THREE.Vector3(0, 1, 0);
const _altUp = new THREE.Vector3(1, 0, 0);
const _p0 = new THREE.Vector3();
const _p1 = new THREE.Vector3();
const _p2 = new THREE.Vector3();
const _warpRight = new THREE.Vector3();
const _warpUp = new THREE.Vector3();
const _warpFwd = new THREE.Vector3();
const _colorA = new THREE.Color();
const _colorB = new THREE.Color();
const _colorMix = new THREE.Color();

export function smootherstep(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / Math.max(1e-6, edge1 - edge0), 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/**
 * Computes the true 3D J2000 ecliptic unit vector and Euclidean interstellar distance (ly)
 * between two simulatable star systems using the Gaia/Hipparcos catalog coordinates.
 */
export function computeInterstellarTrajectory(
  fromSystemId: string,
  toSystemId: string
): InterstellarTrajectory {
  const originStar = getOriginCatalogStar(fromSystemId);
  const destStar = getOriginCatalogStar(toSystemId);

  const a = equatorialToEclipticCartesianLy(
    originStar.raHours,
    originStar.decDeg,
    originStar.distanceLy
  );
  const b = equatorialToEclipticCartesianLy(
    destStar.raHours,
    destStar.decDeg,
    destStar.distanceLy
  );

  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  const distLy = Math.hypot(dx, dy, dz);

  if (distLy < 1e-4) {
    return {
      travelDir: [0.68, 0.24, -0.6928],
      distanceLy: 0,
    };
  }

  return {
    travelDir: [dx / distLy, dy / distLy, dz / distLy],
    distanceLy: distLy,
  };
}

export function computeInterstellarDurationSec(
  distanceLy: number,
  prefersReducedMotion: boolean
): number {
  if (prefersReducedMotion) return 0.65;
  const logFactor = Math.log10(Math.max(1, distanceLy) + 1) / Math.log10(600);
  return THREE.MathUtils.clamp(2.05 + logFactor * 0.55, 2.05, 2.6);
}

export function createInterstellarTransitionState(): InterstellarTransitionState {
  return {
    active: false,
    requestId: -1,
    fromSystemId: 'solar',
    toSystemId: 'solar',
    targetPlanetId: null,
    distanceLy: 0,
    fromStarColorHex: '#fef3c7',
    toStarColorHex: '#fef3c7',
    easingCurve: DEFAULT_CAMERA_EASING,
    progress: 0,
    duration: 2.25,
    swapped: false,
    startPos: new THREE.Vector3(),
    startTarget: new THREE.Vector3(),
    travelDir: new THREE.Vector3(0, 0, -1),
    rightAxis: new THREE.Vector3(1, 0, 0),
    upAxis: new THREE.Vector3(0, 1, 0),
    departPullPos: new THREE.Vector3(),
    departExitPos: new THREE.Vector3(),
    departExitTarget: new THREE.Vector3(),
    arrivalEntryPos: new THREE.Vector3(),
    arrivalMidPos: new THREE.Vector3(),
    arrivalEntryTarget: new THREE.Vector3(),
  };
}

/**
 * Initializes the 3-phase interstellar camera waypoints from the current camera pose
 * along the real 3D interstellar heading toward the destination star system.
 */
export function beginInterstellarTransition(
  state: InterstellarTransitionState,
  request: InterstellarFastTravelRequest,
  cameraPos: THREE.Vector3,
  controlsTarget: THREE.Vector3,
  originOuterRadius: number,
  destOuterRadius: number,
  prefersReducedMotion: boolean
): void {
  state.active = true;
  state.requestId = request.id;
  state.fromSystemId = request.fromSystemId;
  state.toSystemId = request.toSystemId;
  state.targetPlanetId = request.targetPlanetId;
  state.distanceLy = request.distanceLy;
  state.fromStarColorHex = request.fromStarColorHex;
  state.toStarColorHex = request.toStarColorHex;
  state.easingCurve = request.easingCurve ?? DEFAULT_CAMERA_EASING;
  state.progress = 0;
  state.duration = computeInterstellarDurationSec(request.distanceLy, prefersReducedMotion);
  state.swapped = false;

  state.startPos.copy(cameraPos);
  state.startTarget.copy(controlsTarget);

  state.travelDir.set(request.travelDir[0], request.travelDir[1], request.travelDir[2]);
  if (state.travelDir.lengthSq() < 1e-5) {
    state.travelDir.set(0.68, 0.24, -0.6928);
  }
  state.travelDir.normalize();

  // Build orthonormal basis around travelDir so departure & arrival arcs stay graceful even near ecliptic poles
  const refUp = Math.abs(state.travelDir.dot(_worldUp)) > 0.92 ? _altUp : _worldUp;
  state.rightAxis.crossVectors(state.travelDir, refUp).normalize();
  state.upAxis.crossVectors(state.rightAxis, state.travelDir).normalize();

  // Phase 1 departure arc: lift smoothly above the origin system, then accelerate forward along +travelDir
  const pullRadius = THREE.MathUtils.clamp(originOuterRadius * 1.15, 42, 92);
  const exitDist = THREE.MathUtils.clamp(originOuterRadius * 2.55, 138, 195);

  // Mid-departure control point: gently rises and swings toward the departure vector
  state.departPullPos
    .copy(state.startPos)
    .multiplyScalar(0.35)
    .addScaledVector(state.travelDir, pullRadius * 0.45)
    .addScaledVector(state.upAxis, pullRadius * 0.42)
    .addScaledVector(state.rightAxis, pullRadius * 0.18);

  // Departure exit point: deep along +travelDir looking further forward into interstellar space
  state.departExitPos
    .copy(state.travelDir)
    .multiplyScalar(exitDist)
    .addScaledVector(state.upAxis, 14);
  state.departExitTarget
    .copy(state.departExitPos)
    .addScaledVector(state.travelDir, 120);

  // Phase 3 arrival entry point: arriving FROM -travelDir looking along +travelDir toward (0,0,0)
  // This preserves exact forward gaze continuity across the midpoint handoff!
  const arrivalDist = THREE.MathUtils.clamp(destOuterRadius * 2.65, 142, 198);
  state.arrivalEntryPos
    .copy(state.travelDir)
    .multiplyScalar(-arrivalDist)
    .addScaledVector(state.upAxis, 16);
  state.arrivalEntryTarget.set(0, 0, 0);

  // Intermediate deceleration arc waypoint curving cleanly over the destination system plane
  const midDist = THREE.MathUtils.clamp(destOuterRadius * 1.08, 36, 84);
  state.arrivalMidPos
    .copy(state.travelDir)
    .multiplyScalar(-midDist * 0.65)
    .addScaledVector(state.upAxis, midDist * 0.56)
    .addScaledVector(state.rightAxis, midDist * 0.24);
}

/**
 * Pure deterministic phase evaluator for the 3-phase interstellar camera transition.
 * Zero hard cuts: smooth acceleration, continuous warp bell curve, graceful system recession & emergence.
 */
export function evaluateInterstellarPhase(
  progress: number,
  prefersReducedMotion: boolean,
  easingCurve: CameraEasingId = DEFAULT_CAMERA_EASING
): InterstellarPhaseSample {
  const p = THREE.MathUtils.clamp(progress, 0, 1);
  const swapP = INTERSTELLAR_SWAP_PROGRESS;
  const shouldSwap = p >= swapP;
  const phase: 'departing' | 'approaching' = shouldSwap ? 'approaching' : 'departing';
  const halfT = shouldSwap
    ? THREE.MathUtils.clamp((p - swapP) / (1 - swapP), 0, 1)
    : THREE.MathUtils.clamp(p / swapP, 0, 1);

  // Smooth bell curve peaking right at the midpoint handoff (progress = 0.48)
  const rise = smootherstep(0.08, swapP, p);
  const fall = 1 - smootherstep(swapP, 0.9, p);
  const baseBell = THREE.MathUtils.clamp(rise * fall, 0, 1);
  const curveVel = evaluateCameraEasingVelocity(easingCurve, p);
  const warpIntensity =
    baseBell <= 0
      ? 0
      : THREE.MathUtils.clamp(Math.pow(baseBell, 1.12 - 0.32 * curveVel), 0, 1);
  const velocityNorm = prefersReducedMotion
    ? 0
    : THREE.MathUtils.clamp(Math.max(warpIntensity, curveVel * baseBell * 1.15), 0, 1);

  // Dynamic optical warp FOV swell modulated by custom easing velocity (disabled under prefers-reduced-motion)
  const fovDeg = prefersReducedMotion
    ? BASE_CAMERA_FOV_DEG
    : BASE_CAMERA_FOV_DEG + (PEAK_WARP_FOV_DEG - BASE_CAMERA_FOV_DEG) * Math.pow(warpIntensity, 0.85);

  // Origin system smoothly recedes into a distant star before swap; destination emerges cleanly after swap
  let systemScale = 1;
  if (!shouldSwap) {
    const recede = smootherstep(0.52, 1.0, halfT);
    systemScale = THREE.MathUtils.lerp(1.0, 0.08, recede);
  } else {
    const emerge = smootherstep(0.0, 0.42, halfT);
    systemScale = THREE.MathUtils.lerp(0.08, 1.0, emerge);
  }

  // Subtle luminous starlight atmospheric crossfade peaking right around midpoint (never harsh black)
  const veilRise = smootherstep(swapP - 0.14, swapP, p);
  const veilFall = 1 - smootherstep(swapP, swapP + 0.16, p);
  const maxVeil = prefersReducedMotion ? 0.48 : 0.34;
  const veilOpacity = THREE.MathUtils.clamp(veilRise * veilFall * maxVeil, 0, maxVeil);
  const veilTintMix = smootherstep(swapP - 0.12, swapP + 0.12, p);

  return {
    phase,
    shouldSwap,
    halfT,
    fovDeg,
    warpIntensity: prefersReducedMotion ? 0 : warpIntensity,
    velocityNorm,
    systemScale,
    veilOpacity,
    veilTintMix,
  };
}

/**
 * Evaluates the smooth quadratic Bezier camera position and target for the current interstellar phase
 * using the active custom easing curve. Writes directly into outPos / outTarget with zero allocations.
 */
export function evaluateInterstellarCameraPose(
  state: InterstellarTransitionState,
  sample: InterstellarPhaseSample,
  liveGoalTarget: THREE.Vector3,
  liveGoalPos: THREE.Vector3,
  outTarget: THREE.Vector3,
  outPos: THREE.Vector3
): void {
  const curveId = state.easingCurve ?? DEFAULT_CAMERA_EASING;

  if (sample.phase === 'departing') {
    // Custom departure acceleration curve toward warp speed
    const uPos = evaluateInterstellarEasingHalf(curveId, 'departing', sample.halfT);
    const inv = 1 - uPos;
    // Quadratic Bezier: startPos -> departPullPos -> departExitPos
    outPos
      .copy(state.startPos)
      .multiplyScalar(inv * inv)
      .addScaledVector(state.departPullPos, 2 * inv * uPos)
      .addScaledVector(state.departExitPos, uPos * uPos);

    // Gaze swings smoothly from origin target onto forward interstellar heading
    const uLook = smootherstep(0.0, 0.88, sample.halfT);
    outTarget.lerpVectors(state.startTarget, state.departExitTarget, uLook);
    return;
  }

  // Phase 3 (Approaching): Custom ease-out deceleration curving from interstellar entry into the live destination pose
  const u = sample.halfT;
  const easedPos = evaluateInterstellarEasingHalf(curveId, 'approaching', u);

  // Dynamic curved mid-control point blending fixed arrivalMidPos with live goal elevation
  _p0.copy(state.arrivalEntryPos);
  _p1.copy(state.arrivalMidPos).lerp(liveGoalPos, 0.28);
  _p1.y = Math.max(_p1.y, liveGoalPos.y + Math.min(26, liveGoalPos.distanceTo(liveGoalTarget) * 0.45));
  _p2.copy(liveGoalPos);

  const invE = 1 - easedPos;
  outPos
    .copy(_p0)
    .multiplyScalar(invE * invE)
    .addScaledVector(_p1, 2 * invE * easedPos)
    .addScaledVector(_p2, easedPos * easedPos);

  // Target glides cleanly from the newly emerging destination host star (0,0,0) onto the live planet/overview target
  const uTarget = smootherstep(0.08, 0.88, u);
  outTarget.lerpVectors(state.arrivalEntryTarget, liveGoalTarget, uTarget);
}

/**
 * Procedural 3D interstellar star-streak field rendered in world space around the camera
 * during cross-system Fast Travel. Works cleanly on both GPU and software WebGL with zero GC.
 */
export function buildInterstellarWarpField(streakCount = 220): BuiltInterstellarWarpField {
  const root = new THREE.Group();
  root.name = 'interstellar-warp-field';
  root.visible = false;

  const positions = new Float32Array(streakCount * 2 * 3);
  const colors = new Float32Array(streakCount * 2 * 3);

  // Deterministic pseudo-random radial tunnel distribution (leaves central 14° sightline clear)
  const radii = new Float32Array(streakCount);
  const angles = new Float32Array(streakCount);
  const zOffsets = new Float32Array(streakCount);
  const speeds = new Float32Array(streakCount);
  const colorMixes = new Float32Array(streakCount);

  let seed = 42193;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < streakCount; i++) {
    angles[i] = rand() * Math.PI * 2;
    radii[i] = 7.5 + Math.pow(rand(), 0.72) * 58;
    zOffsets[i] = (rand() - 0.15) * 160; // spans [-24 .. +136] ahead of camera
    speeds[i] = 0.75 + rand() * 0.85;
    colorMixes[i] = rand();
  }

  const geometry = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  const colAttr = new THREE.BufferAttribute(colors, 3);
  colAttr.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', posAttr);
  geometry.setAttribute('color', colAttr);

  const material = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
  });

  const lines = new THREE.LineSegments(geometry, material);
  lines.frustumCulled = false;
  lines.renderOrder = 35;
  root.add(lines);

  const TUNNEL_SPAN = 160;
  const TUNNEL_BACK = -24;

  const update: BuiltInterstellarWarpField['update'] = ({
    cameraPos,
    forwardDir,
    warpIntensity,
    dt,
    fromColorHex,
    toColorHex,
    tintMix,
  }) => {
    if (warpIntensity < 0.01) {
      root.visible = false;
      material.opacity = 0;
      return;
    }

    root.visible = true;
    material.opacity = THREE.MathUtils.clamp(warpIntensity * 0.88, 0, 0.88);

    _warpFwd.copy(forwardDir).normalize();
    const refUp = Math.abs(_warpFwd.dot(_worldUp)) > 0.92 ? _altUp : _worldUp;
    _warpRight.crossVectors(_warpFwd, refUp).normalize();
    _warpUp.crossVectors(_warpRight, _warpFwd).normalize();

    _colorA.set(fromColorHex);
    _colorB.set(toColorHex);
    _colorMix.copy(_colorA).lerp(_colorB, tintMix);

    const advanceBase = (85 + warpIntensity * 260) * dt;
    const streakLenBase = 2.4 + warpIntensity * 26;

    for (let i = 0; i < streakCount; i++) {
      let z = zOffsets[i] - advanceBase * speeds[i];
      if (z < TUNNEL_BACK) {
        z += TUNNEL_SPAN;
      }
      zOffsets[i] = z;

      const r = radii[i];
      const ang = angles[i];
      const rx = Math.cos(ang) * r;
      const ry = Math.sin(ang) * r;

      const ox = cameraPos.x + _warpRight.x * rx + _warpUp.x * ry;
      const oy = cameraPos.y + _warpRight.y * rx + _warpUp.y * ry;
      const oz = cameraPos.z + _warpRight.z * rx + _warpUp.z * ry;

      const tailZ = z + streakLenBase * speeds[i];
      const idx = i * 6;

      // Head vertex (closer to camera, brighter)
      positions[idx] = ox + _warpFwd.x * z;
      positions[idx + 1] = oy + _warpFwd.y * z;
      positions[idx + 2] = oz + _warpFwd.z * z;

      // Tail vertex (further ahead, softer tint)
      positions[idx + 3] = ox + _warpFwd.x * tailZ;
      positions[idx + 4] = oy + _warpFwd.y * tailZ;
      positions[idx + 5] = oz + _warpFwd.z * tailZ;

      const starTone = colorMixes[i];
      const headR = THREE.MathUtils.lerp(0.82, _colorMix.r * 0.65 + 0.35, starTone);
      const headG = THREE.MathUtils.lerp(0.92, _colorMix.g * 0.65 + 0.35, starTone);
      const headB = THREE.MathUtils.lerp(1.0, _colorMix.b * 0.65 + 0.35, starTone);

      colors[idx] = headR;
      colors[idx + 1] = headG;
      colors[idx + 2] = headB;

      colors[idx + 3] = headR * 0.16;
      colors[idx + 4] = headG * 0.22;
      colors[idx + 5] = headB * 0.35;
    }

    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
  };

  const hide = () => {
    root.visible = false;
    material.opacity = 0;
  };

  const dispose = () => {
    geometry.dispose();
    material.dispose();
  };

  return { root, lines, update, hide, dispose };
}
