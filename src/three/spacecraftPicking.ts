import * as THREE from 'three';
import {
  NASA_LAGRANGE_SPACECRAFT_IDS,
  NASA_SPACECRAFT_ASSETS,
  type NasaSpacecraftAsset,
  type NasaSpacecraftId,
} from '../data/nasa3dResources';

export const TARGET_SPACECRAFT_LAP_SECONDS = 60;

/**
 * If a spacecraft completes an orbit faster than once every 10 seconds at the
 * active simulation speed, the camera stops following the craft and gently
 * follows its parent planet instead so the scene never spins or blurs.
 */
export const MIN_FOLLOWABLE_LAP_SECONDS = 10;

/**
 * Calm visual orbit lap time (seconds) for fast low-orbit craft in the far view
 * (or when following the parent planet at normal speed) so they glide cleanly
 * instead of flickering around their orbit ring dozens of times per second.
 */
export const CALM_FAST_CRAFT_LAP_SECONDS = 24;

/** Calm visual orbit lap time (seconds) for Earth orbiters when Earth is focused or the camera is close. */
export const EARTH_ORBITER_CALM_LAP_SECONDS = 60;

/** Distance from Earth (in Earth radii) within which Earth orbiters stay at a calm >= 60 s lap even without focus. */
export const EARTH_CLOSE_CAMERA_RADIUS_MULTIPLIER = 40;

/** Touch hit radius (CSS px) for fast Earth orbiters (e.g. Hubble, TESS) so they are easy to tap on phones. */
export const FAST_EARTH_ORBITER_TOUCH_HIT_RADIUS_PX = 56;

/** Touch-hold freeze capture radius (CSS px) around a moving fast spacecraft. */
export const FAST_CRAFT_TOUCH_HOLD_FREEZE_RADIUS_PX = 60;

/** Returns true for planet-orbiting Earth spacecraft whose orbital motion can be fast on screen (Hubble, TESS). */
export function isFastEarthOrbiter(craftId: NasaSpacecraftId): boolean {
  const asset = NASA_SPACECRAFT_ASSETS[craftId];
  return Boolean(
    asset &&
      asset.hostType === 'planet' &&
      asset.hostId === 'earth' &&
      typeof asset.orbitalPeriodDays === 'number' &&
      asset.orbitalPeriodDays <= 14
  );
}

/** Returns the touch/desktop hit radius in CSS pixels for a given spacecraft. */
export function getSpacecraftTouchHitRadiusPx(
  craftId: NasaSpacecraftId,
  isTouch: boolean
): number {
  if (!isTouch) return 28;
  return isFastEarthOrbiter(craftId) ? FAST_EARTH_ORBITER_TOUCH_HIT_RADIUS_PX : 44;
}

export interface EarthOrbiterDisplayLapParams {
  simSpeedDaysPerSec: number;
  orbitalPeriodDays: number | undefined;
  earthFocused: boolean;
  cameraDistanceEarthRadii: number;
  reducedMotion?: boolean;
  minLapSec?: number;
  closeCameraRadiiThreshold?: number;
}

/**
 * Pure display lap-time helper for Earth orbiters.
 * - Returns `Infinity` when paused or Reduce Motion is enabled (craft stays still).
 * - Whenever Earth is focused OR the camera is within `40` Earth radii of Earth,
 *   clamps any real lap faster than `60 s` to at least `60 s`.
 * - Otherwise returns the real orbital lap time in seconds.
 */
export function earthOrbiterDisplayLapSec(
  params: EarthOrbiterDisplayLapParams
): number {
  const {
    simSpeedDaysPerSec,
    orbitalPeriodDays,
    earthFocused,
    cameraDistanceEarthRadii,
    reducedMotion = false,
    minLapSec = EARTH_ORBITER_CALM_LAP_SECONDS,
    closeCameraRadiiThreshold = EARTH_CLOSE_CAMERA_RADIUS_MULTIPLIER,
  } = params;

  if (reducedMotion || !orbitalPeriodDays || orbitalPeriodDays <= 0) return Infinity;
  const absSpeed = Math.abs(simSpeedDaysPerSec);
  if (!Number.isFinite(absSpeed) || absSpeed <= 1e-6) return Infinity;

  const realLapSec = orbitalPeriodDays / absSpeed;
  const isNearEarth =
    earthFocused ||
    (Number.isFinite(cameraDistanceEarthRadii) &&
      cameraDistanceEarthRadii <= closeCameraRadiiThreshold);
  if (isNearEarth && realLapSec < minLapSec) {
    return minLapSec;
  }
  return realLapSec;
}

/** Formats the short plain-language line shown on a spacecraft card when its display lap is slowed. */
export function formatShownSlowedNote(orbitalPeriodDays: number | undefined): string {
  if (!orbitalPeriodDays || !Number.isFinite(orbitalPeriodDays) || orbitalPeriodDays <= 0) {
    return 'Shown slowed for easier viewing';
  }
  if (orbitalPeriodDays < 1) {
    const mins = Math.max(1, Math.round(orbitalPeriodDays * 1440));
    return `Shown slowed: real orbit about ${mins} minutes`;
  }
  const rounded = Number.isInteger(orbitalPeriodDays)
    ? String(orbitalPeriodDays)
    : Number(orbitalPeriodDays.toFixed(1)).toString();
  return `Shown slowed: real orbit about ${rounded} days`;
}

/** Smooth ease duration (seconds) when transitioning into or returning to the spacecraft chase camera. */
export const CHASE_CAMERA_EASE_DURATION_SEC = 1.5;

/** Short pause (seconds) after the user stops dragging/zooming before easing back to the chase view. */
export const CHASE_CAMERA_USER_RETURN_DELAY_SEC = 2.0;

