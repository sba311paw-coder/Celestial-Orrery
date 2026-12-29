import React, { useEffect, useMemo, useRef, useState } from 'react';
import { showKeyHints, withKey } from '../native/keyHints';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  CircleDot,
  Compass,
  Crosshair,
  Database,
  ExternalLink,
  Eye,
  Globe2,
  Layers,
  Loader2,
  Move,
  Orbit,
  Pause,
  RotateCcw,
  RotateCw,
  Search,
  ShieldCheck,
  Sparkles,
  Wind,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { OFFLINE_NOTICE_MESSAGE } from '../hooks/useOnlineStatus';
import { apiUrl } from '../utils/apiUrl';
import {
  BLACK_HOLE_PUBLIC_DOMAIN_ATTRIBUTION,
  BLACK_HOLES_CATALOG,
  BlackHoleRecord,
  computeSchwarzschildRadiusKm,
  EXTRAGALACTIC_BLACK_HOLES,
  formatSchwarzschildRadius,
  getExtragalacticBlackHoleByHostGalaxyId,
  MILKY_WAY_BLACK_HOLES,
  NASA_SVS_BLACK_HOLE_GUIDE,
  resolveEhtImageUrls,
} from '../data/blackHoles';
import {
  computeBlackHolePhysics,
  formatBhAngularMicroarcsec,
  formatBhLength,
  formatHawkingTemp,
} from '../data/blackHolePhysics';
import { buildSpaceImageProxyUrl } from '../three/realSkySphere';
import {
  COSMIC_WEB_ATTRIBUTION,
  CosmicScaleMode,
  CosmicWebFilterCategory,
  CosmicWebFilters,
  CosmicWebSceneNode,
  DEFAULT_COSMIC_WEB_FILTERS,
  DEFAULT_GALAXY_FILTERS,
  formatAtmosphereStatusCompact,
  formatGalacticDistance,
  formatGalaxyZoomMagnification,
  formatPlanetStatusCompact,
  formatRadialVelocity,
  GALAXY_ROTATION_SPEED_PRESETS,
  GALAXY_ZOOM_BOUNDS,
  galaxyDistanceToZoomSlider,
  GalaxyFilters,
  GalaxyLayerOptions,
  GalaxyPlanetaryData,
  GalaxyRegionFilter,
  GalaxySceneNode,
  galaxyZoomSliderToDistance,
  getGalaxyImageSearchQuery,
  MILKY_WAY_LANDMARKS,
  MILKY_WAY_SPIRAL_ARMS,
  MILKY_WAY_STRUCTURES,
  MILKY_WAY_SUMMARY,
} from '../data/galacticCatalog';
import { CatalogLookupResult } from '../data/liveAstronomy';
import {
  GalaxyInteriorObject,
  getGalaxyInteriorObjects,
  InteriorAnatomyLayer,
} from '../data/galaxyInteriors';
import { getNasaSupernovaAssetByLandmarkId } from '../data/nasa3dResources';
import { BlackHoleCloseUpModal } from './BlackHoleCloseUpModal';
import { GalaxyRealImagesStrip } from './GalaxyRealImagesStrip';
import { RealAstronomyPhotoCard } from './RealAstronomyPhotoCard';
import { SeenByRomanButton } from './SeenByRomanButton';
import { useHudContainer } from './HudContainerContext';

const SIMBAD_QUICK_EXAMPLES = ['NGC 1275', '3C 273', 'Abell 2218', 'Betelgeuse'] as const;

interface GalaxyExplorerPanelProps {
  scaleMode: CosmicScaleMode;
  onChangeScaleMode: (mode: CosmicScaleMode) => void;
  allGalaxyNodes: GalaxySceneNode[];
  filteredGalaxyNodes: GalaxySceneNode[];
  selectedGalaxyId: string | null;
  enteredGalaxyId?: string | null;
  selectedInteriorObjectId?: string | null;
  interiorObjectDeepMode?: boolean;
  selectedLandmarkId: string | null;
  selectedMilkyWayStructureId?: string | null;
  selectedBlackHoleId?: string | null;
  allCosmicWebNodes?: CosmicWebSceneNode[];
  filteredCosmicWebNodes?: CosmicWebSceneNode[];
  selectedCosmicWebId?: string | null;
  cosmicWebFilters?: CosmicWebFilters;
  filters: GalaxyFilters;
  layerOptions: GalaxyLayerOptions;
  onChangeFilters: (next: GalaxyFilters) => void;
  onChangeCosmicWebFilters?: (next: CosmicWebFilters) => void;
  onChangeLayerOptions: (patch: Partial<GalaxyLayerOptions>) => void;
  onSelectGalaxy: (galaxyId: string | null) => void;
  onEnterGalaxy?: (galaxyId: string | null) => void;
  onSelectInteriorObject?: (objectId: string | null, goInside?: boolean) => void;
  onToggleInteriorObjectDeepMode?: () => void;
  onSelectLandmark: (landmarkId: string | null) => void;
  onSelectMilkyWayStructure?: (structureId: string | null) => void;
  onSelectBlackHole?: (blackHoleId: string | null) => void;
  onSelectCosmicWeb?: (nodeId: string | null) => void;
  onFlyToTarget: () => void;
  onZoomOutOverview?: () => void;
  galaxyCameraDistance?: number;
  onGalaxyZoomStep?: (factor: number) => void;
  onGalaxyZoomSetDistance?: (distance: number) => void;
  galaxyScreenPos?: { x: number; y: number };
  galaxyPositionMode?: boolean;
  onChangeGalaxyScreenPos?: (pos: { x: number; y: number }) => void;
  onToggleGalaxyPositionMode?: (enabled?: boolean) => void;
  onReturnToSolarSystem: () => void;
  onJumpToSystem?: (systemId: string) => void;
  onOpenBeyondGalaxies?: (shellId?: string) => void;
  onClose: () => void;
}

const REGION_OPTIONS: Array<{ id: GalaxyRegionFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'mw-satellites', label: 'MW Satellites' },
  { id: 'local-group', label: 'Local Group' },
  { id: 'nearby-groups', label: 'Nearby Groups' },
  { id: 'virgo-active', label: 'Virgo & AGN' },
];

const COSMIC_WEB_CATEGORY_OPTIONS: Array<{ id: CosmicWebFilterCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'supercluster', label: 'Superclusters' },
  { id: 'cluster', label: 'Clusters' },
  { id: 'void', label: 'Voids' },
  { id: 'jwst-horizon', label: 'JWST Dawn' },
];

const EXPLORABLE_SYSTEM_LABELS: Record<string, string> = {
  solar: 'Solar System',
  barnard: "Barnard's Star",
  trappist1: 'TRAPPIST-1',
  kepler186: 'Kepler-186',
  cancri55: '55 Cancri',
  hd189733: 'HD 189733',
};

function getPlanetStatusColorClass(status: GalaxyPlanetaryData['planetStatus']): string {
  switch (status) {
    case 'confirmed':
      return 'text-emerald-300';
    case 'candidate':
      return 'text-amber-300';
    case 'disks-observed':
      return 'text-sky-300';
    case 'none-detected':
      return 'text-slate-300';
  }
}

function getAtmosphereStatusColorClass(status: GalaxyPlanetaryData['atmosphereStatus']): string {
  switch (status) {
    case 'planetary-spectra':
      return 'text-cyan-300';
    case 'ism-disk-spectra':
      return 'text-violet-200';
    case 'gas-depleted':
      return 'text-slate-400';
  }
}

