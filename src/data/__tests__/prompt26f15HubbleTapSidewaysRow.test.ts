import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { HudBottomSheet } from '../../components/HudBottomSheet';
import {
  buildNasaMissionsOverlay,
  EARTH_FOCUSED_CALM_CRAFT_LAP_SECONDS,
} from '../../three/nasaMissionsOverlay';
import {
  CALM_FAST_CRAFT_LAP_SECONDS,
  pickSpacecraftAtScreenPoint,
  projectSphereToScreen,
  resolvePlanetVsSpacecraftTap,
} from '../../three/spacecraftPicking';
import {
  declutterScreenLabels,
  getPlanetLabelPriority,
  PLANET_SIZE_LABEL_PRIORITY,
} from '../../utils/labelDeclutter';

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

describe('prompt 26f15: Hubble tap & calm pace, sideways borderless row, card header, size-priority planet labels', () => {
  it('(a) picks a spacecraft within 44 px inside a planet disk only when strictly in front of the planet, and blocks crafts behind it', () => {
    const width = 390;
    const height = 844;
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 1000);
    camera.position.set(0, 0, 12);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld(true);
    camera.updateProjectionMatrix();

    const earthPos = new THREE.Vector3(0, 0, 0);
    const earthRadius = 1.5;
    const earthCircle = { visible: false, screenX: 0, screenY: 0, radiusPx: 0, cameraDistance: Infinity };
    projectSphereToScreen(earthPos, earthRadius, camera, width, height, earthCircle);

    // Hubble strictly in front of Earth's near surface (cameraDistance ~10.30 < 10.5)
    const hubbleFrontPos = new THREE.Vector3(0.3, 0.2, 1.71);
    const hubbleFrontCircle = { visible: false, screenX: 0, screenY: 0, radiusPx: 0, cameraDistance: Infinity };
    projectSphereToScreen(hubbleFrontPos, 0.08, camera, width, height, hubbleFrontCircle);

    // Confirm pointer is inside Earth's projected disk
    const distToEarthPx = Math.hypot(
      hubbleFrontCircle.screenX - earthCircle.screenX,
      hubbleFrontCircle.screenY - earthCircle.screenY
    );
    expect(distToEarthPx).toBeLessThan(earthCircle.radiusPx);

    // Touch within 44 px (30 px offset) picks Hubble with inFrontOfPlanet: true
    const frontHit = pickSpacecraftAtScreenPoint({
      pointerX: hubbleFrontCircle.screenX + 30,
      pointerY: hubbleFrontCircle.screenY,
      viewportWidth: width,
      viewportHeight: height,
      camera,
      candidates: [{ id: 'hubble', worldPos: hubbleFrontPos, radiusScene: 0.08 }],
      planetOccluders: [{ id: 'earth', worldPos: earthPos, radiusScene: earthRadius }],
      isTouch: true,
    });
    expect(frontHit).not.toBeNull();
    expect(frontHit?.id).toBe('hubble');
    expect(frontHit?.inFrontOfPlanet).toBe(true);

    // resolvePlanetVsSpacecraftTap lets the in-front craft win over the planet disk
    const resolvedFront = resolvePlanetVsSpacecraftTap({
      pointerX: hubbleFrontCircle.screenX + 30,
      pointerY: hubbleFrontCircle.screenY,
      isTouch: true,
      planets: [{ id: 'earth', screenX: earthCircle.screenX, screenY: earthCircle.screenY, radiusPx: earthCircle.radiusPx }],
      crafts: [
        {
          id: 'hubble',
          screenX: hubbleFrontCircle.screenX,
          screenY: hubbleFrontCircle.screenY,
          hitRadiusPx: 44,
          distancePx: frontHit!.distancePx,
          inFrontOfPlanet: frontHit!.inFrontOfPlanet,
        },
      ],
    });
    expect(resolvedFront).toEqual({ kind: 'craft', id: 'hubble' });

    // Tapping the planet's label box still selects the planet
    const labelTap = resolvePlanetVsSpacecraftTap({
      pointerX: 195,
      pointerY: 280,
      isTouch: true,
      planets: [
        {
          id: 'earth',
          screenX: earthCircle.screenX,
          screenY: earthCircle.screenY,
          radiusPx: 10,
          labelRect: { left: 165, top: 266, right: 225, bottom: 294 },
        },
      ],
      crafts: [
        {
          id: 'hubble',
          screenX: 195,
          screenY: 280,
          hitRadiusPx: 44,
          distancePx: 0,
          inFrontOfPlanet: true,
        },
      ],
    });
    expect(labelTap).toEqual({ kind: 'planet', id: 'earth', viaLabel: true });

    // Hubble strictly behind Earth is blocked
    const hubbleBehindPos = new THREE.Vector3(0.3, 0.2, -1.71);
    const hubbleBehindCircle = { visible: false, screenX: 0, screenY: 0, radiusPx: 0, cameraDistance: Infinity };
    projectSphereToScreen(hubbleBehindPos, 0.08, camera, width, height, hubbleBehindCircle);
    const behindHit = pickSpacecraftAtScreenPoint({
      pointerX: hubbleBehindCircle.screenX,
      pointerY: hubbleBehindCircle.screenY,
      viewportWidth: width,
      viewportHeight: height,
      camera,
      candidates: [{ id: 'hubble', worldPos: hubbleBehindPos, radiusScene: 0.08 }],
      planetOccluders: [{ id: 'earth', worldPos: earthPos, radiusScene: earthRadius }],
      isTouch: true,
    });
    expect(behindHit).toBeNull();

    // Tapping Earth away from any craft (> 44 px) returns null so Earth is picked
    const awayHit = pickSpacecraftAtScreenPoint({
      pointerX: hubbleFrontCircle.screenX - 80,
      pointerY: hubbleFrontCircle.screenY + 60,
      viewportWidth: width,
      viewportHeight: height,
      camera,
      candidates: [{ id: 'hubble', worldPos: hubbleFrontPos, radiusScene: 0.08 }],
      planetOccluders: [{ id: 'earth', worldPos: earthPos, radiusScene: earthRadius }],
      isTouch: true,
    });
    expect(awayHit).toBeNull();

    // OrreryViewport forwards inFrontOfPlanet to resolvePlanetVsSpacecraftTap
    const viewportSrc = readSrc('src/components/OrreryViewport.tsx');
    expect(viewportSrc).toContain('inFrontOfPlanet: craftHit.inFrontOfPlanet');
  });

  it('(b) slows Earth orbiters to a 60 s calm lap while Earth is focused, keeps 24 s elsewhere, stays jump-free, and keeps Reduce Motion still', () => {
    expect(EARTH_FOCUSED_CALM_CRAFT_LAP_SECONDS).toBe(60);
    expect(CALM_FAST_CRAFT_LAP_SECONDS).toBe(24);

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

    const measureAngularStep = (focusedBodyId: string | null, reducedMotion = false) => {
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
          focusedBodyId,
          cameraDistanceEarthRadii: focusedBodyId === 'earth' ? 8 : 80,
          reducedMotion,
          simSpeedDaysPerSec: 0.05,
          dtSec: 0,
        });
        overlay.getSpacecraftPosition('hubble', p0);
        overlay.update({
          simDays: 100 + 0.05 * dtSec,
          elapsedSec: dtSec,
          camera,
          hosts,
          visible: true,
          focusedBodyId,
          cameraDistanceEarthRadii: focusedBodyId === 'earth' ? 8 : 80,
          reducedMotion,
          simSpeedDaysPerSec: 0.05,
          dtSec,
        });
        overlay.getSpacecraftPosition('hubble', p1);
        const angle = p0.angleTo(p1);
        return angle;
      } finally {
        overlay.dispose();
      }
    };

    // With focusedBodyId='earth' and 0.05 d/s (real lap ~1.32 s < 60 s), Hubble advances at 2*pi*(0.05/60)
    const focusedStep = measureAngularStep('earth');
    const expectedFocusedStep = (0.05 / 60) * Math.PI * 2;
    expect(focusedStep).toBeCloseTo(expectedFocusedStep, 4);

    // Elsewhere (focusedBodyId='mars'), Hubble uses the existing 24 s calm pace
    const unfocusedStep = measureAngularStep('mars');
    const expectedUnfocusedStep = (0.05 / 24) * Math.PI * 2;
    expect(unfocusedStep).toBeCloseTo(expectedUnfocusedStep, 4);
    expect(focusedStep).toBeLessThan(unfocusedStep * 0.5);

    // Reduce Motion keeps Hubble still
    const overlayRm = buildNasaMissionsOverlay();
    try {
      const a0 = new THREE.Vector3();
      const a1 = new THREE.Vector3();
      overlayRm.update({
        simDays: 100,
        elapsedSec: 0,
        camera,
        hosts,
        visible: true,
        focusedBodyId: 'earth',
        reducedMotion: true,
        simSpeedDaysPerSec: 0.05,
        dtSec: 0.05,
      });
      overlayRm.getSpacecraftPosition('hubble', a0);
      overlayRm.update({
        simDays: 100,
        elapsedSec: 0.05,
        camera,
        hosts,
        visible: true,
        focusedBodyId: 'earth',
        reducedMotion: true,
        simSpeedDaysPerSec: 0.05,
        dtSec: 0.05,
      });
      overlayRm.getSpacecraftPosition('hubble', a1);
      expect(a0.distanceTo(a1)).toBeCloseTo(0, 6);
    } finally {
      overlayRm.dispose();
    }

    // Jump-free hand-over when switching from real/paused mode into focused Earth calm mode
    const overlayHandover = buildNasaMissionsOverlay();
    try {
      const before = new THREE.Vector3();
      const after = new THREE.Vector3();
      overlayHandover.update({
        simDays: 100,
        elapsedSec: 0,
        camera,
        hosts,
        visible: true,
        focusedBodyId: 'earth',
        simSpeedDaysPerSec: 0,
        dtSec: 0,
      });
      overlayHandover.getSpacecraftPosition('hubble', before);
      // Enter calm mode at dtSec=0: must start at exact real angle with zero jump
      overlayHandover.update({
        simDays: 100,
        elapsedSec: 0.016,
        camera,
        hosts,
        visible: true,
        focusedBodyId: 'earth',
        simSpeedDaysPerSec: 1.0,
        dtSec: 0,
      });
      overlayHandover.getSpacecraftPosition('hubble', after);
      expect(before.distanceTo(after)).toBeCloseTo(0, 5);
    } finally {
      overlayHandover.dispose();
    }

    // OrreryViewport passes focusedBodyId into nasaMissionsOverlay.update
    const viewportSrc = readSrc('src/components/OrreryViewport.tsx');
    expect(viewportSrc).toMatch(/nasaMissionsOverlay[\s\S]{0,600}focusedBodyId:\s*curFocus/);
  });

  it('(c) keeps the Hubble label visible near focused Earth within the 1-craft label cap and makes tapping it select Hubble', () => {
    const placements = declutterScreenLabels(
      [
        { id: 'body:earth', x: 195, y: 422, width: 64, height: 22, priority: 1000, distance: 12 },
        { id: 'moon:luna', x: 310, y: 390, width: 52, height: 22, priority: 620, distance: 13 },
        { id: 'nasa:hubble', x: 245, y: 350, width: 64, height: 22, priority: 530, distance: 11 },
        { id: 'nasa:tess', x: 120, y: 300, width: 56, height: 22, priority: 520, distance: 14 },
      ],
      {
        paddingPx: 4,
        planetLabelClearancePx: 4,
        craftBodyClearancePx: 10,
        craftMoonClearancePx: 8,
        maxCraftLabels: 1,
        viewportWidth: 390,
        viewportHeight: 844,
      }
    );
    expect(placements.get('body:earth')?.visible).toBe(true);
    expect(placements.get('moon:luna')?.visible).toBe(true);
    expect(placements.get('nasa:hubble')?.visible).toBe(true);
    expect(placements.get('nasa:tess')?.visible).toBe(false);

    const viewportSrc = readSrc('src/components/OrreryViewport.tsx');
    expect(viewportSrc).toContain(
      "isCraftSelected ? 740 : craftId === 'hubble' && curFocus === 'earth' ? 530 : 520"
    );
    expect(viewportSrc).toContain('onSelectNasaSpacecraft?.(craftId');
  });

  it('(d) renders the sideways phone bottom row as a full-width borderless tab bar with icon beside 12 px label, 44 px height, safe-area inset, and order Pause, Speed, Go to, Events, More', () => {
    const dockSrc = readSrc('src/components/BottomControlDock.tsx');
    const barSrc = readSrc('src/components/DockMenuBar.tsx');

    // Shared bar spans full width with safe-area bottom padding
    expect(dockSrc).toContain("paddingBottom: 'env(safe-area-inset-bottom, 0px)'");
    expect(dockSrc).toContain("max-w-none bg-[#070b14]/96 border-t border-slate-800/90 controls-fold-row-bottom");
    expect(dockSrc).toContain('w-full rounded-none border-0 bg-transparent px-1.5 py-0 space-y-0 min-h-[44px]');

    // Sideways button styling: borderless, evenly spread (flex-1), icon beside label (flex-row), 18 px icon, 12 px label, 44 px tall
    const pauseIdx = barSrc.indexOf("onClick={onTogglePlay}");
    const timeIdx = barSrc.indexOf('aria-label={`Time, ${speedReadoutLabel}`}');
    const gotoIdx = barSrc.indexOf('aria-label="Go to"');
    const eventsIdx = barSrc.indexOf('data-testid="phone-events-button"');
    const moreIdx = barSrc.indexOf('data-testid="phone-more-button"');
    expect(pauseIdx).toBeGreaterThan(-1);
    expect(pauseIdx).toBeLessThan(timeIdx);
    expect(timeIdx).toBeLessThan(gotoIdx);
    expect(gotoIdx).toBeLessThan(eventsIdx);
    expect(eventsIdx).toBeLessThan(moreIdx);

    const landscapeMatches = barSrc.match(/flex-1 flex-row gap-1\.5 px-2 h-\[44px\] rounded-md border-0/g) ?? [];
    expect(landscapeMatches.length).toBe(5);
    expect(barSrc).toContain("isPhoneLandscape ? 'text-[12px] leading-none'");
    expect(barSrc).toContain('w-[18px] h-[18px]');

    // Existing aria-labels, Events count badge, and menus preserved
    expect(barSrc).toContain('aria-controls={TIME_MENU_ID}');
    expect(barSrc).toContain('aria-controls={GO_TO_MENU_ID}');
    expect(barSrc).toContain('phoneEventsCount > 0');
    expect(barSrc).toContain('aria-label="More: View, Layers, and Look"');
    expect(barSrc).toContain('data-testid="look-custom-dot"');
  });

  it('(e) hides the duplicate Pause/speed chip in HudBottomSheet only while the phone bottom row is visible', () => {
    const withBottomRow = renderToStaticMarkup(
      React.createElement(HudBottomSheet, {
        title: 'Earth',
        snap: 'half',
        onChangeSnap: vi.fn(),
        viewportWidthPx: 390,
        viewportHeightPx: 844,
        hudTopPx: 44,
        hudBottomPx: 44,
        reducedMotion: false,
        chips: [],
        onCloseActive: vi.fn(),
        isPlaying: true,
        speedLabel: '1 d/s',
        onTogglePlay: vi.fn(),
        bottomRowVisible: true,
        children: React.createElement('div', null, 'Facts'),
      })
    );
    expect(withBottomRow).not.toContain('data-testid="hud-sheet-play-toggle"');

    const foldedBottomRow = renderToStaticMarkup(
      React.createElement(HudBottomSheet, {
        title: 'Earth',
        snap: 'half',
        onChangeSnap: vi.fn(),
        viewportWidthPx: 812,
        viewportHeightPx: 375,
        hudTopPx: 44,
        hudBottomPx: 0,
        reducedMotion: false,
        chips: [],
        onCloseActive: vi.fn(),
        isPlaying: true,
        speedLabel: '1 d/s',
        onTogglePlay: vi.fn(),
        bottomRowVisible: false,
        children: React.createElement('div', null, 'Facts'),
      })
    );
    expect(foldedBottomRow).toContain('data-testid="hud-sheet-play-toggle"');

    const appSrc = readSrc('src/App.tsx');
    expect(appSrc).toContain(
      'bottomRowVisible={isPhone && !controlsFolded && !(isSidewaysCardOpen && dockCollapsed)}'
    );
  });

  it('(f) places phone card action icons on the same row as the title with a compact <= 72 px title block and unclipped subtitle', () => {
    const cardSrc = readSrc('src/components/TelemetryCard.tsx');
    const bodyTitleIdx = cardSrc.lastIndexOf(
      "data-testid={inSheet ? 'telemetry-card-title-block' : undefined}"
    );
    expect(bodyTitleIdx).toBeGreaterThan(-1);
    const bodyHeaderSlice = cardSrc.slice(bodyTitleIdx, bodyTitleIdx + 8000);

    // Compact py-1 (8 px) + 44 px touch row + 2 px mt-0.5 + ~15 px subtitle => ~69 px <= 72 px
    expect(bodyHeaderSlice).toContain("inSheet ? 'px-3.5 py-1' : 'px-4 py-3'");
    expect(bodyHeaderSlice).toContain('flex items-center justify-between gap-1.5 min-w-0');
    expect(bodyHeaderSlice).toContain('aria-label="Export orbital paths and Keplerian telemetry"');
    expect(bodyHeaderSlice).toContain('aria-label="Share link or QR code for this view"');
    expect(bodyHeaderSlice).toContain('aria-label="Previous body"');
    expect(bodyHeaderSlice).toContain('aria-label="Next body"');
    // Action icons stay inside the same title flex row before the subtitle block
    const titleH2Pos = bodyHeaderSlice.indexOf('<h2');
    const nextBtnPos = bodyHeaderSlice.indexOf('aria-label="Next body"');
    const subtitlePos = bodyHeaderSlice.indexOf('text-[11px] text-slate-400 mt-0.5 leading-snug');
    expect(titleH2Pos).toBeGreaterThan(-1);
    expect(nextBtnPos).toBeGreaterThan(titleH2Pos);
    expect(subtitlePos).toBeGreaterThan(nextBtnPos);
    expect(bodyHeaderSlice.slice(subtitlePos, subtitlePos + 200)).not.toContain('truncate');
    expect(bodyHeaderSlice.slice(subtitlePos, subtitlePos + 200)).not.toContain('line-clamp');

    // System overview phone header matches the same single-line title + icons layout
    const overviewTitleIdx = cardSrc.indexOf("data-testid={inSheet ? 'telemetry-card-title-block' : undefined}");
    const overviewSlice = cardSrc.slice(overviewTitleIdx, overviewTitleIdx + 2400);
    expect(overviewSlice).toContain("inSheet ? 'gap-0.5 px-3.5 py-1' : 'gap-2 px-4 py-3'");

    // Desktop / iPad (!inSheet) header branch remains intact
    expect(bodyHeaderSlice).toContain('font-display text-base font-semibold text-white whitespace-normal break-words leading-snug');
  });

  it('(g) prioritizes opening-view planet labels by physical size so non-overlapping planets show and inner planets drop first when crowded', () => {
    const order = [
      'jupiter',
      'saturn',
      'uranus',
      'neptune',
      'earth',
      'venus',
      'mars',
      'mercury',
    ] as const;
    for (let i = 0; i < order.length - 1; i++) {
      expect(PLANET_SIZE_LABEL_PRIORITY[order[i]]).toBeGreaterThan(
        PLANET_SIZE_LABEL_PRIORITY[order[i + 1]]
      );
      expect(getPlanetLabelPriority(order[i], false)).toBeGreaterThan(
        getPlanetLabelPriority(order[i + 1], false)
      );
    }
    expect(getPlanetLabelPriority('mercury', true)).toBe(1000);
    expect(getPlanetLabelPriority('trappist-1e', false)).toBe(750);

    // Every non-overlapping planet gets a label (including with planetLabelClearancePx: 4)
    const spread = declutterScreenLabels(
      order.map((id, idx) => ({
        id: `body:${id}`,
        x: 70 + idx * 92,
        y: 220,
        width: 72,
        height: 22,
        priority: getPlanetLabelPriority(id, false),
        distance: 20 + idx * 10,
      })),
      { paddingPx: 4, planetLabelClearancePx: 4, viewportWidth: 812, viewportHeight: 375 }
    );
    for (const id of order) {
      expect(spread.get(`body:${id}`)?.visible).toBe(true);
    }

    // When Mercury, Mars, and Earth crowd Jupiter at the exact same spot, outer giant wins and inner planets drop first
    const crowded = declutterScreenLabels(
      [
        { id: 'body:mercury', x: 200, y: 220, width: 72, height: 22, priority: getPlanetLabelPriority('mercury', false), distance: 10 },
        { id: 'body:mars', x: 200, y: 220, width: 72, height: 22, priority: getPlanetLabelPriority('mars', false), distance: 12 },
        { id: 'body:earth', x: 200, y: 220, width: 72, height: 22, priority: getPlanetLabelPriority('earth', false), distance: 11 },
        { id: 'body:jupiter', x: 200, y: 220, width: 72, height: 22, priority: getPlanetLabelPriority('jupiter', false), distance: 40 },
      ],
      { paddingPx: 4, planetLabelClearancePx: 4, viewportWidth: 812, viewportHeight: 375 }
    );
    expect(crowded.get('body:jupiter')?.visible).toBe(true);
    expect(crowded.get('body:earth')?.visible).toBe(false);
    expect(crowded.get('body:mars')?.visible).toBe(false);
    expect(crowded.get('body:mercury')?.visible).toBe(false);

    // Inner-planet crowd without outer giant: Earth beats Venus, Mars, Mercury
    const innerCrowded = declutterScreenLabels(
      [
        { id: 'body:mercury', x: 200, y: 220, width: 72, height: 22, priority: getPlanetLabelPriority('mercury', false), distance: 10 },
        { id: 'body:venus', x: 200, y: 220, width: 72, height: 22, priority: getPlanetLabelPriority('venus', false), distance: 11 },
        { id: 'body:mars', x: 200, y: 220, width: 72, height: 22, priority: getPlanetLabelPriority('mars', false), distance: 12 },
        { id: 'body:earth', x: 200, y: 220, width: 72, height: 22, priority: getPlanetLabelPriority('earth', false), distance: 13 },
      ],
      { paddingPx: 4, planetLabelClearancePx: 4, viewportWidth: 812, viewportHeight: 375 }
    );
    expect(innerCrowded.get('body:earth')?.visible).toBe(true);
    expect(innerCrowded.get('body:venus')?.visible).toBe(false);
    expect(innerCrowded.get('body:mars')?.visible).toBe(false);
    expect(innerCrowded.get('body:mercury')?.visible).toBe(false);

    const viewportSrc = readSrc('src/components/OrreryViewport.tsx');
    expect(viewportSrc).toContain('getPlanetLabelPriority(bp.data.id, curFocus === bp.data.id)');
    expect(viewportSrc).toContain('planetLabelClearancePx: isPhoneViewportDims(cw, ch) ? PHONE_PLANET_LABEL_CLEARANCE_PX : 4');
  });

  it('(h) keeps iPad and desktop layout branches intact', () => {
    const dockSrc = readSrc('src/components/BottomControlDock.tsx');
    expect(dockSrc).toContain("max-w-[1440px]");
    expect(dockSrc).toContain('rounded-xl border border-slate-800/90 bg-[#0a0f1c]/95');

    const barSrc = readSrc('src/components/DockMenuBar.tsx');
    expect(barSrc).toContain('bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold');
  });
});
