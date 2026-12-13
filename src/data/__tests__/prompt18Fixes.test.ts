import { describe, expect, it } from 'vitest';
import { STAR_SYSTEMS } from '../systems';
import {
  buildMoonInteriorProfile,
  buildPlanetaryInteriorProfile,
  NAMED_SOLAR_SYSTEM_INTERIOR_IDS,
  resolveInteriorArchetype,
} from '../planetaryInteriors';
import {
  DEFAULT_HELIOSPHERE_CUTOFF_FACTOR,
  isSolarSystemLabelContextActive,
} from '../../utils/labelContext';
import {
  boxesOverlapWithPadding,
  declutterScreenLabels,
  DeclutterLabelCandidate,
} from '../../utils/labelDeclutter';

describe('Prompt 18 — Solar System planetary interiors', () => {
  const solarSystem = STAR_SYSTEMS.find((s) => s.id === 'solar');

  it('resolves every Solar System planet and the Moon to its own named Solar System profile (never an exoplanet archetype)', () => {
    expect(solarSystem).toBeDefined();
    const expectedPlanetIds = [
      'mercury',
      'venus',
      'earth',
      'mars',
      'jupiter',
      'saturn',
      'uranus',
      'neptune',
    ];

    for (const id of expectedPlanetIds) {
      const body = solarSystem!.planets.find((p) => p.id === id);
      expect(body, `Missing Solar System planet ${id}`).toBeDefined();
      expect(NAMED_SOLAR_SYSTEM_INTERIOR_IDS.has(id)).toBe(true);

      const archetype = resolveInteriorArchetype(body!);
      expect(archetype).not.toBe('lava-super-earth');
      expect(archetype).not.toBe('cryo-ocean-world');

      const profile = buildPlanetaryInteriorProfile(body!);
      expect(profile.usesNamedSolarSystemProfile).toBe(true);
      expect(profile.howWeKnow.trim().length).toBeGreaterThan(20);
      expect(profile.coreTempDisplay.trim().length).toBeGreaterThan(3);
      expect(profile.corePressureDisplay.trim().length).toBeGreaterThan(3);
    }

    const moonProfile = buildMoonInteriorProfile();
    expect(moonProfile.usesNamedSolarSystemProfile).toBe(true);
    expect(moonProfile.archetype).toBe('lunar-silicate');
    expect(moonProfile.howWeKnow.toLowerCase()).toContain('apollo');
  });

  it('gives Venus its dedicated Magellan/model profile with centre pressure between 250 and 330 GPa', () => {
    const venus = solarSystem!.planets.find((p) => p.id === 'venus')!;
    expect(venus.meanTempK).toBeGreaterThanOrEqual(680);

    const archetype = resolveInteriorArchetype(venus);
    expect(archetype).toBe('arid-terrestrial');
    expect(archetype).not.toBe('lava-super-earth');

    const profile = buildPlanetaryInteriorProfile(venus);
    expect(profile.usesNamedSolarSystemProfile).toBe(true);
    expect(profile.archetypeLabel).not.toContain('Magma World');
    expect(profile.corePressureGPa).toBeGreaterThanOrEqual(250);
    expect(profile.corePressureGPa).toBeLessThanOrEqual(330);
    expect(profile.howWeKnow.toLowerCase()).toContain('magellan');
  });

  it('keeps layers contiguous from centre (0) to surface (1) with no gaps or overlaps for every Solar System world and the Moon', () => {
    const profiles = [
      ...solarSystem!.planets.map((p) => buildPlanetaryInteriorProfile(p)),
      buildMoonInteriorProfile(),
    ];

    for (const profile of profiles) {
      expect(profile.layers.length).toBeGreaterThanOrEqual(4);
      expect(profile.layers[0].innerFrac).toBe(0);
      expect(profile.layers[profile.layers.length - 1].outerFrac).toBe(1);

      for (let i = 0; i < profile.layers.length; i++) {
        const layer = profile.layers[i];
        expect(layer.outerFrac).toBeGreaterThan(layer.innerFrac);
        expect(layer.outerRadiusKm).toBeGreaterThanOrEqual(layer.innerRadiusKm);
        expect(layer.innerDepthKm).toBeGreaterThanOrEqual(layer.outerDepthKm);
        if (i > 0) {
          expect(layer.innerFrac).toBeCloseTo(profile.layers[i - 1].outerFrac, 10);
        }
      }
    }
  });
});