/** Minimum host-radius multiplier cleared by the camera-to-craft line (above Earth's 1.036 R atmosphere rim). */
export const CHASE_ATMOSPHERE_CLEARANCE_FACTOR = 1.08;

const _chaseRadial = new THREE.Vector3();
const _chaseTangent = new THREE.Vector3();
const _chaseOffset = new THREE.Vector3();
const _chaseSegDir = new THREE.Vector3();
const _chaseToCenter = new THREE.Vector3();
const _chaseClosest = new THREE.Vector3();
const _chaseFallbackAxis = new THREE.Vector3();

/**
 * Returns true if the line segment from `a` to `b` passes within `radius` of `center`.
 */
export function segmentIntersectsSphere(
  a: THREE.Vector3,
  b: THREE.Vector3,
  center: THREE.Vector3,
  radius: number
): boolean {
  _chaseSegDir.subVectors(b, a);
  const lenSq = _chaseSegDir.lengthSq();
  if (lenSq < 1e-10) {
    return a.distanceToSquared(center) < radius * radius;
  }
  _chaseToCenter.subVectors(center, a);
  const t = THREE.MathUtils.clamp(_chaseToCenter.dot(_chaseSegDir) / lenSq, 0, 1);
  _chaseClosest.copy(a).addScaledVector(_chaseSegDir, t);
  return _chaseClosest.distanceToSquared(center) < radius * radius;
}

/**
 * Ensures the segment between `craftPos` and `camPos` never passes through the sphere
 * centered at `hostPos` with radius `clearRadius` (planet + atmosphere shell).
 * Preserves camera distance from the craft when lifting the camera outward along the
 * radial plane away from the planet.
 */
export function clampCameraOutsidePlanetAtmosphere(
  hostPos: THREE.Vector3,
  craftPos: THREE.Vector3,
  camPos: THREE.Vector3,
  clearRadius: number,
  outPos: THREE.Vector3
): THREE.Vector3 {
  outPos.copy(camPos);
  _chaseRadial.subVectors(craftPos, hostPos);
  const craftDist = _chaseRadial.length();
  if (craftDist < 1e-5) return outPos;
  _chaseRadial.multiplyScalar(1 / craftDist);

  // Measure desired offset relative to craft
  _chaseOffset.subVectors(outPos, craftPos);
  const camDistFromCraft = _chaseOffset.length();
  if (camDistFromCraft < 1e-5) return outPos;

  const minCamRadius = Math.max(clearRadius + 0.12, craftDist * 1.005);
  const outDistFromHost = outPos.distanceTo(hostPos);
  const crossesSphere = segmentIntersectsSphere(outPos, craftPos, hostPos, clearRadius);

  if (!crossesSphere && outDistFromHost >= clearRadius + 0.08) {
    return outPos;
  }

  // Lift camera outward along rHat just enough so the segment stays strictly outside clearRadius
  // For a craft outside clearRadius, requiring dot(offset, rHat) >= 0 guarantees closest point is at craftPos!
  const radialProj = _chaseOffset.dot(_chaseRadial);
  const minRadialProj = Math.max(
    camDistFromCraft * 0.12,
    minCamRadius - craftDist
  );
  if (radialProj < minRadialProj) {
    _chaseTangent.copy(_chaseOffset).addScaledVector(_chaseRadial, -radialProj);
    const tanLen = _chaseTangent.length();
    if (tanLen > 1e-5) {
      const clampedRadial = Math.min(minRadialProj, camDistFromCraft * 0.96);
      const targetTan = Math.sqrt(Math.max(0, camDistFromCraft * camDistFromCraft - clampedRadial * clampedRadial));
      _chaseOffset
        .copy(_chaseTangent)
        .multiplyScalar(targetTan / tanLen)
        .addScaledVector(_chaseRadial, clampedRadial);
    } else {
      _chaseOffset.copy(_chaseRadial).multiplyScalar(camDistFromCraft);
    }
    outPos.copy(craftPos).add(_chaseOffset);
  }
  return outPos;
}

/**
 * Computes the cinematic chase camera pose behind a planet-orbiting spacecraft:
 * - Target sits on the exact craft world position.
 * - Camera sits behind the craft along its direction of motion (`-tHat`),
 *   a little above it (`+rHat` away from the planet) so the planet stays below
 *   the craft and the craft moves away from the viewer.
 * - Guaranteed camera-to-craft segment never crosses the planet or atmosphere shell.
 */
export function computeSpacecraftChaseCameraPose(params: {
  hostPos: THREE.Vector3;
  craftRelPos: THREE.Vector3;
  craftVelDir: THREE.Vector3;
  standoff: number;
  hostVisualRadius: number;
  atmosphereClearanceFactor?: number;
  backFactor?: number;
  upFactor?: number;
  outTarget: THREE.Vector3;
  outPos: THREE.Vector3;
}): { target: THREE.Vector3; position: THREE.Vector3 } {
  const {
    hostPos,
    craftRelPos,
    craftVelDir,
    standoff,
    hostVisualRadius,
    atmosphereClearanceFactor = CHASE_ATMOSPHERE_CLEARANCE_FACTOR,
    backFactor = 0.9,
    upFactor = 0.38,
    outTarget,
    outPos,
  } = params;

  outTarget.addVectors(hostPos, craftRelPos);

  if (craftRelPos.lengthSq() > 1e-8) {
    _chaseRadial.copy(craftRelPos).normalize();
  } else {
    _chaseRadial.set(0, 1, 0);
  }

  // Project velocity tangent perpendicular to radial outward vector so motion is strictly along horizon
  _chaseTangent.copy(craftVelDir).addScaledVector(_chaseRadial, -craftVelDir.dot(_chaseRadial));
  if (_chaseTangent.lengthSq() < 1e-6) {
    _chaseFallbackAxis.set(0, 1, 0);
    if (Math.abs(_chaseRadial.dot(_chaseFallbackAxis)) > 0.9) {
      _chaseFallbackAxis.set(1, 0, 0);
    }
    _chaseTangent.crossVectors(_chaseFallbackAxis, _chaseRadial).normalize();
  } else {
    _chaseTangent.normalize();
  }

  _chaseOffset
    .set(0, 0, 0)
    .addScaledVector(_chaseTangent, -backFactor)
    .addScaledVector(_chaseRadial, upFactor)
    .normalize()
    .multiplyScalar(Math.max(0.5, standoff));

  outPos.copy(outTarget).add(_chaseOffset);
  clampCameraOutsidePlanetAtmosphere(
    hostPos,
    outTarget,
    outPos,
    hostVisualRadius * atmosphereClearanceFactor,
    outPos
  );

  return { target: outTarget, position: outPos };
}

