import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  boxOverlapsCircleWithPadding,
  computeSphereScreenRadiusPx,
  declutterScreenLabels,
  type DeclutterLabelCandidate,
} from '../../utils/labelDeclutter';
import { STAR_SYSTEMS } from '../systems';

const SOLAR = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
const SCREENS = [
  ['upright', 430, 932],
  ['sideways', 932, 430],
] as const;
const DISC_RADIUS = 90;

const layout = (width: number, height: number, moons: DeclutterLabelCandidate[]) =>
  declutterScreenLabels(moons, {
    clampAllLabels: true,
    viewportWidth: width,
    viewportHeight: height,
    hudTopPx: 44,
    hudBottomPx: 60,
    hideInBarZone: true,
  });

/** A moon whose own name position (just above its dot) falls on the planet's disc. */
const moonOnDisc = (name: string, width: number, height: number, dx: number, dy: number): DeclutterLabelCandidate => ({
  id: `moon:${name}`,
  x: width / 2 + dx,
  y: height / 2 + dy,
  width: 64,
  height: 20,
  priority: 620,
  distance: 10,
  bypassCap: true,
  fallbackOffsetY: [28, -28],
  keepOutDisc: { x: width / 2, y: height / 2, radius: DISC_RADIUS },
});

describe('prompt 40: on phones, moon names stay off their planet\'s disc', () => {
  for (const [planetId, moonId] of [['neptune', 'triton'], ['saturn', 'titan'], ['jupiter', 'io']] as const) {
    for (const [orientation, width, height] of SCREENS) {
      it(`${moonId}, ${orientation}`, () => {
        expect(SOLAR.planets.find((p) => p.id === planetId)!.moons?.map((m) => m.id)).toContain(moonId);
        const moon = moonOnDisc(moonId, width, height, -40, 30);
        const p = layout(width, height, [moon]).get(moon.id)!;
        expect(p.visible).toBe(true);
        expect(boxOverlapsCircleWithPadding(p.box!, moon.keepOutDisc!, 4)).toBe(false);
        expect(p.box!.left).toBeGreaterThanOrEqual(8);
        expect(p.box!.right).toBeLessThanOrEqual(width - 8);
        expect(p.box!.top).toBeGreaterThanOrEqual(44);
        expect(p.box!.bottom).toBeLessThanOrEqual(height - 60);
      });
    }
  }

  for (const planet of SOLAR.planets.filter((p) => p.moons?.length)) {
    for (const [orientation, width, height] of SCREENS) {
      it(`all of ${planet.id}'s moons at once, ${orientation}`, () => {
        const moons = planet.moons!.map((m, i) => moonOnDisc(m.id, width, height, i * 12 - 20, i * 10 - 15));
        const placements = layout(width, height, moons);
        for (const moon of moons) {
          const p = placements.get(moon.id)!;
          expect(p.visible).toBe(true);
          expect(boxOverlapsCircleWithPadding(p.box!, moon.keepOutDisc!, 4)).toBe(false);
        }
      });
    }
  }

  it('a name already clear of the disc does not move', () => {
    const moon = moonOnDisc('triton', 430, 932, 150, 0);
    const p = layout(430, 932, [moon]).get(moon.id)!;
    expect([p.x, p.y]).toEqual([moon.x, moon.y]);
  });

  it('the disc radius is that of a sphere seen in perspective', () => {
    // 90 degree vertical field of view: projectionMatrix.elements[5] is 1
    expect(computeSphereScreenRadiusPx(3, 5, 1, 800)).toBeCloseTo(300);
    expect(computeSphereScreenRadiusPx(3, 2, 1, 800)).toBe(0);
  });

  it('the viewport gives every moon its planet\'s disc, on phones only', () => {
    const viewport = fs.readFileSync(path.join(process.cwd(), 'src/components/OrreryViewport.tsx'), 'utf8');
    expect(viewport).toContain('if (planetDisc) solarDeclutterCandidates[solarDeclutterCandidates.length - 1].keepOutDisc = planetDisc;');
    expect(viewport).toMatch(/const planetDisc =\s*showMoonsForPlanet && isPhoneViewportDims\(cw, ch\)/);
  });
});
