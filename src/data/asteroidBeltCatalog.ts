import type { InteriorAnatomyLayer } from './galaxyInteriors';
import { matchNasaAsteroidShape, NasaAsteroidShapeAsset } from './nasa3dResources';

export type AsteroidSpectralType = 'C-type' | 'S-type' | 'M-type' | 'V-type' | 'B-type';

export interface BeltAsteroidProfile {
  instanceId: number;
  systemId: string;
  designation: string;
  name: string;
  spectralType: AsteroidSpectralType;
  spectralLabel: string;
  regionLabel: string;
  diameterKm: number;
  semiMajorAxisAu: number;
  orbitalPeriodYr: number;
  orbitalVelocityKmS: number;
  rotationPeriodHr: number;
  albedo: number;
  densityGcm3: number;
  colorHex: string;
  composition: string[];
  missionOrDiscovery: string;
  summary: string;
  interiorLayers: InteriorAnatomyLayer[];
  nasaShapeModel?: NasaAsteroidShapeAsset | null;
}

interface CuratedSolarAsteroid {
  designation: string;
  name: string;
  spectralType: AsteroidSpectralType;
  spectralLabel: string;
  diameterKm: number;
  rotationPeriodHr: number;
  albedo: number;
  densityGcm3: number;
  colorHex: string;
  composition: string[];
  missionOrDiscovery: string;
  summary: string;
  interiorLayers: InteriorAnatomyLayer[];
}

