/**
 * Gentle idle prefetching for frequently used Go to / Time / View / Layers / Tools chunks.
 *
 * Strictly skips prefetching when the user has Save-Data enabled or is on a slow
 * connection (`slow-2g`, `2g`, `3g`), and never prefetches PDF export, QR share,
 * or galaxy explorer chunks.
 */

interface NetworkInformationLike {
  saveData?: boolean;
  effectiveType?: string;
}

type IdleHandle = {
  id: number;
  usedRic: boolean;
};

const SLOW_EFFECTIVE_TYPES = new Set(['slow-2g', '2g', '3g']);

export function shouldAllowIdlePrefetch(
  connection?: NetworkInformationLike | null
): boolean {
  const conn =
    connection !== undefined
      ? connection
      : typeof navigator !== 'undefined'
        ? ((navigator as Navigator & { connection?: NetworkInformationLike }).connection ?? null)
        : null;
  if (!conn) return true;
  if (conn.saveData === true) return false;
  if (conn.effectiveType && SLOW_EFFECTIVE_TYPES.has(conn.effectiveType.toLowerCase())) {
    return false;
  }
  return true;
}

export const IDLE_PREFETCH_LOADERS: ReadonlyArray<{
  key: string;
  load: () => Promise<unknown>;
}> = [
  { key: 'dock-controls', load: () => import('../components/BottomControlDock') },
  { key: 'tools-comparison', load: () => import('../components/SystemComparisonModal') },
  { key: 'tools-notes', load: () => import('../components/SolarSystemNotesModal') },
  { key: 'tools-glossary', load: () => import('../components/GlossaryModal') },
  { key: 'tools-shortcuts', load: () => import('../components/KeyboardShortcutsModal') },
  { key: 'layers-custom-orbits', load: () => import('../components/CustomBodiesPanel') },
  // Fetched early so the service worker holds them when the website or Android app is offline.
  { key: 'menu-guide', load: () => import('../components/GuideViewer') },
  { key: 'menu-walkthrough', load: () => import('../components/FirstVisitWalkthrough') },
];

export function scheduleIdleMenuPrefetch(
  loaders: ReadonlyArray<{ key: string; load: () => Promise<unknown> }> = IDLE_PREFETCH_LOADERS,
  initialDelayMs = 1500
): () => void {
  if (typeof window === 'undefined' || !shouldAllowIdlePrefetch()) {
    return () => {};
  }

  const win = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    cancelIdleCallback?: (id: number) => void;
  };

  let cancelled = false;
  let timerId: number | null = null;
  let idleHandle: IdleHandle | null = null;
  let index = 0;

  const clearScheduled = () => {
    if (timerId !== null) {
      window.clearTimeout(timerId);
      timerId = null;
    }
    if (idleHandle !== null) {
      if (idleHandle.usedRic && typeof win.cancelIdleCallback === 'function') {
        win.cancelIdleCallback(idleHandle.id);
      } else {
        window.clearTimeout(idleHandle.id);
      }
      idleHandle = null;
    }
  };

  const scheduleNext = () => {
    if (cancelled || index >= loaders.length || !shouldAllowIdlePrefetch()) return;
    const entry = loaders[index++];
    const run = () => {
      idleHandle = null;
      if (cancelled || !shouldAllowIdlePrefetch()) return;
      Promise.resolve()
        .then(() => entry.load())
        .catch(() => {
          // Swallow transient prefetch failures; real open will retry cleanly.
        })
        .finally(() => {
          if (!cancelled && index < loaders.length) {
            timerId = window.setTimeout(scheduleNext, 350);
          }
        });
    };

    if (typeof win.requestIdleCallback === 'function') {
      idleHandle = {
        id: win.requestIdleCallback(run, { timeout: 2500 }),
        usedRic: true,
      };
    } else {
      idleHandle = {
        id: window.setTimeout(run, 400),
        usedRic: false,
      };
    }
  };

  timerId = window.setTimeout(scheduleNext, initialDelayMs);

  return () => {
    cancelled = true;
    clearScheduled();
  };
}
