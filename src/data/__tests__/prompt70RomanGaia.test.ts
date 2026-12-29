import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { NasaSpacecraftInspectorCard } from '../../components/NasaSpacecraftInspectorCard';
import RomanFirstImages, { closeOnEscape, RomanGalleryView } from '../../components/RomanFirstImages';
import { ROMAN_IMAGE_BY_ENTITY, SeenByRomanButton } from '../../components/SeenByRomanButton';
import { ASTRONOMY_GLOSSARY_ENTRIES } from '../astronomyGlossary';
import { computeBlackHolePhysics } from '../blackHolePhysics';
import { BLACK_HOLES_CATALOG } from '../blackHoles';
import { CELESTIAL_VOYAGE_STOPS } from '../celestialVoyage';
import { IMAGE_AND_DATA_CREDITS } from '../imageAndDataCredits';
import { NASA_SPACECRAFT_ASSETS } from '../nasa3dResources';
import { PHONE_SHEETS } from '../phoneSheets';
import { ROMAN_FIRST_IMAGES, ROMAN_FIRST_IMAGES_PAGE } from '../romanFirstImages';

const read = (rel: string): string =>
  fs.readFileSync(path.join(import.meta.dirname, '../../..', rel), 'utf8');

type Props = Record<string, any>;

/** Every host element in a hook-free view's tree. */
function elements(node: React.ReactNode): React.ReactElement<Props>[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!React.isValidElement<Props>(node)) return [];
  return [node, ...elements(node.props.children)];
}

const view = (shown: boolean, failed: string[] = [], onShow = () => {}) =>
  RomanGalleryView({ shown, failed, onShow, onPick: () => {}, onFail: () => {} });

describe('prompt 70: Gaia BH21 (DR4)', () => {
  const bh = BLACK_HOLES_CATALOG.find((b) => b.id === 'bh-gaia-bh21')!;
  const stop = CELESTIAL_VOYAGE_STOPS.find((s) => s.id === 'stop-gaia-bh21')!;

  it('catalog entry has the DR4 numbers and keeps its sky position', () => {
    expect(bh.distanceLy).toBe(650);
    expect(bh.massSolar).toBe(10);
    expect(bh.massLabel).toBe('~10 M☉');
    expect(bh.environmentLabel).toContain('~0.37 M☉ white dwarf companion');
    expect([bh.galLonDeg, bh.galLatDeg]).toEqual([118.0, 12.5]);
    expect(computeBlackHolePhysics(bh.massSolar, bh.distanceLy).schwarzschildRadiusKm).toBeCloseTo(29.5, 1);
  });

  it('tour stop agrees with the catalog', () => {
    expect(stop.title).toBe('Gaia BH21 — Closest Confirmed Black Hole');
    expect(stop.distanceFromEarthLabel).toBe('650 light-years');
    expect(stop.metrics).toEqual([
      { label: 'Distance', value: '650 ly' },
      { label: 'Mass', value: '~10 M☉' },
      { label: 'Event Horizon', value: '29.5 km' },
    ]);
    expect(stop.brief).toContain('~0.37 solar-mass white dwarf companion');
    expect(stop.brief).toContain('first confirmed black hole + white dwarf pair');
    expect(JSON.stringify(stop)).not.toMatch(/8\.9|1,250|solar-type/);
  });

  it('carries the Gaia licence on its source label', () => {
    expect(bh.publicDomainSource).toBe('ESA Gaia DR4 · CC BY-NC 3.0 IGO · Credit: ESA, Gaia DPAC');
  });

  it('glossary reports the DR4 dormant black hole count', () => {
    const entry = ASTRONOMY_GLOSSARY_ENTRIES.find((e) => e.id === 'dormant-black-hole')!;
    expect(entry.detailedExplanation).toContain(
      'Gaia DR4 (2 December 2026, 66 months of data on about 2.8 billion objects) revealed 23 new dormant black holes, bringing Gaia’s total to 26.'
    );
  });
});

describe('prompt 70: credits', () => {
  it('lists Gaia DR4 and the Roman first images', () => {
    const gaia = IMAGE_AND_DATA_CREDITS.find((c) => c.id === 'esa-gaia-dr4')!;
    expect(gaia.license).toBe('CC BY-NC 3.0 IGO');
    expect(gaia.credit).toBe('ESA, Gaia DPAC');
    const roman = IMAGE_AND_DATA_CREDITS.find((c) => c.id === 'roman-first-images')!;
    expect(roman.credit).toBe('NASA, STScI, Caltech/IPAC');
    const combined = IMAGE_AND_DATA_CREDITS.find((c) => c.id === 'catalogs-and-ephemerides')!;
    expect(combined.credit).toContain('ESA Gaia DR3, ESA Gaia DR4');
  });
});

