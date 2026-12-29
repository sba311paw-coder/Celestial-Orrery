import { COSMIC_WEB_NODES, NEIGHBOR_GALAXIES_CATALOG } from './galacticCatalog';

export interface ImageAndDataCreditEntry {
  id: string;
  title: string;
  category: 'Real Photo / Mosaic' | 'Scientific Data' | 'Simulation / Model';
  credit: string;
  license: string;
  description: string;
  url?: string;
}

/**
 * Complete attribution ledger for every real image, scientific dataset,
 * and clearly-labelled simulation/model used in Celestial Orrery.
 */
export const IMAGE_AND_DATA_CREDITS: ImageAndDataCreditEntry[] = [
  {
    id: 'eso-milky-way-panorama',
    title: 'Milky Way 360° All-Sky Panorama (eso0932a)',
    category: 'Real Photo / Mosaic',
    credit: 'ESO/S. Brunier',
    license: 'CC BY 4.0',
    description:
      'Equirectangular optical panorama of the full night sky aligned to Galactic coordinates for the real-photo sky backdrop and open-space VR dome.',
    url: 'https://www.eso.org/public/images/eso0932a/',
  },
  {
    id: 'eht-m87-star',
    title: 'M87* Black Hole Radio Image (eso1907a)',
    category: 'Real Photo / Mosaic',
    credit: 'Event Horizon Telescope Collaboration',
    license: 'CC BY 4.0',
    description:
      'Self-hosted 1.3 mm VLBI horizon-scale radio image of the (6.5 ± 0.7) × 10⁹ M☉ black hole in Messier 87 at 16.8 Mpc (42 ± 3 µas in 2017; 43.9 ± 0.6 µas steady across 2017, 2018 & 2021, A&A Dec 2025).',
    url: 'https://www.eso.org/public/images/eso1907a/',
  },
  {
    id: 'eht-sgr-a-star',
    title: 'Sagittarius A* Black Hole Radio Image (eso2208-eht-mwa)',
    category: 'Real Photo / Mosaic',
    credit: 'Event Horizon Telescope Collaboration',
    license: 'CC BY 4.0',
    description:
      'Self-hosted 1.3 mm VLBI horizon-scale radio image of the 4.30 × 10⁶ M☉ Milky Way central black hole (51.8 ± 2.3 µas emission ring, EHT 2022).',
    url: 'https://www.eso.org/public/images/eso2208-eht-mwa/',
  },
  {
    id: 'nasa-svs-13326',
    title: 'Black Hole Accretion Disk Visualization Guide (SVS 13326)',
    category: 'Simulation / Model',
    credit: "NASA's Goddard Space Flight Center/Jeremy Schnittman",
    license: 'NASA Public Domain',
    description:
      'Annotated general-relativity diagram explaining the photon ring, shadow, and Doppler-beamed accretion disk.',
    url: 'https://svs.gsfc.nasa.gov/13326',
  },
  {
    id: 'nasa-3d-resources',
    title: 'Planetary & Lunar Surface Maps, Asteroid Shapes, and 3D Spacecraft (NASA-3D-Resources)',
    category: 'Real Photo / Mosaic',
    credit: 'NASA (Earth, Moon, Mars, Venus Magellan radar, Jupiter, Saturn, Neptune, Bennu, Kleopatra, Toutatis & spacecraft 3D assets)',
    license: 'NASA Public Domain',
    description:
      'Self-hosted copies of 29 public-domain NASA global mosaics, spacecraft GLBs, and asteroid STL shape models served from /nasa/ with /api/nasa-3d/* fallback. Earth map: NASA Visible Earth, Blue Marble Next Generation. Exoplanets remain clearly labelled procedural models.',
    url: 'https://github.com/nasa/NASA-3D-Resources',
  },
  {
    id: 'solar-system-scope-textures',
    title: 'Solar System Scope Planet, Sun, Ring, Cloud & Night-Lights Textures',
    category: 'Real Photo / Mosaic',
    credit: 'Textures: Solar System Scope, CC BY 4.0',
    license: 'CC BY 4.0',
    description:
      'Uses 7 Solar System Scope 2K textures (Sun photosphere, Mercury, Uranus, Saturn radial ring alpha, Venus cloud-top atmosphere, Earth night-side city lights, and Earth cloud cover) served locally from /textures/ssc/ with procedural fallback if unavailable.',
    url: 'https://www.solarsystemscope.com/textures',
  },
  {
    id: 'solar-system-scope-2k-planets',
    title: 'Solar System Scope On-Demand 2K Planet Maps (Jupiter, Saturn, Neptune, Mars)',
    category: 'Real Photo / Mosaic',
    credit: 'Textures: Solar System Scope, CC BY 4.0',
    license: 'CC BY 4.0',
    description:
      'Optional on-demand 2K Solar System Scope textures (2k_jupiter.jpg, 2k_saturn.jpg, 2k_neptune.jpg, 2k_mars.jpg) loaded from /textures/ssc/ only when each planet is focused or approached closely, falling back seamlessly to self-hosted NASA mosaics if not present.',
    url: 'https://www.solarsystemscope.com/textures',
  },
  {
    id: 'nasa-roman-space-telescope-facts',
    title: 'Nancy Grace Roman Space Telescope Mission Facts & First Images',
    category: 'Scientific Data',
    credit: 'NASA / Goddard Space Flight Center / Space Telescope Science Institute',
    license: 'NASA Public Domain',
    description:
      'Published mission milestones for the Nancy Grace Roman Space Telescope: launched 30 August 2026 on Falcon Heavy to Sun–Earth L2 (~1.5 million km), 2.4 m mirror (~100× Hubble field of view), 300-megapixel Wide Field Instrument and Coronagraph Instrument, first images revealed 7 December 2026 (including the 1.3-billion-pixel Carina Nebula Cosmic Cliffs and Milky Way center), science mission starting January 2027.',
    url: 'https://www.nasa.gov/image-article/nasas-roman-space-telescope-first-images-revealed/',
  },
  {
    id: 'nasa-roman-space-telescope-model',
    title: 'Nancy Grace Roman Space Telescope 3D Representation',
    category: 'Simulation / Model',
    credit: 'Celestial Orrery Procedural 3D Model',
    license: 'Application Simulation',
    description:
      'Simplified in-code 3D model of the Nancy Grace Roman Space Telescope at Sun–Earth L2 (cylindrical telescope barrel, tilted aperture cover, spacecraft bus, and flat solar panel & sunshade), clearly labelled "Simplified model" in the inspector.',
  },
  {
    id: 'nasa-image-library',
    title: 'Real Galaxy Photographs (NASA Image and Video Library)',
    category: 'Real Photo / Mosaic',
    credit: 'NASA / ESA / Hubble / JWST / Chandra / Spitzer (credited per image)',
    license: 'NASA Public Domain / Individual Asset Credits',
    description:
      'Live search results for neighboring galaxies in the Galaxy Explorer with per-photo photographer/center attribution and source links.',
    url: 'https://images.nasa.gov/',
  },
  {
    id: 'planetary-interiors',
    title: 'Planetary & Lunar Interior Models (Journey Inside)',
    category: 'Scientific Data',
    credit: 'PREM (Dziewonski & Anderson 1981), NASA InSight SEIS, Apollo PSE & GRAIL, NASA Juno, Cassini Ring Seismology, NASA Fact Sheets',
    license: 'Published Scientific Literature / NASA Public Domain',
    description:
      'Measured seismic/gravity constraints and published interior models for all Solar System planets and the Moon. Always displayed with the notice that interior views are scientific models, not photographs.',
    url: 'https://nssdc.gsfc.nasa.gov/planetary/factsheet/',
  },
  {
    id: 'hyg-star-database',
    title: 'HYG Database v4.4',
    category: 'Scientific Data',
    credit: 'David Nash (astronexus)',
    license: 'CC BY-SA 4.0',
    description:
      'Real J2000 positions, apparent magnitudes, B−V colour indices, distances, spectral types, and star designations for ~119,613 stars, compiled locally into compact offline binary files and shared under CC BY-SA 4.0.',
    url: 'https://codeberg.org/astronexus/hyg',
  },
  {
    id: 'nasa-jpl-horizons',
    title: 'NASA/JPL-Caltech Solar System Dynamics, Horizons System',
    category: 'Scientific Data',
    credit: 'NASA/JPL-Caltech Solar System Dynamics, Horizons System',
    license: 'NASA Public Domain (U.S. Government Work)',
    description:
      'Precomputed Ecliptic J2000 state-vector tables (2026–2028) for Mercury through Neptune, Pluto, 1 Ceres, 4 Vesta, Earth’s Moon, Voyager 1 & 2, Parker Solar Probe, Juno, and JWST, evaluated locally with cubic Hermite interpolation.',
    url: 'https://ssd.jpl.nasa.gov/horizons/',
  },
  {
    id: 'nasa-jpl-cneos-cad',
    title: 'NASA/JPL-Caltech Center for Near Earth Object Studies (CNEOS): Close Approach Data',
    category: 'Scientific Data',
    credit: 'NASA/JPL-Caltech Center for Near Earth Object Studies (CNEOS): Close Approach Data and Sentry',
    license: 'NASA Public Domain (U.S. Government Work)',
    description:
      'Daily precomputed Earth close-approach table (asteroids and comets passing within 0.05 au) compiled offline from the NASA/JPL SBDB Close-Approach Data API.',
    url: 'https://cneos.jpl.nasa.gov/ca/',
  },
  {
    id: 'nasa-jpl-cneos-sentry',
    title: 'NASA/JPL-Caltech Center for Near Earth Object Studies (CNEOS): Sentry',
    category: 'Scientific Data',
    credit: 'NASA/JPL-Caltech Center for Near Earth Object Studies (CNEOS): Close Approach Data and Sentry',
    license: 'NASA Public Domain (U.S. Government Work)',
    description:
      'Automated asteroid monitoring summary (Palermo and Torino scales) cross-referenced with Earth close approaches to highlight objects where further observations help refine orbits.',
    url: 'https://cneos.jpl.nasa.gov/sentry/',
  },
  {
    id: 'catalogs-and-ephemerides',
    title: 'Orbital, Stellar, Extragalactic & Black Hole Catalogs',
    category: 'Scientific Data',
    credit: 'NASA/JPL Horizons & SBDB, NASA Exoplanet Archive, ESA Gaia DR3, ESA Gaia DR4, CDS SIMBAD, Cosmicflows-4, BeSSeL',
    license: 'Public Scientific Archives',
    description:
      `Heliocentric orbital elements, Voyager 1 & 2 trajectories, 51 nearby stars, ${NEIGHBOR_GALAXIES_CATALOG.length} extragalactic coordinates, and ${COSMIC_WEB_NODES.length} Cosmic Web / JWST landmarks.`,
    url: 'https://exoplanetarchive.ipac.caltech.edu/',
  },
  {
    id: 'esa-gaia-dr4',
    title: 'ESA Gaia Data Release 4',
    category: 'Scientific Data',
    credit: 'ESA, Gaia DPAC',
    license: 'CC BY-NC 3.0 IGO',
    description:
      'Black hole astrometry from Gaia DR4 (2 December 2026), including Gaia BH21.',
    url: 'https://www.cosmos.esa.int/web/gaia/data-release-4',
  },
  {
    id: 'roman-first-images',
    title: 'Nancy Grace Roman Space Telescope First Images (7 December 2026)',
    category: 'Real Photo / Mosaic',
    credit: 'NASA, STScI, Caltech/IPAC',
    license: 'Not copyrighted (NASA/STScI), credit required',
    description:
      'Loaded from NASA’s image server only when you ask to see them. Use here does not imply NASA endorsement.',
    url: 'https://science.nasa.gov/mission/roman-space-telescope/first-images/',
  },
  {
    id: 'gr-and-procedural-simulations',
    title: 'Interactive General Relativity & Procedural Visuals',
    category: 'Simulation / Model',
    credit: 'Celestial Orrery WebGL Shaders',
    license: 'Application Simulation',
    description:
      'The interactive black hole close-up ray-bending view, planetary cutaway cross-sections, Mercury/Uranus/exoplanet procedural textures, and simple starfield fallback are clearly labelled as scientific simulations or artist models, never photographs.',
  },
];
