import * as d3 from 'd3';
import { CelestialBodyData, StarSystemData } from './systems';

export type AtmosphericGasKey =
  | 'n2'
  | 'o2'
  | 'co2'
  | 'h2'
  | 'he'
  | 'ch4'
  | 'h2o'
  | 'co'
  | 'ar'
  | 'so2'
  | 'trace';

export interface AtmosphericGasDatum {
  key: AtmosphericGasKey;
  label: string;
  formula: string;
  percent: number;
  colorHex: string;
  role: string;
}

export interface AtmosphericCompositionProfile {
  bodyId: string;
  bodyName: string;
  systemName: string;
  basis: string;
  pressureEstimate: string;
  regimeLabel: string;
  dominantGas: AtmosphericGasDatum;
  gases: AtmosphericGasDatum[];
  summary: string;
}

interface RawAtmosphereEntry {
  gases: Partial<Record<AtmosphericGasKey, number>>;
  basis: string;
  pressureEstimate: string;
  regimeLabel: string;
  summary: string;
  roleOverrides?: Partial<Record<AtmosphericGasKey, string>>;
}

const GAS_META: Record<
  AtmosphericGasKey,
  { label: string; formula: string; colorHex: string; defaultRole: string }
> = {
  n2: {
    label: 'Nitrogen',
    formula: 'N₂',
    colorHex: '#38bdf8',
    defaultRole: 'Inert background pressure buffer stabilizing surface temperatures and liquid volatiles',
  },
  o2: {
    label: 'Oxygen',
    formula: 'O₂',
    colorHex: '#34d399',
    defaultRole: 'Reactive diatomic oxygen produced via photolysis or photosynthetic biospheres',
  },
  co2: {
    label: 'Carbon Dioxide',
    formula: 'CO₂',
    colorHex: '#f59e0b',
    defaultRole: 'Infrared-absorbing greenhouse gas governing radiative heat trapping and carbonate cycles',
  },
  h2: {
    label: 'Hydrogen',
    formula: 'H₂',
    colorHex: '#a78bfa',
    defaultRole: 'Primordial light-gas envelope inherited from the protoplanetary nebula or stellar plasma',
  },
  he: {
    label: 'Helium',
    formula: 'He',
    colorHex: '#818cf8',
    defaultRole: 'Chemically inert noble gas co-accreted with primordial hydrogen in giants and stars',
  },
  ch4: {
    label: 'Methane',
    formula: 'CH₄',
    colorHex: '#22d3ee',
    defaultRole: 'Strong greenhouse hydrocarbon absorbing red optical light and driving photochemical hazes',
  },
  h2o: {
    label: 'Water Vapor',
    formula: 'H₂O',
    colorHex: '#60a5fa',
    defaultRole: 'Condensable vapor forming cloud decks, hydrological cycles, or high-altitude steam layers',
  },
  co: {
    label: 'Carbon Monoxide',
    formula: 'CO',
    colorHex: '#fb7185',
    defaultRole: 'High-temperature carbon-bearing gas from magma outgassing or hot-Jupiter photochemistry',
  },
  ar: {
    label: 'Argon',
    formula: 'Ar',
    colorHex: '#94a3b8',
    defaultRole: 'Radiogenic noble gas accumulated from potassium-40 decay in planetary crusts',
  },
  so2: {
    label: 'Sulfur Species',
    formula: 'SO₂ · H₂S',
    colorHex: '#facc15',
    defaultRole: 'Volcanic and photochemical sulfur gases generating reflective aerosol clouds',
  },
  trace: {
    label: 'Trace / Other',
    formula: 'Na · NH₃ · Ne',
    colorHex: '#cbd5e1',
    defaultRole: 'Minor alkali vapors, ammonia clouds, noble gases, and refractory mineral aerosols',
  },
};

/**
 * Curated estimated atmospheric gas compositions (% by volume / molar mixing ratio,
 * normalized to 100%) grounded in NASA planetary fact sheets and JWST/HST exoplanet spectroscopy.
 */
