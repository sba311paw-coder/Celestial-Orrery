/**
 * Scientifically verified reference dataset covering Multiple Dimensions,
 * Superstring Theory, M-Theory, and Empirical Experimental Constraints (as of 2026).
 *
 * Scientific Integrity Policy:
 * Every entry explicitly distinguishes established 4D empirical physics from
 * active experimental upper bounds and unverified theoretical frameworks.
 */

export type EmpiricalStatusLevel =
  | 'established-physics'
  | 'experimentally-constrained'
  | 'mathematical-tool'
  | 'unverified-theory';

export interface ScientificReferenceLink {
  label: string;
  organization: string;
  url: string;
}

export interface DimensionalScaleStop {
  id: string;
  label: string;
  exponentMeters: number;
  scaleDisplay: string;
  energyDisplay: string;
  dimensionsObserved: string;
  status: EmpiricalStatusLevel;
  statusLabel: string;
  probeInstrument: string;
  summary: string;
  detail: string;
}

export interface ExperimentalConstraintRecord {
  id: string;
  experiment: string;
  institution: string;
  method: string;
  probedScale: string;
  targetModels: string;
  empiricalFinding: string;
  status: EmpiricalStatusLevel;
  statusLabel: string;
  reference: ScientificReferenceLink;
}

export type PhysicsSchematicKind = 'spacetime-4d' | 'string-brane' | 'calabi-yau' | 'ads-cft';

export interface TheoreticalFrameworkRecord {
  id: string;
  name: string;
  spacetimeDimensions: string;
  spatialPlusTime: string;
  status: EmpiricalStatusLevel;
  statusLabel: string;
  schematic: PhysicsSchematicKind;
  glossaryTermId: string;
  shortSummary: string;
  coreMechanism: string;
  empiricalReality: string;
  openChallenge: string;
  keyBenchmark: string;
  references: ScientificReferenceLink[];
}

export const EMPIRICAL_VERIFICATION_VERDICT = {
  asOfYear: 2026,
  holdsTrueEmpirically: false,
  headline: 'Unverified Theoretical Framework · Tightly Constrained by Experiments',
  shortSummary:
    'No experiment has detected extra spatial dimensions or vibrating fundamental strings. Every direct measurement to date confirms 4D spacetime (3 space + 1 time), while laboratory, collider, and gravitational-wave probes rule out large or TeV-scale extra dimensions across vast parameter ranges.',
  whyIncluded:
    'Included here as a rigorous theoretical astrophysics reference alongside the real experimental limits (Eöt-Wash, CERN LHC, LIGO/Virgo/KAGRA) that actively test these ideas.',
} as const;

