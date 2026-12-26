import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, ExternalLink, Maximize2, X } from 'lucide-react';
import { apiUrl } from '../utils/apiUrl';
import { buildSpaceImageProxyUrl } from '../three/realSkySphere';
import { foldPhoneSheetsForSkyTap } from '../data/phoneSheetStack';
import { FOLDED_SHEET_BOTTOM, usePhoneSheet, SheetCloseButton } from './SheetFold';

export interface SpaceImageSearchResultItem {
  nasaId: string;
  title: string;
  thumbUrl: string;
  largeUrl: string;
  center: string | null;
  photographer: string | null;
  secondaryCreator: string | null;
  credit: string;
  dateCreated: string | null;
  sourcePageUrl: string;
}

interface SearchApiResponse {
  query: string;
  results: SpaceImageSearchResultItem[];
}

const sessionSearchCache = new Map<string, SpaceImageSearchResultItem[]>();

export interface GalaxyRealImagesStripProps {
  query: string;
  heading?: string;
}

function formatYear(dateCreated: string | null): string | null {
  if (!dateCreated) return null;
  const match = /^(\d{4})/.exec(dateCreated.trim());
  return match ? match[1] : null;
}

/**
 * Horizontal strip of real NASA Image Library photographs fetched through the
 * safe `/api/space-images/search` and `/api/space-image` routes.
 * Hides completely and quietly when offline or when no valid results return.
 */
