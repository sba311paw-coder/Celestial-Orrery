import * as THREE from 'three';
import { CelestialBodyData, MoonSpec } from '../data/systems';

export interface BuiltPlanetRotationOverlay {
  sunLockedGroup: THREE.Group;
  spinFrameGroup: THREE.Group;
  update: (
    planetWorldX: number,
    planetWorldY: number,
    planetWorldZ: number,
    spinAngleRad: number,
    visible: boolean
  ) => void;
}

export interface BuiltMoonRotationOverlay {
  terminatorGroup: THREE.Group;
  meridianTick: THREE.Line;
  update: (
    moonWorldX: number,
    moonWorldY: number,
    moonWorldZ: number,
    parentWorldQuatInv: THREE.Quaternion,
    visible: boolean
  ) => void;
}

const _dirToStar = new THREE.Vector3();
const _zAxis = new THREE.Vector3(0, 0, 1);
const _worldQuat = new THREE.Quaternion();

/**
 * Computes exact sidereal rotation angle (radians) at simulation epoch `simDays`
 * from the body's sidereal rotation period in hours.
 * Positive periods spin prograde (CCW from North Pole); negative periods spin retrograde.
 */
export function computeSiderealRotationRad(
  simDays: number,
  rotationPeriodHours: number
): number {
  if (!Number.isFinite(rotationPeriodHours) || Math.abs(rotationPeriodHours) < 1e-4) {
    return 0;
  }
  const cycles = (simDays * 24) / rotationPeriodHours;
  const frac = cycles - Math.floor(cycles);
  return frac * Math.PI * 2;
}

/**
 * Returns the moon's sidereal rotation period in hours (defaulting to 1:1 synchronous
 * tidal lock with its orbital period when no override is supplied).
 */
export function getMoonSiderealRotationHours(moon: MoonSpec): number {
  if (
    typeof moon.rotationPeriodHours === 'number' &&
    Number.isFinite(moon.rotationPeriodHours) &&
    Math.abs(moon.rotationPeriodHours) > 1e-4
  ) {
    return moon.rotationPeriodHours;
  }
  return moon.orbitalPeriodDays * 24;
}

/**
 * Computes local Y rotation of a moon mesh inside its orbital pivot (`mPivot`)
 * so that its world-space spin matches its sidereal rotation period.
 * For 1:1 tidally locked moons (`siderealHours === orbitalPeriodDays * 24`),
 * local rotation remains 0 so the same near-side hemisphere faces the parent planet.
 */
export function computeMoonLocalRotationRad(
  simDays: number,
  moon: MoonSpec
): number {
  const siderealHours = getMoonSiderealRotationHours(moon);
  const orbDays = moon.orbitalPeriodDays;
  if (!Number.isFinite(orbDays) || Math.abs(orbDays) < 1e-5) {
    return computeSiderealRotationRad(simDays, siderealHours);
  }
  const siderealCycles = (simDays * 24) / siderealHours;
  const orbitalCycles = simDays / orbDays;
  const deltaCycles = siderealCycles - orbitalCycles;
  const frac = deltaCycles - Math.floor(deltaCycles);
  return frac * Math.PI * 2;
}

export const CALM_PLANET_SPIN_PERIOD_SEC = 20;
export const CALM_PLANET_SPIN_MAX_RAD_PER_SEC = (Math.PI * 2) / CALM_PLANET_SPIN_PERIOD_SEC;
export const CALM_SPIN_CLOSE_NEAR_MULT = 10;
export const CALM_SPIN_CLOSE_FAR_MULT = 18;
export const CALM_SPIN_MIN_NEAR_DIST = 6.0;
export const CALM_SPIN_MIN_FAR_DIST = 11.0;

export interface CalmPlanetSpinState {
  initialized: boolean;
  lastEffectiveSimDays: number;
  displayedSurfaceRad: number;
  displayedCloudRad: number;
}

export function createCalmPlanetSpinState(): CalmPlanetSpinState {
  return {
    initialized: false,
    lastEffectiveSimDays: 0,
    displayedSurfaceRad: 0,
    displayedCloudRad: 0,
  };
}

function wrapAngleZeroToTwoPi(rad: number): number {
  const twoPi = Math.PI * 2;
  const mod = rad % twoPi;
  return mod < 0 ? mod + twoPi : mod;
}

function shortestSignedAngleDiffRad(targetRad: number, currentRad: number): number {
  const twoPi = Math.PI * 2;
  let diff = (targetRad - currentRad) % twoPi;
  if (diff > Math.PI) diff -= twoPi;
  if (diff < -Math.PI) diff += twoPi;
  return diff;
}

