import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Compass, Plus, Rocket } from 'lucide-react';
import {
  computeTopBarOverflowIds,
  MoreSystemsDropdown,
} from '../../components/MoreSystemsDropdown';
import { STAR_SYSTEMS } from '../systems';
import { buildXrSpatialMenu } from '../../three/xrSpatialMenu';

const ROOT = process.cwd();

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

describe('Prompt 20f3c: Top bar declutter, Tools menu items, and non-clipping left nav', () => {
  it('moves String Theory and Star Cluster out of the top-right bar and places them next to each other in Tools', () => {
    const appSrc = readProjectFile('src/App.tsx');

    // Top-right bar Zone 3 section ends right before Tools popover menu
    const zone3Start = appSrc.indexOf('ref={topRightZoneRef}');
    const toolsMenuStart = appSrc.indexOf(
      "aria-label={isPhone ? 'Systems, tools, and utilities' : 'Observatory tools and utilities'}"
    );
    const toolsMenuEnd = appSrc.indexOf('</header>', toolsMenuStart);
    expect(zone3Start).toBeGreaterThan(-1);
    expect(toolsMenuStart).toBeGreaterThan(zone3Start);
    expect(toolsMenuEnd).toBeGreaterThan(toolsMenuStart);

    const topRightBarSrc = appSrc.slice(zone3Start, toolsMenuStart);
    expect(topRightBarSrc).not.toContain('Star Cluster');
    expect(topRightBarSrc).not.toContain('Cluster');
    expect(topRightBarSrc).not.toContain('String Theory');
    expect(topRightBarSrc).not.toContain('String 3D');

    const toolsMenuSrc = appSrc.slice(toolsMenuStart, toolsMenuEnd);
    const starClusterPos = toolsMenuSrc.indexOf('<span>Star Cluster</span>');
    const stringTheoryPos = toolsMenuSrc.indexOf('<span>String Theory</span>');
    expect(starClusterPos).toBeGreaterThan(-1);
    expect(stringTheoryPos).toBeGreaterThan(starClusterPos);

    // Adjacent in Tools menu with original Network & Layers icons and toggle actions
    const pairSlice = toolsMenuSrc.slice(Math.max(0, starClusterPos - 900), stringTheoryPos + 220);
    expect(pairSlice).toContain('<Network ');
    expect(pairSlice).toContain('handleToggleStarClusterView()');
    expect(pairSlice).toContain('<Layers ');
    expect(pairSlice).toContain('setStringTheoryViewOpen((o) => !o)');
  });

  it('keeps the Star Cluster backslash keyboard shortcut and XR spatial menu intact', () => {
    const appSrc = readProjectFile('src/App.tsx');
    expect(appSrc).toContain("e.key === '\\\\'");
    expect(appSrc).toContain('handleToggleStarClusterView();');
    expect(appSrc).toContain('VR, AR &amp; visionOS Setup Guide');

    const xrMenu = buildXrSpatialMenu();
    xrMenu.root.visible = true;
    xrMenu.toggleOpen();
    expect(xrMenu.getInteractiveMeshes().length).toBeGreaterThan(1);
    xrMenu.dispose();
  });

  it('fits every left-bar item cleanly at 1280, 1440, 1728, and 1920 px and moves overflowing items into More systems when narrow', () => {
    const typicalItemWidths = [
      { id: 'galaxy', width: 71 },
      { id: 'solar', width: 118 },
      { id: 'voyager', width: 114 },
      { id: 'voyage', width: 142 },
      { id: 'archive', width: 76 },
    ];
    const moreSystemsWidth = 113;

    // 1280px (2-row strip ~1090px), 1440px (1-row strip ~758px), 1728px (~940px), 1920px (~1130px)
    for (const available of [1090, 758, 940, 1130]) {
      expect(
        computeTopBarOverflowIds({
          stripAvailableWidth: available,
          itemWidths: typicalItemWidths,
          moreSystemsWidth,
          gapPx: 4,
        })
      ).toEqual([]);
    }

    // Narrow non-phone window (~460px strip): drops least-primary items ("A Celestial Voyage", "Archive")
    const narrowOverflow = computeTopBarOverflowIds({
      stripAvailableWidth: 460,
      itemWidths: typicalItemWidths,
      moreSystemsWidth,
      gapPx: 4,
    });
    expect(narrowOverflow).toEqual(['voyage', 'archive']);

    // Even narrower (~240px strip): only Galaxy + More systems stay visible; rest move to More systems
    const veryNarrowOverflow = computeTopBarOverflowIds({
      stripAvailableWidth: 240,
      itemWidths: typicalItemWidths,
      moreSystemsWidth,
      gapPx: 4,
    });
    expect(veryNarrowOverflow).toEqual(['solar', 'voyager', 'voyage', 'archive']);

    // Phone layout (< 640px) keeps horizontal strip in App.tsx and never removes items into dropdown
    const appSrc = readProjectFile('src/App.tsx');
    expect(appSrc).toContain('if (vw < 640)');
  });

  it('renders overflowed navigation items cleanly inside the More systems dropdown menu', () => {
    const html = renderToStaticMarkup(
      React.createElement(MoreSystemsDropdown, {
        systems: STAR_SYSTEMS.filter((s) => s.id !== 'solar'),
        activeSystemId: 'solar',
        isActiveInMenu: false,
        activeSystem: null,
        searchQuery: '',
        discoveryMode: false,
        discoveryMatchCounts: new Map(),
        initialOpen: true,
        overflowActions: [
          {
            id: 'voyager',
            label: 'Voyager 1 & 2',
            active: true,
            icon: React.createElement(Rocket, { className: 'w-3.5 h-3.5' }),
            onSelect: () => {},
          },
          {
            id: 'voyage',
            label: 'A Celestial Voyage',
            active: false,
            icon: React.createElement(Compass, { className: 'w-3.5 h-3.5' }),
            onSelect: () => {},
          },
          {
            id: 'archive',
            label: 'Archive',
            active: false,
            icon: React.createElement(Plus, { className: 'w-3.5 h-3.5' }),
            onSelect: () => {},
          },
        ],
        onSelectSystem: () => {},
      })
    );

    expect(html).toContain('Views &amp; Navigation');
    expect(html).toContain('Voyager 1 &amp; 2');
    expect(html).toContain('A Celestial Voyage');
    expect(html).toContain('Archive');
    expect(html).toContain('Exoplanet &amp; Archive Systems');
  });
});
