import { CelestialBodyData, MoonSpec, StarSystemData } from './systems';

export type InteriorArchetype =
  | 'terrestrial-earth'
  | 'iron-rich-mercury'
  | 'arid-terrestrial'
  | 'lava-super-earth'
  | 'cryo-ocean-world'
  | 'gas-giant'
  | 'ice-giant'
  | 'lunar-silicate';

export type InteriorConfidence = 'measured' | 'inferred' | 'model';

export const INTERIOR_MODEL_DISCLAIMER =
  'Interior view is a scientific model, not a photograph.';

export interface PlanetaryInteriorLayer {
  id: string;
  name: string;
  state:
    | 'Solid'
    | 'Molten'
    | 'Viscous Mantle'
    | 'Liquid Ocean'
    | 'Metallic Liquid'
    | 'Superionic'
    | 'Dense Gas';
  /** Normalized radius fraction from planet center [0..1] */
  innerFrac: number;
  outerFrac: number;
  /** Depth from surface in km (outerDepthKm = shallower, innerDepthKm = deeper) */
  outerDepthKm: number;
  innerDepthKm: number;
  /** Radial distance from planet centre in km */
  innerRadiusKm: number;
  outerRadiusKm: number;
  /** Optional nuanced phase label (e.g. "Liquid? (inner core unknown)") */
  stateDisplay?: string;
  /** True when boundary radii/depths are approximate (~) rather than seismically pinned */
  approximateBounds?: boolean;
  tempRangeK: string;
  pressureRangeGPa: string;
  densityRangeGCm3: string;
  composition: string;
  /** Published mission / seismic / gravity source for this layer */
  source: string;
  /** Observational epistemic confidence */
  confidence: InteriorConfidence;
  colorHex: string;
  secondaryColorHex: string;
  emissiveHex: string;
  emissiveIntensity: number;
  roughness: number;
  metalness: number;
}

export interface PlanetaryInteriorProfile {
  planetId: string;
  planetName: string;
  archetype: InteriorArchetype;
  archetypeLabel: string;
  /** True when resolved from an explicit Solar System body profile rather than an exoplanet archetype */
  usesNamedSolarSystemProfile: boolean;
  coreTempK: number;
  corePressureGPa: number;
  /** Formatted centre temperature with ~ / ranges where uncertain */
  coreTempDisplay: string;
  /** Formatted centre pressure with ~ / ranges where uncertain */
  corePressureDisplay: string;
  /** Concise plain-English explanation of how we know this world's interior */
  howWeKnow: string;
  magneticDynamo: string;
  radiusKm: number;
  /** Primary scientific dataset / reference model */
  primarySource: string;
  /** Ordered innermost (index 0) -> outermost (crust/atmosphere) */
  layers: PlanetaryInteriorLayer[];
}

interface RawLayerTemplate {
  id: string;
  name: string;
  state: PlanetaryInteriorLayer['state'];
  stateDisplay?: string;
  approximateBounds?: boolean;
  innerFrac: number;
  outerFrac: number;
  tempRangeK: string;
  pressureRangeGPa: string;
  densityRangeGCm3: string;
  composition: string;
  source: string;
  confidence: InteriorConfidence;
  colorHex: string;
  secondaryColorHex: string;
  emissiveHex: string;
  emissiveIntensity: number;
  roughness: number;
  metalness: number;
}

interface InteriorSpecResult {
  label: string;
  usesNamedSolarSystemProfile: boolean;
  coreTempK: number;
  corePressureGPa: number;
  coreTempDisplay?: string;
  corePressureDisplay?: string;
  howWeKnow?: string;
  magneticDynamo: string;
  primarySource: string;
  templates: RawLayerTemplate[];
}

export const PROFILED_SOLAR_MOON_IDS = new Set<string>([
  'moon',
  'io',
  'europa',
  'ganymede',
  'callisto',
  'enceladus',
  'titan',
  'titania',
  'triton',
]);

export const NAMED_SOLAR_SYSTEM_INTERIOR_IDS = new Set<string>([
  'mercury',
  'venus',
  'earth',
  'moon',
  'mars',
  'jupiter',
  'io',
  'europa',
  'ganymede',
  'callisto',
  'saturn',
  'enceladus',
  'titan',
  'uranus',
  'titania',
  'neptune',
  'triton',
]);

export function resolveInteriorArchetype(planet: CelestialBodyData): InteriorArchetype {
  // Explicit Solar System bodies are ALWAYS resolved by identity before any temperature/exoplanet rule.
  switch (planet.id) {
    case 'mercury':
      return 'iron-rich-mercury';
    case 'venus':
      return 'arid-terrestrial';
    case 'earth':
      return 'terrestrial-earth';
    case 'moon':
    case 'io':
      return 'lunar-silicate';
    case 'europa':
    case 'ganymede':
    case 'callisto':
    case 'enceladus':
    case 'titan':
    case 'titania':
    case 'triton':
      return 'cryo-ocean-world';
    case 'mars':
      return 'arid-terrestrial';
    case 'jupiter':
    case 'saturn':
      return 'gas-giant';
    case 'uranus':
    case 'neptune':
      return 'ice-giant';
    default:
      break;
  }

  // Exoplanet fallback archetype rules (never applied to named Solar System bodies)
  if (planet.kind === 'gas-giant' || planet.kind === 'hot-jupiter') {
    return 'gas-giant';
  }
  if (planet.kind === 'ice-giant') {
    return 'ice-giant';
  }
  if (planet.textureType === 'mercury') {
    return 'iron-rich-mercury';
  }
  if (planet.textureType === 'lava' || planet.meanTempK >= 680) {
    return 'lava-super-earth';
  }
  if (planet.textureType === 'ice-world' || planet.meanTempK <= 205) {
    return 'cryo-ocean-world';
  }
  if (planet.textureType === 'earth' || planet.textureType === 'temperate') {
    return 'terrestrial-earth';
  }
  return 'arid-terrestrial';
}

