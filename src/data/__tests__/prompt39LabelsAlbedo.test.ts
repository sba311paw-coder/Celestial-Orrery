import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { filterOpeningScreenBannerIds } from '../phoneBannerStack';
import { NASA_ORBITING_FLEET_IDS } from '../nasa3dResources';
import { getSceneLabelStyle } from '../sceneLabelStyle';
import { STAR_SYSTEMS } from '../systems';
import { VOYAGER_MISSIONS } from '../voyagerMissions';

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8');
const viewport = read('src/components/OrreryViewport.tsx');
const SOLAR = STAR_SYSTEMS.find((s) => s.id === 'solar')!;

describe('prompt 39 (1): on phones, probe labels use the planet label style', () => {
  const probes = [
    ['Cassini', 'nasa', NASA_ORBITING_FLEET_IDS.includes('cassini-huygens')],
    ['Juno', 'nasa', NASA_ORBITING_FLEET_IDS.includes('juno')],
    ['Voyager 1', 'voyager', VOYAGER_MISSIONS.some((m) => m.name === 'Voyager 1')],
  ] as const;

  for (const [name, kind, exists] of probes) {
    it(`${name}: same font, size, border, padding and dot, plain or selected`, () => {
      expect(exists).toBe(true);
      for (const selected of [false, true]) {
        const planet = getSceneLabelStyle('planet', { selected, isPhone: true });
        expect(getSceneLabelStyle(kind, { selected, isPhone: true })).toEqual(planet);
        expect(planet.className).not.toMatch(/font-mono|font-semibold|min-h-|min-w-/);
        expect(planet.nameClassName).toBe('');
      }
    });
  }

  it('desktop probe labels are unchanged', () => {
    const desktop = { selected: false, isPhone: false };
    const nasa = getSceneLabelStyle('nasa', desktop);
    expect(nasa.className).toContain('min-h-[32px] min-w-[32px] px-2.5 py-1 rounded-md text-[11px] font-mono-tabular');
    expect(nasa.className).toContain('border-sky-400/50');
    expect(nasa.nameClassName).toBe('font-semibold');
    const voyager = getSceneLabelStyle('voyager', desktop);
    expect(voyager.className).toContain('px-2 py-0.5 rounded text-caption-2 font-mono-tabular');
    expect(voyager.className).toContain('border-amber-400/55');
  });

  it('the viewport takes all three label kinds from the shared style, sized by the phone rule', () => {
    for (const kind of ['planet', 'voyager', 'nasa']) {
      expect(viewport).toContain(`getSceneLabelStyle('${kind}'`);
    }
    expect(viewport).toContain('const isPhoneLabels = isPhoneViewportDims(viewportSize.w, viewportSize.h);');
  });
});

describe('prompt 39 (2): no Albedo chip on a phone planet view', () => {
  for (const planetId of ['neptune', 'jupiter']) {
    for (const [orientation, isUprightPhone] of [['upright', true], ['sideways', false]] as const) {
      it(`${planetId}, ${orientation}`, () => {
        expect(SOLAR.planets.some((p) => p.id === planetId)).toBe(true);
        const state = { isPhone: true, isUprightPhone, hasSelection: true, isPlanetView: true, phasingRevealed: false };
        expect(filterOpeningScreenBannerIds(['albedoMaps'], state)).toEqual([]);
        expect(filterOpeningScreenBannerIds(['albedoMaps'], { ...state, isPhone: false, isUprightPhone: false })).toEqual(['albedoMaps']);
      });
    }
  }

  it('the viewport counts a focused planet (and so its moons) as a planet view', () => {
    expect(viewport).toContain('isPlanetView: system.planets.some((p) => p.id === focusedBodyId),');
  });
});
