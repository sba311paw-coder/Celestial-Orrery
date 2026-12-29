import {Capacitor} from '@capacitor/core';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {AppErrorBoundary} from './components/AppErrorBoundary.tsx';
import {failBootLoader, getFriendlyBootErrorMessage, initBootLoader} from './utils/bootLoader.ts';
import {
  BOOT_WATCHDOG_MS,
  installBootWatchdog,
  showBootRecoveryErrorScreen,
} from './utils/bootRecovery.ts';
import {consumeCrashRestore, previousRunWasCutOff, setReloadedAfterCrash} from './native/crashRecovery.ts';
import {installCrashLogging, printCrumbsAfterCrash} from './native/crashBreadcrumbs.ts';
import {startupMark} from './utils/startupTimeline.ts';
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
startupMark('JS loaded');

const isNativeApp = Capacitor.isNativePlatform();
if (isNativeApp) {
  // After a crash, print the last breadcrumbs (Xcode shows the console), then log new crashes.
  const cutOff = previousRunWasCutOff(window.localStorage);
  setReloadedAfterCrash(cutOff);
  if (cutOff) printCrumbsAfterCrash(window.localStorage);
  installCrashLogging(window);
  // If iOS killed the web view, reopen on the last view instead of the start screen.
  const restore = consumeCrashRestore(window.localStorage, window.location.search, window.sessionStorage);
  if (restore !== null) {
    window.history.replaceState(null, '', `${window.location.pathname}${restore}`);
  }
  // Already installed, so the "Install app" menu entry must not appear.
  Object.defineProperty(navigator, 'standalone', {configurable: true, value: true});
}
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

if (isNativeApp) {
  import('./native/nativeBridge')
    .then(({initNativeBridge}) => initNativeBridge())
    .catch((err) => console.error('[CelestialOrrery] Native bridge failed:', err));
} else {
  registerServiceWorker();
}
