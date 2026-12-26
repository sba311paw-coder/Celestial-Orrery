import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { computeKeplerianState, STAR_SYSTEMS } from '../systems';
import { computeOpeningCameraPos, computeOpeningViewOffsetY, computeOrbitRingCenteredFraming, computeSidePanelViewOffsetX } from '../../three/openingFrame';
import { computeVoyagerSnapshot, VOYAGER_MISSIONS } from '../voyagerMissions';
import { computeVoyagerOverviewFraming, stepVoyagerViewLayers, VOYAGER_LAYER_MEMORY_START } from '../voyagerView';
import { computeSidePanelWidthPx } from '../phoneLayout';
import { filterOpeningScreenBannerIds } from '../phoneBannerStack';
import { DEFAULT_DISPLAY_SETTINGS } from '../../types/displaySettings';
import {
  computeLabelLeaderLine,
  applyPhonePlanetLabelRules,
  declutterScreenLabels,
  getPlanetLabelPriority,
  INNER_PLANET_IDS,
  PHONE_PLANET_LABEL_CLEARANCE_PX,
  PHONE_PLANET_LABEL_FALLBACK_OFFSETS,
  SUN_GLOW_KEEPOUT_STAR_RADII,
  type DeclutterLabelCandidate,
  type ScreenBox,
} from '../../utils/labelDeclutter';

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8');
const SOLAR = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
const viewport = read('src/components/OrreryViewport.tsx');
const app = read('src/App.tsx');

/** The bubble and both probes, where the app puts them on 25 Dec 2026. */
function voyagerScene() {
  const { terminationShockScene: ts, heliopauseScene: hp } = SOLAR.heliosphere;
  const probes = VOYAGER_MISSIONS.map(
    (m) => computeVoyagerSnapshot(m, new Date('2026-12-25T12:00:00Z'), ts, hp)
  ).map((s) => new THREE.Vector3(s.sceneX, s.sceneY, s.sceneZ));
  return { hp, probes, radius: Math.max(hp, ...probes.map((p) => p.length())) };
}

describe('prompt 35 (1): the phone Voyager view frames the heliosphere and both probes', () => {
  // [width, height, top bar, bottom bar plus folded sheet]
  for (const [w, h, top, bottom] of [
    [430, 932, 103, 150], [375, 667, 70, 120], [932, 430, 50, 60], [667, 375, 50, 60],
  ]) {
    it(`${w}x${h}`, () => {
      const { hp, probes, radius } = voyagerScene();
      for (const p of probes) expect(p.length()).toBeGreaterThan(hp);
      const side = w > h ? computeSidePanelWidthPx(w) : 0;
      const frame = computeVoyagerOverviewFraming({ width: w, height: h, sidePanelWidthPx: side, fovDeg: 46, boundingRadius: radius, probes });
      const camera = new THREE.PerspectiveCamera(46, w / h, 0.2, 4200);
      camera.position.set(...frame.pos);
      camera.lookAt(0, 0, 0);
      if (side) camera.setViewOffset(w, h, computeSidePanelViewOffsetX(w, side, 12), 0, w, h);
      camera.updateMatrixWorld(true);
      const points = [...probes];
      for (let lat = -90; lat <= 90; lat += 10) {
        for (let lon = 0; lon < 360; lon += 10) {
          points.push(new THREE.Vector3().setFromSphericalCoords(hp, ((90 - lat) * Math.PI) / 180, (lon * Math.PI) / 180));
        }
      }
      for (const p of points) {
        const v = p.clone().project(camera);
        const x = ((v.x + 1) / 2) * w;
        const y = ((1 - v.y) / 2) * h;
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(w - side);
        expect(y).toBeGreaterThanOrEqual(top);
        expect(y).toBeLessThanOrEqual(h - bottom);
      }
      // On screen, not just in 3D, each probe stands clear of the bubble's edge.
      const distance = camera.position.length();
      const focal = h / 2 / Math.tan((23 * Math.PI) / 180);
      const bubblePx = focal * Math.tan(Math.asin(hp / distance));
      const centre = new THREE.Vector3().project(camera);
      for (const p of probes) {
        const v = p.clone().project(camera);
        const fromCentre = Math.hypot(((v.x - centre.x) * w) / 2, ((v.y - centre.y) * h) / 2);
        expect(fromCentre - bubblePx).toBeGreaterThan(6);
      }
      // Pinch and scroll can go at least as far as the framing, with room to spare.
      expect(frame.maxDistance).toBeGreaterThan(Math.hypot(...frame.pos) * 1.1);
    });
  }

  it('the viewport uses that framing and limit on phones, and keeps labels on', () => {
    expect(viewport).toContain('computeVoyagerOverviewFraming(');
    expect(viewport).toContain(': Math.max(320, voyagerMaxDist);');
    expect(viewport).toContain('Math.max(320, activeSolarOpeningMaxDist, voyagerMaxDist)');
    expect(viewport).toContain('Math.max(activeSolarOpeningMaxDist, voyagerMaxDist)');
  });

  it('on phones the probe names win over planet names', () => {
    expect(viewport).toContain('isPhoneViewportDims(cw, ch) ? 980 : 540,');
  });

  it('the upright Voyager sheet opens folded so it does not cover the view', () => {
    expect(app).toContain("explicitNewlyOpened.includes('voyager') && !isPhoneLandscape");
  });
});