function getSolarSystemInteriorSpec(planet: CelestialBodyData): InteriorSpecResult | null {
  if (planet.id === 'mercury') {
    return {
      label: 'Mercury — MESSENGER Gravity & Spin Model',
      usesNamedSolarSystemProfile: true,
      coreTempK: 2000,
      corePressureGPa: 40,
      coreTempDisplay: '~2,000 K',
      corePressureDisplay: '~40 GPa',
      howWeKnow: 'MESSENGER gravity and spin measurements (Hauck et al. 2013; Genova et al. 2019); no seismic data yet.',
      magneticDynamo: 'Weak Offset Dynamo (~1% Earth dipole)',
      primarySource: 'NASA MESSENGER Gravity & Spin-State Inversion (Hauck et al. 2013; Genova et al. 2019)',
      templates: [
        {
          id: 'inner-core',
          name: 'Solid Iron Inner Core',
          state: 'Solid',
          approximateBounds: true,
          innerFrac: 0.0,
          outerFrac: 0.41,
          tempRangeK: '~1,850–2,000 K',
          pressureRangeGPa: '~30–40 GPa',
          densityRangeGCm3: '8.2–8.8 g/cm³',
          composition: 'Dense solid metallic Fe-Ni inner core (radius ~1,000 km)',
          source: 'NASA MESSENGER Spin-State & Gravity Inversion (Genova et al. 2019)',
          confidence: 'inferred',
          colorHex: '#fef3c7',
          secondaryColorHex: '#fcd34d',
          emissiveHex: '#fbbf24',
          emissiveIntensity: 1.25,
          roughness: 0.3,
          metalness: 0.72,
        },
        {
          id: 'outer-core',
          name: 'Liquid Fe-S Outer Core',
          state: 'Molten',
          approximateBounds: true,
          innerFrac: 0.41,
          outerFrac: 0.828,
          tempRangeK: '~1,600–1,850 K',
          pressureRangeGPa: '~6–30 GPa',
          densityRangeGCm3: '6.8–7.6 g/cm³',
          composition: 'Oversized liquid iron-alloy outer core to ~2,020 km (possible solid FeS layer at top)',
          source: 'NASA MESSENGER Gravity & Earth Radar Libration (Hauck et al. 2013)',
          confidence: 'inferred',
          colorHex: '#d97706',
          secondaryColorHex: '#f59e0b',
          emissiveHex: '#b45309',
          emissiveIntensity: 0.72,
          roughness: 0.38,
          metalness: 0.55,
        },
        {
          id: 'mantle',
          name: 'Thin Silicate Mantle',
          state: 'Solid',
          approximateBounds: true,
          innerFrac: 0.828,
          outerFrac: 0.988,
          tempRangeK: '~800–1,600 K',
          pressureRangeGPa: '~0.4–6 GPa',
          densityRangeGCm3: '3.2–3.5 g/cm³',
          composition: 'Thin magnesium-rich silicate mantle (~390 km thick) beneath the crust',
          source: 'MESSENGER Gravity & Thermal Evolution Models',
          confidence: 'model',
          colorHex: '#78350f',
          secondaryColorHex: '#92400e',
          emissiveHex: '#451a03',
          emissiveIntensity: 0.14,
          roughness: 0.84,
          metalness: 0.06,
        },
        {
          id: 'crust',
          name: 'Cratered Silicate Crust (~30 km)',
          state: 'Solid',
          approximateBounds: true,
          innerFrac: 0.988,
          outerFrac: 1.0,
          tempRangeK: '100–700 K',
          pressureRangeGPa: '0–0.4 GPa',
          densityRangeGCm3: '2.8–3.0 g/cm³',
          composition: 'Graphite-darkened volcanic plains and heavily cratered silicate crust',
          source: 'NASA MESSENGER XRS / GRS Surface Composition & Altimetry',
          confidence: 'measured',
          colorHex: '#52525b',
          secondaryColorHex: '#71717a',
          emissiveHex: '#000000',
          emissiveIntensity: 0,
          roughness: 0.92,
          metalness: 0.05,
        },
      ],
    };
  }

  if (planet.id === 'venus') {
    return {
      label: 'Venus — Magellan Gravity & Spin-State Model',
      usesNamedSolarSystemProfile: true,
      coreTempK: 5000,
      corePressureGPa: 290,
      coreTempDisplay: '~5,000 K',
      corePressureDisplay: '~290 GPa',
      howWeKnow: 'Magellan gravity data, radar moment of inertia 0.337 (Margot et al. 2021), and models; no seismic data yet.',
      magneticDynamo: 'No Intrinsic Magnetic Field Detected (Induced Solar-Wind Magnetosphere)',
      primarySource: 'NASA Magellan Gravity & Earth Radar Spin-State (Margot et al. 2021)',
      templates: [
        {
          id: 'core',
          name: 'Iron-Nickel Core (~3,000 km)',
          state: 'Molten',
          stateDisplay: 'Liquid? (inner core state unknown)',
          approximateBounds: true,
          innerFrac: 0.0,
          outerFrac: 0.496,
          tempRangeK: '~4,000–5,200 K',
          pressureRangeGPa: '~120–290 GPa',
          densityRangeGCm3: '9.5–12.0 g/cm³',
          composition: 'Iron-nickel core extending to ~2,900–3,500 km radius; whether a solid inner core exists is unknown',
          source: 'Earth-Based Radar Spin-State Moment of Inertia (I/MR² = 0.337, Margot et al. 2021) & Magellan Gravity',
          confidence: 'inferred',
          colorHex: '#f59e0b',
          secondaryColorHex: '#fbbf24',
          emissiveHex: '#d97706',
          emissiveIntensity: 0.95,
          roughness: 0.36,
          metalness: 0.48,
        },
        {
          id: 'lower-mantle',
          name: 'Lower Silicate Mantle',
          state: 'Viscous Mantle',
          approximateBounds: true,
          innerFrac: 0.496,
          outerFrac: 0.885,
          tempRangeK: '~2,000–4,000 K',
          pressureRangeGPa: '~22–120 GPa',
          densityRangeGCm3: '4.3–5.4 g/cm³',
          composition: 'High-pressure bridgmanite & ferropericlase rocky silicate mantle (Earth-like composition)',
          source: 'Published Venus Interior Equations of State (Dumoulin et al. 2017; Shah et al. 2022)',
          confidence: 'model',
          colorHex: '#c2410c',
          secondaryColorHex: '#ea580c',
          emissiveHex: '#9a3412',
          emissiveIntensity: 0.38,
          roughness: 0.74,
          metalness: 0.08,
        },
        {
          id: 'upper-mantle',
          name: 'Upper Silicate Mantle',
          state: 'Viscous Mantle',
          approximateBounds: true,
          innerFrac: 0.885,
          outerFrac: 0.995,
          tempRangeK: '~1,100–2,000 K',
          pressureRangeGPa: '~1–22 GPa',
          densityRangeGCm3: '3.3–4.1 g/cm³',
          composition: 'Dry olivine & pyroxene silicate mantle beneath a stagnant-lid lithosphere',
          source: 'Magellan Gravity Admittance & Venus Thermal Models',
          confidence: 'model',
          colorHex: '#9a3412',
          secondaryColorHex: '#b45309',
          emissiveHex: '#7c2d12',
          emissiveIntensity: 0.22,
          roughness: 0.8,
          metalness: 0.06,
        },
        {
          id: 'crust',
          name: 'Volcanic Basalt Crust (~20–70 km)',
          state: 'Solid',
          approximateBounds: true,
          innerFrac: 0.995,
          outerFrac: 1.0,
          tempRangeK: '737–1,100 K',
          pressureRangeGPa: '0–1 GPa',
          densityRangeGCm3: '2.8–3.0 g/cm³',
          composition: 'Solid volcanic basalt crust (~30 km average, 20–70 km range) baked by a 92-bar CO₂ greenhouse',
          source: 'NASA Magellan Radar Gravity & Venera/Vega Lander Measurements',
          confidence: 'inferred',
          colorHex: '#7c3f2c',
          secondaryColorHex: '#9a543c',
          emissiveHex: '#000000',
          emissiveIntensity: 0,
          roughness: 0.9,
          metalness: 0.04,
        },
      ],
    };
  }

  if (planet.id === 'earth') {
    return {
      label: 'Earth — PREM Seismic Model',
      usesNamedSolarSystemProfile: true,
      coreTempK: 5700,
      corePressureGPa: 364,
      coreTempDisplay: '~5,400–6,000 K',
      corePressureDisplay: '~364 GPa',
      howWeKnow: 'PREM global seismology (Dziewonski & Anderson 1981) and laboratory high-pressure experiments.',
      magneticDynamo: 'Active Geodynamo (Liquid Fe-Ni Outer Core)',
      primarySource: 'PREM Seismic Model (Dziewonski & Anderson 1981 / USGS)',
      templates: [
        {
          id: 'inner-core',
          name: 'Solid Inner Core',
          state: 'Solid',
          innerFrac: 0.0,
          outerFrac: 0.1916,
          tempRangeK: '5,400–6,000 K',
          pressureRangeGPa: '329–364 GPa',
          densityRangeGCm3: '12.8–13.1 g/cm³',
          composition: 'Crystalline hcp iron-nickel alloy with trace light elements (radius 1,221 km)',
          source: 'PREM Seismic Model (P-wave inner core reflections)',
          confidence: 'measured',
          colorHex: '#fff5cf',
          secondaryColorHex: '#fde047',
          emissiveHex: '#ffcf54',
          emissiveIntensity: 1.55,
          roughness: 0.28,
          metalness: 0.65,
        },
        {
          id: 'outer-core',
          name: 'Liquid Outer Core',
          state: 'Molten',
          innerFrac: 0.1916,
          outerFrac: 0.5462,
          tempRangeK: '4,000–5,400 K',
          pressureRangeGPa: '136–329 GPa',
          densityRangeGCm3: '9.9–12.2 g/cm³',
          composition: 'Convecting molten Fe-Ni alloy driving Earth’s magnetic dipole (to radius 3,480 km)',
          source: 'PREM Seismic Model (S-wave shadow zone)',
          confidence: 'measured',
          colorHex: '#f59e0b',
          secondaryColorHex: '#fbbf24',
          emissiveHex: '#f59e0b',
          emissiveIntensity: 0.95,
          roughness: 0.36,
          metalness: 0.45,
        },
        {
          id: 'lower-mantle',
          name: 'Lower Silicate Mantle',
          state: 'Viscous Mantle',
          innerFrac: 0.5462,
          outerFrac: 0.895,
          tempRangeK: '1,900–4,000 K',
          pressureRangeGPa: '24–136 GPa',
          densityRangeGCm3: '4.4–5.6 g/cm³',
          composition: 'Bridgmanite (MgSiO₃ perovskite) & ferropericlase',
          source: 'PREM Seismic Model (670 km to 2,891 km CMB)',
          confidence: 'measured',
          colorHex: '#c2410c',
          secondaryColorHex: '#ea580c',
          emissiveHex: '#9a3412',
          emissiveIntensity: 0.45,
          roughness: 0.72,
          metalness: 0.08,
        },
        {
          id: 'upper-mantle',
          name: 'Upper Mantle & Transition Zone',
          state: 'Viscous Mantle',
          innerFrac: 0.895,
          outerFrac: 0.9945,
          tempRangeK: '900–1,900 K',
          pressureRangeGPa: '1–24 GPa',
          densityRangeGCm3: '3.3–4.0 g/cm³',
          composition: 'Olivine, pyroxene, wadsleyite & ringwoodite peridotite',
          source: 'PREM Seismic Model (Moho to 670 km discontinuity)',
          confidence: 'measured',
          colorHex: '#7c2d12',
          secondaryColorHex: '#9a3412',
          emissiveHex: '#431407',
          emissiveIntensity: 0.16,
          roughness: 0.82,
          metalness: 0.05,
        },
        {
          id: 'crust',
          name: 'Oceanic & Continental Crust (~35 km)',
          state: 'Solid',
          innerFrac: 0.9945,
          outerFrac: 1.0,
          tempRangeK: '260–900 K',
          pressureRangeGPa: '0–1 GPa',
          densityRangeGCm3: '2.7–3.0 g/cm³',
          composition: 'Granitic continental crust, basaltic ocean floor & hydrosphere',
          source: 'PREM Seismic Model & Global Crustal Surveys',
          confidence: 'measured',
          colorHex: '#334155',
          secondaryColorHex: '#475569',
          emissiveHex: '#000000',
          emissiveIntensity: 0,
          roughness: 0.88,
          metalness: 0.04,
        },
      ],
    };
  }

  if (planet.id === 'moon') {
    return {
      label: 'Luna — Apollo Seismic & GRAIL Model',
      usesNamedSolarSystemProfile: true,
      coreTempK: 1650,
      corePressureGPa: 5,
      coreTempDisplay: '~1,600–1,700 K',
      corePressureDisplay: '~5 GPa',
      howWeKnow: 'Apollo passive seismometers (1969–1977) and NASA GRAIL gravity (Weber et al. 2011).',
      magneticDynamo: 'Extinct Ancient Core Dynamo (Crustal Remnants)',
      primarySource: 'NASA Apollo Passive Seismic Experiment (Weber et al. 2011) & GRAIL',
      templates: [
        {
          id: 'inner-core',
          name: 'Solid Iron Inner Core',
          state: 'Solid',
          approximateBounds: true,
          innerFrac: 0.0,
          outerFrac: 0.138,
          tempRangeK: '~1,600–1,700 K',
          pressureRangeGPa: '~4.8–5.0 GPa',
          densityRangeGCm3: '7.6–7.8 g/cm³',
          composition: 'Solid iron inner core (radius ~240 km)',
          source: 'Apollo Seismic Array Stacking (Weber et al. 2011) & Lunar Laser Ranging',
          confidence: 'inferred',
          colorHex: '#fef3c7',
          secondaryColorHex: '#fcd34d',
          emissiveHex: '#f59e0b',
          emissiveIntensity: 1.05,
          roughness: 0.34,
          metalness: 0.7,
        },
        {
          id: 'outer-core',
          name: 'Fluid Outer Core',
          state: 'Molten',
          approximateBounds: true,
          innerFrac: 0.138,
          outerFrac: 0.19,
          tempRangeK: '~1,550–1,600 K',
          pressureRangeGPa: '~4.6–4.8 GPa',
          densityRangeGCm3: '5.1–6.5 g/cm³',
          composition: 'Liquid Fe-S outer core extending to ~330 km radius',
          source: 'Apollo Passive Seismic Experiment & NASA GRAIL Tidal Love Numbers',
          confidence: 'inferred',
          colorHex: '#d97706',
          secondaryColorHex: '#f59e0b',
          emissiveHex: '#b45309',
          emissiveIntensity: 0.68,
          roughness: 0.4,
          metalness: 0.48,
        },
        {
          id: 'partial-melt',
          name: 'Partial-Melt Basal Layer',
          state: 'Molten',
          approximateBounds: true,
          innerFrac: 0.19,
          outerFrac: 0.276,
          tempRangeK: '~1,450–1,550 K',
          pressureRangeGPa: '~4.2–4.6 GPa',
          densityRangeGCm3: '3.6–4.0 g/cm³',
          composition: 'Partially molten silicate boundary layer (~330–480 km radius)',
          source: 'Apollo Deep Moonquake Attenuation & GRAIL Gravity (Weber et al. 2011)',
          confidence: 'inferred',
          colorHex: '#b91c1c',
          secondaryColorHex: '#dc2626',
          emissiveHex: '#991b1b',
          emissiveIntensity: 0.45,
          roughness: 0.56,
          metalness: 0.14,
        },
        {
          id: 'mantle',
          name: 'Olivine–Orthopyroxene Mantle',
          state: 'Solid',
          approximateBounds: true,
          innerFrac: 0.276,
          outerFrac: 0.978,
          tempRangeK: '600–1,450 K',
          pressureRangeGPa: '0.2–4.2 GPa',
          densityRangeGCm3: '3.3–3.45 g/cm³',
          composition: 'Dry magnesium-iron silicate mantle hosting deep moonquakes',
          source: 'Apollo 12, 14, 15 & 16 Seismic Network (1969–1977)',
          confidence: 'measured',
          colorHex: '#78350f',
          secondaryColorHex: '#92400e',
          emissiveHex: '#451a03',
          emissiveIntensity: 0.14,
          roughness: 0.86,
          metalness: 0.05,
        },
        {
          id: 'crust',
          name: 'Anorthositic Crust (~34–43 km)',
          state: 'Solid',
          approximateBounds: true,
          innerFrac: 0.978,
          outerFrac: 1.0,
          tempRangeK: '100–600 K',
          pressureRangeGPa: '0–0.2 GPa',
          densityRangeGCm3: '2.55–2.9 g/cm³',
          composition: 'Fractured plagioclase highlands & dark titanium-rich basaltic maria',
          source: 'NASA GRAIL Gravity Mission & Apollo Returned Rock Samples',
          confidence: 'measured',
          colorHex: '#94a3b8',
          secondaryColorHex: '#64748b',
          emissiveHex: '#000000',
          emissiveIntensity: 0,
          roughness: 0.94,
          metalness: 0.02,
        },
      ],
    };
  }

  if (planet.id === 'mars') {
    return {
      label: 'Mars — NASA InSight Seismic Model',
      usesNamedSolarSystemProfile: true,
      coreTempK: 2000,
      corePressureGPa: 40,
      coreTempDisplay: '~2,000 K',
      corePressureDisplay: '~40 GPa',
      howWeKnow: 'NASA InSight SEIS marsquake seismometer (Stähler et al. 2021; Khan et al. 2023).',
      magneticDynamo: 'Extinct Core Dynamo (Remnant Southern Crustal Magnetism)',
      primarySource: 'NASA InSight SEIS Seismic Results (Stähler et al. 2021; Khan et al. 2023)',
      templates: [
        {
          id: 'core',
          name: 'Liquid Iron-Sulfur Core (~1,750 km)',
          state: 'Molten',
          approximateBounds: true,
          innerFrac: 0.0,
          outerFrac: 0.516,
          tempRangeK: '~1,900–2,200 K',
          pressureRangeGPa: '~19–40 GPa',
          densityRangeGCm3: '5.7–6.5 g/cm³',
          composition: 'Molten Fe-Ni-S core with light elements (radius ~1,650–1,830 km)',
          source: 'NASA InSight SEIS (core-reflected ScS & SKS marsquake waves)',
          confidence: 'measured',
          colorHex: '#f59e0b',
          secondaryColorHex: '#fbbf24',
          emissiveHex: '#ea580c',
          emissiveIntensity: 1.15,
          roughness: 0.34,
          metalness: 0.52,
        },
        {
          id: 'basal-molten-layer',
          name: 'Possible Molten Silicate Basal Layer',
          state: 'Molten',
          approximateBounds: true,
          innerFrac: 0.516,
          outerFrac: 0.56,
          tempRangeK: '~1,750–1,950 K',
          pressureRangeGPa: '~17–19 GPa',
          densityRangeGCm3: '4.0–4.3 g/cm³',
          composition: 'Possible ~150 km iron- & radioactive-element-rich molten silicate blanket',
          source: 'NASA InSight Seismic Inversion (Khan et al. 2023; Samuel et al. 2023)',
          confidence: 'inferred',
          colorHex: '#dc2626',
          secondaryColorHex: '#ef4444',
          emissiveHex: '#b91c1c',
          emissiveIntensity: 0.62,
          roughness: 0.55,
          metalness: 0.16,
        },
        {
          id: 'mantle',
          name: 'Silicate Mantle & Thick Lithosphere',
          state: 'Viscous Mantle',
          approximateBounds: true,
          innerFrac: 0.56,
          outerFrac: 0.985,
          tempRangeK: '700–1,750 K',
          pressureRangeGPa: '0.6–17 GPa',
          densityRangeGCm3: '3.4–3.9 g/cm³',
          composition: 'Iron-rich olivine & pyroxene mantle beneath a ~400–500 km rigid lithosphere',
          source: 'NASA InSight SEIS Marsquake Mantle Arrivals',
          confidence: 'measured',
          colorHex: '#9a3412',
          secondaryColorHex: '#b45309',
          emissiveHex: '#7c2d12',
          emissiveIntensity: 0.3,
          roughness: 0.8,
          metalness: 0.06,
        },
        {
          id: 'crust',
          name: 'Basaltic Crust (~24–72 km)',
          state: 'Solid',
          approximateBounds: true,
          innerFrac: 0.985,
          outerFrac: 1.0,
          tempRangeK: '210–700 K',
          pressureRangeGPa: '0–0.6 GPa',
          densityRangeGCm3: '2.9–3.1 g/cm³',
          composition: 'Layered volcanic basalt, impact breccia & iron-oxide regolith',
          source: 'NASA InSight SEIS Receiver Functions & MRO Gravity',
          confidence: 'measured',
          colorHex: '#7c3f2c',
          secondaryColorHex: '#9a543c',
          emissiveHex: '#000000',
          emissiveIntensity: 0,
          roughness: 0.9,
          metalness: 0.04,
        },
      ],
    };
  }

  if (planet.id === 'jupiter') {
    return {
      label: 'Jupiter — NASA Juno Gravity Model',
      usesNamedSolarSystemProfile: true,
      coreTempK: 20000,
      corePressureGPa: 4000,
      coreTempDisplay: '~20,000 K',
      corePressureDisplay: '~4,000 GPa',
      howWeKnow: 'NASA Juno gravity harmonics (Wahl et al. 2017; Militzer et al. 2022) and Galileo probe.',
      magneticDynamo: 'Intense Liquid Metallic Hydrogen Dynamo',
      primarySource: 'NASA Juno Gravity Harmonics (Wahl et al. 2017; Militzer et al. 2022)',
      templates: [
        {
          id: 'dilute-core',
          name: 'Dilute ("Fuzzy") Heavy-Element Core',
          state: 'Metallic Liquid',
          approximateBounds: true,
          innerFrac: 0.0,
          outerFrac: 0.42,
          tempRangeK: '~16,000–20,000 K',
          pressureRangeGPa: '~1,800–4,000 GPa',
          densityRangeGCm3: '3.0–5.5 g/cm³',
          composition: 'Gradual blend of rock, ices & metallic hydrogen extending ~0.3–0.5 R',
          source: 'NASA Juno Gravity Field (J₂, J₄, J₆) Inversion',
          confidence: 'inferred',
          colorHex: '#e0e7ff',
          secondaryColorHex: '#a5b4fc',
          emissiveHex: '#818cf8',
          emissiveIntensity: 1.45,
          roughness: 0.3,
          metalness: 0.55,
        },
        {
          id: 'metallic-h',
          name: 'Liquid Metallic Hydrogen Mantle',
          state: 'Metallic Liquid',
          approximateBounds: true,
          innerFrac: 0.42,
          outerFrac: 0.82,
          tempRangeK: '~5,000–16,000 K',
          pressureRangeGPa: '~200–1,800 GPa',
          densityRangeGCm3: '1.0–3.0 g/cm³',
          composition: 'Electrically conducting pressure-ionized H & He reaching ~0.8–0.9 R',
          source: 'NASA Juno Magnetometry & High-Pressure H Equation of State',
          confidence: 'inferred',
          colorHex: '#38bdf8',
          secondaryColorHex: '#818cf8',
          emissiveHex: '#0284c7',
          emissiveIntensity: 0.78,
          roughness: 0.24,
          metalness: 0.68,
        },
        {
          id: 'molecular-h',
          name: 'Molecular Hydrogen Envelope',
          state: 'Dense Gas',
          approximateBounds: true,
          innerFrac: 0.82,
          outerFrac: 0.97,
          tempRangeK: '~800–5,000 K',
          pressureRangeGPa: '1–200 GPa',
          densityRangeGCm3: '0.1–1.0 g/cm³',
          composition: 'Supercritical H₂ (~89%) & He (~10%) hosting ~3,000 km deep jet streams',
          source: 'NASA Juno Gravity Asymmetry & Microwave Radiometer',
          confidence: 'inferred',
          colorHex: '#b47846',
          secondaryColorHex: '#d4a373',
          emissiveHex: '#78350f',
          emissiveIntensity: 0.2,
          roughness: 0.62,
          metalness: 0.08,
        },
        {
          id: 'cloud-deck',
          name: 'Ammonia & Water Cloud Weather Layer',
          state: 'Dense Gas',
          approximateBounds: true,
          innerFrac: 0.97,
          outerFrac: 1.0,
          tempRangeK: '125–800 K',
          pressureRangeGPa: '0–1 GPa',
          densityRangeGCm3: '0.0002–0.1 g/cm³',
          composition: 'NH₃, NH₄SH & H₂O clouds probed directly by Galileo Probe & Juno MWR',
          source: 'NASA Galileo Atmospheric Probe & Juno Microwave Radiometer',
          confidence: 'measured',
          colorHex: '#d6bfa3',
          secondaryColorHex: '#9c7858',
          emissiveHex: '#000000',
          emissiveIntensity: 0,
          roughness: 0.85,
          metalness: 0.02,
        },
      ],
    };
  }

  if (planet.id === 'saturn') {
    return {
      label: 'Saturn — Cassini Ring Seismology',
      usesNamedSolarSystemProfile: true,
      coreTempK: 11000,
      corePressureGPa: 1250,
      coreTempDisplay: '~10,000–12,000 K',
      corePressureDisplay: '~1,000–1,500 GPa',
      howWeKnow: 'NASA Cassini ring seismology and Grand Finale gravity (Mankovich & Fuller 2021).',
      magneticDynamo: 'Axisymmetric Metallic Hydrogen Dynamo',
      primarySource: 'NASA Cassini Ring Seismology & Gravity (Mankovich & Fuller 2021)',
      templates: [
        {
          id: 'diffuse-core',
          name: 'Dilute Rock-Ice-Hydrogen Core',
          state: 'Metallic Liquid',
          approximateBounds: true,
          innerFrac: 0.0,
          outerFrac: 0.6,
          tempRangeK: '~8,500–12,000 K',
          pressureRangeGPa: '~300–1,500 GPa',
          densityRangeGCm3: '1.5–6.0 g/cm³',
          composition: 'Stably stratified ~17 M⊕ rock & ice smoothly mixed into H/He (~0.6 R)',
          source: 'NASA Cassini C-Ring Kronoseismology (f-mode & g-mode waves)',
          confidence: 'inferred',
          colorHex: '#fef3c7',
          secondaryColorHex: '#fde68a',
          emissiveHex: '#eab308',
          emissiveIntensity: 1.25,
          roughness: 0.34,
          metalness: 0.45,
        },
        {
          id: 'metallic-h',
          name: 'Metallic Hydrogen & Helium-Rain Shell',
          state: 'Metallic Liquid',
          approximateBounds: true,
          innerFrac: 0.6,
          outerFrac: 0.78,
          tempRangeK: '~4,500–8,500 K',
          pressureRangeGPa: '~120–300 GPa',
          densityRangeGCm3: '0.6–1.5 g/cm³',
          composition: 'Conducting metallic H with immiscible He rain generating excess heat',
          source: 'NASA Cassini Grand Finale Gravity & Magnetometry',
          confidence: 'inferred',
          colorHex: '#38bdf8',
          secondaryColorHex: '#7dd3fc',
          emissiveHex: '#0284c7',
          emissiveIntensity: 0.68,
          roughness: 0.28,
          metalness: 0.62,
        },
        {
          id: 'molecular-h',
          name: 'Deep Molecular H₂–He Envelope',
          state: 'Dense Gas',
          approximateBounds: true,
          innerFrac: 0.78,
          outerFrac: 0.95,
          tempRangeK: '~600–4,500 K',
          pressureRangeGPa: '1–120 GPa',
          densityRangeGCm3: '0.08–0.6 g/cm³',
          composition: 'Deep ~9,000 km differentially rotating molecular hydrogen fluid',
          source: 'NASA Cassini Grand Finale Gravity Harmonics',
          confidence: 'inferred',
          colorHex: '#caa472',
          secondaryColorHex: '#e2c496',
          emissiveHex: '#78350f',
          emissiveIntensity: 0.16,
          roughness: 0.64,
          metalness: 0.06,
        },
        {
          id: 'cloud-deck',
          name: 'Ammonia Haze & Polar Hexagon Deck',
          state: 'Dense Gas',
          approximateBounds: true,
          innerFrac: 0.95,
          outerFrac: 1.0,
          tempRangeK: '95–600 K',
          pressureRangeGPa: '0–1 GPa',
          densityRangeGCm3: '0.0002–0.08 g/cm³',
          composition: 'Photochemical haze, ammonia ice & water-cloud deck',
          source: 'NASA Cassini CIRS / VIMS & Voyager Radio Occultation',
          confidence: 'measured',
          colorHex: '#e7d4b5',
          secondaryColorHex: '#c8b08a',
          emissiveHex: '#000000',
          emissiveIntensity: 0,
          roughness: 0.85,
          metalness: 0.02,
        },
      ],
    };
  }

  if (planet.id === 'uranus') {
    return {
      label: 'Uranus — Voyager 2 Gravity & Interior Model',
      usesNamedSolarSystemProfile: true,
      coreTempK: 5000,
      corePressureGPa: 800,
      coreTempDisplay: '~5,000 K',
      corePressureDisplay: '~800 GPa',
      howWeKnow: 'Voyager 2 flyby gravity and magnetic field measurements plus interior models only.',
      magneticDynamo: 'Off-Centre Multipolar Ionic Water-Mantle Dynamo (59° tilt)',
      primarySource: 'NASA Voyager 2 Flyby Gravity & Published Ice-Giant Interior Models',
      templates: [
        {
          id: 'rocky-core',
          name: 'Rocky Silicate-Iron Core (~0.2 R)',
          state: 'Solid',
          approximateBounds: true,
          innerFrac: 0.0,
          outerFrac: 0.2,
          tempRangeK: '~4,500–5,500 K',
          pressureRangeGPa: '~600–800 GPa',
          densityRangeGCm3: '9.0–13.0 g/cm³',
          composition: 'Compact silicate-iron core extending to ~0.2 R (possibly mixed with deep ices)',
          source: 'Voyager 2 Gravity Harmonics & Ice-Giant Interior Models',
          confidence: 'model',
          colorHex: '#e2e8f0',
          secondaryColorHex: '#cbd5e1',
          emissiveHex: '#94a3b8',
          emissiveIntensity: 0.72,
          roughness: 0.48,
          metalness: 0.35,
        },
        {
          id: 'ice-mantle',
          name: 'Water-Ammonia-Methane "Ice" Mantle',
          state: 'Superionic',
          stateDisplay: 'Ionic Fluid / Possibly Superionic',
          approximateBounds: true,
          innerFrac: 0.2,
          outerFrac: 0.78,
          tempRangeK: '~2,000–4,500 K',
          pressureRangeGPa: '~20–600 GPa',
          densityRangeGCm3: '1.8–4.5 g/cm³',
          composition: 'Hot, dense H₂O, NH₃ & CH₄ ionic fluid (possibly superionic at depth) reaching ~0.75–0.8 R',
          source: 'Voyager 2 Magnetometry & High-Pressure H₂O/NH₃/CH₄ Models',
          confidence: 'model',
          colorHex: '#06b6d4',
          secondaryColorHex: '#22d3ee',
          emissiveHex: '#0891b2',
          emissiveIntensity: 0.55,
          roughness: 0.3,
          metalness: 0.25,
        },
        {
          id: 'h-he-envelope',
          name: 'Hydrogen-Helium Deep Envelope',
          state: 'Dense Gas',
          approximateBounds: true,
          innerFrac: 0.78,
          outerFrac: 0.96,
          tempRangeK: '~150–2,000 K',
          pressureRangeGPa: '0.5–20 GPa',
          densityRangeGCm3: '0.05–0.5 g/cm³',
          composition: 'Compressed molecular H₂ (~83%), He (~15%) & methane envelope',
          source: 'Voyager 2 Radio Occultation & Gravity Models',
          confidence: 'inferred',
          colorHex: '#67e8f9',
          secondaryColorHex: '#a5f3fc',
          emissiveHex: '#155e75',
          emissiveIntensity: 0.14,
          roughness: 0.68,
          metalness: 0.04,
        },
        {
          id: 'cloud-deck',
          name: 'Methane-Haze Upper Cloud Deck',
          state: 'Dense Gas',
          approximateBounds: true,
          innerFrac: 0.96,
          outerFrac: 1.0,
          tempRangeK: '55–150 K',
          pressureRangeGPa: '0–0.5 GPa',
          densityRangeGCm3: '0.0002–0.05 g/cm³',
          composition: 'Pale cyan CH₄ ice clouds & H₂S haze layers',
          source: 'Voyager 2 IRIS / Imaging & Hubble / JWST Spectroscopy',
          confidence: 'measured',
          colorHex: '#a5f3fc',
          secondaryColorHex: '#67e8f9',
          emissiveHex: '#000000',
          emissiveIntensity: 0,
          roughness: 0.85,
          metalness: 0.02,
        },
      ],
    };
  }

  if (planet.id === 'neptune') {
    return {
      label: 'Neptune — Voyager 2 Gravity & Interior Model',
      usesNamedSolarSystemProfile: true,
      coreTempK: 6000,
      corePressureGPa: 800,
      coreTempDisplay: '~5,000–7,000 K',
      corePressureDisplay: '~800 GPa',
      howWeKnow: 'Voyager 2 flyby gravity and magnetic field measurements plus interior models only.',
      magneticDynamo: 'Off-Centre Multipolar Ionic Water-Mantle Dynamo (47° tilt)',
      primarySource: 'NASA Voyager 2 Flyby Gravity & Published Ice-Giant Interior Models',
      templates: [
        {
          id: 'rocky-core',
          name: 'Rocky Silicate-Iron Core (~0.25 R)',
          state: 'Solid',
          approximateBounds: true,
          innerFrac: 0.0,
          outerFrac: 0.25,
          tempRangeK: '~5,000–7,000 K',
          pressureRangeGPa: '~600–800 GPa',
          densityRangeGCm3: '9.5–13.5 g/cm³',
          composition: 'Silicate-iron core extending to ~0.25 R driving strong internal heat flux',
          source: 'Voyager 2 Gravity Harmonics & Ice-Giant Interior Models',
          confidence: 'model',
          colorHex: '#e2e8f0',
          secondaryColorHex: '#cbd5e1',
          emissiveHex: '#94a3b8',
          emissiveIntensity: 0.78,
          roughness: 0.46,
          metalness: 0.36,
        },
        {
          id: 'ice-mantle',
          name: 'Water-Ammonia-Methane "Ice" Mantle',
          state: 'Superionic',
          stateDisplay: 'Ionic Fluid / Possibly Superionic',
          approximateBounds: true,
          innerFrac: 0.25,
          outerFrac: 0.8,
          tempRangeK: '~2,000–5,000 K',
          pressureRangeGPa: '~20–600 GPa',
          densityRangeGCm3: '1.9–4.8 g/cm³',
          composition: 'Electrically conducting H₂O, NH₃ & CH₄ mantle (possibly superionic) to ~0.8 R',
          source: 'Voyager 2 Magnetometry & High-Pressure Ice-Giant Models',
          confidence: 'model',
          colorHex: '#2563eb',
          secondaryColorHex: '#3b82f6',
          emissiveHex: '#1d4ed8',
          emissiveIntensity: 0.58,
          roughness: 0.3,
          metalness: 0.26,
        },
        {
          id: 'h-he-envelope',
          name: 'Hydrogen-Helium Deep Envelope',
          state: 'Dense Gas',
          approximateBounds: true,
          innerFrac: 0.8,
          outerFrac: 0.96,
          tempRangeK: '~150–2,000 K',
          pressureRangeGPa: '0.5–20 GPa',
          densityRangeGCm3: '0.05–0.55 g/cm³',
          composition: 'Compressed molecular H₂ (~80%), He (~19%) & methane atmosphere',
          source: 'Voyager 2 Radio Occultation & Gravity Models',
          confidence: 'inferred',
          colorHex: '#3b82f6',
          secondaryColorHex: '#60a5fa',
          emissiveHex: '#1e3a8a',
          emissiveIntensity: 0.16,
          roughness: 0.66,
          metalness: 0.04,
        },
        {
          id: 'cloud-deck',
          name: 'Methane & H₂S Storm Cloud Deck',
          state: 'Dense Gas',
          approximateBounds: true,
          innerFrac: 0.96,
          outerFrac: 1.0,
          tempRangeK: '55–150 K',
          pressureRangeGPa: '0–0.5 GPa',
          densityRangeGCm3: '0.0002–0.05 g/cm³',
          composition: 'Deep-azure CH₄ cirrus clouds and supersonic equatorial wind bands',
          source: 'Voyager 2 Imaging & Hubble / JWST Infrared Observations',
          confidence: 'measured',
          colorHex: '#60a5fa',
          secondaryColorHex: '#3b82f6',
          emissiveHex: '#000000',
          emissiveIntensity: 0,
          roughness: 0.84,
          metalness: 0.02,
        },
      ],
    };
  }

  if (planet.id === 'io') {
    return {
      label: 'Tidally Heated Volcanic Silicate Moon (Galileo / Juno)',
      usesNamedSolarSystemProfile: true,
      coreTempK: 2000,
      corePressureGPa: 9,
      coreTempDisplay: '~1,800–2,200 K',
      corePressureDisplay: '~8–10 GPa',
      howWeKnow:
        'Galileo gravity and magnetometer flybys plus 2023–2024 Juno close passes constrained Io’s moment of inertia, metallic core size, and localized magma chambers beneath its crust.',
      magneticDynamo: 'No intrinsic dynamo; interacts strongly with Jupiter’s magnetosphere',
      primarySource: 'Galileo Gravity & Juno Close-Flyby Interior Models (Park et al. 2024)',
      templates: [
        {
          id: 'core',
          name: 'Iron–Iron Sulfide Core',
          state: 'Molten',
          stateDisplay: 'Liquid Fe–FeS (solid inner core uncertain)',
          approximateBounds: true,
          innerFrac: 0.0,
          outerFrac: 0.52,
          tempRangeK: '~1,800–2,200 K',
          pressureRangeGPa: '~5–9 GPa',
          densityRangeGCm3: '5.1–8.0 g/cm³',
          composition: 'Metallic Fe–Ni alloy with light sulfur (Fe–FeS) inferred from moment of inertia',
          source: 'Galileo Gravity & Anderson et al.',
          confidence: 'inferred',
          colorHex: '#f59e0b',
          secondaryColorHex: '#fbbf24',
          emissiveHex: '#d97706',
          emissiveIntensity: 0.9,
          roughness: 0.36,
          metalness: 0.55,
        },
        {
          id: 'silicate-mantle',
          name: 'Tidally Heated Silicate Mantle',
          state: 'Viscous Mantle',
          stateDisplay: 'Solid silicate with localized melt pockets',
          approximateBounds: true,
          innerFrac: 0.52,
          outerFrac: 0.95,
          tempRangeK: '~1,300–1,800 K',
          pressureRangeGPa: '~0.2–5 GPa',
          densityRangeGCm3: '3.2–3.5 g/cm³',
          composition: 'Mostly solid ultramafic silicates warmed by Jupiter tidal flexing, with partial-melt conduits feeding volcanoes (no global shallow magma ocean per Juno 2024)',
          source: 'Juno Tidal Love Number k2 (Park et al. 2024)',
          confidence: 'inferred',
          colorHex: '#c2410c',
          secondaryColorHex: '#ea580c',
          emissiveHex: '#9a3412',
          emissiveIntensity: 0.48,
          roughness: 0.72,
          metalness: 0.06,
        },
        {
          id: 'volcanic-crust',
          name: 'Basalt & Sulfur-Frost Crust',
          state: 'Solid',
          approximateBounds: true,
          innerFrac: 0.95,
          outerFrac: 1.0,
          tempRangeK: '110–1,300 K (lava vents > 1,600 K)',
          pressureRangeGPa: '0–0.2 GPa',
          densityRangeGCm3: '2.8–3.0 g/cm³',
          composition: 'Thick mafic silicate lithosphere (~30–50 km) coated with sulfur and SO₂ frost from 400+ active volcanoes',
          source: 'Galileo / Juno / New Horizons Infrared & Gravity',
          confidence: 'measured',
          colorHex: '#ca8a04',
          secondaryColorHex: '#a16207',
          emissiveHex: '#713f12',
          emissiveIntensity: 0.14,
          roughness: 0.88,
          metalness: 0.04,
        },
      ],
    };
  }

  if (planet.id === 'europa') {
    return {
      label: 'Subsurface-Ocean Icy Moon (Galileo Magnetometer & Gravity)',
      usesNamedSolarSystemProfile: true,
      coreTempK: 1700,
      corePressureGPa: 5,
      coreTempDisplay: '~1,500–2,000 K',
      corePressureDisplay: '~4–6 GPa',
      howWeKnow:
        'Galileo magnetometer measurements detected an induced magnetic field requiring a global salty ocean under the ice; gravity passes measured the dense rock-metal interior.',
      magneticDynamo: 'Induced field in global salty ocean (no core dynamo)',
      primarySource: 'Galileo Magnetometer & Gravity Science (Kivelson et al.; Anderson et al.)',
      templates: [
        {
          id: 'iron-core',
          name: 'Metallic Iron–Nickel Core',
          state: 'Solid',
          stateDisplay: 'Solid or partly molten Fe–FeS',
          approximateBounds: true,
          innerFrac: 0.0,
          outerFrac: 0.4,
          tempRangeK: '~1,500–2,000 K',
          pressureRangeGPa: '~3.5–5.5 GPa',
          densityRangeGCm3: '5.5–8.0 g/cm³',
          composition: 'Dense iron–nickel–sulfide core constrained by Galileo gravity moment of inertia',
          source: 'Galileo Gravity Science',
          confidence: 'inferred',
          colorHex: '#d97706',
          secondaryColorHex: '#f59e0b',
          emissiveHex: '#92400e',
          emissiveIntensity: 0.45,
          roughness: 0.48,
          metalness: 0.58,
        },
        {
          id: 'rocky-mantle',
          name: 'Silicate Rock Mantle',
          state: 'Solid',
          approximateBounds: true,
          innerFrac: 0.4,
          outerFrac: 0.92,
          tempRangeK: '~400–1,500 K',
          pressureRangeGPa: '~0.15–3.5 GPa',
          densityRangeGCm3: '3.2–3.5 g/cm³',
          composition: 'Rocky silicate seafloor in direct contact with the overlying ocean, potentially hosting hydrothermal vents',
          source: 'Galileo Gravity & Thermal Models',
          confidence: 'inferred',
          colorHex: '#78716c',
          secondaryColorHex: '#57534e',
          emissiveHex: '#292524',
          emissiveIntensity: 0.1,
          roughness: 0.86,
          metalness: 0.08,
        },
        {
          id: 'subsurface-ocean',
          name: 'Global Salty Liquid Ocean',
          state: 'Liquid Ocean',
          approximateBounds: true,
          innerFrac: 0.92,
          outerFrac: 0.985,
          tempRangeK: '~260–275 K',
          pressureRangeGPa: '~0.02–0.15 GPa',
          densityRangeGCm3: '1.0–1.15 g/cm³',
          composition: 'Global liquid water ocean (~60–150 km deep) with dissolved salts confirmed by Galileo magnetic induction',
          source: 'Galileo Magnetometer (Kivelson et al. 2000)',
          confidence: 'inferred',
          colorHex: '#0284c7',
          secondaryColorHex: '#0369a1',
          emissiveHex: '#075985',
          emissiveIntensity: 0.25,
          roughness: 0.24,
          metalness: 0.05,
        },
        {
          id: 'ice-shell',
          name: 'Fractured Water-Ice Shell',
          state: 'Solid',
          approximateBounds: true,
          innerFrac: 0.985,
          outerFrac: 1.0,
          tempRangeK: '90–260 K',
          pressureRangeGPa: '0–0.02 GPa',
          densityRangeGCm3: '0.92–0.94 g/cm³',
          composition: 'Brittle tectonic water-ice crust (~15–25 km thick) streaked with reddish hydrated salts and sulfuric acid',
          source: 'Galileo & Juno Imaging / Europa Clipper Reference Model',
          confidence: 'measured',
          colorHex: '#bae6fd',
          secondaryColorHex: '#93c5fd',
          emissiveHex: '#000000',
          emissiveIntensity: 0,
          roughness: 0.72,
          metalness: 0.02,
        },
      ],
    };
  }

  if (planet.id === 'ganymede') {
    return {
      label: 'Magnetized Ocean Moon (Galileo & Juno)',
      usesNamedSolarSystemProfile: true,
      coreTempK: 2200,
      corePressureGPa: 9,
      coreTempDisplay: '~1,900–2,500 K',
      corePressureDisplay: '~8–10 GPa',
      howWeKnow:
        'Galileo discovered Ganymede’s own intrinsic magnetic field (requiring a convecting metallic core), while Hubble aurora rocking and gravity passes point to a deep salty ocean.',
      magneticDynamo: 'Active intrinsic dipole dynamo (only moon known to generate its own field)',
      primarySource: 'Galileo Magnetometer/Gravity & Hubble Auroral Oval Observations',
      templates: [
        {
          id: 'metallic-core',
          name: 'Convecting Iron–Sulfide Core',
          state: 'Molten',
          stateDisplay: 'Liquid Fe–FeS outer core (possible solid inner core)',
          approximateBounds: true,
          innerFrac: 0.0,
          outerFrac: 0.3,
          tempRangeK: '~1,900–2,500 K',
          pressureRangeGPa: '~6–9 GPa',
          densityRangeGCm3: '5.5–8.0 g/cm³',
          composition: 'Convecting metallic iron–iron sulfide core generating Ganymede’s intrinsic magnetosphere',
          source: 'Galileo Magnetometer & Gravity',
          confidence: 'inferred',
          colorHex: '#f59e0b',
          secondaryColorHex: '#fbbf24',
          emissiveHex: '#d97706',
          emissiveIntensity: 0.82,
          roughness: 0.36,
          metalness: 0.62,
        },
        {
          id: 'silicate-mantle',
          name: 'Silicate Rock Mantle',
          state: 'Solid',
          approximateBounds: true,
          innerFrac: 0.3,
          outerFrac: 0.68,
          tempRangeK: '~400–1,900 K',
          pressureRangeGPa: '~1.2–6 GPa',
          densityRangeGCm3: '3.2–3.6 g/cm³',
          composition: 'Differentiated rocky silicate mantle surrounding the metallic core',
          source: 'Galileo Gravity Moment of Inertia',
          confidence: 'inferred',
          colorHex: '#78716c',
          secondaryColorHex: '#57534e',
          emissiveHex: '#292524',
          emissiveIntensity: 0.1,
          roughness: 0.85,
          metalness: 0.06,
        },
        {
          id: 'high-pressure-ice',
          name: 'High-Pressure Ice Mantle (Ice V/VI)',
          state: 'Solid',
          approximateBounds: true,
          innerFrac: 0.68,
          outerFrac: 0.88,
          tempRangeK: '~260–350 K',
          pressureRangeGPa: '~0.4–1.2 GPa',
          densityRangeGCm3: '1.25–1.38 g/cm³',
          composition: 'Dense high-pressure crystalline water-ice polymorphs beneath the liquid ocean',
          source: 'Vance et al. (2014) Interior Models',
          confidence: 'model',
          colorHex: '#1e3a8a',
          secondaryColorHex: '#1d4ed8',
          emissiveHex: '#172554',
          emissiveIntensity: 0.14,
          roughness: 0.56,
          metalness: 0.05,
        },
        {
          id: 'subsurface-ocean',
          name: 'Deep Salty Liquid Ocean',
          state: 'Liquid Ocean',
          approximateBounds: true,
          innerFrac: 0.88,
          outerFrac: 0.94,
          tempRangeK: '~255–270 K',
          pressureRangeGPa: '~0.15–0.4 GPa',
          densityRangeGCm3: '1.05–1.15 g/cm³',
          composition: 'Global subsurface saltwater ocean inferred from Hubble auroral oscillation measurements',
          source: 'Hubble Space Telescope (Saur et al. 2015)',
          confidence: 'inferred',
          colorHex: '#0284c7',
          secondaryColorHex: '#0ea5e9',
          emissiveHex: '#0369a1',
          emissiveIntensity: 0.24,
          roughness: 0.24,
          metalness: 0.04,
        },
        {
          id: 'ice-crust',
          name: 'Grooved & Cratered Ice Crust',
          state: 'Solid',
          approximateBounds: true,
          innerFrac: 0.94,
          outerFrac: 1.0,
          tempRangeK: '70–255 K',
          pressureRangeGPa: '0–0.15 GPa',
          densityRangeGCm3: '0.92–0.98 g/cm³',
          composition: 'Thick water-ice lithosphere (~150 km) with bright grooved terrain and dark ancient cratered plains',
          source: 'Galileo & Juno Imaging',
          confidence: 'measured',
          colorHex: '#94a3b8',
          secondaryColorHex: '#cbd5e1',
          emissiveHex: '#000000',
          emissiveIntensity: 0,
          roughness: 0.82,
          metalness: 0.02,
        },
      ],
    };
  }

  if (planet.id === 'callisto') {
    return {
      label: 'Partially Differentiated Ice–Rock Moon (Galileo)',
      usesNamedSolarSystemProfile: true,
      coreTempK: 500,
      corePressureGPa: 4,
      coreTempDisplay: '~350–650 K',
      corePressureDisplay: '~3.5–4.5 GPa',
      howWeKnow:
        'Galileo gravity data gave a high moment of inertia (~0.355), showing rock and ice never fully separated, while magnetic induction suggests a possible salty subsurface ocean.',
      magneticDynamo: 'Weak induced magnetic response (possible subsurface ocean or ionosphere)',
      primarySource: 'Galileo Gravity & Magnetometer Data (Anderson et al.; Zimmer et al.)',
      templates: [
        {
          id: 'rock-ice-core',
          name: 'Dense Rock–Ice Deep Interior',
          state: 'Solid',
          stateDisplay: 'Partially differentiated silicate & high-pressure ice',
          approximateBounds: true,
          innerFrac: 0.0,
          outerFrac: 0.72,
          tempRangeK: '~300–650 K',
          pressureRangeGPa: '~0.6–4.0 GPa',
          densityRangeGCm3: '2.0–2.4 g/cm³',
          composition: 'Compressed mixture of silicate rock, iron oxides, and dense ice polymorphs with rock fraction increasing toward centre',
          source: 'Galileo Gravity Science (I/MR² ≈ 0.355)',
          confidence: 'inferred',
          colorHex: '#57534e',
          secondaryColorHex: '#78716c',
          emissiveHex: '#1c1917',
          emissiveIntensity: 0.08,
          roughness: 0.88,
          metalness: 0.08,
        },
        {
          id: 'candidate-ocean',
          name: 'Candidate Subsurface Salty Ocean',
          state: 'Liquid Ocean',
          stateDisplay: 'Possible liquid ocean (~10–100 km)',
          approximateBounds: true,
          innerFrac: 0.72,
          outerFrac: 0.9,
          tempRangeK: '~250–270 K',
          pressureRangeGPa: '~0.2–0.6 GPa',
          densityRangeGCm3: '1.05–1.2 g/cm³',
          composition: 'Conductive brine layer (with ammonia antifreeze) suggested by Galileo magnetic induction, bounded by high-pressure ice',
          source: 'Galileo Magnetometer (Zimmer et al. 2000)',
          confidence: 'model',
          colorHex: '#0e7490',
          secondaryColorHex: '#155e75',
          emissiveHex: '#083344',
          emissiveIntensity: 0.2,
          roughness: 0.3,
          metalness: 0.04,
        },
        {
          id: 'ice-rock-crust',
          name: 'Ancient Cratered Ice–Rock Crust',
          state: 'Solid',
          approximateBounds: true,
          innerFrac: 0.9,
          outerFrac: 1.0,
          tempRangeK: '80–250 K',
          pressureRangeGPa: '0–0.2 GPa',
          densityRangeGCm3: '1.1–1.4 g/cm³',
          composition: 'Stiff, ancient icy lithosphere (~200–250 km) dusted with dark carbon-rich and silicate impact regolith',
          source: 'Galileo & Voyager Imaging',
          confidence: 'measured',
          colorHex: '#64748b',
          secondaryColorHex: '#475569',
          emissiveHex: '#000000',
          emissiveIntensity: 0,
          roughness: 0.9,
          metalness: 0.02,
        },
      ],
    };
  }

  if (planet.id === 'enceladus') {
    return {
      label: 'Hydrothermal Ocean Moon (Cassini Gravity, Libration & Plumes)',
      usesNamedSolarSystemProfile: true,
      coreTempK: 365,
      corePressureGPa: 0.05,
      coreTempDisplay: '~350–400 K (hydrothermal pores)',
      corePressureDisplay: '~0.04–0.06 GPa',
      howWeKnow:
        'Cassini measured Enceladus’s physical libration (proving the ice shell floats on a global ocean), mapped gravity, and flew directly through south-polar geyser plumes detecting salts, H₂, and silica nanoparticles.',
      magneticDynamo: 'None (plume plasma perturbs Saturn’s magnetosphere)',
      primarySource: 'Cassini Gravity, Libration & INMS/CDA Plume Data (Thomas et al. 2016; Hsu et al. 2015)',
      templates: [
        {
          id: 'porous-core',
          name: 'Porous Hydrated Silicate Core',
          state: 'Solid',
          stateDisplay: 'Porous water-percolated rock (~190 km radius)',
          approximateBounds: true,
          innerFrac: 0.0,
          outerFrac: 0.75,
          tempRangeK: '~280–400 K',
          pressureRangeGPa: '~0.01–0.05 GPa',
          densityRangeGCm3: '2.3–2.5 g/cm³',
          composition: 'Low-density porous chondritic silicates flexed by Saturn tides; circulating ocean water drives seafloor hydrothermal chemistry',
          source: 'Cassini Gravity & CDA Silica Nanoparticles (Hsu et al. 2015)',
          confidence: 'inferred',
          colorHex: '#78716c',
          secondaryColorHex: '#a8a29e',
          emissiveHex: '#44403c',
          emissiveIntensity: 0.16,
          roughness: 0.88,
          metalness: 0.05,
        },
        {
          id: 'global-ocean',
          name: 'Global Subsurface Liquid Ocean',
          state: 'Liquid Ocean',
          approximateBounds: true,
          innerFrac: 0.75,
          outerFrac: 0.91,
          tempRangeK: '~270–275 K',
          pressureRangeGPa: '~0.002–0.01 GPa',
          densityRangeGCm3: '1.01–1.03 g/cm³',
          composition: 'Global alkaline saltwater ocean (~35–45 km deep) containing sodium salts, carbonates, organics, and molecular hydrogen',
          source: 'Cassini Libration (Thomas et al. 2016) & INMS Plume Sampling',
          confidence: 'measured',
          colorHex: '#0284c7',
          secondaryColorHex: '#38bdf8',
          emissiveHex: '#0369a1',
          emissiveIntensity: 0.3,
          roughness: 0.2,
          metalness: 0.04,
        },
        {
          id: 'ice-shell',
          name: 'Floating Water-Ice Shell',
          state: 'Solid',
          approximateBounds: true,
          innerFrac: 0.91,
          outerFrac: 1.0,
          tempRangeK: '75–270 K',
          pressureRangeGPa: '0–0.002 GPa',
          densityRangeGCm3: '0.92 g/cm³',
          composition: 'Bright reflective water-ice shell averaging ~20–25 km thick, thinning to ~5 km over the active south-polar Tiger Stripes',
          source: 'Cassini Gravity & Topography',
          confidence: 'measured',
          colorHex: '#e0f2fe',
          secondaryColorHex: '#bae6fd',
          emissiveHex: '#000000',
          emissiveIntensity: 0,
          roughness: 0.68,
          metalness: 0.02,
        },
      ],
    };
  }

  if (planet.id === 'titan') {
    return {
      label: 'Organic-Haze Ocean Moon (Cassini–Huygens)',
      usesNamedSolarSystemProfile: true,
      coreTempK: 900,
      corePressureGPa: 4,
      coreTempDisplay: '~600–1,200 K',
      corePressureDisplay: '~3.5–4.5 GPa',
      howWeKnow:
        'Cassini tidal gravity measurements (Love number k2 ≈ 0.6) showed Titan flexes strongly over its orbit, requiring a global liquid ocean under its rigid ice shell; Huygens profiled the dense atmosphere.',
      magneticDynamo: 'None detected (sits inside Saturn’s magnetosphere)',
      primarySource: 'Cassini Radio Science & Huygens Probe (Iess et al. 2012)',
      templates: [
        {
          id: 'hydrated-core',
          name: 'Hydrated Silicate Core',
          state: 'Solid',
          approximateBounds: true,
          innerFrac: 0.0,
          outerFrac: 0.78,
          tempRangeK: '~400–1,000 K',
          pressureRangeGPa: '~0.8–4.0 GPa',
          densityRangeGCm3: '2.5–2.8 g/cm³',
          composition: 'Large hydrous silicate rock core (~2,000 km radius) retaining water bound in clay-like minerals',
          source: 'Cassini Gravity (Iess et al. 2010)',
          confidence: 'inferred',
          colorHex: '#78716c',
          secondaryColorHex: '#57534e',
          emissiveHex: '#292524',
          emissiveIntensity: 0.1,
          roughness: 0.88,
          metalness: 0.06,
        },
        {
          id: 'high-pressure-ice',
          name: 'High-Pressure Ice VI Mantle',
          state: 'Solid',
          approximateBounds: true,
          innerFrac: 0.78,
          outerFrac: 0.87,
          tempRangeK: '~260–320 K',
          pressureRangeGPa: '~0.4–0.8 GPa',
          densityRangeGCm3: '1.30–1.35 g/cm³',
          composition: 'Dense high-pressure water-ice mantle separating the rocky core from the liquid ocean',
          source: 'Cassini Interior Structure Models',
          confidence: 'model',
          colorHex: '#1e40af',
          secondaryColorHex: '#1e3a8a',
          emissiveHex: '#172554',
          emissiveIntensity: 0.14,
          roughness: 0.54,
          metalness: 0.05,
        },
        {
          id: 'subsurface-ocean',
          name: 'Global Water–Ammonia Ocean',
          state: 'Liquid Ocean',
          approximateBounds: true,
          innerFrac: 0.87,
          outerFrac: 0.96,
          tempRangeK: '~255–270 K',
          pressureRangeGPa: '~0.1–0.4 GPa',
          densityRangeGCm3: '1.05–1.2 g/cm³',
          composition: 'Global salty liquid water ocean (possibly enriched with ammonia) confirmed by Cassini tidal flexing',
          source: 'Cassini Tidal Gravity (Iess et al. 2012)',
          confidence: 'inferred',
          colorHex: '#0369a1',
          secondaryColorHex: '#0284c7',
          emissiveHex: '#0c4a6e',
          emissiveIntensity: 0.24,
          roughness: 0.24,
          metalness: 0.04,
        },
        {
          id: 'ice-crust-haze',
          name: 'Water-Ice Crust & Organic Haze',
          state: 'Solid',
          approximateBounds: true,
          innerFrac: 0.96,
          outerFrac: 1.0,
          tempRangeK: '94–255 K',
          pressureRangeGPa: '0–0.1 GPa',
          densityRangeGCm3: '0.92–0.96 g/cm³',
          composition: 'Rigid water-ice & methane-clathrate crust (~80–100 km) beneath methane seas and a thick 1.45-bar N₂/CH₄ orange-haze atmosphere',
          source: 'Cassini Radar & Huygens Surface Probe',
          confidence: 'measured',
          colorHex: '#d97706',
          secondaryColorHex: '#b45309',
          emissiveHex: '#78350f',
          emissiveIntensity: 0.1,
          roughness: 0.8,
          metalness: 0.02,
        },
      ],
    };
  }

  if (planet.id === 'titania') {
    return {
      label: 'Mid-Size Uranian Ice–Rock Moon (Voyager 2 & Thermal Models)',
      usesNamedSolarSystemProfile: true,
      coreTempK: 300,
      corePressureGPa: 0.5,
      coreTempDisplay: '~250–380 K',
      corePressureDisplay: '~0.4–0.6 GPa',
      howWeKnow:
        'Voyager 2 measured Titania’s bulk density (1.71 g/cm³ — roughly half rock, half ice) and photographed giant tectonic fault canyons; thermal models predict a differentiated core with a possible thin residual ocean.',
      magneticDynamo: 'None detected by Voyager 2',
      primarySource: 'Voyager 2 Radio Science & Castillo-Rogez et al. (2023) Ocean Models',
      templates: [
        {
          id: 'rocky-core',
          name: 'Silicate Rock Core',
          state: 'Solid',
          approximateBounds: true,
          innerFrac: 0.0,
          outerFrac: 0.66,
          tempRangeK: '~240–380 K',
          pressureRangeGPa: '~0.15–0.5 GPa',
          densityRangeGCm3: '2.5–3.0 g/cm³',
          composition: 'Hydrated rocky silicate core (~520 km radius) heated slightly by long-lived radioisotopes',
          source: 'Voyager 2 Density & Thermal Models',
          confidence: 'model',
          colorHex: '#78716c',
          secondaryColorHex: '#57534e',
          emissiveHex: '#292524',
          emissiveIntensity: 0.08,
          roughness: 0.88,
          metalness: 0.05,
        },
        {
          id: 'residual-ocean-ice',
          name: 'Water-Ice Mantle & Possible Thin Ocean',
          state: 'Solid',
          stateDisplay: 'Ice mantle with possible thin ammonia-brine layer',
          approximateBounds: true,
          innerFrac: 0.66,
          outerFrac: 0.92,
          tempRangeK: '~160–240 K',
          pressureRangeGPa: '~0.03–0.15 GPa',
          densityRangeGCm3: '0.94–1.05 g/cm³',
          composition: 'Crystalline water-ice mantle; NASA 2023 thermal models suggest a thin (<50 km) ammonia-rich liquid layer could survive above the core',
          source: 'Castillo-Rogez et al. (2023)',
          confidence: 'model',
          colorHex: '#0284c7',
          secondaryColorHex: '#0369a1',
          emissiveHex: '#0c4a6e',
          emissiveIntensity: 0.16,
          roughness: 0.5,
          metalness: 0.03,
        },
        {
          id: 'faulted-ice-crust',
          name: 'Faulted Water-Ice & CO₂ Crust',
          state: 'Solid',
          approximateBounds: true,
          innerFrac: 0.92,
          outerFrac: 1.0,
          tempRangeK: '70–160 K',
          pressureRangeGPa: '0–0.03 GPa',
          densityRangeGCm3: '0.92–0.96 g/cm³',
          composition: 'Cold water-ice crust scarred by 1,500-km Messina Chasmata canyons formed as the interior froze and expanded',
          source: 'Voyager 2 Imaging & Spectroscopy',
          confidence: 'measured',
          colorHex: '#94a3b8',
          secondaryColorHex: '#cbd5e1',
          emissiveHex: '#000000',
          emissiveIntensity: 0,
          roughness: 0.85,
          metalness: 0.02,
        },
      ],
    };
  }

  if (planet.id === 'triton') {
    return {
      label: 'Captured Kuiper Belt Cryovolcanic Moon (Voyager 2)',
      usesNamedSolarSystemProfile: true,
      coreTempK: 900,
      corePressureGPa: 2,
      coreTempDisplay: '~600–1,100 K',
      corePressureDisplay: '~1.6–2.2 GPa',
      howWeKnow:
        'Voyager 2 measured Triton’s high bulk density (2.06 g/cm³ — two-thirds rock/metal) and young cryovolcanic surface with active nitrogen geysers; tidal capture heating strongly differentiated its interior.',
      magneticDynamo: 'None detected by Voyager 2',
      primarySource: 'Voyager 2 Radio Science & Nimmo / Spencer Interior Models',
      templates: [
        {
          id: 'rock-metal-core',
          name: 'Dense Silicate–Metal Core',
          state: 'Solid',
          approximateBounds: true,
          innerFrac: 0.0,
          outerFrac: 0.68,
          tempRangeK: '~450–1,100 K',
          pressureRangeGPa: '~0.5–2.0 GPa',
          densityRangeGCm3: '3.2–3.8 g/cm³',
          composition: 'Large rocky silicate core (likely with a small iron-sulfide center) accounting for ~2/3 of Triton’s mass',
          source: 'Voyager 2 Bulk Density (2.06 g/cm³)',
          confidence: 'inferred',
          colorHex: '#78716c',
          secondaryColorHex: '#57534e',
          emissiveHex: '#292524',
          emissiveIntensity: 0.1,
          roughness: 0.86,
          metalness: 0.1,
        },
        {
          id: 'ice-ocean-mantle',
          name: 'Water-Ice Mantle & Candidate Ocean',
          state: 'Liquid Ocean',
          stateDisplay: 'Water-ice with possible ammonia-water ocean',
          approximateBounds: true,
          innerFrac: 0.68,
          outerFrac: 0.92,
          tempRangeK: '~180–260 K',
          pressureRangeGPa: '~0.08–0.5 GPa',
          densityRangeGCm3: '0.96–1.1 g/cm³',
          composition: 'Warm convecting water-ice mantle; residual heat from Triton’s retrograde capture plus ammonia antifreeze may maintain a subsurface ocean',
          source: 'Gaeman, Hier-Majumder & Roberts (2012)',
          confidence: 'model',
          colorHex: '#0ea5e9',
          secondaryColorHex: '#0284c7',
          emissiveHex: '#075985',
          emissiveIntensity: 0.2,
          roughness: 0.34,
          metalness: 0.04,
        },
        {
          id: 'nitrogen-ice-crust',
          name: 'Nitrogen & Water-Ice Crust',
          state: 'Solid',
          approximateBounds: true,
          innerFrac: 0.92,
          outerFrac: 1.0,
          tempRangeK: '38–180 K',
          pressureRangeGPa: '0–0.08 GPa',
          densityRangeGCm3: '0.92–1.02 g/cm³',
          composition: 'Water-ice bedrock overlain by cantaloupe terrain and seasonal frozen N₂, CH₄, and CO₂ veneers erupting dark nitrogen plumes',
          source: 'Voyager 2 Imaging & IRIS Spectroscopy',
          confidence: 'measured',
          colorHex: '#cbd5e1',
          secondaryColorHex: '#94a3b8',
          emissiveHex: '#000000',
          emissiveIntensity: 0,
          roughness: 0.78,
          metalness: 0.02,
        },
      ],
    };
  }

  return null;
}