export const DIMENSIONAL_SCALE_LADDER: DimensionalScaleStop[] = [
  {
    id: 'cosmic-horizon',
    label: 'Observable Universe & Gravitational Waves',
    exponentMeters: 26,
    scaleDisplay: '10²⁴ – 10²⁶ m',
    energyDisplay: 'Cosmological',
    dimensionsObserved: '4D (3 + 1)',
    status: 'established-physics',
    statusLabel: 'Confirmed 4D',
    probeInstrument: 'LIGO / Virgo / KAGRA · Planck CMB',
    summary:
      'Gravitational waves and light propagate across hundreds of millions of light-years strictly as 4D waves with no measurable leakage into extra dimensions.',
    detail:
      'Multi-messenger observations such as neutron-star merger GW170817 compared gravitational-wave luminosity distance against optical electromagnetic distance, confirming gravity obeys 3+1 spacetime scaling across cosmic distances.',
  },
  {
    id: 'orbital-solar',
    label: 'Planetary & Stellar Orbits',
    exponentMeters: 11,
    scaleDisplay: '10¹¹ m (~1 AU)',
    energyDisplay: 'Macroscopic GR',
    dimensionsObserved: '4D (3 + 1)',
    status: 'established-physics',
    statusLabel: 'Confirmed 4D',
    probeInstrument: 'NASA JPL Ephemerides · Lunar Laser Ranging',
    summary:
      'Planetary trajectories, Mercury’s 43″/century perihelion precession, and pulsar timing follow 4D General Relativity to better than parts in 10⁵.',
    detail:
      'In more than three large spatial dimensions, Newtonian gravity would follow a steeper 1/r^(n−1) force law, making closed stable planetary orbits impossible—a classic physical constraint first noted by Paul Ehrenfest in 1917.',
  },
  {
    id: 'eot-wash-micron',
    label: 'Sub-Millimeter Tabletop Gravity',
    exponentMeters: -4.3,
    scaleDisplay: '50 μm (5 × 10⁻⁵ m)',
    energyDisplay: '~4 meV',
    dimensionsObserved: '4D down to <50 μm',
    status: 'experimentally-constrained',
    statusLabel: 'Null Signal · Bound',
    probeInstrument: 'UW Eöt-Wash Torsion Balance',
    summary:
      'Precision torsion pendulums confirm Newton’s 1/r² inverse-square law below ~50 micrometers, ruling out millimeter-scale ADD large extra dimensions.',
    detail:
      'If gravity diluted into two large extra dimensions near 1 mm, short-range gravitational attraction between test masses would deviate sharply from 1/r². Eöt-Wash measurements show zero deviation down to ~50 μm.',
  },
  {
    id: 'lhc-tev',
    label: 'Electroweak & Multi-TeV Colliders',
    exponentMeters: -19,
    scaleDisplay: '~10⁻¹⁹ m',
    energyDisplay: '13.6 TeV',
    dimensionsObserved: '4D Standard Model',
    status: 'experimentally-constrained',
    statusLabel: 'Null Signal · Bound',
    probeInstrument: 'CERN LHC (ATLAS & CMS)',
    summary:
      'High-luminosity proton collisions show no Kaluza–Klein partner particles, no bulk graviton missing-energy excess, and no microscopic black holes.',
    detail:
      'ATLAS and CMS searches push lower mass bounds for TeV-scale Kaluza–Klein excitations and Randall–Sundrum warped extra dimensions into the multi-TeV regime, matching Standard Model predictions with no 5σ excess.',
  },
  {
    id: 'calabi-yau-compact',
    label: 'Hypothesized Compactified Dimensions',
    exponentMeters: -32,
    scaleDisplay: '10⁻³⁴ – 10⁻³² m (hyp.)',
    energyDisplay: '~10¹⁶ GeV (GUT)',
    dimensionsObserved: 'Unprobed (Theoretical)',
    status: 'unverified-theory',
    statusLabel: 'Unverified Theory',
    probeInstrument: 'Beyond current colliders by >10¹²×',
    summary:
      'Superstring models curl 6 extra spatial dimensions into microscopic Calabi–Yau geometries far smaller than any existing particle accelerator can resolve.',
    detail:
      'Because compactification radii near the GUT or Planck scale lie over twelve orders of magnitude beyond LHC reach, these geometries remain mathematically rich but empirically untested.',
  },
  {
    id: 'planck-scale',
    label: 'Planck Length & Quantum Gravity Scale',
    exponentMeters: -35,
    scaleDisplay: '1.616 × 10⁻³⁵ m',
    energyDisplay: '1.22 × 10¹⁹ GeV',
    dimensionsObserved: 'Unknown (10D/11D hyp.)',
    status: 'unverified-theory',
    statusLabel: 'Unverified Theory',
    probeInstrument: 'Theoretical Quantum Gravity Regime',
    summary:
      'The fundamental scale where General Relativity and Quantum Mechanics collide, and where 1D strings (10D) or M-theory branes (11D) are hypothesized to dominate.',
    detail:
      'At the Planck scale, smooth classical spacetime is expected to break down. String/M-theory and competing approaches (such as Loop Quantum Gravity) aim to describe this regime, but no direct experimental test exists yet.',
  },
];

