import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildNasaMissionsOverlay,
  EARTH_ATMO_OCCLUSION_SCALE,
  EARTH_DISK_EDGE_ON_OPACITY_MULT,
  EARTH_DISK_FRONT_OPACITY_MULT,
  evaluateEarthOrbitRingVisibility,
} from '../../three/nasaMissionsOverlay';

describe('Prompt 23f: Earth-orbiting craft ring depth/occlusion and transit marker removal', () => {
  const hostPos = { x: 0, y: 0, z: 0 };
  const cameraPos = { x: 0, y: 0, z: 10 };
  const earthR = 1.0;

  it('hides ring segments behind Earth solid globe and atmosphere shell', () => {
    // Directly behind Earth centre (Hubble orbit at 1.14 R behind planet)
    expect(
      evaluateEarthOrbitRingVisibility({ x: 0, y: 0, z: -1.14 }, hostPos, cameraPos, earthR)
    ).toBe(0);

    // Just outside solid surface (1.02 R) but behind the transparent atmosphere rim (1.036 R)
    expect(
      evaluateEarthOrbitRingVisibility({ x: 1.02, y: 0, z: -0.5 }, hostPos, cameraPos, earthR)
    ).toBe(0);
    expect(EARTH_ATMO_OCCLUSION_SCALE).toBeGreaterThanOrEqual(1.036);
  });

  it('fades ring segments passing in front of Earth disk (and softens near edge-on)', () => {
    // Directly in front of Earth centre on Hubble's ring (1.14 R toward camera)
    const frontMult = evaluateEarthOrbitRingVisibility(
      { x: 0, y: 0, z: 1.14 },
      hostPos,
      cameraPos,
      earthR,
      EARTH_ATMO_OCCLUSION_SCALE,
      0
    );
    expect(frontMult).toBeCloseTo(EARTH_DISK_FRONT_OPACITY_MULT, 3);
    expect(frontMult).toBeCloseTo(0.3, 2);

    // Edge-on TESS crossing across Earth's face fades even more calmly
    const edgeOnMult = evaluateEarthOrbitRingVisibility(
      { x: 0, y: 0, z: 1.35 },
      hostPos,
      cameraPos,
      earthR,
      EARTH_ATMO_OCCLUSION_SCALE,
      1
    );
    expect(edgeOnMult).toBeCloseTo(EARTH_DISK_EDGE_ON_OPACITY_MULT, 3);
    expect(edgeOnMult).toBeLessThan(frontMult);
  });

  it('keeps ring segments clear against open space at full opacity', () => {
    expect(
      evaluateEarthOrbitRingVisibility({ x: 1.14, y: 0, z: 0 }, hostPos, cameraPos, earthR)
    ).toBe(1);
    expect(
      evaluateEarthOrbitRingVisibility({ x: 2.5, y: 0, z: -0.8 }, hostPos, cameraPos, earthR)
    ).toBe(1);
  });

  it('enables host occlusion only for Earth-orbiting craft (Hubble and TESS)', () => {
    const prevDoc = (globalThis as { document?: unknown }).document;
    const fakeCtx = {
      createRadialGradient: () => ({ addColorStop: () => {} }),
      fillRect: () => {},
      fillStyle: '',
    };
    (globalThis as { document?: unknown }).document = {
      createElement: () => ({ width: 64, height: 64, getContext: () => fakeCtx }),
    };
    try {
      const overlay = buildNasaMissionsOverlay();
      const hubble = overlay.root.getObjectByName('nasa-mission-hubble');
      const tess = overlay.root.getObjectByName('nasa-mission-tess');
      const juno = overlay.root.getObjectByName('nasa-mission-juno');

      const getOccEnabled = (group: typeof hubble): number | undefined => {
        let val: number | undefined;
        group?.traverse((obj) => {
          if ('isLine' in obj && obj.isLine) {
            const mat = (
              obj as { material?: { uniforms?: { uOcclusionEnabled?: { value: number } } } }
            ).material;
            if (mat?.uniforms?.uOcclusionEnabled) {
              val = mat.uniforms.uOcclusionEnabled.value;
            }
          }
        });
        return val;
      };

      expect(getOccEnabled(hubble)).toBe(1.0);
      expect(getOccEnabled(tess)).toBe(1.0);
      expect(getOccEnabled(juno)).toBe(0.0);
      overlay.dispose();
    } finally {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  });

  it('never shows the flat alignment reticle or ray while keeping transitPhaseNorm intact', () => {
    const viewportSrc = fs.readFileSync(
      path.resolve('src/components/OrreryViewport.tsx'),
      'utf8'
    );
    const modelsSrc = fs.readFileSync(
      path.resolve('src/three/celestialModels.ts'),
      'utf8'
    );

    expect(modelsSrc).toContain('alignmentGroup.visible = false;');
    expect(viewportSrc).not.toContain('bp.alignmentGroup.visible = true');
    expect(viewportSrc).not.toContain('bp.alignmentReticle.material');
    expect(viewportSrc).not.toContain('bp.alignmentRay.material');
    expect(viewportSrc).toContain('transitPhaseNorm');
  });
});