function getArchetypeSpec(
  planet: CelestialBodyData,
  archetype: InteriorArchetype
): InteriorSpecResult {
  const namedSolar = getSolarSystemInteriorSpec(planet);
  if (namedSolar) {
    return namedSolar;
  }

  const massScale = Math.max(0.15, Math.pow(Math.max(0.05, planet.massEarth), 0.55));
  const withExoMeta = (
    spec: Omit<InteriorSpecResult, 'usesNamedSolarSystemProfile'>
  ): InteriorSpecResult => ({
    ...spec,
    usesNamedSolarSystemProfile: false,
  });
  switch (archetype) {
    case 'terrestrial-earth':
      return withExoMeta({
        label: 'Differentiated Silicate-Iron Terrestrial Model',
        coreTempK: Math.round(5700 * Math.pow(massScale, 0.3)),
        corePressureGPa: Math.round(360 * massScale),
        magneticDynamo: 'Active Geodynamo (Liquid Fe-Ni Outer Core)',
        primarySource: 'Published Terrestrial Exoplanet Structure Model (scaled to PREM)',
        templates: [
          {
            id: 'inner-core',
            name: 'Solid Inner Core',
            state: 'Solid',
            innerFrac: 0.0,
            outerFrac: 0.2,
            tempRangeK: '5,400–6,000 K',
            pressureRangeGPa: '330–360 GPa',
            densityRangeGCm3: '12.5–13.5 g/cm³',
            composition: 'Crystalline Fe-Ni alloy (hcp phase)',
            source: 'Published Terrestrial Interior Scaling Model',
            confidence: 'model',
            colorHex: '#fff5cf',
            secondaryColorHex: '#fde047',
            emissiveHex: '#ffcf54',
            emissiveIntensity: 1.55,
            roughness: 0.28,
            metalness: 0.65,
          },
          {
            id: 'outer-core',
            name: 'Liquid Outer Core',
            state: 'Molten',
            innerFrac: 0.2,
            outerFrac: 0.54,
            tempRangeK: '4,000–5,400 K',
            pressureRangeGPa: '135–330 GPa',
            densityRangeGCm3: '9.8–12.2 g/cm³',
            composition: 'Convecting molten Fe-Ni & light S/O',
            source: 'Published Terrestrial Interior Scaling Model',
            confidence: 'model',
            colorHex: '#f59e0b',
            secondaryColorHex: '#fbbf24',
            emissiveHex: '#f59e0b',
            emissiveIntensity: 0.95,
            roughness: 0.36,
            metalness: 0.45,
          },
          {
            id: 'lower-mantle',
            name: 'Lower Silicate Mantle',
            state: 'Viscous Mantle',
            innerFrac: 0.54,
            outerFrac: 0.86,
            tempRangeK: '2,200–4,000 K',
            pressureRangeGPa: '24–135 GPa',
            densityRangeGCm3: '4.4–5.6 g/cm³',
            composition: 'Bridgmanite & ferropericlase silicates',
            source: 'Published Terrestrial Interior Scaling Model',
            confidence: 'model',
            colorHex: '#c2410c',
            secondaryColorHex: '#ea580c',
            emissiveHex: '#9a3412',
            emissiveIntensity: 0.45,
            roughness: 0.72,
            metalness: 0.08,
          },
          {
            id: 'upper-mantle',
            name: 'Upper Mantle & Asthenosphere',
            state: 'Viscous Mantle',
            innerFrac: 0.86,
            outerFrac: 0.955,
            tempRangeK: '1,100–2,200 K',
            pressureRangeGPa: '1–24 GPa',
            densityRangeGCm3: '3.3–4.0 g/cm³',
            composition: 'Olivine, pyroxene & garnet peridotite',
            source: 'Published Terrestrial Interior Scaling Model',
            confidence: 'model',
            colorHex: '#7c2d12',
            secondaryColorHex: '#9a3412',
            emissiveHex: '#431407',
            emissiveIntensity: 0.16,
            roughness: 0.82,
            metalness: 0.05,
          },
          {
            id: 'crust',
            name: 'Lithospheric Crust & Hydrosphere',
            state: 'Solid',
            innerFrac: 0.955,
            outerFrac: 1.0,
            tempRangeK: '260–1,100 K',
            pressureRangeGPa: '0–1 GPa',
            densityRangeGCm3: '2.7–3.0 g/cm³',
            composition: 'Silicate crust with possible surface ocean layer',
            source: 'Published Terrestrial Interior Scaling Model',
            confidence: 'model',
            colorHex: '#334155',
            secondaryColorHex: '#475569',
            emissiveHex: '#000000',
            emissiveIntensity: 0,
            roughness: 0.88,
            metalness: 0.04,
          },
        ],
      });

    case 'iron-rich-mercury':
      return withExoMeta({
        label: 'Iron-Rich Super-Mercury Exoplanet Model',
        coreTempK: 2150,
        corePressureGPa: 40,
        magneticDynamo: 'Weak Offset Dynamo (~1% Earth dipole)',
        primarySource: 'NASA Planetary Fact Sheet & MESSENGER Gravity / Libration Models',
        templates: [
          {
            id: 'inner-core',
            name: 'Solid Iron Inner Core',
            state: 'Solid',
            innerFrac: 0.0,
            outerFrac: 0.38,
            tempRangeK: '1,950–2,150 K',
            pressureRangeGPa: '32–40 GPa',
            densityRangeGCm3: '8.2–8.8 g/cm³',
            composition: 'Dense solid metallic Fe-Ni core',
            source: 'NASA MESSENGER Spin-State & Gravity Model (Genova et al. 2019)',
            confidence: 'inferred',
            colorHex: '#fef3c7',
            secondaryColorHex: '#fcd34d',
            emissiveHex: '#fbbf24',
            emissiveIntensity: 1.25,
            roughness: 0.3,
            metalness: 0.72,
          },
          {
            id: 'outer-core',
            name: 'Molten Fe-S Outer Core',
            state: 'Molten',
            innerFrac: 0.38,
            outerFrac: 0.82,
            tempRangeK: '1,650–1,950 K',
            pressureRangeGPa: '6–32 GPa',
            densityRangeGCm3: '6.8–7.6 g/cm³',
            composition: 'Oversized liquid iron-sulfide alloy (~82% of radius)',
            source: 'NASA MESSENGER Gravity & Earth-Based Radar Libration',
            confidence: 'inferred',
            colorHex: '#d97706',
            secondaryColorHex: '#f59e0b',
            emissiveHex: '#b45309',
            emissiveIntensity: 0.72,
            roughness: 0.38,
            metalness: 0.55,
          },
          {
            id: 'mantle',
            name: 'Thin Silicate Mantle',
            state: 'Solid',
            innerFrac: 0.82,
            outerFrac: 0.94,
            tempRangeK: '900–1,650 K',
            pressureRangeGPa: '1–6 GPa',
            densityRangeGCm3: '3.2–3.5 g/cm³',
            composition: 'Magnesium-rich enstatite & olivine mantle (~400 km thick)',
            source: 'NASA Planetary Fact Sheet & MESSENGER Interior Models',
            confidence: 'model',
            colorHex: '#78350f',
            secondaryColorHex: '#92400e',
            emissiveHex: '#451a03',
            emissiveIntensity: 0.14,
            roughness: 0.84,
            metalness: 0.06,
          },
          {
            id: 'crust',
            name: 'Cratered Silicate Crust',
            state: 'Solid',
            innerFrac: 0.94,
            outerFrac: 1.0,
            tempRangeK: '100–700 K',
            pressureRangeGPa: '0–1 GPa',
            densityRangeGCm3: '2.8–3.0 g/cm³',
            composition: 'Graphite-darkened impact regolith & volcanic plains',
            source: 'NASA MESSENGER XRS / GRS Surface Composition',
            confidence: 'measured',
            colorHex: '#52525b',
            secondaryColorHex: '#71717a',
            emissiveHex: '#000000',
            emissiveIntensity: 0,
            roughness: 0.92,
            metalness: 0.05,
          },
        ],
      });

    case 'lava-super-earth':
      return withExoMeta({
        label: 'Tidally Heated Magma World Model',
        coreTempK: Math.round(6800 * Math.pow(massScale, 0.25)),
        corePressureGPa: Math.round(920 * massScale),
        magneticDynamo: 'Extreme Convective Core & Magma Dynamo',
        primarySource: 'Published Super-Earth / Magma Ocean Interior Models',
        templates: [
          {
            id: 'inner-core',
            name: 'Super-Compressed Iron Core',
            state: 'Solid',
            innerFrac: 0.0,
            outerFrac: 0.26,
            tempRangeK: '6,200–7,400 K',
            pressureRangeGPa: '650–1,100 GPa',
            densityRangeGCm3: '14.5–17.5 g/cm³',
            composition: 'Ultra-dense iron-nickel & carbon alloy',
            source: 'Published Super-Earth Equation-of-State Models',
            confidence: 'model',
            colorHex: '#ffffff',
            secondaryColorHex: '#fef08a',
            emissiveHex: '#fde047',
            emissiveIntensity: 1.8,
            roughness: 0.24,
            metalness: 0.7,
          },
          {
            id: 'outer-core',
            name: 'Superheated Liquid Core',
            state: 'Molten',
            innerFrac: 0.26,
            outerFrac: 0.56,
            tempRangeK: '4,600–6,200 K',
            pressureRangeGPa: '260–650 GPa',
            densityRangeGCm3: '11.0–14.5 g/cm³',
            composition: 'Turbulent molten iron-silicon core',
            source: 'Published Super-Earth Equation-of-State Models',
            confidence: 'model',
            colorHex: '#fb923c',
            secondaryColorHex: '#fbbf24',
            emissiveHex: '#f97316',
            emissiveIntensity: 1.2,
            roughness: 0.34,
            metalness: 0.4,
          },
          {
            id: 'mantle',
            name: 'Deep Magma & Carbide Mantle',
            state: 'Molten',
            innerFrac: 0.56,
            outerFrac: 0.91,
            tempRangeK: '2,600–4,600 K',
            pressureRangeGPa: '18–260 GPa',
            densityRangeGCm3: '4.5–6.8 g/cm³',
            composition: 'Partially molten silicates & high-P carbide',
            source: 'Published Super-Earth Interior Models',
            confidence: 'model',
            colorHex: '#dc2626',
            secondaryColorHex: '#ef4444',
            emissiveHex: '#dc2626',
            emissiveIntensity: 0.82,
            roughness: 0.58,
            metalness: 0.1,
          },
          {
            id: 'crust',
            name: 'Magma Ocean & Basalt Slabs',
            state: 'Molten',
            innerFrac: 0.91,
            outerFrac: 1.0,
            tempRangeK: '1,400–2,600 K',
            pressureRangeGPa: '0–18 GPa',
            densityRangeGCm3: '2.7–3.2 g/cm³',
            composition: 'Molten lava lakes & fractured obsidian crust',
            source: 'Published Magma-Ocean Exoplanet Models',
            confidence: 'model',
            colorHex: '#451a03',
            secondaryColorHex: '#ea580c',
            emissiveHex: '#9a3412',
            emissiveIntensity: 0.5,
            roughness: 0.65,
            metalness: 0.12,
          },
        ],
      });

    case 'cryo-ocean-world':
      return withExoMeta({
        label: 'Subsurface Ocean & High-Pressure Ice Model',
        coreTempK: 2600,
        corePressureGPa: 95,
        magneticDynamo: 'Induced Saline Ocean Magnetic Field',
        primarySource: 'Published Ocean-World Interior Models',
        templates: [
          {
            id: 'core',
            name: 'Silicate-Iron Inner Core',
            state: 'Solid',
            innerFrac: 0.0,
            outerFrac: 0.36,
            tempRangeK: '1,800–2,600 K',
            pressureRangeGPa: '42–95 GPa',
            densityRangeGCm3: '4.2–6.0 g/cm³',
            composition: 'Hydrated iron-silicate rocky core',
            source: 'Published Ice/Ocean World Interior Models',
            confidence: 'model',
            colorHex: '#fbbf24',
            secondaryColorHex: '#d97706',
            emissiveHex: '#d97706',
            emissiveIntensity: 0.9,
            roughness: 0.55,
            metalness: 0.35,
          },
          {
            id: 'high-p-ice',
            name: 'High-Pressure Ice VI / VII Mantle',
            state: 'Solid',
            innerFrac: 0.36,
            outerFrac: 0.74,
            tempRangeK: '320–1,200 K',
            pressureRangeGPa: '2–42 GPa',
            densityRangeGCm3: '1.3–2.1 g/cm³',
            composition: 'Exotic crystalline high-pressure water ice',
            source: 'High-Pressure Water Phase Diagram Models',
            confidence: 'model',
            colorHex: '#1d4ed8',
            secondaryColorHex: '#2563eb',
            emissiveHex: '#1e40af',
            emissiveIntensity: 0.38,
            roughness: 0.38,
            metalness: 0.12,
          },
          {
            id: 'subsurface-ocean',
            name: 'Global Subsurface Liquid Ocean',
            state: 'Liquid Ocean',
            innerFrac: 0.74,
            outerFrac: 0.91,
            tempRangeK: '268–320 K',
            pressureRangeGPa: '0.1–2 GPa',
            densityRangeGCm3: '1.02–1.15 g/cm³',
            composition: 'Saline liquid H₂O & dissolved ammonia',
            source: 'Published Cryo-Ocean World Models',
            confidence: 'model',
            colorHex: '#0284c7',
            secondaryColorHex: '#38bdf8',
            emissiveHex: '#0ea5e9',
            emissiveIntensity: 0.52,
            roughness: 0.22,
            metalness: 0.1,
          },
          {
            id: 'ice-crust',
            name: 'Cryogenic Water-Ice Lithosphere',
            state: 'Solid',
            innerFrac: 0.91,
            outerFrac: 1.0,
            tempRangeK: '90–268 K',
            pressureRangeGPa: '0–0.1 GPa',
            densityRangeGCm3: '0.92–0.98 g/cm³',
            composition: 'Tectonic Ice Ih shell & nitrogen frost',
            source: 'Published Cryo-Ocean World Models',
            confidence: 'model',
            colorHex: '#bae6fd',
            secondaryColorHex: '#e0f2fe',
            emissiveHex: '#0284c7',
            emissiveIntensity: 0.08,
            roughness: 0.45,
            metalness: 0.05,
          },
        ],
      });

    case 'gas-giant':
      return withExoMeta({
        label: 'Metallic-Hydrogen Gas Giant Model',
        coreTempK: planet.kind === 'hot-jupiter' ? 32000 : 24000,
        corePressureGPa: 4200,
        magneticDynamo: 'Intense Liquid Metallic Hydrogen Dynamo',
        primarySource: 'NASA Planetary Fact Sheets & Published Giant-Planet Models',
        templates: [
          {
            id: 'fuzzy-core',
            name: 'Dilute Rock & Metallic-Ice Core',
            state: 'Solid',
            innerFrac: 0.0,
            outerFrac: 0.22,
            tempRangeK: '20,000–32,000 K',
            pressureRangeGPa: '3,000–4,500 GPa',
            densityRangeGCm3: '4.0–12.0 g/cm³',
            composition: 'Silicate rock, iron & superheated heavy ices',
            source: 'Published Gas-Giant Structure Models',
            confidence: 'model',
            colorHex: '#f8fafc',
            secondaryColorHex: '#c7d2fe',
            emissiveHex: '#a5b4fc',
            emissiveIntensity: 1.65,
            roughness: 0.3,
            metalness: 0.5,
          },
          {
            id: 'metallic-h',
            name: 'Liquid Metallic Hydrogen Mantle',
            state: 'Metallic Liquid',
            innerFrac: 0.22,
            outerFrac: 0.76,
            tempRangeK: '6,000–20,000 K',
            pressureRangeGPa: '200–3,000 GPa',
            densityRangeGCm3: '1.0–4.0 g/cm³',
            composition: 'Electrically conducting degenerate H & He',
            source: 'Published Gas-Giant Structure Models',
            confidence: 'model',
            colorHex: '#38bdf8',
            secondaryColorHex: '#818cf8',
            emissiveHex: '#0284c7',
            emissiveIntensity: 0.78,
            roughness: 0.24,
            metalness: 0.68,
          },
          {
            id: 'molecular-h',
            name: 'Supercritical Molecular Hydrogen',
            state: 'Dense Gas',
            innerFrac: 0.76,
            outerFrac: 0.94,
            tempRangeK: '800–6,000 K',
            pressureRangeGPa: '1–200 GPa',
            densityRangeGCm3: '0.1–1.0 g/cm³',
            composition: 'Supercritical fluid H₂, He & helium rain',
            source: 'Published Gas-Giant Structure Models',
            confidence: 'model',
            colorHex: '#b47846',
            secondaryColorHex: '#d4a373',
            emissiveHex: '#78350f',
            emissiveIntensity: 0.2,
            roughness: 0.62,
            metalness: 0.08,
          },
          {
            id: 'cloud-deck',
            name: 'Banded Tropospheric Cloud Deck',
            state: 'Dense Gas',
            innerFrac: 0.94,
            outerFrac: 1.0,
            tempRangeK: `${Math.max(95, Math.round(planet.meanTempK))}–800 K`,
            pressureRangeGPa: '0–1 GPa',
            densityRangeGCm3: '0.0002–0.1 g/cm³',
            composition: 'Ammonia, silicate or sulfide condensates & H₂/He',
            source: 'Published Gas-Giant Atmosphere Models',
            confidence: 'model',
            colorHex: '#d6bfa3',
            secondaryColorHex: '#9c7858',
            emissiveHex: '#000000',
            emissiveIntensity: 0,
            roughness: 0.85,
            metalness: 0.02,
          },
        ],
      });

    case 'ice-giant':
      return withExoMeta({
        label: 'Superionic Water-Ammonia Ice Giant Model',
        coreTempK: 5400,
        corePressureGPa: 750,
        magneticDynamo: 'Multi-Polar Ionic Water Mantle Dynamo',
        primarySource: 'NASA Planetary Fact Sheets & Voyager 2 Gravity Models (Helled et al. 2020)',
        templates: [
          {
            id: 'rocky-core',
            name: 'Silicate-Iron Rocky Core',
            state: 'Solid',
            innerFrac: 0.0,
            outerFrac: 0.24,
            tempRangeK: '4,800–5,600 K',
            pressureRangeGPa: '500–800 GPa',
            densityRangeGCm3: '8.0–13.0 g/cm³',
            composition: 'Iron, nickel & high-pressure silicates',
            source: 'NASA Planetary Fact Sheet & Published Ice-Giant Models',
            confidence: 'model',
            colorHex: '#fde68a',
            secondaryColorHex: '#f59e0b',
            emissiveHex: '#f59e0b',
            emissiveIntensity: 1.25,
            roughness: 0.35,
            metalness: 0.5,
          },
          {
            id: 'superionic-mantle',
            name: 'Superionic Water-Ammonia Mantle',
            state: 'Superionic',
            innerFrac: 0.24,
            outerFrac: 0.78,
            tempRangeK: '1,800–4,800 K',
            pressureRangeGPa: '20–500 GPa',
            densityRangeGCm3: '1.8–4.8 g/cm³',
            composition: 'Ionic H₂O, NH₃, CH₄ fluid & possible diamond rain',
            source: 'NASA Voyager 2 Gravity / Magnetic Field & Published Models',
            confidence: 'model',
            colorHex: '#06b6d4',
            secondaryColorHex: '#0891b2',
            emissiveHex: '#0891b2',
            emissiveIntensity: 0.74,
            roughness: 0.28,
            metalness: 0.32,
          },
          {
            id: 'h-he-envelope',
            name: 'Hydrogen-Helium-Methane Envelope',
            state: 'Dense Gas',
            innerFrac: 0.78,
            outerFrac: 0.94,
            tempRangeK: '180–1,800 K',
            pressureRangeGPa: '0.2–20 GPa',
            densityRangeGCm3: '0.05–0.8 g/cm³',
            composition: 'Compressed H₂, He & ~2.3% methane gas',
            source: 'NASA Planetary Fact Sheet & Voyager 2 Radio Occultation',
            confidence: 'model',
            colorHex: '#2563eb',
            secondaryColorHex: '#3b82f6',
            emissiveHex: '#1d4ed8',
            emissiveIntensity: 0.24,
            roughness: 0.56,
            metalness: 0.06,
          },
          {
            id: 'methane-clouds',
            name: 'Upper Methane Cloud Deck',
            state: 'Dense Gas',
            innerFrac: 0.94,
            outerFrac: 1.0,
            tempRangeK: '55–180 K',
            pressureRangeGPa: '0–0.2 GPa',
            densityRangeGCm3: '0.0004–0.05 g/cm³',
            composition: 'Frozen methane cirrus & H₂S haze layers',
            source: 'NASA Voyager 2 & Hubble / JWST Spectroscopy',
            confidence: 'measured',
            colorHex: '#7dd3fc',
            secondaryColorHex: '#38bdf8',
            emissiveHex: '#000000',
            emissiveIntensity: 0,
            roughness: 0.78,
            metalness: 0.02,
          },
        ],
      });

    case 'arid-terrestrial':
    default:
      return withExoMeta({
        label: 'Dense Silicate-Iron Terrestrial Model',
        coreTempK: Math.round(5200 * Math.pow(massScale, 0.25)),
        corePressureGPa: Math.round(310 * massScale),
        magneticDynamo: 'Weak / Thermal Convection Core',
        primarySource: 'Published Terrestrial Planet Interior Models',
        templates: [
          {
            id: 'inner-core',
            name: 'Dense Metallic Inner Core',
            state: 'Solid',
            innerFrac: 0.0,
            outerFrac: 0.22,
            tempRangeK: '4,800–5,600 K',
            pressureRangeGPa: '240–300 GPa',
            densityRangeGCm3: '11.5–12.5 g/cm³',
            composition: 'Fe-Ni-S compressed metallic alloy',
            source: 'Published Terrestrial Interior Models',
            confidence: 'model',
            colorHex: '#fef3c7',
            secondaryColorHex: '#fbbf24',
            emissiveHex: '#f59e0b',
            emissiveIntensity: 1.35,
            roughness: 0.3,
            metalness: 0.62,
          },
          {
            id: 'outer-core',
            name: 'Molten Fe-Ni Outer Core',
            state: 'Molten',
            innerFrac: 0.22,
            outerFrac: 0.54,
            tempRangeK: '3,500–4,800 K',
            pressureRangeGPa: '110–240 GPa',
            densityRangeGCm3: '9.2–11.5 g/cm³',
            composition: 'Liquid iron-nickel core',
            source: 'Published Terrestrial Interior Models',
            confidence: 'model',
            colorHex: '#ea580c',
            secondaryColorHex: '#f97316',
            emissiveHex: '#ea580c',
            emissiveIntensity: 0.85,
            roughness: 0.38,
            metalness: 0.42,
          },
          {
            id: 'mantle',
            name: 'Silicate Oxide Mantle',
            state: 'Viscous Mantle',
            innerFrac: 0.54,
            outerFrac: 0.94,
            tempRangeK: '1,200–3,500 K',
            pressureRangeGPa: '2–110 GPa',
            densityRangeGCm3: '3.4–5.3 g/cm³',
            composition: 'Olivine, pyroxene & deep bridgmanite silicate mantle',
            source: 'Published Terrestrial Interior Models',
            confidence: 'model',
            colorHex: '#9a3412',
            secondaryColorHex: '#b45309',
            emissiveHex: '#7c2d12',
            emissiveIntensity: 0.34,
            roughness: 0.78,
            metalness: 0.06,
          },
          {
            id: 'crust',
            name: 'Volcanic Basalt Crust',
            state: 'Solid',
            innerFrac: 0.94,
            outerFrac: 1.0,
            tempRangeK: `${Math.round(planet.meanTempK)}–1,200 K`,
            pressureRangeGPa: '0–2 GPa',
            densityRangeGCm3: '2.8–3.0 g/cm³',
            composition: 'Thick volcanic basalt crust & stagnant-lid lithosphere',
            source: 'Published Terrestrial Interior Models',
            confidence: 'model',
            colorHex: '#7c3f2c',
            secondaryColorHex: '#9a543c',
            emissiveHex: '#000000',
            emissiveIntensity: 0,
            roughness: 0.9,
            metalness: 0.04,
          },
        ],
      });
  }
}

