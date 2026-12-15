import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import {defineConfig} from 'vite';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build' as const,
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(rootDir, 'dist');
          const srcAssets = path.resolve(rootDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
      // Stamps a unique content-hashed cache name and built JS/CSS bundle list
      // into dist/sw.js so stale caches are evicted on every new deploy.
      {
        name: 'stamp-pwa-service-worker',
        apply: 'build' as const,
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(rootDir, 'dist');
          const swPath = path.join(distDir, 'sw.js');
          if (!fs.existsSync(swPath)) {
            return;
          }
          const precacheUrls: string[] = [
            '/',
            '/index.html',
            '/offline.html',
            '/manifest.webmanifest',
            '/favicon.ico',
            '/apple-touch-icon.png',
            '/icons/icon-192.png',
            '/icons/icon-512.png',
            '/icons/icon-512-maskable.png',
          ];
          const assetsDir = path.join(distDir, 'assets');
          if (fs.existsSync(assetsDir)) {
            const entries = fs.readdirSync(assetsDir, {withFileTypes: true});
            for (const entry of entries) {
              if (entry.isFile() && /\.(?:js|css)$/i.test(entry.name)) {
                precacheUrls.push(`/assets/${entry.name}`);
              }
            }
          }
          precacheUrls.sort();
          const hasher = crypto.createHash('sha256');
          const indexPath = path.join(distDir, 'index.html');
          if (fs.existsSync(indexPath)) {
            hasher.update(fs.readFileSync(indexPath));
          }
          const offlinePath = path.join(distDir, 'offline.html');
          if (fs.existsSync(offlinePath)) {
            hasher.update(fs.readFileSync(offlinePath));
          }
          hasher.update(JSON.stringify(precacheUrls));
          const versionHash = hasher.digest('hex').slice(0, 10);
          const cacheName = `celestial-orrery-v1-${versionHash}`;

          let swSource = fs.readFileSync(swPath, 'utf8');
          swSource = swSource.replace('__ORRERY_CACHE_NAME__', cacheName);
          swSource = swSource.replace(
            /\/\*__ORRERY_PRECACHE_URLS__\*\/\s*\[[\s\S]*?\];/,
            `${JSON.stringify(precacheUrls, null, 2)};`
          );
          fs.writeFileSync(swPath, swSource, 'utf8');
        },
      },
    ],
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(rootDir, '.'),
      },
    },
    optimizeDeps: {
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'react/jsx-runtime',
        'react/jsx-dev-runtime',
        'lucide-react',
        'd3',
        'jspdf',
        'qrcode',
        'recharts',
        'three',
        'three/addons/controls/OrbitControls.js',
        'three/addons/environments/RoomEnvironment.js',
        'three/addons/exporters/USDZExporter.js',
        'three/addons/loaders/DRACOLoader.js',
        'three/addons/loaders/GLTFLoader.js',
        'three/addons/loaders/STLLoader.js',
        'three/addons/postprocessing/EffectComposer.js',
        'three/addons/postprocessing/OutputPass.js',
        'three/addons/postprocessing/RenderPass.js',
        'three/addons/postprocessing/ShaderPass.js',
        'three/addons/postprocessing/UnrealBloomPass.js',
        'three/examples/jsm/controls/OrbitControls.js',
        'three/examples/jsm/environments/RoomEnvironment.js',
      ],
    },
    server: {
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
