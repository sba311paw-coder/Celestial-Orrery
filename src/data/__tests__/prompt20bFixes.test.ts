import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  NASA_LAGRANGE_SPACECRAFT_IDS,
  NASA_ORBITING_FLEET_IDS,
  NASA_SPACECRAFT_ASSETS,
  type NasaSpacecraftId,
} from '../nasa3dResources';
import { buildNasaMissionsOverlay, type NasaFleetHostBodyState } from '../../three/nasaMissionsOverlay';
import { buildSunEarthLagrangeOverlay } from '../../three/sunEarthLagrangeOverlay';
import {
  computeSpacecraftFocusTimeScale,
  focusSpacecraftAction,
  formatSpacecraftSlowChipText,
  shouldMoveXrRigOnSpacecraftFocus,
  TARGET_SPACECRAFT_LAP_SECONDS,
  type SpacecraftFocusSource,
  type SpacecraftSpeedOverride,
} from '../../three/spacecraftPicking';
import {
  buildXrCraftDirectionArrow,
  computeXrOffscreenArrowPose,
} from '../../three/xrCraftDirectionArrow';
import { buildGalacticLayer } from '../../three/galacticLayer';
import { parseVoiceCommand } from '../voiceCommands';
import { formatTimeScale } from '../timeScaleEasing';

