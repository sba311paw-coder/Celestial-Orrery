import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {AppErrorBoundary} from './components/AppErrorBoundary.tsx';
import {failBootLoader, getFriendlyBootErrorMessage, initBootLoader} from './utils/bootLoader.ts';
import {registerServiceWorker} from './utils/registerServiceWorker.ts';
import './index.css';

initBootLoader();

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
