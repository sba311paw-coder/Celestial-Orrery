import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  capImageForDevice,
  capTextureForDevice,
  PHONE_MAX_TEXTURE_PX,
  releaseImageElement,
} from '../../three/realSkySphere';
import { NASA_SPACECRAFT_ASSETS } from '../nasa3dResources';
import { contrastRatio, contrastRatioOverSky } from '../contrast';
import { GLASS_MODE_CONFIG, GLASS_MODES } from '../glassSetting';
import { DEFAULT_TRANSIT_ALERT_SETTINGS } from '../transitOrbitAlerts';
import { HudBottomSheet } from '../../components/HudBottomSheet';
import { NasaSpacecraftInspectorCard } from '../../components/NasaSpacecraftInspectorCard';
import { HudContainerProvider } from '../../components/HudContainerContext';
import { OrbitalEventTicker } from '../../components/OrbitalEventTicker';

const ROOT = process.cwd();

function readRel(relPath: string): string {
  return fs.readFileSync(path.resolve(ROOT, relPath), 'utf8');
}

function stubPhoneEnvironment(isPhone: boolean) {
  vi.stubGlobal('window', {
    innerWidth: isPhone ? 390 : 1440,
    innerHeight: isPhone ? 844 : 900,
    matchMedia: (q: string) => ({
      matches: isPhone && q.includes('pointer: coarse'),
    }),
  });
  vi.stubGlobal('navigator', {
    deviceMemory: isPhone ? 4 : 16,
  });

  const createdCanvases: Array<{ width: number; height: number; drawArgs: unknown[] }> = [];
  vi.stubGlobal('document', {
    createElement: (tag: string) => {
      if (tag === 'canvas') {
        const record = { width: 0, height: 0, drawArgs: [] as unknown[] };
        createdCanvases.push(record);
        return {
          get width() {
            return record.width;
          },
          set width(v: number) {
            record.width = v;
          },
          get height() {
            return record.height;
          },
          set height(v: number) {
            record.height = v;
          },
          getContext: () => ({
            imageSmoothingEnabled: false,
            imageSmoothingQuality: 'low',
            drawImage: (...args: unknown[]) => {
              record.drawArgs.push(args);
            },
          }),
        };
      }
      return {};
    },
  });
  return createdCanvases;
}

