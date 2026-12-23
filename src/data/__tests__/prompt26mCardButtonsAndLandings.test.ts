import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { shouldCloseOverviewChipOnPointerDown } from '../../utils/overviewChipDismiss';

const ROOT = process.cwd();
const APP_TSX = path.join(ROOT, 'src', 'App.tsx');
const TELEMETRY_CARD_TSX = path.join(ROOT, 'src', 'components', 'TelemetryCard.tsx');
const ORRERY_VIEWPORT_TSX = path.join(ROOT, 'src', 'components', 'OrreryViewport.tsx');

function makeContainer(containedNodes: Set<Node>) {
  return {
    contains: (node: Node | null) => (node ? containedNodes.has(node) : false),
  };
}

describe('prompt26m card buttons and surface landings', () => {
  it('(a) shouldCloseOverviewChipOnPointerDown returns false inside the card or chip button, and true only outside both', () => {
    const insideCardBtn = {} as Node;
    const insideChipBtn = {} as Node;
    const outsideCanvas = {} as Node;

    const cardEl = makeContainer(new Set([insideCardBtn]));
    const chipButtonEl = makeContainer(new Set([insideChipBtn]));

    expect(
      shouldCloseOverviewChipOnPointerDown({
        target: insideCardBtn,
        cardEl,
        chipButtonEl,
      })
    ).toBe(false);

    expect(
      shouldCloseOverviewChipOnPointerDown({
        target: insideChipBtn,
        cardEl,
        chipButtonEl,
      })
    ).toBe(false);

    expect(
      shouldCloseOverviewChipOnPointerDown({
        target: outsideCanvas,
        cardEl,
        chipButtonEl,
      })
    ).toBe(true);

    expect(
      shouldCloseOverviewChipOnPointerDown({
        target: null,
        cardEl,
        chipButtonEl,
      })
    ).toBe(false);

    expect(
      shouldCloseOverviewChipOnPointerDown({
        target: outsideCanvas,
        cardEl: null,
        chipButtonEl: null,
      })
    ).toBe(true);
  });

  it('(b) App.tsx always attaches overviewPopoverRef to the telemetry card wrapper div', () => {
    const appSrc = fs.readFileSync(APP_TSX, 'utf8');
    expect(appSrc).not.toMatch(/ref=\{isOverviewPopover\s*\?\s*overviewPopoverRef\s*:\s*undefined\}/);
    expect(appSrc).toMatch(
      /ref=\{overviewPopoverRef\}\s+id=\{isOverviewPopover\s*\?\s*'system-overview-popover'\s*:\s*undefined\}\s+data-testid=\{isOverviewPopover\s*\?\s*'system-overview-popover'\s*:\s*undefined\}/
    );
  });

  it('(c) App.tsx document mousedown/touchstart closer delegates to shouldCloseOverviewChipOnPointerDown', () => {
    const appSrc = fs.readFileSync(APP_TSX, 'utf8');
    expect(appSrc).toMatch(
      /import\s*\{[^}]*shouldCloseOverviewChipOnPointerDown[^}]*\}\s*from\s*'\.\/utils\/overviewChipDismiss'/
    );
    expect(appSrc).toMatch(
      /shouldCloseOverviewChipOnPointerDown\(\{\s*target:\s*e\.target as Node \| null,\s*cardEl:\s*overviewPopoverRef\.current,\s*chipButtonEl:\s*overviewChipBtnRef\.current,\s*\}\)/
    );
    expect(appSrc).toContain("document.addEventListener('mousedown', onPointerDown)");
    expect(appSrc).toContain("document.addEventListener('touchstart', onPointerDown");
  });

  it('(d) TelemetryCard.tsx calls onStartSurfaceWalk with moon, mars, venus, and titan', () => {
    const cardSrc = fs.readFileSync(TELEMETRY_CARD_TSX, 'utf8');
    expect(cardSrc).toContain("onStartSurfaceWalk?.('moon')");
    expect(cardSrc).toContain("onStartSurfaceWalk?.('mars')");
    expect(cardSrc).toContain("onStartSurfaceWalk?.('venus')");
    expect(cardSrc).toContain("onStartSurfaceWalk?.('titan')");
  });

  it('(e) reports a quiet error message if a landing scene fails to load (never on success)', () => {
    const orrerySrc = fs.readFileSync(ORRERY_VIEWPORT_TSX, 'utf8');
    const appSrc = fs.readFileSync(APP_TSX, 'utf8');
    expect(orrerySrc).toMatch(
      /\.catch\(\(\)\s*=>\s*\{[\s\S]{0,200}propsRef\.current\.onSurfaceWalkLoadError\?\.\(\);[\s\S]{0,120}propsRef\.current\.onExitSurfaceWalk\?\.\(\);/
    );
    expect(appSrc).toContain("Couldn't open the landing. Please try again.");
    expect(appSrc).toContain('onSurfaceWalkLoadError={handleSurfaceWalkLoadError}');
  });
});
