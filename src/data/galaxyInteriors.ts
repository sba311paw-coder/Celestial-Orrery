import { NeighborGalaxyRecord } from './galacticCatalog';

export type GalaxyInteriorCategory =
  | 'smbh'
  | 'nebula'
  | 'star-cluster'
  | 'remnant'
  | 'planet-disk'
  | 'asteroid-belt'
  | 'lensing-ring';

export interface InteriorAnatomyLayer {
  id: string;
  name: string;
  scaleLabel: string;
  temperatureOrEnergy: string;
  composition: string;
  colorHex: string;
}

export interface GalaxyInteriorObject {
  id: string;
  galaxyId: string;
  name: string;
  catalogTag: string;
  category: GalaxyInteriorCategory;
  categoryLabel: string;
  /** Local normalized interior coordinates in scene radius units (disk radius ~78) */
  localX: number;
  localY: number;
  localZ: number;
  /** Visual radius inside the 3D galaxy interior scene */
  visualRadius: number;
  colorHex: string;
  accentHex: string;
  distanceFromCoreKly: number;
  massOrScaleLabel: string;
  ageOrStateLabel: string;
  composition: string[];
  observatorySource: string;
  summary: string;
  /** True when the user can dive right inside this object for close-up cutaway / inner-zone view */
  canGoInside: boolean;
  /** Optional link to an interactive 3D planetary system in the Orrery */
  explorableSystemId?: string;
  /** Layered internal physical structure revealed when inspecting inside */
  interiorLayers: InteriorAnatomyLayer[];
}

export const GALAXY_INTERIOR_SCENE_RADIUS = 78;

