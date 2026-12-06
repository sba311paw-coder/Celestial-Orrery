import * as d3 from 'd3';
import { CelestialBodyData, StarSystemData } from './systems';

export type ChemicalCategoryKey = 'silicates' | 'metals' | 'h2o' | 'gas' | 'volatiles';

export interface ChemicalComponentDatum {
  key: ChemicalCategoryKey;
  label: string;
  shortLabel: string;
  formula: string;
  percent: number;
  colorHex: string;
  role: string;
}

export interface PlanetaryCompositionProfile {
  bodyId: string;
  bodyName: string;
  systemName: string;
  basis: string;
  dominantComponent: ChemicalComponentDatum;
  components: ChemicalComponentDatum[];
  summary: string;
}

interface RawCompositionEntry {
  silicates: number;
  metals: number;
  h2o: number;
  gas: number;
  volatiles: number;
  basis: string;
  summary: string;
  roleOverrides?: Partial<Record<ChemicalCategoryKey, string>>;
}

const CATEGORY_META: Record<
  ChemicalCategoryKey,
  { label: string; shortLabel: string; formula: string; colorHex: string; defaultRole: string }
> = {
  silicates: {
    label: 'Silicates',
    shortLabel: 'Silicates',
    formula: 'SiO₂ · MgSiO₃',
    colorHex: '#f59e0b',
    defaultRole: 'Rocky silicate mantle, basaltic crust & refractory minerals',
  },
  metals: {
    label: 'Iron / Metals',
    shortLabel: 'Fe / Metals',
    formula: 'Fe · Ni',
    colorHex: '#94a3b8',
    defaultRole: 'Dense metallic iron-nickel core & heavy siderophile elements',
  },
  h2o: {
    label: 'H₂O / Ices',
    shortLabel: 'H₂O / Ices',
    formula: 'H₂O · NH₃ · CH₄',
    colorHex: '#38bdf8',
    defaultRole: 'Liquid water, surface/subsurface ice & high-pressure volatile ices',
  },
  gas: {
    label: 'Gas (H₂/He)',
    shortLabel: 'Gas (H₂/He)',
    formula: 'H₂ · He',
    colorHex: '#a78bfa',
    defaultRole: 'Molecular/metallic hydrogen and helium envelope or stellar plasma',
  },
  volatiles: {
    label: 'Atmosphere / Trace',
    shortLabel: 'Volatiles',
    formula: 'CO₂ · N₂ · S · C',
    colorHex: '#34d399',
    defaultRole: 'Atmospheric gases, sulfur compounds, carbon species & trace metals',
  },
};

const CATEGORY_ORDER: readonly ChemicalCategoryKey[] = [
  'silicates',
  'metals',
  'h2o',
  'gas',
  'volatiles',
] as const;

/**
 * Curated bulk chemical composition profiles (% by mass, normalized to 100%)
 * grounded in NASA planetary interior & exoplanet mass-radius models.
 */
