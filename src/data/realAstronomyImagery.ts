/**
 * Curated public-domain real astronomical photographs from NASA, ESA, STScI,
 * JWST, Hubble, SDO, Spitzer, Chandra, and Planck (via images-assets.nasa.gov),
 * plus an optional live lookup helper against the keyless NASA Images API
 * (https://images-api.nasa.gov/search) for any unmapped star or galaxy.
 */

export type AstronomyImageryCategory =
  | 'star'
  | 'nebula'
  | 'galaxy'
  | 'deep-field'
  | 'cosmology';

export interface RealAstronomyImage {
  id: string;
  nasaId: string;
  title: string;
  telescope: string;
  wavelength: string;
  credit: string;
  caption: string;
  imageUrl: string;
  nasaArchiveUrl: string;
  category: AstronomyImageryCategory;
  /** Optional hint on what a human eye sees vs. telescope exposure */
  visualNote?: string;
}

const nasaArchive = (nasaId: string): string =>
  `https://images.nasa.gov/details/${encodeURIComponent(nasaId)}`;

export const CURATED_ASTRONOMY_IMAGES: Record<string, RealAstronomyImage> = {
  // ── Stars & Planetary Systems ──────────────────────────────────────────────
  sol: {
    id: 'sol',
    nasaId: 'PIA26681',
    title: 'The Sun — Active Corona & Magnetic Loops',
    telescope: 'NASA Solar Dynamics Observatory (SDO / AIA)',
    wavelength: 'Extreme Ultraviolet (171–304 Å)',
    credit: 'NASA / GSFC / SDO',
    caption:
      'Real space-telescope observation of our host G2V star capturing incandescent coronal magnetic loops arching tens of thousands of kilometers above the photosphere.',
    imageUrl: 'https://images-assets.nasa.gov/image/PIA26681/PIA26681~medium.jpg',
    nasaArchiveUrl: nasaArchive('PIA26681'),
    category: 'star',
    visualNote:
      'To human eyes through a safe solar filter, the Sun appears as a smooth white-yellow disk; SDO extreme-UV reveals the roiling plasma loops of its million-kelvin corona.',
  },
  'alpha-centauri': {
    id: 'alpha-centauri',
    nasaId: 'GSFC_20171208_Archive_e000214',
    title: 'Alpha Centauri A & B Binary Pair',
    telescope: 'NASA / ESA Hubble Space Telescope (WFPC2)',
    wavelength: 'Optical',
    credit: 'ESA / Hubble & NASA',
    caption:
      'Hubble optical portrait of the closest Sun-like binary pair to Earth (4.37 light-years away), outshining the rich Milky Way background starfield behind them.',
    imageUrl:
      'https://images-assets.nasa.gov/image/GSFC_20171208_Archive_e000214/GSFC_20171208_Archive_e000214~small.jpg',
    nasaArchiveUrl: nasaArchive('GSFC_20171208_Archive_e000214'),
    category: 'star',
    visualNote:
      'Unaided eyes see Alpha Centauri A & B merged as a single brilliant yellow-white star; Hubble splits them sharply with diffraction spikes from its secondary mirror struts.',
  },
  sirius: {
    id: 'sirius',
    nasaId: 'GSFC_20171208_Archive_e001783',
    title: 'Sirius A & White Dwarf Companion Sirius B',
    telescope: 'NASA / ESA Hubble Space Telescope',
    wavelength: 'Optical',
    credit: 'NASA / ESA / H. Bond (STScI) / M. Barstow',
    caption:
      'Earth’s brightest night-sky star, Sirius A (8.6 light-years away), photographed beside its tiny, ultra-dense Earth-sized white dwarf companion Sirius B.',
    imageUrl:
      'https://images-assets.nasa.gov/image/GSFC_20171208_Archive_e001783/GSFC_20171208_Archive_e001783~small.jpg',
    nasaArchiveUrl: nasaArchive('GSFC_20171208_Archive_e001783'),
    category: 'star',
    visualNote:
      'Sirius A outshines Sirius B by roughly 10,000 times in visible light, drowning out the white dwarf in amateur telescopes without high-contrast space optics.',
  },
  betelgeuse: {
    id: 'betelgeuse',
    nasaId: 'PIA16680',
    title: 'Betelgeuse & Its Interstellar Bow Shock Arcs',
    telescope: 'ESA / NASA Herschel Space Observatory',
    wavelength: 'Far-Infrared (70–160 µm)',
    credit: 'ESA / Herschel / PACS / L. Decin et al.',
    caption:
      'Far-infrared view of the red supergiant Betelgeuse shedding massive dusty shells as it plows through the interstellar medium at ~30 km/s.',
    imageUrl: 'https://images-assets.nasa.gov/image/PIA16680/PIA16680~thumb.jpg',
    nasaArchiveUrl: nasaArchive('PIA16680'),
    category: 'star',
  },
  trappist1: {
    id: 'trappist1',
    nasaId: 'PIA24371',
    title: 'TRAPPIST-1 Seven-Planet Ultracool Dwarf System',
    telescope: 'NASA / Spitzer / Hubble / JWST Science Archive',
    wavelength: 'Observational Transit & System Data',
    credit: 'NASA / JPL-Caltech',
    caption:
      'Compact 40.7-light-year red dwarf host star orbited by seven temperate, Earth-sized rocky worlds—several residing in the liquid-water habitable zone.',
    imageUrl: 'https://images-assets.nasa.gov/image/PIA24371/PIA24371~medium.jpg',
    nasaArchiveUrl: nasaArchive('PIA24371'),
    category: 'star',
  },
  pleiades: {
    id: 'pleiades',
    nasaId: 'PIA09263',
    title: 'The Pleiades (M45 — Seven Sisters Open Cluster)',
    telescope: 'NASA Spitzer Space Telescope',
    wavelength: 'Infrared (3.6–24 µm)',
    credit: 'NASA / JPL-Caltech / J. Stauffer (SSC/Caltech)',
    caption:
      'Hot, young blue-white B-type stars drifting through wisps of interstellar reflection dust roughly 444 light-years from Earth.',
    imageUrl: 'https://images-assets.nasa.gov/image/PIA09263/PIA09263~medium.jpg',
    nasaArchiveUrl: nasaArchive('PIA09263'),
    category: 'star',
  },

  // ── Milky Way Nebulae, Clusters & Galactic Core ────────────────────────────
  carina: {
    id: 'carina',
    nasaId: 'carina_nebula',
    title: 'Carina Nebula — “Cosmic Cliffs” (NGC 3324)',
    telescope: 'NASA / ESA / CSA James Webb Space Telescope (NIRCam)',
    wavelength: 'Near-Infrared (0.9–4.7 µm)',
    credit: 'NASA, ESA, CSA, and STScI',
    caption:
      'JWST near-infrared panorama revealing towering seven-light-year dust ridges carved by intense ultraviolet winds from newborn massive stars in the Carina–Sagittarius Arm.',
    imageUrl: 'https://images-assets.nasa.gov/image/carina_nebula/carina_nebula~medium.jpg',
    nasaArchiveUrl: nasaArchive('carina_nebula'),
    category: 'nebula',
    visualNote:
      'Near-infrared penetrates opaque molecular dust clouds that appear pitch-black in visible light, revealing hundreds of hidden protostars.',
  },
  orion: {
    id: 'orion',
    nasaId: 'PIA04227',
    title: 'Great Orion Nebula (M42)',
    telescope: 'NASA / ESA Hubble Space Telescope',
    wavelength: 'Optical & Near-Infrared',
    credit: 'NASA / STScI / C. R. O’Dell',
    caption:
      'The closest massive star-forming nursery to Earth (~1,344 light-years), illuminated by the fiercely hot young Trapezium star cluster at its core.',
    imageUrl: 'https://images-assets.nasa.gov/image/PIA04227/PIA04227~small.jpg',
    nasaArchiveUrl: nasaArchive('PIA04227'),
    category: 'nebula',
  },
  'omega-centauri': {
    id: 'omega-centauri',
    nasaId: 'PIA13125',
    title: 'Omega Centauri (NGC 5139) Globular Cluster',
    telescope: 'NASA / ESA Hubble Space Telescope (WFC3)',
    wavelength: 'Ultraviolet & Optical',
    credit: 'NASA, ESA, and the Hubble SM4 ERO Team',
    caption:
      'A dense swarm of ~10 million ancient stars packed into ~150 light-years—widely thought to be the stripped core of a dwarf galaxy absorbed by the Milky Way.',
    imageUrl: 'https://images-assets.nasa.gov/image/PIA13125/PIA13125~medium.jpg',
    nasaArchiveUrl: nasaArchive('PIA13125'),
    category: 'nebula',
  },
  tarantula: {
    id: 'tarantula',
    nasaId: 'PIA14415',
    title: 'Tarantula Nebula (30 Doradus, LMC)',
    telescope: 'NASA / ESA Hubble & Spitzer',
    wavelength: 'Optical & Infrared',
    credit: 'NASA / ESA / STScI',
    caption:
      'The most vigorous starburst region in the entire Local Group, located inside the Large Magellanic Cloud ~160,000 light-years away.',
    imageUrl: 'https://images-assets.nasa.gov/image/PIA14415/PIA14415~medium.jpg',
    nasaArchiveUrl: nasaArchive('PIA14415'),
    category: 'nebula',
  },
  'milky-way-core': {
    id: 'milky-way-core',
    nasaId: 'PIA17009',
    title: 'Center of the Milky Way & Sagittarius A* Region',
    telescope: 'NASA Hubble, Spitzer & Chandra Great Observatories',
    wavelength: 'Composite X-Ray, Optical & Infrared',
    credit: 'NASA / ESA / CXC / SSC / STScI',
    caption:
      'Multi-wavelength view piercing 26,670 light-years of galactic dust toward the crowded nuclear star cluster surrounding the 4.3-million-solar-mass black hole Sagittarius A*.',
    imageUrl: 'https://images-assets.nasa.gov/image/PIA17009/PIA17009~medium.jpg',
    nasaArchiveUrl: nasaArchive('PIA17009'),
    category: 'galaxy',
  },
  'sagittarius-starfield': {
    id: 'sagittarius-starfield',
    nasaId: 'GSFC_20171208_Archive_e000137',
    title: 'Hubble Deep Slice of the Galactic Bulge in Sagittarius',
    telescope: 'NASA / ESA Hubble Space Telescope',
    wavelength: 'Optical & Near-Infrared',
    credit: 'NASA, ESA, and T. Brown (STScI)',
    caption:
      'Hundreds of thousands of older red, yellow, and blue-white bulge stars gleaming in the dense inner halo of our Milky Way.',
    imageUrl:
      'https://images-assets.nasa.gov/image/GSFC_20171208_Archive_e000137/GSFC_20171208_Archive_e000137~small.jpg',
    nasaArchiveUrl: nasaArchive('GSFC_20171208_Archive_e000137'),
    category: 'star',
  },

  // ── External Galaxies ──────────────────────────────────────────────────────
  andromeda: {
    id: 'andromeda',
    nasaId: 'GSFC_20171208_Archive_e000833',
    title: 'Andromeda Galaxy (M31) — High-Definition Hubble Panorama',
    telescope: 'NASA / ESA Hubble Space Telescope (PHAT Survey)',
    wavelength: 'Near-UV, Optical & Near-Infrared',
    credit: 'NASA, ESA, J. Dalcanton, B. F. Williams, L. C. Johnson (UW) & PHAT Team',
    caption:
      'Over 100 million individually resolved stars sweeping across 40,000+ light-years of our nearest major spiral neighbor, 2.54 million light-years away.',
    imageUrl:
      'https://images-assets.nasa.gov/image/GSFC_20171208_Archive_e000833/GSFC_20171208_Archive_e000833~small.jpg',
    nasaArchiveUrl: nasaArchive('GSFC_20171208_Archive_e000833'),
    category: 'galaxy',
    visualNote:
      'From a dark Earth sky, Andromeda looks like a faint silvery smudge; Hubble resolves individual giant stars and blue star-forming rings.',
  },
  triangulum: {
    id: 'triangulum',
    nasaId: 'PIA25165',
    title: 'Triangulum Galaxy (M33)',
    telescope: 'ESA / NASA Herschel, Planck & IRAS',
    wavelength: 'Infrared & Submillimeter Dust Continuum',
    credit: 'ESA / NASA / JPL-Caltech / Herschel',
    caption:
      'The third-largest spiral galaxy in the Local Group (~2.73 million light-years away), ablaze with cold star-forming dust lanes and giant H II regions.',
    imageUrl: 'https://images-assets.nasa.gov/image/PIA25165/PIA25165~medium.jpg',
    nasaArchiveUrl: nasaArchive('PIA25165'),
    category: 'galaxy',
  },
  whirlpool: {
    id: 'whirlpool',
    nasaId: 'GSFC_20171208_Archive_e001925',
    title: 'Whirlpool Galaxy (M51) & Companion NGC 5195',
    telescope: 'NASA / ESA Hubble & Spitzer Space Telescopes',
    wavelength: 'Optical & Mid-Infrared Composite',
    credit: 'NASA, ESA, S. Beckwith (STScI), and the Hubble Heritage Team',
    caption:
      'Textbook grand-design spiral galaxy ~31 million light-years away whose dramatic spiral arms are tidally amplified by its close encounter with NGC 5195.',
    imageUrl:
      'https://images-assets.nasa.gov/image/GSFC_20171208_Archive_e001925/GSFC_20171208_Archive_e001925~medium.jpg',
    nasaArchiveUrl: nasaArchive('GSFC_20171208_Archive_e001925'),
    category: 'galaxy',
  },
  sombrero: {
    id: 'sombrero',
    nasaId: 'PIA15426',
    title: 'Sombrero Galaxy (M104)',
    telescope: 'NASA Spitzer & Hubble Space Telescopes',
    wavelength: 'Optical & Infrared Composite',
    credit: 'NASA / JPL-Caltech / STScI',
    caption:
      'Edge-on unbarred spiral / elliptical hybrid (~31 million light-years away) encircled by a razor-sharp symmetric dust ring and a luminous halo of ~2,000 globular clusters.',
    imageUrl: 'https://images-assets.nasa.gov/image/PIA15426/PIA15426~medium.jpg',
    nasaArchiveUrl: nasaArchive('PIA15426'),
    category: 'galaxy',
  },
  m87: {
    id: 'm87',
    nasaId: 'PIA23122',
    title: 'Messier 87 — Virgo Cluster Giant & Relativistic Jet',
    telescope: 'NASA Spitzer Space Telescope',
    wavelength: 'Infrared (3.6–8.0 µm)',
    credit: 'NASA / JPL-Caltech / IPAC',
    caption:
      'Supergiant elliptical galaxy ~53.5 million light-years away housing the 6.5-billion-solar-mass black hole M87*, launching a 5,000-light-year relativistic plasma jet.',
    imageUrl: 'https://images-assets.nasa.gov/image/PIA23122/PIA23122~medium.jpg',
    nasaArchiveUrl: nasaArchive('PIA23122'),
    category: 'galaxy',
  },
  'centaurus-a': {
    id: 'centaurus-a',
    nasaId: 'PIA04624',
    title: 'Centaurus A (NGC 5128) Active Radio Galaxy',
    telescope: 'NASA / Spitzer & Optical Observatory',
    wavelength: 'Optical & Infrared',
    credit: 'NASA / JPL-Caltech',
    caption:
      'The nearest active radio galaxy to Earth (~12.4 million light-years away), scarred by a dramatic warped dark dust lane left over from a galactic merger.',
    imageUrl: 'https://images-assets.nasa.gov/image/PIA04624/PIA04624~medium.jpg',
    nasaArchiveUrl: nasaArchive('PIA04624'),
    category: 'galaxy',
  },
  pinwheel: {
    id: 'pinwheel',
    nasaId: 'PIA15630',
    title: 'Pinwheel Galaxy (M101)',
    telescope: 'NASA Chandra, Hubble, Spitzer & GALEX',
    wavelength: 'X-Ray, UV, Optical & Infrared Multi-Observatory',
    credit: 'NASA / CXC / ESA / STScI / JPL-Caltech',
    caption:
      'A colossal 170,000-light-year face-on spiral galaxy ~21 million light-years away containing roughly one trillion stars and glowing X-ray binary remnants.',
    imageUrl: 'https://images-assets.nasa.gov/image/PIA15630/PIA15630~medium.jpg',
    nasaArchiveUrl: nasaArchive('PIA15630'),
    category: 'galaxy',
  },
  lmc: {
    id: 'lmc',
    nasaId: 'iss071e418742',
    title: 'Large & Small Magellanic Clouds from Low Earth Orbit',
    telescope: 'NASA International Space Station (Expedition 71)',
    wavelength: 'True-Color Optical (Human-Eye Perspective)',
    credit: 'NASA / ISS Crew Earth Observations',
    caption:
      'Astronaut photograph from the ISS showing our two largest satellite dwarf galaxies floating cleanly above Earth’s glowing atmospheric airglow.',
    imageUrl:
      'https://images-assets.nasa.gov/image/iss071e418742/iss071e418742~medium.jpg',
    nasaArchiveUrl: nasaArchive('iss071e418742'),
    category: 'galaxy',
  },
  smc: {
    id: 'smc',
    nasaId: 'PIA25164',
    title: 'Small Magellanic Cloud (NGC 292)',
    telescope: 'ESA / NASA Herschel & Planck',
    wavelength: 'Far-Infrared & Submillimeter',
    credit: 'ESA / NASA / JPL-Caltech',
    caption:
      'Irregular dwarf satellite galaxy ~200,000 light-years away connected to the Large Magellanic Cloud by a tidal bridge of neutral hydrogen gas.',
    imageUrl: 'https://images-assets.nasa.gov/image/PIA25164/PIA25164~medium.jpg',
    nasaArchiveUrl: nasaArchive('PIA25164'),
    category: 'galaxy',
  },

  // ── Beyond the Galaxies: Deep Fields & Cosmic Horizon ──────────────────────
  'jwst-deep-field': {
    id: 'jwst-deep-field',
    nasaId: 'NHQ202207120017',
    title: 'JWST First Deep Field (SMACS 0723 Gravitational Lens)',
    telescope: 'NASA / ESA / CSA James Webb Space Telescope (NIRCam)',
    wavelength: 'Near-Infrared (0.9–4.4 µm)',
    credit: 'NASA, ESA, CSA, and STScI',
    caption:
      'Thousands of distant galaxies packed into a patch of sky the size of a grain of sand held at arm’s length—warped into orange gravitational arcs from Cosmic Dawn.',
    imageUrl:
      'https://images-assets.nasa.gov/image/NHQ202207120017/NHQ202207120017~medium.jpg',
    nasaArchiveUrl: nasaArchive('NHQ202207120017'),
    category: 'deep-field',
    visualNote:
      'To human eyes, this entire patch of sky is pitch black. JWST’s 6.5 m gold-coated mirror gathers redshifted infrared photons traveling for over 13 billion years.',
  },
  'hubble-xdf': {
    id: 'hubble-xdf',
    nasaId: 'GSFC_20171208_Archive_e001651',
    title: 'Hubble eXtreme Deep Field (XDF)',
    telescope: 'NASA / ESA Hubble Space Telescope (ACS & WFC3)',
    wavelength: 'Optical & Near-Infrared (2 Million Seconds Exposure)',
    credit: 'NASA, ESA, G. Illingworth, D. Magee, P. Oesch (UCSC), R. Bouwens (Leiden)',
    caption:
      '23 days of cumulative Hubble exposure staring into a tiny “empty” patch in Fornax—revealing ~5,500 galaxies stretching across billions of light-years of Cosmic Web.',
    imageUrl:
      'https://images-assets.nasa.gov/image/GSFC_20171208_Archive_e001651/GSFC_20171208_Archive_e001651~medium.jpg',
    nasaArchiveUrl: nasaArchive('GSFC_20171208_Archive_e001651'),
    category: 'deep-field',
    visualNote:
      'Even across intergalactic voids, staring deep enough along any line of sight eventually intersects thousands of faint background galaxies on the Cosmic Web.',
  },
  'planck-cmb': {
    id: 'planck-cmb',
    nasaId: 'PIA18916',
    title: 'Cosmic Microwave Background — All-Sky Relic Glow',
    telescope: 'ESA / NASA Planck Space Observatory',
    wavelength: 'Microwave (30–857 GHz, 2.725 K)',
    credit: 'ESA and the Planck Collaboration / NASA JPL',
    caption:
      'The oldest observable light in the universe, released 380,000 years after the Big Bang. Tiny 1-in-100,000 temperature ripples seeded every galaxy cluster and cosmic void.',
    imageUrl: 'https://images-assets.nasa.gov/image/PIA18916/PIA18916~small.jpg',
    nasaArchiveUrl: nasaArchive('PIA18916'),
    category: 'cosmology',
    visualNote:
      'Completely invisible to human eyes (shifted 1,100× into cold microwaves). When emitted, this primordial plasma glowed a uniform ~3,000 K warm orange-red in every direction.',
  },
};