/**
 * Smoothly blends between 1.0 (close up to planet) and 0.0 (far away) using planet
 * visual radius so the close-up spin cap activates/deactivates with zero sudden jump.
 */
export function computeCloseUpSpinBlend(
  cameraDistanceScene: number,
  planetVisualRadiusScene: number
): number {
  if (!Number.isFinite(cameraDistanceScene) || cameraDistanceScene < 0) return 0;
  const safeR = Math.max(0.25, Number.isFinite(planetVisualRadiusScene) ? planetVisualRadiusScene : 1);
  const nearDist = Math.max(CALM_SPIN_MIN_NEAR_DIST, safeR * CALM_SPIN_CLOSE_NEAR_MULT);
  const farDist = Math.max(CALM_SPIN_MIN_FAR_DIST, safeR * CALM_SPIN_CLOSE_FAR_MULT);
  if (cameraDistanceScene >= farDist) return 0;
  if (cameraDistanceScene <= nearDist) return 1;
  const t = (farDist - cameraDistanceScene) / (farDist - nearDist);
  return t * t * (3 - 2 * t);
}

function stepSingleCalmSpinAngle(params: {
  prevRad: number;
  deltaSimDays: number;
  effectiveSimDays: number;
  rotationPeriodHours: number;
  dt: number;
  isPlaying: boolean;
  closeBlend: number;
  maxCalmRadPerSec: number;
}): number {
  const {
    prevRad,
    deltaSimDays,
    effectiveSimDays,
    rotationPeriodHours,
    dt,
    isPlaying,
    closeBlend,
    maxCalmRadPerSec,
  } = params;
  const trueAngle = computeSiderealRotationRad(effectiveSimDays, rotationPeriodHours);
  if (
    !isPlaying ||
    !Number.isFinite(dt) ||
    dt <= 0 ||
    !Number.isFinite(rotationPeriodHours) ||
    Math.abs(rotationPeriodHours) < 1e-4
  ) {
    return trueAngle;
  }

  const twoPi = Math.PI * 2;
  const trueStepRad = ((deltaSimDays * 24) / rotationPeriodHours) * twoPi;
  const calmMaxStep = maxCalmRadPerSec * dt;
  const absTrueStep = Math.abs(trueStepRad);
  const effectiveMaxStep =
    closeBlend >= 1
      ? calmMaxStep
      : closeBlend <= 0
        ? absTrueStep
        : absTrueStep + (calmMaxStep - absTrueStep) * closeBlend;
  const stepMag = Math.min(absTrueStep, effectiveMaxStep);
  const clampedStep = Math.sign(trueStepRad) * stepMag;
  let next = wrapAngleZeroToTwoPi(prevRad + clampedStep);

  const phaseError = shortestSignedAngleDiffRad(trueAngle, next);
  if (closeBlend <= 0) {
    if (Math.abs(phaseError) <= 1e-3) {
      return trueAngle;
    }
    const catchUpAlpha = Math.min(1, 1 - Math.exp(-8 * dt));
    return wrapAngleZeroToTwoPi(next + phaseError * catchUpAlpha);
  }

  if (closeBlend < 1) {
    const zoomOutPull = (1 - closeBlend) * Math.min(1, 1 - Math.exp(-6 * dt));
    next = wrapAngleZeroToTwoPi(next + phaseError * zoomOutPull);
  }

  const spareBudget = Math.max(0, calmMaxStep - Math.abs(clampedStep));
  if (spareBudget > 0) {
    const remainingErr = shortestSignedAngleDiffRad(trueAngle, next);
    if (Math.abs(remainingErr) <= spareBudget) {
      next = trueAngle;
    } else {
      next = wrapAngleZeroToTwoPi(next + Math.sign(remainingErr) * spareBudget);
    }
  }

  return next;
}

export interface StepCalmPlanetSpinParams {
  effectiveSimDays: number;
  rotationPeriodHours: number;
  dt: number;
  isPlaying: boolean;
  cameraDistanceScene: number;
  planetVisualRadiusScene: number;
}

export interface StepCalmPlanetSpinResult {
  surfaceRad: number;
  cloudRad: number;
  closeBlend: number;
  isCapped: boolean;
}

/**
 * Advances a planet's visible surface (and night-lights) and cloud rotation angles.
 * Close up, spin never exceeds ~1 turn every 20 s regardless of time speed, while paused
 * or slow speeds show exact sidereal angles and far-away planets remain unaffected.
 */
