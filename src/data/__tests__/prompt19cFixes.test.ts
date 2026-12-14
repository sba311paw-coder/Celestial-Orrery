import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  buildCelestialSearchItems,
  filterCelestialSearchItems,
} from '../celestialSearch';
import {
  formatInteriorLayerInfoCard,
  formatMoonInfoCard,
  formatPlanetInfoCard,
} from '../infoCardFormatter';
import {
  createInitialNavigationHistory,
  NavigationHistoryEntry,
  pushNavigationHistory,
} from '../navigationHistory';
import {
  getJourneyLayersSurfaceToCore,
  hasInteriorProfileForMoon,
  hasInteriorProfileForPlanet,
  PROFILED_SOLAR_MOON_IDS,
  resolveInteriorTarget,
} from '../planetaryInteriors';
import { STAR_SYSTEMS } from '../systems';
import { parseVoiceCommand } from '../voiceCommands';
import {
  buildPlanetInteriorDive,
  computeInteriorDiveCameraPosition,
  computeNextDeeperSphereRadius,
} from '../../three/planetInteriorDive';
import { computeOrreryIsolationState } from '../../three/realSizeShowcase';

function makeNavEntry(
  key: string,
  label: string,
  kind: NavigationHistoryEntry['kind'],
  bodyId: string | null,
  moonId: string | null = null
): NavigationHistoryEntry {
  return {
    key,
    kind,
    label,
    systemId: 'solar',
    bodyId,
    moonId,
    galaxyView: false,
    galaxyScaleMode: 'local-group',
    selectedGalaxyId: null,
    selectedLandmarkId: null,
    selectedBlackHoleId: null,
    showVoyagerTrajectories: false,
    selectedVoyagerId: 'voyager-1',
    starClusterView: false,
  };
}