describe('prompt 35 (2): leaving the Voyager view restores the layers', () => {
  const off = DEFAULT_DISPLAY_SETTINGS;
  const inView = { ...off, showVoyagerTrajectories: true, showHeliopause: true, showSunEarthLagrange: true, showLagrangePoints: true };

  it('puts back heliosphere and L1-L5 as they were', () => {
    const a = stepVoyagerViewLayers(VOYAGER_LAYER_MEMORY_START, off);
    const b = stepVoyagerViewLayers(a.memory, inView);
    expect(b.restore).toBeNull();
    const c = stepVoyagerViewLayers(b.memory, { ...inView, showVoyagerTrajectories: false });
    expect(c.restore).toEqual({ showHeliopause: false, showSunEarthLagrange: false, showLagrangePoints: false });
  });

  it('keeps layers the user had turned on before, and is inert outside the view', () => {
    const mine = { ...off, showHeliopause: true, showSunEarthLagrange: true };
    const a = stepVoyagerViewLayers(VOYAGER_LAYER_MEMORY_START, mine);
    expect(a.restore).toBeNull();
    const b = stepVoyagerViewLayers(a.memory, inView);
    const c = stepVoyagerViewLayers(b.memory, { ...inView, showVoyagerTrajectories: false });
    expect(c.restore).toEqual({ showHeliopause: true, showSunEarthLagrange: true, showLagrangePoints: false });
    expect(stepVoyagerViewLayers(c.memory, off).restore).toBeNull();
  });

  it('App runs it for every way in and out', () => {
    expect(app).toContain('stepVoyagerViewLayers(');
  });
});

describe('prompt 35 (3): no L1-L5 chip on the phone opening screen', () => {
  const ids = ['sunEarthLagrange', 'eccentricity'] as const;
  const base = { isPhone: true, isUprightPhone: true, hasSelection: false, phasingRevealed: false };

  it('hides it upright and sideways, keeps it with a selection and on desktop', () => {
    // Prompt 36 extended this to every layer chip.
    expect(filterOpeningScreenBannerIds(ids, base)).toEqual([]);
    expect(filterOpeningScreenBannerIds(ids, { ...base, isUprightPhone: false })).toEqual([]);
    expect(filterOpeningScreenBannerIds(ids, { ...base, hasSelection: true })).toEqual([...ids]);
    expect(filterOpeningScreenBannerIds(ids, { ...base, isPhone: false, isUprightPhone: false })).toEqual([...ids]);
    expect(read('src/data/layersMenu.ts')).toContain("id: 'sun-earth-lagrange'");
  });
});

const PLANETS = SOLAR.planets;
const OUTER_ORBIT = PLANETS.find((p) => p.id === 'neptune')!.orbitRadiusScene;

/** Lays out the phone opening view with the same framing and declutter helpers the viewport uses. */
function openingLabels(w: number, h: number, simDays: number, leaders: 'both' | 'sideways-only' = 'both') {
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
    { id: 'body:sun', ...sunAt, width: 80, height: 22, priority: 975, distance: 1, bypassCap: true, ignoreKeepOutCircles: true,
      fallbackOffsetY: leaders === 'both' || w > h ? PHONE_PLANET_LABEL_FALLBACK_OFFSETS : undefined },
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
    // Same wiring as the viewport.
    const candidate = candidates[candidates.length - 1];
    applyPhonePlanetLabelRules(candidate, { bodyId: p.id, dot, sunGlow: glow });
    if (leaders === 'sideways-only' && h > w) delete candidate.leaderTo;
  }
  const placed = declutterScreenLabels(candidates, {
    viewportWidth: w, viewportHeight: h,
    planetLabelClearancePx: PHONE_PLANET_LABEL_CLEARANCE_PX,
    keepOutCircles: [glow],
  });
  return { placed, glow, dots };
}