/**
 * Generates the physical internal structure model for a selected planet (or Moon),
 * computing exact kilometer depths, density ranges, data sources, and confidence
 * for every concentric interior shell.
 */
export function buildPlanetaryInteriorProfile(
  planet: CelestialBodyData
): PlanetaryInteriorProfile {
  const archetype = resolveInteriorArchetype(planet);
  const spec = getArchetypeSpec(planet, archetype);
  const radiusKm = Math.max(50, planet.radiusKm);

  const layers: PlanetaryInteriorLayer[] = spec.templates.map((tpl) => ({
    ...tpl,
    outerDepthKm: Math.round((1 - tpl.outerFrac) * radiusKm),
    innerDepthKm: Math.round((1 - tpl.innerFrac) * radiusKm),
    innerRadiusKm: Math.round(tpl.innerFrac * radiusKm),
    outerRadiusKm: Math.round(tpl.outerFrac * radiusKm),
  }));

  return {
    planetId: planet.id,
    planetName: planet.name,
    archetype,
    archetypeLabel: spec.label,
    usesNamedSolarSystemProfile: spec.usesNamedSolarSystemProfile,
    coreTempK: spec.coreTempK,
    corePressureGPa: spec.corePressureGPa,
    coreTempDisplay: spec.coreTempDisplay ?? `~${spec.coreTempK.toLocaleString()} K`,
    corePressureDisplay:
      spec.corePressureDisplay ?? `~${spec.corePressureGPa.toLocaleString()} GPa`,
    howWeKnow:
      spec.howWeKnow ??
      'Inferred from exoplanet mass-radius scaling and theoretical interior models; no direct seismic or gravity measurements.',
    magneticDynamo: spec.magneticDynamo,
    radiusKm,
    primarySource: spec.primarySource,
    layers,
  };
}

