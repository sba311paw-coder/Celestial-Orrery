import React, { useEffect, useMemo, useState } from 'react';
import * as d3 from 'd3';
import { RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import { CelestialBodyData, StarSystemData } from '../data/systems';
import {
  formatTransitDepth,
  formatTransitDepthPpm,
  formatTransitDuration,
} from '../data/transitLightCurve';
import {
  buildSimulatedNoisyTransit,
  buildSnrMagnitudeCurve,
  calculateTransitProbability,
  createInstrumentFromPreset,
  DetectabilityTier,
  EARTH_RADIUS_KM,
  evaluatePlanetTransitProbability,
  formatNoisePpm,
  formatProbabilityPct,
  formatSnrValue,
  getDefaultStarApparentMag,
  InstrumentParameters,
  KEPLER_DETECTION_SIGMA,
  MARGINAL_DETECTION_SIGMA,
  NoiseRegime,
  OBSERVATORY_PRESETS,
  ObservatoryPresetId,
  SOLAR_RADIUS_KM,
  TransitProbabilityTier,
} from '../data/transitSnr';

interface TransitSnrOverlayProps {
  isOpen: boolean;
  system: StarSystemData;
  selectedPlanet: CelestialBodyData;
  instrument: InstrumentParameters;
  onChangeInstrument: React.Dispatch<React.SetStateAction<InstrumentParameters>>;
  onSelectPlanet: (planetId: string) => void;
  onClose: () => void;
}

const SIM_W = 340;
const SIM_H = 166;
const SIM_M = { top: 14, right: 12, bottom: 24, left: 48 };

const MAG_W = 340;
const MAG_H = 166;
const MAG_M = { top: 14, right: 14, bottom: 24, left: 44 };

function getTierVisual(tier: DetectabilityTier): {
  textClass: string;
  glyph: string;
  shortLabel: string;
} {
  switch (tier) {
    case 'high':
      return { textClass: 'text-emerald-400', glyph: '●', shortLabel: 'High-Confidence' };
    case 'detectable':
      return { textClass: 'text-cyan-300', glyph: '●', shortLabel: 'Detectable' };
    case 'marginal':
      return { textClass: 'text-amber-300', glyph: '▲', shortLabel: 'Marginal' };
    default:
      return { textClass: 'text-rose-400', glyph: '✕', shortLabel: 'Undetectable' };
  }
}

function getProbabilityTierVisual(tier: TransitProbabilityTier): {
  textClass: string;
  glyph: string;
  shortLabel: string;
} {
  switch (tier) {
    case 'high':
      return { textClass: 'text-emerald-400', glyph: '●', shortLabel: 'High Likelihood' };
    case 'moderate':
      return { textClass: 'text-cyan-300', glyph: '●', shortLabel: 'Moderate Likelihood' };
    case 'low':
      return { textClass: 'text-amber-300', glyph: '▲', shortLabel: 'Low Likelihood' };
    default:
      return { textClass: 'text-rose-400', glyph: '✕', shortLabel: 'Unlikely' };
  }
}

function formatNoiseRegimeLabel(regime: NoiseRegime): string {
  switch (regime) {
    case 'photon':
      return 'Photon-Shot Limited';
    case 'sky':
      return 'Sky-Background Limited';
    case 'read':
      return 'Detector Read-Noise Limited';
    case 'systematic':
      return 'Systematic / Scintillation Floor Limited';
  }
}

export const TransitSnrOverlay: React.FC<TransitSnrOverlayProps> = ({
  isOpen,
  system,
  selectedPlanet,
  instrument,
  onChangeInstrument,
  onSelectPlanet,
  onClose,
}) => {
  const defaultMagInfo = useMemo(() => getDefaultStarApparentMag(system), [system]);
  const defaultPlanetRadiusEarth = useMemo(
    () => Number((selectedPlanet.radiusKm / EARTH_RADIUS_KM).toFixed(2)),
    [selectedPlanet.radiusKm]
  );
  const defaultStarRadiusSolar = useMemo(
    () => Number((system.star.radiusKm / SOLAR_RADIUS_KM).toFixed(2)),
    [system.star.radiusKm]
  );
  const defaultInclinationDeg = useMemo(
    () => Number(selectedPlanet.inclinationDeg.toFixed(2)),
    [selectedPlanet.inclinationDeg]
  );

  const [starMag, setStarMag] = useState<number>(defaultMagInfo.apparentMag);
  const [starRadiusSolar, setStarRadiusSolar] = useState<number>(defaultStarRadiusSolar);
  const [planetRadiusEarth, setPlanetRadiusEarth] = useState<number>(defaultPlanetRadiusEarth);
  const [inclinationDeg, setInclinationDeg] = useState<number>(defaultInclinationDeg);

  // Sync stellar defaults when active system changes
  useEffect(() => {
    setStarMag(defaultMagInfo.apparentMag);
    setStarRadiusSolar(defaultStarRadiusSolar);
  }, [system.id, defaultMagInfo.apparentMag, defaultStarRadiusSolar]);

  // Sync planetary defaults when selected planet changes
  useEffect(() => {
    setPlanetRadiusEarth(defaultPlanetRadiusEarth);
    setInclinationDeg(defaultInclinationDeg);
  }, [selectedPlanet.id, defaultPlanetRadiusEarth, defaultInclinationDeg]);

  // Close SNR overlay first on Escape before letting parent LightCurveModal close
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, onClose]);

  const effectiveStarRadiusKm = Math.max(1000, starRadiusSolar * SOLAR_RADIUS_KM);

  const transitProb = useMemo(
    () =>
      calculateTransitProbability({
        inclinationDeg,
        starRadiusKm: effectiveStarRadiusKm,
        planetRadiusEarth,
        semiMajorAxisAU: selectedPlanet.semiMajorAxisAU,
        eccentricity: selectedPlanet.eccentricity,
        orbitalPeriodDays: selectedPlanet.orbitalPeriodDays,
        starMag,
        instrument,
      }),
    [
      inclinationDeg,
      effectiveStarRadiusKm,
      planetRadiusEarth,
      selectedPlanet.semiMajorAxisAU,
      selectedPlanet.eccentricity,
      selectedPlanet.orbitalPeriodDays,
      starMag,
      instrument,
    ]
  );

  const snr = transitProb.snr;
  const effectiveImpactParam = Math.max(0.15, Math.min(0.85, 0.18 + (inclinationDeg / 10) * 0.28));
  const effectiveDurationHours = useMemo(() => {
    const aKm = Math.max(effectiveStarRadiusKm * 1.5, selectedPlanet.semiMajorAxisAU * 149_597_870.7);
    const k = snr.radiusRatio;
    const sinArg = Math.max(
      0,
      Math.min(
        0.999,
        (effectiveStarRadiusKm *
          Math.sqrt(Math.max(0.05, (1 + k) * (1 + k) - effectiveImpactParam * effectiveImpactParam))) /
          aKm
      )
    );
    return selectedPlanet.orbitalPeriodDays > 0
      ? Math.max(0.08, ((selectedPlanet.orbitalPeriodDays * 24) / Math.PI) * Math.asin(sinArg))
      : 1;
  }, [
    effectiveStarRadiusKm,
    selectedPlanet.semiMajorAxisAU,
    selectedPlanet.orbitalPeriodDays,
    snr.radiusRatio,
    effectiveImpactParam,
  ]);

  const snrInput = useMemo(
    () => ({
      starMag,
      planetRadiusEarth,
      starRadiusKm: effectiveStarRadiusKm,
      transitDurationHours: effectiveDurationHours,
      impactParam: effectiveImpactParam,
      instrument,
    }),
    [
      starMag,
      planetRadiusEarth,
      effectiveStarRadiusKm,
      effectiveDurationHours,
      effectiveImpactParam,
      instrument,
    ]
  );

  // Simulated phase-folded transit preview showing signal vs photometric scatter
  const simChart = useMemo(() => {
    const samples = buildSimulatedNoisyTransit(
      snr.radiusRatio,
      effectiveImpactParam,
      snr.stackedNoisePpm,
      58
    );
    const innerLeft = SIM_M.left;
    const innerRight = SIM_W - SIM_M.right;
    const innerTop = SIM_M.top;
    const innerBottom = SIM_H - SIM_M.bottom;

    const xScale = d3.scaleLinear().domain([-1.85, 1.85]).range([innerLeft, innerRight]);

    let minVal = 1 - snr.depthFraction * 1.45;
    let maxVal = 1 + snr.depthFraction * 0.45;
    for (const pt of samples) {
      if (pt.observedFlux < minVal) minVal = pt.observedFlux;
      if (pt.observedFlux > maxVal) maxVal = pt.observedFlux;
    }
    const span = Math.max(snr.depthFraction * 1.6, maxVal - minVal, 1e-5);
    const yMin = Math.max(0.05, minVal - span * 0.1);
    const yMax = maxVal + span * 0.1;

    const yScale = d3.scaleLinear().domain([yMin, yMax]).range([innerBottom, innerTop]);

    const modelLine =
      d3
        .line<(typeof samples)[number]>()
        .x((d) => xScale(d.phaseNorm))
        .y((d) => yScale(d.modelFlux))
        .curve(d3.curveMonotoneX)(samples) ?? '';

    const sigmaBandFrac = (snr.stackedNoisePpm / 1_000_000) * Math.sqrt(58 * 0.42);
    const bandTopY = yScale(1 + sigmaBandFrac);
    const bandBottomY = yScale(1 - sigmaBandFrac);

    return {
      samples,
      xScale,
      yScale,
      modelLine,
      innerLeft,
      innerRight,
      innerTop,
      innerBottom,
      bandTopY,
      bandBottomY,
      yTicks: [1, 1 - snr.depthFraction].map((v) => ({
        val: v,
        y: yScale(v),
        label:
          snr.depthFraction < 0.0005
            ? v.toFixed(5)
            : snr.depthFraction < 0.005
              ? v.toFixed(4)
              : v.toFixed(3),
      })),
    };
  }, [snr.radiusRatio, snr.stackedNoisePpm, snr.depthFraction, effectiveImpactParam]);

  // SNR vs. Apparent Magnitude log-scale sensitivity curve
  const magChart = useMemo(() => {
    const curvePts = buildSnrMagnitudeCurve(snrInput, 4, 20, 33);
    const innerLeft = MAG_M.left;
    const innerRight = MAG_W - MAG_M.right;
    const innerTop = MAG_M.top;
    const innerBottom = MAG_H - MAG_M.bottom;

    const xScale = d3.scaleLinear().domain([4, 20]).range([innerLeft, innerRight]);
    const yMin = 0.2;
    const maxCurveSnr = Math.max(
      100,
      snr.totalSnr * 1.4,
      ...curvePts.map((p) => p.snr)
    );
    const yMax = Math.min(50000, Math.pow(10, Math.ceil(Math.log10(maxCurveSnr))));
    const yScale = d3.scaleLog().domain([yMin, yMax]).range([innerBottom, innerTop]).clamp(true);

    const linePath =
      d3
        .line<(typeof curvePts)[number]>()
        .x((d) => xScale(d.mag))
        .y((d) => yScale(Math.max(yMin, d.snr)))
        .curve(d3.curveMonotoneX)(curvePts) ?? '';

    const yTickValues = [1, 7.1, 100, 1000, 10000].filter((v) => v >= yMin && v <= yMax);
    const yTicks = yTickValues.map((v) => ({
      val: v,
      y: yScale(v),
      label: v === 7.1 ? '7.1σ' : v >= 1000 ? `${v / 1000}k` : `${v}σ`,
    }));

    return {
      innerLeft,
      innerRight,
      innerTop,
      innerBottom,
      xScale,
      yScale,
      linePath,
      yTicks,
      marginalY: yScale(MARGINAL_DETECTION_SIGMA),
      curX: xScale(Math.max(4, Math.min(20, starMag))),
      curY: yScale(Math.max(yMin, Math.min(yMax, snr.totalSnr))),
    };
  }, [snrInput, starMag, snr.totalSnr]);

  // System-wide detectability & transit probability comparison under current settings
  const systemPlanetProbs = useMemo(
    () =>
      system.planets.map((planet) => {
        const isCurrent = planet.id === selectedPlanet.id;
        const prob = evaluatePlanetTransitProbability(system, planet, instrument, {
          starMag,
          starRadiusKm: effectiveStarRadiusKm,
          planetRadiusEarth: isCurrent ? planetRadiusEarth : undefined,
          inclinationDeg: isCurrent ? inclinationDeg : undefined,
        });
        return { planet, prob };
      }),
    [
      system,
      selectedPlanet.id,
      instrument,
      starMag,
      effectiveStarRadiusKm,
      planetRadiusEarth,
      inclinationDeg,
    ]
  );

  // Noise variance percentages for stacked bar
  const noiseShares = useMemo(() => {
    const p2 = snr.photonNoisePpm * snr.photonNoisePpm;
    const s2 = snr.skyNoisePpm * snr.skyNoisePpm;
    const r2 = snr.readNoisePpm * snr.readNoisePpm;
    const f2 = snr.systematicNoisePpm * snr.systematicNoisePpm;
    const total = Math.max(1e-9, p2 + s2 + r2 + f2);
    return {
      photonPct: (p2 / total) * 100,
      skyPct: (s2 / total) * 100,
      readPct: (r2 / total) * 100,
      sysPct: (f2 / total) * 100,
    };
  }, [snr.photonNoisePpm, snr.skyNoisePpm, snr.readNoisePpm, snr.systematicNoisePpm]);

  if (!isOpen) return null;

  const isTargetModified =
    Math.abs(starMag - defaultMagInfo.apparentMag) > 0.05 ||
    Math.abs(starRadiusSolar - defaultStarRadiusSolar) > 0.02 ||
    Math.abs(planetRadiusEarth - defaultPlanetRadiusEarth) > 0.05 ||
    Math.abs(inclinationDeg - defaultInclinationDeg) > 0.05;

  const tierVisual = getTierVisual(snr.tier);
  const probVisual = getProbabilityTierVisual(transitProb.tier);

  const updateInstrumentField = <K extends keyof Omit<InstrumentParameters, 'presetId'>>(
    key: K,
    value: InstrumentParameters[K]
  ) => {
    onChangeInstrument((prev) => ({
      ...prev,
      presetId: key === 'numTransits' ? prev.presetId : 'custom',
      [key]: value,
    }));
  };

  const applyPreset = (presetId: Exclude<ObservatoryPresetId, 'custom'>) => {
    onChangeInstrument((prev) => createInstrumentFromPreset(presetId, prev.numTransits));
  };

  return (
    <div
      role="region"
      aria-label="Transit Signal-to-Noise Ratio Calculator Overlay"
      className="absolute inset-0 z-20 flex flex-col bg-[#060a14]/97 text-slate-100 overflow-hidden"
    >
      {/* Top Instrument Calibration Ribbon */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 px-5 py-3 border-b border-slate-800 bg-[#0b101d] shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <SlidersHorizontal className="w-4 h-4 text-cyan-400 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <h3 className="font-display text-sm font-semibold text-white leading-tight truncate">
              Transit SNR &amp; Probability Calculator
            </h3>
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400 truncate mt-0.5">
              <span className="text-slate-200">{system.star.name}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular text-slate-300">
                V = {starMag.toFixed(2)} · {starRadiusSolar.toFixed(2)} R☉
              </span>
              <span aria-hidden="true">·</span>
              <span className="text-cyan-300 font-medium">{selectedPlanet.name}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">
                i = {inclinationDeg.toFixed(1)}° · {planetRadiusEarth.toFixed(2)} R⊕
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Observatory Presets Segmented Control */}
          <div
            role="group"
            aria-label="Observatory presets"
            className="flex items-center gap-1 p-0.5 rounded-lg border border-slate-800 bg-[#070a12]"
          >
            {OBSERVATORY_PRESETS.map((preset) => {
              const active = instrument.presetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  title={preset.description}
                  onClick={() => applyPreset(preset.id)}
                  className={`px-2 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400 ${
                    active
                      ? 'bg-cyan-500/20 text-cyan-100 border border-cyan-400/45'
                      : 'text-slate-400 border border-transparent hover:text-slate-200'
                  }`}
                >
                  {preset.shortLabel}
                </button>
              );
            })}
          </div>

          {isTargetModified && (
            <button
              type="button"
              onClick={() => {
                setStarMag(defaultMagInfo.apparentMag);
                setStarRadiusSolar(defaultStarRadiusSolar);
                setPlanetRadiusEarth(defaultPlanetRadiusEarth);
                setInclinationDeg(defaultInclinationDeg);
              }}
              title="Restore actual star magnitude, stellar radius, planet radius, and inclination"
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-700 bg-[#070a12] text-xs font-medium text-slate-300 hover:text-white hover:border-slate-600 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              <span>Reset Target</span>
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="Return to light curve chart"
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-700 bg-[#070a12] text-xs font-medium text-slate-200 hover:text-white hover:border-slate-500 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Back to Light Curve</span>
          </button>
        </div>
      </div>

      {/* Main Asymmetric Split Console */}
      <div className="flex-1 overflow-y-auto orrery-scroll p-4 sm:p-5">
        <div className="grid grid-cols-1 lg:grid-cols-[316px_1fr] gap-4 items-start">
          {/* LEFT COLUMN: Target & Instrument Controls */}
          <div className="space-y-3">
            {/* Target Stellar & Planetary Parameters */}
            <section className="rounded-lg border border-slate-800 bg-[#0a0f1c] p-3.5 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
                <h4 className="text-xs font-semibold text-white">Target &amp; Geometry</h4>
                <span className="text-[11px] text-slate-400 font-mono-tabular">
                  {defaultMagInfo.bandLabel}
                </span>
              </div>

              {/* Host Star Magnitude Slider */}
              <div className="space-y-1">
                <div className="flex items-baseline justify-between text-xs">
                  <label htmlFor="snr-star-mag" className="text-slate-300">
                    Star Apparent Magnitude
                  </label>
                  <span className="font-mono-tabular text-cyan-300 font-medium">
                    {starMag.toFixed(2)} mag
                  </span>
                </div>
                <input
                  id="snr-star-mag"
                  type="range"
                  min={4}
                  max={20}
                  step={0.1}
                  value={starMag}
                  onChange={(e) => setStarMag(parseFloat(e.target.value))}
                  className="w-full accent-cyan-400 cursor-pointer h-1.5 bg-slate-800 rounded-lg"
                />
                <div className="flex justify-between text-[10px] font-mono-tabular text-slate-500">
                  <span>4.0 (Bright)</span>
                  <span>
                    {(snr.starElectronsPerSec >= 1e6
                      ? `${(snr.starElectronsPerSec / 1e6).toFixed(2)}M`
                      : snr.starElectronsPerSec >= 1e3
                        ? `${(snr.starElectronsPerSec / 1e3).toFixed(1)}k`
                        : snr.starElectronsPerSec.toFixed(0))}{' '}
                    e⁻/s
                  </span>
                  <span>20.0 (Faint)</span>
                </div>
                {defaultMagInfo.note && (
                  <p className="text-[10px] text-slate-400 leading-snug pt-0.5">
                    {defaultMagInfo.note}
                  </p>
                )}
              </div>

              {/* Stellar Radius Slider */}
              <div className="space-y-1 pt-1 border-t border-slate-800/60">
                <div className="flex items-baseline justify-between text-xs">
                  <label htmlFor="snr-star-radius" className="text-slate-300">
                    Stellar Radius (R★)
                  </label>
                  <span className="font-mono-tabular text-cyan-300 font-medium">
                    {starRadiusSolar.toFixed(2)} R☉
                  </span>
                </div>
                <input
                  id="snr-star-radius"
                  type="range"
                  min={0.08}
                  max={3.0}
                  step={0.02}
                  value={starRadiusSolar}
                  onChange={(e) => setStarRadiusSolar(parseFloat(e.target.value))}
                  className="w-full accent-cyan-400 cursor-pointer h-1.5 bg-slate-800 rounded-lg"
                />
                <div className="flex justify-between text-[10px] font-mono-tabular text-slate-500">
                  <span>0.08 R☉</span>
                  <span>
                    P_geom {formatProbabilityPct(transitProb.geometricProbPct)}
                  </span>
                  <span>3.0 R☉</span>
                </div>
              </div>

              {/* Orbital Inclination Slider */}
              <div className="space-y-1 pt-1 border-t border-slate-800/60">
                <div className="flex items-baseline justify-between text-xs">
                  <label htmlFor="snr-inclination" className="text-slate-300">
                    Orbital Inclination (i)
                  </label>
                  <span className="font-mono-tabular text-cyan-300 font-medium">
                    {inclinationDeg.toFixed(1)}°
                  </span>
                </div>
                <input
                  id="snr-inclination"
                  type="range"
                  min={0}
                  max={15}
                  step={0.1}
                  value={inclinationDeg}
                  onChange={(e) => setInclinationDeg(parseFloat(e.target.value))}
                  className="w-full accent-cyan-400 cursor-pointer h-1.5 bg-slate-800 rounded-lg"
                />
                <div className="flex justify-between text-[10px] font-mono-tabular text-slate-500">
                  <span>0° (Coplanar)</span>
                  <span>
                    θ_crit {transitProb.criticalInclinationDeg.toFixed(2)}° ·{' '}
                    {Math.round(transitProb.inclinationFactor * 100)}% align
                  </span>
                  <span>15°</span>
                </div>
              </div>

              {/* Planet Radius Slider */}
              <div className="space-y-1 pt-1 border-t border-slate-800/60">
                <div className="flex items-baseline justify-between text-xs">
                  <label htmlFor="snr-planet-radius" className="text-slate-300">
                    Planet Radius
                  </label>
                  <span className="font-mono-tabular text-cyan-300 font-medium">
                    {planetRadiusEarth.toFixed(2)} R⊕
                  </span>
                </div>
                <input
                  id="snr-planet-radius"
                  type="range"
                  min={0.3}
                  max={22}
                  step={0.1}
                  value={planetRadiusEarth}
                  onChange={(e) => setPlanetRadiusEarth(parseFloat(e.target.value))}
                  className="w-full accent-cyan-400 cursor-pointer h-1.5 bg-slate-800 rounded-lg"
                />
                <div className="flex justify-between text-[10px] font-mono-tabular text-slate-500">
                  <span>0.3 R⊕</span>
                  <span>
                    Depth {formatTransitDepth(snr.depthFraction)} · Rₚ/R★ {snr.radiusRatio.toFixed(4)}
                  </span>
                  <span>22 R⊕</span>
                </div>
              </div>

              {/* Stacked Transits Slider */}
              <div className="space-y-1 pt-1 border-t border-slate-800/60">
                <div className="flex items-baseline justify-between text-xs">
                  <label htmlFor="snr-num-transits" className="text-slate-300">
                    Stacked Transits (N)
                  </label>
                  <span className="font-mono-tabular text-white font-medium">
                    {instrument.numTransits} transit{instrument.numTransits === 1 ? '' : 's'}
                  </span>
                </div>
                <input
                  id="snr-num-transits"
                  type="range"
                  min={1}
                  max={50}
                  step={1}
                  value={instrument.numTransits}
                  onChange={(e) =>
                    updateInstrumentField('numTransits', parseInt(e.target.value, 10))
                  }
                  className="w-full accent-cyan-400 cursor-pointer h-1.5 bg-slate-800 rounded-lg"
                />
                <div className="flex justify-between text-[10px] font-mono-tabular text-slate-500">
                  <span>1</span>
                  <span>
                    √N gain = ×{Math.sqrt(instrument.numTransits).toFixed(2)} · T₁₄{' '}
                    {formatTransitDuration(effectiveDurationHours)}
                  </span>
                  <span>50</span>
                </div>
              </div>
            </section>

            {/* Instrument Optical & Detector Parameters */}
            <section className="rounded-lg border border-slate-800 bg-[#0a0f1c] p-3.5 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
                <h4 className="text-xs font-semibold text-white">Instrument Parameters</h4>
                <span className="text-[11px] font-mono-tabular text-slate-400">
                  {instrument.presetId === 'custom'
                    ? 'Custom Optics'
                    : OBSERVATORY_PRESETS.find((p) => p.id === instrument.presetId)?.name}
                </span>
              </div>

              {/* Telescope Aperture */}
              <div className="space-y-1">
                <div className="flex items-baseline justify-between text-xs">
                  <label htmlFor="snr-aperture" className="text-slate-300">
                    Aperture Diameter
                  </label>
                  <span className="font-mono-tabular text-white font-medium">
                    {instrument.apertureM.toFixed(2)} m
                  </span>
                </div>
                <input
                  id="snr-aperture"
                  type="range"
                  min={0.1}
                  max={10}
                  step={0.05}
                  value={instrument.apertureM}
                  onChange={(e) =>
                    updateInstrumentField('apertureM', parseFloat(e.target.value))
                  }
                  className="w-full accent-cyan-400 cursor-pointer h-1.5 bg-slate-800 rounded-lg"
                />
                <div className="flex justify-between text-[10px] font-mono-tabular text-slate-500">
                  <span>0.10 m</span>
                  <span>
                    Area {(Math.PI * (instrument.apertureM / 2) ** 2).toFixed(2)} m²
                  </span>
                  <span>10.0 m</span>
                </div>
              </div>

              {/* Optical Throughput & QE */}
              <div className="space-y-1">
                <div className="flex items-baseline justify-between text-xs">
                  <label htmlFor="snr-throughput" className="text-slate-300">
                    Throughput / Quantum Eff.
                  </label>
                  <span className="font-mono-tabular text-white font-medium">
                    {Math.round(instrument.throughput * 100)}%
                  </span>
                </div>
                <input
                  id="snr-throughput"
                  type="range"
                  min={0.1}
                  max={0.95}
                  step={0.01}
                  value={instrument.throughput}
                  onChange={(e) =>
                    updateInstrumentField('throughput', parseFloat(e.target.value))
                  }
                  className="w-full accent-cyan-400 cursor-pointer h-1.5 bg-slate-800 rounded-lg"
                />
              </div>

              {/* Exposure Cadence */}
              <div className="space-y-1">
                <div className="flex items-baseline justify-between text-xs">
                  <label htmlFor="snr-exposure" className="text-slate-300">
                    Exposure Cadence
                  </label>
                  <span className="font-mono-tabular text-white font-medium">
                    {instrument.exposureSec} s
                  </span>
                </div>
                <input
                  id="snr-exposure"
                  type="range"
                  min={10}
                  max={1800}
                  step={10}
                  value={instrument.exposureSec}
                  onChange={(e) =>
                    updateInstrumentField('exposureSec', parseInt(e.target.value, 10))
                  }
                  className="w-full accent-cyan-400 cursor-pointer h-1.5 bg-slate-800 rounded-lg"
                />
                <div className="flex justify-between text-[10px] font-mono-tabular text-slate-500">
                  <span>10 s</span>
                  <span>{Math.round(snr.exposuresPerTransit)} frames / transit</span>
                  <span>1800 s</span>
                </div>
              </div>

              {/* Systematic / Scintillation Floor */}
              <div className="space-y-1">
                <div className="flex items-baseline justify-between text-xs">
                  <label htmlFor="snr-sys-floor" className="text-slate-300">
                    Instrument Noise Floor
                  </label>
                  <span className="font-mono-tabular text-amber-300 font-medium">
                    {instrument.systematicFloorPpm} ppm
                  </span>
                </div>
                <input
                  id="snr-sys-floor"
                  type="range"
                  min={5}
                  max={1500}
                  step={5}
                  value={instrument.systematicFloorPpm}
                  onChange={(e) =>
                    updateInstrumentField('systematicFloorPpm', parseInt(e.target.value, 10))
                  }
                  className="w-full accent-amber-400 cursor-pointer h-1.5 bg-slate-800 rounded-lg"
                />
              </div>

              {/* Read Noise & Sky Background compact 2-col sliders */}
              <div className="grid grid-cols-2 gap-3 pt-1 border-t border-slate-800/60">
                <div className="space-y-1">
                  <div className="flex items-baseline justify-between text-[11px]">
                    <label htmlFor="snr-read-noise" className="text-slate-400">
                      Read Noise
                    </label>
                    <span className="font-mono-tabular text-slate-200">
                      {instrument.readNoiseE.toFixed(1)} e⁻
                    </span>
                  </div>
                  <input
                    id="snr-read-noise"
                    type="range"
                    min={0}
                    max={25}
                    step={0.5}
                    value={instrument.readNoiseE}
                    onChange={(e) =>
                      updateInstrumentField('readNoiseE', parseFloat(e.target.value))
                    }
                    className="w-full accent-cyan-400 cursor-pointer h-1.5 bg-slate-800 rounded-lg"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-baseline justify-between text-[11px]">
                    <label htmlFor="snr-sky-bg" className="text-slate-400">
                      Sky Bg
                    </label>
                    <span className="font-mono-tabular text-slate-200">
                      {Math.round(instrument.skyBackgroundEPerSec)} e⁻/s
                    </span>
                  </div>
                  <input
                    id="snr-sky-bg"
                    type="range"
                    min={0}
                    max={500}
                    step={5}
                    value={instrument.skyBackgroundEPerSec}
                    onChange={(e) =>
                      updateInstrumentField('skyBackgroundEPerSec', parseFloat(e.target.value))
                    }
                    className="w-full accent-cyan-400 cursor-pointer h-1.5 bg-slate-800 rounded-lg"
                  />
                </div>
              </div>
            </section>
          </div>

          {/* RIGHT COLUMN: Detectability Telemetry, Transit Probability, Charts & Noise Budget */}
          <div className="space-y-3.5 min-w-0">
            {/* 4-Cell Detectability Telemetry Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 border border-slate-800 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-800 bg-[#0a0f1c]">
              <div className="px-3.5 py-3">
                <div className="text-[11px] font-medium text-slate-400">
                  Total Transit SNR
                </div>
                <div className="mt-1 flex items-baseline gap-1.5">
                  <span className={`font-mono-tabular text-2xl font-semibold ${tierVisual.textClass}`}>
                    {formatSnrValue(snr.totalSnr)}
                  </span>
                </div>
                <div className={`mt-0.5 text-[11px] font-medium ${tierVisual.textClass}`}>
                  {tierVisual.glyph} {tierVisual.shortLabel}
                </div>
              </div>

              <div className="px-3.5 py-3">
                <div className="text-[11px] font-medium text-slate-400">
                  Single-Transit SNR₁
                </div>
                <div className="mt-1 font-mono-tabular text-2xl font-semibold text-white">
                  {formatSnrValue(snr.singleTransitSnr)}
                </div>
                <div className="mt-0.5 text-[11px] font-mono-tabular text-slate-400">
                  Noise {formatNoisePpm(snr.totalSingleTransitNoisePpm)}
                </div>
              </div>

              <div className="px-3.5 py-3">
                <div className="text-[11px] font-medium text-slate-400">
                  Min Radius (7.1σ)
                </div>
                <div className="mt-1 flex items-baseline gap-1">
                  <span className="font-mono-tabular text-2xl font-semibold text-white">
                    {snr.minDetectableRadiusEarth < 100
                      ? snr.minDetectableRadiusEarth.toFixed(2)
                      : '>99'}
                  </span>
                  <span className="text-xs font-mono-tabular text-slate-400">R⊕</span>
                </div>
                <div className="mt-0.5 text-[11px] font-mono-tabular text-slate-400">
                  Target {planetRadiusEarth.toFixed(2)} R⊕
                </div>
              </div>

              <div className="px-3.5 py-3">
                <div className="text-[11px] font-medium text-slate-400">
                  Transits for 7.1σ
                </div>
                <div className="mt-1 font-mono-tabular text-2xl font-semibold text-white">
                  {snr.transitsForDetection === null ? '>9999' : snr.transitsForDetection}
                </div>
                <div className="mt-0.5 text-[11px] font-mono-tabular text-slate-400">
                  Stacked {formatNoisePpm(snr.stackedNoisePpm)}
                </div>
              </div>
            </div>

            {/* Transit Probability 3-Factor Breakdown Strip */}
            <div className="rounded-lg border border-slate-800 bg-[#0a0f1c] px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-800/80">
                <div className="flex items-baseline gap-2.5">
                  <span className="text-xs font-semibold text-slate-200">
                    Transit Probability Score
                  </span>
                  <span className={`font-mono-tabular text-lg font-semibold ${probVisual.textClass}`}>
                    {transitProb.score}
                    <span className="text-xs font-normal text-slate-400">/100</span>
                  </span>
                  <span className={`text-xs font-medium ${probVisual.textClass}`}>
                    {probVisual.glyph} {probVisual.shortLabel}
                  </span>
                </div>
                <span className="text-[11px] font-mono-tabular text-slate-400">
                  Effective Detection Prob. {formatProbabilityPct(transitProb.effectiveDetectionProbPct)}
                </span>
              </div>

              <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-slate-400">Geometric (R★/a)</span>
                  <span className="font-mono-tabular text-slate-200">
                    {formatProbabilityPct(transitProb.geometricProbPct)}{' '}
                    <span className="text-[10px] text-slate-400">
                      (θ_crit {transitProb.criticalInclinationDeg.toFixed(1)}°)
                    </span>
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-slate-400">Inclination Align</span>
                  <span className="font-mono-tabular text-slate-200">
                    {Math.round(transitProb.inclinationFactor * 100)}%{' '}
                    <span className="text-[10px] text-slate-400">
                      (i = {inclinationDeg.toFixed(1)}°)
                    </span>
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-slate-400">Noise Recovery</span>
                  <span className="font-mono-tabular text-slate-200">
                    {Math.round(transitProb.detectionCompletenessPct)}%{' '}
                    <span className="text-[10px] text-slate-400">
                      ({instrument.systematicFloorPpm} ppm)
                    </span>
                  </span>
                </div>
              </div>
            </div>

            {/* Dual Scientific Charts: Simulated Noisy Transit + SNR vs Magnitude */}
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
              {/* Chart 1: Simulated Noisy Phase-Folded Observation */}
              <div className="rounded-lg border border-slate-800 bg-[#060912] p-3">
                <div className="flex items-baseline justify-between gap-2 mb-1.5">
                  <h4 className="text-xs font-semibold text-slate-200">
                    Simulated Transit Observation
                  </h4>
                  <span className="text-[10px] font-mono-tabular text-slate-400">
                    {instrument.numTransits}× folded · ±1σ scatter
                  </span>
                </div>
                <svg
                  viewBox={`0 0 ${SIM_W} ${SIM_H}`}
                  className="w-full h-auto select-none"
                  role="img"
                  aria-label={`Simulated noisy transit observation for ${selectedPlanet.name} at SNR ${formatSnrValue(snr.totalSnr)}`}
                >
                  {/* ±1σ noise band around baseline */}
                  <rect
                    x={simChart.innerLeft}
                    y={Math.min(simChart.bandTopY, simChart.bandBottomY)}
                    width={simChart.innerRight - simChart.innerLeft}
                    height={Math.max(1, Math.abs(simChart.bandBottomY - simChart.bandTopY))}
                    fill="#94a3b8"
                    fillOpacity={0.12}
                  />

                  {/* Horizontal reference lines */}
                  {simChart.yTicks.map((t, i) => (
                    <g key={i}>
                      <line
                        x1={simChart.innerLeft}
                        x2={simChart.innerRight}
                        y1={t.y}
                        y2={t.y}
                        stroke={i === 0 ? '#334155' : '#1e293b'}
                        strokeDasharray="3 3"
                      />
                      <text
                        x={simChart.innerLeft - 6}
                        y={t.y + 3}
                        textAnchor="end"
                        fill="#94a3b8"
                        fontSize={9}
                        className="font-mono-tabular"
                      >
                        {t.label}
                      </text>
                    </g>
                  ))}

                  {/* Synthetic noisy photometric data points */}
                  {simChart.samples.map((pt, i) => (
                    <circle
                      key={i}
                      cx={simChart.xScale(pt.phaseNorm)}
                      cy={simChart.yScale(pt.observedFlux)}
                      r={2.1}
                      fill={Math.abs(pt.phaseNorm) <= 1 ? '#22d3ee' : '#94a3b8'}
                      fillOpacity={Math.abs(pt.phaseNorm) <= 1 ? 0.85 : 0.45}
                    />
                  ))}

                  {/* True theoretical transit curve */}
                  <path
                    d={simChart.modelLine}
                    fill="none"
                    stroke="#f8fafc"
                    strokeWidth={1.6}
                    strokeOpacity={0.9}
                  />

                  {/* X-axis baseline & contact labels */}
                  <line
                    x1={simChart.innerLeft}
                    x2={simChart.innerRight}
                    y1={simChart.innerBottom}
                    y2={simChart.innerBottom}
                    stroke="#334155"
                  />
                  {[
                    { p: -1, label: 'T₁' },
                    { p: 0, label: 'Mid' },
                    { p: 1, label: 'T₄' },
                  ].map((tick) => (
                    <text
                      key={tick.label}
                      x={simChart.xScale(tick.p)}
                      y={simChart.innerBottom + 14}
                      textAnchor="middle"
                      fill="#94a3b8"
                      fontSize={9}
                      className="font-mono-tabular"
                    >
                      {tick.label}
                    </text>
                  ))}
                </svg>
              </div>

              {/* Chart 2: SNR vs Host Star Apparent Magnitude */}
              <div className="rounded-lg border border-slate-800 bg-[#060912] p-3">
                <div className="flex items-baseline justify-between gap-2 mb-1.5">
                  <h4 className="text-xs font-semibold text-slate-200">
                    SNR vs. Star Magnitude
                  </h4>
                  <span className="text-[10px] font-mono-tabular text-slate-400">
                    Kepler 7.1σ threshold
                  </span>
                </div>
                <svg
                  viewBox={`0 0 ${MAG_W} ${MAG_H}`}
                  className="w-full h-auto select-none"
                  role="img"
                  aria-label="Signal to noise sensitivity curve from magnitude 4 to 20"
                >
                  {/* Y gridlines */}
                  {magChart.yTicks.map((t, i) => (
                    <g key={i}>
                      <line
                        x1={magChart.innerLeft}
                        x2={magChart.innerRight}
                        y1={t.y}
                        y2={t.y}
                        stroke={t.val === 7.1 ? '#22d3ee' : '#1e293b'}
                        strokeOpacity={t.val === 7.1 ? 0.65 : 1}
                        strokeDasharray={t.val === 7.1 ? '4 3' : '2 4'}
                      />
                      <text
                        x={magChart.innerLeft - 6}
                        y={t.y + 3}
                        textAnchor="end"
                        fill={t.val === 7.1 ? '#67e8f9' : '#94a3b8'}
                        fontSize={9}
                        className="font-mono-tabular"
                      >
                        {t.label}
                      </text>
                    </g>
                  ))}

                  {/* 3σ Marginal reference line */}
                  <line
                    x1={magChart.innerLeft}
                    x2={magChart.innerRight}
                    y1={magChart.marginalY}
                    y2={magChart.marginalY}
                    stroke="#f59e0b"
                    strokeOpacity={0.45}
                    strokeDasharray="2 3"
                  />

                  {/* Sensitivity curve */}
                  <path
                    d={magChart.linePath}
                    fill="none"
                    stroke="#38bdf8"
                    strokeWidth={2}
                    strokeLinejoin="round"
                  />

                  {/* Active star magnitude crosshair */}
                  <line
                    x1={magChart.curX}
                    x2={magChart.curX}
                    y1={magChart.innerTop}
                    y2={magChart.innerBottom}
                    stroke="#fbbf24"
                    strokeOpacity={0.55}
                    strokeDasharray="3 2"
                  />
                  <circle
                    cx={magChart.curX}
                    cy={magChart.curY}
                    r={4}
                    fill="#fbbf24"
                    stroke="#060912"
                    strokeWidth={1.5}
                  />

                  {/* X-axis ticks (Mag 4..20) */}
                  <line
                    x1={magChart.innerLeft}
                    x2={magChart.innerRight}
                    y1={magChart.innerBottom}
                    y2={magChart.innerBottom}
                    stroke="#334155"
                  />
                  {[4, 8, 12, 16, 20].map((m) => (
                    <text
                      key={m}
                      x={magChart.xScale(m)}
                      y={magChart.innerBottom + 14}
                      textAnchor="middle"
                      fill="#94a3b8"
                      fontSize={9}
                      className="font-mono-tabular"
                    >
                      {m}m
                    </text>
                  ))}
                </svg>
              </div>
            </div>

            {/* Photometric Noise Variance Budget */}
            <div className="rounded-lg border border-slate-800 bg-[#0a0f1c] p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-200">
                  1-Transit Photometric Noise Budget
                </span>
                <span className="font-mono-tabular text-[11px] text-cyan-300">
                  {formatNoiseRegimeLabel(snr.dominantNoise)}
                </span>
              </div>

              {/* Stacked Variance Proportion Bar */}
              <div
                className="h-2 w-full rounded bg-slate-900 overflow-hidden flex"
                aria-hidden="true"
              >
                <div
                  style={{ width: `${noiseShares.photonPct}%` }}
                  className="bg-cyan-400 h-full"
                />
                <div
                  style={{ width: `${noiseShares.skyPct}%` }}
                  className="bg-indigo-400 h-full"
                />
                <div
                  style={{ width: `${noiseShares.readPct}%` }}
                  className="bg-fuchsia-400 h-full"
                />
                <div
                  style={{ width: `${noiseShares.sysPct}%` }}
                  className="bg-amber-400 h-full"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono-tabular">
                <div className="flex items-center justify-between gap-1 text-slate-300">
                  <span className="text-cyan-300">Photon</span>
                  <span>{formatNoisePpm(snr.photonNoisePpm)}</span>
                </div>
                <div className="flex items-center justify-between gap-1 text-slate-300">
                  <span className="text-indigo-300">Sky Bg</span>
                  <span>{formatNoisePpm(snr.skyNoisePpm)}</span>
                </div>
                <div className="flex items-center justify-between gap-1 text-slate-300">
                  <span className="text-fuchsia-300">Read</span>
                  <span>{formatNoisePpm(snr.readNoisePpm)}</span>
                </div>
                <div className="flex items-center justify-between gap-1 text-slate-300">
                  <span className="text-amber-300">Systematic</span>
                  <span>{formatNoisePpm(snr.systematicNoisePpm)}</span>
                </div>
              </div>
            </div>

            {/* Active System Planet Detectability & Probability Matrix */}
            <div className="rounded-lg border border-slate-800 bg-[#0a0f1c] overflow-hidden">
              <div className="flex items-center justify-between px-3.5 py-2 border-b border-slate-800">
                <span className="text-xs font-semibold text-slate-200">
                  {system.name} Detectability Summary ({instrument.numTransits}× transits)
                </span>
                <span className="text-[11px] text-slate-400">
                  Click any planet to inspect
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-800/80 text-[10px] text-slate-400">
                      <th className="py-1.5 pl-3.5 pr-2">Planet</th>
                      <th className="py-1.5 px-2 text-right">Incl.</th>
                      <th className="py-1.5 px-2 text-right">Depth</th>
                      <th className="py-1.5 px-2 text-right">SNR</th>
                      <th className="py-1.5 px-2 text-right">Transit Prob.</th>
                      <th className="py-1.5 pl-2 pr-3.5 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {systemPlanetProbs.map(({ planet, prob }) => {
                      const isSel = planet.id === selectedPlanet.id;
                      const vis = getTierVisual(prob.snr.tier);
                      const pVis = getProbabilityTierVisual(prob.tier);
                      const incDisp = isSel ? inclinationDeg : planet.inclinationDeg;
                      return (
                        <tr
                          key={planet.id}
                          onClick={() => onSelectPlanet(planet.id)}
                          className={`cursor-pointer transition-colors ${
                            isSel
                              ? 'bg-cyan-500/12 text-white'
                              : 'hover:bg-slate-800/40 text-slate-300'
                          }`}
                        >
                          <td className="py-1.5 pl-3.5 pr-2 font-medium whitespace-nowrap">
                            {planet.name}
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono-tabular text-slate-300">
                            {incDisp.toFixed(1)}°
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono-tabular text-slate-300">
                            {formatTransitDepthPpm(prob.snr.depthFraction)}
                          </td>
                          <td
                            className={`py-1.5 px-2 text-right font-mono-tabular font-semibold ${vis.textClass}`}
                          >
                            {formatSnrValue(prob.snr.totalSnr)}
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono-tabular whitespace-nowrap">
                            <span className={`font-semibold ${pVis.textClass}`}>
                              {prob.score}/100
                            </span>
                            <span className="text-[10px] text-slate-400 ml-1">
                              ({formatProbabilityPct(prob.geometricProbPct)})
                            </span>
                          </td>
                          <td
                            className={`py-1.5 pl-2 pr-3.5 text-right text-[11px] whitespace-nowrap ${vis.textClass}`}
                          >
                            {vis.glyph} {vis.shortLabel}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
