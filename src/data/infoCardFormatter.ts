/**
 * Single shared info-card formatter used by BOTH the HTML inspector cards
 * (desktop/phone) and the WebXR world-space 3D CanvasTexture info panel.
 *
 * Keeping one formatter guarantees titles, facts, discoveries, status, and
 * sources never drift apart between 2D HUD and immersive VR/AR headsets.
 */

import { NasaSpacecraftAsset } from './nasa3dResources';
import {
  hasInteriorProfileForMoon,
  hasInteriorProfileForPlanet,
  INTERIOR_MODEL_DISCLAIMER,
} from './planetaryInteriorIds';
import type {
  PlanetaryInteriorLayer,
  PlanetaryInteriorProfile,
} from './planetaryInteriors';
import { CelestialBodyData, MoonSpec } from './systems';
import {
  formatDistanceAU,
  formatMass,
  formatPeriod,
  formatRadius,
} from './telemetryFormatters';
import {
  CosmicWebRecord,
  MilkyWayLandmarkRecord,
  NeighborGalaxyRecord,
} from './galacticCatalog';
import { BlackHoleRecord } from './blackHoles';

export interface FormattedInfoCardFact {
  label: string;
  value: string;
}

export type InfoCardActionId =
  | 'close'
  | 'go-inside'
  | 'exit-inside'
  | 'prev-layer'
  | 'next-layer'
  | 'real-size'
  | 'exit-real-size'
  | 'restore-speed'
  | 'prev-page'
  | 'next-page';

export interface FormattedInfoCardAction {
  id: InfoCardActionId;
  label: string;
  accentHex?: string;
}

export interface FormattedInfoCardSection {
  heading: string;
  items: string[];
}

export interface FormattedInfoCard {
  entityKey: string;
  category:
    | 'spacecraft'
    | 'planet'
    | 'moon'
    | 'star'
    | 'interior-layer'
    | 'black-hole'
    | 'galaxy-object';
  title: string;
  subtitle: string;
  accentHex: string;
  summaryLabel?: string;
  summary: string;
  facts: FormattedInfoCardFact[];
  sections: FormattedInfoCardSection[];
  statusLabel?: string;
  statusText?: string;
  statusTone?: 'green' | 'grey' | 'amber';
  footerCredit?: string;
  sources?: string[];
  actions: FormattedInfoCardAction[];
}

