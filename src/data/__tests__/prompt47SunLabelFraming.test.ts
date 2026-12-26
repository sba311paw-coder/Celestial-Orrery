import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { decodeHorizonsEphemerisBinary, setActiveHorizonsTable } from '../horizonsEphemeris';
import { buildOrbitCurvePoints, computeKeplerianState, STAR_SYSTEMS } from '../systems';
import { computeOpeningCameraPos, computeOpeningViewOffsetY, computeOrbitRingCenteredFraming } from '../../three/openingFrame';
import { buildNasaMissionsOverlay } from '../../three/nasaMissionsOverlay';
import { computeSpacecraftScreenDiameterPx, type SpacecraftPickCandidate } from '../../three/spacecraftPicking';
import {
  applyPhonePlanetLabelRules,
  applyPhoneStarLabelRules,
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
import { CRAFT_NAMES_ZOOM_FRACTION, isPhoneOpeningLabelView, OPENING_LEADER_MAX_PX } from '../openingLabels';

const SOLAR = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
const OUTER_ORBIT = SOLAR.planets.find((p) => p.id === 'neptune')!.orbitRadiusScene;
const J2000_MS = Date.UTC(2000, 0, 1, 12);
const days = (utcMs: number) => (utcMs - J2000_MS) / 86400000;
const DATES = [
  ['26 Dec 2026 (the report)', days(Date.UTC(2026, 11, 26, 13, 7))],
  ['15 Mar 2026', days(Date.UTC(2026, 2, 15, 12))],
  ['1 Jun 2027', days(Date.UTC(2027, 5, 1, 12))],
  ['10 Sep 2028', days(Date.UTC(2028, 8, 10, 12))],
] as const;
const SCREENS = [
  ['upright', 430, 932],
  ['upright small', 390, 844],
  ['upright Pro', 393, 852],
  ['upright Pro Max', 440, 956],
] as const;
/** The Sun's name stays this close to the Sun's centre. */
const MAX_SUN_PX = 50;
/** The planets' leader-line cap, unchanged from prompt 46. */
const MAX_LINE_PX = 50;

// The app places planets from the NASA/JPL table once it has loaded.
const bin = fs.readFileSync(path.join(process.cwd(), 'public/data/ephemeris/horizons-2026-2028.bin'));
const HORIZONS = decodeHorizonsEphemerisBinary(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));

beforeAll(() => {
  // The spacecraft overlay draws its glow sprites on a canvas.
  vi.stubGlobal('document', {
    createElement: () => ({
      width: 64,
      height: 64,
      getContext: () => ({ createRadialGradient: () => ({ addColorStop: () => undefined }), fillStyle: '', fillRect: () => undefined }),
    }),
  });
  setActiveHorizonsTable(HORIZONS);
});
afterAll(() => {
  setActiveHorizonsTable(null);
  vi.unstubAllGlobals();
});

/** The phone opening view, laid out with the helpers the viewport uses. */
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
      id: 'body:sol', ...screen(0, R * 1.35 + 0.35, 0), width: 84, height: 24, priority: 975,
      distance: camera.position.length(), bypassCap: true, ignoreKeepOutCircles: true,
      fallbackOffsetY: PHONE_PLANET_LABEL_FALLBACK_OFFSETS,
    },
  ];
  if (h > w) applyPhoneStarLabelRules(candidates[0], { sunGlow });
  const discs = new Map<string, ScreenKeepOutCircle>();
  const hosts: Record<string, { position: THREE.Vector3; visualRadius: number; orbitRadiusScene: number }> = {};
  for (const p of SOLAR.planets) {
    const s = computeKeplerianState(p, simDays, SOLAR.starMassSolar);
    const centre = new THREE.Vector3(s.x, s.y, s.z);
    hosts[p.id] = { position: centre, visualRadius: p.visualRadius, orbitRadiusScene: p.orbitRadiusScene };
    const dot = screen(s.x, s.y, s.z);
    discs.set(p.id, {
      ...dot,
      radius: computeSphereScreenRadiusPx(p.visualRadius, camera.position.distanceTo(centre), camera.projectionMatrix.elements[5], h),
    });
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

  // Spacecraft names, filtered as the viewport filters them (model at least 6 px, on screen).
  const overlay = buildNasaMissionsOverlay();
  overlay.update({ simDays, elapsedSec: 0, camera, hosts, visible: true, simSpeedDaysPerSec: 0, dtSec: 0.016 });
  const craft: SpacecraftPickCandidate[] = [];
  overlay.getSpacecraftPickCandidates(craft);
  const craftNames: string[] = [];
  const at = new THREE.Vector3();
  for (const c of craft) {
    if (!overlay.getSpacecraftPosition(c.id, at)) continue;
    if (computeSpacecraftScreenDiameterPx(at, c.radiusScene, camera, w, h) < 6) continue;
    const s = screen(at.x, at.y, at.z);
    if (s.x < 36 || s.x > w - 36 || s.y < -40 || s.y > h + 40) continue;
    craftNames.push(c.id);
  }
  overlay.dispose();
  const distance = camera.position.length();
  const opening = isPhoneOpeningLabelView({ isPhone: true, away: false, cameraDistance: distance, openingDistance: distance });
  if (opening) craftNames.length = 0;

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
    leaderMaxPx: opening ? OPENING_LEADER_MAX_PX : undefined,
  });
  return { placed, discs, craftNames, sunGlow, screen };
}