/** Direct mapping from Orrery catalog IDs to curated verified NASA photography */
const ENTITY_ID_TO_IMAGE_KEY: Record<string, string> = {
  // Solar System & Star Catalog
  sol: 'sol',
  solar: 'sol',
  sun: 'sol',
  'cat-sol': 'sol',
  'cat-alpha-cen': 'alpha-centauri',
  'cat-proxima': 'alpha-centauri',
  'alpha-centauri': 'alpha-centauri',
  'proxima-centauri': 'alpha-centauri',
  'cat-sirius': 'sirius',
  sirius: 'sirius',
  betelgeuse: 'betelgeuse',
  'cat-betelgeuse': 'betelgeuse',
  trappist1: 'trappist1',
  'trappist-1': 'trappist1',
  'cat-trappist1': 'trappist1',
  pleiades: 'pleiades',
  'cat-pleiades': 'pleiades',

  // Milky Way Landmarks
  'mw-sgr-a': 'milky-way-core',
  'mw-galactic-center': 'milky-way-core',
  'mw-carina': 'carina',
  'mw-orion-nebula': 'orion',
  'mw-orion': 'orion',
  'mw-omega-cen': 'omega-centauri',
  'mw-tarantula': 'tarantula',
  'mw-sol-system': 'sol',

  // Galaxies
  'gal-milky-way': 'milky-way-core',
  'gal-andromeda': 'andromeda',
  'gal-triangulum': 'triangulum',
  'gal-m51': 'whirlpool',
  'gal-whirlpool': 'whirlpool',
  'gal-m104': 'sombrero',
  'gal-sombrero': 'sombrero',
  'gal-m87': 'm87',
  'gal-cena': 'centaurus-a',
  'gal-centaurus-a': 'centaurus-a',
  'gal-m101': 'pinwheel',
  'gal-pinwheel': 'pinwheel',
  'gal-lmc': 'lmc',
  'gal-smc': 'smc',

  // Cosmic Web & Beyond Galaxies
  'cw-local-group': 'andromeda',
  'cw-virgo': 'm87',
  'cw-local-void': 'hubble-xdf',
  'cw-great-attractor': 'hubble-xdf',
  'cw-shapley': 'hubble-xdf',
  'cw-bootes-void': 'hubble-xdf',
  'cw-mom-z14': 'jwst-deep-field',
  'cw-jades-z14': 'jwst-deep-field',
  'cw-abell-2744-lrd': 'jwst-deep-field',
  'beyond-cosmic-web': 'hubble-xdf',
  'beyond-voids': 'hubble-xdf',
  'beyond-jwst-dawn': 'jwst-deep-field',
  'beyond-dark-ages': 'jwst-deep-field',
  'beyond-cmb': 'planck-cmb',
  'beyond-horizon': 'planck-cmb',
};

