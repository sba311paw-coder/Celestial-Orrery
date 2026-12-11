export function registerServiceWorker(isProd: boolean = import.meta.env.PROD): void {
  if (!isProd) return;
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

  const register = (): void => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((registration) => {
        // Proactively check for updated builds on launch
        registration.update().catch(() => {
          // Ignore offline update check failures
        });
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
