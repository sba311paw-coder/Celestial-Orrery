/**
 * Latest observational & theoretical cosmology guide:
 * "What Lies Beyond the Galaxies — and What Would It Actually Look Like?"
 *
 * Strictly separates directly observed cosmology (Cosmic Web, Quipu, Voids,
 * JWST MoM-z14 / JADES-GS-z14-0, Planck CMB) from strongly inferred and
 * unverified theoretical frontiers beyond the observable particle horizon.
 */

export type CosmologyEpistemicStatus =
  | 'Observed'
  | 'Strongly Inferred'
  | 'Theoretical';

export interface CosmologyReference {
  label: string;
  institution: string;
  url: string;
}

export interface BeyondGalaxiesShell {
  id: string;
  order: number;
  title: string;
  subtitle: string;
  distanceScale: string;
  lookbackOrEpoch: string;
  redshiftRange: string;
  scientificStatus: CosmologyEpistemicStatus;
  summary: string;
  /** Honest description of what an astronaut's unaided human eyes would see */
  nakedEyeAppearance: string;
  /** What deep multi-wavelength space telescopes (JWST, Hubble, Euclid, Planck, X-ray) reveal */
  telescopeAppearance: string;
  /** Verified 2024–2026 frontier discoveries */
  latestDiscovery2025_2026: string;
  keyFacts: string[];
  imageId: string;
}

export const BEYOND_GALAXIES_INTRO = {
  title: 'Beyond the Galaxies: Structure, Appearance & the Edge of Sight',
  subtitle:
    'Journey outward from the Milky Way through intergalactic filaments, vast cosmic voids, JWST’s Cosmic Dawn frontier, and the 93-billion-light-year observable horizon.',
  observableDiameterGly: 93,
  particleHorizonRadiusGly: 46.5,
  cosmicEventHorizonGly: 16.5,
  spatialFlatnessBound: '|Ω_k| < 0.002 (spatially flat within ~0.2%)',
};

