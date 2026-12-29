/**
 * Guided "A Celestial Voyage" multi-scale itinerary departing from Earth,
 * traversing the Solar System, Voyager 1 at the heliopause, nearby exoplanet
 * systems, Milky Way landmarks and black holes, and neighboring galaxies.
 */

import { CosmicScaleMode } from './galacticCatalog';
import { VoyagerId } from './voyagerMissions';

export type VoyageChapterId =
  | 'solar-system'
  | 'exoplanets'
  | 'milky-way'
  | 'local-group'
  | 'deep-galaxies';

export type VoyageTargetSpec =
  | {
      kind: 'body';
      systemId: string;
      bodyId: string;
    }
  | {
      kind: 'voyager';
      voyagerId: VoyagerId;
    }
  | {
      kind: 'mw-landmark';
      scaleMode: CosmicScaleMode;
      landmarkId: string;
    }
  | {
      kind: 'mw-black-hole';
      scaleMode: CosmicScaleMode;
      blackHoleId: string;
    }
  | {
      kind: 'galaxy';
      scaleMode: CosmicScaleMode;
      galaxyId: string;
    }
  | {
      kind: 'galaxy-overview';
      scaleMode: CosmicScaleMode;
    };

export interface VoyageStopMetric {
  label: string;
  value: string;
}

export interface CelestialVoyageStop {
  id: string;
  order: number;
  chapter: VoyageChapterId;
  chapterLabel: string;
  title: string;
  subtitle: string;
  distanceFromEarthLabel: string;
  brief: string;
  factHighlight: string;
  metrics: [VoyageStopMetric, VoyageStopMetric, VoyageStopMetric];
  dwellSeconds: number;
  target: VoyageTargetSpec;
  glossaryTermIds: string[];
}

export const VOYAGE_CHAPTERS: Array<{
  id: VoyageChapterId;
  label: string;
  shortLabel: string;
  scaleRange: string;
}> = [
  { id: 'solar-system', label: 'Solar System', shortLabel: 'Solar', scaleRange: '0 – 172 AU' },
  { id: 'exoplanets', label: 'Nearby Stars', shortLabel: 'Stars', scaleRange: '40 – 42 ly' },
  { id: 'milky-way', label: 'Milky Way', shortLabel: 'Milky Way', scaleRange: '1.2 – 27 kly' },
  { id: 'local-group', label: 'Local Group', shortLabel: 'Local Grp', scaleRange: '0.06 – 2.7 Mly' },
  { id: 'deep-galaxies', label: 'Nearby Groups & Virgo', shortLabel: 'Deep Sky', scaleRange: '11 – 55 Mly' },
];

