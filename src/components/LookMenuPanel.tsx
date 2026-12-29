import React, { useEffect, useMemo, useState } from 'react';
import { withoutKeyHint } from '../native/keyHints';
import { RotateCcw, SlidersHorizontal, Sparkles, Sun, X } from 'lucide-react';
import {
  buildSurfaceMaterialPatch,
  getLookMenuItems,
  getResetLookPatch,
  hasCustomLookSettings,
  LOOK_MENU_SECTIONS,
  type HydratedLookMenuItem,
} from '../data/lookMenu';
import {
  getInitialKeepControlsVisible,
  KEEP_CONTROLS_VISIBLE_EVENT,
  saveKeepControlsVisible,
} from '../data/controlsFold';
import {
  LIGHTING_ENVIRONMENT_PRESETS,
  type LightingEnvironmentPresetId,
} from '../data/lightingEnvironment';
import {
  computeSpectralStarGlowPalette,
  DEFAULT_STAR_GLOW_INTENSITY,
} from '../data/starGlow';
import { computeLuminosityClassOpticalProfile } from '../data/stellarBloomOptics';
import type { StarSystemData } from '../data/systems';
import type {
  BooleanDisplaySettingKey,
  OrreryDisplaySettings,
} from '../types/displaySettings';
import type { SurfaceMaterialSource } from '../data/planetaryAlbedoMaps';
import type {
  HeadsetQualityMode,
  SkyBackgroundMode,
  StarsDisplayMode,
} from '../utils/uiPreferences';
import { DockMenuPanel } from './DockMenuPanel';
import { DockSheetFoldButton } from './SheetFold';
import { GlassModeControl } from './GlassModeControl';

export interface LookMenuPanelProps {
  open: boolean;
  id: string;
  system: StarSystemData;
  displaySettings: OrreryDisplaySettings;
  anchorRef: React.RefObject<HTMLElement | null>;
  onClose: (restoreFocus?: boolean) => void;
  onToggleSetting: (key: BooleanDisplaySettingKey) => void;
  onUpdateSettings: (patch: Partial<OrreryDisplaySettings>) => void;
  onOpenLightingFineTune?: () => void;
}

