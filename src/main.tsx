import {Capacitor} from '@capacitor/core';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {AppErrorBoundary} from './components/AppErrorBoundary.tsx';
import {failBootLoader, initBootLoader} from './utils/bootLoader.ts';
import {consumeCrashRestore, previousRunWasCutOff, setReloadedAfterCrash} from './native/crashRecovery.ts';
import {installCrashLogging, printCrumbsAfterCrash} from './native/crashBreadcrumbs.ts';
import {startupMark} from './utils/startupTimeline.ts';
import {registerServiceWorker} from './utils/registerServiceWorker.ts';
import './index.css';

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
  const restore = consumeCrashRestore(window.localStorage, window.location.search);
  if (restore) {
    window.history.replaceState(null, '', `${window.location.pathname}${restore}`);
  }
  // Already installed, so the "Install app" menu entry must not appear.
  Object.defineProperty(navigator, 'standalone', {configurable: true, value: true});
}

try {
  createRoot(document.getElementById('root')!).render(
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  );
} catch (err) {
  failBootLoader();
  console.error('[CelestialOrrery] Startup failed:', err);
}

if (isNativeApp) {
  import('./native/nativeBridge')
    .then(({initNativeBridge}) => initNativeBridge())
    .catch((err) => console.error('[CelestialOrrery] Native bridge failed:', err));
} else {
  registerServiceWorker();
}
