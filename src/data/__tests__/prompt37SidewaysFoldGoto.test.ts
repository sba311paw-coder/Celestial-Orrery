import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { FOLDED_SHEET_BOTTOM, sideSheetPlacement, sidewaysFoldedCardStyle } from '../../components/SheetFold';
import { computeSidePanelViewOffsetX } from '../../three/openingFrame';
import {
  clampLabelX,
  computeLabelLeaderLine,
  computeOutwardLabelSpots,
  declutterScreenLabels,
  getPlanetLabelPriority,
  INNER_PLANET_IDS,
  PHONE_PLANET_LABEL_CLEARANCE_PX,
  PHONE_PLANET_LABEL_FALLBACK_OFFSETS,
  SUN_GLOW_KEEPOUT_STAR_RADII,
  type DeclutterLabelCandidate,
  type ScreenBox,
} from '../../utils/labelDeclutter';
import { computeKeyboardSheetStyle } from '../keyboardSheet';
import { computeSidePanelWidthPx } from '../phoneLayout';
import { computeKeplerianState, STAR_SYSTEMS } from '../systems';
import { computeVoyagerSnapshot, VOYAGER_MISSIONS } from '../voyagerMissions';
import { computeVoyagerOverviewFraming } from '../voyagerView';

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8');

describe('prompt 37 (1, 2): every sideways sheet folds to the bottom right, above the bottom row', () => {
  it('menu sheets (Time, More, Go to, Look) drop their top when folded and rest on the bottom row', () => {
    expect(FOLDED_SHEET_BOTTOM).toBe('var(--hud-bottom, 44px)');
    expect(sideSheetPlacement(true)).toEqual({ top: undefined, bottom: FOLDED_SHEET_BOTTOM });
    expect(sideSheetPlacement(false)).toEqual({
      top: 'var(--hud-top, 52px)',
      // Phones have no ticker (its height is 0px), so this used to cover the bottom row
      bottom: FOLDED_SHEET_BOTTOM,
    });
    expect(read('src/components/DockMenuPanel.tsx')).toContain('...sideSheetPlacement(isFolded)');
  });

  it('the card sheet (planet, Sun, Voyager) uses the same bottom', () => {
    expect(read('src/components/HudBottomSheet.tsx')).toContain("reachesScreenBottom ? '0px' : FOLDED_SHEET_BOTTOM");
  });

  it('Events and the picked-star card move there too, only when folded and sideways', () => {
    const moved = sidewaysFoldedCardStyle(true, true);
    expect(moved).toMatchObject({ left: 'auto', bottom: FOLDED_SHEET_BOTTOM });
    expect(moved!.right).toContain('safe-area-inset-right');
    expect(sidewaysFoldedCardStyle(true, false)).toBeUndefined();
    expect(sidewaysFoldedCardStyle(false, true)).toBeUndefined();
    expect(read('src/components/OrbitalEventTicker.tsx')).toContain('sidewaysFoldedCardStyle(eventsFolded, isSideways)');
    expect(read('src/components/StarDetailsCard.tsx')).toContain('sidewaysFoldedCardStyle(folded, isSideways)');
  });
});

describe('prompt 37 (3): sideways Go to waits for a tap, then sits above the keyboard', () => {
  it('does not focus the search box on open on a sideways phone', () => {
    expect(read('src/components/DockMenuBar.tsx')).toContain(
      'initialFocusRef={showFilter && !(isPhone && isPhoneLandscape) ? filterInputRef : undefined}'
    );
  });

  it('a side sheet fills exactly the area above the keyboard, even if iOS scrolled the page', () => {
    expect(computeKeyboardSheetStyle(430, { height: 200, offsetTop: 0 }, true)).toEqual({
      top: '0px', bottom: '230px', maxHeight: '200px', paddingBottom: '0px',
    });
    expect(computeKeyboardSheetStyle(430, { height: 200, offsetTop: 230 }, true)).toEqual({
      top: '230px', bottom: '0px', maxHeight: '200px', paddingBottom: '0px',
    });
    expect(computeKeyboardSheetStyle(430, { height: 430, offsetTop: 0 }, true)).toBeUndefined();
    expect(read('src/components/DockMenuPanel.tsx')).toContain(
      'watchKeyboard(window, setKeyboardStyle, isLandscapeSideSheet)'
    );
  });
});