interface MoonPhysicalMetadata {
  designation: string;
  radiusKm: number;
  massEarth: number;
  meanTempK: number;
  gravityG: number;
  spectralOrClass: string;
  discoveryInfo: string;
  summary: string;
  axialTiltDeg: number;
}

const PROFILED_MOON_METADATA: Record<string, MoonPhysicalMetadata> = {
  moon: {
    designation: 'Earth I',
    radiusKm: 1737.4,
    massEarth: 0.0123,
    meanTempK: 220,
    gravityG: 0.1654,
    spectralOrClass: 'Differentiated Silicate Satellite',
    discoveryInfo: 'Apollo Passive Seismic Experiment & NASA GRAIL',
    summary: 'Differentiated silicate moon probed by Apollo seismometers and GRAIL.',
    axialTiltDeg: 6.68,
  },
  io: {
    designation: 'Jupiter I',
    radiusKm: 1821.6,
    massEarth: 0.015,
    meanTempK: 110,
    gravityG: 0.183,
    spectralOrClass: 'Volcanic Galilean Satellite',
    discoveryInfo: 'Galileo Galilei (1610) · Probed by Galileo & Juno',
    summary: 'Most volcanically active body in the Solar System, heated by Jupiter tidal flexing.',
    axialTiltDeg: 0.05,
  },
  europa: {
    designation: 'Jupiter II',
    radiusKm: 1560.8,
    massEarth: 0.008,
    meanTempK: 102,
    gravityG: 0.134,
    spectralOrClass: 'Oceanic Icy Galilean Satellite',
    discoveryInfo: 'Galileo Galilei (1610) · Probed by Galileo',
    summary: 'Fractured water-ice shell floating above a global salty subsurface ocean.',
    axialTiltDeg: 0.1,
  },
  ganymede: {
    designation: 'Jupiter III',
    radiusKm: 2634.1,
    massEarth: 0.0248,
    meanTempK: 110,
    gravityG: 0.146,
    spectralOrClass: 'Magnetized Galilean Satellite',
    discoveryInfo: 'Galileo Galilei (1610) · Probed by Galileo & Juno',
    summary: 'Largest moon in the Solar System and the only satellite with its own intrinsic magnetic dynamo.',
    axialTiltDeg: 0.2,
  },
  callisto: {
    designation: 'Jupiter IV',
    radiusKm: 2410.3,
    massEarth: 0.018,
    meanTempK: 134,
    gravityG: 0.126,
    spectralOrClass: 'Ice–Rock Galilean Satellite',
    discoveryInfo: 'Galileo Galilei (1610) · Probed by Galileo',
    summary: 'Ancient heavily cratered rock-ice moon with a partially differentiated interior.',
    axialTiltDeg: 0.2,
  },
  enceladus: {
    designation: 'Saturn II',
    radiusKm: 252.1,
    massEarth: 0.000018,
    meanTempK: 75,
    gravityG: 0.0113,
    spectralOrClass: 'Cryovolcanic Ocean Moon',
    discoveryInfo: 'William Herschel (1789) · Sampled by Cassini',
    summary: 'Bright icy moon venting plumes from a global hydrothermal ocean into Saturn’s E ring.',
    axialTiltDeg: 0.02,
  },
  titan: {
    designation: 'Saturn VI',
    radiusKm: 2574.7,
    massEarth: 0.0225,
    meanTempK: 94,
    gravityG: 0.138,
    spectralOrClass: 'Atmospheric Ocean Moon',
    discoveryInfo: 'Christiaan Huygens (1655) · Explored by Cassini–Huygens',
    summary: 'Dense nitrogen–methane atmosphere over a water-ice crust and global subsurface ocean.',
    axialTiltDeg: 0.3,
  },
  titania: {
    designation: 'Uranus III',
    radiusKm: 788.4,
    massEarth: 0.00059,
    meanTempK: 70,
    gravityG: 0.038,
    spectralOrClass: 'Uranian Ice–Rock Satellite',
    discoveryInfo: 'William Herschel (1787) · Imaged by Voyager 2',
    summary: 'Largest moon of Uranus with roughly equal proportions of rock and water ice.',
    axialTiltDeg: 0.3,
  },
  triton: {
    designation: 'Neptune I',
    radiusKm: 1353.4,
    massEarth: 0.00359,
    meanTempK: 38,
    gravityG: 0.079,
    spectralOrClass: 'Captured Kuiper Belt Moon',
    discoveryInfo: 'William Lassell (1846) · Explored by Voyager 2',
    summary: 'Retrograde cryovolcanic moon with a large rock-metal core and frozen nitrogen geysers.',
    axialTiltDeg: 0,
  },
};