export const CELESTIAL_VOYAGE_STOPS: CelestialVoyageStop[] = [
  {
    id: 'stop-earth',
    order: 1,
    chapter: 'solar-system',
    chapterLabel: 'Solar System',
    title: 'Planet Earth',
    subtitle: 'Departure Point · Sol System',
    distanceFromEarthLabel: '0 AU (Home)',
    brief:
      'Our journey begins at Earth—an ocean-bearing terrestrial world orbiting a G2V main-sequence star at 1.00 AU, shielded by a dipolar magnetosphere and a nitrogen-oxygen atmosphere.',
    factHighlight:
      'Light takes 8 minutes 19 seconds to travel from the Sun to Earth; every cosmic distance on this voyage is anchored to this orbit.',
    metrics: [
      { label: 'Solar Distance', value: '1.00 AU' },
      { label: 'Orbital Period', value: '365.26 d' },
      { label: 'Mean Temp', value: '288 K' },
    ],
    dwellSeconds: 9,
    target: { kind: 'body', systemId: 'solar', bodyId: 'earth' },
    glossaryTermIds: ['astronomical-unit', 'habitable-zone'],
  },
  {
    id: 'stop-mars',
    order: 2,
    chapter: 'solar-system',
    chapterLabel: 'Solar System',
    title: 'Mars',
    subtitle: 'Inner Rocky Frontier · Sol System',
    distanceFromEarthLabel: '1.52 AU from Sol',
    brief:
      'Stepping outward past Earth, Mars is a cold desert world sculpted by ancient rivers, the 22 km shield volcano Olympus Mons, and the 4,000 km Valles Marineris canyon system.',
    factHighlight:
      'NASA Perseverance and Curiosity rovers continue analyzing lacustrine sediments in Jezero and Gale craters for ancient habitability.',
    metrics: [
      { label: 'Solar Distance', value: '1.52 AU' },
      { label: 'Orbital Period', value: '1.88 yr' },
      { label: 'Surface Gravity', value: '0.38 g' },
    ],
    dwellSeconds: 8,
    target: { kind: 'body', systemId: 'solar', bodyId: 'mars' },
    glossaryTermIds: ['orbital-eccentricity', 'ecliptic-plane'],
  },
  {
    id: 'stop-jupiter',
    order: 3,
    chapter: 'solar-system',
    chapterLabel: 'Solar System',
    title: 'Jupiter',
    subtitle: 'Gas Giant & Gravitational Shepherd',
    distanceFromEarthLabel: '5.20 AU from Sol',
    brief:
      'Crossing the Main Asteroid Belt brings us to Jupiter, whose 318 Earth masses dominate Solar System dynamics and lock its icy moons Io, Europa, and Ganymede into a 1:2:4 Laplace resonance.',
    factHighlight:
      'Tidal heating driven by Jupiter’s gravity maintains a global salty subsurface ocean beneath Europa’s fractured ice crust.',
    metrics: [
      { label: 'Mass', value: '317.8 M⊕' },
      { label: 'Orbital Period', value: '11.86 yr' },
      { label: 'Known Moons', value: '101' },
    ],
    dwellSeconds: 8,
    target: { kind: 'body', systemId: 'solar', bodyId: 'jupiter' },
    glossaryTermIds: ['orbital-resonance', 'hill-sphere'],
  },
  {
    id: 'stop-saturn',
    order: 4,
    chapter: 'solar-system',
    chapterLabel: 'Solar System',
    title: 'Saturn',
    subtitle: 'Ringed Giant & Ocean Moons',
    distanceFromEarthLabel: '9.58 AU from Sol',
    brief:
      'Nearly twice as far out as Jupiter, Saturn is encircled by water-ice rings spanning 282,000 km across yet often less than 20 meters thick, flanked by haze-shrouded Titan and geyser-active Enceladus.',
    factHighlight:
      'Cassini measured complex organic molecules and molecular hydrogen erupting directly from Enceladus’s south-polar plumes.',
    metrics: [
      { label: 'Solar Distance', value: '9.58 AU' },
      { label: 'Orbital Period', value: '29.45 yr' },
      { label: 'Ring Span', value: '282,000 km' },
    ],
    dwellSeconds: 8,
    target: { kind: 'body', systemId: 'solar', bodyId: 'saturn' },
    glossaryTermIds: ['tidal-locking', 'albedo'],
  },
  {
    id: 'stop-voyager1',
    order: 5,
    chapter: 'solar-system',
    chapterLabel: 'Solar System',
    title: 'Voyager 1 at the Heliopause',
    subtitle: 'Humanity’s Interstellar Emissary',
    distanceFromEarthLabel: '~172 AU (~24 light-hrs)',
    brief:
      'Launched in 1977 via a rare outer-planet gravity-assist Grand Tour, NASA’s Voyager 1 crossed the heliopause in August 2012 and now samples interstellar plasma beyond the Sun’s magnetic bubble.',
    factHighlight:
      'A one-way radio command from Earth’s Deep Space Network takes nearly a full day to reach Voyager 1 at the speed of light.',
    metrics: [
      { label: 'Heliocentric Dist', value: '~172 AU' },
      { label: 'Speed', value: '16.9 km/s' },
      { label: 'One-Way Light', value: '~23.9 hr' },
    ],
    dwellSeconds: 9,
    target: { kind: 'voyager', voyagerId: 'voyager-1' },
    glossaryTermIds: ['heliopause', 'voyager-mission'],
  },
  {
    id: 'stop-trappist1',
    order: 6,
    chapter: 'exoplanets',
    chapterLabel: 'Nearby Stars',
    title: 'TRAPPIST-1 System',
    subtitle: 'Seven Resonant Terrestrial Worlds · Aquarius',
    distanceFromEarthLabel: '40.66 light-years',
    brief:
      'Jumping across interstellar space, we arrive at an ultra-cool M8V red dwarf orbited by seven Earth-sized rocky planets packed inside a compact resonant architecture smaller than Mercury’s orbit.',
    factHighlight:
      'TRAPPIST-1e sits squarely in the habitable zone and is a primary JWST transmission-spectroscopy target for detecting secondary atmospheres.',
    metrics: [
      { label: 'Distance', value: '40.66 ly' },
      { label: 'Host Star', value: 'M8V Dwarf' },
      { label: 'Planets', value: '7 Rocky' },
    ],
    dwellSeconds: 10,
    target: { kind: 'body', systemId: 'trappist1', bodyId: 'trappist-e' },
    glossaryTermIds: ['exoplanet', 'transit-photometry'],
  },
  {
    id: 'stop-cancri55',
    order: 7,
    chapter: 'exoplanets',
    chapterLabel: 'Nearby Stars',
    title: '55 Cancri (Copernicus)',
    subtitle: 'Lava Super-Earth & Multi-Planet System · Cancer',
    distanceFromEarthLabel: '41.06 light-years',
    brief:
      'Our next interstellar stop visits a five-planet system anchored by a Sun-like G8V star, highlighted by ultra-short-period super-Earth 55 Cancri e orbiting in just 17.7 hours.',
    factHighlight:
      'JWST thermal emission spectra revealed strong evidence of a volatile CO/CO₂-rich atmosphere sustained by outgassing from a global magma ocean.',
    metrics: [
      { label: 'Distance', value: '41.06 ly' },
      { label: '55 Cnc e Period', value: '0.74 d' },
      { label: 'Surface Temp', value: '~2,400 K' },
    ],
    dwellSeconds: 10,
    target: { kind: 'body', systemId: 'cancri55', bodyId: 'cancri-e' },
    glossaryTermIds: ['super-earth', 'transmission-spectroscopy'],
  },
  {
    id: 'stop-mw-orion',
    order: 8,
    chapter: 'milky-way',
    chapterLabel: 'Milky Way',
    title: 'Solar Neighborhood in the Orion Spur',
    subtitle: 'Milky Way Barred Spiral Disk',
    distanceFromEarthLabel: '27.0 kly from Core',
    brief:
      'Zooming out to galactic scale, the Sun and all nearby exoplanet systems reside on the inner edge of the Orion-Cygnus Spur, orbiting the Milky Way center at ~230 km/s every 230 million years.',
    factHighlight:
      'Over 6,470 confirmed exoplanets discovered so far lie within this local patch of our 105,700-light-year-wide galaxy.',
    metrics: [
      { label: 'Galactic Radius', value: '26.996 kly' },
      { label: 'Galactic Year', value: '230 Myr' },
      { label: 'Disk Diameter', value: '105.7 kly' },
    ],
    dwellSeconds: 9,
    target: { kind: 'mw-landmark', scaleMode: 'milky-way', landmarkId: 'mw-solar-system' },
    glossaryTermIds: ['milky-way', 'spectral-classification'],
  },
  {
    id: 'stop-gaia-bh21',
    order: 9,
    chapter: 'milky-way',
    chapterLabel: 'Milky Way',
    title: 'Gaia BH21 — Closest Confirmed Black Hole',
    subtitle: 'Dormant Stellar-Mass Black Hole · ESA Gaia DR4',
    distanceFromEarthLabel: '650 light-years',
    brief:
      'Revealed in ESA’s Gaia DR4 astrometric catalog, Gaia BH21 is a dark ~10-solar-mass stellar black hole with a ~0.37 solar-mass white dwarf companion—the first confirmed black hole + white dwarf pair.',
    factHighlight:
      'Because it is not accreting gas, Gaia BH21 emits no X-rays—proving millions of silent black holes populate the Milky Way disk.',
    metrics: [
      { label: 'Distance', value: '650 ly' },
      { label: 'Mass', value: '~10 M☉' },
      { label: 'Event Horizon', value: '29.5 km' },
    ],
    dwellSeconds: 9,
    target: { kind: 'mw-black-hole', scaleMode: 'milky-way', blackHoleId: 'bh-gaia-bh21' },
    glossaryTermIds: ['dormant-black-hole', 'schwarzschild-radius'],
  },
  {
    id: 'stop-carina',
    order: 10,
    chapter: 'milky-way',
    chapterLabel: 'Milky Way',
    title: 'Carina Nebula (NGC 3372)',
    subtitle: 'Massive H II Star-Forming Complex · Sagittarius-Carina Arm',
    distanceFromEarthLabel: '8,500 light-years',
    brief:
      'Sweeping inward along the Sagittarius-Carina spiral arm, the Carina Nebula spans 300 light-years of ionized hydrogen pillars and protoplanetary disks sculpted by intense ultraviolet winds.',
    factHighlight:
      'JWST infrared observations peered straight through Carina’s Cosmic Cliffs dust walls to uncover dozens of newborn protostellar jets.',
    metrics: [
      { label: 'Distance', value: '8.5 kly' },
      { label: 'Region Span', value: '~300 ly' },
      { label: 'Spiral Arm', value: 'Carina' },
    ],
    dwellSeconds: 8,
    target: { kind: 'mw-landmark', scaleMode: 'milky-way', landmarkId: 'mw-carina' },
    glossaryTermIds: ['globular-cluster-nebula', 'interstellar-medium'],
  },
  {
    id: 'stop-sgr-a',
    order: 11,
    chapter: 'milky-way',
    chapterLabel: 'Milky Way',
    title: 'Sagittarius A* — The Galactic Core',
    subtitle: 'Supermassive Black Hole · Milky Way Center',
    distanceFromEarthLabel: '26,996 light-years',
    brief:
      'At the heart of the Milky Way lies Sagittarius A*, a 4.30-million-solar-mass supermassive black hole directly imaged by the Event Horizon Telescope and surrounded by fast-orbiting S-stars.',
    factHighlight:
      'Star S2 whips past Sgr A* every 16 years at 7,650 km/s (~2.5% the speed of light), confirming Einstein’s general relativistic redshift.',
    metrics: [
      { label: 'Distance', value: '26.996 kly' },
      { label: 'Mass', value: '4.30M M☉' },
      { label: 'Event Horizon', value: '0.085 AU' },
    ],
    dwellSeconds: 9,
    target: { kind: 'mw-black-hole', scaleMode: 'milky-way', blackHoleId: 'bh-sgr-a' },
    glossaryTermIds: ['supermassive-black-hole', 'schwarzschild-radius'],
  },
  {
    id: 'stop-sgr-dsph',
    order: 12,
    chapter: 'local-group',
    chapterLabel: 'Local Group',
    title: 'Sagittarius Dwarf Spheroidal',
    subtitle: 'Nearest Merging Satellite Galaxy',
    distanceFromEarthLabel: '65,000 light-years',
    brief:
      'Stepping beyond the Milky Way disk, the Sagittarius Dwarf is actively colliding with our galaxy on a polar orbit, leaving a vast tidal stream of stripped stars looping completely around the Milky Way.',
    factHighlight:
      'Gaia astrometry suggests an earlier plunge of the Sagittarius Dwarf ~4.7 billion years ago may have helped trigger the wave of star formation that birthed our Sun.',
    metrics: [
      { label: 'Distance', value: '65 kly' },
      { label: 'Type', value: 'dSph Satellite' },
      { label: 'Status', value: 'Active Merger' },
    ],
    dwellSeconds: 8,
    target: { kind: 'galaxy', scaleMode: 'local-group', galaxyId: 'gal-sgr-dsph' },
    glossaryTermIds: ['local-group', 'galaxy-morphology'],
  },
  {
    id: 'stop-lmc',
    order: 13,
    chapter: 'local-group',
    chapterLabel: 'Local Group',
    title: 'Large Magellanic Cloud (LMC)',
    subtitle: 'Milky Way Satellite Galaxy · Starburst Nursery',
    distanceFromEarthLabel: '163,000 light-years',
    brief:
      'Our largest satellite galaxy is a disrupted barred spiral containing ~30 billion stars and the Tarantula Nebula (30 Doradus), the most energetic star-forming complex in the entire Local Group.',
    factHighlight:
      'In 1987 the LMC hosted Supernova 1987A, the closest observed supernova since the invention of the telescope.',
    metrics: [
      { label: 'Distance', value: '0.163 Mly' },
      { label: 'Diameter', value: '32.2 kly' },
      { label: 'Stars', value: '~30B' },
    ],
    dwellSeconds: 8,
    target: { kind: 'galaxy', scaleMode: 'local-group', galaxyId: 'gal-lmc' },
    glossaryTermIds: ['local-group', 'interstellar-medium'],
  },
  {
    id: 'stop-smc',
    order: 14,
    chapter: 'local-group',
    chapterLabel: 'Local Group',
    title: 'Small Magellanic Cloud (SMC)',
    subtitle: 'Low-Metallicity Dwarf & Planet-Forming Lab',
    distanceFromEarthLabel: '204,000 light-years',
    brief:
      'Connected to the LMC by the Magellanic Bridge of hydrogen gas, the Small Magellanic Cloud has only ~20% of the Milky Way’s heavy-element abundance, resembling galaxies in the early universe.',
    factHighlight:
      'JWST observations of SMC cluster NGC 346 discovered planet-forming dust disks surviving far longer in metal-poor environments than models predicted.',
    metrics: [
      { label: 'Distance', value: '0.204 Mly' },
      { label: 'Metallicity', value: '~20% Solar' },
      { label: 'Planet Data', value: 'JWST Disks' },
    ],
    dwellSeconds: 8,
    target: { kind: 'galaxy', scaleMode: 'local-group', galaxyId: 'gal-smc' },
    glossaryTermIds: ['exoplanet', 'interstellar-medium'],
  },
  {
    id: 'stop-andromeda',
    order: 15,
    chapter: 'local-group',
    chapterLabel: 'Local Group',
    title: 'Andromeda Galaxy (M31)',
    subtitle: 'Giant Spiral Neighbor · Local Group',
    distanceFromEarthLabel: '2.54 million light-years',
    brief:
      'Spanning 152,000 light-years and roughly one trillion stars, Andromeda is the largest galaxy in the Local Group and is approaching the Milky Way toward a gravitational merger in ~4.5 billion years.',
    factHighlight:
      'Microlensing event PA-99-N2 in Andromeda offered one of the earliest extragalactic exoplanet candidate signatures ever recorded.',
    metrics: [
      { label: 'Distance', value: '2.54 Mly' },
      { label: 'Radial Vel', value: '-301 km/s' },
      { label: 'Stars', value: '~1 Trillion' },
    ],
    dwellSeconds: 9,
    target: { kind: 'galaxy', scaleMode: 'local-group', galaxyId: 'gal-andromeda' },
    glossaryTermIds: ['local-group', 'redshift-blueshift'],
  },
  {
    id: 'stop-triangulum',
    order: 16,
    chapter: 'local-group',
    chapterLabel: 'Local Group',
    title: 'Triangulum Galaxy (M33)',
    subtitle: 'Third-Largest Local Group Spiral',
    distanceFromEarthLabel: '2.73 million light-years',
    brief:
      'A classic face-on SA(s)cd spiral gravitationally bound to Andromeda, Triangulum lacks a central supermassive black hole yet hosts NGC 604—a giant star-forming nebula 40× larger than Orion.',
    factHighlight:
      'M33 is the most distant permanent cosmic object routinely visible to the unaided human eye under pristine dark skies.',
    metrics: [
      { label: 'Distance', value: '2.73 Mly' },
      { label: 'Diameter', value: '61.1 kly' },
      { label: 'Stars', value: '~40 Billion' },
    ],
    dwellSeconds: 8,
    target: { kind: 'galaxy', scaleMode: 'local-group', galaxyId: 'gal-triangulum' },
    glossaryTermIds: ['galaxy-morphology', 'local-group'],
  },
  {
    id: 'stop-sculptor',
    order: 17,
    chapter: 'deep-galaxies',
    chapterLabel: 'Nearby Groups & Virgo',
    title: 'Sculptor Galaxy (NGC 253)',
    subtitle: 'Nearest Major Starburst Spiral · Sculptor Group',
    distanceFromEarthLabel: '11.4 million light-years',
    brief:
      'Leaving the Local Group behind, we reach the Sculptor Group’s brightest member—a dusty, edge-on intermediate spiral experiencing a ferocious nuclear starburst fueled by dense molecular gas.',
    factHighlight:
      'ALMA millimeter spectroscopy detected over 50 complex molecular species—including methanol and water—streaming outward in NGC 253’s galactic wind.',
    metrics: [
      { label: 'Distance', value: '11.4 Mly' },
      { label: 'Diameter', value: '90 kly' },
      { label: 'Activity', value: 'Starburst' },
    ],
    dwellSeconds: 8,
    target: { kind: 'galaxy', scaleMode: 'local-group', galaxyId: 'gal-ngc253' },
    glossaryTermIds: ['interstellar-medium', 'galaxy-morphology'],
  },
  {
    id: 'stop-m81',
    order: 18,
    chapter: 'deep-galaxies',
    chapterLabel: 'Nearby Groups & Virgo',
    title: 'Bode’s Galaxy (M81)',
    subtitle: 'Grand-Design Spiral · M81 Group Anchor',
    distanceFromEarthLabel: '11.8 million light-years',
    brief:
      'Dominating the M81 Group in Ursa Major, Bode’s Galaxy showcases textbook sweeping logarithmic spiral arms wound tightly around a luminous golden bulge powered by a 70-million-solar-mass black hole.',
    factHighlight:
      'A close gravitational encounter with neighbor M82 roughly 300 million years ago amplified M81’s crisp two-arm grand-design density waves.',
    metrics: [
      { label: 'Distance', value: '11.8 Mly' },
      { label: 'Diameter', value: '96 kly' },
      { label: 'SMBH Mass', value: '70M M☉' },
    ],
    dwellSeconds: 8,
    target: { kind: 'galaxy', scaleMode: 'local-group', galaxyId: 'gal-m81' },
    glossaryTermIds: ['galaxy-morphology', 'supermassive-black-hole'],
  },
  {
    id: 'stop-m82',
    order: 19,
    chapter: 'deep-galaxies',
    chapterLabel: 'Nearby Groups & Virgo',
    title: 'Cigar Galaxy (M82)',
    subtitle: 'Prototype Bipolar Starburst · M81 Group',
    distanceFromEarthLabel: '11.9 million light-years',
    brief:
      'Torn by tidal forces from nearby M81, the edge-on Cigar Galaxy forms new stars ten times faster than the entire Milky Way, blasting twin rose-magenta superwinds thousands of light-years into intergalactic space.',
    factHighlight:
      'JWST NIRCam imagery resolved fine tendrils of polycyclic aromatic hydrocarbon (PAH) smoke riding M82’s supersonic bipolar outflows.',
    metrics: [
      { label: 'Distance', value: '11.9 Mly' },
      { label: 'Star Formation', value: '10× Milky Way' },
      { label: 'Outflow', value: 'Bipolar Wind' },
    ],
    dwellSeconds: 8,
    target: { kind: 'galaxy', scaleMode: 'local-group', galaxyId: 'gal-m82' },
    glossaryTermIds: ['interstellar-medium', 'accretion-jet'],
  },
  {
    id: 'stop-cena',
    order: 20,
    chapter: 'deep-galaxies',
    chapterLabel: 'Nearby Groups & Virgo',
    title: 'Centaurus A (NGC 5128)',
    subtitle: 'Closest Active Radio Galaxy · Relativistic Jets',
    distanceFromEarthLabel: '12.4 million light-years',
    brief:
      'Born from a colossal merger between an elliptical and a spiral galaxy, Centaurus A is bisected by a dramatic warped dust lane and houses a 55-million-solar-mass black hole firing twin relativistic jets.',
    factHighlight:
      'The Event Horizon Telescope zoomed 16× closer into Centaurus A’s jet launch region than ever before, confirming edge-brightened plasma collimation.',
    metrics: [
      { label: 'Distance', value: '12.4 Mly' },
      { label: 'SMBH Mass', value: '55M M☉' },
      { label: 'Jet Span', value: '>13,000 ly' },
    ],
    dwellSeconds: 9,
    target: { kind: 'galaxy', scaleMode: 'local-group', galaxyId: 'gal-cena' },
    glossaryTermIds: ['accretion-jet', 'supermassive-black-hole'],
  },
  {
    id: 'stop-m101',
    order: 21,
    chapter: 'deep-galaxies',
    chapterLabel: 'Nearby Groups & Virgo',
    title: 'Pinwheel Galaxy (M101)',
    subtitle: 'Giant Face-On Spiral · M101 Group',
    distanceFromEarthLabel: '21.0 million light-years',
    brief:
      'Nearly twice the diameter of the Milky Way, the Pinwheel Galaxy contains ~1 trillion stars and over 3,000 giant H II star-forming nebulae arrayed across asymmetrical arms stretched by satellite tides.',
    factHighlight:
      'In May 2023 M101 hosted Supernova SN 2023ixf—the brightest and closest core-collapse supernova seen in more than a decade.',
    metrics: [
      { label: 'Distance', value: '21.0 Mly' },
      { label: 'Diameter', value: '170 kly' },
      { label: 'Stars', value: '~1 Trillion' },
    ],
    dwellSeconds: 8,
    target: { kind: 'galaxy', scaleMode: 'local-group', galaxyId: 'gal-m101' },
    glossaryTermIds: ['galaxy-morphology', 'light-year'],
  },
  {
    id: 'stop-m51',
    order: 22,
    chapter: 'deep-galaxies',
    chapterLabel: 'Nearby Groups & Virgo',
    title: 'Whirlpool Galaxy (M51)',
    subtitle: 'Interacting Grand-Design Spiral · Extragalactic Planet Candidate',
    distanceFromEarthLabel: '28.0 million light-years',
    brief:
      'Locked in an iconic tidal dance with companion galaxy NGC 5195, the Whirlpool Galaxy’s luminous spiral arms trace massive dust lanes and intense chains of newborn star clusters.',
    factHighlight:
      'NASA’s Chandra X-ray Observatory detected a dramatic three-hour X-ray dip labeled M51-ULS-1b—the strongest candidate for a Saturn-sized planet outside the Milky Way.',
    metrics: [
      { label: 'Distance', value: '28.0 Mly' },
      { label: 'Candidate', value: 'M51-ULS-1b' },
      { label: 'Diameter', value: '76.9 kly' },
    ],
    dwellSeconds: 9,
    target: { kind: 'galaxy', scaleMode: 'local-group', galaxyId: 'gal-m51' },
    glossaryTermIds: ['exoplanet', 'transit-photometry'],
  },
  {
    id: 'stop-m104',
    order: 23,
    chapter: 'deep-galaxies',
    chapterLabel: 'Nearby Groups & Virgo',
    title: 'Sombrero Galaxy (M104)',
    subtitle: 'Edge-On Dust Ring & Billion-Solar-Mass Core',
    distanceFromEarthLabel: '31.1 million light-years',
    brief:
      'Viewed almost edge-on near the Virgo Southern Extension, the Sombrero Galaxy pairs an exceptionally bright, globular-cluster-rich spheroidal halo with a razor-sharp symmetric ring of cold dust.',
    factHighlight:
      'JWST MIRI mid-infrared imaging resolved clumpy star-forming knots hidden inside M104’s outer dust ring orbiting a 1-billion-solar-mass black hole.',
    metrics: [
      { label: 'Distance', value: '31.1 Mly' },
      { label: 'SMBH Mass', value: '~1.0B M☉' },
      { label: 'Globulars', value: '~2,000' },
    ],
    dwellSeconds: 8,
    target: { kind: 'galaxy', scaleMode: 'local-group', galaxyId: 'gal-m104' },
    glossaryTermIds: ['supermassive-black-hole', 'globular-cluster-nebula'],
  },
  {
    id: 'stop-m87',
    order: 24,
    chapter: 'deep-galaxies',
    chapterLabel: 'Nearby Groups & Virgo',
    title: 'Messier 87 & The Virgo Cluster',
    subtitle: 'Supergiant Elliptical · Relativistic Jet',
    distanceFromEarthLabel: '53.5 million light-years',
    brief:
      'Reaching the gravitational heart of the Virgo Supercluster, supergiant elliptical galaxy M87 hosts ~12,000 globular clusters and a 6.5-billion-solar-mass black hole launching a 5,000-light-year relativistic jet.',
    factHighlight:
      'In 2019 the Event Horizon Telescope released humanity’s first direct shadow image of a black hole by resolving M87*’s glowing photon ring.',
    metrics: [
      { label: 'Distance', value: '53.5 Mly' },
      { label: 'SMBH Mass', value: '6.5B M☉' },
      { label: 'Horizon Radius', value: '128 AU' },
    ],
    dwellSeconds: 9,
    target: { kind: 'galaxy', scaleMode: 'local-group', galaxyId: 'gal-m87' },
    glossaryTermIds: ['accretion-jet', 'supermassive-black-hole'],
  },
  {
    id: 'stop-cosmic-panorama',
    order: 25,
    chapter: 'deep-galaxies',
    chapterLabel: 'Nearby Groups & Virgo',
    title: 'Cosmic Neighborhood Panorama (24 Galaxies)',
    subtitle: 'Local Group, Nearby Groups & Virgo Filament · 55 Mly Scale',
    distanceFromEarthLabel: '0 – 55 million light-years',
    brief:
      'Pulling back to our widest extragalactic panorama reveals all 24 mapped galaxies simultaneously—from the Milky Way’s Magellanic satellites and Andromeda’s Local Group out across M81, Centaurus A, M51, and Virgo.',
    factHighlight:
      'Every position is anchored to Cosmicflows-4 and Gaia astrometric coordinates; click Explore Freely Here to zoom, toggle rotation, and inspect any galaxy’s planetary and spectroscopic data.',
    metrics: [
      { label: 'Mapped Galaxies', value: '24 Systems' },
      { label: 'Span', value: '55 Mly' },
      { label: 'Regions', value: '4 Cosmic Groups' },
    ],
    dwellSeconds: 10,
    target: { kind: 'galaxy-overview', scaleMode: 'local-group' },
    glossaryTermIds: ['local-group', 'redshift-blueshift'],
  },
];

