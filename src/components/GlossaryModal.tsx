import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookMarked, ExternalLink, Search, X } from 'lucide-react';
import {
  ASTRONOMY_GLOSSARY_ENTRIES,
  filterGlossaryEntries,
  GLOSSARY_CATEGORIES,
  GlossaryCategoryId,
  GlossaryEntry,
} from '../data/astronomyGlossary';

interface GlossaryModalProps {
  isOpen: boolean;
  initialTermId?: string | null;
  onClose: () => void;
}

export const GlossaryModal: React.FC<GlossaryModalProps> = ({
  isOpen,
  initialTermId = null,
  onClose,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<GlossaryCategoryId>('all');
  const [selectedTermId, setSelectedTermId] = useState<string>(
    initialTermId ?? ASTRONOMY_GLOSSARY_ENTRIES[0].id
  );
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (initialTermId) {
      const exists = ASTRONOMY_GLOSSARY_ENTRIES.some((e) => e.id === initialTermId);
      if (exists) {
        setSelectedCategory('all');
        setSearchQuery('');
        setSelectedTermId(initialTermId);
      }
    }
  }, [isOpen, initialTermId]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const filteredEntries = useMemo(
    () => filterGlossaryEntries(ASTRONOMY_GLOSSARY_ENTRIES, searchQuery, selectedCategory),
    [searchQuery, selectedCategory]
  );

  const activeEntry: GlossaryEntry | null = useMemo(() => {
    const exact = filteredEntries.find((e) => e.id === selectedTermId);
    if (exact) return exact;
    return filteredEntries[0] ?? null;
  }, [filteredEntries, selectedTermId]);

  const entryById = useMemo(() => {
    const map = new Map<string, GlossaryEntry>();
    for (const item of ASTRONOMY_GLOSSARY_ENTRIES) {
      map.set(item.id, item);
    }
    return map;
  }, []);

  if (!isOpen) return null;

  const handleJumpRelated = (termId: string) => {
    setSelectedCategory('all');
    setSearchQuery('');
    setSelectedTermId(termId);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="astronomy-glossary-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-[#020409]/85 hud-modal-backdrop-enter"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-5xl h-[86dvh] max-h-[760px] flex flex-col rounded-xl border border-slate-700/90 bg-[#0a0f1c] text-slate-100 shadow-2xl overflow-hidden hud-modal-dialog-enter">
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-800/90 bg-[#070b14]">
          <div className="flex items-center gap-2.5 min-w-0">
            <BookMarked className="w-5 h-5 text-cyan-400 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h2
                id="astronomy-glossary-title"
                className="text-base sm:text-lg font-semibold text-white tracking-tight truncate"
              >
                Astronomy &amp; Astrophysics Glossary
              </h2>
              <p className="text-xs text-slate-400 truncate">
                {ASTRONOMY_GLOSSARY_ENTRIES.length} reference terms · Scientific explanations &amp;
                NASA / ESA / IAU / JPL documentation
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close glossary"
            className="p-2 rounded-lg border border-slate-800 bg-slate-900/70 text-slate-300 hover:text-white hover:border-slate-700 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search & Category Filter Strip */}
        <div className="px-5 py-3 border-b border-slate-800/90 bg-[#080c17] space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-800 bg-slate-950/90 focus-within:border-cyan-400/70 focus-within:ring-1 focus-within:ring-cyan-400/30 flex-1">
              <Search className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
              <input
                ref={searchInputRef}
                type="text"
                role="searchbox"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search terminology, symbols, or concepts (e.g. Lagrange, ESI, parsec, Schwarzschild)…"
                aria-label="Search glossary terms"
                className="bg-transparent text-xs sm:text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none w-full"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear glossary search"
                  className="p-0.5 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="font-mono-tabular text-xs text-slate-400 whitespace-nowrap shrink-0">
              Showing {filteredEntries.length} of {ASTRONOMY_GLOSSARY_ENTRIES.length}
            </div>
          </div>

          {/* Interactive Category Filter Buttons */}
          <div className="flex items-center gap-1 overflow-x-auto orrery-scroll pb-0.5">
            {GLOSSARY_CATEGORIES.map((cat) => {
              const isActive = selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/55'
                      : 'text-slate-300 border border-transparent hover:text-white hover:bg-slate-800/70'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Two-Column Directory & Detail Pane */}
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[300px_1fr] divide-y md:divide-y-0 md:divide-x divide-slate-800/90">
          {/* Left Term List */}
          <div className="overflow-y-auto orrery-scroll bg-[#070b14] divide-y divide-slate-800/60 max-h-56 md:max-h-none">
            {filteredEntries.length === 0 ? (
              <div className="p-6 text-center space-y-2">
                <p className="text-sm text-slate-300">No matching glossary terms.</p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedCategory('all');
                  }}
                  className="text-xs text-cyan-300 hover:text-cyan-200 underline underline-offset-2 cursor-pointer"
                >
                  Reset filters
                </button>
              </div>
            ) : (
              filteredEntries.map((entry) => {
                const isSelected = activeEntry?.id === entry.id;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => setSelectedTermId(entry.id)}
                    className={`w-full text-left px-4 py-3 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400/60 ${
                      isSelected
                        ? 'bg-cyan-500/14 text-white'
                        : 'text-slate-300 hover:bg-slate-800/50 hover:text-white'
                    }`}
                  >
                    <div className="text-xs font-semibold leading-snug">{entry.term}</div>
                    <div className="flex items-center gap-1.5 mt-1 text-[11px] text-slate-400">
                      <span className="truncate">{entry.categoryLabel}</span>
                      {entry.symbolOrUnit && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular text-slate-500 truncate">
                            {entry.symbolOrUnit}
                          </span>
                        </>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Right Detailed Explanation & Authoritative Links */}
          <div className="overflow-y-auto orrery-scroll p-5 sm:p-7">
            {activeEntry ? (
              <article className="max-w-2xl space-y-6">
                <header className="space-y-2 border-b border-slate-800/90 pb-4">
                  <div className="flex items-center flex-wrap gap-2 text-xs text-slate-400">
                    <span className="text-cyan-300 font-medium">{activeEntry.categoryLabel}</span>
                    {activeEntry.symbolOrUnit && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular text-slate-300">
                          {activeEntry.symbolOrUnit}
                        </span>
                      </>
                    )}
                  </div>
                  <h3 className="text-xl sm:text-2xl font-semibold text-white tracking-tight text-balance">
                    {activeEntry.term}
                  </h3>
                  <p className="text-sm sm:text-[15px] text-slate-200 leading-relaxed">
                    {activeEntry.shortDefinition}
                  </p>
                </header>

                <section className="space-y-2.5">
                  <h4 className="text-xs font-semibold text-slate-400 tracking-wide">
                    Scientific Explanation
                  </h4>
                  <p className="text-sm text-slate-300 leading-7">
                    {activeEntry.detailedExplanation}
                  </p>
                </section>

                {activeEntry.formulaOrBenchmark && (
                  <section className="space-y-1.5 border-t border-slate-800/80 pt-4">
                    <h4 className="text-xs font-semibold text-slate-400 tracking-wide">
                      Formula / Quantitative Benchmark
                    </h4>
                    <div className="font-mono-tabular text-xs sm:text-sm text-cyan-200 bg-slate-950/90 border border-slate-800 rounded-lg px-3.5 py-2.5">
                      {activeEntry.formulaOrBenchmark}
                    </div>
                  </section>
                )}

                {activeEntry.relatedTermIds.length > 0 && (
                  <section className="space-y-2 border-t border-slate-800/80 pt-4">
                    <h4 className="text-xs font-semibold text-slate-400 tracking-wide">
                      Related Terminology
                    </h4>
                    <div className="flex items-center flex-wrap gap-x-3 gap-y-1.5 text-xs">
                      {activeEntry.relatedTermIds.map((relId) => {
                        const related = entryById.get(relId);
                        if (!related) return null;
                        return (
                          <button
                            key={relId}
                            type="button"
                            onClick={() => handleJumpRelated(relId)}
                            className="text-cyan-300 hover:text-cyan-200 underline underline-offset-4 transition-colors cursor-pointer"
                          >
                            {related.term}
                          </button>
                        );
                      })}
                    </div>
                  </section>
                )}

                <section className="space-y-2.5 border-t border-slate-800/80 pt-4">
                  <h4 className="text-xs font-semibold text-slate-400 tracking-wide">
                    Authoritative Reference Links
                  </h4>
                  <ul className="space-y-2">
                    {activeEntry.resources.map((res) => (
                      <li key={res.url}>
                        <a
                          href={res.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="group flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg border border-slate-800 bg-slate-900/60 hover:border-cyan-500/50 hover:bg-slate-900 transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="text-xs sm:text-sm font-medium text-slate-100 group-hover:text-cyan-200 transition-colors truncate">
                              {res.label}
                            </div>
                            <div className="text-[11px] text-slate-400 truncate">
                              {res.organization} · {res.url.replace(/^https?:\/\//, '')}
                            </div>
                          </div>
                          <ExternalLink
                            className="w-3.5 h-3.5 text-slate-400 group-hover:text-cyan-300 shrink-0 transition-colors"
                            aria-hidden="true"
                          />
                        </a>
                      </li>
                    ))}
                  </ul>
                </section>
              </article>
            ) : (
              <div className="h-full flex items-center justify-center text-sm text-slate-400">
                Select a term from the glossary list to read its explanation and references.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