const BODY_ATMOSPHERES: Record<string, RawAtmosphereEntry> = {
  // --- Solar System ---
  sol: {
    gases: { h2: 73.5, he: 24.9, o2: 0.8, trace: 0.8 },
    basis: 'Photospheric Spectroscopy',
    pressureEstimate: '~0.1 bar (photosphere)',
    regimeLabel: 'Ionized Stellar Plasma',
    summary:
      'G2V solar photosphere dominated by atomic and ionized hydrogen and helium, with ~1.6% heavier elements including oxygen, carbon, neon, and iron.',
    roleOverrides: {
      h2: 'Atomic and ionized hydrogen plasma fueling core proton-proton fusion',
      o2: 'Atomic oxygen and carbon-nitrogen-oxygen opacity species',
    },
  },
  mercury: {
    gases: { o2: 42.0, trace: 29.0, h2: 22.0, he: 6.0, ar: 1.0 },
    basis: 'MESSENGER Exosphere Data',
    pressureEstimate: '~10⁻¹⁴ bar',
    regimeLabel: 'Surface-Bound Exosphere',
    summary:
      'Ultra-thin collisionless exosphere continuously replenished by solar-wind sputtering and micrometeoroid vaporization of sodium, oxygen, and hydrogen.',
    roleOverrides: {
      trace: 'Sputtered sodium (~29%) and potassium atoms forming a resonant anti-sunward tail',
    },
  },
  venus: {
    gases: { co2: 96.5, n2: 3.45, so2: 0.05 },
    basis: 'Venera / Pioneer / Akatsuki',
    pressureEstimate: '92 bar',
    regimeLabel: 'Supercritical CO₂ Greenhouse',
    summary:
      'Crushing supercritical carbon dioxide atmosphere shrouded in global sulfuric-acid clouds, driving a 737 K runaway greenhouse surface.',
  },
  earth: {
    gases: { n2: 78.08, o2: 20.95, ar: 0.93, co2: 0.04 },
    basis: 'Dry Air Standard (NASA)',
    pressureEstimate: '1.013 bar',
    regimeLabel: 'Temperate N₂–O₂ Biosphere',
    summary:
      'Nitrogen-buffered biosphere atmosphere enriched in biogenic free oxygen, with variable ~0.25–4% water vapor and trace CO₂ regulating liquid oceans.',
  },
  mars: {
    gases: { co2: 95.32, n2: 2.6, ar: 1.9, o2: 0.12, co: 0.06 },
    basis: 'Curiosity SAM / Viking',
    pressureEstimate: '0.006 bar',
    regimeLabel: 'Thin Arid CO₂ Envelope',
    summary:
      'Tenuous carbon dioxide atmosphere (~0.6% of Earth sea-level pressure) undergoing seasonal CO₂ condensation onto the winter polar caps.',
  },
  jupiter: {
    gases: { h2: 89.8, he: 9.8, ch4: 0.3, trace: 0.1 },
    basis: 'Galileo Probe / Juno',
    pressureEstimate: '>1,000 bar (deep)',
    regimeLabel: 'Deep H₂/He Gas Envelope',
    summary:
      'Deep primordial hydrogen-helium atmosphere layered with ammonia, ammonium hydrosulfide, and water-ice cloud decks driven by banded zonal jets.',
    roleOverrides: {
      trace: 'Ammonia (NH₃), water vapor, phosphine & hydrocarbon cloud aerosols',
    },
  },
  saturn: {
    gases: { h2: 96.3, he: 3.25, ch4: 0.45 },
    basis: 'Cassini CIRS / Voyager',
    pressureEstimate: '>1,000 bar (deep)',
    regimeLabel: 'Helium-Depleted H₂/He Giant',
    summary:
      'Hydrogen-rich upper atmosphere slightly depleted in helium due to deep helium rainout, topped by golden ammonia haze and a north-polar hexagon.',
  },
  uranus: {
    gases: { h2: 82.5, he: 15.2, ch4: 2.3 },
    basis: 'Voyager 2 / Keck NIR',
    pressureEstimate: '>1,000 bar (deep)',
    regimeLabel: 'Methane-Tinted Ice Giant',
    summary:
      'Cold hydrogen-helium upper envelope enriched to ~2.3% methane, which strongly absorbs red wavelengths to produce its pale cyan hue.',
  },
  neptune: {
    gases: { h2: 80.0, he: 18.5, ch4: 1.5 },
    basis: 'Voyager 2 / JWST NIRCam',
    pressureEstimate: '>1,000 bar (deep)',
    regimeLabel: 'Active Methane Ice Giant',
    summary:
      'Dynamic hydrogen-helium-methane atmosphere powered by internal heat flux, driving the fastest sustained planetary winds (~2,100 km/h) in the Solar System.',
  },

  // --- TRAPPIST-1 ---
  'trappist-star': {
    gases: { h2: 73.8, he: 24.8, h2o: 0.8, trace: 0.6 },
    basis: 'M8V Spectral Model',
    pressureEstimate: 'Photosphere (2,566 K)',
    regimeLabel: 'Ultra-Cool Red Dwarf',
    summary:
      'Cool enough in its upper photosphere for molecular water vapor, TiO, and metal hydride absorption bands alongside dominant hydrogen and helium.',
  },
  'trappist-b': {
    gases: { o2: 46.0, so2: 24.0, co2: 18.0, trace: 12.0 },
    basis: 'JWST MIRI 15 µm Constraint',
    pressureEstimate: '<0.001 bar (bare rock)',
    regimeLabel: 'Stripped / Mineral Exosphere',
    summary:
      'JWST thermal emission rules out a thick CO₂ atmosphere; any residual gas is limited to an ultra-thin sputtered mineral and volcanic exosphere.',
    roleOverrides: {
      trace: 'Vaporized silicate (SiO), sodium, and potassium exospheric species',
    },
  },
  'trappist-c': {
    gases: { o2: 56.0, co2: 24.0, n2: 15.0, so2: 5.0 },
    basis: 'JWST MIRI 15 µm Constraint',
    pressureEstimate: '<0.1 bar (est.)',
    regimeLabel: 'Tenuous O₂–CO₂ Envelope',
    summary:
      'JWST MIRI observations exclude a dense Venus-like CO₂ atmosphere, favoring bare rock or a thin oxygen-dominated desiccated remnant.',
  },
  'trappist-d': {
    gases: { n2: 50.0, h2o: 26.0, co2: 18.0, o2: 6.0 },
    basis: 'Inner-HZ Atmospheric Model',
    pressureEstimate: '0.5–2 bar (est.)',
    regimeLabel: 'Moist Greenhouse Candidate',
    summary:
      'Positioned near the inner habitable-zone boundary; modeled with a nitrogen-CO₂ background carrying substantial dayside water vapor and cloud cover.',
  },
  'trappist-e': {
    gases: { n2: 68.0, co2: 18.0, o2: 10.0, h2o: 3.0, ch4: 1.0 },
    basis: 'Temperate HZ Exoplanet Model',
    pressureEstimate: '1–3 bar (est.)',
    regimeLabel: 'Temperate Habitable Candidate',
    summary:
      'Top TRAPPIST-1 habitable-zone target; 3D climate models favor an N₂-dominated atmosphere with moderate CO₂ warming supporting a dayside liquid ocean.',
  },
  'trappist-f': {
    gases: { co2: 54.0, n2: 36.0, h2o: 6.0, ch4: 4.0 },
    basis: 'Outer-HZ Greenhouse Model',
    pressureEstimate: '2–8 bar (est.)',
    regimeLabel: 'CO₂-Warmed Ocean/Ice World',
    summary:
      'Receives ~38% of Earth insolation; a multi-bar CO₂–N₂ greenhouse atmosphere could maintain liquid water beneath persistent substellar clouds.',
  },
  'trappist-g': {
    gases: { co2: 48.0, n2: 34.0, h2o: 10.0, h2: 5.0, ch4: 3.0 },
    basis: 'Volatile-Rich Terrestrial Model',
    pressureEstimate: '5–20 bar (est.)',
    regimeLabel: 'Dense Volatile Greenhouse',
    summary:
      'Higher surface gravity (~1.06 g) aids retention of a thicker CO₂–N₂ envelope potentially supplemented by trace primordial H₂ and methane.',
  },
  'trappist-h': {
    gases: { n2: 84.0, ch4: 11.0, co: 4.0, ar: 1.0 },
    basis: 'Cryogenic Outer-World Model',
    pressureEstimate: '0.05–1 bar (est.)',
    regimeLabel: 'Cryogenic N₂–CH₄ Envelope',
    summary:
      'Beyond the snow line at ~173 K, CO₂ freezes onto the surface, leaving a cold Titan-like nitrogen atmosphere laced with methane and carbon monoxide.',
  },

  // --- Kepler-186 ---
  'kepler186-star': {
    gases: { h2: 74.2, he: 24.8, trace: 1.0 },
    basis: 'M1V Spectral Model',
    pressureEstimate: 'Photosphere (3,755 K)',
    regimeLabel: 'Red Dwarf Plasma',
    summary:
      'Slightly metal-poor M1V dwarf photosphere overwhelmingly composed of hydrogen and helium with molecular TiO absorption features.',
  },
  'kepler186-b': {
    gases: { co2: 46.0, so2: 28.0, co: 18.0, trace: 8.0 },
    basis: 'Irradiated Rocky Model',
    pressureEstimate: '<0.05 bar (est.)',
    regimeLabel: 'Photo-Evaporated Volcanic',
    summary:
      'Close-in tidally locked world stripped of light volatiles, sustaining at most a thin volcanic CO₂–SO₂–CO outgassing layer.',
  },
  'kepler186-c': {
    gases: { co2: 74.0, n2: 16.0, so2: 6.0, co: 4.0 },
    basis: 'Hot Terrestrial Model',
    pressureEstimate: '1–15 bar (est.)',
    regimeLabel: 'Hot CO₂ Greenhouse',
    summary:
      'Intense M-dwarf irradiation favors a desiccated, Venus-like carbon dioxide atmosphere mixed with nitrogen and volcanic sulfur species.',
  },
  'kepler186-d': {
    gases: { h2: 46.0, h2o: 22.0, co2: 16.0, he: 10.0, ch4: 6.0 },
    basis: 'Super-Earth Volatile Model',
    pressureEstimate: '10–100 bar (est.)',
    regimeLabel: 'H₂-Enriched Sub-Neptune',
    summary:
      'Larger radius (~1.40 R⊕) places Kepler-186 d near the rocky/volatile transition, consistent with a retained H₂/He and steam-rich envelope.',
  },
  'kepler186-e': {
    gases: { co2: 64.0, n2: 28.0, h2o: 5.0, ar: 3.0 },
    basis: 'Warm Terrestrial Model',
    pressureEstimate: '1–5 bar (est.)',
    regimeLabel: 'Warm CO₂–N₂ Atmosphere',
    summary:
      'Moderately irradiated rocky world modeled with a carbon-dioxide-rich greenhouse moderated by background nitrogen.',
  },
  'kepler186-f': {
    gases: { n2: 56.0, co2: 34.0, o2: 6.0, h2o: 3.0, ar: 1.0 },
    basis: 'Outer-HZ Climate Model',
    pressureEstimate: '1–5 bar (est.)',
    regimeLabel: 'Habitable-Zone N₂–CO₂',
    summary:
      'First Earth-sized habitable-zone exoplanet; climate models show a 1–5 bar N₂–CO₂ atmosphere raises surface temperatures comfortably above freezing.',
  },

  // --- 55 Cancri ---
  'cancri55-star': {
    gases: { h2: 71.8, he: 25.6, o2: 1.3, trace: 1.3 },
    basis: 'High-Metallicity G8V',
    pressureEstimate: 'Photosphere (5,172 K)',
    regimeLabel: 'Metal-Rich Dwarf Plasma',
    summary:
      'Super-solar metallicity (~2× Sol) yellow-orange dwarf photosphere composed of H/He plasma enriched in carbon, oxygen, and refractory metals.',
  },
  'cancri-e': {
    gases: { co: 52.0, co2: 34.0, so2: 8.0, trace: 6.0 },
    basis: 'JWST NIRCam / MIRI 2024',
    pressureEstimate: '1–10 bar (est.)',
    regimeLabel: 'Magma-Outgassed Secondary',
    summary:
      'JWST thermal phase-curve measurements indicate a volatile secondary atmosphere rich in CO and CO₂ continuously outgassed from a global dayside magma ocean.',
    roleOverrides: {
      trace: 'Vaporized silicate (SiO), sodium, and calcium rock-vapor species above magma',
    },
  },
  'cancri-b': {
    gases: { h2: 84.5, he: 13.5, h2o: 1.1, co: 0.6, ch4: 0.3 },
    basis: 'Hot Jupiter Atmospheric Model',
    pressureEstimate: '>1,000 bar (deep)',
    regimeLabel: 'Irradiated H₂/He Giant',
    summary:
      'Tidally heated hot Jupiter dominated by molecular hydrogen and helium with elevated water vapor and carbon monoxide from its metal-rich host star.',
  },
  'cancri-c': {
    gases: { h2: 83.0, he: 14.5, h2o: 1.4, ch4: 0.7, co: 0.4 },
    basis: 'Warm Saturn Model',
    pressureEstimate: '>1,000 bar (deep)',
    regimeLabel: 'Warm H₂/He/H₂O Giant',
    summary:
      'Warm Saturn-mass giant with a metal-enriched hydrogen-helium atmosphere hosting deep water-vapor and methane-bearing cloud layers.',
  },
  'cancri-f': {
    gases: { h2: 81.5, he: 15.0, h2o: 2.0, ch4: 1.0, trace: 0.5 },
    basis: 'Habitable-Zone Giant Model',
    pressureEstimate: '>1,000 bar (deep)',
    regimeLabel: 'Temperate Water-Cloud Giant',
    summary:
      'Orbiting inside 55 Cancri’s habitable zone, this Saturn-class world is modeled with bright liquid-water clouds suspended in an H₂/He/CH₄ envelope.',
  },
  'cancri-d': {
    gases: { h2: 86.0, he: 13.2, ch4: 0.5, trace: 0.3 },
    basis: 'Cold Super-Jupiter Model',
    pressureEstimate: '>1,000 bar (deep)',
    regimeLabel: 'Cold Metallic-Core Giant',
    summary:
      'Massive outer gas giant dominated by deep compressed hydrogen and helium beneath cold ammonia and methane cloud decks.',
  },

  // --- HD 189733 ---
  'hd189733-star': {
    gases: { h2: 73.4, he: 25.0, trace: 1.6 },
    basis: 'K1–K2V Spectral Model',
    pressureEstimate: 'Photosphere (5,050 K)',
    regimeLabel: 'Active K-Dwarf Plasma',
    summary:
      'Magnetically active K-dwarf photosphere dominated by hydrogen and helium plasma driving strong XUV wind erosion on its hot Jupiter.',
  },
  'hd189733-b': {
    gases: { h2: 83.2, he: 14.2, h2o: 1.2, co: 0.7, co2: 0.4, so2: 0.3 },
    basis: 'JWST NIRCam / HST Transmission',
    pressureEstimate: '>1,000 bar (deep)',
    regimeLabel: 'Cobalt Silicate-Cloud Giant',
    summary:
      'Benchmark transiting hot Jupiter with JWST-confirmed H₂O, CO₂, CO, and H₂S embedded in a supersonic H₂/He envelope scattered deep cobalt-blue by glassy silicate hazes.',
    roleOverrides: {
      so2: 'JWST-confirmed hydrogen sulfide (H₂S) & photochemical sulfur species',
    },
  },
};

