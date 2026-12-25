import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Layers,
  Pause,
  Play,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import {
  createStringTheoryScene,
  STRING_THEORY_PRESETS,
  type StringTheoryPresetId,
  type StringTheorySceneController,
  type StringTheorySceneState,
} from '../three/stringTheoryScene';

export interface StringTheoryViewProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenScientificDossier: () => void;
}

const INITIAL_SCENE_STATE: StringTheorySceneState = {
  preset: 'brane-bulk',
  harmonicMode: 2,
  oscillationSpeed: 1.0,
  compactificationScale: 1.0,
  showCalabiYau: true,
  showClosedGravitons: true,
  showShadowBrane: true,
  showAdsCftShell: false,
  paused: false,
};

export const StringTheoryView: React.FC<StringTheoryViewProps> = ({
  isOpen,
  onClose,
  onOpenScientificDossier,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<StringTheorySceneController | null>(null);
  const [sceneState, setSceneState] = useState<StringTheorySceneState>(INITIAL_SCENE_STATE);
  const [dockExpanded, setDockExpanded] = useState(true);
  const [webglError, setWebglError] = useState<string | null>(null);

  // Mount Three.js scene only while open
  useEffect(() => {
    if (!isOpen) return;
    const el = mountRef.current;
    if (!el) return;

    setWebglError(null);
    let controller: StringTheorySceneController | null = null;
    try {
      controller = createStringTheoryScene(el, sceneState);
      controllerRef.current = controller;
    } catch (err) {
      setWebglError(
        err instanceof Error
          ? err.message
          : 'WebGL context could not be initialized for the 3D String Theory view.',
      );
      return;
    }

    const observer = new ResizeObserver(() => {
      controller?.resize();
    });
    observer.observe(el);

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      } else if (event.key === ' ') {
        const tag = (event.target as HTMLElement | null)?.tagName;
        if (tag !== 'INPUT' && tag !== 'BUTTON') {
          event.preventDefault();
          setSceneState((prev) => ({ ...prev, paused: !prev.paused }));
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      observer.disconnect();
      controller?.dispose();
      controllerRef.current = null;
    };
    // Intentionally mount/unmount purely on open/close lifecycle
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // Sync reactive UI controls to Three.js controller
  useEffect(() => {
    controllerRef.current?.updateState(sceneState);
  }, [sceneState]);

  if (!isOpen) return null;

  const activePreset =
    STRING_THEORY_PRESETS.find((p) => p.id === sceneState.preset) ??
    STRING_THEORY_PRESETS[0];

  const handleSelectPreset = (presetId: StringTheoryPresetId) => {
    setSceneState((prev) => ({
      ...prev,
      preset: presetId,
      showCalabiYau: presetId === 'calabi-yau' ? true : prev.showCalabiYau,
      showShadowBrane: presetId === 'm-theory-branes' ? true : prev.showShadowBrane,
      showAdsCftShell: presetId === 'ads-cft' ? true : prev.showAdsCftShell,
    }));
    controllerRef.current?.focusPreset(presetId);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Interactive 3D String Theory View"
      className="fixed inset-0 z-[85] bg-[#040711] text-slate-100 select-none overflow-hidden"
    >
      {/* Full-Viewport Three.js Canvas */}
      <div
        ref={mountRef}
        className="absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing"
      />

      {webglError && (
        <div className="absolute inset-0 flex items-center justify-center p-6 bg-[#040711]">
          <div className="max-w-md rounded-xl border border-amber-400/30 bg-[#090d1a] p-5 text-center space-y-2">
            <AlertTriangle className="w-6 h-6 text-amber-300 mx-auto" />
            <p className="text-sm font-semibold text-white">3D Renderer Unavailable</p>
            <p className="text-xs text-slate-400">{webglError}</p>
            <button
              type="button"
              onClick={onClose}
              className="mt-2 rounded-md border border-white/15 bg-white/[0.08] px-3 py-1.5 text-xs text-white hover:bg-white/[0.15]"
            >
              Return to Celestial Orrery
            </button>
          </div>
        </div>
      )}

      {/* Minimal Top-Left Epistemic Title Plate (No backdrop-filter over WebGL) */}
      <div className="pointer-events-none fixed top-[calc(0.75rem+env(safe-area-inset-top,0px))] left-[calc(0.75rem+env(safe-area-inset-left,0px))] z-20 max-w-[calc(100vw-11rem)] sm:max-w-md">
        <div className="pointer-events-auto rounded-xl border border-violet-400/25 bg-[#070a14]/95 px-3.5 py-2.5 shadow-xl hud-shimmer-panel hud-shimmer-violet">
          <div className="flex items-center gap-2 text-caption-2 font-mono-tabular uppercase tracking-widest text-amber-300">
            <AlertTriangle className="w-3 h-3 shrink-0" />
            <span className="truncate">Unverified Theoretical 3D Visualization · 10D / 11D</span>
          </div>
          <div className="flex items-center gap-2 mt-0.5">
            <Sparkles className="w-4 h-4 text-violet-300 shrink-0" />
            <h2 className="text-sm font-semibold text-white tracking-tight truncate">
              String &amp; M-Theory Harmonic Explorer
            </h2>
          </div>
          <p className="text-[11px] text-slate-300/90 leading-snug mt-1 line-clamp-2 sm:line-clamp-none">
            {activePreset.shortNote}
          </p>
        </div>
      </div>

      {/* Minimal Top-Right Actions */}
      <div className="fixed top-[calc(0.75rem+env(safe-area-inset-top,0px))] right-[calc(0.75rem+env(safe-area-inset-right,0px))] z-20 flex items-center gap-2">
        <button
          type="button"
          onClick={onOpenScientificDossier}
          title="About Extra Dimensions & String Theory — scientific evidence & limits"
          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-violet-400/35 bg-[#0a0f1d]/95 px-3 py-2 text-xs font-medium text-violet-200 hover:bg-violet-500/20 hover:text-white transition-colors shadow-lg cursor-pointer"
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">About string theory</span>
          <span className="sm:hidden">About</span>
        </button>

        <button
          type="button"
          onClick={onClose}
          aria-label="Exit 3D String Theory View"
          className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-[#0a0f1d]/95 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/[0.12] hover:text-white transition-colors shadow-lg cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Exit to Orrery</span>
        </button>
      </div>

      {/* Collapsible Bottom Control Dock (Zero Center Occlusion) */}
      <div className="fixed bottom-[calc(0.75rem+env(safe-area-inset-bottom,0px))] left-1/2 -translate-x-1/2 z-20 w-[min(calc(100vw-1.5rem-env(safe-area-inset-left,0px)-env(safe-area-inset-right,0px)),880px)]">
        <div className="rounded-xl border border-violet-400/25 bg-[#070a14]/95 shadow-2xl overflow-hidden hud-shimmer-panel hud-shimmer-violet">
          {/* Compact Always-Visible Header Rail */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-white/[0.07]">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {STRING_THEORY_PRESETS.map((preset) => {
                const isActive = preset.id === sceneState.preset;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectPreset(preset.id)}
                    className={`whitespace-nowrap rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      isActive
                        ? 'border-violet-400/60 bg-violet-500/22 text-white'
                        : 'border-white/[0.08] bg-white/[0.03] text-slate-300 hover:text-white hover:border-white/20'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() =>
                  setSceneState((prev) => ({ ...prev, paused: !prev.paused }))
                }
                aria-label={sceneState.paused ? 'Resume vibrations' : 'Pause vibrations'}
                className="inline-flex items-center gap-1 rounded-md border border-white/12 bg-white/[0.05] px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-white/[0.12]"
              >
                {sceneState.paused ? (
                  <>
                    <Play className="w-3 h-3 text-cyan-300" />
                    <span>Play</span>
                  </>
                ) : (
                  <>
                    <Pause className="w-3 h-3 text-violet-300" />
                    <span>Pause</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => setDockExpanded((v) => !v)}
                aria-expanded={dockExpanded}
                className="inline-flex items-center gap-1 rounded-md border border-white/12 bg-white/[0.04] px-2 py-1 text-[11px] text-slate-300 hover:text-white"
              >
                <SlidersHorizontal className="w-3 h-3" />
                {dockExpanded ? (
                  <ChevronDown className="w-3 h-3" />
                ) : (
                  <ChevronUp className="w-3 h-3" />
                )}
              </button>
            </div>
          </div>

          {/* Expandable Physics Parameter Sliders & Layer Toggles */}
          {dockExpanded && (
            <div className="px-3.5 py-2.5 grid grid-cols-1 md:grid-cols-12 gap-3 items-center max-h-[40dvh] overflow-y-auto orrery-scroll">
              {/* Sliders */}
              <div className="md:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="space-y-1">
                  <div className="flex items-center justify-between text-caption-2 font-mono-tabular">
                    <span className="text-slate-400 uppercase">Harmonic Mode</span>
                    <span className="text-cyan-300">n = {sceneState.harmonicMode}</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={6}
                    step={1}
                    value={sceneState.harmonicMode}
                    onChange={(e) =>
                      setSceneState((prev) => ({
                        ...prev,
                        harmonicMode: Number(e.target.value),
                      }))
                    }
                    className="w-full accent-violet-400 h-1.5 cursor-pointer"
                  />
                </label>

                <label className="space-y-1">
                  <div className="flex items-center justify-between text-caption-2 font-mono-tabular">
                    <span className="text-slate-400 uppercase">Oscillation</span>
                    <span className="text-violet-300">
                      {sceneState.oscillationSpeed.toFixed(1)}×
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.2}
                    max={2.4}
                    step={0.1}
                    value={sceneState.oscillationSpeed}
                    onChange={(e) =>
                      setSceneState((prev) => ({
                        ...prev,
                        oscillationSpeed: Number(e.target.value),
                      }))
                    }
                    className="w-full accent-cyan-400 h-1.5 cursor-pointer"
                  />
                </label>

                <label className="space-y-1">
                  <div className="flex items-center justify-between text-caption-2 font-mono-tabular">
                    <span className="text-slate-400 uppercase">Calabi–Yau Scale</span>
                    <span className="text-fuchsia-300">
                      {sceneState.compactificationScale.toFixed(1)}×
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.4}
                    max={1.7}
                    step={0.1}
                    value={sceneState.compactificationScale}
                    onChange={(e) =>
                      setSceneState((prev) => ({
                        ...prev,
                        compactificationScale: Number(e.target.value),
                      }))
                    }
                    className="w-full accent-fuchsia-400 h-1.5 cursor-pointer"
                  />
                </label>
              </div>

              {/* Layer Toggles */}
              <div className="md:col-span-5 flex flex-wrap items-center justify-start md:justify-end gap-1.5">
                <span className="inline-flex items-center gap-1 text-caption-2 font-mono-tabular uppercase text-slate-400 mr-1">
                  <Layers className="w-3 h-3" />
                  Layers
                </span>
                {(
                  [
                    ['showCalabiYau', '6D Calabi–Yau'],
                    ['showClosedGravitons', 'Graviton Loops'],
                    ['showShadowBrane', '11D Brane'],
                    ['showAdsCftShell', 'AdS/CFT'],
                  ] as const
                ).map(([key, label]) => {
                  const active = sceneState[key];
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() =>
                        setSceneState((prev) => ({ ...prev, [key]: !prev[key] }))
                      }
                      className={`rounded border px-2 py-0.5 text-caption-2 font-medium transition-colors ${
                        active
                          ? 'border-cyan-400/45 bg-cyan-500/15 text-cyan-200'
                          : 'border-white/10 bg-white/[0.03] text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
