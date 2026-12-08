import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  FileJson,
  FileText,
  RefreshCw,
  X,
} from 'lucide-react';
import { StarSystemData } from '../data/systems';
import {
  buildOrbitalExportFilename,
  buildOrbitalSystemExportPayload,
  DEFAULT_ORBITAL_EXPORT_OPTIONS,
  ExportBodyScope,
  formatExportByteSize,
  OrbitalExportOptions,
  OrbitalPathSampleResolution,
  serializeOrbitalExport,
  triggerJsonFileDownload,
} from '../data/orbitalExport';
import {
  buildOrbitalPdfFilename,
  triggerOrbitalPdfDownload,
} from '../data/orbitalPdfExport';
import { TransitLogEntry } from '../data/transitEventLog';
import type { LiveBodyTelemetry } from './OrreryViewport';

interface OrbitalExportModalProps {
  isOpen: boolean;
  system: StarSystemData;
  simDaysRef: React.MutableRefObject<number>;
  displayDays: number;
  formattedEpoch: string;
  isPlaying: boolean;
  targetTimeScaleDaysPerSec: number;
  effectiveTimeScaleDaysPerSec: number;
  focusedBodyId: string | null;
  focusedMoonId: string | null;
  liveTelemetry: Record<string, LiveBodyTelemetry>;
  onCaptureViewportSnapshot?: () => { dataUrl: string; aspectRatio: number } | null;
  transitEntries?: TransitLogEntry[];
  formatEpochDate?: (simDays: number) => string;
  onClose: () => void;
}

const SAMPLE_RESOLUTION_OPTIONS: Array<{
  value: OrbitalPathSampleResolution;
  label: string;
  detail: string;
}> = [
  { value: 0, label: 'Elements Only', detail: 'No path points' },
  { value: 36, label: '36 pts', detail: '10° step' },
  { value: 72, label: '72 pts', detail: '5° step' },
  { value: 180, label: '180 pts', detail: '2° step' },
  { value: 360, label: '360 pts', detail: '1° step' },
];

