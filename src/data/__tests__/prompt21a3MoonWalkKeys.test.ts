import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { STAR_SYSTEMS } from '../systems';
import { LUNAR_WALK_SPEED_MS } from '../../surface/surfaceLocomotion';
import {
  isGlobalShortcutPausedDuringSurfaceWalk,
  isSurfaceWalkMovementCode,
} from '../../surface/surfaceWalkKeys';
import { createMoonSurfaceExperience } from '../../three/surfaceWalk/moonSurfaceScene';

const ROOT = process.cwd();

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

describe('Prompt 21a3: Moon walk captures keyboard shortcuts cleanly', () => {
  it('pauses App.tsx global shortcuts while surfaceWalkBodyId is set, except Escape, and resumes after exit', () => {
    const appSrc = readProjectFile('src/App.tsx');

    // Verify App.tsx pauses global shortcuts right after handling Escape using the shared guard
    const globalEffectStart = appSrc.indexOf('// Global Keyboard Shortcuts');
    const globalEffectEnd = appSrc.indexOf('window.addEventListener(\'keydown\', onKeyDown);', globalEffectStart);
    expect(globalEffectStart).toBeGreaterThan(-1);
    expect(globalEffectEnd).toBeGreaterThan(globalEffectStart);

    const keyHandlerBody = appSrc.slice(globalEffectStart, globalEffectEnd);
    const escIdx = keyHandlerBody.indexOf("if (e.key === 'Escape')");
    const guardIdx = keyHandlerBody.indexOf(
      'if (isGlobalShortcutPausedDuringSurfaceWalk(surfaceWalkBodyId, e.key))'
    );
    const arrowIdx = keyHandlerBody.indexOf("else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight')");
    const spaceIdx = keyHandlerBody.indexOf("if (e.code === 'Space')");
    const screenshotIdx = keyHandlerBody.indexOf("else if ((e.key === 's' || e.key === 'S') && !e.shiftKey)");

    expect(escIdx).toBeGreaterThan(-1);
    expect(guardIdx).toBeGreaterThan(escIdx);
    expect(spaceIdx).toBeGreaterThan(guardIdx);
    expect(arrowIdx).toBeGreaterThan(guardIdx);
    expect(screenshotIdx).toBeGreaterThan(guardIdx);

    // Escape runs BEFORE the guard and calls requestBackToOrbit / handleExitSurfaceWalk
    expect(keyHandlerBody.slice(escIdx, guardIdx)).toContain('else if (surfaceWalkBodyId)');
    expect(keyHandlerBody.slice(escIdx, guardIdx)).toContain('requestBackToOrbit');

    // Simulate App global keydown logic around the shared guard
    let surfaceWalkBodyId: 'moon' | null = 'moon';
    let focusedBodyId = 'earth';
    let isPlaying = true;
    const handleExportScreenshot = vi.fn();
    const requestBackToOrbit = vi.fn(() => {
      surfaceWalkBodyId = null;
    });

    const simulateAppGlobalKeyDown = (e: { key: string; code: string }) => {
      if (e.key === 'Escape') {
        if (surfaceWalkBodyId) {
          requestBackToOrbit();
        }
        return;
      }
      if (isGlobalShortcutPausedDuringSurfaceWalk(surfaceWalkBodyId, e.key)) {
        return;
      }
      if (e.code === 'Space') {
        isPlaying = !isPlaying;
      } else if (e.key === 'ArrowLeft') {
        focusedBodyId = 'venus';
      } else if (e.key === 's' || e.key === 'S') {
        handleExportScreenshot();
      }
    };

    // While walk is open: ArrowLeft, Space, S, W/A/D do NOT trigger app shortcuts
    simulateAppGlobalKeyDown({ key: 'ArrowLeft', code: 'ArrowLeft' });
    simulateAppGlobalKeyDown({ key: ' ', code: 'Space' });
    simulateAppGlobalKeyDown({ key: 's', code: 'KeyS' });
    expect(focusedBodyId).toBe('earth');
    expect(isPlaying).toBe(true);
    expect(handleExportScreenshot).not.toHaveBeenCalled();

    // Esc still exits the walk
    simulateAppGlobalKeyDown({ key: 'Escape', code: 'Escape' });
    expect(requestBackToOrbit).toHaveBeenCalledTimes(1);
    expect(surfaceWalkBodyId).toBeNull();

    // After exit: global shortcuts work again
    simulateAppGlobalKeyDown({ key: 'ArrowLeft', code: 'ArrowLeft' });
    simulateAppGlobalKeyDown({ key: ' ', code: 'Space' });
    simulateAppGlobalKeyDown({ key: 's', code: 'KeyS' });
    expect(focusedBodyId).toBe('venus');
    expect(isPlaying).toBe(false);
    expect(handleExportScreenshot).toHaveBeenCalledTimes(1);
  });

  it('registers capture-phase window key listeners on the Moon walk, stops walk keys from reaching other listeners, moves at walking speed on W, and restores shortcuts on dispose', () => {
    const captureListeners = new Map<string, Set<EventListenerOrEventListenerObject>>();
    const bubbleListeners = new Map<string, Set<EventListenerOrEventListenerObject>>();

    const origWindow = (globalThis as { window?: unknown }).window;
    const origDoc = (globalThis as { document?: unknown }).document;
    const origImage = (globalThis as { Image?: unknown }).Image;

    const fakeCtx = {
      createImageData: (w: number, h: number) => ({
        data: new Uint8ClampedArray(w * h * 4),
      }),
      putImageData: vi.fn(),
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      font: '',
      textAlign: 'center',
      textBaseline: 'middle',
      fillRect: vi.fn(),
      strokeRect: vi.fn(),
      clearRect: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      arc: vi.fn(),
      ellipse: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      fillText: vi.fn(),
      createLinearGradient: () => ({ addColorStop: vi.fn() }),
    };

    const fakeDoc = {
      createElement: (tag: string) => {
        if (tag === 'canvas') {
          return { width: 256, height: 256, getContext: () => fakeCtx };
        }
        return { addEventListener: vi.fn(), removeEventListener: vi.fn() };
      },
      createElementNS: () => ({
        crossOrigin: '',
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        src: '',
      }),
    };

    const isCaptureOption = (opts?: boolean | AddEventListenerOptions) =>
      typeof opts === 'boolean' ? opts : Boolean(opts?.capture);

    const fakeWindow = {
      addEventListener: (
        ev: string,
        fn: EventListenerOrEventListenerObject,
        opts?: boolean | AddEventListenerOptions
      ) => {
        const bucket = isCaptureOption(opts) ? captureListeners : bubbleListeners;
        if (!bucket.has(ev)) bucket.set(ev, new Set());
        bucket.get(ev)!.add(fn);
      },
      removeEventListener: (
        ev: string,
        fn: EventListenerOrEventListenerObject,
        opts?: boolean | EventListenerOptions
      ) => {
        const bucket = isCaptureOption(opts) ? captureListeners : bubbleListeners;
        bucket.get(ev)?.delete(fn);
      },
    };

    const dispatchSyntheticKey = (evName: 'keydown' | 'keyup', code: string, key: string) => {
      let stopped = false;
      let stoppedImmediate = false;
      let prevented = false;
      const evObj = {
        code,
        key,
        repeat: false,
        target: {},
        preventDefault: () => {
          prevented = true;
        },
        stopPropagation: () => {
          stopped = true;
        },
        stopImmediatePropagation: () => {
          stoppedImmediate = true;
          stopped = true;
        },
      };

      for (const fn of Array.from(captureListeners.get(evName) ?? [])) {
        if (stoppedImmediate) break;
        if (typeof fn === 'function') fn(evObj as unknown as Event);
      }
      if (!stopped) {
        for (const fn of Array.from(bubbleListeners.get(evName) ?? [])) {
          if (stoppedImmediate) break;
          if (typeof fn === 'function') fn(evObj as unknown as Event);
        }
      }
      return { stopped, prevented };
    };

    class FakeImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_v: string) {
        // skip
      }
    }

    (globalThis as { window?: unknown }).window = fakeWindow;
    (globalThis as { document?: unknown }).document = fakeDoc;
    (globalThis as { Image?: unknown }).Image = FakeImage;

    try {
      // Simulate App.tsx global bubble key listener attached alongside the walk
      const appShortcutsTriggered: string[] = [];
      const appBubbleKeyListener = (ev: KeyboardEvent) => {
        appShortcutsTriggered.push(ev.code);
      };
      fakeWindow.addEventListener('keydown', appBubbleKeyListener as EventListener);

      const domElement = {
        tabIndex: -1,
        getAttribute: () => null,
        setAttribute: vi.fn(),
        removeAttribute: vi.fn(),
        focus: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      } as unknown as HTMLElement;

      const camera = new THREE.PerspectiveCamera(46, 1.6, 0.2, 4200);
      let latestAirborne = false;
      let latestWalkedM = 0;

      const exp = createMoonSurfaceExperience({
        system: STAR_SYSTEMS[0],
        simDays: 9836,
        camera,
        domElement,
        maxAnisotropy: 4,
        isSoftwareGl: true,
        environmentTexture: null,
        onTelemetry: (snap) => {
          latestAirborne = snap.isAirborne;
          latestWalkedM = snap.distanceWalkedM;
        },
        onCompleteExit: vi.fn(),
      });

      // Walk registered capture listeners on window for keydown & keyup
      expect(captureListeners.get('keydown')?.size).toBe(1);
      expect(captureListeners.get('keyup')?.size).toBe(1);

      exp.commands.skipToSurface();
      const xrRig = new THREE.Group();

      // Verify walk keys are stopped in capture phase and never reach appBubbleKeyListener
      for (const [code, key] of [
        ['KeyW', 'w'],
        ['KeyA', 'a'],
        ['KeyS', 's'],
        ['KeyD', 'd'],
        ['ArrowUp', 'ArrowUp'],
        ['ArrowDown', 'ArrowDown'],
        ['ArrowLeft', 'ArrowLeft'],
        ['ArrowRight', 'ArrowRight'],
        ['Space', ' '],
      ] as const) {
        expect(isSurfaceWalkMovementCode(code)).toBe(true);
        const res = dispatchSyntheticKey('keydown', code, key);
        expect(res.stopped).toBe(true);
        expect(res.prevented).toBe(true);
        dispatchSyntheticKey('keyup', code, key);
      }
      expect(appShortcutsTriggered).toEqual([]);

      // Escape still reaches app listener cleanly
      const escRes = dispatchSyntheticKey('keydown', 'Escape', 'Escape');
      expect(escRes.stopped).toBe(false);
      expect(appShortcutsTriggered).toEqual(['Escape']);

      // Hold W for 1.0 s (20 x 0.05 s frames) -> walks forward at LUNAR_WALK_SPEED_MS (2.2 m/s)
      let fakeNowMs = 1000;
      const nowSpy = vi.spyOn(performance, 'now').mockImplementation(() => fakeNowMs);
      try {
        const before = exp.getCameraSnapshotForDebug!();
        dispatchSyntheticKey('keydown', 'KeyW', 'w');
        for (let i = 0; i < 20; i++) {
          fakeNowMs += 70;
          exp.updateFrame({
            dtSec: 0.05,
            simDays: 9836,
            system: STAR_SYSTEMS[0],
            isXrPresenting: false,
            xrSession: null,
            xrRig,
            xrCamera: null,
          });
        }
        dispatchSyntheticKey('keyup', 'KeyW', 'w');
        const after = exp.getCameraSnapshotForDebug!();
        const forwardMovedM = Math.hypot(after.x - before.x, after.z - before.z);
        expect(forwardMovedM).toBeCloseTo(LUNAR_WALK_SPEED_MS * 1.0, 1);
        expect(latestWalkedM).toBeGreaterThan(1.0);
        expect(latestWalkedM).toBeCloseTo(forwardMovedM, 2);

        // Press Space to hop
        fakeNowMs += 70;
        dispatchSyntheticKey('keydown', 'Space', ' ');
        exp.updateFrame({
          dtSec: 0.05,
          simDays: 9836,
          system: STAR_SYSTEMS[0],
          isXrPresenting: false,
          xrSession: null,
          xrRig,
          xrCamera: null,
        });
        dispatchSyntheticKey('keyup', 'Space', ' ');
        expect(latestAirborne).toBe(true);
      } finally {
        nowSpy.mockRestore();
      }

      // Exit: capture listeners are removed and global bubble listener gets keys again
      exp.dispose();
      expect(captureListeners.get('keydown')?.size).toBe(0);
      expect(captureListeners.get('keyup')?.size).toBe(0);

      appShortcutsTriggered.length = 0;
      dispatchSyntheticKey('keydown', 'ArrowLeft', 'ArrowLeft');
      dispatchSyntheticKey('keydown', 'Space', ' ');
      dispatchSyntheticKey('keydown', 'KeyS', 's');
      expect(appShortcutsTriggered).toEqual(['ArrowLeft', 'Space', 'KeyS']);
    } finally {
      if (origWindow === undefined) {
        delete (globalThis as { window?: unknown }).window;
      } else {
        (globalThis as { window?: unknown }).window = origWindow;
      }
      if (origDoc === undefined) {
        delete (globalThis as { document?: unknown }).document;
      } else {
        (globalThis as { document?: unknown }).document = origDoc;
      }
      if (origImage === undefined) {
        delete (globalThis as { Image?: unknown }).Image;
      } else {
        (globalThis as { Image?: unknown }).Image = origImage;
      }
    }
  });
});