export function formatSpacecraftInfoCard(
  asset: NasaSpacecraftAsset,
  options?: {
    inRealSize?: boolean;
    timeSlowedNotice?: string | null;
    followNotice?: string | null;
  }
): FormattedInfoCard {
  const inRealSize = Boolean(options?.inRealSize);
  const timeSlowedNotice = !inRealSize ? (options?.timeSlowedNotice ?? null) : null;
  const followNotice = !inRealSize && !timeSlowedNotice ? (options?.followNotice ?? null) : null;
  const modelCredit =
    asset.modelSourceLabel ?? (asset.procedural ? 'Simplified 3D model' : 'NASA 3D Resources (public domain)');

  const facts: FormattedInfoCardFact[] = [
    ...(timeSlowedNotice ? [{ label: 'Playback', value: timeSlowedNotice }] : []),
    ...(followNotice ? [{ label: 'Camera', value: followNotice }] : []),
    { label: 'Operator', value: asset.operator ?? 'NASA' },
    { label: 'Launched', value: asset.launch ?? 'Historic mission' },
    { label: 'Where it is', value: asset.location ?? asset.orbitDescription },
    {
      label: 'Size',
      value:
        asset.size ??
        (asset.realSizeMeters
          ? `${asset.sizeApproximate ? '~' : ''}${asset.realSizeMeters} m${asset.sizeApproximate ? ' (approx.)' : ''}`
          : '—'),
    },
  ];

  const sections: FormattedInfoCardSection[] = [];
  if (asset.instruments && asset.instruments.length > 0) {
    sections.push({
      heading: 'Instruments',
      items: [...asset.instruments],
    });
  }
  if (asset.keyDiscoveries && asset.keyDiscoveries.length > 0) {
    sections.push({
      heading: 'Key discoveries',
      items: [...asset.keyDiscoveries],
    });
  } else if (asset.missionFacts && asset.missionFacts.length > 0) {
    sections.push({
      heading: 'Mission highlights',
      items: [...asset.missionFacts],
    });
  }

  let statusTone: 'green' | 'grey' | 'amber' = 'amber';
  let statusLabel = 'Status';
  if (asset.statusKind === 'operating') {
    statusTone = 'green';
    statusLabel = 'Operating';
  } else if (asset.statusKind === 'retired') {
    statusTone = 'grey';
    statusLabel = 'Retired';
  } else if (asset.statusKind === 'ended') {
    statusTone = 'grey';
    statusLabel = 'Mission ended';
  } else if (asset.statusKind === 'commissioning') {
    statusTone = 'amber';
    statusLabel = 'Commissioning';
  } else {
    statusTone = 'amber';
    statusLabel = 'Status note';
  }

  const actions: FormattedInfoCardAction[] = [];
  if (timeSlowedNotice) {
    actions.push({ id: 'restore-speed', label: 'Restore speed', accentHex: '#22d3ee' });
  }
  if (asset.realSizeMeters && asset.realSizeMeters > 0) {
    actions.push(
      inRealSize
        ? { id: 'exit-real-size', label: 'Exit Real size', accentHex: '#fbbf24' }
        : { id: 'real-size', label: 'Real size', accentHex: '#38bdf8' }
    );
  }
  actions.push({ id: 'close', label: 'Close', accentHex: '#94a3b8' });

  return {
    entityKey: `spacecraft:${asset.id}:${inRealSize ? 'real' : 'orbit'}:${timeSlowedNotice ? 'slow' : followNotice ? 'parent' : 'norm'}`,
    category: 'spacecraft',
    title: asset.name,
    subtitle: asset.kind ?? (asset.procedural ? 'Spacecraft' : 'NASA Spacecraft'),
    accentHex: asset.colorHex,
    summaryLabel: 'What it does',
    summary: asset.whatItDoes ?? asset.missionSummary,
    facts,
    sections,
    statusLabel,
    statusText: asset.status ?? 'Status not confirmed',
    statusTone,
    footerCredit: `3D model: ${modelCredit}`,
    sources: asset.sources ? [...asset.sources] : ['NASA'],
    actions,
  };
}

export function formatPlanetInfoCard(
  body: CelestialBodyData,
  options?: { canGoInside?: boolean }
): FormattedInfoCard {
  const isStar = body.kind === 'star';
  const canGoInside = options?.canGoInside ?? hasInteriorProfileForPlanet(body);
  const tempC = Math.round(body.meanTempK - 273.15);

  const facts: FormattedInfoCardFact[] = isStar
    ? [
        { label: 'Class', value: body.spectralOrClass },
        { label: 'Temperature', value: `${Math.round(body.meanTempK).toLocaleString()} K` },
        { label: 'Radius', value: formatRadius(body.radiusKm) },
        { label: 'Rotation', value: `${Math.abs(body.rotationPeriodHours / 24).toFixed(1)} d` },
      ]
    : [
        { label: 'Orbit distance', value: formatDistanceAU(body.semiMajorAxisAU) },
        { label: 'Year length', value: formatPeriod(body.orbitalPeriodDays) },
        { label: 'Radius', value: formatRadius(body.radiusKm) },
        { label: 'Mass', value: formatMass(body.massEarth) },
        { label: 'Temperature', value: `${Math.round(body.meanTempK)} K (${tempC} °C)` },
        { label: 'Moons', value: `${body.moons?.length ?? 0} major shown` },
      ];

  const actions: FormattedInfoCardAction[] = [];
  if (canGoInside && !isStar) {
    actions.push({ id: 'go-inside', label: 'Go inside', accentHex: '#fbbf24' });
  }
  actions.push({ id: 'close', label: 'Close', accentHex: '#94a3b8' });

  return {
    entityKey: `body:${body.id}`,
    category: isStar ? 'star' : 'planet',
    title: body.name,
    subtitle: body.spectralOrClass,
    accentHex: body.swatchColor,
    summaryLabel: 'Overview',
    summary: body.summary,
    facts,
    sections: body.inHabitableZone
      ? [{ heading: 'Habitability', items: ['Orbits inside the host star’s liquid-water habitable zone.'] }]
      : [],
    footerCredit: body.inHabitableZone ? 'Habitable Zone world' : undefined,
    actions,
  };
}