/**
 * Returns true when a planet (non-star) has a scientific interior model.
 */
export function hasInteriorProfileForPlanet(
  body: CelestialBodyData | null | undefined
): boolean {
  return Boolean(body && body.kind !== 'star');
}

/**
 * Returns true when a natural satellite has a published scientific interior model
 * (tiny irregular rubble-pile moons like Phobos and Deimos return false).
 */
export function hasInteriorProfileForMoon(moonId: string | null | undefined): boolean {
  return Boolean(moonId && PROFILED_SOLAR_MOON_IDS.has(moonId));
}

/**
 * Builds a CelestialBodyData representation for any profiled natural satellite
 * so planets and moons flow through the exact same interior-profile and 3D dive path.
 */
export function buildSyntheticMoonBody(
  moon: MoonSpec,
  parentBody: CelestialBodyData
): CelestialBodyData {
  const meta = PROFILED_MOON_METADATA[moon.id];
  const approxRadiusKm = Math.max(
    50,
    Math.round((moon.radiusScene / Math.max(0.1, parentBody.visualRadius)) * parentBody.radiusKm)
  );
  return {
    id: moon.id,
    name: moon.name,
    designation: meta?.designation ?? `Satellite of ${parentBody.name}`,
    kind: 'terrestrial',
    textureType: moon.id === 'moon' || moon.id === 'io' ? 'mercury' : 'ice-world',
    swatchColor: moon.color,
    visualRadius: moon.radiusScene,
    orbitRadiusScene: moon.orbitRadiusScene,
    semiMajorAxisAU: parentBody.semiMajorAxisAU,
    eccentricity: 0.01,
    inclinationDeg: moon.inclinationDeg ?? 0,
    longitudeAscendingNodeDeg: 0,
    argPeriapsisDeg: 0,
    meanAnomalyEpochDeg: 0,
    orbitalPeriodDays: Math.abs(moon.orbitalPeriodDays),
    axialTiltDeg: meta?.axialTiltDeg ?? 0,
    rotationPeriodHours: moon.rotationPeriodHours ?? Math.abs(moon.orbitalPeriodDays) * 24,
    radiusKm: meta?.radiusKm ?? approxRadiusKm,
    massEarth: meta?.massEarth ?? 0.005,
    meanTempK: meta?.meanTempK ?? parentBody.meanTempK,
    gravityG: meta?.gravityG ?? 0.1,
    spectralOrClass: meta?.spectralOrClass ?? `Moon of ${parentBody.name}`,
    discoveryInfo: meta?.discoveryInfo ?? `Natural satellite of ${parentBody.name}`,
    summary: meta?.summary ?? `Differentiated natural satellite orbiting ${parentBody.name}.`,
  };
}