/**
 * Resolves a verified public-domain NASA/ESA image for an entity ID,
 * with a clean domain-matched fallback if the specific entity isn't mapped yet.
 */
export function getCuratedAstronomyImage(
  entityId: string | null | undefined,
  fallbackCategory: AstronomyImageryCategory = 'star',
): { image: RealAstronomyImage; isExactMatch: boolean } {
  const normalized = (entityId ?? '').trim().toLowerCase();
  const mappedKey = ENTITY_ID_TO_IMAGE_KEY[normalized];
  if (mappedKey && CURATED_ASTRONOMY_IMAGES[mappedKey]) {
    return { image: CURATED_ASTRONOMY_IMAGES[mappedKey], isExactMatch: true };
  }
  if (CURATED_ASTRONOMY_IMAGES[normalized]) {
    return { image: CURATED_ASTRONOMY_IMAGES[normalized], isExactMatch: true };
  }

  // Fuzzy keyword match on entity ID
  if (normalized.includes('andromeda') || normalized.includes('m31')) {
    return { image: CURATED_ASTRONOMY_IMAGES.andromeda, isExactMatch: true };
  }
  if (normalized.includes('orion')) {
    return { image: CURATED_ASTRONOMY_IMAGES.orion, isExactMatch: true };
  }
  if (normalized.includes('carina')) {
    return { image: CURATED_ASTRONOMY_IMAGES.carina, isExactMatch: true };
  }
  if (normalized.includes('trappist')) {
    return { image: CURATED_ASTRONOMY_IMAGES.trappist1, isExactMatch: true };
  }
  if (normalized.includes('sirius')) {
    return { image: CURATED_ASTRONOMY_IMAGES.sirius, isExactMatch: true };
  }
  if (normalized.includes('centauri') || normalized.includes('proxima')) {
    return { image: CURATED_ASTRONOMY_IMAGES['alpha-centauri'], isExactMatch: true };
  }
  if (normalized.includes('cmb') || normalized.includes('planck')) {
    return { image: CURATED_ASTRONOMY_IMAGES['planck-cmb'], isExactMatch: true };
  }

  // Fallback by category
  const fallbackByCat: Record<AstronomyImageryCategory, string> = {
    star: 'sagittarius-starfield',
    nebula: 'carina',
    galaxy: 'hubble-xdf',
    'deep-field': 'jwst-deep-field',
    cosmology: 'planck-cmb',
  };
  return {
    image: CURATED_ASTRONOMY_IMAGES[fallbackByCat[fallbackCategory]],
    isExactMatch: false,
  };
}

