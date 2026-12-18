import React, { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { HUD_PHONE_MAX_WIDTH, isShortViewport } from '../../data/hudLayout';

// Shared module-level stacks for nested modals (scroll lock + topmost Escape dismissal)
let scrollLockCount = 0;
let savedBodyOverflow = '';
let savedHtmlOverflow = '';
const activeModalStack: symbol[] = [];

export function isCompactModalViewport(widthPx: number, heightPx?: number): boolean {
  return widthPx <= HUD_PHONE_MAX_WIDTH || isShortViewport(heightPx);
}

function readCompactModalViewport(): boolean {
  if (typeof window === 'undefined') return false;
  return isCompactModalViewport(window.innerWidth, window.innerHeight);
}

function readPhoneModalWidth(): boolean {
  if (typeof window === 'undefined') return false;
  return window.innerWidth <= HUD_PHONE_MAX_WIDTH;
}

export function useIsCompactModalViewport(): boolean {
  const [compact, setCompact] = useState<boolean>(readCompactModalViewport);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
    const update = () => setCompact(readCompactModalViewport());
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  return compact;
}

export function useIsPhoneModalWidth(): boolean {
  const [isPhone, setIsPhone] = useState<boolean>(readPhoneModalWidth);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
    const update = () => setIsPhone(readPhoneModalWidth());
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  return isPhone;
}

function acquireModalScrollLock(): () => void {
  if (typeof document === 'undefined') return () => {};
  if (scrollLockCount === 0) {
    savedBodyOverflow = document.body.style.overflow;
    savedHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
  }
  scrollLockCount += 1;
  return () => {
    scrollLockCount = Math.max(0, scrollLockCount - 1);
    if (scrollLockCount === 0) {
      document.body.style.overflow = savedBodyOverflow;
      document.documentElement.style.overflow = savedHtmlOverflow;
    }
  };
}

export interface ModalFrameProps {
  isOpen?: boolean;
  onClose: () => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  ariaLabel?: string;
  closeLabel?: string;
  closeText?: string;
  zIndexClass?: string;
  backdropClassName?: string;
  panelClassName?: string;
  desktopWidthClass?: string;
  desktopHeightClass?: string;
  headerClassName?: string;
  headerActions?: React.ReactNode;
  bodyClassName?: string;
  bodyScrollable?: boolean;
  bodyRef?: React.Ref<HTMLDivElement>;
  footer?: React.ReactNode;
  compactViewport?: boolean;
  children: React.ReactNode;
}

export const ModalFrame: React.FC<ModalFrameProps> = ({
  isOpen = true,
  onClose,
  title,
  description,
  subtitle,
  icon,
  ariaLabel,
  closeLabel = 'Close window',
  closeText,
  zIndexClass = 'z-50',
  backdropClassName = 'bg-[#020409]/85',
  panelClassName = 'rounded-xl border border-slate-800 bg-[#0a0f1c] text-slate-100 shadow-2xl',
  desktopWidthClass = 'max-w-2xl',
  desktopHeightClass = 'max-h-[90dvh]',
  headerClassName = 'border-b border-slate-800 bg-[#070b14] px-4 sm:px-5 py-3',
  headerActions,
  bodyClassName = 'px-4 sm:px-5 py-4 space-y-4',
  bodyScrollable = true,
  bodyRef,
  footer,
  compactViewport,
  children,
}) => {
  const titleId = useId();
  const aboutId = useId();
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const detectedCompact = useIsCompactModalViewport();
  const isCompact = compactViewport ?? detectedCompact;
  const [aboutOpen, setAboutOpen] = useState(false);

  const resolvedDescription = description ?? subtitle;

  useEffect(() => {
    if (!isOpen) {
      setAboutOpen(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    const modalToken = Symbol('ModalFrame');
    activeModalStack.push(modalToken);
    const releaseLock = acquireModalScrollLock();
    const prevFocused =
      typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;

    // Move focus to the close button so Escape / Enter / screen readers start cleanly at top
    const focusTimer = window.requestAnimationFrame(() => {
      closeButtonRef.current?.focus({ preventScroll: true });
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (activeModalStack[activeModalStack.length - 1] !== modalToken) return;
      event.preventDefault();
      event.stopPropagation();
      onCloseRef.current();
    };

    window.addEventListener('keydown', handleKeyDown, true);

    return () => {
      window.cancelAnimationFrame(focusTimer);
      window.removeEventListener('keydown', handleKeyDown, true);
      const idx = activeModalStack.lastIndexOf(modalToken);
      if (idx !== -1) activeModalStack.splice(idx, 1);
      releaseLock();
      if (prevFocused && typeof prevFocused.focus === 'function' && prevFocused.isConnected) {
        prevFocused.focus({ preventScroll: true });
      }
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const effectiveBodyScrollable = isCompact ? true : bodyScrollable;
  const compactBodyClass = isCompact
    ? bodyScrollable
      ? bodyClassName
      : 'flex flex-col'
    : bodyClassName;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
      aria-labelledby={ariaLabel ? undefined : titleId}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      className={`fixed inset-0 ${zIndexClass} flex items-center justify-center ${backdropClassName} hud-modal-backdrop hud-modal-backdrop-enter`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative w-full ${desktopWidthClass} ${desktopHeightClass} flex flex-col overflow-hidden hud-modal-panel ${panelClassName}`}
      >
        {/* Sticky Modal Header: single-row icon + truncated title + close button on phones/short screens */}
        <header
          data-modal-header-mode={isCompact ? 'compact' : 'desktop'}
          className={`sticky top-0 z-10 shrink-0 flex items-center justify-between gap-2.5 ${
            isCompact ? 'flex-nowrap hud-modal-header-compact' : 'flex-wrap'
          } ${headerClassName}`}
        >
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            {icon && <div className="shrink-0">{icon}</div>}
            <div className="min-w-0 flex-1">
              <div id={titleId} className="min-w-0 truncate">
                {title}
              </div>
              {!isCompact && resolvedDescription && (
                <div className="min-w-0">{resolvedDescription}</div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!isCompact && headerActions}
            <button
              ref={closeButtonRef}
              type="button"
              onClick={onClose}
              aria-label={closeLabel}
              className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center gap-1.5 px-2.5 rounded-lg border border-slate-700/90 bg-slate-900/90 hover:bg-slate-800 text-slate-300 hover:text-white transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70"
            >
              <X className="w-4 h-4 shrink-0" aria-hidden="true" />
              {!isCompact && closeText && <span className="text-xs font-medium">{closeText}</span>}
            </button>
          </div>
        </header>

        {/* Scrollable Modal Body */}
        <div
          ref={bodyRef}
          className={`flex-1 min-h-0 ${
            effectiveBodyScrollable ? 'overflow-y-auto overflow-x-hidden orrery-scroll' : ''
          } ${compactBodyClass}`}
        >
          {/* Phone/short mode: folded description + sideways-scrolling actions row scroll away with content */}
          {isCompact && resolvedDescription && (
            <div
              data-modal-description-folded={!aboutOpen ? 'true' : 'false'}
              className="shrink-0 border-b border-slate-800/80 bg-[#070b14] px-3.5 py-2"
            >
              <div className="flex items-center justify-between gap-2 min-w-0">
                <div className="min-w-0 flex-1 text-xs text-slate-400 truncate [&>*]:truncate [&>*]:inline">
                  {resolvedDescription}
                </div>
                <button
                  type="button"
                  aria-expanded={aboutOpen}
                  aria-controls={aboutId}
                  onClick={() => setAboutOpen((open) => !open)}
                  className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-700/80 bg-slate-900/80 hover:bg-slate-800 text-[11px] font-medium text-cyan-200 cursor-pointer"
                >
                  <span>About</span>
                  <ChevronDown
                    className={`w-3 h-3 hud-modal-about-chevron ${aboutOpen ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </button>
              </div>
              <div
                id={aboutId}
                className={`hud-modal-about-drawer ${
                  aboutOpen ? 'hud-modal-about-drawer-open' : 'hud-modal-about-drawer-closed'
                }`}
              >
                <div className="hud-modal-about-drawer-inner">
                  <div className="pt-2 text-xs text-slate-300 leading-relaxed">
                    {resolvedDescription}
                  </div>
                </div>
              </div>
            </div>
          )}

          {isCompact && headerActions && (
            <div className="shrink-0 flex flex-nowrap items-center gap-2 overflow-x-auto orrery-scroll px-3.5 py-2 border-b border-slate-800/80 bg-[#070b14]">
              {headerActions}
            </div>
          )}

          {children}
        </div>

        {footer && <div className="shrink-0">{footer}</div>}
      </div>
    </div>
  );
};

