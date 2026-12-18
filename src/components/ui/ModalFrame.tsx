import React, { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';

// Shared module-level stacks for nested modals (scroll lock + topmost Escape dismissal)
let scrollLockCount = 0;
let savedBodyOverflow = '';
let savedHtmlOverflow = '';
const activeModalStack: symbol[] = [];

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
  children: React.ReactNode;
}

export const ModalFrame: React.FC<ModalFrameProps> = ({
  isOpen = true,
  onClose,
  title,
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
  children,
}) => {
  const titleId = useId();
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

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
        {/* Sticky Modal Header */}
        <header
          className={`sticky top-0 z-10 shrink-0 flex flex-wrap items-center justify-between gap-2.5 ${headerClassName}`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {icon && <div className="shrink-0">{icon}</div>}
            <div className="min-w-0">
              <div id={titleId} className="min-w-0">
                {title}
              </div>
              {subtitle && <div className="min-w-0">{subtitle}</div>}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {headerActions}
            <button
              ref={closeButtonRef}
              type="button"
              onClick={onClose}
              aria-label={closeLabel}
              className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center gap-1.5 px-2.5 rounded-lg border border-slate-700/90 bg-slate-900/90 hover:bg-slate-800 text-slate-300 hover:text-white transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70"
            >
              <X className="w-4 h-4 shrink-0" aria-hidden="true" />
              {closeText && <span className="text-xs font-medium">{closeText}</span>}
            </button>
          </div>
        </header>

        {/* Scrollable Modal Body */}
        <div
          ref={bodyRef}
          className={`flex-1 min-h-0 ${
            bodyScrollable ? 'overflow-y-auto overflow-x-hidden orrery-scroll' : ''
          } ${bodyClassName}`}
        >
          {children}
        </div>

        {footer && <div className="shrink-0">{footer}</div>}
      </div>
    </div>
  );
};