describe('Prompt 18 — Solar System label visibility context', () => {
  it('hides all Solar-System-only labels in Milky Way, Local Group, Cosmic Web, and Star Cluster views', () => {
    expect(
      isSolarSystemLabelContextActive({
        galaxyView: true,
        starClusterView: false,
        galaxyOpacity: 1,
        starClusterOpacity: 0,
        cameraDistanceFromSun: 40,
        heliosphereRadiusScene: 80,
      })
    ).toBe(false);

    expect(
      isSolarSystemLabelContextActive({
        galaxyView: false,
        starClusterView: false,
        galaxyOpacity: 0.25,
        starClusterOpacity: 0,
        cameraDistanceFromSun: 40,
        heliosphereRadiusScene: 80,
      })
    ).toBe(false);

    expect(
      isSolarSystemLabelContextActive({
        galaxyView: false,
        starClusterView: true,
        galaxyOpacity: 0,
        starClusterOpacity: 1,
        cameraDistanceFromSun: 40,
        heliosphereRadiusScene: 80,
      })
    ).toBe(false);
  });

  it('hides Solar-System-only labels when camera pulls past the heliosphere cutoff and shows them inside Solar System view', () => {
    const helioR = 80;
    expect(
      isSolarSystemLabelContextActive({
        galaxyView: false,
        starClusterView: false,
        galaxyOpacity: 0,
        starClusterOpacity: 0,
        cameraDistanceFromSun: helioR * DEFAULT_HELIOSPHERE_CUTOFF_FACTOR + 5,
        heliosphereRadiusScene: helioR,
      })
    ).toBe(false);

    expect(
      isSolarSystemLabelContextActive({
        galaxyView: false,
        starClusterView: false,
        galaxyOpacity: 0,
        starClusterOpacity: 0,
        cameraDistanceFromSun: 81.4,
        heliosphereRadiusScene: helioR,
      })
    ).toBe(true);
  });
});

describe('Prompt 18 — Screen-space label declutterer', () => {
  it('never returns two overlapping label boxes (including 4 px padding) across dense clusters', () => {
    const candidates: DeclutterLabelCandidate[] = [];
    // Create 40 densely clustered labels with varying priorities and distances
    for (let i = 0; i < 40; i++) {
      candidates.push({
        id: `lbl-${i}`,
        x: 400 + ((i * 37) % 240),
        y: 300 + ((i * 23) % 160),
        width: 120 + (i % 4) * 20,
        height: 22,
        priority: (i % 5) * 100,
        distance: 10 + (i % 9) * 15,
      });
    }

    const placements = declutterScreenLabels(candidates, {
      paddingPx: 4,
      maxVisible: 14,
    });

    const visibleBoxes = Array.from(placements.values())
      .filter((p) => p.visible && p.box !== null)
      .map((p) => p.box!);

    expect(visibleBoxes.length).toBeGreaterThan(0);
    expect(visibleBoxes.length).toBeLessThanOrEqual(14);

    for (let i = 0; i < visibleBoxes.length; i++) {
      for (let j = i + 1; j < visibleBoxes.length; j++) {
        expect(
          boxesOverlapWithPadding(visibleBoxes[i], visibleBoxes[j], 4),
          `Boxes ${i} and ${j} overlapped`
        ).toBe(false);
      }
    }
  });

  it('respects priority order (selected > hovered > black hole > spiral arm) and phone/desktop visible caps', () => {
    const candidates: DeclutterLabelCandidate[] = [
      { id: 'arm', x: 500, y: 300, width: 150, height: 20, priority: 100, distance: 10 },
      { id: 'bh', x: 505, y: 302, width: 150, height: 20, priority: 660, distance: 50 },
      { id: 'hovered', x: 502, y: 301, width: 150, height: 20, priority: 900, distance: 80, bypassCap: true },
      { id: 'selected', x: 500, y: 300, width: 150, height: 20, priority: 1000, distance: 120, bypassCap: true },
    ];

    const placed = declutterScreenLabels(candidates, { paddingPx: 4, maxVisible: 8 });
    expect(placed.get('selected')?.visible).toBe(true);
    expect(placed.get('hovered')?.visible).toBe(false);
    expect(placed.get('bh')?.visible).toBe(false);
    expect(placed.get('arm')?.visible).toBe(false);

    // Non-overlapping candidates respect phone cap = 8 while bypassCap still displays
    const spread: DeclutterLabelCandidate[] = Array.from({ length: 20 }, (_, i) => ({
      id: `item-${i}`,
      x: 100 + (i % 4) * 260,
      y: 80 + Math.floor(i / 4) * 80,
      width: 120,
      height: 20,
      priority: 500 - i,
      distance: i * 10,
      bypassCap: i === 0,
    }));

    const phonePlaced = declutterScreenLabels(spread, { paddingPx: 4, maxVisible: 8 });
    const visibleIds = Array.from(phonePlaced.values())
      .filter((p) => p.visible)
      .map((p) => p.id);
    // 1 bypassCap + 8 capped items = 9 total
    expect(visibleIds.length).toBe(9);
    expect(visibleIds).toContain('item-0');
  });

  it('lets planet names win and shifts lower-priority Solar System badges below via fallbackOffsetY', () => {
    const candidates: DeclutterLabelCandidate[] = [
      {
        id: 'planet-venus',
        x: 600,
        y: 350,
        width: 80,
        height: 20,
        anchorX: 0.5,
        anchorY: 1,
        priority: 850,
        distance: 20,
      },
      {
        id: 'ga-venus',
        x: 600,
        y: 350,
        width: 190,
        height: 22,
        anchorX: 0.5,
        anchorY: 1,
        priority: 450,
        distance: 20,
        fallbackOffsetY: [38, 62, -32],
      },
    ];

    const placed = declutterScreenLabels(candidates, {
      paddingPx: 4,
      viewportWidth: 1280,
      viewportHeight: 800,
    });

    const venus = placed.get('planet-venus')!;
    const badge = placed.get('ga-venus')!;
    expect(venus.visible).toBe(true);
    expect(venus.offsetY).toBe(0);
    expect(badge.visible).toBe(true);
    expect(badge.offsetY).toBe(38);
    expect(boxesOverlapWithPadding(venus.box!, badge.box!, 4)).toBe(false);
  });
});
