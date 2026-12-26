import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TransitEventLogModal } from '../../components/TransitEventLogModal';
import { isCompactModalViewport, ModalFrame } from '../../components/ui/ModalFrame';
import { STAR_SYSTEMS } from '../systems';

const ROOT = process.cwd();

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function withMockWindow<T>(width: number, height: number, fn: () => T): T {
  const prevWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = {
    innerWidth: width,
    innerHeight: height,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    requestAnimationFrame: (cb: () => void) => 1,
    cancelAnimationFrame: vi.fn(),
  };
  try {
    return fn();
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  }
}

describe('Prompt 22e: Compact phone modal headers, folded descriptions, sideways filters, and card lists', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('classifies < 640 px wide and < 500 px tall as compact modal mode while keeping >= 640x500 desktop', () => {
    expect(isCompactModalViewport(393, 852)).toBe(true);
    expect(isCompactModalViewport(360, 740)).toBe(true);
    expect(isCompactModalViewport(852, 393)).toBe(true);
    expect(isCompactModalViewport(820, 1180)).toBe(false);
    expect(isCompactModalViewport(1440, 900)).toBe(false);
  });

  it('puts title and close button on one non-wrapping row and starts description folded in phone mode', () => {
    const phoneHtml = renderToStaticMarkup(
      React.createElement(ModalFrame, {
        sheetId: 'glossary',
        isOpen: true,
        onClose: () => {},
        compactViewport: true,
        title: React.createElement('h2', { className: 'truncate' }, 'Transit & Eclipse Event Log'),
        description: React.createElement(
          'p',
          null,
          'Keplerian predicted transit ephemerides paired with live-captured detections.'
        ),
        headerActions: React.createElement('button', { type: 'button' }, 'Action Chip'),
        closeLabel: 'Close Transit Event Log',
        closeText: 'Close',
        children: React.createElement('div', null, 'Modal list body'),
      })
    );

    expect(phoneHtml).toContain('data-modal-header-mode="compact"');
    expect(phoneHtml).toContain('flex-nowrap hud-modal-header-compact');
    expect(phoneHtml).toContain('min-w-[40px] min-h-[40px]');

    // Header must contain ONLY title + close button (no description, no headerActions, no closeText)
    const headerStart = phoneHtml.indexOf('<header');
    const headerEnd = phoneHtml.indexOf('</header>');
    expect(headerStart).toBeGreaterThan(-1);
    expect(headerEnd).toBeGreaterThan(headerStart);
    const headerMarkup = phoneHtml.slice(headerStart, headerEnd);
    expect(headerMarkup).toContain('Transit &amp; Eclipse Event Log');
    expect(headerMarkup).toContain('aria-label="Close Transit Event Log"');
    expect(headerMarkup).not.toContain('Keplerian predicted transit ephemerides');
    expect(headerMarkup).not.toContain('Action Chip');

    // Description starts folded inside the scrollable body with an About toggle
    const bodyMarkup = phoneHtml.slice(headerEnd);
    expect(bodyMarkup).toContain('data-modal-description-folded="true"');
    expect(bodyMarkup).toContain('aria-expanded="false"');
    expect(bodyMarkup).toContain('>About<');
    expect(bodyMarkup).toContain('hud-modal-about-drawer-closed');
    expect(bodyMarkup).toContain('Action Chip');

    // From 640 px up (>= 500 px tall), description and headerActions stay in header like after 22d
    const tabletHtml = renderToStaticMarkup(
      React.createElement(ModalFrame, {
        sheetId: 'glossary',
        isOpen: true,
        onClose: () => {},
        compactViewport: false,
        title: React.createElement('h2', null, 'Transit & Eclipse Event Log'),
        description: React.createElement('p', null, 'Full desktop description'),
        headerActions: React.createElement('button', { type: 'button' }, 'Action Chip'),
        children: React.createElement('div', null, 'Modal list body'),
      })
    );
    expect(tabletHtml).toContain('data-modal-header-mode="desktop"');
    expect(tabletHtml).not.toContain('data-modal-description-folded');
    const tabletHeader = tabletHtml.slice(
      tabletHtml.indexOf('<header'),
      tabletHtml.indexOf('</header>')
    );
    expect(tabletHeader).toContain('Full desktop description');
    expect(tabletHeader).toContain('Action Chip');
  });

  it('respects prefers-reduced-motion for the About drawer transition and moves modal descriptions off subtitle', () => {
    const cssSrc = readProjectFile('src/index.css');
    const reducedIdx = cssSrc.indexOf('@media (prefers-reduced-motion: reduce)');
    expect(reducedIdx).toBeGreaterThan(-1);
    const reducedBlock = cssSrc.slice(reducedIdx);
    expect(reducedBlock).toContain('.hud-modal-about-drawer');
    expect(reducedBlock).toContain('.hud-modal-about-chevron');

    const modalFiles = [
      'src/components/TransitEventLogModal.tsx',
      'src/components/ExoplanetArchiveModal.tsx',
      'src/components/GlossaryModal.tsx',
      'src/components/ShareQrModal.tsx',
      'src/components/SolarSystemNotesModal.tsx',
      'src/components/ChemicalCompositionModal.tsx',
      'src/components/XrSetupGuideModal.tsx',
      'src/components/OrbitalExportModal.tsx',
      'src/components/SystemComparisonModal.tsx',
      'src/components/HabitableZoneChartModal.tsx',
      'src/components/LightCurveModal.tsx',
      'src/components/TransitSnrOverlay.tsx',
      'src/components/ExtraDimensionsModal.tsx',
      'src/components/BeyondGalaxiesModal.tsx',
      'src/components/ExoplanetSurfaceModal.tsx',
    ];
    for (const relPath of modalFiles) {
      const src = readProjectFile(relPath);
      expect(src, `${relPath} should use description prop on ModalFrame`).toContain('description={');
      expect(src, `${relPath} should not leave subtitle prop on ModalFrame`).not.toContain(
        'subtitle={'
      );
    }
  });

  it('renders TransitEventLogModal as clickable cards with sideways filters at 393 px, and as a table at 820 px', () => {
    const solarSystem = STAR_SYSTEMS[0];

    const phoneMarkup = withMockWindow(393, 852, () =>
      renderToStaticMarkup(
        React.createElement(TransitEventLogModal, {
          isOpen: true,
          system: solarSystem,
          currentSimDays: 0,
          observedEntries: [],
          formatEpochDate: (d: number) => `Day ${d.toFixed(1)}`,
          onJumpToEntry: vi.fn(),
          onClearObserved: vi.fn(),
          onClose: vi.fn(),
        })
      )
    );

    expect(phoneMarkup).toContain('data-modal-header-mode="compact"');
    expect(phoneMarkup).toContain('data-modal-description-folded="true"');
    expect(phoneMarkup).toContain('data-testid="transit-log-filter-bar"');
    expect(phoneMarkup).toContain('flex-nowrap items-center gap-2 overflow-x-auto');
    expect(phoneMarkup).toContain('data-testid="transit-log-cards"');
    expect(phoneMarkup).toContain('data-testid="transit-event-card"');
    expect(phoneMarkup).not.toContain('<table');

    const tabletMarkup = withMockWindow(820, 1180, () =>
      renderToStaticMarkup(
        React.createElement(TransitEventLogModal, {
          isOpen: true,
          system: solarSystem,
          currentSimDays: 0,
          observedEntries: [],
          formatEpochDate: (d: number) => `Day ${d.toFixed(1)}`,
          onJumpToEntry: vi.fn(),
          onClearObserved: vi.fn(),
          onClose: vi.fn(),
        })
      )
    );

    expect(tabletMarkup).toContain('data-modal-header-mode="desktop"');
    expect(tabletMarkup).toContain('<table');
    expect(tabletMarkup).not.toContain('data-testid="transit-log-cards"');
  });

  it('switches ExoplanetArchiveModal planet table to cards below 640 px', () => {
    const archiveSrc = readProjectFile('src/components/ExoplanetArchiveModal.tsx');
    expect(archiveSrc).toContain('useIsPhoneModalWidth');
    expect(archiveSrc).toContain('data-testid="archive-planet-cards"');
    expect(archiveSrc).toContain('data-testid="archive-planet-card"');
  });
});
