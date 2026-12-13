import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

vi.mock('../../three/nasaAssetLoader', () => ({
  loadNormalizedGlbModel: () => Promise.resolve(null),
  disposeClonedModelTree: () => {},
}));

import {
  boxesOverlapWithPadding,
  boxOverlapsCircleWithPadding,
  declutterScreenLabels,
  DeclutterLabelCandidate,
  ScreenKeepOutCircle,
} from '../../utils/labelDeclutter';
import {
  buildGalacticLayer,
  computeCoreParticleClearFade,
} from '../../three/galacticLayer';

function withNodeDomStub<T>(fn: () => T): T {
  const prevDocument = (globalThis as { document?: unknown }).document;
  const noopGrad = { addColorStop: () => {} };
  const noopCtx = {
    createRadialGradient: () => noopGrad,
    createLinearGradient: () => noopGrad,
    fillRect: () => {},
    clearRect: () => {},
    beginPath: () => {},
    arc: () => {},
    stroke: () => {},
    fill: () => {},
    save: () => {},
    restore: () => {},
    translate: () => {},
    scale: () => {},
    rotate: () => {},
    moveTo: () => {},
    lineTo: () => {},
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    globalAlpha: 1,
  };
  (globalThis as { document?: unknown }).document = {
    createElement: () => ({
      width: 128,
      height: 128,
      getContext: () => noopCtx,
    }),
    createElementNS: () => ({
      addEventListener: () => {},
      removeEventListener: () => {},
      setAttribute: () => {},
      src: '',
    }),
  };
  try {
    return fn();
  } finally {
    if (prevDocument === undefined) {
      delete (globalThis as { document?: unknown }).document;
    } else {
      (globalThis as { document?: unknown }).document = prevDocument;
    }
  }
}

