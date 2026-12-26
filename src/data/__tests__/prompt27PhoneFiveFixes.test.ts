import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { PhoneShareMenuItems } from '../../components/PhoneShareMenuItems';
import { DockSheetFoldButton, SheetFoldContext } from '../../components/SheetFold';
import { StarDetailsCard } from '../../components/StarDetailsCard';
import {
  computeOpeningCameraPos,
  computeOpeningViewOffsetY,
  computeOrbitRingCenteredFraming,
  PHONE_OPENING_MARGIN_FRACTION,
  type Vec3Tuple,
} from '../../three/openingFrame';
import { isSolarSystemLabelContextActive } from '../../utils/labelContext';
import {
  clampLabelAnchorToViewport,
  declutterScreenLabels,
  getPlanetLabelPriority,
  PHONE_PLANET_LABEL_FALLBACK_OFFSETS,
} from '../../utils/labelDeclutter';
import { filterOpeningScreenBannerIds } from '../phoneBannerStack';
import { PHONE_CONTROLS_MAP } from '../phoneControlsMap';
import type { SelectedHygStar } from '../hygStars';

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
const app = read('src/App.tsx');
const viewport = read('src/components/OrreryViewport.tsx');
const dockBar = read('src/components/DockMenuBar.tsx');

/** Screen extent of the Neptune ring as fractions of the width and of the free band height. */
function ringFill(
  w: number,
  h: number,
  inset: number,
  pos: Vec3Tuple,
  offsetY: number
): { widthFraction: number; heightFraction: number } {
  const [cx, cy, cz] = pos;
  const d = Math.hypot(cx, cy, cz);
  const f = [-cx / d, -cy / d, -cz / d];
  const rl = Math.hypot(f[2], f[0]);
  const r = [-f[2] / rl, 0, f[0] / rl];
  const u = [
    r[1] * f[2] - r[2] * f[1],
    r[2] * f[0] - r[0] * f[2],
    r[0] * f[1] - r[1] * f[0],
  ];
  const tanV = Math.tan((46 * Math.PI) / 360);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < 360; i++) {
    const t = (i * Math.PI) / 180;
    const p = [65 * Math.cos(t) - cx, -cy, 65 * Math.sin(t) - cz];
    const dot = (a: number[]) => p[0] * a[0] + p[1] * a[1] + p[2] * a[2];
    const x = ((dot(r) / (dot(f) * tanV * (w / h)) + 1) / 2) * w;
    const y = ((1 - dot(u) / (dot(f) * tanV)) / 2) * h - offsetY;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  return { widthFraction: (maxX - minX) / w, heightFraction: (maxY - minY) / (h - 2 * inset) };
}