export type SpacecraftFollowMode = 'craft' | 'parent-planet';

export interface SpacecraftParentBodyInfo {
  readonly bodyId: string;
  readonly displayName: string;
}

export interface SpacecraftFollowEvaluation {
  readonly craftId: NasaSpacecraftId;
  readonly craftName: string;
  readonly followMode: SpacecraftFollowMode;
  readonly tooFastToFollow: boolean;
  readonly secondsPerLap: number;
  readonly parentBodyId: string;
  readonly parentBodyName: string;
  readonly noteText: string | null;
}

export type SpacecraftFocusSource = 'click' | 'search' | 'voice' | 'list' | 'xr';

export interface SpacecraftSpeedOverride {
  readonly craftId: NasaSpacecraftId;
  readonly craftName: string;
  readonly orbitPeriodLabel: string;
  readonly previousTimeScaleDaysPerSec: number;
  readonly slowedTimeScaleDaysPerSec: number;
}

export interface SpacecraftFocusTimeScaleResult {
  readonly shouldSlow: boolean;
  readonly targetTimeScaleDaysPerSec: number;
  readonly previousTimeScaleDaysPerSec: number;
  readonly secondsPerLapBefore: number;
  readonly secondsPerLapAfter: number;
  readonly craftName: string;
  readonly orbitPeriodLabel: string;
}

export interface FocusSpacecraftActionHandlers {
  readonly onSwitchToSolarSystem: () => void;
  readonly onEnableLagrangeOverlay: () => void;
  readonly onClearOtherSelections: () => void;
  readonly onSelectCraft: (craftId: NasaSpacecraftId) => void;
  readonly onTriggerCameraFocus: () => void;
  readonly onSetTimeScale: (daysPerSec: number) => void;
  readonly onSetSpeedOverride: (override: SpacecraftSpeedOverride | null) => void;
}

export interface FocusSpacecraftActionParams {
  readonly craftId: NasaSpacecraftId;
  readonly source: SpacecraftFocusSource;
  readonly activeSystemId: string;
  readonly currentTimeScaleDaysPerSec: number;
  readonly defaultSolarTimeScaleDaysPerSec?: number;
  readonly existingOverride: SpacecraftSpeedOverride | null;
  readonly isXrPresenting?: boolean;
  readonly focusCamera?: boolean;
  readonly handlers: FocusSpacecraftActionHandlers;
}

export interface FocusSpacecraftActionOutcome {
  readonly craftId: NasaSpacecraftId;
  readonly source: SpacecraftFocusSource;
  readonly isLagrangeCraft: boolean;
  readonly cameraFocusTriggered: boolean;
  readonly xrRigMoved: boolean;
  readonly appliedTimeScaleDaysPerSec: number;
  readonly speedOverride: SpacecraftSpeedOverride | null;
}

/**
 * Resolves the parent planet (or Sun for heliocentric/coronal craft) that the camera
 * gently follows whenever a selected spacecraft orbits too fast to track directly.
 */
export function resolveSpacecraftParentBody(
  craftId: NasaSpacecraftId
): SpacecraftParentBodyInfo {
  const asset = NASA_SPACECRAFT_ASSETS[craftId];
  if (asset.hostType === 'planet') {
    if (asset.hostId === 'earth') return { bodyId: 'earth', displayName: 'Earth' };
    if (asset.hostId === 'jupiter') return { bodyId: 'jupiter', displayName: 'Jupiter' };
    if (asset.hostId === 'saturn') return { bodyId: 'saturn', displayName: 'Saturn' };
    return {
      bodyId: asset.hostId,
      displayName: asset.hostId.charAt(0).toUpperCase() + asset.hostId.slice(1),
    };
  }
  if (asset.hostType === 'lagrange') {
    return { bodyId: 'earth', displayName: 'Earth' };
  }
  return { bodyId: 'sol', displayName: 'the Sun' };
}

/**
 * Formats the calm chip note shown when a selected spacecraft is too fast to
 * camera-follow and the camera gently follows its parent planet instead.
 */
export function formatSpacecraftParentFollowNote(
  craftName: string,
  parentBodyName: string
): string {
  return `Following ${parentBodyName}, ${craftName} is too fast to follow at this speed`;
}

/**
 * Formats the short calm note shown when time is automatically slowed so the
 * camera stays smoothly locked on the picked spacecraft.
 */
export function formatSpacecraftAutoSlowNote(craftName: string): string {
  return `Time slowed to follow ${craftName}`;
}

/**
 * Evaluates spacecraft follow state.
 * Always keeps `followMode: 'craft'` so the camera stays locked on the picked
 * spacecraft at every time speed; when a craft would lap faster than once every
 * ~10 seconds, `tooFastToFollow` signals the app to slow time smoothly and show
 * a short note instead of switching to the parent planet.
 */
