import * as THREE from 'three';
import { CelestialBodyData, MoonSpec, StarSystemData } from '../data/systems';

export type XrSessionModeChoice = 'immersive-vr' | 'immersive-ar';

export interface XrCapabilities {
  checked: boolean;
  available: boolean;
  vrSupported: boolean;
  arSupported: boolean;
  reason?: string;
}

export interface XrSessionApi {
  enterXr: (mode: XrSessionModeChoice) => void;
  exitXr: () => Promise<void>;
}

export interface XrControllerRig {
  rig: THREE.Group;
  controllers: [THREE.XRTargetRaySpace, THREE.XRTargetRaySpace];
  rays: [THREE.Line, THREE.Line];
  setControllersVisible: (visible: boolean) => void;
  dispose: () => void;
}

export interface XrAnchorParams {
  system: StarSystemData;
  mode: XrSessionModeChoice;
  isLocalFloor: boolean;
  focusedPlanet: { data: CelestialBodyData; worldPos: THREE.Vector3; hasRings: boolean } | null;
  focusedMoon: { spec: MoonSpec; worldPos: THREE.Vector3 } | null;
  focusedStar: CelestialBodyData | null;
  focusedParallaxStar?: { id: string; worldPos: THREE.Vector3 } | null;
}

export interface XrNavigationState {
  activeMode: XrSessionModeChoice | null;
  isLocalFloor: boolean;
  rigScale: number;
  yawRad: number;
  /** Un-yawed offset from current target anchor in scene units */
  localOffset: THREE.Vector3;
  lastFocusKey: string;
}

// Pre-allocated scratch math helpers (Zero GC in XR frame loop)
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _rayQuat = new THREE.Quaternion();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _targetAnchor = new THREE.Vector3();
const _rotatedOffset = new THREE.Vector3();

function getNavigatorXr(): XRSystem | null {
  if (typeof navigator === 'undefined') return null;
  const nav = navigator as Navigator & { xr?: XRSystem };
  return nav.xr ?? null;
}

export async function probeXrCapabilities(): Promise<XrCapabilities> {
  const xr = getNavigatorXr();
  if (!xr || typeof xr.isSessionSupported !== 'function') {
    return {
      checked: true,
      available: false,
      vrSupported: false,
      arSupported: false,
      reason: 'WebXR is unavailable in this browser or context.',
    };
  }

  try {
    const [vrRes, arRes] = await Promise.allSettled([
      xr.isSessionSupported('immersive-vr'),
      xr.isSessionSupported('immersive-ar'),
    ]);
    const vrSupported = vrRes.status === 'fulfilled' && Boolean(vrRes.value);
    const arSupported = arRes.status === 'fulfilled' && Boolean(arRes.value);
    return {
      checked: true,
      available: true,
      vrSupported,
      arSupported,
      reason:
        !vrSupported && !arSupported
          ? 'No active VR/AR headset or WebXR runtime detected.'
          : undefined,
    };
  } catch {
    return {
      checked: true,
      available: true,
      vrSupported: false,
      arSupported: false,
      reason: 'WebXR capability check was blocked by browser permissions.',
    };
  }
}

export function getXrSystemApi(): XRSystem | null {
  return getNavigatorXr();
}

function buildPointerRay(colorHex: number): THREE.Line {
  const geom = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0, -4.5),
  ]);
  const mat = new THREE.LineBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.78,
  });
  const line = new THREE.Line(geom, mat);
  line.name = 'xr-pointer-ray';
  line.visible = false;
  return line;
}

