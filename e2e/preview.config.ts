import { defineConfig, mergeConfig } from 'vite';
import appConfig from '../vite.config';

// The app's own config, plus /api forwarded to server.ts.
export default defineConfig((env) =>
  mergeConfig(appConfig(env), { preview: { proxy: { '/api': 'http://localhost:4320' } } })
);