export const EXPERIMENTAL_CONSTRAINTS: ExperimentalConstraintRecord[] = [
  {
    id: 'eot-wash',
    experiment: 'Eöt-Wash Short-Range Gravity Tests',
    institution: 'University of Washington',
    method: 'Ultra-sensitive cryogenic & room-temperature torsion pendulum',
    probedScale: 'Down to ~50 μm (sub-millimeter)',
    targetModels: 'ADD Large Extra Dimensions (1/r² deviations)',
    empiricalFinding:
      'Newton’s inverse-square law holds down below ~50 μm; rules out large extra dimensions at sub-millimeter scales for two-extra-dimension scenarios.',
    status: 'experimentally-constrained',
    statusLabel: 'Null Signal · Bound',
    reference: {
      label: 'Eöt-Wash Group — Short-Range Gravity & Extra Dimensions',
      organization: 'University of Washington',
      url: 'https://www.npl.washington.edu/eotwash/',
    },
  },
  {
    id: 'cern-lhc',
    experiment: 'ATLAS & CMS Extra-Dimension Searches',
    institution: 'CERN Large Hadron Collider',
    method: '13–13.6 TeV proton–proton collisions (monojet, dilepton, diphoton)',
    probedScale: '~10⁻¹⁹ m (multi-TeV energy frontier)',
    targetModels: 'Kaluza–Klein modes, ADD graviton emission, Randall–Sundrum warped branes',
    empiricalFinding:
      'No statistically significant excess above Standard Model backgrounds through Run 3 analyses; Kaluza–Klein graviton and gauge-boson masses pushed into multi-TeV bounds.',
    status: 'experimentally-constrained',
    statusLabel: 'Null Signal · Bound',
    reference: {
      label: 'Extra Dimensions, Gravitons, and Tiny Black Holes',
      organization: 'CERN',
      url: 'https://home.cern/science/physics/extra-dimensions-gravitons-and-tiny-black-holes',
    },
  },
  {
    id: 'ligo-gw',
    experiment: 'Gravitational-Wave Spacetime Dimensionality',
    institution: 'LIGO / Virgo / KAGRA Collaboration',
    method: 'Multi-messenger amplitude decay (GW170817 optical vs. GW distance)',
    probedScale: 'Cosmological (~130 Mly – Gpc)',
    targetModels: 'Large-scale infrared gravitational leakage into extra bulk dimensions',
    empiricalFinding:
      'Measured spacetime dimension D = 4.02 (+0.07/−0.10), confirming gravitational waves propagate in 3+1 dimensions without leaking into large extra dimensions.',
    status: 'established-physics',
    statusLabel: 'Confirmed 4D',
    reference: {
      label: 'LIGO Science — Testing General Relativity & Spacetime Dimensions',
      organization: 'LIGO / Caltech',
      url: 'https://www.ligo.caltech.edu/page/science-summaries',
    },
  },
  {
    id: 'neutrino-led',
    experiment: 'Reactor & Short-Baseline Neutrino Oscillations',
    institution: 'Daya Bay / RENO / MINOS+ Analyses',
    method: 'Antineutrino survival probability vs. energy and baseline',
    probedScale: 'Sub-micrometer compactification radii',
    targetModels: 'Bulk sterile neutrinos propagating in Large Extra Dimensions (LED)',
    empiricalFinding:
      'Oscillation spectra match standard three-flavor mixing; constrains the largest LED radius for right-handed bulk neutrinos to sub-micrometer scales.',
    status: 'experimentally-constrained',
    statusLabel: 'Null Signal · Bound',
    reference: {
      label: 'Particle Data Group — Extra Dimensions Review',
      organization: 'LBL / PDG',
      url: 'https://pdg.lbl.gov/',
    },
  },
];

