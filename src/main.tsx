import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {AppErrorBoundary} from './components/AppErrorBoundary.tsx';
import {failBootLoader, getFriendlyBootErrorMessage, initBootLoader} from './utils/bootLoader.ts';
import {
  BOOT_WATCHDOG_MS,
  installBootWatchdog,
  showBootRecoveryErrorScreen,
} from './utils/bootRecovery.ts';
import {registerServiceWorker} from './utils/registerServiceWorker.ts';
import {applyGlassModeToRoot, getInitialGlassMode} from './data/glassSetting.ts';
import './index.css';

applyGlassModeToRoot(getInitialGlassMode());
if (typeof window !== 'undefined') {
  const syncGlass = () => applyGlassModeToRoot(getInitialGlassMode());
  window.addEventListener('resize', syncGlass);
  try {
    window.matchMedia?.('(prefers-reduced-transparency: reduce)')?.addEventListener?.('change', syncGlass);
  } catch {
    // Ignore unsupported listener API
  }
}

initBootLoader();
installBootWatchdog({
  timeoutMs: BOOT_WATCHDOG_MS,
  onExhausted: () => showBootRecoveryErrorScreen(),
});

try {
  createRoot(document.getElementById('root')!).render(
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  );
} catch (err) {
  failBootLoader(undefined, getFriendlyBootErrorMessage(err));
  console.error('[CelestialOrrery] Startup failed:', err);
}

registerServiceWorker();
