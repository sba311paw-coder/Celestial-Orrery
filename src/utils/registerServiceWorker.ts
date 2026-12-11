export function registerServiceWorker(): void {
  if (!import.meta.env.PROD) return;
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

  window.addEventListener('load', () => {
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
  });
}
