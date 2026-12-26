import { RefObject, useEffect, useLayoutEffect, useState } from 'react';
import { getHudLayout, HudLayoutMode } from '../data/hudLayout';
import { prefersReducedMotionMedia } from '../data/overlayTransition';

export interface HudBarMetrics {
  hudTopPx: number;
  hudBottomPx: number;
  viewportWidth: number;
  viewportHeight: number;
  layoutMode: HudLayoutMode;
  reducedMotion: boolean;
}

interface UseHudBarMetricsOptions {
  topBarsRef: RefObject<HTMLElement | null>;
  dockWrapRef: RefObject<HTMLElement | null>;
  dockTabRef: RefObject<HTMLElement | null>;
  tickerRef: RefObject<HTMLElement | null>;
  dockCollapsed: boolean;
  surfaceWalkActive?: boolean;
}

const DEFAULT_HUD_TOP_DESKTOP = 94;
const DEFAULT_HUD_TOP_COMPACT = 128;
const DEFAULT_HUD_BOTTOM_EXPANDED = 160;
const DEFAULT_HUD_BOTTOM_COLLAPSED = 88;

/**
 * Height of the whole phone bottom bar. The measured dock sits inside a row that adds the
 * home-indicator inset and a border, and sheets must end above all of it.
 */
export function measurePhoneBottomBarPx(dockWrapEl: HTMLElement | null): number {
  const row = dockWrapEl?.closest<HTMLElement>('[data-testid="phone-bottom-row"]');
  return Math.ceil(row?.offsetHeight || dockWrapEl?.offsetHeight || 44);
}

/**
 * Calls onFound once the element exists. The phone's bottom dock is lazy-loaded, so it is often
 * not there yet when the bars are first measured.
 */
export function observeWhenMounted<T>(
  get: () => T | null,
  onFound: (el: T) => void,
  Observer: new (fn: () => void) => { observe: (node: never, options: object) => void; disconnect: () => void },
  root: object
): () => void {
  const now = get();
  if (now) {
    onFound(now);
    return () => {};
  }
  const watch = new Observer(() => {
    const el = get();
    if (!el) return;
    watch.disconnect();
    onFound(el);
  });
  watch.observe(root as never, { childList: true, subtree: true });
  return () => watch.disconnect();
}

/**
 * Observes the real rendered height of the top bars (header + breadcrumb bar)
 * and bottom bars (dock + event ticker) via ResizeObserver and publishes
 * `--hud-top` and `--hud-bottom` CSS custom properties on `document.documentElement`.
 */
export function useHudBarMetrics({
  topBarsRef,
  dockWrapRef,
  dockTabRef,
  tickerRef,
  dockCollapsed,
  surfaceWalkActive = false,
}: UseHudBarMetricsOptions): HudBarMetrics {
  const [metrics, setMetrics] = useState<HudBarMetrics>(() => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 900;
    return {
      hudTopPx: vw >= 1420 ? DEFAULT_HUD_TOP_DESKTOP : DEFAULT_HUD_TOP_COMPACT,
      hudBottomPx: dockCollapsed ? DEFAULT_HUD_BOTTOM_COLLAPSED : DEFAULT_HUD_BOTTOM_EXPANDED,
      viewportWidth: vw,
      viewportHeight: vh,
      layoutMode: getHudLayout(vw, vh).mode,
      reducedMotion: prefersReducedMotionMedia(),
    };
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => {
      setMetrics((prev) =>
        prev.reducedMotion === mq.matches ? prev : { ...prev, reducedMotion: mq.matches }
      );
    };
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useLayoutEffect(() => {
    if (typeof window === 'undefined') return;

    const measure = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const layoutMode = getHudLayout(vw, vh).mode;

      const isPhoneMode = layoutMode === 'phone-sheet';
      const topBarsEl = topBarsRef.current;
      const topBarsHeight = topBarsEl ? Math.ceil(topBarsEl.offsetHeight) : 0;
      const nextTop =
        topBarsHeight > 0
          ? topBarsHeight
          : isPhoneMode
            ? 44
            : vw >= 1420
              ? DEFAULT_HUD_TOP_DESKTOP
              : DEFAULT_HUD_TOP_COMPACT;

      const tickerEl = tickerRef.current;
      const dockWrapEl = dockWrapRef.current;
      const dockTabEl = dockTabRef.current;

      const tickerH = isPhoneMode ? 0 : tickerEl ? Math.ceil(tickerEl.offsetHeight) : 36;
      const collapsedTabH =
        dockTabEl && dockTabEl.offsetHeight > 0
          ? Math.ceil(dockTabEl.offsetHeight)
          : 44;
      const dockH = isPhoneMode
        ? measurePhoneBottomBarPx(dockWrapEl)
        : dockCollapsed
          ? collapsedTabH + 8
          : dockWrapEl
            ? Math.ceil(dockWrapEl.offsetHeight)
            : 116;

      const nextBottom = isPhoneMode ? dockH : tickerH + dockH + 8;

      const rootStyle = document.documentElement.style;
      const topCss = `${nextTop}px`;
      const bottomCss = `${nextBottom}px`;
      const tickerCss = `${tickerH}px`;
      const cssChanged =
        rootStyle.getPropertyValue('--hud-top') !== topCss ||
        rootStyle.getPropertyValue('--hud-bottom') !== bottomCss ||
        rootStyle.getPropertyValue('--hud-ticker-height') !== tickerCss;
      if (cssChanged) {
        rootStyle.setProperty('--hud-top', topCss);
        rootStyle.setProperty('--hud-bottom', bottomCss);
        rootStyle.setProperty('--hud-ticker-height', tickerCss);
        window.dispatchEvent(
          new CustomEvent('orrery:hud-metrics', {
            detail: { hudTopPx: nextTop, hudBottomPx: nextBottom, tickerHeightPx: tickerH },
          })
        );
      }

      setMetrics((prev) => {
        if (
          prev.hudTopPx === nextTop &&
          prev.hudBottomPx === nextBottom &&
          prev.viewportWidth === vw &&
          prev.viewportHeight === vh &&
          prev.layoutMode === layoutMode
        ) {
          return prev;
        }
        return {
          ...prev,
          hudTopPx: nextTop,
          hudBottomPx: nextBottom,
          viewportWidth: vw,
          viewportHeight: vh,
          layoutMode,
        };
      });
    };

    measure();

    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => measure()) : null;

    let stopWaiting = () => {};
    if (observer) {
      if (topBarsRef.current) observer.observe(topBarsRef.current);
      if (typeof MutationObserver !== 'undefined') {
        stopWaiting = observeWhenMounted(
          () => dockWrapRef.current,
          (dock) => observer.observe(dock), // observing reports its height straight away
          MutationObserver,
          document.body
        );
      }
      if (dockTabRef.current) observer.observe(dockTabRef.current);
      if (tickerRef.current) observer.observe(tickerRef.current);
    }

    window.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('resize', measure);
      stopWaiting();
      observer?.disconnect();
    };
  }, [topBarsRef, dockWrapRef, dockTabRef, tickerRef, dockCollapsed, surfaceWalkActive]);

  return metrics;
}
