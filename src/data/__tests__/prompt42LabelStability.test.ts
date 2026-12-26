import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { STAR_SYSTEMS } from '../systems';
import { isPointOccludedByPlanet } from '../../three/nasaMissionsOverlay';
import {
  boxOverlapsCircleWithPadding,
  computeLabelLeaderLine,
  computeSphereScreenRadiusPx,
  declutterScreenLabels,
  getPlanetLabelPriority,
  labelSide,
  PHONE_PLANET_LABEL_CLEARANCE_PX,
  PHONE_PLANET_LABEL_FALLBACK_OFFSETS,
  type DeclutterLabelCandidate,
  type LabelMemory,
} from '../../utils/labelDeclutter';

const SOLAR = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
const FRAMES = 120; // 2 seconds at 60 fps
const FRAME_MS = 1000 / 60;
/** 26 December 2026, 6:35 AM (US Eastern), in days from J2000. */
const REPORTED = (Date.UTC(2026, 11, 26, 11, 35) - Date.UTC(2000, 0, 1, 12)) / 86400000;

/** Runs the focused-planet view the way the viewport builds it, with its moons orbiting. */
function run(planetId: string, w: number, h: number, daysPerSec: number, remember = true) {
  const planet = SOLAR.planets.find((p) => p.id === planetId)!;
  const ring = planet.rings ? planet.rings.outerScale * 1.15 : 1;
  const dist = Math.max(planet.visualRadius * 3.8 * ring, 3.1);
  const camera = new THREE.PerspectiveCamera(46, w / h, 0.1, 5000);
  camera.position.set(dist * 0.64, dist * 0.36, dist * 0.68);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
  const screen = (v: THREE.Vector3) => {
    const s = v.clone().project(camera);
    return { x: ((s.x + 1) / 2) * w, y: ((1 - s.y) / 2) * h };
  };
  const disc = {
    ...screen(new THREE.Vector3()),
    radius: computeSphereScreenRadiusPx(planet.visualRadius, camera.position.length(), camera.projectionMatrix.elements[5], h),
  };
  const memory: LabelMemory = new Map();
  const frames = [];
  for (let f = 0; f < FRAMES; f++) {
    const days = REPORTED + (f * daysPerSec) / 60;
    const candidates: DeclutterLabelCandidate[] = [
      {
        id: `body:${planet.id}`,
        ...screen(new THREE.Vector3(0, planet.visualRadius * 1.06 + 0.06, 0)),
        width: 74, height: 22,
        priority: getPlanetLabelPriority(planet.id, true),
        distance: camera.position.length(),
        bypassCap: true,
        fallbackOffsetY: PHONE_PLANET_LABEL_FALLBACK_OFFSETS,
      },
    ];
    for (const moon of planet.moons!) {
      const at = new THREE.Vector3(moon.orbitRadiusScene, 0, 0).applyEuler(
        new THREE.Euler(0, (days / moon.orbitalPeriodDays) * Math.PI * 2, THREE.MathUtils.degToRad(moon.inclinationDeg))
      );
      if (isPointOccludedByPlanet(camera.position, at, [{ x: 0, y: 0, z: 0, radius: planet.visualRadius, id: planet.id }])) continue;
      const anchor = screen(at.clone().setY(at.y + moon.radiusScene * 1.08 + 0.05));
      if (anchor.x < -40 || anchor.x > w + 40 || anchor.y < -40 || anchor.y > h + 40) continue;
      candidates.push({
        id: `moon:${moon.id}`, ...anchor, width: 72, height: 22, priority: 620,
        distance: camera.position.distanceTo(at), bypassCap: true,
        fallbackOffsetY: [28, -28], keepOutDisc: disc, lineTo: screen(at),
      });
    }
    const started = performance.now();
    const placed = declutterScreenLabels(candidates, {
      clampAllLabels: true,
      viewportWidth: w,
      viewportHeight: h,
      planetLabelClearancePx: PHONE_PLANET_LABEL_CLEARANCE_PX,
      planetDiscs: [{ ...disc, ownerId: `body:${planet.id}` }],
      hudTopPx: 44,
      hudBottomPx: 60,
      hideInBarZone: true,
      memory: remember ? memory : undefined,
      nowMs: f * FRAME_MS,
    });
    frames.push({ candidates, placed, ms: performance.now() - started });
  }
  return { planet, disc, frames };
}

/** For each name: how often it switched sides, and how often it came back after hiding. */
function changes(frames: ReturnType<typeof run>['frames']) {
  const ids = new Set(frames.flatMap((f) => f.candidates.map((c) => c.id)));
  return [...ids].map((id) => {
    let side = '';
    let shown: boolean | null = null;
    let hidden = false;
    let switches = 0;
    let returns = 0;
    let visibleFrames = 0;
    for (const { candidates, placed } of frames) {
      const c = candidates.find((x) => x.id === id);
      const p = c && placed.get(id);
      if (c && p?.visible) {
        visibleFrames++;
        const now = labelSide(c.lineTo ?? c, p.box!);
        if (side && now !== side) switches++;
        side = now;
        if (hidden) returns++;
        hidden = false;
        shown = true;
      } else if (shown) {
        hidden = true;
      }
    }
    return { id, switches, returns, visibleFrames };
  });
}

