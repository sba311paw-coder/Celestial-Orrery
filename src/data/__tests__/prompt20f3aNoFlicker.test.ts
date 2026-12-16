import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import {
  computeEffectiveCanvasDpr,
  shouldResizeViewport,
} from '../../three/viewportRenderGuard';
import {
  computeBracketViewportFraction,
  createSelectionBracketMarker,
  SELECTION_BRACKET_FOLLOW_FADE_DURATION_SEC,
  SELECTION_BRACKET_MAX_SCREEN_FRACTION,
  shouldHideSelectionBrackets,
  stepSelectionBracketHideFade,
  updateCornerBracketMesh,
} from '../../three/selectionBracketMarker';
import {
  POST_BLOOM_OCCLUDER_LAYER,
  POST_BLOOM_SPACECRAFT_LAYER,
  PostBloomSpacecraftPass,
  shouldRenderSpacecraftPostBloom,
} from '../../three/postBloomSpacecraftPass';

const ROOT_DIR = process.cwd();

describe('Prompt 20f3a: No single-frame dark flashes, clean follow brackets, post-bloom close-up craft', () => {
  describe('1. Single-frame flash prevention & resize guards', () => {
    it('does not call resize when container size and DPR are unchanged, and respects WebXR', () => {
      expect(
        shouldResizeViewport({
          nextWidth: 1280,
          nextHeight: 800,
          nextDpr: 2,
          prevWidth: 1280,
          prevHeight: 800,
          prevDpr: 2,
          isXrPresenting: false,
        })
      ).toBe(false);

      // Genuine width/height resize triggers update
      expect(
        shouldResizeViewport({
          nextWidth: 1281,
          nextHeight: 800,
          nextDpr: 2,
          prevWidth: 1280,
          prevHeight: 800,
          prevDpr: 2,
          isXrPresenting: false,
        })
      ).toBe(true);

      // Moving window from 1x monitor to 2x HiDPI monitor triggers update
      expect(
        shouldResizeViewport({
          nextWidth: 1280,
          nextHeight: 800,
          nextDpr: 2,
          prevWidth: 1280,
          prevHeight: 800,
          prevDpr: 1,
          isXrPresenting: false,
        })
      ).toBe(true);

      // Never resizes while WebXR is presenting
      expect(
        shouldResizeViewport({
          nextWidth: 1440,
          nextHeight: 900,
          nextDpr: 2,
          prevWidth: 1280,
          prevHeight: 800,
          prevDpr: 2,
          isXrPresenting: true,
        })
      ).toBe(false);

      expect(computeEffectiveCanvasDpr(false, 2.5)).toBe(2);
      expect(computeEffectiveCanvasDpr(false, 1)).toBe(1);
      expect(computeEffectiveCanvasDpr(true, 2)).toBe(1);
    });

    it('removes CSS backdrop-filter overlays over the WebGL canvas to avoid CoreAnimation/Metal tile flashes', () => {
      const css = fs.readFileSync(path.join(ROOT_DIR, 'src/index.css'), 'utf8');
      expect(css).not.toMatch(/(?:-webkit-)?backdrop-filter\s*:/i);
      const closeApproaches = fs.readFileSync(
        path.join(ROOT_DIR, 'src/components/CloseApproachesPanel.tsx'),
        'utf8'
      );
      expect(closeApproaches).not.toMatch(/backdrop-blur/);
    });

    it('guards OrreryViewport onResize and restores default framebuffer target after composer render', () => {
      const viewportSrc = fs.readFileSync(
        path.join(ROOT_DIR, 'src/components/OrreryViewport.tsx'),
        'utf8'
      );
      expect(viewportSrc).toContain('shouldResizeViewport({');
      expect(viewportSrc).toContain('computeEffectiveCanvasDpr(');
      expect(viewportSrc).toContain('postBloomSpacecraftPass?.prepareBeforeComposer()');
      expect(viewportSrc).toContain('postBloomSpacecraftPass?.restoreAfterComposer()');
      expect(viewportSrc).toContain('renderer.setRenderTarget(null)');
    });
  });

  describe('2. Clean follow view — corner brackets (0.3 s fade)', () => {
    it('keeps brackets visible for normal distant non-followed selections', () => {
      const marker = createSelectionBracketMarker({ baseRadius: 1.0, name: 'distant-planet' });
      marker.mesh.visible = true;
      const cam = new THREE.PerspectiveCamera(48, 16 / 9, 0.1, 1000);
      cam.position.set(0, 0, 40);
      cam.updateProjectionMatrix();

      const frac = computeBracketViewportFraction({
        camera: cam,
        distanceToCamera: 40,
        radiusScene: 1.0,
      });
      expect(frac).toBeLessThan(SELECTION_BRACKET_MAX_SCREEN_FRACTION);
      expect(
        shouldHideSelectionBrackets({
          isFollowing: false,
          screenFraction: frac,
          hoverOnly: false,
        })
      ).toBe(false);

      for (let i = 0; i < 30; i++) {
        marker.updateFrame({
          camera: cam,
          radiusScene: 1.0,
          elapsedSinceSelectSec: 0.5 + i * 0.016,
          isFollowing: false,
          dt: 0.016,
        });
      }
      expect(marker.mesh.visible).toBe(true);
      expect(marker.material.opacity).toBeCloseTo(0.94, 3);
      marker.dispose();
    });

    it('fades corner brackets smoothly to invisible over 0.3 s while following an object', () => {
      const marker = createSelectionBracketMarker({ baseRadius: 1.0, name: 'followed-planet' });
      marker.mesh.visible = true;
      const cam = new THREE.PerspectiveCamera(48, 16 / 9, 0.1, 1000);
      cam.position.set(0, 0, 40);
      cam.updateProjectionMatrix();

      // Halfway through 0.3 s fade -> roughly half opacity, still fading
      marker.updateFrame({
        camera: cam,
        radiusScene: 1.0,
        elapsedSinceSelectSec: 0.5,
        isFollowing: true,
        dt: SELECTION_BRACKET_FOLLOW_FADE_DURATION_SEC * 0.5,
      });
      expect(marker.material.opacity).toBeCloseTo(0.94 * 0.5, 3);
      expect(marker.mesh.visible).toBe(true);

      // Completes 0.3 s fade -> opacity 0 and mesh hidden
      marker.updateFrame({
        camera: cam,
        radiusScene: 1.0,
        elapsedSinceSelectSec: 0.65,
        isFollowing: true,
        dt: SELECTION_BRACKET_FOLLOW_FADE_DURATION_SEC * 0.5,
      });
      expect(marker.material.opacity).toBe(0);
      expect(marker.mesh.visible).toBe(false);
      marker.dispose();
    });

    it('hides corner brackets over 0.3 s when object is close enough to exceed ~1/4 screen span', () => {
      const marker = createSelectionBracketMarker({ baseRadius: 2.0, name: 'closeup-planet' });
      marker.mesh.visible = true;
      const cam = new THREE.PerspectiveCamera(48, 16 / 9, 0.1, 1000);
      cam.position.set(0, 0, 8);
      cam.updateProjectionMatrix();

      const frac = computeBracketViewportFraction({
        camera: cam,
        distanceToCamera: 8,
        radiusScene: 2.0,
      });
      expect(frac).toBeGreaterThan(SELECTION_BRACKET_MAX_SCREEN_FRACTION);

      // Even with isFollowing: false, close-up > ~1/4 screen triggers 0.3 s fade out
      updateCornerBracketMesh(marker.mesh, {
        camera: cam,
        radiusScene: 2.0,
        elapsedSinceSelectSec: 0.2,
        isFollowing: false,
        dt: 0.15,
      });
      expect(marker.material.opacity).toBeCloseTo(0.94 * 0.5, 3);

      updateCornerBracketMesh(marker.mesh, {
        camera: cam,
        radiusScene: 2.0,
        elapsedSinceSelectSec: 0.35,
        isFollowing: false,
        dt: 0.15,
      });
      expect(marker.material.opacity).toBe(0);
      expect(marker.mesh.visible).toBe(false);

      // Selecting a fresh distant target resets the fade cleanly to full strength
      expect(stepSelectionBracketHideFade(0, false, 0.3)).toBe(1);
      marker.mesh.visible = true;
      cam.position.set(0, 0, 60);
      updateCornerBracketMesh(marker.mesh, {
        camera: cam,
        radiusScene: 1.0,
        elapsedSinceSelectSec: 0.01,
        isFollowing: false,
        dt: 0.016,
      });
      expect(marker.material.opacity).toBeCloseTo(0.94, 3);
      marker.dispose();
    });
  });

  describe('3. Post-bloom close-up spacecraft pass', () => {
    it('activates only for close-up followed spacecraft and leaves distant Sun view untouched', () => {
      expect(
        shouldRenderSpacecraftPostBloom({
          selectedCraftId: 'hubble',
          followMode: 'craft',
          cameraDistanceScene: 2.4,
          craftRadiusScene: 0.45,
          isRealSizeActive: false,
          isInteriorDiveActive: false,
          isXrPresenting: false,
          isGalaxyView: false,
          isStarClusterView: false,
        })
      ).toBe(true);

      // Parker Solar Probe followed close to the Sun also uses post-bloom isolation
      expect(
        shouldRenderSpacecraftPostBloom({
          selectedCraftId: 'parker-solar-probe',
          followMode: 'craft',
          cameraDistanceScene: 2.1,
          craftRadiusScene: 0.4,
          isRealSizeActive: false,
          isInteriorDiveActive: false,
          isXrPresenting: false,
          isGalaxyView: false,
          isStarClusterView: false,
        })
      ).toBe(true);

      // Overview / distant camera leaves normal scene + Sun bloom untouched
      expect(
        shouldRenderSpacecraftPostBloom({
          selectedCraftId: null,
          followMode: null,
          cameraDistanceScene: 45,
          craftRadiusScene: 0.45,
          isRealSizeActive: false,
          isInteriorDiveActive: false,
          isXrPresenting: false,
          isGalaxyView: false,
          isStarClusterView: false,
        })
      ).toBe(false);

      // Parent-planet follow (after Restore speed) keeps normal scene rendering
      expect(
        shouldRenderSpacecraftPostBloom({
          selectedCraftId: 'hubble',
          followMode: 'parent-planet',
          cameraDistanceScene: 8,
          craftRadiusScene: 0.45,
          isRealSizeActive: false,
          isInteriorDiveActive: false,
          isXrPresenting: false,
          isGalaxyView: false,
          isStarClusterView: false,
        })
      ).toBe(false);

      // WebXR keeps normal stereo rendering for both eyes
      expect(
        shouldRenderSpacecraftPostBloom({
          selectedCraftId: 'hubble',
          followMode: 'craft',
          cameraDistanceScene: 2.4,
          craftRadiusScene: 0.45,
          isRealSizeActive: false,
          isInteriorDiveActive: false,
          isXrPresenting: true,
          isGalaxyView: false,
          isStarClusterView: false,
        })
      ).toBe(false);
    });

    it('renders depth occluders and craft meshes post-bloom once per frame while preserving scene state', () => {
      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x05070d);
      const camera = new THREE.PerspectiveCamera(48, 16 / 9, 0.1, 1000);

      const sunLight = new THREE.PointLight(0xffffff, 2);
      scene.add(sunLight);

      const earthMesh = new THREE.Mesh(
        new THREE.SphereGeometry(1, 8, 8),
        new THREE.MeshStandardMaterial()
      );
      scene.add(earthMesh);

      const hubbleRoot = new THREE.Group();
      const hubbleMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.4, 0.4, 0.8),
        new THREE.MeshStandardMaterial()
      );
      hubbleRoot.add(hubbleMesh);
      scene.add(hubbleRoot);

      const pass = new PostBloomSpacecraftPass(scene, camera);
      pass.setTarget({
        craftMeshRoot: hubbleRoot,
        occluderMeshes: [earthMesh],
      });

      expect(pass.enabled).toBe(true);
      pass.prepareBeforeComposer();
      expect(hubbleRoot.visible).toBe(false); // Skipped by main RenderPass + BloomPass + FlarePass

      const renderLayerHistory: number[] = [];
      const mockRenderer = {
        autoClear: true,
        setRenderTarget: vi.fn(),
        clearDepth: vi.fn(),
        render: vi.fn(() => {
          renderLayerHistory.push(camera.layers.mask);
          expect(mockRenderer.autoClear).toBe(false);
          expect(scene.background).toBeNull();
        }),
      } as unknown as THREE.WebGLRenderer;

      const writeBuf = new THREE.WebGLRenderTarget(128, 128);
      const readBuf = new THREE.WebGLRenderTarget(128, 128);

      pass.render(mockRenderer, writeBuf, readBuf);

      // Restore craft visibility immediately when pass renders
      expect(hubbleRoot.visible).toBe(true);
      // Renders occluder depth pass (layer 3) then craft beauty pass (layer 2)
      expect(mockRenderer.clearDepth).toHaveBeenCalledTimes(1);
      expect(renderLayerHistory).toEqual([
        1 << POST_BLOOM_OCCLUDER_LAYER,
        1 << POST_BLOOM_SPACECRAFT_LAYER,
      ]);

      // All masks, background, overrideMaterial, and autoClear restored cleanly
      expect(camera.layers.mask).toBe(1);
      expect(earthMesh.layers.mask).toBe(1);
      expect(hubbleMesh.layers.mask).toBe(1);
      expect(sunLight.layers.mask).toBe(1);
      expect(scene.background).toBeInstanceOf(THREE.Color);
      expect(scene.overrideMaterial).toBeNull();
      expect(mockRenderer.autoClear).toBe(true);

      pass.restoreAfterComposer();
      expect(hubbleRoot.visible).toBe(true);

      pass.dispose();
      writeBuf.dispose();
      readBuf.dispose();
      earthMesh.geometry.dispose();
      (earthMesh.material as THREE.Material).dispose();
      hubbleMesh.geometry.dispose();
      (hubbleMesh.material as THREE.Material).dispose();
    });
  });
});