describe('prompt 70: Roman first images load only when asked for', () => {
  const roman = NASA_SPACECRAFT_ASSETS.roman;

  it('renders no image before "Show first images" is pressed', () => {
    const html = renderToStaticMarkup(React.createElement(RomanFirstImages));
    expect(html).toContain('First images · 7 Dec 2026');
    expect(html).toContain('Show first images');
    expect(html).not.toMatch(/<img|assets\.science\.nasa\.gov|<a /);
    const card = renderToStaticMarkup(
      React.createElement(NasaSpacecraftInspectorCard, {
        asset: roman,
        onRecenter: () => {},
        onFocusHost: () => {},
        onClose: () => {},
      })
    );
    expect(card).not.toMatch(/<img|assets\.science\.nasa\.gov/);
  });

  it('the button asks to show, and only then do lazy thumbnails appear', () => {
    let asked = 0;
    const button = elements(view(false, [], () => asked++)).find((e) => e.type === 'button')!;
    button.props.onClick();
    expect(asked).toBe(1);
    const imgs = elements(view(true)).filter((e) => e.type === 'img');
    expect(imgs.map((i) => i.props.src)).toEqual(ROMAN_FIRST_IMAGES.map((i) => i.thumbUrl));
    for (const img of imgs) {
      expect(img.props.loading).toBe('lazy');
      expect(img.props.decoding).toBe('async');
      expect(img.props.alt.length).toBeGreaterThan(5);
    }
  });

  it('a failed thumbnail becomes a link to the NASA page, and all links open outside', () => {
    const tree = elements(view(true, ['orion-nebula']));
    expect(tree.filter((e) => e.type === 'img')).toHaveLength(ROMAN_FIRST_IMAGES.length - 1);
    const links = tree.filter((e) => e.type === 'a');
    expect(links).toHaveLength(2);
    for (const a of links) {
      expect(a.props.href).toBe(ROMAN_FIRST_IMAGES_PAGE);
      expect(a.props.target).toBe('_blank');
      expect(a.props.rel).toBe('noopener');
    }
    for (const e of tree.filter((e) => e.type === 'a' || e.type === 'button')) {
      expect(e.props.className).toContain('min-h-[44px]');
      expect(e.props.className).toContain('min-w-[44px]');
    }
  });

  it('Escape closes the viewer alone, not the card under it', () => {
    const calls: string[] = [];
    const onKey = closeOnEscape(() => calls.push('close'));
    const event = (key: string) => ({
      key,
      preventDefault: () => calls.push('prevent'),
      stopPropagation: () => calls.push('stop'),
    });
    onKey(event('Enter'));
    expect(calls).toEqual([]);
    onKey(event('Escape'));
    expect(calls).toEqual(['prevent', 'stop', 'close']);
    // Capture phase, so it runs before the app's own Escape handler on window
    expect(read('src/components/RomanFirstImages.tsx')).toContain("addEventListener('keydown', onKeyDown, true)");
  });

  it('uses the NASA resizer and the right credits', () => {
    const base = 'https://assets.science.nasa.gov/dynamicimage/assets/science/missions/rst/releases/2026/12/';
    expect(ROMAN_FIRST_IMAGES.map((i) => i.id)).toEqual([
      'fornax-a', 'orion-nebula', 'galactic-center', 'abell-3128', 'carina-nebula', 'lmc-core',
    ]);
    for (const i of ROMAN_FIRST_IMAGES) {
      expect(i.thumbUrl.startsWith(base)).toBe(true);
      expect(i.thumbUrl.endsWith('.jpg?w=320&h=320&fit=clip')).toBe(true);
      expect(i.largeUrl).toBe(i.thumbUrl.replace('w=320&h=320', 'w=1600&h=1600'));
      expect(i.credit).toBe(
        i.id === 'abell-3128' ? 'NASA, Caltech/IPAC, STScI' : 'NASA, STScI, Caltech/IPAC'
      );
    }
  });

  it('"Seen by Roman" sits only on matching cards and loads nothing until tapped', () => {
    const ids = new Set(ROMAN_FIRST_IMAGES.map((i) => i.id));
    for (const imageId of Object.values(ROMAN_IMAGE_BY_ENTITY)) expect(ids.has(imageId)).toBe(true);
    const html = renderToStaticMarkup(
      React.createElement(SeenByRomanButton, { entityId: 'mw-orion-nebula' })
    );
    expect(html).toContain('Seen by Roman');
    expect(html).toContain('min-h-[44px]');
    expect(html).not.toContain('<img');
    expect(renderToStaticMarkup(React.createElement(SeenByRomanButton, { entityId: 'gal-m87' }))).toBe('');
  });

  it('the gallery is only ever imported lazily', () => {
    for (const file of ['NasaSpacecraftInspectorCard', 'SeenByRomanButton']) {
      const src = read(`src/components/${file}.tsx`);
      expect(src).toMatch(/lazy\(/);
      expect(src).toContain("import('./RomanFirstImages')");
      expect(src).not.toMatch(/from '\.\/RomanFirstImages'|romanFirstImages'/);
    }
    expect(PHONE_SHEETS.some((s) => s.id === 'romanViewer')).toBe(true);
  });
});