export function stepCalmPlanetSpin(
  state: CalmPlanetSpinState,
  params: StepCalmPlanetSpinParams
): StepCalmPlanetSpinResult {
  const {
    effectiveSimDays,
    rotationPeriodHours,
    dt,
    isPlaying,
    cameraDistanceScene,
    planetVisualRadiusScene,
  } = params;
  const closeBlend = computeCloseUpSpinBlend(cameraDistanceScene, planetVisualRadiusScene);
  const cloudPeriodHours = rotationPeriodHours / 1.04;
  const trueSurfaceRad = computeSiderealRotationRad(effectiveSimDays, rotationPeriodHours);
  const trueCloudRad = computeSiderealRotationRad(effectiveSimDays, cloudPeriodHours);

  if (
    !state.initialized ||
    !isPlaying ||
    !Number.isFinite(dt) ||
    dt <= 0 ||
    !Number.isFinite(rotationPeriodHours) ||
    Math.abs(rotationPeriodHours) < 1e-4
  ) {
    state.initialized = true;
    state.lastEffectiveSimDays = effectiveSimDays;
    state.displayedSurfaceRad = trueSurfaceRad;
    state.displayedCloudRad = trueCloudRad;
    return {
      surfaceRad: trueSurfaceRad,
      cloudRad: trueCloudRad,
      closeBlend,
      isCapped: false,
    };
  }

  const deltaSimDays = effectiveSimDays - state.lastEffectiveSimDays;
  const surfaceRad = stepSingleCalmSpinAngle({
    prevRad: state.displayedSurfaceRad,
    deltaSimDays,
    effectiveSimDays,
    rotationPeriodHours,
    dt,
    isPlaying,
    closeBlend,
    maxCalmRadPerSec: CALM_PLANET_SPIN_MAX_RAD_PER_SEC,
  });
  const cloudRad = stepSingleCalmSpinAngle({
    prevRad: state.displayedCloudRad,
    deltaSimDays,
    effectiveSimDays,
    rotationPeriodHours: cloudPeriodHours,
    dt,
    isPlaying,
    closeBlend,
    maxCalmRadPerSec: CALM_PLANET_SPIN_MAX_RAD_PER_SEC * 1.04,
  });

  const trueSurfaceStep = Math.abs(
    ((deltaSimDays * 24) / rotationPeriodHours) * Math.PI * 2
  );
  const isCapped = closeBlend > 0 && trueSurfaceStep > CALM_PLANET_SPIN_MAX_RAD_PER_SEC * dt;

  state.lastEffectiveSimDays = effectiveSimDays;
  state.displayedSurfaceRad = surfaceRad;
  state.displayedCloudRad = cloudRad;

  return {
    surfaceRad,
    cloudRad,
    closeBlend,
    isCapped,
  };
}

/**
 * Builds the 3D Day/Night Terminator & Sidereal Spin Frame overlay for a planet:
 * - `sunLockedGroup`: attaches to `planet.root` (orients +Z toward host star for exact day/night terminator, nightside hemisphere veil & subsolar noon beacon).
 * - `spinFrameGroup`: attaches to `planet.tiltGroup` (tilts with `axialTiltDeg` and rotates with `surfaceMesh.rotation.y`, showing spin axis, prograde/retrograde polar curl, 24h equator ticks & 0° prime meridian).
 */