// ── Live Keyless NASA Images API Lookup (cached in memory) ───────────────────

interface NasaApiItem {
  data?: Array<{
    nasa_id?: string;
    title?: string;
    description?: string;
    center?: string;
    secondary_creator?: string;
  }>;
  links?: Array<{
    href?: string;
    rel?: string;
    render?: string;
  }>;
}

const liveImageCache = new Map<string, RealAstronomyImage | null>();

/**
 * Queries NASA's public keyless Image & Video Library (images-api.nasa.gov)
 * for any star, nebula, or galaxy not in our instant curated map.
 * Gracefully returns null offline or on timeout so the curated fallback stays visible.
 */
export async function fetchLiveNasaAstronomyImage(
  query: string,
  category: AstronomyImageryCategory = 'galaxy',
  signal?: AbortSignal,
): Promise<RealAstronomyImage | null> {
  const cleanQuery = query.trim();
  if (!cleanQuery || typeof fetch === 'undefined') return null;

  const cacheKey = `${category}:${cleanQuery.toLowerCase()}`;
  if (liveImageCache.has(cacheKey)) {
    return liveImageCache.get(cacheKey) ?? null;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  const onExternalAbort = () => controller.abort();
  signal?.addEventListener('abort', onExternalAbort, { once: true });

  try {
    const searchTerm =
      category === 'galaxy'
        ? `${cleanQuery} galaxy`
        : category === 'star'
          ? `${cleanQuery} star telescope`
          : cleanQuery;

    const url = `https://images-api.nasa.gov/search?q=${encodeURIComponent(
      searchTerm,
    )}&media_type=image&page_size=3`;

    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });

    if (!response.ok) {
      liveImageCache.set(cacheKey, null);
      return null;
    }

    const payload = (await response.json()) as {
      collection?: { items?: NasaApiItem[] };
    };
    const items = payload.collection?.items ?? [];

    for (const item of items) {
      const meta = item.data?.[0];
      const previewLink = item.links?.find(
        (link) =>
          typeof link.href === 'string' &&
          link.href.startsWith('https://images-assets.nasa.gov/'),
      );
      if (!meta?.nasa_id || !previewLink?.href) continue;

      const rawDesc = (meta.description ?? '').replace(/<[^>]+>/g, '').trim();
      const shortCaption =
        rawDesc.length > 220 ? `${rawDesc.slice(0, 217).trimEnd()}…` : rawDesc;

      const resolved: RealAstronomyImage = {
        id: `live-${meta.nasa_id}`,
        nasaId: meta.nasa_id,
        title: meta.title || cleanQuery,
        telescope: meta.center ? `NASA ${meta.center} Archive` : 'NASA Image Archive',
        wavelength: 'Public Space Observatory Data',
        credit: meta.secondary_creator || `NASA / ${meta.center || 'Public Archive'}`,
        caption:
          shortCaption ||
          `Real archival observation of ${cleanQuery} from the NASA Image and Video Library.`,
        imageUrl: previewLink.href,
        nasaArchiveUrl: nasaArchive(meta.nasa_id),
        category,
      };

      liveImageCache.set(cacheKey, resolved);
      return resolved;
    }

    liveImageCache.set(cacheKey, null);
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onExternalAbort);
  }
}
