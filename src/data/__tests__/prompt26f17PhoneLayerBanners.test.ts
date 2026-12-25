import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  computePhoneBannerMaxHeightPx,
  PHONE_BANNER_DESCRIPTORS,
  PHONE_BANNER_MAX_HEIGHT_FRACTION,
  PHONE_BANNER_PILL_MIN_HEIGHT_PX,
  PhoneBannerId,
  resolvePhoneBannerStack,
  togglePhoneBannerExpanded,
} from '../phoneBannerStack';
import { getHudLayout } from '../hudLayout';
import {
  clampLabelAnchorToViewport,
  declutterScreenLabels,
  LABEL_VIEWPORT_MARGIN_PX,
} from '../../utils/labelDeclutter';

const ROOT = path.resolve(__dirname, '../../..');
const readSrc = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const ALL_STACK_BANNER_IDS: readonly PhoneBannerId[] = [
  'phasing',
  'eccentricity',
  'lagrangePath',
  'haloOrbits',
  'albedoMaps',
  'sunEarthLagrange',
  'tidalForces',
  'collisionProximity',
  'resonanceMap',
  'lightTravelDelay',
  'velocityVectors',
  'vrEnvironment',
  'constellations',
  'celestialSphere',
  'hillStability',
  'resonances',
  'gravityAssist',
  'galaxyPosition',
];

