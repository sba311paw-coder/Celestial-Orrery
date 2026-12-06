import {
  CelestialBodyData,
  getSpectralClassFromTemp,
  StarSystemData,
  StellarColorProfile,
} from './systems';

export type DiscoveryPreset = 'earth-like' | 'all-hz' | 'optimistic';
export type StarClassFilter = 'all' | 'G' | 'K' | 'M';
export type HabitabilityTier = 'earth-like' | 'hz-exomoon' | 'hz-edge' | 'outside';

export interface DiscoveryFilters {
  preset: DiscoveryPreset;
  minEsi: number;
  starClass: StarClassFilter;
  currentSystemOnly: boolean;
}

export const DEFAULT_DISCOVERY_FILTERS: DiscoveryFilters = {
  preset: 'earth-like',
  minEsi: 0.5,
  starClass: 'all',
  currentSystemOnly: false,
};

export interface HabitabilityProfile {
  systemId: string;
  systemName: string;
  systemShortLabel: string;
  starSpectralClass: StellarColorProfile['spectralClass'];
  starTempK: number;
  distanceLightYears: number;
  body: CelestialBodyData;
  esi: number;
  insolationEarth: number;
  radiusEarth: number;
  bulkDensityEarth: number;
  escapeVelocityEarth: number;
  isRocky: boolean;
  inConservativeHZ: boolean;
  inOptimisticHZ: boolean;
  hzPositionNorm: number;
  tier: HabitabilityTier;
  tierLabel: string;
}

export interface SystemDiscoverySummary {
  system: StarSystemData;
  starSpectralClass: StellarColorProfile['spectralClass'];
  hzCount: number;
  earthLikeCount: number;
  optimisticCount: number;
  matchingCount: number;
  topCandidate: HabitabilityProfile | null;
  bestEsi: number;
}

export interface DiscoveryCatalog {
  allProfiles: HabitabilityProfile[];
  candidates: HabitabilityProfile[];
  systemSummaries: SystemDiscoverySummary[];
  matchingIdsBySystem: Record<string, Record<string, HabitabilityTier>>;
  esiBySystem: Record<string, Record<string, number>>;
}

const EARTH_RADIUS_KM = 6371.0;
const EARTH_TEMP_K = 288.0;

/**
 * Computes the Earth Similarity Index (ESI) following Schulze-Makuch et al. (2011),
 * combining radius, bulk density, escape velocity, and mean surface temperature.
 */
export function computeEarthSimilarityIndex(body: CelestialBodyData): {
  esi: number;
  radiusEarth: number;
  bulkDensityEarth: number;
  escapeVelocityEarth: number;
} {
  const radiusEarth = Math.max(0.05, body.radiusKm / EARTH_RADIUS_KM);
  const massEarth = Math.max(0.001, body.massEarth);
  const bulkDensityEarth = Math.max(0.05, massEarth / Math.pow(radiusEarth, 3));
  const escapeVelocityEarth = Math.max(0.05, Math.sqrt(massEarth / radiusEarth));
  const tempK = Math.max(20, body.meanTempK);

  const term = (val: number, ref: number, weight: number) =>
    Math.pow(Math.max(0, 1 - Math.abs((val - ref) / (val + ref))), weight / 4);

  const esiRadius = term(radiusEarth, 1.0, 0.57);
  const esiDensity = term(bulkDensityEarth, 1.0, 1.07);
  const esiEscape = term(escapeVelocityEarth, 1.0, 0.7);
  const esiTemp = term(tempK, EARTH_TEMP_K, 5.58);

  const raw = esiRadius * esiDensity * esiEscape * esiTemp;
  const esi = Math.max(0, Math.min(1, Number(raw.toFixed(2))));

  return {
    esi,
    radiusEarth,
    bulkDensityEarth,
    escapeVelocityEarth,
  };
}

/**
 * Checks whether an instantaneous heliocentric distance lies inside the star's habitable zone.
 */
export function isDistanceInHabitableZone(
  system: StarSystemData,
  distanceAU: number
): boolean {
  const [hzIn, hzOut] = system.habitableZoneAU;
  return distanceAU >= hzIn && distanceAU <= hzOut;
}

export function computeHabitabilityProfile(
  system: StarSystemData,
  planet: CelestialBodyData
): HabitabilityProfile {
  const [hzIn, hzOut] = system.habitableZoneAU;
  const hzSpan = Math.max(1e-5, hzOut - hzIn);
  const a = Math.max(1e-5, planet.semiMajorAxisAU);
  const periapsisAU = a * (1 - planet.eccentricity);
  const apoapsisAU = a * (1 + planet.eccentricity);

  const inConservativeHZ =
    Boolean(planet.inHabitableZone) ||
    (a >= hzIn && a <= hzOut) ||
    (periapsisAU <= hzOut && apoapsisAU >= hzIn);

  const optimisticIn = hzIn * 0.84;
  const optimisticOut = hzOut * 1.15;
  const inOptimisticHZ =
    inConservativeHZ || (a >= optimisticIn && a <= optimisticOut);

  const hzPositionNorm = (a - hzIn) / hzSpan;
  const insolationEarth = system.starLuminositySolar / (a * a);
  const isRocky = planet.kind === 'terrestrial' || planet.kind === 'super-earth';
  const { esi, radiusEarth, bulkDensityEarth, escapeVelocityEarth } =
    computeEarthSimilarityIndex(planet);

  const isEarthScaleRocky =
    isRocky && radiusEarth >= 0.5 && radiusEarth <= 1.75 && planet.meanTempK >= 175 && planet.meanTempK <= 335;

  let tier: HabitabilityTier = 'outside';
  let tierLabel = 'Outside HZ';

  if (inConservativeHZ && isEarthScaleRocky) {
    tier = 'earth-like';
    tierLabel = 'Earth-Like HZ';
  } else if (inConservativeHZ) {
    tier = 'hz-exomoon';
    tierLabel = isRocky ? 'HZ Terrestrial' : 'HZ Exomoon Host';
  } else if (inOptimisticHZ && isRocky) {
    tier = 'hz-edge';
    tierLabel = 'HZ Edge Rocky';
  }

  return {
    systemId: system.id,
    systemName: system.name,
    systemShortLabel: system.shortLabel,
    starSpectralClass: getSpectralClassFromTemp(system.starTempK),
    starTempK: system.starTempK,
    distanceLightYears: system.distanceLightYears,
    body: planet,
    esi,
    insolationEarth,
    radiusEarth,
    bulkDensityEarth,
    escapeVelocityEarth,
    isRocky,
    inConservativeHZ,
    inOptimisticHZ,
    hzPositionNorm,
    tier,
    tierLabel,
  };
}