export type VoyageShareScope = 'stop' | 'full';

export interface VoyageSharePayload {
  title: string;
  text: string;
  url: string;
}

export interface ParsedVoyageShareParams {
  active: boolean;
  stopIndex: number;
  stopId: string | null;
}

/**
 * Builds a clean shareable deep-link URL for A Celestial Voyage.
 * Pass a valid stopId to link directly to that stop, or null/undefined to start from Earth.
 */
export function buildVoyageShareUrl(baseHref: string, stopId?: string | null): string {
  const validStop = stopId
    ? CELESTIAL_VOYAGE_STOPS.find((s) => s.id === stopId) ?? null
    : null;

  try {
    const parsed = new URL(baseHref, 'https://celestial-orrery.local');
    parsed.searchParams.set('voyage', '1');
    if (validStop) {
      parsed.searchParams.set('stop', validStop.id);
    } else {
      parsed.searchParams.delete('stop');
    }
    return parsed.toString();
  } catch {
    const query = validStop
      ? `?voyage=1&stop=${encodeURIComponent(validStop.id)}`
      : '?voyage=1';
    return `${baseHref.split('?')[0]}${query}`;
  }
}

/**
 * Parses URL search parameters (`?voyage=1&stop=stop-andromeda` or `?voyage=1&stop=14`)
 * to determine whether a shared Celestial Voyage link should auto-launch and at which stop.
 */