export function evaluateSpacecraftFollowState(params: {
  craftId: NasaSpacecraftId | null;
  timeScaleDaysPerSec: number;
  isPlaying: boolean;
  minFollowableLapSec?: number;
}): SpacecraftFollowEvaluation | null {
  const {
    craftId,
    timeScaleDaysPerSec,
    isPlaying,
    minFollowableLapSec = MIN_FOLLOWABLE_LAP_SECONDS,
  } = params;
  if (!craftId) return null;
  const asset = NASA_SPACECRAFT_ASSETS[craftId];
  if (!asset) return null;

  const craftName = asset.shortLabel || asset.name;
  const parent = resolveSpacecraftParentBody(craftId);

  // Hyperbolic escape probes (Voyagers) do not orbit a planet periodically
  if (asset.hostType === 'interstellar' || !asset.orbitalPeriodDays) {
    return {
      craftId,
      craftName,
      followMode: 'craft',
      tooFastToFollow: false,
      secondsPerLap: Infinity,
      parentBodyId: parent.bodyId,
      parentBodyName: parent.displayName,
      noteText: null,
    };
  }

  const periodDays = Math.max(1e-4, asset.orbitalPeriodDays);
  const absSpeed = isPlaying ? Math.abs(timeScaleDaysPerSec) : 0;
  const secondsPerLap = absSpeed > 1e-6 ? periodDays / absSpeed : Infinity;
  const tooFastToFollow = absSpeed > 1e-6 && secondsPerLap < minFollowableLapSec;

  return {
    craftId,
    craftName,
    followMode: 'craft',
    tooFastToFollow,
    secondsPerLap,
    parentBodyId: parent.bodyId,
    parentBodyName: parent.displayName,
    noteText: tooFastToFollow ? formatSpacecraftAutoSlowNote(craftName) : null,
  };
}

/**
 * Returns the exact saved pre-slowdown simulation speed to restore, or `null`
 * if no override is active (e.g. when the user manually changed speed while slowed).
 * Never returns a speed faster than the originally saved value.
 */
export function resolveRestoreSpacecraftSpeed(
  override: SpacecraftSpeedOverride | null
): number | null {
  if (!override) return null;
  const saved = override.previousTimeScaleDaysPerSec;
  return Number.isFinite(saved) ? saved : null;
}

/**
 * Determines whether a fast-orbiting spacecraft should glide at a calm visual
 * pace along its faint orbit ring instead of strobing/flickering dozens of times
 * per second. Always returns `false` when paused, reduced-motion, or when the
 * craft's real orbital lap is >= 10 seconds (so selecting a craft & slowing time
 * always displays its authentic `simDays` orbital position).
 */
export function shouldUseCalmFastCraftOrbit(params: {
  orbitalPeriodDays: number | undefined;
  simSpeedDaysPerSec: number;
  reducedMotion?: boolean;
  minFollowableLapSec?: number;
}): boolean {
  const {
    orbitalPeriodDays,
    simSpeedDaysPerSec,
    reducedMotion = false,
    minFollowableLapSec = MIN_FOLLOWABLE_LAP_SECONDS,
  } = params;
  if (reducedMotion || !orbitalPeriodDays || orbitalPeriodDays <= 0) return false;
  const absSpeed = Math.abs(simSpeedDaysPerSec);
  if (absSpeed <= 1e-6) return false;
  const secondsPerLap = orbitalPeriodDays / absSpeed;
  return secondsPerLap < minFollowableLapSec;
}

/**
 * Formats an authentic, concise human-readable orbital period phrase for the
 * time-slowdown chip (e.g. "95-minute orbit", "6.5-day orbit", "6-month halo orbit").
 */
export function formatSpacecraftOrbitPeriod(asset: NasaSpacecraftAsset): string {
  if (asset.id === 'jwst' || asset.id === 'roman') {
    return '6-month halo orbit';
  }
  if (asset.id === 'dscovr') {
    return '6-month Lissajous orbit';
  }
  const periodDays = asset.orbitalPeriodDays ?? 10;
  if (periodDays < 1) {
    const mins = Math.round(periodDays * 1440);
    return `${mins}-minute orbit`;
  }
  const rounded = Number.isInteger(periodDays)
    ? String(periodDays)
    : Number(periodDays.toFixed(1)).toString();
  return `${rounded}-day orbit`;
}

/**
 * Computes whether focusing `craftId` at `currentTimeScaleDaysPerSec` would make
 * one orbit complete in under 60 seconds, and if so returns the exact slowed
 * `timeScaleDaysPerSec` so one lap takes ~60 seconds while keeping the shared
 * simulation clock in step for all bodies.
 */
export function computeSpacecraftFocusTimeScale(
  craftId: NasaSpacecraftId,
  currentTimeScaleDaysPerSec: number,
  targetLapSeconds: number = TARGET_SPACECRAFT_LAP_SECONDS
): SpacecraftFocusTimeScaleResult {
  const asset = NASA_SPACECRAFT_ASSETS[craftId];
  const craftName = asset.shortLabel || asset.name;
  const orbitPeriodLabel = formatSpacecraftOrbitPeriod(asset);
  const periodDays = Math.max(1e-4, asset.orbitalPeriodDays ?? 10);
  const absSpeed = Math.abs(currentTimeScaleDaysPerSec);

  if (absSpeed <= 1e-6) {
    return {
      shouldSlow: false,
      targetTimeScaleDaysPerSec: currentTimeScaleDaysPerSec,
      previousTimeScaleDaysPerSec: currentTimeScaleDaysPerSec,
      secondsPerLapBefore: Infinity,
      secondsPerLapAfter: Infinity,
      craftName,
      orbitPeriodLabel,
    };
  }

  const secondsPerLapBefore = periodDays / absSpeed;
  if (secondsPerLapBefore < targetLapSeconds) {
    const sign = currentTimeScaleDaysPerSec < 0 ? -1 : 1;
    const slowedAbs = periodDays / targetLapSeconds;
    const targetTimeScaleDaysPerSec = sign * slowedAbs;
    return {
      shouldSlow: true,
      targetTimeScaleDaysPerSec,
      previousTimeScaleDaysPerSec: currentTimeScaleDaysPerSec,
      secondsPerLapBefore,
      secondsPerLapAfter: periodDays / Math.abs(targetTimeScaleDaysPerSec),
      craftName,
      orbitPeriodLabel,
    };
  }

  return {
    shouldSlow: false,
    targetTimeScaleDaysPerSec: currentTimeScaleDaysPerSec,
    previousTimeScaleDaysPerSec: currentTimeScaleDaysPerSec,
    secondsPerLapBefore,
    secondsPerLapAfter: secondsPerLapBefore,
    craftName,
    orbitPeriodLabel,
  };
}

