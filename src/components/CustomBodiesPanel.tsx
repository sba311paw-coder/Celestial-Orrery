import React, { useEffect, useMemo, useState } from 'react';
import {
  Crosshair,
  Database,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Orbit,
  Pencil,
  Plus,
  Rocket,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  computeCustomBodyDerivedMetrics,
  computeCustomBodyState,
  createCustomBodyFromDraft,
  createDefaultCustomBodyDraft,
  CUSTOM_BODY_COLOR_SWATCHES,
  CustomSmallBody,
  CustomSmallBodyDraft,
  CustomSmallBodyPreset,
  CustomSmallBodyType,
  formatCustomDistanceAU,
  formatCustomOrbitalPeriod,
  getPresetsForSystem,
  getSystemSemiMajorBoundsAU,
  isHyperbolicEccentricity,
  validateCustomBodyDraft,
} from '../data/customSmallBodies';
import { StarSystemData } from '../data/systems';
import {
  SbdbCandidate,
  SbdbLookupResult,
  SbdbParseOutcome,
} from '../data/liveAstronomy';
import { OFFLINE_NOTICE_MESSAGE } from '../hooks/useOnlineStatus';
import { apiUrl } from '../utils/apiUrl';
import { formatAsteroidShapeLine, matchNasaAsteroidShape } from '../data/nasa3dResources';
import { usePhoneSheet } from './SheetFold';

const JPL_QUICK_EXAMPLES = ['Apophis', 'Bennu', '1P/Halley', 'C/2023 A3'] as const;

export interface CustomBodiesPanelProps {
  isOpen: boolean;
  system: StarSystemData;
  currentSimDays: number;
  bodies: CustomSmallBody[];
  selectedBodyId: string | null;
  initialBodyType?: CustomSmallBodyType;
  onAddBody: (body: CustomSmallBody) => void;
  onUpdateBody: (body: CustomSmallBody) => void;
  onDeleteBody: (id: string) => void;
  onToggleVisibility: (id: string) => void;
  onClearSystemBodies: () => void;
  onSelectAndFocusBody: (id: string) => void;
  onDraftPreviewChange: (draft: CustomSmallBodyDraft | null) => void;
  onClose: () => void;
}

type PanelTab = 'builder' | 'list';

