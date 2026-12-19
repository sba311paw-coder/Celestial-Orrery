import fs from 'fs';
import path from 'path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  buildGalacticLayer,
  computeSgrACloseApproachFade,
  computeSgrAShadowOpacity,
  createSmoothRadialGlowTexture,
  SMOOTH_GLOW_TEXTURE_SIZE,
} from '../../three/galacticLayer';
import { DEFAULT_GALAXY_LAYER_OPTIONS } from '../galacticCatalog';
import {
  computeBracketStrokeWidthWorld,
  computeSelectionBracketOpacity,
  createSelectionBracketMarker,
  SELECTION_BRACKET_COLOR_HEX,
  SELECTION_BRACKET_FADE_DURATION_SEC,
  SELECTION_BRACKET_RESTING_OPACITY_RATIO,
  SELECTION_BRACKET_XR_MIN_ANGULAR_WIDTH,
} from '../../three/selectionBracketMarker';
import {
  isOptionalSscPlanetMapBody,
  resolveOptionalSscPlanetMapUrl,
  SSC_OPTIONAL_PLANET_MAP_KEYS,
  SSC_OPTIONAL_PLANET_MAPS,
} from '../solarSystemScopeTextures';
import { PlanetaryAlbedoTextureManager } from '../../three/planetaryAlbedoTextures';
import { IMAGE_AND_DATA_CREDITS } from '../imageAndDataCredits';
import {
  formatAsteroidShapeLine,
  matchNasaAsteroidShape,
  NASA_ASTEROID_SHAPE_MODELS,
  resolveAsteroidShapeUrls,
} from '../nasa3dResources';
import { getBeltAsteroidProfile } from '../asteroidBeltCatalog';

const ROOT_DIR = path.resolve(__dirname, '../../..');

function withStubbedCanvasDocument<T>(fn: () => T): T {
  const g = globalThis as unknown as { document?: unknown };
  const prevDoc = g.document;
  g.document = {
    createElement: () => ({
      width: 512,
      height: 512,
      getContext: () => ({
        createRadialGradient: () => ({ addColorStop: () => {} }),
        createLinearGradient: () => ({ addColorStop: () => {} }),
        fillRect: () => {},
        clearRect: () => {},
        beginPath: () => {},
        arc: () => {},
        fill: () => {},
        stroke: () => {},
        save: () => {},
        restore: () => {},
        translate: () => {},
        scale: () => {},
        rotate: () => {},
        ellipse: () => {},
        moveTo: () => {},
        lineTo: () => {},
        closePath: () => {},
      }),
      addEventListener: () => {},
      removeEventListener: () => {},
      setAttribute: () => {},
      src: '',
    }),
  };
  try {
    return fn();
  } finally {
    if (prevDoc === undefined) {
      delete g.document;
    } else {
      g.document = prevDoc;
    }
  }
}

