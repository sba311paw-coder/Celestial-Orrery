/**
 * First-person astronaut surface locomotion & powered orbital descent math.
 */

export interface AstronautLocomotionState {
  x: number;
  z: number;
  /** Vertical height of feet relative to local ground height (0 when grounded). */
  airborneOffsetM: number;
  vx: number;
  vy: number;
  vz: number;
  yawRad: number;
  pitchRad: number;
  grounded: boolean;
  distanceWalkedM: number;
}

export interface AstronautStepParams {
  dtSec: number;
  gravityMs2: number;
  walkSpeedMs: number;
  jumpPushVelocityMs: number;
  moveForward: number;
  moveRight: number;
  jumpRequested: boolean;
  walkableRadiusM: number;
  /** Optional cylindrical obstacle around the Lunar Module descent hull. */
  lmCenter?: { x: number; z: number; exclusionRadiusM: number };
}

export const LUNAR_WALK_SPEED_MS = 1.15;
/** Upward push velocity for Apollo bunny-hop; 2.65 m/s -> ~0.36 m on Earth vs ~2.17 m (~6.05x) on Moon. */
export const LUNAR_BOUNCE_PUSH_MS = 2.65;

export function createInitialAstronautState(
  startX = 0,
  startZ = 9.5,
  startYawRad = 0,
  startPitchRad = -0.04
): AstronautLocomotionState {
  return {
    x: startX,
    z: startZ,
    airborneOffsetM: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    yawRad: startYawRad,
    pitchRad: startPitchRad,
    grounded: true,
    distanceWalkedM: 0,
  };
}

/**
 * Advances astronaut position under lunar gravity (`g = 1.62 m/s^2`) with smooth
 * walk acceleration, Apollo bunny-hop impulse, hull collision exclusion, and boundary clamping.
 */
export function stepAstronautLocomotion(
  state: AstronautLocomotionState,
  params: AstronautStepParams
): void {
  const dt = Math.max(0, Math.min(0.05, params.dtSec));
  if (dt <= 0) return;

  const fwdMag = Math.max(-1, Math.min(1, params.moveForward));
  const rightMag = Math.max(-1, Math.min(1, params.moveRight));

  // Forward direction in XZ from yawRad (yaw=0 looks along -Z)
  const sinYaw = Math.sin(state.yawRad);
  const cosYaw = Math.cos(state.yawRad);
  const fwdX = -sinYaw;
  const fwdZ = -cosYaw;
  const rightX = cosYaw;
  const rightZ = -sinYaw;

  let wishX = fwdX * fwdMag + rightX * rightMag;
  let wishZ = fwdZ * fwdMag + rightZ * rightMag;
  const wishLen = Math.hypot(wishX, wishZ);
  if (wishLen > 1) {
    wishX /= wishLen;
    wishZ /= wishLen;
  }

  const targetVx = wishX * params.walkSpeedMs;
  const targetVz = wishZ * params.walkSpeedMs;
  // Slightly less horizontal air control so low-g hops glide realistically
  const accelRate = state.grounded ? 14.0 : 2.8;
  const blend = 1 - Math.exp(-accelRate * dt);
  state.vx += (targetVx - state.vx) * blend;
  state.vz += (targetVz - state.vz) * blend;

  if (params.jumpRequested && state.grounded) {
    state.vy = params.jumpPushVelocityMs;
    state.grounded = false;
    // Slight forward hop boost like Apollo astronauts
    if (wishLen > 0.15) {
      state.vx += wishX * 0.45;
      state.vz += wishZ * 0.45;
    }
  }

  const prevX = state.x;
  const prevZ = state.z;

  state.x += state.vx * dt;
  state.z += state.vz * dt;

  // Keep player outside solid Lunar Module octagonal hull (allow walking under porch/around footpads)
  if (params.lmCenter) {
    const dx = state.x - params.lmCenter.x;
    const dz = state.z - params.lmCenter.z;
    const dist = Math.hypot(dx, dz);
    if (dist < params.lmCenter.exclusionRadiusM && dist > 1e-5) {
      const push = params.lmCenter.exclusionRadiusM / dist;
      state.x = params.lmCenter.x + dx * push;
      state.z = params.lmCenter.z + dz * push;
    } else if (dist <= 1e-5) {
      state.z = params.lmCenter.z + params.lmCenter.exclusionRadiusM;
    }
  }

  // Clamp cleanly inside walkable 5+ km terrain patch
  const rFromOrigin = Math.hypot(state.x, state.z);
  if (rFromOrigin > params.walkableRadiusM) {
    const scale = params.walkableRadiusM / rFromOrigin;
    state.x *= scale;
    state.z *= scale;
  }

  state.distanceWalkedM += Math.hypot(state.x - prevX, state.z - prevZ);

  // Vertical lunar gravity kinematics
  if (!state.grounded || state.vy > 0) {
    state.airborneOffsetM += state.vy * dt - 0.5 * params.gravityMs2 * dt * dt;
    state.vy -= params.gravityMs2 * dt;
    if (state.airborneOffsetM <= 0) {
      state.airborneOffsetM = 0;
      state.vy = 0;
      state.grounded = true;
    }
  }
}

export interface DescentKinematicsSample {
  altitudeM: number;
  verticalSpeedMs: number;
  progress: number;
  /** Pitch angle below horizon in radians during descent (levels smoothly to ~0 at touchdown). */
  pitchDownRad: number;
  /** Downrange horizontal offset in meters before vertical hover touchdown. */
  downrangeOffsetM: number;
}

/**
 * Powered lunar descent curve from orbital altitude (110 km) to surface over ~40 s,
 * with braking phase + steep terminal deceleration to a gentle soft touchdown.
 */
export function evaluateDescentProfile(
  elapsedSec: number,
  durationSec: number,
  orbitAltitudeM: number
): DescentKinematicsSample {
  const safeDur = Math.max(1, durationSec);
  const t = Math.max(0, Math.min(1, elapsedSec / safeDur));

  // Smooth powered braking curve: (1 - t)^3.2 gives fast initial orbital drop from 110 km
  // down through 2 km around ~72% elapsed, then slow terminal hover & soft touchdown.
  const power = 3.2;
  const rem = 1 - t;
  const altFraction = Math.pow(rem, power);
  const altitudeM = orbitAltitudeM * altFraction;

  // Derivative -d(altitude)/dt = (orbitAltitudeM * power / safeDur) * (1 - t)^(power - 1)
  const verticalSpeedMs =
    t >= 1 ? 0 : (orbitAltitudeM * power / safeDur) * Math.pow(rem, power - 1);

  // Look downward toward landing zone in orbit (-42 deg), pitching gradually to level (-2 deg) at touchdown
  const lookSmooth = 1 - t * t * (3 - 2 * t);
  const pitchDownRad = 0.04 + 0.72 * lookSmooth * lookSmooth;

  // Gentle approach glide from ~12 km downrange to the landing point
  const downrangeOffsetM = 12_000 * Math.pow(rem, 2.6);

  return {
    altitudeM,
    verticalSpeedMs,
    progress: t,
    pitchDownRad,
    downrangeOffsetM,
  };
}