describe('prompt 37 (4): every phone label stays on screen', () => {
  const label = (id: string, x: number): DeclutterLabelCandidate => ({
    id, x, y: 300, width: 148, height: 22, priority: 500, distance: 1,
  });

  it('probe, tag and moon labels are pulled back inside, upright and sideways', () => {
    for (const [w, h] of [[430, 932], [932, 430]]) {
      for (const id of ['voyager:voyager1', 'helio:heliopause', 'moon:luna']) {
        for (const x of [-30, 40, w - 40, w + 30]) {
          const box = declutterScreenLabels([label(id, x)], {
            viewportWidth: w, viewportHeight: h, clampAllLabels: true,
          }).get(id)!.box!;
          expect(box.left).toBeGreaterThanOrEqual(0);
          expect(box.right).toBeLessThanOrEqual(w);
        }
      }
    }
  });

  it('desktop keeps the old placement', () => {
    const box = declutterScreenLabels([label('voyager:voyager1', 1430)], {
      viewportWidth: 1440, viewportHeight: 900,
    }).get('voyager:voyager1')!.box!;
    expect(box.right).toBeGreaterThan(1440);
  });

  it('badges placed outside the declutter pass are clamped by the same margin', () => {
    expect(clampLabelX(420, 150, 430)).toBe(347);
    expect(clampLabelX(5, 150, 430)).toBe(83);
    expect(clampLabelX(420, 100, 430, 0)).toBe(322);
  });

  it('the viewport turns both on for phones', () => {
    const viewport = read('src/components/OrreryViewport.tsx');
    expect(viewport.split('clampAllLabels: isPhoneViewportDims(cw, ch)').length - 1).toBe(2);
    expect(viewport).toContain('onScreenX(rotEl, rsx)');
    expect(viewport).toContain('onScreenX(specEl, sx)');
    expect(viewport).toContain('onScreenX(hillEl, sx)');
  });
});

