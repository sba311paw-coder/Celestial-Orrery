import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import {
  createTitanSurfaceExperience,
  evaluateTitanDescentCamY,
  titanGroundHeightAt,
} from '../../three/surfaceWalk/titanSurfaceScene';
import { getSurfaceSiteSpec } from '../../surface/surfaceSites';
import { STAR_SYSTEMS } from '../systems';

const SOLAR_SYSTEM = STAR_SYSTEMS.find((s) => s.id === 'solar') ?? STAR_SYSTEMS[0];

function createMockDomElement() {
  const listeners = new Map<string, Set<EventListener>>();
  const attrs = new Map<string, string>();
  return {
    addEventListener: vi.fn((type: string, cb: EventListener) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(cb);
    }),
    removeEventListener: vi.fn((type: string, cb: EventListener) => {
      listeners.get(type)?.delete(cb);
    }),
    getAttribute: vi.fn((name: string) => attrs.get(name) ?? null),
    setAttribute: vi.fn((name: string, val: string) => {
      attrs.set(name, val);
    }),
    removeAttribute: vi.fn((name: string) => {
      attrs.delete(name);
    }),
  };
}

function makeTitanExp() {
  const dom = createMockDomElement();
  const camera = new THREE.PerspectiveCamera(46, 16 / 9, 0.2, 4200);
  const xrRig = new THREE.Group();
  const exp = createTitanSurfaceExperience({
    system: SOLAR_SYSTEM,
    simDays: 0,
    camera,
    domElement: dom as unknown as HTMLElement,
    maxAnisotropy: 4,
    isSoftwareGl: true,
    environmentTexture: null,
    onTelemetry: () => {},
    onCompleteExit: vi.fn(),
  });
  const step = (dtSec = 0.05) =>
    exp.updateFrame({
      dtSec,
      simDays: 0,
      system: SOLAR_SYSTEM,
      isXrPresenting: false,
      xrSession: null,
      xrRig,
      xrCamera: null,
    });
  return { exp, camera, step };
}

