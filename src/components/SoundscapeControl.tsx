import React, { useEffect, useRef, useState } from 'react';
import { AudioLines, Bell, Volume2, VolumeX } from 'lucide-react';
import {
  computeStarDroneFundamentalHz,
  countActiveSoundscapeLayers,
  SOUNDSCAPE_LAYERS,
  SoundscapeLayerKey,
  SoundscapeSettings,
} from '../data/soundscapeEngine';

interface SoundscapeControlProps {
  settings: SoundscapeSettings;
  systemLabel: string;
  starTempK: number;
  onToggleMaster: () => void;
  onChangeVolume: (volume: number) => void;
  onToggleLayer: (layer: SoundscapeLayerKey) => void;
  onEnableAllLayers: () => void;
  onMuteAll: () => void;
  onTestChime: () => void;
}

export const SoundscapeControl: React.FC<SoundscapeControlProps> = ({
  settings,
  systemLabel,
  starTempK,
  onToggleMaster,
  onChangeVolume,
  onToggleLayer,
  onEnableAllLayers,
  onMuteAll,
  onTestChime,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const activeLayerCount = countActiveSoundscapeLayers(settings);
  const isAudible = settings.enabled && activeLayerCount > 0 && settings.masterVolume > 0;
  const fundamentalHz = computeStarDroneFundamentalHz(starTempK);

  useEffect(() => {
    if (!open) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const volumePercent = Math.round(settings.masterVolume * 100);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={
          isAudible
            ? `Space Soundscape active (${activeLayerCount} of 4 layers). Click to adjust soundscape toggles.`
            : 'Space Soundscape muted. Click to enable and toggle cosmic audio layers.'
        }
        title={
          isAudible
            ? `Space Soundscape On (${activeLayerCount}/4 layers · ${volumePercent}%)`
            : 'Space Soundscape Muted — Click to toggle cosmic audio layers'
        }
        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer shrink-0 ${
          isAudible
            ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-100 hover:bg-cyan-500/30'
            : open
              ? 'border-slate-500/90 bg-slate-800/95 text-white'
              : 'border-slate-700/80 bg-[#0b101d]/90 text-slate-300 hover:text-white hover:border-cyan-400/50'
        }`}
      >
        {isAudible ? (
          <Volume2 className="w-3.5 h-3.5 text-cyan-300 shrink-0" aria-hidden="true" />
        ) : (
          <VolumeX className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
        )}
        <span className="hidden xl:inline whitespace-nowrap">Soundscape</span>
        {isAudible && (
          <span className="font-mono-tabular text-[10px] text-cyan-200/95">
            {activeLayerCount}/4
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Space Soundscape Toggles"
          className="absolute right-0 top-full mt-2 w-80 max-w-[calc(100vw-1.5rem)] rounded-xl border border-slate-700/90 bg-[#0a0f1c] text-slate-100 shadow-2xl z-50 overflow-hidden"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-slate-800/90 bg-[#070b14]">
            <div className="flex items-center gap-2 min-w-0">
              <AudioLines className="w-4 h-4 text-cyan-400 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white tracking-tight truncate">
                  Space Soundscape
                </div>
                <div className="text-[10px] text-slate-400 truncate font-mono-tabular">
                  {systemLabel} · {Math.round(starTempK).toLocaleString()} K ({fundamentalHz.toFixed(0)} Hz)
                </div>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={settings.enabled}
              onClick={onToggleMaster}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-semibold transition-colors cursor-pointer shrink-0 ${
                settings.enabled
                  ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-100 hover:bg-cyan-500/30'
                  : 'border-slate-700 bg-slate-900 text-slate-300 hover:text-white hover:border-slate-500'
              }`}
            >
              {settings.enabled ? (
                <>
                  <Volume2 className="w-3 h-3 text-cyan-300" aria-hidden="true" />
                  <span>On</span>
                </>
              ) : (
                <>
                  <VolumeX className="w-3 h-3 text-slate-400" aria-hidden="true" />
                  <span>Muted</span>
                </>
              )}
            </button>
          </div>

          {/* Master Volume */}
          <div className="px-3.5 py-2.5 border-b border-slate-800/80 bg-[#080d19]">
            <div className="flex items-center justify-between text-[11px] mb-1.5">
              <label htmlFor="soundscape-master-volume" className="text-slate-300 font-medium">
                Master Volume
              </label>
              <span className="font-mono-tabular text-cyan-300">{volumePercent}%</span>
            </div>
            <input
              id="soundscape-master-volume"
              type="range"
              min={0}
              max={100}
              step={1}
              value={volumePercent}
              onChange={(e) => onChangeVolume(Number(e.target.value) / 100)}
              className="w-full h-1.5 accent-cyan-400 bg-slate-800 rounded-lg cursor-pointer"
            />
          </div>

          {/* Layer Toggles */}
          <div className="p-2.5 space-y-1.5">
            {SOUNDSCAPE_LAYERS.map((layer) => {
              const checked = settings[layer.key];
              return (
                <button
                  key={layer.key}
                  type="button"
                  role="switch"
                  aria-checked={checked}
                  onClick={() => onToggleLayer(layer.key)}
                  className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                    checked && settings.enabled
                      ? 'border-cyan-500/35 bg-cyan-500/10 text-slate-100 hover:bg-cyan-500/15'
                      : checked
                        ? 'border-slate-700/80 bg-slate-900/70 text-slate-200 hover:border-slate-600'
                        : 'border-slate-800/80 bg-[#070b14]/80 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                  }`}
                >
                  <div className="min-w-0">
                    <div
                      className={`text-xs font-medium leading-tight ${
                        checked ? layer.accentClass : 'text-slate-400'
                      }`}
                    >
                      {layer.label}
                    </div>
                    <div className="text-[10px] text-slate-400 leading-snug mt-0.5">
                      {layer.description}
                    </div>
                  </div>
                  <span
                    aria-hidden="true"
                    className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full border transition-colors ${
                      checked
                        ? settings.enabled
                          ? 'bg-cyan-500/80 border-cyan-300/70'
                          : 'bg-slate-600 border-slate-500'
                        : 'bg-slate-800 border-slate-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-2.5 w-2.5 rounded-full bg-white transition-transform ${
                        checked ? 'translate-x-3.5' : 'translate-x-0.5'
                      }`}
                    />
                  </span>
                </button>
              );
            })}
          </div>

          {/* Quick Actions Footer */}
          <div className="flex items-center justify-between gap-2 px-3 py-2 border-t border-slate-800/90 bg-[#070b14]">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onEnableAllLayers}
                className="px-2 py-1 rounded-md border border-cyan-500/40 bg-cyan-500/15 text-[11px] font-medium text-cyan-200 hover:bg-cyan-500/25 transition-colors cursor-pointer"
              >
                Enable All
              </button>
              <button
                type="button"
                onClick={onMuteAll}
                className="px-2 py-1 rounded-md border border-slate-700/80 bg-slate-900/90 text-[11px] font-medium text-slate-300 hover:text-white hover:border-slate-500 transition-colors cursor-pointer"
              >
                Mute
              </button>
            </div>

            <button
              type="button"
              onClick={onTestChime}
              title="Preview harmonic event chime"
              className="flex items-center gap-1 px-2 py-1 rounded-md border border-emerald-500/35 bg-emerald-500/10 text-[11px] font-medium text-emerald-200 hover:bg-emerald-500/20 transition-colors cursor-pointer"
            >
              <Bell className="w-3 h-3 text-emerald-300" aria-hidden="true" />
              <span>Chime</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
