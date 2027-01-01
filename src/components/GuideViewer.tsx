import React, { useEffect, useRef } from 'react';

/**
 * The bundled user guide over the app, so the 3D view keeps its place.
 * Imports nothing beyond React: its chunk is precached for offline use.
 */
export function GuideViewer({ onClose }: { onClose: () => void }) {
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  const onKeyDown = useRef((e: KeyboardEvent) => {
    // Keeps the app's shortcuts off while the guide covers it.
    e.stopImmediatePropagation();
    if (e.key !== 'Escape') return;
    e.preventDefault();
    closeRef.current();
  }).current;

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    // Makes the app behind unreachable by Tab, Enter and screen readers.
    const root = rootRef.current;
    const behind = [...(root?.parentElement?.children ?? [])].filter(
      (el) => el !== root && !el.hasAttribute('inert')
    );
    behind.forEach((el) => el.setAttribute('inert', ''));
    closeButtonRef.current?.focus();
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      behind.forEach((el) => el.removeAttribute('inert'));
      // A menu row or walkthrough button that opened this is gone by now.
      const back =
        opener?.isConnected && opener !== document.body
          ? opener
          : document.querySelector<HTMLElement>('[data-menu-button]');
      back?.focus();
    };
  }, [onKeyDown]);

  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-label="User guide"
      className="fixed inset-0 z-[120] flex flex-col bg-[#05070d] pointer-events-auto"
      style={{
        paddingTop: 'env(safe-area-inset-top, 0px)',
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
        paddingLeft: 'env(safe-area-inset-left, 0px)',
        paddingRight: 'env(safe-area-inset-right, 0px)',
      }}
    >
      <div className="flex justify-end px-2 py-1 border-b border-slate-800">
        <button
          ref={closeButtonRef}
          type="button"
          onClick={onClose}
          className="min-h-[44px] min-w-[44px] px-4 rounded-lg border border-slate-600 bg-slate-900 text-sm font-semibold text-slate-100 hover:bg-slate-800 cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
        >
          Close
        </button>
      </div>
      {/* #app hides the page's "Back to Celestial Orrery" link, which would load the app in the frame. */}
      <iframe
        title="User guide"
        src="/guide.html#app"
        className="flex-1 w-full border-0"
        // Keys pressed inside the guide go to its own window.
        onLoad={(e) => e.currentTarget.contentWindow?.addEventListener('keydown', onKeyDown)}
      />
    </div>
  );
}
