import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Eye, EyeOff, Layers } from 'lucide-react';
import { CelestialBodyData } from '../data/systems';
import { buildPlanetaryInteriorProfile } from '../data/planetaryInteriors';

interface PlanetInteriorOverlayProps {
  planet: CelestialBodyData;
  showInterior: boolean;
  highlightedLayerId: string | null;
  onHighlightLayer: (layerId: string | null) => void;
  onToggleInterior: () => void;
}

export const PlanetInteriorOverlay: React.FC<PlanetInteriorOverlayProps> = ({
  planet,
  showInterior,
  highlightedLayerId,
  onHighlightLayer,
  onToggleInterior,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [pinnedLayerId, setPinnedLayerId] = useState<string | null>(null);

  const profile = useMemo(() => buildPlanetaryInteriorProfile(planet), [planet]);

  // Display layers outermost -> innermost (surface crust down to inner core)
  const layersTopDown = useMemo(
    () => [...profile.layers].reverse(),
    [profile.layers]
  );

  const activeLayerId = highlightedLayerId ?? pinnedLayerId ?? profile.layers[0]?.id ?? null;
  const activeLayer =
    profile.layers.find((l) => l.id === activeLayerId) ?? profile.layers[0] ?? null;

  return (
    <section
      aria-label={`${planet.name} interior cross-section guide`}
      className="pointer-events-auto w-[280px] sm:w-[304px] rounded-xl border border-slate-800/95 bg-[#0a0f1c]/94 text-slate-100 shadow-2xl overflow-hidden"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-3 py-2.5 border-b border-slate-800/90">
        <div className="flex items-center gap-2 min-w-0">
          <Layers className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <div className="min-w-0">
            <h3 className="text-xs font-semibold text-white truncate">
              {planet.name} Interior
            </h3>
            <p className="text-[10px] text-slate-400 truncate">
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
                ? 'Close cutaway and show full planetary exterior (Shift+Q)'
                : 'Open 3D interior cutaway (Shift+Q)'
            }
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[10px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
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

          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand interior layers' : 'Collapse interior layers'}
            className="p-1 text-slate-400 hover:text-white hover:bg-slate-800/70 rounded transition-colors cursor-pointer"
          >
            {collapsed ? (
              <ChevronDown className="w-3.5 h-3.5" />
            ) : (
              <ChevronUp className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="p-3 space-y-2.5">
          {/* Core Summary Strip */}
          <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono-tabular">
            <span>
              Core <span className="text-amber-300">{profile.coreTempK.toLocaleString()} K</span>
            </span>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <span>
              <span className="text-cyan-300">{profile.corePressureGPa.toLocaleString()}</span> GPa
            </span>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <span>R = {Math.round(profile.radiusKm).toLocaleString()} km</span>
          </div>

          {/* Radial Proportion Bar (Core 0% -> Surface 100%) */}
          <div className="space-y-1">
            <div className="flex h-2.5 w-full rounded-sm overflow-hidden border border-slate-800">
              {profile.layers.map((layer) => {
                const widthPct = Math.max(3, (layer.outerFrac - layer.innerFrac) * 100);
                const isHighlighted = activeLayerId === layer.id;
                return (
                  <button
                    key={layer.id}
                    type="button"
                    aria-label={`Highlight ${layer.name}`}
                    onMouseEnter={() => onHighlightLayer(layer.id)}
                    onMouseLeave={() => onHighlightLayer(pinnedLayerId)}
                    onClick={() => {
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
            <div className="flex items-center justify-between text-[9px] text-slate-500 font-mono-tabular">
              <span>Center (0%)</span>
              <span>Radial Cross-Section</span>
              <span>Surface (100%)</span>
            </div>
          </div>

          {/* Interactive Shell List (Surface down to Inner Core) */}
          <div className="space-y-1">
            {layersTopDown.map((layer) => {
              const isSelected = activeLayerId === layer.id;
              const thicknessPct = Math.round((layer.outerFrac - layer.innerFrac) * 100);
              return (
                <button
                  key={layer.id}
                  type="button"
                  onMouseEnter={() => onHighlightLayer(layer.id)}
                  onMouseLeave={() => onHighlightLayer(pinnedLayerId)}
                  onClick={() => {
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
                  <div className="flex items-center justify-between gap-2">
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
                    <span className="text-[10px] font-mono-tabular text-slate-400 shrink-0">
                      {thicknessPct}% R
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400 mt-0.5 pl-4">
                    <span className="truncate">{layer.state}</span>
                    <span className="font-mono-tabular shrink-0 text-slate-300">
                      {layer.outerDepthKm.toLocaleString()}–{layer.innerDepthKm.toLocaleString()} km
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Active Layer Geophysical Detail */}
          {activeLayer && (
            <div className="pt-2 border-t border-slate-800/80 space-y-1 text-[10px]">
              <div className="flex items-center justify-between font-mono-tabular text-slate-300">
                <span className="text-amber-300">{activeLayer.tempRangeK}</span>
                <span className="text-cyan-300">{activeLayer.pressureRangeGPa}</span>
              </div>
              <p className="text-slate-300 leading-snug">{activeLayer.composition}</p>
              <p className="text-slate-500 leading-snug">{profile.magneticDynamo}</p>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
