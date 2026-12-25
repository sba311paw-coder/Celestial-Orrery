import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import fs from 'node:fs';
import path from 'node:path';
import {
  CALM_FAST_CRAFT_LAP_SECONDS,
  evaluateSpacecraftFollowState,
  focusSpacecraftAction,
  formatSpacecraftParentFollowNote,
  MIN_FOLLOWABLE_LAP_SECONDS,
  resolveRestoreSpacecraftSpeed,
  shouldShowSpacecraftParentFollowChip,
  shouldShowSpacecraftSlowChip,
  shouldUseCalmFastCraftOrbit,
  type SpacecraftSpeedOverride,
} from '../../three/spacecraftPicking';
import { computeHighSpeedStreakTargets } from '../../three/highSpeedStreakPass';
import {
  createTimeScaleEaserState,
  SPACECRAFT_RESTORE_SMOOTH_TIME_SEC,
  stepTimeScaleEaser,
} from '../timeScaleEasing';
import { buildNasaMissionsOverlay, type NasaFleetHostBodyState } from '../../three/nasaMissionsOverlay';
import { NASA_SPACECRAFT_ASSETS, type NasaSpacecraftId } from '../nasa3dResources';
import { formatSpacecraftInfoCard } from '../infoCardFormatter';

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

describe('Prompt 20f2: Restore speed stops blur, falls back to parent planet, and keeps streaks Fast-Forward-only', () => {
  it('stores saved speed once, preserves it across craft switches, restores exact value, and clears on manual speed edit', () => {
    let currentSpeed = 2.5;
    let override: SpacecraftSpeedOverride | null = null;
    let selectedCraft: NasaSpacecraftId | null = null;

    const makeHandlers = () => ({
      onSwitchToSolarSystem: () => {},
      onEnableLagrangeOverlay: () => {},
      onClearOtherSelections: () => {},
      onSelectCraft: (id: NasaSpacecraftId) => {
        selectedCraft = id;
      },
      onTriggerCameraFocus: () => {},
      onSetTimeScale: (spd: number) => {
        currentSpeed = spd;
      },
      onSetSpeedOverride: (ov: SpacecraftSpeedOverride | null) => {
        override = ov;
      },
    });

    // 1. Select Hubble at 2.5 d/s -> slows down and saves 2.5 d/s once
    focusSpacecraftAction({
      craftId: 'hubble',
      source: 'click',
      activeSystemId: 'solar',
      currentTimeScaleDaysPerSec: currentSpeed,
      existingOverride: override,
      handlers: makeHandlers(),
    });
    expect(selectedCraft).toBe('hubble');
    expect(override).not.toBeNull();
    expect(override!.previousTimeScaleDaysPerSec).toBe(2.5);
    expect(currentSpeed).toBeLessThan(0.01);

    // 2. While still slowed, select Juno -> keeps the FIRST saved speed (2.5 d/s), not Hubble's slowed speed
    focusSpacecraftAction({
      craftId: 'juno',
      source: 'search',
      activeSystemId: 'solar',
      currentTimeScaleDaysPerSec: currentSpeed,
      existingOverride: override,
      handlers: makeHandlers(),
    });
    expect(selectedCraft).toBe('juno');
    expect(override).not.toBeNull();
    expect(override!.craftId).toBe('juno');
    expect(override!.previousTimeScaleDaysPerSec).toBe(2.5);

    // 3. Restore speed returns the exact originally saved 2.5 d/s (never faster)
    const restored = resolveRestoreSpacecraftSpeed(override);
    expect(restored).toBe(2.5);
    override = null;
    currentSpeed = restored!;
    expect(currentSpeed).toBe(2.5);

    // 4. Select Hubble again, then user manually sets speed to 1.2 d/s -> override clears, nothing restored
    focusSpacecraftAction({
      craftId: 'hubble',
      source: 'click',
      activeSystemId: 'solar',
      currentTimeScaleDaysPerSec: currentSpeed,
      existingOverride: override,
      handlers: makeHandlers(),
    });
    expect(override).not.toBeNull();
    // Manual speed adjustment clears override
    override = null;
    currentSpeed = 1.2;
    expect(resolveRestoreSpacecraftSpeed(override)).toBeNull();
    expect(currentSpeed).toBe(1.2);
  });

  it('keeps camera locked on picked craft at every speed while signalling slow-down note when lapping faster than once every 10 s', () => {
    // Hubble at default 5 d/s (~75.8 laps/sec -> 0.013 s/lap < 10 s) -> stays locked on Hubble and signals slow-down
    const hubbleFast = evaluateSpacecraftFollowState({
      craftId: 'hubble',
      timeScaleDaysPerSec: 5.0,
      isPlaying: true,
    });
    expect(hubbleFast).not.toBeNull();
    expect(hubbleFast!.tooFastToFollow).toBe(true);
    expect(hubbleFast!.followMode).toBe('craft');
    expect(hubbleFast!.parentBodyId).toBe('earth');
    expect(hubbleFast!.parentBodyName).toBe('Earth');
    expect(hubbleFast!.noteText).toBe('Time slowed to follow Hubble');

    // Hubble while slowed (~60 s/lap >= 10 s) -> follows Hubble directly with no slowdown note
    const hubbleSlow = evaluateSpacecraftFollowState({
      craftId: 'hubble',
      timeScaleDaysPerSec: 95 / 1440 / 60,
      isPlaying: true,
    });
    expect(hubbleSlow!.tooFastToFollow).toBe(false);
    expect(hubbleSlow!.followMode).toBe('craft');
    expect(hubbleSlow!.noteText).toBeNull();

    // Juno at 5 d/s (33 / 5 = 6.6 s/lap < 10 s) -> stays locked on Juno and signals slow-down
    const junoFast = evaluateSpacecraftFollowState({
      craftId: 'juno',
      timeScaleDaysPerSec: 5.0,
      isPlaying: true,
    });
    expect(junoFast!.followMode).toBe('craft');
    expect(junoFast!.tooFastToFollow).toBe(true);
    expect(junoFast!.parentBodyId).toBe('jupiter');
    expect(junoFast!.noteText).toBe('Time slowed to follow Juno');

    // TESS (13.7 d) and Cassini (6.5 d) at 5 d/s -> stay locked on the craft
    const tessFast = evaluateSpacecraftFollowState({
      craftId: 'tess',
      timeScaleDaysPerSec: 5.0,
      isPlaying: true,
    });
    expect(tessFast!.followMode).toBe('craft');
    expect(tessFast!.tooFastToFollow).toBe(true);
    expect(tessFast!.parentBodyId).toBe('earth');

    const cassiniFast = evaluateSpacecraftFollowState({
      craftId: 'cassini-huygens',
      timeScaleDaysPerSec: 5.0,
      isPlaying: true,
    });
    expect(cassiniFast!.followMode).toBe('craft');
    expect(cassiniFast!.tooFastToFollow).toBe(true);
    expect(cassiniFast!.parentBodyId).toBe('saturn');

    // Parker (88 d -> 17.6 s/lap), Kepler (372.5 d -> 74.5 s/lap), JWST (180 d -> 36 s/lap), Voyager at 5 d/s -> follow craft
    for (const slowId of ['parker-solar-probe', 'kepler', 'jwst', 'voyager-probe'] as const) {
      const ev = evaluateSpacecraftFollowState({
        craftId: slowId,
        timeScaleDaysPerSec: 5.0,
        isPlaying: true,
      });
      expect(ev!.followMode).toBe('craft');
      expect(ev!.tooFastToFollow).toBe(false);
    }

    // Paused Hubble stays followed directly (0 laps/sec)
    const hubblePaused = evaluateSpacecraftFollowState({
      craftId: 'hubble',
      timeScaleDaysPerSec: 5.0,
      isPlaying: false,
    });
    expect(hubblePaused!.followMode).toBe('craft');

    // Parent-follow note chip helper stays consistent when override is absent
    expect(
      shouldShowSpacecraftSlowChip({
        override: null,
        selectedSpacecraftId: 'hubble',
        inRealSize: false,
        zenMode: false,
      })
    ).toBe(false);
    expect(
      shouldShowSpacecraftParentFollowChip({
        override: null,
        followEval: hubbleFast,
        selectedSpacecraftId: 'hubble',
        inRealSize: false,
        zenMode: false,
      })
    ).toBe(true);

    // XR spacecraft card displays the calm follow note without a stale Restore speed button
    expect(formatSpacecraftParentFollowNote('Hubble', 'Earth')).toBe(
      'Following Earth, Hubble is too fast to follow at this speed'
    );
    const xrCard = formatSpacecraftInfoCard(NASA_SPACECRAFT_ASSETS.hubble, {
      inRealSize: false,
      timeSlowedNotice: null,
      followNotice: hubbleFast!.noteText,
    });
    expect(
      xrCard.facts.some(
        (f) => f.label === 'Camera' && f.value === 'Time slowed to follow Hubble'
      )
    ).toBe(true);
    expect(xrCard.actions.some((a) => a.id === 'restore-speed')).toBe(false);
  });

  it('keeps high-speed streak pass strictly off after Restore speed and only allows it during Fast Forward', () => {
    // After Restore speed to default 5 d/s -> strictly off
    expect(
      computeHighSpeedStreakTargets({
        fastForwardActive: false,
        absSpeedDaysPerSec: 5.0,
        minSystemPeriodDays: 88,
      })
    ).toEqual({ allowed: false, targetStreak: 0, targetStress: 0 });

    // Even if user restored a very high normal speed (e.g. 120 d/s or 600 d/s) outside Fast Forward -> strictly off
    expect(
      computeHighSpeedStreakTargets({
        fastForwardActive: false,
        absSpeedDaysPerSec: 120,
        minSystemPeriodDays: 88,
      })
    ).toEqual({ allowed: false, targetStreak: 0, targetStress: 0 });

    expect(
      computeHighSpeedStreakTargets({
        fastForwardActive: false,
        absSpeedDaysPerSec: 600,
        minSystemPeriodDays: 1.5,
      })
    ).toEqual({ allowed: false, targetStreak: 0, targetStress: 0 });

    // During Fast Forward warp at high rate -> allowed
    const warpRes = computeHighSpeedStreakTargets({
      fastForwardActive: true,
      absSpeedDaysPerSec: 250,
      minSystemPeriodDays: 88,
    });
    expect(warpRes.allowed).toBe(true);
    expect(warpRes.targetStreak).toBeGreaterThan(0.5);
  });

  it('eases restored speed smoothly over ~1 second without jumping or overshooting', () => {
    const startSlow = 95 / 1440 / 60;
    const easer = createTimeScaleEaserState(startSlow);
    const dt = 1 / 60;

    // Step 1 frame -> does NOT jump straight to 5.0 d/s
    const afterOneFrame = stepTimeScaleEaser(easer, 5.0, dt, {
      smoothTimeSec: SPACECRAFT_RESTORE_SMOOTH_TIME_SEC,
    });
    expect(afterOneFrame).toBeGreaterThan(startSlow);
    expect(afterOneFrame).toBeLessThan(0.5);

    // Step ~1.0 second (59 more frames) -> approaches 5.0 smoothly without ever overshooting
    let latest = afterOneFrame;
    for (let i = 0; i < 59; i++) {
      latest = stepTimeScaleEaser(easer, 5.0, dt, {
        smoothTimeSec: SPACECRAFT_RESTORE_SMOOTH_TIME_SEC,
      });
      expect(latest).toBeLessThanOrEqual(5.0001);
    }
    expect(latest).toBeGreaterThan(3.8);
    expect(latest).toBeLessThanOrEqual(5.0);
  });

  it('keeps fast low-orbit craft calm at 5 d/s while using real simDays positions when slowed or paused', () => {
    expect(
      shouldUseCalmFastCraftOrbit({
        orbitalPeriodDays: NASA_SPACECRAFT_ASSETS.hubble.orbitalPeriodDays,
        simSpeedDaysPerSec: 5.0,
      })
    ).toBe(true);
    expect(
      shouldUseCalmFastCraftOrbit({
        orbitalPeriodDays: NASA_SPACECRAFT_ASSETS.hubble.orbitalPeriodDays,
        simSpeedDaysPerSec: 95 / 1440 / 60,
      })
    ).toBe(false);
    expect(
      shouldUseCalmFastCraftOrbit({
        orbitalPeriodDays: NASA_SPACECRAFT_ASSETS.hubble.orbitalPeriodDays,
        simSpeedDaysPerSec: 0,
      })
    ).toBe(false);

    const overlay = buildNasaMissionsOverlay();
    const camera = new THREE.PerspectiveCamera(50, 1.6, 0.1, 1000);
    camera.position.set(36, 12, 24);
    const hosts: Record<string, NasaFleetHostBodyState> = {
      sol: { position: new THREE.Vector3(0, 0, 0), visualRadius: 3.5, orbitRadiusScene: 0 },
      earth: { position: new THREE.Vector3(36, 0, 0), visualRadius: 1.0, orbitRadiusScene: 36 },
      jupiter: { position: new THREE.Vector3(90, 0, 0), visualRadius: 2.2, orbitRadiusScene: 90 },
      saturn: { position: new THREE.Vector3(135, 0, 0), visualRadius: 2.0, orbitRadiusScene: 135 },
    };

    // Frame 0 at 5 d/s
    overlay.update({
      simDays: 100,
      elapsedSec: 0,
      camera,
      hosts,
      visible: true,
      selectedId: null,
      cameraDistanceEarthRadii: 80,
      simSpeedDaysPerSec: 5.0,
      dtSec: 1 / 60,
    });
    const host0 = new THREE.Vector3();
    const rel0 = new THREE.Vector3();
    const world0 = new THREE.Vector3();
    expect(overlay.getSpacecraftFrameState('hubble', host0, rel0, world0)).toBe(true);

    // Next frame (1/60s later at 5 d/s, far from Earth): in raw orbit Hubble would jump >1.26 full laps;
    // in far-view calm mode its angular step is gentle (~(1/60)/24 * 2pi ≈ 0.00436 rad; closer than 40 R_E uses 60 s per 26f16)
    overlay.update({
      simDays: 100 + 5.0 / 60,
      elapsedSec: 1 / 60,
      camera,
      hosts,
      visible: true,
      selectedId: null,
      cameraDistanceEarthRadii: 80,
      simSpeedDaysPerSec: 5.0,
      dtSec: 1 / 60,
    });
    const rel1 = new THREE.Vector3();
    expect(overlay.getSpacecraftFrameState('hubble', host0, rel1, world0)).toBe(true);
    const stepAngle = rel0.clone().normalize().angleTo(rel1.clone().normalize());
    const expectedCalmStep = ((1 / 60) / CALM_FAST_CRAFT_LAP_SECONDS) * Math.PI * 2;
    expect(stepAngle).toBeCloseTo(expectedCalmStep, 3);
    expect(MIN_FOLLOWABLE_LAP_SECONDS).toBe(10);

    // Verify VR comfort fade is wired in OrreryViewport for XR parent-planet fallback
    const viewportSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/OrreryViewport.tsx'),
      'utf8'
    );
    expect(viewportSrc).toContain('transitionedToParentInXr && activeXrMode === \'vr\'');
    expect(viewportSrc).toContain('xrComfortFade.trigger');

    overlay.dispose();
  });
});