const BODY_COMPOSITIONS: Record<string, RawCompositionEntry> = {
  // --- Solar System ---
  sol: {
    silicates: 0.2,
    metals: 0.2,
    h2o: 0,
    gas: 98.1,
    volatiles: 1.5,
    basis: 'Stellar Mass Fraction',
    summary:
      'G2V main-sequence plasma dominated by ~73.5% hydrogen and ~24.6% helium, with ~1.9% heavier elements (oxygen, carbon, neon, iron, silicon).',
    roleOverrides: {
      gas: 'Ionized hydrogen (~73.5%) and helium (~24.6%) fusion plasma',
      volatiles: 'Carbon, nitrogen, oxygen & neon trace metallicity (~1.5%)',
    },
  },
  mercury: {
    silicates: 29.5,
    metals: 70.0,
    h2o: 0.1,
    gas: 0,
    volatiles: 0.4,
    basis: 'Bulk Planetary Mass',
    summary:
      'Extreme metal-rich terrestrial world with an oversized iron-nickel core (~70% by mass) wrapped in a thin silicate mantle and trace polar water ice.',
  },
  venus: {
    silicates: 67.4,
    metals: 32.0,
    h2o: 0.05,
    gas: 0,
    volatiles: 0.55,
    basis: 'Bulk Planetary Mass',
    summary:
      'Earth-sized silicate mantle and iron-nickel core topped by a crushing 92-bar supercritical CO₂ and sulfuric-acid cloud atmosphere.',
    roleOverrides: {
      volatiles: 'Dense CO₂ (96.5%), N₂ (3.5%) & sulfuric acid atmospheric clouds',
    },
  },
  earth: {
    silicates: 67.2,
    metals: 32.1,
    h2o: 0.3,
    gas: 0,
    volatiles: 0.4,
    basis: 'Bulk Planetary Mass',
    summary:
      'Differentiated silicate mantle and liquid-outer/solid-inner iron-nickel core supporting global liquid H₂O oceans and an N₂–O₂ biosphere.',
    roleOverrides: {
      h2o: 'Surface liquid oceans, cryosphere & hydrated mantle water reservoir',
      volatiles: 'N₂–O₂ atmosphere, carbonates & organic carbon cycle',
    },
  },
  mars: {
    silicates: 77.5,
    metals: 21.3,
    h2o: 0.7,
    gas: 0,
    volatiles: 0.5,
    basis: 'Bulk Planetary Mass',
    summary:
      'Iron-oxide-rich silicate crust and mantle over a sulfur-enriched liquid Fe–Ni core, with polar water-ice caps, permafrost, and a thin CO₂ atmosphere.',
  },
  jupiter: {
    silicates: 3.5,
    metals: 1.5,
    h2o: 3.5,
    gas: 89.8,
    volatiles: 1.7,
    basis: 'Bulk Planetary Mass',
    summary:
      'Massive hydrogen-helium gas giant transitioning into liquid metallic hydrogen above a dilute heavy-element core of rock, metal, and deep water ices.',
    roleOverrides: {
      gas: 'Molecular & liquid metallic hydrogen (~75%) and helium (~24%) envelope',
      volatiles: 'Ammonia, methane, phosphine & trace hydrocarbon cloud decks',
    },
  },
  saturn: {
    silicates: 7.0,
    metals: 3.0,
    h2o: 6.5,
    gas: 81.8,
    volatiles: 1.7,
    basis: 'Bulk Planetary Mass',
    summary:
      'Low-density H₂/He gas giant with a larger heavy-element rock-and-ice core fraction than Jupiter, surrounded by ~99% water-ice rings.',
  },
  uranus: {
    silicates: 13.5,
    metals: 4.5,
    h2o: 66.0,
    gas: 13.5,
    volatiles: 2.5,
    basis: 'Bulk Planetary Mass',
    summary:
      'Ice giant dominated by a dense supercritical ionic mantle of water, ammonia, and methane ices beneath a ~14% hydrogen-helium-methane atmosphere.',
    roleOverrides: {
      h2o: 'Supercritical water, ammonia & methane ice mantle (~66% mass)',
      volatiles: 'Upper-atmosphere methane haze giving its cyan color',
    },
  },
  neptune: {
    silicates: 15.0,
    metals: 5.0,
    h2o: 64.0,
    gas: 13.2,
    volatiles: 2.8,
    basis: 'Bulk Planetary Mass',
    summary:
      'Denser twin ice giant with a rocky silicate-metal core, deep ionic water-ammonia-methane ocean mantle, and supersonic H₂/He/CH₄ winds.',
  },

  // --- TRAPPIST-1 ---
  'trappist-star': {
    silicates: 0.2,
    metals: 0.2,
    h2o: 0,
    gas: 98.2,
    volatiles: 1.4,
    basis: 'Stellar Mass Fraction',
    summary:
      'Fully convective M8V ultra-cool red dwarf composed of ~98% hydrogen-helium plasma with strong molecular oxide bands in its cool photosphere.',
  },
  'trappist-b': {
    silicates: 71.0,
    metals: 28.0,
    h2o: 0.4,
    gas: 0,
    volatiles: 0.6,
    basis: 'JWST / Interior Mass Model',
    summary:
      'Airless or bare-rock innermost terrestrial world with Earth-like silicate mantle and iron core; JWST thermal emission favors dark weathered basalt.',
  },
  'trappist-c': {
    silicates: 69.5,
    metals: 29.8,
    h2o: 0.2,
    gas: 0,
    volatiles: 0.5,
    basis: 'JWST / Interior Mass Model',
    summary:
      'Dense rocky planet consistent with a silicate mantle and ~30% iron core; JWST MIRI rules out a thick Venus-like CO₂ envelope.',
  },
  'trappist-d': {
    silicates: 69.0,
    metals: 25.5,
    h2o: 4.5,
    gas: 0,
    volatiles: 1.0,
    basis: 'Bulk Density Mass Model',
    summary:
      'Lower-density sub-Earth at the inner habitable-zone edge, suggesting either a smaller iron core or up to ~5% water/volatile mass fraction.',
  },
  'trappist-e': {
    silicates: 66.5,
    metals: 31.0,
    h2o: 1.8,
    gas: 0,
    volatiles: 0.7,
    basis: 'Bulk Density Mass Model',
    summary:
      'Densest habitable-zone TRAPPIST-1 world with an Earth-like silicate-iron interior capable of retaining a temperate liquid water ocean.',
  },
  'trappist-f': {
    silicates: 64.0,
    metals: 26.5,
    h2o: 8.5,
    gas: 0,
    volatiles: 1.0,
    basis: 'Bulk Density Mass Model',
    summary:
      'Cool habitable-zone terrestrial world whose slightly lower bulk density favors a substantial H₂O ice/ocean layer (~5–10% by mass) atop silicate rock.',
  },
  'trappist-g': {
    silicates: 62.5,
    metals: 25.0,
    h2o: 11.0,
    gas: 0.5,
    volatiles: 1.0,
    basis: 'Bulk Density Mass Model',
    summary:
      'Largest TRAPPIST-1 planet; mass-radius constraints point to a rocky silicate-iron interior topped by a deep high-pressure water/ice shell.',
  },
  'trappist-h': {
    silicates: 64.5,
    metals: 24.5,
    h2o: 10.0,
    gas: 0,
    volatiles: 1.0,
    basis: 'Bulk Density Mass Model',
    summary:
      'Cryogenic outer world beyond the snow line, modeled as silicate rock and metallic core wrapped in an icy H₂O crust.',
  },

  // --- Kepler-186 ---
  'kepler186-star': {
    silicates: 0.2,
    metals: 0.2,
    h2o: 0,
    gas: 98.4,
    volatiles: 1.2,
    basis: 'Stellar Mass Fraction',
    summary:
      'Slightly metal-poor M1V red dwarf composed almost entirely of hydrogen and helium plasma with trace C, N, O, and iron-peak elements.',
  },
  'kepler186-b': {
    silicates: 68.0,
    metals: 31.2,
    h2o: 0.1,
    gas: 0,
    volatiles: 0.7,
    basis: 'Terrestrial Interior Model',
    summary:
      'Close-in tidally locked rocky planet with a refractory silicate mantle and metallic iron core baked by intense red-dwarf irradiation.',
  },
  'kepler186-c': {
    silicates: 67.5,
    metals: 31.0,
    h2o: 0.3,
    gas: 0.2,
    volatiles: 1.0,
    basis: 'Terrestrial Interior Model',
    summary:
      'Hot rocky world composed predominantly of magnesium-silicate rock and an iron-nickel core with minor volatile outgassing.',
  },
  'kepler186-d': {
    silicates: 64.0,
    metals: 29.0,
    h2o: 3.5,
    gas: 1.5,
    volatiles: 2.0,
    basis: 'Super-Earth Interior Model',
    summary:
      'Super-Earth straddling the rocky-to-volatile transition, modeled with a silicate-iron interior and a modest H₂O/volatile envelope.',
  },
  'kepler186-e': {
    silicates: 67.0,
    metals: 30.0,
    h2o: 1.5,
    gas: 0.3,
    volatiles: 1.2,
    basis: 'Terrestrial Interior Model',
    summary:
      'Warm rocky terrestrial world dominated by silicate mantle rock and metallic core with limited surface volatiles.',
  },
  'kepler186-f': {
    silicates: 65.5,
    metals: 28.5,
    h2o: 4.5,
    gas: 0.3,
    volatiles: 1.2,
    basis: 'Habitable-Zone Interior Model',
    summary:
      'Earth-sized habitable-zone benchmark world modeled as a silicate-iron terrestrial planet with potential surface water/ice and a CO₂–N₂ warming atmosphere.',
  },

  // --- 55 Cancri ---
  'cancri55-star': {
    silicates: 0.3,
    metals: 0.3,
    h2o: 0,
    gas: 96.8,
    volatiles: 2.6,
    basis: 'Stellar Mass Fraction',
    summary:
      'Metal-rich G8V yellow-orange dwarf (~2× solar metallicity) dominated by H/He plasma with enriched carbon, oxygen, silicon, and iron.',
  },
  'cancri-e': {
    silicates: 66.0,
    metals: 26.5,
    h2o: 0,
    gas: 1.5,
    volatiles: 6.0,
    basis: 'JWST / Lava Super-Earth Model',
    summary:
      'Ultra-hot lava super-Earth with a molten silicate/carbon-rich mantle, iron core, and a secondary volatile atmosphere rich in CO/CO₂ outgassed from magma.',
    roleOverrides: {
      silicates: 'Global dayside magma ocean & high-pressure silicate/carbide mantle',
      volatiles: 'Secondary CO/CO₂ volcanic outgassing atmosphere detected by JWST',
    },
  },
  'cancri-b': {
    silicates: 5.5,
    metals: 2.5,
    h2o: 5.0,
    gas: 84.5,
    volatiles: 2.5,
    basis: 'Hot Jupiter Interior Model',
    summary:
      'Close-in hot Jupiter dominated by an irradiated H₂/He envelope (~85%) above a metal-enriched heavy-element rock and water-vapor core.',
  },
  'cancri-c': {
    silicates: 11.0,
    metals: 4.5,
    h2o: 14.5,
    gas: 67.5,
    volatiles: 2.5,
    basis: 'Warm Saturn Interior Model',
    summary:
      'Saturn-mass warm gas giant with a prominent hydrogen-helium atmosphere surrounding an enriched rock-metal-ice core.',
  },
  'cancri-f': {
    silicates: 12.0,
    metals: 5.0,
    h2o: 16.0,
    gas: 64.5,
    volatiles: 2.5,
    basis: 'Temperate Giant Interior Model',
    summary:
      'Habitable-zone Saturn-class gas giant composed mostly of H₂/He gas with water-cloud decks and a ~33% rock-and-ice core.',
  },
  'cancri-d': {
    silicates: 3.0,
    metals: 1.5,
    h2o: 3.5,
    gas: 90.2,
    volatiles: 1.8,
    basis: 'Super-Jupiter Interior Model',
    summary:
      'Cold ~3.9 M_J super-Jupiter overwhelmingly composed of compressed liquid metallic hydrogen and helium over a compact rocky core.',
  },

  // --- HD 189733 ---
  'hd189733-star': {
    silicates: 0.2,
    metals: 0.2,
    h2o: 0,
    gas: 97.9,
    volatiles: 1.7,
    basis: 'Stellar Mass Fraction',
    summary:
      'Magnetically active K1–K2V orange dwarf composed of ~98% hydrogen and helium plasma with near-solar heavy-element metallicity.',
  },
  'hd189733-b': {
    silicates: 5.0,
    metals: 2.0,
    h2o: 4.5,
    gas: 86.2,
    volatiles: 2.3,
    basis: 'JWST / HST Transmission Model',
    summary:
      'Deep-cobalt hot Jupiter dominated by H₂/He gas (~86%), with confirmed atmospheric H₂O, CO₂, H₂S, and high-altitude glassy silicate cloud aerosols.',
    roleOverrides: {
      silicates: 'Core rock plus upper-atmosphere glassy silicate (MgSiO₃) aerosol clouds',
      volatiles: 'JWST-confirmed CO₂, H₂S, CO & methane atmospheric trace species',
    },
  },
};

