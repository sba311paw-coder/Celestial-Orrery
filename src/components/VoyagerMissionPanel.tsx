import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Crosshair,
  Radio,
  Rocket,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  computeVoyagerSnapshot,
  VOYAGER_MISSIONS,
  VOYAGER_PUBLIC_DOMAIN_ATTRIBUTION,
  VoyagerId,
} from '../data/voyagerMissions';
import { useHudContainer } from './HudContainerContext';

interface VoyagerMissionPanelProps {
  epochDate: Date;
  activeSystemId: string;
  selectedVoyagerId: VoyagerId | null;
  showHeliopause: boolean;
  onSelectVoyager: (id: VoyagerId | null) => void;
  onFocusVoyager: (id: VoyagerId) => void;
  onToggleHeliopause: () => void;
  onSwitchToSolarSystem: () => void;
  onClose: () => void;
}

export const VoyagerMissionPanel: React.FC<VoyagerMissionPanelProps> = ({
  epochDate,
  activeSystemId,
  selectedVoyagerId,
  showHeliopause,
  onSelectVoyager,
  onFocusVoyager,
  onToggleHeliopause,
  onSwitchToSolarSystem,
  onClose,
}) => {
  const { inSheet } = useHudContainer();
  const [collapsed, setCollapsed] = useState(false);
  const effectiveCollapsed = inSheet ? false : collapsed;

  const snapshots = useMemo(
    () => VOYAGER_MISSIONS.map((mission) => computeVoyagerSnapshot(mission, epochDate)),
    [epochDate]
  );

  const activeSnapshot =
    snapshots.find((s) => s.mission.id === selectedVoyagerId) ?? snapshots[0];

  const isSolar = activeSystemId === 'solar';

  return (
    <aside
      aria-label="NASA Voyager 1 and 2 Interstellar Tracker"
      className={
        inSheet
          ? '@container hud-sheet-backing pointer-events-auto w-full flex flex-col text-slate-100'
          : '@container pointer-events-auto w-[min(340px,100%)] sm:w-[372px] max-w-full max-h-[calc(100dvh-var(--hud-top,128px)-var(--hud-bottom,68px)-env(safe-area-inset-bottom,0px))] flex flex-col rounded-xl border border-amber-400/45 bg-[#0a0f1c]/97 text-slate-100 shadow-2xl overflow-hidden hud-shimmer-panel hud-shimmer-amber'
      }
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-800/90 shrink-0">
        {inSheet ? (
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Rocket className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
              <h2 className="font-display text-sm font-semibold text-white truncate">
                Voyager 1 &amp; 2 Live Travel
              </h2>
            </div>
            <div className="text-[11px] leading-snug text-slate-300 mt-0.5 font-mono-tabular break-words">
              <span>NASA / JPL Horizons</span>
              <span aria-hidden="true"> · </span>
              <span className="text-amber-300 font-medium">{activeSnapshot.epochIso} UTC</span>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-expanded={!effectiveCollapsed}
            className="min-w-0 flex-1 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 rounded"
          >
            <div className="flex items-center gap-2">
              <Rocket className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
              <h2 className="font-display text-sm font-semibold text-white truncate">
                Voyager 1 &amp; 2 Live Travel
              </h2>
            </div>
            <div className="text-[11px] text-slate-400 truncate mt-0.5 font-mono-tabular">
              <span>NASA / JPL Horizons</span>
              <span aria-hidden="true"> · </span>
              <span className="text-amber-300 font-medium">{activeSnapshot.epochIso} UTC</span>
            </div>
          </button>
        )}

        <div className="flex items-center gap-0.5 shrink-0">
          {!inSheet && (
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={effectiveCollapsed ? 'Expand Voyager panel' : 'Collapse Voyager panel'}
              className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800/70 rounded transition-colors cursor-pointer"
            >
              {effectiveCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
            </button>
          )}
          {!inSheet && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Voyager Tracker"
              title="Hide Voyager 1 & 2 Trajectories"
              className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800/70 rounded transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {!effectiveCollapsed && (
        <div className={`flex flex-col p-3.5 space-y-3 ${inSheet ? '' : 'min-h-0 flex-1 overflow-y-auto orrery-scroll'}`}>
          {!isSolar && (
            <div className="rounded-lg border border-amber-500/40 bg-amber-950/25 p-2.5 space-y-2 text-xs">
              <p className="text-amber-100 leading-relaxed">
                Voyager 1 and Voyager 2 trajectories are anchored in the Solar System heliosphere.
              </p>
              <button
                type="button"
                onClick={onSwitchToSolarSystem}
                className="w-full px-2.5 py-1.5 rounded-md border border-amber-400/55 bg-amber-500/20 hover:bg-amber-500/30 text-amber-100 font-medium transition-colors cursor-pointer"
              >
                Switch to Solar System
              </button>
            </div>
          )}

          {/* Dual Spacecraft Selector Cards */}
          <div className="grid grid-cols-2 gap-2">
            {snapshots.map((snap) => {
              const isSelected = activeSnapshot.mission.id === snap.mission.id;
              return (
                <button
                  key={snap.mission.id}
                  type="button"
                  onClick={() => {
                    onSelectVoyager(snap.mission.id);
                    if (isSolar) onFocusVoyager(snap.mission.id);
                  }}
                  className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                    isSelected
                      ? snap.mission.id === 'voyager-1'
                        ? 'border-amber-400/70 bg-amber-500/15 text-white'
                        : 'border-sky-400/70 bg-sky-500/15 text-white'
                      : 'border-slate-800 bg-[#070b14] hover:border-slate-700 text-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="flex items-center gap-1.5 text-xs font-semibold">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: snap.mission.colorHex }}
                      />
                      <span>{snap.mission.name}</span>
                    </span>
                  </div>
                  <div className="mt-1.5 font-mono-tabular text-sm font-semibold text-white">
                    {snap.sunDistanceAU.toFixed(2)} AU
                  </div>
                  <div className="font-mono-tabular text-caption-2 text-slate-400">
                    {snap.oneWayLightTimeLabel} 1-way
                  </div>
                  <div className="mt-1 font-mono-tabular text-caption-2 text-slate-400 truncate">
                    {snap.mission.eclipticLatDeg >= 0 ? '+' : ''}
                    {snap.mission.eclipticLatDeg.toFixed(0)}° · {snap.mission.constellation}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Active Spacecraft Detailed Telemetry */}
          <div className="rounded-lg border border-slate-800/90 bg-[#070b14] p-3 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                  <span>{activeSnapshot.mission.name}</span>
                  <span className="font-mono-tabular text-caption-2 text-slate-400 font-normal">
                    {activeSnapshot.mission.cosparId}
                  </span>
                </div>
                <div
                  className={`text-caption-2 font-mono-tabular mt-0.5 ${
                    activeSnapshot.beyondOneLightDay ? 'text-amber-300 font-medium' : 'text-cyan-300'
                  }`}
                >
                  {activeSnapshot.regionLabel} · Year {activeSnapshot.yearsSinceLaunch.toFixed(1)}
                </div>
              </div>
              {isSolar && (
                <button
                  type="button"
                  onClick={() => onFocusVoyager(activeSnapshot.mission.id)}
                  className="flex items-center gap-1 px-2 py-1 rounded border border-amber-400/50 bg-amber-500/15 hover:bg-amber-500/25 text-caption-2 font-medium text-amber-100 transition-colors cursor-pointer shrink-0"
                >
                  <Crosshair className="w-3 h-3" aria-hidden="true" />
                  <span>Focus 3D</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-1.5 font-mono-tabular text-[11px]">
              <div className="px-2 py-1.5 rounded bg-[#0c1324] border border-slate-800/80">
                <div className="text-caption-2 text-slate-400">From Sun</div>
                <div className="text-amber-200 font-medium">
                  {activeSnapshot.sunDistanceAU.toFixed(2)} AU
                </div>
                <div className="text-caption-2 text-slate-400">
                  {activeSnapshot.sunDistanceBillionKm.toFixed(2)}B km
                </div>
              </div>
              <div className="px-2 py-1.5 rounded bg-[#0c1324] border border-slate-800/80">
                <div className="text-caption-2 text-slate-400">From Earth</div>
                <div className="text-sky-200 font-medium">
                  {activeSnapshot.earthDistanceAU.toFixed(2)} AU
                </div>
                <div className="text-caption-2 text-slate-400">
                  {activeSnapshot.earthDistanceBillionKm.toFixed(2)}B km
                </div>
              </div>
              <div className="px-2 py-1.5 rounded bg-[#0c1324] border border-slate-800/80">
                <div className="text-caption-2 text-slate-400">1-Way Radio Light-Time</div>
                <div className="text-emerald-200 font-medium">
                  {activeSnapshot.oneWayLightTimeLabel}
                </div>
                <div className="text-caption-2 text-slate-400">
                  Round-trip {activeSnapshot.roundTripLightTimeLabel}
                </div>
              </div>
              <div className="px-2 py-1.5 rounded bg-[#0c1324] border border-slate-800/80">
                <div className="text-caption-2 text-slate-400">Heliocentric Speed</div>
                <div className="text-violet-200 font-medium">
                  {activeSnapshot.speedKmS.toFixed(2)} km/s
                </div>
                <div className="text-caption-2 text-slate-400">
                  {activeSnapshot.beyondHeliopauseAU >= 0
                    ? `+${activeSnapshot.beyondHeliopauseAU.toFixed(1)} AU past HP`
                    : `${Math.abs(activeSnapshot.beyondHeliopauseAU).toFixed(1)} AU inside HP`}
                </div>
              </div>
            </div>

            {/* Active Science Instruments & DSN */}
            <div className="space-y-1 text-caption-2 border-t border-slate-800/80 pt-2">
              <div className="flex items-start justify-between gap-2">
                <span className="text-slate-400 shrink-0">Active Science</span>
                <span className="font-mono-tabular text-emerald-300 text-right">
                  {activeSnapshot.mission.activeInstruments.join(' · ')}
                </span>
              </div>
              <div className="flex items-start gap-1.5 text-slate-400">
                <Radio className="w-3 h-3 text-slate-500 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{activeSnapshot.mission.dsnNote}</span>
              </div>
            </div>

            <p className="text-[11px] text-slate-300 leading-relaxed">
              {activeSnapshot.mission.statusSummary}
            </p>

            {/* Milestones */}
            <div className="border-t border-slate-800/80 pt-2 space-y-1">
              <div className="text-caption-2 font-medium text-slate-400">Mission Milestones</div>
              <div className="space-y-0.5 font-mono-tabular text-caption-2">
                {activeSnapshot.mission.milestones.map((ms) => (
                  <div
                    key={ms.dateIso + ms.label}
                    className="flex items-center justify-between gap-2 text-slate-300"
                  >
                    <span className="text-slate-400 shrink-0">{ms.dateIso}</span>
                    <span className="truncate flex-1 text-slate-200">{ms.label}</span>
                    <span className="text-amber-300/90 shrink-0">{ms.distanceAU.toFixed(1)} AU</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Heliopause Pairing Helper */}
          {isSolar && (
            <button
              type="button"
              onClick={onToggleHeliopause}
              aria-pressed={showHeliopause}
              className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                showHeliopause
                  ? 'border-sky-400/55 bg-sky-500/15 text-sky-200'
                  : 'border-slate-800 bg-[#070b14] text-slate-300 hover:border-sky-400/45 hover:text-white'
              }`}
            >
              <span>Show Heliopause Boundary (~122 AU)</span>
              <span className="font-mono-tabular text-caption-2">
                {showHeliopause ? 'Visible' : 'Off'}
              </span>
            </button>
          )}

          {/* Public Domain Provenance */}
          <div className="flex items-start gap-1.5 pt-1.5 border-t border-slate-800/70 text-caption-2 text-slate-400 leading-snug">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400/80 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{VOYAGER_PUBLIC_DOMAIN_ATTRIBUTION}</span>
          </div>
        </div>
      )}
    </aside>
  );
};
