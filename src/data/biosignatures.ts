import {
  computeHabitabilityProfile,
  HabitabilityProfile,
} from './habitability';
import { CelestialBodyData, StarSystemData } from './systems';

export type BiosignatureRegime =
  | 'strong-disequilibrium'
  | 'archean-methanogenic'
  | 'photochemical-caution'
  | 'reducing-envelope'
  | 'tenuous-abiotic';

export type GasSpeciesId = 'O2' | 'CH4' | 'H2O' | 'CO2' | 'O3' | 'N2O' | 'CO';

export interface AtmosphericGasIndicator {
  id: GasSpeciesId;
  formula: string;
  name: string;
  mixingRatioPpm: number;
  log10Ppm: number;
  earthBaselinePpm: number;
  role: 'biosignature-oxidant' | 'biosignature-reductant' | 'biosignature-proxy' | 'habitability-solvent' | 'greenhouse-context' | 'anti-biosignature';
  primaryBandsMicron: string;
  colorHex: string;
}

export interface SpectrumPoint {
  wavelengthUm: number;
  depthPpm: number;
  dominantSpecies: GasSpeciesId | 'continuum';
}

export interface SpectralBandMarker {
  species: GasSpeciesId;
  formula: string;
  wavelengthUm: number;
  colorHex: string;
}

export interface ExoplanetBiosignatureProfile {
  systemId: string;
  systemName: string;
  systemShortLabel: string;
  planet: CelestialBodyData;
  habitability: HabitabilityProfile;
  regime: BiosignatureRegime;
  regimeLabel: string;
  gases: AtmosphericGasIndicator[];
  gasById: Record<GasSpeciesId, AtmosphericGasIndicator>;
  /** Volume mixing ratio CH4 / O2 (dimensionless) */
  ch4ToO2Ratio: number;
  /** log10(CH4 / O2) for log-space plotting */
  log10Ch4ToO2: number;
  /** 0-100 thermodynamic O2 + CH4 / CO2 + CH4 disequilibrium score */
  disequilibriumIndex: number;
  /** 0-100 abiotic false-positive risk (UV photolysis, desiccation, CO buildup) */
  abioticFalsePositivePct: number;
  falsePositiveDriver: string;
  /** Atmospheric pressure scale height H = kT / (mu * m_p * g) in km */
  scaleHeightKm: number;
  /** Mean molecular weight (amu) of modeled bulk atmosphere */
  meanMolecularWeightAmu: number;
  /** Estimated peak 5-scale-height transit spectral signal in ppm */
  peakTransitSignalPpm: number;
  /** Atmospheric retention score 0-100 (escape velocity vs thermal/XUV loss) */
  retentionPct: number;
  /** 0-100 photochemical CH4 survival boost (elevated around M-dwarfs with lower NUV) */
  ch4LifetimeFactor: number;
  /** Concise empirical interpretation note */
  interpretation: string;
}

export const EARTH_GAS_BASELINES_PPM: Record<GasSpeciesId, number> = {
  O2: 209500,
  CH4: 1.9,
  H2O: 10000,
  CO2: 420,
  O3: 0.6,
  N2O: 0.33,
  CO: 0.1,
};

export const BIOSIGNATURE_SPECTRAL_BANDS: readonly SpectralBandMarker[] = [
  { species: 'O2', formula: 'O₂', wavelengthUm: 0.76, colorHex: '#38bdf8' },
  { species: 'H2O', formula: 'H₂O', wavelengthUm: 1.4, colorHex: '#60a5fa' },
  { species: 'CH4', formula: 'CH₄', wavelengthUm: 2.3, colorHex: '#34d399' },
  { species: 'CH4', formula: 'CH₄', wavelengthUm: 3.3, colorHex: '#34d399' },
  { species: 'CO2', formula: 'CO₂', wavelengthUm: 4.3, colorHex: '#f59e0b' },
  { species: 'H2O', formula: 'H₂O', wavelengthUm: 6.3, colorHex: '#60a5fa' },
  { species: 'CH4', formula: 'CH₄', wavelengthUm: 7.7, colorHex: '#34d399' },
  { species: 'O3', formula: 'O₃', wavelengthUm: 9.6, colorHex: '#a78bfa' },
];

