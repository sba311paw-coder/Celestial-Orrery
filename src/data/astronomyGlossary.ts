/**
 * Curated, public-domain-referenced Astronomy & Astrophysics Glossary
 * covering all terminology used throughout the Celestial Orrery application,
 * with clear explanations, formulas/units, cross-references, and authoritative
 * external educational & archival resource links.
 */

export type GlossaryCategoryId =
  | 'all'
  | 'orbital-mechanics'
  | 'exoplanets'
  | 'stars-astrometry'
  | 'solar-spaceflight'
  | 'black-holes'
  | 'galaxies-cosmology';

export interface GlossaryResourceLink {
  label: string;
  organization: string;
  url: string;
}

export interface GlossaryEntry {
  id: string;
  term: string;
  symbolOrUnit?: string;
  category: Exclude<GlossaryCategoryId, 'all'>;
  categoryLabel: string;
  shortDefinition: string;
  detailedExplanation: string;
  formulaOrBenchmark?: string;
  relatedTermIds: string[];
  resources: GlossaryResourceLink[];
}

export const GLOSSARY_CATEGORIES: Array<{
  id: GlossaryCategoryId;
  label: string;
}> = [
  { id: 'all', label: 'All Terms' },
  { id: 'orbital-mechanics', label: 'Orbital Mechanics' },
  { id: 'exoplanets', label: 'Exoplanets & Habitability' },
  { id: 'stars-astrometry', label: 'Stars & Astrometry' },
  { id: 'solar-spaceflight', label: 'Solar System & Spaceflight' },
  { id: 'black-holes', label: 'Black Holes' },
  { id: 'galaxies-cosmology', label: 'Galaxies & Cosmology' },
];