/** True when the segment a-b passes through the inside of the box (sampled every pixel or so). */
function crosses(a: { x: number; y: number }, b: { x: number; y: number }, box: ScreenBox) {
  const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y)) + 1;
  for (let i = 0; i <= steps; i++) {
    const x = a.x + ((b.x - a.x) * i) / steps;
    const y = a.y + ((b.y - a.y) * i) / steps;
    if (x > box.left + 0.5 && x < box.right - 0.5 && y > box.top + 0.5 && y < box.bottom - 0.5) return true;
  }
  return false;
}


/** Pairs of leader lines that cross each other where neither belongs to a name that was stuck. */
function lineCrossings(
  placed: ReturnType<typeof openingLabels>['placed'],
  dots: ReturnType<typeof openingLabels>['dots']
) {
  const lines = PLANETS.flatMap(({ id }) => {
    const label = placed.get(`body:${id}`)!;
    const b = dots.get(id)!;
    if (!label.box || !computeLabelLeaderLine(b, label.box)) return [];
    const a = { x: Math.max(label.box.left, Math.min(b.x, label.box.right)), y: Math.max(label.box.top, Math.min(b.y, label.box.bottom)) };
    return [{ id, a, b, stuck: Boolean(label.mayCrossLines) }];
  });
  type P = { x: number; y: number };
  const side = (o: P, p: P, q: P) => (p.x - o.x) * (q.y - o.y) - (p.y - o.y) * (q.x - o.x);
  return lines.flatMap((l, i) =>
    lines
      .slice(i + 1)
      .filter((m) => !l.stuck && !m.stuck && side(l.a, l.b, m.a) * side(l.a, l.b, m.b) < 0 && side(m.a, m.b, l.a) * side(m.a, m.b, l.b) < 0)
      .map((m) => `${l.id} line crosses ${m.id} line`)
  );
}

/** Hidden names and lines crossing a name, over many dates (25 Dec 2026 is day 9855). */
function lineProblems(sizes: number[][], leaders: 'both' | 'sideways-only') {
  const problems: string[] = [];
  const days = [9855];
  for (let d = -400; d <= 2000; d += 3) days.push(d);
  for (let d = 9700; d <= 10100; d += 1) days.push(d);
  for (const [w, h] of sizes) {
    for (const simDays of days) {
      const { placed, dots } = openingLabels(w, h, simDays, leaders);
      const all = [...placed.values()];
      for (const p of all) if (!p.visible) problems.push(`${w}x${h} day ${simDays}: ${p.id} hidden`);
      if (leaders === 'both') problems.push(...lineCrossings(placed, dots).map((c) => `${w}x${h} day ${simDays}: ${c}`));
      for (const { id } of PLANETS) {
        const label = placed.get(`body:${id}`)!;
        const dot = dots.get(id)!;
        if (!label.box || !computeLabelLeaderLine(dot, label.box)) continue;
        const from = {
          x: Math.max(label.box.left, Math.min(dot.x, label.box.right)),
          y: Math.max(label.box.top, Math.min(dot.y, label.box.bottom)),
        };
        for (const other of all) {
          if (other.id !== label.id && other.box && crosses(from, dot, other.box)) {
            problems.push(`${w}x${h} day ${simDays}: ${id} line crosses ${other.id}`);
          }
        }
      }
    }
  }
  return problems;
}

describe('prompt 35 (4): leader lines cross no label, upright or sideways', () => {
  const upright = [[430, 932], [390, 844], [375, 667]];

  it('unchecked upright lines do cross names (the bug)', () => {
    expect(lineProblems(upright, 'sideways-only').some((p) => p.includes('line crosses'))).toBe(true);
  });

  it('checked lines cross nothing and all nine names show', () => {
    const problems = lineProblems([...upright, [932, 430], [844, 390], [667, 375]], 'both');
    expect(problems.slice(0, 8), `${problems.length} problems`).toEqual([]);
  }, 60_000);

  it('the viewport checks the lines in both orientations', () => {
    expect(viewport).toContain('applyPhonePlanetLabelRules(candidate, {');
    expect(viewport).toContain('sunGlowKeepOut ? PHONE_PLANET_LABEL_FALLBACK_OFFSETS : undefined');
    expect(viewport).not.toContain('cw > ch ? dot : undefined');
  });
});
