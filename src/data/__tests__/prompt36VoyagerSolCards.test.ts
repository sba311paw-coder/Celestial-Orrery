import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { shouldCloseOverviewChipOnPointerDown } from '../../utils/overviewChipDismiss';
import { computeHeliosphereTagSpots, declutterScreenLabels } from '../../utils/labelDeclutter';
import { filterOpeningScreenBannerIds, type PhoneBannerId } from '../phoneBannerStack';
import { isSolChipLeavingVoyager } from '../voyagerView';

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
const app = read('src/App.tsx');
const viewport = read('src/components/OrreryViewport.tsx');

describe('prompt 36 (1): every way to Sol leaves the Voyager view', () => {
  const chip = { panelId: 'telemetry', phoneSheet: true, voyagerShown: true, hasBodySelection: false };

  it('the Sol System chip on the Voyager card counts as choosing Sol System, on phones only', () => {
    expect(isSolChipLeavingVoyager(chip)).toBe(true);
    expect(isSolChipLeavingVoyager({ ...chip, voyagerShown: false })).toBe(false);
    expect(isSolChipLeavingVoyager({ ...chip, hasBodySelection: true })).toBe(false);
    expect(isSolChipLeavingVoyager({ ...chip, panelId: 'voyager' })).toBe(false);
    expect(isSolChipLeavingVoyager({ ...chip, phoneSheet: false })).toBe(false);
  });

  it('the chip uses the same select as Menu, and shows the Sol System card', () => {
    const handler = app.slice(app.indexOf('const handleSelectHudChip'), app.indexOf('<main className='));
    expect(handler).toContain('isSolChipLeavingVoyager(');
    expect(handler).toContain("handleSelectSystem('solar')");
    expect(handler).toContain('setOverviewChipExpanded(true)');
  });

  it('search (Sun) and Go to > Overview leave it too', () => {
    expect(app).toContain("if (item.kind === 'star' && item.systemId === 'solar') {");
    expect(app).toContain('onResetOverview={handleGoToOverview}');
    const go = app.slice(app.indexOf('const handleGoToOverview'));
    expect(go.slice(0, 400)).toContain('showVoyagerTrajectories: false');
  });
});

describe('prompt 36 (2): a tap on the phone sheet does not dismiss the card in it', () => {
  const inside = (selector: string) =>
    ({ closest: (s: string) => (s.includes(selector) ? {} : null) }) as unknown as Node;

  it('fold buttons count as inside; the 3D view still counts as outside', () => {
    const base = { cardEl: null, chipButtonEl: null };
    expect(shouldCloseOverviewChipOnPointerDown({ ...base, target: inside('hud-bottom-sheet-region') })).toBe(false);
    expect(shouldCloseOverviewChipOnPointerDown({ ...base, target: inside('nowhere') })).toBe(true);
  });
});

describe('prompt 36 (3): no layer chip on the phone opening screen', () => {
  const ids: PhoneBannerId[] = [
    'phasing', 'eccentricity', 'lagrangePath', 'haloOrbits', 'albedoMaps', 'sunEarthLagrange',
    'tidalForces', 'lightTravelDelay', 'constellations', 'resonances', 'gravityAssist',
  ];
  const upright = { isPhone: true, isUprightPhone: true, hasSelection: false, phasingRevealed: false };

  it('hides every one, upright and sideways', () => {
    expect(filterOpeningScreenBannerIds(ids, upright)).toEqual([]);
    expect(filterOpeningScreenBannerIds(ids, { ...upright, isUprightPhone: false })).toEqual([]);
  });

  it('keeps them with a selection, on desktop, and Phasing when asked for in More > Layers', () => {
    expect(filterOpeningScreenBannerIds(ids, { ...upright, hasSelection: true })).toEqual(ids);
    expect(filterOpeningScreenBannerIds(ids, { ...upright, isPhone: false, isUprightPhone: false })).toEqual(ids);
    expect(filterOpeningScreenBannerIds(ids, { ...upright, phasingRevealed: true })).toEqual(['phasing']);
    expect(filterOpeningScreenBannerIds(['galaxyPosition'], upright)).toEqual(['galaxyPosition']);
  });
});

describe('prompt 36 (4): a folded menu sheet sits above the bottom row', () => {
  it('folded upright, it starts at the bar height instead of the screen edge', () => {
    expect(read('src/components/DockMenuPanel.tsx')).toContain(
      'bottom: FOLDED_SHEET_BOTTOM,\n                  paddingBottom: 0,'
    );
  });
});

describe('prompt 36 (5): sideways, an open card keeps the normal bottom row', () => {
  it('nothing swaps the row for a lone ^ button', () => {
    expect(app).not.toContain('prevDockCollapsedBeforeSidewaysRef');
    expect(read('src/components/BottomControlDock.tsx')).not.toContain('sidewaysCardActive');
    expect(app).toContain('bottomRowVisible={isPhone && !controlsFolded}');
  });
});

describe('prompt 36 (6): Term. Shock and Heliopause join the label overlap check', () => {
  const label = (id: string, y: number, priority: number) => ({
    id, x: 200, y, width: 120, height: 22, anchorX: 0.5, anchorY: 0.5, priority, distance: 1, bypassCap: true,
  });
  const view = { viewportWidth: 932, viewportHeight: 430 };

  it('a tag never covers a planet name, and hides completely under an open card', () => {
    const placed = declutterScreenLabels([label('body:neptune', 100, 900), label('helio:termination-shock', 100, 300)], view);
    expect(placed.get('helio:termination-shock')!.visible).toBe(false);
    const under = declutterScreenLabels([label('helio:heliopause', 100, 300)], {
      ...view, keepOutRects: [{ left: 250, top: 0, right: 932, bottom: 430 }],
    });
    expect(under.get('helio:heliopause')!.visible).toBe(false);
  });

  it('a crowded tag near the screen edge still finds a clear spot on screen', () => {
    const tag = { id: 'helio:heliopause', x: 354, y: 465, width: 148, height: 22 };
    const planet = { ...label('body:venus', 470, 900), x: 300, width: 90 };
    const placed = declutterScreenLabels(
      [planet, { ...label(tag.id, tag.y, 300), x: tag.x, width: tag.width,
        fallbackPositions: computeHeliosphereTagSpots({ ...tag, viewportWidth: 430 }) }],
      { viewportWidth: 430, viewportHeight: 932 }
    ).get(tag.id)!;
    expect(placed.visible).toBe(true);
    expect(placed.box!.right).toBeLessThanOrEqual(430);
  });

  it('the viewport feeds both tags to the check on phones', () => {
    expect(viewport).toContain('`helio:${key}`');
    expect(viewport).toContain("['heliopause', heliopauseAt]");
    expect(viewport).toContain("['termination-shock', terminationShockAt]");
  });
});
