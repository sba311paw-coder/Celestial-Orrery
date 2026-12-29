import { defineConfig, devices } from '@playwright/test';

// Walk-through of the local production build in WebKit at iPhone 15 Pro Max size.
// Run with: npm run test:e2e
const { viewport: _safariViewport, ...iphone } = devices['iPhone 15 Pro Max'];

export default defineConfig({
  testDir: '.',
  testMatch: '*.e2e.ts', // not *.spec.ts, so Vitest (npm test) never picks these up
  outputDir: '../node_modules/.cache/e2e-results',
  workers: 1,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 20_000 },
  reporter: [['list']],
  use: {
    ...iphone,
    baseURL: 'http://localhost:4319',
    serviceWorkers: 'block',
    actionTimeout: 20_000,
    screenshot: 'only-on-failure',
  },
  // The app's full screen, not Safari's smaller area.
  projects: [
    { name: 'upright', use: { viewport: { width: 430, height: 932 } } },
    { name: 'sideways', use: { viewport: { width: 932, height: 430 } } },
  ],
  webServer: [
    {
      // Answers /api/*, as the Cloudflare functions do on the live site.
      command: 'NODE_ENV=production PORT=4320 npx tsx server.ts',
      cwd: '..',
      url: 'http://localhost:4320/api/health',
      reuseExistingServer: false,
    },
    {
      // Serves the build like Cloudflare does (so /support is the support page).
      command: 'npm run build && npx vite preview --config e2e/preview.config.ts --port 4319 --strictPort',
      cwd: '..',
      url: 'http://localhost:4319',
      reuseExistingServer: false,
      timeout: 180_000,
    },
  ],
});