function getFallbackAtmosphere(body: CelestialBodyData): RawAtmosphereEntry {
  switch (body.kind) {
    case 'star':
      return {
        gases: { h2: 73.5, he: 25.0, trace: 1.5 },
        basis: 'Stellar Atmospheric Model',
        pressureEstimate: 'Photosphere',
        regimeLabel: 'Stellar Plasma',
        summary: 'Main-sequence stellar photosphere dominated by hydrogen and helium plasma.',
      };
    case 'gas-giant':
    case 'hot-jupiter':
      return {
        gases: { h2: 85.0, he: 13.5, h2o: 0.8, ch4: 0.4, co: 0.3 },
        basis: 'Gas Giant Atmospheric Model',
        pressureEstimate: '>1,000 bar (deep)',
        regimeLabel: 'H₂/He Gas Envelope',
        summary: 'Primordial hydrogen and helium envelope with trace water vapor, methane, and carbon monoxide.',
      };
    case 'ice-giant':
      return {
        gases: { h2: 81.0, he: 17.0, ch4: 2.0 },
        basis: 'Ice Giant Atmospheric Model',
        pressureEstimate: '>1,000 bar (deep)',
        regimeLabel: 'H₂/He/CH₄ Envelope',
        summary: 'Hydrogen-helium upper atmosphere enriched in methane haze.',
      };
    case 'super-earth':
      return {
        gases: { n2: 42.0, co2: 34.0, h2o: 14.0, h2: 10.0 },
        basis: 'Super-Earth Atmospheric Model',
        pressureEstimate: '2–20 bar (est.)',
        regimeLabel: 'Volatile Secondary Envelope',
        summary: 'Secondary volatile atmosphere blending nitrogen, carbon dioxide, water vapor, and residual hydrogen.',
      };
    case 'terrestrial':
    default:
      return {
        gases: { n2: 60.0, co2: 32.0, o2: 5.0, ar: 3.0 },
        basis: 'Terrestrial Atmospheric Model',
        pressureEstimate: '0.5–3 bar (est.)',
        regimeLabel: 'Rocky N₂–CO₂ Envelope',
        summary: 'Secondary rocky-world atmosphere dominated by volcanic nitrogen and carbon dioxide.',
      };
  }
}