function createMockCanvas() {
  const noop = () => {};
  const grad = { addColorStop: noop };
  const ctx = {
    clearRect: noop,
    fillRect: noop,
    strokeRect: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    ellipse: noop,
    fill: noop,
    stroke: noop,
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    setLineDash: noop,
    fillText: noop,
    strokeText: noop,
    measureText: () => ({ width: 40 }),
    createRadialGradient: () => grad,
    createLinearGradient: () => grad,
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
    getImageData: (x: number, y: number, w: number, h: number) => ({
      data: new Uint8ClampedArray(w * h * 4),
      width: w,
      height: h,
    }),
    putImageData: noop,
    drawImage: noop,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    font: '12px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    shadowColor: '',
    shadowBlur: 0,
  };
  return {
    width: 128,
    height: 128,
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

describe('Prompt 20b: Honest spacecraft orbital speeds, focus follow, XR comfort, and Sgr A* polish', () => {
  describe('1. Authentic NASA orbital periods for all 9 spacecraft', () => {
    const expectedPeriods: Partial<Record<NasaSpacecraftId, number>> = {
      hubble: 95 / 1440,
      tess: 13.7,
      'cassini-huygens': 6.5,
      juno: 33,
      'parker-solar-probe': 88,
      kepler: 372.5,
      jwst: 180,
      roman: 180,
      dscovr: 180,
    };

    it('matches real NASA orbital periods for every one of the 9 craft', () => {
      const allIds = [...NASA_ORBITING_FLEET_IDS, ...NASA_LAGRANGE_SPACECRAFT_IDS];
      expect(allIds).toHaveLength(9);
      for (const id of allIds) {
        const asset = NASA_SPACECRAFT_ASSETS[id];
        expect(asset.orbitalPeriodDays).toBeDefined();
        expect(asset.orbitalPeriodDays!).toBeCloseTo(expectedPeriods[id]!, 5);
      }
    });
  });

  describe('2. No spacecraft moves while simulation time is paused (or reducedMotion)', () => {
    it('keeps all 6 orbiting fleet spacecraft completely stationary when simDays is paused', () => {
      const overlay = buildNasaMissionsOverlay();
      const camera = new THREE.PerspectiveCamera(50, 1.6, 0.1, 10000);
      camera.position.set(0, 60, 120);

      const hosts: Record<string, NasaFleetHostBodyState> = {
        sun: { position: new THREE.Vector3(0, 0, 0), visualRadius: 3.5, orbitRadiusScene: 0 },
        earth: { position: new THREE.Vector3(36, 0, 0), visualRadius: 1.0, orbitRadiusScene: 36 },
        jupiter: { position: new THREE.Vector3(90, 0, 0), visualRadius: 2.2, orbitRadiusScene: 90 },
        saturn: { position: new THREE.Vector3(135, 0, 0), visualRadius: 2.0, orbitRadiusScene: 135 },
      };

      const pausedSimDays = 250.5;
      overlay.update({
        simDays: pausedSimDays,
        elapsedSec: 0,
        camera,
        hosts,
        visible: true,
        selectedId: 'hubble',
        reducedMotion: false,
      });

      const initialPositions = new Map<NasaSpacecraftId, THREE.Vector3>();
      for (const id of NASA_ORBITING_FLEET_IDS) {
        const p = new THREE.Vector3();
        expect(overlay.getSpacecraftPosition(id, p)).toBe(true);
        initialPositions.set(id, p);
      }

      // Advance wall-clock elapsedSec by 60 seconds while simDays stays frozen (paused)
      overlay.update({
        simDays: pausedSimDays,
        elapsedSec: 60,
        camera,
        hosts,
        visible: true,
        selectedId: 'hubble',
        reducedMotion: false,
      });

      const afterPos = new THREE.Vector3();
      for (const id of NASA_ORBITING_FLEET_IDS) {
        expect(overlay.getSpacecraftPosition(id, afterPos)).toBe(true);
        expect(afterPos.distanceTo(initialPositions.get(id)!)).toBeLessThan(1e-6);
      }

      // Also verify frame-state host + relative vectors match world position
      const hostOut = new THREE.Vector3();
      const relOut = new THREE.Vector3();
      const worldOut = new THREE.Vector3();
      for (const id of NASA_ORBITING_FLEET_IDS) {
        expect(overlay.getSpacecraftFrameState(id, hostOut, relOut, worldOut)).toBe(true);
        const reconstructed = hostOut.clone().add(relOut);
        expect(reconstructed.distanceTo(worldOut)).toBeLessThan(1e-5);
      }

      overlay.dispose();
    });

    it('keeps all 3 Sun-Earth Lagrange spacecraft (JWST, Roman, DSCOVR) stationary when simDays is paused', () => {
      const overlay = buildSunEarthLagrangeOverlay();
      const earthPos = new THREE.Vector3(36, 0, 0);
      const earthAhead = { x: 35.98, y: 0, z: 0.25 };
      const camPos = new THREE.Vector3(40, 12, 18);
      const pausedSimDays = 400.0;

      const active1 = overlay.update(
        earthPos,
        earthAhead,
        1.0,
        2.35,
        camPos,
        null,
        0,
        false,
        false,
        null,
        pausedSimDays
      );
      overlay.root.visible = active1;
      expect(active1).toBe(true);

      const initialPositions = new Map<NasaSpacecraftId, THREE.Vector3>();
      for (const id of NASA_LAGRANGE_SPACECRAFT_IDS) {
        const p = new THREE.Vector3();
        expect(overlay.getSpacecraftPosition!(id, p)).toBe(true);
        initialPositions.set(id, p);
      }

      // Advance elapsedSec by 60 seconds with simDays frozen
      overlay.update(
        earthPos,
        earthAhead,
        1.0,
        2.35,
        camPos,
        null,
        60,
        false,
        false,
        null,
        pausedSimDays
      );

      const afterPos = new THREE.Vector3();
      for (const id of NASA_LAGRANGE_SPACECRAFT_IDS) {
        expect(overlay.getSpacecraftPosition!(id, afterPos)).toBe(true);
        expect(afterPos.distanceTo(initialPositions.get(id)!)).toBeLessThan(1e-6);
      }

      // Verify host-relative frame state matches world position
      const hostOut = new THREE.Vector3();
      const relOut = new THREE.Vector3();
      const worldOut = new THREE.Vector3();
      for (const id of NASA_LAGRANGE_SPACECRAFT_IDS) {
        expect(overlay.getSpacecraftFrameState(id, hostOut, relOut, worldOut)).toBe(true);
        expect(hostOut.clone().add(relOut).distanceTo(worldOut)).toBeLessThan(1e-5);
      }

      overlay.dispose?.();
    });
  });

  describe('3. Auto time slowdown on focus and restoration on exit', () => {
    it('slows time when focusing Hubble at 5 d/s so 1 lap takes >= 55 s, shows accurate chip, and restores 5 d/s on exit', () => {
      const plan = computeSpacecraftFocusTimeScale('hubble', 5.0);
      expect(plan.shouldSlow).toBe(true);
      expect(plan.secondsPerLapBefore).toBeLessThan(0.05);
      expect(plan.secondsPerLapAfter).toBeGreaterThanOrEqual(55);
      expect(plan.secondsPerLapAfter).toBeCloseTo(TARGET_SPACECRAFT_LAP_SECONDS, 4);
      expect(plan.targetTimeScaleDaysPerSec).toBeCloseTo((95 / 1440) / 60, 7);

      // Slowed speed formats readably instead of "0.00 d/s"
      expect(formatTimeScale(plan.targetTimeScaleDaysPerSec)).toBe('1.6 min/s');

      let activeSpeed = 5.0;
      let activeOverride: SpacecraftSpeedOverride | null = null;
      let selectedCraft: NasaSpacecraftId | null = null;
      let cameraFocusCount = 0;

      const outcome = focusSpacecraftAction({
        craftId: 'hubble',
        source: 'search',
        activeSystemId: 'solar',
        currentTimeScaleDaysPerSec: activeSpeed,
        existingOverride: activeOverride,
        handlers: {
          onSwitchToSolarSystem: vi.fn(),
          onEnableLagrangeOverlay: vi.fn(),
          onClearOtherSelections: vi.fn(),
          onSelectCraft: (id) => {
            selectedCraft = id;
          },
          onTriggerCameraFocus: () => {
            cameraFocusCount += 1;
          },
          onSetTimeScale: (spd) => {
            activeSpeed = spd;
          },
          onSetSpeedOverride: (ov) => {
            activeOverride = ov;
          },
        },
      });

      expect(selectedCraft).toBe('hubble');
      expect(cameraFocusCount).toBe(1);
      expect(outcome.speedOverride).not.toBeNull();
      expect(formatSpacecraftSlowChipText(outcome.speedOverride!)).toBe(
        'Time slowed to follow Hubble (95-minute orbit)'
      );
      expect(activeSpeed).toBeCloseTo((95 / 1440) / 60, 7);
      expect((95 / 1440) / activeSpeed).toBeGreaterThanOrEqual(55);

      // Switching from fast craft (Hubble) to slow craft (Kepler, 372.5 d -> 74.5 s/lap at 5 d/s) restores 5 d/s
      const keplerOutcome = focusSpacecraftAction({
        craftId: 'kepler',
        source: 'click',
        activeSystemId: 'solar',
        currentTimeScaleDaysPerSec: activeSpeed,
        existingOverride: activeOverride,
        handlers: {
          onSwitchToSolarSystem: vi.fn(),
          onEnableLagrangeOverlay: vi.fn(),
          onClearOtherSelections: vi.fn(),
          onSelectCraft: (id) => {
            selectedCraft = id;
          },
          onTriggerCameraFocus: () => {
            cameraFocusCount += 1;
          },
          onSetTimeScale: (spd) => {
            activeSpeed = spd;
          },
          onSetSpeedOverride: (ov) => {
            activeOverride = ov;
          },
        },
      });

      expect(selectedCraft).toBe('kepler');
      expect(keplerOutcome.speedOverride).toBeNull();
      expect(activeOverride).toBeNull();
      expect(activeSpeed).toBe(5.0);
    });
  });

  describe('4. Unified focus path across search, voice, list, and click', () => {
    it('routes click, search, voice, and list through the same focusSpacecraftAction helper with identical speed & selection results', () => {
      const sources: SpacecraftFocusSource[] = ['click', 'search', 'voice', 'list'];
      const results = sources.map((source) => {
        let speed = 5.0;
        let selected: NasaSpacecraftId | null = null;
        let focused = 0;
        let lagrangeEnabled = false;
        const outcome = focusSpacecraftAction({
          craftId: 'jwst',
          source,
          activeSystemId: 'solar',
          currentTimeScaleDaysPerSec: speed,
          existingOverride: null,
          handlers: {
            onSwitchToSolarSystem: vi.fn(),
            onEnableLagrangeOverlay: () => {
              lagrangeEnabled = true;
            },
            onClearOtherSelections: vi.fn(),
            onSelectCraft: (id) => {
              selected = id;
            },
            onTriggerCameraFocus: () => {
              focused += 1;
            },
            onSetTimeScale: (s) => {
              speed = s;
            },
            onSetSpeedOverride: vi.fn(),
          },
        });
        return { selected, focused, lagrangeEnabled, speed, outcome };
      });

      for (const r of results) {
        expect(r.selected).toBe('jwst');
        expect(r.focused).toBe(1);
        expect(r.lagrangeEnabled).toBe(true);
        expect(r.speed).toBeCloseTo(180 / 60, 5);
        expect(r.outcome.cameraFocusTriggered).toBe(true);
      }
    });

    it('parses spoken spacecraft voice commands without breaking Kepler-186 system lookup', () => {
      const hubbleRes = parseVoiceCommand('go to hubble');
      expect(hubbleRes.matched).toBe(true);
      if (hubbleRes.matched) {
        expect(hubbleRes.action).toMatchObject({
          type: 'focus-spacecraft',
          spacecraftId: 'hubble',
        });
      }

      const jwstRes = parseVoiceCommand('focus james webb');
      expect(jwstRes.matched).toBe(true);
      if (jwstRes.matched) {
        expect(jwstRes.action).toMatchObject({
          type: 'focus-spacecraft',
          spacecraftId: 'jwst',
        });
      }

      const keplerCraftRes = parseVoiceCommand('show kepler space telescope');
      expect(keplerCraftRes.matched).toBe(true);
      if (keplerCraftRes.matched) {
        expect(keplerCraftRes.action).toMatchObject({
          type: 'focus-spacecraft',
          spacecraftId: 'kepler',
        });
      }

      // Existing exoplanet system voice command still works
      const kepler186Res = parseVoiceCommand('kepler 186');
      expect(kepler186Res.matched).toBe(true);
      if (kepler186Res.matched) {
        expect(kepler186Res.action).toMatchObject({
          type: 'select-system',
          systemId: 'kepler186',
        });
      }
    });
  });

  describe('5. WebXR comfort: never move xrRig, slow time, and show off-screen direction arrow', () => {
    it('never triggers camera/rig movement on XR spacecraft focus while still applying time slowdown', () => {
      expect(shouldMoveXrRigOnSpacecraftFocus()).toBe(false);

      const rigPositionBefore = new THREE.Vector3(1.2, 0.4, 2.5);
      const rigPositionAfter = rigPositionBefore.clone();
      let cameraFocusCalls = 0;
      let speed = 5.0;

      const outcome = focusSpacecraftAction({
        craftId: 'cassini-huygens',
        source: 'xr',
        activeSystemId: 'solar',
        currentTimeScaleDaysPerSec: speed,
        existingOverride: null,
        isXrPresenting: true,
        handlers: {
          onSwitchToSolarSystem: vi.fn(),
          onEnableLagrangeOverlay: vi.fn(),
          onClearOtherSelections: vi.fn(),
          onSelectCraft: vi.fn(),
          onTriggerCameraFocus: () => {
            cameraFocusCalls += 1;
            rigPositionAfter.set(99, 99, 99);
          },
          onSetTimeScale: (s) => {
            speed = s;
          },
          onSetSpeedOverride: vi.fn(),
        },
      });

      expect(outcome.xrRigMoved).toBe(false);
      expect(outcome.cameraFocusTriggered).toBe(false);
      expect(cameraFocusCalls).toBe(0);
      expect(rigPositionAfter.distanceTo(rigPositionBefore)).toBe(0);
      expect(speed).toBeCloseTo(6.5 / 60, 5);
    });

    it('hides the XR direction arrow when the craft is in view and points toward it when off-screen', () => {
      const headPos = new THREE.Vector3(0, 1.6, 0);
      const headQuat = new THREE.Quaternion(); // Looking along -Z

      // Craft directly ahead in FOV -> hidden
      const aheadPose = computeXrOffscreenArrowPose({
        headPosWorld: headPos,
        headQuatWorld: headQuat,
        craftPosWorld: new THREE.Vector3(0.2, 1.6, -5),
      });
      expect(aheadPose.visible).toBe(false);

      // Craft far to the viewer's right (+X) -> visible, pointing right (angle ~ 0)
      const rightPose = computeXrOffscreenArrowPose({
        headPosWorld: headPos,
        headQuatWorld: headQuat,
        craftPosWorld: new THREE.Vector3(8, 1.6, -1),
      });
      expect(rightPose.visible).toBe(true);
      expect(rightPose.angleRad).toBeCloseTo(0, 3);
      expect(rightPose.localPos.x).toBeGreaterThan(0.2);

      // Craft high above (+Y) -> visible, pointing up (angle ~ +PI/2)
      const upPose = computeXrOffscreenArrowPose({
        headPosWorld: headPos,
        headQuatWorld: headQuat,
        craftPosWorld: new THREE.Vector3(0, 10, -1),
      });
      expect(upPose.visible).toBe(true);
      expect(upPose.angleRad).toBeCloseTo(Math.PI / 2, 3);
      expect(upPose.localPos.y).toBeGreaterThan(0.2);

      // Mesh builder updates cleanly and disposes without error
      const arrow = buildXrCraftDirectionArrow();
      const shown = arrow.update({
        headPosWorld: headPos,
        headQuatWorld: headQuat,
        craftPosWorld: new THREE.Vector3(-8, 1.6, -1),
        rigInvMatrixWorld: new THREE.Matrix4(),
        rigInvQuatWorld: new THREE.Quaternion(),
        accentHex: '#38bdf8',
      });
      expect(shown).toBe(true);
      expect(arrow.root.visible).toBe(true);
      arrow.hide();
      expect(arrow.root.visible).toBe(false);
      arrow.dispose();
    });
  });

  describe('6. Sgr A* close-up shader has no white stripe rings and strictly one corner-bracket marker', () => {
    it('removes the artificial sin(hr) ring bands and never draws double concentric brackets on Sgr A*', () => {
      const layer = buildGalacticLayer();
      const camera = new THREE.PerspectiveCamera(50, 1.6, 0.1, 10000);
      camera.position.set(0, 6, 18);
      camera.lookAt(0, 0, 0);
      camera.updateMatrixWorld(true);

      // Select bh-sgr-a while hovering co-located mw-sgr-a landmark
      layer.update({
        scaleMode: 'milky-way',
        opacity: 1,
        elapsed: 1.5,
        dt: 0.016,
        camera,
        visibleGalaxyIds: null,
        selectedGalaxyId: null,
        hoveredGalaxyId: null,
        selectedLandmarkId: null,
        hoveredLandmarkId: 'mw-sgr-a',
        selectedBlackHoleId: 'bh-sgr-a',
        hoveredBlackHoleId: null,
        showDistanceRings: false,
        showDropStems: false,
        showGroupFilaments: false,
        showArmLabels: true,
        showBlackHoles: true,
        rotateGalaxies: false,
      });

      const debug1 = layer.getBracketDebugState();
      expect(debug1.inPlaceBhFragmentShader).not.toContain('sin(hr');
      expect(debug1.inPlaceBhFragmentShader).toContain('segMinR');
      expect(debug1.selectionVisible).toBe(false);
      expect(debug1.hoverVisible).toBe(false);

      // Also check hovering mw-euclid-bulge at the same galactic core while bh-sgr-a is selected
      layer.update({
        scaleMode: 'milky-way',
        opacity: 1,
        elapsed: 1.6,
        dt: 0.016,
        camera,
        visibleGalaxyIds: null,
        selectedGalaxyId: null,
        hoveredGalaxyId: null,
        selectedLandmarkId: null,
        hoveredLandmarkId: 'mw-euclid-bulge',
        selectedBlackHoleId: 'bh-sgr-a',
        hoveredBlackHoleId: null,
        showDistanceRings: false,
        showDropStems: false,
        showGroupFilaments: false,
        showArmLabels: true,
        showBlackHoles: true,
        rotateGalaxies: false,
      });

      const debug2 = layer.getBracketDebugState();
      expect(debug2.selectionVisible).toBe(false);
      expect(debug2.hoverVisible).toBe(false);

      // Also check selecting mw-sgr-a while hovering bh-sgr-a
      layer.update({
        scaleMode: 'milky-way',
        opacity: 1,
        elapsed: 1.7,
        dt: 0.016,
        camera,
        visibleGalaxyIds: null,
        selectedGalaxyId: null,
        hoveredGalaxyId: null,
        selectedLandmarkId: 'mw-sgr-a',
        hoveredLandmarkId: null,
        selectedBlackHoleId: null,
        hoveredBlackHoleId: 'bh-sgr-a',
        showDistanceRings: false,
        showDropStems: false,
        showGroupFilaments: false,
        showArmLabels: true,
        showBlackHoles: true,
        rotateGalaxies: false,
      });

      const debug3 = layer.getBracketDebugState();
      expect(debug3.selectionVisible).toBe(false);
      expect(debug3.hoverVisible).toBe(false);

      layer.dispose();
    });
  });
});