function buildStandardAsteroidLayers(
  spectralType: AsteroidSpectralType,
  diameterKm: number
): InteriorAnatomyLayer[] {
  if (spectralType === 'M-type') {
    return [
      {
        id: 'fe-ni-core',
        name: 'Exposed Iron–Nickel Core',
        scaleLabel: `0 – ${Math.round(diameterKm * 0.36)} km radius`,
        temperatureOrEnergy: '~160 K equilibrium',
        composition: 'Dense Fe-Ni metallic alloy (70–90% iron/nickel with trace gold & platinum)',
        colorHex: '#f59e0b',
      },
      {
        id: 'metal-silicate-mantle',
        name: 'Metal–Silicate Impact Breccia',
        scaleLabel: `${Math.round(diameterKm * 0.36)} – ${Math.round(diameterKm * 0.46)} km`,
        temperatureOrEnergy: '145 – 170 K',
        composition: 'Shock-fractured pyroxene pockets fused into metallic matrix',
        colorHex: '#94a3b8',
      },
      {
        id: 'metallic-regolith',
        name: 'Cratered Metallic Regolith Crust',
        scaleLabel: 'Outer 0.5 – 3 km',
        temperatureOrEnergy: '90 – 260 K diurnal swing',
        composition: 'Space-weathered iron dust, nickel grains & micrometeorite impact craters',
        colorHex: '#cbd5e1',
      },
    ];
  }
  if (spectralType === 'V-type') {
    return [
      {
        id: 'metallic-core',
        name: 'Differentiated Iron–Nickel Core',
        scaleLabel: `0 – ${Math.round(diameterKm * 0.21)} km radius`,
        temperatureOrEnergy: '~175 K ancient solidified core',
        composition: 'Solid iron-nickel-sulfur protoplanetary core (~18% of body mass)',
        colorHex: '#f97316',
      },
      {
        id: 'olivine-mantle',
        name: 'Ultramafic Olivine Mantle',
        scaleLabel: `${Math.round(diameterKm * 0.21)} – ${Math.round(diameterKm * 0.42)} km`,
        temperatureOrEnergy: '160 – 175 K',
        composition: 'Magnesium-iron silicate (olivine & orthopyroxene) cooled from magma ocean',
        colorHex: '#d97706',
      },
      {
        id: 'basalt-crust',
        name: 'Basaltic Eucrite/Diogenite Crust',
        scaleLabel: 'Outer 20 – 40 km',
        temperatureOrEnergy: '85 – 270 K',
        composition: 'Ancient volcanic basalt flows excavated by giant impact basins',
        colorHex: '#cbd5e1',
      },
    ];
  }
  if (spectralType === 'C-type' || spectralType === 'B-type') {
    return [
      {
        id: 'hydrated-core',
        name: 'Porous Hydrated Rock & Ice Core',
        scaleLabel: `0 – ${Math.round(diameterKm * 0.32)} km radius`,
        temperatureOrEnergy: '~150 – 185 K',
        composition: 'Aquifer-altered phyllosilicates, clay minerals & subsurface brine/ice pockets',
        colorHex: '#38bdf8',
      },
      {
        id: 'rubble-mantle',
        name: 'Carbonaceous Chondrite Interior',
        scaleLabel: `${Math.round(diameterKm * 0.32)} – ${Math.round(diameterKm * 0.46)} km`,
        temperatureOrEnergy: '130 – 170 K',
        composition: 'Primitive carbon-rich matrix, magnetite, carbonates & prebiotic amino acids',
        colorHex: '#64748b',
      },
      {
        id: 'dark-regolith',
        name: 'Ultra-Dark Carbonaceous Regolith',
        scaleLabel: 'Outer porous rubble skin',
        temperatureOrEnergy: '100 – 310 K',
        composition: 'Low-albedo carbon dust, organic polymers & loose rubble boulders',
        colorHex: '#475569',
      },
    ];
  }
  // S-type silicate
  return [
    {
      id: 'silicate-core',
      name: 'Fractured Chondritic Core',
      scaleLabel: `0 – ${Math.round(diameterKm * 0.3)} km radius`,
      temperatureOrEnergy: '~165 K',
      composition: 'Compacted olivine, pyroxene & dispersed Fe-Ni metal grains',
      colorHex: '#eab308',
    },
    {
      id: 'stony-mantle',
      name: 'Stony Silicate Rubble Mantle',
      scaleLabel: `${Math.round(diameterKm * 0.3)} – ${Math.round(diameterKm * 0.46)} km`,
      temperatureOrEnergy: '150 – 180 K',
      composition: 'Ordinary chondrite boulders weakly bound by self-gravity (macroporosity 15–30%)',
      colorHex: '#a8a29e',
    },
    {
      id: 'silicate-regolith',
      name: 'Stony Regolith & Crater Rim',
      scaleLabel: 'Outer pulverized crust',
      temperatureOrEnergy: '110 – 290 K',
      composition: 'Fine silicate powder, iron-magnesium pebbles & impact-melted glass beads',
      colorHex: '#d6d3d1',
    },
  ];
}

