import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { decodeHorizonsEphemerisBinary, setActiveHorizonsTable } from '../horizonsEphemeris';
import { computeKeplerianState, STAR_SYSTEMS } from '../systems';
import { computeOpeningCameraPos, computeOpeningViewOffsetY, computeOrbitRingCenteredFraming } from '../../three/openingFrame';
import { buildNasaMissionsOverlay } from '../../three/nasaMissionsOverlay';
import { computeSpacecraftScreenDiameterPx, type SpacecraftPickCandidate } from '../../three/spacecraftPicking';
import {
  applyPhonePlanetLabelRules,
  applyPhoneStarLabelRules,
  clampLabelAnchorToViewport,
  computeSphereScreenRadiusPx,
  declutterScreenLabels,
  getPlanetLabelPriority,
  INNER_PLANET_IDS,
  PHONE_PLANET_DISC_GAP_PX,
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
  ['sideways', 932, 430],
  ['sideways Pro', 852, 393],
  ['sideways small', 844, 390],
  ['sideways Pro Max', 956, 440],
] as const;
/** The Sun's name stays this close to the edge of the Sun's disc. */
const MAX_SUN_GAP_PX = 50;

/** The viewport's own condition for giving the Sun's name the phone rule, so this test lays out what the app does. */
const viewport = fs.readFileSync(path.join(process.cwd(), 'src/components/OrreryViewport.tsx'), 'utf8');
const condition = viewport.match(/if \((sunGlowKeepOut[^{]*)\) \{\s*const starCandidate/)![1];
const appliesSunRule = new Function('sunGlowKeepOut', 'cw', 'ch', `return Boolean(${condition});`) as (
  sunGlow: ScreenKeepOutCircle,
  cw: number,
  ch: number
) => boolean;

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
function openingView(w: number, h: number, simDays: number, sunRule = true) {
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
  if (sunRule && appliesSunRule(sunGlow, w, h)) applyPhoneStarLabelRules(candidates[0], { sunGlow });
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
  return { placed, discs, sunGlow };
}

type Box = { left: number; top: number; right: number; bottom: number };
const toPoint = (b: Box, x: number, y: number) => Math.hypot(Math.max(b.left - x, 0, x - b.right), Math.max(b.top - y, 0, y - b.bottom));

describe('prompt 52: the Sun name stays at the Sun on the sideways phone opening view', () => {
  for (const [screenName, w, h] of SCREENS) {
    for (const [dateName, simDays] of DATES) {
      it(`"Sol (Sun)" is beside the Sun, within 50 px of its disc, ${screenName}, ${dateName}`, () => {
        const { placed, discs, sunGlow } = openingView(w, h, simDays);
        const box = placed.get('body:sol')!.box!;
        expect(toPoint(box, sunGlow.x, sunGlow.y) - sunGlow.radius).toBeLessThanOrEqual(MAX_SUN_GAP_PX);
        const dx = (box.left + box.right) / 2 - sunGlow.x;
        const dy = (box.top + box.bottom) / 2 - sunGlow.y;
        expect(Math.min(Math.abs(dx), Math.abs(dy))).toBeLessThan(1);
        expect([...discs.keys()].filter((id) => !placed.get(`body:${id}`)!.visible)).toEqual([]);
      });

      it(`"Sol (Sun)" is 24 px clear of every planet's disc, ${screenName}, ${dateName}`, () => {
        const { placed, discs } = openingView(w, h, simDays);
        const box = placed.get('body:sol')!.box!;
        const close = [...discs]
          .map(([id, d]) => [id, Math.round(toPoint(box, d.x, d.y) - d.radius)] as const)
          .filter(([, gap]) => gap < PHONE_PLANET_DISC_GAP_PX);
        expect(close).toEqual([]);
      });

      it(`no planet name is lost to the Sun rule, ${screenName}, ${dateName}`, () => {
        const planets = (sunRule: boolean) =>
          [...openingView(w, h, simDays, sunRule).placed.values()]
            .filter((l) => l.id !== 'body:sol')
            .map((l) => [l.id, l.visible] as const);
        const shown = new Set(planets(true).filter(([, visible]) => visible).map(([id]) => id));
        expect(planets(false).filter(([id, visible]) => visible && !shown.has(id))).toEqual([]);
      });
    }

    it(`tries above, below, left, then right, ${screenName}`, () => {
      const sunGlow = { x: w / 2, y: h / 2, radius: 20 };
      const sideWith = (...blocked: Array<[number, number]>) => {
        const sun: DeclutterLabelCandidate = { id: 'body:sol', x: sunGlow.x, y: sunGlow.y - 20, width: 84, height: 24, priority: 975, distance: 1 };
        if (appliesSunRule(sunGlow, w, h)) applyPhoneStarLabelRules(sun, { sunGlow });
        const planetDiscs = blocked.map(([x, y], i) => ({ x: sunGlow.x + x, y: sunGlow.y + y, radius: 4, ownerId: `body:p${i}` }));
        const box = declutterScreenLabels([sun], { planetDiscs }).get('body:sol')!.box!;
        const dx = (box.left + box.right) / 2 - sunGlow.x;
        const dy = (box.top + box.bottom) / 2 - sunGlow.y;
        return Math.abs(dx) < 1 ? (dy < 0 ? 'above' : 'below') : dx < 0 ? 'left' : 'right';
      };
      const above: [number, number] = [0, -45];
      const below: [number, number] = [0, 45];
      const left: [number, number] = [-70, 0];
      expect(sideWith()).toBe('above');
      expect(sideWith(above)).toBe('below');
      expect(sideWith(above, below)).toBe('left');
      expect(sideWith(above, below, left)).toBe('right');
    });
  }
});