describe('Prompt 19c: Unified Journey inside for Luna & every world, clean controls, and Moon search', () => {
  const solar = STAR_SYSTEMS.find((s) => s.id === 'solar')!;

  it('(1) Luna resolves through the shared interior dive path and places the camera inside every shell', () => {
    const earth = solar.planets.find((p) => p.id === 'earth')!;
    const luna = earth.moons!.find((m) => m.id === 'moon')!;
    // Name in systems.ts stays 'Luna' and id stays 'moon'
    expect(luna.name).toBe('Luna');
    expect(luna.id).toBe('moon');

    const targetWithParent = resolveInteriorTarget(solar, 'earth', 'moon');
    const targetMoonOnly = resolveInteriorTarget(solar, null, 'moon');
    expect(targetWithParent).not.toBeNull();
    expect(targetMoonOnly).not.toBeNull();
    expect(targetWithParent!.targetId).toBe('moon');
    expect(targetWithParent!.isMoon).toBe(true);
    expect(targetWithParent!.parentBodyId).toBe('earth');
    expect(targetWithParent!.displayName).toBe('Luna');
    expect(targetWithParent!.profile.radiusKm).toBeCloseTo(1737.4, 1);

    const dive = buildPlanetInteriorDive(targetWithParent!.profile, luna.radiusScene, false);
    const center = new THREE.Vector3(18.8, 0.05, 2.35);
    const camPos = new THREE.Vector3();

    dive.layersTopDown.forEach((layer, step) => {
      dive.update({
        planetCenter: center,
        activeLayerIndex: step,
        elapsedSec: step * 0.5,
        smoothMode: false,
      });
      computeInteriorDiveCameraPosition({
        planetCenter: center,
        planetRadiusScene: luna.radiusScene,
        layer,
        out: camPos,
      });
      const dist = camPos.distanceTo(center);
      expect(dist).toBeGreaterThan(layer.innerFrac * luna.radiusScene);
      expect(dist).toBeLessThan(layer.outerFrac * luna.radiusScene);

      const vault = dive.root.getObjectByName(`interior-vault-${layer.id}`);
      expect(vault?.visible).toBe(true);
    });

    dive.dispose();
  });

  it('(2) One shared path covers all Solar System planets, exoplanets, and profiled moons while hiding button on unprofiled bodies', () => {
    // All 8 Solar System planets
    for (const planet of solar.planets) {
      expect(hasInteriorProfileForPlanet(planet)).toBe(true);
      const resolved = resolveInteriorTarget(solar, planet.id, null);
      expect(resolved).not.toBeNull();
      expect(resolved!.isMoon).toBe(false);
      expect(resolved!.profile.layers.length).toBeGreaterThanOrEqual(3);
      expect(
        formatPlanetInfoCard(planet).actions.some((a) => a.id === 'go-inside')
      ).toBe(true);
    }

    // All 9 profiled Solar System moons
    const expectedProfiledMoons = [
      'moon',
      'io',
      'europa',
      'ganymede',
      'callisto',
      'enceladus',
      'titan',
      'titania',
      'triton',
    ];
    for (const moonId of expectedProfiledMoons) {
      expect(PROFILED_SOLAR_MOON_IDS.has(moonId)).toBe(true);
      expect(hasInteriorProfileForMoon(moonId)).toBe(true);

      const parent = solar.planets.find((p) => p.moons?.some((m) => m.id === moonId))!;
      const moonSpec = parent.moons!.find((m) => m.id === moonId)!;
      const resolved = resolveInteriorTarget(solar, parent.id, moonId);
      expect(resolved).not.toBeNull();
      expect(resolved!.isMoon).toBe(true);
      expect(resolved!.targetId).toBe(moonId);
      expect(resolved!.profile.usesNamedSolarSystemProfile).toBe(true);
      expect(resolved!.profile.layers.length).toBeGreaterThanOrEqual(3);
      expect(
        formatMoonInfoCard(moonSpec, parent).actions.some((a) => a.id === 'go-inside')
      ).toBe(true);
    }

    // Exoplanets also resolve through the exact same path
    const trappist = STAR_SYSTEMS.find((s) => s.id === 'trappist1')!;
    const trapE = trappist.planets[3];
    expect(resolveInteriorTarget(trappist, trapE.id, null)).not.toBeNull();

    // Unprofiled bodies (stars + tiny rubble-pile moons Phobos & Deimos) must NOT resolve or show Go inside
    expect(hasInteriorProfileForPlanet(solar.star)).toBe(false);
    expect(resolveInteriorTarget(solar, solar.star.id, null)).toBeNull();
    expect(
      formatPlanetInfoCard(solar.star).actions.some((a) => a.id === 'go-inside')
    ).toBe(false);

    const mars = solar.planets.find((p) => p.id === 'mars')!;
    for (const tinyId of ['phobos', 'deimos']) {
      const tinyMoon = mars.moons!.find((m) => m.id === tinyId)!;
      expect(hasInteriorProfileForMoon(tinyId)).toBe(false);
      // Focusing Phobos/Deimos must return null (must NOT fall back to Mars!)
      expect(resolveInteriorTarget(solar, 'mars', tinyId)).toBeNull();
      expect(
        formatMoonInfoCard(tinyMoon, mars).actions.some((a) => a.id === 'go-inside')
      ).toBe(false);
    }
  });

  it('(3) Active layer vault color matches panel on every step and next deeper sphere never fills the screen', () => {
    const earth = solar.planets.find((p) => p.id === 'earth')!;
    const target = resolveInteriorTarget(solar, 'earth', null)!;
    const dive = buildPlanetInteriorDive(target.profile, earth.visualRadius, false);
    const center = new THREE.Vector3(18.8, 0, 0);
    const camPos = new THREE.Vector3();

    const layers = getJourneyLayersSurfaceToCore(target.profile);
    const seenColors = new Set<string>();

    layers.forEach((layer, step) => {
      dive.update({
        planetCenter: center,
        activeLayerIndex: step,
        elapsedSec: 1.0,
        smoothMode: false,
      });
      computeInteriorDiveCameraPosition({
        planetCenter: center,
        planetRadiusScene: earth.visualRadius,
        layer,
        out: camPos,
      });
      const camDist = camPos.distanceTo(center);

      // Panel card accent matches active layer's colorHex
      const card = formatInteriorLayerInfoCard(target.profile, layer, step, layers.length);
      expect(card.accentHex).toBe(layer.colorHex);
      seenColors.add(layer.colorHex);

      // Active layer BackSide vault is visible and strictly encloses the camera
      const activeVault = dive.root.getObjectByName(`interior-vault-${layer.id}`) as THREE.Mesh;
      expect(activeVault.visible).toBe(true);
      expect(activeVault.scale.x).toBeGreaterThan(camDist);

      // Next deeper sphere (if any) is cleanly framed at <= 31% of camera distance (<= 18 deg half-angle),
      // so it NEVER covers the viewport like the Prompt 19b dark-red Upper Mantle regression!
      const nextLayer = layers[step + 1];
      if (nextLayer) {
        const nextSphere = dive.root.getObjectByName(
          `interior-core-boundary-${nextLayer.id}`
        ) as THREE.Mesh;
        expect(nextSphere.visible).toBe(true);
        const expectedR = computeNextDeeperSphereRadius(earth.visualRadius, layer, nextLayer);
        expect(nextSphere.scale.x).toBeCloseTo(expectedR, 5);
        expect(nextSphere.scale.x).toBeLessThanOrEqual(camDist * 0.31);
      }
    });

    expect(seenColors.size).toBeGreaterThanOrEqual(4);
    dive.dispose();
  });

  it('(4) Isolation hides all external labels/objects during dive and restores on exit; eclipse banner appears once', () => {
    const insideIso = computeOrreryIsolationState({
      realSizeActive: false,
      interiorDiveActive: true,
    });
    expect(insideIso.renderOrreryScene).toBe(false);
    expect(insideIso.showOrreryLabels).toBe(false);

    const exitedIso = computeOrreryIsolationState({
      realSizeActive: false,
      interiorDiveActive: false,
    });
    expect(exitedIso.renderOrreryScene).toBe(true);
    expect(exitedIso.showOrreryLabels).toBe(true);

    // TelemetryCard must render the Live Solar / Lunar Eclipse Telemetry Banner only ONCE
    const telemetrySource = readFileSync(
      resolve(process.cwd(), 'src/components/TelemetryCard.tsx'),
      'utf8'
    );
    const eclipseBannerMatches = telemetrySource.match(
      /Live Solar \/ Lunar Eclipse Telemetry Banner/g
    );
    expect(eclipseBannerMatches?.length).toBe(1);

    // OrreryViewport must gate Top-Center Analytical Indicator Stack (incl. Gravity Assist Total +Δv) on interiorJourneyStep === null
    const viewportSource = readFileSync(
      resolve(process.cwd(), 'src/components/OrreryViewport.tsx'),
      'utf8'
    );
    expect(viewportSource).toContain(
      'interiorJourneyStep === null &&\n        !realSizeSpacecraftId'
    );
  });

  it('(5) Breadcrumb history never contains repeated entries', () => {
    const sol = makeNavEntry('system:solar', 'Sol System', 'system', null);
    const earth = makeNavEntry('body:solar:earth', 'Earth', 'body', 'earth');
    const luna = makeNavEntry('moon:solar:earth:moon', 'Luna', 'body', 'earth', 'moon');

    let hist = createInitialNavigationHistory(sol);
    hist = pushNavigationHistory(hist, earth);
    hist = pushNavigationHistory(hist, sol);
    hist = pushNavigationHistory(hist, earth);
    hist = pushNavigationHistory(hist, luna);
    hist = pushNavigationHistory(hist, earth);

    const keys = hist.entries.map((e) => e.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(hist.entries[hist.cursor].key).toBe('body:solar:earth');
    expect(hist.entries.length).toBeLessThanOrEqual(3);
  });

  it('(6) Searching Moon, the Moon, Earth\'s Moon, or Luna ranks Luna (the Moon) first; other moons rank first for their own names', () => {
    const catalog = buildCelestialSearchItems(STAR_SYSTEMS);

    for (const query of ['Moon', 'the Moon', "Earth's Moon", 'Luna']) {
      const results = filterCelestialSearchItems(catalog, query, 8);
      expect(results.length).toBeGreaterThan(0);
      expect(results[0].kind).toBe('moon');
      expect(results[0].moonId).toBe('moon');
      expect(results[0].name).toBe('Luna (the Moon)');
    }

    for (const [query, moonId] of [
      ['Europa', 'europa'],
      ['Io', 'io'],
      ['Titan', 'titan'],
      ['Ganymede', 'ganymede'],
      ['Enceladus', 'enceladus'],
      ['Triton', 'triton'],
    ] as const) {
      const results = filterCelestialSearchItems(catalog, query, 8);
      expect(results.length).toBeGreaterThan(0);
      expect(results[0].kind).toBe('moon');
      expect(results[0].moonId).toBe(moonId);
    }
  });

  it('(7) Voice search resolves Moon, the Moon, Earth\'s Moon, Luna, and other moons to focus-moon', () => {
    for (const phrase of ['Go to the Moon', 'Focus Moon', "Earth's Moon", 'Go to Luna']) {
      const parsed = parseVoiceCommand(phrase);
      expect(parsed.matched).toBe(true);
      if (parsed.matched) {
        expect(parsed.action.type).toBe('focus-moon');
        if (parsed.action.type === 'focus-moon') {
          expect(parsed.action.bodyId).toBe('earth');
          expect(parsed.action.moonId).toBe('moon');
        }
      }
    }

    const europaVoice = parseVoiceCommand('Go to Europa');
    expect(europaVoice.matched).toBe(true);
    if (europaVoice.matched && europaVoice.action.type === 'focus-moon') {
      expect(europaVoice.action.bodyId).toBe('jupiter');
      expect(europaVoice.action.moonId).toBe('europa');
    }

    const ioVoice = parseVoiceCommand('Focus Io');
    expect(ioVoice.matched).toBe(true);
    if (ioVoice.matched && ioVoice.action.type === 'focus-moon') {
      expect(ioVoice.action.bodyId).toBe('jupiter');
      expect(ioVoice.action.moonId).toBe('io');
    }
  });
});