const CURATED_SOLAR_ASTEROIDS: CuratedSolarAsteroid[] = [
  {
    designation: '(1) Ceres',
    name: 'Ceres (Dwarf Planet)',
    spectralType: 'C-type',
    spectralLabel: 'C-type Dwarf Planet · Hydrated Brine World',
    diameterKm: 939,
    rotationPeriodHr: 9.07,
    albedo: 0.09,
    densityGcm3: 2.16,
    colorHex: '#94a3b8',
    composition: ['Phyllosilicate clays', 'Subsurface salty brine', 'Sodium carbonate bright spots', 'Water ice'],
    missionOrDiscovery: 'NASA Dawn Orbiter (2015–2018) · Discovered 1801',
    summary:
      'Largest body in the Main Asteroid Belt (~1/3 of the entire belt’s mass). NASA Dawn revealed cryovolcano Ahuna Mons and bright carbonate salts erupted from a deep subsurface brine reservoir.',
    interiorLayers: [
      {
        id: 'ceres-core',
        name: 'Hydrated Rocky Core',
        scaleLabel: '0 – 310 km radius',
        temperatureOrEnergy: '~220 – 260 K',
        composition: 'Dehydrated silicate rock & dense chondritic minerals',
        colorHex: '#a8a29e',
      },
      {
        id: 'ceres-brine',
        name: 'Deep Residual Brine & Mud Mantle',
        scaleLabel: '310 – 430 km',
        temperatureOrEnergy: '235 – 250 K',
        composition: 'Salty liquid brine pockets feeding Occator Crater cryovolcanism',
        colorHex: '#38bdf8',
      },
      {
        id: 'ceres-crust',
        name: 'Ice-Rich Clay & Salt Crust',
        scaleLabel: 'Outer ~40 km crust',
        temperatureOrEnergy: '130 – 235 K',
        composition: '40% water ice, ammoniated phyllosilicates & bright sodium-carbonate faculae',
        colorHex: '#cbd5e1',
      },
    ],
  },
  {
    designation: '(4) Vesta',
    name: 'Vesta (Protoplanet)',
    spectralType: 'V-type',
    spectralLabel: 'V-type Differentiated Protoplanet',
    diameterKm: 525,
    rotationPeriodHr: 5.34,
    albedo: 0.42,
    densityGcm3: 3.46,
    colorHex: '#e2e8f0',
    composition: ['Basaltic eucrite crust', 'Olivine mantle', 'Iron-nickel core', 'HED meteorite source'],
    missionOrDiscovery: 'NASA Dawn Orbiter (2011–2012) · Discovered 1807',
    summary:
      'Brightest asteroid in Earth’s sky and an intact rocky protoplanet with a terrestrial-style iron core, mantle, and crust—scarred by the 500-km Rheasilvia south-pole impact basin.',
    interiorLayers: buildStandardAsteroidLayers('V-type', 525),
  },
  {
    designation: '(2) Pallas',
    name: 'Pallas',
    spectralType: 'B-type',
    spectralLabel: 'B-type High-Inclination Protoplanet',
    diameterKm: 512,
    rotationPeriodHr: 7.81,
    albedo: 0.15,
    densityGcm3: 2.92,
    colorHex: '#94a3b8',
    composition: ['Low-iron hydrated silicates', 'Salty impact craters', 'Water-bearing clays'],
    missionOrDiscovery: 'VLT SPHERE AO (2020) · Discovered 1802',
    summary:
      'Third-largest main-belt world, orbiting at a steep 34.8° inclination; VLT adaptive optics revealed a heavily pockmarked "golf-ball" surface carved by high-speed collisions.',
    interiorLayers: buildStandardAsteroidLayers('B-type', 512),
  },
  {
    designation: '(10) Hygiea',
    name: 'Hygiea',
    spectralType: 'C-type',
    spectralLabel: 'C-type Near-Spherical Carbonaceous World',
    diameterKm: 434,
    rotationPeriodHr: 13.8,
    albedo: 0.07,
    densityGcm3: 1.94,
    colorHex: '#64748b',
    composition: ['Carbonaceous chondrite', 'Water ice', 'Hydrated carbonates'],
    missionOrDiscovery: 'VLT SPHERE (2019) · Discovered 1849',
    summary:
      'Nearly spherical dark carbonaceous world re-accreted after a catastrophic head-on collision ~2 billion years ago—making it a candidate smallest dwarf planet.',
    interiorLayers: buildStandardAsteroidLayers('C-type', 434),
  },
  {
    designation: '(16) Psyche',
    name: 'Psyche (Metal World)',
    spectralType: 'M-type',
    spectralLabel: 'M-type Iron–Nickel Protoplanet Core',
    diameterKm: 222,
    rotationPeriodHr: 4.2,
    albedo: 0.12,
    densityGcm3: 3.9,
    colorHex: '#f59e0b',
    composition: ['30–60% Iron-Nickel metal', 'Low-iron pyroxene rock', 'Trace hydrated hydroxyl'],
    missionOrDiscovery: 'NASA Psyche Mission (Arriving Aug 2029) · JWST (2024)',
    summary:
      'Largest metallic M-type asteroid—likely the stripped iron-nickel core of a shattered planetesimal. NASA’s Psyche spacecraft is currently en route for a 2029 rendezvous.',
    interiorLayers: buildStandardAsteroidLayers('M-type', 222),
  },
  {
    designation: '(243) Ida',
    name: 'Ida & Moon Dactyl',
    spectralType: 'S-type',
    spectralLabel: 'S-type Koronis Family Binary Asteroid',
    diameterKm: 31.4,
    rotationPeriodHr: 4.63,
    albedo: 0.24,
    densityGcm3: 2.6,
    colorHex: '#cbd5e1',
    composition: ['Olivine & pyroxene silicates', 'Fe-Ni metal grains', '1.4-km moon Dactyl'],
    missionOrDiscovery: 'NASA Galileo Flyby (1993)',
    summary:
      'First asteroid discovered to have its own orbiting natural moon (Dactyl), proving small rocky bodies can retain satellites after catastrophic family-forming impacts.',
    interiorLayers: buildStandardAsteroidLayers('S-type', 31),
  },
  {
    designation: '(21) Lutetia',
    name: 'Lutetia',
    spectralType: 'M-type',
    spectralLabel: 'M-type Enstatite Planetesimal Relic',
    diameterKm: 98,
    rotationPeriodHr: 8.17,
    albedo: 0.19,
    densityGcm3: 3.4,
    colorHex: '#d6d3d1',
    composition: ['High-density enstatite chondrite', 'Partially differentiated iron core', 'Thick regolith'],
    missionOrDiscovery: 'ESA Rosetta Flyby (2010)',
    summary:
      'Visited by ESA’s Rosetta spacecraft; its surprisingly high density (3.4 g/cm³) indicates an intact metal-rich planetesimal that survived from the Solar System’s birth.',
    interiorLayers: buildStandardAsteroidLayers('M-type', 98),
  },
  {
    designation: '(216) Kleopatra',
    name: 'Kleopatra (Dog-Bone Binary)',
    spectralType: 'M-type',
    spectralLabel: 'M-type Metallic Rubble-Pile + 2 Moons',
    diameterKm: 122,
    rotationPeriodHr: 5.39,
    albedo: 0.11,
    densityGcm3: 3.38,
    colorHex: '#fbbf24',
    composition: ['Metallic rubble pile', 'Porous Fe-Ni boulders', 'Moons Alexhelios & Cleoselene'],
    missionOrDiscovery: 'VLT SPHERE (2021) · Arecibo Radar',
    summary:
      'Spinning near its centrifugal breakup limit, this dramatic dog-bone metallic asteroid sheds debris that coalesced into two small orbiting moons.',
    interiorLayers: buildStandardAsteroidLayers('M-type', 122),
  },
  {
    designation: '(3) Juno',
    name: 'Juno',
    spectralType: 'S-type',
    spectralLabel: 'S-type Stony Main-Belt Giant',
    diameterKm: 254,
    rotationPeriodHr: 7.21,
    albedo: 0.24,
    densityGcm3: 3.32,
    colorHex: '#d6d3d1',
    composition: ['Iron-bearing silicates', 'Olivine-rich chondrite', '100-km fresh impact crater'],
    missionOrDiscovery: 'ALMA High-Res Imaging · Discovered 1804',
    summary:
      'One of the two largest stony S-type asteroids, accounting for ~1% of the entire asteroid belt’s mass and hosting a fresh 100-km impact basin.',
    interiorLayers: buildStandardAsteroidLayers('S-type', 254),
  },
  {
    designation: '(15) Eunomia',
    name: 'Eunomia',
    spectralType: 'S-type',
    spectralLabel: 'S-type Partially Differentiated Stony Body',
    diameterKm: 270,
    rotationPeriodHr: 6.08,
    albedo: 0.21,
    densityGcm3: 3.54,
    colorHex: '#e5e7eb',
    composition: ['Olivine-rich mantle side', 'Calcium-pyroxene crust side', 'Fe-Ni core'],
    missionOrDiscovery: 'VLT SPHERE · Discovered 1851',
    summary:
      'Largest stony S-type asteroid in the Main Belt; different hemispheres show contrasting compositions where ancient impacts excavated down toward its mantle.',
    interiorLayers: buildStandardAsteroidLayers('S-type', 270),
  },
  {
    designation: '(52) Europa',
    name: 'Europa (Main-Belt Asteroid)',
    spectralType: 'C-type',
    spectralLabel: 'C-type Outer-Belt Carbonaceous Giant',
    diameterKm: 304,
    rotationPeriodHr: 5.63,
    albedo: 0.06,
    densityGcm3: 1.5,
    colorHex: '#64748b',
    composition: ['Dark carbonaceous rock', 'High internal porosity (~40%)', 'Water-ice grains'],
    missionOrDiscovery: 'Keck & VLT Adaptive Optics · Discovered 1858',
    summary:
      'Sixth-largest asteroid in the belt; its low density suggests a loosely packed rubble interior rich in primitive carbon compounds and trapped ice.',
    interiorLayers: buildStandardAsteroidLayers('C-type', 304),
  },
  {
    designation: '(87) Sylvia',
    name: 'Sylvia (First Triple Asteroid)',
    spectralType: 'C-type',
    spectralLabel: 'C-type Outer-Belt Triple System',
    diameterKm: 274,
    rotationPeriodHr: 5.18,
    albedo: 0.04,
    densityGcm3: 1.38,
    colorHex: '#475569',
    composition: ['Dark primitive carbon/ice rubble', 'Moons Romulus & Remus'],
    missionOrDiscovery: 'VLT Adaptive Optics (2005)',
    summary:
      'First asteroid confirmed to have two orbiting moons (Romulus and Remus), with a porous rubble-pile interior that is up to 60% empty void space.',
    interiorLayers: buildStandardAsteroidLayers('C-type', 274),
  },
  {
    designation: '(101955) Bennu',
    name: 'Bennu (OSIRIS-REx Sampled)',
    spectralType: 'B-type',
    spectralLabel: 'B-type Primitive Carbonaceous Rubble Pile',
    diameterKm: 0.49,
    rotationPeriodHr: 4.3,
    albedo: 0.044,
    densityGcm3: 1.19,
    colorHex: '#64748b',
    composition: ['121.6 g returned samples', 'Amino acids & nucleobases (2025)', 'Hydrated clays', 'Evaporite salts'],
    missionOrDiscovery: 'NASA OSIRIS-REx Sample Return (2023–2025 Analysis)',
    summary:
      'Samples returned to Earth by NASA’s OSIRIS-REx (published 2025) revealed all 5 DNA/RNA nucleobases, 14 of 20 protein amino acids, and salty brine minerals from an ancient wet parent body.',
    interiorLayers: buildStandardAsteroidLayers('B-type', 1),
  },
  {
    designation: '(162173) Ryugu',
    name: 'Ryugu (Hayabusa2 Sampled)',
    spectralType: 'C-type',
    spectralLabel: 'C-type CI-Chondrite Diamond Rubble Pile',
    diameterKm: 0.9,
    rotationPeriodHr: 7.63,
    albedo: 0.045,
    densityGcm3: 1.19,
    colorHex: '#475569',
    composition: ['CI carbonaceous chondrite', 'Uracil (RNA base)', 'Liquid water inclusions', 'Magnetite'],
    missionOrDiscovery: 'JAXA Hayabusa2 Sample Return (2020–2024)',
    summary:
      'Diamond-shaped spinning rubble pile sampled by JAXA Hayabusa2; laboratory analysis proved its dust is chemically unaltered from the earliest outer Solar System nebula.',
    interiorLayers: buildStandardAsteroidLayers('C-type', 1),
  },
  {
    designation: '(433) Eros',
    name: 'Eros',
    spectralType: 'S-type',
    spectralLabel: 'S-type Coherent Stony Near-Belt Asteroid',
    diameterKm: 16.8,
    rotationPeriodHr: 5.27,
    albedo: 0.25,
    densityGcm3: 2.67,
    colorHex: '#d6d3d1',
    composition: ['Ordinary chondrite silicates', 'Fractured monolithic interior', 'Smooth dust ponds'],
    missionOrDiscovery: 'NASA NEAR Shoemaker Landing (2001)',
    summary:
      'First asteroid ever orbited and landed upon by a spacecraft; NEAR Shoemaker revealed electrostatic dust ponds settling inside its shallow craters.',
    interiorLayers: buildStandardAsteroidLayers('S-type', 17),
  },
  {
    designation: '(7) Iris',
    name: 'Iris',
    spectralType: 'S-type',
    spectralLabel: 'S-type Bright Metallic-Silicate Asteroid',
    diameterKm: 200,
    rotationPeriodHr: 7.14,
    albedo: 0.28,
    densityGcm3: 2.7,
    colorHex: '#e2e8f0',
    composition: ['Bright Fe-Ni metal grains', 'Magnesium-iron silicates', 'Impact-exposed bright craters'],
    missionOrDiscovery: 'JWST NIRSpec (2024 Water Detection!) · VLT SPHERE',
    summary:
      'In 2024, NASA’s SOFIA/JWST infrared spectra made history by detecting molecular water (H₂O) on the sunlit silicate surface of (7) Iris for the first time on any asteroid.',
    interiorLayers: buildStandardAsteroidLayers('S-type', 200),
  },
  {
    designation: '(25143) Itokawa',
    name: 'Itokawa (Hayabusa Sampled)',
    spectralType: 'S-type',
    spectralLabel: 'S-type Contact-Binary Rubble Pile',
    diameterKm: 0.33,
    rotationPeriodHr: 12.13,
    albedo: 0.27,
    densityGcm3: 1.9,
    colorHex: '#d6d3d1',
    composition: ['LL-chondrite boulders', 'Sea-otter bilobed rubble pile', 'Smooth Muses Sea gravel'],
    missionOrDiscovery: 'JAXA Hayabusa Sample Return (2005–2010)',
    summary:
      'First asteroid from which surface grains were returned to Earth; its peanut-shaped boulder pile has ~40% internal void space and virtually no craters.',
    interiorLayers: buildStandardAsteroidLayers('S-type', 1),
  },
  {
    designation: '(4179) Toutatis',
    name: 'Toutatis (Tumbling Contact Binary)',
    spectralType: 'S-type',
    spectralLabel: 'S-type Non-Principal-Axis Tumbler',
    diameterKm: 2.45,
    rotationPeriodHr: 176.0,
    albedo: 0.13,
    densityGcm3: 2.1,
    colorHex: '#cbd5e1',
    composition: ['L-chondrite silicate lobes', 'Deep neck fracture', 'Chaotic tumbling spin'],
    missionOrDiscovery: 'NASA Goldstone/Arecibo Radar · Chang’e 2 Flyby (2012)',
    summary:
      'Elongated bilobed asteroid locked in a 3:1 Jupiter orbital resonance and tumbling chaotically around two axes at once.',
    interiorLayers: buildStandardAsteroidLayers('S-type', 3),
  },
];

