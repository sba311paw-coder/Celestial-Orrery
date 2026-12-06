import {
  CelestialBodyData,
  computeKeplerianState,
  KeplerianState,
} from './systems';

/** Exact IAU astronomical unit in kilometers */
export const AU_KM = 149_597_870.7;

/** Exact speed of light in vacuum (km/s) */
export const SPEED_OF_LIGHT_KMS = 299_792.458;

/** Exact light-travel time across 1 AU in seconds (~499.0048 s ≈ 8m 19s) */
export const LIGHT_SECONDS_PER_AU = AU_KM / SPEED_OF_LIGHT_KMS;

/** Exact light-travel time across 1 AU in Earth days (~0.0057755 d/AU) */
export const LIGHT_DAYS_PER_AU = LIGHT_SECONDS_PER_AU / 86_400;

/**
 * Visual exaggeration factor (effective light speed = c / 1500) used in 'visual' mode
 * so light-travel orbital lag is unmistakably visible at system scale while remaining
 * strictly proportional to each planet's true distance from its host star.
 */
export const LIGHT_DELAY_VISUAL_SCALE_FACTOR = 1500;

/** Maximum orbital fraction allowed under visual exaggeration so planets never wrap an orbit */
const MAX_VISUAL_ORBIT_FRACTION = 0.28;

export type LightDelayScaleMode = 'visual' | 'exact';

export interface LightDelayTelemetry {
  /** Exact real physical light-travel time from star to planet (seconds) at 1c */
  lightTimeSec: number;
  /** Exact real physical light-travel time in Earth days at 1c */
  lightTimeDays: number;
  /** Delay applied to the rendered 3D orbital epoch (Earth days) */
  effectiveDelayDays: number;
  /** Retarded emission epoch used for the apparent 3D planet position */
  retardedSimDays: number;
  /** Exact real physical distance the planet moves during 1c light transit (km) */
  physicalLagKm: number;
  /** Exact real physical angular lag along the orbit during 1c light transit (arcseconds) */
  physicalLagArcsec: number;
  /** Visual angular offset between true instantaneous and rendered apparent position (degrees) */
  apparentLagDeg: number;
  /** Active speed-of-light scale mode */
  scaleMode: LightDelayScaleMode;
}

export interface LightDelayEvaluation {
  trueState: KeplerianState;
  apparentState: KeplerianState;
  telemetry: LightDelayTelemetry;
}

/**
 * Computes the exact physical one-way light-travel time (seconds) for a given distance in AU.
 */
export function computeLightTimeSeconds(distanceAU: number): number {
  if (!Number.isFinite(distanceAU) || distanceAU <= 0) return 0;
  return distanceAU * LIGHT_SECONDS_PER_AU;
}

/**
 * Solves the retarded light-emission epoch t_ret = t - r(t_ret) / c_eff using fixed-point
 * iteration so elliptical distance variations along the orbit are accounted for accurately.
 */
export function solveRetardedEpochDays(
  body: CelestialBodyData,
  simDays: number,
  starMassSolar: number,
  scaleFactor = 1
): { retardedDays: number; appliedDelayDays: number; lightTimeDays: number } {
  if (body.kind === 'star' || body.semiMajorAxisAU <= 0 || body.orbitalPeriodDays === 0) {
    return { retardedDays: simDays, appliedDelayDays: 0, lightTimeDays: 0 };
  }

  const clampedScale = Math.max(0, scaleFactor);
  const maxVisualDelay = Math.abs(body.orbitalPeriodDays) * MAX_VISUAL_ORBIT_FRACTION;

  // Initial distance at observation epoch t
  const initState = computeKeplerianState(body, simDays, starMassSolar);
  let lightTimeDays = Math.max(0, initState.distanceAU) * LIGHT_DAYS_PER_AU;
  let appliedDelayDays =
    clampedScale > 1
      ? Math.min(maxVisualDelay, lightTimeDays * clampedScale)
      : lightTimeDays * clampedScale;

  // Fixed-point refinement for t_ret = t - r(t_ret) / c_eff (2 iterations reach high precision)
  let retardedDays = simDays - appliedDelayDays;
  if (appliedDelayDays > 1e-9) {
    for (let iter = 0; iter < 2; iter++) {
      const retState = computeKeplerianState(body, retardedDays, starMassSolar);
      lightTimeDays = Math.max(0, retState.distanceAU) * LIGHT_DAYS_PER_AU;
      appliedDelayDays =
        clampedScale > 1
          ? Math.min(maxVisualDelay, lightTimeDays * clampedScale)
          : lightTimeDays * clampedScale;
      retardedDays = simDays - appliedDelayDays;
    }
  }

  return { retardedDays, appliedDelayDays, lightTimeDays };
}