export const THEORETICAL_FRAMEWORKS: TheoreticalFrameworkRecord[] = [
  {
    id: '4d-spacetime',
    name: '4D Spacetime (General Relativity + Standard Model)',
    spacetimeDimensions: '4D',
    spatialPlusTime: '3 space + 1 time',
    status: 'established-physics',
    statusLabel: 'Established Empirical Physics',
    schematic: 'spacetime-4d',
    glossaryTermId: 'extra-dimensions',
    shortSummary:
      'The experimentally confirmed framework describing every planetary orbit, black hole shadow, gravitational wave, and particle collision observed to date.',
    coreMechanism:
      'General Relativity models gravity as smooth curvature of 3+1 spacetime, while Quantum Field Theory (the Standard Model) describes electromagnetism, weak, and strong interactions.',
    empiricalReality:
      'Verified from ~10⁻¹⁹ m inside CERN colliders to >10²⁶ m across the cosmic microwave background, with zero verified deviations requiring extra spatial dimensions.',
    openChallenge:
      'General Relativity and Quantum Mechanics become mathematically incompatible inside black-hole singularities and at the Planck scale (1.6 × 10⁻³⁵ m).',
    keyBenchmark: 'D = 3 + 1 confirmed · LIGO GW170817: D = 4.02 (+0.07 / −0.10)',
    references: [
      {
        label: 'General Relativity & Spacetime Overview',
        organization: 'NASA Science',
        url: 'https://science.nasa.gov/universe/black-holes/',
      },
    ],
  },
  {
    id: 'superstring-10d',
    name: 'Superstring Theory (10D)',
    spacetimeDimensions: '10D',
    spatialPlusTime: '9 space + 1 time',
    status: 'unverified-theory',
    statusLabel: 'Unverified Theoretical Framework',
    schematic: 'string-brane',
    glossaryTermId: 'string-m-theory',
    shortSummary:
      'Replaces zero-dimensional point particles with tiny one-dimensional vibrating strings whose harmonic modes correspond to quarks, photons, and a spin-2 graviton.',
    coreMechanism:
      'Requiring mathematical consistency (cancellation of quantum conformal anomalies and absence of negative-probability ghosts) fixes spacetime to exactly 10 dimensions with supersymmetry. Open strings attach to D-branes while closed loops naturally produce gravity.',
    empiricalReality:
      'Unproven experimentally. Neither supersymmetric partner particles (sparticles) nor string resonances have been detected at the LHC or any astrophysics observatory.',
    openChallenge:
      'The natural string length scale (~10⁻³⁵ m) requires energies trillions of times beyond current accelerators, and no unique low-energy prediction selects our exact Standard Model.',
    keyBenchmark: 'Critical dimension D = 10 (9 space + 1 time) · 5 consistent variants',
    references: [
      {
        label: 'Extra Dimensions & String Theory Primer',
        organization: 'CERN',
        url: 'https://home.cern/science/physics/extra-dimensions-gravitons-and-tiny-black-holes',
      },
    ],
  },
  {
    id: 'm-theory-11d',
    name: 'M-Theory & Higher-Dimensional Branes (11D)',
    spacetimeDimensions: '11D',
    spatialPlusTime: '10 space + 1 time',
    status: 'unverified-theory',
    statusLabel: 'Unverified Theoretical Framework',
    schematic: 'string-brane',
    glossaryTermId: 'string-m-theory',
    shortSummary:
      'Proposed by Edward Witten in 1995 to unify all five 10D superstring theories and 11D supergravity as limiting corners of a single 11-dimensional framework.',
    coreMechanism:
      'Strong–weak coupling dualities (S-duality and T-duality) reveal that 1D strings expand into 2-dimensional membranes (M2-branes) and 5-dimensional M5-branes when a tenth spatial dimension grows at strong coupling.',
    empiricalReality:
      'Purely theoretical with no direct experimental evidence. Remains a leading mathematical candidate for unifying quantum mechanics and gravity.',
    openChallenge:
      'A complete, background-independent fundamental formulation of M-theory is still unknown, and compactifying from 11D to 4D faces vast geometric freedom.',
    keyBenchmark: 'D = 11 (10 space + 1 time) · Unifies Type I, IIA, IIB, HO, HE',
    references: [
      {
        label: 'Institute for Advanced Study — String & M-Theory Research',
        organization: 'IAS Princeton',
        url: 'https://www.ias.edu/sns/theoretical-physics',
      },
    ],
  },
  {
    id: 'calabi-yau',
    name: 'Calabi–Yau Compactification (6D Internal Space)',
    spacetimeDimensions: '4D + 6D curled',
    spatialPlusTime: '3 large + 6 compact + 1 time',
    status: 'unverified-theory',
    statusLabel: 'Unverified Theoretical Framework',
    schematic: 'calabi-yau',
    glossaryTermId: 'calabi-yau-manifold',
    shortSummary:
      'Explains how a 10D universe could appear 4-dimensional to human instruments by curling six extra spatial dimensions into microscopic Ricci-flat manifolds.',
    coreMechanism:
      'At every point in our 3D space sits a tiny 6D Calabi–Yau manifold. The manifold’s topological holes and winding cycles determine how strings vibrate, effectively setting 4D particle generations, masses, and coupling constants.',
    empiricalReality:
      'Calabi–Yau manifolds are rigorously proven mathematical objects in algebraic geometry, but their physical existence as curled-up dimensions of space has never been observed.',
    openChallenge:
      'Hundreds of millions of distinct Calabi–Yau topologies exist, feeding the “String Landscape” (~10⁵⁰⁰ possible vacuum states) and complicating falsifiable predictions.',
    keyBenchmark: '6 compact spatial dimensions · Ricci-flat Kähler geometry',
    references: [
      {
        label: 'Simons Foundation / Quanta — Calabi–Yau Geometry',
        organization: 'IAS / Mathematics',
        url: 'https://www.ias.edu/math',
      },
    ],
  },
  {
    id: 'ads-cft',
    name: 'AdS/CFT Holographic Correspondence',
    spacetimeDimensions: '(d+1)D ↔ dD',
    spatialPlusTime: 'Bulk gravity ↔ Boundary QFT',
    status: 'mathematical-tool',
    statusLabel: 'Validated Mathematical Duality',
    schematic: 'ads-cft',
    glossaryTermId: 'ads-cft-holography',
    shortSummary:
      'Discovered by Juan Maldacena (1997), an exact holographic duality linking quantum gravity in a higher-dimensional curved bulk to a quantum field theory on its lower-dimensional boundary.',
    coreMechanism:
      'Strongly coupled quantum interactions on a flat d-dimensional boundary map mathematically to weakly coupled classical gravity inside a (d+1)-dimensional negatively curved Anti-de Sitter (AdS) space.',
    empiricalReality:
      'Widely validated as a mathematical calculation tool—used to model heavy-ion quark-gluon plasma viscosity and condensed-matter transport—yet our real expanding universe has positive cosmological constant (de Sitter), not AdS.',
    openChallenge:
      'Extending exact holography from idealized negatively curved AdS spacetimes to realistic accelerating de Sitter cosmology remains an active open frontier.',
    keyBenchmark: 'AdS₅ × S⁵ ↔ N = 4 Super Yang–Mills (Maldacena, 1997)',
    references: [
      {
        label: 'CERN Courier — Holography & AdS/CFT',
        organization: 'CERN',
        url: 'https://cerncourier.com/',
      },
    ],
  },
  {
    id: 'swampland',
    name: 'String Landscape & Swampland Program',
    spacetimeDimensions: '4D Effective Bounds',
    spatialPlusTime: 'Low-energy quantum-gravity tests',
    status: 'unverified-theory',
    statusLabel: 'Active Theoretical Program',
    schematic: 'spacetime-4d',
    glossaryTermId: 'string-m-theory',
    shortSummary:
      'Investigates which 4D low-energy physical theories can consistently arise from quantum gravity (“the Landscape”) versus which fail subtle UV consistency rules (“the Swampland”).',
    coreMechanism:
      'Proposes universal criteria—such as the Weak Gravity Conjecture (gravity must be the weakest force) and Distance Conjecture—to connect ultraviolet quantum gravity to dark energy, cosmic inflation, and particle physics.',
    empiricalReality:
      'Conjectures remain active theoretical hypotheses under scrutiny; some dark-energy swampland bounds are being compared against precision cosmological surveys (DESI, Euclid, JWST).',
    openChallenge:
      'Proving swampland conjectures from first principles and identifying unambiguous, unique experimental signatures distinct from non-string quantum gravity.',
    keyBenchmark: 'Landscape estimates ~10⁵⁰⁰ vacua · Weak Gravity Conjecture',
    references: [
      {
        label: 'Particle Data Group — Cosmology & Fundamental Physics',
        organization: 'LBL / PDG',
        url: 'https://pdg.lbl.gov/',
      },
    ],
  },
];