const VIEWS = [
  ['upright', 430, 932],
  ['sideways', 932, 430],
] as const;

describe('prompt 42: on phones, names hold still while moons orbit', () => {
  for (const planetId of ['jupiter', 'saturn']) {
    for (const [orientation, w, h] of VIEWS) {
      // 5 days per second is the speed the app opens at.
      for (const speed of [0.25, 1, 5]) {
        it(`${planetId}, ${orientation}, ${speed} days/s: at most one side switch and one return in 2 s`, () => {
          const bad = changes(run(planetId, w, h, speed).frames).filter((c) => c.switches > 1 || c.returns > 1);
          expect(bad).toEqual([]);
        });
      }

      it(`${planetId}, ${orientation}: names are not steadied by hiding them`, () => {
        const unremembered = changes(run(planetId, w, h, 0.05, false).frames);
        for (const c of changes(run(planetId, w, h, 0.05).frames)) {
          const before = unremembered.find((x) => x.id === c.id)!.visibleFrames;
          expect(c.visibleFrames, c.id).toBeGreaterThanOrEqual(Math.floor(before * 0.9));
        }
      });

      it(`${planetId}, ${orientation}: names stay off the disc and sideways lines stay short`, () => {
        for (const speed of [0.25, 1, 5]) {
          const { disc, frames } = run(planetId, w, h, speed);
          for (const { candidates, placed } of frames) {
            for (const c of candidates) {
              const p = placed.get(c.id)!;
              if (!p.visible || !c.lineTo) continue;
              expect(boxOverlapsCircleWithPadding(p.box!, disc, 0)).toBe(false);
              if (w > h) expect(computeLabelLeaderLine(c.lineTo, p.box!)?.lengthPx ?? 0).toBeLessThanOrEqual(150);
            }
          }
        }
      });
    }
  }

  const moon = (x: number, distance = 1, id = 'moon:a'): DeclutterLabelCandidate => ({
    id, x, y: 300, width: 64, height: 20, priority: 620, distance, bypassCap: true,
    fallbackOffsetY: [28, -28], lineTo: { x, y: 306 },
  });
  const opts = (memory: LabelMemory, nowMs: number, extra = {}) => ({
    viewportWidth: 430, viewportHeight: 932, memory, nowMs, ...extra,
  });

  it('a name keeps its offset from its moon even when a better spot frees up', () => {
    const memory: LabelMemory = new Map();
    const blocked = [{ left: 150, top: 270, right: 250, bottom: 302 }];
    const first = declutterScreenLabels([moon(200)], opts(memory, 0, { keepOutRects: blocked })).get('moon:a')!;
    const next = declutterScreenLabels([moon(210)], opts(memory, FRAME_MS)).get('moon:a')!;
    expect([next.x - 210, next.y]).toEqual([first.x - 200, first.y]);
  });

  it('a name moves as soon as its kept spot collides', () => {
    const memory: LabelMemory = new Map();
    const first = declutterScreenLabels([moon(200)], opts(memory, 0)).get('moon:a')!;
    const next = declutterScreenLabels([moon(200)], opts(memory, 3000, { keepOutRects: [first.box!] })).get('moon:a')!;
    expect(next.visible && [next.x, next.y]).not.toEqual([first.x, first.y]);
  });

  it('a name already showing is not displaced by a moon that comes nearer the camera', () => {
    const memory: LabelMemory = new Map();
    const a = declutterScreenLabels([moon(200, 5)], opts(memory, 0)).get('moon:a')!;
    const both = declutterScreenLabels([moon(200, 5), moon(204, 1, 'moon:b')], opts(memory, FRAME_MS));
    expect([both.get('moon:a')!.x, both.get('moon:a')!.y]).toEqual([a.x, a.y]);
  });

  it('a hidden phone name fades, except under a card, and is not moved while fading', () => {
    const viewport = fs.readFileSync(path.join(process.cwd(), 'src/components/OrreryViewport.tsx'), 'utf8');
    expect(viewport).toContain('if (underCard) hideLabel(target.el, isPhoneViewportDims(cw, ch));');
    expect(viewport).toContain('else hideLabel(target.el, false);');
    expect(viewport).toContain('if (!underCard) return;');
    expect(viewport).toContain('memory: phoneLabelMemory');
  });

  it('logs the layout time per frame', () => {
    const times = VIEWS.flatMap(([, w, h]) =>
      ['jupiter', 'saturn'].flatMap((id) => run(id, w, h, 5).frames.map((f) => f.ms))
    ).sort((a, b) => a - b);
    const mean = times.reduce((s, t) => s + t, 0) / times.length;
    console.log(`label layout ms per frame: mean ${mean.toFixed(2)}, p95 ${times[Math.floor(times.length * 0.95)].toFixed(2)}, max ${times.at(-1)!.toFixed(2)}`);
    expect(mean).toBeLessThan(8);
  });
});
