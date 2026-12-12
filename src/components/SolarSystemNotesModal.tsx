import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Compass,
  Download,
  ExternalLink,
  FlaskConical,
  Globe,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { ChemicalCompositionModal } from './ChemicalCompositionModal';
import {
  AstronomyBriefingRequest,
  AstronomyBriefingResponse,
  AstronomyBriefingTopic,
  buildBriefingCacheKey,
  fetchAstronomyBriefing,
  parseBriefingBlocks,
  parseInlineBoldSegments,
} from '../data/astronomyBriefing';
import {
  buildAllSystemsSummaryStats,
  getBodyFieldNote,
  getMoonDetail,
  loadUserPlanetNotes,
  saveUserPlanetNote,
} from '../data/planetaryNotes';
import { IMAGE_AND_DATA_CREDITS } from '../data/imageAndDataCredits';
import { detectSystemResonances, shortResonanceBodyName } from '../data/resonances';
import { CelestialBodyData, STAR_SYSTEMS, StarSystemData } from '../data/systems';

interface SolarSystemNotesModalProps {
  isOpen: boolean;
  activeSystem: StarSystemData;
  focusedBodyId?: string | null;
  briefingEnabled?: boolean;
  onBriefingDisabled?: () => void;
  onClose: () => void;
  onFocusBody: (systemId: string, bodyId?: string) => void;
  onFocusMoon?: (systemId: string, bodyId: string, moonId: string) => void;
}

const TOPIC_TABS: Array<{ id: Exclude<AstronomyBriefingTopic, 'custom'>; label: string }> = [
  { id: 'discoveries', label: 'Recent Discoveries' },
  { id: 'events', label: 'Astronomical Events' },
  { id: 'missions', label: 'Active Missions' },
];

// Session-scoped cache so reopening Review Notes shows recent grounded results immediately
const clientBriefingCache = new Map<string, AstronomyBriefingResponse>();

function formatTempC(tempK: number): string {
  const c = tempK - 273.15;
  return `${c >= 0 ? '+' : ''}${Math.round(c)} °C (${tempK} K)`;
}

function formatDistanceMillionKm(au: number): string {
  return `${(au * 149.598).toFixed(1)} M km`;
}

function formatPeriodCompact(days: number): string {
  if (days <= 0) return '—';
  if (days >= 730) {
    return `${days.toLocaleString('en-US', { maximumFractionDigits: 0 })} d (${(days / 365.256).toFixed(2)} yr)`;
  }
  return `${days.toFixed(2)} d (${(days / 365.256).toFixed(2)} yr)`;
}

function formatFetchedTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function renderInlineSegments(text: string): React.ReactNode {
  const segments = parseInlineBoldSegments(text);
  return segments.map((seg, idx) =>
    seg.bold ? (
      <strong key={idx} className="font-semibold text-slate-100">
        {seg.text}
      </strong>
    ) : (
      <React.Fragment key={idx}>{seg.text}</React.Fragment>
    )
  );
}