/**
 * Formats the plain-language notice shown near the time controls when time has
 * been automatically slowed to follow a fast-orbiting spacecraft.
 */
export function formatSpacecraftSlowChipText(override: SpacecraftSpeedOverride): string {
  return `Time slowed to follow ${override.craftName} (${override.orbitPeriodLabel})`;
}

/**
 * Pure visibility rule for the always-visible spacecraft time-slowdown chip.
 * Importantly, this does NOT depend on `dockCollapsed`: when Controls is collapsed,
 * the chip remains visible whenever a spacecraft is focused and time was slowed.
 */
export function shouldShowSpacecraftSlowChip(params: {
  override: SpacecraftSpeedOverride | null;
  selectedSpacecraftId: NasaSpacecraftId | null;
  inRealSize?: boolean;
  zenMode?: boolean;
  dockCollapsed?: boolean;
}): boolean {
  if (!params.override || !params.selectedSpacecraftId) return false;
  if (params.override.craftId !== params.selectedSpacecraftId) return false;
  if (params.inRealSize || params.zenMode) return false;
  return true;
}

/**
 * Pure visibility rule for the calm parent-planet follow chip shown after Restore speed
 * or manual speed increase when the selected spacecraft orbits too fast to follow.
 */
export function shouldShowSpacecraftParentFollowChip(params: {
  override: SpacecraftSpeedOverride | null;
  followEval: SpacecraftFollowEvaluation | null;
  selectedSpacecraftId: NasaSpacecraftId | null;
  inRealSize?: boolean;
  zenMode?: boolean;
  /** The user pressed Restore speed: time is not slowed, so no "Time slowed" note. */
  releasedByRestore?: boolean;
}): boolean {
  if (params.override || params.releasedByRestore) return false;
  if (!params.selectedSpacecraftId || !params.followEval) return false;
  if (params.followEval.craftId !== params.selectedSpacecraftId) return false;
  if (!params.followEval.tooFastToFollow || !params.followEval.noteText) return false;
  if (params.inRealSize || params.zenMode) return false;
  return true;
}

/**
 * Comfort invariant for WebXR headsets (Vision Pro, Android XR, Meta Quest, Pico):
 * focusing a spacecraft NEVER teleports or moves the XR rig.
 */
export function shouldMoveXrRigOnSpacecraftFocus(): boolean {
  return false;
}

/**
 * Single unified entry point used by 3D click, search bar, voice commands,
 * spacecraft lists, and WebXR selection to focus any of the 9 NASA spacecraft.
 */
export function focusSpacecraftAction(
  params: FocusSpacecraftActionParams
): FocusSpacecraftActionOutcome {
  const {
    craftId,
    source,
    activeSystemId,
    currentTimeScaleDaysPerSec,
    defaultSolarTimeScaleDaysPerSec = 5.0,
    existingOverride,
    isXrPresenting = false,
    focusCamera,
    handlers,
  } = params;

  const isLagrangeCraft = NASA_LAGRANGE_SPACECRAFT_IDS.includes(craftId);
  const switchingToSolar = activeSystemId !== 'solar';

  if (switchingToSolar) {
    handlers.onSwitchToSolarSystem();
  }

  if (isLagrangeCraft) {
    handlers.onEnableLagrangeOverlay();
  }

  handlers.onClearOtherSelections();

  const baselineSpeed = switchingToSolar
    ? defaultSolarTimeScaleDaysPerSec
    : existingOverride
      ? existingOverride.previousTimeScaleDaysPerSec
      : currentTimeScaleDaysPerSec;

  const speedPlan = computeSpacecraftFocusTimeScale(craftId, baselineSpeed);
  let nextOverride: SpacecraftSpeedOverride | null = null;
  let appliedSpeed = baselineSpeed;

  if (speedPlan.shouldSlow) {
    nextOverride = {
      craftId,
      craftName: speedPlan.craftName,
      orbitPeriodLabel: speedPlan.orbitPeriodLabel,
      previousTimeScaleDaysPerSec: baselineSpeed,
      slowedTimeScaleDaysPerSec: speedPlan.targetTimeScaleDaysPerSec,
    };
    appliedSpeed = speedPlan.targetTimeScaleDaysPerSec;
    handlers.onSetTimeScale(appliedSpeed);
    handlers.onSetSpeedOverride(nextOverride);
  } else if (existingOverride || switchingToSolar) {
    handlers.onSetTimeScale(baselineSpeed);
    handlers.onSetSpeedOverride(null);
  }

  handlers.onSelectCraft(craftId);

  const inXr = isXrPresenting || source === 'xr';
  const wantsCameraFocus = focusCamera ?? !inXr;
  const shouldTriggerCamera = wantsCameraFocus && !inXr;
  if (shouldTriggerCamera) {
    handlers.onTriggerCameraFocus();
  }

  return {
    craftId,
    source,
    isLagrangeCraft,
    cameraFocusTriggered: shouldTriggerCamera,
    xrRigMoved: shouldMoveXrRigOnSpacecraftFocus(),
    appliedTimeScaleDaysPerSec: appliedSpeed,
    speedOverride: nextOverride,
  };
}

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
  /** True when the pointer lies inside a planet's projected disk and this craft is strictly in front of that planet. */
  inFrontOfPlanet?: boolean;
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

