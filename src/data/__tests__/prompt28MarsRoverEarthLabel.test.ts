import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { computeKeplerianState, STAR_SYSTEMS } from '../systems';
import { createMarsSurfaceExperience, marsGroundHeightAt } from '../../three/surfaceWalk/marsSurfaceScene';
import { computeOpeningCameraPos, computeOpeningViewOffsetY, computeOrbitRingCenteredFraming } from '../../three/openingFrame';
import {
  boxOverlapsCircleWithPadding,
  boxesOverlapWithPadding,
  computeLabelLeaderLine,
  applyPhonePlanetLabelRules,
  declutterScreenLabels,
  getPlanetLabelPriority,
  INNER_PLANET_IDS,
  PHONE_PLANET_LABEL_CLEARANCE_PX,
  PHONE_PLANET_LABEL_FALLBACK_OFFSETS,
  SUN_GLOW_KEEPOUT_STAR_RADII,
  type DeclutterLabelCandidate,
} from '../../utils/labelDeclutter';

const SOLAR = STAR_SYSTEMS.find((s) => s.id === 'solar')!;

function land(width: number, height: number, skip: boolean) {
  const el = {
    clientWidth: width,
    clientHeight: height,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    getAttribute: vi.fn(() => null),
    setAttribute: vi.fn(),
    removeAttribute: vi.fn(),
  } as unknown as HTMLElement;
  const camera = new THREE.PerspectiveCamera(46, width / height, 0.2, 4200);
  const exp = createMarsSurfaceExperience({
    system: SOLAR,
    simDays: 0,
    camera,
    domElement: el,
    maxAnisotropy: 1,
    isSoftwareGl: true,
    environmentTexture: null,
    onTelemetry: () => {},
    onCompleteExit: () => {},
  });
  const frame = () =>
    exp.updateFrame({
      dtSec: 0.05,
      simDays: 0,
      system: SOLAR,
      isXrPresenting: false,
      xrSession: null,
      xrRig: new THREE.Group(),
      xrCamera: null,
    });
  frame();
  if (skip) exp.commands.skipToSurface();
  for (let i = 0; i < 1500 && exp.getCameraSnapshotForDebug!().phase !== 'surface'; i++) frame();
  frame();
  camera.updateMatrixWorld(true);
  return { exp, camera, frame };
}

/** Screen box (NDC, -1..1) of the rover itself, without the long wheel tracks behind it. */
function roverOnScreen(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
  const rover = scene.getObjectByName('perseverance_rover_procedural')!;
  rover.updateMatrixWorld(true);
  const box = new THREE.Box2();
  const v = new THREE.Vector3();
  let behind = false;
  rover.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || (mesh.material as THREE.Material).transparent) return;
    const pos = mesh.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      if (v.clone().applyMatrix4(camera.matrixWorldInverse).z > 0) behind = true;
      v.project(camera);
      box.expandByPoint(new THREE.Vector2(v.x, v.y));
    }
  });
  expect(behind).toBe(false);
  return { box, rover, size: box.getSize(new THREE.Vector2()), mid: box.getCenter(new THREE.Vector2()) };
}

