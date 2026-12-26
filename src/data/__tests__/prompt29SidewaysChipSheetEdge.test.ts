import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { computeKeplerianState, STAR_SYSTEMS } from '../systems';
import { computeOpeningCameraPos, computeOpeningViewOffsetY, computeOrbitRingCenteredFraming } from '../../three/openingFrame';
import { filterOpeningScreenBannerIds } from '../phoneBannerStack';
import { measurePhoneBottomBarPx } from '../../hooks/useHudBarMetrics';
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

describe('prompt 29 (1): sideways phone opening screen has no Albedo maps chip', () => {
  const ids = ['albedoMaps', 'eccentricity'] as const;
  const sideways = { isPhone: true, isUprightPhone: false, hasSelection: false, phasingRevealed: false };

  it('hides the chip on the opening screen only', () => {
    // Prompt 36 extended this to every layer chip.
    expect(filterOpeningScreenBannerIds(ids, sideways)).toEqual([]);
    expect(filterOpeningScreenBannerIds(ids, { ...sideways, hasSelection: true })).toEqual([...ids]);
    expect(filterOpeningScreenBannerIds(ids, { ...sideways, isPhone: false })).toEqual([...ids]);
  });

  it('is wired in the viewport and Albedo maps stay in More > Look', () => {
    expect(read('src/components/OrreryViewport.tsx')).toContain('isPhone: isPhoneBannerMode,');
    expect(read('src/data/lookMenu.ts')).toContain("id: 'surface-material-source'");
  });
});

describe('prompt 29 (2): upright sheets end above the bottom bar', () => {
  // iPhone 15 Pro Max upright: 44 px of buttons, plus a border and the 34 px home-indicator inset.
  const row = { offsetHeight: 79 } as HTMLElement;
  const wrap = { offsetHeight: 44, closest: () => row } as unknown as HTMLElement;

  it('measures the whole bar, including the home-indicator strip', () => {
    expect(measurePhoneBottomBarPx(wrap)).toBe(79);
    expect(measurePhoneBottomBarPx({ offsetHeight: 44, closest: () => null } as unknown as HTMLElement)).toBe(44);
    expect(measurePhoneBottomBarPx(null)).toBe(44);
  });

  it('the Events sheet sits flush on the bar', () => {
    const ticker = read('src/components/OrbitalEventTicker.tsx');
    expect(ticker).toContain("bottom: 'var(--hud-bottom, 54px)',");
  });

  it('More, Go to and Time sheets cover the bar from the screen edge', () => {
    expect(read('src/components/DockMenuPanel.tsx')).toContain('fixed inset-x-0 bottom-0 z-[91]');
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
    { id: 'body:sun', ...sunAt, width: 60, height: 22, priority: 975, distance: 1, bypassCap: true, ignoreKeepOutCircles: true,
      fallbackOffsetY: w > h ? PHONE_PLANET_LABEL_FALLBACK_OFFSETS : undefined },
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

describe('prompt 29 (3): sideways leader lines are short and cross no label', () => {
  it('on every date and sideways size, with all nine names still shown', () => {
    const problems: string[] = [];
    let longest = 0;
    const lengths: Record<string, number[]> = {};
    for (const [w, h] of [[932, 430], [844, 390], [667, 375]]) {
      for (let simDays = -400; simDays <= 2000; simDays += 3) {
        const { placed, dots } = openingLabels(w, h, simDays);
        const all = [...placed.values()];
        for (const p of all) if (!p.visible) problems.push(`${w}x${h} day ${simDays}: ${p.id} hidden`);
        problems.push(...lineCrossings(placed, dots).map((c) => `${w}x${h} day ${simDays}: ${c}`));
        for (const { id } of PLANETS) {
          const label = placed.get(`body:${id}`)!;
          const dot = dots.get(id)!;
          if (!label.box || !computeLabelLeaderLine(dot, label.box)) continue;
          const from = {
            x: Math.max(label.box.left, Math.min(dot.x, label.box.right)),
            y: Math.max(label.box.top, Math.min(dot.y, label.box.bottom)),
          };
          longest = Math.max(longest, Math.hypot(dot.x - from.x, dot.y - from.y));
          if (INNER_PLANET_IDS.includes(id)) (lengths[`${w} ${id}`] ??= []).push(Math.round(Math.hypot(dot.x - from.x, dot.y - from.y)));
          for (const other of all) {
            if (other.id !== label.id && other.box && crosses(from, dot, other.box)) {
              problems.push(`${w}x${h} day ${simDays}: ${id} line crosses ${other.id}`);
            }
          }
        }
      }
    }
    expect(problems.slice(0, 8), `${problems.length} problems, longest ${longest.toFixed(0)}px`).toEqual([]);
    // Prompt 28's worst case was 145 px (with crossings); typical lines must stay well under that.
    expect(longest).toBeLessThanOrEqual(150);
    for (const [name, v] of Object.entries(lengths)) expect(v.sort((a, b) => a - b)[v.length >> 1], name).toBeLessThanOrEqual(65);
  });

  it('viewport passes the planet dot to the declutter', () => {
    const viewport = read('src/components/OrreryViewport.tsx');
    // Prompt 35 extended this from sideways only to both orientations.
    expect(viewport).toContain('applyPhonePlanetLabelRules(candidate, {');
    // The Sun's name may step off a planet's dot.
    expect(viewport).toContain('sunGlowKeepOut ? PHONE_PLANET_LABEL_FALLBACK_OFFSETS : undefined');
  });
});
