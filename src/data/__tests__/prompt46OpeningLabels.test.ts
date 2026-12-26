import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ModalFrame } from '../../components/ui/ModalFrame';
import { decodeHorizonsEphemerisBinary, setActiveHorizonsTable } from '../horizonsEphemeris';
import { computeKeplerianState, STAR_SYSTEMS } from '../systems';
import { computeOpeningCameraPos, computeOpeningViewOffsetY, computeOrbitRingCenteredFraming } from '../../three/openingFrame';
import { buildNasaMissionsOverlay } from '../../three/nasaMissionsOverlay';
import { computeSpacecraftScreenDiameterPx, type SpacecraftPickCandidate } from '../../three/spacecraftPicking';
import {
  applyPhonePlanetLabelRules,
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
  ['sideways', 932, 430],
  ['sideways small', 844, 390],
] as const;
/** The longest leader line allowed on the opening view. */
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
      id: 'body:sun', ...screen(0, R * 1.35 + 0.35, 0), width: 60, height: 22, priority: 975,
      distance: camera.position.length(), bypassCap: true, ignoreKeepOutCircles: true,
      fallbackOffsetY: PHONE_PLANET_LABEL_FALLBACK_OFFSETS,
    },
  ];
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
  return { placed, discs, craftNames };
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

describe('prompt 46: a clean opening view on phones', () => {
  for (const [screenName, w, h] of SCREENS) {
    for (const [dateName, simDays] of DATES) {
      it(`every planet name sits beside its planet, ${screenName}, ${dateName}`, () => {
        expect(planetFaults(w, h, simDays)).toEqual([]);
      });
      it(`no probe or spacecraft name shows, ${screenName}, ${dateName}`, () => {
        expect(openingView(w, h, simDays).craftNames).toEqual([]);
      });
    }
  }

  it('spacecraft names come back on zooming in or opening a probe, and desktop never hides them', () => {
    const s = { isPhone: true, away: false, cameraDistance: 100, openingDistance: 100 };
    expect(isPhoneOpeningLabelView(s)).toBe(true);
    expect(isPhoneOpeningLabelView({ ...s, cameraDistance: 100 * CRAFT_NAMES_ZOOM_FRACTION - 1 })).toBe(false);
    expect(isPhoneOpeningLabelView({ ...s, away: true })).toBe(false);
    expect(isPhoneOpeningLabelView({ ...s, isPhone: false })).toBe(false);
  });

  it('with no room beside its planet, the dwarf planet\'s name hides and no long line is drawn', () => {
    const dot = { x: 200, y: 400 };
    const name = (id: string): DeclutterLabelCandidate => ({
      id: `body:${id}`, x: dot.x, y: dot.y - 4, width: 180, height: 90, priority: getPlanetLabelPriority(id, false),
      distance: 1, bypassCap: true, leaderTo: dot,
    });
    // Room for one name only: a narrow strip beside the dot.
    const placed = declutterScreenLabels([name('pluto'), name('mars')], {
      leaderMaxPx: OPENING_LEADER_MAX_PX, viewportWidth: 430, viewportHeight: 932,
      keepOutRects: [{ left: 0, top: 0, right: 430, bottom: 380 }, { left: 0, top: 500, right: 430, bottom: 932 }],
    });
    expect(placed.get('body:mars')!.visible).toBe(true);
    expect(placed.get('body:pluto')!.visible).toBe(false);
  });

  it('the viewport uses both rules', () => {
    const viewport = fs.readFileSync(path.join(process.cwd(), 'src/components/OrreryViewport.tsx'), 'utf8');
    expect(viewport).toContain('activeRealSizeShowcase || onOpeningLabelView ||');
    expect(viewport).toContain('leaderMaxPx: onOpeningLabelView ? OPENING_LEADER_MAX_PX : undefined');
    expect(viewport.match(/openingCameraDistance = Math.hypot/g)).toHaveLength(2);
  });
});

describe('prompt 46: phone pop-ups close with a plain X', () => {
  const popup = (width: number, height: number) => {
    vi.unstubAllGlobals(); // drop the canvas stub, or the frame portals into it
    vi.stubGlobal('window', { innerWidth: width, innerHeight: height, addEventListener() {}, removeEventListener() {} });
    const html = renderToStaticMarkup(
      React.createElement(ModalFrame, { sheetId: 'glossary', title: 'Glossary', onClose: () => {}, children: 'body' })
    );
    return html.match(/<button[^>]*aria-label="Close window"[^>]*>/)![0];
  };
  const BOX = /\bborder\b|bg-slate-900/;

  it('upright and sideways on a phone', () => {
    expect(popup(430, 932)).not.toMatch(BOX);
    expect(popup(932, 430)).not.toMatch(BOX);
  });

  it('keeps the boxed X on desktop', () => {
    expect(popup(1440, 900)).toMatch(BOX);
  });

  // These draw their own close button, mostly behind state a static render cannot open.
  it('every other pop-up, card and overlay with a boxed X uses the shared close button', () => {
    for (const file of [
      'RealAstronomyPhotoCard', 'GalaxyRealImagesStrip', 'LagrangePotentialSparklineOverlay',
      'BiosignatureOverlay', 'OrbitalPerturbationOverlay', 'ScaleComparisonOverlay', 'LagrangePotentialOverlay',
    ]) {
      const source = fs.readFileSync(path.join(process.cwd(), `src/components/${file}.tsx`), 'utf8');
      expect(source, file).toContain('<SheetCloseButton');
    }
  });
});