describe('Prompt 21b3c — Titan landing plays out like Venus with Huygens dynamics', () => {
  it('holds camera ~25 m above probe rest height from 37 to 38.4 s and eases to eye height by 40 s', () => {
    const site = getSurfaceSiteSpec('titan');
    const spawnY = titanGroundHeightAt(0, 7.4);
    const holdY = 25.0;
    const eyeY = spawnY + site.eyeHeightM;

    expect(evaluateTitanDescentCamY(30, 40, spawnY, site.eyeHeightM, holdY)).toBeCloseTo(
      eyeY + 4200,
      3
    );
    expect(evaluateTitanDescentCamY(37, 40, spawnY, site.eyeHeightM, holdY)).toBeCloseTo(holdY, 4);
    expect(evaluateTitanDescentCamY(37.7, 40, spawnY, site.eyeHeightM, holdY)).toBeCloseTo(holdY, 4);
    expect(evaluateTitanDescentCamY(38.4, 40, spawnY, site.eyeHeightM, holdY)).toBeCloseTo(holdY, 4);
    expect(evaluateTitanDescentCamY(40, 40, spawnY, site.eyeHeightM, holdY)).toBeCloseTo(eyeY, 4);
  });

  it('drops probe into touchdown at ~38.4 s, triggers dust/dent/folds, settles in ~10 s, and hides dust after 5 s', () => {
    const { exp, camera, step } = makeTitanExp();
    const probe = exp.scene.getObjectByName('huygens_probe_procedural')!;
    const descentProbe = exp.scene.getObjectByName('titan_descent_probe')!;
    const dust = exp.scene.getObjectByName('titan_touchdown_dust') as THREE.Points;
    const collapsed = exp.scene.getObjectByName('titan_collapsed_parachute')!;
    const stabChute = exp.scene.getObjectByName('titan_stabiliser_parachute')!;
    const dent = exp.scene.getObjectByName('titan_impact_dent')!;

    expect(dust).toBeDefined();
    expect(dust.isPoints).toBe(true);
    expect(dust.visible).toBe(false);

    // Confirm folded canopy geometry is displaced relative to flying stabiliser canopy
    const stabMesh = stabChute.children.find((c) => (c as THREE.Mesh).isMesh) as THREE.Mesh;
    const foldedMesh = collapsed.children.find((c) => (c as THREE.Mesh).isMesh) as THREE.Mesh;
    expect(foldedMesh.geometry).not.toBe(stabMesh.geometry);
    expect(foldedMesh.material).toBe(stabMesh.material);
    const sPos = stabMesh.geometry.attributes.position as THREE.BufferAttribute;
    const fPos = foldedMesh.geometry.attributes.position as THREE.BufferAttribute;
    let maxDisp = 0;
    for (let i = 0; i < sPos.count; i++) {
      maxDisp = Math.max(maxDisp, Math.abs(fPos.getY(i) - sPos.getY(i)));
    }
    expect(maxDisp).toBeGreaterThan(0.15);

    let elapsed = 0;
    let touchdownTime = -1;
    let sawHoldCam = false;
    let sawDustRightAfter = false;
    let sawSlideOffset = false;
    let sawTilt = false;
    let sawBounce = false;
    let probeRestY = 0;

    // Reference final rest Y from a skipped instance
    const ref = makeTitanExp();
    ref.exp.commands.skipToSurface();
    const refProbe = ref.exp.scene.getObjectByName('huygens_probe_procedural')!;
    const restX = refProbe.position.x;
    const restZ = refProbe.position.z;
    probeRestY = refProbe.position.y;
    const restRotY = refProbe.rotation.y;
    ref.exp.dispose();

    // Run 50 s total (40 s descent + 10 s post-touchdown motion on surface)
    for (let i = 0; i < 1000; i++) {
      step(0.05);
      elapsed += 0.05;

      // Single probe invariant
      expect((probe.visible ? 1 : 0) + (descentProbe.visible ? 1 : 0)).toBeLessThanOrEqual(1);

      if (elapsed >= 37.05 && elapsed <= 38.35) {
        sawHoldCam = true;
        expect(camera.position.y - probeRestY).toBeGreaterThan(24.0);
        expect(camera.position.y - probeRestY).toBeLessThan(26.5);
      }

      if (touchdownTime < 0 && probe.visible) {
        touchdownTime = elapsed;
        expect(dust.visible).toBe(true);
        expect(collapsed.visible).toBe(true);
        if (dent) expect(dent.visible).toBe(true);
        sawDustRightAfter = true;
      }

      if (touchdownTime >= 0) {
        const sinceTd = elapsed - touchdownTime;
        if (sinceTd < 1.5) {
          if (Math.abs(probe.position.x - restX) > 0.15) sawSlideOffset = true;
          if (Math.abs(probe.rotation.z) > 0.08) sawTilt = true;
          if (probe.position.y - probeRestY > 0.05) sawBounce = true;
        }
        if (sinceTd >= 5.0) {
          expect(dust.visible).toBe(false);
        }
      }
    }

    expect(sawHoldCam).toBe(true);
    expect(touchdownTime).toBeGreaterThanOrEqual(38.3);
    expect(touchdownTime).toBeLessThanOrEqual(38.55);
    expect(sawDustRightAfter).toBe(true);
    expect(sawBounce).toBe(true);
    expect(sawSlideOffset).toBe(true);
    expect(sawTilt).toBe(true);

    // By 40 s + 10 s (~11.6 s after touchdown) probe is still at exact final rest pose
    expect(probe.position.x).toBeCloseTo(restX, 5);
    expect(probe.position.y).toBeCloseTo(probeRestY, 5);
    expect(probe.position.z).toBeCloseTo(restZ, 5);
    expect(probe.rotation.x).toBeCloseTo(0, 5);
    expect(probe.rotation.y).toBeCloseTo(restRotY, 5);
    expect(probe.rotation.z).toBeCloseTo(0, 5);

    // Camera reached eye height at 40 s (and stays near it on surface)
    const site = getSurfaceSiteSpec('titan');
    const spawnGroundY = titanGroundHeightAt(0, 7.4);
    expect(camera.position.y).toBeCloseTo(spawnGroundY + site.eyeHeightM, 2);

    exp.dispose();
  });

  it('skipToSurface shows final resting poses with no dust', () => {
    const { exp, step } = makeTitanExp();
    const probe = exp.scene.getObjectByName('huygens_probe_procedural')!;
    const dust = exp.scene.getObjectByName('titan_touchdown_dust')!;
    const collapsed = exp.scene.getObjectByName('titan_collapsed_parachute')!;

    exp.commands.skipToSurface();
    step(0.05);

    expect(probe.visible).toBe(true);
    expect(probe.rotation.x).toBe(0);
    expect(probe.rotation.z).toBe(0);
    expect(collapsed.visible).toBe(true);
    expect(dust.visible).toBe(false);

    exp.dispose();
  });
});
