import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import {
  createTitanSurfaceExperience,
  titanGroundHeightAt,
} from '../../three/surfaceWalk/titanSurfaceScene';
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

function findTerrainMesh(scene: THREE.Scene): THREE.Mesh {
  let found: THREE.Mesh | null = null;
  scene.traverse((obj) => {
    if (
      !found &&
      (obj as THREE.Mesh).isMesh &&
      (obj as THREE.Mesh).geometry.type === 'PlaneGeometry' &&
      (obj as THREE.Mesh).material instanceof THREE.MeshStandardMaterial
    ) {
      found = obj as THREE.Mesh;
    }
  });
  if (!found) throw new Error('Titan terrain mesh not found');
  return found;
}

function raycastMeshY(mesh: THREE.Mesh, x: number, z: number): number {
  mesh.updateMatrixWorld(true);
  const rc = new THREE.Raycaster(new THREE.Vector3(x, 200, z), new THREE.Vector3(0, -1, 0));
  const hits = rc.intersectObject(mesh, false);
  expect(hits.length).toBeGreaterThan(0);
  return hits[0].point.y;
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
  return { exp, step };
}

describe('Prompt 21b3b — Titan parachute clearance, collapsed chute, probe rest & walk keys strip', () => {
  it('(a) keeps stabiliser chute lowest point above terrain throughout descent, (b) shows settled collapsed chute after touchdown + 3 s, and (c) rests grounded probe on terrain mesh', () => {
    const { exp, step } = makeTitanExp();
    const terrain = findTerrainMesh(exp.scene);
    const stabChute = exp.scene.getObjectByName('titan_stabiliser_parachute')!;
    const collapsed = exp.scene.getObjectByName('titan_collapsed_parachute')!;
    const probe = exp.scene.getObjectByName('huygens_probe_procedural')!;

    expect(collapsed).toBeDefined();
    expect(collapsed.visible).toBe(false);

    const box = new THREE.Box3();
    let sawStabChute = false;

    // Run full 40 s descent + extra margin to reach surface phase
    for (let i = 0; i < 820; i++) {
      step(0.05);
      if (stabChute.visible) {
        sawStabChute = true;
        stabChute.updateMatrixWorld(true);
        box.setFromObject(stabChute);
        const groundY = titanGroundHeightAt(stabChute.position.x, stabChute.position.z);
        expect(box.min.y).toBeGreaterThan(groundY);
      }
    }
    expect(sawStabChute).toBe(true);

    // Advance 9 s further (50 s total) so collapsed chute and 10 s probe touchdown motion settle
    for (let i = 0; i < 180; i++) {
      step(0.05);
    }

    // (b) Collapsed parachute checks
    expect(collapsed.visible).toBe(true);
    collapsed.updateMatrixWorld(true);
    box.setFromObject(collapsed);
    const collapsedGroundY = titanGroundHeightAt(collapsed.position.x, collapsed.position.z);
    expect(box.min.y).toBeGreaterThanOrEqual(collapsedGroundY - 0.02);

    const distFromProbe = Math.hypot(
      collapsed.position.x - probe.position.x,
      collapsed.position.z - probe.position.z
    );
    expect(distFromProbe).toBeGreaterThanOrEqual(2.5);
    expect(distFromProbe).toBeLessThanOrEqual(6.0);

    // Stays visible during ascent
    exp.commands.requestBackToOrbit();
    step(0.05);
    expect(collapsed.visible).toBe(true);

    // (c) Grounded probe world bounding box bottom rests on terrain mesh height at centre
    probe.updateMatrixWorld(true);
    const probeBox = new THREE.Box3().setFromObject(probe);
    const centerTerrainY = raycastMeshY(terrain, probe.position.x, probe.position.z);
    const delta = probeBox.min.y - centerTerrainY;
    expect(delta).toBeGreaterThanOrEqual(-0.01);
    expect(delta).toBeLessThanOrEqual(0.03);

    exp.dispose();
  });

  it('(d) skipToSurface shows titan_collapsed_parachute directly in its final resting pose', () => {
    const natural = makeTitanExp();
    const skipped = makeTitanExp();

    // Advance natural to touchdown + 3 s
    for (let i = 0; i < 880; i++) natural.step(0.05);

    // Skip immediately on the second experience
    skipped.exp.commands.skipToSurface();
    skipped.step(0.05);

    const natCollapsed = natural.exp.scene.getObjectByName('titan_collapsed_parachute')!;
    const skipCollapsed = skipped.exp.scene.getObjectByName('titan_collapsed_parachute')!;
    expect(skipCollapsed.visible).toBe(true);

    const natBox = new THREE.Box3().setFromObject(natCollapsed);
    const skipBox = new THREE.Box3().setFromObject(skipCollapsed);
    expect(skipBox.min.y).toBeCloseTo(natBox.min.y, 3);
    expect(skipBox.max.y).toBeCloseTo(natBox.max.y, 3);
    expect(skipBox.min.x).toBeCloseTo(natBox.min.x, 3);
    expect(skipBox.max.x).toBeCloseTo(natBox.max.x, 3);

    natural.exp.dispose();
    skipped.exp.dispose();
  });

  it('(e) SurfaceWalkHud keys strip allows flex-wrap and keeps Q E / Left-Right turn', () => {
    const hudSrc = readFileSync(resolve('src/components/SurfaceWalkHud.tsx'), 'utf8');
    expect(hudSrc).toMatch(/hud-fine-pointer-only hud-hint-flex[^"]*flex-wrap/);
    expect(hudSrc).toContain('min-w-0');
    expect(hudSrc).toContain('whitespace-nowrap');
    expect(hudSrc).toContain('Q E / Left-Right turn');
  });
});