describe('prompt 26f17: phone study-layer banner pills and viewport label clamping', () => {
  it('(a) shows at most one expanded banner on phones with all active banners as 44 px pills in one scrollable row', () => {
    expect(getHudLayout(375, 812).mode).toBe('phone-sheet');
    expect(getHudLayout(390, 844).mode).toBe('phone-sheet');
    expect(getHudLayout(812, 375).mode).toBe('phone-sheet');
    expect(PHONE_BANNER_PILL_MIN_HEIGHT_PX).toBe(44);

    // Every banner in OrreryViewport's top-center stack has a descriptor & concise pill label
    for (const id of ALL_STACK_BANNER_IDS) {
      expect(PHONE_BANNER_DESCRIPTORS[id]).toBeDefined();
      expect(PHONE_BANNER_DESCRIPTORS[id].pillLabel.length).toBeGreaterThan(0);
    }
    expect(PHONE_BANNER_DESCRIPTORS.phasing.pillLabel).toBe('Phasing');
    expect(PHONE_BANNER_DESCRIPTORS.albedoMaps.pillLabel).toBe('Albedo maps');
    expect(PHONE_BANNER_DESCRIPTORS.sunEarthLagrange.pillLabel).toBe('L1–L5');

    const viewportSrc = readSrc('src/components/OrreryViewport.tsx');
    expect(viewportSrc).toContain('data-testid="phone-banner-pill-row"');
    expect(viewportSrc).toContain('min-h-[44px] h-[44px]');
    expect(viewportSrc).toContain('overflow-x-auto orrery-nav-scroll-hidden');
    expect(viewportSrc).toContain("background: 'linear-gradient(to left, rgba(5, 7, 13, 0.92), transparent)'");
    expect(viewportSrc).toContain('glass-chip');
    expect(viewportSrc).toContain('glass-panel');

    for (const id of ALL_STACK_BANNER_IDS) {
      expect(viewportSrc).toContain(`shouldRenderBanner('${id}')`);
    }
  });

  it('(b) starts all phone banners collapsed as pills, switches cleanly on tap, and collapses via header or chevron', () => {
    const active: PhoneBannerId[] = ['phasing', 'albedoMaps', 'sunEarthLagrange'];

    // First appearance: expandedId is null -> all three show as pills, none expanded
    const initial = resolvePhoneBannerStack({ activeIds: active, expandedId: null });
    expect(initial.expandedId).toBeNull();
    expect(initial.pillIds).toEqual(['phasing', 'albedoMaps', 'sunEarthLagrange']);

    // Tap L1–L5 -> L1–L5 expands
    const afterTapL = togglePhoneBannerExpanded(initial.expandedId, 'sunEarthLagrange');
    expect(afterTapL).toBe('sunEarthLagrange');
    expect(resolvePhoneBannerStack({ activeIds: active, expandedId: afterTapL }).expandedId).toBe(
      'sunEarthLagrange'
    );

    // Tap Phasing -> L1–L5 folds back to pill and Phasing expands
    const afterTapPhasing = togglePhoneBannerExpanded(afterTapL, 'phasing');
    expect(afterTapPhasing).toBe('phasing');
    expect(resolvePhoneBannerStack({ activeIds: active, expandedId: afterTapPhasing }).expandedId).toBe(
      'phasing'
    );

    // Tap Phasing again -> collapses back to pill
    expect(togglePhoneBannerExpanded(afterTapPhasing, 'phasing')).toBeNull();

    // Turning off an expanded layer removes its pill and clears expandedId
    const withoutPhasing = resolvePhoneBannerStack({
      activeIds: ['albedoMaps', 'sunEarthLagrange'],
      expandedId: 'phasing',
    });
    expect(withoutPhasing.expandedId).toBeNull();
    expect(withoutPhasing.pillIds).toEqual(['albedoMaps', 'sunEarthLagrange']);

    const viewportSrc = readSrc('src/components/OrreryViewport.tsx');
    expect(viewportSrc).toContain('useState<PhoneBannerId | null>(null)');
    expect(viewportSrc).toContain('data-testid="phone-banner-collapse-header"');
    expect(viewportSrc).toContain('onClick={() => setExpandedPhoneBannerId(null)}');
  });

  it('(c) caps expanded phone banner at 40% of viewport height and scrolls inside', () => {
    expect(PHONE_BANNER_MAX_HEIGHT_FRACTION).toBe(0.4);
    expect(computePhoneBannerMaxHeightPx(844)).toBe(337);
    expect(computePhoneBannerMaxHeightPx(812)).toBe(324);
    expect(computePhoneBannerMaxHeightPx(375)).toBe(150);
    expect(computePhoneBannerMaxHeightPx(844)).toBeLessThanOrEqual(844 * 0.4);

    const viewportSrc = readSrc('src/components/OrreryViewport.tsx');
    expect(viewportSrc).toContain('style={{ maxHeight: `${phoneBannerMaxHeightPx}px` }}');
    expect(viewportSrc).toContain('overflow-y-auto overflow-x-hidden orrery-scroll');
  });

  it('(d) preserves every control and aria-label inside the three focal banners', () => {
    const viewportSrc = readSrc('src/components/OrreryViewport.tsx');
    // Orbital Phasing
    expect(viewportSrc).toContain('aria-label="Interactive orbital phasing readout"');
    expect(viewportSrc).toContain('Reset Phases');
    // Real Planetary Albedo Maps
    expect(viewportSrc).toContain('aria-label="Dynamic planetary surface material system status and controls"');
    expect(viewportSrc).toContain('Procedural ${activeDesc.bodyName}');
    expect(viewportSrc).toContain('Switch All Procedural');
    expect(viewportSrc).toContain('aria-label="Collapse Real Planetary Albedo Maps banner"');
    // Sun–Earth L1–L5
    expect(viewportSrc).toContain('aria-label="Sun–Earth L1–L5 Lagrange equilibrium overlay legend"');
    expect(viewportSrc).toContain('Focus Earth');
    // On phone, clicking Hide inside Albedo Maps collapses the phone banner back to its pill
    expect(viewportSrc).toContain("if (isPhoneBannerMode) {\n      setExpandedPhoneBannerId((prev) => togglePhoneBannerExpanded(prev, 'albedoMaps'));");
  });

  it('(e) keeps the pill row visible while a phone card is open, with no banner auto-expanded', () => {
    const stack = resolvePhoneBannerStack({
      activeIds: ['phasing', 'albedoMaps', 'sunEarthLagrange'],
      expandedId: 'sunEarthLagrange',
      phoneCardOpen: true,
    });
    expect(stack.expandedId).toBeNull();
    expect(stack.pillIds).toEqual(['phasing', 'albedoMaps', 'sunEarthLagrange']);

    const viewportSrc = readSrc('src/components/OrreryViewport.tsx');
    expect(viewportSrc).toContain('(!phoneCardOpen || isPhoneBannerMode) &&');
    expect(viewportSrc).toMatch(/if \(phoneCardOpen\) \{\s*setExpandedPhoneBannerId\(null\);\s*\}/);
  });

  it('(f) clamps planet and spacecraft labels inside the viewport with an 8 px margin', () => {
    expect(LABEL_VIEWPORT_MARGIN_PX).toBe(8);

    // Saturn near the left edge (center x=10, width=60 -> raw left=-20) clamps to left=8 (center x=38)
    const clampedLeft = clampLabelAnchorToViewport({
      x: 10,
      y: 260,
      width: 60,
      height: 22,
      anchorX: 0.5,
      anchorY: 1.0,
      viewportWidth: 375,
      viewportHeight: 812,
    });
    expect(clampedLeft.x).toBe(38);
    expect(clampedLeft.x - 30).toBe(8);

    // Craft near the right edge clamps to right = 375 - 8 = 367
    const clampedRight = clampLabelAnchorToViewport({
      x: 372,
      y: 260,
      width: 58,
      height: 22,
      anchorX: 0.5,
      anchorY: 1.0,
      viewportWidth: 375,
      viewportHeight: 812,
    });
    expect(clampedRight.x + 29).toBe(367);

    // End-to-end via declutterScreenLabels
    const placements = declutterScreenLabels(
      [
        { id: 'body:saturn', x: 6, y: 300, width: 62, height: 22, priority: 785, distance: 30, bypassCap: true },
        { id: 'nasa:hubble', x: 374, y: 360, width: 60, height: 22, priority: 520, distance: 25, pinned: true },
      ],
      {
        viewportWidth: 375,
        viewportHeight: 812,
        hudTopPx: 44,
        hudBottomPx: 44,
        hideInBarZone: true,
      }
    );

    const saturn = placements.get('body:saturn')!;
    expect(saturn.visible).toBe(true);
    expect(saturn.box!.left).toBe(8);
    expect(saturn.box!.right).toBeLessThanOrEqual(367);

    const hubble = placements.get('nasa:hubble')!;
    expect(hubble.visible).toBe(true);
    expect(hubble.box!.right).toBe(367);
    expect(hubble.box!.left).toBeGreaterThanOrEqual(8);
  });

  it('(g) leaves iPad and desktop banner stacks unchanged and keeps main entry chunk under 1.4 MB', () => {
    expect(getHudLayout(820, 1180).mode).toBe('tablet-single');
    expect(getHudLayout(1180, 820).mode).toBe('desktop');
    expect(getHudLayout(1440, 900).mode).toBe('desktop');

    const viewportSrc = readSrc('src/components/OrreryViewport.tsx');
    expect(viewportSrc).toContain("const isPhoneBannerMode = getHudLayout(viewportSize.w, viewportSize.h).mode === 'phone-sheet';");
    expect(viewportSrc).toContain("top: 'var(--hud-top, 128px)'");
    expect(viewportSrc).toContain('!isPhoneBannerMode || phoneBannerStack.expandedId === id');

    const assetsDir = path.join(ROOT, 'dist', 'assets');
    if (fs.existsSync(assetsDir)) {
      const entry = fs.readdirSync(assetsDir).find((f) => /^index-.*\.js$/.test(f));
      if (entry) {
        expect(fs.statSync(path.join(assetsDir, entry)).size).toBeLessThan(1_400_000);
      }
    }
  });
});
