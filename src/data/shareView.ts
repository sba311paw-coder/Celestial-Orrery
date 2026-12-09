/**
 * Universal deep-link builder and parser for sharing any Celestial-Orrery view
 * via URL or QR code (Solar System, Exoplanet Systems, Focused Bodies,
 * Galaxy & Milky Way Views, Voyager 1 & 2, Star Cluster, or Celestial Voyage).
 */

import { BLACK_HOLES_CATALOG } from './blackHoles';
import {
  buildVoyageShareUrl,
  CELESTIAL_VOYAGE_STOPS,
  parseVoyageShareParams,
} from './celestialVoyage';
import {
  COSMIC_WEB_NODES,
  CosmicScaleMode,
  MILKY_WAY_LANDMARKS,
  NEIGHBOR_GALAXIES_CATALOG,
} from './galacticCatalog';
import {
  appendOrbitPathParams,
  ORBIT_SHARE_QUERY_KEYS,
  OrbitPathShareState,
  ParsedOrbitPathOverlay,
  parseOrbitPathParams,
} from './orbitPathShare';
import { STAR_SYSTEMS } from './systems';
import { VOYAGER_MISSIONS, VoyagerId } from './voyagerMissions';

export interface ShareableViewSnapshot {
  celestialVoyageActive: boolean;
  voyageStopIndex: number;
  activeSystemId: string;
  focusedBodyId: string | null;
  galaxyView: boolean;
  galaxyScaleMode: CosmicScaleMode;
  selectedGalaxyId: string | null;
  selectedLandmarkId: string | null;
  selectedBlackHoleId: string | null;
  selectedCosmicWebId?: string | null;
  showVoyagerTrajectories: boolean;
  selectedVoyagerId: VoyagerId | null;
  starClusterView: boolean;
  orbitPathState?: OrbitPathShareState;
}

export type ParsedSharedView =
  | { kind: 'none' }
  | { kind: 'voyage'; stopIndex: number; stopId: string }
  | {
      kind: 'galaxy';
      scaleMode: CosmicScaleMode;
      galaxyId: string | null;
      landmarkId: string | null;
      blackHoleId: string | null;
      cosmicWebId?: string | null;
    }
  | { kind: 'voyager'; voyagerId: VoyagerId }
  | { kind: 'cluster'; systemId: string }
  | {
      kind: 'system';
      systemId: string;
      bodyId: string | null;
      orbitPath?: ParsedOrbitPathOverlay;
    };

const SHARE_QUERY_KEYS = [
  'voyage',
  'stop',
  'view',
  'scale',
  'galaxy',
  'landmark',
  'bh',
  'cw',
  'probe',
  'system',
  'body',
  ...ORBIT_SHARE_QUERY_KEYS,
] as const;

export function clearShareQueryParamsFromUrl(href: string): string {
  try {
    const parsed = new URL(href, 'https://celestial-orrery.local');
    for (const key of SHARE_QUERY_KEYS) {
      parsed.searchParams.delete(key);
    }
    return parsed.toString();
  } catch {
    return href.split('?')[0];
  }
}

