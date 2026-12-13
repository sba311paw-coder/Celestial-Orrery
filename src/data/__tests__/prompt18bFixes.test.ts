import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

vi.mock('../../three/nasaAssetLoader', () => ({
  loadNormalizedGlbModel: () => Promise.resolve(null),
  disposeClonedModelTree: () => {},
}));

import {
  boxesOverlapWithPadding,
  declutterScreenLabels,
  DeclutterLabelCandidate,
} from '../../utils/labelDeclutter';
import {
  buildGalacticLayer,
  computeGalacticBubbleDistanceFade,
} from '../../three/galacticLayer';

describe('Prompt 18b — Pinned Sgr A*, spiral arm label priority, and Fermi/eROSITA bubble distance fade', () => {
  it('always returns pinned Sgr A* when on screen, even with 30 competing labels at the same spot and a tight cap', () => {
    const candidates: DeclutterLabelCandidate[] = [];

    // 30 competing object labels (including Euclid Bulge Field) right on top of Sgr A*
    for (let i = 0; i < 30; i++) {
      candidates.push({
        id: i === 0 ? 'mw-lm:mw-euclid-bulge' : `mw-lm:competing-${i}`,
        x: 640 + ((i % 5) - 2) * 3,
        y: 360 + (Math.floor(i / 5) - 2) * 2,
        width: 165,
        height: 24,
        priority: 680 + (i % 4) * 50,
        distance: 10 + i * 0.5, // closer to camera than Sgr A*
        fallbackOffsetY: i === 0 ? [32, -32, 58] : undefined,
      });
    }

    // Sgr A* is pinned (even if farther than Euclid Bulge Field)
    candidates.push({
      id: 'mw-bh:bh-sgr-a',
      x: 640,
      y: 360,
      width: 148,
      height: 24,
      priority: 1100,
      distance: 247,
      pinned: true,
      bypassCap: true,
    });

    const placements = declutterScreenLabels(candidates, {
      paddingPx: 4,
      maxVisible: 8,
      viewportWidth: 1280,
      viewportHeight: 720,
    });

    const sgrA = placements.get('mw-bh:bh-sgr-a');
    expect(sgrA?.visible).toBe(true);
    expect(sgrA?.offsetY).toBe(0);

    // If Euclid Bulge Field survives via fallback offset, it must not overlap Sgr A*
    const euclid = placements.get('mw-lm:mw-euclid-bulge');
    if (euclid?.visible) {
      expect(euclid.offsetY).not.toBe(0);
      expect(boxesOverlapWithPadding(sgrA!.box!, euclid.box!, 4)).toBe(false);
    }

    // Verify pairwise non-overlap for every visible label
    const visibleBoxes = Array.from(placements.values())
      .filter((p) => p.visible && p.box !== null)
      .map((p) => p.box!);
    for (let i = 0; i < visibleBoxes.length; i++) {
      for (let j = i + 1; j < visibleBoxes.length; j++) {
        expect(boxesOverlapWithPadding(visibleBoxes[i], visibleBoxes[j], 4)).toBe(false);
      }
    }
  });

  it('places spiral arm names ahead of ordinary object labels, uses fallback arm points, and never counts arms toward the object cap', () => {
    const candidates: DeclutterLabelCandidate[] = [
      // Pinned Sgr A* at centre
      {
        id: 'mw-bh:bh-sgr-a',
        x: 640,
        y: 360,
        width: 140,
        height: 24,
        priority: 1100,
        distance: 247,
        pinned: true,
        bypassCap: true,
      },
      // Major and minor arms with fallback points along each arm
      {
        id: 'mw-arm:arm-scutum-centaurus',
        x: 480,
        y: 280,
        width: 118,
        height: 20,
        anchorX: 0.5,
        anchorY: 0.5,
        priority: 840,
        distance: 250,
        bypassCap: true,
        fallbackPositions: [{ x: 420, y: 240 }],
      },
      {
        id: 'mw-arm:arm-perseus',
        x: 820,
        y: 440,
        width: 80,
        height: 20,
        anchorX: 0.5,
        anchorY: 0.5,
        priority: 830,
        distance: 255,
        bypassCap: true,
        fallbackPositions: [{ x: 860, y: 470 }],
      },
      {
        id: 'mw-arm:arm-sagittarius-carina',
        x: 480,
        y: 280, // intentionally collides with Scutum-Centaurus primary spot -> should use fallback point!
        width: 120,
        height: 20,
        anchorX: 0.5,
        anchorY: 0.5,
        priority: 820,
        distance: 245,
        bypassCap: true,
        fallbackPositions: [{ x: 520, y: 490 }],
      },
      {
        id: 'mw-arm:arm-norma-outer',
        x: 780,
        y: 230,
        width: 96,
        height: 20,
        anchorX: 0.5,
        anchorY: 0.5,
        priority: 810,
        distance: 260,
        bypassCap: true,
      },
      // Ordinary object sitting directly on top of Scutum-Centaurus arm label -> arm must win!
      {
        id: 'mw-lm:ordinary-on-arm',
        x: 480,
        y: 280,
        width: 136,
        height: 24,
        anchorX: 0.5,
        anchorY: 0.5,
        priority: 560,
        distance: 200,
      },
    ];

    // Add 10 spread-out ordinary objects to verify arms don't eat into maxVisible = 8
    for (let i = 0; i < 10; i++) {
      candidates.push({
        id: `mw-lm:spread-${i}`,
        x: 120 + (i % 5) * 240,
        y: 100 + Math.floor(i / 5) * 520,
        width: 110,
        height: 22,
        priority: 400 - i,
        distance: 200 + i,
      });
    }

    const placements = declutterScreenLabels(candidates, {
      paddingPx: 4,
      maxVisible: 8,
      viewportWidth: 1280,
      viewportHeight: 720,
    });

    // Sgr A* + all 4 major/secondary arms must be visible
    expect(placements.get('mw-bh:bh-sgr-a')?.visible).toBe(true);
    expect(placements.get('mw-arm:arm-scutum-centaurus')?.visible).toBe(true);
    expect(placements.get('mw-arm:arm-perseus')?.visible).toBe(true);
    expect(placements.get('mw-arm:arm-sagittarius-carina')?.visible).toBe(true);
    expect(placements.get('mw-arm:arm-sagittarius-carina')?.x).toBe(520);
    expect(placements.get('mw-arm:arm-sagittarius-carina')?.y).toBe(490);
    expect(placements.get('mw-arm:arm-norma-outer')?.visible).toBe(true);

    // Ordinary object colliding with Scutum-Centaurus must yield to the arm name
    expect(placements.get('mw-lm:ordinary-on-arm')?.visible).toBe(false);

    // Exactly 8 ordinary objects survive (arms + Sgr A* did not consume cap slots)
    const visibleOrdinaryCount = Array.from(placements.entries()).filter(
      ([id, p]) => id.startsWith('mw-lm:spread-') && p.visible
    ).length;
    expect(visibleOrdinaryCount).toBe(8);
  });

  it('fades Fermi and eROSITA bubble opacity lower at close camera distances than at far distances in both full-shader and Smooth modes', () => {
    // Pure distance fade smoothstep invariant
    const closeFade = computeGalacticBubbleDistanceFade(40);
    const midFade = computeGalacticBubbleDistanceFade(125);
    const farFade = computeGalacticBubbleDistanceFade(247);

    expect(closeFade).toBe(0);
    expect(midFade).toBeGreaterThan(closeFade);
    expect(midFade).toBeLessThan(farFade);
    expect(farFade).toBe(1);

    // Minimal canvas stub so buildGalacticLayer() runs cleanly in Node Vitest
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
      const layer = buildGalacticLayer();
      const camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 10000);

      // Verify multi-point arm candidate helper populates 5 points along each major arm
      const armPts = Array.from({ length: 5 }, () => new THREE.Vector3());
      expect(layer.getArmLabelCandidatePositions('arm-scutum-centaurus', armPts)).toBe(5);
      expect(layer.getArmLabelCandidatePositions('arm-perseus', armPts)).toBe(5);

      const baseFrame = {
        dt: 0.05,
        camera,
        scaleMode: 'milky-way' as const,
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
      };

      for (const useEhtImageQuad of [false, true]) {
        // Far overview camera (~247 scene units from core)
        camera.position.set(0, 148, 198);
        for (let f = 0; f < 30; f++) {
          layer.update({
            ...baseFrame,
            elapsed: f * 0.05,
            useEhtImageQuad,
          });
        }
        const farOp = layer.getGalacticBubbleOpacity();

        // Close camera near Sgr A* / inside bubbles (~42 scene units from core)
        camera.position.set(0, 18, 38);
        layer.update({
          ...baseFrame,
          elapsed: 2.0,
          useEhtImageQuad,
        });
        const closeOp = layer.getGalacticBubbleOpacity();

        expect(farOp.fermi).toBeGreaterThan(0.8);
        expect(farOp.erosita).toBeGreaterThan(0.8);
        expect(closeOp.fermi).toBeLessThan(farOp.fermi);
        expect(closeOp.erosita).toBeLessThan(farOp.erosita);
        expect(closeOp.fermi).toBeLessThan(0.05);
        expect(closeOp.erosita).toBeLessThan(0.05);
      }

      layer.dispose();
    } finally {
      if (prevDocument === undefined) {
        delete (globalThis as { document?: unknown }).document;
      } else {
        (globalThis as { document?: unknown }).document = prevDocument;
      }
    }
  });
});
