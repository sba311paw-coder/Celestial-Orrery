import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { HudBottomSheet } from '../../components/HudBottomSheet';
import { sideSheetPlacement } from '../../components/SheetFold';
import { TealScrollTrackView } from '../../components/TealScrollTrack';
import {
  computeOrbitRingCenteredFraming,
  isCameraMoveTouch,
  shouldReleaseOpeningLock,
} from '../../three/openingFrame';
import {
  computeLabelLeaderLine,
  computeOutwardLabelSpots,
  declutterScreenLabels,
  getPlanetLabelPriority,
  INNER_PLANET_IDS,
  PHONE_PLANET_LABEL_CLEARANCE_PX,
  PHONE_PLANET_LABEL_FALLBACK_OFFSETS,
  SUN_GLOW_KEEPOUT_STAR_RADII,
  type DeclutterLabelCandidate,
} from '../../utils/labelDeclutter';
import { SCROLL_THUMB_COLOR } from '../hudLayout';
import { computeKeplerianState, STAR_SYSTEMS } from '../systems';

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

describe('prompt 30 (1): fold arrow beside the X on every phone sheet, upright and sideways', () => {
  it('dock panels (Go to, Time, More and sub-panels) fold sideways too, down to the header', () => {
    const panel = read('src/components/DockMenuPanel.tsx');
    expect(panel).toContain('const canFold = isMobileSheet;');
    // A folded side panel must drop one anchor, or it stays a tall empty box (prompt 37: the top one).
    expect(panel).toContain('...sideSheetPlacement(isFolded)');
    expect(sideSheetPlacement(true).top).toBeUndefined();
  });

  it('Events and the star card fold on any phone orientation', () => {
    const ticker = read('src/components/OrbitalEventTicker.tsx');
    expect(ticker).toContain('<SheetFoldButton');
    expect(ticker).not.toContain('isUprightPhone');
    expect(read('src/App.tsx')).toContain('foldable={isPhone}');
  });

  it('the sideways body card has the same 44 px Fold card / Open card arrow as upright', () => {
    const side = (snap: 'full' | 'collapsed') =>
      renderToStaticMarkup(
        React.createElement(HudBottomSheet, {
          title: 'Earth', snap, onChangeSnap: () => {}, onCloseActive: () => {},
          viewportWidthPx: 932, viewportHeightPx: 430, hudTopPx: 44, hudBottomPx: 0,
          reducedMotion: true, chips: [], children: React.createElement('div', null, 'facts'),
        })
      );
    for (const [snap, label, icon] of [['full', 'Fold card', 'down'], ['collapsed', 'Open card', 'up']] as const) {
      const html = side(snap);
      expect(html).toContain('data-hud-sheet-layout="side-panel"');
      const button = html.slice(html.indexOf('data-testid="hud-sheet-fold-button"'));
      const tag = button.slice(0, button.indexOf('</button>'));
      expect(tag).toContain(`aria-label="${label}"`);
      expect(tag).toContain('min-h-[44px]');
      expect(tag).toContain(`lucide-chevron-${icon}`);
    }
    expect(side('collapsed')).not.toContain('facts');
  });
});

describe('prompt 30 (2): sideways panels taller than the screen show the teal scrollbar', () => {
  const view = (scrollHeight: number) =>
    renderToStaticMarkup(
      React.createElement(TealScrollTrackView, {
        top: 45,
        height: 250,
        metrics: { scrollTop: 0, clientHeight: 250, scrollHeight },
      })
    );

  it('draws the 26f19 teal thumb only when there is more below', () => {
    expect(view(600)).toContain(SCROLL_THUMB_COLOR);
    expect(view(600)).toContain('data-testid="sheet-scroll-track"');
    expect(view(250)).toBe('');
  });

  it('is wired into sideways dock panels and the Events panel', () => {
    expect(read('src/components/DockMenuPanel.tsx')).toContain('{isLandscapeSideSheet && !isFolded && <TealScrollTrack');
    expect(read('src/components/OrbitalEventTicker.tsx')).toContain('<TealScrollTrack');
  });
});

describe('prompt 30 (3): the opening frame survives taps, rotation and coming back', () => {
  it('a tap is not a camera move; a drag or a pinch is', () => {
    expect(isCameraMoveTouch({ x: 100, y: 100 }, { x: 103, y: 102 }, 1)).toBe(false);
    expect(isCameraMoveTouch({ x: 100, y: 100 }, { x: 130, y: 100 }, 1)).toBe(true);
    expect(isCameraMoveTouch({ x: 100, y: 100 }, { x: 100, y: 100 }, 2)).toBe(true);
  });

  it('rotating, or returning from a body or another view, releases the frame on phones only', () => {
    const same = { isPhone: true, wasLandscape: true, isLandscape: true, wasAway: false, isAway: false };
    expect(shouldReleaseOpeningLock(same)).toBe(false);
    expect(shouldReleaseOpeningLock({ ...same, wasLandscape: false })).toBe(true);
    expect(shouldReleaseOpeningLock({ ...same, wasAway: true })).toBe(true);
    expect(shouldReleaseOpeningLock({ ...same, isAway: true })).toBe(false);
    expect(shouldReleaseOpeningLock({ ...same, isPhone: false, wasLandscape: false, wasAway: true })).toBe(false);
  });

  it('viewport uses both rules and refits once the camera is back on the overview', () => {
    const viewport = read('src/components/OrreryViewport.tsx');
    expect(viewport).toContain('isCameraMoveTouch(');
    expect(viewport.match(/shouldReleaseOpeningLock\(/g)?.length).toBeGreaterThanOrEqual(2);
    expect(viewport).toContain('if (openingReady && !wasOpeningReady) scheduleOpeningRefit();');
  });
});

const SOLAR = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
type Pt = { x: number; y: number };

const cross = (o: Pt, a: Pt, b: Pt) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
const segmentsCross = (a: Pt, b: Pt, c: Pt, d: Pt) =>
  cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0;
function distToSegment(p: Pt, a: Pt, b: Pt) {
  const len2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / len2));
  return Math.hypot(p.x - a.x - t * (b.x - a.x), p.y - a.y - t * (b.y - a.y));
}