/** The sideways Voyager view: Sun, planets and probe tags where the app's camera puts them. */
function voyagerViewLabels(w: number, h: number, simDays: number, withTags: boolean) {
  const solar = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
  const { terminationShockScene: ts, heliopauseScene: hp } = solar.heliosphere;
  const probes = VOYAGER_MISSIONS.map(
    (m) => computeVoyagerSnapshot(m, new Date('2026-12-25T12:00:00Z'), ts, hp)
  ).map((s) => new THREE.Vector3(s.sceneX, s.sceneY, s.sceneZ));
  const side = computeSidePanelWidthPx(w);
  const frame = computeVoyagerOverviewFraming({
    width: w, height: h, sidePanelWidthPx: side, fovDeg: 46,
    boundingRadius: Math.max(hp, ...probes.map((p) => p.length())), probes,
  });
  const camera = new THREE.PerspectiveCamera(46, w / h, 0.2, 4200);
  camera.position.set(...frame.pos);
  camera.lookAt(0, 0, 0);
  camera.setViewOffset(w, h, computeSidePanelViewOffsetX(w, side, 12), 0, w, h);
  camera.updateMatrixWorld(true);
  const screen = (x: number, y: number, z: number) => {
    const v = new THREE.Vector3(x, y, z).project(camera);
    return { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h };
  };
  const R = solar.star.visualRadius;
  const glow = {
    ...screen(0, 0, 0),
    radius: (R * SUN_GLOW_KEEPOUT_STAR_RADII * h) / (2 * camera.position.length() * Math.tan((23 * Math.PI) / 180)),
  };
  const dots = new Map<string, { x: number; y: number }>();
  const tags: DeclutterLabelCandidate[] = probes.map((p, i) => ({
    id: `voyager:${i}`, ...screen(p.x, p.y + 3.4, p.z), width: 148, height: 22,
    priority: 980, distance: 1, fallbackOffsetY: [26, -26],
  }));
  const names: DeclutterLabelCandidate[] = [
    { id: 'body:sun', ...screen(0, R * 1.35 + 0.35, 0), width: 80, height: 24, priority: 975, distance: 1,
      bypassCap: true, ignoreKeepOutCircles: true, fallbackOffsetY: PHONE_PLANET_LABEL_FALLBACK_OFFSETS },
  ];
  for (const p of solar.planets) {
    const s = computeKeplerianState(p, simDays, solar.starMassSolar);
    const dot = screen(s.x, s.y, s.z);
    const inner = INNER_PLANET_IDS.includes(p.id);
    dots.set(`body:${p.id}`, dot);
    const size = { width: 80, height: 24 };
    names.push({
      id: `body:${p.id}`, ...screen(s.x, s.y + p.visualRadius * 1.06 + 0.06, s.z), ...size,
      priority: getPlanetLabelPriority(p.id, false), distance: 2, bypassCap: true,
      leaderTo: inner ? dot : undefined,
      fallbackOffsetY: inner ? undefined : PHONE_PLANET_LABEL_FALLBACK_OFFSETS,
      fallbackPositions: computeOutwardLabelSpots({ sun: glow, planet: dot, ...size, glowRadiusPx: glow.radius }),
    });
  }
  const options = {
    viewportWidth: w, viewportHeight: h, clampAllLabels: true,
    planetLabelClearancePx: PHONE_PLANET_LABEL_CLEARANCE_PX, keepOutCircles: [glow],
    keepOutRects: [{ left: w - side - 12, top: 50, right: w, bottom: h - 44 }],
  };
  const placed = declutterScreenLabels(withTags ? [...tags, ...names] : names, options);
  // Without the tags in the check, they still appear where the app would draw them.
  const tagBoxes = [...declutterScreenLabels(tags, options).values()];
  return { boxes: withTags ? [...placed.values()] : [...placed.values(), ...tagBoxes], placed, dots };
}

function crosses(a: { x: number; y: number }, b: { x: number; y: number }, box: ScreenBox) {
  const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y)) + 1;
  for (let i = 0; i <= steps; i++) {
    const x = a.x + ((b.x - a.x) * i) / steps;
    const y = a.y + ((b.y - a.y) * i) / steps;
    if (x > box.left + 0.5 && x < box.right - 0.5 && y > box.top + 0.5 && y < box.bottom - 0.5) return true;
  }
  return false;
}

function voyagerLineProblems(withTags: boolean) {
  const problems: string[] = [];
  for (const [w, h] of [[932, 430], [844, 390], [667, 375]]) {
    for (let day = 9700; day <= 10100; day += 2) {
      const { boxes, placed, dots } = voyagerViewLabels(w, h, day, withTags);
      for (const id of INNER_PLANET_IDS.map((p) => `body:${p}`)) {
        const label = placed.get(id)!;
        const dot = dots.get(id)!;
        if (!label.box || !computeLabelLeaderLine(dot, label.box)) continue;
        const from = {
          x: Math.max(label.box.left, Math.min(dot.x, label.box.right)),
          y: Math.max(label.box.top, Math.min(dot.y, label.box.bottom)),
        };
        for (const other of boxes) {
          if (other.id !== id && other.box && crosses(from, dot, other.box)) {
            problems.push(`${w}x${h} day ${day}: ${id} line crosses ${other.id}`);
          }
        }
      }
    }
  }
  return problems;
}

describe('prompt 37 (5): sideways Voyager view, probe tags and planet names join the line check', () => {
  it('leaving the probe tags out of the check lets lines cross them', () => {
    expect(voyagerLineProblems(false).some((p) => p.includes('crosses voyager:'))).toBe(true);
  }, 60_000);

  it('with them in, no leader line crosses any name or tag', () => {
    const problems = voyagerLineProblems(true);
    expect(problems.slice(0, 8), `${problems.length} problems`).toEqual([]);
  }, 60_000);
});