function getFallbackComposition(body: CelestialBodyData): RawCompositionEntry {
  switch (body.kind) {
    case 'star':
      return {
        silicates: 0.2,
        metals: 0.2,
        h2o: 0,
        gas: 98.0,
        volatiles: 1.6,
        basis: 'Stellar Mass Fraction',
        summary: 'Main-sequence stellar plasma overwhelmingly composed of hydrogen and helium with trace heavy elements.',
      };
    case 'gas-giant':
    case 'hot-jupiter':
      return {
        silicates: 5.0,
        metals: 2.0,
        h2o: 5.0,
        gas: 86.0,
        volatiles: 2.0,
        basis: 'Gas Giant Interior Model',
        summary: 'Hydrogen- and helium-dominated gas giant surrounding a dense core of silicates, metals, and deep volatile ices.',
      };
    case 'ice-giant':
      return {
        silicates: 14.0,
        metals: 5.0,
        h2o: 65.0,
        gas: 13.5,
        volatiles: 2.5,
        basis: 'Ice Giant Interior Model',
        summary: 'Volatile-rich ice giant dominated by supercritical H₂O, ammonia, and methane ices beneath a hydrogen-helium envelope.',
      };
    case 'super-earth':
      return {
        silicates: 64.0,
        metals: 27.0,
        h2o: 6.0,
        gas: 1.0,
        volatiles: 2.0,
        basis: 'Super-Earth Interior Model',
        summary: 'High-mass rocky world composed mainly of silicate mantle rock and an iron-nickel core with a modest volatile shell.',
      };
    case 'terrestrial':
    default:
      return {
        silicates: 67.5,
        metals: 30.5,
        h2o: 1.0,
        gas: 0,
        volatiles: 1.0,
        basis: 'Terrestrial Interior Model',
        summary: 'Differentiated rocky world composed primarily of silicate mantle rock and a metallic iron-nickel core.',
      };
  }
}

