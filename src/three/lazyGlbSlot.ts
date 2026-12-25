/**
 * iPhone app: a NASA 3D model that is loaded only when the user opens its object and is disposed
 * again when it is no longer focused and off screen. The website does not use this class.
 */
import * as THREE from 'three';
import { APP_MODEL_MIN_ON_SCREEN_PX } from '../native/appMemory';
import {
  loadNormalizedGlbModel,
  releaseNormalizedGlbModel,
  type AssetUrlInput,
  type NormalizedGlbOptions,
} from './nasaAssetLoader';

export interface LazyGlbSlotHooks {
  attach: (model: THREE.Group) => void;
  detach: (model: THREE.Group) => void;
}

const _ndc = new THREE.Vector3();

/** Whether a sphere is inside the view and at least APP_MODEL_MIN_ON_SCREEN_PX across. */
export function modelScreenState(
  worldPos: THREE.Vector3,
  radiusScene: number,
  camera: THREE.Camera,
  viewportHeightPx: number
): { onScreen: boolean; diameterPx: number } {
  const persp = camera as THREE.PerspectiveCamera;
  const dist = Math.max(1e-6, camera.position.distanceTo(worldPos));
  const fovRad = THREE.MathUtils.degToRad(persp.fov ?? 50);
  const diameterPx = ((2 * radiusScene) / (2 * dist * Math.tan(fovRad / 2))) * viewportHeightPx;
  _ndc.copy(worldPos).project(camera);
  const inView = _ndc.z < 1 && Math.abs(_ndc.x) <= 1.15 && Math.abs(_ndc.y) <= 1.15;
  return { onScreen: inView && diameterPx >= APP_MODEL_MIN_ON_SCREEN_PX, diameterPx };
}

export function viewportHeight(): number {
  return typeof window !== 'undefined' && window.innerHeight > 0 ? window.innerHeight : 800;
}

export class LazyGlbSlot {
  private model: THREE.Group | null = null;
  private loading = false;
  private disposed = false;
  private wanted = false;

  constructor(
    private readonly urls: AssetUrlInput,
    private readonly options: NormalizedGlbOptions,
    private readonly hooks: LazyGlbSlotHooks
  ) {}

  get loadedModel(): THREE.Group | null {
    return this.model;
  }

  get isLoading(): boolean {
    return this.loading;
  }

  /**
   * Call every frame. `opened`: the user has this object focused or selected (the only reason to
   * load). `onScreen`: it is in view. An unopened, off-screen model is released.
   */
  sync(opened: boolean, onScreen: boolean): void {
    if (this.disposed) return;
    this.wanted = opened || onScreen;
    if (opened && !this.model && !this.loading) {
      this.start();
    } else if (!this.wanted && this.model) {
      this.release();
    }
  }

  private start(): void {
    this.loading = true;
    void loadNormalizedGlbModel(this.urls, this.options)
      .then((model) => {
        this.loading = false;
        if (!model) return;
        // The user moved on while it loaded: give it straight back, leaving nothing half-built.
        if (this.disposed || !this.wanted) {
          releaseNormalizedGlbModel(model);
          return;
        }
        this.model = model;
        this.hooks.attach(model);
      })
      .catch(() => {
        this.loading = false;
      });
  }

  release(): void {
    const model = this.model;
    if (!model) return;
    this.model = null;
    this.hooks.detach(model);
    releaseNormalizedGlbModel(model);
  }

  dispose(): void {
    this.disposed = true;
    this.release();
  }
}