export function formatMoonInfoCard(
  moon: MoonSpec,
  parentBody: CelestialBodyData,
  options?: { canGoInside?: boolean }
): FormattedInfoCard {
  const canGoInside = options?.canGoInside ?? hasInteriorProfileForMoon(moon.id);
  const radiusKm = Math.round(
    (moon.radiusScene / Math.max(0.1, parentBody.visualRadius)) * parentBody.radiusKm
  );
  const actions: FormattedInfoCardAction[] = [];
  if (canGoInside) {
    actions.push({ id: 'go-inside', label: 'Go inside', accentHex: '#fbbf24' });
  }
  actions.push({ id: 'close', label: 'Close', accentHex: '#94a3b8' });

  return {
    entityKey: `moon:${parentBody.id}:${moon.id}`,
    category: 'moon',
    title: moon.name,
    subtitle: `Moon of ${parentBody.name}`,
    accentHex: moon.color,
    summaryLabel: 'Overview',
    summary:
      moon.id === 'moon'
        ? 'Earth’s natural satellite, mapped by Apollo seismometers and NASA’s Lunar Reconnaissance Orbiter and GRAIL missions.'
        : `Natural satellite orbiting ${parentBody.name} every ${Math.abs(moon.orbitalPeriodDays).toFixed(1)} days.`,
    facts: [
      { label: 'Parent world', value: parentBody.name },
      { label: 'Orbit period', value: `${Math.abs(moon.orbitalPeriodDays).toFixed(2)} days` },
      { label: 'Radius', value: moon.id === 'moon' ? '1,737 km' : `~${radiusKm.toLocaleString()} km` },
      { label: 'Inclination', value: `${(moon.inclinationDeg ?? 0).toFixed(1)}°` },
    ],
    sections: [],
    actions,
  };
}

export function formatInteriorLayerInfoCard(
  profile: PlanetaryInteriorProfile,
  layer: PlanetaryInteriorLayer,
  stepIndex: number,
  totalSteps: number
): FormattedInfoCard {
  const approxPrefix = layer.approximateBounds ? '~' : '';
  const depthTop =
    layer.outerDepthKm === 0 ? '0' : `${approxPrefix}${layer.outerDepthKm.toLocaleString()}`;
  const depthBottom =
    layer.innerFrac === 0
      ? layer.innerDepthKm.toLocaleString()
      : `${approxPrefix}${layer.innerDepthKm.toLocaleString()}`;

  const actions: FormattedInfoCardAction[] = [];
  if (stepIndex > 0) {
    actions.push({ id: 'prev-layer', label: 'Shallower', accentHex: '#38bdf8' });
  }
  if (stepIndex < totalSteps - 1) {
    actions.push({ id: 'next-layer', label: 'Deeper', accentHex: '#fbbf24' });
  }
  actions.push({ id: 'exit-inside', label: 'Exit inside', accentHex: '#fb7185' });

  return {
    entityKey: `interior:${profile.planetId}:${layer.id}:${stepIndex}`,
    category: 'interior-layer',
    title: `${profile.planetName} · ${layer.name}`,
    subtitle: `Layer ${stepIndex + 1} of ${totalSteps} · ${layer.stateDisplay ?? layer.state}`,
    accentHex: layer.colorHex,
    summaryLabel: 'Composition',
    summary: layer.composition,
    facts: [
      { label: 'Depth below surface', value: `${depthTop} to ${depthBottom} km` },
      { label: 'Temperature', value: layer.tempRangeK },
      { label: 'Pressure', value: layer.pressureRangeGPa },
      { label: 'Density', value: layer.densityRangeGCm3 },
    ],
    sections: [
      {
        heading: 'How we know',
        items: [profile.howWeKnow, `Layer reference: ${layer.source}`],
      },
    ],
    footerCredit: INTERIOR_MODEL_DISCLAIMER,
    actions,
  };
}