export interface ResolvedInteriorTarget {
  targetId: string;
  isMoon: boolean;
  displayName: string;
  parentBodyId: string;
  moonId: string | null;
  bodyData: CelestialBodyData;
  profile: PlanetaryInteriorProfile;
}

/**
 * Single shared resolver for "Journey inside" across planets AND moons.
 * Used identically by App, TelemetryCard, PlanetInteriorOverlay, and OrreryViewport.
 * - If focusedMoonId is set: resolves ONLY if that moon has a real interior profile
 *   (never falls through to the parent planet when an unprofiled moon like Phobos is focused).
 * - Otherwise: resolves the focused planet if it is not a star.
 */
export function resolveInteriorTarget(
  system: StarSystemData,
  focusedBodyId: string | null,
  focusedMoonId: string | null
): ResolvedInteriorTarget | null {
  if (focusedMoonId) {
    if (!hasInteriorProfileForMoon(focusedMoonId)) {
      return null;
    }
    let parentBody = focusedBodyId
      ? system.planets.find((p) => p.id === focusedBodyId) ?? null
      : null;
    let moonSpec = parentBody?.moons?.find((m) => m.id === focusedMoonId) ?? null;

    if (!moonSpec || !parentBody) {
      for (const planet of system.planets) {
        const found = planet.moons?.find((m) => m.id === focusedMoonId);
        if (found) {
          parentBody = planet;
          moonSpec = found;
          break;
        }
      }
    }
    if (!parentBody || !moonSpec) return null;

    const bodyData = buildSyntheticMoonBody(moonSpec, parentBody);
    const profile = buildPlanetaryInteriorProfile(bodyData);
    return {
      targetId: moonSpec.id,
      isMoon: true,
      displayName: moonSpec.name,
      parentBodyId: parentBody.id,
      moonId: moonSpec.id,
      bodyData,
      profile,
    };
  }

  if (!focusedBodyId) return null;
  const planet = system.planets.find((p) => p.id === focusedBodyId);
  if (!hasInteriorProfileForPlanet(planet) || !planet) return null;

  const profile = buildPlanetaryInteriorProfile(planet);
  return {
    targetId: planet.id,
    isMoon: false,
    displayName: planet.name,
    parentBodyId: planet.id,
    moonId: null,
    bodyData: planet,
    profile,
  };
}