describe('prompt 28 (1): Mars landing view shows the whole rover on a phone', () => {
  const phones: [string, number, number][] = [
    ['upright 15 Pro Max', 430, 932],
    ['sideways 15 Pro Max', 932, 430],
    ['upright small', 375, 667],
    ['sideways small', 667, 375],
  ];
  for (const [name, w, h] of phones) {
    for (const skip of [true, false]) {
      it(`${name}, ${skip ? 'skip to surface' : 'full descent'}: whole, centred, about a third of the screen`, () => {
        const { exp, camera } = land(w, h, skip);
        const { box, size, mid, rover } = roverOnScreen(exp.scene, camera);
        expect(box.min.x).toBeGreaterThan(-0.95);
        expect(box.max.x).toBeLessThan(0.95);
        expect(box.min.y).toBeGreaterThan(-0.9);
        expect(box.max.y).toBeLessThan(0.9);
        expect(Math.abs(mid.x)).toBeLessThan(0.1);
        expect(Math.abs(mid.y)).toBeLessThan(0.15);
        // NDC spans 2 units: the longer-filling side takes at least a third of the screen.
        expect(Math.max(size.x, size.y) / 2).toBeGreaterThan(0.33);
        expect(rover.position.y).toBeCloseTo(marsGroundHeightAt(rover.position.x, rover.position.z), 5);
        // No rock stands between the camera and the wheels or body.
        const ray = new THREE.Raycaster();
        const rocks = exp.scene.children.filter((o) => (o as THREE.InstancedMesh).isInstancedMesh);
        for (const lift of [0.27, 1.0]) {
          const target = rover.position.clone().setY(rover.position.y + lift);
          const dir = target.clone().sub(camera.position);
          ray.set(camera.position, dir.clone().normalize());
          ray.far = dir.length() - 2;
          expect(ray.intersectObjects(rocks, false)).toEqual([]);
        }
        exp.dispose();
      });
    }
  }

  it('turning the phone after touchdown keeps the rover framed until the user moves', () => {
    const turned = land(430, 932, true);
    turned.camera.aspect = 932 / 430;
    turned.camera.updateProjectionMatrix();
    turned.frame();
    turned.camera.updateMatrixWorld(true);
    expect(roverOnScreen(turned.exp.scene, turned.camera).size.y / 2).toBeGreaterThan(0.33);
    turned.exp.commands.addLookDelta(50, 0);
    turned.frame();
    const yaw = turned.exp.getCameraSnapshotForDebug!().yawRad;
    turned.camera.aspect = 430 / 932;
    turned.camera.updateProjectionMatrix();
    turned.frame();
    expect(turned.exp.getCameraSnapshotForDebug!().yawRad).toBe(yaw);
    turned.exp.dispose();
  });

  it('desktop landing view is unchanged', () => {
    const { exp } = land(1440, 900, true);
    expect(exp.getCameraSnapshotForDebug!()).toMatchObject({ x: 0, z: 9.5, yawRad: 0.04, pitchRad: 0.04 });
    exp.dispose();
  });
});

const PLANETS = SOLAR.planets;
const OUTER_ORBIT = PLANETS.find((p) => p.id === 'neptune')!.orbitRadiusScene;

/** Lays out the phone opening view with the same framing and declutter helpers the viewport uses. */
function openingLabels(w: number, h: number, simDays: number) {
  const top = w < h ? 103 : 50;
  const bottom = w < h ? 90 : 60;
  const view = { fovDeg: 46, dir: SOLAR.defaultCameraPos, margin: 0.05 };
  let pos: [number, number, number];
  let offY: number;
  if (w > h) {
    const c = computeOrbitRingCenteredFraming({
      width: w, height: h, topInsetPx: top, bottomInsetPx: bottom, fovDeg: view.fovDeg,
      outerOrbitRadius: OUTER_ORBIT, viewDirection: view.dir,
      marginFraction: view.margin, bottomMarginFraction: view.margin,
    });
    pos = c.pos;
    offY = c.viewOffsetY;
  } else {
    offY = computeOpeningViewOffsetY(h, top, bottom);
    pos = computeOpeningCameraPos(w, h, top, bottom, view.fovDeg, OUTER_ORBIT, view.dir, view.margin, offY, view.margin);
  }
  const camera = new THREE.PerspectiveCamera(view.fovDeg, w / h, 0.1, 5000);
  camera.position.set(...pos);
  camera.lookAt(0, 0, 0);
  camera.setViewOffset(w, h, 0, offY, w, h);
  camera.updateMatrixWorld(true);
  const screen = (x: number, y: number, z: number) => {
    const v = new THREE.Vector3(x, y, z).project(camera);
    return { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h };
  };
  const R = SOLAR.star.visualRadius;
  const centre = screen(0, 0, 0);
  const glow = {
    x: centre.x,
    y: centre.y,
    radius: (R * SUN_GLOW_KEEPOUT_STAR_RADII * h) / (2 * camera.position.length() * Math.tan((view.fovDeg * Math.PI) / 360)),
  };
  const sunAt = screen(0, R * 1.35 + 0.35, 0);
  const dots = new Map<string, { x: number; y: number }>();
  const candidates: DeclutterLabelCandidate[] = [
    { id: 'body:sun', ...sunAt, width: 60, height: 22, priority: 975, distance: 1, bypassCap: true, ignoreKeepOutCircles: true, fallbackOffsetY: PHONE_PLANET_LABEL_FALLBACK_OFFSETS },
  ];
  for (const p of PLANETS) {
    const s = computeKeplerianState(p, simDays, SOLAR.starMassSolar);
    const at = screen(s.x, s.y + p.visualRadius * 1.06 + 0.06, s.z);
    const dot = screen(s.x, s.y, s.z);
    dots.set(p.id, dot);
    const inner = INNER_PLANET_IDS.includes(p.id);
    const size = { width: p.id === 'earth' ? 80 : 74, height: 22 };
    candidates.push({
      id: `body:${p.id}`, ...at, ...size, priority: getPlanetLabelPriority(p.id, false), distance: 2, bypassCap: true,
      fallbackOffsetY: inner ? undefined : PHONE_PLANET_LABEL_FALLBACK_OFFSETS,
    });
    applyPhonePlanetLabelRules(candidates[candidates.length - 1], { bodyId: p.id, dot, sunGlow: glow });
  }
  const placed = declutterScreenLabels(candidates, {
    viewportWidth: w, viewportHeight: h,
    planetLabelClearancePx: PHONE_PLANET_LABEL_CLEARANCE_PX,
    keepOutCircles: [glow],
  });
  return { placed, glow, dots };
}

