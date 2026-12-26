import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarClock,
  ExternalLink,
  Info,
  Loader2,
  Orbit,
  Radar,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  CloseApproachRecord,
  CloseApproachesDataset,
  CloseApproachSortKey,
  CloseApproachTimeFilter,
  filterCloseApproaches,
  formatApproachDiameter,
  formatApproachLocalDateTime,
  formatDatasetUpdatedDate,
  formatDistanceKmReadable,
  formatLunarDistanceLabel,
  isCloseApproachesDataStale,
  loadCloseApproachesDataset,
  sortCloseApproaches,
  utcIsoToSimDays,
} from '../data/closeApproaches';
import {
  createCustomBodyFromDraft,
  CustomSmallBody,
} from '../data/customSmallBodies';
import { SbdbParseOutcome } from '../data/liveAstronomy';
import { apiUrl } from '../utils/apiUrl';
import { usePhoneSheet } from './SheetFold';

interface CloseApproachesPanelProps {
  isOpen: boolean;
  activeSystemId: string;
  currentSimDays: number;
  customBodies: CustomSmallBody[];
  onSwitchToSolarSystem: () => void;
  onAddCustomBody: (body: CustomSmallBody) => void;
  onSelectAndFocusCustomBody: (bodyId: string) => void;
  onGoToApproachDate: (simDays: number, existingBodyId: string | null) => void;
  onClose: () => void;
}

const TIME_FILTER_OPTIONS: Array<{ id: CloseApproachTimeFilter; label: string }> = [
  { id: 'next-7', label: 'Next 7 days' },
  { id: 'next-60', label: 'Next 60 days' },
  { id: 'past-7', label: 'Past 7 days' },
];

function normalizeDesKey(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toUpperCase();
}

function findExistingCustomBodyForDesignation(
  customBodies: CustomSmallBody[],
  designation: string,
  fullname: string
): CustomSmallBody | null {
  const desNorm = normalizeDesKey(designation);
  const fullNorm = normalizeDesKey(fullname);
  for (const body of customBodies) {
    if (body.systemId !== 'solar') continue;
    const bodyNameNorm = normalizeDesKey(body.name);
    if (
      bodyNameNorm === desNorm ||
      bodyNameNorm === fullNorm ||
      bodyNameNorm.includes(`(${desNorm})`) ||
      bodyNameNorm.endsWith(` ${desNorm}`)
    ) {
      return body;
    }
  }
  return null;
}