/**
 * Convenience profile for Earth's Moon based on Apollo Passive Seismic Experiment
 * & NASA GRAIL gravity results.
 */
export function buildMoonInteriorProfile(): PlanetaryInteriorProfile {
  const meta = PROFILED_MOON_METADATA.moon;
  const syntheticMoon: CelestialBodyData = {
    id: 'moon',
    name: 'Luna',
    designation: meta.designation,
    kind: 'terrestrial',
    textureType: 'mercury',
    swatchColor: '#cbd5e1',
    visualRadius: 0.6,
    orbitRadiusScene: 1.4,
    semiMajorAxisAU: 0.00257,
    eccentricity: 0.0549,
    inclinationDeg: 5.145,
    longitudeAscendingNodeDeg: 0,
    argPeriapsisDeg: 0,
    meanAnomalyEpochDeg: 0,
    orbitalPeriodDays: 27.32,
    axialTiltDeg: meta.axialTiltDeg,
    rotationPeriodHours: 655.7,
    radiusKm: meta.radiusKm,
    massEarth: meta.massEarth,
    meanTempK: meta.meanTempK,
    gravityG: meta.gravityG,
    spectralOrClass: meta.spectralOrClass,
    discoveryInfo: meta.discoveryInfo,
    summary: meta.summary,
  };
  return buildPlanetaryInteriorProfile(syntheticMoon);
}

/**
 * Returns interior layers ordered from the surface down to the center (for guided
 * "Journey inside" step-by-step descent).
 */
export function getJourneyLayersSurfaceToCore(
  profile: PlanetaryInteriorProfile
): PlanetaryInteriorLayer[] {
  return [...profile.layers].reverse();
}
