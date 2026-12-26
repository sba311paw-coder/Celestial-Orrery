export type PhoneBannerId =
  | 'phasing'
  | 'eccentricity'
  | 'lagrangePath'
  | 'haloOrbits'
  | 'albedoMaps'
  | 'sunEarthLagrange'
  | 'tidalForces'
  | 'collisionProximity'
  | 'resonanceMap'
  | 'lightTravelDelay'
  | 'velocityVectors'
  | 'vrEnvironment'
  | 'constellations'
  | 'celestialSphere'
  | 'hillStability'
  | 'resonances'
  | 'gravityAssist'
  | 'galaxyPosition';

export interface PhoneBannerDescriptor {
  id: PhoneBannerId;
  pillLabel: string;
  title: string;
  borderClassName: string;
  textClassName: string;
  dotColorClassName: string;
  activePillClassName: string;
}

export const PHONE_BANNER_PILL_MIN_HEIGHT_PX = 44;
export const PHONE_BANNER_MAX_HEIGHT_FRACTION = 0.4;

export const PHONE_BANNER_DESCRIPTORS: Readonly<Record<PhoneBannerId, PhoneBannerDescriptor>> = {
  phasing: {
    id: 'phasing',
    pillLabel: 'Phasing',
    title: 'Orbital Phasing',
    borderClassName: 'border-cyan-400/50',
    textClassName: 'text-cyan-200',
    dotColorClassName: 'bg-cyan-400',
    activePillClassName: 'border-cyan-300/80 bg-cyan-500/20 text-cyan-100',
  },
  eccentricity: {
    id: 'eccentricity',
    pillLabel: 'Eccentricity',
    title: 'Orbital Eccentricity',
    borderClassName: 'border-amber-400/45',
    textClassName: 'text-amber-200',
    dotColorClassName: 'bg-amber-400',
    activePillClassName: 'border-amber-300/80 bg-amber-500/20 text-amber-100',
  },
  lagrangePath: {
    id: 'lagrangePath',
    pillLabel: 'Lagrange path',
    title: 'Lagrange Point Path',
    borderClassName: 'border-emerald-400/45',
    textClassName: 'text-emerald-200',
    dotColorClassName: 'bg-emerald-400',
    activePillClassName: 'border-emerald-300/80 bg-emerald-500/20 text-emerald-100',
  },
  haloOrbits: {
    id: 'haloOrbits',
    pillLabel: 'Halo orbits',
    title: 'Halo Orbits',
    borderClassName: 'border-amber-400/45',
    textClassName: 'text-amber-200',
    dotColorClassName: 'bg-amber-400',
    activePillClassName: 'border-amber-300/80 bg-amber-500/20 text-amber-100',
  },
  albedoMaps: {
    id: 'albedoMaps',
    pillLabel: 'Albedo maps',
    title: 'Real Planetary Albedo Maps',
    borderClassName: 'border-emerald-400/45',
    textClassName: 'text-emerald-200',
    dotColorClassName: 'bg-emerald-400',
    activePillClassName: 'border-emerald-300/80 bg-emerald-500/20 text-emerald-100',
  },
  sunEarthLagrange: {
    id: 'sunEarthLagrange',
    pillLabel: 'L1–L5',
    title: 'Sun–Earth L1–L5',
    borderClassName: 'border-teal-400/45',
    textClassName: 'text-teal-200',
    dotColorClassName: 'bg-teal-400',
    activePillClassName: 'border-teal-300/80 bg-teal-500/20 text-teal-100',
  },
  tidalForces: {
    id: 'tidalForces',
    pillLabel: 'Tidal forces',
    title: 'Tidal Forces',
    borderClassName: 'border-fuchsia-400/50',
    textClassName: 'text-fuchsia-200',
    dotColorClassName: 'bg-fuchsia-400',
    activePillClassName: 'border-fuchsia-300/80 bg-fuchsia-500/20 text-fuchsia-100',
  },
  collisionProximity: {
    id: 'collisionProximity',
    pillLabel: 'Proximity',
    title: 'Collision Proximity',
    borderClassName: 'border-rose-400/50',
    textClassName: 'text-rose-200',
    dotColorClassName: 'bg-rose-400',
    activePillClassName: 'border-rose-300/80 bg-rose-500/20 text-rose-100',
  },
  resonanceMap: {
    id: 'resonanceMap',
    pillLabel: 'Resonance map',
    title: 'Resonance Map',
    borderClassName: 'border-emerald-400/45',
    textClassName: 'text-emerald-200',
    dotColorClassName: 'bg-emerald-400',
    activePillClassName: 'border-emerald-300/80 bg-emerald-500/20 text-emerald-100',
  },
  lightTravelDelay: {
    id: 'lightTravelDelay',
    pillLabel: 'Light delay',
    title: 'Light-Travel Delay',
    borderClassName: 'border-amber-400/50',
    textClassName: 'text-amber-300',
    dotColorClassName: 'bg-amber-400',
    activePillClassName: 'border-amber-300/80 bg-amber-500/20 text-amber-100',
  },
  velocityVectors: {
    id: 'velocityVectors',
    pillLabel: 'Velocity',
    title: 'Orbital Velocity Field',
    borderClassName: 'border-teal-400/45',
    textClassName: 'text-teal-200',
    dotColorClassName: 'bg-teal-400',
    activePillClassName: 'border-teal-300/80 bg-teal-500/20 text-teal-100',
  },
  vrEnvironment: {
    id: 'vrEnvironment',
    pillLabel: 'VR office',
    title: 'VR Celestial Office',
    borderClassName: 'border-violet-400/40',
    textClassName: 'text-violet-200',
    dotColorClassName: 'bg-violet-400',
    activePillClassName: 'border-violet-300/80 bg-violet-500/20 text-violet-100',
  },
  constellations: {
    id: 'constellations',
    pillLabel: 'Constellations',
    title: 'Night Sky Constellations',
    borderClassName: 'border-indigo-400/40',
    textClassName: 'text-indigo-200',
    dotColorClassName: 'bg-indigo-400',
    activePillClassName: 'border-indigo-300/80 bg-indigo-500/20 text-indigo-100',
  },
  celestialSphere: {
    id: 'celestialSphere',
    pillLabel: 'Sky grid',
    title: 'Celestial Sphere J2000',
    borderClassName: 'border-sky-400/40',
    textClassName: 'text-sky-200',
    dotColorClassName: 'bg-sky-400',
    activePillClassName: 'border-sky-300/80 bg-sky-500/20 text-sky-100',
  },
  hillStability: {
    id: 'hillStability',
    pillLabel: 'Hill stability',
    title: 'Hill Stability',
    borderClassName: 'border-sky-400/45',
    textClassName: 'text-sky-200',
    dotColorClassName: 'bg-sky-400',
    activePillClassName: 'border-sky-300/80 bg-sky-500/20 text-sky-100',
  },
  resonances: {
    id: 'resonances',
    pillLabel: 'Resonances',
    title: 'Active Resonances',
    borderClassName: 'border-amber-400/55',
    textClassName: 'text-amber-200',
    dotColorClassName: 'bg-amber-400',
    activePillClassName: 'border-amber-300/80 bg-amber-500/20 text-amber-100',
  },
  gravityAssist: {
    id: 'gravityAssist',
    pillLabel: 'Gravity assist',
    title: 'Gravity Assist Paths',
    borderClassName: 'border-emerald-400/45',
    textClassName: 'text-emerald-200',
    dotColorClassName: 'bg-emerald-400',
    activePillClassName: 'border-emerald-300/80 bg-emerald-500/20 text-emerald-100',
  },
  galaxyPosition: {
    id: 'galaxyPosition',
    pillLabel: 'Galaxy pos',
    title: 'Galaxy Position Mode',
    borderClassName: 'border-violet-400/55',
    textClassName: 'text-violet-200',
    dotColorClassName: 'bg-violet-400',
    activePillClassName: 'border-violet-300/80 bg-violet-500/20 text-violet-100',
  },
};

