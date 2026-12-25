import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { HudContainerProvider } from '../../components/HudContainerContext';
import { NasaSpacecraftInspectorCard } from '../../components/NasaSpacecraftInspectorCard';
import { TelemetryCard } from '../../components/TelemetryCard';
import { NASA_SPACECRAFT_ASSETS } from '../nasa3dResources';
import { STAR_SYSTEMS } from '../systems';
import { buildNasaMissionsOverlay } from '../../three/nasaMissionsOverlay';
import {
  EARTH_CLOSE_CAMERA_RADIUS_MULTIPLIER,
  EARTH_ORBITER_CALM_LAP_SECONDS,
  earthOrbiterDisplayLapSec,
  FAST_CRAFT_TOUCH_HOLD_FREEZE_RADIUS_PX,
  FAST_EARTH_ORBITER_TOUCH_HIT_RADIUS_PX,
  formatShownSlowedNote,
  getSpacecraftTouchHitRadiusPx,
  isFastEarthOrbiter,
  pickSpacecraftAtScreenPoint,
  projectSphereToScreen,
} from '../../three/spacecraftPicking';

const ROOT = path.resolve(__dirname, '../../..');
const readSrc = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function createMockCanvas() {
  const noop = () => {};
  const grad = { addColorStop: noop };
  const ctx = {
    clearRect: noop,
    fillRect: noop,
    beginPath: noop,
    arc: noop,
    fill: noop,
    createRadialGradient: () => grad,
    fillStyle: '',
  };
  return {
    width: 64,
    height: 64,
    getContext: () => ctx,
  };
}

let hadDocument = false;
beforeAll(() => {
  hadDocument = typeof (globalThis as { document?: unknown }).document !== 'undefined';
  if (!hadDocument) {
    (globalThis as { document?: unknown }).document = {
      createElement: () => createMockCanvas(),
    };
  }
});

afterAll(() => {
  if (!hadDocument) {
    delete (globalThis as { document?: unknown }).document;
  }
});

