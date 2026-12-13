import React from 'react';
import { Crosshair, Orbit, Satellite, X } from 'lucide-react';
import { NasaSpacecraftAsset } from '../data/nasa3dResources';

interface NasaSpacecraftInspectorCardProps {
  asset: NasaSpacecraftAsset;
  onRecenter: () => void;
  onFocusHost: () => void;
  onClose: () => void;
}

export const NasaSpacecraftInspectorCard: React.FC<NasaSpacecraftInspectorCardProps> = ({
  asset,
  onRecenter,
  onFocusHost,
  onClose,
}) => {
  const isLagrangeHost = asset.hostType === 'lagrange';
  const hostName =
    asset.hostId === 'sol'
      ? 'Sol'
      : isLagrangeHost
        ? `Sun–Earth ${asset.hostId}`
        : asset.hostId.charAt(0).toUpperCase() + asset.hostId.slice(1);
  const hostButtonLabel = isLagrangeHost ? 'View Earth' : `View ${hostName}`;
  const modelSourceLabel =
    asset.modelSourceLabel ?? (asset.procedural ? 'Simplified model' : 'NASA 3D GLB');

  return (
    <section
      aria-label={`${asset.name} Telemetry Inspector`}
      className="pointer-events-auto w-full rounded-xl border border-sky-400/45 bg-[#090e1c]/98 text-slate-100 shadow-2xl overflow-hidden"
    >
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-slate-800/90 bg-[#070b14]">
        <div className="flex items-center gap-2 min-w-0">
          <Satellite
            className="w-4 h-4 shrink-0"
            style={{ color: asset.colorHex }}
            aria-hidden="true"
          />
          <div className="min-w-0">
            <h2 className="font-display text-xs font-semibold text-white truncate">
              {asset.name}
            </h2>
            <p className="text-[10px] text-slate-400 truncate">
              {asset.procedural ? 'Simplified Model' : 'NASA 3D Spacecraft'} · Orbiting {hostName}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={`Close ${asset.name} inspector`}
          className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800/75 transition-colors cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      <div className="p-3.5 space-y-2.5 text-xs">
        <div className="space-y-1">
          <div className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
            Orbital Regime
          </div>
          <div className="font-mono-tabular text-[11px] text-sky-200">
            {asset.orbitDescription}
          </div>
        </div>

        <p className="text-[11px] text-slate-300 leading-relaxed">{asset.missionSummary}</p>

        {asset.missionFacts && asset.missionFacts.length > 0 && (
          <ul className="space-y-1 pt-1 border-t border-slate-800/80 text-[10.5px] text-slate-300 list-disc pl-4">
            {asset.missionFacts.map((fact, idx) => (
              <li key={idx} className="leading-snug">
                {fact}
              </li>
            ))}
          </ul>
        )}

        <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-800/80 font-mono-tabular text-[10px]">
          <div>
            <div className="text-slate-500">
              {isLagrangeHost ? 'Station' : 'Inclination'}
            </div>
            <div className="text-slate-200">
              {isLagrangeHost
                ? `Sun–Earth ${asset.hostId}`
                : asset.inclinationDeg !== undefined
                  ? `${asset.inclinationDeg.toFixed(1)}°`
                  : '—'}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Model Source</div>
            <div className="text-slate-200">{modelSourceLabel}</div>
          </div>
        </div>

        <div className="flex items-center gap-2 pt-1.5">
          <button
            type="button"
            onClick={onRecenter}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-sky-400/50 bg-sky-500/18 hover:bg-sky-500/28 text-[11px] font-medium text-sky-100 transition-colors cursor-pointer"
          >
            <Crosshair className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Frame Craft</span>
          </button>
          <button
            type="button"
            onClick={onFocusHost}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-700/90 bg-slate-900/85 hover:border-slate-500 text-[11px] font-medium text-slate-200 hover:text-white transition-colors cursor-pointer"
          >
            <Orbit className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{hostButtonLabel}</span>
          </button>
        </div>
      </div>
    </section>
  );
};