export function getPlanetaryCompositionProfile(
  body: CelestialBodyData,
  system: StarSystemData
): PlanetaryCompositionProfile {
  const raw = BODY_COMPOSITIONS[body.id] ?? getFallbackComposition(body);
  const rawSum = raw.silicates + raw.metals + raw.h2o + raw.gas + raw.volatiles;
  const normFactor = rawSum > 0 ? 100 / rawSum : 1;

  const components: ChemicalComponentDatum[] = CATEGORY_ORDER.map((key) => {
    const meta = CATEGORY_META[key];
    return {
      key,
      label: meta.label,
      shortLabel: meta.shortLabel,
      formula: meta.formula,
      percent: Number((raw[key] * normFactor).toFixed(2)),
      colorHex: meta.colorHex,
      role: raw.roleOverrides?.[key] ?? meta.defaultRole,
    };
  });

  const dominantComponent = components.reduce(
    (best, cur) => (cur.percent > best.percent ? cur : best),
    components[0]
  );

  return {
    bodyId: body.id,
    bodyName: body.name,
    systemName: system.name,
    basis: raw.basis,
    dominantComponent,
    components,
    summary: raw.summary,
  };
}

export function formatCompositionPercent(percent: number): string {
  if (percent <= 0) return '0%';
  if (percent < 0.1) return '<0.1%';
  if (percent < 1) return `${percent.toFixed(1)}%`;
  if (percent >= 10) return `${percent.toFixed(1)}%`;
  return `${percent.toFixed(1)}%`;
}