function buildSystemMarkdownSection(
  system: StarSystemData,
  userNotes: Record<string, string>,
  liveBriefing?: AstronomyBriefingResponse | null
): string {
  const resonances = detectSystemResonances(system);
  const lines: string[] = [];
  lines.push(`# ${system.name} — Visualization & Planetary Reference Notes`);
  lines.push('');
  lines.push(
    liveBriefing
      ? `> Verified against NASA Planetary & Exoplanet Archive metrics. Covers **True Surface Color**, **False Color Albedo Mapping**, orbital dynamics, live Google Search grounded context, and personal study notes.`
      : `> Verified against NASA Planetary & Exoplanet Archive metrics. Covers **True Surface Color**, **False Color Albedo Mapping**, orbital dynamics, and personal study notes.`
  );
  lines.push('');
  if (liveBriefing && liveBriefing.summary) {
    lines.push(
      `## Live Scientific Briefing (${liveBriefing.targetLabel} · Grounded via Google Search)`
    );
    lines.push('');
    lines.push(liveBriefing.summary);
    if (liveBriefing.sources.length > 0) {
      lines.push('');
      lines.push('**Verified Sources:**');
      for (const src of liveBriefing.sources) {
        lines.push(`- [${src.title}](${src.uri}) (${src.domain})`);
      }
    }
    lines.push('');
  }
  lines.push('## 1. System Overview & Outer Boundaries');
  lines.push(
    `- **Host Star:** ${system.star.name} (${system.star.spectralOrClass}, ${system.starTempK} K, ${system.starMassSolar.toFixed(4)} M☉, ${system.starLuminositySolar.toExponential(2)} L☉)`
  );
  lines.push(
    `- **Habitable Zone:** ${system.habitableZoneAU[0].toFixed(3)} – ${system.habitableZoneAU[1].toFixed(3)} AU`
  );
  lines.push(
    `- **Outer Heliosphere:** Termination Shock ~${system.heliosphere.terminationShockAU} AU · Heliopause ~${system.heliosphere.heliopauseAU} AU`
  );
  if (system.hasAsteroidBelt) {
    lines.push(
      `- **Asteroid Belt:** Modeled between Mars and Jupiter (${system.hasAsteroidBelt.count} instanced rocky bodies)`
    );
  }
  lines.push('');
  lines.push('## 2. Planetary Fact Sheet Parameters');
  lines.push(
    '| Body | Distance (AU / 10⁶ km) | Orbital Period | Eccentricity | Inclination | Axial Tilt | Rotation Period | Radius (km) | Mass (M⊕) | Mean Temp |'
  );
  lines.push('| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |');
  for (const p of system.planets) {
    const rotStr =
      p.rotationPeriodHours < 0
        ? `${p.rotationPeriodHours.toFixed(1)} h (Retrograde)`
        : `${p.rotationPeriodHours.toFixed(1)} h`;
    lines.push(
      `| **${p.name}** | ${p.semiMajorAxisAU.toFixed(4)} AU (${formatDistanceMillionKm(p.semiMajorAxisAU)}) | ${formatPeriodCompact(p.orbitalPeriodDays)} | ${p.eccentricity.toFixed(4)} | ${p.inclinationDeg.toFixed(2)}° | ${p.axialTiltDeg.toFixed(2)}° | ${rotStr} | ${p.radiusKm.toLocaleString('en-US')} | ${p.massEarth} | ${formatTempC(p.meanTempK)} |`
    );
  }
  lines.push('');
  if (resonances.length > 0) {
    lines.push('## 3. Detected Mean-Motion Orbital Resonances');
    for (const r of resonances) {
      lines.push(
        `- **${shortResonanceBodyName(r.innerBody.name)} : ${shortResonanceBodyName(r.outerBody.name)} (${r.ratioLabel})** — Actual ratio ${r.actualRatio.toFixed(3)}× (Δ${r.deviationPct.toFixed(2)}%), ${r.isAdjacent ? 'adjacent pair' : 'harmonic pair'}.`
      );
    }
    lines.push('');
  }
  lines.push('## 4. Photo-Realistic Surface & Albedo Review Guide');
  for (const body of [system.star, ...system.planets]) {
    const note = getBodyFieldNote(body);
    lines.push(`### ${body.name} (${body.designation})`);
    lines.push(`- **True Surface Color:** ${note.trueColorFeatures}`);
    lines.push(`- **False Color Albedo Mapping:** ${note.falseAlbedoInterpretation}`);
    lines.push(`- **Atmosphere / Rings / Moons:** ${note.atmosphereAndRings} · ${note.moonCountLabel}`);
    lines.push(`- **Scientific Highlight:** ${note.scienceHighlights}`);
    if (userNotes[body.id]) {
      lines.push(`- **My Review Note:** ${userNotes[body.id]}`);
    }
    if (body.moons && body.moons.length > 0) {
      lines.push('- **Modeled Satellites:**');
      for (const m of body.moons) {
        const md = getMoonDetail(m, body.id);
        lines.push(
          `  - **${md.name}** (${md.classification}, R=${md.radiusKm} km, P=${Math.abs(m.orbitalPeriodDays).toFixed(2)} d${m.orbitalPeriodDays < 0 ? ' retrograde' : ''}): ${md.features}`
        );
        if (userNotes[m.id]) {
          lines.push(`    - *My Note:* ${userNotes[m.id]}`);
        }
      }
    }
    lines.push('');
  }
  return lines.join('\n');
}