export function parseVoyageShareParams(search: string): ParsedVoyageShareParams {
  const params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);
  const rawVoyage = (params.get('voyage') ?? '').trim().toLowerCase();
  const rawStop = (params.get('stop') ?? '').trim();

  let matchedIndex = -1;
  if (rawStop) {
    matchedIndex = CELESTIAL_VOYAGE_STOPS.findIndex(
      (s) => s.id.toLowerCase() === rawStop.toLowerCase()
    );
    if (matchedIndex < 0 && /^\d+$/.test(rawStop)) {
      const orderNum = Number.parseInt(rawStop, 10);
      if (orderNum >= 1 && orderNum <= CELESTIAL_VOYAGE_STOPS.length) {
        matchedIndex = orderNum - 1;
      }
    }
  }

  const voyageExplicit = rawVoyage === '1' || rawVoyage === 'true' || rawVoyage === 'yes';
  const active = voyageExplicit || matchedIndex >= 0;
  const stopIndex = matchedIndex >= 0 ? matchedIndex : 0;

  return {
    active,
    stopIndex,
    stopId: active ? CELESTIAL_VOYAGE_STOPS[stopIndex].id : null,
  };
}

/**
 * Builds a concise, informative share title and summary for clipboard or Web Share API.
 */
export function buildVoyageShareSummary(
  stop: CelestialVoyageStop,
  totalStops: number,
  shareUrl: string,
  scope: VoyageShareScope = 'stop'
): VoyageSharePayload {
  if (scope === 'full') {
    return {
      title: 'A Celestial Voyage — Earth to the Virgo Cluster',
      text: `Join A Celestial Voyage across ${totalStops} stops from Earth through our Solar System, Voyager 1, Milky Way black holes, and 24 neighboring galaxies:`,
      url: shareUrl,
    };
  }
  return {
    title: `A Celestial Voyage — ${stop.title}`,
    text: `A Celestial Voyage · Stop ${stop.order} of ${totalStops}: ${stop.title} (${stop.distanceFromEarthLabel}) — ${stop.subtitle}.`,
    url: shareUrl,
  };
}

