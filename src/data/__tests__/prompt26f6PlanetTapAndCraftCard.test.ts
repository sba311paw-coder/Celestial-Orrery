import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { NASA_SPACECRAFT_ASSETS } from '../nasa3dResources';
import { STAR_SYSTEMS } from '../systems';
import {
  PLANET_TOUCH_MIN_RADIUS_PX,
  resolvePlanetVsSpacecraftTap,
} from '../../three/spacecraftPicking';
import {
  computeOpeningCameraPos,
  computeOpeningViewOffsetY,
  computeOrbitRingCenteredFraming,
  DEFAULT_PHONE_OPENING_BOTTOM_MARGIN_FRACTION,
} from '../../three/openingFrame';
import { BASE_CAMERA_FOV_DEG } from '../../three/interstellarTransition';
import { NasaSpacecraftInspectorCard } from '../../components/NasaSpacecraftInspectorCard';
import { HudContainerProvider } from '../../components/HudContainerContext';

function readSrc(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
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
  let minX = Infinity;
  let maxX = -Infinity;
  const v = new THREE.Vector3();
  for (let i = 0; i < 360; i += 1) {
    const theta = (i * 2 * Math.PI) / 360;
    v.set(outerOrbitRadius * Math.cos(theta), 0, outerOrbitRadius * Math.sin(theta)).project(
      camera
    );
    const sx = (v.x * 0.5 + 0.5) * width;
    const sy = (-v.y * 0.5 + 0.5) * height;
    if (sx < minX) minX = sx;
    if (sx > maxX) maxX = sx;
    if (sy < minY) minY = sy;
    if (sy > maxY) maxY = sy;
  }

  const freeH = height - topInsetPx - bottomInsetPx;
  const topGapPx = minY - topInsetPx;
  const bottomGapPx = height - bottomInsetPx - maxY;
  const spanY = maxY - minY;
  return {
    minX,
    maxX,
    minY,
    maxY,
    freeH,
    topGapPct: (topGapPx / freeH) * 100,
    bottomGapPct: (bottomGapPx / freeH) * 100,
    gapDiffPct: Math.abs(topGapPx - bottomGapPx) / freeH * 100,
    fillYPct: (spanY / freeH) * 100,
    dist: Math.hypot(...pos),
  };
}