export function describeSharedView(snapshot: ShareableViewSnapshot): {
  title: string;
  subtitle: string;
  badge: string;
} {
  if (snapshot.celestialVoyageActive) {
    const safeIdx = Math.max(
      0,
      Math.min(CELESTIAL_VOYAGE_STOPS.length - 1, snapshot.voyageStopIndex)
    );
    const stop = CELESTIAL_VOYAGE_STOPS[safeIdx];
    return {
      title: `A Celestial Voyage · ${stop.title}`,
      subtitle: `Stop ${stop.order} of ${CELESTIAL_VOYAGE_STOPS.length} · ${stop.distanceFromEarthLabel}`,
      badge: 'Guided Voyage',
    };
  }

  if (snapshot.galaxyView) {
    if (snapshot.galaxyScaleMode === 'cosmic-web') {
      const cw = snapshot.selectedCosmicWebId
        ? COSMIC_WEB_NODES.find((n) => n.id === snapshot.selectedCosmicWebId)
        : null;
      if (cw) {
        return {
          title: cw.name,
          subtitle: `${cw.categoryLabel} · ${cw.distanceLabel}`,
          badge: 'Cosmic Web View',
        };
      }
      return {
        title: 'Laniakea & Cosmic Web',
        subtitle: 'Cosmicflows-4 Superclusters, Voids & JWST Cosmic Dawn',
        badge: 'Cosmic Web View',
      };
    }

    if (snapshot.galaxyScaleMode === 'local-group') {
      const gal = snapshot.selectedGalaxyId
        ? NEIGHBOR_GALAXIES_CATALOG.find((g) => g.id === snapshot.selectedGalaxyId)
        : null;
      if (gal) {
        return {
          title: gal.name,
          subtitle: `${gal.catalogId} · ${gal.distanceMly.toFixed(2)} Mly`,
          badge: 'Extragalactic View',
        };
      }
      return {
        title: `All ${NEIGHBOR_GALAXIES_CATALOG.length} Galaxies Panorama`,
        subtitle: 'Local Group, Nearby Groups, Fornax & Virgo (140 Mly)',
        badge: 'Extragalactic View',
      };
    }

    const bh = snapshot.selectedBlackHoleId
      ? BLACK_HOLES_CATALOG.find((b) => b.id === snapshot.selectedBlackHoleId)
      : null;
    if (bh) {
      return {
        title: bh.name,
        subtitle: `${bh.categoryLabel} · ${bh.distanceLabel}`,
        badge: 'Milky Way Black Hole',
      };
    }
    const lm = snapshot.selectedLandmarkId
      ? MILKY_WAY_LANDMARKS.find((l) => l.id === snapshot.selectedLandmarkId)
      : null;
    if (lm) {
      return {
        title: lm.name,
        subtitle: `Milky Way Landmark · ${lm.distanceFromSunKly.toFixed(1)} kly from Sol`,
        badge: 'Milky Way (100 kly)',
      };
    }
    return {
      title: 'Milky Way Galaxy',
      subtitle: '100,000 Light-Year Barred Spiral Overview',
      badge: 'Milky Way (100 kly)',
    };
  }

  if (snapshot.showVoyagerTrajectories) {
    const probe =
      VOYAGER_MISSIONS.find((v) => v.id === snapshot.selectedVoyagerId) ?? VOYAGER_MISSIONS[0];
    return {
      title: `${probe.name} Interstellar Mission`,
      subtitle: `Heliopause & Live NASA/JPL Trajectory`,
      badge: 'Interstellar Probe',
    };
  }

  if (snapshot.starClusterView) {
    const sys = STAR_SYSTEMS.find((s) => s.id === snapshot.activeSystemId) ?? STAR_SYSTEMS[0];
    return {
      title: 'Local Star Cluster Neighborhood',
      subtitle: `50+ Nearby Stars · Anchored at ${sys.shortLabel}`,
      badge: 'Star Cluster View',
    };
  }

  const sys = STAR_SYSTEMS.find((s) => s.id === snapshot.activeSystemId) ?? STAR_SYSTEMS[0];
  if (snapshot.focusedBodyId) {
    const body =
      sys.star.id === snapshot.focusedBodyId
        ? sys.star
        : sys.planets.find((p) => p.id === snapshot.focusedBodyId) ?? null;
    if (body) {
      return {
        title: `${body.name} · ${sys.shortLabel}`,
        subtitle: body.designation,
        badge: body.kind === 'star' ? 'Host Star Focus' : 'Planetary Focus',
      };
    }
  }

  return {
    title: sys.name,
    subtitle: `${sys.constellation} · ${sys.planets.length} Orbiting Worlds`,
    badge: 'Orbital Overview',
  };
}

export function buildViewShareUrl(
  baseHref: string,
  snapshot: ShareableViewSnapshot,
  options?: { includeOrbitPath?: boolean }
): string {
  const cleanHref = clearShareQueryParamsFromUrl(baseHref);

  if (snapshot.celestialVoyageActive) {
    const safeIdx = Math.max(
      0,
      Math.min(CELESTIAL_VOYAGE_STOPS.length - 1, snapshot.voyageStopIndex)
    );
    return buildVoyageShareUrl(cleanHref, CELESTIAL_VOYAGE_STOPS[safeIdx].id);
  }

  try {
    const parsed = new URL(cleanHref, 'https://celestial-orrery.local');

    if (snapshot.galaxyView) {
      parsed.searchParams.set('view', 'galaxy');
      parsed.searchParams.set('scale', snapshot.galaxyScaleMode);
      if (snapshot.galaxyScaleMode === 'cosmic-web' && snapshot.selectedCosmicWebId) {
        parsed.searchParams.set('cw', snapshot.selectedCosmicWebId);
      } else if (snapshot.galaxyScaleMode === 'local-group' && snapshot.selectedGalaxyId) {
        parsed.searchParams.set('galaxy', snapshot.selectedGalaxyId);
      } else if (snapshot.galaxyScaleMode === 'milky-way') {
        if (snapshot.selectedBlackHoleId) {
          parsed.searchParams.set('bh', snapshot.selectedBlackHoleId);
        } else if (snapshot.selectedLandmarkId) {
          parsed.searchParams.set('landmark', snapshot.selectedLandmarkId);
        }
      }
      return parsed.toString();
    }

    if (snapshot.showVoyagerTrajectories) {
      parsed.searchParams.set('view', 'voyager');
      parsed.searchParams.set('probe', snapshot.selectedVoyagerId ?? 'voyager-1');
      return parsed.toString();
    }

    if (snapshot.starClusterView) {
      parsed.searchParams.set('view', 'cluster');
      if (snapshot.activeSystemId && snapshot.activeSystemId !== 'solar') {
        parsed.searchParams.set('system', snapshot.activeSystemId);
      }
      return parsed.toString();
    }

    if (options?.includeOrbitPath && snapshot.orbitPathState) {
      appendOrbitPathParams(parsed.searchParams, snapshot.orbitPathState);
      return parsed.toString();
    }

    parsed.searchParams.set('system', snapshot.activeSystemId);
    if (snapshot.focusedBodyId) {
      parsed.searchParams.set('body', snapshot.focusedBodyId);
    }
    return parsed.toString();
  } catch {
    return cleanHref;
  }
}

