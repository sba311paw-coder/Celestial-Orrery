import { BOOT_LOADER_ERROR_MESSAGE, failBootLoader } from './bootLoader';

export const APP_CACHE_PREFIX = 'celestial-orrery-';
export const BOOT_RECOVERY_STORAGE_KEY = 'celestial-orrery-boot-recovery-attempted';
export const BOOT_WATCHDOG_MS = 15_000;
export const BOOT_RECOVERY_SCREEN_ID = 'boot-recovery-error';

let appBooted = false;
let recoveryInFlight = false;

export function isAppBooted(): boolean {
  return appBooted;
}

export function markAppBooted(): void {
  appBooted = true;
}

export function resetBootStateForTests(): void {
  appBooted = false;
  recoveryInFlight = false;
}

export function hasAttemptedBootRecovery(
  storage: Pick<Storage, 'getItem'> | null | undefined =
    typeof window !== 'undefined' ? window.sessionStorage : null
): boolean {
  if (!storage) return false;
  try {
    return storage.getItem(BOOT_RECOVERY_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function markBootRecoveryAttempted(
  storage: Pick<Storage, 'setItem'> | null | undefined =
    typeof window !== 'undefined' ? window.sessionStorage : null
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(BOOT_RECOVERY_STORAGE_KEY, '1');
    return true;
  } catch {
    return false;
  }
}

export async function clearAppCachesAndServiceWorker(deps?: {
  caches?: Pick<CacheStorage, 'keys' | 'delete'> | null;
  serviceWorker?: Pick<ServiceWorkerContainer, 'getRegistrations'> | null;
}): Promise<{ deletedCaches: string[]; unregisteredWorkers: number }> {
  const cacheStore =
    deps && 'caches' in deps
      ? deps.caches
      : typeof caches !== 'undefined'
        ? caches
        : null;
  const swContainer =
    deps && 'serviceWorker' in deps
      ? deps.serviceWorker
      : typeof navigator !== 'undefined' && 'serviceWorker' in navigator
        ? navigator.serviceWorker
        : null;

  const deletedCaches: string[] = [];
  if (cacheStore && typeof cacheStore.keys === 'function') {
    try {
      const keys = await cacheStore.keys();
      const staleKeys = keys.filter((key) => key.startsWith(APP_CACHE_PREFIX));
      await Promise.all(
        staleKeys.map(async (key) => {
          try {
            const removed = await cacheStore.delete(key);
            if (removed) deletedCaches.push(key);
          } catch {
            // Ignore individual cache delete failures during recovery
          }
        })
      );
    } catch {
      // Ignore cache storage restrictions
    }
  }

  let unregisteredWorkers = 0;
  if (swContainer && typeof swContainer.getRegistrations === 'function') {
    try {
      const registrations = await swContainer.getRegistrations();
      await Promise.all(
        registrations.map(async (reg) => {
          try {
            const ok = await reg.unregister();
            if (ok) unregisteredWorkers += 1;
          } catch {
            // Ignore unregister errors during recovery
          }
        })
      );
    } catch {
      // Ignore service worker restrictions
    }
  }

  return { deletedCaches, unregisteredWorkers };
}

export interface RunBootRecoveryDeps {
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
  caches?: Pick<CacheStorage, 'keys' | 'delete'> | null;
  serviceWorker?: Pick<ServiceWorkerContainer, 'getRegistrations'> | null;
  reload?: () => void;
  onExhausted?: () => void;
}

/**
 * Clears all `celestial-orrery-*` caches, unregisters active service workers,
 * and reloads the tab AT MOST ONCE per tab (guarded by sessionStorage).
 * On a second failure in the same tab, calls `onExhausted` instead of looping.
 */
export async function runBootRecoveryOnce(
  deps?: RunBootRecoveryDeps
): Promise<'reloaded' | 'exhausted' | 'in-flight'> {
  if (recoveryInFlight) return 'in-flight';

  const storage =
    deps && 'storage' in deps
      ? deps.storage
      : typeof window !== 'undefined'
        ? (() => {
            try {
              return window.sessionStorage;
            } catch {
              return null;
            }
          })()
        : null;

  if (hasAttemptedBootRecovery(storage)) {
    deps?.onExhausted?.();
    return 'exhausted';
  }

  // If sessionStorage is unavailable (strict sandbox), do not risk an infinite reload loop.
  if (!markBootRecoveryAttempted(storage)) {
    deps?.onExhausted?.();
    return 'exhausted';
  }

  recoveryInFlight = true;
  try {
    await clearAppCachesAndServiceWorker({
      caches: deps?.caches,
      serviceWorker: deps?.serviceWorker,
    });
    const doReload =
      deps?.reload ??
      (() => {
        if (typeof window !== 'undefined') {
          window.location.reload();
        }
      });
    doReload();
    return 'reloaded';
  } finally {
    recoveryInFlight = false;
  }
}

/**
 * Displays the friendly recovery error screen with a Reload button when automatic
 * cache/service-worker recovery has already been tried once in this tab.
 */
export function showBootRecoveryErrorScreen(
  doc: Document | null | undefined = typeof document !== 'undefined' ? document : null,
  message: string = BOOT_LOADER_ERROR_MESSAGE
): boolean {
  if (!doc) return false;
  failBootLoader(doc, message);

  if (doc.getElementById(BOOT_RECOVERY_SCREEN_ID)) return true;
  const host = doc.body ?? doc.documentElement;
  if (!host) return false;

  const overlay = doc.createElement('div');
  overlay.id = BOOT_RECOVERY_SCREEN_ID;
  overlay.setAttribute('role', 'alert');
  overlay.className =
    'fixed inset-0 z-[9999] min-h-screen w-screen bg-[#05070d] text-slate-100 flex items-center justify-center p-6';

  const card = doc.createElement('div');
  card.className =
    'max-w-md w-full rounded-xl border border-slate-700/70 bg-[#0a0f1c]/98 p-6 shadow-2xl';

  const eyebrow = doc.createElement('p');
  eyebrow.className = 'text-xs font-mono uppercase tracking-[0.2em] text-amber-400 mb-2';
  eyebrow.textContent = 'Simulation Recovery';

  const heading = doc.createElement('h1');
  heading.className = 'text-lg font-semibold text-white mb-2';
  heading.textContent = 'The 3D Orrery hit a temporary error';

  const body = doc.createElement('p');
  body.className = 'text-sm text-slate-300 leading-relaxed mb-4';
  body.textContent = message;

  const reloadBtn = doc.createElement('button');
  reloadBtn.type = 'button';
  reloadBtn.className =
    'px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-medium text-sm transition-colors cursor-pointer';
  reloadBtn.textContent = 'Reload Orrery';
  reloadBtn.addEventListener('click', () => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  });

  card.appendChild(eyebrow);
  card.appendChild(heading);
  card.appendChild(body);
  card.appendChild(reloadBtn);
  overlay.appendChild(card);
  host.appendChild(overlay);
  return true;
}

export interface BootWatchdogOptions {
  timeoutMs?: number;
  win?: Window;
  onRecover?: () => Promise<unknown> | void;
  onExhausted?: () => void;
}

/**
 * Installs a boot watchdog that recovers once (clearing app caches + SW and
 * reloading) if the app fails to render within 15 s, or if Vite fails to load
 * a dynamic chunk (`vite:preloadError`) or an `/assets/` script fails to load.
 */
export function installBootWatchdog(options?: BootWatchdogOptions): () => void {
  const win = options?.win ?? (typeof window !== 'undefined' ? window : null);
  if (!win) return () => {};

  const timeoutMs = options?.timeoutMs ?? BOOT_WATCHDOG_MS;
  const triggerRecovery = () => {
    if (options?.onRecover) {
      void options.onRecover();
      return;
    }
    void runBootRecoveryOnce({
      onExhausted: () => {
        if (options?.onExhausted) {
          options.onExhausted();
        } else {
          showBootRecoveryErrorScreen();
        }
      },
    });
  };

  const timer = setTimeout(() => {
    if (!isAppBooted()) {
      triggerRecovery();
    }
  }, timeoutMs);

  const onPreloadError = (event: Event) => {
    if (typeof event.preventDefault === 'function') {
      event.preventDefault();
    }
    triggerRecovery();
  };

  const onCaptureError = (event: Event) => {
    const target = event.target as { tagName?: string; src?: string; getAttribute?: (k: string) => string | null } | null;
    if (!target || typeof target.tagName !== 'string') return;
    if (target.tagName.toUpperCase() !== 'SCRIPT') return;
    const src = target.getAttribute?.('src') || target.src || '';
    if (src.includes('/assets/')) {
      triggerRecovery();
    }
  };

  win.addEventListener('vite:preloadError', onPreloadError);
  win.addEventListener('error', onCaptureError, true);

  return () => {
    clearTimeout(timer);
    win.removeEventListener('vite:preloadError', onPreloadError);
    win.removeEventListener('error', onCaptureError, true);
  };
}
