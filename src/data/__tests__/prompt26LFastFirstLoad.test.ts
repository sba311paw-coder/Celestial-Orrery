import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const DIST_DIR = path.join(ROOT, 'dist');
const DIST_INDEX = path.join(DIST_DIR, 'index.html');
const DIST_ASSETS = path.join(DIST_DIR, 'assets');
const FAVICON_PATH = path.join(ROOT, 'public', 'favicon.ico');
const APP_TSX = path.join(ROOT, 'src', 'App.tsx');
const LIGHT_CURVE_TSX = path.join(ROOT, 'src', 'components', 'LightCurveModal.tsx');
const IDLE_PREFETCH_TS = path.join(ROOT, 'src', 'utils', 'idlePrefetch.ts');

function getMainEntryChunk(): { filename: string; bytes: number; content: string } | null {
  if (!fs.existsSync(DIST_ASSETS)) return null;
  const entry = fs.readdirSync(DIST_ASSETS).find((name) => /^index-[^.]+\.js$/.test(name));
  if (!entry) return null;
  const fullPath = path.join(DIST_ASSETS, entry);
  const buf = fs.readFileSync(fullPath);
  return { filename: entry, bytes: buf.length, content: buf.toString('utf8') };
}

function stripAsyncChunkUrlTables(code: string): string {
  // Remove Rolldown/Vite's lazy-import URL manifest array (m.f=[...]) and dynamic import("./chunk.js") specifiers
  return code
    .replace(/\.f=\[[^\]]*\]/g, '.f=[]')
    .replace(/__vite__mapDeps=\(\)=>\[[^\]]*\]/g, '__vite__mapDeps=()=>[]')
    .replace(/import\((`|\'|")\.\/[^`'"]+\1\)/g, 'import($1./lazy$1)');
}

describe('prompt26L fast first load', () => {
  it('(a) keeps the main entry chunk (dist/assets/index-*.js) under 1.4 MB uncompressed', () => {
    const entry = getMainEntryChunk();
    expect(entry, 'dist/assets/index-*.js must exist (run npx vite build first)').not.toBeNull();
    expect(entry!.bytes).toBeGreaterThan(100_000);
    expect(entry!.bytes).toBeLessThan(1_400_000);
  });

  it('(b) excludes jspdf, pako, fflate, qrcode, d3, and GLTFLoader from the main chunk and upfront HTML', () => {
    const entry = getMainEntryChunk();
    expect(entry, 'dist/assets/index-*.js must exist').not.toBeNull();
    expect(fs.existsSync(DIST_INDEX), 'dist/index.html must exist').toBe(true);

    const html = fs.readFileSync(DIST_INDEX, 'utf8');
    const upfrontUrls = [
      ...html.matchAll(/<script[^>]+src="([^"]+)"/g),
      ...html.matchAll(/<link[^>]+rel="modulepreload"[^>]+href="([^"]+)"/g),
    ].map((m) => m[1]);

    expect(upfrontUrls.length).toBeGreaterThan(0);

    const forbiddenUpfrontNames = [
      /jspdf/i,
      /pako/i,
      /fflate/i,
      /qrcode/i,
      /\bd3-/i,
      /gltfloader/i,
      /stlloader/i,
      /dracoloader/i,
      /usdzexporter/i,
      /orbitalpdfexport/i,
      /html2canvas/i,
    ];

    for (const url of upfrontUrls) {
      for (const pattern of forbiddenUpfrontNames) {
        expect(url, `upfront HTML resource ${url} should not match ${pattern}`).not.toMatch(pattern);
      }
    }

    const executableCode = stripAsyncChunkUrlTables(entry!.content);
    const forbiddenInEntry = [
      /\bjsPDF\b/,
      /\bjspdf\b/i,
      /\bpako\b/i,
      /\bfflate\b/i,
      /\bqrcode\b/i,
      /\bd3-geo\b/i,
      /\bd3-shape\b/i,
      /\bd3-scale\b/i,
      /parseGLTF|GLTFLoader\.prototype/,
      /STLLoader\.prototype/,
      /USDZExporter\.prototype/,
    ];

    for (const pattern of forbiddenInEntry) {
      expect(executableCode, `main chunk should not bundle ${pattern}`).not.toMatch(pattern);
    }

    // Also verify none of the other upfront modulepreloaded chunks bundle those libraries' code
    for (const url of upfrontUrls) {
      const localPath = path.join(DIST_DIR, url.replace(/^\//, ''));
      if (!fs.existsSync(localPath)) continue;
      const chunkCode = stripAsyncChunkUrlTables(fs.readFileSync(localPath, 'utf8'));
      expect(chunkCode, `${url} should not bundle jsPDF`).not.toMatch(/\bjsPDF\b/);
      expect(chunkCode, `${url} should not bundle pako`).not.toMatch(/\bpako\b/i);
      expect(chunkCode, `${url} should not bundle fflate`).not.toMatch(/\bfflate\b/i);
      expect(chunkCode, `${url} should not bundle qrcode`).not.toMatch(/\bqrcode\b/i);
      expect(chunkCode, `${url} should not bundle d3-geo`).not.toMatch(/\bd3-geo\b/i);
      expect(chunkCode, `${url} should not bundle d3-shape`).not.toMatch(/\bd3-shape\b/i);
    }
  });

  it('(c) lazy-loads secondary modals and panels with React.lazy + Suspense fallback', () => {
    const appSrc = fs.readFileSync(APP_TSX, 'utf8');
    const lightCurveSrc = fs.readFileSync(LIGHT_CURVE_TSX, 'utf8');

    const lazyInApp = [
      'CustomBodiesPanel',
      'ExoplanetArchiveModal',
      'ExoplanetSurfaceModal',
      'ExtraDimensionsModal',
      'StringTheoryView',
      'BeyondGalaxiesModal',
      'GlossaryModal',
      'HabitableZoneChartModal',
      'KeyboardShortcutsModal',
      'LightCurveModal',
      'OrbitalExportModal',
      'ParallaxPanel',
      'PeriodHistogramOverlay',
      'ScaleComparisonOverlay',
      'ShareQrModal',
      'LagrangePotentialOverlay',
      'SolarSystemNotesModal',
      'StarClusterPanel',
      'GalaxyExplorerPanel',
      'SystemComparisonModal',
      'TransitEventLogModal',
      'XrSetupGuideModal',
      'TelemetryCard',
      'BottomControlDock',
    ];

    for (const name of lazyInApp) {
      const re = new RegExp(`const\\s+${name}\\s*=\\s*lazy\\(\\s*\\(\\)\\s*=>\\s*import\\(`);
      expect(appSrc, `${name} should be loaded via React.lazy(() => import(...))`).toMatch(re);
    }

    expect(appSrc).toContain('Suspense');
    expect(appSrc).toContain('LazyOverlayFallback');

    // LightCurveModal should lazy-load TransitSnrOverlay (which pulls in d3)
    expect(lightCurveSrc).toMatch(/const\s+TransitSnrOverlay\s*=\s*lazy\(\s*\(\)\s*=>\s*import\(/);
    expect(lightCurveSrc).toContain('Suspense');
    expect(lightCurveSrc).toContain('LazyOverlayFallback');
  });

  it('(d) keeps public/favicon.ico under 50 KB', () => {
    expect(fs.existsSync(FAVICON_PATH)).toBe(true);
    const size = fs.statSync(FAVICON_PATH).size;
    expect(size).toBeGreaterThan(100);
    expect(size).toBeLessThan(50 * 1024);
  });

  it('(e) keeps the first screen synchronous (OrreryViewport + top row + OrbitalEventTicker) and configures gentle idle prefetch', () => {
    const appSrc = fs.readFileSync(APP_TSX, 'utf8');

    // OrreryViewport and OrbitalEventTicker must be statically imported (not lazy)
    expect(appSrc).toMatch(/import\s*\{[^}]*OrreryViewport[^}]*\}\s*from\s*'\.\/components\/OrreryViewport'/);
    expect(appSrc).toMatch(/import\s*\{[^}]*OrbitalEventTicker[^}]*\}\s*from\s*'\.\/components\/OrbitalEventTicker'/);
    expect(appSrc).not.toMatch(/const\s+OrreryViewport\s*=\s*lazy\(/);
    expect(appSrc).not.toMatch(/const\s+OrbitalEventTicker\s*=\s*lazy\(/);

    // OrbitalEventTicker must sit outside any Suspense wrapper around BottomControlDock
    const dockSuspenseOpen = appSrc.indexOf('<Suspense fallback={null}>\n          <BottomControlDock');
    const fallbackOpen = dockSuspenseOpen >= 0 ? dockSuspenseOpen : appSrc.indexOf('<BottomControlDock');
    expect(fallbackOpen).toBeGreaterThan(-1);
    const closeAfterDock = appSrc.indexOf('</Suspense>', fallbackOpen);
    const tickerPos = appSrc.indexOf('<OrbitalEventTicker');
    expect(closeAfterDock).toBeGreaterThan(fallbackOpen);
    expect(tickerPos).toBeGreaterThan(closeAfterDock);

    // Idle prefetch must guard Save-Data & slow connections, support Safari fallback, and skip heavy chunks
    const prefetchSrc = fs.readFileSync(IDLE_PREFETCH_TS, 'utf8');
    expect(prefetchSrc).toContain('requestIdleCallback');
    expect(prefetchSrc).toContain('setTimeout');
    expect(prefetchSrc).toMatch(/saveData/);
    expect(prefetchSrc).toMatch(/slow-2g/);
    expect(prefetchSrc).toMatch(/2g/);
    expect(prefetchSrc).toMatch(/3g/);

    expect(prefetchSrc).not.toMatch(/jspdf|orbitalPdfExport/i);
    expect(prefetchSrc).not.toMatch(/qrcode|ShareQrModal/i);
    expect(prefetchSrc).not.toMatch(/GalaxyExplorerPanel|galacticLayer|BeyondGalaxiesModal/i);
  });
});
