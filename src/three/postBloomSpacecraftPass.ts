/**
 * Post-Bloom Close-Up Spacecraft Pass
 *
 * When a user follows a spacecraft up close (e.g., Hubble, Parker Solar Probe, JWST,
 * Roman, DSCOVR, TESS, Kepler, Juno, Cassini), drawing its metallic/solar meshes inside
 * the main RenderPass exposes it to UnrealBloomPass and StellarLensFlarePass halos,
 * washing out fine surface detail into a pale ghost.
 *
 * This pass renders ONLY the followed close-up spacecraft (after UnrealBloomPass,
 * StellarLensFlarePass, and HighSpeedStreakPass, and right BEFORE OutputPass) with:
 * - Depth-only pre-pass for nearby planetary/stellar/ring occluders so Earth, Jupiter,
 *   Saturn's rings, or the Sun still cleanly occlude the craft when behind them.
 * - Full scene lights (sunlight, ambient, hemisphere, rim, local craft fill) and PMREM
 *   environment preserved in linear HDR so OutputPass applies identical ACESFilmic + sRGB
 *   tone mapping as the rest of the scene.
 * - Complete no-op when zoomed out or when no close-up craft is followed, leaving the Sun's
 *   distant bloom and lens flare completely untouched.
 */

import * as THREE from 'three';
import { Pass } from 'three/addons/postprocessing/Pass.js';
import type { NasaSpacecraftId } from '../data/nasa3dResources';
import type { SpacecraftFollowMode } from './spacecraftPicking';

export const POST_BLOOM_SPACECRAFT_LAYER = 2;
export const POST_BLOOM_OCCLUDER_LAYER = 3;

export interface ShouldRenderSpacecraftPostBloomParams {
  selectedCraftId: NasaSpacecraftId | null;
  followMode: SpacecraftFollowMode | null;
  cameraDistanceScene: number;
  craftRadiusScene: number;
  isRealSizeActive: boolean;
  isInteriorDiveActive: boolean;
  isXrPresenting: boolean;
  isGalaxyView: boolean;
  isStarClusterView: boolean;
  /** Previous frame state for distance hysteresis so orbiting near cutoff does not toggle. */
  wasActive?: boolean;
}

export function shouldRenderSpacecraftPostBloom({
  selectedCraftId,
  followMode,
  cameraDistanceScene,
  craftRadiusScene,
  isRealSizeActive,
  isInteriorDiveActive,
  isXrPresenting,
  isGalaxyView,
  isStarClusterView,
  wasActive = false,
}: ShouldRenderSpacecraftPostBloomParams): boolean {
  if (!selectedCraftId) return false;
  if (
    isRealSizeActive ||
    isInteriorDiveActive ||
    isXrPresenting ||
    isGalaxyView ||
    isStarClusterView
  ) {
    return false;
  }
  if (followMode !== 'craft') return false;
  if (!Number.isFinite(cameraDistanceScene) || cameraDistanceScene <= 0) return false;
  const maxFollowDist = Math.max(5.5, Math.max(0.2, craftRadiusScene) * 28);
  const cutoffDist = wasActive ? maxFollowDist * 1.12 : maxFollowDist;
  return cameraDistanceScene <= cutoffDist;
}

export interface PostBloomSpacecraftTarget {
  craftMeshRoot: THREE.Object3D | null;
  occluderMeshes: ReadonlyArray<THREE.Object3D>;
}

export class PostBloomSpacecraftPass extends Pass {
  public scene: THREE.Scene;
  public camera: THREE.Camera;

  private craftMeshRoot: THREE.Object3D | null = null;
  private occluderMeshes: THREE.Object3D[] = [];
  private readonly depthOnlyMaterial: THREE.MeshBasicMaterial;
  private readonly savedLayerMasks = new Map<THREE.Object3D, number>();
  private readonly enabledLights: Array<{ light: THREE.Light; prevMask: number }> = [];
  private hiddenForMainPass = false;
  private savedMeshRootVis = true;

  constructor(scene: THREE.Scene, camera: THREE.Camera) {
    super();
    this.scene = scene;
    this.camera = camera;
    this.needsSwap = false;
    this.enabled = false;
    this.depthOnlyMaterial = new THREE.MeshBasicMaterial({
      color: 0x000000,
      colorWrite: false,
      depthWrite: true,
      depthTest: true,
      fog: false,
    });
  }

  public setTarget(target: PostBloomSpacecraftTarget | null): void {
    const nextRoot = target?.craftMeshRoot ?? null;
    if (this.hiddenForMainPass && this.craftMeshRoot && this.craftMeshRoot !== nextRoot) {
      this.restoreAfterComposer();
    }
    if (!target || !nextRoot) {
      this.craftMeshRoot = null;
      this.occluderMeshes.length = 0;
      this.enabled = false;
      return;
    }
    this.craftMeshRoot = nextRoot;
    this.occluderMeshes.length = 0;
    for (let i = 0; i < target.occluderMeshes.length; i++) {
      const m = target.occluderMeshes[i];
      if (m) this.occluderMeshes.push(m);
    }
    this.enabled = true;
  }