export const ASTRONOMY_GLOSSARY_ENTRIES: GlossaryEntry[] = [
  // ── Orbital Mechanics ──────────────────────────────────────────────────────
  {
    id: 'astronomical-unit',
    term: 'Astronomical Unit',
    symbolOrUnit: 'AU · 149,597,870.7 km',
    category: 'orbital-mechanics',
    categoryLabel: 'Orbital Mechanics',
    shortDefinition:
      'The standard distance unit for planetary systems, defined as the exact average Earth–Sun distance.',
    detailedExplanation:
      'Adopted as an exact constant by the International Astronomical Union (IAU) in 2012, 1 AU equals 149,597,870,700 meters (about 8.32 light-minutes). Astronomers use AU to describe planetary semi-major axes, habitable zone bounds, and outer heliosphere milestones such as Voyager 1 at >170 AU.',
    formulaOrBenchmark: '1 AU = 149.598 million km ≈ 499.005 light-seconds',
    relatedTermIds: ['keplerian-elements', 'light-year', 'heliopause'],
    resources: [
      {
        label: 'Measuring the Universe — AU & Parsec',
        organization: 'IAU',
        url: 'https://www.iau.org/public/themes/measuring/',
      },
      {
        label: 'Solar System Distances Overview',
        organization: 'NASA Science',
        url: 'https://science.nasa.gov/solar-system/',
      },
    ],
  },
  {
    id: 'keplerian-elements',
    term: 'Keplerian Orbital Elements',
    symbolOrUnit: 'a, e, i, Ω, ω, M₀',
    category: 'orbital-mechanics',
    categoryLabel: 'Orbital Mechanics',
    shortDefinition:
      'Six geometric parameters that uniquely define an idealized two-body elliptical orbit in 3D space.',
    detailedExplanation:
      'Every planet or spacecraft trajectory in the Orrery is solved from six elements: semi-major axis (a, orbit size), eccentricity (e, elongation), inclination (i, tilt relative to the reference plane), longitude of ascending node (Ω), argument of periapsis (ω), and mean anomaly at epoch (M₀). Solving Kepler’s equation M = E − e sin(E) yields the body’s exact 3D position at any calendar date.',
    formulaOrBenchmark: 'M = E − e · sin(E)   |   T² = (4π² / GM) · a³',
    relatedTermIds: ['orbital-eccentricity', 'orbital-inclination', 'epoch-j2000'],
    resources: [
      {
        label: 'Basics of Space Flight: Orbital Mechanics',
        organization: 'NASA JPL',
        url: 'https://science.nasa.gov/learn/basics-of-space-flight/chapter5-1/',
      },
      {
        label: 'Horizons Ephemeris System',
        organization: 'NASA JPL SSD',
        url: 'https://ssd.jpl.nasa.gov/horizons/',
      },
    ],
  },
  {
    id: 'orbital-eccentricity',
    term: 'Orbital Eccentricity',
    symbolOrUnit: 'e (dimensionless)',
    category: 'orbital-mechanics',
    categoryLabel: 'Orbital Mechanics',
    shortDefinition:
      'A number measuring how much an orbit deviates from a perfect circle.',
    detailedExplanation:
      'A perfectly circular orbit has e = 0, elliptical orbits satisfy 0 < e < 1, parabolic escape trajectories have e = 1, and hyperbolic trajectories (such as Voyager 1 & 2 or interstellar visitors) have e > 1. Earth’s orbit is nearly circular (e = 0.0167), whereas Mercury (e = 0.2056) and comets follow noticeably elongated ellipses.',
    formulaOrBenchmark: 'r_peri = a(1 − e)   |   r_apo = a(1 + e)',
    relatedTermIds: ['keplerian-elements', 'perihelion-aphelion', 'orbital-perturbation'],
    resources: [
      {
        label: 'Planetary Fact Sheet — Orbital Parameters',
        organization: 'NASA NSSDCA',
        url: 'https://nssdc.gsfc.nasa.gov/planetary/factsheet/',
      },
    ],
  },
  {
    id: 'orbital-inclination',
    term: 'Orbital Inclination',
    symbolOrUnit: 'i (degrees)',
    category: 'orbital-mechanics',
    categoryLabel: 'Orbital Mechanics',
    shortDefinition:
      'The tilt angle between a body’s orbital plane and a chosen reference plane such as the ecliptic.',
    detailedExplanation:
      'In the Solar System, inclinations are measured against Earth’s orbital plane (the ecliptic). Most major planets orbit within a few degrees of the ecliptic, while dwarf planets like Pluto (17.2°) and long-period comets can be steeply inclined. For exoplanets, inclination relative to Earth’s line of sight determines whether transits occur (near 90°).',
    formulaOrBenchmark: '0° = coplanar prograde  |  90° = polar  |  >90° = retrograde',
    relatedTermIds: ['ecliptic-plane', 'keplerian-elements', 'transit-photometry'],
    resources: [
      {
        label: 'Orbital Parameters Glossary',
        organization: 'NASA JPL SSD',
        url: 'https://ssd.jpl.nasa.gov/glossary.html',
      },
    ],
  },
  {
    id: 'perihelion-aphelion',
    term: 'Perihelion & Aphelion (Periastron & Apoastron)',
    symbolOrUnit: 'r_min / r_max',
    category: 'orbital-mechanics',
    categoryLabel: 'Orbital Mechanics',
    shortDefinition:
      'The closest and farthest points along an elliptical orbit around the Sun or another star.',
    detailedExplanation:
      'By Kepler’s second law (conservation of angular momentum), an orbiting body moves fastest at perihelion/periastron (closest approach) and slowest at aphelion/apoastron (farthest point). Earth reaches perihelion in early January (~0.983 AU) and aphelion in early July (~1.017 AU).',
    formulaOrBenchmark: 'v = √[ GM · (2/r − 1/a) ]  (Vis-viva equation)',
    relatedTermIds: ['orbital-eccentricity', 'keplerian-elements'],
    resources: [
      {
        label: 'Kepler’s Laws of Planetary Motion',
        organization: 'NASA Science',
        url: 'https://science.nasa.gov/resource/orbits-and-keplers-laws/',
      },
    ],
  },
  {
    id: 'orbital-resonance',
    term: 'Orbital Resonance & Laplace Chain',
    symbolOrUnit: 'p : q integer ratio',
    category: 'orbital-mechanics',
    categoryLabel: 'Orbital Mechanics',
    shortDefinition:
      'Gravitational coupling that occurs when orbiting bodies have periods related by simple whole-number ratios.',
    detailedExplanation:
      'Repeated periodic conjunctions exchange angular momentum and can either stabilize orbits or carve gaps (like Kirkwood gaps in the asteroid belt). A Laplace resonance links three or more bodies—famous examples include Jupiter’s moons Io, Europa, and Ganymede (4:2:1) and all seven planets of TRAPPIST-1.',
    formulaOrBenchmark: 'TRAPPIST-1 period ratios ≈ 8:5, 5:3, 3:2, 3:2, 4:3, 3:2',
    relatedTermIds: ['tidal-locking', 'orbital-perturbation', 'exoplanet'],
    resources: [
      {
        label: 'TRAPPIST-1 Resonant Chain Overview',
        organization: 'NASA Exoplanets',
        url: 'https://science.nasa.gov/exoplanets/trappist1/',
      },
    ],
  },
  {
    id: 'hill-sphere',
    term: 'Hill Sphere',
    symbolOrUnit: 'R_H (km or AU)',
    category: 'orbital-mechanics',
    categoryLabel: 'Orbital Mechanics',
    shortDefinition:
      'The spatial region around a planet where its own gravity dominates over the tidal pull of its host star.',
    detailedExplanation:
      'A moon must orbit well inside its planet’s Hill sphere (typically within ~⅓ to ½ of R_H) to remain stably bound over long timescales. Earth’s Hill radius extends about 1.49 million km (~0.01 AU), comfortably enclosing the Moon at 384,400 km, while Jupiter’s massive Hill sphere spans ~53 million km.',
    formulaOrBenchmark: 'R_H ≈ a · (1 − e) · ∛( m / (3M) )',
    relatedTermIds: ['lagrange-points', 'tidal-locking'],
    resources: [
      {
        label: 'Three-Body Gravity & Stability',
        organization: 'NASA JPL',
        url: 'https://science.nasa.gov/learn/basics-of-space-flight/chapter3-1/',
      },
    ],
  },
  {
    id: 'lagrange-points',
    term: 'Lagrange Points & Halo Orbits',
    symbolOrUnit: 'L1, L2, L3, L4, L5',
    category: 'orbital-mechanics',
    categoryLabel: 'Orbital Mechanics',
    shortDefinition:
      'Five equilibrium positions in a rotating two-body gravitational system where a small spacecraft can hover.',
    detailedExplanation:
      'At L1–L5, the combined gravitational pull of two large masses (such as Sun and Earth) balances the centripetal acceleration needed to co-rotate with them. L1, L2, and L3 are saddle points requiring modest station-keeping—Sun–Earth L1 hosts SOHO/DSCOVR and L2 hosts JWST and Gaia in 3D Halo orbits. L4 and L5 lead and trail by 60° and are stably populated by Trojan asteroids.',
    formulaOrBenchmark: 'Sun–Earth L1 / L2 ≈ 1.5 million km (~0.01 AU) from Earth',
    relatedTermIds: ['hill-sphere', 'orbital-perturbation'],
    resources: [
      {
        label: 'What Is a Lagrange Point?',
        organization: 'NASA Science',
        url: 'https://science.nasa.gov/resource/what-is-a-lagrange-point/',
      },
      {
        label: 'JWST Orbit at Sun–Earth L2',
        organization: 'NASA Webb',
        url: 'https://science.nasa.gov/mission/webb/orbit/',
      },
    ],
  },
  {
    id: 'tidal-locking',
    term: 'Tidal Locking & Tidal Heating',
    symbolOrUnit: '1:1 spin–orbit',
    category: 'orbital-mechanics',
    categoryLabel: 'Orbital Mechanics',
    shortDefinition:
      'Synchronization of a body’s rotation period with its orbital period due to gravitational tidal friction.',
    detailedExplanation:
      'Differential gravity across a planet or moon raises tidal bulges; over time, tidal torque slows rotation until one hemisphere perpetually faces the primary (like Earth’s Moon and likely many close-in M-dwarf exoplanets). When an orbit remains slightly eccentric due to neighboring bodies, flexing generates internal tidal heating—powering Io’s volcanism and Europa’s ocean.',
    formulaOrBenchmark: 'Tidal force scales inversely with distance cubed (∝ 1 / r³)',
    relatedTermIds: ['orbital-resonance', 'hill-sphere', 'red-dwarf'],
    resources: [
      {
        label: 'Tidal Forces & Ocean Worlds',
        organization: 'NASA Ocean Worlds',
        url: 'https://science.nasa.gov/solar-system/moons/jupiter-moons/europa/',
      },
    ],
  },
  {
    id: 'orbital-perturbation',
    term: 'Orbital Perturbation & Precession',
    symbolOrUnit: 'dω/dt · N-body',
    category: 'orbital-mechanics',
    categoryLabel: 'Orbital Mechanics',
    shortDefinition:
      'Gradual deviations from an ideal Keplerian ellipse caused by gravity from other planets or general relativity.',
    detailedExplanation:
      'Real planetary systems are N-body problems: mutual gravitational tugs cause eccentricities, inclinations, and perihelia to slowly precess over centuries to millennia. Mercury’s anomalous perihelion advance of 43 arcseconds per century was one of the earliest triumphant verifications of Einstein’s General Relativity.',
    relatedTermIds: ['keplerian-elements', 'orbital-resonance', 'lagrange-points'],
    resources: [
      {
        label: 'Solar System Dynamics & Perturbations',
        organization: 'NASA JPL SSD',
        url: 'https://ssd.jpl.nasa.gov/',
      },
    ],
  },

  // ── Exoplanets & Habitability ──────────────────────────────────────────────
  {
    id: 'exoplanet',
    term: 'Exoplanet (Extrasolar Planet)',
    symbolOrUnit: '6,476+ confirmed',
    category: 'exoplanets',
    categoryLabel: 'Exoplanets & Habitability',
    shortDefinition:
      'Any planet orbiting a star other than the Sun (or drifting freely without a host star).',
    detailedExplanation:
      'Since the 1995 discovery of 51 Pegasi b, space telescopes including Kepler, TESS, Gaia, and ground-based radial-velocity spectrographs have confirmed over 6,470 exoplanets across thousands of systems—revealing diverse architectures from ultra-hot Jupiters and lava super-Earths to resonant temperate rocky chains like TRAPPIST-1.',
    formulaOrBenchmark: 'NASA Exoplanet Archive (late 2026): 6,476 confirmed worlds',
    relatedTermIds: ['transit-photometry', 'habitable-zone', 'super-earth'],
    resources: [
      {
        label: 'NASA Exoplanet Archive (Caltech/IPAC)',
        organization: 'NASA / Caltech',
        url: 'https://exoplanetarchive.ipac.caltech.edu/',
      },
      {
        label: 'Exoplanet Exploration Program',
        organization: 'NASA Science',
        url: 'https://science.nasa.gov/exoplanets/',
      },
    ],
  },
  {
    id: 'habitable-zone',
    term: 'Circumstellar Habitable Zone (HZ)',
    symbolOrUnit: 'S_eff (instellation)',
    category: 'exoplanets',
    categoryLabel: 'Exoplanets & Habitability',
    shortDefinition:
      'The orbital distance band around a star where a rocky planet with sufficient atmosphere can sustain liquid surface water.',
    detailedExplanation:
      'Often parameterized using Kopparapu et al. 1D climate boundaries—conservative limits span Runaway Greenhouse (inner edge) to Maximum CO₂ Greenhouse (outer edge), while optimistic limits extend from Recent Venus to Early Mars. Because stellar luminosity varies wildly, the HZ lies around 0.95–1.67 AU for the Sun but only ~0.02–0.05 AU around cool red dwarf TRAPPIST-1.',
    formulaOrBenchmark: 'd_HZ = √( L_star / S_eff )  AU',
    relatedTermIds: ['esi', 'biosignatures', 'red-dwarf'],
    resources: [
      {
        label: 'The Habitable Zone Explained',
        organization: 'NASA Exoplanets',
        url: 'https://science.nasa.gov/exoplanets/habitable-zone/',
      },
    ],
  },
  {
    id: 'esi',
    term: 'Earth Similarity Index',
    symbolOrUnit: 'ESI (0.00 – 1.00)',
    category: 'exoplanets',
    categoryLabel: 'Exoplanets & Habitability',
    shortDefinition:
      'A comparative metric from 0 to 1 summarizing how closely a planet’s radius, density, escape velocity, and temperature match Earth.',
    detailedExplanation:
      'Developed by the Planetary Habitability Laboratory, ESI assigns Earth a score of 1.00. Values above ~0.80 indicate Earth-sized worlds receiving temperate stellar flux (such as TRAPPIST-1e or Kepler-186f), though ESI alone cannot confirm liquid water or an atmosphere—making follow-up spectroscopy essential.',
    formulaOrBenchmark: 'ESI = ∏ [ 1 − | (x_i − x_i0) / (x_i + x_i0) | ]^(w_i / n)',
    relatedTermIds: ['habitable-zone', 'biosignatures', 'exoplanet'],
    resources: [
      {
        label: 'Planetary Habitability Laboratory — ESI Catalog',
        organization: 'UPR Arecibo PHL',
        url: 'https://phl.upr.edu/projects/earth-similarity-index-esi',
      },
    ],
  },
  {
    id: 'transit-photometry',
    term: 'Transit Photometry & Light Curve',
    symbolOrUnit: 'ΔF = (R_p / R_*)²',
    category: 'exoplanets',
    categoryLabel: 'Exoplanets & Habitability',
    shortDefinition:
      'Measuring the tiny periodic dip in a star’s brightness as an orbiting planet crosses directly in front of it.',
    detailedExplanation:
      'A light curve plots stellar flux versus time. The transit depth (ΔF) gives the planet-to-star radius ratio, the time between dips gives the orbital period, and transit timing variations (TTVs) reveal gravitational tugs from neighboring planets to weigh their masses. Earth transiting the Sun produces a dip of just 84 parts per million (0.0084%).',
    formulaOrBenchmark: 'Depth (ppm) ≈ (R_planet / R_star)² × 10⁶',
    relatedTermIds: ['transit-snr', 'transmission-spectroscopy', 'exoplanet'],
    resources: [
      {
        label: '5 Ways to Find a Planet — Transit Method',
        organization: 'NASA Exoplanets',
        url: 'https://science.nasa.gov/exoplanets/how-we-find-and-characterize/',
      },
      {
        label: 'TESS Transiting Exoplanet Survey Satellite',
        organization: 'NASA Goddard',
        url: 'https://tess.mit.edu/',
      },
    ],
  },
  {
    id: 'transit-snr',
    term: 'Transit Signal-to-Noise Ratio',
    symbolOrUnit: 'SNR (σ)',
    category: 'exoplanets',
    categoryLabel: 'Exoplanets & Habitability',
    shortDefinition:
      'Quantifies how clearly a planetary transit or spectral absorption feature rises above photon and instrumental noise.',
    detailedExplanation:
      'Stacking multiple transit observations improves SNR proportionally to the square root of the number of transits observed (√N). Large telescopes like JWST (6.5 m mirror) collect far more infrared photons per transit than smaller missions, enabling 5σ+ detections of atmospheric molecules.',
    formulaOrBenchmark: 'SNR ∝ (ΔF / σ_noise) · √(N_transits · t_dur)',
    relatedTermIds: ['transit-photometry', 'transmission-spectroscopy'],
    resources: [
      {
        label: 'JWST Exoplanet Transit Spectroscopy',
        organization: 'STScI / WebbTelescope',
        url: 'https://webbtelescope.org/science/the-observatory/exoplanets',
      },
    ],
  },
  {
    id: 'transmission-spectroscopy',
    term: 'Transmission Spectroscopy',
    symbolOrUnit: 'λ (μm) · R_eff(λ)',
    category: 'exoplanets',
    categoryLabel: 'Exoplanets & Habitability',
    shortDefinition:
      'Analyzing starlight filtered through an exoplanet’s upper atmosphere during transit to identify its chemical makeup.',
    detailedExplanation:
      'Atoms and molecules such as H₂O, CO₂, CH₄, SO₂, and Na absorb specific wavelengths of light, making the planet appear slightly larger at those wavelengths. Instruments like JWST NIRSpec and MIRI record these wavelength-dependent transit depths to map atmospheric composition, clouds, and temperature gradients.',
    relatedTermIds: ['biosignatures', 'transit-photometry', 'transit-snr'],
    resources: [
      {
        label: 'How Webb Studies Exoplanet Atmospheres',
        organization: 'STScI / WebbTelescope',
        url: 'https://webbtelescope.org/contents/articles/spectroscopy-101--introduction',
      },
    ],
  },
  {
    id: 'biosignatures',
    term: 'Atmospheric Biosignatures',
    symbolOrUnit: 'O₂/O₃ + CH₄ · H₂O',
    category: 'exoplanets',
    categoryLabel: 'Exoplanets & Habitability',
    shortDefinition:
      'Chemical gases or surface spectral features whose simultaneous presence suggests biological activity.',
    detailedExplanation:
      'Single gases can often be produced abiotically by volcanism or photochemistry, so astrobiologists search for chemical disequilibrium pairs—such as abundant oxygen/ozone (O₂/O₃) coexisting with methane (CH₄) alongside liquid water vapor (H₂O) and carbon dioxide (CO₂). Context from host-star UV activity is critical to rule out false positives.',
    relatedTermIds: ['transmission-spectroscopy', 'habitable-zone', 'esi'],
    resources: [
      {
        label: 'NASA Astrobiology — Biosignatures',
        organization: 'NASA Astrobiology',
        url: 'https://astrobiology.nasa.gov/research/life-detection/about/',
      },
    ],
  },
  {
    id: 'albedo',
    term: 'Bond & Geometric Albedo',
    symbolOrUnit: 'A_B · A_g (0 – 1)',
    category: 'exoplanets',
    categoryLabel: 'Exoplanets & Habitability',
    shortDefinition:
      'The fraction of incoming starlight reflected back into space by a planet’s surface and clouds.',
    detailedExplanation:
      'Bond albedo measures total reflected energy across all wavelengths and angles, directly setting a planet’s equilibrium temperature. Dark rocky bodies like Mercury (0.09) and the Moon (0.12) absorb most light, Earth reflects ~0.30, and cloud-shrouded Venus (0.76) or icy Enceladus (>0.81) are highly reflective.',
    formulaOrBenchmark: 'T_eq = T_* · √(R_* / 2a) · (1 − A_B)^(1/4)',
    relatedTermIds: ['habitable-zone', 'transmission-spectroscopy'],
    resources: [
      {
        label: 'Planetary Albedo & Energy Budget',
        organization: 'NASA Earth Observatory',
        url: 'https://earthobservatory.nasa.gov/features/EnergyBalance',
      },
    ],
  },
  {
    id: 'super-earth',
    term: 'Super-Earth & Hot Jupiter',
    symbolOrUnit: '1.25–2 R⊕  |  P < 10 d',
    category: 'exoplanets',
    categoryLabel: 'Exoplanets & Habitability',
    shortDefinition:
      'Two major exoplanet classes absent from our own Solar System: massive rocky/volatile worlds and close-in gas giants.',
    detailedExplanation:
      'Super-Earths have masses roughly 1.5–10 M⊕ and radii between Earth and Neptune (e.g., 55 Cancri e); they are among the most common planets in the Milky Way. Hot Jupiters (like HD 189733 b) are gas giants orbiting within ~0.1 AU of their stars, heated above 1,000 K with supersonic winds and tidally locked day/night hemispheres.',
    relatedTermIds: ['exoplanet', 'tidal-locking', 'transmission-spectroscopy'],
    resources: [
      {
        label: 'Exoplanet Types Overview',
        organization: 'NASA Exoplanets',
        url: 'https://science.nasa.gov/exoplanets/planet-types/',
      },
    ],
  },

  // ── Stars & Astrometry ─────────────────────────────────────────────────────
  {
    id: 'spectral-classification',
    term: 'Stellar Spectral Classification',
    symbolOrUnit: 'O B A F G K M · I–V',
    category: 'stars-astrometry',
    categoryLabel: 'Stars & Astrometry',
    shortDefinition:
      'The Morgan–Keenan system classifying stars by surface temperature (color) and luminosity class.',
    detailedExplanation:
      'Letters O through M run from hottest blue stars (>30,000 K) to coolest red dwarfs (<3,700 K), each subdivided 0–9. Roman numerals indicate evolutionary stage: V for main-sequence dwarfs (like the Sun, G2V, 5,778 K), III for giants, and I for supergiants. A star’s spectral class governs its lifetime, UV radiation, and habitable zone distance.',
    formulaOrBenchmark: 'Sun: G2V (5,778 K)  |  TRAPPIST-1: M8V (2,566 K)',
    relatedTermIds: ['red-dwarf', 'habitable-zone', 'milky-way'],
    resources: [
      {
        label: 'Stars & Spectral Types',
        organization: 'NASA Imagine the Universe',
        url: 'https://imagine.gsfc.nasa.gov/science/objects/stars1.html',
      },
    ],
  },
  {
    id: 'stellar-parallax',
    term: 'Stellar Parallax & Parsec',
    symbolOrUnit: 'p (arcsec) · 1 pc = 3.2616 ly',
    category: 'stars-astrometry',
    categoryLabel: 'Stars & Astrometry',
    shortDefinition:
      'The apparent seasonal shift in a nearby star’s sky position as Earth orbits opposite sides of the Sun.',
    detailedExplanation:
      'Parallax provides the most direct geometric ruler for stellar distances: a star displaying a parallax half-angle of 1 arcsecond lies at 1 parsec (3.2616 light-years). ESA’s Gaia mission measures micro-arcsecond parallaxes for nearly two billion stars, mapping the 3D Milky Way and discovering dormant black holes.',
    formulaOrBenchmark: 'd (parsecs) = 1 / p (arcseconds)',
    relatedTermIds: ['light-year', 'proper-motion', 'dormant-black-hole'],
    resources: [
      {
        label: 'ESA Gaia Mission — Measuring Parallax',
        organization: 'ESA',
        url: 'https://www.esa.int/Science_Exploration/Space_Science/Gaia',
      },
    ],
  },
  {
    id: 'light-year',
    term: 'Light-Year & Light-Travel Delay',
    symbolOrUnit: 'ly · 9.461 × 10¹² km',
    category: 'stars-astrometry',
    categoryLabel: 'Stars & Astrometry',
    shortDefinition:
      'The distance light travels in vacuum during one Julian year (365.25 days), and the lookback delay across space.',
    detailedExplanation:
      'Because light moves at a finite speed c = 299,792.458 km/s, every astronomical observation looks backward in time: we see the Sun as it was 8.3 minutes ago, Voyager 1 ~24 hours ago, TRAPPIST-1 40.7 years ago, Sagittarius A* 27,000 years ago, and Andromeda 2.54 million years ago.',
    formulaOrBenchmark: '1 ly = 63,241 AU = 0.3066 pc',
    relatedTermIds: ['astronomical-unit', 'stellar-parallax', 'redshift-blueshift'],
    resources: [
      {
        label: 'What Is a Light-Year?',
        organization: 'NASA Space Place',
        url: 'https://spaceplace.nasa.gov/light-year/en/',
      },
    ],
  },
  {
    id: 'ecliptic-plane',
    term: 'Ecliptic Plane & Celestial Sphere',
    symbolOrUnit: 'RA (α) · Dec (δ) · l, b',
    category: 'stars-astrometry',
    categoryLabel: 'Stars & Astrometry',
    shortDefinition:
      'Earth’s orbital plane projected onto the sky and the coordinate grids used to map stars and galaxies.',
    detailedExplanation:
      'Equatorial coordinates (Right Ascension α and Declination δ) project Earth’s equator onto the celestial sphere; Galactic coordinates (longitude l, latitude b) anchor (0°, 0°) on the Milky Way center in Sagittarius. Because Earth’s axis tilts 23.44° relative to the ecliptic, the Sun appears to move north and south across seasons.',
    relatedTermIds: ['orbital-inclination', 'epoch-j2000', 'milky-way'],
    resources: [
      {
        label: 'Celestial Coordinate Systems',
        organization: 'NASA JPL',
        url: 'https://science.nasa.gov/learn/basics-of-space-flight/chapter2-2/',
      },
    ],
  },
  {
    id: 'red-dwarf',
    term: 'Red Dwarf (M-Dwarf Star)',
    symbolOrUnit: '0.08 – 0.6 M☉',
    category: 'stars-astrometry',
    categoryLabel: 'Stars & Astrometry',
    shortDefinition:
      'The smallest, coolest, and most abundant hydrogen-fusing stars in the Milky Way, accounting for ~75% of all stars.',
    detailedExplanation:
      'Red dwarfs burn hydrogen slowly and remain on the main sequence for hundreds of billions to trillions of years—far longer than the current 13.8-billion-year age of the universe. Their small radii make Earth-sized transiting planets (like TRAPPIST-1 and Kepler-186) much easier to detect, though young M-dwarfs produce intense X-ray and UV flares.',
    relatedTermIds: ['spectral-classification', 'habitable-zone', 'tidal-locking'],
    resources: [
      {
        label: 'Red Dwarfs & Exoplanet Habitability',
        organization: 'NASA Science',
        url: 'https://science.nasa.gov/universe/stars/types/',
      },
    ],
  },
  {
    id: 'proper-motion',
    term: 'Proper Motion & Radial Velocity',
    symbolOrUnit: 'μ (mas/yr) · v_r (km/s)',
    category: 'stars-astrometry',
    categoryLabel: 'Stars & Astrometry',
    shortDefinition:
      'A star’s angular drift across the sky (proper motion) combined with its line-of-sight speed toward or away from us (radial velocity).',
    detailedExplanation:
      'Combining parallax distance, proper motion across the sky, and Doppler-shifted radial velocity reconstructs a star’s full 3D space velocity through the Milky Way. Periodic Doppler wobbles in radial velocity also reveal orbiting exoplanets and unseen binary black holes.',
    relatedTermIds: ['stellar-parallax', 'redshift-blueshift', 'exoplanet'],
    resources: [
      {
        label: 'ESA Gaia Astrometry & 3D Motions',
        organization: 'ESA',
        url: 'https://www.cosmos.esa.int/web/gaia/science-performance',
      },
    ],
  },

  // ── Solar System & Spaceflight ─────────────────────────────────────────────
  {
    id: 'heliopause',
    term: 'Heliopause & Heliosphere',
    symbolOrUnit: '~120 AU nose distance',
    category: 'solar-spaceflight',
    categoryLabel: 'Solar System & Spaceflight',
    shortDefinition:
      'The magnetic boundary where the Sun’s outgoing solar wind balances pressure from the interstellar medium.',
    detailedExplanation:
      'The Sun blows a supersonic stream of charged plasma in all directions, inflating a protective cavity called the heliosphere. At the termination shock (~85–94 AU) the wind slows abruptly; beyond the heliosheath lies the heliopause (~119–122 AU), crossed by Voyager 1 in 2012 and Voyager 2 in 2018.',
    formulaOrBenchmark: 'Voyager 1 crossing: 121.6 AU  |  Voyager 2 crossing: 119.0 AU',
    relatedTermIds: ['voyager-mission', 'interstellar-medium', 'astronomical-unit'],
    resources: [
      {
        label: 'Heliosphere & Interstellar Boundary',
        organization: 'NASA Heliophysics',
        url: 'https://science.nasa.gov/heliophysics/focus-areas/heliosphere/',
      },
    ],
  },
  {
    id: 'voyager-mission',
    term: 'Voyager Interstellar Mission',
    symbolOrUnit: 'Launched 1977 · >143–172 AU',
    category: 'solar-spaceflight',
    categoryLabel: 'Solar System & Spaceflight',
    shortDefinition:
      'Twin NASA/JPL robotic spacecraft that toured the outer giant planets and became the first probes to enter interstellar space.',
    detailedExplanation:
      'Taking advantage of a once-in-176-year alignment of Jupiter, Saturn, Uranus, and Neptune, Voyager 1 and Voyager 2 captured the first close-up data of the outer Solar System before escaping on hyperbolic trajectories. Powered by plutonium-238 radioisotope thermoelectric generators (RTGs), both probes continue returning cosmic-ray, plasma, and magnetic-field telemetry via NASA’s Deep Space Network.',
    relatedTermIds: ['heliopause', 'gravity-assist', 'interstellar-medium'],
    resources: [
      {
        label: 'Voyager Live Mission Status',
        organization: 'NASA JPL',
        url: 'https://science.nasa.gov/mission/voyager/where-are-voyager-1-and-voyager-2-now/',
      },
      {
        label: 'Deep Space Network Now',
        organization: 'NASA JPL DSN',
        url: 'https://eyes.nasa.gov/apps/dsn-now/dsn.html',
      },
    ],
  },
  {
    id: 'interstellar-medium',
    term: 'Interstellar Medium (ISM)',
    symbolOrUnit: 'H, He, dust · ~1 atom/cm³',
    category: 'solar-spaceflight',
    categoryLabel: 'Solar System & Spaceflight',
    shortDefinition:
      'The tenuous gas, plasma, cosmic rays, and microscopic dust filling the space between stars inside a galaxy.',
    detailedExplanation:
      'Although far emptier than any laboratory vacuum on Earth, the ISM contains ~10–15% of the visible matter in the Milky Way. Dense cold molecular clouds within the ISM collapse under gravity to form new generations of stars and planetary systems, while supernova shockwaves enrich the gas with heavy elements.',
    relatedTermIds: ['heliopause', 'globular-cluster-nebula', 'milky-way'],
    resources: [
      {
        label: 'Interstellar Space & Cosmic Dust',
        organization: 'NASA Science',
        url: 'https://science.nasa.gov/universe/stars/',
      },
    ],
  },
  {
    id: 'gravity-assist',
    term: 'Gravity Assist (Planetary Flyby)',
    symbolOrUnit: 'Δv boost',
    category: 'solar-spaceflight',
    categoryLabel: 'Solar System & Spaceflight',
    shortDefinition:
      'A spacecraft maneuver that steals a minuscule fraction of a planet’s orbital momentum to accelerate or redirect without burning fuel.',
    detailedExplanation:
      'Passing behind a moving planet bends a spacecraft’s trajectory and boosts its heliocentric speed (by up to twice the planet’s orbital speed in the ideal limit). Voyager 2 used successive gravity assists at Jupiter, Saturn, and Uranus to reach Neptune in 12 years instead of decades.',
    relatedTermIds: ['voyager-mission', 'keplerian-elements'],
    resources: [
      {
        label: 'A Gravity Assist Primer',
        organization: 'NASA Science',
        url: 'https://science.nasa.gov/learn/basics-of-space-flight/primer/',
      },
    ],
  },
  {
    id: 'epoch-j2000',
    term: 'Epoch & J2000.0 Reference',
    symbolOrUnit: 'JD 2451545.0',
    category: 'solar-spaceflight',
    categoryLabel: 'Solar System & Spaceflight',
    shortDefinition:
      'A precise reference instant in time used to anchor celestial coordinates and orbital elements.',
    detailedExplanation:
      'Because Earth’s rotational axis precesses and planets continuously orbit, ephemerides specify a standard epoch. J2000.0 corresponds to January 1, 2000 at 12:00:00 Terrestrial Time (Julian Date 2451545.0), serving as the baseline frame for modern star catalogs (Gaia, Hipparcos) and planetary tables.',
    relatedTermIds: ['keplerian-elements', 'ecliptic-plane'],
    resources: [
      {
        label: 'Time Systems & Julian Dates',
        organization: 'NASA JPL SSD',
        url: 'https://ssd.jpl.nasa.gov/tools/jdc/',
      },
    ],
  },
  {
    id: 'syzygy-eclipse',
    term: 'Syzygy, Conjunction, Opposition & Eclipse',
    symbolOrUnit: '0° / 180° elongation',
    category: 'solar-spaceflight',
    categoryLabel: 'Solar System & Spaceflight',
    shortDefinition:
      'Geometric alignments of three celestial bodies along a straight line in space or along an observer’s line of sight.',
    detailedExplanation:
      'Conjunction occurs when two bodies share the same ecliptic longitude as seen from a reference world; opposition places an outer planet directly opposite the Sun in Earth’s sky (ideal for bright viewing). When alignment is tight enough in 3D, one body casts its umbra/penumbra shadow onto another, producing a solar or lunar eclipse.',
    relatedTermIds: ['ecliptic-plane', 'orbital-inclination', 'transit-photometry'],
    resources: [
      {
        label: 'NASA Eclipse Web Site',
        organization: 'NASA Goddard',
        url: 'https://eclipse.gsfc.nasa.gov/',
      },
    ],
  },

  // ── Black Holes ────────────────────────────────────────────────────────────
  {
    id: 'schwarzschild-radius',
    term: 'Event Horizon & Schwarzschild Radius',
    symbolOrUnit: 'r_s = 2GM / c²',
    category: 'black-holes',
    categoryLabel: 'Black Holes',
    shortDefinition:
      'The spherical boundary around a non-rotating black hole inside which escape velocity exceeds the speed of light.',
    detailedExplanation:
      'Derived by Karl Schwarzschild in 1916 from Einstein’s field equations, the event horizon radius scales strictly linearly with mass: ~2.95 km per Solar mass. A 10 M☉ stellar black hole has a horizon ~29.5 km wide, whereas Sagittarius A* (4.30 million M☉) spans ~12.7 million km (0.085 AU) and M87* (6.5 billion M☉) exceeds 128 AU.',
    formulaOrBenchmark: 'r_s ≈ 2.953 km × (M / M☉)',
    relatedTermIds: ['dormant-black-hole', 'supermassive-black-hole', 'accretion-jet'],
    resources: [
      {
        label: 'Black Holes — Science Overview',
        organization: 'NASA Science',
        url: 'https://science.nasa.gov/universe/black-holes/',
      },
      {
        label: 'Event Horizon Telescope Collaboration',
        organization: 'EHT',
        url: 'https://eventhorizontelescope.org/',
      },
    ],
  },
  {
    id: 'dormant-black-hole',
    term: 'Dormant Stellar-Mass Black Hole (Gaia BH)',
    symbolOrUnit: '3 – 50 M☉',
    category: 'black-holes',
    categoryLabel: 'Black Holes',
    shortDefinition:
      'A collapsed remnant of a massive star that is not actively feeding on gas and therefore emits no X-rays.',
    detailedExplanation:
      'Unlike X-ray binaries such as Cygnus X-1, dormant black holes sit in wide orbits around ordinary companion stars without mass transfer. ESA’s Gaia mission revolutionized their discovery—detecting Gaia BH1, BH2, the 33 M☉ metal-poor giant Gaia BH3, and Gaia DR4’s nearby Gaia BH21 through ultra-precise astrometric star wobbles. Gaia DR4 (2 December 2026, 66 months of data on about 2.8 billion objects) revealed 23 new dormant black holes, bringing Gaia’s total to 26.',
    relatedTermIds: ['schwarzschild-radius', 'stellar-parallax', 'supermassive-black-hole'],
    resources: [
      {
        label: 'ESA Gaia Black Hole Discoveries',
        organization: 'ESA',
        url: 'https://www.esa.int/Science_Exploration/Space_Science/Gaia',
      },
      {
        label: 'Chandra X-ray Observatory — Black Holes',
        organization: 'NASA Chandra',
        url: 'https://chandra.harvard.edu/xray_sources/blackholes.html',
      },
    ],
  },
  {
    id: 'supermassive-black-hole',
    term: 'Supermassive Black Hole (SMBH)',
    symbolOrUnit: '10⁵ – 10¹⁰ M☉',
    category: 'black-holes',
    categoryLabel: 'Black Holes',
    shortDefinition:
      'A colossal black hole containing millions to billions of Solar masses, found at the center of nearly every large galaxy.',
    detailedExplanation:
      'SMBHs co-evolve with their host galaxies through mergers and gas accretion. Our Milky Way hosts Sagittarius A* (4.30 million M☉), Andromeda hosts a ~140 million M☉ core, and Virgo giant M87 hosts a 6.5 billion M☉ behemoth. Between stellar black holes and SMBHs sit rare Intermediate-Mass Black Holes (IMBHs, ~100–100,000 M☉), with strong evidence inside Omega Centauri.',
    relatedTermIds: ['schwarzschild-radius', 'accretion-jet', 'milky-way'],
    resources: [
      {
        label: 'Sagittarius A* & M87* Imaging Results',
        organization: 'EHT Collaboration',
        url: 'https://eventhorizontelescope.org/science',
      },
      {
        label: 'Hubble Evidence for IMBH in Omega Centauri',
        organization: 'NASA / ESA Hubble',
        url: 'https://science.nasa.gov/missions/hubble/',
      },
    ],
  },
  {
    id: 'accretion-jet',
    term: 'Accretion Disk & Relativistic Jet',
    symbolOrUnit: 'AGN · v → 0.99c',
    category: 'black-holes',
    categoryLabel: 'Black Holes',
    shortDefinition:
      'A superheated spiraling disk of infalling plasma around a compact object and twin magnetic beams launched near light speed.',
    detailedExplanation:
      'Matter falling toward a black hole carries angular momentum, flattening into a glowing accretion disk radiating across radio, optical, and X-ray wavelengths. Twisted magnetic fields anchored near a spinning black hole’s ergosphere can collimate charged particles into relativistic jets extending thousands to millions of light-years—dramatically seen in Centaurus A and M87.',
    relatedTermIds: ['supermassive-black-hole', 'schwarzschild-radius', 'galaxy-morphology'],
    resources: [
      {
        label: 'Active Galaxies & Relativistic Jets',
        organization: 'NASA Imagine the Universe',
        url: 'https://imagine.gsfc.nasa.gov/science/objects/active_galaxies1.html',
      },
    ],
  },

  // ── Galaxies & Cosmology ───────────────────────────────────────────────────
  {
    id: 'milky-way',
    term: 'Milky Way & Spiral Arms',
    symbolOrUnit: 'SBbc · 105.7 kly wide',
    category: 'galaxies-cosmology',
    categoryLabel: 'Galaxies & Cosmology',
    shortDefinition:
      'Our home barred spiral galaxy, comprising a central stellar bar, four major logarithmic spiral arms, and 100–400 billion stars.',
    detailedExplanation:
      'Mapped by VLBI maser parallaxes (BeSSeL) and ESA Gaia, the Milky Way features two primary spiral arms (Scutum–Centaurus and Perseus) and two secondary arms (Sagittarius–Carina and Norma–Outer). Our Solar System orbits 26,996 light-years from Sagittarius A* inside the smaller Orion–Cygnus Spur.',
    formulaOrBenchmark: 'Solar orbital velocity ≈ 230 km/s  |  Galactic Year ≈ 230 Myr',
    relatedTermIds: ['local-group', 'supermassive-black-hole', 'galaxy-morphology'],
    resources: [
      {
        label: 'The Milky Way Galaxy Overview',
        organization: 'NASA Science',
        url: 'https://science.nasa.gov/resource/the-milky-way-galaxy/',
      },
    ],
  },
  {
    id: 'local-group',
    term: 'Local Group of Galaxies',
    symbolOrUnit: '~10 Mly diameter · 80+ galaxies',
    category: 'galaxies-cosmology',
    categoryLabel: 'Galaxies & Cosmology',
    shortDefinition:
      'The gravitationally bound galaxy group dominated by the Milky Way and Andromeda (M31), along with Triangulum (M33) and dozens of dwarfs.',
    detailedExplanation:
      'Within ~3 megaparsecs (~10 million light-years), galaxies are bound together by mutual dark-matter gravity rather than pulled apart by cosmic expansion. The Local Group itself sits on the outskirts of the Virgo Supercluster and the larger Laniakea Supercluster.',
    relatedTermIds: ['milky-way', 'galaxy-morphology', 'redshift-blueshift'],
    resources: [
      {
        label: 'Galaxies & Groups Overview',
        organization: 'NASA Science',
        url: 'https://science.nasa.gov/universe/galaxies/',
      },
    ],
  },
  {
    id: 'galaxy-morphology',
    term: 'Galaxy Morphology (Hubble Sequence)',
    symbolOrUnit: 'E · S0 · Sa–Sd · SB · Irr',
    category: 'galaxies-cosmology',
    categoryLabel: 'Galaxies & Cosmology',
    shortDefinition:
      'Classification of galaxies by visual structure into elliptical, lenticular, spiral, barred spiral, irregular, and dwarf types.',
    detailedExplanation:
      'Spiral and barred spiral galaxies (Milky Way, Andromeda, M51) possess gas-rich rotating disks with ongoing star formation. Elliptical galaxies (M87, M32) are smooth spheroids dominated by older stars and often result from major galactic mergers. Irregulars (LMC, SMC) and dwarf spheroidals are low-mass systems strongly shaped by tidal interactions.',
    relatedTermIds: ['milky-way', 'local-group', 'globular-cluster-nebula'],
    resources: [
      {
        label: 'Galaxy Types & Hubble Classification',
        organization: 'NASA / ESA Hubble',
        url: 'https://science.nasa.gov/universe/galaxies/types/',
      },
    ],
  },
  {
    id: 'globular-cluster-nebula',
    term: 'Globular Cluster & H II Star-Forming Region',
    symbolOrUnit: '10⁵–10⁷ stars · H II plasma',
    category: 'galaxies-cosmology',
    categoryLabel: 'Galaxies & Cosmology',
    shortDefinition:
      'Ancient tightly bound spherical star clusters orbiting galactic halos, contrasted with glowing ionized nurseries where new stars are born.',
    detailedExplanation:
      'Globular clusters like Omega Centauri (~10 million stars, ~12 billion years old) orbit the Milky Way’s halo and often represent stripped cores of accreted dwarf galaxies. By contrast, H II regions like the Carina Nebula and the LMC’s Tarantula Nebula are young, active molecular clouds lit up by newborn massive O- and B-type stars.',
    relatedTermIds: ['interstellar-medium', 'milky-way', 'spectral-classification'],
    resources: [
      {
        label: 'Star Clusters & Nebulae Archive',
        organization: 'STScI / WebbTelescope',
        url: 'https://webbtelescope.org/science/the-observatory/stars',
      },
    ],
  },
  {
    id: 'redshift-blueshift',
    term: 'Redshift, Blueshift & Cosmic Distance Ladder',
    symbolOrUnit: 'z = Δλ / λ₀ · TRGB / Cepheids',
    category: 'galaxies-cosmology',
    categoryLabel: 'Galaxies & Cosmology',
    shortDefinition:
      'Stretching or compression of light wavelengths due to motion or cosmic expansion, paired with standard candles for extragalactic distances.',
    detailedExplanation:
      'Nearby galaxies bound inside the Local Group can show blueshift (Andromeda approaches at −110 km/s), while distant galaxy groups and clusters recede with Hubble–Lemaître expansion (redshift). Astronomers calibrate extragalactic distances via overlapping rungs: Gaia parallaxes → Cepheid variables & Tip of the Red Giant Branch (TRGB) stars → Type Ia supernovae.',
    formulaOrBenchmark: 'v ≈ c · z  (for z ≪ 1)  |  H₀ ≈ 67–73 km/s/Mpc',
    relatedTermIds: ['stellar-parallax', 'light-year', 'local-group'],
    resources: [
      {
        label: 'The Cosmic Distance Ladder',
        organization: 'NASA Science',
        url: 'https://science.nasa.gov/mission/hubble/science/science-behind-the-discoveries/hubble-constant/',
      },
    ],
  },
  {
    id: 'extra-dimensions',
    term: 'Extra Spatial Dimensions (Theoretical)',
    symbolOrUnit: '4D Observed · <50 μm Bound',
    category: 'galaxies-cosmology',
    categoryLabel: 'Galaxies & Cosmology',
    shortDefinition:
      'Hypothetical spatial dimensions beyond the three observed dimensions of length, width, and height—unverified experimentally and tightly constrained by physics tests.',
    detailedExplanation:
      'Every direct observation—from planetary orbits and LIGO gravitational-wave propagation (GW170817, measuring D = 4.02 +0.07/−0.10) to University of Washington Eöt-Wash torsion balances (testing Newton’s 1/r² law below ~50 μm) and CERN LHC ATLAS/CMS multi-TeV searches—confirms 4D spacetime (3 space + 1 time). Extra spatial dimensions remain unverified theoretical proposals (such as ADD, Randall–Sundrum, or Planck-scale compactification) aimed at unifying gravity with quantum mechanics.',
    formulaOrBenchmark: 'Observed: 3 + 1 = 4D  |  Eöt-Wash 1/r² verified < 50 μm',
    relatedTermIds: ['string-m-theory', 'calabi-yau-manifold', 'ads-cft-holography'],
    resources: [
      {
        label: 'Extra Dimensions, Gravitons, and Tiny Black Holes',
        organization: 'CERN',
        url: 'https://home.cern/science/physics/extra-dimensions-gravitons-and-tiny-black-holes',
      },
      {
        label: 'Eöt-Wash Short-Range Gravity Experiments',
        organization: 'University of Washington',
        url: 'https://www.npl.washington.edu/eotwash/',
      },
    ],
  },
  {
    id: 'string-m-theory',
    term: 'Superstring Theory & M-Theory (10D / 11D)',
    symbolOrUnit: '10D / 11D · Unverified Theory',
    category: 'galaxies-cosmology',
    categoryLabel: 'Galaxies & Cosmology',
    shortDefinition:
      'Unverified theoretical quantum-gravity frameworks modeling fundamental particles as 1D vibrating strings (10D) or higher-dimensional branes (11D M-theory).',
    detailedExplanation:
      'In superstring theory, quantum anomaly cancellation requires 10 spacetime dimensions (9 space + 1 time), with closed string loops naturally producing a spin-2 graviton. In 1995, Edward Witten showed that dualities link all five consistent 10D superstring theories into 11-dimensional M-theory (10 space + 1 time) containing 2-branes and 5-branes. Neither superstrings nor supersymmetric partner particles have been experimentally detected as of 2026.',
    formulaOrBenchmark: 'Superstring: D = 10 (9+1)  |  M-Theory: D = 11 (10+1)  |  ℓ_P = 1.616 × 10⁻³⁵ m',
    relatedTermIds: ['extra-dimensions', 'calabi-yau-manifold', 'ads-cft-holography'],
    resources: [
      {
        label: 'Theoretical Physics & String Theory Overview',
        organization: 'IAS Princeton',
        url: 'https://www.ias.edu/sns/theoretical-physics',
      },
      {
        label: 'Particle Data Group — Extra Dimensions Review',
        organization: 'LBL / PDG',
        url: 'https://pdg.lbl.gov/',
      },
    ],
  },
  {
    id: 'calabi-yau-manifold',
    term: 'Calabi–Yau Compactification',
    symbolOrUnit: '6D Internal Manifold · Theoretical',
    category: 'galaxies-cosmology',
    categoryLabel: 'Galaxies & Cosmology',
    shortDefinition:
      'A hypothetical 6-dimensional curled-up geometric space invoked in 10D superstring theory to hide extra dimensions below observable scales.',
    detailedExplanation:
      'To reconcile 10-dimensional superstring equations with our observed 4D cosmos, theorists compactify six spatial dimensions into microscopic Ricci-flat Kähler geometries called Calabi–Yau manifolds. While rigorously proven objects in pure mathematics, their physical existence in nature is untested because compactification near the Planck scale lies more than twelve orders of magnitude beyond current particle colliders.',
    formulaOrBenchmark: '10D = 4D Macroscopic Spacetime × 6D Compact Calabi–Yau',
    relatedTermIds: ['string-m-theory', 'extra-dimensions'],
    resources: [
      {
        label: 'Mathematics & Geometric Compactification',
        organization: 'IAS Princeton',
        url: 'https://www.ias.edu/math',
      },
    ],
  },
  {
    id: 'ads-cft-holography',
    term: 'AdS/CFT Correspondence & Holography',
    symbolOrUnit: '(d+1)D Bulk ↔ dD Boundary',
    category: 'galaxies-cosmology',
    categoryLabel: 'Galaxies & Cosmology',
    shortDefinition:
      'An exact mathematical duality linking quantum gravity in a higher-dimensional negatively curved bulk to a quantum field theory on its lower-dimensional boundary.',
    detailedExplanation:
      'Formulated by Juan Maldacena in 1997 from string theory, AdS/CFT serves as a validated mathematical tool for solving strongly coupled quantum systems (such as quark-gluon plasma viscosity and condensed-matter transport) using simpler gravitational equations in one extra dimension. However, our actual expanding universe has a positive cosmological constant (de Sitter), so an exact holographic map for real-world cosmology remains an open research problem.',
    formulaOrBenchmark: 'AdS₅ × S⁵ Gravity ↔ 4D Conformal Field Theory',
    relatedTermIds: ['string-m-theory', 'extra-dimensions', 'schwarzschild-radius'],
    resources: [
      {
        label: 'CERN Courier — Holography & Quantum Gravity',
        organization: 'CERN',
        url: 'https://cerncourier.com/',
      },
    ],
  },
];

export function filterGlossaryEntries(
  entries: GlossaryEntry[],
  query: string,
  category: GlossaryCategoryId
): GlossaryEntry[] {
  const q = query.trim().toLowerCase();
  return entries.filter((entry) => {
    if (category !== 'all' && entry.category !== category) return false;
    if (!q) return true;
    return (
      entry.term.toLowerCase().includes(q) ||
      (entry.symbolOrUnit?.toLowerCase().includes(q) ?? false) ||
      entry.shortDefinition.toLowerCase().includes(q) ||
      entry.detailedExplanation.toLowerCase().includes(q) ||
      entry.categoryLabel.toLowerCase().includes(q)
    );
  });
}