export interface SpacecraftOrbitLineCandidate {
  readonly id: NasaSpacecraftId;
  /** Ordered closed-loop world-space points along the spacecraft's visible orbit ring. */
  readonly worldPoints: readonly THREE.Vector3[];
  /** Approximate orbital period in days (fast craft like Hubble lap rapidly and benefit most from orbit picking). */
  readonly orbitalPeriodDays: number;
}

export interface SpacecraftOrbitLineScreenPickParams {
  pointerX: number;
  pointerY: number;
  viewportWidth: number;
  viewportHeight: number;
  camera: THREE.Camera;
  candidates: readonly SpacecraftOrbitLineCandidate[];
  planetOccluders?: readonly PlanetDiskOccluder[];
  isTouch?: boolean;
  /** Half-width of the clickable strip around the orbit line in CSS pixels (>= 16 px => >= 32 px strip). */
  hitHalfWidthPx?: number;
}

export interface SpacecraftOrbitLineScreenPickHit {
  id: NasaSpacecraftId;
  distancePx: number;
  cameraDistance: number;
}

export interface SpacecraftOrbitLineWorldRayPickParams {
  ray: THREE.Ray;
  candidates: readonly SpacecraftOrbitLineCandidate[];
  planetOccluders?: readonly PlanetDiskOccluder[];
  maxAngularRad?: number;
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
 * - If the pointer lies inside a visible planet's projected disk, a spacecraft is
 *   still selectable when it is strictly in front of that planet (closer to the
 *   camera than the planet's near surface along the sightline). Any craft behind
 *   the planet is blocked, and a tap inside the disk away from any unblocked craft
 *   returns `null` so the planet wins.
 * - Picks the closest unblocked spacecraft within the screen-space hit radius
 *   (28 px desktop, 44 px touch, expanded by the craft's own screen radius when zoomed in)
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
    hitRadiusPx,
    enableMeshRaycast = true,
  } = params;

  if (candidates.length === 0 || viewportWidth <= 0 || viewportHeight <= 0) {
    return null;
  }

  let best: SpacecraftScreenPickHit | null = null;
  let rayPrepared = false;
  const ensureRay = () => {
    if (!rayPrepared) {
      _pointerNdc.set(
        (pointerX / viewportWidth) * 2 - 1,
        -(pointerY / viewportHeight) * 2 + 1
      );
      _raycaster.setFromCamera(_pointerNdc, camera);
      rayPrepared = true;
    }
  };

  // Precompute planets whose projected disk contains the pointer and their near-surface distance.
  let pointerInsideAnyPlanet = false;
  let closestPlanetNearDist = Infinity;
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
        pointerInsideAnyPlanet = true;
        ensureRay();
        _planetSphere.center.copy(planet.worldPos);
        _planetSphere.radius = planet.radiusScene;
        const nearDist = _raycaster.ray.intersectSphere(_planetSphere, _hitPoint)
          ? _raycaster.ray.origin.distanceTo(_hitPoint)
          : Math.max(0, _planetCircle.cameraDistance - planet.radiusScene);
        if (nearDist < closestPlanetNearDist) {
          closestPlanetNearDist = nearDist;
        }
      }
    }
  }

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

    // When the tap lies inside a planet's visible disk, block crafts at or behind its near surface.
    const inFrontOfPlanet = pointerInsideAnyPlanet
      ? _craftCircle.cameraDistance < closestPlanetNearDist
      : false;
    if (pointerInsideAnyPlanet && !inFrontOfPlanet) {
      continue;
    }

    const distPx = Math.hypot(
      pointerX - _craftCircle.screenX,
      pointerY - _craftCircle.screenY
    );
    const candidateBaseRadiusPx =
      typeof hitRadiusPx === 'number'
        ? hitRadiusPx
        : getSpacecraftTouchHitRadiusPx(craft.id, isTouch);
    const effectiveRadiusPx = Math.max(candidateBaseRadiusPx, _craftCircle.radiusPx * 1.15);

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
      ensureRay();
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
        inFrontOfPlanet,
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
      best.inFrontOfPlanet = inFrontOfPlanet;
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
    maxAngularRad = 0.088,
    minHitRadiusScene = 0.3,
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

const _segNdcA = new THREE.Vector3();
const _segNdcB = new THREE.Vector3();
const _segMidWorld = new THREE.Vector3();
const _raySegPoint = new THREE.Vector3();
const _rayLinePoint = new THREE.Vector3();
const _raySegStart = new THREE.Vector3();
const _raySegEnd = new THREE.Vector3();

function distPointToSegment2D(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  if (lenSq <= 1e-6) {
    return Math.hypot(px - ax, py - ay);
  }
  const t = THREE.MathUtils.clamp(((px - ax) * abx + (py - ay) * aby) / lenSq, 0, 1);
  const cx = ax + abx * t;
  const cy = ay + aby * t;
  return Math.hypot(px - cx, py - cy);
}

/**
 * Picks a spacecraft when the user clicks or taps its visible orbit line.
 * Makes fast-orbiting craft (such as Hubble in 95-minute LEO) effortless to select
 * without faking their position. Still respects planet disk precedence so clicking a
 * planet selects the planet.
 */
