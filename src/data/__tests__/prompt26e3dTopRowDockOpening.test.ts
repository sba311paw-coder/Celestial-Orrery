import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { OrbitalEventTicker } from '../../components/OrbitalEventTicker';
import { DEFAULT_TRANSIT_ALERT_SETTINGS } from '../transitOrbitAlerts';
import { STAR_SYSTEMS } from '../systems';
import { computeOpeningCameraPos, estimateOpeningInsetsPx } from '../../three/openingFrame';
import {
  computeTopBarLayout,
  TOP_BAR_BRAND_ESTIMATE_PX,
  TOP_BAR_BRAND_GAP_PX,
} from '../topBarResponsive';

const ROOT = process.cwd();

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function projectOrbitBounds(
  camPos: readonly [number, number, number],
  width: number,
  height: number,
  fovDeg: number,
  radius: number
): { maxAbsX: number; minScreenY: number; maxScreenY: number } {
  const [cx, cy, cz] = camPos;
  const dist = Math.hypot(cx, cy, cz);
  const fX = -cx / dist;
  const fY = -cy / dist;
  const fZ = -cz / dist;

  let rX = -fZ;
  let rZ = fX;
  const rLen = Math.hypot(rX, rZ) || 1;
  rX /= rLen;
  rZ /= rLen;

  const uX = -rZ * fY;
  const uY = rZ * fX - rX * fZ;
  const uZ = rX * fY;

  const tanHalfV = Math.tan((fovDeg * Math.PI) / 360);
  const tanHalfH = tanHalfV * (width / height);

  let maxAbsX = 0;
  let minScreenY = Infinity;
  let maxScreenY = -Infinity;

  for (let i = 0; i < 360; i++) {
    const theta = (i * 2 * Math.PI) / 360;
    const px = radius * Math.cos(theta) - cx;
    const py = -cy;
    const pz = radius * Math.sin(theta) - cz;
    const depth = px * fX + py * fY + pz * fZ;
    expect(depth).toBeGreaterThan(0.1);
    const xc = px * rX + pz * rZ;
    const yc = px * uX + py * uY + pz * uZ;
    const ndcX = xc / (depth * tanHalfH);
    const ndcY = yc / (depth * tanHalfV);
    const screenY = (1 - ndcY) * 0.5 * height;
    maxAbsX = Math.max(maxAbsX, Math.abs(ndcX));
    minScreenY = Math.min(minScreenY, screenY);
    maxScreenY = Math.max(maxScreenY, screenY);
  }
  return { maxAbsX, minScreenY, maxScreenY };
}

