import { CelestialBodyData, StarSystemData } from './systems';
import {
  computePlanetTransitGeometryParams,
  evaluateTransitFluxAtPhase,
} from './transitLightCurve';

export const EARTH_RADIUS_KM = 6371;
export const KEPLER_DETECTION_SIGMA = 7.1;
export const MARGINAL_DETECTION_SIGMA = 3.0;

/**
 * Broadband optical/exoplanet-photometry zero-point photon flux (photons / s / m²)
 * for an m = 0 star across a ~200–300 nm transit bandpass (calibrated against
 * TESS ~150 ppm/hr @ T=10 and Kepler ~20–80 ppm benchmarks).
 */
export const ZERO_POINT_PHOTONS_PER_S_M2 = 2.0e10;

export type ObservatoryPresetId =
  | 'tess'
  | 'kepler'
  | 'jwst'
  | 'ground-1m'
  | 'amateur-35cm'
  | 'custom';

export interface InstrumentParameters {
  presetId: ObservatoryPresetId;
  /** Primary mirror or lens diameter in meters */
  apertureM: number;
  /** End-to-end optical + detector quantum efficiency (0..1) */
  throughput: number;
  /** Single cadence integration time in seconds */
  exposureSec: number;
  /** Detector read noise in electrons per pixel */
  readNoiseE: number;
  /** Sky/zodiacal background count rate in electrons / sec / pixel */
  skyBackgroundEPerSec: number;
  /** Number of detector pixels inside the photometric extraction aperture */
  aperturePixels: number;
  /** Correlated systematic / atmospheric scintillation floor (ppm per transit) */
  systematicFloorPpm: number;
  /** Number of phase-folded transits stacked */
  numTransits: number;
}

export interface ObservatoryPreset {
  id: Exclude<ObservatoryPresetId, 'custom'>;
  name: string;
  shortLabel: string;
  description: string;
  params: Omit<InstrumentParameters, 'presetId' | 'numTransits'>;
}

export const OBSERVATORY_PRESETS: readonly ObservatoryPreset[] = [
  {
    id: 'tess',
    name: 'TESS (Space)',
    shortLabel: 'TESS 0.105m',
    description: 'NASA wide-field all-sky transit surveyor (600–1000 nm)',
    params: {
      apertureM: 0.105,
      throughput: 0.7,
      exposureSec: 120,
      readNoiseE: 10,
      skyBackgroundEPerSec: 12,
      aperturePixels: 9,
      systematicFloorPpm: 60,
    },
  },
  {
    id: 'kepler',
    name: 'Kepler (Space)',
    shortLabel: 'Kepler 0.95m',
    description: 'High-precision 0.95m space photometer (420–900 nm)',
    params: {
      apertureM: 0.95,
      throughput: 0.55,
      exposureSec: 180,
      readNoiseE: 6,
      skyBackgroundEPerSec: 4,
      aperturePixels: 12,
      systematicFloorPpm: 20,
    },
  },
  {
    id: 'jwst',
    name: 'JWST NIRSpec',
    shortLabel: 'JWST 6.5m',
    description: '6.5m segmented cryogenic space telescope',
    params: {
      apertureM: 6.5,
      throughput: 0.5,
      exposureSec: 60,
      readNoiseE: 4,
      skyBackgroundEPerSec: 1.5,
      aperturePixels: 16,
      systematicFloorPpm: 15,
    },
  },
  {
    id: 'ground-1m',
    name: 'Ground 1m',
    shortLabel: 'Ground 1.0m',
    description: 'Research-grade ground observatory with scintillation floor',
    params: {
      apertureM: 1.0,
      throughput: 0.45,
      exposureSec: 60,
      readNoiseE: 8,
      skyBackgroundEPerSec: 180,
      aperturePixels: 16,
      systematicFloorPpm: 500,
    },
  },
  {
    id: 'amateur-35cm',
    name: 'Amateur 14″',
    shortLabel: 'Amateur 0.35m',
    description: 'Backyard 35cm SCT with cooled CMOS camera',
    params: {
      apertureM: 0.35,
      throughput: 0.38,
      exposureSec: 90,
      readNoiseE: 3.5,
      skyBackgroundEPerSec: 260,
      aperturePixels: 20,
      systematicFloorPpm: 1100,
    },
  },
];