describe('prompt 26f16: Hubble easy to catch by pinch zoom, touch-hold freeze, 56px hit radius, Around Earth chips, Shown slowed note', () => {
  it('(a) earthOrbiterDisplayLapSec keeps Earth orbiters >= 60 s whenever Earth is focused or camera is within 40 Earth radii', () => {
    const hubblePeriod = NASA_SPACECRAFT_ASSETS.hubble.orbitalPeriodDays!;
    expect(EARTH_ORBITER_CALM_LAP_SECONDS).toBe(60);
    expect(EARTH_CLOSE_CAMERA_RADIUS_MULTIPLIER).toBe(40);

    for (const spd of [0.002, 0.01, 1, 5]) {
      // Unfocused pinch-zoom close to Earth (10 Earth radii <= 40) -> always >= 60 s
      expect(
        earthOrbiterDisplayLapSec({
          simSpeedDaysPerSec: spd,
          orbitalPeriodDays: hubblePeriod,
          earthFocused: false,
          cameraDistanceEarthRadii: 10,
        })
      ).toBe(60);

      // Exactly at the 40 Earth-radii boundary -> still >= 60 s
      expect(
        earthOrbiterDisplayLapSec({
          simSpeedDaysPerSec: spd,
          orbitalPeriodDays: hubblePeriod,
          earthFocused: false,
          cameraDistanceEarthRadii: 40,
        })
      ).toBe(60);

      // Focused Earth at any distance -> >= 60 s
      expect(
        earthOrbiterDisplayLapSec({
          simSpeedDaysPerSec: spd,
          orbitalPeriodDays: hubblePeriod,
          earthFocused: true,
          cameraDistanceEarthRadii: 120,
        })
      ).toBe(60);

      // Far from Earth and unfocused -> real lap
      const farLap = earthOrbiterDisplayLapSec({
        simSpeedDaysPerSec: spd,
        orbitalPeriodDays: hubblePeriod,
        earthFocused: false,
        cameraDistanceEarthRadii: 80,
      });
      expect(farLap).toBeCloseTo(hubblePeriod / spd, 6);
    }

    // Ultra-slow speed where real lap > 60 s returns real lap even near Earth
    const slowSpeed = hubblePeriod / 120;
    expect(
      earthOrbiterDisplayLapSec({
        simSpeedDaysPerSec: slowSpeed,
        orbitalPeriodDays: hubblePeriod,
        earthFocused: true,
        cameraDistanceEarthRadii: 8,
      })
    ).toBeCloseTo(120, 4);

    // Paused and Reduce Motion return Infinity (still)
    expect(
      earthOrbiterDisplayLapSec({
        simSpeedDaysPerSec: 0,
        orbitalPeriodDays: hubblePeriod,
        earthFocused: true,
        cameraDistanceEarthRadii: 8,
      })
    ).toBe(Infinity);
    expect(
      earthOrbiterDisplayLapSec({
        simSpeedDaysPerSec: 5,
        orbitalPeriodDays: hubblePeriod,
        earthFocused: true,
        cameraDistanceEarthRadii: 8,
        reducedMotion: true,
      })
    ).toBe(Infinity);

    // Live overlay: pinch-zoomed near Earth WITHOUT focus at 0.002, 0.01, 1, and 5 d/s -> 60 s lap
    const camera = new THREE.PerspectiveCamera(45, 390 / 844, 0.1, 1000);
    camera.position.set(0, 2, 12);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld(true);
    const hosts = {
      sol: { position: new THREE.Vector3(0, 0, 0), visualRadius: 2.0, orbitRadiusScene: 0 },
      earth: { position: new THREE.Vector3(0, 0, 0), visualRadius: 1.5, orbitRadiusScene: 20 },
      jupiter: { position: new THREE.Vector3(50, 0, 0), visualRadius: 2.2, orbitRadiusScene: 50 },
      saturn: { position: new THREE.Vector3(80, 0, 0), visualRadius: 2.0, orbitRadiusScene: 80 },
    };

    for (const spd of [0.002, 0.01, 1, 5]) {
      const overlay = buildNasaMissionsOverlay();
      try {
        const p0 = new THREE.Vector3();
        const p1 = new THREE.Vector3();
        const dtSec = 0.05;
        overlay.update({
          simDays: 100,
          elapsedSec: 0,
          camera,
          hosts,
          visible: true,
          focusedBodyId: null,
          cameraDistanceEarthRadii: 12,
          simSpeedDaysPerSec: spd,
          dtSec: 0,
        });
        overlay.getSpacecraftPosition('hubble', p0);
        overlay.update({
          simDays: 100 + spd * dtSec,
          elapsedSec: dtSec,
          camera,
          hosts,
          visible: true,
          focusedBodyId: null,
          cameraDistanceEarthRadii: 12,
          simSpeedDaysPerSec: spd,
          dtSec,
        });
        overlay.getSpacecraftPosition('hubble', p1);
        expect(p0.angleTo(p1)).toBeCloseTo((dtSec / 60) * Math.PI * 2, 4);
        expect(overlay.getDisplayLapInfo('hubble')?.displayLapSec).toBeCloseTo(60, 4);
        expect(overlay.getDisplayLapInfo('hubble')?.isSlowed).toBe(true);
      } finally {
        overlay.dispose();
      }
    }
  });

  it('(b) touch-hold freeze holds a moving fast craft still until released without changing the sim clock', () => {
    expect(FAST_CRAFT_TOUCH_HOLD_FREEZE_RADIUS_PX).toBe(60);

    const camera = new THREE.PerspectiveCamera(45, 390 / 844, 0.1, 1000);
    camera.position.set(0, 2, 12);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld(true);
    const hosts = {
      sol: { position: new THREE.Vector3(0, 0, 0), visualRadius: 2.0, orbitRadiusScene: 0 },
      earth: { position: new THREE.Vector3(0, 0, 0), visualRadius: 1.5, orbitRadiusScene: 20 },
      jupiter: { position: new THREE.Vector3(50, 0, 0), visualRadius: 2.2, orbitRadiusScene: 50 },
      saturn: { position: new THREE.Vector3(80, 0, 0), visualRadius: 2.0, orbitRadiusScene: 80 },
    };

    const overlay = buildNasaMissionsOverlay();
    try {
      const pStart = new THREE.Vector3();
      const pHeld = new THREE.Vector3();
      const pReleased = new THREE.Vector3();
      const frozen = new Set<'hubble'>(['hubble']);

      overlay.update({
        simDays: 100,
        elapsedSec: 0,
        camera,
        hosts,
        visible: true,
        focusedBodyId: null,
        cameraDistanceEarthRadii: 12,
        frozenCraftIds: frozen,
        simSpeedDaysPerSec: 5,
        dtSec: 0.05,
      });
      overlay.getSpacecraftPosition('hubble', pStart);

      // Even as simDays and dtSec advance, Hubble stays frozen at exact pStart
      overlay.update({
        simDays: 101.25,
        elapsedSec: 0.25,
        camera,
        hosts,
        visible: true,
        focusedBodyId: null,
        cameraDistanceEarthRadii: 12,
        frozenCraftIds: frozen,
        simSpeedDaysPerSec: 5,
        dtSec: 0.05,
      });
      overlay.getSpacecraftPosition('hubble', pHeld);
      expect(pStart.distanceTo(pHeld)).toBeCloseTo(0, 6);

      // After releasing (pointerup/pointercancel), Hubble resumes smoothly from its held angle
      overlay.update({
        simDays: 101.5,
        elapsedSec: 0.3,
        camera,
        hosts,
        visible: true,
        focusedBodyId: null,
        cameraDistanceEarthRadii: 12,
        frozenCraftIds: new Set(),
        simSpeedDaysPerSec: 5,
        dtSec: 0.05,
      });
      overlay.getSpacecraftPosition('hubble', pReleased);
      expect(pHeld.angleTo(pReleased)).toBeCloseTo((0.05 / 60) * Math.PI * 2, 4);
    } finally {
      overlay.dispose();
    }

    const viewportSrc = readSrc('src/components/OrreryViewport.tsx');
    expect(viewportSrc).toContain('hitRadiusPx: FAST_CRAFT_TOUCH_HOLD_FREEZE_RADIUS_PX');
    expect(viewportSrc).toContain('frozenCraftIds: frozenTouchCraftIds');
    expect(viewportSrc).toContain("addEventListener('pointerup', onPointerUpReleaseFrozenCraft)");
    expect(viewportSrc).toContain('releaseFrozenTouchCraft(e.pointerId)');
    expect(viewportSrc).toContain('cameraDistanceEarthRadii,');
  });

  it('(c) gives fast Earth orbiters a 56 px touch hit radius while keeping 44 px for other craft and preserving in-front-of-planet picking', () => {
    expect(FAST_EARTH_ORBITER_TOUCH_HIT_RADIUS_PX).toBe(56);
    expect(isFastEarthOrbiter('hubble')).toBe(true);
    expect(isFastEarthOrbiter('tess')).toBe(true);
    expect(isFastEarthOrbiter('juno')).toBe(false);
    expect(isFastEarthOrbiter('jwst')).toBe(false);

    expect(getSpacecraftTouchHitRadiusPx('hubble', true)).toBe(56);
    expect(getSpacecraftTouchHitRadiusPx('tess', true)).toBe(56);
    expect(getSpacecraftTouchHitRadiusPx('juno', true)).toBe(44);
    expect(getSpacecraftTouchHitRadiusPx('cassini-huygens', true)).toBe(44);
    expect(getSpacecraftTouchHitRadiusPx('hubble', false)).toBe(28);

    const width = 390;
    const height = 844;
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 1000);
    camera.position.set(0, 0, 12);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld(true);
    camera.updateProjectionMatrix();

    const earthPos = new THREE.Vector3(0, 0, 0);
    const hubblePos = new THREE.Vector3(0.3, 0.2, 1.71);
    const hc = { visible: false, screenX: 0, screenY: 0, radiusPx: 0, cameraDistance: Infinity };
    projectSphereToScreen(hubblePos, 0.08, camera, width, height, hc);

    // 50 px away from Hubble: hits on touch (56 px radius) even in front of Earth
    const hubbleHit = pickSpacecraftAtScreenPoint({
      pointerX: hc.screenX + 50,
      pointerY: hc.screenY,
      viewportWidth: width,
      viewportHeight: height,
      camera,
      candidates: [{ id: 'hubble', worldPos: hubblePos, radiusScene: 0.08 }],
      planetOccluders: [{ id: 'earth', worldPos: earthPos, radiusScene: 1.5 }],
      isTouch: true,
    });
    expect(hubbleHit?.id).toBe('hubble');
    expect(hubbleHit?.inFrontOfPlanet).toBe(true);

    // 50 px away from Juno: misses on touch (44 px radius stays for other craft)
    const junoHit = pickSpacecraftAtScreenPoint({
      pointerX: hc.screenX + 50,
      pointerY: hc.screenY,
      viewportWidth: width,
      viewportHeight: height,
      camera,
      candidates: [{ id: 'juno', worldPos: hubblePos, radiusScene: 0.08 }],
      isTouch: true,
    });
    expect(junoHit).toBeNull();
  });

  it('(d) renders Around Earth chips (Moon, Hubble, TESS, DSCOVR, JWST, Roman) with 44 px targets on Earth phone and desktop cards', () => {
    const solar = STAR_SYSTEMS[0];
    const baseProps = {
      system: solar,
      focusedBodyId: 'earth',
      focusedMoonId: null,
      liveTelemetry: {},
      onSelectBody: vi.fn(),
      onSelectMoon: vi.fn(),
      onSelectSpacecraft: vi.fn(),
      onResetOverview: vi.fn(),
    };

    const phoneHtml = renderToStaticMarkup(
      React.createElement(
        HudContainerProvider,
        { value: { inSheet: true, layoutMode: 'phone-sheet' } },
        React.createElement(TelemetryCard, baseProps)
      )
    );
    expect(phoneHtml).toContain('data-testid="around-earth-row"');
    expect(phoneHtml).toContain('Around Earth');
    expect(phoneHtml).toContain('data-testid="around-earth-edge-fade"');
    expect(phoneHtml).toContain('overflow-x-auto');
    for (const chipId of ['moon', 'hubble', 'tess', 'dscovr', 'jwst', 'roman']) {
      expect(phoneHtml).toContain(`data-testid="around-earth-chip-${chipId}"`);
    }
    const chipButtons = phoneHtml.match(/data-testid="around-earth-chip-[^"]+"[^>]*class="[^"]*min-h-\[44px\][^"]*"/g) ?? [];
    expect(chipButtons.length).toBe(6);

    const desktopHtml = renderToStaticMarkup(
      React.createElement(
        HudContainerProvider,
        { value: { inSheet: false, layoutMode: 'desktop' } },
        React.createElement(TelemetryCard, {
          ...baseProps,
          overviewChipMode: true,
          overviewExpanded: true,
        })
      )
    );
    expect(desktopHtml).toContain('data-testid="around-earth-row"');
    expect(desktopHtml).not.toContain('data-testid="around-earth-edge-fade"');

    // Other planets do not render Around Earth
    const marsHtml = renderToStaticMarkup(
      React.createElement(
        HudContainerProvider,
        { value: { inSheet: true, layoutMode: 'phone-sheet' } },
        React.createElement(TelemetryCard, { ...baseProps, focusedBodyId: 'mars' })
      )
    );
    expect(marsHtml).not.toContain('data-testid="around-earth-row"');

    const appSrc = readSrc('src/App.tsx');
    expect(appSrc).toContain("onSelectSpacecraft={(craftId) =>");
    expect(appSrc).toContain("handleSelectNasaSpacecraft(craftId, { focusCamera: true, source: 'list' })");
  });

  it('(e) shows "Shown slowed: real orbit about 95 minutes" on Hubble card whenever display lap differs from real lap', () => {
    const hubble = NASA_SPACECRAFT_ASSETS.hubble;
    expect(formatShownSlowedNote(hubble.orbitalPeriodDays)).toBe(
      'Shown slowed: real orbit about 95 minutes'
    );

    const slowedHtml = renderToStaticMarkup(
      React.createElement(
        HudContainerProvider,
        { value: { inSheet: true, layoutMode: 'phone-sheet' } },
        React.createElement(NasaSpacecraftInspectorCard, {
          asset: hubble,
          shownSlowedNote: formatShownSlowedNote(hubble.orbitalPeriodDays),
          onRecenter: vi.fn(),
          onFocusHost: vi.fn(),
          onClose: vi.fn(),
        })
      )
    );
    expect(slowedHtml).toContain('data-testid="craft-card-shown-slowed-note"');
    expect(slowedHtml).toContain('Shown slowed: real orbit about 95 minutes');

    const normalHtml = renderToStaticMarkup(
      React.createElement(
        HudContainerProvider,
        { value: { inSheet: false, layoutMode: 'desktop' } },
        React.createElement(NasaSpacecraftInspectorCard, {
          asset: hubble,
          shownSlowedNote: null,
          onRecenter: vi.fn(),
          onFocusHost: vi.fn(),
          onClose: vi.fn(),
        })
      )
    );
    expect(normalHtml).not.toContain('data-testid="craft-card-shown-slowed-note"');
  });

  it('(f) preserves iPad and desktop layouts apart from the new chip row and note', () => {
    const cardSrc = readSrc('src/components/TelemetryCard.tsx');
    expect(cardSrc).toContain('font-display text-base font-semibold text-white whitespace-normal break-words leading-snug min-w-[4.5rem]');
    expect(cardSrc).toContain('font-display text-sm font-semibold text-white whitespace-normal break-words leading-snug');
  });
});
