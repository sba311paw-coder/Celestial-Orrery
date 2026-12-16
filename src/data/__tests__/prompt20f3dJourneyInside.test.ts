import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildCelestialSearchItems, filterCelestialSearchItems } from '../celestialSearch';
import {
  buildMoonInteriorProfile,
  buildPlanetaryInteriorProfile,
  getJourneyLayersSurfaceToCore,
  resolveInteriorTarget,
} from '../planetaryInteriors';
import { STAR_SYSTEMS } from '../systems';
import {
  buildPlanetInteriorCutawayJourney,
  computeJourneyCutawayCameraClipPlanes,
  computeJourneyCutawayCameraPosition,
} from '../../three/planetInteriorDive';

describe('Prompt 20f3d: Journey inside cut-aways, outside search landing, realistic palettes, and moon header labels', () => {
  const solar = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
  const earth = solar.planets.find((p) => p.id === 'earth')!;
  const luna = earth.moons!.find((m) => m.id === 'moon')!;

  it('(1) searching Luna or Moon resolves Moon and App navigation handlers synchronously exit Journey inside to land outside', () => {
    const catalog = buildCelestialSearchItems(STAR_SYSTEMS);
    for (const q of ['Luna', 'Moon']) {
      const hits = filterCelestialSearchItems(catalog, q, 5);
      expect(hits[0]?.kind).toBe('moon');
      expect(hits[0]?.bodyId).toBe('earth');
      expect(hits[0]?.moonId).toBe('moon');
    }

    const appSource = readFileSync(resolve(process.cwd(), 'src/App.tsx'), 'utf8');
    const searchFnStart = appSource.indexOf('const handleSelectCelestialSearchItem = useCallback(');
    const searchFnEnd = appSource.indexOf('useEffect(() => {\n    setSearchActiveIndex(0);', searchFnStart);
    expect(searchFnStart).toBeGreaterThan(-1);
    expect(searchFnEnd).toBeGreaterThan(searchFnStart);
    const searchFnBody = appSource.slice(searchFnStart, searchFnEnd);
    expect(searchFnBody).toContain('setInteriorJourneyStep(null)');
    expect(searchFnBody).toContain('setHighlightedInteriorLayerId(null)');
    expect(searchFnBody).toContain('showPlanetInterior: false');

    const selectMoonStart = appSource.indexOf('const handleSelectMoon = useCallback(');
    const selectMoonEnd = appSource.indexOf('const handleSelectParallaxStar = useCallback(', selectMoonStart);
    const selectMoonBody = appSource.slice(selectMoonStart, selectMoonEnd);
    expect(selectMoonBody).toContain('setInteriorJourneyStep(null)');
    expect(selectMoonBody).toContain('showPlanetInterior: false');
  });

  it('(2) Journey inside cutaway keeps camera strictly outside the globe on every layer for Luna and Earth, highlighting active layer and fading shallower layers', () => {
    const targets = [
      { profile: buildMoonInteriorProfile(), radius: luna.radiusScene, label: 'Luna' },
      {
        profile: buildPlanetaryInteriorProfile(earth),
        radius: earth.visualRadius,
        label: 'Earth',
      },
    ];

    const center = new THREE.Vector3(18.8, 0.05, 2.1);
    const camPos = new THREE.Vector3();

    for (const { profile, radius } of targets) {
      const cutaway = buildPlanetInteriorCutawayJourney(profile, radius, false);
      try {
        expect(cutaway.scene.background).toBeInstanceOf(THREE.Color);
        const clip = computeJourneyCutawayCameraClipPlanes(radius);
        expect(clip.near).toBeGreaterThan(0);
        expect(clip.far).toBeGreaterThan(radius * 10);

        const layers = cutaway.layersTopDown;
        expect(layers.length).toBe(5);

        for (let step = 0; step < layers.length; step++) {
          const activeLayer = layers[step];
          cutaway.update({
            planetCenter: center,
            activeLayerIndex: step,
            elapsedSec: 0.4 + step * 0.25,
            smoothMode: false,
          });

          computeJourneyCutawayCameraPosition({
            planetCenter: center,
            planetRadiusScene: radius,
            activeLayerIndex: step,
            totalLayers: layers.length,
            out: camPos,
          });

          // Camera always stays strictly outside the body radius
          const camDist = camPos.distanceTo(center);
          expect(camDist).toBeGreaterThan(radius * 2.0);

          // Active layer highlight group is visible; all other layer highlights are hidden
          for (let j = 0; j < layers.length; j++) {
            const hl = cutaway.root.getObjectByName(`cutaway-layer-highlight-${layers[j].id}`);
            expect(hl?.visible).toBe(j === step);
          }

          // Outermost exterior shell remains visible at every step (full on crust, faint context deeper)
          const outerShell = cutaway.root.getObjectByName(
            `cutaway-layer-shell-${layers[0].id}`
          ) as THREE.Mesh;
          const outerMat = outerShell.material as THREE.MeshStandardMaterial;
          expect(outerShell.visible).toBe(true);
          if (step === 0) {
            expect(outerMat.opacity).toBe(1);
            expect(outerMat.transparent).toBe(false);
          } else {
            expect(outerMat.transparent).toBe(true);
            expect(outerMat.opacity).toBeLessThan(0.35);
          }

          // Shallower intermediate layers above active step have their bulky shells clipped back
          // while keeping their cross-section faces faint (< 0.35 opacity)
          for (let j = 1; j < step; j++) {
            const interShell = cutaway.root.getObjectByName(
              `cutaway-layer-shell-${layers[j].id}`
            ) as THREE.Mesh;
            expect(interShell.visible).toBe(false);
            const face = cutaway.root.getObjectByName(
              `cutaway-layer-face-${layers[j].id}-xy`
            ) as THREE.Mesh | undefined;
            if (face) {
              expect(face.visible).toBe(true);
              expect((face.material as THREE.MeshStandardMaterial).opacity).toBeLessThan(0.35);
            }
          }

          // Active layer shell is solid
          const activeShell = cutaway.root.getObjectByName(
            `cutaway-layer-shell-${activeLayer.id}`
          ) as THREE.Mesh;
          const activeMat = activeShell.material as THREE.MeshStandardMaterial;
          expect(activeShell.visible).toBe(true);
          expect(activeMat.opacity).toBe(1);

          // Innermost core halo stays tightly localized (no full-screen yellow blur)
          const coreLayer = layers[layers.length - 1];
          const coreHalo = cutaway.root.getObjectByName(
            `cutaway-core-halo-${coreLayer.id}`
          ) as THREE.Mesh;
          expect(coreHalo).toBeTruthy();
          expect((coreHalo.material as THREE.MeshBasicMaterial).opacity).toBeLessThanOrEqual(0.25);
        }
      } finally {
        cutaway.dispose();
      }
    }
  });

  it('(3) Moon interior layers use realistic colors and restrained core emissive glow', () => {
    const target = resolveInteriorTarget(solar, 'earth', 'moon')!;
    const layers = getJourneyLayersSurfaceToCore(target.profile);
    const byId = Object.fromEntries(layers.map((l) => [l.id, l]));

    // Crust: light grey
    const crustCol = new THREE.Color(byId.crust.colorHex);
    const crustHsl = crustCol.getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace);
    expect(crustHsl.s).toBeLessThan(0.25);
    expect(crustHsl.l).toBeGreaterThan(0.55);

    // Mantle: olive-brown (green channel above blue, non-red-orange neon)
    const mantleCol = new THREE.Color(byId.mantle.colorHex);
    expect(mantleCol.g).toBeGreaterThan(mantleCol.b);
    expect(mantleCol.r).toBeLessThan(0.55);

    // Partial melt: dark red
    const meltCol = new THREE.Color(byId['partial-melt'].colorHex);
    expect(meltCol.r).toBeGreaterThan(meltCol.g * 2);

    // Outer core: orange
    const outerCol = new THREE.Color(byId['outer-core'].colorHex);
    expect(outerCol.r).toBeGreaterThan(outerCol.g);
    expect(outerCol.g).toBeGreaterThan(outerCol.b);

    // Inner core: pale yellow-white with restrained emissive glow (no glare wash)
    const innerCol = new THREE.Color(byId['inner-core'].colorHex);
    expect(innerCol.r).toBeGreaterThan(0.9);
    expect(innerCol.g).toBeGreaterThan(0.9);
    expect(byId['inner-core'].emissiveIntensity).toBeLessThanOrEqual(0.5);
  });

  it('(4) TelemetryCard header renders focused moon name while keeping Back to parent button', () => {
    const telemetrySource = readFileSync(
      resolve(process.cwd(), 'src/components/TelemetryCard.tsx'),
      'utf8'
    );
    expect(telemetrySource).toContain(
      '{selectedMoonDetail?.name ?? selectedMoonSpec?.name ?? activeBody.name}'
    );
    expect(telemetrySource).toContain('Back to {activeBody.name}');
  });
});