export function createInstrumentFromPreset(
  presetId: Exclude<ObservatoryPresetId, 'custom'>,
  numTransits = 1
): InstrumentParameters {
  const preset =
    OBSERVATORY_PRESETS.find((p) => p.id === presetId) ?? OBSERVATORY_PRESETS[0];
  return {
    presetId: preset.id,
    ...preset.params,
    numTransits: Math.max(1, Math.round(numTransits)),
  };
}

export interface StarApparentMagInfo {
  apparentMag: number;
  bandLabel: string;
  note?: string;
}

/**
 * Real catalog apparent visual magnitudes for the built-in star systems.
 * For Sol, defaults to its apparent magnitude from 10 pc (V = 4.83, its
 * absolute magnitude M_V) so Solar System planets can be analyzed as
 * exoplanet transit analogs without saturating every telescope.
 */
const SYSTEM_CATALOG_MAGS: Record<string, StarApparentMagInfo> = {
  solar: {
    apparentMag: 4.83,
    bandLabel: 'V (10 pc analog)',
    note: 'Sol modeled as an exoplanet host viewed from 10 parsecs',
  },
  cancri55: {
    apparentMag: 5.95,
    bandLabel: 'V',
  },
  hd189733: {
    apparentMag: 7.67,
    bandLabel: 'V',
  },
  kepler186: {
    apparentMag: 14.62,
    bandLabel: 'V',
  },
  trappist1: {
    apparentMag: 18.8,
    bandLabel: 'V (J = 11.4)',
    note: 'Ultra-cool M8V dwarf: faint in optical V (18.8), bright in NIR J-band (~11.4)',
  },
};

export function getDefaultStarApparentMag(system: StarSystemData): StarApparentMagInfo {
  const known = SYSTEM_CATALOG_MAGS[system.id];
  if (known) return known;

  const absMag = 4.74 - 2.5 * Math.log10(Math.max(1e-6, system.starLuminositySolar));
  const distPc =
    system.distanceLightYears < 0.01 ? 10 : Math.max(0.1, system.distanceLightYears / 3.26156);
  const apparentMag = Number((absMag + 5 * Math.log10(distPc / 10)).toFixed(2));
  return {
    apparentMag: Math.max(2, Math.min(22, apparentMag)),
    bandLabel: 'V (est.)',
  };
}

export type DetectabilityTier = 'high' | 'detectable' | 'marginal' | 'undetectable';
export type NoiseRegime = 'photon' | 'sky' | 'read' | 'systematic';

export interface TransitSnrInput {
  starMag: number;
  planetRadiusEarth: number;
  starRadiusKm: number;
  transitDurationHours: number;
  impactParam: number;
  instrument: InstrumentParameters;
}

