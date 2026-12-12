import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  BEYOND_GALAXIES_INTRO,
  BEYOND_GALAXIES_REFERENCES,
  BEYOND_GALAXIES_SHELLS,
} from '../beyondGalaxiesCosmology';
import {
  CURATED_ASTRONOMY_IMAGES,
  getCuratedAstronomyImage,
} from '../realAstronomyImagery';
import { BeyondGalaxiesModal } from '../../components/BeyondGalaxiesModal';
import { RealAstronomyPhotoCard } from '../../components/RealAstronomyPhotoCard';
import { STRING_THEORY_PRESETS } from '../../three/stringTheoryScene';

describe('Real NASA / ESA Astronomy Imagery Catalog', () => {
  it('stores only verified public-domain NASA images-assets HTTPS URLs with credits', () => {
    const entries = Object.values(CURATED_ASTRONOMY_IMAGES);
    expect(entries.length).toBeGreaterThanOrEqual(20);

    for (const img of entries) {
      expect(img.imageUrl).toMatch(/^https:\/\/images-assets\.nasa\.gov\/image\//);
      expect(img.nasaArchiveUrl).toMatch(/^https:\/\/images\.nasa\.gov\/details\//);
      expect(img.telescope.length).toBeGreaterThan(4);
      expect(img.credit.length).toBeGreaterThan(3);
      expect(img.caption.length).toBeGreaterThan(20);
    }
  });

  it('resolves exact curated NASA images for key stars, nebulae, galaxies, and cosmology horizons', () => {
    const sol = getCuratedAstronomyImage('solar', 'star');
    expect(sol.isExactMatch).toBe(true);
    expect(sol.image.nasaId).toBe('PIA26681');

    const andromeda = getCuratedAstronomyImage('gal-andromeda', 'galaxy');
    expect(andromeda.isExactMatch).toBe(true);
    expect(andromeda.image.title).toContain('Andromeda');

    const carina = getCuratedAstronomyImage('mw-carina', 'nebula');
    expect(carina.isExactMatch).toBe(true);
    expect(carina.image.telescope).toContain('James Webb');

    const cmb = getCuratedAstronomyImage('beyond-cmb', 'cosmology');
    expect(cmb.isExactMatch).toBe(true);
    expect(cmb.image.telescope).toContain('Planck');

    const fallback = getCuratedAstronomyImage('unknown-custom-galaxy-999', 'galaxy');
    expect(fallback.isExactMatch).toBe(false);
    expect(fallback.image.imageUrl).toMatch(/^https:\/\/images-assets\.nasa\.gov\//);
  });

  it('renders RealAstronomyPhotoCard with NASA attribution and immersive trigger', () => {
    const html = renderToStaticMarkup(
      React.createElement(RealAstronomyPhotoCard, {
        entityId: 'gal-andromeda',
        queryName: 'Andromeda Galaxy',
        category: 'galaxy',
      }),
    );

    expect(html).toContain('Real Observatory Photo');
    expect(html).toContain('Andromeda Galaxy (M31)');
    expect(html).toContain('Immerse');
    expect(html).toContain('https://images-assets.nasa.gov/image/');
  });
});

describe('Beyond the Galaxies 2025–2026 Cosmology Dataset & Modal', () => {
  it('provides 6 ordered outward shells covering Quipu, Voids, JWST MoM-z14, Dark Ages, CMB, and Beyond Horizon', () => {
    expect(BEYOND_GALAXIES_INTRO.observableDiameterGly).toBe(93);
    expect(BEYOND_GALAXIES_SHELLS).toHaveLength(6);

    const orders = BEYOND_GALAXIES_SHELLS.map((s) => s.order);
    expect(orders).toEqual([1, 2, 3, 4, 5, 6]);

    const combinedText = BEYOND_GALAXIES_SHELLS.map(
      (s) =>
        `${s.title} ${s.subtitle} ${s.summary} ${s.nakedEyeAppearance} ${s.latestDiscovery2025_2026}`,
    ).join(' ');
    expect(combinedText).toContain('Quipu');
    expect(combinedText).toContain('Boötes Void');
    expect(combinedText).toContain('MoM-z14');
    expect(combinedText).toContain('JADES-GS-z14-0');
    expect(combinedText).toContain('DESI');
    expect(combinedText).toContain('Cosmic Microwave Background');

    for (const shell of BEYOND_GALAXIES_SHELLS) {
      expect(shell.nakedEyeAppearance.length).toBeGreaterThan(40);
      expect(shell.telescopeAppearance.length).toBeGreaterThan(40);
      expect(['Observed', 'Strongly Inferred', 'Theoretical']).toContain(
        shell.scientificStatus,
      );
      expect(CURATED_ASTRONOMY_IMAGES[shell.imageId]).toBeDefined();
    }

    for (const ref of BEYOND_GALAXIES_REFERENCES) {
      expect(ref.url).toMatch(/^https:\/\//);
    }
  });

  it('renders BeyondGalaxiesModal with side-by-side Naked-Eye and Space Telescope sections', () => {
    const html = renderToStaticMarkup(
      React.createElement(BeyondGalaxiesModal, {
        isOpen: true,
        onClose: () => {},
      }),
    );

    expect(html).toContain('Beyond the Galaxies');
    expect(html).toContain('What Your Naked Eyes Would See');
    expect(html).toContain('Through Space Telescopes');
    expect(html).toContain('Quipu');
  });
});

describe('3D String Theory Scene Presets & HUD Shimmer CSS', () => {
  it('defines 5 structured 3D camera presets covering 3-brane, Calabi–Yau, open/closed strings, M-theory, and AdS/CFT', () => {
    expect(STRING_THEORY_PRESETS).toHaveLength(5);
    const ids = STRING_THEORY_PRESETS.map((p) => p.id);
    expect(ids).toEqual([
      'brane-bulk',
      'calabi-yau',
      'open-closed',
      'm-theory-branes',
      'ads-cft',
    ]);
  });

  it('includes subtle glowing pulse and particle shimmer animations with reduced-motion safeguards', () => {
    const cssPath = resolve(process.cwd(), 'src/index.css');
    const css = readFileSync(cssPath, 'utf8');

    expect(css).toContain('@keyframes hud-ambient-glow-pulse');
    expect(css).toContain('@keyframes hud-edge-sheen-sweep');
    expect(css).toContain('@keyframes hud-particle-shimmer-drift');
    expect(css).toContain('.hud-shimmer-panel');
    expect(css).toContain('.telemetry-card-shell');
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
  });
});
