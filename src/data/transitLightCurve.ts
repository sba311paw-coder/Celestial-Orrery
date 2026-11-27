import { CelestialBodyData } from './systems';

const AU_IN_KM = 149_597_870.7;

export interface TransitCurveSample {
  /** Normalized transit phase where -1 = ingress T1, 0 = mid-transit, +1 = egress T4 */
  phaseNorm: number;
  /** Relative stellar flux (1.0 = baseline out-of-transit) */
  flux: number;
}

export interface TransitLightCurveData {
  samples: TransitCurveSample[];
  radiusRatio: number;
  depthFraction: number;
  minFlux: number;
  depthLabel: string;
  durationHours: number;
  durationLabel: string;
  impactParam: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * Evaluates normalized stellar flux (1.0 = out of transit) at normalized transit
 * phase `phaseNorm` (where [-1, +1] spans T1..T4 contact) using exact circle
 * overlap and quadratic stellar limb darkening (u1 = 0.40, u2 = 0.24).
 */
export function evaluateTransitFluxAtPhase(
  phaseNorm: number,
  radiusRatio: number,
  impactParam: number
): number {
  const k = clamp(radiusRatio, 0.001, 0.45);
  const b = clamp(impactParam, 0, 0.88);
  const xSpan = Math.sqrt(Math.max(0.01, (1 + k) * (1 + k) - b * b));
  const z = Math.hypot(phaseNorm * xSpan, b);

  if (z >= 1 + k) {
    return 1;
  }

  let overlapNorm: number;
  if (z <= Math.max(0, 1 - k)) {
    overlapNorm = k * k;
  } else {
    const c1 = clamp((z * z - k * k + 1) / (2 * z), -1, 1);
    const c2 = clamp((z * z + k * k - 1) / (2 * z * k), -1, 1);
    const alpha = Math.acos(c1);
    const beta = Math.acos(c2);
    const term = Math.max(0, (-z + 1 + k) * (z + 1 - k) * (z - 1 + k) * (z + 1 + k));
    const area = alpha + k * k * beta - 0.5 * Math.sqrt(term);
    overlapNorm = area / Math.PI;
  }

  // Quadratic limb darkening weighted by effective occulted stellar radial coordinate
  const rEff = clamp(z / (1 + k * 0.25), 0, 0.995);
  const mu = Math.sqrt(Math.max(0, 1 - rEff * rEff));
  const u1 = 0.4;
  const u2 = 0.24;
  const meanIntensity = 1 - u1 / 3 - u2 / 6;
  const localIntensity = 1 - u1 * (1 - mu) - u2 * (1 - mu) * (1 - mu);

  return Math.max(0, 1 - overlapNorm * (localIntensity / meanIntensity));
}

export function formatTransitDepth(depthFraction: number): string {
  const pct = depthFraction * 100;
  if (pct >= 0.1) return `-${pct.toFixed(2)}%`;
  if (pct >= 0.01) return `-${pct.toFixed(3)}%`;
  return `-${Math.max(1, Math.round(depthFraction * 1_000_000))} ppm`;
}

export function formatTransitDuration(hours: number): string {
  if (hours <= 0) return '—';
  if (hours < 1) return `${Math.round(hours * 60)} min`;
  return `${hours.toFixed(1)} hr`;
}

export function computeTheoreticalTransitCurve(
  planet: CelestialBodyData,
  star: CelestialBodyData,
  numSamples = 73
): TransitLightCurveData {
  const starR = Math.max(1, star.radiusKm);
  const k = clamp(planet.radiusKm / starR, 0.001, 0.45);
  const impactParam = clamp(0.18 + (planet.inclinationDeg / 10) * 0.28, 0.15, 0.65);

  const aKm = Math.max(starR * 1.5, planet.semiMajorAxisAU * AU_IN_KM);
  const sinArg = clamp(
    (starR * Math.sqrt(Math.max(0.05, (1 + k) * (1 + k) - impactParam * impactParam))) / aKm,
    0,
    0.999
  );
  const durationHours =
    planet.orbitalPeriodDays > 0
      ? ((planet.orbitalPeriodDays * 24) / Math.PI) * Math.asin(sinArg)
      : 0;

  const phaseHalfWindow = 1.85;
  const samples: TransitCurveSample[] = [];
  let minFlux = 1;

  for (let i = 0; i < numSamples; i++) {
    const t = i / (numSamples - 1);
    const phaseNorm = -phaseHalfWindow + t * (phaseHalfWindow * 2);
    const flux = evaluateTransitFluxAtPhase(phaseNorm, k, impactParam);
    if (flux < minFlux) minFlux = flux;
    samples.push({ phaseNorm, flux });
  }

  const depthFraction = Math.max(1e-7, 1 - minFlux);

  return {
    samples,
    radiusRatio: k,
    depthFraction,
    minFlux,
    depthLabel: formatTransitDepth(depthFraction),
    durationHours,
    durationLabel: formatTransitDuration(durationHours),
    impactParam,
  };
}