const SPECIES_META: Record<
  GasSpeciesId,
  {
    formula: string;
    name: string;
    role: AtmosphericGasIndicator['role'];
    primaryBandsMicron: string;
    colorHex: string;
  }
> = {
  O2: {
    formula: 'O₂',
    name: 'Molecular Oxygen',
    role: 'biosignature-oxidant',
    primaryBandsMicron: '0.76, 1.27 μm',
    colorHex: '#38bdf8',
  },
  CH4: {
    formula: 'CH₄',
    name: 'Methane',
    role: 'biosignature-reductant',
    primaryBandsMicron: '1.65, 2.3, 3.3, 7.7 μm',
    colorHex: '#34d399',
  },
  O3: {
    formula: 'O₃',
    name: 'Ozone (O₂ Photochemical Proxy)',
    role: 'biosignature-proxy',
    primaryBandsMicron: '0.25, 9.6 μm',
    colorHex: '#a78bfa',
  },
  H2O: {
    formula: 'H₂O',
    name: 'Water Vapor',
    role: 'habitability-solvent',
    primaryBandsMicron: '0.94, 1.4, 1.9, 6.3 μm',
    colorHex: '#60a5fa',
  },
  CO2: {
    formula: 'CO₂',
    name: 'Carbon Dioxide',
    role: 'greenhouse-context',
    primaryBandsMicron: '2.0, 4.3, 15.0 μm',
    colorHex: '#f59e0b',
  },
  N2O: {
    formula: 'N₂O',
    name: 'Nitrous Oxide',
    role: 'biosignature-proxy',
    primaryBandsMicron: '4.5, 7.8 μm',
    colorHex: '#2dd4bf',
  },
  CO: {
    formula: 'CO',
    name: 'Carbon Monoxide (Abiotic Flag)',
    role: 'anti-biosignature',
    primaryBandsMicron: '2.35, 4.67 μm',
    colorHex: '#fb7185',
  },
};

const GAS_ORDER: readonly GasSpeciesId[] = ['O2', 'CH4', 'O3', 'H2O', 'CO2', 'N2O', 'CO'];

const SOLAR_RADIUS_KM = 696340;
const BOLTZMANN_K = 1.380649e-23;
const PROTON_MASS_KG = 1.6726219e-27;
const EARTH_GRAVITY_MS2 = 9.80665;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function estimateStarRadiusKm(system: StarSystemData): number {
  if (system.star.radiusKm > 0) return system.star.radiusKm;
  // Stefan-Boltzmann fallback from luminosity and temperature
  const tRatio = Math.max(0.25, system.starTempK / 5772);
  const rSolar = Math.sqrt(Math.max(1e-5, system.starLuminositySolar)) / (tRatio * tRatio);
  return rSolar * SOLAR_RADIUS_KM;
}

/**
 * Evaluates potential atmospheric bio-signature indicators (CH4/O2 ratio,
 * thermodynamic disequilibrium, abiotic false-positive risk, and scale-height
 * spectral detectability) for a planet based on its habitability metadata.
 */
