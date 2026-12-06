import * as d3 from 'd3';
import { CelestialBodyData, computeKeplerianState, StarSystemData } from './systems';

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

export function formatTransitDepthPpm(depthFraction: number): string {
  const ppm = Math.round(depthFraction * 1_000_000);
  if (ppm >= 1000) return `${ppm.toLocaleString()} ppm`;
  return `${Math.max(1, ppm)} ppm`;
}

export function formatTransitDuration(hours: number): string {
  if (hours <= 0) return '—';
  if (hours < 1) return `${Math.round(hours * 60)} min`;
  return `${hours.toFixed(1)} hr`;
}

export function formatTransitPeriodCompact(periodDays: number): string {
  const abs = Math.abs(periodDays);
  if (abs <= 0) return '—';
  if (abs < 10) return `${abs.toFixed(2)} d`;
  if (abs < 730) return `${abs.toFixed(1)} d`;
  return `${(abs / 365.25).toFixed(2)} yr`;
}

export function formatTransitHourOffset(offsetHours: number): string {
  if (Math.abs(offsetHours) < 0.05) return '0h';
  const sign = offsetHours > 0 ? '+' : '−';
  const abs = Math.abs(offsetHours);
  if (abs < 1) {
    return `${sign}${Math.round(abs * 60)}m`;
  }
  return `${sign}${abs >= 10 ? abs.toFixed(0) : abs.toFixed(1)}h`;
}

export function computePlanetTransitGeometryParams(
  planet: CelestialBodyData,
  star: CelestialBodyData
): {
  radiusRatio: number;
  impactParam: number;
  durationHours: number;
  durationDays: number;
  angularHalfWidthRad: number;
  midTransitDepth: number;
} {
  const starR = Math.max(1, star.radiusKm);
  const k = clamp(planet.radiusKm / starR, 0.001, 0.45);
  const impactParam = clamp(0.18 + (planet.inclinationDeg / 10) * 0.28, 0.15, 0.65);

  const aKm = Math.max(starR * 1.5, planet.semiMajorAxisAU * AU_IN_KM);
  const sinArg = clamp(
    (starR * Math.sqrt(Math.max(0.05, (1 + k) * (1 + k) - impactParam * impactParam))) / aKm,
    0,
    0.999
  );
  const angularHalfWidthRad = Math.asin(sinArg);
  const durationHours =
    planet.orbitalPeriodDays > 0
      ? ((planet.orbitalPeriodDays * 24) / Math.PI) * angularHalfWidthRad
      : 0;
  const midFlux = evaluateTransitFluxAtPhase(0, k, impactParam);

  return {
    radiusRatio: k,
    impactParam,
    durationHours,
    durationDays: durationHours / 24,
    angularHalfWidthRad,
    midTransitDepth: Math.max(1e-7, 1 - midFlux),
  };
}

