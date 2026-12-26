import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const pkg = JSON.parse(readFileSync('package.json', 'utf8'));

describe('iOS build configuration', () => {
  it('builds the web app against the live API, then syncs the iOS project', () => {
    expect(pkg.scripts['ios:build']).toBe(
      'VITE_API_BASE=https://celestial-orrery.pages.dev npm run build && npx cap sync ios'
    );
  });

  it('leaves the website build script unchanged', () => {
    expect(pkg.scripts.build).toBe('vite build');
  });

  it('configures Capacitor to ship the local dist folder', async () => {
    const config = (await import('../../../capacitor.config')).default;
    expect(config.appId).toBe('com.sba311paw.celestialorrery');
    expect(config.appName).toBe('Celestial Orrery');
    expect(config.webDir).toBe('dist');
    expect(config.server?.url).toBeUndefined();
  });

  it('declares every usage string whose absence makes iOS kill the app', () => {
    const plist = readFileSync('ios/App/App/Info.plist', 'utf8');
    // Voice button (speech recognition) and long-press "Save to Photos" on images.
    for (const key of [
      'NSMicrophoneUsageDescription',
      'NSSpeechRecognitionUsageDescription',
      'NSPhotoLibraryAddUsageDescription',
    ]) {
      expect(plist).toMatch(new RegExp(`<key>${key}</key>\\s*<string>[^<]+</string>`));
    }
  });

  it('loads the native bridge only through a native-guarded dynamic import', () => {
    const main = readFileSync('src/main.tsx', 'utf8');
    expect(main).toContain('Capacitor.isNativePlatform()');
    expect(main).toContain("import('./native/nativeBridge')");
    expect(main).not.toMatch(/^import .*nativeBridge/m);
  });
});