export function computeExoplanetBiosignatureProfile(
  system: StarSystemData,
  planet: CelestialBodyData
): ExoplanetBiosignatureProfile {
  const hab = computeHabitabilityProfile(system, planet);
  const tempK = Math.max(30, planet.meanTempK);
  const gMs2 = Math.max(0.5, planet.gravityG * EARTH_GRAVITY_MS2);
  const isGasOrIce =
    planet.kind === 'gas-giant' ||
    planet.kind === 'ice-giant' ||
    planet.kind === 'hot-jupiter';

  // Atmospheric retention proxy based on escape velocity vs insolation-driven thermal/XUV escape
  const xuvStress =
    hab.starSpectralClass === 'M'
      ? Math.pow(Math.max(0.05, hab.insolationEarth), 0.55) * 1.35
      : Math.pow(Math.max(0.05, hab.insolationEarth), 0.42);
  const rawRetention = isGasOrIce
    ? 98
    : clamp(
        (hab.escapeVelocityEarth / Math.max(0.25, Math.sqrt(tempK / 288) * Math.pow(xuvStress, 0.28))) *
          72,
        4,
        99
      );
  const atmoHint = planet.atmosphereOpacity ?? (isGasOrIce ? 0.6 : 0.12);
  const retentionPct = Math.round(clamp(rawRetention * (0.75 + Math.min(0.4, atmoHint)), 3, 99));

  // M-dwarf stars emit lower NUV relative to FUV, dramatically extending CH4 photochemical lifetime
  const ch4LifetimeFactor =
    hab.starSpectralClass === 'M'
      ? Number(clamp(4.5 + (3800 - system.starTempK) / 260, 3.0, 12.0).toFixed(1))
      : hab.starSpectralClass === 'K'
        ? 2.2
        : 1.0;

  let ppm: Record<GasSpeciesId, number>;
  let meanMolecularWeightAmu = 29.0;
  let regime: BiosignatureRegime = 'tenuous-abiotic';
  let regimeLabel = 'Tenuous / Abiotic';
  let falsePositiveDriver = 'Low volatile inventory';

  if (planet.id === 'earth') {
    // Exact Modern Earth empirical baseline reference
    ppm = { ...EARTH_GAS_BASELINES_PPM };
    meanMolecularWeightAmu = 28.97;
    regime = 'strong-disequilibrium';
    regimeLabel = 'Oxygenic Biosignature (Reference)';
    falsePositiveDriver = 'Minimal (biogenic flux verified)';
  } else if (isGasOrIce) {
    // H2/He-dominated reducing envelope (no biogenic O2 disequilibrium)
    meanMolecularWeightAmu = planet.kind === 'ice-giant' ? 2.65 : 2.32;
    const hotFactor = clamp((tempK - 700) / 800, 0, 1);
    // Above ~1000 K thermochemical equilibrium shifts CH4 -> CO + H2O
    const ch4Ppm =
      planet.kind === 'ice-giant'
        ? 18500
        : Math.max(12, 3400 * (1 - hotFactor * 0.94));
    const coPpm = 8 + hotFactor * 1450;
    const h2oPpm = 420 + (1 - hotFactor * 0.4) * 1600;
    const co2Ppm = 2.5 + hotFactor * 85;
    ppm = {
      O2: 0.0005,
      CH4: ch4Ppm,
      O3: 0.0001,
      H2O: h2oPpm,
      CO2: co2Ppm,
      N2O: 0.0002,
      CO: coPpm,
    };
    regime = 'reducing-envelope';
    regimeLabel =
      hab.inConservativeHZ
        ? 'H₂/He Envelope (Exomoon Host)'
        : planet.kind === 'hot-jupiter'
          ? 'Thermochemical Hot Envelope'
          : 'Reducing Giant Envelope';
    falsePositiveDriver =
      tempK > 900 ? 'Thermochemical CO/H₂O equilibrium' : 'Primordial H₂/He CH₄ chemistry';
  } else if (hab.tier === 'earth-like' || (hab.inConservativeHZ && hab.isRocky)) {
    // Temperate rocky HZ exoplanets: habitability-driven biogenic potential
    // Temperature peak near 250–300 K for liquid water + active biosphere
    const tempWindow = Math.exp(-Math.pow((tempK - 274) / 54, 2));
    const hzCenter = Math.exp(-Math.pow((hab.hzPositionNorm - 0.45) / 0.55, 2));
    const retentionFactor = clamp(retentionPct / 75, 0.25, 1.15);
    const bioPotential = clamp(
      hab.esi * (0.45 + 0.35 * tempWindow + 0.2 * hzCenter) * retentionFactor,
      0.15,
      1.0
    );

    // Outer-HZ cooler worlds (e.g. Kepler-186 f, TRAPPIST-1 g) retain denser CO2 greenhouse & Archean-like CH4
    const outerHzCool = clamp((245 - tempK) / 65, 0, 1);
    const o2Ppm = clamp(
      1800 + Math.pow(bioPotential, 1.8) * 195000 * (1 - outerHzCool * 0.68),
      850,
      235000
    );
    // M-dwarf photochemical shielding sustains higher steady-state CH4 alongside O2
    const ch4Ppm = clamp(
      (1.2 + bioPotential * 14.5 + outerHzCool * 65) * Math.pow(ch4LifetimeFactor, 0.72),
      0.8,
      950
    );
    const o3Ppm = clamp(0.18 + Math.pow(o2Ppm / 209500, 0.45) * 1.45 * (hab.starSpectralClass === 'M' ? 1.25 : 1.0), 0.05, 3.2);
    const h2oPpm = clamp(
      650 + Math.pow(tempWindow, 1.4) * 16500 * (planet.hasClouds ? 1.15 : 0.85),
      180,
      28000
    );
    const co2Ppm = clamp(
      380 + outerHzCool * 24000 + Math.max(0, hab.hzPositionNorm - 0.5) * 12000,
      250,
      65000
    );
    const n2oPpm = clamp(0.08 + bioPotential * 0.65 * Math.pow(ch4LifetimeFactor, 0.35), 0.02, 2.4);
    // Abiotic CO rises if M-dwarf flare photolysis outpaces biological drawdown
    const coPpm = clamp(
      0.08 + (hab.starSpectralClass === 'M' ? 1.8 : 0.12) * (1.2 - bioPotential * 0.65),
      0.05,
      24
    );

    meanMolecularWeightAmu = 28.5 + outerHzCool * 4.5;
    ppm = { O2: o2Ppm, CH4: ch4Ppm, O3: o3Ppm, H2O: h2oPpm, CO2: co2Ppm, N2O: n2oPpm, CO: coPpm };

    if (o2Ppm >= 25000 && ch4Ppm >= 1.5) {
      regime = 'strong-disequilibrium';
      regimeLabel = 'Strong O₂/CH₄ Disequilibrium';
      falsePositiveDriver =
        hab.starSpectralClass === 'M'
          ? 'Moderate M-dwarf FUV photolysis'
          : 'Low abiotic O₂ risk';
    } else {
      regime = 'archean-methanogenic';
      regimeLabel = 'CO₂/CH₄ Methanogenic Candidate';
      falsePositiveDriver =
        outerHzCool > 0.45
          ? 'CO₂ greenhouse & geological serpentinization'
          : 'M-dwarf photochemical CO/O₂ buildup';
    }
  } else if (hab.inOptimisticHZ && hab.isRocky) {
    // Inner/outer HZ edge rocky worlds (e.g. TRAPPIST-1 d warm edge, Kepler-186 e, Mars)
    const isWarmEdge = tempK >= 280;
    const isColdEdge = tempK < 230;
    meanMolecularWeightAmu = isColdEdge ? 42.5 : 34.0;
    if (isWarmEdge) {
      // Moist/runaway greenhouse edge: H2O photolysis can accumulate abiotic O2 + CO!
      const o2Ppm = clamp(14000 + hab.esi * 48000, 4000, 92000);
      const ch4Ppm = clamp(0.35 + hab.esi * 2.4 * Math.sqrt(ch4LifetimeFactor), 0.1, 12);
      const h2oPpm = clamp(9500 + (tempK - 280) * 620, 4000, 95000);
      const co2Ppm = clamp(4500 + (tempK - 280) * 320, 1200, 85000);
      const coPpm = clamp(35 + (hab.starSpectralClass === 'M' ? 140 : 28), 12, 420);
      ppm = {
        O2: o2Ppm,
        CH4: ch4Ppm,
        O3: clamp(0.22 + (o2Ppm / 100000) * 0.7, 0.05, 1.5),
        H2O: h2oPpm,
        CO2: co2Ppm,
        N2O: clamp(0.03 + hab.esi * 0.08, 0.01, 0.18),
        CO: coPpm,
      };
      regime = 'photochemical-caution';
      regimeLabel = 'Photochemical O₂ False-Positive Zone';
      falsePositiveDriver = 'H₂O photolysis & moist-greenhouse H escape';
    } else {
      // Cold outer edge (Mars / TRAPPIST-1 h analog)
      const o2Ppm = clamp(420 + hab.esi * 1800, 120, 3200);
      const ch4Ppm = clamp(0.04 + hab.esi * 0.85, 0.01, 4.5);
      ppm = {
        O2: o2Ppm,
        CH4: ch4Ppm,
        O3: 0.03,
        H2O: clamp(90 + hab.esi * 350, 25, 950),
        CO2: 880000,
        N2O: 0.008,
        CO: clamp(650 + (hab.starSpectralClass === 'M' ? 500 : 120), 180, 2600),
      };
      regime = 'tenuous-abiotic';
      regimeLabel = 'Cold CO₂-Dominated Edge';
      falsePositiveDriver = 'CO₂ UV photolysis (CO + O₂ abiotic pair)';
    }
  } else {
    // Outside HZ rocky/super-earth (Venus, Mercury, TRAPPIST-1 b/c, 55 Cancri e, Kepler-186 b-d)
    const isHotDense = tempK > 500 && retentionPct >= 35;
    meanMolecularWeightAmu = isHotDense ? 43.5 : 38.0;
    const o2Ppm = isHotDense ? 18 : clamp(4 + (hab.starSpectralClass === 'M' ? 280 : 12), 1, 900);
    const ch4Ppm = isHotDense ? 0.004 : 0.015;
    const co2Ppm = isHotDense ? 945000 : tempK > 420 ? 12000 : 620000;
    const coPpm = isHotDense ? 420 : clamp(95 + (tempK > 350 ? 280 : 40), 20, 1800);
    ppm = {
      O2: o2Ppm,
      CH4: ch4Ppm,
      O3: 0.004,
      H2O: isHotDense ? 22 : clamp(12 + Math.max(0, 360 - tempK) * 0.5, 2, 180),
      CO2: co2Ppm,
      N2O: 0.001,
      CO: coPpm,
    };
    regime = 'tenuous-abiotic';
    regimeLabel =
      tempK > 1200
        ? 'Silicate Vapor / Lava World'
        : isHotDense
          ? 'Runaway CO₂ Greenhouse'
          : 'Desiccated / Stripped World';
    falsePositiveDriver =
      tempK > 500
        ? 'Thermal desiccation & CO₂ photolysis'
        : 'High XUV stripping / low volatile budget';
  }

  // CH4 / O2 mixing ratio
  const ch4ToO2Ratio = ppm.CH4 / Math.max(1e-6, ppm.O2);
  const log10Ch4ToO2 = Math.log10(Math.max(1e-12, ch4ToO2Ratio));

  // Thermodynamic Disequilibrium Score (0–100):
  // Rewards simultaneous coexistence of O2/O3 (oxidant) AND CH4 (reductant),
  // or CO2 + CH4 with low CO (Archean-type), penalized by high abiotic CO and non-rocky envelopes.
  let disequilibriumIndex = 0;
  if (!isGasOrIce) {
    // O2+CH4 pair strength: even ~1–2 ppm CH4 in an O2-rich (>1000 ppm) atmosphere represents extreme disequilibrium
    const o2Score = clamp((Math.log10(Math.max(0.01, ppm.O2)) - 1.5) / 3.8, 0, 1);
    const ch4Score = clamp((Math.log10(Math.max(0.001, ppm.CH4)) + 2.0) / 2.6, 0, 1);
    const o2Ch4Pair = Math.sqrt(o2Score * ch4Score);

    // Archean CO2+CH4 pair (requires abundant CO2 + CH4 while CO stays low)
    const co2Score = clamp((Math.log10(Math.max(1, ppm.CO2)) - 2.0) / 3.0, 0, 1);
    const lowCoFactor = clamp(1 - Math.log10(Math.max(0.1, ppm.CO / Math.max(0.05, ppm.CH4))) / 3.0, 0.1, 1);
    const archeanPair = Math.sqrt(co2Score * ch4Score) * lowCoFactor * 0.68;

    // Solvent & retention gate
    const h2oGate = clamp((Math.log10(Math.max(1, ppm.H2O)) - 1.0) / 3.0, 0.15, 1);
    const rawScore = Math.max(o2Ch4Pair, archeanPair) * h2oGate * (0.35 + 0.65 * hab.esi);
    disequilibriumIndex = Math.round(clamp(rawScore * 100, 1, 99));
  } else {
    // Giant planets have thermochemical CH4 but negligible biogenic O2 disequilibrium
    disequilibriumIndex = Math.round(clamp(hab.inConservativeHZ ? 12 : 4, 1, 15));
  }

  // Abiotic false-positive probability (0–100%)
  let abioticFalsePositivePct: number;
  if (planet.id === 'earth') {
    abioticFalsePositivePct = 4;
  } else if (isGasOrIce) {
    abioticFalsePositivePct = 94;
  } else {
    const coToCh4Stress = clamp(
      (Math.log10(Math.max(1e-3, ppm.CO / Math.max(1e-4, ppm.CH4))) + 1.2) * 22,
      0,
      55
    );
    const uvStress =
      hab.starSpectralClass === 'M'
        ? clamp(16 + Math.max(0, hab.insolationEarth - 0.6) * 26, 12, 48)
        : clamp(6 + Math.max(0, hab.insolationEarth - 1.1) * 24, 4, 42);
    const retentionPenalty = clamp((55 - retentionPct) * 0.65, 0, 32);
    const hzRelief = hab.inConservativeHZ && hab.isRocky ? -10 : 8;
    abioticFalsePositivePct = Math.round(
      clamp(coToCh4Stress + uvStress + retentionPenalty + hzRelief, 6, 97)
    );
  }

  // Real atmospheric pressure scale height H = kT / (mu * m_p * g) in km
  const scaleHeightKm = Number(
    ((BOLTZMANN_K * tempK) / (meanMolecularWeightAmu * PROTON_MASS_KG * gMs2) / 1000).toFixed(2)
  );
  const starRadiusKm = estimateStarRadiusKm(system);
  // 5-scale-height transmission spectroscopy feature amplitude in ppm
  const peakTransitSignalPpm = Number(
    clamp(
      ((2 * planet.radiusKm * (5 * scaleHeightKm)) / (starRadiusKm * starRadiusKm)) * 1e6,
      0.05,
      6500
    ).toFixed(1)
  );

  const gases: AtmosphericGasIndicator[] = GAS_ORDER.map((id) => {
    const meta = SPECIES_META[id];
    const mixingRatioPpm = ppm[id];
    return {
      id,
      formula: meta.formula,
      name: meta.name,
      mixingRatioPpm,
      log10Ppm: Math.log10(Math.max(1e-6, mixingRatioPpm)),
      earthBaselinePpm: EARTH_GAS_BASELINES_PPM[id],
      role: meta.role,
      primaryBandsMicron: meta.primaryBandsMicron,
      colorHex: meta.colorHex,
    };
  });

  const gasById = gases.reduce(
    (acc, g) => {
      acc[g.id] = g;
      return acc;
    },
    {} as Record<GasSpeciesId, AtmosphericGasIndicator>
  );

  // Empirical astrobiological summary
  let interpretation: string;
  if (planet.id === 'earth') {
    interpretation =
      'Modern Earth benchmark: biogenic O₂ (20.95%) and CH₄ (1.9 ppm) coexist far from thermodynamic equilibrium with negligible CO.';
  } else if (regime === 'strong-disequilibrium') {
    interpretation = `Rocky HZ world (ESI ${hab.esi.toFixed(2)}): simultaneous O₂ and CH₄ (${formatRatioCompact(ch4ToO2Ratio)}) indicates strong redox disequilibrium${hab.starSpectralClass === 'M' ? '; M-dwarf UV extends CH₄ lifetime ×' + ch4LifetimeFactor.toFixed(1) : ''}.`;
  } else if (regime === 'archean-methanogenic') {
    interpretation = `Outer/temperate HZ candidate: elevated CO₂ + CH₄ with low CO favors an Archean-analog methanogenic signature over pure O₂.`;
  } else if (regime === 'photochemical-caution') {
    interpretation = `Warm HZ-edge insolation (${hab.insolationEarth.toFixed(2)} S⊕): elevated O₂ paired with high CO (${formatPpm(ppm.CO)}) warns of abiotic H₂O/CO₂ photolysis.`;
  } else if (regime === 'reducing-envelope') {
    interpretation =
      hab.inConservativeHZ
        ? `Temperate H₂/He giant (${tempK} K): CH₄ is primordial/thermochemical; search for rocky exomoons rather than host-envelope O₂.`
        : `H₂/He envelope dominated by thermochemical CH₄/CO/H₂O; lacks oxidizing-reducing biogenic disequilibrium.`;
  } else {
    interpretation = `Outside liquid-water equilibrium (${tempK} K): tenuous or CO₂-photolyzed atmosphere with minimal CH₄/O₂ biosignature signal.`;
  }

  return {
    systemId: system.id,
    systemName: system.name,
    systemShortLabel: system.shortLabel,
    planet,
    habitability: hab,
    regime,
    regimeLabel,
    gases,
    gasById,
    ch4ToO2Ratio,
    log10Ch4ToO2,
    disequilibriumIndex,
    abioticFalsePositivePct,
    falsePositiveDriver,
    scaleHeightKm,
    meanMolecularWeightAmu,
    peakTransitSignalPpm,
    retentionPct,
    ch4LifetimeFactor,
    interpretation,
  };
}