function seededHash(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

function createRng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildSmbhLayers(massLabel: string, hasJet: boolean): InteriorAnatomyLayer[] {
  return [
    {
      id: 'event-horizon',
      name: 'Event Horizon & Shadow',
      scaleLabel: 'r = 1 rₛ (Schwarzschild)',
      temperatureOrEnergy: 'No escape velocity (< c)',
      composition: `Relativistic spacetime singularity boundary (${massLabel})`,
      colorHex: '#0f172a',
    },
    {
      id: 'photon-ring',
      name: 'Photon Ring & ISCO',
      scaleLabel: '1.5 – 3 rₛ',
      temperatureOrEnergy: '~10¹⁰ K magnetized plasma',
      composition: 'Gravitationally lensed synchrotron emission & innermost stable circular orbit',
      colorHex: '#f59e0b',
    },
    {
      id: 'accretion-torus',
      name: 'Hot Accretion Disk & Corona',
      scaleLabel: '5 – 500 rₛ',
      temperatureOrEnergy: '10⁶ – 10⁸ K X-ray / UV',
      composition: hasJet
        ? 'Magnetically arrested plasma disk launching twin collimated relativistic jets'
        : 'Radiatively inefficient ionized hydrogen, helium & magnetized dust torus',
      colorHex: '#fb923c',
    },
    {
      id: 'nuclear-cluster',
      name: 'Nuclear Star Cluster & Dust Torus',
      scaleLabel: '1 – 50 pc',
      temperatureOrEnergy: '300 – 1,500 K dust',
      composition: 'High-velocity S-stars, molecular gas rings & silicate dust',
      colorHex: '#fde68a',
    },
  ];
}

function buildNebulaLayers(species: string[]): InteriorAnatomyLayer[] {
  return [
    {
      id: 'protostar-core',
      name: 'Embedded Protostellar Cores',
      scaleLabel: '0.01 – 0.1 ly',
      temperatureOrEnergy: '100 – 3,000 K',
      composition: 'Collapsing dense molecular envelopes & nascent protoplanetary disks',
      colorHex: '#fef08a',
    },
    {
      id: 'pdr-pillars',
      name: 'Photodissociation Pillars & Dust Knots',
      scaleLabel: '0.5 – 8 ly',
      temperatureOrEnergy: '40 – 600 K',
      composition: `PAH hydrocarbons, silicate grains, H₂O ice (${species.slice(0, 3).join(', ') || 'CO, H₂'})`,
      colorHex: '#f472b6',
    },
    {
      id: 'hii-cavity',
      name: 'Ionized H II Superbubble Cavity',
      scaleLabel: '20 – 400 ly',
      temperatureOrEnergy: '8,000 – 12,000 K',
      composition: 'UV-sculpted Hα, [O III] & [S II] plasma driven by massive OB stars',
      colorHex: '#38bdf8',
    },
  ];
}

function buildPlanetesimalBeltLayers(metallicity: string): InteriorAnatomyLayer[] {
  return [
    {
      id: 'iron-silicate-core',
      name: 'Differentiated Planetesimal Cores',
      scaleLabel: '10 – 500 km bodies',
      temperatureOrEnergy: '120 – 260 K',
      composition: `Fe-Ni metal & olivine/pyroxene silicate cores (${metallicity})`,
      colorHex: '#f59e0b',
    },
    {
      id: 'collisional-asteroids',
      name: 'Rocky & Carbonaceous Asteroid Swarm',
      scaleLabel: '1 – 8 AU debris zone',
      temperatureOrEnergy: '80 – 220 K',
      composition: 'C-type hydrated chondrites, S-type silicates & collisional dust tails',
      colorHex: '#94a3b8',
    },
    {
      id: 'icy-kuiper-halo',
      name: 'Outer Icy Planetesimal & Comet Halo',
      scaleLabel: '15 – 120 AU',
      temperatureOrEnergy: '25 – 65 K',
      composition: 'Water ice, CO₂/CO frost, methane & tholin-coated Kuiper analogs',
      colorHex: '#38bdf8',
    },
  ];
}

function buildClusterLayers(ageLabel: string): InteriorAnatomyLayer[] {
  return [
    {
      id: 'dense-core',
      name: 'Gravitationally Collapsed Core',
      scaleLabel: '1 – 8 ly radius',
      temperatureOrEnergy: 'High stellar density (>10⁴ stars/pc³)',
      composition: 'Blue stragglers, millisecond pulsars & potential intermediate-mass BH seed',
      colorHex: '#fef3c7',
    },
    {
      id: 'half-mass',
      name: 'Half-Mass Stellar Envelope',
      scaleLabel: '10 – 45 ly',
      temperatureOrEnergy: ageLabel,
      composition: 'Red giants, horizontal-branch stars & ancient white dwarf remnants',
      colorHex: '#fbbf24',
    },
    {
      id: 'tidal-halo',
      name: 'Outer Tidal Halo',
      scaleLabel: '50 – 180 ly',
      temperatureOrEnergy: 'Low-velocity bound orbiters',
      composition: 'Low-mass main-sequence dwarfs slowly stripped by galactic tides',
      colorHex: '#a78bfa',
    },
  ];
}

function buildRemnantLayers(kindLabel: string): InteriorAnatomyLayer[] {
  return [
    {
      id: 'compact-engine',
      name: 'Compact Neutron Star / Stellar BH',
      scaleLabel: '10 – 60 km radius',
      temperatureOrEnergy: '10⁶ – 10⁹ K X-ray',
      composition: kindLabel,
      colorHex: '#38bdf8',
    },
    {
      id: 'ejecta-shell',
      name: 'Shock-Heated Heavy-Element Ejecta',
      scaleLabel: '2 – 45 ly shell',
      temperatureOrEnergy: '10⁶ – 10⁷ K plasma',
      composition: 'Freshly forged O, Si, S, Ar, Fe & newly condensed rocky planet-building dust',
      colorHex: '#34d399',
    },
    {
      id: 'ism-shock',
      name: 'Forward Blast Wave & ISM Swept Ring',
      scaleLabel: '5 – 80 ly outer rim',
      temperatureOrEnergy: '1,000 – 5,000 km/s shock',
      composition: 'Compressed interstellar hydrogen & synchrotron cosmic-ray electrons',
      colorHex: '#f472b6',
    },
  ];
}

const CURATED_INTERIORS: Record<string, Omit<GalaxyInteriorObject, 'galaxyId'>[]> = {
  'gal-andromeda': [
    {
      id: 'm31-core-smbh',
      name: 'M31* Double Nucleus (P1 / P2)',
      catalogTag: 'SMBH · ~1.4 × 10⁸ M☉',
      category: 'smbh',
      categoryLabel: 'Supermassive Black Hole',
      localX: 0,
      localY: 0,
      localZ: 0,
      visualRadius: 6.2,
      colorHex: '#f59e0b',
      accentHex: '#fef3c7',
      distanceFromCoreKly: 0,
      massOrScaleLabel: '1.4 × 10⁸ M☉ SMBH + Eccentric Disk',
      ageOrStateLabel: 'Quiescent Double Stellar Disk',
      composition: ['Eccentric A-star disk (P1/P2)', 'Hot X-ray plasma', 'Circumnuclear dust'],
      observatorySource: 'HST, JWST, Chandra, Keck',
      summary:
        'Andromeda’s center contains a 140-million-solar-mass black hole wrapped in a lopsided eccentric disk of blue stars (P3) and older stars (P1/P2) orbiting at >1,000 km/s.',
      canGoInside: true,
      interiorLayers: buildSmbhLayers('1.4 × 10⁸ M☉', false),
    },
    {
      id: 'm31-mayall-ii',
      name: 'Mayall II (G1 Globular Cluster)',
      catalogTag: 'G1 · Most Massive Local Group Cluster',
      category: 'star-cluster',
      categoryLabel: 'Super Globular Cluster',
      localX: -48,
      localY: 14,
      localZ: 34,
      visualRadius: 4.5,
      colorHex: '#fde68a',
      accentHex: '#fbbf24',
      distanceFromCoreKly: 130,
      massOrScaleLabel: '~1.0 × 10⁷ M☉ (~10M+ stars)',
      ageOrStateLabel: '~12 Gyr Stripped Dwarf Core',
      composition: ['Multiple metallicity generations', 'Candidate ~2×10⁴ M☉ IMBH', 'Ancient red giants'],
      observatorySource: 'HST, XMM-Newton, VLA',
      summary:
        'Twice as massive as Omega Centauri, Mayall II is almost certainly the stripped nuclear core of a dwarf galaxy devoured by Andromeda billions of years ago.',
      canGoInside: true,
      interiorLayers: buildClusterLayers('12 Gyr multi-population'),
    },
    {
      id: 'm31-ngc206',
      name: 'NGC 206 Star-Forming Cloud',
      catalogTag: 'NGC 206 · Giant OB Super-Association',
      category: 'nebula',
      categoryLabel: 'Star-Forming Nebula',
      localX: 38,
      localY: 1.5,
      localZ: -26,
      visualRadius: 5.2,
      colorHex: '#f472b6',
      accentHex: '#38bdf8',
      distanceFromCoreKly: 42,
      massOrScaleLabel: '4,000 ly · >300 luminous O/B stars',
      ageOrStateLabel: '~10 Myr Spiral Arm Nursery',
      composition: ['Ionized H II', 'CO molecular filaments', 'PAH dust', 'Young protoplanetary disks'],
      observatorySource: 'HST PHAT, Spitzer, JWST',
      summary:
        'Brightest star cloud in Andromeda’s southwestern spiral arm—spanning 4,000 light-years of newborn supergiants and dusty planet-forming cradles.',
      canGoInside: true,
      interiorLayers: buildNebulaLayers(['H₂', 'CO', 'PAH', '[O III]']),
    },
    {
      id: 'm31-pa99-n2',
      name: 'PA-99-N2 Microlensing Candidate',
      catalogTag: 'PA-99-N2 b · ~6.3 MJ Planet Candidate',
      category: 'planet-disk',
      categoryLabel: 'Extragalactic Planet Candidate',
      localX: -22,
      localY: 3.2,
      localZ: -18,
      visualRadius: 3.8,
      colorHex: '#38bdf8',
      accentHex: '#34d399',
      distanceFromCoreKly: 21,
      massOrScaleLabel: '~6.34 MJ around red-giant host',
      ageOrStateLabel: 'Gravitational Microlensing Event (1999)',
      composition: ['Gas-giant envelope candidate', 'Metal-rich M31 bulge star host'],
      observatorySource: 'INT / POINT-AGAPE (Ingrosso et al. 2009)',
      summary:
        'One of the earliest peer-reviewed extragalactic planet candidates: an anomaly in a gravitational microlensing light curve best modeled by a ~6 Jupiter-mass world in M31.',
      canGoInside: true,
      interiorLayers: buildPlanetesimalBeltLayers('~1.3 Z☉ (M31 inner disk)'),
    },
    {
      id: 'm31-10kpc-ring',
      name: 'Andromeda 10-kpc Dust & Planetesimal Ring',
      catalogTag: 'M31 Starburst Ring · Asteroid/Dust Belt',
      category: 'asteroid-belt',
      categoryLabel: 'Debris & Planetesimal Ring',
      localX: 28,
      localY: -0.8,
      localZ: 34,
      visualRadius: 4.8,
      colorHex: '#94a3b8',
      accentHex: '#38bdf8',
      distanceFromCoreKly: 32.6,
      massOrScaleLabel: '~10⁹ M☉ cold dust & rocky planetesimals',
      ageOrStateLabel: 'Head-on M32 Collision Ring (~200 Myr ago)',
      composition: ['Silicate dust grains', 'C/S-type asteroid-belt nurseries', 'Cold CO & H₂O ice'],
      observatorySource: 'Herschel, Spitzer, HST PHAT, JWST',
      summary:
        'Andromeda’s signature ring of cold dust and young solar-metallicity stars—likely triggered by a past galaxy collision—is rich in heavy minerals forging rocky asteroids and terrestrial worlds.',
      canGoInside: true,
      interiorLayers: buildPlanetesimalBeltLayers('~1.2 Z☉ (metal-rich ring)'),
    },
    {
      id: 'm31-s-andromedae',
      name: 'S Andromedae (SN 1885A Remnant)',
      catalogTag: 'SN 1885A · Type Ia Iron Factory',
      category: 'remnant',
      categoryLabel: 'Supernova Remnant',
      localX: -8.5,
      localY: 1.2,
      localZ: 7.4,
      visualRadius: 3.4,
      colorHex: '#34d399',
      accentHex: '#60a5fa',
      distanceFromCoreKly: 3.1,
      massOrScaleLabel: '~1.4 M☉ Fe/Ca-rich Type Ia ejecta',
      ageOrStateLabel: '141 yr old (Only historical SN in M31)',
      composition: ['Neutral Fe I', 'Ca II', 'Mg I', 'Expanding 12,000 km/s shell'],
      observatorySource: 'HST UV Absorption Spectroscopy',
      summary:
        'The only supernova ever observed in Andromeda, seen in silhouette against M31’s bright bulge as a rapidly expanding sphere of iron and calcium.',
      canGoInside: true,
      interiorLayers: buildRemnantLayers('Thermonuclear Type Ia white-dwarf explosion (no compact core)'),
    },
  ],
  'gal-lmc': [
    {
      id: 'lmc-30dor',
      name: 'Tarantula Nebula (30 Doradus)',
      catalogTag: 'NGC 2070 · JWST Flagship Nursery',
      category: 'nebula',
      categoryLabel: 'Giant H II Starburst',
      localX: 24,
      localY: 2.2,
      localZ: -16,
      visualRadius: 6.4,
      colorHex: '#f472b6',
      accentHex: '#38bdf8',
      distanceFromCoreKly: 3.2,
      massOrScaleLabel: '~4.5 × 10⁵ M☉ · 1,000 ly across',
      ageOrStateLabel: '~1–2 Myr (Most active Local Group nursery)',
      composition: ['Ionized Hα', '[O III]', 'CO', 'Hydrocarbon dust pillars', 'R136 monster stars'],
      observatorySource: 'JWST NIRCam/MIRI, HST, ALMA, Chandra',
      summary:
        'The most furious star-forming region in the entire Local Group—if placed at Orion’s distance, it would cast shadows on Earth! Hosts R136a1 (~200 M☉).',
      canGoInside: true,
      interiorLayers: buildNebulaLayers(['Hα', '[O III]', 'CO', 'PAH']),
    },
    {
      id: 'lmc-hh1177',
      name: 'HH 1177 Extragalactic Accretion Disk',
      catalogTag: 'HH 1177 · First Extragalactic Keplerian Disk',
      category: 'planet-disk',
      categoryLabel: 'Protoplanetary / Accretion Disk',
      localX: -18,
      localY: -1.4,
      localZ: 22,
      visualRadius: 4.2,
      colorHex: '#38bdf8',
      accentHex: '#fbbf24',
      distanceFromCoreKly: 2.8,
      massOrScaleLabel: '~1.8 M☉ disk · 12,000 AU radius',
      ageOrStateLabel: 'Active Keplerian Rotation (ALMA 2023)',
      composition: ['Rotating CO gas', 'SiO bipolar jet', 'Warm dust grains'],
      observatorySource: 'ALMA, VLT MUSE (McLeod et al. 2023, Nature)',
      summary:
        'First rotating Keplerian accretion disk ever directly imaged around a young star outside the Milky Way—proving planetary-scale disks form even at half solar metallicity.',
      canGoInside: true,
      interiorLayers: buildPlanetesimalBeltLayers('~0.45 Z☉ (LMC disk)'),
    },
    {
      id: 'lmc-sn1987a',
      name: 'SN 1987A Supernova Remnant',
      catalogTag: 'SN 1987A · JWST Keyhole & Neutron Star',
      category: 'remnant',
      categoryLabel: 'Supernova Remnant',
      localX: 30,
      localY: -3.2,
      localZ: -10,
      visualRadius: 4.1,
      colorHex: '#34d399',
      accentHex: '#f59e0b',
      distanceFromCoreKly: 3.4,
      massOrScaleLabel: 'Equatorial "String of Pearls" + Neutron Star',
      ageOrStateLabel: '39 yr old (Neutrinos detected Feb 1987)',
      composition: ['Ionized Ar/S (neutron star signature)', 'Fresh silicate dust', 'H₂ crescent'],
      observatorySource: 'JWST NIRSpec/MIRI (2024), ALMA, HST, Chandra',
      summary:
        'JWST (2024) finally detected ionized argon & sulfur glowing at the heart of SN 1987A’s dust keyhole—the long-sought smoking gun of its newborn neutron star.',
      canGoInside: true,
      interiorLayers: buildRemnantLayers('Newborn ~1.4 M☉ hot neutron star ionizing inner ejecta'),
    },
    {
      id: 'lmc-bar-core',
      name: 'LMC Off-Center Stellar Bar & Planetesimals',
      catalogTag: 'LMC Bar · Tidal Debris & Asteroid Belts',
      category: 'asteroid-belt',
      categoryLabel: 'Stellar Bar & Debris Zone',
      localX: 0,
      localY: 0,
      localZ: 0,
      visualRadius: 5.5,
      colorHex: '#93c5fd',
      accentHex: '#fde68a',
      distanceFromCoreKly: 0,
      massOrScaleLabel: '~2 × 10⁹ M☉ luminous bar stars',
      ageOrStateLabel: 'Tidally warped by SMC & Milky Way',
      composition: ['Metal-moderate rocky asteroids', 'Silicate/carbon debris', 'Cepheid variables'],
      observatorySource: 'ESA Gaia DR4, OGLE, VISTA VMC',
      summary:
        'Dense central bar of billions of stars warped by gravitational encounters with the Small Magellanic Cloud, anchoring the cosmic Cepheid distance ladder.',
      canGoInside: true,
      interiorLayers: buildPlanetesimalBeltLayers('~0.5 Z☉ (LMC bar)'),
    },
    {
      id: 'lmc-r136',
      name: 'R136 Super Star Cluster',
      catalogTag: 'R136a1 · Most Massive Known Star (~200 M☉)',
      category: 'star-cluster',
      categoryLabel: 'Super Star Cluster',
      localX: 16,
      localY: 4.5,
      localZ: -24,
      visualRadius: 3.9,
      colorHex: '#60a5fa',
      accentHex: '#e0f2fe',
      distanceFromCoreKly: 3.1,
      massOrScaleLabel: '4.5 × 10⁵ M☉ within 35 ly',
      ageOrStateLabel: '~1.5 Myr Ultra-Luminous Cluster',
      composition: ['70+ O/Wolf–Rayet supergiants', 'Extreme UV winds', 'Young massive binaries'],
      observatorySource: 'HST, Gemini South Zorro, VLT',
      summary:
        'Blazing core of the Tarantula Nebula housing dozens of the most massive stars ever discovered, shining with millions of times the Sun’s luminosity.',
      canGoInside: true,
      interiorLayers: buildClusterLayers('1.5 Myr massive starburst'),
    },
  ],
  'gal-smc': [
    {
      id: 'smc-ngc346',
      name: 'NGC 346 (JWST Early-Universe Planet Nursery)',
      catalogTag: 'NGC 346 · Low-Metallicity Protoplanetary Disks',
      category: 'planet-disk',
      categoryLabel: 'Planet-Forming Star Cluster',
      localX: 18,
      localY: 3.0,
      localZ: -12,
      visualRadius: 5.8,
      colorHex: '#38bdf8',
      accentHex: '#f472b6',
      distanceFromCoreKly: 1.8,
      massOrScaleLabel: '~70,000 newborn stars & dusty disks',
      ageOrStateLabel: '~3 Myr (~0.2 Z☉ Cosmic-Noon Analog)',
      composition: ['Surviving dusty planet-forming disks', 'CO ribbons', 'Warm silicate grains'],
      observatorySource: 'JWST NIRCam/MIRI (2023–2024), HST',
      summary:
        'JWST revealed that planet-forming dust disks survive far longer than expected in NGC 346’s metal-poor gas—proving rocky planets and asteroids could form billions of years earlier in cosmic history.',
      canGoInside: true,
      interiorLayers: buildPlanetesimalBeltLayers('~0.2 Z☉ (Cosmic Noon analog)'),
    },
    {
      id: 'smc-x1',
      name: 'SMC X-1 Pulsar Binary',
      catalogTag: 'SMC X-1 · Accreting X-Ray Pulsar',
      category: 'remnant',
      categoryLabel: 'X-Ray Pulsar Remnant',
      localX: -24,
      localY: -4.0,
      localZ: 18,
      visualRadius: 4.0,
      colorHex: '#22d3ee',
      accentHex: '#a78bfa',
      distanceFromCoreKly: 2.9,
      massOrScaleLabel: '1.17 M☉ Pulsar + 16 M☉ B0 Supergiant',
      ageOrStateLabel: '0.71 s spin · Super-Eddington X-Ray',
      composition: ['Magnetized neutron star', 'Warped accretion disk', 'B-star stellar wind'],
      observatorySource: 'NASA Chandra, NuSTAR, NICER',
      summary:
        'Luminous accreting X-ray pulsar spinning every 0.71 seconds while syphoning matter from a blue supergiant companion in the SMC wing.',
      canGoInside: true,
      interiorLayers: buildRemnantLayers('1.17 M☉ rapidly spinning X-ray pulsar + warped accretion disk'),
    },
    {
      id: 'smc-core-belt',
      name: 'SMC Wing Planetesimal & Dust Stream',
      catalogTag: 'Magellanic Bridge Debris Zone',
      category: 'asteroid-belt',
      categoryLabel: 'Debris & Planetesimal Field',
      localX: 0,
      localY: 0,
      localZ: 0,
      visualRadius: 4.8,
      colorHex: '#94a3b8',
      accentHex: '#38bdf8',
      distanceFromCoreKly: 0,
      massOrScaleLabel: 'Tidally stretched 20-kly gas & dust stream',
      ageOrStateLabel: 'Pulled toward LMC by recent collision',
      composition: ['Low-metal carbonaceous grains', 'Icy planetesimals', 'Neutral H I'],
      observatorySource: 'ASKAP, Gaia DR4, JWST',
      summary:
        'Tidal forces from the Large Magellanic Cloud have stretched the SMC along our line of sight, creating dense filaments of cold dust and young rocky debris.',
      canGoInside: true,
      interiorLayers: buildPlanetesimalBeltLayers('~0.2 Z☉ (SMC metal-poor)'),
    },
  ],
  'gal-triangulum': [
    {
      id: 'm33-ngc604',
      name: 'NGC 604 (Giant H II Super-Nebula)',
      catalogTag: 'NGC 604 · 1,500 ly · 40× Orion Nebula',
      category: 'nebula',
      categoryLabel: 'Giant Star-Forming Nebula',
      localX: 28,
      localY: 1.5,
      localZ: -20,
      visualRadius: 6.2,
      colorHex: '#f472b6',
      accentHex: '#38bdf8',
      distanceFromCoreKly: 11.4,
      massOrScaleLabel: '~10⁶ M☉ gas · >200 O/Wolf–Rayet stars',
      ageOrStateLabel: '~3 Myr (JWST 2024 Bubble Cavities)',
      composition: ['PAH tendrils', 'Ionized Hα/O III shells', 'Molecular H₂', 'Proplyds'],
      observatorySource: 'JWST NIRCam/MIRI (2024), HST, Chandra',
      summary:
        'JWST (2024) revealed dramatic cavernous bubbles carved across 1,300 light-years of glowing gas and dust by winds from 200+ blazing newborn supergiant stars.',
      canGoInside: true,
      interiorLayers: buildNebulaLayers(['PAH', 'H₂', 'CO', '[O III]']),
    },
    {
      id: 'm33-core',
      name: 'M33 Nuclear Star Cluster',
      catalogTag: 'M33 Core · No Massive SMBH (<1,500 M☉)',
      category: 'star-cluster',
      categoryLabel: 'Nuclear Star Cluster',
      localX: 0,
      localY: 0,
      localZ: 0,
      visualRadius: 4.8,
      colorHex: '#fde68a',
      accentHex: '#60a5fa',
      distanceFromCoreKly: 0,
      massOrScaleLabel: '~2 × 10⁶ M☉ ultra-dense blue core',
      ageOrStateLabel: 'Strongest ULX in Local Group (M33 X-8)',
      composition: ['Compact young star core', '10 M☉ accreting BH (X-8)', 'Metal-moderate stars'],
      observatorySource: 'HST, Chandra, NuSTAR',
      summary:
        'Unlike the Milky Way or Andromeda, Triangulum lacks a supermassive black hole—instead hosting a compact nuclear star cluster and the Local Group’s brightest steady X-ray binary.',
      canGoInside: true,
      interiorLayers: buildClusterLayers('Young + old nuclear star cluster'),
    },
    {
      id: 'm33-x7',
      name: 'M33 X-7 Eclipsing Black Hole Binary',
      catalogTag: 'M33 X-7 · 15.65 M☉ BH + 70 M☉ Star',
      category: 'remnant',
      categoryLabel: 'Stellar Black Hole Binary',
      localX: -26,
      localY: -2.0,
      localZ: 18,
      visualRadius: 3.8,
      colorHex: '#f59e0b',
      accentHex: '#38bdf8',
      distanceFromCoreKly: 9.8,
      massOrScaleLabel: '15.65 M☉ BH (3.45-day eclipse orbit)',
      ageOrStateLabel: 'Record eclipsing stellar-mass BH',
      composition: ['Stellar black hole', '70 M☉ O-type companion', 'X-ray accretion disk'],
      observatorySource: 'NASA Chandra, Gemini North',
      summary:
        'A 15.65-solar-mass black hole orbiting tightly around a 70-solar-mass companion star, undergoing regular X-ray eclipses every 3.45 days.',
      canGoInside: true,
      interiorLayers: buildRemnantLayers('15.65 M☉ spinning stellar-mass black hole + accretion disk'),
    },
    {
      id: 'm33-arm-belt',
      name: 'Triangulum Spiral Planetesimal Belt',
      catalogTag: 'M33 Inner Disk · Rocky Debris Zone',
      category: 'asteroid-belt',
      categoryLabel: 'Debris & Planetesimal Zone',
      localX: -12,
      localY: 0.6,
      localZ: -32,
      visualRadius: 4.4,
      colorHex: '#94a3b8',
      accentHex: '#34d399',
      distanceFromCoreKly: 14.2,
      massOrScaleLabel: 'Solar-like inner disk (~0.8 Z☉)',
      ageOrStateLabel: 'Active rocky planetesimal assembly',
      composition: ['Silicate asteroids', 'Carbonaceous dust', 'CO molecular clouds'],
      observatorySource: 'ALMA, Spitzer, HST PHATTER',
      summary:
        'Clean, unbarred spiral arms rich in molecular gas and warm dust where millions of G/K-type stars host asteroid belts and developing planetary systems.',
      canGoInside: true,
      interiorLayers: buildPlanetesimalBeltLayers('~0.8 Z☉ (M33 inner arms)'),
    },
  ],
  'gal-m87': [
    {
      id: 'm87-smbh',
      name: 'M87* Supermassive Black Hole',
      catalogTag: 'M87* · 6.5 × 10⁹ M☉ · EHT First Shadow',
      category: 'smbh',
      categoryLabel: 'Supermassive Black Hole',
      localX: 0,
      localY: 0,
      localZ: 0,
      visualRadius: 7.4,
      colorHex: '#f59e0b',
      accentHex: '#fef3c7',
      distanceFromCoreKly: 0,
      massOrScaleLabel: '6.5 × 10⁹ M☉ · rₛ = 128 AU',
      ageOrStateLabel: 'Event Horizon Telescope Ring Imaged',
      composition: ['Magnetically arrested plasma ring', 'Relativistic photon sphere', 'Polarized B-fields'],
      observatorySource: 'Event Horizon Telescope (2019–2024), GMVA, JWST',
      summary:
        'First black hole ever directly imaged—its event horizon spans 256 AU, wide enough to swallow our entire Solar System past Pluto several times over.',
      canGoInside: true,
      interiorLayers: buildSmbhLayers('6.5 × 10⁹ M☉', true),
    },
    {
      id: 'm87-jet-knot-a',
      name: 'M87 Relativistic Plasma Jet (HST-1 & Knot A)',
      catalogTag: '5,000-ly Synchrotron Jet · 99% c',
      category: 'remnant',
      categoryLabel: 'Relativistic AGN Jet',
      localX: 28,
      localY: 22,
      localZ: -16,
      visualRadius: 5.0,
      colorHex: '#38bdf8',
      accentHex: '#e0f2fe',
      distanceFromCoreKly: 4.8,
      massOrScaleLabel: '5,000 ly collimated plasma beam',
      ageOrStateLabel: 'Apparent superluminal motion (~6c)',
      composition: ['Relativistic electrons/positrons', 'Helical magnetic shock knots', 'X-ray/IR synchrotron'],
      observatorySource: 'JWST NIRCam (2024), HST, Chandra, VLA',
      summary:
        'JWST revealed glowing infrared helical shock knots along M87’s 5,000-light-year plasma beam—including a bright counter-jet knot—blasting out at 99% the speed of light.',
      canGoInside: true,
      interiorLayers: buildRemnantLayers('Magnetically collimated relativistic plasma jet powered by M87* spin'),
    },
    {
      id: 'm87-gc-halo',
      name: 'M87 Globular Cluster Swarm (12,000 Clusters)',
      catalogTag: 'Virgo Elliptical Halo · 12,000+ GCs',
      category: 'star-cluster',
      categoryLabel: 'Globular Cluster Halo',
      localX: -36,
      localY: 16,
      localZ: 28,
      visualRadius: 5.4,
      colorHex: '#fbbf24',
      accentHex: '#fde68a',
      distanceFromCoreKly: 48,
      massOrScaleLabel: '~12,000 globular clusters (60× Milky Way)',
      ageOrStateLabel: '10–13 Gyr Ancient Merger Halo',
      composition: ['Bimodal metal-rich & metal-poor clusters', 'Hot X-ray intracluster gas'],
      observatorySource: 'HST ACS Virgo Survey, Subaru, Chandra',
      summary:
        'Swarming M87 like cosmic fireflies, 12,000 massive globular clusters record dozens of galaxies swallowed during the assembly of Virgo’s central giant.',
      canGoInside: true,
      interiorLayers: buildClusterLayers('11–13 Gyr bimodal cluster swarm'),
    },
    {
      id: 'm87-ancient-belt',
      name: 'Ancient Metal-Rich Debris & Asteroid Halo',
      catalogTag: '1.5 Z☉ Ancient Elliptical Planetesimals',
      category: 'asteroid-belt',
      categoryLabel: 'Ancient Planetesimal Halo',
      localX: 34,
      localY: -12,
      localZ: 30,
      visualRadius: 4.5,
      colorHex: '#94a3b8',
      accentHex: '#f59e0b',
      distanceFromCoreKly: 36,
      massOrScaleLabel: 'Trillions of old metal-rich planetary systems',
      ageOrStateLabel: '~10 Gyr Mature Rocky Debris',
      composition: ['Iron-rich metallic asteroids', 'Weathered silicate belts', 'White-dwarf debris disks'],
      observatorySource: 'Chandra, VLT, JWST',
      summary:
        'Around M87’s trillion old metal-rich stars, surviving rocky asteroids and planetary remnants have orbited quietly for 10+ billion years inside a superheated X-ray halo.',
      canGoInside: true,
      interiorLayers: buildPlanetesimalBeltLayers('~1.5 Z☉ (ancient metal-rich core)'),
    },
  ],
  'gal-m51': [
    {
      id: 'm51-uls-1b',
      name: 'M51-ULS-1b Extragalactic Planet Candidate',
      catalogTag: 'M51-ULS-1b · Saturn-Sized X-Ray Transit',
      category: 'planet-disk',
      categoryLabel: 'Extragalactic Planet Candidate',
      localX: 26,
      localY: 1.4,
      localZ: -18,
      visualRadius: 4.8,
      colorHex: '#38bdf8',
      accentHex: '#34d399',
      distanceFromCoreKly: 16.4,
      massOrScaleLabel: '~0.7–1.0 RJ · ~70 yr orbit',
      ageOrStateLabel: '3-Hour Chandra X-Ray Eclipse (2021)',
      composition: ['Compact X-ray binary host', 'Saturn-sized transiting world', 'Circumbinary dust'],
      observatorySource: 'NASA Chandra X-ray (Di Stefano et al. 2021, Nature Astronomy)',
      summary:
        'The strongest candidate for a planet in another galaxy: blocked 100% of X-rays from a compact neutron-star/BH binary for ~3 hours across 28 million light-years.',
      canGoInside: true,
      interiorLayers: buildPlanetesimalBeltLayers('~1.2 Z☉ (M51 metal-rich arm)'),
    },
    {
      id: 'm51-core',
      name: 'M51 Seyfert 2 Core & Dust Torus',
      catalogTag: 'NGC 5194 Core · ~10⁶ M☉ SMBH',
      category: 'smbh',
      categoryLabel: 'Active Galactic Core',
      localX: 0,
      localY: 0,
      localZ: 0,
      visualRadius: 5.8,
      colorHex: '#f59e0b',
      accentHex: '#fde68a',
      distanceFromCoreKly: 0,
      massOrScaleLabel: '~1 × 10⁶ M☉ Obscured SMBH',
      ageOrStateLabel: 'Active Seyfert 2 + Twin Radio Bubbles',
      composition: ['Thick molecular dust torus', 'Ionized bipolar outflow cones', 'Dense CO ring'],
      observatorySource: 'JWST FEAST, HST, Chandra, VLA',
      summary:
        'A feeding supermassive black hole shrouded in an X-shaped dust torus, inflating luminous shock-heated radio bubbles above and below the Whirlpool disk.',
      canGoInside: true,
      interiorLayers: buildSmbhLayers('~1 × 10⁶ M☉', true),
    },
    {
      id: 'm51-feast-arms',
      name: 'JWST FEAST Molecular Spiral Filaments',
      catalogTag: 'Density-Wave Starburst & Proplyd Spurs',
      category: 'nebula',
      categoryLabel: 'Spiral Molecular Cloud Web',
      localX: -32,
      localY: 0.8,
      localZ: 24,
      visualRadius: 5.2,
      colorHex: '#c084fc',
      accentHex: '#f472b6',
      distanceFromCoreKly: 22.5,
      massOrScaleLabel: 'Thousands of embedded young star clusters',
      ageOrStateLabel: 'Triggered by NGC 5195 tidal flyby',
      composition: ['CO', 'HCN', 'PAH dust tendrils', 'Hα starburst knots'],
      observatorySource: 'JWST FEAST (NIRCam/MIRI), NOEMA PAWS',
      summary:
        'Tidal gravity from companion NGC 5195 compresses gas into sweeping grand-design spiral shockwaves where thousands of new star clusters and rocky disks ignite.',
      canGoInside: true,
      interiorLayers: buildNebulaLayers(['CO', 'HCN', 'PAH', 'H₂']),
    },
    {
      id: 'm51-debris-belt',
      name: 'Whirlpool Tidal Bridge Planetesimal Zone',
      catalogTag: 'NGC 5194–5195 Metal-Rich Debris Disks',
      category: 'asteroid-belt',
      categoryLabel: 'Debris & Planetesimal Zone',
      localX: 44,
      localY: -2.0,
      localZ: 30,
      visualRadius: 4.5,
      colorHex: '#94a3b8',
      accentHex: '#818cf8',
      distanceFromCoreKly: 34.0,
      massOrScaleLabel: 'Tidal stellar bridge & rocky belt nurseries',
      ageOrStateLabel: 'Active merger bridge (~100–300 Myr)',
      composition: ['Super-solar silicates', 'Carbonaceous chondrite dust', 'Tidally stripped stars'],
      observatorySource: 'HST, JWST, ALMA',
      summary:
        'A luminous stream of stars, dust, and rocky planetesimal belts pulled across space between M51 and its dwarf companion NGC 5195.',
      canGoInside: true,
      interiorLayers: buildPlanetesimalBeltLayers('~1.3 Z☉ (metal-rich spiral)'),
    },
  ],
  'gal-ngc6505': [
    {
      id: 'ngc6505-einstein-ring',
      name: 'Euclid Einstein Ring (z = 0.406 Lensed Galaxy)',
      catalogTag: 'ESA Euclid 2025 · 4.4 Gly Background Arc',
      category: 'lensing-ring',
      categoryLabel: 'Gravitational Einstein Ring',
      localX: 28,
      localY: 2.0,
      localZ: -14,
      visualRadius: 6.4,
      colorHex: '#22d3ee',
      accentHex: '#e0f2fe',
      distanceFromCoreKly: 8.1,
      massOrScaleLabel: '2.5″ Einstein Radius · Magnified 4.4 Gly Galaxy',
      ageOrStateLabel: 'Discovered by ESA Euclid (Feb 2025)',
      composition: ['Warped spacetime light ring', 'Lensed [O II]/Hα star-forming arc', 'Dark matter lens halo'],
      observatorySource: 'ESA Euclid VIS/NISP (2025), Keck KCWI, DESI',
      summary:
        'Light from an unnamed galaxy 4.4 billion light-years away is bent by NGC 6505’s gravity into a crisp, near-complete glowing circle—allowing direct weighing of its central dark matter.',
      canGoInside: true,
      interiorLayers: [
        {
          id: 'lens-core',
          name: 'Foreground Elliptical Core & Dark Matter',
          scaleLabel: 'Inner 8.1 kly (~11% Dark Matter)',
          temperatureOrEnergy: 'Relativistic spacetime curvature',
          composition: 'Old elliptical stars + central dark-matter potential well',
          colorHex: '#fde68a',
        },
        {
          id: 'einstein-arc',
          name: 'Einstein Ring Critical Curve',
          scaleLabel: 'θE = 2.50 arcsec',
          temperatureOrEnergy: 'High gravitational magnification',
          composition: 'Quadruply imaged background z = 0.406 star-forming galaxy',
          colorHex: '#22d3ee',
        },
        {
          id: 'outer-halo',
          name: 'Extended Elliptical Halo',
          scaleLabel: '10 – 40 kly',
          temperatureOrEnergy: 'Virialized stellar dispersion',
          composition: 'Ancient K/M giant stars & globular clusters',
          colorHex: '#818cf8',
        },
      ],
    },
    {
      id: 'ngc6505-core',
      name: 'NGC 6505 Central SMBH & Bulge',
      catalogTag: 'Elliptical Lens Heart',
      category: 'smbh',
      categoryLabel: 'Supermassive Black Hole',
      localX: 0,
      localY: 0,
      localZ: 0,
      visualRadius: 5.5,
      colorHex: '#f59e0b',
      accentHex: '#fef3c7',
      distanceFromCoreKly: 0,
      massOrScaleLabel: '~10⁹ M☉ Elliptical Core BH',
      ageOrStateLabel: 'Quiescent Gravitational Lens Core',
      composition: ['Supermassive black hole', 'Dense old red-giant core', 'Central dark matter cusp'],
      observatorySource: 'ESA Euclid, Keck KCWI',
      summary:
        'The dense gravitational heart of NGC 6505, anchoring the mass distribution that bends distant galaxy light into Euclid’s iconic Einstein Ring.',
      canGoInside: true,
      interiorLayers: buildSmbhLayers('~10⁹ M☉', false),
    },
    {
      id: 'ngc6505-belt',
      name: 'Ancient Elliptical Planetesimal Remnants',
      catalogTag: '1.2 Z☉ Old Rocky Asteroid Halos',
      category: 'asteroid-belt',
      categoryLabel: 'Ancient Planetesimal Belt',
      localX: -30,
      localY: -6.0,
      localZ: 24,
      visualRadius: 4.2,
      colorHex: '#94a3b8',
      accentHex: '#22d3ee',
      distanceFromCoreKly: 26,
      massOrScaleLabel: 'Ancient metal-rich rocky debris systems',
      ageOrStateLabel: '~10 Gyr evolved rocky asteroids',
      composition: ['Iron-nickel asteroids', 'Silicate debris rings', 'Ancient red dwarfs'],
      observatorySource: 'ESA Euclid NISP, DESI',
      summary:
        'Billions of evolved stars in NGC 6505 retain weathered metallic and silicate asteroid belts forged during its early star-forming epoch.',
      canGoInside: true,
      interiorLayers: buildPlanetesimalBeltLayers('~1.2 Z☉ (elliptical lens)'),
    },
  ],
  'gal-cartwheel': [
    {
      id: 'cartwheel-outer-ring',
      name: 'Expanding Outer Starburst Ring',
      catalogTag: '144 kly Collisional Shock Ring · 200 km/s',
      category: 'nebula',
      categoryLabel: 'Collisional Starburst Ring',
      localX: 48,
      localY: 1.0,
      localZ: 12,
      visualRadius: 6.2,
      colorHex: '#38bdf8',
      accentHex: '#f472b6',
      distanceFromCoreKly: 68,
      massOrScaleLabel: '144 kly ring · Massive OB starburst wave',
      ageOrStateLabel: 'Expanding ~400 Myr post-collision',
      composition: ['Compressed Hα', 'Dozens of ULX black holes', 'Young super-clusters', 'CO'],
      observatorySource: 'JWST NIRCam/MIRI, Chandra, HST',
      summary:
        'A colossal circular wave of star formation plowing outward at ~200 km/s like ripples in a pond after a smaller galaxy punched straight through the Cartwheel’s center.',
      canGoInside: true,
      interiorLayers: buildNebulaLayers(['Hα', 'CO', 'Hydrocarbon Dust']),
    },
    {
      id: 'cartwheel-spokes',
      name: 'Hydrocarbon Dust Spokes & Planetesimals',
      catalogTag: 'JWST MIRI Silicate & PAH Spokes',
      category: 'asteroid-belt',
      categoryLabel: 'Dust Spokes & Debris Band',
      localX: -24,
      localY: 0.4,
      localZ: 28,
      visualRadius: 5.0,
      colorHex: '#fb923c',
      accentHex: '#fde68a',
      distanceFromCoreKly: 34,
      massOrScaleLabel: 'Spiral spokes reforming from shocked dust',
      ageOrStateLabel: 'Silicate/hydrocarbon planet-building dust',
      composition: ['Hydrocarbon-rich dust', 'Silicate minerals', 'Newborn rocky planetesimals'],
      observatorySource: 'JWST MIRI (2022–2024)',
      summary:
        'Mid-infrared JWST imaging exposed glowing spokes of hydrocarbon and silicate dust—the exact minerals needed to condense rocky asteroids and terrestrial planets.',
      canGoInside: true,
      interiorLayers: buildPlanetesimalBeltLayers('~0.7 Z☉ (shocked spokes)'),
    },
    {
      id: 'cartwheel-core',
      name: 'Cartwheel Inner Ring & Core SMBH',
      catalogTag: 'Hot Dust Core + Central SMBH',
      category: 'smbh',
      categoryLabel: 'Galactic Core',
      localX: 0,
      localY: 0,
      localZ: 0,
      visualRadius: 5.6,
      colorHex: '#f59e0b',
      accentHex: '#fef3c7',
      distanceFromCoreKly: 0,
      massOrScaleLabel: 'Dense hot dust ring around central SMBH',
      ageOrStateLabel: 'Rebuilding nuclear spiral',
      composition: ['Warm silicate dust', 'Massive young clusters', 'Central SMBH'],
      observatorySource: 'JWST NIRCam/MIRI, HST',
      summary:
        'A secondary inner ring glowing brightly with hot dust and young stars surrounds the Cartwheel’s surviving galactic core.',
      canGoInside: true,
      interiorLayers: buildSmbhLayers('~10⁷–10⁸ M☉', false),
    },
  ],
};

/**
 * Returns 5–7 rich, scientifically calibrated clickable 3D interior objects for ANY galaxy
 * in the catalog—blending real peer-reviewed objects for flagship galaxies with
 * morphology-matched astrophysical structures (SMBH/core, nebulae, clusters, remnants,
 * planetesimal/asteroid debris belts) so every galaxy can be entered and explored deeply.
 */
export function getGalaxyInteriorObjects(galaxy: NeighborGalaxyRecord): GalaxyInteriorObject[] {
  const curated = CURATED_INTERIORS[galaxy.id];
  const radiusScale = Math.max(2, galaxy.diameterKly * 0.5);
  const rng = createRng(seededHash(galaxy.id));
  const items: GalaxyInteriorObject[] = [];

  if (curated) {
    for (const item of curated) {
      items.push({ ...item, galaxyId: galaxy.id });
    }
  } else {
    // 1. Central Core / Supermassive Black Hole (or Nuclear Star Cluster for dwarfs)
    const isDwarf =
      galaxy.morphologyCategory === 'dwarf-spheroidal' ||
      (galaxy.morphologyCategory === 'irregular' && galaxy.diameterKly < 15);
    const hasOvermassiveBh = galaxy.id === 'gal-leo1';

    items.push({
      id: `${galaxy.id}-core`,
      galaxyId: galaxy.id,
      name:
        isDwarf && !hasOvermassiveBh
          ? `${galaxy.name} Nuclear Star Core`
          : `${galaxy.name} Central SMBH Core`,
      catalogTag: galaxy.hasRelativisticJet
        ? 'Active Galactic Nucleus · Relativistic Jet'
        : hasOvermassiveBh
          ? 'Overmassive ~3.3 × 10⁶ M☉ Core BH'
          : isDwarf
            ? `${galaxy.morphology} Dense Core`
            : `Galactic Heart · ${galaxy.massLabel}`,
      category: isDwarf && !hasOvermassiveBh ? 'star-cluster' : 'smbh',
      categoryLabel:
        galaxy.hasRelativisticJet
          ? 'Active Supermassive Black Hole'
          : isDwarf && !hasOvermassiveBh
            ? 'Nuclear Star Cluster'
            : 'Supermassive Black Hole',
      localX: 0,
      localY: 0,
      localZ: 0,
      visualRadius: galaxy.hasRelativisticJet ? 6.6 : 5.5,
      colorHex: galaxy.hasRelativisticJet ? '#f59e0b' : galaxy.coreColorHex,
      accentHex: '#fef3c7',
      distanceFromCoreKly: 0,
      massOrScaleLabel: hasOvermassiveBh ? '3.3 × 10⁶ M☉ SMBH' : galaxy.massLabel,
      ageOrStateLabel: galaxy.hasRelativisticJet
        ? 'Active Accretion & Jet Engine'
        : galaxy.morphology,
      composition: galaxy.planetaryData.detectedSpecies.slice(0, 4),
      observatorySource: galaxy.planetaryData.spectroscopySource,
      summary: galaxy.notes,
      canGoInside: true,
      interiorLayers:
        isDwarf && !hasOvermassiveBh
          ? buildClusterLayers('Ancient nuclear population')
          : buildSmbhLayers(
              hasOvermassiveBh ? '3.3 × 10⁶ M☉' : galaxy.massLabel,
              Boolean(galaxy.hasRelativisticJet)
            ),
    });

    // 2. Primary Star-Forming Nebula / Molecular Cloud (or Ancient Globular Core if gas-depleted)
    const isGasDepleted = galaxy.planetaryData.atmosphereStatus === 'gas-depleted';
    const a1 = rng() * Math.PI * 2;
    const r1 = 22 + rng() * 18;
    items.push({
      id: `${galaxy.id}-nursery`,
      galaxyId: galaxy.id,
      name: isGasDepleted
        ? `${galaxy.name} Ancient Star Cluster`
        : `${galaxy.name} Giant H II Starburst Cloud`,
      catalogTag: isGasDepleted ? 'Ancient Metal-Poor Cluster' : 'Active Molecular Cloud & Proplyds',
      category: isGasDepleted ? 'star-cluster' : 'nebula',
      categoryLabel: isGasDepleted ? 'Globular Star Cluster' : 'Star-Forming Nebula',
      localX: Math.cos(a1) * r1,
      localY: (rng() - 0.5) * (galaxy.morphologyCategory === 'elliptical' ? 18 : 3.5),
      localZ: Math.sin(a1) * r1,
      visualRadius: 5.0,
      colorHex: isGasDepleted ? '#fde68a' : '#f472b6',
      accentHex: '#38bdf8',
      distanceFromCoreKly: Number(((r1 / GALAXY_INTERIOR_SCENE_RADIUS) * radiusScale).toFixed(1)),
      massOrScaleLabel: isGasDepleted
        ? '~10⁵–10⁶ M☉ ancient cluster'
        : '~10⁵–10⁶ M☉ ionized molecular cloud',
      ageOrStateLabel: isGasDepleted ? '>11 Gyr Halo Population' : '1–5 Myr Active Starburst',
      composition: galaxy.planetaryData.detectedSpecies,
      observatorySource: galaxy.planetaryData.spectroscopySource,
      summary: galaxy.planetaryData.summary,
      canGoInside: true,
      interiorLayers: isGasDepleted
        ? buildClusterLayers('>11 Gyr metal-poor stars')
        : buildNebulaLayers(galaxy.planetaryData.detectedSpecies),
    });

    // 3. Rocky Planetesimal & Asteroid Debris Nursery (clickable rocky debris zone!)
    const a2 = a1 + 1.85 + rng() * 0.6;
    const r2 = 30 + rng() * 20;
    items.push({
      id: `${galaxy.id}-asteroid-zone`,
      galaxyId: galaxy.id,
      name: `${galaxy.name} Planetesimal & Asteroid Zone`,
      catalogTag: `Debris & Asteroid Belts · ${galaxy.planetaryData.metallicityLabel}`,
      category: 'asteroid-belt',
      categoryLabel: 'Asteroid & Planetesimal Zone',
      localX: Math.cos(a2) * r2,
      localY: (rng() - 0.5) * (galaxy.morphologyCategory === 'elliptical' ? 16 : 2.6),
      localZ: Math.sin(a2) * r2,
      visualRadius: 4.6,
      colorHex: '#94a3b8',
      accentHex: '#38bdf8',
      distanceFromCoreKly: Number(((r2 / GALAXY_INTERIOR_SCENE_RADIUS) * radiusScale).toFixed(1)),
      massOrScaleLabel: `Metallicity ${galaxy.planetaryData.metallicityLabel}`,
      ageOrStateLabel: 'Rocky & Icy Small-Body Belts',
      composition: [
        'Silicate S-type planetesimals',
        'Carbonaceous C-type asteroids',
        'Icy Kuiper-analog comets',
        'Warm silicate dust',
      ],
      observatorySource: galaxy.planetaryData.spectroscopySource,
      summary: `Disk and halo stars in ${galaxy.name} with metallicity ${galaxy.planetaryData.metallicityLabel} assemble silicate, metallic, and icy asteroid belts during protoplanetary disk clearing.`,
      canGoInside: true,
      interiorLayers: buildPlanetesimalBeltLayers(galaxy.planetaryData.metallicityLabel),
    });

    // 4. Stellar Remnant / X-Ray Binary / Supernova Dust Factory
    const a3 = a2 + 1.9 + rng() * 0.5;
    const r3 = 26 + rng() * 24;
    items.push({
      id: `${galaxy.id}-remnant`,
      galaxyId: galaxy.id,
      name: galaxy.hasRelativisticJet
        ? `${galaxy.name} Relativistic Jet Shock Knot`
        : `${galaxy.name} Supernova & X-Ray Binary`,
      catalogTag: galaxy.hasRelativisticJet ? 'Collimated Plasma Shock' : 'Compact Remnant & Dust Factory',
      category: 'remnant',
      categoryLabel: galaxy.hasRelativisticJet ? 'Relativistic Jet Knot' : 'Stellar Remnant',
      localX: Math.cos(a3) * r3,
      localY: galaxy.hasRelativisticJet ? 20 + rng() * 12 : (rng() - 0.5) * 6,
      localZ: Math.sin(a3) * r3,
      visualRadius: 4.1,
      colorHex: '#34d399',
      accentHex: '#22d3ee',
      distanceFromCoreKly: Number(((r3 / GALAXY_INTERIOR_SCENE_RADIUS) * radiusScale).toFixed(1)),
      massOrScaleLabel: galaxy.hasRelativisticJet
        ? 'Collimated Synchrotron Outflow'
        : '10–30 M☉ Compact BH / Neutron Star',
      ageOrStateLabel: galaxy.hasRelativisticJet ? 'Relativistic AGN Feedback' : 'Heavy-Element Enricher',
      composition: ['Shock-heated O/Si/Fe ejecta', 'Synchrotron plasma', 'Fresh silicate dust'],
      observatorySource: galaxy.planetaryData.spectroscopySource,
      summary: galaxy.hasRelativisticJet
        ? `High-energy plasma beam launched from ${galaxy.name}’s core black hole, heating surrounding intragalactic gas and regulating star formation.`
        : `Core-collapse supernova remnants and X-ray binaries enrich ${galaxy.name}’s interstellar medium with iron, silicon, and oxygen for future worlds.`,
      canGoInside: true,
      interiorLayers: buildRemnantLayers(
        galaxy.hasRelativisticJet
          ? 'Magnetically collimated relativistic jet shock knot'
          : 'Accreting stellar-mass black hole / neutron star remnant'
      ),
    });

    // 5. Outer Halo Globular Cluster / Tidal Stream Node
    const a4 = a3 + 1.65 + rng() * 0.5;
    const r4 = 46 + rng() * 18;
    items.push({
      id: `${galaxy.id}-halo-cluster`,
      galaxyId: galaxy.id,
      name: `${galaxy.name} Outer Halo Cluster`,
      catalogTag: 'Halo Globular & Tidal Stream',
      category: 'star-cluster',
      categoryLabel: 'Halo Star Cluster',
      localX: Math.cos(a4) * r4,
      localY: (rng() > 0.5 ? 1 : -1) * (10 + rng() * 14),
      localZ: Math.sin(a4) * r4,
      visualRadius: 4.0,
      colorHex: '#a78bfa',
      accentHex: '#fde68a',
      distanceFromCoreKly: Number(((r4 / GALAXY_INTERIOR_SCENE_RADIUS) * radiusScale).toFixed(1)),
      massOrScaleLabel: '~2–8 × 10⁵ M☉ halo cluster',
      ageOrStateLabel: '11–13 Gyr Accreted Relic',
      composition: ['Ancient metal-poor giants', 'Blue horizontal-branch stars', 'Dark-matter halo tracer'],
      observatorySource: galaxy.planetaryData.spectroscopySource,
      summary: `Orbiting high in ${galaxy.name}’s outer dark-matter halo, this dense cluster preserves stellar fossils from the galaxy’s earliest merger assembly.`,
      canGoInside: true,
      interiorLayers: buildClusterLayers('11–13 Gyr outer halo relic'),
    });
  }

  // Ensure every curated galaxy also has at least 5–6 diverse objects including an asteroid/planetesimal belt
  if (!items.some((i) => i.category === 'asteroid-belt')) {
    const a = rng() * Math.PI * 2;
    const r = 34;
    items.push({
      id: `${galaxy.id}-asteroid-zone`,
      galaxyId: galaxy.id,
      name: `${galaxy.name} Planetesimal & Asteroid Belt`,
      catalogTag: `Rocky & Icy Debris · ${galaxy.planetaryData.metallicityLabel}`,
      category: 'asteroid-belt',
      categoryLabel: 'Asteroid & Planetesimal Zone',
      localX: Math.cos(a) * r,
      localY: 1.2,
      localZ: Math.sin(a) * r,
      visualRadius: 4.4,
      colorHex: '#94a3b8',
      accentHex: '#38bdf8',
      distanceFromCoreKly: Number(((r / GALAXY_INTERIOR_SCENE_RADIUS) * radiusScale).toFixed(1)),
      massOrScaleLabel: `Metallicity ${galaxy.planetaryData.metallicityLabel}`,
      ageOrStateLabel: 'Collisional Planetesimal Belt',
      composition: ['Silicate asteroids', 'Carbonaceous chondrites', 'Icy outer comets'],
      observatorySource: galaxy.planetaryData.spectroscopySource,
      summary: `Metal-bearing star systems inside ${galaxy.name} form rocky and icy asteroid belts around young and mature stars.`,
      canGoInside: true,
      interiorLayers: buildPlanetesimalBeltLayers(galaxy.planetaryData.metallicityLabel),
    });
  }

  return items;
}