export const SolarSystemNotesModal: React.FC<SolarSystemNotesModalProps> = ({
  isOpen,
  activeSystem,
  focusedBodyId = null,
  briefingEnabled = false,
  onBriefingDisabled,
  onClose,
  onFocusBody,
  onFocusMoon,
}) => {
  const [selectedSystemId, setSelectedSystemId] = useState<string>(activeSystem.id);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [userNotes, setUserNotes] = useState<Record<string, string>>(() => loadUserPlanetNotes());
  const [downloaded, setDownloaded] = useState<boolean>(false);

  // Google Search Grounding live scientific context state
  const [liveExpanded, setLiveExpanded] = useState<boolean>(true);
  const [groundingTarget, setGroundingTarget] = useState<{
    system: StarSystemData;
    body: CelestialBodyData | null;
  }>({ system: activeSystem, body: null });
  const [briefingTopic, setBriefingTopic] = useState<AstronomyBriefingTopic>('discoveries');
  const [customQuestionDraft, setCustomQuestionDraft] = useState<string>('');
  const [submittedCustomQuestion, setSubmittedCustomQuestion] = useState<string>('');
  const [briefingData, setBriefingData] = useState<AstronomyBriefingResponse | null>(null);
  const [briefingLoading, setBriefingLoading] = useState<boolean>(false);
  const [briefingError, setBriefingError] = useState<string | null>(null);
  const [savedSnippetId, setSavedSnippetId] = useState<string | null>(null);
  const [compositionTarget, setCompositionTarget] = useState<{
    system: StarSystemData;
    body: CelestialBodyData;
  } | null>(null);

  const scrollBodyRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (isOpen) {
      setSelectedSystemId(activeSystem.id);
      setUserNotes(loadUserPlanetNotes());
      const initialBody = focusedBodyId
        ? [activeSystem.star, ...activeSystem.planets].find((b) => b.id === focusedBodyId) ?? null
        : null;
      setGroundingTarget({ system: activeSystem, body: initialBody });
      setBriefingTopic('discoveries');
      setSubmittedCustomQuestion('');
      setCustomQuestionDraft('');
      setCompositionTarget(null);
    }
  }, [isOpen, activeSystem, focusedBodyId]);

  useEffect(() => {
    if (!isOpen || compositionTarget !== null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, compositionTarget, onClose]);

  const loadGroundedBriefing = useCallback(
    async (req: AstronomyBriefingRequest) => {
      if (!briefingEnabled) return;

      const cacheKey = buildBriefingCacheKey(req);
      if (!req.forceRefresh) {
        const cached = clientBriefingCache.get(cacheKey);
        if (cached) {
          setBriefingData(cached);
          setBriefingError(null);
          setBriefingLoading(false);
          return;
        }
      }

      if (abortRef.current) {
        abortRef.current.abort();
      }
      const controller = new AbortController();
      abortRef.current = controller;

      setBriefingLoading(true);
      setBriefingError(null);

      try {
        const result = await fetchAstronomyBriefing(req, controller.signal);
        if (controller.signal.aborted) return;
        if (result === null) {
          // Server reported AI briefing disabled (503 { disabled: true }) — fail quietly with no error toast
          setBriefingData(null);
          setBriefingError(null);
          onBriefingDisabled?.();
          return;
        }
        clientBriefingCache.set(cacheKey, result);
        setBriefingData(result);
      } catch (err) {
        if (controller.signal.aborted) return;
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to load live Google Search grounded context right now.';
        setBriefingError(message);
      } finally {
        if (!controller.signal.aborted) {
          setBriefingLoading(false);
        }
      }
    },
    [briefingEnabled, onBriefingDisabled]
  );

  // Trigger real-time Google Search grounded fetch whenever modal opens or target/topic changes
  useEffect(() => {
    if (!isOpen || !briefingEnabled) return;
    if (briefingTopic === 'custom' && !submittedCustomQuestion.trim()) return;

    const req: AstronomyBriefingRequest = {
      systemName: groundingTarget.system.name,
      bodyName: groundingTarget.body?.name,
      designation: groundingTarget.body?.designation,
      spectralOrClass: groundingTarget.body?.spectralOrClass ?? groundingTarget.system.star.spectralOrClass,
      topic: briefingTopic,
      customQuestion: briefingTopic === 'custom' ? submittedCustomQuestion.trim() : undefined,
    };

    void loadGroundedBriefing(req);

    return () => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
    };
  }, [
    isOpen,
    briefingEnabled,
    groundingTarget,
    briefingTopic,
    submittedCustomQuestion,
    loadGroundedBriefing,
  ]);

  const systemsToRender = useMemo(() => {
    if (selectedSystemId === 'all') return STAR_SYSTEMS;
    const found = STAR_SYSTEMS.find((s) => s.id === selectedSystemId) ?? STAR_SYSTEMS[0];
    return [found];
  }, [selectedSystemId]);

  const stats = useMemo(() => buildAllSystemsSummaryStats(STAR_SYSTEMS), []);

  const parsedBlocks = useMemo(
    () => (briefingData?.summary ? parseBriefingBlocks(briefingData.summary) : []),
    [briefingData]
  );

  const focusedCompositionBody = useMemo(() => {
    if (focusedBodyId) {
      const match = [activeSystem.star, ...activeSystem.planets].find(
        (b) => b.id === focusedBodyId
      );
      if (match) return { system: activeSystem, body: match };
    }
    if (groundingTarget.body) {
      return { system: groundingTarget.system, body: groundingTarget.body };
    }
    const preferredPlanet =
      activeSystem.planets.find((p) => p.id === 'earth') ??
      activeSystem.planets[0] ??
      activeSystem.star;
    return { system: activeSystem, body: preferredPlanet };
  }, [activeSystem, focusedBodyId, groundingTarget]);

  if (!isOpen) return null;

  const q = searchQuery.trim().toLowerCase();

  const handleUpdateNote = (id: string, value: string) => {
    setUserNotes(saveUserPlanetNote(id, value));
  };

  const handleSelectSystemFilter = (nextSysId: string) => {
    setSelectedSystemId(nextSysId);
    if (nextSysId !== 'all') {
      const targetSys = STAR_SYSTEMS.find((s) => s.id === nextSysId);
      if (targetSys) {
        setGroundingTarget({ system: targetSys, body: null });
        if (briefingTopic === 'custom') {
          setBriefingTopic('discoveries');
          setSubmittedCustomQuestion('');
        }
      }
    }
  };

  const handleInspectBodyLiveContext = (system: StarSystemData, body: CelestialBodyData) => {
    setGroundingTarget({ system, body });
    setLiveExpanded(true);
    if (briefingTopic === 'custom') {
      setBriefingTopic('discoveries');
      setSubmittedCustomQuestion('');
    }
    scrollBodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmitCustomQuestion = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customQuestionDraft.trim();
    if (!trimmed) return;
    setBriefingTopic('custom');
    setSubmittedCustomQuestion(trimmed);
  };

  const handleForceRefresh = () => {
    const req: AstronomyBriefingRequest = {
      systemName: groundingTarget.system.name,
      bodyName: groundingTarget.body?.name,
      designation: groundingTarget.body?.designation,
      spectralOrClass:
        groundingTarget.body?.spectralOrClass ?? groundingTarget.system.star.spectralOrClass,
      topic: briefingTopic,
      customQuestion: briefingTopic === 'custom' ? submittedCustomQuestion.trim() : undefined,
      forceRefresh: true,
    };
    void loadGroundedBriefing(req);
  };

  const handleAppendBriefingToStudyNote = () => {
    const targetBody = groundingTarget.body;
    if (!targetBody || !briefingData?.summary) return;
    const firstBlock = parsedBlocks.find((b) => b.type !== 'heading')?.text ?? briefingData.summary;
    const cleanExcerpt = firstBlock.replace(/\*\*/g, '').slice(0, 220);
    const dateStamp = new Date().toISOString().slice(0, 10);
    const existing = (userNotes[targetBody.id] ?? '').trim();
    const addition = `[${dateStamp} Live] ${cleanExcerpt}`;
    const nextValue = existing ? `${existing} | ${addition}` : addition;
    handleUpdateNote(targetBody.id, nextValue);
    setSavedSnippetId(targetBody.id);
    window.setTimeout(() => setSavedSnippetId(null), 1800);
  };

  const handleDownloadMarkdown = () => {
    const md = systemsToRender
      .map((sys) =>
        buildSystemMarkdownSection(
          sys,
          userNotes,
          briefingEnabled && sys.id === groundingTarget.system.id ? briefingData : null
        )
      )
      .join('\n---\n\n');
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download =
      selectedSystemId === 'all'
        ? 'all-planetary-systems-review-notes.md'
        : `${selectedSystemId}-review-notes.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setDownloaded(true);
    window.setTimeout(() => setDownloaded(false), 1600);
  };

  const primaryDocSystem = systemsToRender[0];
  const targetSystemBodies = [groundingTarget.system.star, ...groundingTarget.system.planets];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="review-notes-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#020409]/85 p-2.5 sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-6xl max-h-[92dvh] sm:max-h-[90vh] flex flex-col rounded-xl border border-slate-800 bg-[#0a0f1c] text-slate-100 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-3 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <BookOpen className="w-4 h-4 text-amber-300 shrink-0" />
            <div className="min-w-0">
              <h2
                id="review-notes-title"
                className="font-display text-sm sm:text-base font-semibold text-white truncate"
              >
                {selectedSystemId === 'all'
                  ? `All Planetary Systems — Reference & Review Notes (${stats.totalPlanets} Worlds · ${stats.totalMoons} Moons)`
                  : `${primaryDocSystem.name} — Planetary Visualization & Review Notes`}
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                {briefingEnabled
                  ? 'Verified archive notes, real-time Google Search grounded updates & personal field notes'
                  : 'Verified archive notes & personal field notes'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter planet or moon..."
                aria-label="Filter planets or moons in notes"
                className="w-36 sm:w-44 pl-7 pr-2.5 py-1.5 rounded-lg border border-slate-800 bg-[#060a14] text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/60"
              />
            </div>

            <select
              aria-label="Select system notes"
              value={selectedSystemId}
              onChange={(e) => handleSelectSystemFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-800 bg-[#060a14] text-xs font-medium text-slate-200 focus:outline-none focus:border-cyan-400/60"
            >
              <option value="all">All 5 Systems ({stats.totalPlanets} Worlds)</option>
              {STAR_SYSTEMS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.planets.length} planets)
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setCompositionTarget(focusedCompositionBody)}
              title={`View D3 chemical composition bar chart for ${focusedCompositionBody.body.name}`}
              className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg border border-amber-400/45 bg-amber-500/12 hover:bg-amber-500/22 text-xs font-medium text-amber-200 transition-colors cursor-pointer whitespace-nowrap"
            >
              <FlaskConical className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
              <span className="hidden md:inline">
                Composition · {focusedCompositionBody.body.name}
              </span>
              <span className="md:hidden">Composition</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadMarkdown}
              className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                downloaded
                  ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-300'
                  : 'border-cyan-500/40 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-200'
              }`}
            >
              {downloaded ? <Check className="w-3.5 h-3.5" /> : <Download className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{downloaded ? 'Saved .md' : 'Export Notes (.md)'}</span>
              <span className="sm:hidden">{downloaded ? 'Saved' : '.md'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close review notes"
              className="p-1.5 rounded-lg border border-slate-800 bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div ref={scrollBodyRef} className="flex-1 overflow-y-auto orrery-scroll p-4 sm:p-5 space-y-6">
          {/* Real-Time Google Search Grounding Panel */}
          {briefingEnabled && (
            <section
              aria-label="Real-time astronomical updates grounded by Google Search"
              className="rounded-xl border border-cyan-500/35 bg-[#060b16] overflow-hidden"
            >
            {/* Panel Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-800/90 bg-[#080f1f]">
              <div className="flex items-center gap-2 min-w-0">
                <Globe className="w-4 h-4 text-cyan-400 shrink-0" />
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-display text-xs sm:text-sm font-semibold text-white">
                      Live Scientific Context &amp; Real-Time Updates
                    </h3>
                    <span className="font-mono-tabular text-[10px] px-1.5 py-0.5 rounded border border-cyan-500/35 bg-cyan-500/10 text-cyan-300 whitespace-nowrap">
                      Google Search Grounding
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {/* Target World Selector within System */}
                <select
                  aria-label="Select celestial target for live updates"
                  value={groundingTarget.body?.id ?? '__system__'}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === '__system__') {
                      setGroundingTarget({ system: groundingTarget.system, body: null });
                    } else {
                      const found = targetSystemBodies.find((b) => b.id === val) ?? null;
                      setGroundingTarget({ system: groundingTarget.system, body: found });
                    }
                    if (briefingTopic === 'custom') {
                      setBriefingTopic('discoveries');
                      setSubmittedCustomQuestion('');
                    }
                  }}
                  className="px-2 py-1 rounded-md border border-slate-700/90 bg-[#060a14] text-[11px] font-medium text-slate-200 focus:outline-none focus:border-cyan-400/60 max-w-[175px]"
                >
                  <option value="__system__">{groundingTarget.system.name} (System)</option>
                  {targetSystemBodies.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={handleForceRefresh}
                  disabled={briefingLoading}
                  title="Refresh live Google Search briefing"
                  className="flex items-center gap-1 px-2 py-1 rounded-md border border-slate-700/90 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-[11px] font-medium text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className={`w-3 h-3 ${briefingLoading ? 'animate-spin text-cyan-400' : 'text-cyan-400'}`} />
                  <span className="hidden sm:inline">Refresh</span>
                </button>

                <button
                  type="button"
                  onClick={() => setLiveExpanded((v) => !v)}
                  aria-label={liveExpanded ? 'Collapse live scientific updates' : 'Expand live scientific updates'}
                  className="p-1 rounded-md border border-slate-800 bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white transition-colors cursor-pointer"
                >
                  {liveExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            {liveExpanded && (
              <div className="p-4 space-y-3">
                {/* Topic Switcher + Custom Live Query Form */}
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
                  <div
                    role="group"
                    aria-label="Live briefing topic"
                    className="flex items-center gap-1 overflow-x-auto orrery-scroll pb-0.5 md:pb-0 shrink-0"
                  >
                    {TOPIC_TABS.map((tab) => {
                      const active = briefingTopic === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => {
                            setBriefingTopic(tab.id);
                            setSubmittedCustomQuestion('');
                          }}
                          className={`px-2.5 py-1 rounded-md border text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                            active
                              ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-100'
                              : 'border-slate-800 bg-slate-950/70 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                          }`}
                        >
                          {tab.label}
                        </button>
                      );
                    })}
                  </div>

                  <form
                    onSubmit={handleSubmitCustomQuestion}
                    className="flex items-center gap-1.5 flex-1 md:max-w-md"
                  >
                    <input
                      type="text"
                      value={customQuestionDraft}
                      onChange={(e) => setCustomQuestionDraft(e.target.value)}
                      placeholder={`Ask live Google Search about ${groundingTarget.body?.name ?? groundingTarget.system.name}...`}
                      aria-label="Ask a live astronomy question"
                      className="flex-1 min-w-0 px-2.5 py-1 rounded-md border border-slate-800 bg-[#0a0f1c] text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/60"
                    />
                    <button
                      type="submit"
                      disabled={briefingLoading || !customQuestionDraft.trim()}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-md border border-cyan-500/45 bg-cyan-500/15 hover:bg-cyan-500/25 disabled:opacity-45 text-xs font-medium text-cyan-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>Ask</span>
                    </button>
                  </form>
                </div>

                {/* Grounded Response Content Area */}
                {briefingLoading && (
                  <div className="flex items-center gap-2.5 rounded-lg border border-slate-800/80 bg-[#0a0f1c]/80 px-3.5 py-4 text-xs text-slate-300">
                    <Loader2 className="w-4 h-4 text-cyan-400 animate-spin shrink-0" />
                    <span>
                      Searching live astronomical sources for{' '}
                      <strong className="text-white">
                        {groundingTarget.body?.name ?? groundingTarget.system.name}
                      </strong>
                      ...
                    </span>
                  </div>
                )}

                {!briefingLoading && briefingError && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-500/40 bg-rose-950/25 px-3.5 py-3 text-xs text-rose-200">
                    <div className="flex items-center gap-2 min-w-0">
                      <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                      <span>{briefingError}</span>
                    </div>
                    <button
                      type="button"
                      onClick={handleForceRefresh}
                      className="px-2.5 py-1 rounded border border-rose-400/50 bg-rose-500/15 hover:bg-rose-500/25 text-rose-100 font-medium cursor-pointer shrink-0"
                    >
                      Retry
                    </button>
                  </div>
                )}

                {!briefingLoading && !briefingError && briefingData && (
                  <div className="space-y-3 rounded-lg border border-slate-800/90 bg-[#0a0f1c]/75 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 border-b border-slate-800/75 pb-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-cyan-300">
                          {briefingData.targetLabel}
                        </span>
                        <span>·</span>
                        <span className="capitalize">
                          {briefingData.topic === 'custom'
                            ? `Query: "${submittedCustomQuestion}"`
                            : TOPIC_TABS.find((t) => t.id === briefingData.topic)?.label ??
                              briefingData.topic}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 font-mono-tabular text-[10px] text-slate-500">
                        <span>Updated {formatFetchedTime(briefingData.fetchedAt)}</span>
                        {groundingTarget.body && (
                          <button
                            type="button"
                            onClick={handleAppendBriefingToStudyNote}
                            className="flex items-center gap-1 px-2 py-0.5 rounded border border-amber-400/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-200 font-sans text-[11px] transition-colors cursor-pointer"
                          >
                            {savedSnippetId === groundingTarget.body.id ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-300" />
                                <span>Added to Note</span>
                              </>
                            ) : (
                              <>
                                <Plus className="w-3 h-3" />
                                <span>Save to {groundingTarget.body.name} Note</span>
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Rendered Structured Summary */}
                    <div className="space-y-1.5 text-xs text-slate-300 leading-relaxed">
                      {parsedBlocks.map((block, idx) => {
                        if (block.type === 'heading') {
                          return (
                            <h4
                              key={idx}
                              className="font-display text-xs font-semibold text-cyan-200 pt-1"
                            >
                              {renderInlineSegments(block.text)}
                            </h4>
                          );
                        }
                        if (block.type === 'bullet') {
                          return (
                            <div key={idx} className="flex items-start gap-2 pl-1">
                              <span
                                className="w-1.5 h-1.5 rounded-full bg-cyan-400/80 mt-1.5 shrink-0"
                                aria-hidden="true"
                              />
                              <p className="flex-1">{renderInlineSegments(block.text)}</p>
                            </div>
                          );
                        }
                        return <p key={idx}>{renderInlineSegments(block.text)}</p>;
                      })}
                    </div>

                    {/* Grounding Sources & Queries */}
                    {(briefingData.sources.length > 0 || briefingData.searchQueries.length > 0) && (
                      <div className="pt-2.5 border-t border-slate-800/80 space-y-2">
                        {briefingData.sources.length > 0 && (
                          <div className="space-y-1.5">
                            <div className="text-[10px] uppercase tracking-wider text-slate-400 font-medium">
                              Grounded Web Sources ({briefingData.sources.length})
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {briefingData.sources
                                .filter((src) => {
                                  try {
                                    const parsed = new URL(src.uri);
                                    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
                                  } catch {
                                    return false;
                                  }
                                })
                                .map((src) => (
                                  <a
                                    key={src.uri}
                                    href={src.uri}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md border border-slate-800 bg-[#060a14] hover:border-cyan-400/50 hover:text-cyan-200 text-[11px] text-slate-300 transition-colors max-w-full"
                                  >
                                    <span className="truncate max-w-[200px] sm:max-w-[260px]">
                                      {src.title}
                                    </span>
                                    <span className="font-mono-tabular text-[10px] text-slate-500 shrink-0">
                                      {src.domain}
                                    </span>
                                    <ExternalLink className="w-3 h-3 text-cyan-400 shrink-0" />
                                  </a>
                                ))}
                            </div>
                          </div>
                        )}

                        {briefingData.searchQueries.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500">
                            <span className="shrink-0">Google Search queries:</span>
                            {briefingData.searchQueries.map((query, i) => (
                              <span
                                key={`${query}-${i}`}
                                className="font-mono-tabular px-1.5 py-0.5 rounded bg-slate-900/90 border border-slate-800/80 text-slate-400"
                              >
                                {query}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
            </section>
          )}

          {systemsToRender.map((docSystem) => {
            const resonances = detectSystemResonances(docSystem);
            const systemBodies = [docSystem.star, ...docSystem.planets].filter((body) => {
              if (!q) return true;
              const note = getBodyFieldNote(body);
              const myNote = userNotes[body.id] ?? '';
              const moonMatch = (body.moons ?? []).some((m) =>
                `${m.name} ${getMoonDetail(m, body.id).features}`.toLowerCase().includes(q)
              );
              return (
                moonMatch ||
                `${body.name} ${body.designation} ${body.spectralOrClass} ${body.summary} ${note.trueColorFeatures} ${note.falseAlbedoInterpretation} ${myNote}`
                  .toLowerCase()
                  .includes(q)
              );
            });

            if (systemBodies.length === 0) return null;

            const filteredPlanets = docSystem.planets.filter((p) =>
              systemBodies.some((b) => b.id === p.id)
            );

            return (
              <div key={docSystem.id} className="space-y-5 pb-6 border-b border-slate-800/70 last:border-b-0 last:pb-0">
                {selectedSystemId === 'all' && (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: docSystem.star.swatchColor }}
                      />
                      <h3 className="font-display text-base font-semibold text-white">
                        {docSystem.name}
                      </h3>
                      <span className="text-xs text-slate-400">
                        · {docSystem.constellation} · {docSystem.planets.length} worlds
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onFocusBody(docSystem.id);
                        onClose();
                      }}
                      className="flex items-center gap-1 px-2.5 py-1 rounded border border-slate-700/80 bg-slate-900 hover:bg-slate-800 text-[11px] font-medium text-cyan-300 cursor-pointer"
                    >
                      <Compass className="w-3 h-3" />
                      <span>Open System</span>
                    </button>
                  </div>
                )}

                {/* System Architecture Summary */}
                <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="rounded-lg border border-slate-800/90 bg-[#060a14] p-3">
                    <div className="text-[11px] text-slate-400">Host Star</div>
                    <div className="text-sm font-semibold text-white mt-0.5">{docSystem.star.name}</div>
                    <div className="font-mono-tabular text-[11px] text-amber-300 mt-1">
                      {docSystem.starTempK} K · {docSystem.starMassSolar.toFixed(4)} M☉
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1">
                      {docSystem.star.radiusKm.toLocaleString('en-US')} km radius · {docSystem.star.spectralOrClass}
                    </div>
                  </div>

                  <div className="rounded-lg border border-slate-800/90 bg-[#060a14] p-3">
                    <div className="text-[11px] text-slate-400">Habitable Zone</div>
                    <div className="font-mono-tabular text-sm font-semibold text-emerald-300 mt-0.5">
                      {docSystem.habitableZoneAU[0].toFixed(3)} – {docSystem.habitableZoneAU[1].toFixed(3)} AU
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1">
                      {docSystem.planets.filter((p) => p.inHabitableZone).length} planet(s) within conservative HZ band
                    </div>
                  </div>

                  <div className="rounded-lg border border-slate-800/90 bg-[#060a14] p-3">
                    <div className="text-[11px] text-slate-400">Heliosphere Boundaries</div>
                    <div className="font-mono-tabular text-sm font-semibold text-sky-300 mt-0.5">
                      ~{docSystem.heliosphere.heliopauseAU} AU Heliopause
                    </div>
                    <div className="font-mono-tabular text-[11px] text-teal-300 mt-1">
                      ~{docSystem.heliosphere.terminationShockAU} AU Termination Shock
                    </div>
                  </div>

                  <div className="rounded-lg border border-slate-800/90 bg-[#060a14] p-3">
                    <div className="text-[11px] text-slate-400">Orbital Resonances</div>
                    <div className="font-mono-tabular text-sm font-semibold text-amber-300 mt-0.5">
                      {resonances.length > 0 ? `${resonances.length} Locked Pair${resonances.length > 1 ? 's' : ''}` : 'None ≤ 2%'}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1 truncate">
                      {resonances.length > 0
                        ? resonances
                            .slice(0, 3)
                            .map(
                              (r) =>
                                `${shortResonanceBodyName(r.innerBody.name)}:${shortResonanceBodyName(r.outerBody.name)} ${r.ratioLabel}`
                            )
                            .join(' · ')
                        : 'Single-planet or non-resonant spacing'}
                    </div>
                  </div>
                </section>

                {/* Fact Sheet Table */}
                {filteredPlanets.length > 0 && (
                  <section className="space-y-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-cyan-300">
                        {docSystem.name} Planetary Fact Sheet
                      </h3>
                      <span className="text-[11px] text-slate-400">
                        Click any planet row to focus in 3D · Negative hours = retrograde spin
                      </span>
                    </div>
                    <div className="overflow-x-auto rounded-lg border border-slate-800/90 bg-[#060a14]">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-slate-800 text-[11px] text-slate-400 bg-slate-900/50">
                            <th className="py-2 px-3 font-medium">Body</th>
                            <th className="py-2 px-2.5 font-medium">Semi-Major Axis</th>
                            <th className="py-2 px-2.5 font-medium">Orbital Period</th>
                            <th className="py-2 px-2.5 font-medium">Ecc. / Inc.</th>
                            <th className="py-2 px-2.5 font-medium">Axial Tilt</th>
                            <th className="py-2 px-2.5 font-medium">Rotation</th>
                            <th className="py-2 px-2.5 font-medium">Radius</th>
                            <th className="py-2 px-2.5 font-medium">Mass</th>
                            <th className="py-2 px-2.5 font-medium">Mean Temp</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/60 font-mono-tabular text-[11px]">
                          {filteredPlanets.map((p) => {
                            const isRetro = p.rotationPeriodHours < 0;
                            const highTilt = p.axialTiltDeg > 45;
                            return (
                              <tr key={p.id} className="hover:bg-slate-800/30 transition-colors">
                                <td className="py-2 px-3 font-sans">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onFocusBody(docSystem.id, p.id);
                                      onClose();
                                    }}
                                    className="flex items-center gap-2 text-slate-100 hover:text-cyan-300 font-medium cursor-pointer"
                                  >
                                    <span
                                      className="w-2 h-2 rounded-full shrink-0"
                                      style={{ backgroundColor: p.swatchColor }}
                                    />
                                    <span>{p.name}</span>
                                  </button>
                                </td>
                                <td className="py-2 px-2.5 text-slate-200 whitespace-nowrap">
                                  {p.semiMajorAxisAU.toFixed(4)} AU
                                  <span className="text-slate-500 block text-[10px]">
                                    {formatDistanceMillionKm(p.semiMajorAxisAU)}
                                  </span>
                                </td>
                                <td className="py-2 px-2.5 text-cyan-300 whitespace-nowrap">
                                  {p.orbitalPeriodDays.toLocaleString('en-US', { maximumFractionDigits: 2 })} d
                                  <span className="text-slate-500 block text-[10px]">
                                    {(p.orbitalPeriodDays / 365.256).toFixed(2)} yr
                                  </span>
                                </td>
                                <td className="py-2 px-2.5 text-slate-300 whitespace-nowrap">
                                  e={p.eccentricity.toFixed(4)} · {p.inclinationDeg.toFixed(2)}°
                                </td>
                                <td
                                  className={`py-2 px-2.5 whitespace-nowrap ${
                                    highTilt ? 'text-rose-300 font-semibold' : 'text-slate-300'
                                  }`}
                                >
                                  {p.axialTiltDeg.toFixed(2)}°
                                </td>
                                <td
                                  className={`py-2 px-2.5 whitespace-nowrap ${
                                    isRetro ? 'text-amber-300 font-semibold' : 'text-slate-300'
                                  }`}
                                >
                                  {p.rotationPeriodHours.toFixed(1)} h{isRetro ? ' (R)' : ''}
                                </td>
                                <td className="py-2 px-2.5 text-slate-200 whitespace-nowrap">
                                  {p.radiusKm.toLocaleString('en-US', { maximumFractionDigits: 0 })} km
                                </td>
                                <td className="py-2 px-2.5 text-slate-300 whitespace-nowrap">
                                  {p.massEarth >= 15 ? p.massEarth.toFixed(1) : p.massEarth.toFixed(3)} M⊕
                                </td>
                                <td className="py-2 px-2.5 text-slate-200 whitespace-nowrap">
                                  {formatTempC(p.meanTempK)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </section>
                )}

                {/* Visual, Geological & Personal Field Notes */}
                <section className="space-y-2.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-cyan-300">
                    {docSystem.name} Visual, Geological &amp; Study Notes
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {systemBodies.map((body) => {
                      const note = getBodyFieldNote(body);
                      const myNote = userNotes[body.id] ?? '';
                      const isLiveSelected =
                        briefingEnabled &&
                        groundingTarget.system.id === docSystem.id &&
                        groundingTarget.body?.id === body.id;
                      return (
                        <article
                          key={body.id}
                          className={`rounded-lg border bg-[#060a14] p-3.5 space-y-2 transition-colors ${
                            isLiveSelected ? 'border-cyan-400/55' : 'border-slate-800/90'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: body.swatchColor }}
                              />
                              <h4 className="font-display text-sm font-semibold text-white truncate">
                                {body.name}
                              </h4>
                              <span className="font-mono-tabular text-[11px] text-slate-400 shrink-0">
                                {body.designation}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => setCompositionTarget({ system: docSystem, body })}
                                title={`View chemical composition chart for ${body.name}`}
                                className="flex items-center gap-1 px-2 py-1 rounded border border-amber-500/35 bg-amber-500/10 hover:bg-amber-500/20 text-[11px] font-medium text-amber-200 cursor-pointer transition-colors"
                              >
                                <FlaskConical className="w-3 h-3" aria-hidden="true" />
                                <span className="hidden sm:inline">Composition</span>
                              </button>
                              {briefingEnabled && (
                                <button
                                  type="button"
                                  onClick={() => handleInspectBodyLiveContext(docSystem, body)}
                                  title={`Fetch live Google Search scientific updates for ${body.name}`}
                                  className={`flex items-center gap-1 px-2 py-1 rounded border text-[11px] font-medium cursor-pointer transition-colors ${
                                    isLiveSelected
                                      ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-100'
                                      : 'border-slate-700/80 bg-slate-900 hover:bg-slate-800 text-sky-300'
                                  }`}
                                >
                                  <Globe className="w-3 h-3" />
                                  <span>Live Updates</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  onFocusBody(docSystem.id, body.id);
                                  onClose();
                                }}
                                className="flex items-center gap-1 px-2 py-1 rounded border border-slate-700/80 bg-slate-900 hover:bg-slate-800 text-[11px] font-medium text-cyan-300 cursor-pointer"
                              >
                                <Compass className="w-3 h-3" />
                                <span>Focus</span>
                              </button>
                            </div>
                          </div>

                          <div className="text-xs text-slate-300 leading-relaxed space-y-1.5">
                            <p>
                              <span className="text-slate-100 font-medium">True Surface Color: </span>
                              {note.trueColorFeatures}
                            </p>
                            <p>
                              <span className="text-amber-300 font-medium">False Color Albedo: </span>
                              {note.falseAlbedoInterpretation}
                            </p>
                            <p className="text-[11px] text-slate-400">
                              <span className="text-slate-300 font-medium">Atmosphere / Highlights: </span>
                              {note.atmosphereAndRings} · {note.scienceHighlights}
                            </p>
                          </div>

                          {/* Clickable Modeled Satellites on this planet */}
                          {body.moons && body.moons.length > 0 && (
                            <div className="pt-2 border-t border-slate-800/70 space-y-1.5">
                              <div className="text-[10px] uppercase tracking-wider text-sky-300 font-medium">
                                Modeled Satellites ({body.moons.length})
                              </div>
                              <div className="space-y-1">
                                {body.moons.map((m) => {
                                  const md = getMoonDetail(m, body.id);
                                  return (
                                    <div
                                      key={m.id}
                                      className="rounded border border-slate-800/80 bg-[#0a0f1c]/70 px-2.5 py-1.5 text-[11px] space-y-0.5"
                                    >
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="font-medium text-slate-100 flex items-center gap-1.5">
                                          <span
                                            className="w-1.5 h-1.5 rounded-full"
                                            style={{ backgroundColor: m.color }}
                                          />
                                          {md.name}
                                          <span className="font-mono-tabular text-[10px] text-slate-400 font-normal">
                                            ({md.radiusKm} km · {Math.abs(m.orbitalPeriodDays).toFixed(2)} d)
                                          </span>
                                        </span>
                                        {onFocusMoon && (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              onFocusMoon(docSystem.id, body.id, m.id);
                                              onClose();
                                            }}
                                            className="text-[10px] text-sky-300 hover:text-sky-200 underline underline-offset-2 cursor-pointer"
                                          >
                                            Inspect {m.name}
                                          </button>
                                        )}
                                      </div>
                                      <p className="text-slate-400 leading-snug">{md.features}</p>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {/* Personal Study Note */}
                          <div className="pt-2 border-t border-slate-800/70">
                            <input
                              type="text"
                              value={myNote}
                              onChange={(e) => handleUpdateNote(body.id, e.target.value)}
                              placeholder={`Add your personal note for ${body.name}...`}
                              aria-label={`Personal note for ${body.name}`}
                              className="w-full rounded border border-slate-800 bg-[#0a0f1c] px-2.5 py-1 text-[11px] text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/60"
                            />
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </section>
              </div>
            );
          })}

          {/* Image & data credits */}
          <section
            aria-labelledby="image-data-credits-heading"
            className="pt-5 border-t border-slate-800/80 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3
                id="image-data-credits-heading"
                className="text-xs font-semibold uppercase tracking-wider text-cyan-300"
              >
                Image &amp; data credits
              </h3>
              <span className="text-[11px] text-slate-400">
                Every visual is either a credited real photo/mosaic or clearly labelled as a simulation or model.
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {IMAGE_AND_DATA_CREDITS.map((entry) => (
                <div
                  key={entry.id}
                  className="rounded-lg border border-slate-800/90 bg-[#060a14] p-3 space-y-1.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-semibold text-slate-100 leading-snug">{entry.title}</div>
                    <span
                      className={`shrink-0 px-1.5 py-0.5 rounded text-[10px] font-medium border ${
                        entry.category === 'Real Photo / Mosaic'
                          ? 'border-emerald-400/40 bg-emerald-500/12 text-emerald-200'
                          : entry.category === 'Scientific Data'
                            ? 'border-sky-400/40 bg-sky-500/12 text-sky-200'
                            : 'border-amber-400/40 bg-amber-500/12 text-amber-200'
                      }`}
                    >
                      {entry.category}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">{entry.description}</p>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[10px] font-mono-tabular text-slate-400">
                    <span className="truncate">
                      <strong className="text-slate-300 font-medium">{entry.credit}</strong> ·{' '}
                      {entry.license}
                    </span>
                    {entry.url && (
                      <a
                        href={entry.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-cyan-300 hover:text-cyan-200 shrink-0 font-sans"
                      >
                        <span>Source</span>
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>

      {/* D3 Planetary Chemical Composition Modal */}
      <ChemicalCompositionModal
        isOpen={compositionTarget !== null}
        system={compositionTarget?.system ?? activeSystem}
        body={compositionTarget?.body ?? null}
        onSelectBodyInModal={(nextBody) =>
          setCompositionTarget((prev) => (prev ? { ...prev, body: nextBody } : null))
        }
        onClose={() => setCompositionTarget(null)}
      />
    </div>
  );
};