export function buildPlanetRotationOverlay(
  body: CelestialBodyData
): BuiltPlanetRotationOverlay {
  const R = body.visualRadius;
  const isRetrograde = body.rotationPeriodHours < 0;

  // --- 1. Sun-Locked Day/Night Terminator Group ---
  const sunLockedGroup = new THREE.Group();
  sunLockedGroup.name = `rotation-terminator-${body.id}`;
  sunLockedGroup.visible = false;

  // Glowing terminator ring in XY plane (z = 0, perpendicular to +Z sunlight vector)
  const termRingGeo = new THREE.TorusGeometry(
    R * 1.072,
    Math.max(0.014, R * 0.013),
    8,
    72
  );
  const termRingMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const termRing = new THREE.Mesh(termRingGeo, termRingMat);
  sunLockedGroup.add(termRing);

  // Subtle inner amber twilight fringe ring just inside terminator
  const twilightGeo = new THREE.RingGeometry(R * 1.052, R * 1.07, 64);
  const twilightMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const twilightRing = new THREE.Mesh(twilightGeo, twilightMat);
  sunLockedGroup.add(twilightRing);

  // Nightside hemisphere shading dome (-Z hemisphere away from star)
  // SphereGeometry theta [0..PI/2] sits in +Y; rotating X by -PI/2 maps +Y -> -Z (anti-solar).
  const nightCapGeo = new THREE.SphereGeometry(
    R * 1.046,
    32,
    18,
    0,
    Math.PI * 2,
    0,
    Math.PI * 0.5
  );
  nightCapGeo.rotateX(-Math.PI / 2);
  const nightCapMat = new THREE.MeshBasicMaterial({
    color: 0x04081a,
    transparent: true,
    opacity: 0.44,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const nightCap = new THREE.Mesh(nightCapGeo, nightCapMat);
  sunLockedGroup.add(nightCap);

  // Subsolar Noon beacon (+Z facing star)
  const noonMarker = new THREE.Mesh(
    new THREE.OctahedronGeometry(Math.max(0.04, R * 0.055), 0),
    new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.95,
    })
  );
  noonMarker.position.set(0, 0, R * 1.13);
  sunLockedGroup.add(noonMarker);

  const noonRayGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0, R * 1.05),
    new THREE.Vector3(0, 0, R * 1.24),
  ]);
  const noonRay = new THREE.Line(
    noonRayGeo,
    new THREE.LineBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
    })
  );
  sunLockedGroup.add(noonRay);

  // --- 2. Tilted Body-Fixed Spin Frame Group ---
  const spinFrameGroup = new THREE.Group();
  spinFrameGroup.name = `rotation-spinframe-${body.id}`;
  spinFrameGroup.visible = false;

  const spinColor = isRetrograde ? 0xfb923c : 0x22d3ee;

  // Polar rotation axis line
  const axisGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, -R * 1.42, 0),
    new THREE.Vector3(0, R * 1.42, 0),
  ]);
  const axisLine = new THREE.Line(
    axisGeo,
    new THREE.LineBasicMaterial({
      color: 0xe2e8f0,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    })
  );
  spinFrameGroup.add(axisLine);

  // North pole marker bead
  const northDot = new THREE.Mesh(
    new THREE.SphereGeometry(Math.max(0.035, R * 0.045), 10, 10),
    new THREE.MeshBasicMaterial({ color: spinColor })
  );
  northDot.position.set(0, R * 1.42, 0);
  spinFrameGroup.add(northDot);

  // Polar prograde (CCW) / retrograde (CW) directional spin curl arc at North Pole
  const curlRadius = R * 0.34;
  const curlY = R * 1.28;
  const curlPts: THREE.Vector3[] = [];
  const curlSegs = 28;
  const dirSign = isRetrograde ? -1 : 1;
  const arcSpan = Math.PI * 1.45;
  for (let i = 0; i <= curlSegs; i++) {
    const a = (i / curlSegs) * arcSpan * dirSign;
    curlPts.push(new THREE.Vector3(Math.cos(a) * curlRadius, curlY, Math.sin(-a) * curlRadius));
  }
  const curlLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(curlPts),
    new THREE.LineBasicMaterial({
      color: spinColor,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    })
  );
  spinFrameGroup.add(curlLine);

  // Arrowhead cone at tip of polar spin curl pointing along motion direction
  const endAngle = arcSpan * dirSign;
  const tipX = Math.cos(endAngle) * curlRadius;
  const tipZ = Math.sin(-endAngle) * curlRadius;
  const tangentX = -Math.sin(endAngle) * dirSign;
  const tangentZ = -Math.cos(endAngle) * dirSign;
  const arrowCone = new THREE.Mesh(
    new THREE.ConeGeometry(Math.max(0.03, R * 0.045), Math.max(0.07, R * 0.11), 8),
    new THREE.MeshBasicMaterial({ color: spinColor })
  );
  arrowCone.position.set(tipX, curlY, tipZ);
  _dirToStar.set(tangentX, 0, tangentZ).normalize();
  arrowCone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), _dirToStar);
  spinFrameGroup.add(arrowCone);

  // Equatorial ring + 24 hourly (15-deg) longitude ticks
  const eqPts: THREE.Vector3[] = [];
  const eqSegs = 64;
  const eqR = R * 1.095;
  for (let i = 0; i < eqSegs; i++) {
    const a = (i / eqSegs) * Math.PI * 2;
    eqPts.push(new THREE.Vector3(Math.cos(a) * eqR, 0, Math.sin(a) * eqR));
  }
  const eqLoop = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(eqPts),
    new THREE.LineBasicMaterial({
      color: spinColor,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
    })
  );
  spinFrameGroup.add(eqLoop);

  // 24 hourly tick segments around equator
  const tickVerts = new Float32Array(24 * 2 * 3);
  for (let h = 0; h < 24; h++) {
    const a = (h / 24) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const isMajor = h % 6 === 0;
    const r0 = eqR;
    const r1 = eqR * (isMajor ? 1.075 : 1.035);
    const idx = h * 6;
    tickVerts[idx] = ca * r0;
    tickVerts[idx + 1] = 0;
    tickVerts[idx + 2] = sa * r0;
    tickVerts[idx + 3] = ca * r1;
    tickVerts[idx + 4] = 0;
    tickVerts[idx + 5] = sa * r1;
  }
  const eqTicksGeo = new THREE.BufferGeometry();
  eqTicksGeo.setAttribute('position', new THREE.BufferAttribute(tickVerts, 3));
  const eqTicks = new THREE.LineSegments(
    eqTicksGeo,
    new THREE.LineBasicMaterial({
      color: spinColor,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    })
  );
  spinFrameGroup.add(eqTicks);

  // 0° Prime Meridian arc (runs along +X meridian from South Pole -> Equator -> North Pole)
  const pmPts: THREE.Vector3[] = [];
  const pmSegs = 32;
  const pmR = R * 1.062;
  for (let i = 0; i <= pmSegs; i++) {
    const lat = -Math.PI * 0.5 + (i / pmSegs) * Math.PI;
    pmPts.push(new THREE.Vector3(Math.cos(lat) * pmR, Math.sin(lat) * pmR, 0));
  }
  const primeMeridian = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(pmPts),
    new THREE.LineBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    })
  );
  spinFrameGroup.add(primeMeridian);

  const update = (
    planetWorldX: number,
    planetWorldY: number,
    planetWorldZ: number,
    spinAngleRad: number,
    visible: boolean
  ) => {
    sunLockedGroup.visible = visible;
    spinFrameGroup.visible = visible;
    if (!visible) return;

    // Orient sunLockedGroup so +Z points directly toward the host star at origin (0,0,0)
    const len = Math.hypot(planetWorldX, planetWorldY, planetWorldZ);
    if (len > 0.001) {
      _dirToStar.set(-planetWorldX / len, -planetWorldY / len, -planetWorldZ / len);
      sunLockedGroup.quaternion.setFromUnitVectors(_zAxis, _dirToStar);
    }
    spinFrameGroup.rotation.y = spinAngleRad;
  };

  return {
    sunLockedGroup,
    spinFrameGroup,
    update,
  };
}