  /**
   * Call right before `composer.render()` so the main RenderPass + UnrealBloomPass +
   * StellarLensFlarePass skip the close-up craft without moving scene graph parents.
   */
  public prepareBeforeComposer(): void {
    this.hiddenForMainPass = false;
    if (!this.enabled || !this.craftMeshRoot) return;
    this.savedMeshRootVis = this.craftMeshRoot.visible;
    if (this.savedMeshRootVis) {
      this.craftMeshRoot.visible = false;
      this.hiddenForMainPass = true;
    } else {
      this.enabled = false;
    }
  }

  /**
   * Always call in a `finally` block right after `composer.render()` so visibility is
   * guaranteed restored even if rendering aborts.
   */
  public restoreAfterComposer(): void {
    if (this.hiddenForMainPass && this.craftMeshRoot) {
      this.craftMeshRoot.visible = this.savedMeshRootVis;
      this.hiddenForMainPass = false;
    }
  }

  public override render(
    renderer: THREE.WebGLRenderer,
    _writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget
  ): void {
    if (!this.enabled || !this.craftMeshRoot) return;

    const oldAutoClear = renderer.autoClear;
    const oldBackground = this.scene.background;
    const oldOverrideMaterial = this.scene.overrideMaterial;
    const oldCameraMask = this.camera.layers.mask;
    const oldRenderTarget =
      typeof renderer.getRenderTarget === 'function' ? renderer.getRenderTarget() : null;
    const oldShadowMapAutoUpdate = renderer.shadowMap ? renderer.shadowMap.autoUpdate : true;

    this.savedLayerMasks.clear();
    this.enabledLights.length = 0;

    // Restore craft visibility now that bloom & lens-flare passes are complete
    this.restoreAfterComposer();
    if (!this.craftMeshRoot.visible) return;

    try {
      renderer.autoClear = false;
      if (renderer.shadowMap) {
        renderer.shadowMap.autoUpdate = false;
      }
      this.scene.background = null;

      // Render into readBuffer so OutputPass tone-maps & writes it to screen
      renderer.setRenderTarget(this.renderToScreen ? null : readBuffer);
      renderer.clearDepth();

      // 1. Depth-only occlusion pass for nearby planets, moons, rings, and the Sun
      if (this.occluderMeshes.length > 0) {
        let occCount = 0;
        for (let i = 0; i < this.occluderMeshes.length; i++) {
          const obj = this.occluderMeshes[i];
          if (!obj.visible) continue;
          this.savedLayerMasks.set(obj, obj.layers.mask);
          obj.layers.set(POST_BLOOM_OCCLUDER_LAYER);
          occCount++;
        }
        if (occCount > 0) {
          this.scene.overrideMaterial = this.depthOnlyMaterial;
          this.camera.layers.set(POST_BLOOM_OCCLUDER_LAYER);
          renderer.render(this.scene, this.camera);
          this.scene.overrideMaterial = oldOverrideMaterial;
        }
        this.savedLayerMasks.forEach((mask, obj) => {
          obj.layers.mask = mask;
        });
        this.savedLayerMasks.clear();
      }

      // 2. Collect craft meshes onto layer 2 and temporarily allow all scene lights to illuminate layer 2
      let craftMeshCount = 0;
      this.craftMeshRoot.traverse((obj) => {
        if (obj instanceof THREE.Light) {
          this.enabledLights.push({ light: obj, prevMask: obj.layers.mask });
          obj.layers.enable(POST_BLOOM_SPACECRAFT_LAYER);
        } else if (obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.Points) {
          this.savedLayerMasks.set(obj, obj.layers.mask);
          obj.layers.set(POST_BLOOM_SPACECRAFT_LAYER);
          craftMeshCount++;
        }
      });

      if (craftMeshCount > 0) {
        this.scene.traverse((obj) => {
          if (obj instanceof THREE.Light && obj.visible) {
            // Avoid double-tracking lights already inside craftMeshRoot
            let found = false;
            for (let i = 0; i < this.enabledLights.length; i++) {
              if (this.enabledLights[i].light === obj) {
                found = true;
                break;
              }
            }
            if (!found) {
              this.enabledLights.push({ light: obj, prevMask: obj.layers.mask });
              obj.layers.enable(POST_BLOOM_SPACECRAFT_LAYER);
            }
          }
        });

        this.camera.layers.set(POST_BLOOM_SPACECRAFT_LAYER);
        renderer.render(this.scene, this.camera);
      }
    } finally {
      this.savedLayerMasks.forEach((mask, obj) => {
        obj.layers.mask = mask;
      });
      this.savedLayerMasks.clear();

      for (let i = 0; i < this.enabledLights.length; i++) {
        const entry = this.enabledLights[i];
        entry.light.layers.mask = entry.prevMask;
      }
      this.enabledLights.length = 0;

      this.camera.layers.mask = oldCameraMask;
      this.scene.background = oldBackground;
      this.scene.overrideMaterial = oldOverrideMaterial;
      renderer.autoClear = oldAutoClear;
      if (renderer.shadowMap) {
        renderer.shadowMap.autoUpdate = oldShadowMapAutoUpdate;
      }
      if (typeof renderer.getRenderTarget === 'function') {
        renderer.setRenderTarget(oldRenderTarget);
      }
      this.restoreAfterComposer();
    }
  }

  public override dispose(): void {
    this.depthOnlyMaterial.dispose();
    super.dispose();
  }
}