export function getAtmosphericCompositionProfile(
  body: CelestialBodyData,
  system: StarSystemData
): AtmosphericCompositionProfile {
  const raw = BODY_ATMOSPHERES[body.id] ?? getFallbackAtmosphere(body);
  const entries = (Object.entries(raw.gases) as Array<[AtmosphericGasKey, number]>).filter(
    ([, val]) => Number.isFinite(val) && val > 0
  );
  const total = entries.reduce((sum, [, val]) => sum + val, 0);
  const normFactor = total > 0 ? 100 / total : 1;

  const gases: AtmosphericGasDatum[] = entries
    .map(([key, val]) => {
      const meta = GAS_META[key];
      return {
        key,
        label: meta.label,
        formula: meta.formula,
        percent: Number((val * normFactor).toFixed(2)),
        colorHex: meta.colorHex,
        role: raw.roleOverrides?.[key] ?? meta.defaultRole,
      };
    })
    .sort((a, b) => b.percent - a.percent);

  const dominantGas = gases[0];

  return {
    bodyId: body.id,
    bodyName: body.name,
    systemName: system.name,
    basis: raw.basis,
    pressureEstimate: raw.pressureEstimate,
    regimeLabel: raw.regimeLabel,
    dominantGas,
    gases,
    summary: raw.summary,
  };
}