describe('Prompt 20: smooth glows, galaxy core & bubbles, selection brackets, 2K planet maps & real asteroid shapes', () => {
  describe('1. Smooth glows everywhere (no 128px radial glow texture)', () => {
    it('creates a 512x512 dithered analytic smooth radial glow texture', () => {
      expect(SMOOTH_GLOW_TEXTURE_SIZE).toBe(512);
      const tex = createSmoothRadialGlowTexture();
      expect(tex).toBeInstanceOf(THREE.DataTexture);
      const img = tex.image as { width: number; height: number; data: Uint8Array };
      expect(img.width).toBe(512);
      expect(img.height).toBe(512);
      // Center must be bright, outer edge must fade smoothly to 0
      const centerIdx = (256 * 512 + 256) * 4;
      const edgeIdx = (0 * 512 + 256) * 4;
      expect(img.data[centerIdx + 3]).toBeGreaterThan(240);
      expect(img.data[edgeIdx + 3]).toBe(0);
      tex.dispose();
    });

    it('removes the legacy 128-pixel createRadialGlowTexture from galacticLayer.ts', () => {
      const src = fs.readFileSync(
        path.join(ROOT_DIR, 'src/three/galacticLayer.ts'),
        'utf8'
      );
      expect(src).not.toContain('function createRadialGlowTexture');
      expect(src).toContain('createSmoothRadialGlowTexture');
    });
  });

  describe('2. Galaxy centre from far away & faint outline bubbles with Gamma/X-ray toggle', () => {
    it('keeps Sgr A* shadow opacity 0 at overview distance and 1 at close-up', () => {
      expect(computeSgrACloseApproachFade(247)).toBe(0);
      expect(computeSgrAShadowOpacity(247)).toBe(0);
      expect(computeSgrAShadowOpacity(120)).toBe(0);
      expect(computeSgrAShadowOpacity(30)).toBe(1);
      expect(computeSgrACloseApproachFade(20)).toBe(1);

      withStubbedCanvasDocument(() => {
        const layer = buildGalacticLayer();
        const cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 5000);

        // Whole-galaxy overview (distance 247): no black dot, no shadow, no inner cut
        cam.position.set(0, 140, 204);
        layer.update({
          elapsed: 1,
          dt: 0.016,
          camera: cam,
          scaleMode: 'milky-way',
          opacity: 1,
          selectedGalaxyId: null,
          selectedLandmarkId: null,
          selectedBlackHoleId: null,
          selectedCosmicWebId: null,
          hoveredGalaxyId: null,
          hoveredLandmarkId: null,
          hoveredBlackHoleId: null,
          hoveredCosmicWebId: null,
          visibleGalaxyIds: null,
          visibleCosmicWebIds: null,
          showDistanceRings: true,
          showDropStems: true,
          showGroupFilaments: true,
          showArmLabels: true,
          showBlackHoles: true,
          showGalacticStructures: true,
          showGammaXrayBubbles: false,
          showCosmicFlows: true,
          showCosmicVoids: true,
          rotateGalaxies: false,
          rotationSpeed: 1,
        });

        const farShadow = layer.getSgrAShadowState();
        expect(farShadow.shadowOpacity).toBe(0);
        expect(farShadow.markerOpacity).toBe(0);
        expect(farShadow.innerCut).toBe(0);

        // Close-up on Sgr A* (distance ~25): shadow fully opaque black
        cam.position.set(0, 8, 24);
        layer.update({
          elapsed: 2,
          dt: 0.016,
          camera: cam,
          scaleMode: 'milky-way',
          opacity: 1,
          selectedGalaxyId: null,
          selectedLandmarkId: null,
          selectedBlackHoleId: 'bh-sgr-a',
          selectedCosmicWebId: null,
          hoveredGalaxyId: null,
          hoveredLandmarkId: null,
          hoveredBlackHoleId: null,
          hoveredCosmicWebId: null,
          visibleGalaxyIds: null,
          visibleCosmicWebIds: null,
          showDistanceRings: true,
          showDropStems: true,
          showGroupFilaments: true,
          showArmLabels: true,
          showBlackHoles: true,
          showGalacticStructures: true,
          showGammaXrayBubbles: false,
          showCosmicFlows: true,
          showCosmicVoids: true,
          rotateGalaxies: false,
          rotationSpeed: 1,
        });

        const closeShadow = layer.getSgrAShadowState();
        expect(closeShadow.shadowOpacity).toBe(1);
        expect(closeShadow.innerCut).toBeGreaterThan(0.95);
        layer.dispose();
      });
    });

    it('keeps Fermi and eROSITA bubbles as very faint outlines at every zoom by default, and reveals false colour when toggled on', () => {
      expect(DEFAULT_GALAXY_LAYER_OPTIONS.showGammaXrayBubbles).toBe(false);

      withStubbedCanvasDocument(() => {
        const layer = buildGalacticLayer();
        const cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 5000);

        const updateAt = (dist: number, showGammaXrayBubbles: boolean) => {
          cam.position.set(0, dist * 0.45, dist * 0.89);
          layer.update({
            elapsed: 1,
            dt: 0.016,
            camera: cam,
            scaleMode: 'milky-way',
            opacity: 1,
            selectedGalaxyId: null,
            selectedLandmarkId: null,
            selectedBlackHoleId: null,
            selectedCosmicWebId: null,
            hoveredGalaxyId: null,
            hoveredLandmarkId: null,
            hoveredBlackHoleId: null,
            hoveredCosmicWebId: null,
            visibleGalaxyIds: null,
            visibleCosmicWebIds: null,
            showDistanceRings: true,
            showDropStems: true,
            showGroupFilaments: true,
            showArmLabels: true,
            showBlackHoles: true,
            showGalacticStructures: true,
            showGammaXrayBubbles,
            showCosmicFlows: true,
            showCosmicVoids: true,
            rotateGalaxies: false,
            rotationSpeed: 1,
          });
          return layer.getGalacticBubbleRenderState();
        };

        // Default view: faint outline only (zero interior fill, effectiveOpacity < 0.08) at close, mid, and far zooms
        for (const dist of [40, 125, 247]) {
          const st = updateAt(dist, false);
          expect(st.gammaXrayView).toBe(false);
          expect(st.fermiInteriorFill).toBe(0);
          expect(st.erositaInteriorFill).toBe(0);
          expect(st.fermiEffectiveOpacity).toBeLessThan(0.08);
          expect(st.erositaEffectiveOpacity).toBeLessThan(0.08);
        }

        // False-colour Gamma/X-ray view enabled: bubbles become clearly tinted
        const fcState = updateAt(247, true);
        expect(fcState.gammaXrayView).toBe(true);
        expect(fcState.fermiEffectiveOpacity).toBeGreaterThan(0.2);
        expect(fcState.erositaEffectiveOpacity).toBeGreaterThan(0.15);
        expect(fcState.fermiInteriorFill).toBeGreaterThan(0);
        expect(fcState.erositaInteriorFill).toBeGreaterThan(0);

        layer.dispose();
      });
    });
  });

  describe('3. Shared corner-bracket selection & hover markers', () => {
    it('fades from full strength to 30% over 3 seconds and restores on hover', () => {
      expect(SELECTION_BRACKET_FADE_DURATION_SEC).toBe(3.0);
      expect(SELECTION_BRACKET_RESTING_OPACITY_RATIO).toBe(0.3);
      expect(SELECTION_BRACKET_COLOR_HEX).toBe('#bef264');

      expect(
        computeSelectionBracketOpacity({ elapsedSinceSelectSec: 0, isHovered: false, layerOpacity: 1 })
      ).toBeCloseTo(1.0, 5);
      expect(
        computeSelectionBracketOpacity({ elapsedSinceSelectSec: 2.5, isHovered: false, layerOpacity: 1 })
      ).toBeGreaterThan(0.3);
      expect(
        computeSelectionBracketOpacity({ elapsedSinceSelectSec: 2.5, isHovered: false, layerOpacity: 1 })
      ).toBeLessThan(1.0);
      expect(
        computeSelectionBracketOpacity({ elapsedSinceSelectSec: 3.0, isHovered: false, layerOpacity: 1 })
      ).toBeCloseTo(0.3, 5);
      expect(
        computeSelectionBracketOpacity({ elapsedSinceSelectSec: 10.0, isHovered: false, layerOpacity: 1 })
      ).toBeCloseTo(0.3, 5);
      // Hover brings it right back to full strength
      expect(
        computeSelectionBracketOpacity({ elapsedSinceSelectSec: 10.0, isHovered: true, layerOpacity: 1 })
      ).toBeCloseTo(1.0, 5);
    });

    it('uses thicker brackets in WebXR (>= 4 mm at 1 m viewing distance)', () => {
      const desktopStroke = computeBracketStrokeWidthWorld({
        radiusScene: 0.03,
        distanceToCamera: 1.0,
        isXr: false,
      });
      const xrStroke = computeBracketStrokeWidthWorld({
        radiusScene: 0.03,
        distanceToCamera: 1.0,
        isXr: true,
      });
      expect(xrStroke).toBeGreaterThanOrEqual(SELECTION_BRACKET_XR_MIN_ANGULAR_WIDTH);
      expect(xrStroke).toBeGreaterThan(desktopStroke);

      const marker = createSelectionBracketMarker({ baseRadius: 2.0, name: 'test-brackets' });
      expect(marker.mesh.userData.selectionMarkerKind).toBe('corner-brackets');
      expect(marker.mesh.userData.usesSharedGeometry).toBe(true);
      expect(marker.mesh.geometry.getAttribute('position')?.count ?? 0).toBe(0);
      const cam = new THREE.PerspectiveCamera(50, 1, 0.1, 1000);
      cam.position.set(0, 0, 10);
      marker.mesh.visible = true;
      marker.updateFrame({
        camera: cam,
        radiusScene: 2.0,
        elapsedSinceSelectSec: 4.0,
        isHovered: false,
        isXr: false,
      });
      expect(marker.mesh.visible).toBe(false);
      expect(marker.material.opacity).toBe(0);
      expect(marker.material.visible).toBe(false);
      marker.updateFrame({
        camera: cam,
        radiusScene: 2.0,
        elapsedSinceSelectSec: 4.0,
        isHovered: true,
        isXr: true,
      });
      expect(marker.mesh.visible).toBe(false);
      expect(marker.material.opacity).toBe(0);
      expect(marker.material.visible).toBe(false);
      marker.dispose();
    });

    it('uses createSelectionBracketMarker across all selection marker modules and adds legend line to Help modal', () => {
      const modules = [
        'src/three/galacticLayer.ts',
        'src/three/celestialModels.ts',
        'src/three/customSmallBodiesOverlay.ts',
        'src/three/starClusterLayer.ts',
        'src/components/OrreryViewport.tsx',
      ];
      for (const rel of modules) {
        const src = fs.readFileSync(path.join(ROOT_DIR, rel), 'utf8');
        expect(src).toContain('createSelectionBracketMarker');
      }

      const helpSrc = fs.readFileSync(
        path.join(ROOT_DIR, 'src/components/KeyboardShortcutsModal.tsx'),
        'utf8'
      );
      expect(helpSrc).toContain('Corner brackets show what you selected.');
    });
  });

  describe('4. On-demand 2K Solar System Scope planet maps (Jupiter, Saturn, Neptune, Mars)', () => {
    it('resolves local-only SSC 2K paths with no proxy fallback and leaves Earth, Venus, and Moon untouched', () => {
      expect(SSC_OPTIONAL_PLANET_MAP_KEYS).toEqual(['jupiter', 'saturn', 'neptune', 'mars']);

      for (const key of SSC_OPTIONAL_PLANET_MAP_KEYS) {
        expect(isOptionalSscPlanetMapBody(key)).toBe(true);
        const resolved = resolveOptionalSscPlanetMapUrl(key);
        expect(resolved).toEqual({
          primaryUrl: `/textures/ssc/2k_${key}.jpg`,
          fallbackUrl: null,
        });
        expect(SSC_OPTIONAL_PLANET_MAPS[key].localPath).toBe(`/textures/ssc/2k_${key}.jpg`);
      }

      // Earth, Venus, and Moon (Luna) MUST NOT be touched
      expect(resolveOptionalSscPlanetMapUrl('earth')).toBeNull();
      expect(resolveOptionalSscPlanetMapUrl('venus')).toBeNull();
      expect(resolveOptionalSscPlanetMapUrl('moon')).toBeNull();
      expect(isOptionalSscPlanetMapBody('earth')).toBe(false);
      expect(isOptionalSscPlanetMapBody('venus')).toBe(false);
      expect(isOptionalSscPlanetMapBody('moon')).toBe(false);
    });

    it('caps anisotropic filtering at device max up to 8 and handles missing optional files gracefully', () => {
      const mgr16 = new PlanetaryAlbedoTextureManager(16);
      expect(mgr16.getDeviceAnisotropyCap8()).toBe(8);
      // Requesting on unsupported bodies returns false immediately
      expect(mgr16.requestHighResSscPlanetMap('earth')).toBe(false);
      expect(mgr16.requestHighResSscPlanetMap('moon')).toBe(false);
      // In Node (no Image constructor), returns false gracefully without throwing and records attempt
      expect(mgr16.requestHighResSscPlanetMap('jupiter')).toBe(false);
      expect(mgr16.hasAttemptedSscPlanetUpgrade('jupiter')).toBe(true);
      expect(mgr16.hasSscPlanetUpgradeLoaded('jupiter')).toBe(false);
      mgr16.dispose();

      const mgr4 = new PlanetaryAlbedoTextureManager(4);
      expect(mgr4.getDeviceAnisotropyCap8()).toBe(4);
      mgr4.dispose();

      const credit = IMAGE_AND_DATA_CREDITS.find(
        (c) => c.id === 'solar-system-scope-2k-planets'
      );
      expect(credit).toBeDefined();
      expect(credit?.license).toBe('CC BY 4.0');
      expect(credit?.credit).toContain('Solar System Scope');
    });
  });

  describe('5. Real NASA asteroid shapes (self-hosted simplified GLBs + card provenance & real sizes)', () => {
    it('ships valid binary GLB files <= 1.5 MB for Eros, Itokawa, and Vesta without removing existing STL shapes', () => {
      const addedGlbs = [
        { id: 'eros' as const, file: 'public/nasa/shapes/eros.glb' },
        { id: 'itokawa' as const, file: 'public/nasa/shapes/itokawa.glb' },
        { id: 'vesta' as const, file: 'public/nasa/shapes/vesta.glb' },
      ];

      for (const item of addedGlbs) {
        const abs = path.join(ROOT_DIR, item.file);
        expect(fs.existsSync(abs)).toBe(true);
        const buf = fs.readFileSync(abs);
        expect(buf.length).toBeGreaterThan(50_000);
        expect(buf.length).toBeLessThanOrEqual(1.5 * 1024 * 1024);
        // Valid glTF 2.0 binary magic ('glTF' = 0x46546C67) and version 2
        expect(buf.readUInt32LE(0)).toBe(0x46546c67);
        expect(buf.readUInt32LE(4)).toBe(2);

        const shape = NASA_ASTEROID_SHAPE_MODELS[item.id];
        const urls = resolveAsteroidShapeUrls(shape);
        expect(urls.primaryUrl).toBe(`/nasa/shapes/${item.id}.glb`);
        expect(urls.fallbackUrl).toMatch(/^\/api\/nasa-3d\//);
      }

      // Existing STL shapes must still exist untouched
      for (const stl of ['bennu.stl', 'kleopatra.stl', 'toutatis.stl']) {
        expect(fs.existsSync(path.join(ROOT_DIR, 'public/nasa/shapes', stl))).toBe(true);
      }
    });

    it('provides exact published real sizes and Shape: NASA shape model (<source>) vs Shape: illustrative labels', () => {
      const expected: Array<{
        query: string;
        id: string;
        realSize: string;
        shapeLine: string;
      }> = [
        {
          query: '101955 Bennu',
          id: 'bennu',
          realSize: '565 × 535 × 508 m',
          shapeLine: 'Shape: NASA shape model (OSIRIS-REx)',
        },
        {
          query: '216 Kleopatra',
          id: 'kleopatra',
          realSize: '~270 km long (dog-bone)',
          shapeLine: 'Shape: NASA shape model (radar and VLT/SPHERE)',
        },
        {
          query: '4179 Toutatis',
          id: 'toutatis',
          realSize: '4.75 × 2.4 × 1.95 km',
          shapeLine: 'Shape: NASA shape model (Goldstone radar, Chang’e 2 flyby)',
        },
        {
          query: '433 Eros',
          id: 'eros',
          realSize: '34.4 × 11.2 × 11.2 km',
          shapeLine: 'Shape: NASA shape model (NEAR Shoemaker)',
        },
        {
          query: '25143 Itokawa',
          id: 'itokawa',
          realSize: '535 × 294 × 209 m',
          shapeLine: 'Shape: NASA shape model (Hayabusa)',
        },
        {
          query: '(4) Vesta',
          id: 'vesta',
          realSize: '573 × 557 × 446 km',
          shapeLine: 'Shape: NASA shape model (Dawn)',
        },
      ];

      for (const row of expected) {
        const shape = matchNasaAsteroidShape(row.query);
        expect(shape?.id).toBe(row.id);
        expect(shape?.realSizeLabel).toBe(row.realSize);
        expect(formatAsteroidShapeLine(shape)).toBe(row.shapeLine);
      }

      // Asteroids without a real shape model must be clearly labelled illustrative
      expect(matchNasaAsteroidShape('(1) Ceres')).toBeNull();
      expect(formatAsteroidShapeLine(null)).toBe('Shape: illustrative');

      const ceresProfile = getBeltAsteroidProfile({
        instanceId: 0,
        systemId: 'solar',
        systemName: 'Solar System',
        starMassSolar: 1,
        sceneRadius: 24,
        innerSceneR: 22,
        outerSceneR: 27,
      });
      expect(ceresProfile.nasaShapeModel).toBeNull();
      expect(formatAsteroidShapeLine(ceresProfile.nasaShapeModel)).toBe('Shape: illustrative');

      const vestaProfile = getBeltAsteroidProfile({
        instanceId: 1,
        systemId: 'solar',
        systemName: 'Solar System',
        starMassSolar: 1,
        sceneRadius: 23.5,
        innerSceneR: 22,
        outerSceneR: 27,
      });
      expect(vestaProfile.nasaShapeModel?.id).toBe('vesta');
      expect(vestaProfile.nasaShapeModel?.realSizeLabel).toBe('573 × 557 × 446 km');
    });
  });
});