export interface TransitSnrResult {
  /** Peak limb-darkened transit depth fraction (0..1) */
  depthFraction: number;
  depthPpm: number;
  radiusRatio: number;
  /** Stellar photoelectron collection rate (e- / s) */
  starElectronsPerSec: number;
  /** Number of exposures captured during one T14 transit */
  exposuresPerTransit: number;
  /** Fractional photometric uncertainty per single exposure (ppm) */
  singleExposureNoisePpm: number;
  /** Individual 1-transit noise components integrated across T14 (ppm) */
  photonNoisePpm: number;
  skyNoisePpm: number;
  readNoisePpm: number;
  systematicNoisePpm: number;
  /** Combined 1-transit noise floor (ppm) */
  totalSingleTransitNoisePpm: number;
  /** Combined noise across numTransits stacked transits (ppm) */
  stackedNoisePpm: number;
  /** Single-transit Signal-to-Noise Ratio */
  singleTransitSnr: number;
  /** Stacked Signal-to-Noise Ratio across numTransits */
  totalSnr: number;
  /** Dominant noise contribution */
  dominantNoise: NoiseRegime;
  /** Detectability classification against Kepler 7.1σ and 3.0σ benchmarks */
  tier: DetectabilityTier;
  tierLabel: string;
  /** Minimum planet radius (in Earth radii) detectable at 7.1σ with current setup */
  minDetectableRadiusEarth: number;
  /** Number of stacked transits required to reach 7.1σ (null if > 9999) */
  transitsForDetection: number | null;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * Evaluates full radiometric CCD/CMOS transit photometry SNR for a planet
 * transiting a host star of magnitude `starMag` with configurable telescope
 * and detector parameters.
 */
export function calculateTransitSnr(input: TransitSnrInput): TransitSnrResult {
  const starMag = clamp(input.starMag, 0, 24);
  const planetRadiusEarth = clamp(input.planetRadiusEarth, 0.1, 40);
  const starRadiusKm = Math.max(1000, input.starRadiusKm);
  const transitDurationHours = Math.max(0.05, input.transitDurationHours);
  const impactParam = clamp(input.impactParam, 0, 0.88);

  const apertureM = clamp(input.instrument.apertureM, 0.05, 30);
  const throughput = clamp(input.instrument.throughput, 0.05, 0.98);
  const exposureSec = clamp(input.instrument.exposureSec, 1, 7200);
  const readNoiseE = clamp(input.instrument.readNoiseE, 0, 100);
  const skyBgRate = clamp(input.instrument.skyBackgroundEPerSec, 0, 5000);
  const aperturePixels = clamp(input.instrument.aperturePixels, 1, 100);
  const systematicFloorPpm = clamp(input.instrument.systematicFloorPpm, 0, 10000);
  const numTransits = Math.max(1, Math.round(input.instrument.numTransits));

  // Transit depth including quadratic limb darkening (matches Light Curve Modal)
  const planetRadiusKm = planetRadiusEarth * EARTH_RADIUS_KM;
  const radiusRatio = clamp(planetRadiusKm / starRadiusKm, 0.0005, 0.45);
  const midFlux = evaluateTransitFluxAtPhase(0, radiusRatio, impactParam);
  const depthFraction = Math.max(1e-7, 1 - midFlux);
  const depthPpm = depthFraction * 1_000_000;

  // Collecting area & photoelectron flux
  const areaM2 = Math.PI * (apertureM * 0.5) * (apertureM * 0.5);
  const starElectronsPerSec =
    ZERO_POINT_PHOTONS_PER_S_M2 * Math.pow(10, -0.4 * starMag) * areaM2 * throughput;

  // Exposure cadence & counts per frame
  const transitDurationSec = transitDurationHours * 3600;
  const exposuresPerTransit = Math.max(1, transitDurationSec / exposureSec);
  const nStarExp = Math.max(1e-6, starElectronsPerSec * exposureSec);
  const nSkyExp = skyBgRate * aperturePixels * exposureSec;
  const readVarExp = aperturePixels * readNoiseE * readNoiseE;

  // Single exposure fractional noise (ppm)
  const singleExposureNoisePpm =
    (Math.sqrt(nStarExp + nSkyExp + readVarExp) / nStarExp) * 1_000_000;

  // Integrated 1-transit white noise components (ppm)
  const sqrtNExp = Math.sqrt(exposuresPerTransit);
  const photonNoisePpm = ((Math.sqrt(nStarExp) / nStarExp) / sqrtNExp) * 1_000_000;
  const skyNoisePpm = ((Math.sqrt(nSkyExp) / nStarExp) / sqrtNExp) * 1_000_000;
  const readNoisePpm = ((Math.sqrt(readVarExp) / nStarExp) / sqrtNExp) * 1_000_000;
  const systematicNoisePpm = systematicFloorPpm;

  const totalSingleTransitNoisePpm = Math.sqrt(
    photonNoisePpm * photonNoisePpm +
      skyNoisePpm * skyNoisePpm +
      readNoisePpm * readNoisePpm +
      systematicNoisePpm * systematicNoisePpm
  );

  const stackedNoisePpm = totalSingleTransitNoisePpm / Math.sqrt(numTransits);
  const singleTransitSnr =
    totalSingleTransitNoisePpm > 0 ? depthPpm / totalSingleTransitNoisePpm : 0;
  const totalSnr = stackedNoisePpm > 0 ? depthPpm / stackedNoisePpm : 0;

  // Dominant noise source
  const noisePairs: Array<[NoiseRegime, number]> = [
    ['photon', photonNoisePpm],
    ['sky', skyNoisePpm],
    ['read', readNoisePpm],
    ['systematic', systematicNoisePpm],
  ];
  noisePairs.sort((a, b) => b[1] - a[1]);
  const dominantNoise = noisePairs[0][0];

  // Detectability tier
  let tier: DetectabilityTier;
  let tierLabel: string;
  if (totalSnr >= 15) {
    tier = 'high';
    tierLabel = 'High-Confidence Detection';
  } else if (totalSnr >= KEPLER_DETECTION_SIGMA) {
    tier = 'detectable';
    tierLabel = 'Confirmed Detectable (≥ 7.1σ)';
  } else if (totalSnr >= MARGINAL_DETECTION_SIGMA) {
    tier = 'marginal';
    tierLabel = 'Marginal Candidate (3–7σ)';
  } else {
    tier = 'undetectable';
    tierLabel = 'Below Detection Threshold (< 3σ)';
  }

  // Minimum detectable planet radius at 7.1σ
  // Limb-darkened central intensity scaling factor relative to geometric k^2:
  const limbFactor = radiusRatio > 0 ? depthFraction / (radiusRatio * radiusRatio) : 1;
  const minDetectableDepth = (KEPLER_DETECTION_SIGMA * stackedNoisePpm) / 1_000_000;
  const minK = Math.sqrt(Math.max(0, minDetectableDepth / Math.max(0.5, limbFactor)));
  const minDetectableRadiusEarth = (minK * starRadiusKm) / EARTH_RADIUS_KM;

  // Transits required to reach 7.1σ
  let transitsForDetection: number | null = null;
  if (singleTransitSnr > 0) {
    const req = Math.ceil(Math.pow(KEPLER_DETECTION_SIGMA / singleTransitSnr, 2));
    transitsForDetection = req <= 9999 ? Math.max(1, req) : null;
  }

  return {
    depthFraction,
    depthPpm,
    radiusRatio,
    starElectronsPerSec,
    exposuresPerTransit,
    singleExposureNoisePpm,
    photonNoisePpm,
    skyNoisePpm,
    readNoisePpm,
    systematicNoisePpm,
    totalSingleTransitNoisePpm,
    stackedNoisePpm,
    singleTransitSnr,
    totalSnr,
    dominantNoise,
    tier,
    tierLabel,
    minDetectableRadiusEarth,
    transitsForDetection,
  };
}

/**
 * Convenience helper to compute transit SNR directly for a star system's planet
 * with optional star magnitude or planet radius overrides.
 */
export function evaluatePlanetTransitSnr(
  system: StarSystemData,
  planet: CelestialBodyData,
  instrument: InstrumentParameters,
  overrides?: {
    starMag?: number;
    planetRadiusEarth?: number;
  }
): TransitSnrResult {
  const geom = computePlanetTransitGeometryParams(planet, system.star);
  const starMag = overrides?.starMag ?? getDefaultStarApparentMag(system).apparentMag;
  const planetRadiusEarth = overrides?.planetRadiusEarth ?? planet.radiusKm / EARTH_RADIUS_KM;

  return calculateTransitSnr({
    starMag,
    planetRadiusEarth,
    starRadiusKm: system.star.radiusKm,
    transitDurationHours: geom.durationHours,
    impactParam: geom.impactParam,
    instrument,
  });
}

export interface SnrMagnitudePoint {
  mag: number;
  snr: number;
}

/**
 * Samples the SNR vs. apparent magnitude curve across `[minMag, maxMag]` so the
 * user can see where the star sits relative to the 7.1σ detection horizon.
 */
export function buildSnrMagnitudeCurve(
  baseInput: TransitSnrInput,
  minMag = 4,
  maxMag = 20,
  steps = 33
): SnrMagnitudePoint[] {
  const points: SnrMagnitudePoint[] = [];
  const count = Math.max(2, steps);
  for (let i = 0; i < count; i++) {
    const mag = minMag + (i / (count - 1)) * (maxMag - minMag);
    const res = calculateTransitSnr({
      ...baseInput,
      starMag: mag,
    });
    points.push({ mag, snr: res.totalSnr });
  }
  return points;
}

export interface SimulatedTransitPoint {
  phaseNorm: number;
  modelFlux: number;
  observedFlux: number;
}

/** Deterministic Box-Muller-like pseudo-Gaussian noise (mean 0, std ~1) */
function deterministicUnitGaussian(idx: number): number {
  const u1 = Math.max(1e-6, (Math.sin(idx * 12.9898 + 78.233) * 43758.5453) % 1);
  const u2 = Math.max(1e-6, (Math.sin(idx * 93.989 + 67.345) * 24634.6345) % 1);
  const a = u1 < 0 ? u1 + 1 : u1;
  const b = u2 < 0 ? u2 + 1 : u2;
  return Math.sqrt(-2 * Math.log(Math.max(1e-5, a))) * Math.cos(2 * Math.PI * b);
}

/**
 * Generates a deterministic simulated phase-folded transit observation using
 * the active SNR's per-bin noise level, so users visually see whether the
 * transit dip rises clearly above the photometric scatter.
 */
export function buildSimulatedNoisyTransit(
  radiusRatio: number,
  impactParam: number,
  stackedNoisePpm: number,
  sampleCount = 64
): SimulatedTransitPoint[] {
  // Effective per-bin scatter across ~18 in-transit bins gives realistic bin-level SNR
  const inTransitBins = Math.max(4, sampleCount * 0.42);
  const perBinSigmaFraction = (stackedNoisePpm / 1_000_000) * Math.sqrt(inTransitBins);
  const halfPhase = 1.85;
  const points: SimulatedTransitPoint[] = [];

  for (let i = 0; i < sampleCount; i++) {
    const phaseNorm = -halfPhase + (i / (sampleCount - 1)) * (halfPhase * 2);
    const modelFlux = evaluateTransitFluxAtPhase(phaseNorm, radiusRatio, impactParam);
    const z = clamp(deterministicUnitGaussian(i + 17), -2.8, 2.8);
    const observedFlux = modelFlux + z * perBinSigmaFraction;
    points.push({ phaseNorm, modelFlux, observedFlux });
  }
  return points;
}

export function formatSnrValue(snr: number): string {
  if (!Number.isFinite(snr) || snr <= 0) return '0.0σ';
  if (snr >= 1000) return `${(snr / 1000).toFixed(1)}kσ`;
  if (snr >= 100) return `${Math.round(snr)}σ`;
  if (snr >= 10) return `${snr.toFixed(1)}σ`;
  return `${snr.toFixed(2)}σ`;
}

export function formatNoisePpm(ppm: number): string {
  if (!Number.isFinite(ppm) || ppm <= 0) return '0 ppm';
  if (ppm >= 10000) return `${(ppm / 1000).toFixed(1)}k ppm`;
  if (ppm >= 100) return `${Math.round(ppm).toLocaleString()} ppm`;
  if (ppm >= 10) return `${ppm.toFixed(1)} ppm`;
  return `${ppm.toFixed(2)} ppm`;
}

export const SOLAR_RADIUS_KM = 696_340;
const AU_IN_KM = 149_597_870.7;

export type TransitProbabilityTier = 'high' | 'moderate' | 'low' | 'unlikely';

export interface TransitProbabilityInput {
  /** Orbital inclination relative to system reference plane (degrees, 0° = edge-on coplanar) */
  inclinationDeg: number;
  /** Host star radius in km */
  starRadiusKm: number;
  /** Planet radius in Earth radii */
  planetRadiusEarth: number;
  /** Orbital semi-major axis in AU */
  semiMajorAxisAU: number;
  /** Orbital eccentricity (0..0.95) */
  eccentricity: number;
  /** Orbital period in days */
  orbitalPeriodDays: number;
  /** Host star apparent magnitude */
  starMag: number;
  /** Active observatory / instrument settings including systematic noise floor */
  instrument: InstrumentParameters;
}

export interface TransitProbabilityResult {
  /** Combined 0–100 Transit Probability Score */
  score: number;
  tier: TransitProbabilityTier;
  tierLabel: string;
  /** Isotropic geometric transit probability P_geom = (R★ + Rp) / (a(1 - e²)) as percent (0..100) */
  geometricProbPct: number;
  /** Critical grazing angle arcsin((R★ + Rp) / (a(1 - e²))) in degrees */
  criticalInclinationDeg: number;
  /** Inclination coplanarity alignment factor (0..1) */
  inclinationFactor: number;
  /** Photometric detection completeness P_det(SNR) given instrument noise floor (0..100%) */
  detectionCompletenessPct: number;
  /** Joint inclination-weighted transit detection probability P_geom * f_inc * P_det (0..100%) */
  effectiveDetectionProbPct: number;
  /** Underlying SNR calculation using the same stellar radius, inclination, and instrument floor */
  snr: TransitSnrResult;
}

/**
 * Calculates a planet's Transit Detection Probability Score combining:
 *  1. Geometric transit probability P_geom = (R★ + Rp) / [a (1 - e²)]
 *  2. Orbital inclination alignment relative to the star's critical grazing cone
 *  3. Photometric pipeline recovery completeness P_det(SNR) governed by the
 *     instrument noise floor, aperture, and stellar magnitude (Kepler 7.1σ sigmoid).
 */
export function calculateTransitProbability(
  input: TransitProbabilityInput
): TransitProbabilityResult {
  const starRadiusKm = Math.max(1000, input.starRadiusKm);
  const planetRadiusEarth = clamp(input.planetRadiusEarth, 0.1, 40);
  const planetRadiusKm = planetRadiusEarth * EARTH_RADIUS_KM;
  const aKm = Math.max(starRadiusKm * 1.5, Math.max(0.002, input.semiMajorAxisAU) * AU_IN_KM);
  const ecc = clamp(input.eccentricity, 0, 0.92);
  const inclinationDeg = clamp(Math.abs(input.inclinationDeg), 0, 89.9);
  const incRad = (inclinationDeg * Math.PI) / 180;

  // 1. Isotropic geometric transit probability
  const pGeom = clamp((starRadiusKm + planetRadiusKm) / (aKm * (1 - ecc * ecc)), 0, 1);
  const criticalIncRad = Math.asin(pGeom);
  const criticalInclinationDeg = (criticalIncRad * 180) / Math.PI;

  // 2. Orbital inclination alignment factor relative to critical stellar angular radius
  const refAngleRad = Math.max(criticalIncRad, 0.015); // ~0.86° floor for wide orbits
  const incRatio = incRad / refAngleRad;
  const inclinationFactor = clamp(
    Math.cos(incRad) / Math.sqrt(1 + 0.65 * incRatio * incRatio),
    0,
    1
  );

  // Derive transit impact parameter & duration consistently with star radius and inclination
  const k = clamp(planetRadiusKm / starRadiusKm, 0.0005, 0.45);
  const impactParam = clamp(0.18 + (inclinationDeg / 10) * 0.28, 0.15, 0.85);
  const sinArg = clamp(
    (starRadiusKm * Math.sqrt(Math.max(0.05, (1 + k) * (1 + k) - impactParam * impactParam))) / aKm,
    0,
    0.999
  );
  const durationHours =
    input.orbitalPeriodDays > 0
      ? Math.max(0.08, ((input.orbitalPeriodDays * 24) / Math.PI) * Math.asin(sinArg))
      : 1;

  // 3. Photometric SNR & pipeline completeness curve (50% at 7.1σ, Christiansen et al.)
  const snr = calculateTransitSnr({
    starMag: input.starMag,
    planetRadiusEarth,
    starRadiusKm,
    transitDurationHours: durationHours,
    impactParam,
    instrument: input.instrument,
  });

  const pDet =
    snr.totalSnr <= 0.1
      ? 0
      : 1 / (1 + Math.exp(-0.85 * (snr.totalSnr - KEPLER_DETECTION_SIGMA)));

  const effectiveProb = pGeom * inclinationFactor * pDet;

  // Log-calibrated 0–100 Transit Probability Score combining geometry, inclination & noise floor
  const geomAligned = Math.max(1e-4, pGeom * inclinationFactor);
  const geomNorm = clamp((Math.log10(geomAligned) + 4) / 3.3, 0, 1);
  const score = Math.round(clamp(100 * pDet * (0.25 + 0.75 * geomNorm), 0, 100));

  let tier: TransitProbabilityTier;
  let tierLabel: string;
  if (score >= 75) {
    tier = 'high';
    tierLabel = 'High Likelihood';
  } else if (score >= 45) {
    tier = 'moderate';
    tierLabel = 'Moderate Likelihood';
  } else if (score >= 18) {
    tier = 'low';
    tierLabel = 'Low Likelihood';
  } else {
    tier = 'unlikely';
    tierLabel = 'Unlikely';
  }

  return {
    score,
    tier,
    tierLabel,
    geometricProbPct: pGeom * 100,
    criticalInclinationDeg,
    inclinationFactor,
    detectionCompletenessPct: pDet * 100,
    effectiveDetectionProbPct: effectiveProb * 100,
    snr,
  };
}

/**
 * Convenience helper computing Transit Probability directly for a system planet
 * with optional star magnitude, planet radius, inclination, or stellar radius overrides.
 */
export function evaluatePlanetTransitProbability(
  system: StarSystemData,
  planet: CelestialBodyData,
  instrument: InstrumentParameters,
  overrides?: {
    starMag?: number;
    planetRadiusEarth?: number;
    inclinationDeg?: number;
    starRadiusKm?: number;
  }
): TransitProbabilityResult {
  const starMag = overrides?.starMag ?? getDefaultStarApparentMag(system).apparentMag;
  const planetRadiusEarth = overrides?.planetRadiusEarth ?? planet.radiusKm / EARTH_RADIUS_KM;
  const inclinationDeg = overrides?.inclinationDeg ?? planet.inclinationDeg;
  const starRadiusKm = overrides?.starRadiusKm ?? system.star.radiusKm;

  return calculateTransitProbability({
    inclinationDeg,
    starRadiusKm,
    planetRadiusEarth,
    semiMajorAxisAU: planet.semiMajorAxisAU,
    eccentricity: planet.eccentricity,
    orbitalPeriodDays: planet.orbitalPeriodDays,
    starMag,
    instrument,
  });
}

export function formatProbabilityPct(pct: number): string {
  if (!Number.isFinite(pct) || pct <= 0) return '0.00%';
  if (pct >= 10) return `${pct.toFixed(1)}%`;
  if (pct >= 1) return `${pct.toFixed(2)}%`;
  if (pct >= 0.01) return `${pct.toFixed(2)}%`;
  return '<0.01%';
}

