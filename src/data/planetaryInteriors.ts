import { CelestialBodyData } from './systems';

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
  coreTempK: number;
  corePressureGPa: number;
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

export function resolveInteriorArchetype(planet: CelestialBodyData): InteriorArchetype {
  if (planet.id === 'moon') {
    return 'lunar-silicate';
  }
  if (planet.kind === 'gas-giant' || planet.kind === 'hot-jupiter') {
    return 'gas-giant';
  }
  if (planet.kind === 'ice-giant') {
    return 'ice-giant';
  }
  if (planet.id === 'mercury' || planet.textureType === 'mercury') {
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

function getArchetypeSpec(
  planet: CelestialBodyData,
  archetype: InteriorArchetype
): {
  label: string;
  coreTempK: number;
  corePressureGPa: number;
  magneticDynamo: string;
  primarySource: string;
  templates: RawLayerTemplate[];
} {
  const massScale = Math.max(0.15, Math.pow(Math.max(0.05, planet.massEarth), 0.55));

  // Planet-specific observational profiles for Solar System flagship worlds
  if (planet.id === 'earth') {
    return {
      label: 'Earth — PREM Seismic Model',
      coreTempK: 5700,
      corePressureGPa: 364,
      magneticDynamo: 'Active Geodynamo (Liquid Fe-Ni Outer Core)',
      primarySource: 'PREM Seismic Model (Dziewonski & Anderson 1981 / USGS)',
      templates: [
        {
          id: 'inner-core',
          name: 'Solid Inner Core',
          state: 'Solid',
          innerFrac: 0.0,
          outerFrac: 0.192,
          tempRangeK: '5,400–6,000 K',
          pressureRangeGPa: '329–364 GPa',
          densityRangeGCm3: '12.8–13.1 g/cm³',
          composition: 'Crystalline hcp iron-nickel alloy with trace light elements',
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
          innerFrac: 0.192,
          outerFrac: 0.546,
          tempRangeK: '4,000–5,400 K',
          pressureRangeGPa: '136–329 GPa',
          densityRangeGCm3: '9.9–12.2 g/cm³',
          composition: 'Convecting molten Fe-Ni alloy driving Earth’s magnetic dipole',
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
          innerFrac: 0.546,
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
          outerFrac: 0.985,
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
          name: 'Oceanic & Continental Crust',
          state: 'Solid',
          innerFrac: 0.985,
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

  if (planet.id === 'mars') {
    return {
      label: 'Mars — NASA InSight Seismic Model',
      coreTempK: 2150,
      corePressureGPa: 40,
      magneticDynamo: 'Extinct Core Dynamo (Remnant Southern Crustal Magnetism)',
      primarySource: 'NASA InSight SEIS Seismic Results (Stähler et al. 2021; Khan et al. 2023)',
      templates: [
        {
          id: 'core',
          name: 'Liquid Iron-Alloy Core',
          state: 'Molten',
          innerFrac: 0.0,
          outerFrac: 0.54,
          tempRangeK: '1,900–2,250 K',
          pressureRangeGPa: '19–40 GPa',
          densityRangeGCm3: '5.7–6.5 g/cm³',
          composition: 'Molten Fe-Ni alloy enriched in ~20% S, O, C & H (R ≈ 1,830 km)',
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
          name: 'Enriched Molten Silicate Basal Layer',
          state: 'Molten',
          innerFrac: 0.54,
          outerFrac: 0.585,
          tempRangeK: '1,750–1,950 K',
          pressureRangeGPa: '17–19 GPa',
          densityRangeGCm3: '4.0–4.3 g/cm³',
          composition: 'Thin ~150 km dense iron- & radioactive-element-rich molten silicate blanket',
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
          innerFrac: 0.585,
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
          name: 'Basaltic Crust (24–72 km)',
          state: 'Solid',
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
      coreTempK: 24000,
      corePressureGPa: 4200,
      magneticDynamo: 'Intense Liquid Metallic Hydrogen Dynamo',
      primarySource: 'NASA Juno Gravity Harmonics (Wahl et al. 2017; Militzer et al. 2022)',
      templates: [
        {
          id: 'dilute-core',
          name: 'Dilute ("Fuzzy") Heavy-Element Core',
          state: 'Metallic Liquid',
          innerFrac: 0.0,
          outerFrac: 0.42,
          tempRangeK: '18,000–24,000 K',
          pressureRangeGPa: '1,800–4,200 GPa',
          densityRangeGCm3: '3.0–5.5 g/cm³',
          composition: 'Gradual blend of rock, ices & metallic hydrogen extending ~30–50% of radius',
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
          innerFrac: 0.42,
          outerFrac: 0.78,
          tempRangeK: '6,000–18,000 K',
          pressureRangeGPa: '200–1,800 GPa',
          densityRangeGCm3: '1.0–3.0 g/cm³',
          composition: 'Electrically conducting pressure-ionized H & He with helium-rain boundary',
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
          name: 'Supercritical Molecular Hydrogen',
          state: 'Dense Gas',
          innerFrac: 0.78,
          outerFrac: 0.96,
          tempRangeK: '800–6,000 K',
          pressureRangeGPa: '1–200 GPa',
          densityRangeGCm3: '0.1–1.0 g/cm³',
          composition: 'Supercritical H₂ (~89%) & He (~10%) hosting 3,000-km deep jet streams',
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
          innerFrac: 0.96,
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
      coreTempK: 12000,
      corePressureGPa: 1500,
      magneticDynamo: 'Axisymmetric Metallic Hydrogen Dynamo',
      primarySource: 'NASA Cassini Ring Seismology & Gravity (Mankovich & Fuller 2021)',
      templates: [
        {
          id: 'diffuse-core',
          name: 'Diffuse Rock-Ice-Hydrogen Core',
          state: 'Metallic Liquid',
          innerFrac: 0.0,
          outerFrac: 0.6,
          tempRangeK: '8,500–12,000 K',
          pressureRangeGPa: '300–1,500 GPa',
          densityRangeGCm3: '1.5–6.0 g/cm³',
          composition: 'Stably stratified ~17 M⊕ rock & ice smoothly mixed into H/He (~60% R)',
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
          innerFrac: 0.6,
          outerFrac: 0.78,
          tempRangeK: '4,500–8,500 K',
          pressureRangeGPa: '120–300 GPa',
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
          innerFrac: 0.78,
          outerFrac: 0.95,
          tempRangeK: '600–4,500 K',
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

  if (planet.id === 'moon' || archetype === 'lunar-silicate') {
    return {
      label: 'Luna — Apollo Seismic & GRAIL Model',
      coreTempK: 1650,
      corePressureGPa: 5,
      magneticDynamo: 'Extinct Ancient Core Dynamo (Crustal Remnants)',
      primarySource: 'NASA Apollo Passive Seismic Experiment (Weber et al. 2011) & GRAIL',
      templates: [
        {
          id: 'inner-core',
          name: 'Solid Iron Inner Core',
          state: 'Solid',
          innerFrac: 0.0,
          outerFrac: 0.14,
          tempRangeK: '1,600–1,700 K',
          pressureRangeGPa: '4.8–5.0 GPa',
          densityRangeGCm3: '7.6–7.8 g/cm³',
          composition: 'Solid iron core (radius ≈ 240 km)',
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
          name: 'Fluid Outer Core & Partial-Melt Zone',
          state: 'Molten',
          innerFrac: 0.14,
          outerFrac: 0.28,
          tempRangeK: '1,500–1,600 K',
          pressureRangeGPa: '4.4–4.8 GPa',
          densityRangeGCm3: '5.1–6.5 g/cm³',
          composition: 'Liquid Fe-S outer core (to ~330 km) wrapped by partial-melt silicate rim',
          source: 'Apollo Passive Seismic Experiment & NASA GRAIL Tidal Love Numbers',
          confidence: 'inferred',
          colorHex: '#d97706',
          secondaryColorHex: '#f59e0b',
          emissiveHex: '#b45309',
          emissiveIntensity: 0.62,
          roughness: 0.42,
          metalness: 0.45,
        },
        {
          id: 'mantle',
          name: 'Olivine–Orthopyroxene Mantle',
          state: 'Solid',
          innerFrac: 0.28,
          outerFrac: 0.975,
          tempRangeK: '600–1,500 K',
          pressureRangeGPa: '0.2–4.4 GPa',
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
          name: 'Anorthositic Crust & Mare Basalts (34–43 km)',
          state: 'Solid',
          innerFrac: 0.975,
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

  switch (archetype) {
    case 'terrestrial-earth':
      return {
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
      };

    case 'iron-rich-mercury':
      return {
        label: 'Mercury — MESSENGER Gravity & Model',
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
      };

    case 'lava-super-earth':
      return {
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
      };

    case 'cryo-ocean-world':
      return {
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
      };

    case 'gas-giant':
      return {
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
      };

    case 'ice-giant':
      return {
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
      };

    case 'arid-terrestrial':
    default: {
      const isVenus = planet.id === 'venus';
      return {
        label: isVenus
          ? 'Venus — Magellan Gravity & Published Model'
          : 'Dense Silicate-Iron Terrestrial Model',
        coreTempK: isVenus ? 5200 : Math.round(5200 * Math.pow(massScale, 0.25)),
        corePressureGPa: isVenus ? 290 : Math.round(310 * massScale),
        magneticDynamo: isVenus
          ? 'No Intrinsic Dynamo (Induced Ionospheric Field)'
          : 'Weak / Thermal Convection Core',
        primarySource: isVenus
          ? 'NASA Planetary Fact Sheet, Magellan Gravity & Earth-Based Radar Spin-State'
          : 'Published Terrestrial Planet Interior Models',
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
            source: isVenus
              ? 'NASA Planetary Fact Sheet & Published Venus Interior Models'
              : 'Published Terrestrial Interior Models',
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
            composition: 'Liquid iron-nickel core (R ≈ 3,500 km on Venus)',
            source: isVenus
              ? 'NASA Magellan Gravity & Margot et al. (2021) Moment of Inertia'
              : 'Published Terrestrial Interior Models',
            confidence: isVenus ? 'inferred' : 'model',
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
            source: isVenus
              ? 'NASA Planetary Fact Sheet & Published Venus Interior Models'
              : 'Published Terrestrial Interior Models',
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
            source: isVenus
              ? 'NASA Magellan Radar Gravity & Venera Lander Measurements'
              : 'Published Terrestrial Interior Models',
            confidence: isVenus ? 'inferred' : 'model',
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
  const radiusKm = Math.max(500, planet.radiusKm);

  const layers: PlanetaryInteriorLayer[] = spec.templates.map((tpl) => ({
    ...tpl,
    outerDepthKm: Math.round((1 - tpl.outerFrac) * radiusKm),
    innerDepthKm: Math.round((1 - tpl.innerFrac) * radiusKm),
  }));

  return {
    planetId: planet.id,
    planetName: planet.name,
    archetype,
    archetypeLabel: spec.label,
    coreTempK: spec.coreTempK,
    corePressureGPa: spec.corePressureGPa,
    magneticDynamo: spec.magneticDynamo,
    radiusKm,
    primarySource: spec.primarySource,
    layers,
  };
}

/**
 * Convenience profile for Earth's Moon based on Apollo Passive Seismic Experiment
 * & NASA GRAIL gravity results.
 */
export function buildMoonInteriorProfile(): PlanetaryInteriorProfile {
  const syntheticMoon: CelestialBodyData = {
    id: 'moon',
    name: 'Luna (Moon)',
    designation: 'Earth I',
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
    axialTiltDeg: 6.68,
    rotationPeriodHours: 655.7,
    radiusKm: 1737.4,
    massEarth: 0.0123,
    meanTempK: 220,
    gravityG: 0.1654,
    spectralOrClass: 'Differentiated Silicate Satellite',
    discoveryInfo: 'Apollo Passive Seismic Experiment & NASA GRAIL',
    summary: 'Differentiated silicate moon probed by Apollo seismometers and GRAIL.',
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
