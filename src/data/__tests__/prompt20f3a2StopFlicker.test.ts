import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import {
  createFrameStabilityTracker,
  shouldResizeViewport,
  stepHysteresisHigh,
  stepHysteresisLow,
} from '../../three/viewportRenderGuard';
import {
  PostBloomSpacecraftPass,
  shouldRenderSpacecraftPostBloom,
} from '../../three/postBloomSpacecraftPass';

const ROOT_DIR = process.cwd();

describe('Prompt 20f3a2: Stop whole-screen flicker in Solar System & Earth views', () => {
  it('keeps thresholded render switches steady (<= 1 toggle) over 300 simulated jittering frames', () => {
    let stressBloom = false;
    let galBloomAllowed = true;
    let streaksActive = false;
    let primaryFlare = false;
    let postBloomActive = false;

    let bloomToggles = 0;
    let prevBloom = false;
    let streakToggles = 0;
    let prevStreak = false;
    let flareToggles = 0;
    let prevFlare = false;
    let postBloomToggles = 0;
    let prevPostBloom = false;

    for (let f = 0; f < 300; f++) {
      const wave = Math.sin(f * 0.6) * 0.002;
      const stress = 0.01 + wave;
      const galBlend = 0.05 + Math.sin(f * 0.4) * 0.005;
      stressBloom = stepHysteresisHigh(stressBloom, stress, 0.014, 0.006);
      galBloomAllowed = stepHysteresisLow(galBloomAllowed, galBlend, 0.04, 0.08);
      const bloomOn = stressBloom && galBloomAllowed;
      if (f > 0 && bloomOn !== prevBloom) bloomToggles++;
      prevBloom = bloomOn;

      const streakVal = 0.004 + Math.sin(f * 0.5) * 0.0008;
      streaksActive = stepHysteresisHigh(streaksActive, streakVal, 0.008, 0.002);
      if (f > 0 && streaksActive !== prevStreak) streakToggles++;
      prevStreak = streaksActive;

      const brightness = 0.003 + Math.sin(f * 0.55) * 0.0008;
      primaryFlare = stepHysteresisHigh(primaryFlare, brightness, 0.005, 0.0015);
      if (f > 0 && primaryFlare !== prevFlare) flareToggles++;
      prevFlare = primaryFlare;

      // Distance oscillates around maxFollowDist = 12.6 (0.45 * 28)
      const craftDist = 12.6 + Math.sin(f * 0.45) * 0.15;
      postBloomActive = shouldRenderSpacecraftPostBloom({
        selectedCraftId: 'hubble',
        followMode: 'craft',
        cameraDistanceScene: craftDist,
        craftRadiusScene: 0.45,
        isRealSizeActive: false,
        isInteriorDiveActive: false,
        isXrPresenting: false,
        isGalaxyView: false,
        isStarClusterView: false,
        wasActive: postBloomActive,
      });
      if (f > 0 && postBloomActive !== prevPostBloom) postBloomToggles++;
      prevPostBloom = postBloomActive;
    }

    expect(bloomToggles).toBeLessThanOrEqual(1);
    expect(streakToggles).toBeLessThanOrEqual(1);
    expect(flareToggles).toBeLessThanOrEqual(1);
    expect(postBloomToggles).toBeLessThanOrEqual(1);

    // Genuine transition well past the exit threshold still turns OFF cleanly
    expect(
      shouldRenderSpacecraftPostBloom({
        selectedCraftId: 'hubble',
        followMode: 'craft',
        cameraDistanceScene: 20,
        craftRadiusScene: 0.45,
        isRealSizeActive: false,
        isInteriorDiveActive: false,
        isXrPresenting: false,
        isGalaxyView: false,
        isStarClusterView: false,
        wasActive: true,
      })
    ).toBe(false);
  });

  it('keeps the render path identical frame-to-frame in a steady Solar System view', () => {
    const tracker = createFrameStabilityTracker();
    for (let f = 0; f < 300; f++) {
      tracker.record('composer', true);
    }
    const snap = tracker.getSnapshot();
    expect(snap.frames).toBe(300);
    expect(snap.renderPathChanges).toBe(0);
    expect(snap.bloomToggleCount).toBe(0);
    expect(snap.resizeCount).toBe(0);
  });

  it('restores all renderer, scene, shadow, layer, target, and visibility state after PostBloomSpacecraftPass even when render throws or setTarget changes mid-frame', () => {
    const scene = new THREE.Scene();
    const origBg = new THREE.Color(0x05070d);
    scene.background = origBg;
    const camera = new THREE.PerspectiveCamera(48, 16 / 9, 0.1, 1000);

    const sunLight = new THREE.PointLight(0xffffff, 2);
    const origLightMask = sunLight.layers.mask;
    scene.add(sunLight);

    const earthMesh = new THREE.Mesh(
      new THREE.SphereGeometry(1, 8, 8),
      new THREE.MeshStandardMaterial()
    );
    const origEarthMask = earthMesh.layers.mask;
    scene.add(earthMesh);

    const craftA = new THREE.Group();
    const craftAMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.4, 0.4, 0.8),
      new THREE.MeshStandardMaterial()
    );
    const origCraftMask = craftAMesh.layers.mask;
    craftA.add(craftAMesh);
    scene.add(craftA);

    const pass = new PostBloomSpacecraftPass(scene, camera);

    // Case 1: setTarget(null) while hidden must restore previous craft visibility
    pass.setTarget({ craftMeshRoot: craftA, occluderMeshes: [earthMesh] });
    pass.prepareBeforeComposer();
    expect(craftA.visible).toBe(false);
    pass.setTarget(null);
    expect(craftA.visible).toBe(true);

    // Case 2: renderer.render() throwing mid-pass restores every saved state field
    pass.setTarget({ craftMeshRoot: craftA, occluderMeshes: [earthMesh] });
    pass.prepareBeforeComposer();
    expect(craftA.visible).toBe(false);

    const prevTarget = new THREE.WebGLRenderTarget(64, 64);
    const readBuf = new THREE.WebGLRenderTarget(64, 64);
    const writeBuf = new THREE.WebGLRenderTarget(64, 64);
    let currentTarget: THREE.WebGLRenderTarget | null = prevTarget;

    const throwingRenderer = {
      autoClear: true,
      shadowMap: { autoUpdate: true },
      getRenderTarget: () => currentTarget,
      setRenderTarget: vi.fn((t: THREE.WebGLRenderTarget | null) => {
        currentTarget = t;
      }),
      clearDepth: vi.fn(),
      render: vi.fn(() => {
        expect(throwingRenderer.shadowMap.autoUpdate).toBe(false);
        throw new Error('simulated WebGL draw failure');
      }),
    } as unknown as THREE.WebGLRenderer;

    expect(() => pass.render(throwingRenderer, writeBuf, readBuf)).toThrow(
      'simulated WebGL draw failure'
    );
    pass.restoreAfterComposer();

    expect(craftA.visible).toBe(true);
    expect(currentTarget).toBe(prevTarget);
    expect(throwingRenderer.autoClear).toBe(true);
    expect(throwingRenderer.shadowMap.autoUpdate).toBe(true);
    expect(camera.layers.mask).toBe(1);
    expect(earthMesh.layers.mask).toBe(origEarthMask);
    expect(craftAMesh.layers.mask).toBe(origCraftMask);
    expect(sunLight.layers.mask).toBe(origLightMask);
    expect(scene.background).toBe(origBg);
    expect(scene.overrideMaterial).toBeNull();

    pass.dispose();
    prevTarget.dispose();
    readBuf.dispose();
    writeBuf.dispose();
    earthMesh.geometry.dispose();
    (earthMesh.material as THREE.Material).dispose();
    craftAMesh.geometry.dispose();
    (craftAMesh.material as THREE.Material).dispose();
  });

  it('resizes at most once per real size change and coalesces composer resize without double setPixelRatio/setSize', () => {
    let lastW = 1440;
    let lastH = 900;
    let lastDpr = 2;
    let setSizeCalls = 0;

    const resizeIfNeeded = (w: number, h: number, dpr: number) => {
      if (
        !shouldResizeViewport({
          nextWidth: w,
          nextHeight: h,
          nextDpr: dpr,
          prevWidth: lastW,
          prevHeight: lastH,
          prevDpr: lastDpr,
          isXrPresenting: false,
        })
      ) {
        return;
      }
      lastW = w;
      lastH = h;
      lastDpr = dpr;
      setSizeCalls++;
    };

    // Repeated identical notifications (e.g. HUD CSS variable ticks) cause 0 resizes
    for (let i = 0; i < 30; i++) resizeIfNeeded(1440, 900, 2);
    expect(setSizeCalls).toBe(0);

    // One real desktop change and one real phone change -> exactly 2 resizes
    resizeIfNeeded(1441, 900, 2);
    resizeIfNeeded(1441, 900, 2);
    resizeIfNeeded(390, 844, 2);
    resizeIfNeeded(390, 844, 2);
    expect(setSizeCalls).toBe(2);

    // Source guarantees: rAF-coalesced resize and no composer.setPixelRatio() double-setSize
    const viewportSrc = fs.readFileSync(
      path.join(ROOT_DIR, 'src/components/OrreryViewport.tsx'),
      'utf8'
    );
    expect(viewportSrc).toContain('pendingResizeRaf = requestAnimationFrame(onResize)');
    expect(viewportSrc).not.toContain('composer.setPixelRatio(');

    // HUD hook avoids redundant CSS variable writes / event dispatches when heights are steady
    const hudHookSrc = fs.readFileSync(
      path.join(ROOT_DIR, 'src/hooks/useHudBarMetrics.ts'),
      'utf8'
    );
    expect(hudHookSrc).toContain('if (cssChanged)');
  });

  it('removes undefined GLSL exp(-pow(signed, 2.0)) NaN traps and applies polygonOffset to planet cloud/atmosphere shells', () => {
    const modelsSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/three/celestialModels.ts'), 'utf8');
    const flarePassSrc = fs.readFileSync(
      path.join(ROOT_DIR, 'src/three/stellarLensFlarePass.ts'),
      'utf8'
    );
    const sunFlareSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/three/sunLensFlare.ts'), 'utf8');

    expect(modelsSrc).not.toContain('exp(-pow(');
    expect(flarePassSrc).not.toContain('exp(-pow(');
    expect(sunFlareSrc).not.toContain('exp(-pow(');
    expect(modelsSrc).toContain('rim > 0.0 ? pow(rim, uRimPower) : 0.0');
    expect(modelsSrc).toContain('polygonOffsetFactor: -1');
    expect(modelsSrc).toContain('polygonOffsetFactor: -2');
  });
});