describe('prompt26f6 planet tap priority, craft card, and sideways opening ring centring', () => {
  it('(a) gives planets priority over spacecraft and orbit lines on touch within >= 22 px or label box', () => {
    expect(PLANET_TOUCH_MIN_RADIUS_PX).toBeGreaterThanOrEqual(22);

    const viewports = [
      { name: '390x844 phone', cx: 195, cy: 422 },
      { name: '1440x900 desktop', cx: 720, cy: 450 },
    ];

    for (const vp of viewports) {
      // Saturn with Cassini a few px away
      const saturnTouch = resolvePlanetVsSpacecraftTap({
        pointerX: vp.cx + 8,
        pointerY: vp.cy + 4,
        isTouch: true,
        planets: [
          {
            id: 'saturn',
            screenX: vp.cx,
            screenY: vp.cy,
            radiusPx: 9,
            labelRect: { left: vp.cx - 26, top: vp.cy - 34, right: vp.cx + 26, bottom: vp.cy - 12 },
          },
        ],
        crafts: [
          { id: 'cassini-huygens', screenX: vp.cx + 8, screenY: vp.cy + 4, hitRadiusPx: 44, distancePx: 0 },
        ],
        orbitLineHits: [{ id: 'cassini-huygens', distancePx: 1, cameraDistance: 120 }],
      });
      expect(saturnTouch, `${vp.name}: Saturn wins over Cassini on touch`).toEqual({
        kind: 'planet',
        id: 'saturn',
        viaLabel: false,
      });

      // Tapping Saturn's label box on touch also picks Saturn, not Cassini or its orbit line
      const saturnLabelTouch = resolvePlanetVsSpacecraftTap({
        pointerX: vp.cx,
        pointerY: vp.cy - 28,
        isTouch: true,
        planets: [
          {
            id: 'saturn',
            screenX: vp.cx,
            screenY: vp.cy,
            radiusPx: 7,
            labelRect: { left: vp.cx - 26, top: vp.cy - 34, right: vp.cx + 26, bottom: vp.cy - 12 },
          },
        ],
        crafts: [
          { id: 'cassini-huygens', screenX: vp.cx, screenY: vp.cy - 28, hitRadiusPx: 44, distancePx: 0 },
        ],
        orbitLineHits: [{ id: 'cassini-huygens', distancePx: 0.5, cameraDistance: 120 }],
      });
      expect(saturnLabelTouch, `${vp.name}: Saturn label box wins on touch`).toEqual({
        kind: 'planet',
        id: 'saturn',
        viaLabel: true,
      });

      // Jupiter with Juno nearby
      const jupiterTouch = resolvePlanetVsSpacecraftTap({
        pointerX: vp.cx + 18,
        pointerY: vp.cy,
        isTouch: true,
        planets: [{ id: 'jupiter', screenX: vp.cx, screenY: vp.cy, radiusPx: 11 }],
        crafts: [
          { id: 'juno', screenX: vp.cx + 18, screenY: vp.cy, hitRadiusPx: 44, distancePx: 0 },
        ],
        orbitLineHits: [{ id: 'juno', distancePx: 0.5, cameraDistance: 100 }],
      });
      expect(jupiterTouch, `${vp.name}: Jupiter wins over Juno within 22 px on touch`).toEqual({
        kind: 'planet',
        id: 'jupiter',
        viaLabel: false,
      });

      // Earth with Hubble in LEO and JWST at L2: tap on Earth beats Hubble; clear tap on JWST wins
      const earthTouch = resolvePlanetVsSpacecraftTap({
        pointerX: vp.cx + 12,
        pointerY: vp.cy - 6,
        isTouch: true,
        planets: [{ id: 'earth', screenX: vp.cx, screenY: vp.cy, radiusPx: 6 }],
        crafts: [
          { id: 'hubble', screenX: vp.cx + 12, screenY: vp.cy - 6, hitRadiusPx: 44, distancePx: 0 },
          { id: 'jwst', screenX: vp.cx + 75, screenY: vp.cy, hitRadiusPx: 44, distancePx: 65 },
        ],
        orbitLineHits: [{ id: 'hubble', distancePx: 0.2, cameraDistance: 80 }],
      });
      expect(earthTouch, `${vp.name}: Earth wins over Hubble within 22 px on touch`).toEqual({
        kind: 'planet',
        id: 'earth',
        viaLabel: false,
      });

      const jwstClearTouch = resolvePlanetVsSpacecraftTap({
        pointerX: vp.cx + 75,
        pointerY: vp.cy,
        isTouch: true,
        planets: [{ id: 'earth', screenX: vp.cx, screenY: vp.cy, radiusPx: 6 }],
        crafts: [
          { id: 'hubble', screenX: vp.cx + 10, screenY: vp.cy, hitRadiusPx: 44, distancePx: 65 },
          { id: 'jwst', screenX: vp.cx + 75, screenY: vp.cy, hitRadiusPx: 44, distancePx: 0 },
        ],
      });
      expect(jwstClearTouch, `${vp.name}: JWST wins when clearly outside Earth touch radius`).toEqual({
        kind: 'craft',
        id: 'jwst',
      });
    }

    // Desktop mouse: outside planet's visible disk, Juno directly on craft wins even at 18 px
    const desktopJuno = resolvePlanetVsSpacecraftTap({
      pointerX: 720 + 18,
      pointerY: 450,
      isTouch: false,
      planets: [{ id: 'jupiter', screenX: 720, screenY: 450, radiusPx: 11 }],
      crafts: [
        { id: 'juno', screenX: 720 + 18, screenY: 450, hitRadiusPx: 28, distancePx: 0, isOnMesh: true },
      ],
    });
    expect(desktopJuno).toEqual({ kind: 'craft', id: 'juno' });

    const viewportSrc = readSrc('src/components/OrreryViewport.tsx');
    expect(viewportSrc).toContain('resolvePlanetVsSpacecraftTap');
  });

  it('(b) shows "Time slowed to follow" inside the craft card with Restore speed, never as a floating banner', () => {
    const appSrc = readSrc('src/App.tsx');
    expect(appSrc).not.toContain('data-testid="spacecraft-time-slow-chip"');
    expect(appSrc).toContain('timeSlowedNotice=');
    expect(appSrc).toContain('onRestoreSpeed=');
    expect(appSrc).toContain('spacecraftSpeedOverride?.craftId === activeNasaCraftAsset.id');

    const html = renderToStaticMarkup(
      React.createElement(
        HudContainerProvider,
        { value: { inSheet: true, layoutMode: 'phone-sheet' } },
        React.createElement(NasaSpacecraftInspectorCard, {
          asset: NASA_SPACECRAFT_ASSETS['cassini-huygens'],
          timeSlowedNotice: 'Time slowed to follow Cassini (6.5-day orbit)',
          onRestoreSpeed: () => {},
          isPlaying: true,
          speedLabel: '1.2 d/s',
          onTogglePlay: () => {},
          onRecenter: () => {},
          onFocusHost: () => {},
          onClose: () => {},
        })
      )
    );
    expect(html).toContain('craft-card-time-slow-notice');
    expect(html).toContain('Time slowed to follow Cassini (6.5-day orbit)');
    expect(html).toContain('Restore speed');
    expect(html).toContain('craft-card-restore-speed');
  });

  it('(c) renders facts and action buttons on phone inside the first screen without an empty tall panel', () => {
    const appSrc = readSrc('src/App.tsx');
    // Statically imported so phone sheet never measures 0px during lazy load
    expect(appSrc).toMatch(
      /import\s*\{\s*NasaSpacecraftInspectorCard\s*\}\s*from\s*'\.\/components\/NasaSpacecraftInspectorCard'/
    );
    expect(appSrc).not.toMatch(/const\s+NasaSpacecraftInspectorCard\s*=\s*lazy\(/);
    // Phone opens craft card at half (or full on short landscape), never peek
    expect(appSrc).toContain("explicitNewlyOpened.includes('nasaCraft')");
    expect(appSrc).toContain("setHudSheetSnap(hudMetrics.viewportHeight < 500 ? 'full' : 'half')");

    // Phone sheet Suspense fallback is inline (never fixed inset-0)
    const sheetStart = appSrc.indexOf('<HudBottomSheet');
    expect(sheetStart).toBeGreaterThan(-1);
    const sheetSlice = appSrc.slice(sheetStart, sheetStart + 1800);
    expect(sheetSlice).not.toContain('<LazyOverlayFallback');
    expect(sheetSlice).toContain('Loading panel…');

    const html = renderToStaticMarkup(
      React.createElement(
        HudContainerProvider,
        { value: { inSheet: true, layoutMode: 'phone-sheet' } },
        React.createElement(NasaSpacecraftInspectorCard, {
          asset: NASA_SPACECRAFT_ASSETS['cassini-huygens'],
          onToggleChaseView: () => {},
          onToggleRealSize: () => {},
          onRecenter: () => {},
          onFocusHost: () => {},
          onClose: () => {},
        })
      )
    );
    expect(html).toContain('What it does');
    expect(html).toContain('Operator');
    expect(html).toContain('Launched');
    expect(html).toContain('Recenter');
    expect(html).toContain('View Saturn');
    expect(html).toContain('Chase view');
    // Action buttons appear right after facts (before Instruments/Sources) on phones
    expect(html.indexOf('Recenter')).toBeLessThan(html.indexOf('Sources:'));
    expect(html.indexOf('Recenter')).toBeGreaterThan(html.indexOf('Launched'));
  });

  it('(d) keeps Play/Pause and speed reachable from the craft card when dock is collapsed on phones', () => {
    const appSrc = readSrc('src/App.tsx');
    expect(appSrc).toContain('speedLabel={formatTimeScale(phoneEclipseSpeed ?? timeScaleDaysPerSec)}');
    expect(appSrc).toContain('onTogglePlay={() => setIsPlaying((p) => !p)}');

    const playingHtml = renderToStaticMarkup(
      React.createElement(
        HudContainerProvider,
        { value: { inSheet: true, layoutMode: 'phone-sheet' } },
        React.createElement(NasaSpacecraftInspectorCard, {
          asset: NASA_SPACECRAFT_ASSETS['cassini-huygens'],
          isPlaying: true,
          speedLabel: '5.0 d/s',
          onTogglePlay: () => {},
          onRecenter: () => {},
          onFocusHost: () => {},
          onClose: () => {},
        })
      )
    );
    expect(playingHtml).toContain('craft-card-play-toggle');
    expect(playingHtml).toContain('Pause simulation');
    expect(playingHtml).toContain('5.0 d/s');

    const pausedHtml = renderToStaticMarkup(
      React.createElement(
        HudContainerProvider,
        { value: { inSheet: true, layoutMode: 'phone-sheet' } },
        React.createElement(NasaSpacecraftInspectorCard, {
          asset: NASA_SPACECRAFT_ASSETS['cassini-huygens'],
          isPlaying: false,
          speedLabel: '5.0 d/s',
          onTogglePlay: () => {},
          onRecenter: () => {},
          onFocusHost: () => {},
          onClose: () => {},
        })
      )
    );
    expect(pausedHtml).toContain('Play simulation');
    expect(pausedHtml).toContain('Paused');
  });

  it('(e) centres the projected orbit ring in the measured band on Safari sideways cases while keeping desktop & upright phone unchanged', () => {
    const solar = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
    const neptune = solar.planets.find((p) => p.id === 'neptune')!;
    const outerR = neptune.orbitRadiusScene;
    const viewDir = solar.defaultCameraPos;

    const sidewaysCases = [
      // 812x375 canvas with 812x320 visible (55px Safari bar under bottom)
      { name: '812x375 canvas / 812x320 vis', width: 812, height: 375, topInsetPx: 52, bottomInsetPx: 80 + 55 },
      // 812x320 exact
      { name: '812x320', width: 812, height: 320, topInsetPx: 52, bottomInsetPx: 80 },
      // 844x390 with bottom 60px under Safari bar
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
      expect(m.gapDiffPct, `${c.name}: top/bottom gap diff <= 4%`).toBeLessThanOrEqual(4);
      expect(m.bottomGapPct, `${c.name}: bottom margin >= 12%`).toBeGreaterThanOrEqual(11.95);
      expect(m.fillYPct, `${c.name}: fills >= 75% of band height`).toBeGreaterThanOrEqual(75);
      expect(m.minX, `${c.name}: left inside canvas`).toBeGreaterThanOrEqual(0);
      expect(m.maxX, `${c.name}: right inside canvas`).toBeLessThanOrEqual(c.width);
    }

    // Desktop 1440x900 and upright phone 390x844 still use existing Sun-aimed framing (0% drift)
    const desktopOffset = computeOpeningViewOffsetY(900, 56, 36);
    const desktopPos = computeOpeningCameraPos(
      1440,
      900,
      56,
      36,
      BASE_CAMERA_FOV_DEG,
      outerR,
      viewDir,
      undefined,
      desktopOffset
    );
    expect(Math.hypot(...desktopPos)).toBeCloseTo(140.7, 0);

    const uprightOffset = computeOpeningViewOffsetY(844, 96, 80);
    const uprightPos = computeOpeningCameraPos(
      390,
      844,
      96,
      80,
      BASE_CAMERA_FOV_DEG,
      outerR,
      viewDir,
      undefined,
      uprightOffset,
      DEFAULT_PHONE_OPENING_BOTTOM_MARGIN_FRACTION
    );
    expect(Math.hypot(...uprightPos)).toBeCloseTo(356.35, 0);
  });
});