function planetFaults(w: number, h: number, simDays: number) {
  const { placed, discs } = openingView(w, h, simDays);
  const found: string[] = [];
  for (const [id, dot] of discs) {
    const label = placed.get(`body:${id}`)!;
    if (!label.visible) {
      found.push(`${id}: hidden`);
      continue;
    }
    const length = computeLabelLeaderLine(dot, label.box!)?.lengthPx ?? 0;
    if (length > MAX_LINE_PX) found.push(`${id}: ${Math.round(length)}px line`);
  }
  return found;
}

describe('prompt 47: the Sun name and the framing on the upright phone opening view', () => {
  for (const [screenName, w, h] of SCREENS) {
    for (const [dateName, simDays] of DATES) {
      it(`"Sol (Sun)" sits just outside the glow, ${screenName}, ${dateName}`, () => {
        const { placed, sunGlow } = openingView(w, h, simDays);
        const label = placed.get('body:sol')!;
        expect(label.visible).toBe(true);
        const box = label.box!;
        const gap = Math.hypot(
          Math.max(box.left - sunGlow.x, 0, sunGlow.x - box.right),
          Math.max(box.top - sunGlow.y, 0, sunGlow.y - box.bottom)
        );
        expect(gap).toBeGreaterThanOrEqual(sunGlow.radius);
        expect(gap).toBeLessThanOrEqual(MAX_SUN_PX);
      });

      it(`all eight planets and Neptune's whole orbit fit on screen, ${screenName}, ${dateName}`, () => {
        const { discs, screen } = openingView(w, h, simDays);
        const orbit = buildOrbitCurvePoints(SOLAR.planets.find((p) => p.id === 'neptune')!, 160);
        const outside: string[] = [];
        for (const [id, d] of discs) {
          if (d.x - d.radius < 0 || d.x + d.radius > w || d.y - d.radius < 0 || d.y + d.radius > h) outside.push(id);
        }
        for (let i = 0; i < orbit.length; i += 3) {
          const p = screen(orbit[i], orbit[i + 1], orbit[i + 2]);
          if (p.x < 0 || p.x > w || p.y < 0 || p.y > h) outside.push(`orbit ${Math.round(p.x)},${Math.round(p.y)}`);
        }
        expect(discs.size).toBe(8);
        expect(outside).toEqual([]);
      });
    }
  }

  for (const [screenName, w, h] of SCREENS) {
    for (const [dateName, simDays] of DATES) {
      it(`planet names stay beside their planets with the Sun's name close, ${screenName}, ${dateName}`, () => {
        expect(planetFaults(w, h, simDays)).toEqual([]);
      });
    }
  }

  it('the viewport gives the Sun name the same rule and draws its line', () => {
    const viewport = fs.readFileSync(path.join(process.cwd(), 'src/components/OrreryViewport.tsx'), 'utf8');
    expect(viewport).toContain('applyPhoneStarLabelRules(starCandidate, { sunGlow: sunGlowKeepOut })');
    expect(viewport).toContain('leaderDotById.set(starCandidate.id, starCandidate.lineTo!)');
  });
});