export function createXrControllerRig(
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  renderer: THREE.WebGLRenderer
): XrControllerRig {
  const rig = new THREE.Group();
  rig.name = 'xr-camera-rig';
  rig.add(camera);
  scene.add(rig);

  const c0 = renderer.xr.getController(0);
  const c1 = renderer.xr.getController(1);
  const ray0 = buildPointerRay(0x22d3ee);
  const ray1 = buildPointerRay(0x38bdf8);
  c0.add(ray0);
  c1.add(ray1);
  rig.add(c0);
  rig.add(c1);

  const setControllersVisible = (visible: boolean) => {
    ray0.visible = visible;
    ray1.visible = visible;
  };

  const dispose = () => {
    setControllersVisible(false);
    c0.remove(ray0);
    c1.remove(ray1);
    ray0.geometry.dispose();
    (ray0.material as THREE.Material).dispose();
    ray1.geometry.dispose();
    (ray1.material as THREE.Material).dispose();
    rig.remove(c0, c1, camera);
    scene.remove(rig);
  };

  return {
    rig,
    controllers: [c0, c1],
    rays: [ray0, ray1],
    setControllersVisible,
    dispose,
  };
}

export function resetXrPoseFromTarget(
  nav: XrNavigationState,
  params: XrAnchorParams
): void {
  const isAr = params.mode === 'immersive-ar';
  const eyeHeightM = params.isLocalFloor ? 1.35 : 0;
  let scale = 1;

  if (params.focusedParallaxStar) {
    scale = isAr ? 3.5 : 2.6;
    nav.localOffset.set(0, (0.2 - eyeHeightM) * scale, 4.2 * scale);
  } else if (params.focusedMoon) {
    scale = THREE.MathUtils.clamp(
      params.focusedMoon.spec.radiusScene * (isAr ? 2.8 : 1.9),
      0.1,
      4.5
    );
    nav.localOffset.set(0, (0.1 - eyeHeightM) * scale, 1.55 * scale);
  } else if (params.focusedPlanet) {
    const r = params.focusedPlanet.data.visualRadius;
    const radiusFactor = params.focusedPlanet.hasRings ? 2.35 : 1.45;
    scale = THREE.MathUtils.clamp(r * radiusFactor * (isAr ? 1.45 : 1.05), 0.35, 18);
    nav.localOffset.set(0, (0.14 - eyeHeightM) * scale, 1.85 * scale);
  } else if (params.focusedStar) {
    scale = THREE.MathUtils.clamp(
      params.focusedStar.visualRadius * (isAr ? 1.8 : 1.25),
      0.6,
      14
    );
    nav.localOffset.set(0, (0.18 - eyeHeightM) * scale, 2.2 * scale);
  } else {
    // Full planetary system overview: holographic tabletop in AR, planetarium overlook in VR
    const outerR = Math.max(12, params.system.orreryOuterRadius);
    scale = isAr
      ? THREE.MathUtils.clamp(outerR / 2.9, 2.2, 32)
      : THREE.MathUtils.clamp(outerR / 9.0, 1.6, 14);
    nav.localOffset.set(
      0,
      ((isAr ? 0.5 : 1.35) - eyeHeightM) * scale,
      (isAr ? 1.65 : 3.9) * scale
    );
  }

  nav.rigScale = scale;
  nav.yawRad = 0;
}