describe('prompt26f7 Safari reload fix (phone texture cap & image release), inline follow notice, sheet Play/Pause, Alerts contrast', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('(a) caps textures to <= 2048 px on phones/low-memory devices via shared helper, releases source images, and leaves desktop untouched', () => {
    expect(PHONE_MAX_TEXTURE_PX).toBe(2048);

    // Phone: 5400 x 2700 Blue Marble -> 2048 x 1024 canvas
    const phoneCanvases = stubPhoneEnvironment(true);
    const blueMarbleImg = {
      naturalWidth: 5400,
      naturalHeight: 2700,
      width: 5400,
      height: 2700,
      src: '/nasa/maps/earth-blue-marble-5400.jpg',
      onload: () => {},
      onerror: () => {},
    } as unknown as HTMLImageElement;
    const cappedBlueMarble = capImageForDevice(blueMarbleImg) as unknown as {
      width: number;
      height: number;
    };
    expect(cappedBlueMarble).not.toBe(blueMarbleImg);
    expect(cappedBlueMarble.width).toBe(2048);
    expect(cappedBlueMarble.height).toBe(1024);

    // Phone: 3851 x 2166 EHT black-hole image -> 2048 x 1152 canvas
    const ehtImg = {
      naturalWidth: 3851,
      naturalHeight: 2166,
      width: 3851,
      height: 2166,
      src: '/textures/eht/nasa-svs-13326-bh-labeled.jpg',
    } as unknown as HTMLImageElement;
    const cappedEht = capImageForDevice(ehtImg) as unknown as {
      width: number;
      height: number;
    };
    expect(cappedEht).not.toBe(ehtImg);
    expect(cappedEht.width).toBe(2048);
    expect(cappedEht.height).toBe(1152);
    expect(phoneCanvases.length).toBe(2);

    // Phone: 1913 x 1911 Moon image stays untouched (already <= 2048)
    const moonImg = {
      naturalWidth: 1913,
      naturalHeight: 1911,
      width: 1913,
      height: 1911,
      src: '/nasa/maps/moon.jpg',
    } as unknown as HTMLImageElement;
    expect(capImageForDevice(moonImg)).toBe(moonImg);

    // capTextureForDevice swaps texture.image with capped canvas
    const tex = new THREE.Texture(blueMarbleImg as unknown as HTMLImageElement);
    capTextureForDevice(tex);
    expect((tex.image as { width: number }).width).toBe(2048);
    expect((tex.image as { height: number }).height).toBe(1024);
    tex.dispose();

    // releaseImageElement clears src and handlers
    releaseImageElement(blueMarbleImg);
    expect(blueMarbleImg.src).toBe('');
    expect(blueMarbleImg.onload).toBeNull();
    expect(blueMarbleImg.onerror).toBeNull();

    // Desktop: 5400 x 2700 Blue Marble & 3851 x 2166 EHT stay full resolution
    const desktopCanvases = stubPhoneEnvironment(false);
    expect(capImageForDevice(blueMarbleImg)).toBe(blueMarbleImg);
    expect(capImageForDevice(ehtImg)).toBe(ehtImg);
    expect(desktopCanvases.length).toBe(0);

    // Every image/texture loader uses the shared cap helper & releases decoded images
    const albedoSrc = readRel('src/three/planetaryAlbedoTextures.ts');
    expect(albedoSrc).toContain('capImageForDevice');
    expect(albedoSrc).toContain('releaseImageElement');
    expect(albedoSrc).toContain('sampleCanvas.width = 0');

    const skySrc = readRel('src/three/realSkySphere.ts');
    expect(skySrc).toContain('capImageForDevice(img, maxWidth)');
    expect(skySrc).toContain('releaseImageElement(img)');

    for (const rel of [
      'src/three/galacticLayer.ts',
      'src/three/vrEnvironmentDome.ts',
      'src/three/surfaceWalk/marsSurfaceScene.ts',
      'src/three/surfaceWalk/moonSurfaceScene.ts',
      'src/three/surfaceWalk/lunarSkyDome.ts',
      'src/three/surfaceWalk/titanSurfaceScene.ts',
      'src/three/surfaceWalk/venusSurfaceScene.ts',
    ]) {
      expect(readRel(rel), `${rel} must call capTextureForDevice`).toContain('capTextureForDevice');
    }
  });

  it('(b) removes the floating parent-follow chip and shows its note inline inside NasaSpacecraftInspectorCard', () => {
    const appSrc = readRel('src/App.tsx');
    expect(appSrc).not.toContain('data-testid="spacecraft-parent-follow-chip"');
    expect(appSrc).not.toContain('data-testid="spacecraft-time-slow-chip"');
    expect(appSrc).toContain('showParentFollowNotice');
    expect(appSrc).toContain('timeSlowedNotice={inlineCraftNotice}');

    const followNote = 'Following Saturn, Cassini is too fast to follow at this speed';
    const html = renderToStaticMarkup(
      React.createElement(
        HudContainerProvider,
        { value: { inSheet: true, layoutMode: 'phone-sheet' } },
        React.createElement(NasaSpacecraftInspectorCard, {
          asset: NASA_SPACECRAFT_ASSETS['cassini-huygens'],
          timeSlowedNotice: followNote,
          onRecenter: () => {},
          onFocusHost: () => {},
          onClose: () => {},
        })
      )
    );
    expect(html).toContain('craft-card-time-slow-notice');
    expect(html).toContain(followNote);
    expect(html).not.toContain('craft-card-restore-speed');
  });

  it('(c) adds a compact Play/Pause and speed toggle to HudBottomSheet header for all phone cards using one shared control style', () => {
    const cards = [
      { title: 'Saturn', label: '1×', isPlaying: true, expectText: '1×', expectAria: 'Pause simulation' },
      { title: 'Moon', label: '5.0 d/s', isPlaying: false, expectText: 'Paused', expectAria: 'Play simulation' },
      { title: 'Cassini-Huygens', label: '1.2 d/s', isPlaying: true, expectText: '1.2 d/s', expectAria: 'Pause simulation' },
    ];

    for (const c of cards) {
      const html = renderToStaticMarkup(
        React.createElement(HudBottomSheet, {
          title: c.title,
          snap: 'half',
          onChangeSnap: () => {},
          viewportHeightPx: 844,
          hudTopPx: 96,
          hudBottomPx: 80,
          reducedMotion: true,
          chips: [],
          isPlaying: c.isPlaying,
          speedLabel: c.label,
          onTogglePlay: () => {},
          children: React.createElement('div', null, `${c.title} body`),
        })
      );
      expect(html, `${c.title}: has sheet Play/Pause button`).toContain('data-testid="hud-sheet-play-toggle"');
      expect(html, `${c.title}: has data-sheet-action guard`).toContain('data-sheet-action="true"');
      expect(html, `${c.title}: aria-label`).toContain(`aria-label="${c.expectAria}"`);
      expect(html, `${c.title}: speed/paused label`).toContain(c.expectText);
    }

    const appSrc = readRel('src/App.tsx');
    const sheetStart = appSrc.indexOf('<HudBottomSheet');
    const sheetSlice = appSrc.slice(sheetStart, sheetStart + 1200);
    expect(sheetSlice).toContain('isPlaying={isPlaying}');
    expect(sheetSlice).toContain('speedLabel={formatTimeScale(phoneEclipseSpeed ?? timeScaleDaysPerSec)}');
    expect(sheetSlice).toContain('onTogglePlay={() => setIsPlaying((p) => !p)}');
    // Phone sheet avoids duplicate toggle inside craft subtitle strip
    expect(appSrc).toContain('isPlaying={isPhoneSheetMode ? undefined : isPlaying}');
    expect(readRel('src/components/NasaSpacecraftInspectorCard.tsx')).toContain(
      'CompactPlaybackToggle'
    );
  });

  it('(d) keeps Alerts and Alerts off labels at >= 4.5:1 contrast across all Glass modes and upright phone widths', () => {
    const tickerSrc = readRel('src/components/OrbitalEventTicker.tsx');
    expect(tickerSrc).toContain('relative z-10 flex items-center');

    const mutedHtml = renderToStaticMarkup(
      React.createElement(OrbitalEventTicker, {
        systemLabel: 'Sol System',
        events: [],
        activeEclipses: [],
        currentSimDays: 0,
        transitAlertSettings: { ...DEFAULT_TRANSIT_ALERT_SETTINGS, enabled: false },
        activeTransitAlertCount: 0,
        formatEpochDate: () => '2026-12-23',
        onJumpToEvent: vi.fn(),
        onOpenTransitLog: vi.fn(),
        onToggleFastForwardPanel: vi.fn(),
        onUpdateTransitAlertSettings: vi.fn(),
      })
    );
    expect(mutedHtml).toContain('Alerts off');
    expect(mutedHtml).toContain('text-slate-100');
    expect(mutedHtml).toContain('bg-slate-900/95');

    const activeHtml = renderToStaticMarkup(
      React.createElement(OrbitalEventTicker, {
        systemLabel: 'Sol System',
        events: [],
        activeEclipses: [],
        currentSimDays: 0,
        transitAlertSettings: { ...DEFAULT_TRANSIT_ALERT_SETTINGS, enabled: true },
        activeTransitAlertCount: 0,
        formatEpochDate: () => '2026-12-23',
        onJumpToEvent: vi.fn(),
        onOpenTransitLog: vi.fn(),
        onToggleFastForwardPanel: vi.fn(),
        onUpdateTransitAlertSettings: vi.fn(),
      })
    );
    expect(activeHtml).toContain('<span>Alerts</span>');
    expect(activeHtml).toContain('text-amber-100');
    expect(activeHtml).toContain('bg-amber-950/95');

    // Exact contrast checks across opaque pill surfaces & all three Glass modes over pure white sky
    expect(contrastRatio('#fef3c7', '#451a03')).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio('#f1f5f9', '#0f172a')).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatioOverSky('#fef3c7', 'rgba(69, 26, 3, 0.95)', '#ffffff')).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatioOverSky('#f1f5f9', 'rgba(15, 23, 42, 0.95)', '#ffffff')).toBeGreaterThanOrEqual(4.5);

    for (const mode of GLASS_MODES) {
      const cfg = GLASS_MODE_CONFIG[mode];
      const glassSurface = `rgba(7, 11, 20, ${cfg.alpha})`;
      expect(
        contrastRatioOverSky('#fef3c7', glassSurface, '#ffffff'),
        `${mode} Alerts text over white sky`
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatioOverSky('#f1f5f9', glassSurface, '#ffffff'),
        `${mode} Alerts off text over white sky`
      ).toBeGreaterThanOrEqual(4.5);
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
});