describe('prompt 28 (2): inner-planet labels stay off the Sun and off each other', () => {
  it('shows all nine labels, clear of the Sun glow and of one another, on any date', () => {
    for (const [w, h] of [[430, 932], [932, 430], [390, 844], [844, 390]]) {
      for (let simDays = -400; simDays <= 2000; simDays += 7) {
        const { placed, glow, dots } = openingLabels(w, h, simDays);
        const where = `${w}x${h} day ${simDays}`;        const all = [...placed.values()];
        expect(all.filter((p) => !p.visible).map((p) => p.id), where).toEqual([]);
        for (const id of INNER_PLANET_IDS) {
          const label = placed.get(`body:${id}`)!;
          expect(boxOverlapsCircleWithPadding(label.box!, glow, 0), `${where} ${id} on glow`).toBe(false);
          // Stays near its planet so the leader line reads.
          const dot = dots.get(id)!;
          expect(Math.hypot(label.x - dot.x, label.y - 11 - dot.y), `${where} ${id} far`).toBeLessThan(170);
          for (const other of all) {
            if (other.id === label.id) continue;
            expect(boxesOverlapWithPadding(label.box!, other.box!, 8), `${where} ${id} near ${other.id}`).toBe(false);
          }
        }
      }
    }
  });

  it('draws a short leader line only when a label has moved off its planet', () => {
    const box = { left: 100, top: 100, right: 170, bottom: 122 };
    expect(computeLabelLeaderLine({ x: 135, y: 130 }, box)).toBeNull();
    const line = computeLabelLeaderLine({ x: 135, y: 162 }, box)!;
    expect(line.left).toBe(35);
    expect(line.top).toBe(22);
    expect(line.lengthPx).toBeCloseTo(37, 0);
    expect(line.angleDeg).toBeCloseTo(90, 0);
  });

  it('viewport wires the Sun keep-out, outward spots and leader lines for phones only', () => {
    const viewport = fs.readFileSync(path.join(process.cwd(), 'src/components/OrreryViewport.tsx'), 'utf8');
    expect(viewport).toContain('applyPhonePlanetLabelRules(');
    expect(viewport).toContain('computeLabelLeaderLine(');
    expect(viewport).toContain('keepOutCircles: sunGlowKeepOut ? [sunGlowKeepOut] : undefined');
    expect(viewport).toContain('data-leader-line');
  });
});
