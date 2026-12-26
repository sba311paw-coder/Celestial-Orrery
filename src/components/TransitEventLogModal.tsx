import React, { useMemo, useState } from 'react';
import {
  Crosshair,
  Download,
  Eclipse,
  FileText,
  ScrollText,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { ModalFrame, useIsCompactModalViewport, useIsPhoneModalWidth } from './ui/ModalFrame';
import { OrbitalEventCategory } from '../data/orbitalEvents';
import { StarSystemData } from '../data/systems';
import {
  buildPredictedTransitLog,
  buildTransitEventLogCsv,
  TransitLogEntry,
} from '../data/transitEventLog';
import { triggerTransitEventLogPdfDownload } from '../data/orbitalPdfExport';
import { canShareFilesInApp, shareFileInApp } from '../native/viewEvent';

interface TransitEventLogModalProps {
  isOpen: boolean;
  system: StarSystemData;
  currentSimDays: number;
  observedEntries: TransitLogEntry[];
  formatEpochDate: (simDays: number) => string;
  onCaptureViewportSnapshot?: () => { dataUrl: string; aspectRatio: number } | null;
  onJumpToEntry: (entry: TransitLogEntry) => void;
  onClearObserved: () => void;
  onClose: () => void;
}

type LogTab = 'all' | 'transits' | 'eclipses' | 'observed';

function getCategoryBadgeClasses(category: OrbitalEventCategory): string {
  switch (category) {
    case 'solar-transit':
      return 'border-cyan-500/45 bg-cyan-500/14 text-cyan-200';
    case 'solar-eclipse':
      return 'border-amber-500/45 bg-amber-500/14 text-amber-200';
    case 'lunar-eclipse':
    case 'secondary-eclipse':
    case 'planetary-eclipse':
      return 'border-rose-500/45 bg-rose-500/14 text-rose-200';
    default:
      return 'border-slate-700 bg-slate-800/80 text-slate-200';
  }
}

function formatDeltaCountdown(deltaDays: number): string {
  if (Math.abs(deltaDays) < 0.02) return 'Now';
  const sign = deltaDays < 0 ? '+' : '-';
  const abs = Math.abs(deltaDays);
  if (abs < 1) return `T${sign}${(abs * 24).toFixed(1)}h`;
  if (abs < 100) return `T${sign}${abs.toFixed(1)}d`;
  return `T${sign}${Math.round(abs)}d`;
}

export const TransitEventLogModal: React.FC<TransitEventLogModalProps> = ({
  isOpen,
  system,
  currentSimDays,
  observedEntries,
  formatEpochDate,
  onCaptureViewportSnapshot,
  onJumpToEntry,
  onClearObserved,
  onClose,
}) => {
  const isCompact = useIsCompactModalViewport();
  const isPhoneWidth = useIsPhoneModalWidth();
  const [activeTab, setActiveTab] = useState<LogTab>('all');
  const [selectedBodyId, setSelectedBodyId] = useState<string>('all');
  const [exportConfirmed, setExportConfirmed] = useState<boolean>(false);
  const [pdfExportConfirmed, setPdfExportConfirmed] = useState<boolean>(false);

  // Anchor predicted ephemerides to a stable rounded day while open so the list doesn't jitter during playback
  const anchorDays = useMemo(
    () => Math.floor(currentSimDays * 4) / 4,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isOpen, system.id, Math.floor(currentSimDays)]
  );

  const predictedEntries = useMemo(() => {
    if (!isOpen) return [];
    return buildPredictedTransitLog(system, anchorDays, 48);
  }, [isOpen, system, anchorDays]);

  const systemObservedEntries = useMemo(
    () => observedEntries.filter((entry) => entry.systemId === system.id),
    [observedEntries, system.id]
  );

  const combinedEntries = useMemo(() => {
    if (activeTab === 'observed') {
      return systemObservedEntries;
    }
    const merged = [...systemObservedEntries, ...predictedEntries];
    if (activeTab === 'transits') {
      return merged.filter((e) => e.category === 'solar-transit');
    }
    if (activeTab === 'eclipses') {
      return merged.filter((e) => e.category !== 'solar-transit');
    }
    return merged;
  }, [activeTab, predictedEntries, systemObservedEntries]);

  const filteredEntries = useMemo(() => {
    if (selectedBodyId === 'all') return combinedEntries;
    return combinedEntries.filter(
      (e) => e.primaryBodyId === selectedBodyId || e.secondaryBodyId === selectedBodyId
    );
  }, [combinedEntries, selectedBodyId]);

  const transitCount = useMemo(
    () =>
      predictedEntries.filter((e) => e.category === 'solar-transit').length +
      systemObservedEntries.filter((e) => e.category === 'solar-transit').length,
    [predictedEntries, systemObservedEntries]
  );

  const eclipseCount = useMemo(
    () =>
      predictedEntries.filter((e) => e.category !== 'solar-transit').length +
      systemObservedEntries.filter((e) => e.category !== 'solar-transit').length,
    [predictedEntries, systemObservedEntries]
  );

  if (!isOpen) return null;

  const handleExportCsv = () => {
    const csv = buildTransitEventLogCsv(filteredEntries, formatEpochDate);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const filename = `celestial-orrery-transit-log-${system.id}.csv`;
    if (!shareFileInApp(blob, filename)) {
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(url), 10000);
    }
    if (canShareFilesInApp()) return;
    setExportConfirmed(true);
    window.setTimeout(() => setExportConfirmed(false), 1800);
  };

  const handleExportPdf = () => {
    const snap = onCaptureViewportSnapshot?.() ?? null;
    const bodyLabel =
      selectedBodyId === 'all'
        ? 'All Worlds'
        : system.planets.find((p) => p.id === selectedBodyId)?.name ?? selectedBodyId;
    const ok = triggerTransitEventLogPdfDownload(
      system.name,
      system.id,
      filteredEntries,
      formatEpochDate,
      {
        snapshotDataUrl: snap?.dataUrl ?? null,
        snapshotAspectRatio: snap?.aspectRatio,
        filterSummary: `Filter: ${activeTab.toUpperCase()} | Scope: ${bodyLabel}`,
      }
    );
    if (ok && !canShareFilesInApp()) {
      setPdfExportConfirmed(true);
      window.setTimeout(() => setPdfExportConfirmed(false), 1800);
    }
  };

  return (
    <ModalFrame
      sheetId="transitLog"
      isOpen={isOpen}
      onClose={onClose}
      closeLabel="Close Transit Event Log"
      zIndexClass="z-50"
      backdropClassName="bg-black/72"
      desktopWidthClass="max-w-4xl"
      desktopHeightClass="max-h-[86dvh]"
      panelClassName="rounded-xl border border-slate-700/90 bg-[#0a0f1c] text-slate-100 shadow-2xl"
      headerClassName="px-4 sm:px-5 py-3.5 border-b border-slate-800/90 bg-[#070b14]"
      icon={<ScrollText className="w-4 h-4 text-cyan-400 shrink-0" aria-hidden="true" />}
      title={
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="font-display text-base font-semibold text-white truncate">
            Transit &amp; Eclipse Event Log
          </h2>
          <span className="hidden sm:inline-flex font-mono-tabular text-[11px] px-2 py-0.5 rounded border border-cyan-500/40 bg-cyan-500/12 text-cyan-200 whitespace-nowrap shrink-0">
            {system.name}
          </span>
        </div>
      }
      description={
        <p className="text-xs text-slate-400 mt-0.5">
          Keplerian predicted transit ephemerides paired with live-captured playback detections.
          Click any entry to jump the simulation to mid-transit.
        </p>
      }
      bodyScrollable={isCompact}
      bodyClassName={isCompact ? 'flex flex-col' : 'flex flex-col overflow-hidden'}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-2.5 border-t border-slate-800/90 bg-[#070b14] text-[11px] text-slate-400">
          <span className="hidden sm:inline">
            Impact parameter <span className="font-mono-tabular text-slate-200">b</span> measures
            sky-plane alignment (0 = central, &lt;1 = full transit/eclipse).
          </span>
          <span className="font-mono-tabular text-slate-300">
            Showing {filteredEntries.length} event{filteredEntries.length === 1 ? '' : 's'}
          </span>
        </div>
      }
    >
      {/* Filter & Action Toolbar (one sideways-scrolling row in phone/short mode that scrolls away with content) */}
      <div
        data-testid="transit-log-filter-bar"
        className={
          isCompact
            ? 'shrink-0 flex flex-nowrap items-center gap-2 overflow-x-auto orrery-scroll px-3.5 py-2 border-b border-slate-800/80 bg-[#0a0f1c]'
            : 'flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-2.5 border-b border-slate-800/80 bg-[#0a0f1c] shrink-0'
        }
      >
        <div
          role="tablist"
          aria-label="Filter transit event log by category"
          className="flex items-center gap-1 p-0.5 rounded-lg border border-slate-800 bg-[#070b14] shrink-0"
        >
          {(
            [
              {
                id: 'all',
                label: `All (${predictedEntries.length + systemObservedEntries.length})`,
              },
              { id: 'transits', label: `Solar Transits (${transitCount})` },
              { id: 'eclipses', label: `Eclipses (${eclipseCount})` },
              { id: 'observed', label: `Observed Live (${systemObservedEntries.length})` },
            ] as Array<{ id: LogTab; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === tab.id
                  ? 'bg-cyan-500/20 text-cyan-100 border border-cyan-400/50'
                  : 'text-slate-400 border border-transparent hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className={isCompact ? 'flex flex-nowrap items-center gap-2 shrink-0' : 'flex flex-wrap items-center gap-2'}>
          <label className="flex items-center gap-1.5 text-[11px] text-slate-400 shrink-0 whitespace-nowrap">
            <span>Body:</span>
            <select
              value={selectedBodyId}
              onChange={(e) => setSelectedBodyId(e.target.value)}
              aria-label="Filter transit log by planet"
              className="px-2 py-1 rounded-md border border-slate-700/90 bg-[#070b14] text-xs text-slate-100 focus:outline-none focus:border-cyan-400/60 cursor-pointer"
            >
              <option value="all">All Worlds</option>
              {system.planets.map((planet) => (
                <option key={planet.id} value={planet.id}>
                  {planet.name}
                </option>
              ))}
            </select>
          </label>

          {systemObservedEntries.length > 0 && (
            <button
              type="button"
              onClick={onClearObserved}
              title="Clear captured live observations"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/20 text-[11px] font-medium text-rose-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3 h-3" aria-hidden="true" />
              <span>Clear Live</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleExportPdf}
            disabled={filteredEntries.length === 0}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-amber-500/45 bg-amber-500/14 hover:bg-amber-500/24 disabled:opacity-40 disabled:cursor-not-allowed text-[11px] font-medium text-amber-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <FileText className="w-3 h-3" aria-hidden="true" />
            <span>{pdfExportConfirmed ? 'PDF Exported' : 'Export PDF'}</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredEntries.length === 0}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-cyan-500/45 bg-cyan-500/14 hover:bg-cyan-500/24 disabled:opacity-40 disabled:cursor-not-allowed text-[11px] font-medium text-cyan-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3 h-3" aria-hidden="true" />
            <span>{exportConfirmed ? 'CSV Exported' : 'Export CSV'}</span>
          </button>
        </div>
      </div>

      {/* Log Entries: cards below 640 px, table from 640 px up */}
      <div className={isCompact ? 'px-3 py-2.5' : 'flex-1 min-h-0 overflow-y-auto orrery-scroll'}>
        {filteredEntries.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-14 px-6 text-center space-y-2">
            <Eclipse className="w-7 h-7 text-slate-400" aria-hidden="true" />
            <p className="text-sm font-medium text-slate-300">
              {activeTab === 'observed'
                ? 'No live eclipses captured yet in this system'
                : 'No transit or eclipse events match this filter'}
            </p>
            <p className="text-xs text-slate-400 max-w-md">
              {activeTab === 'observed'
                ? 'Let the simulation play or jump to any predicted eclipse below — live detections are automatically recorded here with their minimum impact parameter.'
                : 'Try switching to All events or selecting All Worlds.'}
            </p>
          </div>
        ) : isPhoneWidth ? (
          <div data-testid="transit-log-cards" className="space-y-2">
            {filteredEntries.map((entry) => {
              const epochLabel = formatEpochDate(entry.simDays) || `Day ${entry.simDays.toFixed(1)}`;
              const deltaDays = entry.simDays - currentSimDays;
              return (
                <button
                  key={entry.id}
                  type="button"
                  data-testid="transit-event-card"
                  onClick={() => {
                    onJumpToEntry(entry);
                    onClose();
                  }}
                  title={`Jump simulation to ${entry.label}: ${entry.title}`}
                  className="w-full text-left rounded-lg border border-slate-800/90 bg-[#070b14] hover:border-cyan-400/50 active:bg-slate-800/50 p-3 space-y-1.5 transition-colors cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-2 min-w-0">
                    <div className="font-medium text-xs text-slate-100 leading-snug min-w-0">
                      {entry.title}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {entry.source === 'observed' && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-emerald-500/45 bg-emerald-500/14 text-caption-2 font-medium text-emerald-200">
                          <Sparkles className="w-2.5 h-2.5" aria-hidden="true" />
                          Live
                        </span>
                      )}
                      <span
                        className={`inline-flex items-center px-1.5 py-0.5 rounded border text-caption-2 font-medium ${getCategoryBadgeClasses(
                          entry.category
                        )}`}
                      >
                        {entry.label}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] font-mono-tabular text-slate-400">
                    <span className="text-slate-200">
                      {epochLabel} ({formatDeltaCountdown(deltaDays)})
                    </span>
                    <span className="text-cyan-200">{entry.depthOrPhase}</span>
                    <span>{entry.durationLabel}</span>
                    <span className="inline-flex items-center gap-1 text-cyan-300 font-sans font-medium ml-auto">
                      <Crosshair className="w-3 h-3" aria-hidden="true" />
                      Jump
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10 bg-[#070b14] border-b border-slate-800/90 text-caption-2 uppercase tracking-wider text-slate-400">
              <tr>
                <th className="py-2.5 pl-4 pr-2 font-medium">Source</th>
                <th className="py-2.5 px-2 font-medium">Event</th>
                <th className="py-2.5 px-2 font-medium">Bodies</th>
                <th className="py-2.5 px-2 font-medium">Epoch (UTC)</th>
                <th className="py-2.5 px-2 font-medium text-right">Impact b</th>
                <th className="py-2.5 px-2 font-medium text-right">Depth / Phase</th>
                <th className="py-2.5 px-2 font-medium text-right">Duration</th>
                <th className="py-2.5 pl-2 pr-4 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/65 text-xs">
              {filteredEntries.map((entry) => {
                const epochLabel = formatEpochDate(entry.simDays) || `Day ${entry.simDays.toFixed(1)}`;
                const deltaDays = entry.simDays - currentSimDays;
                return (
                  <tr
                    key={entry.id}
                    className="hover:bg-slate-800/35 transition-colors"
                  >
                    <td className="py-2.5 pl-4 pr-2 whitespace-nowrap">
                      {entry.source === 'observed' ? (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-emerald-500/45 bg-emerald-500/14 text-caption-2 font-medium text-emerald-200">
                          <Sparkles className="w-2.5 h-2.5" aria-hidden="true" />
                          Observed
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded border border-slate-700/80 bg-slate-900/90 text-caption-2 font-medium text-slate-300">
                          Predicted
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-2 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded border text-[11px] font-medium ${getCategoryBadgeClasses(
                          entry.category
                        )}`}
                      >
                        {entry.label}
                      </span>
                    </td>
                    <td className="py-2.5 px-2 font-medium text-slate-100 whitespace-nowrap">
                      {entry.title}
                    </td>
                    <td className="py-2.5 px-2 font-mono-tabular whitespace-nowrap">
                      <div className="text-slate-200">{epochLabel}</div>
                      <div className="text-caption-2 text-slate-400">
                        {formatDeltaCountdown(deltaDays)}
                      </div>
                    </td>
                    <td className="py-2.5 px-2 font-mono-tabular text-right text-slate-300 whitespace-nowrap">
                      {entry.impactParam !== undefined ? entry.impactParam.toFixed(2) : '—'}
                    </td>
                    <td className="py-2.5 px-2 font-mono-tabular text-right text-cyan-200 whitespace-nowrap">
                      {entry.depthOrPhase}
                    </td>
                    <td className="py-2.5 px-2 font-mono-tabular text-right text-slate-300 whitespace-nowrap">
                      {entry.durationLabel}
                    </td>
                    <td className="py-2.5 pl-2 pr-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          onJumpToEntry(entry);
                          onClose();
                        }}
                        title={`Jump simulation to ${entry.label}: ${entry.title}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-cyan-500/45 bg-cyan-500/12 hover:bg-cyan-500/24 text-[11px] font-medium text-cyan-200 transition-colors cursor-pointer"
                      >
                        <Crosshair className="w-3 h-3" aria-hidden="true" />
                        <span>Jump</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </ModalFrame>
  );
};
