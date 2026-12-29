/**
 * Public-domain catalog of confirmed & high-confidence black holes spanning
 * the Milky Way (ESA Gaia DR3/DR4 dormant BHs, NASA Chandra X-ray binaries,
 * Hubble IMBH candidate, EHT Sgr A*) and neighboring galaxies (M31*, Centaurus A, M87*).
 *
 * Data attribution (Public Domain / Open Scientific Releases):
 * - ESA Gaia DR3 & DR4 (European Space Agency open astrometric releases)
 * - NASA Chandra X-ray Observatory, NASA/ESA Hubble Space Telescope (Public Domain)
 * - Event Horizon Telescope (EHT) Collaboration & VLTI GRAVITY Open Science
 */

import {
  mapMilkyWayKlyToScene,
  SOLAR_GALACTOCENTRIC_RADIUS_KLY,
} from './galacticCatalog';
import { apiUrl } from '../utils/apiUrl';

export type BlackHoleCategory =
  | 'dormant-stellar'
  | 'xray-binary'
  | 'intermediate-mass'
  | 'supermassive';

export type BlackHoleScope = 'milky-way' | 'extragalactic';

export interface BlackHoleRecord {
  id: string;
  name: string;
  designation: string;
  category: BlackHoleCategory;
  categoryLabel: string;
  scope: BlackHoleScope;
  /** Mass in Solar masses (M☉) */
  massSolar: number;
  /** Formatted mass label */
  massLabel: string;
  /** Distance from Earth in light-years (for Milky Way) or Mly (when scope === 'extragalactic') */
  distanceLy: number;
  /** Formatted distance string */
  distanceLabel: string;
  /** Host constellation */
  constellation: string;
  /** J2000 Galactic longitude l in degrees (used for 3D Milky Way placement) */
  galLonDeg: number;
  /** J2000 Galactic latitude b in degrees */
  galLatDeg: number;
  /** Galactocentric coordinates in kly (computed/calibrated for Milky Way scale) */
  galX_kly: number;
  galY_kly: number;
  galZ_kly: number;
  /** Optional linked host galaxy ID in galacticCatalog.ts (for extragalactic SMBHs) */
  hostGalaxyId?: string;
  /** Optional linked Milky Way landmark ID (e.g. mw-sgr-a, mw-omega-cen) */
  linkedLandmarkId?: string;
  /** Discovery method & observatory */
  discoveryMethod: string;
  /** Year of discovery or latest major refinement */
  yearLabel: string;
  /** Companion star or accretion environment */
  environmentLabel: string;
  /** Visual marker accent color hex */
  colorHex: string;
  /** Concise scientific summary */
  highlights: string;
  /** Explicit public-domain / open-science source */
  publicDomainSource: string;
  /** Published or model-favoured viewing inclination in degrees from the spin/jet axis */
  viewingInclinationDeg?: number;
  /** Human-readable viewing inclination note */
  viewingInclinationLabel?: string;
  /** Optional concise recent-discovery update line */
  newsLine?: string;
  /** Optional real Event Horizon Telescope radio-interferometry image (M87*, Sgr A*) */
  ehtImage?: BlackHoleEhtImage;
}

export interface BlackHoleEhtImage {
  /** Self-hosted static path under /textures/eht/ (loaded first, no live proxy hit) */
  localImageUrl: string;
  /** Original upstream allowlisted URL used only as proxy fallback */
  imageUrl: string;
  sourcePageUrl: string;
  measuredRingUas: string;
  measuredRingShort: string;
  /** Square-cropped angular field of view in microarcseconds (µas) for matched scale comparison */
  fieldOfViewUas: number;
  credit: string;
  license: string;
  caption: string;
}

export const NASA_SVS_BLACK_HOLE_GUIDE = {
  title: 'How a black hole bends light (NASA SVS 13326)',
  localImageUrl: '/textures/eht/nasa-svs-13326-bh-labeled.jpg',
  imageUrl: 'https://svs.gsfc.nasa.gov/vis/a010000/a013300/a013326/BH_labeled.jpg',
  sourcePageUrl: 'https://svs.gsfc.nasa.gov/13326',
  credit: "NASA's Goddard Space Flight Center/Jeremy Schnittman",
  license: 'NASA Public Domain',
  summary:
    'Annotated relativistic visualization showing the photon ring, Doppler-beamed accretion disk, and gravitationally lensed far side of the disk.',
} as const;

