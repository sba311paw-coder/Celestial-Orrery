import { CelestialBodyData } from './systems';

export type InteriorArchetype =
  | 'terrestrial-earth'
  | 'iron-rich-mercury'
  | 'arid-terrestrial'
  | 'lava-super-earth'
  | 'cryo-ocean-world'
  | 'gas-giant'
  | 'ice-giant';

export interface PlanetaryInteriorLayer {
  id: string;
  name: string;
  state: 'Solid' | 'Molten' | 'Viscous Mantle' | 'Liquid Ocean' | 'Metallic Liquid' | 'Superionic' | 'Dense Gas';
  /** Normalized radius fraction from planet center [0..1] */
  innerFrac: number;
  outerFrac: number;
  /** Depth from surface in km (outerDepthKm = shallower, innerDepthKm = deeper) */
  outerDepthKm: number;
  innerDepthKm: number;
  tempRangeK: string;
  pressureRangeGPa: string;
  composition: string;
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
  composition: string;
  colorHex: string;
  secondaryColorHex: string;
  emissiveHex: string;
  emissiveIntensity: number;
  roughness: number;
  metalness: number;
}

export function resolveInteriorArchetype(planet: CelestialBodyData): InteriorArchetype {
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
  templates: RawLayerTemplate[];
} {
  const massScale = Math.max(0.15, Math.pow(Math.max(0.05, planet.massEarth), 0.55));

  switch (archetype) {
    case 'terrestrial-earth':
      return {
        label: 'Differentiated Silicate-Iron Terrestrial',
        coreTempK: Math.round(5700 * Math.pow(massScale, 0.3)),
        corePressureGPa: Math.round(360 * massScale),
        magneticDynamo: 'Active Geodynamo (Liquid Fe-Ni Outer Core)',
        templates: [
          {
            id: 'inner-core',
            name: 'Solid Inner Core',
            state: 'Solid',
            innerFrac: 0.0,
            outerFrac: 0.2,
            tempRangeK: '5,400–6,000 K',
            pressureRangeGPa: '330–360 GPa',
            composition: 'Crystalline Fe-Ni alloy (hcp phase)',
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
            composition: 'Convecting molten Fe-Ni & light S/O',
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
            composition: 'Bridgmanite & ferropericlase silicates',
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
            composition: 'Olivine, pyroxene & garnet peridotite',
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
            composition: 'Granitic & basaltic crust with surface oceans',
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
        label: 'Oversized Metallic-Core Terrestrial',
        coreTempK: 2150,
        corePressureGPa: 40,
        magneticDynamo: 'Weak Offset Dynamo (~1% Earth dipole)',
        templates: [
          {
            id: 'inner-core',
            name: 'Solid Iron Inner Core',
            state: 'Solid',
            innerFrac: 0.0,
            outerFrac: 0.38,
            tempRangeK: '1,950–2,150 K',
            pressureRangeGPa: '32–40 GPa',
            composition: 'Dense solid metallic Fe-Ni core',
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
            composition: 'Oversized liquid iron-sulfide alloy (~82% R)',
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
            composition: 'Magnesium-rich enstatite & olivine mantle',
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
            composition: 'Graphite-darkened impact regolith & basalt',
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
        label: 'Tidally Heated Magma Super-Earth',
        coreTempK: Math.round(6800 * Math.pow(massScale, 0.25)),
        corePressureGPa: Math.round(920 * massScale),
        magneticDynamo: 'Extreme Convective Core & Magma Dynamo',
        templates: [
          {
            id: 'inner-core',
            name: 'Super-Compressed Iron Core',
            state: 'Solid',
            innerFrac: 0.0,
            outerFrac: 0.26,
            tempRangeK: '6,200–7,400 K',
            pressureRangeGPa: '650–1,100 GPa',
            composition: 'Ultra-dense iron-nickel & carbon alloy',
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
            composition: 'Turbulent molten iron-silicon core',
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
            composition: 'Partially molten silicates & high-P carbide',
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
            composition: 'Molten lava lakes & fractured obsidian crust',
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
        label: 'Subsurface Ocean & High-Pressure Ice World',
        coreTempK: 2600,
        corePressureGPa: 95,
        magneticDynamo: 'Induced Saline Ocean Magnetic Field',
        templates: [
          {
            id: 'core',
            name: 'Silicate-Iron Inner Core',
            state: 'Solid',
            innerFrac: 0.0,
            outerFrac: 0.36,
            tempRangeK: '1,800–2,600 K',
            pressureRangeGPa: '42–95 GPa',
            composition: 'Hydrated iron-silicate rocky core',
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
            composition: 'Exotic crystalline high-pressure water ice',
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
            composition: 'Saline liquid H₂O & dissolved ammonia',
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
            composition: 'Tectonic Ice Ih shell & nitrogen frost',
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
        label: 'Metallic-Hydrogen Gas Giant',
        coreTempK: planet.kind === 'hot-jupiter' ? 32000 : 24000,
        corePressureGPa: 4200,
        magneticDynamo: 'Intense Liquid Metallic Hydrogen Dynamo',
        templates: [
          {
            id: 'fuzzy-core',
            name: 'Dilute Rock & Metallic-Ice Core',
            state: 'Solid',
            innerFrac: 0.0,
            outerFrac: 0.22,
            tempRangeK: '20,000–32,000 K',
            pressureRangeGPa: '3,000–4,500 GPa',
            composition: 'Silicate rock, iron & superheated heavy ices',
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
            composition: 'Electrically conducting degenerate H & He',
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
            composition: 'Supercritical fluid H₂, He & helium rain',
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
            composition: 'Ammonia, ammonium hydrosulfide & H₂O clouds',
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
        label: 'Superionic Water-Ammonia Ice Giant',
        coreTempK: 5400,
        corePressureGPa: 750,
        magneticDynamo: 'Multi-Polar Ionic Water Mantle Dynamo',
        templates: [
          {
            id: 'rocky-core',
            name: 'Silicate-Iron Rocky Core',
            state: 'Solid',
            innerFrac: 0.0,
            outerFrac: 0.24,
            tempRangeK: '4,800–5,600 K',
            pressureRangeGPa: '500–800 GPa',
            composition: 'Iron, nickel & high-pressure silicates',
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
            composition: 'Ionic H₂O, NH₃, CH₄ fluid & diamond rain',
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
            composition: 'Compressed H₂, He & 2.3% methane gas',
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
            composition: 'Frozen methane cirrus & H₂S haze layers',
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
      const isMars = planet.id === 'mars';
      return {
        label: isMars
          ? 'Oxidized Terrestrial (InSight Seismic Model)'
          : 'Dense Silicate-Iron Terrestrial',
        coreTempK: isMars ? 2200 : Math.round(5200 * Math.pow(massScale, 0.25)),
        corePressureGPa: isMars ? 42 : Math.round(310 * massScale),
        magneticDynamo: isMars
          ? 'Remnant Crustal Magnetism (Extinct Dynamo)'
          : 'Weak / Thermal Convection Core',
        templates: [
          {
            id: 'inner-core',
            name: 'Dense Metallic Inner Core',
            state: 'Solid',
            innerFrac: 0.0,
            outerFrac: 0.22,
            tempRangeK: isMars ? '2,000–2,300 K' : '4,800–5,600 K',
            pressureRangeGPa: isMars ? '35–42 GPa' : '240–340 GPa',
            composition: 'Fe-Ni-S compressed metallic alloy',
            colorHex: '#fef3c7',
            secondaryColorHex: '#fbbf24',
            emissiveHex: '#f59e0b',
            emissiveIntensity: 1.35,
            roughness: 0.3,
            metalness: 0.62,
          },
          {
            id: 'outer-core',
            name: 'Molten Fe-S Outer Core',
            state: 'Molten',
            innerFrac: 0.22,
            outerFrac: 0.54,
            tempRangeK: isMars ? '1,700–2,000 K' : '3,500–4,800 K',
            pressureRangeGPa: isMars ? '18–35 GPa' : '110–240 GPa',
            composition: 'Liquid iron alloy enriched in sulfur & oxygen',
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
            tempRangeK: isMars ? '850–1,700 K' : '1,200–3,500 K',
            pressureRangeGPa: isMars ? '1–18 GPa' : '2–110 GPa',
            composition: 'Iron-rich olivine, pyroxene & basaltic magma',
            colorHex: '#9a3412',
            secondaryColorHex: '#b45309',
            emissiveHex: '#7c2d12',
            emissiveIntensity: 0.34,
            roughness: 0.78,
            metalness: 0.06,
          },
          {
            id: 'crust',
            name: 'Basaltic & Oxidized Regolith Crust',
            state: 'Solid',
            innerFrac: 0.94,
            outerFrac: 1.0,
            tempRangeK: `${Math.round(planet.meanTempK)}–850 K`,
            pressureRangeGPa: '0–1 GPa',
            composition: 'Thick volcanic basalt crust & iron-oxide dust',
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
 * Generates the physical internal structure model for a selected planet,
 * computing exact kilometer depths for every concentric interior shell.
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
    layers,
  };
}
