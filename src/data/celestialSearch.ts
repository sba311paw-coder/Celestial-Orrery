import {
  MILKY_WAY_LANDMARKS,
  NEIGHBOR_GALAXIES_CATALOG,
} from './galacticCatalog';
import {
  NASA_SPACECRAFT_ASSETS,
  NasaSpacecraftId,
} from './nasa3dResources';
import { StarSystemData } from './systems';

export type CelestialSearchKind =
  | 'spacecraft'
  | 'planet'
  | 'moon'
  | 'star'
  | 'system'
  | 'galaxy'
  | 'landmark';

export interface CelestialSearchItem {
  id: string;
  kind: CelestialSearchKind;
  name: string;
  subtitle: string;
  badge: string;
  colorHex: string;
  searchText: string;
  /** Optional lowercase search aliases (e.g. "moon", "the moon", "earth's moon" for Luna) */
  aliases?: string[];
  /** Target routing payloads */
  systemId?: string;
  bodyId?: string;
  moonId?: string;
  spacecraftId?: NasaSpacecraftId | 'voyager-1' | 'voyager-2';
  galaxyId?: string;
  landmarkId?: string;
}

const SPACECRAFT_EXTRA_KEYWORDS: Readonly<Record<string, string>> = {
  hubble: 'hst space telescope nasa leo earth observatory mirror',
  jwst: 'james webb space telescope infrared l2 lagrange gold mirror nasa',
  roman:
    'nancy grace roman space telescope ngrst wfirst l2 lagrange wide field coronagraph carina nebula milky way 2026 falcon heavy nasa',
  dscovr: 'deep space climate observatory triana l1 lagrange solar wind nasa',
  'parker-solar-probe': 'psp sun corona solar probe fastest spacecraft nasa',
  tess: 'transiting exoplanet survey satellite earth orbit nasa telescope',
  kepler: 'kepler space telescope exoplanet hunter heliocentric nasa',
  juno: 'juno jupiter polar orbiter nasa spacecraft',
  'cassini-huygens': 'cassini huygens saturn rings titan orbiter nasa esa',
  'voyager-1': 'voyager 1 interstellar probe pale blue dot heliopause nasa jpl',
  'voyager-2': 'voyager 2 interstellar probe grand tour heliopause nasa jpl',
};

const KIND_PRIORITY: Readonly<Record<CelestialSearchKind, number>> = {
  spacecraft: 0,
  planet: 1,
  star: 2,
  system: 3,
  moon: 4,
  galaxy: 5,
  landmark: 6,
};

/**
 * Builds a unified searchable catalog of every major celestial destination in the Orrery:
 * NASA 3D spacecraft (Hubble, JWST, Roman, DSCOVR, Parker, TESS, Kepler, Juno, Cassini, Voyager 1 & 2),
 * star systems, host stars, planets, moons, galaxies, and Milky Way deep-space landmarks.
 */
