import React, { useEffect, useRef, useState } from 'react';
import { AudioLines, Mic, Radio, Volume2, VolumeX } from 'lucide-react';
import {
  countActiveSoundscapeLayers,
  resolveRecordingForSoundscapeLayer,
  SOUNDSCAPE_LAYERS,
  SoundscapeLayerKey,
  SoundscapeSettings,
} from '../data/soundscapeEngine';
import { isAppPhone } from '../native/appPhone';

interface SoundscapeControlProps {
  settings: SoundscapeSettings;
  focusedBodyId?: string | null;
  focusedMoonId?: string | null;
  compact?: boolean;
  variant?: 'header' | 'menu';
  initialOpen?: boolean;
  onToggleMaster: () => void;
  onChangeVolume: (volume: number) => void;
  onToggleLayer: (layer: SoundscapeLayerKey) => void;
  onEnableAllLayers: () => void;
  onMuteAll: () => void;
}

export const SoundscapeControl: React.FC<SoundscapeControlProps> = ({
  settings,
  focusedBodyId = null,
  focusedMoonId = null,
  compact = false,
  variant = 'header',
  initialOpen = false,
  onToggleMaster,
  onChangeVolume,
  onToggleLayer,
  onEnableAllLayers,
  onMuteAll,
}) => {
  const [open, setOpen] = useState(initialOpen);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const activeLayerCount = countActiveSoundscapeLayers(settings);
  const isAudible = settings.enabled && activeLayerCount > 0 && settings.masterVolume > 0;

  useEffect(() => {
    if (!open || variant === 'menu') return;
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
  }, [open, variant]);

  const volumePercent = Math.round(settings.masterVolume * 100);

  return (
    <div ref={containerRef} className={variant === 'menu' ? 'w-full' : 'relative'}>
      {variant === 'menu' ? (
        <button
          type="button"
          role="menuitem"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          aria-label={
            isAudible
              ? `Natural Space Soundscape active (${activeLayerCount} of ${SOUNDSCAPE_LAYERS.length} real recordings). Click to adjust soundscape toggles.`
              : 'Natural Space Soundscape muted. Click to enable authentic spacecraft recordings.'
          }
          className={`hud-touch-target w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
            isAudible
              ? 'bg-teal-500/20 text-teal-100 border border-teal-400/50'
              : 'text-slate-200 hover:bg-slate-800/80 hover:text-white'
          }`}
        >
          <span className="flex items-center gap-2">
            {isAudible ? (
              <Volume2 className="w-3.5 h-3.5 text-teal-300 shrink-0" aria-hidden="true" />
            ) : (
              <VolumeX className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
            )}
            <span>{isAudible ? 'Sound: On' : 'Sound: Off'}</span>
          </span>
          <span className="font-mono-tabular text-caption-2 text-teal-300/90">
            {isAudible ? `${activeLayerCount}/${SOUNDSCAPE_LAYERS.length}` : 'Muted'}
          </span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-label={
            isAudible
              ? `Natural Space Soundscape active (${activeLayerCount} of ${SOUNDSCAPE_LAYERS.length} real recordings). Click to adjust soundscape toggles.`
              : 'Natural Space Soundscape muted. Click to enable authentic spacecraft recordings.'
          }
          title={
            isAudible
              ? `Natural Space Soundscape On (${activeLayerCount}/${SOUNDSCAPE_LAYERS.length} real recordings · ${volumePercent}%)`
              : 'Natural Space Soundscape Muted — Authentic NASA & ESA recordings only'
          }
          className={`hud-touch-target flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${
            isAudible
              ? 'border-teal-400/60 bg-teal-500/20 text-teal-100 hover:bg-teal-500/30'
              : open
                ? 'border-slate-500/90 bg-slate-800/95 text-white'
                : 'border-slate-800/90 bg-[#0a0f1c]/95 text-slate-300 hover:text-white hover:border-teal-400/50'
          }`}
        >
          {isAudible ? (
            <Volume2 className="w-3.5 h-3.5 text-teal-300 shrink-0" aria-hidden="true" />
          ) : (
            <VolumeX className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
          )}
          {!compact && <span className="hidden 2xl:inline whitespace-nowrap">Soundscape</span>}
          {isAudible && (
            <span className="font-mono-tabular text-caption-2 text-teal-200/95">
              {activeLayerCount}/{SOUNDSCAPE_LAYERS.length}
            </span>
          )}
        </button>
      )}

      {open && (
        <div
          role={variant === 'menu' ? 'region' : 'dialog'}
          aria-label="Natural Space Soundscape Controls"
          className={
            variant === 'menu'
              ? 'mt-1.5 rounded-xl border border-slate-700/90 bg-[#070b14] text-slate-100 overflow-hidden'
              : 'absolute right-0 top-full mt-2 w-80 max-w-[calc(100vw-1.5rem)] rounded-xl border border-slate-700/90 bg-[#0a0f1c] text-slate-100 shadow-2xl z-50 overflow-hidden'
          }
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-slate-800/90 bg-[#070b14]">
            <div className="flex items-center gap-2 min-w-0">
              <AudioLines className="w-4 h-4 text-teal-300 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white tracking-tight truncate">
                  Natural Space Soundscape
                </div>
                <div className="text-caption-2 text-slate-400 truncate">
                  Real NASA &amp; ESA spacecraft recordings only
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
                  ? 'border-teal-400/60 bg-teal-500/20 text-teal-100 hover:bg-teal-500/30'
                  : 'border-slate-700 bg-slate-900 text-slate-300 hover:text-white hover:border-slate-500'
              }`}
            >
              {settings.enabled ? (
                <>
                  <Volume2 className="w-3 h-3 text-teal-300" aria-hidden="true" />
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

          {/* Master Volume: not on iPhone, which locks web volume */}
          {!isAppPhone() && (
            <div className="px-3.5 py-2.5 border-b border-slate-800/80 bg-[#080d19]">
              <div className="flex items-center justify-between text-[11px] mb-1.5">
                <label htmlFor="soundscape-master-volume" className="text-slate-300 font-medium">
                  Master Volume
                </label>
                <span className="font-mono-tabular text-teal-300">{volumePercent}%</span>
              </div>
              <input
                id="soundscape-master-volume"
                type="range"
                min={0}
                max={100}
                step={1}
                value={volumePercent}
                onChange={(e) => onChangeVolume(Number(e.target.value) / 100)}
                className="w-full h-1.5 accent-teal-300 bg-slate-800 rounded-lg cursor-pointer"
              />
            </div>
          )}

          {/* Natural Recording Layer Toggles */}
          <div className="p-2.5 space-y-1.5">
            {SOUNDSCAPE_LAYERS.map((layer) => {
              const checked = settings[layer.key];
              const resolved = resolveRecordingForSoundscapeLayer(
                layer.key,
                focusedBodyId,
                focusedMoonId
              );
              const isAcoustic = resolved.captureType === 'acoustic-microphone';
              return (
                <button
                  key={layer.key}
                  type="button"
                  role="switch"
                  aria-checked={checked}
                  onClick={() => onToggleLayer(layer.key)}
                  className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                    checked && settings.enabled
                      ? 'border-teal-400/40 bg-teal-500/12 text-slate-100 hover:bg-teal-500/18'
                      : checked
                        ? 'border-slate-700/80 bg-slate-900/70 text-slate-200 hover:border-slate-600'
                        : 'border-slate-800/80 bg-[#070b14]/80 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      {isAcoustic ? (
                        <Mic className="w-3 h-3 text-teal-300 shrink-0" aria-hidden="true" />
                      ) : (
                        <Radio className="w-3 h-3 text-cyan-300 shrink-0" aria-hidden="true" />
                      )}
                      <span
                        className={`text-xs font-medium leading-tight truncate ${
                          checked ? layer.accentClass : 'text-slate-400'
                        }`}
                      >
                        {layer.label}
                      </span>
                    </div>
                    <div className="text-caption-2 text-slate-400 leading-snug mt-0.5">
                      {resolved.mission} · {resolved.captureLabel}
                    </div>
                  </div>
                  <span
                    aria-hidden="true"
                    className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full border transition-colors ${
                      checked
                        ? settings.enabled
                          ? 'bg-teal-400/85 border-teal-200/70'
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
                className="px-2 py-1 rounded-md border border-teal-400/40 bg-teal-500/15 text-[11px] font-medium text-teal-200 hover:bg-teal-500/25 transition-colors cursor-pointer"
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
            <span className="text-caption-2 text-slate-400 truncate">No synthetic audio</span>
          </div>
        </div>
      )}
    </div>
  );
};