export function pickSpacecraftOrbitLineAtScreenPoint(
  params: SpacecraftOrbitLineScreenPickParams
): SpacecraftOrbitLineScreenPickHit | null {
  const {
    pointerX,
    pointerY,
    viewportWidth,
    viewportHeight,
    camera,
    candidates,
    planetOccluders,
    isTouch = false,
    hitHalfWidthPx = isTouch ? 28 : 18,
  } = params;

  if (candidates.length === 0 || viewportWidth <= 0 || viewportHeight <= 0) {
    return null;
  }

  // Planet disk precedence: if the pointer is inside a planet's visible disk, planet wins.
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

  camera.getWorldPosition(_camPos);
  let best: SpacecraftOrbitLineScreenPickHit | null = null;

  for (let i = 0; i < candidates.length; i += 1) {
    const craft = candidates[i];
    const pts = craft.worldPoints;
    if (pts.length < 2) continue;

    let minSegDistPx = Infinity;
    let bestSegCamDist = Infinity;

    for (let s = 0; s < pts.length; s += 1) {
      const pA = pts[s];
      const pB = pts[(s + 1) % pts.length];

      _segNdcA.copy(pA).project(camera);
      _segNdcB.copy(pB).project(camera);
      if (_segNdcA.z < -1 || _segNdcA.z > 1 || _segNdcB.z < -1 || _segNdcB.z > 1) {
        continue;
      }

      const ax = (_segNdcA.x * 0.5 + 0.5) * viewportWidth;
      const ay = (-_segNdcA.y * 0.5 + 0.5) * viewportHeight;
      const bx = (_segNdcB.x * 0.5 + 0.5) * viewportWidth;
      const by = (-_segNdcB.y * 0.5 + 0.5) * viewportHeight;

      const dPx = distPointToSegment2D(pointerX, pointerY, ax, ay, bx, by);
      if (dPx < minSegDistPx) {
        minSegDistPx = dPx;
        _segMidWorld.addVectors(pA, pB).multiplyScalar(0.5);
        bestSegCamDist = _camPos.distanceTo(_segMidWorld);
      }
    }

    if (minSegDistPx > hitHalfWidthPx) continue;

    if (
      !best ||
      minSegDistPx < best.distancePx - 1.5 ||
      (Math.abs(minSegDistPx - best.distancePx) <= 1.5 && bestSegCamDist < best.cameraDistance)
    ) {
      best = {
        id: craft.id,
        distancePx: minSegDistPx,
        cameraDistance: bestSegCamDist,
      };
    }
  }

  return best;
}

export const PLANET_TOUCH_MIN_RADIUS_PX = 22;

export interface TapScreenRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface PlanetTapTarget {
  id: string;
  screenX: number;
  screenY: number;
  /** Projected visible disk radius in CSS pixels */
  radiusPx: number;
  /** Optional projected label button bounding box in the same coordinate space */
  labelRect?: TapScreenRect | null;
}

export interface SpacecraftTapTarget {
  id: NasaSpacecraftId;
  screenX: number;
  screenY: number;
  /** Effective hit radius in CSS pixels */
  hitRadiusPx: number;
  /** True when the tap directly intersects the craft's rendered mesh */
  isOnMesh?: boolean;
  /** Optional screen distance from pointer to craft centre */
  distancePx?: number;
  /** True when the craft is strictly closer to the camera than the planet disk under the pointer */
  inFrontOfPlanet?: boolean;
}

export interface OrbitLineTapTarget {
  id: NasaSpacecraftId;
  distancePx: number;
  cameraDistance?: number;
}

export type ResolvedPlanetVsSpacecraftTap =
  | { kind: 'planet'; id: string; viaLabel: boolean }
  | { kind: 'craft'; id: NasaSpacecraftId }
  | { kind: 'orbit'; id: NasaSpacecraftId }
  | null;

function isPointInRect(x: number, y: number, r: TapScreenRect): boolean {
  return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
}

/**
 * Pure tap-priority resolver between planets, spacecraft, and spacecraft orbit lines.
 *
 * - On touch (`isTouch: true`): a planet wins over every spacecraft and orbit line
 *   whenever the tap lies within the planet's touch radius (`max(22 px, radiusPx)`)
 *   OR inside the planet's visible label box. A spacecraft (or its orbit line) wins
 *   only when clearly hit AND outside every planet's touch radius and label box.
 * - On desktop (`isTouch: false`): a planet wins when inside its visible projected disk
 *   (`radiusPx`); otherwise a craft hit wins, then an orbit-line hit.
 */