/**
 * Resolves the local-first self-hosted URL for EHT and NASA SVS black hole images,
 * falling back to the safe /api/space-image proxy only if the local asset is unavailable.
 */
export function resolveEhtImageUrls(
  localImageUrl: string,
  remoteImageUrl: string
): { primaryUrl: string; fallbackUrl: string } {
  return {
    primaryUrl: localImageUrl,
    fallbackUrl: apiUrl(`/api/space-image?src=${encodeURIComponent(remoteImageUrl)}`),
  };
}

/**
 * Returns the default viewing inclination (degrees from the polar/jet axis)
 * for a given black hole: M87* = 17° (published jet angle), Sgr A* = 25° (model-favoured),
 * and 60° for all other catalog black holes.
 */
export function getBlackHoleDefaultInclination(bh: BlackHoleRecord): {
  deg: number;
  label: string;
} {
  if (typeof bh.viewingInclinationDeg === 'number' && Number.isFinite(bh.viewingInclinationDeg)) {
    return {
      deg: bh.viewingInclinationDeg,
      label: bh.viewingInclinationLabel ?? `${bh.viewingInclinationDeg}°`,
    };
  }
  return {
    deg: 60,
    label: '60° (default inclined view)',
  };
}

const DEG_TO_RAD = Math.PI / 180;
/** Schwarzschild radius of 1 Solar mass: 2 G M☉ / c² ≈ 2.95325008 km */
export const SCHWARZSCHILD_KM_PER_SOLAR_MASS = 2.95325008;
const AU_KM = 149_597_870.7;

export const BLACK_HOLE_PUBLIC_DOMAIN_ATTRIBUTION =
  'Public Domain & Open Science · ESA Gaia DR4 · NASA Chandra · NASA/ESA HST · JWST · EHT · VLTI GRAVITY · ALMA';

/**
 * Computes exact Schwarzschild event-horizon radius r_s = 2GM / c² in kilometers.
 */
export function computeSchwarzschildRadiusKm(massSolar: number): number {
  return Math.max(0, massSolar) * SCHWARZSCHILD_KM_PER_SOLAR_MASS;
}

/**
 * Formats a Schwarzschild radius cleanly across stellar (km), IMBH (thousand km),
 * and supermassive (million km / AU) scales.
 */
export function formatSchwarzschildRadius(radiusKm: number): string {
  if (radiusKm < 1_000) {
    return `${radiusKm.toFixed(1)} km`;
  }
  if (radiusKm < 1_000_000) {
    return `${(radiusKm / 1_000).toFixed(1)}k km`;
  }
  const au = radiusKm / AU_KM;
  if (au >= 0.5) {
    return `${au.toFixed(au >= 10 ? 1 : 2)} AU`;
  }
  return `${(radiusKm / 1_000_000).toFixed(2)}M km`;
}

/**
 * Converts J2000 Galactic (l, b) and heliocentric distance (light-years) into
 * Milky Way galactocentric coordinates (kly), where Galactic Center is (0, 0, 0)
 * and the Solar System is at (-26.996, +0.065, 0) kly (+X toward Sgr A*).
 */
export function heliocentricGalacticToGalactocentricKly(
  galLonDeg: number,
  galLatDeg: number,
  distanceLy: number
): { galX_kly: number; galY_kly: number; galZ_kly: number } {
  const dKly = distanceLy / 1000;
  const l = galLonDeg * DEG_TO_RAD;
  const b = galLatDeg * DEG_TO_RAD;
  const cosB = Math.cos(b);
  return {
    galX_kly: -SOLAR_GALACTOCENTRIC_RADIUS_KLY + dKly * cosB * Math.cos(l),
    galY_kly: 0.065 + dKly * Math.sin(b),
    galZ_kly: dKly * cosB * Math.sin(l),
  };
}