export function parseSharedViewParams(search: string): ParsedSharedView {
  const voyage = parseVoyageShareParams(search);
  if (voyage.active && voyage.stopId) {
    return {
      kind: 'voyage',
      stopIndex: voyage.stopIndex,
      stopId: voyage.stopId,
    };
  }

  const params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);
  const view = (params.get('view') ?? '').trim().toLowerCase();

  if (view === 'galaxy') {
    const rawScale = (params.get('scale') ?? '').trim().toLowerCase();
    const scaleMode: CosmicScaleMode =
      rawScale === 'cosmic-web'
        ? 'cosmic-web'
        : rawScale === 'local-group'
          ? 'local-group'
          : 'milky-way';
    const rawGalaxy = (params.get('galaxy') ?? '').trim();
    const rawLandmark = (params.get('landmark') ?? '').trim();
    const rawBh = (params.get('bh') ?? '').trim();
    const rawCw = (params.get('cw') ?? '').trim();

    const galaxyId =
      rawGalaxy && NEIGHBOR_GALAXIES_CATALOG.some((g) => g.id === rawGalaxy) ? rawGalaxy : null;
    const landmarkId =
      rawLandmark && MILKY_WAY_LANDMARKS.some((l) => l.id === rawLandmark) ? rawLandmark : null;
    const blackHoleId =
      rawBh && BLACK_HOLES_CATALOG.some((b) => b.id === rawBh) ? rawBh : null;
    const cosmicWebId =
      rawCw && COSMIC_WEB_NODES.some((n) => n.id === rawCw) ? rawCw : null;

    const resolvedScale: CosmicScaleMode = cosmicWebId
      ? 'cosmic-web'
      : galaxyId
        ? 'local-group'
        : scaleMode;

    return {
      kind: 'galaxy',
      scaleMode: resolvedScale,
      galaxyId,
      landmarkId,
      blackHoleId,
      ...(resolvedScale === 'cosmic-web' || cosmicWebId ? { cosmicWebId } : {}),
    };
  }

  if (view === 'voyager') {
    const rawProbe = (params.get('probe') ?? '').trim().toLowerCase();
    const voyagerId: VoyagerId = rawProbe === 'voyager-2' ? 'voyager-2' : 'voyager-1';
    return { kind: 'voyager', voyagerId };
  }

  if (view === 'cluster') {
    const rawSystem = (params.get('system') ?? '').trim();
    const sys = STAR_SYSTEMS.find((s) => s.id === rawSystem);
    return { kind: 'cluster', systemId: sys ? sys.id : 'solar' };
  }

  const rawSystem = (params.get('system') ?? '').trim();
  const rawBody = (params.get('body') ?? '').trim();
  const hasOrbitParams = ORBIT_SHARE_QUERY_KEYS.some((key) => params.has(key));
  if (rawSystem || rawBody || hasOrbitParams) {
    const sys = STAR_SYSTEMS.find((s) => s.id === rawSystem) ?? STAR_SYSTEMS[0];
    let bodyId: string | null = null;
    if (rawBody) {
      if (sys.star.id === rawBody) {
        bodyId = sys.star.id;
      } else {
        const matchedPlanet = sys.planets.find((p) => p.id === rawBody);
        if (matchedPlanet) bodyId = matchedPlanet.id;
      }
    }
    const orbitPath = parseOrbitPathParams(search, sys.id);
    return {
      kind: 'system',
      systemId: sys.id,
      bodyId,
      ...(orbitPath.hasOrbitShareData ? { orbitPath } : {}),
    };
  }

  return { kind: 'none' };
}
