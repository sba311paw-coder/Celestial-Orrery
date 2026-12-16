import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import {defineConfig} from 'vite';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(({ command }) => {
  return {
    define:
      command === 'build'
        ? {
            'process.env.NODE_ENV': JSON.stringify('production'),
          }
        : undefined,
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
          const indexPath = path.join(distDir, 'index.html');
          const indexHtml = fs.existsSync(indexPath) ? fs.readFileSync(indexPath, 'utf8') : '';
          // Only precache the core entry JS/CSS referenced directly by dist/index.html.
          // Optional lazy-loaded chunks are runtime-cached on first use by public/sw.js.
          const coreAssetPattern = /(?:src|href)=["'](\/assets\/[^"']+\.(?:js|css))["']/gi;
          const seenCoreAssets = new Set<string>(precacheUrls);
          let assetMatch: RegExpExecArray | null = coreAssetPattern.exec(indexHtml);
          while (assetMatch !== null) {
            const url = assetMatch[1];
            if (!seenCoreAssets.has(url)) {
              seenCoreAssets.add(url);
              precacheUrls.push(url);
            }
            assetMatch = coreAssetPattern.exec(indexHtml);
          }
          precacheUrls.sort();
          const hasher = crypto.createHash('sha256');
          if (indexHtml.length > 0) {
            hasher.update(indexHtml);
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
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'vendor-three',
                test: /[\\/]node_modules[\\/]three[\\/]build[\\/]/,
                priority: 20,
              },
              {
                name: 'vendor-react',
                test: /[\\/]node_modules[\\/](?:react|react-dom|scheduler)[\\/]/,
                priority: 15,
              },
            ],
          },
        },
      },
    },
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
        'three/addons/postprocessing/Pass.js',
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