/** The sideways opening view, laid out with the same framing and declutter helpers as the viewport. */
function sidewaysLabels(w: number, h: number, simDays: number) {
  const top = 50;
  const bottom = 60;
  const { pos, viewOffsetY } = computeOrbitRingCenteredFraming({
    width: w, height: h, topInsetPx: top, bottomInsetPx: bottom, fovDeg: 46,
    outerOrbitRadius: SOLAR.planets.find((p) => p.id === 'neptune')!.orbitRadiusScene,
    viewDirection: SOLAR.defaultCameraPos, marginFraction: 0.05, bottomMarginFraction: 0.05,
  });
  const camera = new THREE.PerspectiveCamera(46, w / h, 0.1, 5000);
  camera.position.set(...pos);
  camera.lookAt(0, 0, 0);
  camera.setViewOffset(w, h, 0, viewOffsetY, w, h);
  camera.updateMatrixWorld(true);
  const screen = (x: number, y: number, z: number) => {
    const v = new THREE.Vector3(x, y, z).project(camera);
    return { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h };
  };
  const R = SOLAR.star.visualRadius;
  const glow = {
    ...screen(0, 0, 0),
    radius: (R * SUN_GLOW_KEEPOUT_STAR_RADII * h) / (2 * camera.position.length() * Math.tan((46 * Math.PI) / 360)),
  };
  const dots = new Map<string, Pt>();
  const candidates: DeclutterLabelCandidate[] = [
    {
      id: 'body:sun', ...screen(0, R * 1.35 + 0.35, 0), width: 60, height: 22, priority: 975, distance: 1,
      bypassCap: true, ignoreKeepOutCircles: true, fallbackOffsetY: PHONE_PLANET_LABEL_FALLBACK_OFFSETS,
    },
  ];
  for (const p of SOLAR.planets) {
    const s = computeKeplerianState(p, simDays, SOLAR.starMassSolar);
    const dot = screen(s.x, s.y, s.z);
    dots.set(p.id, dot);
    const inner = INNER_PLANET_IDS.includes(p.id);
    const size = { width: p.id === 'earth' ? 80 : 74, height: 22 };
    candidates.push({
      id: `body:${p.id}`, ...screen(s.x, s.y + p.visualRadius * 1.06 + 0.06, s.z), ...size,
      priority: getPlanetLabelPriority(p.id, false), distance: 2, bypassCap: true,
      leaderTo: inner ? dot : undefined,
      fallbackOffsetY: inner ? undefined : PHONE_PLANET_LABEL_FALLBACK_OFFSETS,
      fallbackPositions: computeOutwardLabelSpots({ sun: glow, planet: dot, ...size, glowRadiusPx: glow.radius }),
    });
  }
  const placed = declutterScreenLabels(candidates, {
    viewportWidth: w, viewportHeight: h,
    planetLabelClearancePx: PHONE_PLANET_LABEL_CLEARANCE_PX,
    keepOutCircles: [glow],
  });
  return { placed, glow, dots };
}

describe('prompt 30 (4): sideways leader lines never cross each other or the Sun', () => {
  it('holds on every date and sideways size, with all names still shown', () => {
    const bad: string[] = [];
    for (const [w, h] of [[932, 430], [844, 390], [667, 375]]) {
      for (let simDays = -400; simDays <= 3000; simDays += 5) {
        const { placed, glow, dots } = sidewaysLabels(w, h, simDays);
        const where = `${w}x${h} day ${simDays}`;
        const lines: { id: string; a: Pt; b: Pt }[] = [];
        for (const p of placed.values()) if (!p.visible) bad.push(`${where} ${p.id} hidden`);
        for (const id of INNER_PLANET_IDS) {
          const label = placed.get(`body:${id}`)!;
          const dot = dots.get(id)!;
          const line = label.box && computeLabelLeaderLine(dot, label.box);
          if (!label.box || !line) continue;
          const a = { x: label.box.left + line.left, y: label.box.top + line.top };
          // A planet inside the glow can be reached, but its line never cuts further in than the planet.
          const limit = Math.min(glow.radius, Math.hypot(dot.x - glow.x, dot.y - glow.y) - 0.5);
          if (distToSegment(glow, a, dot) < limit) bad.push(`${where} ${id} over Sun`);
          for (const other of lines) {
            if (segmentsCross(a, dot, other.a, other.b)) bad.push(`${where} ${id} crosses ${other.id}`);
          }
          lines.push({ id, a, b: dot });
        }
      }
    }
    expect(bad.slice(0, 8), `${bad.length} problems`).toEqual([]);
  });
});
