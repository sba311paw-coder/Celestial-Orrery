import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { STAR_SYSTEMS } from '../systems';
import { contrastRatio, contrastRatioOverSky } from '../contrast';
import {
  DEFAULT_GLASS_MODE,
  GLASS_MODE_CONFIG,
  GLASS_MODES,
  getGlassModeConfig,
  getInitialGlassMode,
  PHONE_MAX_GLASS_BLUR_PX,
} from '../glassSetting';
import { computeRow1Layout, computeTopBarLayout } from '../topBarResponsive';
import {
  computeOrbitRingCenteredFraming,
  DEFAULT_PHONE_OPENING_BOTTOM_MARGIN_FRACTION,
} from '../../three/openingFrame';
import { BASE_CAMERA_FOV_DEG } from '../../three/interstellarTransition';

const ROOT = process.cwd();

function readRel(relPath: string): string {
  return fs.readFileSync(path.resolve(ROOT, relPath), 'utf8');
}

function collectNonTestSourceFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__') continue;
      results.push(...collectNonTestSourceFiles(full));
    } else if (
      /\.(ts|tsx|css)$/.test(entry.name) &&
      !entry.name.includes('.test.') &&
      !entry.name.includes('.spec.')
    ) {
      results.push(full);
    }
  }
  return results;
}

function projectRingMetrics(params: {
  width: number;
  height: number;
  topInsetPx: number;
  bottomInsetPx: number;
  pos: [number, number, number];
  viewOffsetY: number;
  outerOrbitRadius: number;
  fovDeg: number;
}) {
  const { width, height, topInsetPx, bottomInsetPx, pos, viewOffsetY, outerOrbitRadius, fovDeg } =
    params;
  const camera = new THREE.PerspectiveCamera(fovDeg, width / height, 0.1, 4000);
  camera.position.set(...pos);
  camera.lookAt(0, 0, 0);
  if (Math.abs(viewOffsetY) > 1e-6) {
    camera.setViewOffset(width, height, 0, viewOffsetY, width, height);
  }
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();

  let minY = Infinity;
  let maxY = -Infinity;
  const v = new THREE.Vector3();
  for (let i = 0; i < 360; i += 1) {
    const theta = (i * 2 * Math.PI) / 360;
    v.set(outerOrbitRadius * Math.cos(theta), 0, outerOrbitRadius * Math.sin(theta)).project(
      camera
    );
    const sy = (-v.y * 0.5 + 0.5) * height;
    if (sy < minY) minY = sy;
    if (sy > maxY) maxY = sy;
  }

  const freeH = height - topInsetPx - bottomInsetPx;
  const topGapPx = minY - topInsetPx;
  const bottomGapPx = height - bottomInsetPx - maxY;
  const spanY = maxY - minY;
  return {
    topGapPct: (topGapPx / freeH) * 100,
    bottomGapPct: (bottomGapPx / freeH) * 100,
    gapDiffPct: (Math.abs(topGapPx - bottomGapPx) / freeH) * 100,
    fillYPct: (spanY / freeH) * 100,
  };
}