export const OrbitalExportModal: React.FC<OrbitalExportModalProps> = ({
  isOpen,
  system,
  simDaysRef,
  formattedEpoch,
  isPlaying,
  targetTimeScaleDaysPerSec,
  effectiveTimeScaleDaysPerSec,
  focusedBodyId,
  focusedMoonId,
  liveTelemetry,
  onCaptureViewportSnapshot,
  transitEntries,
  formatEpochDate,
  onClose,
}) => {
  const [options, setOptions] = useState<OrbitalExportOptions>(DEFAULT_ORBITAL_EXPORT_OPTIONS);
  const [snapshotSimDays, setSnapshotSimDays] = useState<number>(() => simDaysRef.current);
  const [snapshotTelemetry, setSnapshotTelemetry] =
    useState<Record<string, LiveBodyTelemetry>>(liveTelemetry);
  const [showPreview, setShowPreview] = useState<boolean>(true);
  const [includePdfSnapshot, setIncludePdfSnapshot] = useState<boolean>(true);
  const [downloadSuccess, setDownloadSuccess] = useState<boolean>(false);
  const [pdfSuccess, setPdfSuccess] = useState<boolean>(false);
  const [copySuccess, setCopySuccess] = useState<boolean>(false);

  const focusedPlanet = useMemo(
    () => (focusedBodyId ? system.planets.find((p) => p.id === focusedBodyId) ?? null : null),
    [system.planets, focusedBodyId]
  );

  // Capture a stable epoch snapshot whenever the modal opens or the active system changes
  useEffect(() => {
    if (!isOpen) return;
    setSnapshotSimDays(simDaysRef.current);
    setSnapshotTelemetry(liveTelemetry);
    setDownloadSuccess(false);
    setPdfSuccess(false);
    setCopySuccess(false);
    // Reset focused scope back to full system if no planet is focused
    if (!focusedPlanet) {
      setOptions((prev) => (prev.scope === 'focused' ? { ...prev, scope: 'system' } : prev));
    }
    // Intentionally capture only on open / system / focus change so live playback doesn't thrash preview
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, system.id, focusedPlanet?.id]);

  // Close on Escape
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, onClose]);

  const payload = useMemo(() => {
    if (!isOpen) return null;
    return buildOrbitalSystemExportPayload({
      system,
      simDays: snapshotSimDays,
      isPlaying,
      targetTimeScaleDaysPerSec,
      effectiveTimeScaleDaysPerSec,
      focusedBodyId,
      focusedMoonId,
      liveTelemetry: snapshotTelemetry,
      options,
    });
  }, [
    isOpen,
    system,
    snapshotSimDays,
    isPlaying,
    targetTimeScaleDaysPerSec,
    effectiveTimeScaleDaysPerSec,
    focusedBodyId,
    focusedMoonId,
    snapshotTelemetry,
    options,
  ]);

  const serializedJson = useMemo(() => {
    if (!payload) return '';
    return serializeOrbitalExport(payload, options.prettyPrint);
  }, [payload, options.prettyPrint]);

  const byteSize = useMemo(() => {
    if (!serializedJson) return 0;
    return new TextEncoder().encode(serializedJson).length;
  }, [serializedJson]);

  const totalPathPoints = useMemo(() => {
    if (!payload) return 0;
    return payload.bodies.reduce((sum, b) => sum + (b.orbitalPath?.sampleCount ?? 0), 0);
  }, [payload]);

  const previewSnippet = useMemo(() => {
    if (!serializedJson) return '';
    const maxChars = 4200;
    if (serializedJson.length <= maxChars) return serializedJson;
    return `${serializedJson.slice(0, maxChars)}\n  … (${formatExportByteSize(byteSize)} total — truncated in preview)`;
  }, [serializedJson, byteSize]);

  const snapshotEpochLabel = useMemo(() => {
    const iso = payload?.simulation.epochUtc;
    if (iso) return iso.slice(0, 10);
    return formattedEpoch || 'snapshot';
  }, [payload?.simulation.epochUtc, formattedEpoch]);

  const filename = useMemo(
    () =>
      buildOrbitalExportFilename(
        system.id,
        snapshotEpochLabel,
        focusedPlanet?.id ?? null,
        payload?.simulation.exportScope ?? options.scope
      ),
    [system.id, snapshotEpochLabel, focusedPlanet?.id, payload?.simulation.exportScope, options.scope]
  );

  const pdfFilename = useMemo(
    () =>
      buildOrbitalPdfFilename(
        system.id,
        snapshotEpochLabel,
        focusedPlanet?.id ?? null,
        payload?.simulation.exportScope ?? options.scope
      ),
    [system.id, snapshotEpochLabel, focusedPlanet?.id, payload?.simulation.exportScope, options.scope]
  );

  if (!isOpen || !payload) return null;

  const handleSyncLiveEpoch = () => {
    setSnapshotSimDays(simDaysRef.current);
    setSnapshotTelemetry(liveTelemetry);
  };

  const handleDownload = () => {
    if (!serializedJson) return;
    const ok = triggerJsonFileDownload(serializedJson, filename);
    if (ok) {
      setDownloadSuccess(true);
      window.setTimeout(() => setDownloadSuccess(false), 2000);
    }
  };

  const handleDownloadPdf = () => {
    const snap = includePdfSnapshot ? onCaptureViewportSnapshot?.() ?? null : null;
    const ok = triggerOrbitalPdfDownload(payload, pdfFilename, {
      snapshotDataUrl: snap?.dataUrl ?? null,
      snapshotAspectRatio: snap?.aspectRatio,
      transitEntries,
      formatEpochDate,
    });
    if (ok) {
      setPdfSuccess(true);
      window.setTimeout(() => setPdfSuccess(false), 2000);
    }
  };

  const handleCopyJson = async () => {
    if (!serializedJson || typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(serializedJson);
      setCopySuccess(true);
      window.setTimeout(() => setCopySuccess(false), 1800);
    } catch {
      // Clipboard write unavailable in restricted context
    }
  };

  const handleScopeChange = (scope: ExportBodyScope) => {
    setOptions((prev) => ({ ...prev, scope }));
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="orbital-export-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#020409]/85 p-3 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-xl border border-slate-800 bg-[#0a0f1c] text-slate-100 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileJson className="w-4 h-4 text-cyan-400 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h2
                id="orbital-export-modal-title"
                className="font-display text-base font-semibold text-white truncate"
              >
                Export Orbital Data (JSON &amp; PDF)
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                {system.name} · Epoch{' '}
                <span className="font-mono-tabular text-slate-200">{snapshotEpochLabel}</span> · JD{' '}
                <span className="font-mono-tabular text-slate-300">
                  {payload.simulation.julianDate.toFixed(2)}
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleSyncLiveEpoch}
              title="Refresh snapshot to current simulation epoch"
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-800 bg-slate-900 hover:bg-slate-800 text-[11px] font-medium text-slate-300 hover:text-white transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
              <span className="hidden sm:inline">Sync Epoch</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Keplerian data export dialog"
              className="p-1.5 rounded-lg border border-slate-800 bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto orrery-scroll p-5 space-y-4">
          {/* Summary Metrics Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-lg border border-slate-800/90 bg-slate-950/70 px-3 py-2">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Bodies</div>
              <div className="font-mono-tabular text-sm font-semibold text-white mt-0.5">
                {payload.bodies.length}
                <span className="text-[11px] font-normal text-slate-400">
                  {' '}
                  / {system.planets.length}
                </span>
              </div>
            </div>
            <div className="rounded-lg border border-slate-800/90 bg-slate-950/70 px-3 py-2">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Path Samples</div>
              <div className="font-mono-tabular text-sm font-semibold text-cyan-300 mt-0.5">
                {totalPathPoints.toLocaleString('en-US')}
              </div>
            </div>
            <div className="rounded-lg border border-slate-800/90 bg-slate-950/70 px-3 py-2">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Resonances</div>
              <div className="font-mono-tabular text-sm font-semibold text-amber-300 mt-0.5">
                {options.includeResonances ? payload.resonances?.length ?? 0 : 'Off'}
              </div>
            </div>
            <div className="rounded-lg border border-slate-800/90 bg-slate-950/70 px-3 py-2">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">File Size</div>
              <div className="font-mono-tabular text-sm font-semibold text-emerald-300 mt-0.5">
                {formatExportByteSize(byteSize)}
              </div>
            </div>
          </div>

          {/* Scope & Resolution Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <div className="text-[11px] font-medium text-slate-300">Export Scope</div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => handleScopeChange('system')}
                  aria-pressed={options.scope === 'system'}
                  className={`px-2.5 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                    options.scope === 'system'
                      ? 'border-cyan-400/65 bg-cyan-500/18 text-cyan-100'
                      : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700 hover:text-white'
                  }`}
                >
                  <div className="text-xs font-medium">Entire System</div>
                  <div className="text-[10px] text-slate-400 mt-0.5">
                    Star + {system.planets.length} planets
                  </div>
                </button>
                <button
                  type="button"
                  disabled={!focusedPlanet}
                  onClick={() => handleScopeChange('focused')}
                  aria-pressed={options.scope === 'focused'}
                  className={`px-2.5 py-2 rounded-lg border text-left transition-colors ${
                    !focusedPlanet
                      ? 'border-slate-800/60 bg-slate-950/35 text-slate-500 cursor-not-allowed'
                      : options.scope === 'focused'
                        ? 'border-cyan-400/65 bg-cyan-500/18 text-cyan-100 cursor-pointer'
                        : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700 hover:text-white cursor-pointer'
                  }`}
                >
                  <div className="text-xs font-medium truncate">
                    {focusedPlanet ? focusedPlanet.name : 'Focused Planet'}
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5 truncate">
                    {focusedPlanet ? 'Single body focus' : 'Select a planet first'}
                  </div>
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-[11px] font-medium text-slate-300">
                Orbital Path Resolution (per closed ellipse)
              </div>
              <div className="grid grid-cols-5 gap-1">
                {SAMPLE_RESOLUTION_OPTIONS.map((opt) => {
                  const selected = options.pathSamplesPerOrbit === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() =>
                        setOptions((prev) => ({ ...prev, pathSamplesPerOrbit: opt.value }))
                      }
                      aria-pressed={selected}
                      title={`${opt.label} (${opt.detail})`}
                      className={`px-1.5 py-2 rounded-lg border text-center transition-colors cursor-pointer ${
                        selected
                          ? 'border-cyan-400/65 bg-cyan-500/18 text-cyan-100'
                          : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700 hover:text-white'
                      }`}
                    >
                      <div className="font-mono-tabular text-[11px] font-semibold">
                        {opt.value === 0 ? 'None' : opt.value}
                      </div>
                      <div className="text-[9px] text-slate-400 mt-0.5 truncate">
                        {opt.value === 0 ? '0 pts' : opt.detail}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Dataset Layers & Format Checkboxes */}
          <div className="space-y-2">
            <div className="text-[11px] font-medium text-slate-300">Included Datasets & Format</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className="flex items-start gap-2.5 px-3 py-2 rounded-lg border border-slate-800/90 bg-slate-950/55 hover:border-slate-700 cursor-pointer transition-colors">
                <input
                  type="checkbox"
                  checked={options.includeSceneCoordinates}
                  onChange={(e) =>
                    setOptions((prev) => ({ ...prev, includeSceneCoordinates: e.target.checked }))
                  }
                  className="mt-0.5 accent-cyan-400 cursor-pointer"
                />
                <div className="min-w-0">
                  <div className="text-xs font-medium text-slate-200">3D Scene Coordinates</div>
                  <div className="text-[10px] text-slate-400">
                    Include compressed viewport coordinates alongside physical AU vectors
                  </div>
                </div>
              </label>

              <label className="flex items-start gap-2.5 px-3 py-2 rounded-lg border border-slate-800/90 bg-slate-950/55 hover:border-slate-700 cursor-pointer transition-colors">
                <input
                  type="checkbox"
                  checked={options.includeMoons}
                  onChange={(e) =>
                    setOptions((prev) => ({ ...prev, includeMoons: e.target.checked }))
                  }
                  className="mt-0.5 accent-cyan-400 cursor-pointer"
                />
                <div className="min-w-0">
                  <div className="text-xs font-medium text-slate-200">Natural Satellites (Moons)</div>
                  <div className="text-[10px] text-slate-400">
                    Periods, instantaneous phases, Hill spheres & Roche limits
                  </div>
                </div>
              </label>

              <label className="flex items-start gap-2.5 px-3 py-2 rounded-lg border border-slate-800/90 bg-slate-950/55 hover:border-slate-700 cursor-pointer transition-colors">
                <input
                  type="checkbox"
                  checked={options.includeResonances}
                  onChange={(e) =>
                    setOptions((prev) => ({ ...prev, includeResonances: e.target.checked }))
                  }
                  className="mt-0.5 accent-cyan-400 cursor-pointer"
                />
                <div className="min-w-0">
                  <div className="text-xs font-medium text-slate-200">Mean-Motion Resonances</div>
                  <div className="text-[10px] text-slate-400">
                    Detected p:q harmonic period ratios and percentage deviations
                  </div>
                </div>
              </label>

              <label className="flex items-start gap-2.5 px-3 py-2 rounded-lg border border-slate-800/90 bg-slate-950/55 hover:border-slate-700 cursor-pointer transition-colors">
                <input
                  type="checkbox"
                  checked={options.includeLagrangeAndHalo}
                  onChange={(e) =>
                    setOptions((prev) => ({ ...prev, includeLagrangeAndHalo: e.target.checked }))
                  }
                  className="mt-0.5 accent-cyan-400 cursor-pointer"
                />
                <div className="min-w-0">
                  <div className="text-xs font-medium text-slate-200">CR3BP Lagrange & Halo Metrics</div>
                  <div className="text-[10px] text-slate-400">
                    L1–L5 equilibrium points, Jacobi constants & halo amplitudes
                  </div>
                </div>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-0.5">
              <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={options.prettyPrint}
                  onChange={(e) =>
                    setOptions((prev) => ({ ...prev, prettyPrint: e.target.checked }))
                  }
                  className="accent-cyan-400 cursor-pointer"
                />
                <span>Pretty-print JSON (2-space indentation)</span>
              </label>

              {onCaptureViewportSnapshot && (
                <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includePdfSnapshot}
                    onChange={(e) => setIncludePdfSnapshot(e.target.checked)}
                    className="accent-cyan-400 cursor-pointer"
                  />
                  <span>Embed labeled 3D viewport snapshot in PDF</span>
                </label>
              )}
            </div>
          </div>

          {/* Collapsible Raw JSON Preview */}
          <div className="rounded-lg border border-slate-800/90 bg-[#050811] overflow-hidden">
            <button
              type="button"
              onClick={() => setShowPreview((p) => !p)}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 border-b border-slate-800/80 bg-slate-950/80 text-xs text-slate-300 hover:text-white transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-1.5 font-medium">
                <Code2 className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
                <span>JSON Payload Preview</span>
              </span>
              <span className="font-mono-tabular text-[10px] text-slate-400">
                {showPreview ? 'Hide' : 'Show'} · {filename}
              </span>
            </button>
            {showPreview && (
              <pre className="p-3 text-[11px] leading-relaxed font-mono-tabular text-slate-300 max-h-52 overflow-auto orrery-scroll select-text">
                {previewSnippet}
              </pre>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-5 py-3.5 border-t border-slate-800 bg-slate-950/60 shrink-0">
          <div className="text-[11px] text-slate-400 font-mono-tabular truncate max-w-[260px] sm:max-w-[320px]">
            {filename}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopyJson}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                copySuccess
                  ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-200'
                  : 'border-slate-700/90 bg-slate-900 hover:bg-slate-800 text-slate-200'
              }`}
            >
              {copySuccess ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-slate-400" />
                  <span>Copy JSON</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleDownloadPdf}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                pdfSuccess
                  ? 'border-emerald-400/70 bg-emerald-500/25 text-emerald-100'
                  : 'border-amber-400/65 bg-amber-500/20 hover:bg-amber-500/30 text-amber-50'
              }`}
            >
              {pdfSuccess ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-300" />
                  <span>PDF Saved</span>
                </>
              ) : (
                <>
                  <FileText className="w-3.5 h-3.5 text-amber-300" />
                  <span>Download .pdf</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleDownload}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                downloadSuccess
                  ? 'border-emerald-400/70 bg-emerald-500/25 text-emerald-100'
                  : 'border-cyan-400/70 bg-cyan-500/25 hover:bg-cyan-500/35 text-cyan-50'
              }`}
            >
              {downloadSuccess ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-300" />
                  <span>Downloaded</span>
                </>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5 text-cyan-300" />
                  <span>Download .json</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