export function formatBlackHoleInfoCard(bh: BlackHoleRecord): FormattedInfoCard {
  const facts: FormattedInfoCardFact[] = [
    { label: 'Mass', value: bh.massLabel },
    { label: 'Distance', value: bh.distanceLabel },
    { label: 'Category', value: bh.categoryLabel },
    { label: 'Environment', value: bh.environmentLabel },
  ];
  const sections: FormattedInfoCardSection[] = [];
  if (bh.ehtImage) {
    sections.push({
      heading: 'Event Horizon Telescope',
      items: [
        `Measured ring: ${bh.ehtImage.measuredRingUas}`,
        'In-scene shadow is magnified for visibility; true angular size is tens of microarcseconds from Earth.',
      ],
    });
  }
  return {
    entityKey: `bh:${bh.id}`,
    category: 'black-hole',
    title: bh.name,
    subtitle: `${bh.categoryLabel} · ${bh.constellation}`,
    accentHex: bh.colorHex,
    summaryLabel: 'What it is',
    summary: bh.highlights,
    facts,
    sections,
    sources: [bh.publicDomainSource],
    actions: [{ id: 'close', label: 'Close', accentHex: '#94a3b8' }],
  };
}

export function formatMilkyWayLandmarkInfoCard(lm: MilkyWayLandmarkRecord): FormattedInfoCard {
  return {
    entityKey: `mw-lm:${lm.id}`,
    category: 'galaxy-object',
    title: lm.name,
    subtitle: lm.category.replace(/-/g, ' '),
    accentHex: lm.colorHex,
    summaryLabel: 'Overview',
    summary: lm.highlights,
    facts: [
      { label: 'From Galactic Centre', value: `${lm.distanceFromCenterKly.toFixed(1)} kly` },
      { label: 'From Sun', value: `${lm.distanceFromSunKly.toFixed(1)} kly` },
      { label: 'Mass', value: lm.massLabel },
      { label: 'Age / Period', value: lm.ageOrPeriodLabel },
    ],
    sections: [],
    actions: [{ id: 'close', label: 'Close', accentHex: '#94a3b8' }],
  };
}

export function formatGalaxyCatalogInfoCard(galaxy: NeighborGalaxyRecord): FormattedInfoCard {
  return {
    entityKey: `galaxy:${galaxy.id}`,
    category: 'galaxy-object',
    title: galaxy.name,
    subtitle: `${galaxy.morphology} · ${galaxy.groupName}`,
    accentHex: galaxy.colorHex,
    summaryLabel: 'Overview',
    summary: galaxy.notes,
    facts: [
      { label: 'Distance', value: `${galaxy.distanceMly.toFixed(2)} Mly` },
      { label: 'Diameter', value: `${Math.round(galaxy.diameterKly).toLocaleString()} kly` },
      { label: 'Stars', value: galaxy.starCountLabel },
      { label: 'Mass', value: galaxy.massLabel },
    ],
    sections: [],
    actions: [{ id: 'close', label: 'Close', accentHex: '#94a3b8' }],
  };
}

export function formatCosmicWebInfoCard(node: CosmicWebRecord): FormattedInfoCard {
  return {
    entityKey: `cw:${node.id}`,
    category: 'galaxy-object',
    title: node.name,
    subtitle: `${node.categoryLabel} · ${node.basinLabel}`,
    accentHex: node.colorHex,
    summaryLabel: 'Overview',
    summary: node.flowSummary,
    facts: [
      { label: 'Distance', value: node.distanceLabel },
      { label: 'Diameter', value: `${Math.round(node.diameterMly).toLocaleString()} Mly` },
      { label: 'Mass / Density', value: node.massOrDensityLabel },
    ],
    sections: [],
    actions: [{ id: 'close', label: 'Close', accentHex: '#94a3b8' }],
  };
}