const PlanetaryAtmosphereTelemetry: React.FC<{
  data: GalaxyPlanetaryData;
  onJumpToSystem?: (systemId: string) => void;
}> = ({ data, onJumpToSystem }) => {
  const planetColor = getPlanetStatusColorClass(data.planetStatus);
  const atmoColor = getAtmosphereStatusColorClass(data.atmosphereStatus);

  return (
    <div className="rounded-lg border border-slate-800/90 bg-[#0b1222] p-2.5 space-y-2">
      <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-slate-300">
        <span className="flex items-center gap-1.5">
          <Globe2 className="w-3.5 h-3.5 text-cyan-400 shrink-0" aria-hidden="true" />
          <span>Planets &amp; Atmospheric Data</span>
        </span>
        <span className="font-mono-tabular text-caption-2 text-slate-400 truncate">
          {data.metallicityLabel}
        </span>
      </div>

      {/* Planets vs Atmospheric Data 2-Column Readout */}
      <div className="grid grid-cols-1 gap-1.5 text-[11px]">
        <div className="px-2 py-1.5 rounded bg-[#070b14] border border-slate-800/80">
          <div className="flex items-center justify-between gap-2">
            <span className="text-caption-2 text-slate-400">Planets</span>
            <span className={`font-mono-tabular font-medium ${planetColor}`}>
              {data.planetStatusLabel}
            </span>
          </div>
          <div className="text-caption-2 text-slate-400 mt-0.5 font-mono-tabular">
            {data.confirmedCountLabel}
          </div>
        </div>

        <div className="px-2 py-1.5 rounded bg-[#070b14] border border-slate-800/80">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1 text-caption-2 text-slate-400">
              <Wind className="w-3 h-3 text-slate-500 shrink-0" aria-hidden="true" />
              <span>Atmosphere / Gas</span>
            </span>
            <span className={`font-mono-tabular font-medium text-right ${atmoColor}`}>
              {data.atmosphereStatusLabel}
            </span>
          </div>
          {data.detectedSpecies.length > 0 && (
            <div className="text-caption-2 text-slate-300 mt-1 font-mono-tabular leading-relaxed">
              <span className="text-slate-400">Detected: </span>
              {data.detectedSpecies.join(' · ')}
            </div>
          )}
          <div className="text-caption-2 text-slate-400 mt-0.5 truncate">
            Source: {data.spectroscopySource}
          </div>
        </div>
      </div>

      {/* Peer-reviewed Extragalactic Planet Candidate Details (M51-ULS-1b / PA-99-N2 b) */}
      {data.notableCandidate && (
        <div className="px-2.5 py-2 rounded bg-amber-950/25 border border-amber-500/35 space-y-1 text-caption-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-amber-200 font-mono-tabular">
              Candidate: {data.notableCandidate.name}
            </span>
            <span className="text-amber-300/90 font-mono-tabular truncate">
              {data.notableCandidate.method}
            </span>
          </div>
          <div className="text-slate-300 font-mono-tabular">
            {data.notableCandidate.estimate} · {data.notableCandidate.reference}
          </div>
          <p className="text-slate-400 leading-relaxed">{data.notableCandidate.statusNote}</p>
        </div>
      )}

      <p className="text-[11px] text-slate-300 leading-relaxed">{data.summary}</p>

      {/* Interactive Jump Links Into Simulated Milky Way Planetary Systems */}
      {data.explorableSystemIds && data.explorableSystemIds.length > 0 && onJumpToSystem && (
        <div className="pt-1.5 border-t border-slate-800/80 space-y-1.5">
          <div className="text-caption-2 text-slate-400">
            Explore planets &amp; atmospheres in 3D Orrery:
          </div>
          <div className="flex flex-wrap gap-1">
            {data.explorableSystemIds.map((sysId) => (
              <button
                key={sysId}
                type="button"
                onClick={() => onJumpToSystem(sysId)}
                className="flex items-center gap-1 px-2 py-1 rounded border border-cyan-500/40 bg-cyan-500/12 hover:bg-cyan-500/25 text-caption-2 font-medium text-cyan-200 transition-colors cursor-pointer"
              >
                <span>{EXPLORABLE_SYSTEM_LABELS[sysId] ?? sysId}</span>
                <ArrowUpRight className="w-2.5 h-2.5 text-cyan-300" aria-hidden="true" />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

const InteriorAnatomyViewer: React.FC<{
  layers: InteriorAnatomyLayer[];
  autoExpanded?: boolean;
  objectKey: string;
}> = ({ layers, autoExpanded = false, objectKey }) => {
  const [expanded, setExpanded] = useState(autoExpanded);
  const [activeLayerId, setActiveLayerId] = useState<string>(layers[0]?.id ?? '');

  const firstLayerId = layers[0]?.id ?? '';
  useEffect(() => {
    setActiveLayerId((prev) => (prev === firstLayerId ? prev : firstLayerId));
  }, [objectKey, firstLayerId]);

  useEffect(() => {
    if (autoExpanded) setExpanded(true);
  }, [autoExpanded]);

  if (layers.length === 0) return null;
  const activeLayer = layers.find((l) => l.id === activeLayerId) ?? layers[0];

  return (
    <div className="rounded-lg border border-cyan-500/35 bg-[#070d19] overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className="w-full flex items-center justify-between gap-2 px-2.5 py-2 text-left hover:bg-cyan-500/10 transition-colors cursor-pointer"
      >
        <span className="flex items-center gap-1.5 text-[11px] font-semibold text-cyan-200">
          <Layers className="w-3.5 h-3.5 text-cyan-400 shrink-0" aria-hidden="true" />
          <span>Inside Cutaway ({layers.length} layers)</span>
        </span>
        {expanded ? (
          <ChevronUp className="w-3.5 h-3.5 text-cyan-300" aria-hidden="true" />
        ) : (
          <ChevronDown className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
        )}
      </button>

      {expanded && (
        <div className="px-2.5 pb-2.5 pt-1 space-y-2 border-t border-slate-800/80">
          <div
            className="flex h-2.5 w-full rounded overflow-hidden border border-slate-700/80"
            role="group"
            aria-label="Object internal structure layers"
          >
            {layers.map((layer) => {
              const isAct = activeLayer.id === layer.id;
              return (
                <button
                  key={layer.id}
                  type="button"
                  onClick={() => setActiveLayerId(layer.id)}
                  title={layer.name}
                  style={{ backgroundColor: layer.colorHex }}
                  className={`flex-1 transition-opacity cursor-pointer ${
                    isAct
                      ? 'opacity-100 ring-1 ring-inset ring-white'
                      : 'opacity-70 hover:opacity-95'
                  }`}
                />
              );
            })}
          </div>

          <div className="space-y-1">
            {layers.map((layer, idx) => {
              const isAct = activeLayer.id === layer.id;
              return (
                <button
                  key={layer.id}
                  type="button"
                  onClick={() => setActiveLayerId(layer.id)}
                  className={`w-full text-left px-2 py-1.5 rounded border transition-colors cursor-pointer ${
                    isAct
                      ? 'border-cyan-400/60 bg-cyan-500/15 text-white'
                      : 'border-slate-800/80 bg-[#0b1222] hover:border-slate-700 text-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-caption-2 font-medium truncate">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: layer.colorHex }}
                      />
                      <span className="truncate">
                        {idx + 1}. {layer.name}
                      </span>
                    </span>
                    <span className="text-caption-2 font-mono-tabular text-cyan-300/90 shrink-0">
                      {layer.scaleLabel}
                    </span>
                  </div>
                  {isAct && (
                    <div className="mt-1 pt-1 border-t border-slate-800/70 space-y-0.5 text-caption-2">
                      <div className="text-amber-200/90 font-mono-tabular">
                        {layer.temperatureOrEnergy}
                      </div>
                      <p className="text-slate-300 leading-snug">{layer.composition}</p>
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

const BlackHoleScienceDetails: React.FC<{
  blackHole: BlackHoleRecord;
  onOpenCloseUp: (bh: BlackHoleRecord) => void;
  showHeader?: boolean;
}> = ({ blackHole, onOpenCloseUp, showHeader = false }) => {
  const physics = useMemo(
    () => computeBlackHolePhysics(blackHole.massSolar, blackHole.distanceLy),
    [blackHole.massSolar, blackHole.distanceLy]
  );

  const ehtUrls = blackHole.ehtImage
    ? resolveEhtImageUrls(blackHole.ehtImage.localImageUrl, blackHole.ehtImage.imageUrl)
    : null;
  const svsUrls = resolveEhtImageUrls(
    NASA_SVS_BLACK_HOLE_GUIDE.localImageUrl,
    NASA_SVS_BLACK_HOLE_GUIDE.imageUrl
  );

  return (
    <div className="space-y-2">
      {showHeader && (
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className="w-2.5 h-2.5 rounded-full bg-black shrink-0"
              style={{ boxShadow: `0 0 0 1.5px ${blackHole.colorHex}` }}
            />
            <span className="text-[11px] font-semibold text-amber-200 truncate">
              Central Black Hole: {blackHole.name}
            </span>
          </div>
          <span className="font-mono-tabular text-caption-2 text-amber-300/90 shrink-0">
            {blackHole.massLabel}
          </span>
        </div>
      )}

      {/* General Relativity Physics Metrics */}
      <div className="grid grid-cols-2 gap-1.5 font-mono-tabular text-caption-2">
        <div className="px-2 py-1.5 rounded bg-[#0c1324] border border-slate-800/80">
          <div className="text-caption-2 text-slate-400">Event Horizon (Rₛ)</div>
          <div className="text-cyan-200 font-medium truncate">
            {formatBhLength(physics.schwarzschildRadiusKm)}
          </div>
        </div>
        <div className="px-2 py-1.5 rounded bg-[#0c1324] border border-slate-800/80">
          <div className="text-caption-2 text-slate-400">Photon Sphere (1.5 Rₛ)</div>
          <div className="text-amber-200 font-medium truncate">
            {formatBhLength(physics.photonSphereKm)}
          </div>
        </div>
        <div className="px-2 py-1.5 rounded bg-[#0c1324] border border-slate-800/80">
          <div className="text-caption-2 text-slate-400">ISCO (3 Rₛ, non-spin)</div>
          <div className="text-sky-200 font-medium truncate">
            {formatBhLength(physics.iscoKm)}
          </div>
        </div>
        <div className="px-2 py-1.5 rounded bg-[#0c1324] border border-slate-800/80">
          <div className="text-caption-2 text-slate-400">Shadow (≈5.2 Rₛ)</div>
          <div className="text-orange-200 font-medium truncate">
            {formatBhLength(physics.shadowDiameterKm)}
          </div>
          <div className="text-caption-2 text-slate-400 truncate">
            Predicted: {formatBhAngularMicroarcsec(physics.shadowAngularMicroarcsec)}
          </div>
        </div>
        <div className="px-2 py-1.5 rounded bg-[#0c1324] border border-slate-800/80">
          <div className="text-caption-2 text-slate-400">Hawking Temp</div>
          <div className="text-violet-200 font-medium truncate">
            {formatHawkingTemp(physics.hawkingTempK)}
          </div>
        </div>
        <div className="px-2 py-1.5 rounded bg-[#0c1324] border border-slate-800/80">
          <div className="text-caption-2 text-slate-400">Spaghettification (~100 g)</div>
          <div className="text-rose-200 font-medium truncate">
            {formatBhLength(physics.spaghettificationRadiusKm)}
          </div>
          <div className="text-caption-2 text-slate-400 truncate">
            {physics.spaghettificationInsideHorizon ? 'Inside horizon' : 'Outside horizon'}
          </div>
        </div>
      </div>

      {/* Predicted Shadow vs EHT Measured Ring comparison */}
      <div className="rounded-lg border border-slate-800/90 bg-[#080f1d] px-2.5 py-2 space-y-1 text-caption-2">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-slate-400">Predicted shadow from mass and distance:</span>
          <span className="font-mono-tabular font-semibold text-orange-200 shrink-0">
            {formatBhAngularMicroarcsec(physics.shadowAngularMicroarcsec)}
          </span>
        </div>
        {blackHole.ehtImage && (
          <>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-slate-400">EHT measured ring:</span>
              <span className="font-mono-tabular font-semibold text-amber-200 text-right">
                {blackHole.ehtImage.measuredRingShort}
              </span>
            </div>
            <p className="text-caption-2 text-slate-400 leading-snug pt-0.5 border-t border-slate-800/70">
              In-scene shadow is greatly magnified for visibility (true width is ~
              {blackHole.id === 'bh-sgr-a' ? '52' : '44'} µas from Earth), with nearby bulge stars cleared in close-up.
            </p>
          </>
        )}
      </div>

      {/* Real Event Horizon Telescope Radio Image (Sgr A* & M87*) */}
      {blackHole.ehtImage && ehtUrls && (
        <div className="rounded-lg border border-amber-500/35 bg-[#080d1a] overflow-hidden">
          <div className="relative bg-black">
            <img
              src={ehtUrls.primaryUrl}
              onError={(e) => {
                const img = e.currentTarget;
                if (img.dataset.fallbackApplied === '1') return;
                img.dataset.fallbackApplied = '1';
                img.src = ehtUrls.fallbackUrl;
              }}
              alt={`${blackHole.name} — Event Horizon Telescope radio image`}
              loading="lazy"
              className="w-full h-28 object-cover"
            />
            <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/80 border border-emerald-400/40 text-caption-2 font-medium text-emerald-200">
              Real EHT radio image
            </span>
          </div>
          <div className="p-2 space-y-1 text-caption-2">
            <div className="text-amber-200/95 font-medium">
              EHT measured ring: {blackHole.ehtImage.measuredRingUas}
            </div>
            <p className="text-slate-400 leading-snug">{blackHole.ehtImage.caption}</p>
            {blackHole.newsLine && (
              <p className="text-caption-2 text-cyan-200/90 bg-cyan-950/35 border border-cyan-500/25 rounded px-2 py-1.5 leading-snug">
                {blackHole.newsLine}
              </p>
            )}
            <div className="flex items-center justify-between gap-2 pt-0.5 text-caption-2 text-slate-400">
              <span className="truncate">
                {blackHole.ehtImage.credit} · {blackHole.ehtImage.license}
              </span>
              <a
                href={blackHole.ehtImage.sourcePageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-0.5 text-cyan-300 hover:text-cyan-200 shrink-0"
              >
                <span>Source</span>
                <ExternalLink className="w-2.5 h-2.5" aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Interactive GR Ray-Bending Close-Up Launcher */}
      <button
        type="button"
        onClick={() => onOpenCloseUp(blackHole)}
        className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md border border-cyan-400/55 bg-cyan-500/18 hover:bg-cyan-500/28 text-xs font-medium text-cyan-100 transition-colors cursor-pointer"
      >
        <Eye className="w-3.5 h-3.5" aria-hidden="true" />
        <span>See it up close</span>
      </button>

      {/* NASA SVS 13326 Visual Guide Card */}
      <a
        href={NASA_SVS_BLACK_HOLE_GUIDE.sourcePageUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="flex items-center gap-2.5 p-2 rounded-lg border border-slate-800/85 bg-[#090f1e] hover:border-cyan-400/45 transition-colors group"
      >
        <img
          src={svsUrls.primaryUrl}
          onError={(e) => {
            const img = e.currentTarget;
            if (img.dataset.fallbackApplied === '1') return;
            img.dataset.fallbackApplied = '1';
            img.src = svsUrls.fallbackUrl;
          }}
          alt="NASA SVS 13326 labeled accretion disk diagram"
          loading="lazy"
          className="w-16 h-11 rounded object-cover border border-slate-800 shrink-0 bg-black"
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-1">
            <span className="text-caption-2 font-semibold text-slate-100 group-hover:text-cyan-200 truncate">
              {NASA_SVS_BLACK_HOLE_GUIDE.title}
            </span>
            <ExternalLink className="w-3 h-3 text-cyan-400 shrink-0" aria-hidden="true" />
          </div>
          <p className="text-caption-2 text-slate-400 line-clamp-2 leading-snug">
            {NASA_SVS_BLACK_HOLE_GUIDE.summary}
          </p>
          <div className="text-caption-2 text-slate-400 truncate mt-0.5">
            {NASA_SVS_BLACK_HOLE_GUIDE.credit}
          </div>
        </div>
      </a>
    </div>
  );
};

const EMPTY_COSMIC_WEB_NODES: CosmicWebSceneNode[] = [];
const DEFAULT_GALAXY_SCREEN_POS = { x: 0, y: 0 };

export const GalaxyExplorerPanel: React.FC<GalaxyExplorerPanelProps> = ({
  scaleMode,
  onChangeScaleMode,
  allGalaxyNodes,
  filteredGalaxyNodes,
  selectedGalaxyId,
  enteredGalaxyId = null,
  selectedInteriorObjectId = null,
  interiorObjectDeepMode = false,
  selectedLandmarkId,
  selectedMilkyWayStructureId = null,
  selectedBlackHoleId = null,
  allCosmicWebNodes = EMPTY_COSMIC_WEB_NODES,
  filteredCosmicWebNodes = EMPTY_COSMIC_WEB_NODES,
  selectedCosmicWebId = null,
  cosmicWebFilters = DEFAULT_COSMIC_WEB_FILTERS,
  filters,
  layerOptions,
  onChangeFilters,
  onChangeCosmicWebFilters,
  onChangeLayerOptions,
  onSelectGalaxy,
  onEnterGalaxy,
  onSelectInteriorObject,
  onToggleInteriorObjectDeepMode,
  onSelectLandmark,
  onSelectMilkyWayStructure,
  onSelectBlackHole,
  onSelectCosmicWeb,
  onFlyToTarget,
  onZoomOutOverview,
  galaxyCameraDistance,
  onGalaxyZoomStep,
  onGalaxyZoomSetDistance,
  galaxyScreenPos = DEFAULT_GALAXY_SCREEN_POS,
  galaxyPositionMode = false,
  onChangeGalaxyScreenPos,
  onToggleGalaxyPositionMode,
  onReturnToSolarSystem,
  onJumpToSystem,
  onOpenBeyondGalaxies,
  onClose,
}) => {
  const { inSheet } = useHudContainer();
  const [collapsed, setCollapsed] = useState(false);
  const effectiveCollapsed = inSheet ? false : collapsed;
  const [simbadOpen, setSimbadOpen] = useState(false);
  const [simbadQuery, setSimbadQuery] = useState('');
  const [simbadLoading, setSimbadLoading] = useState(false);
  const [simbadResult, setSimbadResult] = useState<CatalogLookupResult | null>(null);
  const [simbadError, setSimbadError] = useState<string | null>(null);
  const [closeUpBlackHole, setCloseUpBlackHole] = useState<BlackHoleRecord | null>(null);
  const padRef = useRef<HTMLDivElement | null>(null);
  const padDraggingRef = useRef<boolean>(false);

  const runSimbadLookup = async (rawTerm: string) => {
    const cleaned = rawTerm.trim();
    if (!cleaned || simbadLoading) return;

    setSimbadOpen(true);
    setSimbadQuery(cleaned);
    setSimbadLoading(true);
    setSimbadError(null);

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setSimbadResult(null);
      setSimbadError(OFFLINE_NOTICE_MESSAGE);
      setSimbadLoading(false);
      return;
    }

    try {
      const params = new URLSearchParams({ q: cleaned });
      const res = await fetch(apiUrl(`/api/catalog/lookup?${params.toString()}`));
      const data = (await res.json().catch(() => null)) as {
        found?: boolean;
        result?: CatalogLookupResult;
        error?: string;
      } | null;

      if (!res.ok || !data?.found || !data.result) {
        setSimbadResult(null);
        setSimbadError(
          data?.error || `No object matching "${cleaned}" was found in CDS SIMBAD.`
        );
        return;
      }

      setSimbadResult(data.result);
    } catch {
      setSimbadResult(null);
      setSimbadError(
        typeof navigator !== 'undefined' && navigator.onLine === false
          ? OFFLINE_NOTICE_MESSAGE
          : 'Unable to reach CDS SIMBAD live database right now.'
      );
    } finally {
      setSimbadLoading(false);
    }
  };

  const updatePosFromPadEvent = (clientX: number, clientY: number) => {
    const pad = padRef.current;
    if (!pad || !onChangeGalaxyScreenPos) return;
    const rect = pad.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = Math.max(-1, Math.min(1, ((clientX - rect.left) / rect.width) * 2 - 1));
    const ny = Math.max(-1, Math.min(1, ((clientY - rect.top) / rect.height) * 2 - 1));
    onChangeGalaxyScreenPos({
      x: Math.round(nx * 100) / 100,
      y: Math.round(ny * 100) / 100,
    });
  };

  const isGalaxyCentered =
    Math.abs(galaxyScreenPos.x) < 0.015 && Math.abs(galaxyScreenPos.y) < 0.015;

  // Auto-expand when user clicks any galaxy, interior object, landmark, structure, black hole, or cosmic web node in 3D
  useEffect(() => {
    if (
      selectedGalaxyId ||
      enteredGalaxyId ||
      selectedInteriorObjectId ||
      selectedLandmarkId ||
      selectedMilkyWayStructureId ||
      selectedBlackHoleId ||
      selectedCosmicWebId
    ) {
      setCollapsed(false);
    }
  }, [
    selectedGalaxyId,
    enteredGalaxyId,
    selectedInteriorObjectId,
    selectedLandmarkId,
    selectedMilkyWayStructureId,
    selectedBlackHoleId,
    selectedCosmicWebId,
  ]);

  const enteredGalaxyNode = enteredGalaxyId
    ? allGalaxyNodes.find((n) => n.galaxy.id === enteredGalaxyId) ?? null
    : null;
  const enteredGalaxyObjects: GalaxyInteriorObject[] = useMemo(
    () => (enteredGalaxyNode ? getGalaxyInteriorObjects(enteredGalaxyNode.galaxy) : []),
    [enteredGalaxyNode]
  );
  const selectedInteriorObject = selectedInteriorObjectId
    ? enteredGalaxyObjects.find((obj) => obj.id === selectedInteriorObjectId) ?? null
    : null;

  const selectedGalaxyNode = selectedGalaxyId
    ? allGalaxyNodes.find((n) => n.galaxy.id === selectedGalaxyId) ?? null
    : null;
  const selectedLandmark = selectedLandmarkId
    ? MILKY_WAY_LANDMARKS.find((l) => l.id === selectedLandmarkId) ?? null
    : null;
  const selectedMwStructure = selectedMilkyWayStructureId
    ? MILKY_WAY_STRUCTURES.find((s) => s.id === selectedMilkyWayStructureId) ?? null
    : null;
  const selectedBlackHole: BlackHoleRecord | null = selectedBlackHoleId
    ? BLACK_HOLES_CATALOG.find((bh) => bh.id === selectedBlackHoleId) ?? null
    : null;
  const selectedCosmicWebNode = selectedCosmicWebId
    ? allCosmicWebNodes.find((n) => n.record.id === selectedCosmicWebId) ?? null
    : null;
  const milkyWayNode = allGalaxyNodes.find((n) => n.isMilkyWay) ?? null;

  const companionGalaxyNode = selectedGalaxyNode?.galaxy.companionId
    ? allGalaxyNodes.find((n) => n.galaxy.id === selectedGalaxyNode.galaxy.companionId) ?? null
    : null;

  const isDefaultFilters =
    filters.region === DEFAULT_GALAXY_FILTERS.region &&
    filters.query.trim() === '' &&
    !filters.planetEvidenceOnly;

  const isDefaultCosmicWebFilters =
    cosmicWebFilters.category === DEFAULT_COSMIC_WEB_FILTERS.category &&
    cosmicWebFilters.query.trim() === '';

  const activeCameraDistance = galaxyCameraDistance ?? GALAXY_ZOOM_BOUNDS[scaleMode].defaultDist;
  const zoomSliderValue = galaxyDistanceToZoomSlider(activeCameraDistance, scaleMode);
  const zoomMagLabel = formatGalaxyZoomMagnification(activeCameraDistance, scaleMode);

  return (
    <aside
      aria-label="Galaxy and Local Group Navigator"
      className={
        inSheet
          ? '@container pointer-events-auto w-full flex flex-col text-slate-100'
          : '@container pointer-events-auto w-[min(340px,100%)] sm:w-[384px] max-w-full max-h-[calc(100dvh-var(--hud-top,128px)-var(--hud-bottom,68px)-env(safe-area-inset-bottom,0px))] flex flex-col rounded-xl border border-violet-400/45 bg-[#0a0f1c]/97 text-slate-100 shadow-2xl overflow-hidden hud-shimmer-panel hud-shimmer-violet'
      }
    >
      {/* Panel Header */}
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-800/90 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Orbit className="w-4 h-4 text-violet-300 shrink-0" aria-hidden="true" />
            <h2 className="font-display text-sm font-semibold text-white truncate">
              {enteredGalaxyNode
                ? `Inside ${enteredGalaxyNode.galaxy.name}`
                : scaleMode === 'milky-way'
                  ? 'Milky Way Galaxy'
                  : scaleMode === 'local-group'
                    ? 'Local Group & Neighbors'
                    : 'Laniakea & Cosmic Web'}
            </h2>
          </div>
          <div className="text-[11px] text-slate-400 truncate mt-0.5 font-mono-tabular">
            {enteredGalaxyNode ? (
              <>
                <span>{enteredGalaxyNode.galaxy.morphology}</span>
                <span aria-hidden="true"> · </span>
                <span className="text-cyan-300 font-medium">
                  {enteredGalaxyObjects.length} clickable objects
                </span>
              </>
            ) : scaleMode === 'milky-way' ? (
              <>
                <span>ESA Gaia DR4 · BeSSeL · EHT</span>
                <span aria-hidden="true"> · </span>
                <span className="text-violet-300 font-medium">105.7 kly</span>
              </>
            ) : scaleMode === 'local-group' ? (
              <>
                <span>Cosmicflows-4 · Euclid · JWST</span>
                <span aria-hidden="true"> · </span>
                <span className="text-violet-300 font-medium">
                  {filteredGalaxyNodes.length}/{allGalaxyNodes.length} clickable
                </span>
              </>
            ) : (
              <>
                <span>Cosmicflows-4 · DESI · Euclid · JWST</span>
                <span aria-hidden="true"> · </span>
                <span className="text-fuchsia-300 font-medium">
                  {filteredCosmicWebNodes.length}/{allCosmicWebNodes.length} nodes
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          {scaleMode === 'local-group' && !isDefaultFilters && (
            <button
              type="button"
              onClick={() => onChangeFilters(DEFAULT_GALAXY_FILTERS)}
              title="Reset galaxy filters"
              aria-label="Reset galaxy filters"
              className="p-1.5 text-slate-400 hover:text-violet-300 hover:bg-slate-800/70 rounded transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}
          {scaleMode === 'cosmic-web' && !isDefaultCosmicWebFilters && onChangeCosmicWebFilters && (
            <button
              type="button"
              onClick={() => onChangeCosmicWebFilters(DEFAULT_COSMIC_WEB_FILTERS)}
              title="Reset cosmic web filters"
              aria-label="Reset cosmic web filters"
              className="p-1.5 text-slate-400 hover:text-fuchsia-300 hover:bg-slate-800/70 rounded transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}
          {!inSheet && (
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={effectiveCollapsed ? 'Expand Galaxy panel' : 'Collapse Galaxy panel'}
              className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800/70 rounded transition-colors cursor-pointer"
            >
              {effectiveCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            title={withKey('Exit Galactic View', 'Shift+\\')}
            aria-label="Exit Galactic View"
            className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800/70 rounded transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {!effectiveCollapsed && (
        <div className={`flex flex-col ${inSheet ? '' : 'min-h-0 flex-1 overflow-y-auto orrery-scroll'}`}>
          {/* Cosmic Scale Switcher + Return to Solar System */}
          <div className="p-3.5 space-y-2.5 border-b border-slate-800/80 shrink-0">
            <div
              role="group"
              aria-label="Cosmic scale selector"
              className="grid grid-cols-3 gap-1 p-0.5 rounded-lg border border-slate-800 bg-[#070b14]"
            >
              <button
                type="button"
                aria-pressed={scaleMode === 'milky-way'}
                onClick={() => onChangeScaleMode('milky-way')}
                title="Milky Way Galaxy (105.7 kly)"
                className={`px-1.5 py-1.5 rounded-md text-caption-2 font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  scaleMode === 'milky-way'
                    ? 'bg-violet-500/25 text-violet-100 border border-violet-400/55'
                    : 'text-slate-400 border border-transparent hover:text-slate-200'
                }`}
              >
                Milky Way
              </button>
              <button
                type="button"
                aria-pressed={scaleMode === 'local-group' && !enteredGalaxyNode}
                onClick={() => {
                  onEnterGalaxy?.(null);
                  onChangeScaleMode('local-group');
                }}
                title={`All ${allGalaxyNodes.length} Galaxies (up to 590 Mly)`}
                className={`px-1.5 py-1.5 rounded-md text-caption-2 font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  scaleMode === 'local-group' && !enteredGalaxyNode
                    ? 'bg-violet-500/25 text-violet-100 border border-violet-400/55'
                    : 'text-slate-400 border border-transparent hover:text-slate-200'
                }`}
              >
                {allGalaxyNodes.length} Galaxies
              </button>
              <button
                type="button"
                aria-pressed={scaleMode === 'cosmic-web'}
                onClick={() => onChangeScaleMode('cosmic-web')}
                title="Laniakea Supercluster, Cosmic Voids & JWST Cosmic Dawn"
                className={`px-1.5 py-1.5 rounded-md text-caption-2 font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  scaleMode === 'cosmic-web'
                    ? 'bg-fuchsia-500/25 text-fuchsia-100 border border-fuchsia-400/55'
                    : 'text-slate-400 border border-transparent hover:text-slate-200'
                }`}
              >
                Cosmic Web
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {onZoomOutOverview && (
                <button
                  type="button"
                  onClick={onZoomOutOverview}
                  title="Zoom out to frame the full panoramic view of all displayed galaxies"
                  className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-violet-500/45 bg-violet-500/14 hover:bg-violet-500/24 text-xs font-medium text-violet-100 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Compass className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Zoom Out All</span>
                </button>
              )}
              <button
                type="button"
                onClick={onReturnToSolarSystem}
                className={`${onZoomOutOverview ? '' : 'col-span-2'} flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-cyan-500/45 bg-cyan-500/12 hover:bg-cyan-500/22 text-xs font-medium text-cyan-200 transition-colors cursor-pointer whitespace-nowrap`}
              >
                <ArrowDownLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Return to Sol</span>
              </button>
            </div>

            {/* Interactive Galaxy Zoom Control */}
            {(onGalaxyZoomStep || onGalaxyZoomSetDistance) && (
              <div className="rounded-lg border border-slate-800/90 bg-[#070b14] px-2.5 py-2 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-caption-2 font-medium uppercase tracking-wider text-slate-400">
                    Galaxy Zoom
                  </span>
                  <span className="text-[11px] font-mono-tabular font-medium text-violet-300">
                    {zoomMagLabel}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onGalaxyZoomStep?.(1.38)}
                    title="Zoom out galaxy view"
                    aria-label="Zoom out galaxy view"
                    className="p-1.5 rounded-md border border-slate-800 bg-[#0b1222] text-slate-300 hover:text-white hover:border-violet-400/50 hover:bg-violet-500/15 transition-colors cursor-pointer shrink-0"
                  >
                    <ZoomOut className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={zoomSliderValue}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      onGalaxyZoomSetDistance?.(galaxyZoomSliderToDistance(val, scaleMode));
                    }}
                    aria-label="Galaxy zoom level"
                    title="Drag left to zoom out wide, right to zoom in close"
                    className="flex-1 h-1.5 accent-violet-400 bg-slate-800 rounded-lg cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() => onGalaxyZoomStep?.(0.72)}
                    title="Zoom in galaxy view"
                    aria-label="Zoom in galaxy view"
                    className="p-1.5 rounded-md border border-slate-800 bg-[#0b1222] text-slate-300 hover:text-white hover:border-violet-400/50 hover:bg-violet-500/15 transition-colors cursor-pointer shrink-0"
                  >
                    <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}

            {/* Galaxy Rotation & Speed Control */}
            <div className="rounded-lg border border-slate-800/90 bg-[#070b14] px-2.5 py-2 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  aria-pressed={layerOptions.rotateGalaxies}
                  onClick={() =>
                    onChangeLayerOptions({ rotateGalaxies: !layerOptions.rotateGalaxies })
                  }
                  title="Toggle galaxy disk rotation on or off"
                  className={`inline-flex items-center gap-1.5 px-2 py-1 rounded text-caption-2 font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                    layerOptions.rotateGalaxies
                      ? 'border-cyan-400/55 bg-cyan-500/16 text-cyan-100'
                      : 'border-slate-800 bg-[#0b1222] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {layerOptions.rotateGalaxies ? (
                    <RotateCw className="w-3 h-3 shrink-0" aria-hidden="true" />
                  ) : (
                    <Pause className="w-3 h-3 shrink-0" aria-hidden="true" />
                  )}
                  <span>Galaxy Rotation: {layerOptions.rotateGalaxies ? 'On' : 'Off'}</span>
                </button>
                {(scaleMode === 'local-group' || scaleMode === 'cosmic-web') && (
                  <button
                    type="button"
                    aria-pressed={layerOptions.turntableOrbit}
                    disabled={!layerOptions.rotateGalaxies}
                    onClick={() =>
                      onChangeLayerOptions({ turntableOrbit: !layerOptions.turntableOrbit })
                    }
                    title="Gently rotate the 3D extragalactic map like a spatial observatory turntable"
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded text-caption-2 font-medium border transition-colors cursor-pointer whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed ${
                      layerOptions.turntableOrbit && layerOptions.rotateGalaxies
                        ? 'border-violet-400/55 bg-violet-500/20 text-violet-100'
                        : 'border-slate-800 bg-[#0b1222] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Orbit className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span>3D Spin</span>
                  </button>
                )}
              </div>
              {layerOptions.rotateGalaxies && (
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-caption-2 text-slate-400">Spin Speed</span>
                  <div className="flex items-center gap-1" role="group" aria-label="Galaxy rotation speed">
                    {GALAXY_ROTATION_SPEED_PRESETS.map((spd) => {
                      const active = Math.abs(layerOptions.rotationSpeed - spd) < 0.05;
                      return (
                        <button
                          key={spd}
                          type="button"
                          aria-pressed={active}
                          onClick={() => onChangeLayerOptions({ rotationSpeed: spd })}
                          className={`px-1.5 py-0.5 rounded text-caption-2 font-mono-tabular border transition-colors cursor-pointer ${
                            active
                              ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-100'
                              : 'border-slate-800 bg-[#0b1222] text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {spd}×
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Interactive Galaxy Screen Position Pad & Drag-to-Position Toggle */}
            {onChangeGalaxyScreenPos && (
              <div className="rounded-lg border border-slate-800/90 bg-[#070b14] px-2.5 py-2 space-y-2">
                <div className="flex items-center justify-between gap-1.5">
                  <button
                    type="button"
                    aria-pressed={galaxyPositionMode}
                    onClick={() => onToggleGalaxyPositionMode?.(!galaxyPositionMode)}
                    title={`Enable direct canvas dragging to position the galaxy anywhere on screen${showKeyHints() ? ' (or hold Shift + Drag anytime)' : ''}`}
                    className={`inline-flex items-center gap-1.5 px-2 py-1 rounded text-caption-2 font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                      galaxyPositionMode
                        ? 'border-violet-400/65 bg-violet-500/24 text-violet-100'
                        : 'border-slate-800 bg-[#0b1222] text-slate-300 hover:text-white hover:border-violet-400/45'
                    }`}
                  >
                    <Move className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span>Move on Screen: {galaxyPositionMode ? 'On' : 'Off'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={isGalaxyCentered}
                    onClick={() => onChangeGalaxyScreenPos({ x: 0, y: 0 })}
                    title="Recenter galaxy to middle of screen"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded text-caption-2 font-medium border border-slate-800 bg-[#0b1222] text-slate-300 hover:text-white hover:border-cyan-400/50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Crosshair className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span>Center</span>
                  </button>
                </div>

                {/* 2D Mini-Screen Placement Pad */}
                <div className="flex items-center gap-2.5">
                  <div
                    ref={padRef}
                    role="application"
                    aria-label="Galaxy screen placement pad. Click or drag to position the galaxy anywhere on screen."
                    onPointerDown={(e) => {
                      e.preventDefault();
                      padDraggingRef.current = true;
                      e.currentTarget.setPointerCapture(e.pointerId);
                      updatePosFromPadEvent(e.clientX, e.clientY);
                    }}
                    onPointerMove={(e) => {
                      if (!padDraggingRef.current) return;
                      updatePosFromPadEvent(e.clientX, e.clientY);
                    }}
                    onPointerUp={(e) => {
                      padDraggingRef.current = false;
                      try {
                        e.currentTarget.releasePointerCapture(e.pointerId);
                      } catch {
                        // ignore
                      }
                    }}
                    onPointerCancel={() => {
                      padDraggingRef.current = false;
                    }}
                    className="relative w-[132px] h-[74px] shrink-0 rounded-md border border-slate-700/80 bg-[#04070f] overflow-hidden cursor-crosshair select-none touch-none"
                  >
                    {/* Subtle crosshair guides */}
                    <div
                      aria-hidden="true"
                      className="absolute inset-y-0 left-1/2 w-px bg-slate-800/80 pointer-events-none"
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-x-0 top-1/2 h-px bg-slate-800/80 pointer-events-none"
                    />
                    {/* 3x3 subtle snap guide dots */}
                    {[-0.65, 0, 0.65].map((sy) =>
                      [-0.65, 0, 0.65].map((sx) => (
                        <span
                          key={`${sx},${sy}`}
                          aria-hidden="true"
                          style={{
                            left: `${((sx + 1) * 0.5) * 100}%`,
                            top: `${((sy + 1) * 0.5) * 100}%`,
                          }}
                          className="absolute w-1 h-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-slate-700/90 pointer-events-none"
                        />
                      ))
                    )}
                    {/* Active Galaxy Reticle Marker */}
                    <div
                      aria-hidden="true"
                      style={{
                        left: `${((galaxyScreenPos.x + 1) * 0.5) * 100}%`,
                        top: `${((galaxyScreenPos.y + 1) * 0.5) * 100}%`,
                      }}
                      className="absolute -translate-x-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full border border-violet-300 bg-violet-400/35 shadow-[0_0_8px_rgba(167,139,250,0.85)] pointer-events-none"
                    />
                  </div>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="text-caption-2 text-slate-400 leading-snug">
                      Drag pad{showKeyHints() ? ', toggle ' : ' or toggle '}
                      <span className="text-violet-200">Move</span>
                      {showKeyHints() && (
                        <>
                          , or hold{' '}
                          <span className="font-mono-tabular text-slate-300">Shift+Drag</span>
                        </>
                      )}
                      .
                    </div>
                    <div className="font-mono-tabular text-caption-2 text-slate-300 flex items-center gap-2">
                      <span>
                        X:{' '}
                        <span className="text-cyan-300">
                          {galaxyScreenPos.x >= 0 ? '+' : ''}
                          {Math.round(galaxyScreenPos.x * 100)}%
                        </span>
                      </span>
                      <span>
                        Y:{' '}
                        <span className="text-violet-300">
                          {galaxyScreenPos.y >= 0 ? '+' : ''}
                          {Math.round(galaxyScreenPos.y * 100)}%
                        </span>
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* 3D Visual Layer Sub-Toggles */}
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <button
                type="button"
                aria-pressed={layerOptions.showDistanceRings}
                onClick={() =>
                  onChangeLayerOptions({ showDistanceRings: !layerOptions.showDistanceRings })
                }
                className={`px-2 py-1 rounded text-caption-2 font-medium border transition-colors cursor-pointer ${
                  layerOptions.showDistanceRings
                    ? 'border-violet-400/50 bg-violet-500/18 text-violet-100'
                    : 'border-slate-800 bg-[#070b14] text-slate-400 hover:text-slate-200'
                }`}
              >
                Distance Rings
              </button>
              {scaleMode === 'milky-way' ? (
                <>
                  <button
                    type="button"
                    aria-pressed={layerOptions.showArmLabels}
                    onClick={() =>
                      onChangeLayerOptions({ showArmLabels: !layerOptions.showArmLabels })
                    }
                    className={`px-2 py-1 rounded text-caption-2 font-medium border transition-colors cursor-pointer ${
                      layerOptions.showArmLabels
                        ? 'border-violet-400/50 bg-violet-500/18 text-violet-100'
                        : 'border-slate-800 bg-[#070b14] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Spiral Arm Guides
                  </button>
                  <button
                    type="button"
                    aria-pressed={layerOptions.showGalacticStructures}
                    onClick={() =>
                      onChangeLayerOptions({
                        showGalacticStructures: !layerOptions.showGalacticStructures,
                      })
                    }
                    title="Toggle 3D Fermi/eROSITA Bubbles, Local Bubble, Radcliffe Wave, and Sagittarius Stream"
                    className={`px-2 py-1 rounded text-caption-2 font-medium border transition-colors cursor-pointer ${
                      layerOptions.showGalacticStructures
                        ? 'border-pink-400/55 bg-pink-500/18 text-pink-100'
                        : 'border-slate-800 bg-[#070b14] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    3D Structures
                  </button>
                  <button
                    type="button"
                    aria-pressed={layerOptions.showGammaXrayBubbles}
                    onClick={() => {
                      const next = !layerOptions.showGammaXrayBubbles;
                      onChangeLayerOptions({
                        showGammaXrayBubbles: next,
                        ...(next && !layerOptions.showGalacticStructures
                          ? { showGalacticStructures: true }
                          : {}),
                      });
                    }}
                    title="Gamma/X-ray view (false colour): reveals Fermi gamma-ray & eROSITA X-ray bubble colours"
                    className={`px-2 py-1 rounded text-caption-2 font-medium border transition-colors cursor-pointer ${
                      layerOptions.showGammaXrayBubbles
                        ? 'border-rose-400/60 bg-rose-500/20 text-rose-100'
                        : 'border-slate-800 bg-[#070b14] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Gamma/X-ray view (false colour)
                  </button>
                  <button
                    type="button"
                    aria-pressed={layerOptions.showBlackHoles}
                    onClick={() =>
                      onChangeLayerOptions({ showBlackHoles: !layerOptions.showBlackHoles })
                    }
                    title="Show public-domain Milky Way black holes (ESA Gaia DR4, Chandra, HST, EHT)"
                    className={`px-2 py-1 rounded text-caption-2 font-medium border transition-colors cursor-pointer ${
                      layerOptions.showBlackHoles
                        ? 'border-amber-400/60 bg-amber-500/18 text-amber-100'
                        : 'border-slate-800 bg-[#070b14] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Black Holes ({MILKY_WAY_BLACK_HOLES.length})
                  </button>
                </>
              ) : scaleMode === 'local-group' ? (
                <>
                  <button
                    type="button"
                    aria-pressed={layerOptions.showDropStems}
                    onClick={() =>
                      onChangeLayerOptions({ showDropStems: !layerOptions.showDropStems })
                    }
                    className={`px-2 py-1 rounded text-caption-2 font-medium border transition-colors cursor-pointer ${
                      layerOptions.showDropStems
                        ? 'border-violet-400/50 bg-violet-500/18 text-violet-100'
                        : 'border-slate-800 bg-[#070b14] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    3D Stems
                  </button>
                  <button
                    type="button"
                    aria-pressed={layerOptions.showGroupFilaments}
                    onClick={() =>
                      onChangeLayerOptions({
                        showGroupFilaments: !layerOptions.showGroupFilaments,
                      })
                    }
                    className={`px-2 py-1 rounded text-caption-2 font-medium border transition-colors cursor-pointer ${
                      layerOptions.showGroupFilaments
                        ? 'border-violet-400/50 bg-violet-500/18 text-violet-100'
                        : 'border-slate-800 bg-[#070b14] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Group Filaments
                  </button>
                  <button
                    type="button"
                    aria-pressed={Boolean(filters.planetEvidenceOnly)}
                    onClick={() =>
                      onChangeFilters({
                        ...filters,
                        planetEvidenceOnly: !filters.planetEvidenceOnly,
                      })
                    }
                    title="Filter to galaxies with confirmed planets, candidates, or observed protoplanetary disks"
                    className={`px-2 py-1 rounded text-caption-2 font-medium border transition-colors cursor-pointer ${
                      filters.planetEvidenceOnly
                        ? 'border-emerald-400/55 bg-emerald-500/18 text-emerald-100'
                        : 'border-slate-800 bg-[#070b14] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Planet Evidence
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    aria-pressed={layerOptions.showDropStems}
                    onClick={() =>
                      onChangeLayerOptions({ showDropStems: !layerOptions.showDropStems })
                    }
                    className={`px-2 py-1 rounded text-caption-2 font-medium border transition-colors cursor-pointer ${
                      layerOptions.showDropStems
                        ? 'border-fuchsia-400/50 bg-fuchsia-500/18 text-fuchsia-100'
                        : 'border-slate-800 bg-[#070b14] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    3D Stems
                  </button>
                  <button
                    type="button"
                    aria-pressed={layerOptions.showCosmicFlows}
                    onClick={() =>
                      onChangeLayerOptions({ showCosmicFlows: !layerOptions.showCosmicFlows })
                    }
                    title="Toggle animated Cosmicflows-4 peculiar-velocity streamlines toward Laniakea & Shapley"
                    className={`px-2 py-1 rounded text-caption-2 font-medium border transition-colors cursor-pointer ${
                      layerOptions.showCosmicFlows
                        ? 'border-cyan-400/55 bg-cyan-500/18 text-cyan-100'
                        : 'border-slate-800 bg-[#070b14] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Velocity Flows
                  </button>
                  <button
                    type="button"
                    aria-pressed={layerOptions.showCosmicVoids}
                    onClick={() =>
                      onChangeLayerOptions({ showCosmicVoids: !layerOptions.showCosmicVoids })
                    }
                    title="Toggle 3D Cosmic Void spheres (Local Void, Dipole Repeller, Boötes Void)"
                    className={`px-2 py-1 rounded text-caption-2 font-medium border transition-colors cursor-pointer ${
                      layerOptions.showCosmicVoids
                        ? 'border-indigo-400/55 bg-indigo-500/20 text-indigo-100'
                        : 'border-slate-800 bg-[#070b14] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Cosmic Voids
                  </button>
                </>
              )}
            </div>

            {/* Live CDS SIMBAD Astronomical Catalog Lookup */}
            <div className="rounded-lg border border-slate-800/90 bg-[#070b14] px-2.5 py-2 space-y-2">
              <button
                type="button"
                onClick={() => setSimbadOpen((o) => !o)}
                aria-expanded={simbadOpen}
                className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
              >
                <span className="flex items-center gap-1.5 text-[11px] font-medium text-slate-200">
                  <Database className="w-3.5 h-3.5 text-cyan-400 shrink-0" aria-hidden="true" />
                  <span>SIMBAD Live Catalog Lookup</span>
                </span>
                <span className="flex items-center gap-1 text-caption-2 font-mono-tabular text-slate-400">
                  <span>{simbadResult ? simbadResult.mainId : 'CDS TAP'}</span>
                  {simbadOpen ? (
                    <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </span>
              </button>

              {simbadOpen && (
                <div className="space-y-2 pt-1 border-t border-slate-800/80">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void runSimbadLookup(simbadQuery);
                    }}
                    className="flex items-center gap-1.5"
                  >
                    <div className="relative flex-1 min-w-0">
                      <Search
                        className="w-3.5 h-3.5 text-slate-500 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        type="text"
                        value={simbadQuery}
                        onChange={(e) => setSimbadQuery(e.target.value)}
                        placeholder="M87, NGC 1275, 3C 273, Betelgeuse..."
                        aria-label="Search CDS SIMBAD astronomical database"
                        maxLength={64}
                        className="w-full pl-7 pr-2 py-1 rounded border border-slate-700/90 bg-[#050811] text-[11px] text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-cyan-400"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={simbadLoading || !simbadQuery.trim()}
                      className="inline-flex items-center justify-center gap-1 px-2.5 py-1 rounded border border-cyan-500/50 bg-cyan-500/15 hover:bg-cyan-500/25 disabled:opacity-45 disabled:cursor-not-allowed text-[11px] font-medium text-cyan-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {simbadLoading ? (
                        <Loader2 className="w-3 h-3 animate-spin shrink-0" aria-hidden="true" />
                      ) : (
                        <span>Lookup</span>
                      )}
                    </button>
                  </form>

                  <div className="flex flex-wrap items-center gap-1">
                    {SIMBAD_QUICK_EXAMPLES.map((ex) => (
                      <button
                        key={ex}
                        type="button"
                        disabled={simbadLoading}
                        onClick={() => void runSimbadLookup(ex)}
                        className="px-1.5 py-0.5 rounded border border-slate-800 bg-[#0b1222] hover:border-cyan-400/50 hover:text-cyan-100 disabled:opacity-50 text-caption-2 font-mono-tabular text-slate-300 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        {ex}
                      </button>
                    ))}
                  </div>

                  {simbadError && (
                    <div
                      role="alert"
                      className="rounded border border-rose-500/40 bg-rose-950/30 px-2 py-1.5 text-caption-2 text-rose-200 leading-snug"
                    >
                      {simbadError}
                    </div>
                  )}

                  {simbadResult && (
                    <div className="rounded border border-slate-800 bg-[#0b1222] p-2.5 space-y-1.5 text-caption-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-white truncate">
                            {simbadResult.mainId}
                          </div>
                          <div className="text-slate-400 font-mono-tabular truncate">
                            <span>{simbadResult.objectTypeLabel}</span>
                            {simbadResult.spectralType && (
                              <>
                                <span aria-hidden="true"> · </span>
                                <span className="text-cyan-300">{simbadResult.spectralType}</span>
                              </>
                            )}
                            {simbadResult.morphType && (
                              <>
                                <span aria-hidden="true"> · </span>
                                <span className="text-violet-300">{simbadResult.morphType}</span>
                              </>
                            )}
                            {simbadResult.cached && (
                              <span className="text-slate-400"> · Cached</span>
                            )}
                          </div>
                        </div>
                        <a
                          href={simbadResult.referenceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Open official CDS SIMBAD entry"
                          className="inline-flex items-center gap-1 text-caption-2 text-cyan-300 hover:text-cyan-200 shrink-0"
                        >
                          <span>SIMBAD</span>
                          <ExternalLink className="w-2.5 h-2.5" aria-hidden="true" />
                        </a>
                      </div>

                      <div className="grid grid-cols-2 gap-x-2 gap-y-1 font-mono-tabular text-caption-2 pt-1 border-t border-slate-800/80">
                        <div>
                          <span className="text-slate-400">Distance: </span>
                          <span className="text-slate-200">{simbadResult.distanceLabel}</span>
                        </div>
                        {simbadResult.magnitudeV !== null && (
                          <div>
                            <span className="text-slate-400">V Mag: </span>
                            <span className="text-slate-200">{simbadResult.magnitudeV.toFixed(2)}</span>
                          </div>
                        )}
                        {simbadResult.raDeg !== null && simbadResult.decDeg !== null && (
                          <div className="col-span-2">
                            <span className="text-slate-400">J2000: </span>
                            <span className="text-slate-200">
                              RA {simbadResult.raDeg.toFixed(3)}° · Dec{' '}
                              {simbadResult.decDeg >= 0 ? '+' : ''}
                              {simbadResult.decDeg.toFixed(3)}°
                            </span>
                          </div>
                        )}
                        {simbadResult.galLonDeg !== null && simbadResult.galLatDeg !== null && (
                          <div className="col-span-2">
                            <span className="text-slate-400">Galactic: </span>
                            <span className="text-violet-300">
                              l = {simbadResult.galLonDeg.toFixed(2)}° · b ={' '}
                              {simbadResult.galLatDeg >= 0 ? '+' : ''}
                              {simbadResult.galLatDeg.toFixed(2)}°
                            </span>
                          </div>
                        )}
                        {(simbadResult.radialVelocityKmS !== null || simbadResult.redshift !== null) && (
                          <div className="col-span-2">
                            {simbadResult.radialVelocityKmS !== null && (
                              <>
                                <span className="text-slate-400">RV: </span>
                                <span className="text-slate-200">
                                  {simbadResult.radialVelocityKmS > 0 ? '+' : ''}
                                  {simbadResult.radialVelocityKmS.toFixed(1)} km/s
                                </span>
                              </>
                            )}
                            {simbadResult.radialVelocityKmS !== null && simbadResult.redshift !== null && (
                              <span className="text-slate-400"> · </span>
                            )}
                            {simbadResult.redshift !== null && (
                              <>
                                <span className="text-slate-400">z: </span>
                                <span className="text-slate-200">{simbadResult.redshift.toFixed(5)}</span>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {scaleMode === 'local-group' && !enteredGalaxyNode && (
              <>
                {/* Search Input */}
                <div className="relative">
                  <Search
                    className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={filters.query}
                    onChange={(e) => onChangeFilters({ ...filters, query: e.target.value })}
                    placeholder="Search galaxy, candidate (M51-ULS-1b), or gas..."
                    aria-label="Search neighboring galaxies, planet candidates, or detected gases"
                    className="w-full pl-8 pr-7 py-1.5 rounded-lg border border-slate-800 bg-[#070b14] text-xs text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-violet-400/65"
                  />
                  {filters.query && (
                    <button
                      type="button"
                      onClick={() => onChangeFilters({ ...filters, query: '' })}
                      aria-label="Clear galaxy search"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Region Filter Strip */}
                <div
                  role="group"
                  aria-label="Galaxy region filter"
                  className="flex items-center gap-0.5 p-0.5 rounded-lg border border-slate-800 bg-[#070b14] overflow-x-auto orrery-scroll"
                >
                  {REGION_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={filters.region === opt.id}
                      onClick={() => onChangeFilters({ ...filters, region: opt.id })}
                      className={`px-2 py-1 rounded text-caption-2 font-medium whitespace-nowrap transition-colors cursor-pointer ${
                        filters.region === opt.id
                          ? 'bg-violet-500/25 text-violet-100 border border-violet-400/50'
                          : 'text-slate-400 border border-transparent hover:text-slate-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </>
            )}

            {scaleMode === 'cosmic-web' && onChangeCosmicWebFilters && (
              <>
                {/* Cosmic Web Search Input */}
                <div className="relative">
                  <Search
                    className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={cosmicWebFilters.query}
                    onChange={(e) =>
                      onChangeCosmicWebFilters({ ...cosmicWebFilters, query: e.target.value })
                    }
                    placeholder="Search Laniakea, Shapley, Void, MoM-z14..."
                    aria-label="Search cosmic web superclusters, clusters, voids, or JWST horizon"
                    className="w-full pl-8 pr-7 py-1.5 rounded-lg border border-slate-800 bg-[#070b14] text-xs text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-fuchsia-400/65"
                  />
                  {cosmicWebFilters.query && (
                    <button
                      type="button"
                      onClick={() =>
                        onChangeCosmicWebFilters({ ...cosmicWebFilters, query: '' })
                      }
                      aria-label="Clear cosmic web search"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Cosmic Web Category Filter Strip */}
                <div
                  role="group"
                  aria-label="Cosmic web structure category filter"
                  className="flex items-center gap-0.5 p-0.5 rounded-lg border border-slate-800 bg-[#070b14] overflow-x-auto orrery-scroll"
                >
                  {COSMIC_WEB_CATEGORY_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={cosmicWebFilters.category === opt.id}
                      onClick={() =>
                        onChangeCosmicWebFilters({ ...cosmicWebFilters, category: opt.id })
                      }
                      className={`px-2 py-1 rounded text-caption-2 font-medium whitespace-nowrap transition-colors cursor-pointer ${
                        cosmicWebFilters.category === opt.id
                          ? 'bg-fuchsia-500/25 text-fuchsia-100 border border-fuchsia-400/50'
                          : 'text-slate-400 border border-transparent hover:text-slate-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>

          {/* Deep-Inside Galaxy Explorer View (when user enters ANY galaxy) */}
          {enteredGalaxyNode && (
            <div className="p-3.5 border-b border-slate-800/80 bg-[#070b14]/90 space-y-3">
              {/* Exit Breadcrumb Banner */}
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onEnterGalaxy?.(null)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-cyan-400/50 bg-cyan-500/14 hover:bg-cyan-500/25 text-[11px] font-medium text-cyan-100 transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Back to {allGalaxyNodes.length} Galaxies</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSelectInteriorObject?.(null, false)}
                  className="text-caption-2 text-slate-400 hover:text-white px-2 py-1 rounded border border-slate-800 hover:border-slate-600 cursor-pointer"
                >
                  Galaxy Overview
                </button>
              </div>

              {/* Galaxy Interior Summary Header */}
              <div className="rounded-lg border border-slate-800/85 bg-[#0b1222] p-2.5 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-white truncate">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: enteredGalaxyNode.galaxy.colorHex }}
                    />
                    <span className="truncate">{enteredGalaxyNode.galaxy.name}</span>
                  </span>
                  <span className="text-caption-2 font-mono-tabular text-violet-300 shrink-0">
                    {formatGalacticDistance(enteredGalaxyNode.galaxy.distanceMly)}
                  </span>
                </div>
                <div className="text-caption-2 font-mono-tabular text-slate-400">
                  {enteredGalaxyNode.galaxy.catalogId} · {enteredGalaxyNode.galaxy.diameterKly.toFixed(0)} kly ·{' '}
                  {enteredGalaxyNode.galaxy.massLabel}
                </div>
                <p className="text-caption-2 text-slate-300 leading-snug">
                  Click any visible nebula, star cluster, black hole, planet disk, or asteroid belt in 3D to fly close and inspect inside.
                </p>
              </div>

              <GalaxyRealImagesStrip
                query={getGalaxyImageSearchQuery(enteredGalaxyNode.galaxy)}
              />

              {/* Active Interior Object Telemetry + Cutaway Card */}
              {selectedInteriorObject && (
                <div className="rounded-lg border border-cyan-400/45 bg-[#091223] p-3 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0 ring-2 ring-white/20"
                          style={{ backgroundColor: selectedInteriorObject.colorHex }}
                        />
                        <h3 className="text-xs font-semibold text-white truncate">
                          {selectedInteriorObject.name}
                        </h3>
                      </div>
                      <p className="text-caption-2 text-cyan-300/90 font-mono-tabular mt-0.5 truncate">
                        {selectedInteriorObject.categoryLabel} · {selectedInteriorObject.catalogTag}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSelectInteriorObject?.(null, false)}
                      className="text-caption-2 text-slate-400 hover:text-white px-1.5 py-0.5 rounded border border-slate-800 cursor-pointer shrink-0"
                    >
                      Overview
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 font-mono-tabular text-caption-2">
                    <div className="px-2 py-1.5 rounded bg-[#070b14] border border-slate-800/80">
                      <div className="text-caption-2 text-slate-400">Scale / Mass</div>
                      <div className="text-amber-200 font-medium truncate">
                        {selectedInteriorObject.massOrScaleLabel}
                      </div>
                    </div>
                    <div className="px-2 py-1.5 rounded bg-[#070b14] border border-slate-800/80">
                      <div className="text-caption-2 text-slate-400">From Core</div>
                      <div className="text-sky-200 font-medium truncate">
                        {selectedInteriorObject.distanceFromCoreKly === 0
                          ? 'Galactic Core'
                          : `${selectedInteriorObject.distanceFromCoreKly.toFixed(1)} kly`}
                      </div>
                    </div>
                    <div className="col-span-2 px-2 py-1.5 rounded bg-[#070b14] border border-slate-800/80">
                      <div className="text-caption-2 text-slate-400">Age / Physical State</div>
                      <div className="text-violet-200 font-medium truncate">
                        {selectedInteriorObject.ageOrStateLabel}
                      </div>
                    </div>
                  </div>

                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    {selectedInteriorObject.summary}
                  </p>

                  <div className="flex flex-wrap gap-1">
                    {selectedInteriorObject.composition.map((comp) => (
                      <span
                        key={comp}
                        className="px-1.5 py-0.5 rounded bg-[#070b14] border border-slate-800 text-caption-2 font-mono-tabular text-slate-300"
                      >
                        {comp}
                      </span>
                    ))}
                  </div>

                  <div className="text-caption-2 font-mono-tabular text-emerald-300/80 truncate">
                    Source: {selectedInteriorObject.observatorySource}
                  </div>

                  {/* Interactive Internal Cutaway Structure */}
                  <InteriorAnatomyViewer
                    layers={selectedInteriorObject.interiorLayers}
                    autoExpanded={interiorObjectDeepMode}
                    objectKey={selectedInteriorObject.id}
                  />

                  <div className="flex items-center gap-1.5">
                    {selectedInteriorObject.canGoInside && (
                      <button
                        type="button"
                        onClick={() => onToggleInteriorObjectDeepMode?.()}
                        aria-pressed={interiorObjectDeepMode}
                        className={`flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          interiorObjectDeepMode
                            ? 'border-cyan-300/75 bg-cyan-500/26 text-cyan-100'
                            : 'border-cyan-400/55 bg-cyan-500/16 hover:bg-cyan-500/26 text-cyan-100'
                        }`}
                      >
                        <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{interiorObjectDeepMode ? 'Inside Object' : 'Go Inside Object'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onFlyToTarget}
                      className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md border border-violet-400/50 bg-violet-500/18 hover:bg-violet-500/28 text-xs font-medium text-violet-100 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Fly Close</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Clickable List of Every Object Inside This Galaxy */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>Objects Inside {enteredGalaxyNode.galaxy.name} ({enteredGalaxyObjects.length})</span>
                  <span className="font-mono-tabular text-caption-2 text-cyan-300/80">
                    All clickable
                  </span>
                </div>
                <div className="space-y-1">
                  {enteredGalaxyObjects.map((obj) => {
                    const isSel = selectedInteriorObjectId === obj.id;
                    return (
                      <button
                        key={obj.id}
                        type="button"
                        onClick={() => onSelectInteriorObject?.(obj.id, false)}
                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                          isSel
                            ? 'border-cyan-400/70 bg-cyan-500/18 text-white'
                            : 'border-slate-800/80 bg-[#070b14] hover:border-cyan-500/45 hover:bg-slate-800/45 text-slate-200'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0 ring-1 ring-white/20"
                            style={{ backgroundColor: obj.colorHex }}
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold truncate">{obj.name}</div>
                            <div className="text-caption-2 text-slate-400 font-mono-tabular truncate">
                              <span className="text-cyan-300/90">{obj.categoryLabel}</span>
                              <span aria-hidden="true"> · </span>
                              <span>{obj.massOrScaleLabel}</span>
                            </div>
                          </div>
                        </div>
                        <span className="font-mono-tabular text-caption-2 text-slate-400 shrink-0">
                          {obj.distanceFromCoreKly === 0
                            ? 'Core'
                            : `${obj.distanceFromCoreKly.toFixed(1)} kly`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Selected Target Scientific Telemetry Card (Milky Way Mode) */}
          {!enteredGalaxyNode && scaleMode === 'milky-way' && (
            <div className="p-3.5 border-b border-slate-800/80 bg-[#070b14]/80 space-y-2.5">
              {selectedBlackHole && selectedBlackHole.scope === 'milky-way' ? (
                <>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="w-2.5 h-2.5 rounded-full bg-black shrink-0 ring-2"
                          style={{ boxShadow: `0 0 0 1.5px ${selectedBlackHole.colorHex}` }}
                        />
                        <h3 className="text-xs font-semibold text-white truncate">
                          {selectedBlackHole.name}
                        </h3>
                      </div>
                      <p className="text-caption-2 text-amber-300/90 font-mono-tabular mt-0.5 truncate">
                        {selectedBlackHole.categoryLabel} · {selectedBlackHole.yearLabel}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSelectBlackHole?.(null)}
                      aria-label="Clear selected black hole"
                      className="text-caption-2 text-slate-400 hover:text-white px-1.5 py-0.5 rounded border border-slate-800 cursor-pointer shrink-0"
                    >
                      Overview
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 font-mono-tabular text-[11px]">
                    <div className="px-2 py-1.5 rounded bg-[#0c1324] border border-slate-800/80">
                      <div className="text-caption-2 text-slate-400">Black Hole Mass</div>
                      <div className="text-amber-200 font-medium">
                        {selectedBlackHole.massLabel}
                      </div>
                    </div>
                    <div className="px-2 py-1.5 rounded bg-[#0c1324] border border-slate-800/80">
                      <div className="text-caption-2 text-slate-400">Distance from Earth</div>
                      <div className="text-sky-200 font-medium">
                        {selectedBlackHole.distanceLabel}
                      </div>
                    </div>
                    <div className="px-2 py-1.5 rounded bg-[#0c1324] border border-slate-800/80 col-span-2">
                      <div className="text-caption-2 text-slate-400">Constellation · Environment</div>
                      <div className="text-violet-200 font-medium truncate">
                        {selectedBlackHole.constellation} · {selectedBlackHole.environmentLabel}
                      </div>
                    </div>
                  </div>

                  <BlackHoleScienceDetails
                    blackHole={selectedBlackHole}
                    onOpenCloseUp={setCloseUpBlackHole}
                  />

                  <div className="rounded-lg border border-slate-800/80 bg-[#0b1222] p-2.5 space-y-1 text-caption-2">
                    <div className="text-slate-400 font-mono-tabular">
                      <span className="text-slate-400">Method: </span>
                      {selectedBlackHole.discoveryMethod}
                    </div>
                    <div className="text-emerald-300/80 font-mono-tabular">
                      <span className="text-slate-400">Source: </span>
                      {selectedBlackHole.publicDomainSource}
                    </div>
                  </div>

                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    {selectedBlackHole.highlights}
                  </p>

                  <SeenByRomanButton entityId={selectedBlackHole.id} />

                  <button
                    type="button"
                    onClick={onFlyToTarget}
                    className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md border border-amber-400/50 bg-amber-500/18 hover:bg-amber-500/28 text-xs font-medium text-amber-100 transition-colors cursor-pointer"
                  >
                    <Crosshair className="w-3.5 h-3.5" />
                    <span>Center Black Hole</span>
                  </button>
                </>
              ) : selectedMwStructure ? (
                <>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: selectedMwStructure.colorHex }}
                        />
                        <h3 className="text-xs font-semibold text-white truncate">
                          {selectedMwStructure.name}
                        </h3>
                      </div>
                      <p className="text-caption-2 text-pink-300/90 font-mono-tabular mt-0.5 truncate">
                        3D Galactic Structure · {selectedMwStructure.scaleLabel}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSelectMilkyWayStructure?.(null)}
                      className="text-caption-2 text-slate-400 hover:text-white px-1.5 py-0.5 rounded border border-slate-800 cursor-pointer shrink-0"
                    >
                      Overview
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    {selectedMwStructure.summary}
                  </p>
                  <div className="text-caption-2 font-mono-tabular text-emerald-300/80">
                    Source: {selectedMwStructure.source}
                  </div>
                  <button
                    type="button"
                    onClick={onFlyToTarget}
                    className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md border border-pink-400/55 bg-pink-500/18 hover:bg-pink-500/28 text-xs font-medium text-pink-100 transition-colors cursor-pointer"
                  >
                    <Crosshair className="w-3.5 h-3.5" />
                    <span>Center Structure</span>
                  </button>
                </>
              ) : selectedLandmark ? (
                <>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: selectedLandmark.colorHex }}
                        />
                        <h3 className="text-xs font-semibold text-white truncate">
                          {selectedLandmark.name}
                        </h3>
                        {getNasaSupernovaAssetByLandmarkId(selectedLandmark.id) && (
                          <span
                            title={
                              getNasaSupernovaAssetByLandmarkId(selectedLandmark.id)
                                ?.observatorySource
                            }
                            className="inline-flex items-center px-1.5 py-0.5 rounded bg-teal-500/15 border border-teal-400/35 text-caption-2 font-mono-tabular text-teal-200 shrink-0"
                          >
                            NASA 3D Shell
                          </span>
                        )}
                      </div>
                      <p className="text-caption-2 text-slate-400 font-mono-tabular mt-0.5">
                        {selectedLandmark.massLabel} · {selectedLandmark.ageOrPeriodLabel}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSelectLandmark(null)}
                      aria-label="Clear selected landmark"
                      className="text-caption-2 text-slate-400 hover:text-white px-1.5 py-0.5 rounded border border-slate-800 cursor-pointer shrink-0"
                    >
                      Overview
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 font-mono-tabular text-[11px]">
                    <div className="px-2 py-1.5 rounded bg-[#0c1324] border border-slate-800/80">
                      <div className="text-caption-2 text-slate-400">From Sgr A*</div>
                      <div className="text-violet-200 font-medium">
                        {selectedLandmark.distanceFromCenterKly.toFixed(1)} kly
                      </div>
                    </div>
                    <div className="px-2 py-1.5 rounded bg-[#0c1324] border border-slate-800/80">
                      <div className="text-caption-2 text-slate-400">From Sol</div>
                      <div className="text-sky-200 font-medium">
                        {selectedLandmark.distanceFromSunKly.toFixed(1)} kly
                      </div>
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    {selectedLandmark.highlights}
                  </p>

                  <RealAstronomyPhotoCard
                    entityId={selectedLandmark.id}
                    queryName={selectedLandmark.name}
                    category="nebula"
                    accent="violet"
                    compact
                  />

                  <SeenByRomanButton entityId={selectedLandmark.id} />

                  <PlanetaryAtmosphereTelemetry
                    data={selectedLandmark.planetaryData}
                    onJumpToSystem={onJumpToSystem}
                  />

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={onFlyToTarget}
                      className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md border border-violet-400/50 bg-violet-500/18 hover:bg-violet-500/28 text-xs font-medium text-violet-100 transition-colors cursor-pointer"
                    >
                      <Crosshair className="w-3.5 h-3.5" />
                      <span>Center View</span>
                    </button>
                    {selectedLandmark.category === 'solar-system' && (
                      <button
                        type="button"
                        onClick={onReturnToSolarSystem}
                        className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md border border-cyan-400/55 bg-cyan-500/18 hover:bg-cyan-500/28 text-xs font-medium text-cyan-100 transition-colors cursor-pointer"
                      >
                        <span>Enter Orrery</span>
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
                      <span className="text-xs font-semibold text-white">
                        {MILKY_WAY_SUMMARY.name} · {MILKY_WAY_SUMMARY.type}
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 font-mono-tabular text-[11px]">
                    <div className="px-2 py-1.5 rounded bg-[#0c1324] border border-slate-800/80">
                      <div className="text-caption-2 text-slate-400">Virial Mass</div>
                      <div className="text-amber-200 font-medium">
                        {MILKY_WAY_SUMMARY.virialMassSolar}
                      </div>
                    </div>
                    <div className="px-2 py-1.5 rounded bg-[#0c1324] border border-slate-800/80">
                      <div className="text-caption-2 text-slate-400">Sol Galactocentric</div>
                      <div className="text-sky-200 font-medium">
                        {MILKY_WAY_SUMMARY.solarRadiusKly.toFixed(2)} kly
                      </div>
                    </div>
                    <div className="px-2 py-1.5 rounded bg-[#0c1324] border border-slate-800/80">
                      <div className="text-caption-2 text-slate-400">Central SMBH</div>
                      <div className="text-violet-200 font-medium">
                        {MILKY_WAY_SUMMARY.smbhMassSolar}
                      </div>
                    </div>
                    <div className="px-2 py-1.5 rounded bg-[#0c1324] border border-slate-800/80">
                      <div className="text-caption-2 text-slate-400">Galactic Year</div>
                      <div className="text-emerald-200 font-medium">
                        {MILKY_WAY_SUMMARY.galacticYearMyr} Myr
                      </div>
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    {MILKY_WAY_SUMMARY.notes}
                  </p>
                  <RealAstronomyPhotoCard
                    entityId="gal-milky-way"
                    queryName="Milky Way Galactic Center"
                    category="galaxy"
                    accent="violet"
                    compact
                  />
                  {milkyWayNode && (
                    <PlanetaryAtmosphereTelemetry
                      data={milkyWayNode.galaxy.planetaryData}
                      onJumpToSystem={onJumpToSystem}
                    />
                  )}
                </>
              )}
            </div>
          )}

          {/* Selected Galaxy Telemetry + Planets & Atmospheric Data (Local Group Mode) */}
          {!enteredGalaxyNode && scaleMode === 'local-group' && selectedGalaxyNode && (
            <div className="p-3.5 border-b border-slate-800/80 bg-[#070b14]/80 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: selectedGalaxyNode.galaxy.colorHex }}
                    />
                    <h3 className="text-xs font-semibold text-white truncate">
                      {selectedGalaxyNode.galaxy.name}
                    </h3>
                  </div>
                  <p className="text-caption-2 text-slate-400 font-mono-tabular mt-0.5 truncate">
                    {selectedGalaxyNode.galaxy.catalogId} · {selectedGalaxyNode.galaxy.morphology}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectGalaxy(null)}
                  className="text-caption-2 text-slate-400 hover:text-white px-1.5 py-0.5 rounded border border-slate-800 cursor-pointer shrink-0"
                >
                  Overview
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1.5 font-mono-tabular text-[11px]">
                <div className="px-2 py-1.5 rounded bg-[#0c1324] border border-slate-800/80">
                  <div className="text-caption-2 text-slate-400">Distance</div>
                  <div className="text-sky-200 font-medium">
                    {formatGalacticDistance(selectedGalaxyNode.galaxy.distanceMly)}
                    {selectedGalaxyNode.distanceMpc >= 0.05 && (
                      <span className="text-caption-2 text-slate-400 ml-1">
                        ({selectedGalaxyNode.distanceMpc.toFixed(2)} Mpc)
                      </span>
                    )}
                  </div>
                </div>
                <div className="px-2 py-1.5 rounded bg-[#0c1324] border border-slate-800/80">
                  <div className="text-caption-2 text-slate-400">Diameter / Mass</div>
                  <div className="text-amber-200 font-medium truncate">
                    {selectedGalaxyNode.galaxy.diameterKly.toFixed(0)} kly ·{' '}
                    {selectedGalaxyNode.galaxy.massLabel}
                  </div>
                </div>
                <div className="px-2 py-1.5 rounded bg-[#0c1324] border border-slate-800/80">
                  <div className="text-caption-2 text-slate-400">Radial Velocity</div>
                  <div
                    className={`font-medium truncate ${
                      selectedGalaxyNode.galaxy.radialVelocityKmS < 0
                        ? 'text-cyan-300'
                        : selectedGalaxyNode.galaxy.radialVelocityKmS > 0
                          ? 'text-rose-300'
                          : 'text-slate-300'
                    }`}
                  >
                    {formatRadialVelocity(selectedGalaxyNode.galaxy.radialVelocityKmS)}
                  </div>
                </div>
                <div className="px-2 py-1.5 rounded bg-[#0c1324] border border-slate-800/80">
                  <div className="text-caption-2 text-slate-400">Galactic (l, b)</div>
                  <div className="text-violet-200 font-medium">
                    {selectedGalaxyNode.galaxy.galLonDeg.toFixed(1)}°,{' '}
                    {selectedGalaxyNode.galaxy.galLatDeg >= 0 ? '+' : ''}
                    {selectedGalaxyNode.galaxy.galLatDeg.toFixed(1)}°
                  </div>
                </div>
              </div>

              <PlanetaryAtmosphereTelemetry
                data={selectedGalaxyNode.galaxy.planetaryData}
                onJumpToSystem={onJumpToSystem}
              />

              <RealAstronomyPhotoCard
                entityId={selectedGalaxyNode.galaxy.id}
                queryName={selectedGalaxyNode.galaxy.name}
                category="galaxy"
                accent="violet"
                compact
              />

              <SeenByRomanButton entityId={selectedGalaxyNode.galaxy.id} />

              <GalaxyRealImagesStrip
                query={getGalaxyImageSearchQuery(selectedGalaxyNode.galaxy)}
              />

              {(() => {
                const hostBlackHole = getExtragalacticBlackHoleByHostGalaxyId(
                  selectedGalaxyNode.galaxy.id
                );
                if (!hostBlackHole) return null;
                return (
                  <div className="rounded-lg border border-amber-500/30 bg-[#060a15] p-2.5 space-y-2">
                    <BlackHoleScienceDetails
                      blackHole={hostBlackHole}
                      onOpenCloseUp={setCloseUpBlackHole}
                      showHeader
                    />
                  </div>
                );
              })()}

              <p className="text-[11px] text-slate-400 leading-relaxed">
                {selectedGalaxyNode.galaxy.notes}
              </p>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onFlyToTarget}
                  className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md border border-violet-400/50 bg-violet-500/18 hover:bg-violet-500/28 text-xs font-medium text-violet-100 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Crosshair className="w-3.5 h-3.5" />
                  <span>Fly To Galaxy</span>
                </button>
                {selectedGalaxyNode.isMilkyWay ? (
                  <button
                    type="button"
                    onClick={() => onChangeScaleMode('milky-way')}
                    className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md border border-cyan-400/60 bg-cyan-500/20 hover:bg-cyan-500/30 text-xs font-medium text-cyan-100 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Go Deep Inside</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onEnterGalaxy?.(selectedGalaxyNode.galaxy.id)}
                    className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md border border-cyan-400/60 bg-cyan-500/20 hover:bg-cyan-500/30 text-xs font-medium text-cyan-100 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Go Deep Inside</span>
                  </button>
                )}
                {companionGalaxyNode && (
                  <button
                    type="button"
                    onClick={() => onSelectGalaxy(companionGalaxyNode.galaxy.id)}
                    title={`Jump to companion galaxy ${companionGalaxyNode.galaxy.name}`}
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md border border-slate-800 bg-[#0b1222] hover:border-violet-400/50 text-[11px] text-slate-300 hover:text-white transition-colors cursor-pointer"
                  >
                    <span className="truncate">
                      Companion: <strong className="font-medium text-slate-100">{companionGalaxyNode.galaxy.name}</strong>
                    </span>
                    <ArrowUpRight className="w-3.5 h-3.5 text-violet-300 shrink-0" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Selected Cosmic Web Structure Inspector (Cosmic Web Mode) */}
          {!enteredGalaxyNode && scaleMode === 'cosmic-web' && selectedCosmicWebNode && (
            <div className="p-3.5 border-b border-slate-800/80 bg-[#070b14]/80 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: selectedCosmicWebNode.record.colorHex }}
                    />
                    <h3 className="text-xs font-semibold text-white truncate">
                      {selectedCosmicWebNode.record.name}
                    </h3>
                  </div>
                  <p className="text-caption-2 text-fuchsia-300/90 font-mono-tabular mt-0.5 truncate">
                    {selectedCosmicWebNode.record.categoryLabel} · {selectedCosmicWebNode.record.basinLabel}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectCosmicWeb?.(null)}
                  className="text-caption-2 text-slate-400 hover:text-white px-1.5 py-0.5 rounded border border-slate-800 cursor-pointer shrink-0"
                >
                  Overview
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1.5 font-mono-tabular text-[11px]">
                <div className="px-2 py-1.5 rounded bg-[#0c1324] border border-slate-800/80">
                  <div className="text-caption-2 text-slate-400">Distance / Redshift</div>
                  <div className="text-sky-200 font-medium truncate">
                    {selectedCosmicWebNode.record.distanceLabel}
                  </div>
                </div>
                <div className="px-2 py-1.5 rounded bg-[#0c1324] border border-slate-800/80">
                  <div className="text-caption-2 text-slate-400">Mass / Density</div>
                  <div className="text-amber-200 font-medium truncate">
                    {selectedCosmicWebNode.record.massOrDensityLabel}
                  </div>
                </div>
                <div className="px-2 py-1.5 rounded bg-[#0c1324] border border-slate-800/80">
                  <div className="text-caption-2 text-slate-400">Physical Scale</div>
                  <div className="text-fuchsia-200 font-medium truncate">
                    {selectedCosmicWebNode.record.diameterMly >= 1
                      ? `${selectedCosmicWebNode.record.diameterMly.toFixed(0)} Mly`
                      : `${(selectedCosmicWebNode.record.diameterMly * 1000).toFixed(0)} kly`}
                  </div>
                </div>
                <div className="px-2 py-1.5 rounded bg-[#0c1324] border border-slate-800/80">
                  <div className="text-caption-2 text-slate-400">Galactic (l, b)</div>
                  <div className="text-violet-200 font-medium">
                    {selectedCosmicWebNode.record.galLonDeg.toFixed(0)}°,{' '}
                    {selectedCosmicWebNode.record.galLatDeg >= 0 ? '+' : ''}
                    {selectedCosmicWebNode.record.galLatDeg.toFixed(0)}°
                  </div>
                </div>
              </div>

              <div className="rounded-lg border border-slate-800/80 bg-[#0b1222] p-2.5 space-y-1 text-caption-2">
                <div className="text-cyan-200/90 font-mono-tabular">
                  <span className="text-slate-400">Cosmic Flow: </span>
                  {selectedCosmicWebNode.record.flowSummary}
                </div>
                <div className="text-slate-400 font-mono-tabular">
                  <span className="text-slate-400">Catalog: </span>
                  {selectedCosmicWebNode.record.catalogId}
                </div>
                <div className="text-emerald-300/80 font-mono-tabular">
                  <span className="text-slate-400">Data Source: </span>
                  {selectedCosmicWebNode.record.dataSource}
                </div>
              </div>

              <RealAstronomyPhotoCard
                entityId={selectedCosmicWebNode.record.id}
                queryName={selectedCosmicWebNode.record.name}
                category="deep-field"
                accent="violet"
                compact
              />

              <SeenByRomanButton entityId={selectedCosmicWebNode.record.id} />

              <p className="text-[11px] text-slate-300 leading-relaxed">
                {selectedCosmicWebNode.record.notes}
              </p>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onFlyToTarget}
                  className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md border border-fuchsia-400/50 bg-fuchsia-500/18 hover:bg-fuchsia-500/28 text-xs font-medium text-fuchsia-100 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Crosshair className="w-3.5 h-3.5" />
                  <span>Fly To Structure</span>
                </button>
                {selectedCosmicWebNode.isOrigin && (
                  <button
                    type="button"
                    onClick={() => onChangeScaleMode('local-group')}
                    className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md border border-violet-400/55 bg-violet-500/18 hover:bg-violet-500/28 text-xs font-medium text-violet-100 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <span>Enter {allGalaxyNodes.length} Galaxies</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Beyond the Galaxies 2025–2026 Frontier Quick Launch Banner (Cosmic Web Mode) */}
          {!enteredGalaxyNode && scaleMode === 'cosmic-web' && onOpenBeyondGalaxies && (
            <div className="px-3.5 py-2.5 border-b border-slate-800/80 bg-violet-950/20 flex items-center justify-between gap-2.5">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-violet-100 truncate">
                  What Lies Beyond the Galaxies?
                </div>
                <div className="text-caption-2 text-slate-400 truncate">
                  Quipu · Voids · JWST MoM-z14 · CMB Wall · Naked-Eye vs. Telescope
                </div>
              </div>
              <button
                type="button"
                onClick={() => onOpenBeyondGalaxies()}
                className="shrink-0 inline-flex items-center gap-1 rounded-md border border-violet-400/50 bg-violet-500/20 hover:bg-violet-500/30 px-2.5 py-1.5 text-[11px] font-medium text-violet-100 transition-colors cursor-pointer"
              >
                <Compass className="w-3 h-3" />
                <span>Explore</span>
              </button>
            </div>
          )}

          {/* Catalog List */}
          {enteredGalaxyNode ? null : scaleMode === 'milky-way' ? (
            <div className="p-3.5 space-y-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>Milky Way Landmarks ({MILKY_WAY_LANDMARKS.length})</span>
                  <span className="font-mono-tabular text-caption-2 text-slate-400">
                    Click to inspect
                  </span>
                </div>
                <div className="space-y-1">
                  {MILKY_WAY_LANDMARKS.map((lm) => {
                    const isSel = selectedLandmarkId === lm.id;
                    const pColor = getPlanetStatusColorClass(lm.planetaryData.planetStatus);
                    return (
                      <button
                        key={lm.id}
                        type="button"
                        onClick={() => onSelectLandmark(lm.id)}
                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                          isSel
                            ? 'border-violet-400/60 bg-violet-500/18 text-white'
                            : 'border-slate-800/80 bg-[#070b14] hover:border-slate-700 hover:bg-slate-800/45 text-slate-200'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0 ring-1 ring-white/20"
                            style={{ backgroundColor: lm.colorHex }}
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-semibold truncate">{lm.name}</span>
                              {getNasaSupernovaAssetByLandmarkId(lm.id) && (
                                <span className="px-1 py-0.5 rounded bg-teal-500/15 border border-teal-400/30 text-caption-2 font-mono-tabular text-teal-200 shrink-0">
                                  3D
                                </span>
                              )}
                            </div>
                            <div className="text-caption-2 text-slate-400 truncate font-mono-tabular">
                              <span className={pColor}>
                                {formatPlanetStatusCompact(lm.planetaryData)}
                              </span>
                              <span aria-hidden="true"> · </span>
                              <span>{formatAtmosphereStatusCompact(lm.planetaryData)}</span>
                            </div>
                          </div>
                        </div>
                        <span className="font-mono-tabular text-[11px] text-violet-300 shrink-0">
                          {lm.distanceFromCenterKly === 0
                            ? 'Core'
                            : `${lm.distanceFromCenterKly.toFixed(1)} kly`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Public-Domain Milky Way Black Holes Catalog */}
              <div className="space-y-1.5 pt-1 border-t border-slate-800/70">
                <div className="flex items-center justify-between text-[11px] text-amber-200/90">
                  <span className="flex items-center gap-1.5 font-medium">
                    <CircleDot className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                    <span>Known Milky Way Black Holes</span>
                  </span>
                  <span className="font-mono-tabular text-caption-2 text-slate-400">
                    ESA Gaia DR4 · Chandra
                  </span>
                </div>
                <div className="space-y-1">
                  {MILKY_WAY_BLACK_HOLES.map((bh) => {
                    const isSel = selectedBlackHoleId === bh.id;
                    const rsLabel = formatSchwarzschildRadius(
                      computeSchwarzschildRadiusKm(bh.massSolar)
                    );
                    return (
                      <button
                        key={bh.id}
                        type="button"
                        onClick={() => {
                          if (!layerOptions.showBlackHoles) {
                            onChangeLayerOptions({ showBlackHoles: true });
                          }
                          onSelectBlackHole?.(bh.id);
                        }}
                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                          isSel
                            ? 'border-amber-400/65 bg-amber-500/18 text-white'
                            : 'border-slate-800/80 bg-[#070b14] hover:border-amber-500/45 hover:bg-slate-800/45 text-slate-200'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full bg-black shrink-0"
                            style={{ boxShadow: `0 0 0 1.5px ${bh.colorHex}` }}
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold truncate">{bh.name}</div>
                            <div className="text-caption-2 text-slate-400 truncate font-mono-tabular">
                              <span className="text-amber-300/90">{bh.massLabel}</span>
                              <span aria-hidden="true"> · </span>
                              <span>rₛ {rsLabel}</span>
                              <span aria-hidden="true"> · </span>
                              <span>{bh.categoryLabel}</span>
                            </div>
                          </div>
                        </div>
                        <span className="font-mono-tabular text-[11px] text-sky-300 shrink-0">
                          {bh.distanceLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5 pt-1 border-t border-slate-800/70">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>Mapped Spiral Arms (BeSSeL VLBI)</span>
                  <span className="font-mono-tabular text-caption-2 text-slate-400">
                    {MILKY_WAY_SPIRAL_ARMS.length} arms
                  </span>
                </div>
                <div className="space-y-1">
                  {MILKY_WAY_SPIRAL_ARMS.map((arm) => (
                    <div
                      key={arm.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-slate-800/70 bg-[#070b14]/80"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: arm.colorHex }}
                        />
                        <span className="text-[11px] font-medium text-slate-200 truncate">
                          {arm.name}
                        </span>
                      </div>
                      <span className="font-mono-tabular text-caption-2 text-slate-400 shrink-0">
                        {arm.isMajor ? 'Primary' : 'Local/Minor'} · {arm.pitchAngleDeg}°
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* 3D Galactic Structures Anatomy Legend (All Clickable) */}
              <div className="space-y-1.5 pt-1 border-t border-slate-800/70">
                <div className="flex items-center justify-between text-[11px] text-pink-200/90">
                  <span>3D Galactic Structures ({MILKY_WAY_STRUCTURES.length})</span>
                  <span className="font-mono-tabular text-caption-2 text-slate-400">
                    {layerOptions.showGalacticStructures ? 'Click to fly' : 'Hidden'}
                  </span>
                </div>
                <div className="space-y-1">
                  {MILKY_WAY_STRUCTURES.map((st) => {
                    const isSel = selectedMilkyWayStructureId === st.id;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => {
                          if (!layerOptions.showGalacticStructures) {
                            onChangeLayerOptions({ showGalacticStructures: true });
                          }
                          onSelectMilkyWayStructure?.(st.id);
                        }}
                        className={`w-full text-left px-2.5 py-2 rounded-lg border space-y-0.5 transition-colors cursor-pointer ${
                          isSel
                            ? 'border-pink-400/65 bg-pink-500/18 text-white'
                            : 'border-slate-800/75 bg-[#070b14]/85 hover:border-pink-400/45 hover:bg-slate-800/45'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: st.colorHex }}
                            />
                            <span className="text-[11px] font-semibold text-slate-100 truncate">
                              {st.name}
                            </span>
                          </div>
                          <span className="font-mono-tabular text-caption-2 text-slate-400 shrink-0">
                            {st.scaleLabel}
                          </span>
                        </div>
                        <p className="text-caption-2 text-slate-400 leading-snug">{st.summary}</p>
                        <div className="text-caption-2 font-mono-tabular text-slate-400">
                          {st.source}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="pt-2 flex items-start gap-1.5 text-caption-2 text-slate-400 border-t border-slate-800/70 leading-snug">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400/80 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{BLACK_HOLE_PUBLIC_DOMAIN_ATTRIBUTION}</span>
              </div>
            </div>
          ) : scaleMode === 'local-group' ? (
            <div className="p-3.5 space-y-3">
              {/* Extragalactic Supermassive Black Holes Quick-Jump */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-amber-200/90">
                  <span className="flex items-center gap-1.5 font-medium">
                    <CircleDot className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                    <span>Extragalactic SMBHs ({EXTRAGALACTIC_BLACK_HOLES.length})</span>
                  </span>
                  <span className="font-mono-tabular text-caption-2 text-slate-400">
                    Click to fly
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-1">
                  {EXTRAGALACTIC_BLACK_HOLES.map((bh) => {
                    const isHostSelected = selectedGalaxyId === bh.hostGalaxyId;
                    const rsLabel = formatSchwarzschildRadius(
                      computeSchwarzschildRadiusKm(bh.massSolar)
                    );
                    return (
                      <div
                        key={bh.id}
                        className={`w-full flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg border transition-colors ${
                          isHostSelected
                            ? 'border-amber-400/60 bg-amber-500/15 text-white'
                            : 'border-slate-800/80 bg-[#070b14] hover:border-amber-500/45 text-slate-200'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (bh.hostGalaxyId) {
                              onSelectGalaxy(bh.hostGalaxyId);
                            }
                          }}
                          className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-full bg-black shrink-0"
                            style={{ boxShadow: `0 0 0 1.5px ${bh.colorHex}` }}
                          />
                          <div className="min-w-0">
                            <div className="text-[11px] font-semibold truncate">{bh.name}</div>
                            <div className="text-caption-2 text-slate-400 font-mono-tabular truncate">
                              <span className="text-amber-300/90">{bh.massLabel}</span>
                              <span aria-hidden="true"> · </span>
                              <span>rₛ {rsLabel}</span>
                            </div>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => setCloseUpBlackHole(bh)}
                          title={`See ${bh.name} up close`}
                          className="px-1.5 py-0.5 rounded border border-cyan-500/40 bg-cyan-500/12 hover:bg-cyan-500/25 text-caption-2 font-medium text-cyan-200 shrink-0 cursor-pointer"
                        >
                          Close-up
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5 pt-1 border-t border-slate-800/70">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>All Clickable Galaxies</span>
                  <span className="font-mono-tabular text-caption-2 text-slate-400">
                    Sorted by distance
                  </span>
                </div>

              {filteredGalaxyNodes.length === 0 ? (
                <div className="py-5 px-3 text-center space-y-2 border border-slate-800/80 rounded-lg bg-[#070b14]">
                  <p className="text-xs text-slate-300">No galaxies match the active filters.</p>
                  <button
                    type="button"
                    onClick={() => onChangeFilters(DEFAULT_GALAXY_FILTERS)}
                    className="text-xs text-violet-300 hover:text-violet-200 underline underline-offset-2 cursor-pointer"
                  >
                    Reset filters
                  </button>
                </div>
              ) : (
                <div className="space-y-1">
                  {filteredGalaxyNodes.map((node) => {
                    const isSel = selectedGalaxyId === node.galaxy.id;
                    const pd = node.galaxy.planetaryData;
                    const pColor = getPlanetStatusColorClass(pd.planetStatus);
                    return (
                      <button
                        key={node.galaxy.id}
                        type="button"
                        onClick={() => onSelectGalaxy(node.galaxy.id)}
                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                          isSel
                            ? 'border-violet-400/60 bg-violet-500/18 text-white'
                            : 'border-slate-800/80 bg-[#070b14] hover:border-slate-700 hover:bg-slate-800/45 text-slate-200'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0 ring-1 ring-white/20"
                            style={{ backgroundColor: node.galaxy.colorHex }}
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="text-xs font-semibold truncate">
                                {node.galaxy.name}
                              </span>
                              {node.galaxy.hasRelativisticJet && (
                                <span className="font-mono-tabular text-caption-2 text-amber-300 shrink-0">
                                  AGN
                                </span>
                              )}
                            </div>
                            <div className="text-caption-2 text-slate-400 truncate font-mono-tabular">
                              <span className={pColor}>{formatPlanetStatusCompact(pd)}</span>
                              <span aria-hidden="true"> · </span>
                              <span>{formatAtmosphereStatusCompact(pd)}</span>
                            </div>
                          </div>
                        </div>

                        <div className="text-right font-mono-tabular shrink-0">
                          <div className="text-[11px] font-medium text-violet-300">
                            {formatGalacticDistance(node.galaxy.distanceMly)}
                          </div>
                          <div className="text-caption-2 text-slate-400">
                            {node.galaxy.diameterKly.toFixed(0)} kly
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="pt-2 space-y-1 text-caption-2 text-slate-400 border-t border-slate-800/70">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1">
                    <Compass className="w-3 h-3" aria-hidden="true" />
                    3D J2000 Galactic (l, b)
                  </span>
                  <span>Double-click any galaxy to go inside</span>
                </div>
                <div className="flex items-start gap-1.5 leading-snug">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400/80 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>Public Domain &amp; Open Science · NASA Exoplanet Archive (2026) · ESA Gaia DR4 · Euclid · Vera C. Rubin · JWST · EHT</span>
                </div>
              </div>
              </div>
            </div>
          ) : (
            <div className="p-3.5 space-y-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>Cosmic Web Structures ({filteredCosmicWebNodes.length})</span>
                  <span className="font-mono-tabular text-caption-2 text-slate-400">
                    Click to inspect
                  </span>
                </div>

                {filteredCosmicWebNodes.length === 0 ? (
                  <div className="py-5 px-3 text-center space-y-2 border border-slate-800/80 rounded-lg bg-[#070b14]">
                    <p className="text-xs text-slate-300">
                      No cosmic web structures match the active filters.
                    </p>
                    {onChangeCosmicWebFilters && (
                      <button
                        type="button"
                        onClick={() => onChangeCosmicWebFilters(DEFAULT_COSMIC_WEB_FILTERS)}
                        className="text-xs text-fuchsia-300 hover:text-fuchsia-200 underline underline-offset-2 cursor-pointer"
                      >
                        Reset filters
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="space-y-1">
                    {filteredCosmicWebNodes.map((node) => {
                      const isSel = selectedCosmicWebId === node.record.id;
                      const catColor =
                        node.record.category === 'jwst-horizon'
                          ? 'text-amber-300'
                          : node.record.category === 'void'
                            ? 'text-indigo-300'
                            : node.record.category === 'supercluster'
                              ? 'text-fuchsia-300'
                              : 'text-sky-300';
                      return (
                        <button
                          key={node.record.id}
                          type="button"
                          onClick={() => onSelectCosmicWeb?.(node.record.id)}
                          className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                            isSel
                              ? 'border-fuchsia-400/60 bg-fuchsia-500/18 text-white'
                              : 'border-slate-800/80 bg-[#070b14] hover:border-slate-700 hover:bg-slate-800/45 text-slate-200'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0 ring-1 ring-white/20"
                              style={{ backgroundColor: node.record.colorHex }}
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-semibold truncate">
                                {node.record.name}
                              </div>
                              <div className="text-caption-2 text-slate-400 truncate font-mono-tabular">
                                <span className={catColor}>{node.record.categoryLabel}</span>
                                <span aria-hidden="true"> · </span>
                                <span>{node.record.basinLabel}</span>
                              </div>
                            </div>
                          </div>
                          <div className="text-right font-mono-tabular shrink-0">
                            <div className="text-[11px] font-medium text-fuchsia-200">
                              {node.record.redshift !== undefined && node.record.redshift >= 5
                                ? `z = ${node.record.redshift.toFixed(2)}`
                                : node.record.distanceMly === 0
                                  ? 'Origin'
                                  : `${node.record.distanceMly.toFixed(0)} Mly`}
                            </div>
                            <div className="text-caption-2 text-slate-400">
                              {node.record.massOrDensityLabel.split(' ')[0]}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="pt-2 space-y-1 text-caption-2 text-slate-400 border-t border-slate-800/70">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1">
                    <Compass className="w-3 h-3" aria-hidden="true" />
                    Log-Radial + JWST Horizon
                  </span>
                  <span>Double-click Local Group to zoom in</span>
                </div>
                <div className="flex items-start gap-1.5 leading-snug">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400/80 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{COSMIC_WEB_ATTRIBUTION}</span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
      {closeUpBlackHole && (
        <BlackHoleCloseUpModal
          blackHole={closeUpBlackHole}
          onClose={() => setCloseUpBlackHole(null)}
        />
      )}
    </aside>
  );
};