describe('prompt 27: five upright iPhone layout fixes', () => {
  it('(1) upright Menu has Share (native share sheet path) and QR code (QR window)', () => {
    const onShare = vi.fn();
    const onShowQr = vi.fn();
    // Prompt 52 order: Screenshot, QR code, Voice, Share.
    const el = PhoneShareMenuItems({ onScreenshot: () => {}, voice: null, onShare, onShowQr }) as React.ReactElement<{
      children: React.ReactElement<{ onClick: () => void }>[];
    }>;
    el.props.children[1].props.onClick();
    el.props.children[3].props.onClick();
    expect(onShare).toHaveBeenCalledTimes(1);
    expect(onShowQr).toHaveBeenCalledTimes(1);
    const html = renderToStaticMarkup(el);
    expect(html).toContain('>Share<');
    expect(html).toContain('>QR code<');

    const menu = app.slice(app.indexOf("data-testid={isPhone ? 'phone-merged-menu'"));
    const block = menu.slice(0, menu.indexOf('phone-menu-systems-section'));
    expect(block).toContain('{showPhoneShareRows && (');
    expect(app).toContain('const showPhoneShareRows = isPhone && !isPhoneLandscape;');
    expect(block).toContain('<PhoneShareMenuItems');
    expect(block).toContain('handleShareButton()');
    expect(block).toContain('setShareQrOpen(true)');
    // The old lower "Share QR" row would be a duplicate upright.
    expect(app).toContain("isPhone && movedRow1Set.has('shareQr') && isPhoneLandscape &&");
  });

  it('(2) upright phone sheets and the star card have the 26f21 fold arrow beside the X', () => {
    const render = (canFold: boolean, folded: boolean) =>
      renderToStaticMarkup(
        React.createElement(
          SheetFoldContext.Provider,
          { value: { canFold, folded, toggle: () => {} } },
          React.createElement(DockSheetFoldButton)
        )
      );
    expect(render(true, false)).toContain('aria-label="Fold card"');
    expect(render(true, false)).toContain('lucide-chevron-down');
    expect(render(true, true)).toContain('aria-label="Open card"');
    expect(render(false, false)).toBe('');

    const headers = (src: string) => src.match(/aria-label="Close (Go to|Time|View|Layers|More|Look)[^"]*"/g) ?? [];
    for (const src of [dockBar, read('src/components/LookMenuPanel.tsx')]) {
      expect(src.match(/<DockSheetFoldButton \/>/g)?.length).toBe(headers(src).length);
      expect(src.match(/data-sheet-header/g)?.length).toBe(headers(src).length);
    }
    expect(headers(dockBar).length).toBe(5);
    expect(read('src/components/DockMenuPanel.tsx')).toContain('data-sheet-folded');
    expect(read('src/index.css')).toContain("[data-sheet-folded='true'] > :not([data-sheet-header])");
    expect(read('src/components/OrbitalEventTicker.tsx')).toContain('<SheetFoldButton');

    const star = { displayName: 'Vega', ci: 0, mag: 0.03, hip: 0, hd: 0, distanceLabel: '7.7 pc' } as unknown as SelectedHygStar;
    const card = (foldable: boolean) =>
      renderToStaticMarkup(React.createElement(StarDetailsCard, { star, foldable, onClose: () => {} }));
    expect(card(true)).toContain('aria-label="Fold card"');
    expect(card(false)).not.toContain('aria-label="Fold card"');
    // Prompt 30 extended the star card's arrow to sideways phones.
    expect(app).toContain('foldable={isPhone}');
  });

  it('(3a) Neptune ring fills about 90% of the upright width and of the sideways band height', () => {
    expect(PHONE_OPENING_MARGIN_FRACTION).toBe(0.05);
    const offset = computeOpeningViewOffsetY(932, 44, 44);
    const up = computeOpeningCameraPos(430, 932, 44, 44, 46, 65, [0, 38, 72], PHONE_OPENING_MARGIN_FRACTION, offset, PHONE_OPENING_MARGIN_FRACTION);
    expect(ringFill(430, 932, 44, up, offset).widthFraction).toBeCloseTo(0.9, 2);

    const side = computeOrbitRingCenteredFraming({
      width: 932, height: 430, topInsetPx: 44, bottomInsetPx: 44, fovDeg: 46,
      outerOrbitRadius: 65, viewDirection: [0, 38, 72],
      marginFraction: PHONE_OPENING_MARGIN_FRACTION,
      bottomMarginFraction: PHONE_OPENING_MARGIN_FRACTION,
    });
    expect(ringFill(932, 430, 44, side.pos, side.viewOffsetY).heightFraction).toBeCloseTo(0.9, 2);

    expect(viewport).toContain('isPhone ? PHONE_OPENING_MARGIN_FRACTION : undefined');
  });

  it('(3b) planet labels stay on at the phone opening distance, past the heliosphere cutoff', () => {
    const base = { galaxyView: false, cameraDistanceFromSun: 400, heliosphereRadiusScene: 80 };
    expect(isSolarSystemLabelContextActive(base)).toBe(false);
    expect(isSolarSystemLabelContextActive({ ...base, minCutoffDistanceScene: 460 })).toBe(true);
    expect(viewport).toContain('minCutoffDistanceScene:');
  });

  it('(3c) all eight planet labels and the Sun are placed in a crowded phone opening view', () => {
    const at: [string, number, number][] = [
      ['mercury', 222, 462], ['venus', 196, 455], ['earth', 232, 478], ['mars', 188, 484],
      ['jupiter', 120, 498], ['saturn', 354, 488], ['uranus', 300, 548], ['neptune', 408, 474],
    ];
    const candidates = [
      { id: 'sun', x: 214, y: 466, width: 90, height: 24, priority: 800, distance: 1 },
      ...at.map(([id, x, y]) => ({
        id, ...clampLabelAnchorToViewport({ x, y, width: 74, height: 24, viewportWidth: 430, viewportHeight: 932 }), width: 74, height: 24, distance: 1,
        priority: getPlanetLabelPriority(id, false),
        fallbackOffsetY: PHONE_PLANET_LABEL_FALLBACK_OFFSETS,
      })),
    ];
    const placed = declutterScreenLabels(candidates, { viewportWidth: 430, viewportHeight: 932 });
    expect(candidates.filter((c) => !placed.get(c.id)?.visible).map((c) => c.id)).toEqual([]);
    expect(viewport).toContain('PHONE_PLANET_LABEL_FALLBACK_OFFSETS');
    expect(viewport).toContain('clampLabelAnchorToViewport(');
  });

  it('(4) the upright opening screen hides the Phasing and Albedo maps chips', () => {
    const ids = ['phasing', 'albedoMaps', 'eccentricity'] as const;
    const opening = { isUprightPhone: true, hasSelection: false, phasingRevealed: false };
    // Prompt 36: no layer chip at all on a phone opening screen.
    expect(filterOpeningScreenBannerIds(ids, opening)).toEqual([]);
    expect(filterOpeningScreenBannerIds(ids, { ...opening, hasSelection: true })).toEqual(ids);
    expect(filterOpeningScreenBannerIds(ids, { ...opening, isUprightPhone: false })).toEqual(ids); // no isPhone: desktop
    expect(filterOpeningScreenBannerIds(ids, { ...opening, phasingRevealed: true })).toEqual(['phasing']);
    expect(viewport).toContain('filterOpeningScreenBannerIds(');
    // Still reachable: Albedo maps in More > Look, Phasing in More > Layers.
    expect(read('src/data/lookMenu.ts')).toContain("id: 'surface-material-source'");
    expect(dockBar).toContain('data-testid="layers-orbital-phasing"');
    expect(viewport).toContain("'orrery:show-phasing'");
    // Opened with nothing shifted, it says what to do, and folding it puts the chip away again.
    expect(viewport).toContain("Drag a planet's orbit line to shift it");
    expect(viewport).toContain("if (expandedPhoneBannerId !== 'phasing') setPhasingRevealed(false);");
  });

  it('(5) the upright chip row paints no dark fade block over the sky', () => {
    const start = viewport.indexOf('data-testid="phone-banner-pill-row"');
    const row = viewport.slice(start - 600, viewport.indexOf('At most one expanded banner', start));
    expect(row).toContain('phone-banner-pill-fade');
    expect(row).toContain('isUprightPhone ? null :');
    expect(read('src/index.css')).toMatch(/\.phone-banner-pill-fade\s*\{[^}]*mask-image/);
  });

  it('(6) Events stays in the phone bottom bar', () => {
    expect(PHONE_CONTROLS_MAP.find((c) => c.id === 'events')?.newSurface).toBe('bottom-row');
    expect(dockBar).toContain('data-testid="phone-events-button"');
  });
});
