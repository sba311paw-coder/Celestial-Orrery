import {Capacitor} from '@capacitor/core';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {AppErrorBoundary} from './components/AppErrorBoundary.tsx';
import {failBootLoader, initBootLoader} from './utils/bootLoader.ts';
import {registerServiceWorker} from './utils/registerServiceWorker.ts';
import './index.css';

initBootLoader();

const isNativeApp = Capacitor.isNativePlatform();
if (isNativeApp) {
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