export function updateXrRigTransform(
  rig: THREE.Group,
  nav: XrNavigationState,
  params: XrAnchorParams,
  session: XRSession | null,
  dt: number
): void {
  if (!nav.activeMode) return;

  const focusKey = params.focusedParallaxStar
    ? `${params.system.id}:px:${params.focusedParallaxStar.id}:${nav.activeMode}`
    : params.focusedMoon
      ? `${params.system.id}:moon:${params.focusedMoon.spec.id}:${nav.activeMode}`
      : params.focusedPlanet
        ? `${params.system.id}:planet:${params.focusedPlanet.data.id}:${nav.activeMode}`
        : params.focusedStar
          ? `${params.system.id}:star:${params.focusedStar.id}:${nav.activeMode}`
          : `${params.system.id}:overview:${nav.activeMode}`;

  if (focusKey !== nav.lastFocusKey) {
    nav.lastFocusKey = focusKey;
    resetXrPoseFromTarget(nav, params);
  }

  if (params.focusedParallaxStar) {
    _targetAnchor.copy(params.focusedParallaxStar.worldPos);
  } else if (params.focusedMoon) {
    _targetAnchor.copy(params.focusedMoon.worldPos);
  } else if (params.focusedPlanet) {
    _targetAnchor.copy(params.focusedPlanet.worldPos);
  } else {
    _targetAnchor.set(0, 0, 0);
  }

  // Read thumbsticks/joysticks from active XR controllers for comfort orbiting & zoom
  if (session && session.inputSources && dt > 0) {
    const deadzone = 0.16;
    const clampedDt = Math.min(dt, 0.05);
    const moveSpeed = nav.rigScale * 1.65 * clampedDt;

    for (let i = 0; i < session.inputSources.length; i++) {
      const src = session.inputSources[i];
      const axes = src.gamepad?.axes;
      if (!axes || axes.length < 4) continue;

      const axX = Math.abs(axes[2]) > deadzone ? axes[2] : 0;
      const axY = Math.abs(axes[3]) > deadzone ? axes[3] : 0;
      if (axX === 0 && axY === 0) continue;

      if (src.handedness === 'right') {
        nav.yawRad += axX * 1.15 * clampedDt;
        const zoomFactor = THREE.MathUtils.clamp(1 + axY * 0.85 * clampedDt, 0.9, 1.1);
        const nextScale = THREE.MathUtils.clamp(nav.rigScale * zoomFactor, 0.08, 60);
        const appliedFactor = nextScale / Math.max(1e-5, nav.rigScale);
        nav.rigScale = nextScale;
        nav.localOffset.multiplyScalar(appliedFactor);
      } else {
        _forward.set(0, 0, -1);
        _right.set(1, 0, 0);
        nav.localOffset.addScaledVector(_right, axX * moveSpeed);
        nav.localOffset.addScaledVector(_forward, -axY * moveSpeed);
      }
    }
  }

  const cosY = Math.cos(nav.yawRad);
  const sinY = Math.sin(nav.yawRad);
  _rotatedOffset.set(
    nav.localOffset.x * cosY + nav.localOffset.z * sinY,
    nav.localOffset.y,
    -nav.localOffset.x * sinY + nav.localOffset.z * cosY
  );

  rig.scale.setScalar(nav.rigScale);
  rig.rotation.set(0, nav.yawRad, 0);
  rig.position.copy(_targetAnchor).add(_rotatedOffset);
}

export interface XrBodyPickTarget {
  bodyId?: string;
  moonId?: string;
  parallaxStarId?: string;
  worldPos: THREE.Vector3;
  radius: number;
}

export function pickCelestialFromXrController(
  controller: THREE.XRTargetRaySpace,
  candidates: XrBodyPickTarget[]
): { bodyId?: string; moonId?: string; parallaxStarId?: string } | null {
  controller.getWorldPosition(_rayOrigin);
  controller.getWorldQuaternion(_rayQuat);
  _rayDir.set(0, 0, -1).applyQuaternion(_rayQuat).normalize();

  let bestDist = Infinity;
  let bestHit: { bodyId?: string; moonId?: string; parallaxStarId?: string } | null = null;

  for (let i = 0; i < candidates.length; i++) {
    const cand = candidates[i];
    const toCenterX = cand.worldPos.x - _rayOrigin.x;
    const toCenterY = cand.worldPos.y - _rayOrigin.y;
    const toCenterZ = cand.worldPos.z - _rayOrigin.z;
    const proj = toCenterX * _rayDir.x + toCenterY * _rayDir.y + toCenterZ * _rayDir.z;
    if (proj <= 0) continue;

    const closestX = _rayOrigin.x + _rayDir.x * proj - cand.worldPos.x;
    const closestY = _rayOrigin.y + _rayDir.y * proj - cand.worldPos.y;
    const closestZ = _rayOrigin.z + _rayDir.z * proj - cand.worldPos.z;
    const perpDist = Math.hypot(closestX, closestY, closestZ);

    const hitThreshold = Math.max(cand.radius * 1.45, proj * 0.045);
    if (perpDist <= hitThreshold && proj < bestDist) {
      bestDist = proj;
      bestHit = {
        bodyId: cand.bodyId,
        moonId: cand.moonId,
        parallaxStarId: cand.parallaxStarId,
      };
    }
  }

  return bestHit;
}
