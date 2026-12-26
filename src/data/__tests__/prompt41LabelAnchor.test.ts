import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { decodeHorizonsEphemerisBinary, setActiveHorizonsTable } from '../horizonsEphemeris';
import { computeKeplerianState, STAR_SYSTEMS } from '../systems';
import { computeOpeningCameraPos, computeOpeningViewOffsetY, computeOrbitRingCenteredFraming } from '../../three/openingFrame';
import {
  applyPhonePlanetLabelRules,
  boxOverlapsCircleWithPadding,
  clampLabelAnchorToViewport,
  computeLabelLeaderLine,
  computeSphereScreenRadiusPx,
  declutterScreenLabels,
  getPlanetLabelPriority,
  INNER_PLANET_IDS,
  PHONE_PLANET_LABEL_CLEARANCE_PX,
  PHONE_PLANET_LABEL_FALLBACK_OFFSETS,
  SUN_GLOW_KEEPOUT_STAR_RADII,
  type DeclutterLabelCandidate,
  type ScreenKeepOutCircle,
} from '../../utils/labelDeclutter';

const SOLAR = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
const OUTER_ORBIT = SOLAR.planets.find((p) => p.id === 'neptune')!.orbitRadiusScene;
const J2000_MS = Date.UTC(2000, 0, 1, 12);
/** The date in the iPhone report: 26 December 2026, 6:04 AM (US Eastern). */
const REPORTED = (Date.UTC(2026, 11, 26, 11, 4) - J2000_MS) / 86400000;
/** A name this close to its planet's dot reads as that planet's without a line. */
const NEXT_TO_PX = 24;
/** Even with a line, a moved name stays this close. */
const KEEP_CLOSE_PX = 90;

/** The phone opening view, built with the framing and label helpers the viewport uses. */
function openingView(w: number, h: number, simDays: number) {
  const top = w < h ? 103 : 50;
  const bottom = w < h ? 90 : 60;
  const fov = 46;
  const dir = SOLAR.defaultCameraPos;
  let pos: [number, number, number];
  let offY: number;
  if (w > h) {
    const c = computeOrbitRingCenteredFraming({
      width: w, height: h, topInsetPx: top, bottomInsetPx: bottom, fovDeg: fov,
      outerOrbitRadius: OUTER_ORBIT, viewDirection: dir, marginFraction: 0.05, bottomMarginFraction: 0.05,
    });
    pos = c.pos;
    offY = c.viewOffsetY;
  } else {
    offY = computeOpeningViewOffsetY(h, top, bottom);
    pos = computeOpeningCameraPos(w, h, top, bottom, fov, OUTER_ORBIT, dir, 0.05, offY, 0.05);
  }
  const camera = new THREE.PerspectiveCamera(fov, w / h, 0.1, 5000);
  camera.position.set(...pos);
  camera.lookAt(0, 0, 0);
  camera.setViewOffset(w, h, 0, offY, w, h);
  camera.updateMatrixWorld(true);
  const screen = (x: number, y: number, z: number) => {
    const v = new THREE.Vector3(x, y, z).project(camera);
    return { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h };
  };
  const R = SOLAR.star.visualRadius;
  const sunGlow: ScreenKeepOutCircle = {
    ...screen(0, 0, 0),
    radius: (R * SUN_GLOW_KEEPOUT_STAR_RADII * h) / (2 * camera.position.length() * Math.tan((fov * Math.PI) / 360)),
  };
  const candidates: DeclutterLabelCandidate[] = [
    {
      id: 'body:sun', ...screen(0, R * 1.35 + 0.35, 0), width: 60, height: 22, priority: 975,
      distance: camera.position.length(), bypassCap: true, ignoreKeepOutCircles: true,
      fallbackOffsetY: PHONE_PLANET_LABEL_FALLBACK_OFFSETS,
    },
  ];
  const discs = new Map<string, ScreenKeepOutCircle>();
  for (const p of SOLAR.planets) {
    const s = computeKeplerianState(p, simDays, SOLAR.starMassSolar);
    const centre = new THREE.Vector3(s.x, s.y, s.z);
    const dot = screen(s.x, s.y, s.z);
    const disc = {
      ...dot,
      radius: computeSphereScreenRadiusPx(p.visualRadius, camera.position.distanceTo(centre), camera.projectionMatrix.elements[5], h),
    };
    discs.set(p.id, disc);
    const at = screen(s.x, s.y + p.visualRadius * 1.06 + 0.06, s.z);
    const size = { width: p.id === 'earth' ? 80 : 74, height: 22 };
    const candidate: DeclutterLabelCandidate = {
      id: `body:${p.id}`,
      x: clampLabelAnchorToViewport({ ...at, ...size, viewportWidth: w, viewportHeight: h }).x,
      y: at.y,
      ...size,
      priority: getPlanetLabelPriority(p.id, false),
      distance: camera.position.distanceTo(centre),
      bypassCap: true,
      fallbackOffsetY: INNER_PLANET_IDS.includes(p.id) ? undefined : PHONE_PLANET_LABEL_FALLBACK_OFFSETS,
    };
    applyPhonePlanetLabelRules(candidate, { bodyId: p.id, dot, sunGlow });
    candidates.push(candidate);
  }
  const placed = declutterScreenLabels(candidates, {
    clampAllLabels: true,
    viewportWidth: w,
    viewportHeight: h,
    planetLabelClearancePx: PHONE_PLANET_LABEL_CLEARANCE_PX,
    keepOutCircles: [sunGlow],
    planetDiscs: [...discs].map(([id, d]) => ({ ...d, ownerId: `body:${id}` })),
    hudTopPx: 44,
    hudBottomPx: 60,
    hideInBarZone: true,
  });
  return { placed, candidates, discs };
}

