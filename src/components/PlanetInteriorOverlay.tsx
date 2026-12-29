import React, { useEffect, useMemo, useState } from 'react';
import { showKeyHints, withKey } from '../native/keyHints';
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Compass,
  Eye,
  EyeOff,
  Layers,
  X,
} from 'lucide-react';
import { CelestialBodyData } from '../data/systems';
import {
  buildPlanetaryInteriorProfile,
  getJourneyLayersSurfaceToCore,
  INTERIOR_MODEL_DISCLAIMER,
  InteriorConfidence,
} from '../data/planetaryInteriors';
import { useHudContainer } from './HudContainerContext';

interface PlanetInteriorOverlayProps {
  planet: CelestialBodyData;
  showInterior: boolean;
  highlightedLayerId: string | null;
  onHighlightLayer: (layerId: string | null) => void;
  onToggleInterior: () => void;
  /** Guided "Journey inside" step index (0 = surface crust, N-1 = inner core), or null when inactive */
  journeyStep?: number | null;
  onStartJourney?: () => void;
  onChangeJourneyStep?: (step: number | null) => void;
}

const CONFIDENCE_STYLES: Record<
  InteriorConfidence,
  { label: string; badgeClass: string; title: string }
> = {
  measured: {
    label: 'Measured',
    badgeClass: 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200',
    title: 'Directly constrained by seismic waves, gravity harmonics, or atmospheric probe measurements',
  },
  inferred: {
    label: 'Inferred',
    badgeClass: 'border-amber-400/50 bg-amber-500/15 text-amber-200',
    title: 'Inferred from spacecraft gravity, magnetic field, ring seismology, or libration data',
  },
  model: {
    label: 'Model',
    badgeClass: 'border-sky-400/45 bg-sky-500/15 text-sky-200',
    title: 'Based on published planetary interior equations of state and NASA fact sheet constraints',
  },
};