export const LookMenuPanel: React.FC<LookMenuPanelProps> = ({
  open,
  id,
  system,
  displaySettings,
  anchorRef,
  onClose,
  onToggleSetting,
  onUpdateSettings,
  onOpenLightingFineTune,
}) => {
  const items = useMemo(() => getLookMenuItems(displaySettings), [displaySettings]);
  const hasCustom = useMemo(
    () => hasCustomLookSettings(displaySettings),
    [displaySettings]
  );
  const [keepControlsVisible, setKeepControlsVisible] = useState<boolean>(() =>
    getInitialKeepControlsVisible()
  );

  useEffect(() => {
    const onSync = (e: Event) => {
      const detail = (e as CustomEvent<boolean>).detail;
      if (typeof detail === 'boolean') {
        setKeepControlsVisible(detail);
      }
    };
    window.addEventListener(KEEP_CONTROLS_VISIBLE_EVENT, onSync);
    return () => window.removeEventListener(KEEP_CONTROLS_VISIBLE_EVENT, onSync);
  }, []);

  const handleSetKeepControlsVisible = (next: boolean) => {
    setKeepControlsVisible(next);
    saveKeepControlsVisible(next);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent<boolean>(KEEP_CONTROLS_VISIBLE_EVENT, { detail: next }));
    }
  };

  const activeStarGlow = useMemo(
    () => computeSpectralStarGlowPalette(system.star.spectralOrClass, system.starTempK),
    [system.star.spectralOrClass, system.starTempK]
  );
  const activeStarOptics = useMemo(
    () =>
      computeLuminosityClassOpticalProfile(
        system.star.spectralOrClass,
        system.starLuminositySolar
      ),
    [system.star.spectralOrClass, system.starLuminositySolar]
  );

  const renderControl = (item: HydratedLookMenuItem) => {
    if (item.id === 'sun-intensity') {
      const pct = Math.round(displaySettings.sunIntensity * 100);
      return (
        <div key={item.id} className="space-y-1.5 px-2 py-1.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <label
              htmlFor="look-sun-intensity-slider"
              className="flex items-center gap-1.5 font-medium text-slate-200"
            >
              <Sun className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
              <span>{item.label}</span>
            </label>
            <span className="font-mono-tabular text-xs font-semibold text-amber-300">
              {pct}%
            </span>
          </div>
          <input
            id="look-sun-intensity-slider"
            type="range"
            min={item.min ?? 0}
            max={item.max ?? 2.5}
            step={item.step ?? 0.05}
            value={displaySettings.sunIntensity}
            aria-label={`Sun light intensity, ${pct}%`}
            onChange={(e) => onUpdateSettings({ sunIntensity: Number(e.target.value) })}
            className="orrery-slider w-full min-h-[36px]"
          />
        </div>
      );
    }

    if (item.id === 'star-glow-intensity') {
      const pct = Math.round(displaySettings.starGlowIntensity * 100);
      return (
        <div key={item.id} className="space-y-1.5 px-2 py-1.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <label
              htmlFor="look-star-glow-slider"
              className="flex items-center gap-1.5 font-medium text-slate-200"
            >
              <span
                aria-hidden="true"
                className="w-3.5 h-3.5 rounded-full shrink-0 border border-white/20"
                style={{
                  background: `radial-gradient(circle at 42% 42%, ${activeStarGlow.coreHex} 0%, ${activeStarGlow.innerGlowHex} 52%, ${activeStarGlow.outerGlowHex} 100%)`,
                  opacity: Math.max(
                    0.32,
                    Math.min(1, 0.35 + displaySettings.starGlowIntensity * 0.45)
                  ),
                }}
              />
              <span>{item.label}</span>
              <span className="font-mono-tabular text-[11px] text-slate-400">
                {activeStarGlow.mkCode}
              </span>
            </label>
            <button
              type="button"
              onDoubleClick={() =>
                onUpdateSettings({ starGlowIntensity: DEFAULT_STAR_GLOW_INTENSITY })
              }
              title="Double-tap to reset star glow to 100%"
              className="font-mono-tabular text-xs font-semibold cursor-pointer rounded focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400"
              style={{ color: activeStarGlow.innerGlowHex }}
            >
              {pct}%
            </button>
          </div>
          <input
            id="look-star-glow-slider"
            type="range"
            min={item.min ?? 0}
            max={item.max ?? 2}
            step={item.step ?? 0.05}
            value={displaySettings.starGlowIntensity}
            aria-label={`Star glow intensity, ${pct}%`}
            onChange={(e) => onUpdateSettings({ starGlowIntensity: Number(e.target.value) })}
            className="orrery-slider w-full min-h-[36px]"
          />
        </div>
      );
    }

    if (item.kind === 'toggle' && item.toggleKey) {
      const isOn = Boolean(displaySettings[item.toggleKey]);
      const toggleKey = item.toggleKey;
      const accent =
        item.id === 'ambient-starlight'
          ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-100'
          : 'bg-amber-500/20 border-amber-400/60 text-amber-100';
      return (
        <div
          key={item.id}
          className="flex items-center justify-between gap-3 px-2 py-1.5"
        >
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-[13px] font-medium text-slate-100">
              {item.id === 'bloom-lens-flares' && (
                <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
              )}
              <span>{item.label}</span>
              {item.id === 'bloom-lens-flares' && (
                <span className="font-mono-tabular text-[11px] text-slate-400">
                  {activeStarOptics.luminosityClass}
                </span>
              )}
            </div>
            <div className="text-[11px] text-slate-400 leading-tight">{item.description}</div>
          </div>
          <div
            role="group"
            aria-label={item.label}
            className="inline-flex items-center gap-0.5 p-0.5 rounded-lg border border-slate-800 bg-[#070b14] shrink-0"
          >
            <button
              type="button"
              aria-pressed={!isOn}
              onClick={() => {
                if (isOn) onToggleSetting(toggleKey);
              }}
              className={`hud-touch-target min-h-[44px] min-w-[44px] px-2.5 rounded-md text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${
                !isOn
                  ? 'bg-slate-700/60 text-slate-100 border border-slate-500/60'
                  : 'text-slate-400 border border-transparent hover:text-slate-200'
              }`}
            >
              Off
            </button>
            <button
              type="button"
              aria-pressed={isOn}
              onClick={() => {
                if (!isOn) onToggleSetting(toggleKey);
              }}
              className={`hud-touch-target min-h-[44px] min-w-[44px] px-2.5 rounded-md text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 ${
                isOn
                  ? `${accent} border`
                  : 'text-slate-400 border border-transparent hover:text-slate-200'
              }`}
            >
              On
            </button>
          </div>
        </div>
      );
    }

    if (item.kind === 'action' && item.id === 'lighting-fine-tune') {
      const fineTuneText = typeof item.value === 'string' ? item.value : null;
      return (
        <div key={item.id} className="px-2 pt-1 pb-1.5">
          <button
            type="button"
            onClick={() => {
              onClose(false);
              onOpenLightingFineTune?.();
            }}
            className={`hud-touch-target w-full min-h-[44px] flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 ${
              fineTuneText
                ? 'border-amber-400/55 bg-amber-500/15 text-amber-100'
                : 'border-slate-800 bg-[#070b14] text-slate-100 hover:border-slate-600'
            }`}
          >
            <span className="flex items-center gap-2 text-[13px] font-medium">
              <SlidersHorizontal className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
              <span>{item.label}</span>
            </span>
            <span className="font-mono-tabular text-[11px] text-slate-400 whitespace-nowrap">
              {fineTuneText ? `${fineTuneText}%` : 'Ambient / Sun'}
            </span>
          </button>
        </div>
      );
    }

    if (item.kind === 'choice' && item.choices) {
      const handleSelectChoice = (val: string) => {
        switch (item.id) {
          case 'lighting-environment':
            onUpdateSettings({ lightingEnvironment: val as LightingEnvironmentPresetId });
            break;
          case 'surface-material-source':
            onUpdateSettings(
              buildSurfaceMaterialPatch(
                val as SurfaceMaterialSource,
                displaySettings.surfaceColorMode
              )
            );
            break;
          case 'sky-background-mode':
            onUpdateSettings({ skyBackgroundMode: val as SkyBackgroundMode });
            break;
          case 'stars-mode':
            onUpdateSettings({ starsMode: val as StarsDisplayMode });
            break;
          case 'headset-quality':
            onUpdateSettings({ headsetQuality: val as HeadsetQualityMode });
            break;
          default:
            break;
        }
      };

      const colsClass =
        item.choices.length === 3 ? 'grid-cols-3' : 'grid-cols-2';

      return (
        <div key={item.id} className="space-y-1.5 px-2 py-1.5">
          <div className="text-[13px] font-medium text-slate-100">{item.label}</div>
          <div
            role="group"
            aria-label={item.label}
            className={`grid ${colsClass} gap-1 p-0.5 rounded-lg border border-slate-800 bg-[#070b14]`}
          >
            {item.choices.map((choice) => {
              const isSelected = item.value === choice.value;
              const presetMeta =
                item.id === 'lighting-environment'
                  ? LIGHTING_ENVIRONMENT_PRESETS.find((p) => p.id === choice.value)
                  : undefined;
              const activeClass =
                presetMeta?.activeButtonClass ??
                (item.id === 'surface-material-source' && choice.value === 'albedo-map'
                  ? 'bg-emerald-500/20 text-emerald-100 border border-emerald-400/55'
                  : item.id === 'headset-quality' && choice.value === 'full'
                    ? 'bg-violet-500/20 text-violet-100 border border-violet-400/55'
                    : item.id === 'headset-quality' && choice.value === 'smooth'
                      ? 'bg-emerald-500/20 text-emerald-100 border border-emerald-400/55'
                      : 'bg-cyan-500/20 text-cyan-100 border border-cyan-400/55');

              return (
                <button
                  key={choice.value}
                  type="button"
                  aria-pressed={isSelected}
                  title={choice.title && withoutKeyHint(choice.title)}
                  onClick={() => handleSelectChoice(choice.value)}
                  className={`hud-touch-target min-h-[44px] flex items-center justify-center gap-1 px-2 py-1.5 rounded-md text-[11px] font-medium leading-tight text-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${
                    isSelected
                      ? activeClass
                      : 'text-slate-400 border border-transparent hover:text-slate-200 hover:bg-slate-800/60'
                  }`}
                >
                  {presetMeta && (
                    <span
                      aria-hidden="true"
                      className="w-2 h-2 rounded-full shrink-0 border border-white/25"
                      style={{
                        background: `linear-gradient(135deg, ${presetMeta.swatchColors[0]} 0%, ${presetMeta.swatchColors[0]} 48%, ${presetMeta.swatchColors[1]} 52%, ${presetMeta.swatchColors[1]} 100%)`,
                      }}
                    />
                  )}
                  <span>{choice.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      );
    }

    return null;
  };

  return (
    <DockMenuPanel
      sheetId="look"
      open={open}
      id={id}
      role="dialog"
      ariaLabel="Look settings"
      anchorRef={anchorRef}
      onClose={onClose}
      borderClassName="border-amber-400/45"
      popoverWidthPx={356}
      enableSheetDrag={true}
      ignoreOutsideSelector="[data-hud-card='telemetry'], #system-overview-popover, .hud-sheet-surface"
    >
      <div data-sheet-header className="flex items-center justify-between gap-2 px-3.5 py-2 border-b border-slate-800/90 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <SlidersHorizontal className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
          <h2 className="font-display text-sm font-semibold text-white">Look</h2>
        </div>
        <DockSheetFoldButton />
        <button
          type="button"
          onClick={() => onClose(true)}
          aria-label="Close Look settings"
          className="hud-touch-target inline-flex items-center justify-center min-h-[44px] min-w-[44px] -mr-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/70 transition-colors cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain orrery-scroll-visible px-2 py-2 space-y-3">
        {LOOK_MENU_SECTIONS.map((section, idx) => {
          const sectionItems = items.filter((item) => item.section === section.id);
          return (
            <div
              key={section.id}
              role="group"
              aria-label={section.title}
              className={`space-y-1 ${idx > 0 ? 'pt-2 border-t border-slate-800/75' : ''}`}
            >
              <div className="px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {section.title}
              </div>
              {sectionItems.map(renderControl)}
              {section.id === 'sky' && (
                <>
                  <GlassModeControl variant="look-menu" />
                  <div
                    data-testid="keep-controls-visible-control"
                    className="flex items-center justify-between gap-3 px-2 py-1.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-medium text-slate-100">
                        Keep controls visible
                      </div>
                      <div className="text-[11px] text-slate-400 leading-tight">
                        Stop phone bars from shrinking while dragging
                      </div>
                    </div>
                    <div
                      role="group"
                      aria-label="Keep controls visible"
                      className="inline-flex items-center gap-0.5 p-0.5 rounded-lg border border-slate-800 bg-[#070b14] shrink-0"
                    >
                      <button
                        type="button"
                        data-testid="keep-controls-visible-off"
                        aria-pressed={!keepControlsVisible}
                        onClick={() => handleSetKeepControlsVisible(false)}
                        className={`hud-touch-target min-h-[44px] min-w-[44px] px-2.5 rounded-md text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${
                          !keepControlsVisible
                            ? 'bg-slate-700/60 text-slate-100 border border-slate-500/60'
                            : 'text-slate-400 border border-transparent hover:text-slate-200'
                        }`}
                      >
                        Off
                      </button>
                      <button
                        type="button"
                        data-testid="keep-controls-visible-on"
                        aria-pressed={keepControlsVisible}
                        onClick={() => handleSetKeepControlsVisible(true)}
                        className={`hud-touch-target min-h-[44px] min-w-[44px] px-2.5 rounded-md text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${
                          keepControlsVisible
                            ? 'bg-cyan-500/20 border border-cyan-400/60 text-cyan-100'
                            : 'text-slate-400 border border-transparent hover:text-slate-200'
                        }`}
                      >
                        On
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          );
        })}

        <div className="pt-2 pb-1 px-2 border-t border-slate-800/75">
          <button
            type="button"
            disabled={!hasCustom}
            onClick={() => onUpdateSettings(getResetLookPatch())}
            className="hud-touch-target w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-slate-700/90 bg-slate-900/90 text-xs font-semibold text-slate-100 hover:border-amber-400/60 hover:text-white disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60"
          >
            <RotateCcw className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
            <span>Reset look</span>
          </button>
        </div>
      </div>
    </DockMenuPanel>
  );
};