export const CloseApproachesPanel: React.FC<CloseApproachesPanelProps> = ({
  isOpen,
  activeSystemId,
  currentSimDays,
  customBodies,
  onSwitchToSolarSystem,
  onAddCustomBody,
  onSelectAndFocusCustomBody,
  onGoToApproachDate,
  onClose,
}) => {
  const sheet = usePhoneSheet({ id: 'closeApproaches', open: isOpen, onClose });
  const [dataset, setDataset] = useState<CloseApproachesDataset | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [loadFailed, setLoadFailed] = useState<boolean>(false);
  const [timeFilter, setTimeFilter] = useState<CloseApproachTimeFilter>('next-60');
  const [sortBy, setSortBy] = useState<CloseApproachSortKey>('date');
  const [showSentryInfo, setShowSentryInfo] = useState<boolean>(false);
  const [loadingRowDes, setLoadingRowDes] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    setLoading(true);
    setLoadFailed(false);
    void loadCloseApproachesDataset().then((data) => {
      if (!active) return;
      setLoading(false);
      if (!data) {
        setDataset(null);
        setLoadFailed(true);
      } else {
        setDataset(data);
        setLoadFailed(false);
      }
    });
    return () => {
      active = false;
    };
  }, [isOpen]);

  const now = useMemo(() => new Date(), [isOpen, dataset]);

  const isStale = useMemo(
    () => (dataset ? isCloseApproachesDataStale(dataset.generatedAt, now) : false),
    [dataset, now]
  );

  const visibleApproaches = useMemo(() => {
    if (!dataset) return [];
    const filtered = filterCloseApproaches(dataset.approaches, timeFilter, now);
    return sortCloseApproaches(filtered, sortBy);
  }, [dataset, timeFilter, sortBy, now]);

  const handleGoToDate = (row: CloseApproachRecord) => {
    const targetSimDays = utcIsoToSimDays(row.approachTimeUtc);
    if (targetSimDays === null) return;
    if (activeSystemId !== 'solar') {
      onSwitchToSolarSystem();
    }
    const existing = findExistingCustomBodyForDesignation(
      customBodies,
      row.designation,
      row.fullname
    );
    onGoToApproachDate(targetSimDays, existing?.id ?? null);
  };

  const handleShowOrbit = async (row: CloseApproachRecord) => {
    const desKey = row.designation;
    if (loadingRowDes === desKey) return;

    if (activeSystemId !== 'solar') {
      onSwitchToSolarSystem();
    }

    const existing = findExistingCustomBodyForDesignation(
      customBodies,
      row.designation,
      row.fullname
    );
    if (existing) {
      onSelectAndFocusCustomBody(existing.id);
      return;
    }

    setLoadingRowDes(desKey);
    setRowErrors((prev) => {
      if (!(desKey in prev)) return prev;
      const next = { ...prev };
      delete next[desKey];
      return next;
    });

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setLoadingRowDes(null);
      setRowErrors((prev) => ({
        ...prev,
        [desKey]: 'Offline — orbit lookup requires a connection.',
      }));
      return;
    }

    const targetSimDays = utcIsoToSimDays(row.approachTimeUtc) ?? currentSimDays;

    const querySbdb = async (queryTerm: string): Promise<SbdbParseOutcome | null> => {
      const params = new URLSearchParams({
        q: queryTerm,
        simDays: String(Math.round(targetSimDays * 100) / 100),
      });
      const res = await fetch(apiUrl(`/api/sbdb?${params.toString()}`));
      const json = (await res.json().catch(() => null)) as SbdbParseOutcome | { error?: string } | null;
      if (!json || !('kind' in json)) return null;
      return json;
    };

    try {
      let outcome = await querySbdb(row.designation);
      if (outcome && outcome.kind === 'multiple' && outcome.candidates.length > 0) {
        const exact =
          outcome.candidates.find(
            (c) => normalizeDesKey(c.pdes) === normalizeDesKey(row.designation)
          ) ?? outcome.candidates[0];
        outcome = await querySbdb(exact.pdes);
      }

      if (outcome && outcome.kind === 'match') {
        const created = createCustomBodyFromDraft('solar', {
          ...outcome.result.draft,
          epochSimDays: targetSimDays,
        });
        onAddCustomBody(created);
        onSelectAndFocusCustomBody(created.id);
        return;
      }

      const message =
        outcome && outcome.kind === 'not-found' && outcome.message
          ? outcome.message
          : `Could not load orbital elements for ${row.fullname}.`;
      setRowErrors((prev) => ({ ...prev, [desKey]: message }));
    } catch {
      setRowErrors((prev) => ({
        ...prev,
        [desKey]: 'Orbit lookup unavailable right now. Please try again later.',
      }));
    } finally {
      setLoadingRowDes(null);
    }
  };

  if (!isOpen) return null;

  const updatedDateText = dataset ? formatDatasetUpdatedDate(dataset.generatedAt) : null;

  return (
    <aside
      {...sheet.rootProps}
      style={sheet.style}
      role="dialog"
      aria-label="Earth Close Approaches (NASA/JPL CNEOS)"
      className="fixed top-[var(--hud-top,128px)] right-[max(0.75rem,env(safe-area-inset-right,0px))] sm:right-[max(1.5rem,env(safe-area-inset-right,0px))] z-30 w-[calc(100vw-1.5rem-env(safe-area-inset-left,0px)-env(safe-area-inset-right,0px))] sm:w-[420px] max-h-[calc(100dvh-var(--hud-top,128px)-var(--hud-bottom,68px)-env(safe-area-inset-bottom,0px))] flex flex-col rounded-xl border border-slate-700/90 bg-[#080d1a]/97 text-slate-100 shadow-2xl overflow-hidden hud-panel-glow"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2 px-3.5 py-2.5 border-b border-slate-800/90 bg-[#060a14] shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Radar className="w-4 h-4 text-teal-400 shrink-0" aria-hidden="true" />
            <h2 className="font-display text-sm font-semibold text-white truncate">
              Earth Close Approaches
            </h2>
          </div>
          <p className="mt-0.5 text-[11px] text-slate-400">
            {updatedDateText ? (
              <>
                Updated {updatedDateText} from NASA JPL
                {isStale && (
                  <span className="text-amber-300 font-medium"> · may be out of date</span>
                )}
              </>
            ) : loading ? (
              'Loading NASA JPL CNEOS table...'
            ) : (
              'NASA/JPL CNEOS Close Approach Data'
            )}
          </p>
        </div>
        {sheet.foldButton}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Close Approaches panel"
          className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Filters & Sort Controls */}
      <div className="px-3.5 py-2 border-b border-slate-800/85 bg-[#070c18] space-y-2 shrink-0">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div
            role="group"
            aria-label="Time window filter"
            className="inline-flex items-center gap-0.5 p-0.5 rounded-lg border border-slate-800 bg-slate-950/80"
          >
            {TIME_FILTER_OPTIONS.map((opt) => {
              const active = timeFilter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setTimeFilter(opt.id)}
                  className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-teal-500/22 text-teal-100 border border-teal-400/40'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div
            role="group"
            aria-label="Sort close approaches"
            className="inline-flex items-center gap-1 text-[11px]"
          >
            <span className="text-slate-400">Sort:</span>
            <button
              type="button"
              aria-pressed={sortBy === 'date'}
              onClick={() => setSortBy('date')}
              className={`px-2 py-0.5 rounded border transition-colors cursor-pointer ${
                sortBy === 'date'
                  ? 'border-cyan-400/50 bg-cyan-500/20 text-cyan-100'
                  : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200'
              }`}
            >
              Date
            </button>
            <button
              type="button"
              aria-pressed={sortBy === 'distance'}
              onClick={() => setSortBy('distance')}
              className={`px-2 py-0.5 rounded border transition-colors cursor-pointer ${
                sortBy === 'distance'
                  ? 'border-cyan-400/50 bg-cyan-500/20 text-cyan-100'
                  : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200'
              }`}
            >
              Distance
            </button>
          </div>
        </div>

        {/* Calm Sentry explanation toggle */}
        <div className="flex items-center justify-between gap-2 text-caption-2 text-slate-400">
          <span>
            {dataset
              ? `${visibleApproaches.length} object${visibleApproaches.length === 1 ? '' : 's'} within 0.05 au`
              : 'Within 0.05 au (~19.5 lunar distances)'}
          </span>
          <button
            type="button"
            onClick={() => setShowSentryInfo((s) => !s)}
            className="inline-flex items-center gap-1 text-slate-400 hover:text-teal-200 transition-colors cursor-pointer"
          >
            <Info className="w-3 h-3" aria-hidden="true" />
            <span>What is Sentry?</span>
          </button>
        </div>

        {showSentryInfo && (
          <div className="rounded-lg border border-slate-700/80 bg-slate-900/80 px-2.5 py-2 text-[11px] text-slate-300 leading-relaxed space-y-1">
            <p>
              NASA&apos;s Sentry system automatically reviews asteroids with newly measured orbits to
              identify where additional telescope observations are helpful. A Sentry listing
              usually means more observations are needed to narrow the orbit, not a predicted
              impact.
            </p>
            <div className="flex items-center gap-3 pt-0.5 text-caption-2">
              <a
                href={dataset?.sources.cad ?? 'https://cneos.jpl.nasa.gov/ca/'}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-teal-300 hover:text-teal-200"
              >
                <span>CNEOS Close Approaches</span>
                <ExternalLink className="w-2.5 h-2.5" />
              </a>
              <a
                href={dataset?.sources.sentry ?? 'https://cneos.jpl.nasa.gov/sentry/'}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-teal-300 hover:text-teal-200"
              >
                <span>CNEOS Sentry</span>
                <ExternalLink className="w-2.5 h-2.5" />
              </a>
            </div>
          </div>
        )}
      </div>

      {/* Scrollable Approach List */}
      <div className="flex-1 min-h-0 overflow-y-auto orrery-scroll divide-y divide-slate-800/75">
        {loading && !dataset ? (
          <div className="px-4 py-8 flex items-center justify-center gap-2 text-xs text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin text-teal-400" />
            <span>Loading NASA JPL close approaches...</span>
          </div>
        ) : loadFailed || !dataset ? (
          <div className="px-4 py-6 text-center space-y-2">
            <p className="text-xs text-slate-300">
              Close approach data isn&apos;t available right now.
            </p>
            <p className="text-[11px] text-slate-400">
              All Solar System orbits and tools continue working normally.
            </p>
          </div>
        ) : visibleApproaches.length === 0 ? (
          <div className="px-4 py-6 text-center space-y-1.5">
            <p className="text-xs text-slate-300">
              No close approaches recorded in this time window.
            </p>
            <p className="text-[11px] text-slate-400">
              Try switching to &ldquo;Next 60 days&rdquo; or &ldquo;Past 7 days&rdquo;.
            </p>
          </div>
        ) : (
          visibleApproaches.map((row) => {
            const rowKey = `${row.designation}-${row.jdTdb}`;
            const isLoadingOrbit = loadingRowDes === row.designation;
            const rowError = rowErrors[row.designation];
            const existingBody = findExistingCustomBodyForDesignation(
              customBodies,
              row.designation,
              row.fullname
            );
            const localTimeLabel = formatApproachLocalDateTime(row.approachTimeUtc);
            const ldLabel = formatLunarDistanceLabel(row.distance.nominal.ld);
            const kmLabel = formatDistanceKmReadable(row.distance.nominal.km);
            const sizeLabel = formatApproachDiameter(row.diameter);

            return (
              <div key={rowKey} className="px-3.5 py-2.5 space-y-1.5 hover:bg-slate-900/45">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white truncate" title={row.fullname}>
                      {row.fullname}
                    </div>
                    <div className="text-[11px] text-slate-300 font-mono-tabular mt-0.5">
                      {localTimeLabel}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[11.5px] font-mono-tabular font-medium text-teal-200">
                      {ldLabel}
                    </div>
                    <div className="text-caption-2 font-mono-tabular text-slate-400">
                      ({kmLabel})
                    </div>
                  </div>
                </div>

                <div className="flex items-center flex-wrap gap-x-2.5 gap-y-1 text-[11px] text-slate-300">
                  <span className="font-mono-tabular text-cyan-200">
                    {row.relativeVelocityKmS.toFixed(1)} km/s
                  </span>
                  <span className="text-slate-400">·</span>
                  <span>{sizeLabel}</span>
                </div>

                {row.sentry && (
                  <div
                    className="rounded-md border border-sky-500/35 bg-sky-950/30 px-2 py-1.5 space-y-0.5"
                    title="Sentry listing usually means more observations are needed to refine the orbit, not a predicted impact."
                  >
                    <div className="flex items-center justify-between gap-2 text-caption-2">
                      <span className="inline-flex items-center gap-1 font-medium text-sky-200">
                        <ShieldCheck className="w-3 h-3 text-sky-300 shrink-0" aria-hidden="true" />
                        <span>On NASA&apos;s Sentry watch list</span>
                      </span>
                      <span className="font-mono-tabular text-caption-2 text-slate-300">
                        Palermo {row.sentry.palermoCumulative.toFixed(2)}
                        {row.sentry.torinoMax !== null ? ` · Torino ${row.sentry.torinoMax}` : ''}
                      </span>
                    </div>
                    <p className="text-caption-2 text-slate-400 leading-snug">
                      Usually means further telescope observations are needed to refine the orbit,
                      not a predicted impact.
                    </p>
                  </div>
                )}

                <div className="flex items-center gap-1.5 pt-0.5">
                  <button
                    type="button"
                    disabled={isLoadingOrbit}
                    onClick={() => void handleShowOrbit(row)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-cyan-500/40 bg-cyan-500/12 hover:bg-cyan-500/22 disabled:opacity-60 text-[11px] font-medium text-cyan-100 transition-colors cursor-pointer"
                  >
                    {isLoadingOrbit ? (
                      <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                    ) : (
                      <Orbit className="w-3 h-3 text-cyan-300" aria-hidden="true" />
                    )}
                    <span>{existingBody ? 'Focus orbit' : 'Show orbit'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleGoToDate(row)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-700/85 bg-slate-900/85 hover:bg-slate-800 hover:border-slate-600 text-[11px] font-medium text-slate-200 transition-colors cursor-pointer"
                  >
                    <CalendarClock className="w-3 h-3 text-teal-300" aria-hidden="true" />
                    <span>Go to date</span>
                  </button>
                </div>

                {rowError && (
                  <p role="status" className="text-caption-2 text-amber-300/95 leading-snug">
                    {rowError}
                  </p>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Footer attribution */}
      <div className="px-3.5 py-2 border-t border-slate-800/90 bg-[#060a14] space-y-0.5 text-caption-2 text-slate-400 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <span>Data: NASA/JPL CNEOS (CAD &amp; Sentry)</span>
          <span>Times in your local timezone</span>
        </div>
        <div className="text-caption-2 text-slate-400">
          3D rock sizes are enlarged for visibility and shrink smoothly near Earth.
        </div>
      </div>
      {sheet.foldedBar}
    </aside>
  );
};