export function buildCelestialSearchItems(
  systems: ReadonlyArray<StarSystemData>
): CelestialSearchItem[] {
  const items: CelestialSearchItem[] = [];

  // 1. NASA 3D Spacecraft Fleet (Hubble, JWST, Roman, DSCOVR, Parker, TESS, Kepler, Juno, Cassini)
  for (const asset of Object.values(NASA_SPACECRAFT_ASSETS)) {
    if (asset.id === 'voyager-probe') continue;
    const hostLabel =
      asset.hostType === 'lagrange'
        ? `Sun–Earth ${asset.hostId}`
        : asset.hostId === 'sol'
          ? 'Sol'
          : asset.hostId.charAt(0).toUpperCase() + asset.hostId.slice(1);
    const extras = SPACECRAFT_EXTRA_KEYWORDS[asset.id] ?? '';
    items.push({
      id: `spacecraft:${asset.id}`,
      kind: 'spacecraft',
      name: asset.name,
      subtitle: `${hostLabel} · ${asset.orbitDescription}`,
      badge: asset.modelSourceLabel ?? (asset.procedural ? 'Simplified model' : 'NASA 3D'),
      colorHex: asset.colorHex,
      searchText: `${asset.name} ${asset.shortLabel} ${asset.orbitDescription} ${asset.hostId} ${extras}`.toLowerCase(),
      systemId: 'solar',
      spacecraftId: asset.id,
    });
  }

  // Dedicated Voyager 1 & Voyager 2 entries
  items.push(
    {
      id: 'spacecraft:voyager-1',
      kind: 'spacecraft',
      name: 'Voyager 1',
      subtitle: 'Interstellar Space · Hyperbolic Escape (>165 AU)',
      badge: 'NASA 3D',
      colorHex: '#fbbf24',
      searchText: `voyager 1 interstellar probe ${SPACECRAFT_EXTRA_KEYWORDS['voyager-1']}`,
      systemId: 'solar',
      spacecraftId: 'voyager-1',
    },
    {
      id: 'spacecraft:voyager-2',
      kind: 'spacecraft',
      name: 'Voyager 2',
      subtitle: 'Interstellar Space · Grand Tour Escape (>138 AU)',
      badge: 'NASA 3D',
      colorHex: '#38bdf8',
      searchText: `voyager 2 interstellar probe ${SPACECRAFT_EXTRA_KEYWORDS['voyager-2']}`,
      systemId: 'solar',
      spacecraftId: 'voyager-2',
    }
  );

  // 2. Star Systems, Host Stars, Planets, and Moons
  for (const sys of systems) {
    const spectral = sys.star.spectralOrClass ?? '';
    items.push({
      id: `system:${sys.id}`,
      kind: 'system',
      name: sys.name,
      subtitle: `${spectral} · ${sys.planets.length} worlds`,
      badge: 'System',
      colorHex: sys.star.swatchColor,
      searchText: `${sys.name} ${sys.shortLabel} ${spectral} ${sys.star.name} star system`.toLowerCase(),
      systemId: sys.id,
    });

    items.push({
      id: `star:${sys.id}:${sys.star.id}`,
      kind: 'star',
      name: sys.star.name,
      subtitle: `${sys.shortLabel} · ${spectral}`,
      badge: 'Star',
      colorHex: sys.star.swatchColor,
      searchText: `${sys.star.name} ${sys.shortLabel} ${spectral} star host sun`.toLowerCase(),
      systemId: sys.id,
      bodyId: sys.star.id,
    });

    for (const planet of sys.planets) {
      const hzTag = planet.inHabitableZone ? ' · Habitable Zone' : '';
      const planetTypeLabel = planet.spectralOrClass || planet.kind;
      items.push({
        id: `planet:${sys.id}:${planet.id}`,
        kind: 'planet',
        name: planet.name,
        subtitle: `${sys.shortLabel} · ${planetTypeLabel}${hzTag}`,
        badge: planet.inHabitableZone ? 'HZ Planet' : 'Planet',
        colorHex: planet.swatchColor,
        searchText: `${planet.name} ${planetTypeLabel} ${planet.designation} ${sys.shortLabel} ${sys.name} ${planet.inHabitableZone ? 'habitable hz' : ''}`.toLowerCase(),
        systemId: sys.id,
        bodyId: planet.id,
      });

      if (planet.moons && planet.moons.length > 0) {
        for (const moon of planet.moons) {
          const isEarthsMoon = moon.id === 'moon';
          const displayName = isEarthsMoon ? 'Luna (the Moon)' : moon.name;
          const aliases = isEarthsMoon
            ? ['moon', 'the moon', "earth's moon", 'earths moon', 'luna']
            : [moon.name.toLowerCase()];
          const aliasText = aliases.join(' ');
          items.push({
            id: `moon:${sys.id}:${planet.id}:${moon.id}`,
            kind: 'moon',
            name: displayName,
            subtitle: `Moon of ${planet.name} · ${sys.shortLabel}`,
            badge: 'Moon',
            colorHex: moon.color,
            searchText: `${displayName} ${aliasText} ${planet.name} moon satellite ${sys.shortLabel}`.toLowerCase(),
            aliases,
            systemId: sys.id,
            bodyId: planet.id,
            moonId: moon.id,
          });
        }
      }
    }
  }

  // 3. Neighboring Galaxies (Andromeda, Triangulum, LMC, Sombrero, etc.)
  for (const gal of NEIGHBOR_GALAXIES_CATALOG) {
    items.push({
      id: `galaxy:${gal.id}`,
      kind: 'galaxy',
      name: gal.name,
      subtitle: `${gal.catalogId} · ${gal.morphology} · ${gal.groupName}`,
      badge: 'Galaxy',
      colorHex: gal.colorHex,
      searchText: `${gal.name} ${gal.catalogId} ${gal.morphology} ${gal.groupName} galaxy`.toLowerCase(),
      galaxyId: gal.id,
    });
  }

  // 4. Milky Way Landmarks (Sagittarius A*, Cassiopeia A, Cygnus Loop, etc.)
  for (const lm of MILKY_WAY_LANDMARKS) {
    const categoryLabel = lm.category.replace(/-/g, ' ');
    items.push({
      id: `landmark:${lm.id}`,
      kind: 'landmark',
      name: lm.name,
      subtitle: `Milky Way · ${categoryLabel}`,
      badge: 'Deep Space',
      colorHex: lm.colorHex,
      searchText: `${lm.name} ${categoryLabel} milky way nebula supernova black hole`.toLowerCase(),
      landmarkId: lm.id,
    });
  }

  return items;
}