/** What is wrong with each planet's name, if anything. */
function faults(w: number, h: number, simDays: number) {
  const { placed, candidates, discs } = openingView(w, h, simDays);
  const found: string[] = [];
  for (const c of candidates.slice(1)) {
    const id = c.id.slice('body:'.length);
    const label = placed.get(c.id)!;
    if (!label.visible) {
      found.push(`${id}: hidden`);
      continue;
    }
    const box = label.box!;
    const dot = discs.get(id)!;
    const gap = Math.hypot(
      dot.x - Math.max(box.left, Math.min(dot.x, box.right)),
      dot.y - Math.max(box.top, Math.min(dot.y, box.bottom))
    );
    const line = c.leaderTo ? computeLabelLeaderLine(c.leaderTo, box) : null;
    if (gap > NEXT_TO_PX && !line) found.push(`${id}: ${Math.round(gap)}px away with no line`);
    if (gap > KEEP_CLOSE_PX) found.push(`${id}: ${Math.round(gap)}px away`);
    for (const [other, disc] of discs) {
      if (other !== id && boxOverlapsCircleWithPadding(box, disc, 0)) found.push(`${id}: covers ${other}`);
    }
  }
  return found;
}

// The app places planets from the NASA/JPL table once it has loaded.
const bin = fs.readFileSync(path.join(process.cwd(), 'public/data/ephemeris/horizons-2026-2028.bin'));
const HORIZONS = decodeHorizonsEphemerisBinary(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));

describe('prompt 41: on phones every planet name reads as its own planet\'s', () => {
  for (const [table, label] of [[null, 'Kepler positions'], [HORIZONS, 'NASA positions']] as const) {
  for (const [name, w, h] of [
    ['upright', 430, 932],
    ['sideways', 932, 430],
    ['upright small', 390, 844],
    ['upright Pro', 393, 852],
    ['upright Pro Max 6.9"', 440, 956],
    ['sideways small', 844, 390],
  ] as const) {
    it(`opening view on the reported date, ${name}, ${label}`, () => {
      setActiveHorizonsTable(table);
      expect(faults(w, h, REPORTED)).toEqual([]);
      setActiveHorizonsTable(null);
    });
  }
  }

  it('the opening view tells the layout where every planet\'s disc is', () => {
    const viewport = fs.readFileSync(path.join(process.cwd(), 'src/components/OrreryViewport.tsx'), 'utf8');
    expect(viewport).toContain('planetDiscs: phonePlanetDiscs');
  });

  it('a name never parks on another planet, even when its own spot is there', () => {
    const disc = { x: 200, y: 300, radius: 8, ownerId: 'body:jupiter' };
    const mars: DeclutterLabelCandidate = { id: 'body:mars', x: 200, y: 310, width: 74, height: 22, priority: 760, distance: 1, fallbackOffsetY: [30, -30] };
    const placed = declutterScreenLabels([mars], { planetDiscs: [disc] }).get(mars.id)!;
    expect(boxOverlapsCircleWithPadding(placed.box!, disc, 0)).toBe(false);
  });

  it('a moon name moved off its planet\'s disc stays close and can draw its line', () => {
    const moonDot = { x: 190, y: 420 };
    const moon: DeclutterLabelCandidate = {
      id: 'moon:io', x: moonDot.x, y: moonDot.y - 4, width: 64, height: 20, priority: 620, distance: 1, bypassCap: true,
      fallbackOffsetY: [28, -28], keepOutDisc: { x: 215, y: 440, radius: 90 }, lineTo: moonDot,
    };
    const placed = declutterScreenLabels([moon], { viewportWidth: 430, viewportHeight: 932 }).get(moon.id)!;
    const line = computeLabelLeaderLine(moonDot, placed.box!)!;
    expect(line).not.toBeNull();
    expect(line.lengthPx).toBeLessThan(KEEP_CLOSE_PX);
  });

  it('every moon name has a line to draw with', () => {
    const viewport = fs.readFileSync(path.join(process.cwd(), 'src/components/OrreryViewport.tsx'), 'utf8');
    expect(viewport).toContain('moonCandidate.lineTo = moonDot;');
    expect(viewport.match(/<span\s+data-leader-line/g)).toHaveLength(2);
  });

  it('every planet name has a leader line element to draw with', () => {
    const viewport = fs.readFileSync(path.join(process.cwd(), 'src/components/OrreryViewport.tsx'), 'utf8');
    expect(viewport).not.toMatch(/INNER_PLANET_IDS\.includes\(body\.id\) && \(\s*<span\s*data-leader-line/);
    expect(viewport).toContain('if (candidate.leaderTo) leaderDotById.set(candidate.id, candidate.leaderTo);');
  });
});
