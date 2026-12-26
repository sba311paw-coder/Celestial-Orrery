import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { StarDetailsCard } from '../../components/StarDetailsCard';
import type { SelectedHygStar } from '../hygStars';

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

const SPECTRAL = 'A2m + F5V comp';
const star = {
  displayName: 'HIP 90541',
  hip: 90541,
  mag: 5.9,
  ci: 0.2,
  spectralType: SPECTRAL,
  distanceLabel: '300 ly',
  constellationName: 'Sagittarius',
} as SelectedHygStar;

const render = (phone: boolean) =>
  renderToStaticMarkup(
    React.createElement(StarDetailsCard, { star, foldable: phone, onClose: () => {} })
  );
const asideTag = (html: string) => html.slice(0, html.indexOf('>') + 1);
const spectralTag = (html: string) =>
  html.slice(html.lastIndexOf('<dd', html.indexOf(SPECTRAL)), html.indexOf(SPECTRAL));

describe('prompt 31 (1): no planet name shows behind an open card or sheet on phone', () => {
  it('the phone star card is a label keep-out and fully opaque', () => {
    const tag = asideTag(render(true));
    expect(tag).toContain('data-label-keepout="true"');
    // Opaque, so leader lines and dots passing under the card cannot show through either.
    expect(tag).toContain('bg-[#070b14] ');
    expect(tag).not.toContain('bg-[#070b14]/');
  });

  it('phone dock sheets (Go to, Time, More) are keep-outs too', () => {
    expect(read('src/components/DockMenuPanel.tsx')).toContain(
      "data-label-keepout={isMobileSheet ? 'true' : undefined}"
    );
  });

  it('the viewport still hides names under keep-outs', () => {
    const viewport = read('src/components/OrreryViewport.tsx');
    expect(viewport).toContain("'[data-label-keepout], ");
    expect(viewport).toContain('keepOutRects: cachedUiKeepOutRects');
  });
});

describe('prompt 31 (2): the full spectral type reads on phone', () => {
  it('wraps to a second line instead of being cut off', () => {
    const tag = spectralTag(render(true));
    expect(tag).not.toContain('truncate');
    expect(tag).toContain('break-words');
  });
});

describe('prompt 31: desktop star card is unchanged', () => {
  it('keeps its translucent background, one-line spectral type and no keep-out', () => {
    const html = render(false);
    expect(asideTag(html)).toContain('bg-[#070b14]/97');
    expect(asideTag(html)).not.toContain('data-label-keepout');
    expect(spectralTag(html)).toContain('truncate');
  });
});
