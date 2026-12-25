import React, { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Compass,
  Crosshair,
  Layers,
  Orbit,
  Sparkles,
  X,
} from 'lucide-react';
import { BeltAsteroidProfile } from '../data/asteroidBeltCatalog';
import { formatAsteroidShapeLine } from '../data/nasa3dResources';
import { useHudContainer } from './HudContainerContext';

interface BeltAsteroidInspectorCardProps {
  asteroid: BeltAsteroidProfile;
  closeUp: boolean;
  onToggleCloseUp: () => void;
  onRecenter: () => void;
  onClose: () => void;
}

const SPECTRAL_BADGE_STYLES: Record<BeltAsteroidProfile['spectralType'], string> = {
  'C-type': 'border-sky-400/50 bg-sky-500/15 text-sky-200',
  'B-type': 'border-cyan-400/50 bg-cyan-500/15 text-cyan-200',
  'S-type': 'border-slate-400/50 bg-slate-500/20 text-slate-100',
  'M-type': 'border-amber-400/55 bg-amber-500/18 text-amber-200',
  'V-type': 'border-orange-400/55 bg-orange-500/18 text-orange-200',
};

export const BeltAsteroidInspectorCard: React.FC<BeltAsteroidInspectorCardProps> = ({
  asteroid,
  closeUp,
  onToggleCloseUp,
  onRecenter,
  onClose,
}) => {
  const { inSheet } = useHudContainer();
  const [showInterior, setShowInterior] = useState(closeUp);
  const [selectedLayerId, setSelectedLayerId] = useState<string>(
    asteroid.interiorLayers[0]?.id ?? ''
  );

  // Sync active cutaway layer and auto-open interior when entering close-up mode
  const firstLayerId = asteroid.interiorLayers[0]?.id ?? '';
  useEffect(() => {
    setSelectedLayerId((prev) => (prev === firstLayerId ? prev : firstLayerId));
  }, [asteroid.instanceId, asteroid.systemId, firstLayerId]);

  useEffect(() => {
    if (closeUp) {
      setShowInterior(true);
    }
  }, [closeUp]);

  const activeLayer =
    asteroid.interiorLayers.find((layer) => layer.id === selectedLayerId) ??
    asteroid.interiorLayers[0] ??
    null;

  return (
    <aside
      aria-label={`Asteroid inspector for ${asteroid.name}`}
      className={
        inSheet
          ? '@container pointer-events-auto w-full flex flex-col text-slate-100'
          : '@container pointer-events-auto w-[min(340px,100%)] sm:w-[372px] max-w-full max-h-[calc(100dvh-var(--hud-top,128px)-var(--hud-bottom,68px)-env(safe-area-inset-bottom,0px))] flex flex-col rounded-xl border border-cyan-400/45 bg-[#0a0f1c]/97 text-slate-100 shadow-2xl overflow-hidden hud-shimmer-panel'
      }
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2 px-4 py-3 border-b border-slate-800/90 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0 ring-2 ring-cyan-300/35"
              style={{ backgroundColor: asteroid.colorHex }}
            />
            <h2 className="font-display text-sm font-semibold text-white truncate">
              {asteroid.name}
            </h2>
          </div>
          <div className="flex items-center gap-1.5 mt-1 flex-wrap">
            <span
              className={`px-1.5 py-0.5 rounded border text-caption-2 font-mono-tabular font-medium ${SPECTRAL_BADGE_STYLES[asteroid.spectralType]}`}
            >
              {asteroid.spectralType}
            </span>
            <span
              title={asteroid.nasaShapeModel?.sourceLabel ?? 'Procedural rocky asteroid shape'}
              className={`px-1.5 py-0.5 rounded border text-caption-2 font-mono-tabular font-medium ${
                asteroid.nasaShapeModel
                  ? 'border-teal-400/50 bg-teal-500/15 text-teal-200'
                  : 'border-slate-700/80 bg-slate-800/50 text-slate-300'
              }`}
            >
              {formatAsteroidShapeLine(asteroid.nasaShapeModel)}
            </span>
            <span className="text-caption-2 text-slate-400 font-mono-tabular truncate">
              {asteroid.regionLabel}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          title="Return to system overview"
          aria-label="Close asteroid inspector"
          className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800/70 rounded transition-colors cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Body */}
      <div className={`${inSheet ? '' : 'flex-1 min-h-0 overflow-y-auto orrery-scroll'} p-3.5 space-y-3`}>
        {/* Quick Actions: Fly Close / Go Inside + Recenter */}
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onToggleCloseUp}
            aria-pressed={closeUp}
            className={`flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              closeUp
                ? 'border-cyan-300/75 bg-cyan-500/25 text-cyan-100'
                : 'border-cyan-500/50 bg-cyan-500/14 hover:bg-cyan-500/24 text-cyan-100'
            }`}
          >
            <Layers className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{closeUp ? 'Inside Cutaway' : 'Go Inside'}</span>
          </button>
          <button
            type="button"
            onClick={onRecenter}
            className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-700/80 bg-[#0d1527] hover:border-cyan-400/50 hover:text-white text-xs font-medium text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Crosshair className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Track Asteroid</span>
          </button>
        </div>

        {/* Physical & Orbital Telemetry Grid */}
        <div className="grid grid-cols-2 gap-1.5 font-mono-tabular text-[11px]">
          <div className="px-2.5 py-1.5 rounded-lg bg-[#070b14] border border-slate-800/85">
            <div className="text-caption-2 text-slate-400">
              {asteroid.nasaShapeModel ? 'Real Size' : 'Diameter'}
            </div>
            <div className="text-white font-medium">
              {asteroid.nasaShapeModel
                ? asteroid.nasaShapeModel.realSizeLabel
                : asteroid.diameterKm >= 10
                  ? `${asteroid.diameterKm.toFixed(0)} km`
                  : `${asteroid.diameterKm.toFixed(2)} km`}
            </div>
            <div className="text-caption-2 text-slate-400 mt-0.5">
              Enlarged in scene for visibility
            </div>
          </div>
          <div className="px-2.5 py-1.5 rounded-lg bg-[#070b14] border border-slate-800/85">
            <div className="text-caption-2 text-slate-400">Semi-Major Axis</div>
            <div className="text-cyan-200 font-medium">{asteroid.semiMajorAxisAu.toFixed(3)} AU</div>
          </div>
          <div className="px-2.5 py-1.5 rounded-lg bg-[#070b14] border border-slate-800/85">
            <div className="text-caption-2 text-slate-400">Orbital Period</div>
            <div className="text-sky-200 font-medium">{asteroid.orbitalPeriodYr.toFixed(2)} yr</div>
          </div>
          <div className="px-2.5 py-1.5 rounded-lg bg-[#070b14] border border-slate-800/85">
            <div className="text-caption-2 text-slate-400">Orbital Velocity</div>
            <div className="text-emerald-200 font-medium">
              {asteroid.orbitalVelocityKmS.toFixed(2)} km/s
            </div>
          </div>
          <div className="px-2.5 py-1.5 rounded-lg bg-[#070b14] border border-slate-800/85">
            <div className="text-caption-2 text-slate-400">Rotation / Albedo</div>
            <div className="text-amber-200 font-medium">
              {asteroid.rotationPeriodHr.toFixed(1)} h · {(asteroid.albedo * 100).toFixed(0)}%
            </div>
          </div>
          <div className="px-2.5 py-1.5 rounded-lg bg-[#070b14] border border-slate-800/85">
            <div className="text-caption-2 text-slate-400">Bulk Density</div>
            <div className="text-violet-200 font-medium">
              {asteroid.densityGcm3.toFixed(2)} g/cm³
            </div>
          </div>
        </div>

        {/* Scientific Summary & Classification */}
        <div className="rounded-lg border border-slate-800/85 bg-[#070b14]/90 p-2.5 space-y-1.5">
          <div className="flex items-center gap-1.5 text-caption-2 font-medium text-cyan-200">
            <Sparkles className="w-3.5 h-3.5 text-cyan-400 shrink-0" aria-hidden="true" />
            <span>{asteroid.spectralLabel}</span>
          </div>
          <p className="text-[11px] text-slate-300 leading-relaxed">{asteroid.summary}</p>
          <div className="flex flex-wrap gap-1 pt-1">
            {asteroid.composition.map((item) => (
              <span
                key={item}
                className="px-1.5 py-0.5 rounded bg-[#0c1425] border border-slate-800 text-caption-2 font-mono-tabular text-slate-300"
              >
                {item}
              </span>
            ))}
          </div>
          <div className="pt-1 text-caption-2 font-mono-tabular text-slate-400 flex items-center gap-1">
            <Orbit className="w-3 h-3 text-slate-500 shrink-0" aria-hidden="true" />
            <span className="truncate">{asteroid.missionOrDiscovery}</span>
          </div>
        </div>

        {/* Interactive Interior Cutaway Layers */}
        {asteroid.interiorLayers.length > 0 && (
          <div className="rounded-lg border border-cyan-500/35 bg-[#070d19] overflow-hidden">
            <button
              type="button"
              onClick={() => setShowInterior((v) => !v)}
              aria-expanded={showInterior}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left hover:bg-cyan-500/10 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-1.5 text-[11px] font-semibold text-cyan-200">
                <Layers className="w-3.5 h-3.5 text-cyan-400 shrink-0" aria-hidden="true" />
                <span>Internal Structure (Core → Crust)</span>
              </span>
              {showInterior ? (
                <ChevronUp className="w-3.5 h-3.5 text-cyan-300" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
              )}
            </button>

            {showInterior && (
              <div className="px-3 pb-3 pt-1 space-y-2 border-t border-slate-800/80">
                {/* Visual Cross-Section Radial Bar */}
                <div
                  className="flex h-3 w-full rounded-md overflow-hidden border border-slate-700/80"
                  role="group"
                  aria-label="Asteroid internal radial layers"
                >
                  {asteroid.interiorLayers.map((layer) => {
                    const isActive = activeLayer?.id === layer.id;
                    return (
                      <button
                        key={layer.id}
                        type="button"
                        onClick={() => setSelectedLayerId(layer.id)}
                        title={layer.name}
                        style={{ backgroundColor: layer.colorHex }}
                        className={`flex-1 transition-opacity cursor-pointer ${
                          isActive
                            ? 'opacity-100 ring-1 ring-inset ring-white'
                            : 'opacity-70 hover:opacity-95'
                        }`}
                      />
                    );
                  })}
                </div>

                {/* Clickable Layer Chips */}
                <div className="space-y-1">
                  {asteroid.interiorLayers.map((layer, idx) => {
                    const isActive = activeLayer?.id === layer.id;
                    return (
                      <button
                        key={layer.id}
                        type="button"
                        onClick={() => setSelectedLayerId(layer.id)}
                        className={`w-full text-left px-2.5 py-1.5 rounded-md border transition-colors cursor-pointer ${
                          isActive
                            ? 'border-cyan-400/60 bg-cyan-500/15 text-white'
                            : 'border-slate-800/80 bg-[#0b1222] hover:border-slate-700 text-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 text-[11px] font-medium truncate">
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
                        {isActive && (
                          <div className="mt-1 pt-1 border-t border-slate-800/70 space-y-0.5 text-caption-2">
                            <div className="text-amber-200/90 font-mono-tabular">
                              Thermal State: {layer.temperatureOrEnergy}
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
        )}

        <button
          type="button"
          onClick={onClose}
          className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-800 bg-[#070b14] hover:border-slate-600 text-[11px] text-slate-300 hover:text-white transition-colors cursor-pointer"
        >
          <Compass className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Return to System Overview</span>
        </button>
      </div>
    </aside>
  );
};