export interface D3AtmospherePieSlice {
  gas: AtmosphericGasDatum;
  index: number;
  startAngle: number;
  endAngle: number;
  midAngle: number;
  path: string;
  hoverPath: string;
  centroidX: number;
  centroidY: number;
  showInlineLabel: boolean;
}

export interface D3AtmospherePieChartGeometry {
  width: number;
  height: number;
  centerX: number;
  centerY: number;
  innerRadius: number;
  outerRadius: number;
  slices: D3AtmospherePieSlice[];
}

/**
 * Computes D3 pie angles and SVG arc paths (default + interactive hover expansion)
 * for the atmospheric gas breakdown chart.
 */
export function computeAtmospherePieChartLayout(
  profile: AtmosphericCompositionProfile,
  size = 228
): D3AtmospherePieChartGeometry {
  const centerX = size / 2;
  const centerY = size / 2;
  const outerRadius = size * 0.41;
  const innerRadius = size * 0.23;

  const pieGen = d3
    .pie<AtmosphericGasDatum>()
    .value((d) => d.percent)
    .sort((a, b) => b.percent - a.percent)
    .padAngle(profile.gases.length > 1 ? 0.022 : 0);

  const arcGen = d3
    .arc<d3.PieArcDatum<AtmosphericGasDatum>>()
    .innerRadius(innerRadius)
    .outerRadius(outerRadius)
    .cornerRadius(3);

  const hoverArcGen = d3
    .arc<d3.PieArcDatum<AtmosphericGasDatum>>()
    .innerRadius(innerRadius)
    .outerRadius(outerRadius + 6)
    .cornerRadius(4);

  const pieArcs = pieGen(profile.gases);

  const slices: D3AtmospherePieSlice[] = pieArcs.map((arcDatum, index) => {
    const [cx, cy] = arcGen.centroid(arcDatum);
    const angularSpan = arcDatum.endAngle - arcDatum.startAngle;
    return {
      gas: arcDatum.data,
      index,
      startAngle: arcDatum.startAngle,
      endAngle: arcDatum.endAngle,
      midAngle: (arcDatum.startAngle + arcDatum.endAngle) / 2,
      path: arcGen(arcDatum) ?? '',
      hoverPath: hoverArcGen(arcDatum) ?? '',
      centroidX: cx,
      centroidY: cy,
      showInlineLabel: angularSpan >= 0.44 && arcDatum.data.percent >= 7,
    };
  });

  return {
    width: size,
    height: size,
    centerX,
    centerY,
    innerRadius,
    outerRadius,
    slices,
  };
}