/**
 * Builds a lightweight Day/Night Terminator ring + Near-Side/Prime Meridian indicator
 * for moons so tidal locking and lunar day/night cycles are clear in 3D.
 */
export function buildMoonRotationOverlay(moon: MoonSpec): BuiltMoonRotationOverlay {
  const mR = moon.radiusScene;
  const terminatorGroup = new THREE.Group();
  terminatorGroup.name = `moon-terminator-${moon.id}`;
  terminatorGroup.visible = false;

  const ringGeo = new THREE.RingGeometry(mR * 1.16, mR * 1.28, 32);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.82,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  terminatorGroup.add(new THREE.Mesh(ringGeo, ringMat));

  const nightCapGeo = new THREE.SphereGeometry(
    mR * 1.07,
    20,
    12,
    0,
    Math.PI * 2,
    0,
    Math.PI * 0.5
  );
  nightCapGeo.rotateX(-Math.PI / 2);
  const nightCapMat = new THREE.MeshBasicMaterial({
    color: 0x04081a,
    transparent: true,
    opacity: 0.44,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  terminatorGroup.add(new THREE.Mesh(nightCapGeo, nightCapMat));

  // Sub-planetary / Prime-Meridian marker on moon surface showing tidal lock facing parent planet (-X in mPivot)
  const pmPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 16; i++) {
    const lat = -Math.PI * 0.5 + (i / 16) * Math.PI;
    pmPts.push(new THREE.Vector3(-Math.cos(lat) * mR * 1.11, Math.sin(lat) * mR * 1.11, 0));
  }
  const meridianTick = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(pmPts),
    new THREE.LineBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    })
  );
  meridianTick.visible = false;

  const update = (
    moonWorldX: number,
    moonWorldY: number,
    moonWorldZ: number,
    parentWorldQuatInv: THREE.Quaternion,
    visible: boolean
  ) => {
    terminatorGroup.visible = visible;
    meridianTick.visible = visible;
    if (!visible) return;

    const len = Math.hypot(moonWorldX, moonWorldY, moonWorldZ);
    if (len > 0.001) {
      _dirToStar.set(-moonWorldX / len, -moonWorldY / len, -moonWorldZ / len);
      _worldQuat.setFromUnitVectors(_zAxis, _dirToStar);
      // Transform world orientation into mMesh/mPivot local space
      terminatorGroup.quaternion.copy(parentWorldQuatInv).multiply(_worldQuat);
    }
  };

  return {
    terminatorGroup,
    meridianTick,
    update,
  };
}