export function resolvePlanetVsSpacecraftTap(params: {
  pointerX: number;
  pointerY: number;
  isTouch: boolean;
  planets: readonly PlanetTapTarget[];
  crafts: readonly SpacecraftTapTarget[];
  orbitLineHits?: readonly OrbitLineTapTarget[];
  minPlanetTouchRadiusPx?: number;
}): ResolvedPlanetVsSpacecraftTap {
  const {
    pointerX,
    pointerY,
    isTouch,
    planets,
    crafts,
    orbitLineHits,
    minPlanetTouchRadiusPx = PLANET_TOUCH_MIN_RADIUS_PX,
  } = params;

  // 1. Check planet precedence first (disk on desktop; max(22px, disk) or label box on touch)
  let bestPlanet: { id: string; distPx: number; viaLabel: boolean } | null = null;
  for (let i = 0; i < planets.length; i += 1) {
    const p = planets[i];
    const distPx = Math.hypot(pointerX - p.screenX, pointerY - p.screenY);
    const effectiveRadius = isTouch
      ? Math.max(minPlanetTouchRadiusPx, p.radiusPx)
      : p.radiusPx;
    const inRadius = effectiveRadius > 0 && distPx <= effectiveRadius;
    const inLabel =
      isTouch && Boolean(p.labelRect) && isPointInRect(pointerX, pointerY, p.labelRect!);

    if (inRadius || inLabel) {
      if (
        !bestPlanet ||
        (inRadius && !bestPlanet.viaLabel && distPx < bestPlanet.distPx) ||
        (inRadius && bestPlanet.viaLabel) ||
        (!inRadius && bestPlanet.viaLabel && distPx < bestPlanet.distPx)
      ) {
        bestPlanet = { id: p.id, distPx, viaLabel: !inRadius && inLabel };
      }
    }
  }
  if (bestPlanet) {
    // Allow a craft explicitly in front of the planet disk to win unless the user tapped the planet's label box.
    if (!bestPlanet.viaLabel) {
      let bestFrontCraft: { id: NasaSpacecraftId; distPx: number; isOnMesh: boolean } | null = null;
      for (let i = 0; i < crafts.length; i += 1) {
        const c = crafts[i];
        if (!c.inFrontOfPlanet) continue;
        const distPx =
          typeof c.distancePx === 'number' && Number.isFinite(c.distancePx)
            ? c.distancePx
            : Math.hypot(pointerX - c.screenX, pointerY - c.screenY);
        const isOnMesh = Boolean(c.isOnMesh);
        const isHit = isOnMesh || (c.hitRadiusPx > 0 && distPx <= c.hitRadiusPx);
        if (!isHit) continue;
        if (
          !bestFrontCraft ||
          (isOnMesh && !bestFrontCraft.isOnMesh) ||
          (isOnMesh === bestFrontCraft.isOnMesh && distPx < bestFrontCraft.distPx)
        ) {
          bestFrontCraft = { id: c.id, distPx, isOnMesh };
        }
      }
      if (bestFrontCraft) {
        return { kind: 'craft', id: bestFrontCraft.id };
      }
    }
    return { kind: 'planet', id: bestPlanet.id, viaLabel: bestPlanet.viaLabel };
  }

  // 2. Otherwise pick the closest spacecraft hit (clearly outside every planet's zone)
  let bestCraft: { id: NasaSpacecraftId; distPx: number; isOnMesh: boolean } | null = null;
  for (let i = 0; i < crafts.length; i += 1) {
    const c = crafts[i];
    const distPx =
      typeof c.distancePx === 'number' && Number.isFinite(c.distancePx)
        ? c.distancePx
        : Math.hypot(pointerX - c.screenX, pointerY - c.screenY);
    const isOnMesh = Boolean(c.isOnMesh);
    const isHit = isOnMesh || (c.hitRadiusPx > 0 && distPx <= c.hitRadiusPx);
    if (!isHit) continue;
    if (
      !bestCraft ||
      (isOnMesh && !bestCraft.isOnMesh) ||
      (isOnMesh === bestCraft.isOnMesh && distPx < bestCraft.distPx)
    ) {
      bestCraft = { id: c.id, distPx, isOnMesh };
    }
  }
  if (bestCraft) {
    return { kind: 'craft', id: bestCraft.id };
  }

  // 3. Fallback to spacecraft orbit line hit (also only outside every planet's zone)
  if (orbitLineHits && orbitLineHits.length > 0) {
    let bestOrbit: OrbitLineTapTarget | null = null;
    for (let i = 0; i < orbitLineHits.length; i += 1) {
      const o = orbitLineHits[i];
      if (
        !bestOrbit ||
        o.distancePx < bestOrbit.distancePx - 1.5 ||
        (Math.abs(o.distancePx - bestOrbit.distancePx) <= 1.5 &&
          (o.cameraDistance ?? Infinity) < (bestOrbit.cameraDistance ?? Infinity))
      ) {
        bestOrbit = o;
      }
    }
    if (bestOrbit) {
      return { kind: 'orbit', id: bestOrbit.id };
    }
  }

  return null;
}

/**
 * Picks a spacecraft's orbit ring along a 3D world-space WebXR ray (controllers,
 * hand pinch, and Apple Vision Pro transient-pointer).
 */
export function pickSpacecraftOrbitLineFromWorldRay(
  params: SpacecraftOrbitLineWorldRayPickParams
): SpacecraftWorldRayPickHit | null {
  const { ray, candidates, planetOccluders, maxAngularRad = 0.055 } = params;
  if (candidates.length === 0) return null;

  let closestPlanetHitDist = Infinity;
  if (planetOccluders && planetOccluders.length > 0) {
    for (let i = 0; i < planetOccluders.length; i += 1) {
      const planet = planetOccluders[i];
      if (planet.radiusScene <= 0) continue;
      _planetSphere.center.copy(planet.worldPos);
      _planetSphere.radius = planet.radiusScene;
      if (ray.intersectSphere(_planetSphere, _hitPoint)) {
        const d = ray.origin.distanceTo(_hitPoint);
        if (d < closestPlanetHitDist) closestPlanetHitDist = d;
      }
    }
  }

  let best: SpacecraftWorldRayPickHit | null = null;
  for (let i = 0; i < candidates.length; i += 1) {
    const craft = candidates[i];
    const pts = craft.worldPoints;
    if (pts.length < 2) continue;

    let minAngErr = Infinity;
    let bestDist = Infinity;
    for (let s = 0; s < pts.length; s += 1) {
      _raySegStart.copy(pts[s]);
      _raySegEnd.copy(pts[(s + 1) % pts.length]);
      const distSq = ray.distanceSqToSegment(_raySegStart, _raySegEnd, _rayLinePoint, _raySegPoint);
      const along = _toCandidate.subVectors(_raySegPoint, ray.origin).dot(ray.direction);
      if (along <= 0.02) continue;
      const distToSeg = _toCandidate.length();
      if (distToSeg >= closestPlanetHitDist) continue;
      const angErr = Math.atan2(Math.sqrt(Math.max(0, distSq)), along);
      if (angErr < minAngErr) {
        minAngErr = angErr;
        bestDist = distToSeg;
      }
    }

    if (minAngErr > maxAngularRad) continue;
    if (
      !best ||
      minAngErr < best.angularErrorRad - 0.004 ||
      (Math.abs(minAngErr - best.angularErrorRad) <= 0.004 && bestDist < best.rayDistance)
    ) {
      best = {
        id: craft.id,
        rayDistance: bestDist,
        angularErrorRad: minAngErr,
      };
    }
  }

  return best;
}