export function computeTheoreticalTransitCurve(
  planet: CelestialBodyData,
  star: CelestialBodyData,
  numSamples = 73
): TransitLightCurveData {
  const { radiusRatio: k, impactParam, durationHours } = computePlanetTransitGeometryParams(
    planet,
    star
  );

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

export interface D3TransitPoint {
  phaseNorm: number;
  offsetHours: number;
  flux: number;
  x: number;
  y: number;
}

export interface D3TransitLightCurveGeometry {
  curve: TransitLightCurveData;
  width: number;
  height: number;
  margin: { top: number; right: number; bottom: number; left: number };
  halfWindowHours: number;
  ingressX: number;
  midX: number;
  egressX: number;
  baselineY: number;
  dipFloorY: number;
  linePath: string;
  dipAreaPath: string;
  points: D3TransitPoint[];
  xTicks: Array<{ offsetHours: number; x: number; label: string }>;
  orbitalPeriodDays: number;
  dutyCyclePercent: number;
  invertXToHours: (svgX: number) => number;
  fluxToY: (flux: number) => number;
  hoursToX: (offsetHours: number) => number;
}

/**
 * Builds D3 linear scales, SVG line/area paths, and physical time-axis ticks
 * for a compact transit light-curve visualization driven by orbital period & transit duration.
 */
export function buildD3TransitLightCurveGeometry(
  planet: CelestialBodyData,
  star: CelestialBodyData,
  width = 264,
  height = 104,
  numSamples = 81
): D3TransitLightCurveGeometry {
  const curve = computeTheoreticalTransitCurve(planet, star, numSamples);
  const margin = { top: 10, right: 10, bottom: 20, left: 36 };
  const innerLeft = margin.left;
  const innerRight = width - margin.right;
  const innerTop = margin.top;
  const innerBottom = height - margin.bottom;

  const safeDurationHr = Math.max(0.25, curve.durationHours);
  const halfDurationHr = safeDurationHr / 2;
  const phaseHalfWindow = 1.85;
  const halfWindowHours = phaseHalfWindow * halfDurationHr;

  const xScale = d3
    .scaleLinear()
    .domain([-halfWindowHours, halfWindowHours])
    .range([innerLeft, innerRight])
    .clamp(true);

  const padBottom = curve.depthFraction * 0.24;
  const padTop = curve.depthFraction * 0.14;
  const yScale = d3
    .scaleLinear()
    .domain([curve.minFlux - padBottom, 1 + padTop])
    .range([innerBottom, innerTop]);

  const points: D3TransitPoint[] = curve.samples.map((s) => {
    const offsetHours = s.phaseNorm * halfDurationHr;
    return {
      phaseNorm: s.phaseNorm,
      offsetHours,
      flux: s.flux,
      x: xScale(offsetHours),
      y: yScale(s.flux),
    };
  });

  const baselineY = yScale(1);
  const dipFloorY = yScale(curve.minFlux);

  const lineGenerator = d3
    .line<D3TransitPoint>()
    .x((d) => d.x)
    .y((d) => d.y)
    .curve(d3.curveMonotoneX);

  const areaGenerator = d3
    .area<D3TransitPoint>()
    .x((d) => d.x)
    .y0(baselineY)
    .y1((d) => d.y)
    .curve(d3.curveMonotoneX);

  const linePath = lineGenerator(points) ?? '';
  const dipAreaPath = areaGenerator(points) ?? '';

  const ingressX = xScale(-halfDurationHr);
  const midX = xScale(0);
  const egressX = xScale(halfDurationHr);

  const xTicks = [
    {
      offsetHours: -halfDurationHr,
      x: ingressX,
      label: formatTransitHourOffset(-halfDurationHr),
    },
    {
      offsetHours: 0,
      x: midX,
      label: '0h',
    },
    {
      offsetHours: halfDurationHr,
      x: egressX,
      label: formatTransitHourOffset(halfDurationHr),
    },
  ];

  const periodHours = Math.max(0.01, planet.orbitalPeriodDays * 24);
  const dutyCyclePercent = Math.min(100, (curve.durationHours / periodHours) * 100);

  return {
    curve,
    width,
    height,
    margin,
    halfWindowHours,
    ingressX,
    midX,
    egressX,
    baselineY,
    dipFloorY,
    linePath,
    dipAreaPath,
    points,
    xTicks,
    orbitalPeriodDays: planet.orbitalPeriodDays,
    dutyCyclePercent,
    invertXToHours: (svgX: number) =>
      clamp(xScale.invert(clamp(svgX, innerLeft, innerRight)), -halfWindowHours, halfWindowHours),
    fluxToY: (flux: number) => yScale(flux),
    hoursToX: (offsetHours: number) => xScale(offsetHours),
  };
}

// ---------------------------------------------------------------------------
// Live Multi-Planet Simulation Transit Photometry Engine (Light Curve Modal)
// ---------------------------------------------------------------------------

export interface LivePlanetTransitState {
  planet: CelestialBodyData;
  isTransiting: boolean;
  /** Exact normalized transit phase in [-1, +1] during T1..T4 contact, or null out of transit */
  phaseNorm: number | null;
  /** Instantaneous fractional stellar flux drop (1 - flux) at this simulation epoch */
  fluxDrop: number;
  /** Peak mid-transit depth fraction including quadratic limb darkening */
  depthFraction: number;
  depthPpm: number;
  depthLabel: string;
  radiusRatio: number;
  durationHours: number;
  durationDays: number;
  durationLabel: string;
  impactParam: number;
  /** Exact days from `simDays` until the next mid-transit crossing along observer +Z sightline */
  daysUntilNextTransit: number;
  nextTransitEpochDays: number;
}

export interface SystemPhotometrySnapshot {
  simDays: number;
  combinedFlux: number;
  totalDropFraction: number;
  totalDropPpm: number;
  activeTransits: LivePlanetTransitState[];
  planetStates: LivePlanetTransitState[];
}

export interface SystemLightCurveSample {
  simDays: number;
  offsetDays: number;
  flux: number;
  noisyFlux: number;
  dominantPlanetId: string | null;
  dominantColor: string | null;
}

export interface SystemTransitWindowEvent {
  id: string;
  planetId: string;
  planetName: string;
  color: string;
  simDays: number;
  offsetDays: number;
  depthFraction: number;
  depthLabel: string;
  durationHours: number;
}

export interface SystemLightCurveWindow {
  centerSimDays: number;
  windowDays: number;
  startSimDays: number;
  endSimDays: number;
  samples: SystemLightCurveSample[];
  minFlux: number;
  maxDropFraction: number;
  events: SystemTransitWindowEvent[];
}

/**
 * Signed angular separation from the canonical observer transit sightline (+Z axis, x = 0, z > 0).
 * Returns angle in (-π, +π] where 0 = exact mid-transit directly in front of host star.
 */
function evalPlanetSightlineAngleRad(
  planet: CelestialBodyData,
  simDays: number,
  starMassSolar: number
): number {
  const k = computeKeplerianState(planet, simDays, starMassSolar);
  return Math.atan2(k.x, k.z);
}

/**
 * Evaluates a single planet's instantaneous transit phase and flux drop along the
 * canonical observer +Z line of sight at `simDays`.
 */
export function evaluatePlanetTransitAtEpoch(
  planet: CelestialBodyData,
  star: CelestialBodyData,
  starMassSolar: number,
  simDays: number
): {
  isTransiting: boolean;
  phaseNorm: number | null;
  flux: number;
  fluxDrop: number;
} {
  if (planet.orbitalPeriodDays <= 0) {
    return { isTransiting: false, phaseNorm: null, flux: 1, fluxDrop: 0 };
  }
  const geom = computePlanetTransitGeometryParams(planet, star);
  const angleRad = evalPlanetSightlineAngleRad(planet, simDays, starMassSolar);
  const halfW = Math.max(1e-5, geom.angularHalfWidthRad);
  const phaseNorm = angleRad / halfW;

  if (Math.abs(phaseNorm) >= 1.0) {
    return { isTransiting: false, phaseNorm: null, flux: 1, fluxDrop: 0 };
  }

  const flux = evaluateTransitFluxAtPhase(phaseNorm, geom.radiusRatio, geom.impactParam);
  return {
    isTransiting: flux < 0.9999995,
    phaseNorm,
    flux,
    fluxDrop: Math.max(0, 1 - flux),
  };
}

/**
 * Finds the exact mid-transit epoch (angle = 0 in front of host star) of `planet`
 * strictly at or after `fromSimDays` using coarse bracket search + 18-step bisection.
 */
export function findNextTransitEpoch(
  system: StarSystemData,
  planet: CelestialBodyData,
  fromSimDays: number
): number {
  const P = planet.orbitalPeriodDays;
  if (P <= 0) return fromSimDays;

  const steps = 48;
  const stepDays = P / steps;
  let prevT = fromSimDays;
  let prevAng = evalPlanetSightlineAngleRad(planet, prevT, system.starMassSolar);

  // If already right near mid-transit, advance slightly past egress so "Next" finds the next or current cleanly
  if (Math.abs(prevAng) < 1e-4) {
    return prevT;
  }

  for (let i = 1; i <= steps + 2; i++) {
    const curT = fromSimDays + i * stepDays;
    const curAng = evalPlanetSightlineAngleRad(planet, curT, system.starMassSolar);
    // Crossing across 0 (front of star) rather than ±π (secondary eclipse behind star)
    if (
      Math.abs(curAng - prevAng) < Math.PI &&
      ((prevAng <= 0 && curAng >= 0) || (prevAng >= 0 && curAng <= 0))
    ) {
      let lo = prevT;
      let hi = curT;
      let loAng = prevAng;
      for (let iter = 0; iter < 18; iter++) {
        const mid = 0.5 * (lo + hi);
        const midAng = evalPlanetSightlineAngleRad(planet, mid, system.starMassSolar);
        if ((loAng <= 0 && midAng <= 0) || (loAng >= 0 && midAng >= 0)) {
          lo = mid;
          loAng = midAng;
        } else {
          hi = mid;
        }
      }
      return 0.5 * (lo + hi);
    }
    prevT = curT;
    prevAng = curAng;
  }

  return fromSimDays + P * 0.5;
}

/**
 * Finds all mid-transit epochs of `planet` inside `[startSimDays, endSimDays]`.
 */
export function findTransitsInWindow(
  system: StarSystemData,
  planet: CelestialBodyData,
  startSimDays: number,
  endSimDays: number
): number[] {
  const P = planet.orbitalPeriodDays;
  if (P <= 0 || endSimDays <= startSimDays) return [];

  const first = findNextTransitEpoch(system, planet, startSimDays - P * 0.02);
  const epochs: number[] = [];
  let t = first;
  // Walk backward if `first` was more than one period after start
  while (t - P >= startSimDays) {
    t -= P;
  }
  let guard = 0;
  while (t <= endSimDays + P * 0.02 && guard < 40) {
    // Refine each subsequent transit using Keplerian period periodicity
    if (t >= startSimDays && t <= endSimDays) {
      epochs.push(t);
    }
    t += P;
    guard++;
  }
  return epochs;
}

/**
 * Evaluates instantaneous live multi-planet photometry for the entire star system
 * at `simDays`.
 */
export function evaluateSystemPhotometryAtEpoch(
  system: StarSystemData,
  simDays: number,
  enabledPlanetIds?: Set<string> | null
): SystemPhotometrySnapshot {
  let totalDrop = 0;
  const activeTransits: LivePlanetTransitState[] = [];
  const planetStates: LivePlanetTransitState[] = [];

  for (let i = 0; i < system.planets.length; i++) {
    const planet = system.planets[i];
    const isEnabled = !enabledPlanetIds || enabledPlanetIds.has(planet.id);
    const geom = computePlanetTransitGeometryParams(planet, system.star);
    const live = evaluatePlanetTransitAtEpoch(planet, system.star, system.starMassSolar, simDays);
    const nextEpoch = findNextTransitEpoch(system, planet, simDays);
    const daysUntilNext = Math.max(0, nextEpoch - simDays);

    const state: LivePlanetTransitState = {
      planet,
      isTransiting: isEnabled && live.isTransiting,
      phaseNorm: isEnabled ? live.phaseNorm : null,
      fluxDrop: isEnabled ? live.fluxDrop : 0,
      depthFraction: geom.midTransitDepth,
      depthPpm: Math.round(geom.midTransitDepth * 1_000_000),
      depthLabel: formatTransitDepth(geom.midTransitDepth),
      radiusRatio: geom.radiusRatio,
      durationHours: geom.durationHours,
      durationDays: geom.durationDays,
      durationLabel: formatTransitDuration(geom.durationHours),
      impactParam: geom.impactParam,
      daysUntilNextTransit: daysUntilNext,
      nextTransitEpochDays: nextEpoch,
    };

    planetStates.push(state);
    if (state.isTransiting) {
      totalDrop += state.fluxDrop;
      activeTransits.push(state);
    }
  }

  const clampedDrop = clamp(totalDrop, 0, 0.95);
  return {
    simDays,
    combinedFlux: 1 - clampedDrop,
    totalDropFraction: clampedDrop,
    totalDropPpm: Math.round(clampedDrop * 1_000_000),
    activeTransits,
    planetStates,
  };
}

/**
 * Computes a recommended observation window in days that reliably showcases multiple
 * planetary transits for the given star system (e.g. ~6d for HD 189733, ~9d for TRAPPIST-1,
 * ~380d for Solar System).
 */
export function getDefaultPhotometryWindowDays(system: StarSystemData): number {
  const periods = system.planets
    .map((p) => p.orbitalPeriodDays)
    .filter((p) => p > 0)
    .sort((a, b) => a - b);
  if (periods.length === 0) return 10;
  const innerP = periods[0];
  if (periods.length >= 3) {
    return clamp(Math.max(innerP * 3.2, periods[2] * 1.4), 1.5, 520);
  }
  return clamp(innerP * 2.6, 1.5, 420);
}

/** Deterministic fast pseudo-Gaussian photometric scatter for realistic TESS/Kepler view */
function deterministicScatter(seedVal: number): number {
  const s1 = Math.sin(seedVal * 127.1 + 311.7) * 43758.5453123;
  const s2 = Math.sin(seedVal * 269.5 + 183.3) * 19191.731291;
  const u1 = s1 - Math.floor(s1);
  const u2 = s2 - Math.floor(s2);
  return (u1 + u2 - 1.0) * 1.15; // approx zero-mean, std ~0.47
}

/**
 * Generates an adaptively sampled, non-aliased multi-planet light-curve time series
 * centered on `centerSimDays` over `windowDays`. Automatically injects dense samples
 * across every planetary transit window so narrow dips always show crisp limb-darkened
 * T1–T4 ingress/egress profiles.
 */
export function computeSystemLightCurveWindow(
  system: StarSystemData,
  centerSimDays: number,
  windowDays: number,
  enabledPlanetIds?: Set<string> | null,
  baseSamples = 140
): SystemLightCurveWindow {
  const safeWindow = Math.max(0.25, windowDays);
  const startSimDays = centerSimDays - safeWindow * 0.5;
  const endSimDays = centerSimDays + safeWindow * 0.5;

  const activePlanets = system.planets.filter(
    (p) => p.orbitalPeriodDays > 0 && (!enabledPlanetIds || enabledPlanetIds.has(p.id))
  );

  // Collect exact transit events in the window and build adaptive time grid
  const events: SystemTransitWindowEvent[] = [];
  const timeGrid: number[] = [];

  for (let i = 0; i < baseSamples; i++) {
    timeGrid.push(startSimDays + (i / (baseSamples - 1)) * safeWindow);
  }
  // Always include exact current simulation epoch
  timeGrid.push(centerSimDays);

  for (const planet of activePlanets) {
    const geom = computePlanetTransitGeometryParams(planet, system.star);
    const midEpochs = findTransitsInWindow(system, planet, startSimDays, endSimDays);
    const halfDurDays = Math.max(geom.durationDays * 0.5, safeWindow * 0.0025);

    for (let eIdx = 0; eIdx < midEpochs.length; eIdx++) {
      const tMid = midEpochs[eIdx];
      events.push({
        id: `${planet.id}-${eIdx}`,
        planetId: planet.id,
        planetName: planet.name,
        color: planet.swatchColor,
        simDays: tMid,
        offsetDays: tMid - centerSimDays,
        depthFraction: geom.midTransitDepth,
        depthLabel: formatTransitDepth(geom.midTransitDepth),
        durationHours: geom.durationHours,
      });

      // Inject 15 dense samples spanning [-1.35 * halfDur, +1.35 * halfDur] around mid-transit
      const dipSamples = 15;
      for (let s = 0; s < dipSamples; s++) {
        const frac = -1.35 + (s / (dipSamples - 1)) * 2.7;
        const ts = tMid + frac * halfDurDays;
        if (ts >= startSimDays && ts <= endSimDays) {
          timeGrid.push(ts);
        }
      }
    }
  }

  events.sort((a, b) => a.simDays - b.simDays);
  timeGrid.sort((a, b) => a - b);

  // Deduplicate ultra-close timestamps
  const dedupTimes: number[] = [];
  const minEps = safeWindow * 1e-5;
  for (let i = 0; i < timeGrid.length; i++) {
    if (dedupTimes.length === 0 || timeGrid[i] - dedupTimes[dedupTimes.length - 1] > minEps) {
      dedupTimes.push(timeGrid[i]);
    }
  }

  // Determine natural noise amplitude (~6% of deepest planet dip so signal stays scientifically clear)
  let maxSystemDepth = 0.0002;
  for (const p of activePlanets) {
    const g = computePlanetTransitGeometryParams(p, system.star);
    if (g.midTransitDepth > maxSystemDepth) maxSystemDepth = g.midTransitDepth;
  }
  const noiseSigma = maxSystemDepth * 0.045;

  const samples: SystemLightCurveSample[] = [];
  let minFlux = 1;

  for (let i = 0; i < dedupTimes.length; i++) {
    const t = dedupTimes[i];
    let dropSum = 0;
    let maxDrop = 0;
    let dominantPlanetId: string | null = null;
    let dominantColor: string | null = null;

    for (let pIdx = 0; pIdx < activePlanets.length; pIdx++) {
      const planet = activePlanets[pIdx];
      const res = evaluatePlanetTransitAtEpoch(planet, system.star, system.starMassSolar, t);
      if (res.fluxDrop > 0) {
        dropSum += res.fluxDrop;
        if (res.fluxDrop > maxDrop) {
          maxDrop = res.fluxDrop;
          dominantPlanetId = planet.id;
          dominantColor = planet.swatchColor;
        }
      }
    }

    const flux = clamp(1 - dropSum, 0.05, 1);
    const noisyFlux = clamp(flux + deterministicScatter(t * 97.31 + i * 0.37) * noiseSigma, 0.05, 1 + noiseSigma * 2);
    if (flux < minFlux) minFlux = flux;

    samples.push({
      simDays: t,
      offsetDays: t - centerSimDays,
      flux,
      noisyFlux,
      dominantPlanetId,
      dominantColor,
    });
  }

  return {
    centerSimDays,
    windowDays: safeWindow,
    startSimDays,
    endSimDays,
    samples,
    minFlux,
    maxDropFraction: Math.max(1e-7, 1 - minFlux),
    events,
  };
}


