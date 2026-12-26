import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Database,
  ExternalLink,
  Loader2,
  Orbit,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { ModalFrame, useIsCompactModalViewport, useIsPhoneModalWidth } from './ui/ModalFrame';
import { ExoplanetSystemSummary } from '../data/liveAstronomy';
import { StarSystemData } from '../data/systems';
import { OFFLINE_NOTICE_MESSAGE } from '../hooks/useOnlineStatus';
import { apiUrl } from '../utils/apiUrl';

export interface ExoplanetArchiveModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingSystemIds: Set<string>;
  importedSystems: StarSystemData[];
  onImportSystem: (summary: ExoplanetSystemSummary) => void;
  onSelectSystem: (systemId: string) => void;
  onRemoveImportedSystem: (systemId: string) => void;
}

const FEATURED_ARCHIVE_STARS = [
  'Proxima Cen',
  'TOI-700',
  'K2-18',
  'HR 8799',
  'LHS 1140',
  'Kepler-90',
  'HD 10180',
  'GJ 1002',
] as const;

export const ExoplanetArchiveModal: React.FC<ExoplanetArchiveModalProps> = ({
  isOpen,
  onClose,
  existingSystemIds,
  importedSystems,
  onImportSystem,
  onSelectSystem,
  onRemoveImportedSystem,
}) => {
  const isCompact = useIsCompactModalViewport();
  const isPhoneWidth = useIsPhoneModalWidth();
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<ExoplanetSystemSummary[]>([]);
  const [lastQuery, setLastQuery] = useState<string | null>(null);
  const [cachedResponse, setCachedResponse] = useState(false);

  const [confirmedCount, setConfirmedCount] = useState<number | null>(null);
  const [countIsLive, setCountIsLive] = useState<boolean>(false);

  // Fetch live confirmed exoplanet total from NASA Exoplanet Archive TAP on modal open,
  // preferring public/data/exoplanets/count.json before the hard-coded 6,128 baseline
  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    let apiResolved = false;

    fetch('/data/exoplanets/count.json')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { count?: unknown } | null) => {
        if (!active || apiResolved || !data) return;
        const staticCount = Number(data.count);
        if (Number.isFinite(staticCount) && staticCount > 5000) {
          setConfirmedCount(Math.round(staticCount));
          setCountIsLive(false);
        }
      })
      .catch(() => {
        // Fall through to hard-coded baseline if static file is unavailable
      });

    fetch(apiUrl('/api/exoplanets/count'))
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { count?: unknown; live?: boolean } | null) => {
        if (!active || !data) return;
        const apiCount = Number(data.count);
        if (!Number.isFinite(apiCount) || apiCount <= 5000) return;
        apiResolved = true;
        setConfirmedCount(Math.round(apiCount));
        setCountIsLive(Boolean(data.live));
      })
      .catch(() => {
        // Keep static snapshot count (or hard-coded baseline if static snapshot also failed)
      });

    return () => {
      active = false;
    };
  }, [isOpen]);

  const importedIdSet = useMemo(
    () => new Set(importedSystems.map((s) => s.id)),
    [importedSystems]
  );

  if (!isOpen) return null;

  const runSearch = async (rawTerm: string) => {
    const cleaned = rawTerm.trim();
    if (cleaned.length < 2 || loading) {
      if (cleaned.length < 2) {
        setError('Enter at least 2 characters for a host star name (e.g. Proxima Cen, TOI-700, K2-18).');
      }
      return;
    }

    setQuery(cleaned);
    setLoading(true);
    setError(null);

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setResults([]);
      setLastQuery(cleaned);
      setCachedResponse(false);
      setError(OFFLINE_NOTICE_MESSAGE);
      setLoading(false);
      return;
    }

    try {
      const params = new URLSearchParams({ q: cleaned });
      const res = await fetch(apiUrl(`/api/exoplanets/search?${params.toString()}`));
      const data = (await res.json().catch(() => null)) as {
        systems?: ExoplanetSystemSummary[];
        cached?: boolean;
        error?: string;
      } | null;

      if (!res.ok || !data || !Array.isArray(data.systems)) {
        setResults([]);
        setLastQuery(cleaned);
        setCachedResponse(false);
        setError(
          data?.error || 'Could not query the NASA Exoplanet Archive right now. Please try again.'
        );
        return;
      }

      setResults(data.systems);
      setLastQuery(cleaned);
      setCachedResponse(Boolean(data.cached));
    } catch {
      setResults([]);
      setLastQuery(cleaned);
      setCachedResponse(false);
      setError(
        typeof navigator !== 'undefined' && navigator.onLine === false
          ? OFFLINE_NOTICE_MESSAGE
          : 'Unable to reach the NASA Exoplanet Archive TAP service right now.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalFrame
      sheetId="exoplanetArchive"
      isOpen={isOpen}
      onClose={onClose}
      ariaLabel="NASA Exoplanet Archive Live Import"
      closeLabel="Close NASA Exoplanet Archive dialog"
      zIndexClass="z-50"
      backdropClassName="pointer-events-auto bg-[#020409]/85"
      desktopWidthClass="max-w-2xl"
      desktopHeightClass="max-h-[86dvh]"
      panelClassName="rounded-xl border border-slate-700/90 bg-[#0a0f1c] text-slate-100 shadow-2xl"
      headerClassName="px-5 py-3.5 border-b border-slate-800/90 bg-[#070b14]"
      icon={<Database className="w-4 h-4 text-cyan-400 shrink-0" aria-hidden="true" />}
      title={
        <h2 className="font-display text-base font-semibold text-white truncate">
          NASA Exoplanet Archive Live Import
        </h2>
      }
      description={
        <div className="text-xs text-slate-400 mt-0.5 font-mono-tabular">
          <span>
            {confirmedCount !== null
              ? `${confirmedCount.toLocaleString()} confirmed worlds`
              : '6,128+ confirmed worlds'}
          </span>
          <span aria-hidden="true"> · </span>
          <span>Caltech IPAC TAP (pscomppars)</span>
          {confirmedCount !== null && (
            <>
              <span aria-hidden="true"> · </span>
              <span className={countIsLive ? 'text-emerald-300' : 'text-slate-400'}>
                {countIsLive ? 'Live catalog' : 'Baseline count'}
              </span>
            </>
          )}
        </div>
      }
      headerActions={
        !isPhoneWidth ? (
          <a
            href="https://exoplanetarchive.ipac.caltech.edu/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[11px] text-cyan-300 hover:text-cyan-200 whitespace-nowrap"
          >
            <span>NASA Archive</span>
            <ExternalLink className="w-3 h-3" aria-hidden="true" />
          </a>
        ) : undefined
      }
      bodyScrollable={isCompact}
      bodyClassName={isCompact ? 'flex flex-col' : 'flex flex-col overflow-hidden'}
    >
        {/* Search Bar + Quick Featured Host Stars */}
        <div
          className={
            isCompact
              ? 'px-3.5 py-2.5 border-b border-slate-800/80 bg-[#080d18] space-y-2'
              : 'px-5 py-3.5 border-b border-slate-800/80 bg-[#080d18] space-y-2.5 shrink-0'
          }
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runSearch(query);
            }}
            className="flex items-center gap-2"
          >
            <div className="relative flex-1 min-w-0">
              <Search
                className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search host star (e.g. Proxima Cen, TOI-700, K2-18, Kepler-90)..."
                aria-label="Search NASA Exoplanet Archive host star"
                maxLength={48}
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-700/90 bg-[#050811] text-xs sm:text-sm text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-cyan-400"
              />
            </div>
            <button
              type="submit"
              disabled={loading || query.trim().length < 2}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-45 disabled:cursor-not-allowed text-slate-950 font-semibold text-xs sm:text-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {loading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
                  <span>Searching</span>
                </>
              ) : (
                <span>Search Archive</span>
              )}
            </button>
          </form>

          <div
            className={
              isCompact
                ? 'flex flex-nowrap items-center gap-1.5 overflow-x-auto orrery-scroll pb-0.5'
                : 'flex flex-wrap items-center gap-1.5'
            }
          >
            <span className="text-[11px] text-slate-400 mr-0.5 shrink-0">Featured:</span>
            {FEATURED_ARCHIVE_STARS.map((star) => (
              <button
                key={star}
                type="button"
                disabled={loading}
                onClick={() => void runSearch(star)}
                className="px-2 py-0.5 rounded border border-slate-800 bg-[#0a1020] hover:border-cyan-400/55 hover:text-cyan-100 disabled:opacity-50 text-[11px] font-mono-tabular text-slate-300 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {star}
              </button>
            ))}
          </div>
        </div>

        {/* Scrollable Content */}
        <div
          className={
            isCompact
              ? 'px-3.5 py-3 space-y-4'
              : 'flex-1 min-h-0 overflow-y-auto orrery-scroll px-5 py-4 space-y-4'
          }
        >
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-rose-500/45 bg-rose-950/35 px-3.5 py-2.5 text-xs text-rose-200"
            >
              {error}
            </div>
          )}

          {/* Imported Systems Section */}
          {importedSystems.length > 0 && (
            <section className="space-y-2">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span className="font-medium text-slate-300">
                  Imported NASA Systems ({importedSystems.length})
                </span>
                <span className="font-mono-tabular text-slate-400">Saved locally</span>
              </div>
              <div className="divide-y divide-slate-800/80 rounded-lg border border-slate-800/90 bg-[#070b14]">
                {importedSystems.map((sys) => (
                  <div
                    key={sys.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-white truncate">{sys.name}</div>
                      <div className="text-[11px] text-slate-400 font-mono-tabular truncate">
                        <span>{sys.planets.length} planets</span>
                        <span aria-hidden="true"> · </span>
                        <span>{sys.distanceLightYears.toFixed(1)} ly</span>
                        <span aria-hidden="true"> · </span>
                        <span>{sys.starTempK} K</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectSystem(sys.id);
                          onClose();
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-cyan-500/45 bg-cyan-500/12 hover:bg-cyan-500/22 text-[11px] font-medium text-cyan-100 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <span>Open</span>
                        <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveImportedSystem(sys.id)}
                        title={`Remove ${sys.name}`}
                        aria-label={`Remove ${sys.name}`}
                        className="p-1.5 rounded text-slate-400 hover:text-rose-300 hover:bg-slate-800/80 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Search Results */}
          {loading ? (
            <div className="py-10 flex flex-col items-center justify-center gap-2 text-slate-400">
              <Loader2 className="w-5 h-5 text-cyan-400 animate-spin" aria-hidden="true" />
              <div className="text-xs font-mono-tabular">
                Querying NASA Exoplanet Archive TAP for &ldquo;{query}&rdquo;...
              </div>
            </div>
          ) : results.length > 0 ? (
            <section className="space-y-3">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>
                  {results.length} matching planetary{' '}
                  {results.length === 1 ? 'system' : 'systems'} for &ldquo;{lastQuery}&rdquo;
                </span>
                {cachedResponse && <span className="font-mono-tabular text-slate-400">Cached</span>}
              </div>

              <div className="space-y-3">
                {results.map((sys) => {
                  const alreadyExists =
                    existingSystemIds.has(sys.systemId) || importedIdSet.has(sys.systemId);
                  return (
                    <article
                      key={sys.systemId}
                      className="rounded-lg border border-slate-800/90 bg-[#070b14] p-3.5 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="font-display text-sm font-semibold text-white">
                            {sys.hostname}
                          </h3>
                          <div className="text-[11px] text-slate-400 font-mono-tabular mt-0.5">
                            <span>{sys.spectralType}</span>
                            <span aria-hidden="true"> · </span>
                            <span>{sys.starTempK.toLocaleString()} K</span>
                            <span aria-hidden="true"> · </span>
                            <span>{sys.starMassSolar.toFixed(2)} M☉</span>
                            <span aria-hidden="true"> · </span>
                            <span>{sys.distanceLightYears.toFixed(1)} ly</span>
                            <span aria-hidden="true"> · </span>
                            <span className="text-cyan-300">
                              {sys.planetCount} {sys.planetCount === 1 ? 'planet' : 'planets'}
                            </span>
                          </div>
                        </div>

                        {alreadyExists ? (
                          <button
                            type="button"
                            onClick={() => {
                              onSelectSystem(sys.systemId);
                              onClose();
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-cyan-400/50 bg-cyan-500/15 hover:bg-cyan-500/25 text-xs font-medium text-cyan-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                          >
                            <Orbit className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>Switch to System</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onImportSystem(sys)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
                          >
                            <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>Import &amp; Simulate in 3D</span>
                          </button>
                        )}
                      </div>

                      {/* Planet List: compact cards below 640 px, table from 640 px up */}
                      {isPhoneWidth ? (
                        <div data-testid="archive-planet-cards" className="space-y-1.5 border-t border-slate-800/80 pt-2">
                          {sys.planets.map((pl) => (
                            <div
                              key={pl.name}
                              data-testid="archive-planet-card"
                              className="rounded-md border border-slate-800/80 bg-[#050912] px-2.5 py-2 space-y-1"
                            >
                              <div className="font-medium text-xs text-slate-100 truncate">
                                {pl.name}
                              </div>
                              <div className="grid grid-cols-3 gap-2 font-mono-tabular text-[11px] text-slate-300">
                                <span>
                                  {pl.orbitalPeriodDays >= 100
                                    ? `${pl.orbitalPeriodDays.toFixed(0)} d`
                                    : `${pl.orbitalPeriodDays.toFixed(2)} d`}
                                </span>
                                <span className="text-center">{pl.radiusEarth.toFixed(2)} R⊕</span>
                                <span className="text-right">{pl.eqTempK} K</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="overflow-x-auto border-t border-slate-800/80 pt-2">
                          <table className="w-full text-left font-mono-tabular text-[11px]">
                            <thead>
                              <tr className="text-caption-2 text-slate-400 border-b border-slate-800/70">
                                <th className="py-1 pr-2 font-medium">Planet</th>
                                <th className="py-1 px-2 font-medium text-right">Period</th>
                                <th className="py-1 px-2 font-medium text-right">a (AU)</th>
                                <th className="py-1 px-2 font-medium text-right">Radius</th>
                                <th className="py-1 pl-2 font-medium text-right">Teq</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-800/50">
                              {sys.planets.map((pl) => (
                                <tr key={pl.name} className="text-slate-300">
                                  <td className="py-1 pr-2 font-medium text-slate-100 whitespace-nowrap">
                                    {pl.name}
                                  </td>
                                  <td className="py-1 px-2 text-right whitespace-nowrap">
                                    {pl.orbitalPeriodDays >= 100
                                      ? `${pl.orbitalPeriodDays.toFixed(0)} d`
                                      : `${pl.orbitalPeriodDays.toFixed(2)} d`}
                                  </td>
                                  <td className="py-1 px-2 text-right whitespace-nowrap">
                                    {pl.semiMajorAxisAU.toFixed(3)}
                                  </td>
                                  <td className="py-1 px-2 text-right whitespace-nowrap">
                                    {pl.radiusEarth.toFixed(2)} R⊕
                                  </td>
                                  <td className="py-1 pl-2 text-right whitespace-nowrap">
                                    {pl.eqTempK} K
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          ) : lastQuery && !error ? (
            <div className="py-8 text-center space-y-1.5 border border-slate-800/80 rounded-lg bg-[#070b14]">
              <p className="text-xs font-medium text-slate-200">
                No confirmed systems matched &ldquo;{lastQuery}&rdquo;
              </p>
              <p className="text-[11px] text-slate-400">
                Try a host star catalog prefix such as Proxima Cen, TOI-700, K2-18, HR 8799, or Kepler-90.
              </p>
            </div>
          ) : (
            <div className="py-8 text-center space-y-2 border border-slate-800/80 rounded-lg bg-[#070b14] px-4">
              <Sparkles className="w-5 h-5 text-cyan-400/75 mx-auto" aria-hidden="true" />
              <p className="text-xs font-medium text-slate-200">
                Import any confirmed planetary system into the 3D Orrery
              </p>
              <p className="text-[11px] text-slate-400 max-w-md mx-auto leading-relaxed">
                Search live NASA Exoplanet Archive composite parameters (pscomppars) to synthesize
                a host star, Kopparapu habitable zone, and Keplerian planets directly in 3D.
              </p>
            </div>
          )}
        </div>
    </ModalFrame>
  );
};