export interface PhoneBannerStackInput {
  activeIds: readonly PhoneBannerId[];
  expandedId: PhoneBannerId | null;
  phoneCardOpen?: boolean;
}

export interface PhoneBannerStackResult {
  activeIds: PhoneBannerId[];
  expandedId: PhoneBannerId | null;
  pillIds: PhoneBannerId[];
}

/**
 * Resolves the phone top-banner stack:
 * - On phones, all active study-layer banners appear as compact 44 px pills in one scrollable row.
 * - At most one banner is expanded at a time.
 * - Banners start collapsed (expandedId === null) and never auto-expand while a planet card is open.
 */
export function resolvePhoneBannerStack({
  activeIds,
  expandedId,
  phoneCardOpen = false,
}: PhoneBannerStackInput): PhoneBannerStackResult {
  const seen = new Set<PhoneBannerId>();
  const deduped: PhoneBannerId[] = [];
  for (const id of activeIds) {
    if (!seen.has(id)) {
      seen.add(id);
      deduped.push(id);
    }
  }

  const validExpanded =
    !phoneCardOpen && expandedId !== null && seen.has(expandedId) ? expandedId : null;

  return {
    activeIds: deduped,
    expandedId: validExpanded,
    pillIds: deduped,
  };
}

/**
 * Tapping an inactive pill expands it (collapsing any previously expanded banner);
 * tapping the active pill collapses it back to its pill.
 */
export function togglePhoneBannerExpanded(
  currentExpandedId: PhoneBannerId | null,
  targetId: PhoneBannerId
): PhoneBannerId | null {
  return currentExpandedId === targetId ? null : targetId;
}

/**
 * Caps an expanded phone banner at 40% of the viewport height so the 3D view stays clear below it.
 */
export function computePhoneBannerMaxHeightPx(viewportHeightPx: number): number {
  const safeH =
    Number.isFinite(viewportHeightPx) && viewportHeightPx > 0 ? viewportHeightPx : 844;
  return Math.max(88, Math.floor(safeH * PHONE_BANNER_MAX_HEIGHT_FRACTION));
}

/**
 * A phone opening screen (nothing selected) and a phone planet view show no layer chip at all,
 * upright or sideways.
 * Layers stay in More > Layers and Look; asking there for Phasing brings its chip back.
 * The galaxy position chip is a view reset, not a layer, so it stays.
 */
export function filterOpeningScreenBannerIds(
  ids: readonly PhoneBannerId[],
  state: {
    isPhone?: boolean;
    isUprightPhone: boolean;
    hasSelection: boolean;
    isPlanetView?: boolean;
    phasingRevealed: boolean;
  }
): PhoneBannerId[] {
  const isPhone = state.isPhone || state.isUprightPhone;
  if (!isPhone || (state.hasSelection && !state.isPlanetView)) return [...ids];
  return ids.filter((id) => id === 'galaxyPosition' || (id === 'phasing' && state.phasingRevealed));
}
