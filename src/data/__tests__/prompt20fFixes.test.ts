import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { STAR_SYSTEMS } from '../systems';
import {
  computeCustomBodyState,
  createCustomBodyFromDraft,
  CustomSmallBody,
  getPresetsForSystem,
} from '../customSmallBodies';
import {
  BodyObstacleSphere,
  buildCustomSmallBodiesOverlay,
  collectSystemBodyObstacles,
  computeClampedSmallBodyScale,
  resolveAsteroidAlbedoColor,
} from '../../three/customSmallBodiesOverlay';
import {
  buildAsteroidBelt,
  buildEclipticGridGroup,
  buildOrreryDialGroup,
  buildPlanetGroup,
  computeFlatGuideCloseUpFade,
  FLAT_GUIDE_RENDER_ORDER,
  PLANET_STENCIL_REF,
  PLANET_SURFACE_RENDER_ORDER,
} from '../../three/celestialModels';
import { buildGravityAssistOverlay } from '../../three/gravityAssistOverlay';
import { ProceduralTextureLibrary } from '../../three/proceduralTextures';
import {
  ALBEDO_BANNER_COLLAPSED_STORAGE_KEY,
  loadAlbedoBannerCollapsedPreference,
  loadTelemetryCardCollapsedPreference,
  saveAlbedoBannerCollapsedPreference,
} from '../../utils/uiPreferences';
import { DEFAULT_DISPLAY_SETTINGS } from '../../types/displaySettings';

function createMemoryStorage(): {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
} {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
  };
}

function getColorSaturation(color: THREE.Color): number {
  const hsl = { h: 0, s: 0, l: 0 };
  color.getHSL(hsl);
  return hsl.s;
}