export function buildSystemBiosignatureProfiles(
  system: StarSystemData
): ExoplanetBiosignatureProfile[] {
  return system.planets.map((planet) =>
    computeExoplanetBiosignatureProfile(system, planet)
  );
}

export function buildCatalogBiosignatureProfiles(
  systems: readonly StarSystemData[]
): ExoplanetBiosignatureProfile[] {
  const all: ExoplanetBiosignatureProfile[] = [];
  for (const sys of systems) {
    for (const planet of sys.planets) {
      all.push(computeExoplanetBiosignatureProfile(sys, planet));
    }
  }
  return all.sort((a, b) => {
    if (b.disequilibriumIndex !== a.disequilibriumIndex) {
      return b.disequilibriumIndex - a.disequilibriumIndex;
    }
    return b.habitability.esi - a.habitability.esi;
  });
}

/**
 * Generates a synthetic transmission absorption spectrum (0.6 – 12.0 μm) scaled
 * by the planet's atmospheric scale height & molecular mixing ratios so users can
 * inspect overlapping O2, H2O, CH4, CO2, and O3 absorption features.
 */
export function buildSyntheticTransmissionSpectrum(
  profile: ExoplanetBiosignatureProfile,
  sampleCount = 96
): SpectrumPoint[] {
  const count = Math.max(24, sampleCount);
  const minLog = Math.log10(0.6);
  const maxLog = Math.log10(12.0);
  const scaleBase = Math.max(1.5, profile.peakTransitSignalPpm);

  const bands: Array<{
    species: GasSpeciesId;
    centerUm: number;
    widthLog: number;
    strength: number;
  }> = [
    { species: 'O2', centerUm: 0.76, widthLog: 0.022, strength: 0.78 },
    { species: 'O2', centerUm: 1.27, widthLog: 0.026, strength: 0.52 },
    { species: 'H2O', centerUm: 0.94, widthLog: 0.028, strength: 0.45 },
    { species: 'H2O', centerUm: 1.4, widthLog: 0.036, strength: 0.76 },
    { species: 'H2O', centerUm: 1.9, widthLog: 0.038, strength: 0.82 },
    { species: 'H2O', centerUm: 6.3, widthLog: 0.055, strength: 0.92 },
    { species: 'CH4', centerUm: 1.65, widthLog: 0.028, strength: 0.54 },
    { species: 'CH4', centerUm: 2.3, widthLog: 0.032, strength: 0.78 },
    { species: 'CH4', centerUm: 3.3, widthLog: 0.038, strength: 0.95 },
    { species: 'CH4', centerUm: 7.7, widthLog: 0.044, strength: 0.88 },
    { species: 'CO2', centerUm: 2.0, widthLog: 0.024, strength: 0.48 },
    { species: 'CO2', centerUm: 4.3, widthLog: 0.034, strength: 1.0 },
    { species: 'CO', centerUm: 4.67, widthLog: 0.024, strength: 0.72 },
    { species: 'O3', centerUm: 9.6, widthLog: 0.042, strength: 0.92 },
    { species: 'N2O', centerUm: 7.8, widthLog: 0.022, strength: 0.42 },
  ];

  // Log-saturated optical-depth weights for each gas species
  const gasWeight = (id: GasSpeciesId): number => {
    const ppmVal = profile.gasById[id].mixingRatioPpm;
    if (id === 'O3' || id === 'N2O') {
      return clamp((Math.log10(Math.max(1e-4, ppmVal)) + 2.4) / 2.9, 0, 1);
    }
    if (id === 'CH4' || id === 'CO') {
      return clamp((Math.log10(Math.max(1e-4, ppmVal)) + 1.8) / 4.2, 0, 1);
    }
    return clamp((Math.log10(Math.max(1e-3, ppmVal)) + 0.5) / 5.5, 0, 1);
  };

  const weights: Record<GasSpeciesId, number> = {
    O2: gasWeight('O2'),
    CH4: gasWeight('CH4'),
    H2O: gasWeight('H2O'),
    CO2: gasWeight('CO2'),
    O3: gasWeight('O3'),
    N2O: gasWeight('N2O'),
    CO: gasWeight('CO'),
  };

  const points: SpectrumPoint[] = new Array(count);
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const logW = minLog + t * (maxLog - minLog);
    const wavelengthUm = Math.pow(10, logW);

    // Subtle Rayleigh scattering slope in optical/NIR (<1.2 um)
    const rayleigh = Math.pow(Math.max(0.6, wavelengthUm) / 0.6, -2.2) * 0.14;
    let totalFeature = rayleigh;
    let bestContrib = 0.06;
    let dominantSpecies: GasSpeciesId | 'continuum' = 'continuum';

    for (let b = 0; b < bands.length; b++) {
      const band = bands[b];
      const w = weights[band.species];
      if (w <= 0.01) continue;
      const dLog = (logW - Math.log10(band.centerUm)) / band.widthLog;
      const contrib = w * band.strength * Math.exp(-0.5 * dLog * dLog);
      totalFeature += contrib;
      if (contrib > bestContrib) {
        bestContrib = contrib;
        dominantSpecies = band.species;
      }
    }

    const depthPpm = Number((scaleBase * Math.min(1.45, totalFeature)).toFixed(2));
    points[i] = { wavelengthUm, depthPpm, dominantSpecies };
  }

  return points;
}

export function formatPpm(ppm: number): string {
  if (!Number.isFinite(ppm) || ppm <= 0) return '0 ppm';
  if (ppm >= 10000) {
    const pct = ppm / 10000;
    return `${(Math.round(pct * 100) / 100).toFixed(pct >= 50 ? 1 : 2)}%`;
  }
  if (ppm >= 100) return `${ppm.toFixed(0)} ppm`;
  if (ppm >= 1) return `${ppm.toFixed(1)} ppm`;
  if (ppm >= 0.01) return `${ppm.toFixed(2)} ppm`;
  if (ppm >= 0.001) return `${(ppm * 1000).toFixed(1)} ppb`;
  return `${(ppm * 1000).toFixed(2)} ppb`;
}

export function formatRatioCompact(ratio: number): string {
  if (!Number.isFinite(ratio) || ratio <= 0) return '—';
  if (ratio >= 1000) return `${ratio.toExponential(1)}`;
  if (ratio >= 10) return `${ratio.toFixed(1)}`;
  if (ratio >= 0.01) return `${ratio.toFixed(3)}`;
  const exp = Math.floor(Math.log10(ratio));
  const mant = ratio / Math.pow(10, exp);
  return `${mant.toFixed(1)}×10^${exp}`;
}
