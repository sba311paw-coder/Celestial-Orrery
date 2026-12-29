/**
 * Prompt 69: space facts updated to the newest science. Each new value is checked,
 * and each superseded value is banned from src so it cannot come back.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BLACK_HOLES_CATALOG } from '../blackHoles';
import { CELESTIAL_VOYAGE_STOPS } from '../celestialVoyage';
import { MILKY_WAY_LANDMARKS } from '../galacticCatalog';
import { resolveInteriorTarget } from '../planetaryInteriors';
import { BODY_FIELD_NOTES, MOON_DETAILS } from '../planetaryNotes';
import { STAR_SYSTEMS } from '../systems';

const solar = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
const planet = (id: string) => solar.planets.find((p) => p.id === id)!;

describe('moon counts', () => {
  it.each([
    ['jupiter', 101],
    ['saturn', 285],
    ['uranus', 29],
  ])('%s shows %i moons on its card and notes', (id, count) => {
    expect(planet(id).discoveryInfo).toMatch(new RegExp(`· ${count} (Known )?Moons`));
    expect(BODY_FIELD_NOTES[id].moonCountLabel).toMatch(new RegExp(`^${count} Known Moons`));
  });

  it('guided voyage shows 101 moons for Jupiter', () => {
    const stop = CELESTIAL_VOYAGE_STOPS.find((s) => s.id === 'stop-jupiter')!;
    expect(stop.metrics).toContainEqual({ label: 'Known Moons', value: '101' });
  });
});

describe('Titan', () => {
  it('interior says slush may fit better than a global ocean', () => {
    const target = resolveInteriorTarget(solar, 'saturn', 'titan')!;
    expect(target.profile.howWeKnow).toContain('long read as a global ocean');
    expect(target.profile.howWeKnow).toContain('2025 Nature study (NASA JPL, Dec 17 2025)');
    expect(target.profile.howWeKnow).toContain('slush layers with warm water pockets may fit better');
    const shown = JSON.stringify([target.profile, target.bodyData.summary, target.bodyData.spectralOrClass]);
    expect(shown).not.toMatch(/global[^.\\"]{0,30}(liquid|water|subsurface)[^.\\"]{0,20}ocean|Ocean Moon/i);
  });

  it('card has the three new facts', () => {
    const text = MOON_DETAILS.titan.features;
    expect(text).toContain('“fluffy snow” top over a denser ground layer (JGR Planets, Apr 2026)');
    expect(text).toContain('300 to 340 million years');
    expect(text).toContain('(GRL 2026)');
    expect(text).toContain('unknown 5.11 µm surface signal on Titan and Pluto (A&A, Jul 2026)');
  });
});

describe('Gaia BH4 and Orion Nebula', () => {
  it('Gaia BH4 is about 2,600 ly away with a 1.88 day orbit', () => {
    const bh = BLACK_HOLES_CATALOG.find((b) => b.id === 'bh-gaia-bh4')!;
    expect(bh.distanceLy).toBe(2600);
    expect(bh.distanceLabel).toBe('~2,600 ly');
    expect(bh.environmentLabel).toContain('1.88-day orbit');
  });

  it('Orion Nebula card mentions the STORM 58 moon candidates', () => {
    const text = MILKY_WAY_LANDMARKS.find((l) => l.id === 'mw-orion-nebula')!.highlights;
    expect(text).toContain('STORM 58');
    expect(text).toContain('~8 Jupiter-mass');
    expect(text).toContain('may have 3 moons (JWST, ApJL, Dec 9 2026; candidates, not confirmed)');
  });
});

describe('superseded values are gone from src', () => {
  const sources = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) return entry.name === '__tests__' ? [] : sources(path);
      return /\.(tsx?|jsx?|json|css)$/.test(entry.name) ? [path] : [];
    });
  const files = sources('src').map((path) => [path, readFileSync(path, 'utf8')] as const);

  it.each([
    ['Jupiter 95 moons', /\b95\+?\s+(Known\s+)?Moons|Known Moons', value: '95/i],
    ['Saturn 146+ moons', /\b146\+?\s+(Known\s+)?Moons/i],
    ['Uranus 28 moons', /\b28\s+(Known\s+)?Moons/i],
    ['Titan "requiring a global liquid ocean"', /requiring a global liquid ocean/i],
    ['Gaia BH4 at ~2,500 ly', /~2,500 ly|distanceLy: 2500\b/],
  ])('no %s', (_name, pattern) => {
    expect(files.filter(([, text]) => pattern.test(text)).map(([path]) => path)).toEqual([]);
  });
});