export interface D3CompositionBarDatum {
  component: ChemicalComponentDatum;
  x: number;
  y: number;
  width: number;
  height: number;
  centerX: number;
}

export interface D3CompositionBarChartGeometry {
  width: number;
  height: number;
  margin: { top: number; right: number; bottom: number; left: number };
  baselineY: number;
  yTicks: Array<{ value: number; y: number; label: string }>;
  bars: D3CompositionBarDatum[];
}

/**
 * Computes D3 band/linear scales and SVG bar coordinates for the planetary chemical composition modal.
 */
export function computeCompositionBarChartLayout(
  profile: PlanetaryCompositionProfile,
  width = 520,
  height = 236
): D3CompositionBarChartGeometry {
  const margin = { top: 24, right: 16, bottom: 44, left: 42 };
  const innerLeft = margin.left;
  const innerRight = width - margin.right;
  const innerTop = margin.top;
  const innerBottom = height - margin.bottom;

  const xScale = d3
    .scaleBand<ChemicalCategoryKey>()
    .domain(profile.components.map((c) => c.key))
    .range([innerLeft, innerRight])
    .padding(0.28);

  const yScale = d3
    .scaleLinear()
    .domain([0, 100])
    .range([innerBottom, innerTop])
    .clamp(true);

  const tickValues = [0, 25, 50, 75, 100];
  const yTicks = tickValues.map((value) => ({
    value,
    y: yScale(value),
    label: `${value}%`,
  }));

  const bandwidth = xScale.bandwidth();
  const bars: D3CompositionBarDatum[] = profile.components.map((component) => {
    const x = xScale(component.key) ?? innerLeft;
    const rawY = yScale(component.percent);
    // Keep trace non-zero components visibly anchored with a 2px sliver above baseline
    const rawH = Math.max(0, innerBottom - rawY);
    const barH = component.percent > 0 ? Math.max(2, rawH) : 0;
    const y = innerBottom - barH;
    return {
      component,
      x,
      y,
      width: bandwidth,
      height: barH,
      centerX: x + bandwidth / 2,
    };
  });

  return {
    width,
    height,
    margin,
    baselineY: innerBottom,
    yTicks,
    bars,
  };
}
