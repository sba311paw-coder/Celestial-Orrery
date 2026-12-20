import { ArrowLeft, EyeOff, FastForward, Filter, Info, Search, SlidersHorizontal, X } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';
import { isAppPhone } from './appPhone';

const BAR_BUTTON =
  'hud-touch-target flex items-center justify-center px-2.5 py-1.5 rounded-lg border border-slate-800/90 bg-[#0a0f1c]/95 text-cyan-300 hover:text-cyan-200 transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60';

export function AppSearchButton({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  if (!isAppPhone()) return null;
  return (
    <button
      type="button"
      data-app-search-keep=""
      onClick={onToggle}
      aria-expanded={open}
      aria-label="Search and star systems"
      className={BAR_BUTTON}
    >
      <Search className="w-3.5 h-3.5 shrink-0" />
    </button>
  );
}

/** Taps inside these leave the panel open: its own parts and the menus it opens elsewhere. */
const KEEP_OPEN =
  '[data-app-search-keep], #celestial-search-results, [role="menu"], [role="listbox"], [role="dialog"]';

/**
 * Holds the search box, system strip and path. It stays mounted while closed so
 * the strip keeps its measurements. Anywhere but the app phone it adds no markup.
 */
export function AppSearchPanel({
  open,
  onClose,
  children,
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const appPhone = isAppPhone();

  useEffect(() => {
    if (!appPhone || !open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!(event.target as Element | null)?.closest?.(KEEP_OPEN)) onClose();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [appPhone, open, onClose]);

  if (!appPhone) return <>{children}</>;
  return (
    <div data-app-search-keep="" className={open ? 'flex flex-col gap-1.5' : 'hidden'}>
      <button
        type="button"
        onClick={onClose}
        aria-label="Close search"
        className={`pointer-events-auto self-end ${BAR_BUTTON}`}
      >
        <X className="w-3.5 h-3.5" />
      </button>
      {children}
    </div>
  );
}

export function AppBackArrow({ away, onBack }: { away: boolean; onBack: () => void }) {
  if (!isAppPhone() || !away) return null;
  return (
    <button type="button" onClick={onBack} aria-label="Back" className={`pointer-events-auto ${BAR_BUTTON}`}>
      <ArrowLeft className="w-4 h-4" />
    </button>
  );
}

export type AppEventList = 'all' | 'transits-eclipses';

export function AppToolsSection({
  onShowEvents,
  onFastForward,
  onShowInfo,
  onToggleControls,
  onHideHud,
  controlsShown,
}: {
  onShowEvents: (list: AppEventList) => void;
  onFastForward: () => void;
  onShowInfo: () => void;
  onToggleControls: () => void;
  onHideHud: () => void;
  controlsShown: boolean;
}) {
  if (!isAppPhone()) return null;
  const items = [
    { label: 'Upcoming Events: All', icon: Filter, onClick: () => onShowEvents('all') },
    {
      label: 'Upcoming Events: Transits & Eclipses',
      icon: Filter,
      onClick: () => onShowEvents('transits-eclipses'),
    },
    { label: 'Fast Forward to Next Event', icon: FastForward, onClick: onFastForward },
    { label: 'Info Panel', icon: Info, onClick: onShowInfo },
    {
      label: controlsShown ? 'Hide Simulation Controls' : 'Show Simulation Controls',
      icon: SlidersHorizontal,
      onClick: onToggleControls,
    },
    { label: 'Hide HUD', icon: EyeOff, onClick: onHideHud },
  ];
  return (
    <div className="p-2.5 border-b border-slate-800/80 space-y-1">
      {items.map(({ label, icon: Icon, onClick }) => (
        <button
          key={label}
          type="button"
          role="menuitem"
          onClick={onClick}
          className="hud-touch-target w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-left text-slate-200 hover:bg-slate-800/80 hover:text-white transition-colors cursor-pointer"
        >
          <Icon className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
          <span>{label}</span>
        </button>
      ))}
    </div>
  );
}
