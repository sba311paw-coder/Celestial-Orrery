import React, { useEffect, useRef, useState } from 'react';
import {
  DEFAULT_OVERLAY_TIMING,
  getOverlayPresenceClasses,
  OverlayPresencePhase,
  OverlaySlideDirection,
  prefersReducedMotionMedia,
  resolveNextPresencePhase,
} from '../data/overlayTransition';

export interface OverlayPresenceProps {
  /** Whether the overlay should currently be shown */
  show: boolean;
  /** Direction from which the overlay glides in and back out */
  direction?: OverlaySlideDirection;
  /** Exit duration in ms before cleanly unmounting cached children */
  exitDurationMs?: number;
  /** Smoothly collapse vertical stack height while exiting so sibling panels glide smoothly */
  collapseOnExit?: boolean;
  /** Optional className applied to the outer transition wrapper */
  className?: string;
  /** Children to display (cached automatically during exit so nullable props never flicker) */
  children: React.ReactNode;
}

/**
 * Compositor-driven entrance & exit presence container for HUD cards and
 * right-hand overlay panels. Preserves the last valid rendered snapshot during
 * exit transitions so panels driven by nullable selection state glide out
 * cleanly before unmounting, and honors `prefers-reduced-motion`.
 */
export const OverlayPresence: React.FC<OverlayPresenceProps> = ({
  show,
  direction = 'right',
  exitDurationMs = DEFAULT_OVERLAY_TIMING.exitDurationMs,
  collapseOnExit = false,
  className = '',
  children,
}) => {
  const [reducedMotion, setReducedMotion] = useState<boolean>(() => prefersReducedMotionMedia());
  const [phase, setPhase] = useState<OverlayPresencePhase>(() =>
    show ? (prefersReducedMotionMedia() ? 'entered' : 'entering') : 'unmounted'
  );

  // Cache the last non-null children while visible so exiting panels keep their visual state
  const cachedChildrenRef = useRef<React.ReactNode>(show ? children : null);
  if (show && children !== null && children !== undefined && children !== false) {
    cachedChildrenRef.current = children;
  }

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    setReducedMotion(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Synchronize phase whenever `show` or `reducedMotion` changes
  useEffect(() => {
    setPhase((prev) => resolveNextPresencePhase(prev, show, reducedMotion));
  }, [show, reducedMotion]);

  // Trigger double-rAF frame flip from 'entering' -> 'entered' so the browser paints the initial offset
  useEffect(() => {
    if (phase !== 'entering') return;
    let raf2 = 0;
    const raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        setPhase((cur) => (cur === 'entering' ? 'entered' : cur));
      });
    });
    return () => {
      window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
    };
  }, [phase]);

  // Complete exit lifecycle cleanly after exitDurationMs
  useEffect(() => {
    if (phase !== 'exiting') return;
    const delay = reducedMotion ? 0 : Math.max(0, exitDurationMs);
    const timer = window.setTimeout(() => {
      setPhase((cur) => (cur === 'exiting' ? 'unmounted' : cur));
      cachedChildrenRef.current = null;
    }, delay);
    return () => window.clearTimeout(timer);
  }, [phase, exitDurationMs, reducedMotion]);

  if (phase === 'unmounted') {
    return null;
  }

  const contentToRender = show ? children : cachedChildrenRef.current;
  if (contentToRender === null || contentToRender === undefined || contentToRender === false) {
    return null;
  }

  const { outerClassName, innerClassName } = getOverlayPresenceClasses(
    phase,
    direction,
    collapseOnExit
  );
  const isExiting = phase === 'exiting';

  if (collapseOnExit) {
    return (
      <div
        aria-hidden={isExiting || undefined}
        data-presence-phase={phase}
        className={`${outerClassName} ${isExiting ? 'pointer-events-none' : ''} ${className}`.trim()}
      >
        <div className="min-h-0 flex justify-end">
          <div className={innerClassName}>{contentToRender}</div>
        </div>
      </div>
    );
  }

  return (
    <div
      aria-hidden={isExiting || undefined}
      data-presence-phase={phase}
      className={`${innerClassName} ${isExiting ? 'pointer-events-none' : ''} ${className}`.trim()}
    >
      {contentToRender}
    </div>
  );
};