export const PlanetInteriorOverlay: React.FC<PlanetInteriorOverlayProps> = ({
  planet,
  showInterior,
  highlightedLayerId,
  onHighlightLayer,
  onToggleInterior,
  journeyStep = null,
  onStartJourney,
  onChangeJourneyStep,
}) => {
  const { inSheet } = useHudContainer();
  const [collapsed, setCollapsed] = useState(false);
  const [pinnedLayerId, setPinnedLayerId] = useState<string | null>(null);
  const effectiveCollapsed = inSheet ? false : collapsed;

  const profile = useMemo(() => buildPlanetaryInteriorProfile(planet), [planet]);

  // Display layers outermost -> innermost (surface crust down to inner core)
  const layersTopDown = useMemo(
    () => getJourneyLayersSurfaceToCore(profile),
    [profile]
  );

  const journeyActive = journeyStep !== null && journeyStep >= 0 && journeyStep < layersTopDown.length;
  const journeyLayer = journeyActive ? layersTopDown[journeyStep] : null;

  // Auto-expand card when Journey Inside starts
  useEffect(() => {
    if (journeyActive) {
      setCollapsed(false);
    }
  }, [journeyActive]);

  // Arrow-key navigation while Journey Inside is active
  useEffect(() => {
    if (!journeyActive || !onChangeJourneyStep) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        e.preventDefault();
        if (journeyStep < layersTopDown.length - 1) {
          onChangeJourneyStep(journeyStep + 1);
        }
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (journeyStep > 0) {
          onChangeJourneyStep(journeyStep - 1);
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onChangeJourneyStep(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [journeyActive, journeyStep, layersTopDown.length, onChangeJourneyStep]);

  const activeLayerId = journeyLayer
    ? journeyLayer.id
    : highlightedLayerId ?? pinnedLayerId ?? profile.layers[0]?.id ?? null;
  const activeLayer =
    profile.layers.find((l) => l.id === activeLayerId) ?? profile.layers[0] ?? null;

  return (
    <section
      aria-label={`${planet.name} interior cross-section guide`}
      className={
        inSheet
          ? '@container pointer-events-auto w-full flex flex-col text-slate-100'
          : '@container pointer-events-auto w-[min(290px,100%)] sm:w-[320px] max-w-full max-h-[calc(100dvh-var(--hud-top,128px)-var(--hud-bottom,68px)-env(safe-area-inset-bottom,0px))] flex flex-col rounded-xl border border-slate-800/95 bg-[#0a0f1c]/97 text-slate-100 shadow-2xl overflow-hidden'
      }
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-3 py-2.5 border-b border-slate-800/90 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Layers className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <div className="min-w-0">
            <h3 className="text-xs font-semibold text-white truncate">
              {planet.name} Interior
            </h3>
            <p className="text-caption-2 text-slate-400 truncate">
              {profile.archetypeLabel}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onToggleInterior}
            aria-pressed={showInterior}
            title={
              showInterior
                ? withKey('Close cutaway and show full planetary exterior', 'Shift+Q')
                : withKey('Open 3D interior cutaway', 'Shift+Q')
            }
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-caption-2 font-medium transition-colors cursor-pointer whitespace-nowrap ${
              showInterior
                ? 'border-amber-400/55 bg-amber-500/18 text-amber-100 hover:bg-amber-500/25'
                : 'border-slate-700 bg-slate-900 text-slate-300 hover:text-white'
            }`}
          >
            {showInterior ? (
              <>
                <Eye className="w-3 h-3 text-amber-300" />
                <span>Cutaway</span>
              </>
            ) : (
              <>
                <EyeOff className="w-3 h-3 text-slate-400" />
                <span>Exterior</span>
              </>
            )}
          </button>

          {!inSheet && (
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={effectiveCollapsed ? 'Expand interior layers' : 'Collapse interior layers'}
              className="p-1 text-slate-400 hover:text-white hover:bg-slate-800/70 rounded transition-colors cursor-pointer"
            >
              {effectiveCollapsed ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronUp className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </div>
      </div>

      {!effectiveCollapsed && (
        <div className={`p-3 space-y-2.5 ${inSheet ? '' : 'overflow-y-auto orrery-scroll min-h-0 flex-1'}`}>
          {/* Guided "Journey inside" Launcher or Active Stepper */}
          {onStartJourney && onChangeJourneyStep && (
            journeyActive && journeyLayer ? (
              <div className="rounded-lg border border-amber-400/45 bg-amber-500/10 p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Compass className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    <span className="text-caption-2 font-semibold text-amber-100 truncate">
                      Inside {planet.name} · Layer {journeyStep + 1} / {layersTopDown.length}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onChangeJourneyStep(null)}
                    aria-label="Exit Journey Inside"
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-slate-700/80 bg-[#070b14] text-caption-2 text-slate-300 hover:text-white cursor-pointer"
                  >
                    <X className="w-2.5 h-2.5" />
                    <span>Exit</span>
                  </button>
                </div>

                {/* Compact depth gauge */}
                <div className="rounded-md bg-[#060a14]/90 border border-slate-800/90 px-2 py-1.5 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-white truncate">
                      {journeyLayer.name}
                    </span>
                    <span className="text-caption-2 font-mono-tabular text-amber-200 shrink-0">
                      {journeyLayer.outerDepthKm.toLocaleString()}–{journeyLayer.innerDepthKm.toLocaleString()} km deep
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-caption-2 font-mono-tabular text-slate-300">
                    <span>Temp: <span className="text-amber-300">{journeyLayer.tempRangeK}</span></span>
                    <span>Pressure: <span className="text-cyan-300">{journeyLayer.pressureRangeGPa}</span></span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={journeyStep <= 0}
                    onClick={() => onChangeJourneyStep(Math.max(0, journeyStep - 1))}
                    className="hud-touch-target flex-1 inline-flex items-center justify-center gap-1 px-2 py-1 rounded border border-slate-700/90 bg-[#070b14] text-[11px] font-medium text-slate-200 hover:border-amber-400/50 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <ArrowLeft className="w-3 h-3" />
                    <span>Shallower</span>
                  </button>
                  <button
                    type="button"
                    disabled={journeyStep >= layersTopDown.length - 1}
                    onClick={() =>
                      onChangeJourneyStep(Math.min(layersTopDown.length - 1, journeyStep + 1))
                    }
                    className="hud-touch-target flex-1 inline-flex items-center justify-center gap-1 px-2 py-1 rounded border border-amber-400/55 bg-amber-500/20 text-[11px] font-medium text-amber-100 hover:bg-amber-500/30 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <span>
                      {journeyStep >= layersTopDown.length - 1 ? 'At Core' : 'Deeper'}
                    </span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
                <div className="text-caption-2 text-amber-200/75 text-center">
                  {showKeyHints() && (
                    <span className="hud-fine-pointer-only">
                      Use ← / → arrow keys to step deeper or shallower (Esc to exit)
                    </span>
                  )}
                  <span className="hud-coarse-pointer-only">
                    Tap Shallower or Deeper to explore each layer
                  </span>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={onStartJourney}
                className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-amber-400/45 bg-amber-500/15 hover:bg-amber-500/25 text-xs font-medium text-amber-100 transition-colors cursor-pointer"
              >
                <Compass className="w-3.5 h-3.5 text-amber-300" />
                <span>Journey inside {planet.name}</span>
              </button>
            )
          )}

          {/* Centre Summary Strip */}
          <div className="flex items-center justify-between text-caption-2 text-slate-400 font-mono-tabular">
            <span>
              Centre <span className="text-amber-300">{profile.coreTempDisplay}</span>
            </span>
            <span aria-hidden="true" className="text-slate-400">
              ·
            </span>
            <span>
              <span className="text-cyan-300">{profile.corePressureDisplay}</span>
            </span>
            <span aria-hidden="true" className="text-slate-400">
              ·
            </span>
            <span>R = {Math.round(profile.radiusKm).toLocaleString()} km</span>
          </div>

          {/* Concise "How we know" provenance line */}
          <p className="text-caption-2 text-slate-300/90 leading-snug bg-[#060a14] border border-slate-800/80 rounded-md px-2 py-1.5">
            <span className="text-slate-400 font-medium">How we know: </span>
            {profile.howWeKnow}
          </p>

          {/* Radial Proportion Bar (Centre 0% -> Surface 100%) */}
          <div className="space-y-1">
            <div className="flex h-2.5 w-full rounded-sm overflow-hidden border border-slate-800">
              {profile.layers.map((layer) => {
                const widthPct = Math.max(3, (layer.outerFrac - layer.innerFrac) * 100);
                const isHighlighted = activeLayerId === layer.id;
                const stepIdx = layersTopDown.findIndex((l) => l.id === layer.id);
                return (
                  <button
                    key={layer.id}
                    type="button"
                    aria-label={`Highlight ${layer.name}`}
                    onMouseEnter={() => {
                      if (!journeyActive) onHighlightLayer(layer.id);
                    }}
                    onMouseLeave={() => {
                      if (!journeyActive) onHighlightLayer(pinnedLayerId);
                    }}
                    onClick={() => {
                      if (journeyActive && onChangeJourneyStep && stepIdx >= 0) {
                        onChangeJourneyStep(stepIdx);
                        return;
                      }
                      const next = pinnedLayerId === layer.id ? null : layer.id;
                      setPinnedLayerId(next);
                      onHighlightLayer(next);
                    }}
                    style={{
                      width: `${widthPct}%`,
                      backgroundColor: layer.colorHex,
                      opacity: isHighlighted ? 1 : 0.78,
                    }}
                    className={`h-full transition-opacity cursor-pointer focus-visible:outline-none ${
                      isHighlighted ? 'ring-1 ring-inset ring-white/90' : ''
                    }`}
                  />
                );
              })}
            </div>
            <div className="flex items-center justify-between text-caption-2 text-slate-400 font-mono-tabular">
              <span>Centre (0%)</span>
              <span>Radial Cross-Section</span>
              <span>Surface (100%)</span>
            </div>
          </div>

          {/* Interactive Shell List (Surface down to Centre) */}
          <div className="space-y-1">
            {layersTopDown.map((layer, idx) => {
              const isSelected = activeLayerId === layer.id;
              const thicknessPct = Math.round((layer.outerFrac - layer.innerFrac) * 100);
              const confStyle = CONFIDENCE_STYLES[layer.confidence];
              const approxPrefix = layer.approximateBounds ? '~' : '';
              const depthTopStr =
                layer.outerDepthKm === 0
                  ? '0'
                  : `${approxPrefix}${layer.outerDepthKm.toLocaleString()}`;
              const depthBottomStr =
                layer.innerFrac === 0
                  ? layer.innerDepthKm.toLocaleString()
                  : `${approxPrefix}${layer.innerDepthKm.toLocaleString()}`;
              const radInnerStr =
                layer.innerRadiusKm === 0
                  ? '0'
                  : `${approxPrefix}${layer.innerRadiusKm.toLocaleString()}`;
              const radOuterStr =
                layer.outerFrac === 1
                  ? layer.outerRadiusKm.toLocaleString()
                  : `${approxPrefix}${layer.outerRadiusKm.toLocaleString()}`;
              return (
                <button
                  key={layer.id}
                  type="button"
                  onMouseEnter={() => {
                    if (!journeyActive) onHighlightLayer(layer.id);
                  }}
                  onMouseLeave={() => {
                    if (!journeyActive) onHighlightLayer(pinnedLayerId);
                  }}
                  onClick={() => {
                    if (journeyActive && onChangeJourneyStep) {
                      onChangeJourneyStep(idx);
                      return;
                    }
                    const next = pinnedLayerId === layer.id ? null : layer.id;
                    setPinnedLayerId(next);
                    onHighlightLayer(next);
                  }}
                  className={`w-full text-left px-2 py-1.5 rounded-md border transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-cyan-400/55 bg-cyan-500/12'
                      : 'border-slate-800/80 bg-[#060a14] hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="flex items-center gap-1.5 min-w-0">
                      <span
                        aria-hidden="true"
                        className="w-2.5 h-2.5 rounded-xs shrink-0 border border-white/25"
                        style={{ backgroundColor: layer.colorHex }}
                      />
                      <span className="text-[11px] font-medium text-slate-100 truncate">
                        {layer.name}
                      </span>
                    </span>
                    <span className="flex items-center gap-1 shrink-0">
                      <span
                        title={confStyle.title}
                        className={`px-1 py-0.2 rounded border text-caption-2 font-medium ${confStyle.badgeClass}`}
                      >
                        {confStyle.label}
                      </span>
                      <span className="text-caption-2 font-mono-tabular text-slate-400">
                        {thicknessPct}% R
                      </span>
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-caption-2 text-slate-400 mt-0.5 pl-4">
                    <span className="truncate">{layer.stateDisplay ?? layer.state}</span>
                    <span className="font-mono-tabular shrink-0 text-slate-200">
                      depth {depthTopStr}–{depthBottomStr} km
                    </span>
                  </div>
                  <div className="flex justify-end text-caption-2 text-slate-400 font-mono-tabular pl-4">
                    <span>
                      radius {radInnerStr}–{radOuterStr} km
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Active Layer Geophysical Detail */}
          {activeLayer && (
            <div className="pt-2 border-t border-slate-800/80 space-y-1.5 text-caption-2">
              <div className="grid grid-cols-3 gap-1 font-mono-tabular text-caption-2">
                <div className="rounded bg-[#060a14] border border-slate-800/80 px-1.5 py-1">
                  <div className="text-caption-2 text-slate-400">Temp</div>
                  <div className="text-amber-300 truncate">{activeLayer.tempRangeK}</div>
                </div>
                <div className="rounded bg-[#060a14] border border-slate-800/80 px-1.5 py-1">
                  <div className="text-caption-2 text-slate-400">Pressure</div>
                  <div className="text-cyan-300 truncate">{activeLayer.pressureRangeGPa}</div>
                </div>
                <div className="rounded bg-[#060a14] border border-slate-800/80 px-1.5 py-1">
                  <div className="text-caption-2 text-slate-400">Density</div>
                  <div className="text-emerald-300 truncate">{activeLayer.densityRangeGCm3}</div>
                </div>
              </div>
              <p className="text-slate-200 leading-snug">{activeLayer.composition}</p>
              <div className="text-caption-2 text-slate-400 leading-snug">
                <span className="text-slate-400">Source: </span>
                {activeLayer.source}
              </div>
              <p className="text-slate-400 leading-snug">{profile.magneticDynamo}</p>
            </div>
          )}

          {/* Permanent scientific honesty notice */}
          <p className="pt-1.5 border-t border-slate-800/70 text-caption-2 text-slate-400 italic">
            {INTERIOR_MODEL_DISCLAIMER}
          </p>
        </div>
      )}
    </section>
  );
};
