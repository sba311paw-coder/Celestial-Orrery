import React, { useEffect, useRef, useState } from 'react';
import { getWalkthroughSteps } from '../data/walkthrough';

const BUTTON =
  'min-h-[44px] min-w-[44px] px-4 rounded-lg text-sm font-semibold cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300';
const PRIMARY = `${BUTTON} bg-cyan-400 text-black hover:bg-cyan-300`;
const SECONDARY = `${BUTTON} border border-slate-600 bg-slate-900 text-slate-100 hover:bg-slate-800`;

export function FirstVisitWalkthrough({
  isPhone,
  onClose,
  onOpenGuide,
}: {
  isPhone: boolean;
  /** Skip, Escape or Start exploring. */
  onClose: () => void;
  onOpenGuide: () => void;
}) {
  const [step, setStep] = useState(0);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const steps = getWalkthroughSteps(isPhone);
  const last = step === steps.length - 1;

  // The heading takes focus on each step, so screen readers read it out.
  const titleRef = useRef<HTMLHeadingElement | null>(null);
  useEffect(() => titleRef.current?.focus(), [step]);

  // Closing would otherwise drop keyboard focus on the page body.
  useEffect(() => () => document.querySelector<HTMLElement>('[data-menu-button]')?.focus(), []);

  // Capture phase on window: the app's own shortcuts never see a key while this is open.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      e.stopImmediatePropagation();
      if (e.key === 'Escape') {
        e.preventDefault();
        closeRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      // Moved by hand: Safari does not Tab to buttons.
      e.preventDefault();
      const buttons = [...(dialogRef.current?.querySelectorAll('button') ?? [])];
      const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
      const next = at < 0 ? (e.shiftKey ? -1 : 0) : at + (e.shiftKey ? -1 : 1);
      buttons.at(next % buttons.length)?.focus();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);

  return (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center bg-black/55 pointer-events-auto"
      style={{
        padding:
          'max(12px, env(safe-area-inset-top, 0px)) max(12px, env(safe-area-inset-right, 0px)) max(12px, env(safe-area-inset-bottom, 0px)) max(12px, env(safe-area-inset-left, 0px))',
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Walkthrough"
        className="w-full max-w-[420px] max-h-full overflow-y-auto overscroll-contain rounded-2xl border border-slate-700 bg-[#0a0f1c]/98 text-slate-100 shadow-2xl p-4"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-slate-300">
            Step {step + 1} of {steps.length}
          </span>
          <button type="button" onClick={onClose} className={SECONDARY}>
            Skip
          </button>
        </div>
        <h2 ref={titleRef} tabIndex={-1} className="font-display text-lg font-semibold text-white mt-2 outline-none">
          {steps[step].title}
        </h2>
        <p className="mt-1 text-[15px] leading-relaxed text-slate-200">{steps[step].body}</p>
        <div className="flex justify-center gap-2 mt-3" aria-hidden="true">
          {steps.map((s, i) => (
            <span
              key={s.title}
              data-testid="walkthrough-dot"
              className={`h-2 w-2 rounded-full ${i === step ? 'bg-cyan-300' : 'bg-slate-600'}`}
            />
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 mt-3">
          {step > 0 ? (
            <button type="button" onClick={() => setStep(step - 1)} className={SECONDARY}>
              Back
            </button>
          ) : (
            <span />
          )}
          {last ? (
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" onClick={onOpenGuide} className={SECONDARY}>
                See the full guide
              </button>
              <button type="button" onClick={onClose} className={PRIMARY}>
                Start exploring
              </button>
            </div>
          ) : (
            <button type="button" onClick={() => setStep(step + 1)} className={PRIMARY}>
              Next
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