/**
 * Scores and filters celestial search items so exact/prefix matches (like "Hubble", "Mars",
 * "TRAPPIST", "Andromeda") always float cleanly to the top.
 */
function normalizeSearchQuery(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/\s+/g, ' ');
}

export function filterCelestialSearchItems(
  items: ReadonlyArray<CelestialSearchItem>,
  rawQuery: string,
  limit = 14
): CelestialSearchItem[] {
  const q = normalizeSearchQuery(rawQuery);
  if (!q) return [];
  const qNoApos = q.replace(/'/g, '');

  const tokens = q.split(/\s+/).filter(Boolean);
  const scored: Array<{ item: CelestialSearchItem; score: number }> = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const nameLower = item.name.toLowerCase();
    const haystack = item.searchText;
    const haystackNoApos = haystack.replace(/[’']/g, '');

    let allMatch = true;
    for (let t = 0; t < tokens.length; t++) {
      const tok = tokens[t];
      const tokNoApos = tok.replace(/'/g, '');
      if (!haystack.includes(tok) && !haystackNoApos.includes(tokNoApos)) {
        allMatch = false;
        break;
      }
    }
    if (!allMatch) continue;

    const aliases = item.aliases ?? [];
    const exactAlias = aliases.some(
      (a) => a === q || a.replace(/'/g, '') === qNoApos
    );
    const prefixAlias = !exactAlias && aliases.some(
      (a) => a.startsWith(q) || a.replace(/'/g, '').startsWith(qNoApos)
    );
    const containsAlias = !exactAlias && !prefixAlias && aliases.some(
      (a) => a.includes(q) || a.replace(/'/g, '').includes(qNoApos)
    );

    let score = 0;
    if (nameLower === q || exactAlias) {
      score += 1000;
    } else if (nameLower.startsWith(q) || prefixAlias) {
      score += 720;
    } else if (nameLower.includes(q) || containsAlias) {
      score += 520;
    } else if (tokens.every((tok) => nameLower.includes(tok))) {
      score += 420;
    } else {
      score += 220;
    }

    // Slight tie-breaker preference for direct objects (spacecraft, planets, stars, systems)
    score += (7 - KIND_PRIORITY[item.kind]) * 12;

    scored.push({ item, score });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.item.name.localeCompare(b.item.name);
  });

  return scored.slice(0, limit).map((s) => s.item);
}
