import {
  BOOT_RECOVERY_STORAGE_KEY,
  hasAttemptedBootRecovery,
  isAppBooted,
  markBootRecoveryAttempted,
} from './bootRecovery';

export function registerServiceWorker(isProd: boolean = import.meta.env.PROD): void {
  if (!isProd) return;
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

  const sw = navigator.serviceWorker;
  const hadController = Boolean(sw.controller);
  let reloadedForController = false;

  const handleControllerChange = (): void => {
    if (!hadController || reloadedForController || isAppBooted()) return;
    let storage: Storage | null = null;
    try {
      storage = window.sessionStorage;
    } catch {
      storage = null;
    }
    if (hasAttemptedBootRecovery(storage)) return;
    if (!markBootRecoveryAttempted(storage)) return;
    reloadedForController = true;
    try {
      window.location?.reload?.();
    } catch {
      // Ignore reload restrictions
    }
  };

  if (typeof sw.addEventListener === 'function') {
    sw.addEventListener('controllerchange', handleControllerChange);
  }

  let currentRegistration: ServiceWorkerRegistration | null = null;
  const checkForUpdate = (): void => {
    if (!currentRegistration || typeof currentRegistration.update !== 'function') return;
    currentRegistration.update().catch(() => {
      // Ignore offline update check failures
    });
  };

  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        checkForUpdate();
      }
    });
  }

  const register = (): void => {
    sw.register('/sw.js', { scope: '/' })
      .then((registration) => {
        currentRegistration = registration;
        // Proactively check for updated builds on launch
        checkForUpdate();
      })
      .catch(() => {
        // Service worker registration is non-fatal (e.g., restricted iframe or private mode)
      });
  };

  if (
    typeof document === 'undefined' ||
    document.readyState === 'complete' ||
    document.readyState === 'interactive'
  ) {
    register();
  } else {
    document.addEventListener('DOMContentLoaded', register, { once: true });
  }
}

export { BOOT_RECOVERY_STORAGE_KEY };