function makeMilkyWayBH(
  spec: Omit<BlackHoleRecord, 'scope' | 'galX_kly' | 'galY_kly' | 'galZ_kly'> & {
    overrideGalKly?: { galX_kly: number; galY_kly: number; galZ_kly: number };
  }
): BlackHoleRecord {
  const coords =
    spec.overrideGalKly ??
    heliocentricGalacticToGalactocentricKly(spec.galLonDeg, spec.galLatDeg, spec.distanceLy);
  const { overrideGalKly: _ignored, ...rest } = spec;
  return {
    ...rest,
    scope: 'milky-way',
    ...coords,
  };
}

export const BLACK_HOLES_CATALOG: BlackHoleRecord[] = [
  makeMilkyWayBH({
    id: 'bh-gaia-bh21',
    name: 'Gaia BH21',
    designation: 'ESA Gaia DR4 · Dormant BH + White Dwarf',
    category: 'dormant-stellar',
    categoryLabel: 'Dormant Stellar BH',
    massSolar: 10,
    massLabel: '~10 M☉',
    distanceLy: 650,
    distanceLabel: '~650 ly',
    constellation: 'Local Orion Spur',
    galLonDeg: 118.0,
    galLatDeg: 12.5,
    discoveryMethod: 'ESA Gaia DR4 Astrometry',
    yearLabel: '2026 (DR4)',
    environmentLabel: '~0.37 M☉ white dwarf companion · 172.8 d orbit',
    colorHex: '#fb923c',
    highlights:
      'One of the closest confirmed dormant black holes to Earth and the first verified black hole + white dwarf binary system revealed in ESA Gaia DR4 astrometry.',
    publicDomainSource: 'ESA Gaia DR4 · CC BY-NC 3.0 IGO · Credit: ESA, Gaia DPAC',
  }),
  makeMilkyWayBH({
    id: 'bh-gaia-bh1',
    name: 'Gaia BH1',
    designation: 'Gaia DR3 4373465352415301632',
    category: 'dormant-stellar',
    categoryLabel: 'Dormant Stellar BH',
    massSolar: 9.62,
    massLabel: '9.62 M☉',
    distanceLy: 1560,
    distanceLabel: '1,560 ly',
    constellation: 'Ophiuchus',
    galLonDeg: 22.63,
    galLatDeg: 18.05,
    discoveryMethod: 'ESA Gaia DR3/DR4 Astrometry',
    yearLabel: '2022 · DR4 Refined',
    environmentLabel: 'Sun-like G-type companion · 185.6 d orbit',
    colorHex: '#f59e0b',
    highlights:
      'Landmark dormant stellar-mass black hole orbited by a Sun-like star at ~1.4 AU without X-ray accretion, proving quiet black holes populate the solar neighborhood.',
    publicDomainSource: 'ESA Gaia DR3/DR4 & NOIRLab Gemini (Open Science)',
  }),
  makeMilkyWayBH({
    id: 'bh-gaia-bh3',
    name: 'Gaia BH3',
    designation: 'Gaia DR3 4318465066420528000',
    category: 'dormant-stellar',
    categoryLabel: 'Dormant Stellar BH',
    massSolar: 31.0,
    massLabel: '~31 M☉ (DR4)',
    distanceLy: 1926,
    distanceLabel: '1,926 ly',
    constellation: 'Aquila',
    galLonDeg: 45.7,
    galLatDeg: -3.5,
    discoveryMethod: 'ESA Gaia DR3/DR4 Astrometry',
    yearLabel: '2024 · DR4 Refined',
    environmentLabel: 'Metal-poor halo giant · 11.6 yr retrograde orbit',
    colorHex: '#fbbf24',
    highlights:
      'Massive dormant stellar-origin black hole in the retrograde ED-2 halo stream; its companion’s low metallicity confirms heavy black holes form from metal-poor early stars.',
    publicDomainSource: 'ESA Gaia DR4 & ESO VLT UVES (Open Data)',
  }),
  makeMilkyWayBH({
    id: 'bh-gaia-bh4',
    name: 'Gaia BH4',
    designation: 'ESA Gaia DR4 · Short-Period BH Binary',
    category: 'xray-binary',
    categoryLabel: 'Compact X-Ray Binary',
    massSolar: 9.0,
    massLabel: '~9.0 M☉ (DR4)',
    distanceLy: 2600,
    distanceLabel: '~2,600 ly',
    constellation: 'Orion Spur',
    galLonDeg: 188.5,
    galLatDeg: -6.2,
    discoveryMethod: 'ESA Gaia DR4 Astrometry & X-Ray Follow-up',
    yearLabel: '2026 (DR4)',
    environmentLabel: 'Tight 1.88-day orbit · Low-level unexplained X-ray emission',
    colorHex: '#38bdf8',
    highlights:
      'Revealed in ESA Gaia DR4 (Dec 2026): a ~9 M☉ black hole in a remarkably tight 1.88-day binary exhibiting puzzling faint X-ray emission without classic Roche-lobe overflow.',
    publicDomainSource: 'ESA Gaia Data Release 4 (Open Data)',
  }),
  makeMilkyWayBH({
    id: 'bh-gaia-bh2',
    name: 'Gaia BH2',
    designation: 'Gaia DR3 5870569352746779008',
    category: 'dormant-stellar',
    categoryLabel: 'Dormant Stellar BH',
    massSolar: 8.94,
    massLabel: '8.94 M☉',
    distanceLy: 3800,
    distanceLabel: '3,800 ly',
    constellation: 'Centaurus',
    galLonDeg: 310.7,
    galLatDeg: 2.5,
    discoveryMethod: 'ESA Gaia DR3/DR4 Astrometry',
    yearLabel: '2023',
    environmentLabel: 'Red giant companion · 1,277 d wide orbit',
    colorHex: '#f59e0b',
    highlights:
      'Quiet black hole paired with an alpha-enriched red giant in a wide 3.5-year orbit; NASA Chandra confirmed no detectable X-ray emission.',
    publicDomainSource: 'ESA Gaia DR3/DR4 & NASA Chandra (Public Domain)',
  }),
  makeMilkyWayBH({
    id: 'bh-cygnus-x1',
    name: 'Cygnus X-1',
    designation: 'HDE 226868 · 4U 1956+35',
    category: 'xray-binary',
    categoryLabel: 'Active X-Ray Binary',
    massSolar: 21.2,
    massLabel: '21.2 M☉',
    distanceLy: 7200,
    distanceLabel: '7,200 ly',
    constellation: 'Cygnus',
    galLonDeg: 71.33,
    galLatDeg: 3.07,
    discoveryMethod: 'X-Ray / VLBA Radio Parallax',
    yearLabel: '1964 · VLBA 2021',
    environmentLabel: 'O9.7 supergiant donor · 5.6 d orbit · Spin a* > 0.9985',
    colorHex: '#38bdf8',
    highlights:
      'First cosmic source widely accepted as a black hole; feeds on the stellar wind of a blue supergiant and spins near the theoretical relativistic maximum.',
    publicDomainSource: 'NASA Chandra / IXPE & NRAO VLBA (Public Domain)',
  }),
  makeMilkyWayBH({
    id: 'bh-v404-cygni',
    name: 'V404 Cygni',
    designation: 'GS 2023+338 · Microquasar Triple',
    category: 'xray-binary',
    categoryLabel: 'Active X-Ray Binary',
    massSolar: 9.0,
    massLabel: '9.0 M☉',
    distanceLy: 7800,
    distanceLabel: '7,800 ly',
    constellation: 'Cygnus',
    galLonDeg: 73.12,
    galLatDeg: -2.09,
    discoveryMethod: 'VLBA Parallax & Gaia Astrometry',
    yearLabel: '1989 · Triple 2024',
    environmentLabel: 'K-type inner donor + outer tertiary star at ~3,500 AU',
    colorHex: '#60a5fa',
    highlights:
      'First confirmed black hole triple system (Nature 2024): the fragile wide third star implies V404 Cygni formed via gentle direct collapse without a violent supernova kick.',
    publicDomainSource: 'NASA Chandra / ESA Gaia / VLBA (Public Domain)',
  }),
  makeMilkyWayBH({
    id: 'bh-gaia-bh15',
    name: 'Gaia BH15',
    designation: 'ESA Gaia DR4 · Heavy Dormant BH',
    category: 'dormant-stellar',
    categoryLabel: 'Dormant Stellar BH',
    massSolar: 37.4,
    massLabel: '37.4 M☉',
    distanceLy: 9000,
    distanceLabel: '~9,000 ly',
    constellation: 'Sagittarius',
    galLonDeg: 12.0,
    galLatDeg: -4.5,
    discoveryMethod: 'ESA Gaia DR4 Astrometry',
    yearLabel: '2026 (DR4)',
    environmentLabel: '0.8 M☉ metal-poor giant · 7.18 yr orbit',
    colorHex: '#f97316',
    highlights:
      'Heaviest confirmed dormant stellar-origin black hole in the Milky Way (surpassing Gaia BH3), bridging Galactic black holes toward LIGO/Virgo gravitational-wave masses.',
    publicDomainSource: 'ESA Gaia Data Release 4 (Open Data)',
  }),
  makeMilkyWayBH({
    id: 'bh-omega-cen',
    name: 'Omega Centauri IMBH',
    designation: 'NGC 5139 Core Candidate',
    category: 'intermediate-mass',
    categoryLabel: 'Intermediate-Mass BH',
    massSolar: 8200,
    massLabel: '≥ 8,200 M☉',
    distanceLy: 17100,
    distanceLabel: '17,100 ly',
    constellation: 'Centaurus',
    galLonDeg: 309.1,
    galLatDeg: 14.97,
    overrideGalKly: { galX_kly: -16.8, galY_kly: 4.4, galZ_kly: -12.9 },
    linkedLandmarkId: 'mw-omega-cen',
    discoveryMethod: 'NASA/ESA Hubble 20-Yr Proper Motions',
    yearLabel: '2024',
    environmentLabel: '7 hyper-velocity bound core stars inside stripped dwarf nucleus',
    colorHex: '#c084fc',
    highlights:
      'Strongest dynamical evidence for a "missing-link" intermediate-mass black hole in the Milky Way halo, likely the remnant core of an accreted dwarf galaxy.',
    publicDomainSource: 'NASA / ESA Hubble Space Telescope (Public Domain)',
  }),
  makeMilkyWayBH({
    id: 'bh-sgr-a',
    name: 'Sagittarius A*',
    designation: 'Sgr A* · Milky Way SMBH',
    category: 'supermassive',
    categoryLabel: 'Supermassive BH',
    massSolar: 4_300_000,
    massLabel: '4.30 × 10⁶ M☉',
    distanceLy: 26996,
    distanceLabel: '26,996 ly',
    constellation: 'Sagittarius',
    galLonDeg: 0,
    galLatDeg: 0,
    overrideGalKly: { galX_kly: 0, galY_kly: 0, galZ_kly: 0 },
    linkedLandmarkId: 'mw-sgr-a',
    discoveryMethod: 'Event Horizon Telescope & VLTI GRAVITY',
    yearLabel: '2022 EHT · 2024 Polarized',
    environmentLabel: 'S-star cluster (S2 16-yr orbit) · Magnetized accretion ring',
    colorHex: '#fbbf24',
    highlights:
      'Our galaxy’s central supermassive black hole; EHT polarized imaging (2024) revealed organized spiraling magnetic fields threading the photon ring.',
    publicDomainSource: 'Event Horizon Telescope & ESO VLTI GRAVITY (Open Science)',
    viewingInclinationDeg: 25,
    viewingInclinationLabel: '25° (model-favoured)',
    ehtImage: {
      localImageUrl: '/textures/eht/sgra-eht.jpg',
      imageUrl: 'https://cdn.eso.org/images/screen/eso2208-eht-mwa.jpg',
      sourcePageUrl: 'https://www.eso.org/public/images/eso2208-eht-mwa/',
      measuredRingUas: '51.8 ± 2.3 µas (EHT 2022)',
      measuredRingShort: '51.8 ± 2.3 µas (EHT 2022)',
      fieldOfViewUas: 130,
      credit: 'EHT Collaboration',
      license: 'CC BY 4.0',
      caption:
        'First direct Event Horizon Telescope 1.3 mm radio image of Sagittarius A* (2022), showing a glowing emission ring surrounding the central dark shadow.',
    },
  }),
  // --- Extragalactic Supermassive Black Holes (linked to Neighbor Galaxies) ---
  {
    id: 'bh-m31',
    name: 'M31* (Andromeda Core)',
    designation: 'NGC 224 Central SMBH',
    category: 'supermassive',
    categoryLabel: 'Supermassive BH',
    scope: 'extragalactic',
    massSolar: 140_000_000,
    massLabel: '1.4 × 10⁸ M☉',
    distanceLy: 2_537_000,
    distanceLabel: '2.54 Mly',
    constellation: 'Andromeda',
    galLonDeg: 121.17,
    galLatDeg: -21.57,
    galX_kly: 0,
    galY_kly: 0,
    galZ_kly: 0,
    hostGalaxyId: 'gal-andromeda',
    discoveryMethod: 'NASA/ESA Hubble Nuclear Stellar Kinematics',
    yearLabel: '2005 · HST Refined',
    environmentLabel: 'Eccentric nuclear star disk (P1/P2/P3 blue star cluster)',
    colorHex: '#a5b4fc',
    highlights:
      'Over 30× more massive than Sagittarius A*; sits quiescently inside Andromeda’s double-peaked eccentric nuclear star cluster.',
    publicDomainSource: 'NASA / ESA Hubble Space Telescope (Public Domain)',
  },
  {
    id: 'bh-cen-a',
    name: 'Centaurus A SMBH',
    designation: 'NGC 5128 Active Galactic Nucleus',
    category: 'supermassive',
    categoryLabel: 'Supermassive BH',
    scope: 'extragalactic',
    massSolar: 55_000_000,
    massLabel: '5.5 × 10⁷ M☉',
    distanceLy: 12_400_000,
    distanceLabel: '12.4 Mly',
    constellation: 'Centaurus',
    galLonDeg: 309.52,
    galLatDeg: 19.42,
    galX_kly: 0,
    galY_kly: 0,
    galZ_kly: 0,
    hostGalaxyId: 'gal-cena',
    discoveryMethod: 'Event Horizon Telescope & ALMA',
    yearLabel: '2021 EHT Jet',
    environmentLabel: 'Edge-brightened relativistic plasma jets & merger dust lane',
    colorHex: '#f59e0b',
    highlights:
      'Closest active radio galaxy nucleus; EHT imaged its collimated jet down to sub-light-day scales near the launch region.',
    publicDomainSource: 'Event Horizon Telescope & ALMA / NASA Chandra (Open Science)',
  },
  {
    id: 'bh-m106',
    name: 'M106* (NGC 4258 Core)',
    designation: 'NGC 4258 Water-Megamaser SMBH',
    category: 'supermassive',
    categoryLabel: 'Supermassive BH',
    scope: 'extragalactic',
    massSolar: 39_000_000,
    massLabel: '3.9 × 10⁷ M☉',
    distanceLy: 24_400_000,
    distanceLabel: '24.4 Mly',
    constellation: 'Canes Venatici',
    galLonDeg: 138.32,
    galLatDeg: 68.84,
    galX_kly: 0,
    galY_kly: 0,
    galZ_kly: 0,
    hostGalaxyId: 'gal-m106',
    discoveryMethod: 'VLBA H₂O Megamaser Disk Astrometry',
    yearLabel: '1995 · Megamaser Anchor',
    environmentLabel: 'Sub-parsec warped Keplerian H₂O maser accretion disk',
    colorHex: '#38bdf8',
    highlights:
      'Gold-standard geometric distance and SMBH mass anchor: water masers orbiting in a thin Keplerian disk pin down a 39 million M☉ black hole to ~1% precision.',
    publicDomainSource: 'NRAO VLBA / Megamaser Cosmology Project & NASA/ESA HST (Public Domain)',
  },
  {
    id: 'bh-m87',
    name: 'M87* (Virgo A)',
    designation: 'Powehi · NGC 4486 Ultramassive BH',
    category: 'supermassive',
    categoryLabel: 'Supermassive BH',
    scope: 'extragalactic',
    massSolar: 6_500_000_000,
    massLabel: '(6.5 ± 0.7) × 10⁹ M☉',
    distanceLy: 54_794_000,
    distanceLabel: '16.8 Mpc (~54.8 Mly)',
    constellation: 'Virgo',
    galLonDeg: 283.78,
    galLatDeg: 74.49,
    galX_kly: 0,
    galY_kly: 0,
    galZ_kly: 0,
    hostGalaxyId: 'gal-m87',
    discoveryMethod: 'Event Horizon Telescope VLBI',
    yearLabel: '2019 · 2025 Multi-Epoch',
    environmentLabel: '5,000-ly relativistic plasma jet · Shadow larger than Solar System',
    colorHex: '#f59e0b',
    highlights:
      'First black hole shadow ever directly imaged; its Schwarzschild radius (~128 AU) exceeds the entire Solar System heliopause.',
    publicDomainSource: 'Event Horizon Telescope & NASA Chandra (Open Science)',
    viewingInclinationDeg: 17,
    viewingInclinationLabel: '17° from jet direction',
    newsLine:
      'EHT 2017, 2018 & 2021 observations show the ring size stayed steady at 43.9 ± 0.6 µas (A&A, Dec 2025) while the magnetic-field pattern flipped direction, and 2021 data gave the first EHT view of the jet’s base (Sep 2025).',
    ehtImage: {
      localImageUrl: '/textures/eht/m87-eht.jpg',
      imageUrl: 'https://cdn.eso.org/images/screen/eso1907a.jpg',
      sourcePageUrl: 'https://www.eso.org/public/images/eso1907a/',
      measuredRingUas: '43.9 ± 0.6 µas (2017–2021 steady, A&A Dec 2025; 42 ± 3 µas in 2017)',
      measuredRingShort: '43.9 ± 0.6 µas (2017–2021; 42 ± 3 µas in 2017)',
      fieldOfViewUas: 100,
      credit: 'EHT Collaboration',
      license: 'CC BY 4.0',
      caption:
        'Event Horizon Telescope 1.3 mm radio image of M87* (2017 epoch shown), with multi-year 2017/2018/2021 data confirming a steady ring diameter around the 6.5-billion-solar-mass shadow.',
    },
  },
  {
    id: 'bh-fornax-a',
    name: 'Fornax A* (NGC 1316)',
    designation: 'NGC 1316 Post-Merger Radio SMBH',
    category: 'supermassive',
    categoryLabel: 'Supermassive BH',
    scope: 'extragalactic',
    massSolar: 150_000_000,
    massLabel: '1.5 × 10⁸ M☉',
    distanceLy: 62_000_000,
    distanceLabel: '62.0 Mly',
    constellation: 'Fornax',
    galLonDeg: 240.16,
    galLatDeg: -56.69,
    galX_kly: 0,
    galY_kly: 0,
    galZ_kly: 0,
    hostGalaxyId: 'gal-ngc1316',
    discoveryMethod: 'HST/VLT Stellar Kinematics & Radio VLBI',
    yearLabel: '2009 · MeerKAT/ALMA',
    environmentLabel: 'Giant S-shaped twin radio lobes fed by spiral-galaxy merger',
    colorHex: '#fb923c',
    highlights:
      'Fourth-brightest radio source in the sky; giant magnetized lobes span over 1 million light-years around this dust-laced Fornax Cluster merger remnant.',
    publicDomainSource: 'NASA/ESA Hubble · ESO VLT · ALMA / MeerKAT (Open Science)',
  },
];

export const MILKY_WAY_BLACK_HOLES = BLACK_HOLES_CATALOG.filter((bh) => bh.scope === 'milky-way');
export const EXTRAGALACTIC_BLACK_HOLES = BLACK_HOLES_CATALOG.filter(
  (bh) => bh.scope === 'extragalactic'
);

export function getMilkyWayBlackHoleScenePosition(bh: BlackHoleRecord): {
  x: number;
  y: number;
  z: number;
} {
  return {
    x: mapMilkyWayKlyToScene(bh.galX_kly),
    y: mapMilkyWayKlyToScene(bh.galY_kly),
    z: mapMilkyWayKlyToScene(bh.galZ_kly),
  };
}

export function getExtragalacticBlackHoleByHostGalaxyId(
  galaxyId: string | null | undefined
): BlackHoleRecord | null {
  if (!galaxyId) return null;
  return EXTRAGALACTIC_BLACK_HOLES.find((bh) => bh.hostGalaxyId === galaxyId) ?? null;
}
