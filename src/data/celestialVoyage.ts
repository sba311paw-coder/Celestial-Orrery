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
  | 'extragalactic';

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
  scaleRange: string;
}> = [
  { id: 'solar-system', label: 'Solar System', scaleRange: '0 – 172 AU' },
  { id: 'exoplanets', label: 'Nearby Stars', scaleRange: '40 – 42 ly' },
  { id: 'milky-way', label: 'Milky Way', scaleRange: '1.2 – 27 kly' },
  { id: 'extragalactic', label: 'Local Group & Beyond', scaleRange: '0.16 – 53.5 Mly' },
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
      { label: 'Known Moons', value: '95+' },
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
    title: 'Gaia BH21 — Nearest Known Black Hole',
    subtitle: 'Dormant Stellar-Mass Black Hole · ESA Gaia DR4',
    distanceFromEarthLabel: '1,250 light-years',
    brief:
      'Revealed in ESA’s Gaia DR4 astrometric catalog, Gaia BH21 is a dark 8.9-solar-mass stellar black hole detected solely by the subtle orbital wobble of its quiet solar-type companion star.',
    factHighlight:
      'Because it is not accreting gas, Gaia BH21 emits no X-rays—proving millions of silent black holes populate the Milky Way disk.',
    metrics: [
      { label: 'Distance', value: '1,250 ly' },
      { label: 'Mass', value: '8.9 M☉' },
      { label: 'Event Horizon', value: '26.3 km' },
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
    id: 'stop-lmc',
    order: 12,
    chapter: 'extragalactic',
    chapterLabel: 'Local Group & Beyond',
    title: 'Large Magellanic Cloud (LMC)',
    subtitle: 'Milky Way Satellite Galaxy',
    distanceFromEarthLabel: '163,000 light-years',
    brief:
      'Leaving the Milky Way disk, our largest satellite galaxy is a disrupted barred spiral containing ~30 billion stars and the Tarantula Nebula, the most active starburst nursery in the Local Group.',
    factHighlight:
      'In 1987 the LMC hosted Supernova 1987A, the closest observed supernova since the invention of the telescope.',
    metrics: [
      { label: 'Distance', value: '0.163 Mly' },
      { label: 'Diameter', value: '32.2 kly' },
      { label: 'Stars', value: '~30B' },
    ],
    dwellSeconds: 9,
    target: { kind: 'galaxy', scaleMode: 'local-group', galaxyId: 'gal-lmc' },
    glossaryTermIds: ['local-group', 'galaxy-morphology'],
  },
  {
    id: 'stop-andromeda',
    order: 13,
    chapter: 'extragalactic',
    chapterLabel: 'Local Group & Beyond',
    title: 'Andromeda Galaxy (M31)',
    subtitle: 'Giant Spiral Neighbor · Local Group',
    distanceFromEarthLabel: '2.54 million light-years',
    brief:
      'Spanning 152,000 light-years and roughly one trillion stars, Andromeda is the largest galaxy in the Local Group and is approaching the Milky Way at 110 km/s toward a merger in ~4.5 billion years.',
    factHighlight:
      'Microlensing event PA-99-N2 in Andromeda offered one of the earliest extragalactic exoplanet candidate signatures ever recorded.',
    metrics: [
      { label: 'Distance', value: '2.54 Mly' },
      { label: 'Radial Vel', value: '-110 km/s' },
      { label: 'Stars', value: '~1 Trillion' },
    ],
    dwellSeconds: 9,
    target: { kind: 'galaxy', scaleMode: 'local-group', galaxyId: 'gal-andromeda' },
    glossaryTermIds: ['local-group', 'redshift-blueshift'],
  },
  {
    id: 'stop-m87',
    order: 14,
    chapter: 'extragalactic',
    chapterLabel: 'Local Group & Beyond',
    title: 'Messier 87 & The Virgo Cluster',
    subtitle: 'Supergiant Elliptical · Relativistic Jet',
    distanceFromEarthLabel: '53.5 million light-years',
    brief:
      'Our voyage culminates in the Virgo Cluster at supergiant elliptical galaxy M87, powered by a 6.5-billion-solar-mass black hole launching a collimated relativistic plasma jet 5,000 light-years long.',
    factHighlight:
      'In 2019 the Event Horizon Telescope released the first direct shadow image of a black hole by resolving M87*’s glowing photon ring.',
    metrics: [
      { label: 'Distance', value: '53.5 Mly' },
      { label: 'SMBH Mass', value: '6.5B M☉' },
      { label: 'Horizon Radius', value: '128 AU' },
    ],
    dwellSeconds: 10,
    target: { kind: 'galaxy', scaleMode: 'local-group', galaxyId: 'gal-m87' },
    glossaryTermIds: ['accretion-jet', 'supermassive-black-hole'],
  },
];