describe('Prompt 18c — Sgr A* close-up shadow occlusion, keep-out declutterer, and smooth core glow', () => {
  it('ensures no galaxy-layer Points or Sprite near the core has depthTest=false or renderOrder above the black hole shadow mesh, and replaces the 8-bit core sprite with a dithered shader glow', () => {
    withNodeDomStub(() => {
      const layer = buildGalacticLayer();
      const camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 10000);
      camera.position.set(0, 14, 33);
      camera.lookAt(0, 0, 0);
      camera.updateMatrixWorld();

      layer.update({
        elapsed: 1.5,
        dt: 0.016,
        camera,
        scaleMode: 'milky-way',
        opacity: 1,
        selectedGalaxyId: null,
        selectedLandmarkId: null,
        selectedBlackHoleId: 'bh-sgr-a',
        visibleGalaxyIds: null,
        showDistanceRings: true,
        showDropStems: false,
        showGroupFilaments: false,
        showArmLabels: true,
        showBlackHoles: true,
        showGalacticStructures: true,
        useEhtImageQuad: false,
      });

      const shadowMesh = layer.root.getObjectByName('in-place-black-hole-shadow') as THREE.Mesh | undefined;
      expect(shadowMesh).toBeDefined();
      const shadowRenderOrder = shadowMesh!.renderOrder;
      expect(shadowRenderOrder).toBe(13);

      const shadowMat = shadowMesh!.material as THREE.ShaderMaterial;
      expect(shadowMat.depthTest).toBe(true);
      expect(shadowMat.depthWrite).toBe(true);
      // At focus standoff (~36 scene units), shadow must already be fully opaque black (1.0)
      expect(shadowMat.uniforms.uOpacity.value).toBeCloseTo(1.0, 2);

      // Traverse the entire galaxy layer: no Points or Sprite may ignore depth or draw after the shadow
      let inspectedPointsOrSprites = 0;
      layer.root.traverse((obj) => {
        if (obj instanceof THREE.Points || obj instanceof THREE.Sprite) {
          inspectedPointsOrSprites++;
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const mat of mats) {
            expect(mat.depthTest).toBe(true);
          }
          expect(obj.renderOrder).toBeLessThanOrEqual(shadowRenderOrder);
        }
      });
      expect(inspectedPointsOrSprites).toBeGreaterThan(5);

      // Core glow must be the smooth dithered shader mesh (not a Sprite) drawing behind the shadow
      const coreGlowMesh = layer.root.getObjectByName('milky-way-core-smooth-glow') as THREE.Mesh | undefined;
      expect(coreGlowMesh).toBeDefined();
      expect(coreGlowMesh instanceof THREE.Mesh).toBe(true);
      expect(coreGlowMesh!.renderOrder).toBeLessThan(shadowRenderOrder);
      const coreGlowMat = coreGlowMesh!.material as THREE.ShaderMaterial;
      expect(coreGlowMat.depthTest).toBe(true);
      expect(coreGlowMat.fragmentShader).toContain('255.0');

      // Active shadow keep-out metadata must be reported in close-up
      const outCenter = new THREE.Vector3();
      const shadowSpec = layer.getActiveInPlaceShadowSpec(outCenter);
      expect(shadowSpec.active).toBe(true);
      expect(shadowSpec.target).toBe('sgra');
      expect(shadowSpec.shadowRadiusScene).toBeGreaterThan(1.0);
      expect(shadowSpec.keepOutRadiusScene).toBeGreaterThan(shadowSpec.shadowRadiusScene);

      layer.dispose();
    });
  });

  it('never places any label overlapping a pinned black hole keep-out circle, while keeping pinned Sgr A* visible outside the circle', () => {
    const keepOutCircle: ScreenKeepOutCircle = {
      x: 640,
      y: 360,
      radius: 92,
      ownerId: 'mw-bh:bh-sgr-a',
    };

    const candidates: DeclutterLabelCandidate[] = [
      // Pinned Sgr A* positioned just outside the top of the keep-out circle
      {
        id: 'mw-bh:bh-sgr-a',
        x: keepOutCircle.x,
        y: keepOutCircle.y - keepOutCircle.radius - 10,
        width: 146,
        height: 24,
        priority: 1100,
        distance: 36,
        pinned: true,
        bypassCap: true,
        fallbackPositions: [
          { x: keepOutCircle.x, y: keepOutCircle.y + keepOutCircle.radius + 36 },
        ],
      },
      // Euclid Milky Way Bulge Field landing inside the shadow circle, with outside-circle fallbacks
      {
        id: 'mw-lm:mw-euclid-bulge',
        x: 648,
        y: 372,
        width: 184,
        height: 24,
        priority: 380,
        distance: 34,
        fallbackPositions: [
          { x: keepOutCircle.x, y: keepOutCircle.y + keepOutCircle.radius + 36 },
          { x: keepOutCircle.x + keepOutCircle.radius + 106, y: keepOutCircle.y + 12 },
        ],
      },
      // Sgr B2 sitting right inside the shadow circle with NO room to escape if crowded
      {
        id: 'mw-lm:mw-sgr-b2',
        x: 642,
        y: 358,
        width: 142,
        height: 24,
        priority: 380,
        distance: 35,
      },
    ];

    // Add 20 more labels clustered directly over the shadow circle
    for (let i = 0; i < 20; i++) {
      candidates.push({
        id: `mw-lm:core-clutter-${i}`,
        x: keepOutCircle.x + ((i % 5) - 2) * 18,
        y: keepOutCircle.y + (Math.floor(i / 5) - 2) * 16,
        width: 130,
        height: 24,
        priority: 500 + (i % 3) * 40,
        distance: 30 + i,
      });
    }

    const placements = declutterScreenLabels(candidates, {
      paddingPx: 4,
      maxVisible: 14,
      keepOutCircles: [keepOutCircle],
      viewportWidth: 1280,
      viewportHeight: 720,
    });

    // Pinned Sgr A* must stay visible and clear of the keep-out circle
    const sgrA = placements.get('mw-bh:bh-sgr-a');
    expect(sgrA?.visible).toBe(true);
    expect(boxOverlapsCircleWithPadding(sgrA!.box!, keepOutCircle, 4)).toBe(false);

    // Euclid Bulge Field must move to its outside-circle fallback (never over the shadow)
    const euclid = placements.get('mw-lm:mw-euclid-bulge');
    expect(euclid?.visible).toBe(true);
    expect(euclid?.offsetY).not.toBe(0);
    expect(boxOverlapsCircleWithPadding(euclid!.box!, keepOutCircle, 4)).toBe(false);

    // Sgr B2 and all 20 clutter labels inside the circle with no outside fallback must hide
    expect(placements.get('mw-lm:mw-sgr-b2')?.visible).toBe(false);
    for (let i = 0; i < 20; i++) {
      expect(placements.get(`mw-lm:core-clutter-${i}`)?.visible).toBe(false);
    }

    // Every visible label box must clear the keep-out circle and every other visible label
    const visibleBoxes = Array.from(placements.values())
      .filter((p) => p.visible && p.box !== null)
      .map((p) => p.box!);
    for (let i = 0; i < visibleBoxes.length; i++) {
      expect(boxOverlapsCircleWithPadding(visibleBoxes[i], keepOutCircle, 4)).toBe(false);
      for (let j = i + 1; j < visibleBoxes.length; j++) {
        expect(boxesOverlapWithPadding(visibleBoxes[i], visibleBoxes[j], 4)).toBe(false);
      }
    }
  });

  it('fades bulge particles smoothly from 0 at the galactic centre to 1 far away, and activates clear strength only in close-up (full-shader and Smooth modes)', () => {
    // Pure spatial clear-zone profile
    expect(computeCoreParticleClearFade(0)).toBe(0);
    expect(computeCoreParticleClearFade(1.5)).toBe(0);
    expect(computeCoreParticleClearFade(3.2)).toBe(0);

    const midFade = computeCoreParticleClearFade(5.95);
    expect(midFade).toBeGreaterThan(0.2);
    expect(midFade).toBeLessThan(0.8);

    expect(computeCoreParticleClearFade(8.7)).toBe(1);
    expect(computeCoreParticleClearFade(40)).toBe(1);

    withNodeDomStub(() => {
      const layer = buildGalacticLayer();
      const camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 10000);

      for (const useEhtImageQuad of [false, true]) {
        // Overview distance (~247 scene units): core clear zone must be inactive (0)
        camera.position.set(0, 148, 198);
        camera.lookAt(0, 0, 0);
        camera.updateMatrixWorld();
        layer.update({
          elapsed: 1.0,
          dt: 0.05,
          camera,
          scaleMode: 'milky-way',
          opacity: 1,
          selectedGalaxyId: null,
          selectedLandmarkId: null,
          visibleGalaxyIds: null,
          showDistanceRings: true,
          showDropStems: false,
          showGroupFilaments: false,
          showArmLabels: true,
          showBlackHoles: true,
          showGalacticStructures: true,
          useEhtImageQuad,
        });
        const farClear = layer.getCoreParticleClearState();
        expect(farClear.strength).toBe(0);

        // Close-up on Sgr A* (~36 scene units): clear zone must be strongly active
        camera.position.set(0, 14, 33);
        camera.lookAt(0, 0, 0);
        camera.updateMatrixWorld();
        layer.update({
          elapsed: 2.0,
          dt: 0.05,
          camera,
          scaleMode: 'milky-way',
          opacity: 1,
          selectedGalaxyId: null,
          selectedLandmarkId: null,
          selectedBlackHoleId: 'bh-sgr-a',
          visibleGalaxyIds: null,
          showDistanceRings: true,
          showDropStems: false,
          showGroupFilaments: false,
          showArmLabels: true,
          showBlackHoles: true,
          showGalacticStructures: true,
          useEhtImageQuad,
        });
        const closeClear = layer.getCoreParticleClearState();
        expect(closeClear.strength).toBeGreaterThan(0.85);
        expect(closeClear.radius).toBeGreaterThan(2.0);
        expect(closeClear.fadeSpan).toBeGreaterThan(2.0);
      }

      layer.dispose();
    });
  });
});