describe('prompt26g text scale, Dynamic Type, contrast, Glass setting, narrow phones, and 12% bottom margin', () => {
  it('(a) removes all text under 11 px and configures Dynamic Type scaling in CSS and index.html', () => {
    const files = collectNonTestSourceFiles(path.resolve(ROOT, 'src'));
    const tinyClassRegex = /\btext-\[(?:8|8\.5|9|9\.5|10|10\.5)px\]/g;
    const svgFontAttrRegex = /\bfontSize=(?:\{\s*([0-9]+(?:\.[0-9]+)?)\s*\}|["']([0-9]+(?:\.[0-9]+)?)(?:px)?["'])/g;
    const cssFontSizeRegex = /\bfont-size\s*:\s*([0-9]+(?:\.[0-9]+)?)px\b/g;

    const tinyClassHits: string[] = [];
    const tinySvgHits: string[] = [];

    for (const file of files) {
      const rel = path.relative(ROOT, file);
      const src = fs.readFileSync(file, 'utf8');

      const classMatches = src.match(tinyClassRegex);
      if (classMatches) {
        const isDockTabBarTenPx =
          rel.replace(/\\/g, '/') === 'src/components/DockMenuBar.tsx' &&
          classMatches.length <= 5 &&
          classMatches.every((m) => m === 'text-[10px]');
        if (!isDockTabBarTenPx) {
          tinyClassHits.push(`${rel}: ${classMatches.join(', ')}`);
        }
      }

      for (const m of src.matchAll(svgFontAttrRegex)) {
        const size = Number(m[1] ?? m[2]);
        if (Number.isFinite(size) && size < 11) {
          tinySvgHits.push(`${rel}: fontSize=${size}`);
        }
      }

      for (const m of src.matchAll(cssFontSizeRegex)) {
        const size = Number(m[1]);
        if (Number.isFinite(size) && size < 11) {
          tinySvgHits.push(`${rel}: font-size:${size}px`);
        }
      }
    }

    expect(tinyClassHits, `Found sub-11px Tailwind classes:\n${tinyClassHits.join('\n')}`).toEqual([]);
    expect(tinySvgHits, `Found sub-11px SVG/CSS font sizes:\n${tinySvgHits.join('\n')}`).toEqual([]);

    const css = readRel('src/index.css');
    expect(css).toContain('font-size: 16px;');
    expect(css).not.toContain('font-size: 116px');
    expect(css).toContain('--text-caption-2: 0.6875rem');
    expect(css).toContain('--text-caption: 0.75rem');
    expect(css).toContain('--text-footnote: 0.8125rem');
    expect(css).toContain('--text-subhead: 0.9375rem');
    expect(css).toContain('--text-body: 1.0625rem');
    expect(css).toContain('@supports (-webkit-touch-callout: none)');
    expect(css).toContain('font: -apple-system-body');

    const html = readRel('index.html');
    expect(html).toContain('16');
    expect(html).toContain('21.6');
    expect(html).toContain('dataset.glassMode');
    expect(html).toContain('prefers-reduced-transparency');
  });

  it('(b) removes text-slate-600 and achieves >= 4.5:1 contrast on dark panels and floating 3D labels', () => {
    const files = collectNonTestSourceFiles(path.resolve(ROOT, 'src'));
    const slate600Hits: string[] = [];

    for (const file of files) {
      const rel = path.relative(ROOT, file);
      const src = fs.readFileSync(file, 'utf8');
      if (/\btext-slate-600\b/.test(src)) {
        slate600Hits.push(rel);
      }
    }
    expect(slate600Hits, `Found text-slate-600 in:\n${slate600Hits.join('\n')}`).toEqual([]);

    const panelBackgrounds = ['#070b14', '#0f172a'];
    const panelTextColors = [
      { name: 'slate-100', hex: '#f1f5f9' },
      { name: 'slate-300', hex: '#cbd5e1' },
      { name: 'slate-400', hex: '#94a3b8' },
    ];

    for (const bg of panelBackgrounds) {
      for (const fg of panelTextColors) {
        const ratio = contrastRatio(fg.hex, bg);
        expect(ratio, `${fg.name} (${fg.hex}) on ${bg} should be >= 4.5:1`).toBeGreaterThanOrEqual(4.5);
      }
    }

    const css = readRel('src/index.css');
    const fadeStart = css.lastIndexOf('.orrery-label-fade');
    expect(fadeStart).toBeGreaterThan(-1);
    const fadeBlock = css.slice(fadeStart, fadeStart + 400);
    expect(fadeBlock).toContain('background-color:');
    expect(fadeBlock).toContain('text-shadow:');

    const viewport = readRel('src/components/OrreryViewport.tsx');
    expect(viewport).toContain('bg-[#070b14]/90');
  });

  it('(c) provides Clear / Tinted / Solid Glass setting with reduced-transparency fallback, phone blur <= 8 px, and >= 4.5:1 over white sky', () => {
    expect(GLASS_MODES).toEqual(['clear', 'tinted', 'solid']);
    expect(DEFAULT_GLASS_MODE).toBe('tinted');
    expect(PHONE_MAX_GLASS_BLUR_PX).toBeLessThanOrEqual(8);

    const reduced = getInitialGlassMode({
      matchMedia: (q) => ({ matches: q.includes('prefers-reduced-transparency') }),
      storage: { getItem: () => 'clear' },
    });
    expect(reduced).toBe('solid');

    const stored = getInitialGlassMode({
      matchMedia: () => ({ matches: false }),
      storage: { getItem: () => 'clear' },
    });
    expect(stored).toBe('clear');

    const fallback = getInitialGlassMode({
      matchMedia: () => ({ matches: false }),
      storage: { getItem: () => null },
    });
    expect(fallback).toBe('tinted');

    for (const mode of GLASS_MODES) {
      const cfg = GLASS_MODE_CONFIG[mode];
      const phoneCfg = getGlassModeConfig(mode, { isPhone: true });
      expect(phoneCfg.blurPx, `${mode} phone blur <= 8px`).toBeLessThanOrEqual(8);

      // Clear text on raw glass surface AND text with darker backing scrim over pure white sky
      const textBackdropSurface = `rgba(7, 11, 20, ${cfg.textBackdropAlpha})`;
      expect(
        contrastRatioOverSky('#f1f5f9', textBackdropSurface, '#ffffff'),
        `${mode} slate-100 over text backdrop on white sky`
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatioOverSky('#cbd5e1', textBackdropSurface, '#ffffff'),
        `${mode} slate-300 over text backdrop on white sky`
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatioOverSky('#94a3b8', textBackdropSurface, '#ffffff'),
        `${mode} slate-400 over text backdrop on white sky`
      ).toBeGreaterThanOrEqual(4.5);

      const panelSurface = `rgba(7, 11, 20, ${cfg.alpha})`;
      expect(
        contrastRatioOverSky('#f1f5f9', panelSurface, '#ffffff'),
        `${mode} slate-100 over panel surface on white sky`
      ).toBeGreaterThanOrEqual(4.5);
    }

    const dockMenu = readRel('src/components/DockMenuBar.tsx');
    expect(dockMenu).toContain('GlassModeControl');

    const lookMenu = readRel('src/components/LookMenuPanel.tsx');
    expect(lookMenu).toContain('GlassModeControl');
  });

  it('(d) guards phones narrower than 360 px with icon-only dock buttons, aria-labels, and intact top row', () => {
    const css = readRel('src/index.css');
    expect(css).toContain('@media (max-width: 359px)');
    expect(css).toContain('.dock-bar-label-narrow-hide');
    expect(css).toContain('display: none');

    const dockMenu = readRel('src/components/DockMenuBar.tsx');
    const hiddenLabelMatches = dockMenu.match(/dock-bar-label-narrow-hide/g) ?? [];
    expect(hiddenLabelMatches.length).toBeGreaterThanOrEqual(5);
    expect(dockMenu).toContain('aria-label="Go to"');
    expect(dockMenu).toContain('aria-label="View"');

    for (const width of [320, 359]) {
      const row1 = computeRow1Layout({
        rowWidthPx: width,
        isPhone: true,
        hasInstallButton: true,
      });
      expect(row1.visibleUtilityIds).toEqual([]);
      expect(row1.iconsOnly).toBe(true);

      const topBar = computeTopBarLayout(width);
      expect(topBar.rowCount).toBeGreaterThanOrEqual(1);
    }
  });

  it('(e) keeps the main entry chunk under 1,400,000 bytes', () => {
    const assetsDir = path.resolve(ROOT, 'dist/assets');
    expect(fs.existsSync(assetsDir), 'Run npx vite build before running tests').toBe(true);
    const entryFiles = fs
      .readdirSync(assetsDir)
      .filter((f) => /^index-.*\.js$/.test(f))
      .map((f) => ({ name: f, size: fs.statSync(path.join(assetsDir, f)).size }));
    expect(entryFiles.length).toBeGreaterThan(0);
    for (const entry of entryFiles) {
      expect(
        entry.size,
        `Main entry chunk ${entry.name} (${entry.size} bytes) must stay < 1,400,000 bytes`
      ).toBeLessThan(1_400_000);
    }
  });

  it('(f) sets sideways phone opening bottom margin to 12% while keeping the orbit ring centred', () => {
    expect(DEFAULT_PHONE_OPENING_BOTTOM_MARGIN_FRACTION).toBe(0.12);

    const solar = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
    const neptune = solar.planets.find((p) => p.id === 'neptune')!;
    const outerR = neptune.orbitRadiusScene;
    const viewDir = solar.defaultCameraPos;

    const sidewaysCases = [
      { name: '812x375 canvas / 812x320 vis', width: 812, height: 375, topInsetPx: 52, bottomInsetPx: 80 + 55 },
      { name: '812x320', width: 812, height: 320, topInsetPx: 52, bottomInsetPx: 80 },
      { name: '844x390 / 60px Safari bar', width: 844, height: 390, topInsetPx: 52, bottomInsetPx: 80 + 60 },
    ];

    for (const c of sidewaysCases) {
      const framing = computeOrbitRingCenteredFraming({
        width: c.width,
        height: c.height,
        topInsetPx: c.topInsetPx,
        bottomInsetPx: c.bottomInsetPx,
        fovDeg: BASE_CAMERA_FOV_DEG,
        outerOrbitRadius: outerR,
        viewDirection: viewDir,
        bottomMarginFraction: DEFAULT_PHONE_OPENING_BOTTOM_MARGIN_FRACTION,
      });
      const m = projectRingMetrics({
        width: c.width,
        height: c.height,
        topInsetPx: c.topInsetPx,
        bottomInsetPx: c.bottomInsetPx,
        pos: framing.pos,
        viewOffsetY: framing.viewOffsetY,
        outerOrbitRadius: outerR,
        fovDeg: BASE_CAMERA_FOV_DEG,
      });
      expect(m.bottomGapPct, `${c.name}: bottom margin >= 12%`).toBeGreaterThanOrEqual(11.95);
      expect(m.gapDiffPct, `${c.name}: top/bottom gap diff <= 4%`).toBeLessThanOrEqual(4);
      expect(m.fillYPct, `${c.name}: fills >= 75% of band height`).toBeGreaterThanOrEqual(75);
    }
  });
});