function hashInt(n: number): number {
  let x = (n + 0x9e3779b9) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return (x ^ (x >>> 16)) >>> 0;
}

/**
 * Deterministically builds a scientifically accurate asteroid profile for ANY clicked
 * instanced rock in a star system's Main Asteroid Belt (or exoplanet debris belt).
 */
export function getBeltAsteroidProfile(params: {
  instanceId: number;
  systemId: string;
  systemName: string;
  starMassSolar: number;
  sceneRadius: number;
  innerSceneR: number;
  outerSceneR: number;
}): BeltAsteroidProfile {
  const { instanceId, systemId, systemName, starMassSolar, sceneRadius, innerSceneR, outerSceneR } =
    params;

  const span = Math.max(0.1, outerSceneR - innerSceneR);
  const radialFrac = Math.min(1, Math.max(0, (sceneRadius - innerSceneR) / span));
  const semiMajorAxisAu =
    systemId === 'solar'
      ? Number((2.12 + radialFrac * 1.18).toFixed(3))
      : Number((0.45 + radialFrac * 1.85).toFixed(3));

  const safeStarMass = Math.max(0.08, starMassSolar);
  const orbitalPeriodYr = Number(
    Math.sqrt(Math.pow(semiMajorAxisAu, 3) / safeStarMass).toFixed(2)
  );
  const orbitalVelocityKmS = Number(
    (29.78 * Math.sqrt(safeStarMass / Math.max(0.05, semiMajorAxisAu))).toFixed(2)
  );

  // Iconic real Solar System main-belt asteroids occupy the first 16 indices
  if (systemId === 'solar' && instanceId >= 0 && instanceId < CURATED_SOLAR_ASTEROIDS.length) {
    const cur = CURATED_SOLAR_ASTEROIDS[instanceId];
    return {
      instanceId,
      systemId,
      designation: cur.designation,
      name: cur.name,
      spectralType: cur.spectralType,
      spectralLabel: cur.spectralLabel,
      regionLabel: 'Solar System Main Asteroid Belt',
      diameterKm: cur.diameterKm,
      semiMajorAxisAu,
      orbitalPeriodYr,
      orbitalVelocityKmS,
      rotationPeriodHr: cur.rotationPeriodHr,
      albedo: cur.albedo,
      densityGcm3: cur.densityGcm3,
      colorHex: cur.colorHex,
      composition: cur.composition,
      missionOrDiscovery: cur.missionOrDiscovery,
      summary: cur.summary,
      interiorLayers: cur.interiorLayers,
      nasaShapeModel: matchNasaAsteroidShape(`${cur.designation} ${cur.name}`),
    };
  }

  // Deterministic scientific classification for EVERY remaining visible belt asteroid
  const h1 = hashInt(instanceId * 73 + systemId.length * 19);
  const h2 = hashInt(h1 ^ 0x5bf03635);
  const h3 = hashInt(h2 ^ 0x1b873593);
  const u1 = (h1 % 10000) / 10000;
  const u2 = (h2 % 10000) / 10000;
  const u3 = (h3 % 10000) / 10000;

  // Realistic radial zoning in the Main Belt: S-type inner, M-type mid, C-type outer
  let spectralType: AsteroidSpectralType;
  if (radialFrac < 0.34) {
    spectralType = u1 < 0.62 ? 'S-type' : u1 < 0.8 ? 'V-type' : u1 < 0.92 ? 'M-type' : 'C-type';
  } else if (radialFrac < 0.66) {
    spectralType = u1 < 0.45 ? 'C-type' : u1 < 0.78 ? 'S-type' : 'M-type';
  } else {
    spectralType = u1 < 0.72 ? 'C-type' : u1 < 0.88 ? 'B-type' : 'M-type';
  }

  const familyNames =
    radialFrac < 0.34
      ? ['Flora', 'Vesta', 'Nysa–Polana', 'Hungaria']
      : radialFrac < 0.66
        ? ['Eunomia', 'Maria', 'Gefion', 'Koronis']
        : ['Themis', 'Hygiea', 'Eos', 'Veritas'];
  const family = familyNames[h2 % familyNames.length];

  const mpcNumber = 1000 + (h1 % 89000);
  const designation =
    systemId === 'solar'
      ? `(${mpcNumber}) MBA-${instanceId + 1}`
      : `${systemName.split(' ')[0].toUpperCase()}-DB-${instanceId + 1}`;

  const diameterKm = Number((1.4 + Math.pow(u2, 2.2) * 86).toFixed(1));
  const rotationPeriodHr = Number((2.6 + u3 * 19.5).toFixed(2));

  const specMeta: Record<
    AsteroidSpectralType,
    { label: string; albedo: number; density: number; color: string; comp: string[]; desc: string }
  > = {
    'C-type': {
      label: 'C-type Carbonaceous Chondrite',
      albedo: 0.06,
      density: 1.55,
      color: '#64748b',
      comp: ['Hydrated clay silicates', 'Organic carbon polymers', 'Trapped water ice', 'Magnetite'],
      desc: 'Dark, primitive carbon-rich remnant from the outer protoplanetary nebula—chemically similar to the icy building blocks that delivered Earth’s oceans.',
    },
    'B-type': {
      label: 'B-type Primitive Carbonaceous',
      albedo: 0.08,
      density: 1.38,
      color: '#94a3b8',
      comp: ['Anhydrous silicates', 'Organic carbon compounds', 'Clay phyllosilicates'],
      desc: 'Rare bluish-spectrum primitive rubble-pile asteroid rich in volatile organics and prebiotic carbon chemistry.',
    },
    'S-type': {
      label: 'S-type Stony Silicate',
      albedo: 0.22,
      density: 2.72,
      color: '#d6d3d1',
      comp: ['Olivine & pyroxene silicates', 'Nickel-iron metal flecks', 'Space-weathered regolith'],
      desc: 'Moderately bright rocky asteroid forged inside the inner frost line; parent population of ordinary chondrite meteorites.',
    },
    'M-type': {
      label: 'M-type Iron–Nickel Metallic',
      albedo: 0.16,
      density: 4.1,
      color: '#f59e0b',
      comp: ['Iron–nickel alloy core', 'Platinum-group trace metals', 'Enstatite silicate pockets'],
      desc: 'Dense metallic fragment blasted from the core of a shattered differentiated protoplanet during early solar-system collisions.',
    },
    'V-type': {
      label: 'V-type Basaltic Vestoid',
      albedo: 0.34,
      density: 3.15,
      color: '#e2e8f0',
      comp: ['Volcanic basalt (eucrite)', 'Pyroxene-rich lava crust', 'Impact glass'],
      desc: 'Bright basaltic crust fragment excavated from a differentiated volcanic protoplanet like (4) Vesta.',
    },
  };

  const sm = specMeta[spectralType];
  const zoneLabel =
    systemId === 'solar'
      ? radialFrac < 0.34
        ? `Inner Main Belt (${family} Family)`
        : radialFrac < 0.66
          ? `Middle Main Belt (${family} Family)`
          : `Outer Main Belt (${family} Family)`
      : `${systemName} Debris & Planetesimal Belt`;

  return {
    instanceId,
    systemId,
    designation,
    name: `${designation} (${spectralType})`,
    spectralType,
    spectralLabel: sm.label,
    regionLabel: zoneLabel,
    diameterKm,
    semiMajorAxisAu,
    orbitalPeriodYr,
    orbitalVelocityKmS,
    rotationPeriodHr,
    albedo: Number((sm.albedo + (u1 - 0.5) * 0.03).toFixed(3)),
    densityGcm3: Number((sm.density + (u2 - 0.5) * 0.35).toFixed(2)),
    colorHex: sm.color,
    composition: sm.comp,
    missionOrDiscovery:
      systemId === 'solar'
        ? `IAU Minor Planet Center · Rubin LSST / Pan-STARRS Belt Survey`
        : `JWST / ALMA Debris Belt Analog Model`,
    summary: sm.desc,
    interiorLayers: buildStandardAsteroidLayers(spectralType, Math.max(4, diameterKm)),
  };
}