export function matchesDiscoveryFilters(
  profile: HabitabilityProfile,
  filters: DiscoveryFilters,
  activeSystemId?: string
): boolean {
  if (filters.currentSystemOnly && activeSystemId && profile.systemId !== activeSystemId) {
    return false;
  }

  if (filters.starClass !== 'all' && profile.starSpectralClass !== filters.starClass) {
    return false;
  }

  if (filters.preset === 'earth-like') {
    if (profile.tier !== 'earth-like') return false;
    return profile.esi >= filters.minEsi;
  }

  if (filters.preset === 'all-hz') {
    if (profile.tier !== 'earth-like' && profile.tier !== 'hz-exomoon') return false;
    // Allow temperate HZ gas giants (potential exomoon hosts) unless user explicitly raises ESI above 0.55
    if (profile.tier === 'hz-exomoon' && filters.minEsi <= 0.55) {
      return true;
    }
    return profile.esi >= filters.minEsi;
  }

  // 'optimistic': conservative HZ + HZ edge rocky worlds
  if (profile.tier === 'outside') return false;
  if (profile.tier === 'hz-exomoon' && filters.minEsi <= 0.55) {
    return true;
  }
  return profile.esi >= filters.minEsi;
}

export function buildDiscoveryCatalog(
  systems: StarSystemData[],
  filters: DiscoveryFilters,
  activeSystemId: string
): DiscoveryCatalog {
  const allProfiles: HabitabilityProfile[] = [];
  const matchingIdsBySystem: Record<string, Record<string, HabitabilityTier>> = {};
  const esiBySystem: Record<string, Record<string, number>> = {};
  const systemSummaries: SystemDiscoverySummary[] = [];

  for (const sys of systems) {
    const sysMatches: Record<string, HabitabilityTier> = {};
    const sysEsi: Record<string, number> = {};
    const sysProfiles: HabitabilityProfile[] = [];

    for (const planet of sys.planets) {
      const profile = computeHabitabilityProfile(sys, planet);
      allProfiles.push(profile);
      sysProfiles.push(profile);
      sysEsi[planet.id] = profile.esi;

      // For system-level highlighting across all systems, evaluate against preset/ESI/starClass
      // (ignoring currentSystemOnly so users still see which other systems hold candidates)
      const systemLevelFilter: DiscoveryFilters = {
        ...filters,
        currentSystemOnly: false,
      };
      if (matchesDiscoveryFilters(profile, systemLevelFilter)) {
        sysMatches[planet.id] = profile.tier;
      }
    }

    matchingIdsBySystem[sys.id] = sysMatches;
    esiBySystem[sys.id] = sysEsi;

    const matchingProfiles = sysProfiles
      .filter((p) => Boolean(sysMatches[p.body.id]))
      .sort((a, b) => b.esi - a.esi);

    systemSummaries.push({
      system: sys,
      starSpectralClass: getSpectralClassFromTemp(sys.starTempK),
      hzCount: sysProfiles.filter((p) => p.inConservativeHZ).length,
      earthLikeCount: sysProfiles.filter((p) => p.tier === 'earth-like').length,
      optimisticCount: sysProfiles.filter((p) => p.tier !== 'outside').length,
      matchingCount: matchingProfiles.length,
      topCandidate: matchingProfiles[0] ?? null,
      bestEsi: matchingProfiles[0]?.esi ?? 0,
    });
  }

  const candidates = allProfiles
    .filter((profile) => matchesDiscoveryFilters(profile, filters, activeSystemId))
    .sort((a, b) => {
      // Sort by ESI descending, then Earth-like tier first, then distance ascending
      if (b.esi !== a.esi) return b.esi - a.esi;
      if (a.tier !== b.tier) {
        if (a.tier === 'earth-like') return -1;
        if (b.tier === 'earth-like') return 1;
      }
      return a.distanceLightYears - b.distanceLightYears;
    });

  return {
    allProfiles,
    candidates,
    systemSummaries,
    matchingIdsBySystem,
    esiBySystem,
  };
}

export function formatInsolation(insolationEarth: number): string {
  if (insolationEarth >= 10) return `${insolationEarth.toFixed(1)} S⊕`;
  if (insolationEarth >= 0.1) return `${insolationEarth.toFixed(2)} S⊕`;
  return `${insolationEarth.toFixed(3)} S⊕`;
}

export function formatShortCandidateName(name: string): string {
  return name.replace(/\s*\([^)]*\)/g, '');
}