describe('Prompt 20f fixes: small-body clamping, real rock colours, overlay order, tidy first view', () => {
  const solarSystem = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
  const earthData = solarSystem.planets.find((p) => p.id === 'earth')!;

  it('prevents any enlarged small-body sphere from overlapping any planet or moon sphere across sample dates', () => {
    const presets = getPresetsForSystem(solarSystem);
    const sampleDates = [0, 95, 182.6, 420, 9550, 9620, 10700];

    // Include Earth-crossing close-approach asteroids (like 2026 XT4 & Apophis) plus presets
    const testBodies: CustomSmallBody[] = [
      createCustomBodyFromDraft(
        'solar',
        {
          name: '(2026 XT4)',
          bodyType: 'asteroid',
          semiMajorAxisAU: 0.998,
          eccentricity: 0.145,
          inclinationDeg: 1.8,
          longitudeAscendingNodeDeg: 45,
          argPeriapsisDeg: 120,
          meanAnomalyEpochDeg: 10,
          epochSimDays: 9550,
          colorHex: '#34d399',
          diameterKm: 0.08,
        },
        'neo-2026-xt4'
      ),
      ...presets.slice(0, 5).map((p, idx) =>
        createCustomBodyFromDraft(
          'solar',
          { ...p.draft, epochSimDays: 0 },
          `preset-${idx}-${p.id}`
        )
      ),
    ];

    const overlay = buildCustomSmallBodiesOverlay();
    const posScratch = new THREE.Vector3();

    try {
      for (const simDays of sampleDates) {
        const obstacles = collectSystemBodyObstacles(solarSystem, simDays);
        expect(obstacles.length).toBeGreaterThanOrEqual(solarSystem.planets.length);

        overlay.update({
          system: solarSystem,
          bodies: testBodies,
          draftPreview: null,
          simDays,
          dt: 0.016,
          elapsedSec: 1,
          selectedBodyId: null,
          showOrbits: true,
          fadeOrbit: false,
          trailFadeStrength: 0.5,
          trailLengthFraction: 0.5,
          orbitDepthDecay: false,
          depthNear: 10,
          depthFar: 200,
          lowDetailMode: true,
          obstacles,
        });

        for (const body of testBodies) {
          const trueState = computeCustomBodyState(body, solarSystem, simDays);
          expect(overlay.getBodyPosition(body.id, posScratch)).toBe(true);
          // True orbital position is preserved verbatim
          expect(posScratch.x).toBeCloseTo(trueState.x, 5);
          expect(posScratch.y).toBeCloseTo(trueState.y, 5);
          expect(posScratch.z).toBeCloseTo(trueState.z, 5);

          const effR = overlay.getEffectiveRadius(body.id);
          for (const obs of obstacles) {
            const centerDist = Math.hypot(
              posScratch.x - obs.x,
              posScratch.y - obs.y,
              posScratch.z - obs.z
            );
            if (effR > 0) {
              // Strictly no sphere overlap between small body and any planet or moon
              expect(centerDist).toBeGreaterThan(obs.radius + effR);
            }
          }
        }
      }
    } finally {
      overlay.dispose();
    }
  });

  it('smoothly shrinks enlargement near Earth and hides the mesh if true position lies inside Earth visual radius', () => {
    const earthObs: BodyObstacleSphere = {
      id: 'earth',
      x: 15,
      y: 0,
      z: 0,
      radius: earthData.visualRadius,
    };
    const baseR = 0.45;

    const farClamp = computeClampedSmallBodyScale({
      bodyPos: { x: 35, y: 0, z: 0 },
      baseBoundingRadius: baseR,
      obstacles: [earthObs],
    });
    const midClamp = computeClampedSmallBodyScale({
      bodyPos: { x: 15 + earthObs.radius + 1.5, y: 0, z: 0 },
      baseBoundingRadius: baseR,
      obstacles: [earthObs],
    });
    const veryCloseClamp = computeClampedSmallBodyScale({
      bodyPos: { x: 15 + earthObs.radius + 0.08, y: 0, z: 0 },
      baseBoundingRadius: baseR,
      obstacles: [earthObs],
    });
    const insideVisualEarthClamp = computeClampedSmallBodyScale({
      bodyPos: { x: 15 + earthObs.radius * 0.4, y: 0, z: 0 },
      baseBoundingRadius: baseR,
      obstacles: [earthObs],
    });

    expect(farClamp.effectiveRadius).toBeCloseTo(baseR, 5);
    expect(midClamp.effectiveRadius).toBeLessThan(farClamp.effectiveRadius);
    expect(midClamp.effectiveRadius).toBeLessThan(1.5);
    expect(veryCloseClamp.effectiveRadius).toBeGreaterThan(0);
    expect(veryCloseClamp.effectiveRadius).toBeLessThan(0.08);
    expect(veryCloseClamp.usePointOfLight).toBe(true);
    expect(insideVisualEarthClamp.effectiveRadius).toBe(0);
    expect(insideVisualEarthClamp.scaleFactor).toBe(0);
  });

  it('keeps asteroid and comet rock materials low-saturation with no green or colour tint even for bright custom orbit colours', () => {
    // 1. Check albedo resolver across taxonomies
    const shadingSamples = [
      resolveAsteroidAlbedoColor({ spectralType: 'C', albedo: 0.05 }),
      resolveAsteroidAlbedoColor({ spectralType: 'S', albedo: 0.21 }),
      resolveAsteroidAlbedoColor({ spectralType: 'M', albedo: 0.14 }),
      resolveAsteroidAlbedoColor({ name: '4 Vesta', spectralType: 'V', albedo: 0.4 }),
      resolveAsteroidAlbedoColor({ name: '(2026 XT4)' }),
    ];
    for (const sample of shadingSamples) {
      const sat = getColorSaturation(new THREE.Color(sample.colorHex));
      expect(sat).toBeLessThanOrEqual(0.16);
      expect(sample.roughness).toBeGreaterThanOrEqual(0.92);
    }

    // 2. Check custom small body meshes with bright green / magenta / cyan user-chosen colours
    const brightBodies: CustomSmallBody[] = [
      createCustomBodyFromDraft(
        'solar',
        {
          name: 'Green-Orbit Rock',
          bodyType: 'asteroid',
          semiMajorAxisAU: 1.4,
          eccentricity: 0.12,
          inclinationDeg: 4,
          longitudeAscendingNodeDeg: 20,
          argPeriapsisDeg: 60,
          meanAnomalyEpochDeg: 10,
          epochSimDays: 0,
          colorHex: '#00ff00',
          diameterKm: 1.2,
        },
        'bright-green-rock'
      ),
      createCustomBodyFromDraft(
        'solar',
        {
          name: 'Emerald-Orbit Comet',
          bodyType: 'comet',
          semiMajorAxisAU: 2.8,
          eccentricity: 0.55,
          inclinationDeg: 18,
          longitudeAscendingNodeDeg: 90,
          argPeriapsisDeg: 120,
          meanAnomalyEpochDeg: 40,
          epochSimDays: 0,
          colorHex: '#34d399',
          diameterKm: 4.5,
        },
        'bright-emerald-comet'
      ),
    ];

    const overlay = buildCustomSmallBodiesOverlay();
    try {
      overlay.update({
        system: solarSystem,
        bodies: brightBodies,
        draftPreview: null,
        simDays: 0,
        dt: 0.016,
        elapsedSec: 1,
        selectedBodyId: null,
        showOrbits: true,
        fadeOrbit: false,
        trailFadeStrength: 0.5,
        trailLengthFraction: 0.5,
        orbitDepthDecay: false,
        depthNear: 10,
        depthFar: 200,
        lowDetailMode: true,
      });

      let checkedRockCount = 0;
      overlay.root.traverse((obj) => {
        if (obj.userData?.isAsteroidRockMesh && obj instanceof THREE.Mesh) {
          const mat = obj.material as THREE.MeshStandardMaterial;
          expect(getColorSaturation(mat.color)).toBeLessThanOrEqual(0.16);
          expect(mat.roughness).toBeGreaterThanOrEqual(0.92);
          checkedRockCount++;
        }
      });
      expect(checkedRockCount).toBe(2);
    } finally {
      overlay.dispose();
    }

    // 3. Check asteroid belt rock material saturation stays low
    const belt = buildAsteroidBelt(20, 26, 60, { smoothMode: true });
    try {
      expect(getColorSaturation(belt.rockMaterial.color)).toBeLessThanOrEqual(0.16);
    } finally {
      belt.dispose();
    }
  });

  it('draws planets and moons in front of the habitable zone disk and flat guides, and fades guides out close-up', () => {
    const dummyTex = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
    const stubTextures = {
      getPlanetTextures: () => ({
        map: dummyTex,
        getFalseAlbedoMap: () => dummyTex,
        bumpMap: dummyTex,
        roughnessMap: dummyTex,
        nightLightsMap: undefined,
      }),
      getCloudTexture: () => dummyTex,
      getMoonTexture: () => dummyTex,
      getRingTexture: () => dummyTex,
      getOrreryDialTexture: () => dummyTex,
      getHabitableZoneTexture: () => dummyTex,
      getGlowTexture: () => dummyTex,
      dispose: () => {
        dummyTex.dispose();
      },
    } as unknown as ProceduralTextureLibrary;

    const builtEarth = buildPlanetGroup(earthData, stubTextures, 2, true);
    const dialAssets = buildOrreryDialGroup(solarSystem, stubTextures);
    const eclipticGrid = buildEclipticGridGroup(solarSystem);
    const gravityAssist = buildGravityAssistOverlay(solarSystem);

    try {
      const earthSurfMat = builtEarth.surfaceMesh.material as THREE.MeshStandardMaterial;
      const hzMat = dialAssets.hzMesh.material as THREE.MeshBasicMaterial;
      const hzEdgeMat = dialAssets.hzDiscoveryGroup.userData.edgeMat as THREE.MeshBasicMaterial;
      const eclipticDiscMat = eclipticGrid.userData.discMat as THREE.ShaderMaterial;

      // Planets & moons write the stencil mask and have higher renderOrder than flat guides
      expect(builtEarth.surfaceMesh.renderOrder).toBe(PLANET_SURFACE_RENDER_ORDER);
      expect(builtEarth.surfaceMesh.renderOrder).toBeGreaterThan(dialAssets.hzMesh.renderOrder);
      expect(dialAssets.hzMesh.renderOrder).toBe(FLAT_GUIDE_RENDER_ORDER);
      expect(earthSurfMat.stencilWrite).toBe(true);
      expect(earthSurfMat.stencilRef).toBe(PLANET_STENCIL_REF);
      expect(earthSurfMat.stencilFunc).toBe(THREE.AlwaysStencilFunc);
      expect(earthSurfMat.stencilZPass).toBe(THREE.ReplaceStencilOp);

      for (const moon of builtEarth.moons) {
        const mMat = moon.mesh.material as THREE.MeshStandardMaterial;
        expect(moon.mesh.renderOrder).toBeGreaterThan(dialAssets.hzMesh.renderOrder);
        expect(mMat.stencilWrite).toBe(true);
        expect(mMat.stencilRef).toBe(PLANET_STENCIL_REF);
        expect(mMat.stencilZPass).toBe(THREE.ReplaceStencilOp);
      }

      // Habitable zone disk, discovery edges, and ecliptic grid exclude planet pixels via stencil
      // and never use negative polygonOffset that would pull them in front of planets
      expect(hzMat.stencilWrite).toBe(true);
      expect(hzMat.stencilRef).toBe(PLANET_STENCIL_REF);
      expect(hzMat.stencilFunc).toBe(THREE.NotEqualStencilFunc);
      expect(hzMat.depthWrite).toBe(false);
      expect(hzMat.polygonOffsetFactor).toBeGreaterThanOrEqual(0);

      expect(hzEdgeMat.stencilWrite).toBe(true);
      expect(hzEdgeMat.stencilFunc).toBe(THREE.NotEqualStencilFunc);

      expect(eclipticDiscMat.stencilWrite).toBe(true);
      expect(eclipticDiscMat.stencilFunc).toBe(THREE.NotEqualStencilFunc);
      expect(eclipticDiscMat.polygonOffsetFactor).toBeGreaterThanOrEqual(0);

      // Gravity assist overlay sits behind planets and fades out when closeUpFade -> 0
      const planetPositions = new Map<string, THREE.Vector3>([
        ['venus', new THREE.Vector3(10, 0, 0)],
        ['earth', new THREE.Vector3(15, 0, 0)],
        ['jupiter', new THREE.Vector3(28, 0, 0)],
        ['saturn', new THREE.Vector3(38, 0, 0)],
      ]);
      const planetVelocities = new Map<string, THREE.Vector3>([
        ['venus', new THREE.Vector3(0, 0, 1)],
        ['earth', new THREE.Vector3(0, 0, 1)],
        ['jupiter', new THREE.Vector3(0, 0, 1)],
        ['saturn', new THREE.Vector3(0, 0, 1)],
      ]);
      gravityAssist.update({
        system: solarSystem,
        focusedBodyId: 'earth',
        planetPositions,
        planetVelocities,
        elapsedSec: 1,
        closeUpFade: 1,
      });
      gravityAssist.root.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.Points) {
          expect(obj.renderOrder).toBeLessThan(PLANET_SURFACE_RENDER_ORDER);
          const mat = obj.material as THREE.Material;
          expect(mat.stencilWrite).toBe(true);
          expect(mat.stencilFunc).toBe(THREE.NotEqualStencilFunc);
        }
      });

      // Close-up fade reaches 0 within a few planet radii and 1 far away
      const earthObstacle = [{ x: 15, y: 0, z: 0, radius: earthData.visualRadius }];
      expect(
        computeFlatGuideCloseUpFade(
          { x: 15 + earthData.visualRadius * 2.2, y: 0, z: 0 },
          earthObstacle
        )
      ).toBe(0);
      const midFade = computeFlatGuideCloseUpFade(
        { x: 15 + earthData.visualRadius * 5.0, y: 0, z: 0 },
        earthObstacle
      );
      expect(midFade).toBeGreaterThan(0);
      expect(midFade).toBeLessThan(1);
      expect(
        computeFlatGuideCloseUpFade(
          { x: 15 + earthData.visualRadius * 12, y: 0, z: 0 },
          earthObstacle
        )
      ).toBe(1);
    } finally {
      stubTextures.dispose();
      gravityAssist.dispose();
    }
  });

  it('starts the Real Planetary Albedo Maps banner collapsed for a new visitor and remembers their choice', () => {
    const storage = createMemoryStorage();

    // New visitor: both the albedo banner and the left system card start collapsed
    expect(loadAlbedoBannerCollapsedPreference(storage)).toBe(true);
    expect(loadTelemetryCardCollapsedPreference(storage)).toBe(true);

    // Opening the albedo banner persists the user's choice
    saveAlbedoBannerCollapsedPreference(false, storage);
    expect(storage.getItem(ALBEDO_BANNER_COLLAPSED_STORAGE_KEY)).toBe('false');
    expect(loadAlbedoBannerCollapsedPreference(storage)).toBe(false);

    // Collapsing it again persists collapsed state
    saveAlbedoBannerCollapsedPreference(true, storage);
    expect(storage.getItem(ALBEDO_BANNER_COLLAPSED_STORAGE_KEY)).toBe('true');
    expect(loadAlbedoBannerCollapsedPreference(storage)).toBe(true);

    // Prompt 20c first-view defaults remain intact
    expect(DEFAULT_DISPLAY_SETTINGS.showHabitableZone).toBe(false);
    expect(DEFAULT_DISPLAY_SETTINGS.showOrreryDial).toBe(false);
    expect(DEFAULT_DISPLAY_SETTINGS.showGravityAssist).toBe(false);
  });
});