describe('Prompt 26e3d: Dock Headset on line 1, top-row utility icons, typography, teal pause button, Solar System opening frame', () => {
  it('(a) dock line 1 holds Play/Pause, Go to, Time, View, Layers, Sun, Star Glow, Bloom & Flares, and Headset (with line 2 fallback when narrow)', () => {
    const dockSrc = readProjectFile('src/components/BottomControlDock.tsx');
    const line1Start = dockSrc.indexOf('data-testid="dock-line-1"');
    const line2Start = dockSrc.indexOf('data-testid="dock-line-2"', line1Start);
    const phoneStart = dockSrc.indexOf('{!menuBarOnly && isPhone && (', line2Start);
    expect(line1Start).toBeGreaterThan(-1);
    expect(line2Start).toBeGreaterThan(line1Start);
    expect(phoneStart).toBeGreaterThan(line2Start);

    const line1Slice = dockSrc.slice(line1Start, line2Start);
    const line2Slice = dockSrc.slice(line2Start, phoneStart);

    const orderedLine1 = [
      line1Slice.indexOf('<DockMenuBar'),
      line1Slice.indexOf('id="sun-intensity-slider"'),
      line1Slice.indexOf('id="star-glow-intensity-slider"'),
      line1Slice.indexOf('Bloom &amp; Flares'),
      line1Slice.indexOf('headsetFitsLine1'),
      line1Slice.indexOf('headsetQualityControl'),
    ];
    for (let i = 0; i < orderedLine1.length; i++) {
      expect(orderedLine1[i]).toBeGreaterThan(-1);
      if (i > 0) expect(orderedLine1[i]).toBeGreaterThan(orderedLine1[i - 1]);
    }
    // Thin left divider before Headset on line 1
    expect(line1Slice.slice(orderedLine1[4], orderedLine1[5])).toContain('w-px');

    // Headset falls back to the end of line 2 when panel width < 1180 px (never duplicated)
    expect(line2Slice).toContain('{!headsetFitsLine1 && headsetQualityControl}');
    expect(dockSrc).toContain('aria-label="Headset quality setting"');
    expect(dockSrc).toContain('setHeadsetFitsLine1(width >= 1180)');
  });

  it('(b) top row shows Screenshot, Share QR, and Voice icon buttons right after the system chip when they fit and folds them first into the top of Tools', () => {
    expect(computeTopBarLayout(1920).topRowUtilitiesMode).toBe('icons');
    expect(computeTopBarLayout(1440).topRowUtilitiesMode).toBe('icons');

    // At 1280 px utility icons fold FIRST, quick buttons shrink to icons so full Systems fits, overview chip stays full
    const at1280 = computeTopBarLayout(1280);
    expect(at1280.topRowUtilitiesMode).toBe('tools');
    expect(at1280.quickButtonsMode).toBe('icons');
    expect(at1280.overviewChipMode).toBe('full');

    // At 820 px everything folds cleanly into Tools / Systems
    const at820 = computeTopBarLayout(820);
    expect(at820.topRowUtilitiesMode).toBe('tools');
    expect(at820.quickButtonsMode).toBe('menu');
    expect(at820.overviewChipMode).toBe('menu');

    const appSrc = readProjectFile('src/App.tsx');
    const chipIdx = appSrc.indexOf('data-testid="system-overview-chip"');
    const utilIdx = appSrc.indexOf('data-testid="top-bar-utility-icons"', chipIdx);
    const pathIdx = appSrc.indexOf('{navigationHistory.entries.length >= 2 && (', utilIdx);
    expect(chipIdx).toBeGreaterThan(-1);
    expect(utilIdx).toBeGreaterThan(chipIdx);
    expect(pathIdx).toBeGreaterThan(utilIdx);

    const utilSlice = appSrc.slice(utilIdx, pathIdx);
    const screenshotIdx = utilSlice.indexOf('title="Screenshot (S)"');
    const shareIdx = utilSlice.indexOf('title="Share QR (QR)"');
    const voiceIdx = utilSlice.indexOf('<VoiceCommandControl');
    expect(screenshotIdx).toBeGreaterThan(-1);
    expect(shareIdx).toBeGreaterThan(screenshotIdx);
    expect(voiceIdx).toBeGreaterThan(shareIdx);
    expect(utilSlice).toContain('min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px]');
    expect(utilSlice).toContain('hud-touch-target');

    // Tools menu omits Screenshot/Share QR/Voice while visible in top row and starts with them when folded
    const helperStart = appSrc.indexOf('const showUtilitiesInTools =');
    const helperEnd = appSrc.indexOf('return (', helperStart);
    const helperSrc = appSrc.slice(helperStart, helperEnd);
    expect(helperSrc).toContain("isPhone || topBarLayout.topRowUtilitiesMode === 'tools'");
    expect(helperSrc.indexOf("<span>{screenshotSaved ? 'Saved' : 'Screenshot'}</span>")).toBeLessThan(
      helperSrc.indexOf('<span>Share QR</span>')
    );
    expect(helperSrc.indexOf('<span>Share QR</span>')).toBeLessThan(
      helperSrc.indexOf('<VoiceCommandControl')
    );
    expect(helperSrc.indexOf('<VoiceCommandControl')).toBeLessThan(
      helperSrc.indexOf('<SoundscapeControl')
    );
  });

  it('(c) app name stands out clearly (>= 1.3x chip text), top-row chips use 13 px, and events-bar pause button is teal with >= 44pt touch target', () => {
    const appSrc = readProjectFile('src/App.tsx');
    expect(appSrc).toContain('sm:text-[19px]');
    expect(appSrc).toContain('sm:mr-2.5');
    expect(19 / 13).toBeGreaterThanOrEqual(1.3);
    expect(TOP_BAR_BRAND_ESTIMATE_PX).toBeGreaterThanOrEqual(150);
    expect(TOP_BAR_BRAND_GAP_PX).toBeGreaterThanOrEqual(16);

    // Top-row chip text is 13 px
    expect(appSrc).toContain('triggerLabelOverride={desktopSystemsTriggerLabel}');
    expect(appSrc).toContain('text-[13px] font-medium text-slate-300');

    const html = renderToStaticMarkup(
      React.createElement(OrbitalEventTicker, {
        systemLabel: 'Sol System',
        events: [],
        activeEclipses: [],
        currentSimDays: 0,
        transitAlertSettings: DEFAULT_TRANSIT_ALERT_SETTINGS,
        activeTransitAlertCount: 0,
        formatEpochDate: () => '2026-12-22',
        onJumpToEvent: vi.fn(),
        onOpenTransitLog: vi.fn(),
        onToggleFastForwardPanel: vi.fn(),
        onUpdateTransitAlertSettings: vi.fn(),
      })
    );
    expect(html).toContain('aria-label="Pause events"');
    expect(html).toContain('title="Pause events ticker"');
    expect(html).toContain('border-cyan-400/55 bg-cyan-500/18 text-cyan-200');
    expect(html).toContain('hud-touch-target');
  });

  it('(d) computeOpeningCameraPos keeps the Solar System viewing angle and fits Neptune’s full orbit with >= 4% margin across all 7 target viewports', () => {
    const solar = STAR_SYSTEMS[0];
    const neptune = solar.planets.find((p) => p.id === 'neptune')!;
    const baseDist = Math.hypot(...solar.defaultCameraPos);
    const baseDir = solar.defaultCameraPos.map((c) => c / baseDist);

    const viewports = [
      { w: 1920, h: 1080 },
      { w: 1440, h: 900 },
      { w: 1280, h: 800 },
      { w: 1024, h: 768 },
      { w: 820, h: 1180 },
      { w: 390, h: 844 },
      { w: 844, h: 390 },
    ] as const;

    for (const vp of viewports) {
      const { topInsetPx, bottomInsetPx } = estimateOpeningInsetsPx(vp.w, vp.h);
      const pos = computeOpeningCameraPos(
        vp.w,
        vp.h,
        topInsetPx,
        bottomInsetPx,
        46,
        neptune.orbitRadiusScene,
        solar.defaultCameraPos
      );
      const dist = Math.hypot(...pos);
      expect(dist).toBeGreaterThanOrEqual(baseDist - 1e-6);

      // Exact viewing angle preserved (unit direction matches defaultCameraPos)
      expect(pos[0] / dist).toBeCloseTo(baseDir[0], 5);
      expect(pos[1] / dist).toBeCloseTo(baseDir[1], 5);
      expect(pos[2] / dist).toBeCloseTo(baseDir[2], 5);

      // Every point on Neptune's orbit sits inside the free area with >= 4% margin
      const bounds = projectOrbitBounds(pos, vp.w, vp.h, 46, neptune.orbitRadiusScene);
      const freeH = vp.h - topInsetPx - bottomInsetPx;
      expect(bounds.maxAbsX).toBeLessThanOrEqual(0.9205);
      expect(bounds.minScreenY).toBeGreaterThanOrEqual(topInsetPx + 0.04 * freeH - 0.5);
      expect(bounds.maxScreenY).toBeLessThanOrEqual(vp.h - bottomInsetPx - 0.04 * freeH + 0.5);
    }

    // Wired into OrreryViewport only for Solar System, resetting on overview and respecting user interaction
    const viewportSrc = readProjectFile('src/components/OrreryViewport.tsx');
    expect(viewportSrc).toContain('computeOpeningCameraPos');
    expect(viewportSrc).toContain('solarUserInteractedRef');
    expect(viewportSrc).toContain("window.addEventListener('orientationchange', scheduleResize)");
  });
});
