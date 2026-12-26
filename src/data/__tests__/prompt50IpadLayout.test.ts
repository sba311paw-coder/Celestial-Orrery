import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { compile } from 'tailwindcss';
import { describe, expect, it } from 'vitest';
import { HudContainerProvider } from '../../components/HudContainerContext';
import { TelemetryCard } from '../../components/TelemetryCard';
import { STAR_SYSTEMS } from '../systems';

const SOLAR_SYSTEM = STAR_SYSTEMS.find((s) => s.id === 'solar')!;

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

/** iPads in points, upright and sideways. */
const IPAD_WIDTHS = [744, 820, 834, 1024, 1032, 1133, 1180, 1194, 1210, 1366, 1376];

/** The padding-top the compiled classes give at this width: utilities cascade in output order. */
function paddingTopAt(css: string, widthPx: number): string {
  let top = '';
  const media: boolean[] = [];
  for (const raw of css.split('\n')) {
    const line = raw.trim();
    if (line.endsWith('{')) {
      const min = line.match(/^@media \(width >= ([\d.]+)rem\)/);
      media.push(min ? widthPx >= Number(min[1]) * 16 : !line.startsWith('@media'));
    } else if (line === '}') {
      media.pop();
    } else if (media.every(Boolean)) {
      const decl = line.match(/^padding(?:-top|-block)?: (.+);$/);
      if (decl) top = decl[1];
    }
  }
  return top;
}

describe('prompt50 iPad top toolbar', () => {
  it('(a) starts below the status bar on every iPad width, upright and sideways', async () => {
    const header = read('src/App.tsx').match(/: '(gap-1\.5 px-3 sm:px-4 [^']*)'/);
    expect(header).not.toBeNull();
    const compiler = await compile(
      '@theme { --spacing: 0.25rem; --breakpoint-sm: 40rem; } @tailwind utilities;'
    );
    const css = compiler.build(header![1].split(' '));

    for (const width of IPAD_WIDTHS) {
      expect(paddingTopAt(css, width), `width ${width}`).toContain('env(safe-area-inset-top)');
    }
  });

  it('(b) the iOS app lets the page reach under the status bar, so the inset is reported', () => {
    expect(read('index.html')).toContain('viewport-fit=cover');
    // Capacitor's default (no inset adjustment) leaves the insets to CSS.
    expect(read('capacitor.config.ts')).not.toContain('contentInset');
  });
});

describe('prompt50 iPad planet card', () => {
  for (const state of ['retrograde', 'stationary'] as const) {
    it(`(c) the ${state} badge never sits under the card buttons, on every planet`, () => {
      for (const planet of SOLAR_SYSTEM.planets) {
        const html = renderToStaticMarkup(
          React.createElement(
            HudContainerProvider,
            { value: { inSheet: false, layoutMode: 'desktop' } },
            React.createElement(TelemetryCard, {
              system: SOLAR_SYSTEM,
              focusedBodyId: planet.id,
              liveTelemetry: {
                [planet.id]: {
                  trueAnomalyDeg: 0,
                  distanceAU: planet.semiMajorAxisAU,
                  velocityKmS: 10,
                  apparentMotion: { state, angularRateDegPerDay: -0.1, observerId: 'earth', observerName: 'Earth' },
                },
              },
              onSelectBody: () => {},
              onResetOverview: () => {},
              onOpenExport: () => {},
              shareUrl: 'https://example.test/',
            })
          )
        );
        const row = html.match(
          /<div class="([^"]*)"><div class="[^"]*"><span role="status"[\s\S]*?<\/div><div class="([^"]*)"><button[^>]*aria-label="Export orbital/
        );
        expect(row, planet.id).not.toBeNull();
        // The badge and six 44 px buttons are wider than the 344 px card, so the buttons
        // must be free to drop to their own line, still aligned right.
        expect(row![1].split(' '), planet.id).toContain('flex-wrap');
        expect(row![2].split(' '), planet.id).toContain('ml-auto');
      }
    });
  }
});