export const BEYOND_GALAXIES_SHELLS: BeyondGalaxiesShell[] = [
  {
    id: 'beyond-cosmic-web',
    order: 1,
    title: 'Intergalactic Space & Cosmic Web Filaments',
    subtitle: 'Superclusters, dark-matter highways, and the Quipu superstructure',
    distanceScale: '10 Mly – 1.5 Gly',
    lookbackOrEpoch: 'Present cosmic epoch (13.8 Gyr)',
    redshiftRange: 'z ≈ 0.001 – 0.15',
    scientificStatus: 'Observed',
    summary:
      'Galaxies are not scattered randomly. Gravity draws them along vast intersecting filaments and sheets of dark matter and warm–hot intergalactic plasma (WHIM), forming a sponge-like Cosmic Web that contains ~80% of the universe’s normal baryonic gas.',
    nakedEyeAppearance:
      'Floating in intergalactic space far outside any galaxy, the sky would appear startlingly empty and ink-black. With no Milky Way star band overhead, only a few faint, ghostly smudges of the nearest giant galaxies would be barely detectable to dark-adapted human eyes.',
    telescopeAppearance:
      'Deep optical, X-ray, and gravitational-lensing maps reveal luminous golden threads of galaxy clusters woven around immense dark cavities—including our own Laniakea Supercluster (~520 Mly across) and the massive Shapley Concentration.',
    latestDiscovery2025_2026:
      'In early 2025, Böhringer et al. mapped “Quipu” using ROSAT/CLASSIX X-ray galaxy clusters—the largest known superstructure in the nearby universe, spanning ~1.3 billion light-years (~400 Mpc) and holding ~2 × 10¹⁷ solar masses.',
    keyFacts: [
      'Quipu superstructure spans ~1.3 Gly (over 13,000× the diameter of the Milky Way).',
      'Warm–Hot Intergalactic Medium (WHIM) filaments reach 10⁵–10⁷ K yet remain far too diffuse to glow visibly to human eyes.',
      'ESA’s Euclid mission and Rubin Observatory are mapping billions of faint Cosmic Web galaxies in 3D.',
    ],
    imageId: 'hubble-xdf',
  },
  {
    id: 'beyond-voids',
    order: 2,
    title: 'Great Cosmic Voids',
    subtitle: 'Boötes Void, KBC Local Void, and the emptiest volumes in nature',
    distanceScale: '100 Mly – 2 Gly',
    lookbackOrEpoch: '0.1 – 2 Gyr lookback',
    redshiftRange: 'z ≈ 0.01 – 0.2',
    scientificStatus: 'Observed',
    summary:
      'Roughly 80% of the physical volume of the universe consists of colossal underdense bubbles called cosmic voids, where matter density drops to 10–20% of the cosmic average as gravity drains galaxies outward onto surrounding walls.',
    nakedEyeAppearance:
      'From the center of the Boötes Void (~330 million light-years wide), the night sky would be near-total blackness in every direction. Had Earth formed there, humanity would not have known other galaxies existed until the 1960s.',
    telescopeAppearance:
      'Long-exposure deep fields aimed straight through a foreground void still uncover thousands of tiny, redshifted background galaxies lying far behind the empty bubble, along with a handful of isolated dwarf void galaxies.',
    latestDiscovery2025_2026:
      'DESI (Dark Energy Spectroscopic Instrument) 3D void catalogs and KBC Local Void analyses continue testing whether our Milky Way sits inside a subtle ~2-billion-light-year underdensity that slightly shifts local Hubble expansion measurements.',
    keyFacts: [
      'Boötes Void spans ~330 million light-years yet contains only ~60 known galaxies (compared to ~2,000 expected at average density).',
      'Voids expand slightly faster than average space because dark energy dominates their low-gravity interiors.',
      'Even the emptiest void is never truly nothing: it is permeated by ~411 CMB photons per cm³, cosmic neutrinos, and quantum vacuum fields.',
    ],
    imageId: 'hubble-xdf',
  },
  {
    id: 'beyond-jwst-dawn',
    order: 3,
    title: 'Cosmic Dawn — The Earliest Galaxies',
    subtitle: 'JWST frontier: MoM-z14, JADES-GS-z14-0 & First Reionization',
    distanceScale: '33 – 34.5 Gly (comoving)',
    lookbackOrEpoch: '~280 – 400 Myr after the Big Bang',
    redshiftRange: 'z ≈ 10 – 15',
    scientificStatus: 'Observed',
    summary:
      'Looking deeper than ~13.4 billion years in light-travel time reaches Cosmic Dawn—the era when the very first generations of stars and compact protogalaxies ignited and began ionizing the surrounding neutral hydrogen fog.',
    nakedEyeAppearance:
      'Completely invisible to human vision. Cosmic expansion has stretched their blistering blue-ultraviolet starlight by factors of 15× or more, shifting every photon deep into the invisible mid- and near-infrared spectrum.',
    telescopeAppearance:
      'Through JWST’s 6.5 m gold-coated mirror and NIRCam/NIRSpec instruments, these primordial galaxies appear as tiny, startlingly bright crimson pinpoints and gravitationally lensed orange arcs—surprisingly mature and chemically enriched with oxygen and nitrogen.',
    latestDiscovery2025_2026:
      'JWST spectroscopically confirmed MoM-z14 (z ≈ 14.44, ~280 Myr after the Big Bang) and JADES-GS-z14-0 (z = 14.32), revealing unexpectedly luminous early galaxies and enigmatic compact “Little Red Dots” (LRDs) actively reshaping galaxy-formation models.',
    keyFacts: [
      'MoM-z14 light traveled ~13.5 billion years; because space expanded during transit, its present comoving distance is ~34+ billion light-years.',
      'JWST detected oxygen in JADES-GS-z14-0 only 290 million years post-Big Bang, proving rapid early supernovae.',
      'Beyond z ≈ 15–20, even JWST reaches the era before any bright galaxies had yet assembled.',
    ],
    imageId: 'jwst-deep-field',
  },
  {
    id: 'beyond-dark-ages',
    order: 4,
    title: 'The Cosmic Dark Ages',
    subtitle: 'A starless, cooling sea of neutral hydrogen and dark matter halos',
    distanceScale: '35 – 45.5 Gly (comoving)',
    lookbackOrEpoch: '380,000 yr – ~150 Myr after the Big Bang',
    redshiftRange: 'z ≈ 20 – 1089',
    scientificStatus: 'Strongly Inferred',
    summary:
      'Before the first Population III stars ignited, the universe had cooled below glowing plasma temperatures into a transparent, utterly starless expanse of neutral hydrogen, helium, trace lithium, and growing dark-matter filaments.',
    nakedEyeAppearance:
      'Absolute, uniform pitch darkness—no stars, no galaxies, no nebulae. Early in this era (~1 million years post-Big Bang), the fading orange glow of the CMB dimmed to dull cherry-red and then vanished completely into the infrared.',
    telescopeAppearance:
      'No optical or infrared stars exist to photograph here. Instead, radio astronomers aim to map the faint 21-centimeter spin-flip whisper of neutral hydrogen—redshifted today into low-frequency radio waves (~10–100 MHz), best observed from the radio-quiet far side of the Moon.',
    latestDiscovery2025_2026:
      'Lunar far-side radio pathfinders (such as LuSEE-Night) and next-generation SKA / HERA interferometers are preparing the first direct 21 cm tomographic probes of this pristine pre-stellar frontier.',
    keyFacts: [
      'Lasted roughly 100–150 million years until gravity collapsed the first giant metal-free Population III stars.',
      'Dark matter halos silently assembled the scaffolding of the Cosmic Web throughout the Dark Ages.',
      'Redshifted 21 cm hydrogen cosmology is the only known electromagnetic window into this epoch.',
    ],
    imageId: 'jwst-deep-field',
  },
  {
    id: 'beyond-cmb',
    order: 5,
    title: 'Surface of Last Scattering (CMB Wall)',
    subtitle: 'The glowing optical edge of the observable universe at 46.5 Gly',
    distanceScale: '~46.5 Gly radius (93 Gly diameter)',
    lookbackOrEpoch: '380,000 years after the Big Bang',
    redshiftRange: 'z ≈ 1089',
    scientificStatus: 'Observed',
    summary:
      'Every line of sight in the universe terminates optically at an opaque wall of primordial hydrogen–helium plasma—the moment the universe cooled to ~3,000 K and atoms formed, releasing the Cosmic Microwave Background (CMB) photons freely into space.',
    nakedEyeAppearance:
      'Today, the CMB is completely invisible to human eyes (cooled by 1,100× expansion to 2.725 K microwaves). Had you stood inside the universe at 380,000 years old, the entire sky in every direction would have glowed a uniform, blinding warm amber-orange—the exact color of a 3,000 K halogen lamp.',
    telescopeAppearance:
      'ESA’s Planck, ACT, and South Pole Telescope map subtle 1-part-in-100,000 temperature and polarization mottles across the full sky—frozen acoustic ripples from the primordial plasma that grew into today’s galaxies and voids.',
    latestDiscovery2025_2026:
      'Combined Planck + Atacama Cosmology Telescope (ACT DR6) + DESI BAO measurements sharpen constraints on cosmic curvature and neutrino mass, while CMB-S4 / Simons Observatory hunt for primordial gravitational-wave B-modes from cosmic inflation.',
    keyFacts: [
      'No telescope using light (radio to gamma-ray) can see past this plasma curtain—only primordial neutrinos or gravitational waves can.',
      'The observable universe is a sphere ~93 billion light-years across centered on the observer—not a physical wall, just a light-travel horizon.',
      'Temperature is astonishingly uniform at 2.72548 ± 0.00057 K in every direction.',
    ],
    imageId: 'planck-cmb',
  },
  {
    id: 'beyond-horizon',
    order: 6,
    title: 'Beyond the Observable Horizon',
    subtitle: 'Unobservable cosmos, DESI evolving dark energy & inflationary space',
    distanceScale: '> 46.5 Gly (extending to ≥ 250× wider or infinite)',
    lookbackOrEpoch: 'Causally disconnected today (t < 10⁻³² s inflation era)',
    redshiftRange: 'Beyond particle horizon',
    scientificStatus: 'Theoretical',
    summary:
      'Space does not stop at 46.5 billion light-years. Because spatial curvature is measured flat to within ~0.2%, the universe beyond our observable horizon almost certainly continues with more galaxies, filaments, and voids whose light has not yet had time to reach us—and due to dark energy, light emitted today beyond ~16.5 Gly (our Cosmic Event Horizon) will never reach Earth.',
    nakedEyeAppearance:
      'There is no boundary, cliff, or glowing edge. An observer standing 46.5 billion light-years away right now would look around and see an ordinary universe of spiral galaxies, dark voids, and a 2.725 K sky—just like ours.',
    telescopeAppearance:
      'Direct electromagnetic observation is physically forbidden by the finite speed of light. Cosmologists probe this regime indirectly through spatial flatness, large-scale CMB anomalies, and the dark-energy equation of state w(z).',
    latestDiscovery2025_2026:
      'DESI DR1 & DR2 (2024–2025) baryon acoustic oscillation maps across millions of galaxies & quasars found intriguing 2.8σ–4.2σ hints (when combined with CMB + supernovae) that dark energy might weaken slowly over time rather than stay a strict cosmological constant Λ—still actively under verification. Far beyond our patch, eternal inflation and string-landscape multiverse models remain unverified theoretical hypotheses.',
    keyFacts: [
      'Spatial flatness (|Ω_k| < 0.002) implies the full universe is at least ~250× wider than our observable sphere—and possibly spatially infinite.',
      'Cosmic Event Horizon (~16.5 Gly): galaxies farther than this are receding faster than light due to metric expansion, so light they emit today will never arrive here.',
      'Eternal inflation / “bubble multiverse” scenarios are mathematically plausible extensions of inflation, but currently lack direct empirical confirmation.',
    ],
    imageId: 'planck-cmb',
  },
];

export const BEYOND_GALAXIES_REFERENCES: CosmologyReference[] = [
  {
    label: 'NASA JWST — Earliest Confirmed Galaxies (MoM-z14 & JADES-GS-z14-0)',
    institution: 'NASA / STScI',
    url: 'https://science.nasa.gov/mission/webb/',
  },
  {
    label: 'ESA Planck Mission — Cosmic Microwave Background & Spatial Flatness',
    institution: 'ESA / Planck Collaboration',
    url: 'https://www.esa.int/Science_Exploration/Space_Science/Planck',
  },
  {
    label: 'DESI DR1 / DR2 — 3D Cosmic Web & Dark Energy Measurements',
    institution: 'Lawrence Berkeley National Laboratory / DESI',
    url: 'https://www.desi.lbl.gov/',
  },
  {
    label: 'Hubble eXtreme Deep Field & Cosmic Web Archives',
    institution: 'NASA / ESA Hubble',
    url: 'https://science.nasa.gov/mission/hubble/',
  },
];