export const GalaxyRealImagesStrip: React.FC<GalaxyRealImagesStripProps> = ({
  query,
  heading = 'Real images',
}) => {
  const normalizedQuery = query.trim();
  const [items, setItems] = useState<SpaceImageSearchResultItem[]>(
    () => sessionSearchCache.get(normalizedQuery.toLowerCase()) ?? []
  );
  const [brokenIds, setBrokenIds] = useState<Record<string, boolean>>({});
  const [activePreview, setActivePreview] = useState<SpaceImageSearchResultItem | null>(null);

  useEffect(() => {
    setBrokenIds({});
    if (!normalizedQuery) {
      setItems([]);
      return;
    }
    const cacheKey = normalizedQuery.toLowerCase();
    const cached = sessionSearchCache.get(cacheKey);
    if (cached) {
      setItems(cached);
      return;
    }

    const controller = new AbortController();
    fetch(apiUrl(`/api/space-images/search?q=${encodeURIComponent(normalizedQuery)}`), {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    })
      .then((res) => {
        if (!res.ok) return null;
        return res.json() as Promise<SearchApiResponse>;
      })
      .then((payload) => {
        if (controller.signal.aborted) return;
        const list = Array.isArray(payload?.results) ? payload.results : [];
        sessionSearchCache.set(cacheKey, list);
        setItems(list);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setItems([]);
        }
      });

    return () => controller.abort();
  }, [normalizedQuery]);

  const sheet = usePhoneSheet({ id: 'galleryViewer', open: activePreview !== null, onClose: () => setActivePreview(null) });

  useEffect(() => {
    if (!activePreview) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActivePreview(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activePreview]);

  const visibleItems = items.filter((item) => !brokenIds[item.nasaId]);
  if (visibleItems.length === 0) {
    return null;
  }

  return (
    <>
      <div className="rounded-lg border border-slate-800/80 bg-[#060a14] p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Camera className="w-3 h-3 text-cyan-300 shrink-0" aria-hidden="true" />
            <span className="text-caption-2 font-semibold uppercase tracking-wider text-slate-200 truncate">
              {heading}
            </span>
          </div>
          <span className="text-caption-2 font-mono-tabular text-slate-400 shrink-0">
            NASA Image Library · {visibleItems.length}
          </span>
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1 orrery-scroll">
          {visibleItems.map((item) => {
            const year = formatYear(item.dateCreated);
            return (
              <div
                key={item.nasaId}
                className="w-40 shrink-0 rounded-md border border-slate-800/90 bg-[#0a101f] overflow-hidden flex flex-col"
              >
                <button
                  type="button"
                  onClick={() => setActivePreview(item)}
                  className="group relative h-24 w-full bg-black overflow-hidden text-left cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400"
                  aria-label={`View larger NASA image: ${item.title}`}
                >
                  <img
                    src={buildSpaceImageProxyUrl(item.thumbUrl)}
                    alt={item.title}
                    loading="lazy"
                    decoding="async"
                    onError={() =>
                      setBrokenIds((prev) => ({ ...prev, [item.nasaId]: true }))
                    }
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                  <span className="absolute top-1.5 right-1.5 rounded bg-black/75 border border-white/15 p-1 text-slate-200 opacity-80 group-hover:opacity-100">
                    <Maximize2 className="w-2.5 h-2.5" aria-hidden="true" />
                  </span>
                </button>
                <div className="p-1.5 flex-1 flex flex-col justify-between gap-1">
                  <div
                    className="text-caption-2 font-medium text-slate-200 leading-snug line-clamp-2"
                    title={item.title}
                  >
                    {item.title}
                  </div>
                  <div className="space-y-0.5">
                    <div
                      className="text-caption-2 text-slate-400 truncate"
                      title={item.credit}
                    >
                      Credit: {item.credit}
                      {year ? ` (${year})` : ''}
                    </div>
                    <a
                      href={item.sourcePageUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-caption-2 text-cyan-300/90 hover:text-cyan-200 transition-colors"
                    >
                      <span>Source page</span>
                      <ExternalLink className="w-2.5 h-2.5" aria-hidden="true" />
                    </a>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {activePreview &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            {...sheet.rootProps}
            style={sheet.isPhone ? { bottom: FOLDED_SHEET_BOTTOM, paddingBottom: 0, ...sheet.style } : undefined}
            role="dialog"
            aria-modal="true"
            aria-label={activePreview.title}
            className="fixed inset-0 z-[130] flex flex-col bg-[#03050a]/96 text-slate-100 pt-[calc(1rem+env(safe-area-inset-top,0px))] pb-[calc(1rem+env(safe-area-inset-bottom,0px))] pl-[calc(1rem+env(safe-area-inset-left,0px))] pr-[calc(1rem+env(safe-area-inset-right,0px))]"
            onClick={(e) => {
              if (e.target !== e.currentTarget) return;
              if (sheet.isPhone) foldPhoneSheetsForSkyTap();
              else setActivePreview(null);
            }}
          >
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/10">
              <div className="min-w-0">
                <div className="text-caption-2 font-mono-tabular uppercase tracking-wider text-cyan-300">
                  Real Photograph · NASA Image Library ({activePreview.nasaId})
                </div>
                <h3 className="text-sm font-semibold text-white truncate">
                  {activePreview.title}
                </h3>
              </div>
              {sheet.foldButton}
              <SheetCloseButton
                type="button"
                onClick={() => setActivePreview(null)}
                aria-label="Close photograph viewer"
                className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center gap-1 rounded-md border border-white/15 bg-white/[0.06] px-2.5 py-1.5 text-xs text-slate-200 hover:bg-white/[0.12] cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
                <span>Close</span>
              </SheetCloseButton>
            </div>
            <div className="flex-1 min-h-0 flex items-center justify-center py-4 overflow-hidden">
              <img
                src={buildSpaceImageProxyUrl(activePreview.largeUrl)}
                alt={activePreview.title}
                className="max-h-full max-w-full object-contain rounded"
                onError={(e) => {
                  const target = e.currentTarget;
                  const fallback = buildSpaceImageProxyUrl(activePreview.thumbUrl);
                  if (target.src !== fallback) {
                    target.src = fallback;
                  }
                }}
              />
            </div>
            <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
              <span>
                Credit: <strong className="text-slate-100">{activePreview.credit}</strong>
                {activePreview.dateCreated ? ` · ${activePreview.dateCreated.slice(0, 10)}` : ''}
              </span>
              <a
                href={activePreview.sourcePageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-md border border-cyan-400/35 bg-cyan-500/15 px-3 py-1 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25"
              >
                <span>Open NASA source page</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>,
          document.body
        )}
      {sheet.foldedBar}
    </>
  );
};