export const CustomBodiesPanel: React.FC<CustomBodiesPanelProps> = ({
  isOpen,
  system,
  currentSimDays,
  bodies,
  selectedBodyId,
  initialBodyType = 'comet',
  onAddBody,
  onUpdateBody,
  onDeleteBody,
  onToggleVisibility,
  onClearSystemBodies,
  onSelectAndFocusBody,
  onDraftPreviewChange,
  onClose,
}) => {
  const sheet = usePhoneSheet({ id: 'customBodies', open: isOpen, onClose });
  const systemBodies = useMemo(
    () => bodies.filter((b) => b.systemId === system.id),
    [bodies, system.id]
  );

  const presets = useMemo(() => getPresetsForSystem(system), [system]);
  const aBounds = useMemo(() => getSystemSemiMajorBoundsAU(system), [system]);

  const [activeTab, setActiveTab] = useState<PanelTab>('builder');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<CustomSmallBodyDraft>(() =>
    createDefaultCustomBodyDraft(system, currentSimDays, initialBodyType, systemBodies.length)
  );
  const [submitAttempted, setSubmitAttempted] = useState(false);

  // Live NASA/JPL Small-Body Database (SBDB) lookup state
  const [sbdbQuery, setSbdbQuery] = useState('');
  const [sbdbLoading, setSbdbLoading] = useState(false);
  const [sbdbResult, setSbdbResult] = useState<SbdbLookupResult | null>(null);
  const [sbdbCandidates, setSbdbCandidates] = useState<SbdbCandidate[]>([]);
  const [sbdbError, setSbdbError] = useState<string | null>(null);

  // Re-calibrate default draft cleanly when active star system changes while not editing
  useEffect(() => {
    setEditingId(null);
    setSubmitAttempted(false);
    setSbdbResult(null);
    setSbdbCandidates([]);
    setSbdbError(null);
    setDraft(
      createDefaultCustomBodyDraft(system, currentSimDays, initialBodyType, systemBodies.length)
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [system.id]);

  // Update bodyType when explicitly opened via voice/quick action for comet vs asteroid
  useEffect(() => {
    if (!isOpen || editingId) return;
    setDraft((prev) => {
      if (prev.bodyType === initialBodyType) return prev;
      return createDefaultCustomBodyDraft(
        system,
        currentSimDays,
        initialBodyType,
        systemBodies.length
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialBodyType, isOpen]);

  const validation = useMemo(() => validateCustomBodyDraft(draft), [draft]);
  const derivedMetrics = useMemo(
    () => computeCustomBodyDerivedMetrics(draft, system.starMassSolar),
    [draft, system.starMassSolar]
  );

  // Broadcast live dashed 3D preview orbit while builder tab is visible
  useEffect(() => {
    if (!isOpen || activeTab !== 'builder' || !validation.valid) {
      onDraftPreviewChange(null);
      return;
    }
    onDraftPreviewChange(draft);
  }, [activeTab, draft, isOpen, onDraftPreviewChange, validation.valid]);

  // Clear preview on unmount or close
  useEffect(() => {
    return () => {
      onDraftPreviewChange(null);
    };
  }, [onDraftPreviewChange]);

  if (!isOpen) return null;

  const hyperbolic = isHyperbolicEccentricity(draft.eccentricity);

  const handleApplyPreset = (preset: CustomSmallBodyPreset, launchImmediately = false) => {
    const nextDraft: CustomSmallBodyDraft = {
      ...preset.draft,
      epochSimDays: currentSimDays,
    };
    setEditingId(null);
    setSubmitAttempted(false);
    setDraft(nextDraft);
    if (launchImmediately) {
      const created = createCustomBodyFromDraft(system.id, nextDraft);
      onAddBody(created);
      onSelectAndFocusBody(created.id);
      setActiveTab('list');
    } else {
      setActiveTab('builder');
    }
  };

  const runSbdbLookup = async (rawTerm: string) => {
    const cleaned = rawTerm.trim();
    if (!cleaned || sbdbLoading) return;

    setSbdbQuery(cleaned);
    setSbdbLoading(true);
    setSbdbError(null);
    setSbdbCandidates([]);

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setSbdbResult(null);
      setSbdbError(OFFLINE_NOTICE_MESSAGE);
      setSbdbLoading(false);
      return;
    }

    try {
      const params = new URLSearchParams({
        q: cleaned,
        simDays: String(Math.round(currentSimDays * 100) / 100),
      });
      const res = await fetch(apiUrl(`/api/sbdb?${params.toString()}`));
      const data = (await res.json().catch(() => null)) as
        | (SbdbParseOutcome & { error?: string })
        | { error?: string }
        | null;

      if (!data) {
        setSbdbError('Unexpected response from JPL Small-Body Database.');
        setSbdbResult(null);
        return;
      }

      if ('kind' in data && data.kind === 'match') {
        setSbdbResult(data.result);
        setEditingId(null);
        setSubmitAttempted(false);
        setDraft({
          ...data.result.draft,
          epochSimDays: currentSimDays,
        });
        return;
      }

      if ('kind' in data && data.kind === 'multiple') {
        setSbdbResult(null);
        setSbdbCandidates(data.candidates);
        return;
      }

      setSbdbResult(null);
      setSbdbError(
        ('message' in data && typeof data.message === 'string' && data.message) ||
          ('error' in data && typeof data.error === 'string' && data.error) ||
          `No matching small body found for "${cleaned}".`
      );
    } catch {
      setSbdbResult(null);
      setSbdbError(
        typeof navigator !== 'undefined' && navigator.onLine === false
          ? OFFLINE_NOTICE_MESSAGE
          : 'Unable to reach JPL Small-Body Database right now. Built-in presets remain available.'
      );
    } finally {
      setSbdbLoading(false);
    }
  };

  const handleLaunchSbdbResult = () => {
    if (!sbdbResult) return;
    const created = createCustomBodyFromDraft(system.id, {
      ...sbdbResult.draft,
      epochSimDays: currentSimDays,
    });
    onAddBody(created);
    onSelectAndFocusBody(created.id);
    setActiveTab('list');
  };

  const handleSwitchRegime = (nextRegime: 'elliptical' | 'hyperbolic') => {
    setDraft((prev) => {
      if (nextRegime === 'hyperbolic') {
        return {
          ...prev,
          eccentricity: prev.eccentricity > 1.02 ? prev.eccentricity : 1.25,
          meanAnomalyEpochDeg:
            prev.meanAnomalyEpochDeg > 90 || prev.meanAnomalyEpochDeg < -90
              ? -24
              : prev.meanAnomalyEpochDeg,
          epochSimDays: currentSimDays,
        };
      }
      return {
        ...prev,
        eccentricity: prev.eccentricity <= 0.99 ? prev.eccentricity : 0.65,
        meanAnomalyEpochDeg:
          prev.meanAnomalyEpochDeg < 0
            ? ((prev.meanAnomalyEpochDeg % 360) + 360) % 360
            : prev.meanAnomalyEpochDeg,
        epochSimDays: currentSimDays,
      };
    });
  };

  const handleStartEdit = (body: CustomSmallBody) => {
    setEditingId(body.id);
    setSubmitAttempted(false);
    setDraft({
      name: body.name,
      bodyType: body.bodyType,
      semiMajorAxisAU: body.semiMajorAxisAU,
      eccentricity: body.eccentricity,
      inclinationDeg: body.inclinationDeg,
      longitudeAscendingNodeDeg: body.longitudeAscendingNodeDeg,
      argPeriapsisDeg: body.argPeriapsisDeg,
      meanAnomalyEpochDeg: body.meanAnomalyEpochDeg,
      epochSimDays: body.epochSimDays,
      colorHex: body.colorHex,
      diameterKm: body.diameterKm,
      notes: body.notes,
    });
    setActiveTab('builder');
  };

  const handleResetBuilder = () => {
    setEditingId(null);
    setSubmitAttempted(false);
    setDraft(
      createDefaultCustomBodyDraft(system, currentSimDays, draft.bodyType, systemBodies.length)
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitAttempted(true);
    if (!validation.valid) return;

    const body = createCustomBodyFromDraft(system.id, draft, editingId ?? undefined);
    if (editingId) {
      onUpdateBody(body);
      setEditingId(null);
    } else {
      onAddBody(body);
    }
    onSelectAndFocusBody(body.id);
    setSubmitAttempted(false);
    setDraft(
      createDefaultCustomBodyDraft(
        system,
        currentSimDays,
        draft.bodyType,
        systemBodies.length + (editingId ? 0 : 1)
      )
    );
    setActiveTab('list');
  };

  const inclinationClass =
    draft.inclinationDeg > 95
      ? 'Retrograde'
      : draft.inclinationDeg >= 85
        ? 'Polar'
        : 'Prograde';

  return (
    <aside
      {...sheet.rootProps}
      style={sheet.style}
      role="dialog"
      aria-label="Custom Keplerian Asteroid and Comet Simulator"
      className="pointer-events-auto fixed top-[var(--hud-top,128px)] left-[max(0.75rem,env(safe-area-inset-left,0px))] sm:left-[max(1rem,env(safe-area-inset-left,0px))] z-40 w-[min(394px,calc(100vw-1.5rem-env(safe-area-inset-left,0px)-env(safe-area-inset-right,0px)))] max-h-[calc(100dvh-var(--hud-top,128px)-var(--hud-bottom,68px)-env(safe-area-inset-bottom,0px))] flex flex-col rounded-xl border border-slate-700/90 bg-[#0a0f1c]/98 text-slate-100 shadow-2xl overflow-hidden hud-shimmer-panel"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-800/90 bg-[#070b14] shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Orbit className="w-4 h-4 text-cyan-400 shrink-0" aria-hidden="true" />
            <h2 className="font-display text-sm font-semibold text-white truncate">
              Custom Keplerian Orbits
            </h2>
          </div>
          <div className="text-[11px] text-slate-400 truncate mt-0.5 font-mono-tabular">
            <span>{system.shortLabel}</span>
            <span aria-hidden="true"> · </span>
            <span>{system.starMassSolar.toFixed(2)} M☉</span>
            <span aria-hidden="true"> · </span>
            <span>
              {systemBodies.length} {systemBodies.length === 1 ? 'body' : 'bodies'}
            </span>
          </div>
        </div>
        {sheet.foldButton}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Custom Keplerian Orbits panel"
          className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Mode Tabs */}
      <div className="px-3.5 pt-2.5 pb-2 border-b border-slate-800/80 bg-[#080d18] shrink-0">
        <div
          role="tablist"
          aria-label="Custom orbit workspace views"
          className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#050811] border border-slate-800/90"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'builder'}
            onClick={() => setActiveTab('builder')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'builder'
                ? 'bg-cyan-500/20 text-cyan-100 border border-cyan-400/50'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            {editingId ? 'Edit Elements' : 'Keplerian Input'}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'list'}
            onClick={() => setActiveTab('list')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'list'
                ? 'bg-cyan-500/20 text-cyan-100 border border-cyan-400/50'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            Active Bodies ({systemBodies.length})
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 min-h-0 overflow-y-auto orrery-scroll px-4 py-3.5 space-y-4">
        {activeTab === 'builder' ? (
          <div className="space-y-4">
            {/* Live NASA/JPL Small-Body Database (SBDB) Lookup */}
            <div className="rounded-lg border border-slate-800/90 bg-[#070b14] p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="flex items-center gap-1.5 font-medium text-slate-200">
                  <Database className="w-3.5 h-3.5 text-cyan-400 shrink-0" aria-hidden="true" />
                  <span>JPL Small-Body Database</span>
                </span>
                <span className="font-mono-tabular text-caption-2 text-slate-400">
                  Live osculating elements
                </span>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runSbdbLookup(sbdbQuery);
                }}
                className="flex items-center gap-1.5"
              >
                <div className="relative flex-1 min-w-0">
                  <Search
                    className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={sbdbQuery}
                    onChange={(e) => setSbdbQuery(e.target.value)}
                    placeholder="Apophis, 1P/Halley, 3I/ATLAS..."
                    aria-label="Search NASA JPL Small-Body Database"
                    maxLength={64}
                    className="w-full pl-8 pr-2.5 py-1.5 rounded-md border border-slate-700/90 bg-[#050811] text-xs text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-cyan-400"
                  />
                </div>
                <button
                  type="submit"
                  disabled={sbdbLoading || !sbdbQuery.trim()}
                  className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md border border-cyan-500/50 bg-cyan-500/15 hover:bg-cyan-500/25 disabled:opacity-45 disabled:cursor-not-allowed text-xs font-medium text-cyan-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  {sbdbLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
                  ) : (
                    <span>Fetch JPL</span>
                  )}
                </button>
              </form>

              <div className="flex flex-wrap items-center gap-1.5">
                {JPL_QUICK_EXAMPLES.map((example) => (
                  <button
                    key={example}
                    type="button"
                    disabled={sbdbLoading}
                    onClick={() => void runSbdbLookup(example)}
                    className="px-2 py-0.5 rounded border border-slate-800 bg-[#0a1020] hover:border-cyan-400/50 hover:text-cyan-100 disabled:opacity-50 text-caption-2 font-mono-tabular text-slate-300 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {example}
                  </button>
                ))}
              </div>

              {sbdbError && (
                <div
                  role="alert"
                  className="rounded-md border border-rose-500/40 bg-rose-950/30 px-2.5 py-1.5 text-[11px] text-rose-200 leading-snug"
                >
                  {sbdbError}
                </div>
              )}

              {sbdbCandidates.length > 0 && (
                <div className="space-y-1.5 pt-1 border-t border-slate-800/80">
                  <div className="text-caption-2 text-slate-400">
                    Multiple JPL matches — select designation:
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {sbdbCandidates.slice(0, 8).map((c) => (
                      <button
                        key={c.pdes}
                        type="button"
                        onClick={() => void runSbdbLookup(c.pdes)}
                        className="px-2 py-1 rounded border border-slate-700/80 bg-[#0a1020] hover:border-cyan-400/60 hover:text-cyan-100 text-caption-2 font-mono-tabular text-slate-200 transition-colors cursor-pointer"
                      >
                        {c.name !== c.pdes ? `${c.name} (${c.pdes})` : c.pdes}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {sbdbResult && (
                <div className="pt-2 border-t border-slate-800/80 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white truncate">
                        {sbdbResult.fullName}
                      </div>
                      <div className="text-caption-2 text-slate-400 font-mono-tabular truncate">
                        <span>{sbdbResult.orbitClassName}</span>
                        {sbdbResult.pha ? (
                          <span className="text-rose-300"> · PHA</span>
                        ) : sbdbResult.neo ? (
                          <span className="text-amber-300"> · NEO</span>
                        ) : null}
                        {sbdbResult.isInterstellar && (
                          <span className="text-fuchsia-300"> · Interstellar</span>
                        )}
                        {sbdbResult.cached && <span className="text-slate-400"> · Cached</span>}
                      </div>
                    </div>
                    <a
                      href={sbdbResult.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Open official NASA/JPL SBDB record"
                      className="inline-flex items-center gap-1 text-caption-2 text-cyan-300 hover:text-cyan-200 shrink-0"
                    >
                      <span>JPL</span>
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-caption-2 font-mono-tabular text-slate-300">
                    <span>q={sbdbResult.elements.perihelionAU.toFixed(3)} AU</span>
                    <span aria-hidden="true" className="text-slate-400">·</span>
                    <span>e={sbdbResult.elements.eccentricity.toFixed(4)}</span>
                    <span aria-hidden="true" className="text-slate-400">·</span>
                    <span>i={sbdbResult.elements.inclinationDeg.toFixed(2)}°</span>
                    {sbdbResult.diameterKm !== null && (
                      <>
                        <span aria-hidden="true" className="text-slate-400">·</span>
                        <span>Ø {sbdbResult.diameterKm.toFixed(2)} km</span>
                      </>
                    )}
                    {sbdbResult.hMag !== null && (
                      <>
                        <span aria-hidden="true" className="text-slate-400">·</span>
                        <span>H={sbdbResult.hMag.toFixed(1)}</span>
                      </>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <span className="text-caption-2 text-slate-400">
                      Elements populated below
                    </span>
                    <button
                      type="button"
                      onClick={handleLaunchSbdbResult}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-[11px] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Rocket className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span>Simulate Now</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Curated System Presets */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>Quick-Load Presets ({system.shortLabel})</span>
                <span className="text-slate-400">Live 3D preview</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {presets.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleApplyPreset(preset, false)}
                    title={`${preset.subtitle} — Click to load elements`}
                    className="px-2.5 py-1 rounded-md border border-slate-800 bg-[#070b14] hover:border-cyan-400/55 hover:text-cyan-100 text-[11px] font-medium text-slate-300 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Identity: Body Type + Name + Swatch */}
            <div className="space-y-2.5 pt-2 border-t border-slate-800/80">
              <div className="grid grid-cols-[1fr_auto] gap-2 items-end">
                <label className="block space-y-1">
                  <span className="text-[11px] text-slate-400">Designation / Name</span>
                  <input
                    type="text"
                    value={draft.name}
                    onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
                    placeholder="e.g. 1P/Halley or C/2026 X1"
                    maxLength={40}
                    className="w-full rounded-md border border-slate-700/90 bg-[#050811] px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-cyan-400"
                  />
                </label>

                <div className="space-y-1">
                  <span className="block text-[11px] text-slate-400">Body Type</span>
                  <div className="flex items-center rounded-md bg-[#050811] border border-slate-800 p-0.5">
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          bodyType: 'asteroid',
                          colorHex:
                            prev.colorHex === '#38bdf8' || prev.colorHex === '#67e8f9'
                              ? '#fb923c'
                              : prev.colorHex,
                        }))
                      }
                      aria-pressed={draft.bodyType === 'asteroid'}
                      className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        draft.bodyType === 'asteroid'
                          ? 'bg-amber-500/20 text-amber-100 border border-amber-400/50'
                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                      }`}
                    >
                      Asteroid
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          bodyType: 'comet',
                          colorHex: prev.colorHex === '#fb923c' ? '#38bdf8' : prev.colorHex,
                        }))
                      }
                      aria-pressed={draft.bodyType === 'comet'}
                      className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        draft.bodyType === 'comet'
                          ? 'bg-cyan-500/20 text-cyan-100 border border-cyan-400/50'
                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                      }`}
                    >
                      Comet
                    </button>
                  </div>
                </div>
              </div>

              {/* Orbit Color Swatches + Physical Diameter */}
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] text-slate-400 mr-0.5">Path</span>
                  {CUSTOM_BODY_COLOR_SWATCHES.map((swatch) => {
                    const selected =
                      draft.colorHex.toLowerCase() === swatch.hex.toLowerCase();
                    return (
                      <button
                        key={swatch.hex}
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({ ...prev, colorHex: swatch.hex }))
                        }
                        title={swatch.label}
                        aria-label={`Orbit color ${swatch.label}`}
                        aria-pressed={selected}
                        className={`w-4 h-4 rounded-full transition-transform cursor-pointer ${
                          selected
                            ? 'ring-2 ring-white ring-offset-1 ring-offset-[#0a0f1c] scale-110'
                            : 'opacity-75 hover:opacity-100'
                        }`}
                        style={{ backgroundColor: swatch.hex }}
                      />
                    );
                  })}
                </div>

                <label className="flex items-center gap-1.5 text-[11px] text-slate-400 shrink-0">
                  <span>Dia</span>
                  <input
                    type="number"
                    min={0.05}
                    max={2500}
                    step="any"
                    value={draft.diameterKm}
                    onChange={(e) => {
                      const v = parseFloat(e.target.value);
                      setDraft((prev) => ({
                        ...prev,
                        diameterKm: Number.isFinite(v) ? v : prev.diameterKm,
                      }));
                    }}
                    className="w-16 rounded border border-slate-700/90 bg-[#050811] px-1.5 py-0.5 text-right font-mono-tabular text-[11px] text-slate-100 focus:outline-none focus:border-cyan-400"
                  />
                  <span className="font-mono-tabular text-caption-2 text-slate-400">km</span>
                </label>
              </div>
            </div>

            {/* Classical 6 Keplerian Elements */}
            <div className="space-y-3 pt-2 border-t border-slate-800/80">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-200">
                  Classical Keplerian Elements
                </span>
                <div className="flex items-center rounded-md bg-[#050811] border border-slate-800 p-0.5">
                  <button
                    type="button"
                    onClick={() => handleSwitchRegime('elliptical')}
                    aria-pressed={!hyperbolic}
                    className={`px-2 py-0.5 rounded text-caption-2 font-medium transition-colors cursor-pointer ${
                      !hyperbolic
                        ? 'bg-slate-800 text-cyan-200'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Elliptical
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchRegime('hyperbolic')}
                    aria-pressed={hyperbolic}
                    className={`px-2 py-0.5 rounded text-caption-2 font-medium transition-colors cursor-pointer ${
                      hyperbolic
                        ? 'bg-violet-500/25 text-violet-200'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Hyperbolic
                  </button>
                </div>
              </div>

              {/* 1. Semi-major axis (a) */}
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <label htmlFor="kepler-a" className="text-slate-300">
                    <span className="font-mono-tabular text-cyan-300 mr-1">
                      {hyperbolic ? '|a|' : 'a'}
                    </span>
                    Semi-Major Axis
                  </label>
                  <div className="flex items-center gap-1">
                    <input
                      id="kepler-a"
                      type="number"
                      min={0.001}
                      max={500}
                      step="any"
                      value={draft.semiMajorAxisAU}
                      onChange={(e) => {
                        const v = parseFloat(e.target.value);
                        setDraft((prev) => ({
                          ...prev,
                          semiMajorAxisAU: Number.isFinite(v) ? v : 0,
                        }));
                      }}
                      className="w-20 rounded border border-slate-700/90 bg-[#050811] px-2 py-0.5 text-right font-mono-tabular text-xs text-slate-100 focus:outline-none focus:border-cyan-400"
                    />
                    <span className="font-mono-tabular text-caption-2 text-slate-400 w-6">AU</span>
                  </div>
                </div>
                <input
                  type="range"
                  aria-label="Semi-major axis slider"
                  min={aBounds.minAU}
                  max={aBounds.maxAU}
                  step={aBounds.stepAU}
                  value={Math.min(aBounds.maxAU, Math.max(aBounds.minAU, draft.semiMajorAxisAU))}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      semiMajorAxisAU: parseFloat(e.target.value),
                    }))
                  }
                  className="w-full accent-cyan-400 h-1.5 bg-slate-800 rounded-lg cursor-pointer"
                />
              </div>

              {/* 2. Eccentricity (e) */}
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <label htmlFor="kepler-e" className="text-slate-300">
                    <span className="font-mono-tabular text-cyan-300 mr-1">e</span>
                    Eccentricity
                    <span className="text-slate-400 ml-1.5">
                      · {hyperbolic ? 'Unbound flyby' : 'Bound ellipse'}
                    </span>
                  </label>
                  <div className="flex items-center gap-1">
                    <input
                      id="kepler-e"
                      type="number"
                      min={hyperbolic ? 1.02 : 0}
                      max={hyperbolic ? 7.5 : 0.99}
                      step={0.005}
                      value={draft.eccentricity}
                      onChange={(e) => {
                        const v = parseFloat(e.target.value);
                        setDraft((prev) => ({
                          ...prev,
                          eccentricity: Number.isFinite(v) ? v : 0,
                        }));
                      }}
                      className="w-20 rounded border border-slate-700/90 bg-[#050811] px-2 py-0.5 text-right font-mono-tabular text-xs text-slate-100 focus:outline-none focus:border-cyan-400"
                    />
                    <span className="font-mono-tabular text-caption-2 text-slate-400 w-6" />
                  </div>
                </div>
                <input
                  type="range"
                  aria-label="Eccentricity slider"
                  min={hyperbolic ? 1.05 : 0}
                  max={hyperbolic ? 7.0 : 0.985}
                  step={0.005}
                  value={
                    hyperbolic
                      ? Math.min(7.0, Math.max(1.05, draft.eccentricity))
                      : Math.min(0.985, Math.max(0, draft.eccentricity))
                  }
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      eccentricity: parseFloat(e.target.value),
                    }))
                  }
                  className="w-full accent-cyan-400 h-1.5 bg-slate-800 rounded-lg cursor-pointer"
                />
              </div>

              {/* 3. Inclination (i) */}
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <label htmlFor="kepler-i" className="text-slate-300">
                    <span className="font-mono-tabular text-cyan-300 mr-1">i</span>
                    Inclination
                    <span className="text-slate-400 ml-1.5">· {inclinationClass}</span>
                  </label>
                  <div className="flex items-center gap-1">
                    <input
                      id="kepler-i"
                      type="number"
                      min={0}
                      max={180}
                      step={0.1}
                      value={draft.inclinationDeg}
                      onChange={(e) => {
                        const v = parseFloat(e.target.value);
                        setDraft((prev) => ({
                          ...prev,
                          inclinationDeg: Number.isFinite(v) ? v : 0,
                        }));
                      }}
                      className="w-20 rounded border border-slate-700/90 bg-[#050811] px-2 py-0.5 text-right font-mono-tabular text-xs text-slate-100 focus:outline-none focus:border-cyan-400"
                    />
                    <span className="font-mono-tabular text-caption-2 text-slate-400 w-6">deg</span>
                  </div>
                </div>
                <input
                  type="range"
                  aria-label="Inclination slider"
                  min={0}
                  max={180}
                  step={0.5}
                  value={Math.min(180, Math.max(0, draft.inclinationDeg))}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      inclinationDeg: parseFloat(e.target.value),
                    }))
                  }
                  className="w-full accent-cyan-400 h-1.5 bg-slate-800 rounded-lg cursor-pointer"
                />
              </div>

              {/* 4. Longitude of Ascending Node (Ω) & 5. Argument of Periapsis (ω) */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <label htmlFor="kepler-omega-big" className="text-slate-300">
                      <span className="font-mono-tabular text-cyan-300 mr-1">Ω</span>
                      Asc. Node
                    </label>
                    <input
                      id="kepler-omega-big"
                      type="number"
                      min={0}
                      max={360}
                      step={0.5}
                      value={draft.longitudeAscendingNodeDeg}
                      onChange={(e) => {
                        const v = parseFloat(e.target.value);
                        setDraft((prev) => ({
                          ...prev,
                          longitudeAscendingNodeDeg: Number.isFinite(v) ? v : 0,
                        }));
                      }}
                      className="w-16 rounded border border-slate-700/90 bg-[#050811] px-1.5 py-0.5 text-right font-mono-tabular text-xs text-slate-100 focus:outline-none focus:border-cyan-400"
                    />
                  </div>
                  <input
                    type="range"
                    aria-label="Longitude of ascending node slider"
                    min={0}
                    max={360}
                    step={1}
                    value={((draft.longitudeAscendingNodeDeg % 360) + 360) % 360}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        longitudeAscendingNodeDeg: parseFloat(e.target.value),
                      }))
                    }
                    className="w-full accent-cyan-400 h-1.5 bg-slate-800 rounded-lg cursor-pointer"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <label htmlFor="kepler-omega" className="text-slate-300">
                      <span className="font-mono-tabular text-cyan-300 mr-1">ω</span>
                      Arg. Periapsis
                    </label>
                    <input
                      id="kepler-omega"
                      type="number"
                      min={0}
                      max={360}
                      step={0.5}
                      value={draft.argPeriapsisDeg}
                      onChange={(e) => {
                        const v = parseFloat(e.target.value);
                        setDraft((prev) => ({
                          ...prev,
                          argPeriapsisDeg: Number.isFinite(v) ? v : 0,
                        }));
                      }}
                      className="w-16 rounded border border-slate-700/90 bg-[#050811] px-1.5 py-0.5 text-right font-mono-tabular text-xs text-slate-100 focus:outline-none focus:border-cyan-400"
                    />
                  </div>
                  <input
                    type="range"
                    aria-label="Argument of periapsis slider"
                    min={0}
                    max={360}
                    step={1}
                    value={((draft.argPeriapsisDeg % 360) + 360) % 360}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        argPeriapsisDeg: parseFloat(e.target.value),
                      }))
                    }
                    className="w-full accent-cyan-400 h-1.5 bg-slate-800 rounded-lg cursor-pointer"
                  />
                </div>
              </div>

              {/* 6. Mean Anomaly at Epoch (M₀) */}
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <label htmlFor="kepler-m0" className="text-slate-300">
                    <span className="font-mono-tabular text-cyan-300 mr-1">M₀</span>
                    Mean Anomaly
                  </label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          meanAnomalyEpochDeg: 0,
                          epochSimDays: currentSimDays,
                        }))
                      }
                      className="text-caption-2 text-cyan-300 hover:text-cyan-200 underline underline-offset-2 cursor-pointer"
                    >
                      Set Periapsis
                    </button>
                    <input
                      id="kepler-m0"
                      type="number"
                      min={hyperbolic ? -180 : 0}
                      max={360}
                      step={1}
                      value={draft.meanAnomalyEpochDeg}
                      onChange={(e) => {
                        const v = parseFloat(e.target.value);
                        setDraft((prev) => ({
                          ...prev,
                          meanAnomalyEpochDeg: Number.isFinite(v) ? v : 0,
                          epochSimDays: currentSimDays,
                        }));
                      }}
                      className="w-16 rounded border border-slate-700/90 bg-[#050811] px-1.5 py-0.5 text-right font-mono-tabular text-xs text-slate-100 focus:outline-none focus:border-cyan-400"
                    />
                    <span className="font-mono-tabular text-caption-2 text-slate-400 w-6">deg</span>
                  </div>
                </div>
                <input
                  type="range"
                  aria-label="Mean anomaly at epoch slider"
                  min={hyperbolic ? -120 : 0}
                  max={hyperbolic ? 120 : 360}
                  step={1}
                  value={
                    hyperbolic
                      ? Math.min(120, Math.max(-120, draft.meanAnomalyEpochDeg))
                      : ((draft.meanAnomalyEpochDeg % 360) + 360) % 360
                  }
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      meanAnomalyEpochDeg: parseFloat(e.target.value),
                      epochSimDays: currentSimDays,
                    }))
                  }
                  className="w-full accent-cyan-400 h-1.5 bg-slate-800 rounded-lg cursor-pointer"
                />
              </div>
            </div>

            {/* Derived Keplerian Telemetry Preview */}
            <div className="pt-2.5 border-t border-slate-800/80 space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-400">Computed Orbit Telemetry</span>
                <span className="text-cyan-300 font-medium">{derivedMetrics.orbitClassLabel}</span>
              </div>
              <div className="grid grid-cols-3 gap-2 font-mono-tabular text-xs">
                <div>
                  <div className="text-caption-2 text-slate-400">Period (P)</div>
                  <div className="text-slate-100 font-medium">
                    {formatCustomOrbitalPeriod(derivedMetrics.orbitalPeriodDays)}
                  </div>
                </div>
                <div>
                  <div className="text-caption-2 text-slate-400">Periapsis (q)</div>
                  <div className="text-slate-100 font-medium">
                    {formatCustomDistanceAU(derivedMetrics.periapsisAU)}
                  </div>
                </div>
                <div>
                  <div className="text-caption-2 text-slate-400">Apoapsis (Q)</div>
                  <div className="text-slate-100 font-medium">
                    {formatCustomDistanceAU(derivedMetrics.apoapsisAU)}
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between text-[11px] font-mono-tabular text-slate-400">
                <span>Periapsis speed: {derivedMetrics.periapsisSpeedKmS.toFixed(1)} km/s</span>
                {derivedMetrics.apoapsisSpeedKmS !== null && (
                  <span>Apoapsis: {derivedMetrics.apoapsisSpeedKmS.toFixed(1)} km/s</span>
                )}
              </div>
            </div>

            {/* Validation Errors */}
            {submitAttempted && !validation.valid && (
              <div
                role="alert"
                className="rounded-lg border border-rose-500/50 bg-rose-950/40 px-3 py-2 text-[11px] text-rose-200 space-y-0.5"
              >
                {validation.errors.map((err) => (
                  <div key={err}>{err}</div>
                ))}
              </div>
            )}

            {/* Submit / Reset Actions */}
            <div className="flex items-center gap-2 pt-1">
              <button
                type="submit"
                className="flex-1 flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>{editingId ? 'Save Orbit Changes' : 'Simulate Orbit'}</span>
              </button>
              <button
                type="button"
                onClick={handleResetBuilder}
                title={editingId ? 'Cancel editing' : 'Reset elements'}
                className="px-3 py-2 rounded-lg border border-slate-700/90 bg-[#070b14] hover:border-slate-600 text-slate-300 hover:text-white text-xs font-medium transition-colors cursor-pointer flex items-center gap-1 whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span>{editingId ? 'Cancel' : 'Reset'}</span>
              </button>
            </div>
          </form>
          </div>
        ) : (
          /* Active Simulated Bodies List */
          <div className="space-y-3">
            {systemBodies.length === 0 ? (
              <div className="py-5 text-center space-y-3">
                <Sparkles className="w-6 h-6 text-cyan-400/70 mx-auto" aria-hidden="true" />
                <div className="space-y-1">
                  <p className="text-xs font-medium text-slate-200">
                    No custom bodies in {system.shortLabel}
                  </p>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    Enter custom Keplerian elements or launch a calibrated preset below.
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-1.5 pt-1">
                  {presets.slice(0, 3).map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleApplyPreset(preset, true)}
                      className="px-2.5 py-1.5 rounded-md border border-cyan-500/40 bg-cyan-500/12 hover:bg-cyan-500/22 text-[11px] font-medium text-cyan-100 transition-colors cursor-pointer"
                    >
                      + {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>Simulated in {system.shortLabel}</span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(null);
                        setActiveTab('builder');
                      }}
                      className="text-cyan-300 hover:text-cyan-200 font-medium cursor-pointer"
                    >
                      + Add New
                    </button>
                    {systemBodies.length > 1 && (
                      <button
                        type="button"
                        onClick={onClearSystemBodies}
                        className="text-rose-300/90 hover:text-rose-200 cursor-pointer"
                      >
                        Clear All
                      </button>
                    )}
                  </div>
                </div>

                <div className="divide-y divide-slate-800/80 border-t border-b border-slate-800/80">
                  {systemBodies.map((body) => {
                    const live = computeCustomBodyState(body, system, currentSimDays);
                    const metrics = computeCustomBodyDerivedMetrics(
                      body,
                      system.starMassSolar
                    );
                    const isSelected = selectedBodyId === body.id;
                    const nasaShape =
                      body.bodyType === 'asteroid'
                        ? matchNasaAsteroidShape(body.name)
                        : null;

                    return (
                      <div
                        key={body.id}
                        className={`py-3 space-y-2 transition-colors ${
                          isSelected ? 'bg-cyan-500/8 -mx-4 px-4' : ''
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => onSelectAndFocusBody(body.id)}
                            className="text-left min-w-0 flex-1 group cursor-pointer"
                          >
                            <div className="flex items-center gap-2">
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: body.colorHex }}
                              />
                              <span className="text-xs font-semibold text-white group-hover:text-cyan-200 truncate">
                                {body.name}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                              <span>{body.bodyType === 'comet' ? 'Comet' : 'Asteroid'}</span>
                              <span aria-hidden="true"> · </span>
                              <span>{metrics.orbitClassLabel}</span>
                              {!body.visible && (
                                <>
                                  <span aria-hidden="true"> · </span>
                                  <span className="text-slate-400">Hidden</span>
                                </>
                              )}
                            </div>
                            {body.bodyType === 'asteroid' && (
                              <div className="text-caption-2 font-mono-tabular text-teal-200/90 mt-0.5 truncate">
                                <span>{formatAsteroidShapeLine(nasaShape)}</span>
                                {nasaShape ? (
                                  <span className="text-slate-400">
                                    {' '}
                                    · {nasaShape.realSizeLabel}
                                  </span>
                                ) : (
                                  <span className="text-slate-400">
                                    {' '}
                                    · Ø{' '}
                                    {body.diameterKm >= 1
                                      ? `${body.diameterKm.toFixed(1)} km`
                                      : `${Math.round(body.diameterKm * 1000)} m`}
                                  </span>
                                )}
                              </div>
                            )}
                            <div className="text-caption-2 text-slate-400/90 mt-0.5">
                              Enlarged in scene for visibility · shrinks near planets
                            </div>
                          </button>

                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => onSelectAndFocusBody(body.id)}
                              title="Focus camera on body"
                              aria-label={`Focus ${body.name}`}
                              className="p-1.5 rounded text-slate-400 hover:text-cyan-300 hover:bg-slate-800/80 transition-colors cursor-pointer"
                            >
                              <Crosshair className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleStartEdit(body)}
                              title="Edit Keplerian elements"
                              aria-label={`Edit ${body.name}`}
                              className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onToggleVisibility(body.id)}
                              title={body.visible ? 'Hide orbit' : 'Show orbit'}
                              aria-label={
                                body.visible ? `Hide ${body.name}` : `Show ${body.name}`
                              }
                              className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors cursor-pointer"
                            >
                              {body.visible ? (
                                <Eye className="w-3.5 h-3.5" />
                              ) : (
                                <EyeOff className="w-3.5 h-3.5 text-slate-500" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteBody(body.id)}
                              title="Remove body"
                              aria-label={`Remove ${body.name}`}
                              className="p-1.5 rounded text-slate-400 hover:text-rose-300 hover:bg-slate-800/80 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Live Telemetry & Keplerian Summary */}
                        <div className="grid grid-cols-3 gap-2 font-mono-tabular text-[11px]">
                          <div>
                            <span className="text-slate-400">r </span>
                            <span className="text-slate-200">
                              {formatCustomDistanceAU(live.distanceAU)}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-400">v </span>
                            <span className="text-slate-200">
                              {live.velocityKmS.toFixed(1)} km/s
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-400">ν </span>
                            <span className="text-slate-200">
                              {live.trueAnomalyDeg.toFixed(1)}°
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center justify-between text-caption-2 font-mono-tabular text-slate-400">
                          <span>
                            a={body.semiMajorAxisAU.toPrecision(3)} AU · e=
                            {body.eccentricity.toFixed(3)} · i={body.inclinationDeg.toFixed(1)}°
                          </span>
                          {body.bodyType === 'comet' && (
                            <span className="text-cyan-300">
                              Tail {Math.round(live.cometActivity * 100)}%
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}
      </div>
      {sheet.foldedBar}
    </aside>
  );
};