/**
 * Computes shortest signed angular difference (degrees) from angleA to angleB in (-180, 180].
 */
function shortestAngularDeltaDeg(angleARad: number, angleBRad: number): number {
  const diffDeg = ((angleBRad - angleARad) * 180) / Math.PI;
  const wrapped = ((((diffDeg + 180) % 360) + 360) % 360) - 180;
  return wrapped;
}

/**
 * Evaluates both the true instantaneous Keplerian state and the light-travel-delayed apparent
 * state for a planetary body, along with exact 1c physical telemetry metrics.
 *
 * @param blend Smooth interpolation factor in [0..1] for damping transitions when toggling.
 */
export function evaluateLightTravelDelay(
  body: CelestialBodyData,
  simDays: number,
  starMassSolar: number,
  scaleMode: LightDelayScaleMode,
  blend = 1
): LightDelayEvaluation {
  const trueState = computeKeplerianState(body, simDays, starMassSolar);
  const clampedBlend = Math.max(0, Math.min(1, blend));

  if (body.kind === 'star' || body.semiMajorAxisAU <= 0 || body.orbitalPeriodDays === 0) {
    return {
      trueState,
      apparentState: trueState,
      telemetry: {
        lightTimeSec: 0,
        lightTimeDays: 0,
        effectiveDelayDays: 0,
        retardedSimDays: simDays,
        physicalLagKm: 0,
        physicalLagArcsec: 0,
        apparentLagDeg: 0,
        scaleMode,
      },
    };
  }

  const targetScale = scaleMode === 'visual' ? LIGHT_DELAY_VISUAL_SCALE_FACTOR : 1;
  const effectiveScale = targetScale * clampedBlend;

  const { retardedDays, appliedDelayDays, lightTimeDays } = solveRetardedEpochDays(
    body,
    simDays,
    starMassSolar,
    effectiveScale
  );

  const apparentState =
    appliedDelayDays > 1e-10
      ? computeKeplerianState(body, retardedDays, starMassSolar)
      : trueState;

  // Exact real physical 1c metrics (always scientifically true regardless of visual exaggeration)
  const exactLightTimeDays = Math.max(0, trueState.distanceAU) * LIGHT_DAYS_PER_AU;
  const lightTimeSec = exactLightTimeDays * 86_400;
  const physicalLagKm = trueState.velocityKmS * lightTimeSec;
  const meanMotionDegPerDay = 360 / Math.max(1e-6, Math.abs(body.orbitalPeriodDays));
  const physicalLagArcsec = meanMotionDegPerDay * exactLightTimeDays * 3600;
  const apparentLagDeg = Math.abs(
    shortestAngularDeltaDeg(apparentState.trueAnomalyRad, trueState.trueAnomalyRad)
  );

  return {
    trueState,
    apparentState,
    telemetry: {
      lightTimeSec,
      lightTimeDays: exactLightTimeDays,
      effectiveDelayDays: appliedDelayDays,
      retardedSimDays: retardedDays,
      physicalLagKm,
      physicalLagArcsec,
      apparentLagDeg,
      scaleMode,
    },
  };
}

/**
 * Formats light-travel delay concisely for 3D labels & compact readouts (e.g. "8m 19s", "4h 10m").
 */
export function formatLightTimeCompact(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0s';
  if (seconds < 60) {
    return seconds < 10 ? `${seconds.toFixed(1)}s` : `${Math.round(seconds)}s`;
  }
  if (seconds < 3600) {
    const mins = Math.floor(seconds / 60);
    const secs = Math.round(seconds % 60);
    if (secs === 60) return `${mins + 1}m 00s`;
    return `${mins}m ${String(secs).padStart(2, '0')}s`;
  }
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.round((seconds % 3600) / 60);
  if (mins === 60) return `${hrs + 1}h 00m`;
  return `${hrs}h ${String(mins).padStart(2, '0')}m`;
}

/**
 * Formats light-travel delay in full detail for the Telemetry Card (e.g. "4h 10m 25s").
 */
export function formatLightTimeDetailed(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0.0 s';
  if (seconds < 60) {
    return `${seconds.toFixed(1)} s`;
  }
  const totalSec = Math.round(seconds);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs === 0) {
    return `${mins}m ${String(secs).padStart(2, '0')}s`;
  }
  return `${hrs}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
}
