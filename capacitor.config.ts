import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.sba311paw.celestialorrery',
  appName: 'Celestial Orrery',
  webDir: 'dist',
  backgroundColor: '#05070d',
  plugins: {
    SplashScreen: {
      // nativeBridge hides it on the first frame; this is only the backstop.
      launchShowDuration: 10000,
      launchAutoHide: true,
      backgroundColor: '#05070d',
    },
  },
};

export default config;
