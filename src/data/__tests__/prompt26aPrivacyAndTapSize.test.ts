import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { computeRow1Layout } from '../topBarResponsive';

function readProjectFile(relPath: string): string {
  return readFileSync(resolve(process.cwd(), relPath), 'utf8');
}

function extractCoarsePointerBlock(css: string): string {
  const start = css.indexOf('@media (pointer: coarse)');
  expect(start).toBeGreaterThanOrEqual(0);
  const openBrace = css.indexOf('{', start);
  expect(openBrace).toBeGreaterThan(start);
  let depth = 0;
  for (let i = openBrace; i < css.length; i++) {
    if (css[i] === '{') depth += 1;
    else if (css[i] === '}') {
      depth -= 1;
      if (depth === 0) return css.slice(start, i + 1);
    }
  }
  throw new Error('Unterminated @media (pointer: coarse) block');
}

describe('Prompt 26a — Privacy link in Tools menu & 44 × 44 pt touch targets', () => {
  it('(a) Tools menu in App.tsx has its own Privacy menuitem linking to /privacy.html in a new tab', () => {
    const appSrc = readProjectFile('src/App.tsx');
    const sectionIdx = appSrc.indexOf('Export & Reference');
    expect(sectionIdx).toBeGreaterThan(0);

    const toolsEndIdx = appSrc.indexOf('</header>', sectionIdx);
    const toolsTail = appSrc.slice(sectionIdx, toolsEndIdx > sectionIdx ? toolsEndIdx : sectionIdx + 24000);
    const privacyMatch = toolsTail.match(
      /<a\b[^>]*href="\/privacy\.html"[^>]*>[\s\S]*?<span>Privacy<\/span>[\s\S]*?<\/a>/
    );
    expect(privacyMatch).not.toBeNull();
    const anchor = privacyMatch![0];
    expect(anchor).toContain('target="_blank"');
    expect(anchor).toContain('rel="noopener"');
    expect(anchor).toContain('role="menuitem"');
    expect(anchor).toContain('hud-touch-target');
    expect(anchor).toContain('setToolsMenuOpen(false)');

    // Existing link in SolarSystemNotesModal remains intact
    const notesSrc = readProjectFile('src/components/SolarSystemNotesModal.tsx');
    expect(notesSrc).toContain('href="/privacy.html"');
  });

  it('(b) index.css enforces 44 × 44 px minimum tap targets, icon centering, and 8 px spacing on coarse pointers', () => {
    const cssSrc = readProjectFile('src/index.css');
    const coarseBlock = extractCoarsePointerBlock(cssSrc);

    const minSizeBlockMatch = coarseBlock.match(/\{[^{}]*min-height:\s*44px;[^{}]*min-width:\s*44px;[^{}]*\}/);
    expect(minSizeBlockMatch).not.toBeNull();
    expect(coarseBlock).not.toContain('min-height: 40px');

    const sizeRuleStart = coarseBlock.indexOf(minSizeBlockMatch![0]);
    const sizeSelectors = coarseBlock.slice(0, sizeRuleStart);

    const requiredSelectors = [
      '.hud-touch-target',
      '#bottom-control-dock-panel button',
      "button[role='menuitem']",
      "a[role='menuitem']",
      "button[role='menuitemcheckbox']",
      "a[role='menuitemcheckbox']",
      "button[role='menuitemradio']",
      "a[role='menuitemradio']",
      'header button',
      "nav[aria-label='Star Systems'] button",
      "button[aria-label='Close camera spring physics panel']",
      "button[aria-label='Close lighting fine-tune panel']",
      "button[aria-label='Close Fast Travel menu']",
      "button[aria-label='Clear planet filter']",
      "button[aria-label='Close orbital path color picker']",
      "button[aria-label='Close orbit speed presets']",
      "button[aria-label='Clear search query']",
    ];

    for (const selector of requiredSelectors) {
      expect(sizeSelectors).toContain(selector);
    }

    // Center icons inside enlarged close/clear buttons
    expect(coarseBlock).toContain('display: inline-flex;');
    expect(coarseBlock).toContain('align-items: center;');
    expect(coarseBlock).toContain('justify-content: center;');

    // Minimum 8 px (0.5rem) spacing between neighboring bordered buttons
    expect(coarseBlock).toContain('gap: 0.5rem;');
  });

  it('(c) dock Show Controls / Hide Controls tab uses hud-touch-target and measured tab height', () => {
    const dockSrc = readProjectFile('src/components/BottomControlDock.tsx');

    const tabBtnMatch = dockSrc.match(
      /<button\b[^>]*aria-controls="bottom-control-dock-panel"[^>]*>/
    );
    expect(tabBtnMatch).not.toBeNull();
    expect(tabBtnMatch![0]).toContain('hud-touch-target');
    expect(tabBtnMatch![0]).toContain('justify-center');

    const applyIdx = dockSrc.indexOf('const applyDockSpringVisuals = useCallback');
    expect(applyIdx).toBeGreaterThan(0);
    const applySnippet = dockSrc.slice(applyIdx, applyIdx + 650);
    expect(applySnippet).toContain('if (!springEl || !panelEl || !clipEl) return;');
    expect(applySnippet).toContain('const tabHeight = tabEl ? tabEl.offsetHeight : 0;');
    expect(applySnippet).not.toContain(': 26');

    expect(dockSrc).toContain('if (tabEl) observer.observe(tabEl);');
  });

  it('(d) computeRow1Layout reserves 44 px icon-only widths and 8 px gaps on touch so phone headers never overflow', () => {
    const widths = [360, 390, 430];

    for (const width of widths) {
      // Check both raw screen width and typical inner row width (minus 24 px padding)
      for (const rowWidthPx of [width, width - 24]) {
        const result = computeRow1Layout({
          rowWidthPx,
          isWideDesktop: false,
          hasInstallButton: true,
          activeToolsCount: 1,
          zenMode: false,
          soundscapeAudible: false,
          isCoarsePointer: true,
        });

        expect(result.iconsOnly).toBe(true);
        const fixedReserve = 118 + 96 + 44 + 56; // brand + tools + 44px zen + breathing gap
        const utilitiesWidth = result.visibleUtilityIds.length * (44 + 8);
        expect(fixedReserve + utilitiesWidth).toBeLessThanOrEqual(rowWidthPx);
        expect(result.visibleUtilityIds.length + result.movedToToolsIds.length).toBe(5);
      }
    }

    // Specific expected capacity at typical inner row widths on touch
    expect(
      computeRow1Layout({
        rowWidthPx: 336,
        hasInstallButton: true,
        isCoarsePointer: true,
      }).visibleUtilityIds
    ).toEqual([]);
    expect(
      computeRow1Layout({
        rowWidthPx: 366,
        hasInstallButton: true,
        isCoarsePointer: true,
      }).visibleUtilityIds
    ).toEqual(['screenshot']);
    expect(
      computeRow1Layout({
        rowWidthPx: 406,
        hasInstallButton: true,
        isCoarsePointer: true,
      }).visibleUtilityIds
    ).toEqual(['screenshot']);

    // Fine-pointer default stays smaller (36 px icon-only width, 6 px gap)
    const fineResult = computeRow1Layout({
      rowWidthPx: 406,
      hasInstallButton: true,
      isCoarsePointer: false,
    });
    const coarseResult = computeRow1Layout({
      rowWidthPx: 406,
      hasInstallButton: true,
      isCoarsePointer: true,
    });
    expect(fineResult.visibleUtilityIds.length).toBeGreaterThan(
      coarseResult.visibleUtilityIds.length
    );

    // Verify App.tsx tracks matchMedia('(pointer: coarse)') and passes isCoarsePointer
    const appSrc = readProjectFile('src/App.tsx');
    expect(appSrc).toContain("window.matchMedia('(pointer: coarse)')");
    expect(appSrc).toMatch(/computeRow1Layout\(\{[\s\S]*?isCoarsePointer,/);
  });
});
