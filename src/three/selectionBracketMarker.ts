/**
 * Shared Camera-Facing Corner-Bracket Selection & Hover Marker
 *
 * Replaces every ring-shaped selection / hover reticle across the app (planets, moons,
 * stars, belt asteroids, custom small bodies, Milky Way / Local Group / Cosmic Web
 * targets, black holes, and star cluster targets) so selection indicators can never be
 * mistaken for planetary rings or a black hole's photon ring.
 *
 * Design invariants:
 * - Four thin L-shaped camera-facing corner brackets around a unit half-extent (±1.0).
 * - Single distinctive UI colour (`#bef264`, electric lime-chartreuse) unused by any real
 *   planetary ring, photon ring, or astrophysical structure in the app.
 * - Full opacity on selection, easing to 30% after 3 seconds, and immediately returning to
 *   full strength on pointer hover.
 * - In WebXR, automatically swaps to thicker bracket arms so stroke width is at least
 *   4 mm at 1 m viewing distance (zero per-frame geometry allocations).
 */

import * as THREE from 'three';

/** Distinctive UI-only reticle colour unused by any real ring or photon ring in the app */
export const SELECTION_BRACKET_COLOR_HEX = '#bef264';
export const SELECTION_BRACKET_COLOR_INT = 0xbef264;

/** Seconds after selection before the marker finishes easing down to resting opacity */
export const SELECTION_BRACKET_FADE_DURATION_SEC = 3.0;
/** Resting opacity multiplier after 3 seconds without hover */
export const SELECTION_BRACKET_RESTING_OPACITY_RATIO = 0.3;
/** Minimum angular stroke width in WebXR: 4 mm at 1 m (0.004 rad) */
export const SELECTION_BRACKET_XR_MIN_ANGULAR_WIDTH = 0.004;
/** Fade-out / fade-in duration when following an object or viewing up close (> ~1/4 screen) */
export const SELECTION_BRACKET_FOLLOW_FADE_DURATION_SEC = 0.3;
/** Hide corner brackets once their projected span exceeds ~1/4 of the viewport */
export const SELECTION_BRACKET_MAX_SCREEN_FRACTION = 0.25;

export interface SelectionBracketOpacityParams {
  /** Seconds elapsed since this target was selected */
  elapsedSinceSelectSec: number;
  /** True while the pointer or XR ray is hovering the selected target */
  isHovered?: boolean;
  /** True when rendering a hover-only marker on a non-selected object */
  hoverOnly?: boolean;
  /** Overall layer opacity multiplier (0..1) */
  layerOpacity?: number;
}

/**
 * Pure opacity curve for the shared corner-bracket marker:
 * - Selected: 1.0 immediately on selection, easing smoothly to 0.30 by 3.0 s.
 * - Hovered while selected: returns immediately to 1.0.
 * - Hover-only (unselected target): 0.78.
 */
export function computeSelectionBracketOpacity({
  elapsedSinceSelectSec,
  isHovered = false,
  hoverOnly = false,
  layerOpacity = 1.0,
}: SelectionBracketOpacityParams): number {
  const clampedLayer = THREE.MathUtils.clamp(
    Number.isFinite(layerOpacity) ? layerOpacity : 1.0,
    0,
    1
  );
  if (clampedLayer <= 0) return 0;
  if (hoverOnly) {
    return 0.78 * clampedLayer;
  }
  if (isHovered) {
    return 1.0 * clampedLayer;
  }
  const t = Math.max(0, Number.isFinite(elapsedSinceSelectSec) ? elapsedSinceSelectSec : 0);
  if (t <= 2.0) {
    return 1.0 * clampedLayer;
  }
  if (t >= SELECTION_BRACKET_FADE_DURATION_SEC) {
    return SELECTION_BRACKET_RESTING_OPACITY_RATIO * clampedLayer;
  }
  const u = (t - 2.0) / (SELECTION_BRACKET_FADE_DURATION_SEC - 2.0);
  const smooth = u * u * (3 - 2 * u);
  return THREE.MathUtils.lerp(1.0, SELECTION_BRACKET_RESTING_OPACITY_RATIO, smooth) * clampedLayer;
}

/**
 * Computes the largest normalized fraction [0..] of viewport width or height that the
 * corner brackets (half-extent = `radiusScene`) occupy from the camera's viewpoint.
 */
export function computeBracketViewportFraction(params: {
  camera: THREE.Camera;
  distanceToCamera: number;
  radiusScene: number;
}): number {
  const r = Math.max(1e-4, Number.isFinite(params.radiusScene) ? params.radiusScene : 0);
  const d = Number.isFinite(params.distanceToCamera) ? params.distanceToCamera : 1;
  if (d <= r) return 1.0;

  const cam = params.camera as THREE.Camera & {
    fov?: number;
    aspect?: number;
    isPerspectiveCamera?: boolean;
  };
  const elems = cam.projectionMatrix?.elements;
  const m0 = elems && Number.isFinite(elems[0]) ? Math.abs(elems[0]) : 0;
  const m5 = elems && Number.isFinite(elems[5]) ? Math.abs(elems[5]) : 0;

  if (m0 > 1e-5 && m5 > 1e-5) {
    // Full NDC range is [-1, 1] (span 2.0), so half-extent r maps to (r * m) / d of screen span
    const fracX = (r * m0) / d;
    const fracY = (r * m5) / d;
    return Math.max(fracX, fracY);
  }

  const fovDeg = typeof cam.fov === 'number' && Number.isFinite(cam.fov) ? cam.fov : 48;
  const aspect =
    typeof cam.aspect === 'number' && Number.isFinite(cam.aspect) && cam.aspect > 0.05
      ? cam.aspect
      : 16 / 9;
  const tanHalfY = Math.max(1e-4, Math.tan(THREE.MathUtils.degToRad(fovDeg * 0.5)));
  const fracY = r / (d * tanHalfY);
  const fracX = fracY / aspect;
  return Math.max(fracX, fracY);
}

/**
 * Returns true when corner brackets should fade out cleanly:
 * - while the camera is actively following the selected object, OR
 * - when the bracketed object is close enough that its corner brackets exceed ~1/4 of the screen.
 */
export function shouldHideSelectionBrackets(params: {
  isFollowing?: boolean;
  screenFraction: number;
  hoverOnly?: boolean;
}): boolean {
  if (!params.hoverOnly && params.isFollowing) {
    return true;
  }
  return (
    Number.isFinite(params.screenFraction) &&
    params.screenFraction > SELECTION_BRACKET_MAX_SCREEN_FRACTION
  );
}

/**
 * Steps the follow/close-up visibility multiplier smoothly over 0.3 s.
 * When `dt <= 0` (or omitted in single-frame tests), preserves current fade without snapping.
 */
export function stepSelectionBracketHideFade(
  currentFade: number,
  shouldHide: boolean,
  dtSec?: number
): number {
  const clamped = THREE.MathUtils.clamp(
    Number.isFinite(currentFade) ? currentFade : 1,
    0,
    1
  );
  if (typeof dtSec !== 'number' || !Number.isFinite(dtSec) || dtSec <= 0) {
    return clamped;
  }
  const step = Math.min(1, dtSec / SELECTION_BRACKET_FOLLOW_FADE_DURATION_SEC);
  return shouldHide ? Math.max(0, clamped - step) : Math.min(1, clamped + step);
}

/**
 * Computes the world-space stroke width (in scene units) of each corner-bracket arm.
 * In WebXR, enforces at least 4 mm at 1 m viewing distance (`0.004 * distanceToCamera`).
 */
export function computeBracketStrokeWidthWorld(params: {
  radiusScene: number;
  distanceToCamera: number;
  isXr: boolean;
}): number {
  const r = Math.max(1e-4, Number.isFinite(params.radiusScene) ? params.radiusScene : 1);
  const d = Math.max(1e-3, Number.isFinite(params.distanceToCamera) ? params.distanceToCamera : 1);
  if (params.isXr) {
    const xrMinWorld = SELECTION_BRACKET_XR_MIN_ANGULAR_WIDTH * d;
    return Math.max(r * 0.085, xrMinWorld);
  }
  return r * 0.036;
}

/**
 * Builds a static, non-indexed triangle BufferGeometry for four L-shaped corner brackets
 * in the XY plane spanning [-1, 1] × [-1, 1].
 *
 * Each corner consists of two crisp rectangular bars (horizontal + vertical) meeting cleanly
 * at the outer corner without overlapping triangles (preventing alpha double-brightening).
 */
export function buildCornerBracketGeometry(
  armLength = 0.34,
  thickness = 0.038
): THREE.BufferGeometry {
  const L = THREE.MathUtils.clamp(armLength, 0.14, 0.48);
  const T = THREE.MathUtils.clamp(thickness, 0.014, 0.18);

  // 4 corners × 2 bars × 2 triangles × 3 vertices × 3 floats = 144 floats
  const positions = new Float32Array(4 * 2 * 2 * 3 * 3);
  let ptr = 0;

  const pushQuad = (x0: number, y0: number, x1: number, y1: number) => {
    const minX = Math.min(x0, x1);
    const maxX = Math.max(x0, x1);
    const minY = Math.min(y0, y1);
    const maxY = Math.max(y0, y1);
    // Triangle 1
    positions[ptr++] = minX; positions[ptr++] = minY; positions[ptr++] = 0;
    positions[ptr++] = maxX; positions[ptr++] = minY; positions[ptr++] = 0;
    positions[ptr++] = maxX; positions[ptr++] = maxY; positions[ptr++] = 0;
    // Triangle 2
    positions[ptr++] = minX; positions[ptr++] = minY; positions[ptr++] = 0;
    positions[ptr++] = maxX; positions[ptr++] = maxY; positions[ptr++] = 0;
    positions[ptr++] = minX; positions[ptr++] = maxY; positions[ptr++] = 0;
  };

  const corners: ReadonlyArray<[number, number]> = [
    [-1, 1],  // top-left
    [1, 1],   // top-right
    [-1, -1], // bottom-left
    [1, -1],  // bottom-right
  ];

  for (let i = 0; i < corners.length; i++) {
    const [sx, sy] = corners[i];
    // Horizontal bar spanning full arm length L from the outer corner
    const hx0 = sx;
    const hx1 = sx - sx * L;
    const hy0 = sy;
    const hy1 = sy - sy * T;
    pushQuad(hx0, hy0, hx1, hy1);

    // Vertical bar starting right beneath/above the horizontal bar (zero overlap)
    const vx0 = sx;
    const vx1 = sx - sx * T;
    const vy0 = sy - sy * T;
    const vy1 = sy - sy * L;
    pushQuad(vx0, vy0, vx1, vy1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.computeBoundingSphere();
  return geo;
}

let _sharedEmptyBracketGeo: THREE.BufferGeometry | null = null;

function getSharedEmptyBracketGeometry(): THREE.BufferGeometry {
  if (!_sharedEmptyBracketGeo) {
    _sharedEmptyBracketGeo = new THREE.BufferGeometry();
    _sharedEmptyBracketGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(0), 3));
  }
  return _sharedEmptyBracketGeo;
}

export interface SelectionBracketMarkerHandle {
  /** Permanently hidden placeholder mesh (tagged with userData.selectionMarkerKind = 'corner-brackets') */
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  /** No-op: corner-bracket markers are disabled (Prompt 23b3) */
  updateFrame: (params: {
    camera: THREE.Camera;
    radiusScene: number;
    elapsedSinceSelectSec: number;
    isHovered?: boolean;
    hoverOnly?: boolean;
    layerOpacity?: number;
    isXr?: boolean;
    isFollowing?: boolean;
    dt?: number;
    /** Optional world position override (skip if parented at target origin) */
    worldPosition?: THREE.Vector3;
  }) => void;
  /** Disposes this marker's material (shared geometries stay alive for reuse) */
  dispose: () => void;
}

export interface CreateSelectionBracketMarkerOptions {
  /** Base radius scale when parented directly to a celestial body (default 1.0) */
  baseRadius?: number;
  /** Render order so brackets stay crisp above translucent glows (default 22) */
  renderOrder?: number;
  /** Set depthTest false for tiny distant markers if desired (default true) */
  depthTest?: boolean;
  /** Optional debug name */
  name?: string;
}

/**
 * Creates a disabled placeholder corner-bracket marker so existing callers that
 * attach, show, hide, scale, or update it keep working without drawing anything
 * or doing per-frame work.
 */
export function createSelectionBracketMarker(
  options: CreateSelectionBracketMarkerOptions = {}
): SelectionBracketMarkerHandle {
  const baseRadius = options.baseRadius ?? 1.0;
  const material = new THREE.MeshBasicMaterial({
    color: SELECTION_BRACKET_COLOR_INT,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0,
    visible: false,
    depthWrite: false,
    depthTest: options.depthTest ?? true,
    fog: false,
  });

  const mesh = new THREE.Mesh(getSharedEmptyBracketGeometry(), material);
  mesh.name = options.name ?? 'selection-corner-brackets';
  mesh.visible = false;
  Object.defineProperty(mesh, 'visible', {
    configurable: true,
    enumerable: true,
    get: () => false,
    set: () => {
      // Corner-bracket selection markers are permanently hidden (Prompt 23b3).
    },
  });
  mesh.renderOrder = options.renderOrder ?? 22;
  mesh.scale.setScalar(baseRadius);
  mesh.userData.selectionMarkerKind = 'corner-brackets';
  mesh.userData.isSharedSelectionMarker = true;
  mesh.userData.baseRadius = baseRadius;
  mesh.userData.usesSharedGeometry = true;
  mesh.userData.selectionBracketsDisabled = true;
  mesh.userData._bracketHideFade = 0;

  const updateFrame: SelectionBracketMarkerHandle['updateFrame'] = () => {
    material.opacity = 0;
  };

  return {
    mesh,
    material,
    updateFrame,
    dispose: () => {
      material.dispose();
    },
  };
}

/**
 * No-op helper kept for API compatibility while corner-bracket markers are disabled.
 */
export function updateCornerBracketMesh(
  mesh: THREE.Mesh,
  _params: {
    camera: THREE.Camera;
    radiusScene?: number;
    elapsedSinceSelectSec: number;
    isHovered?: boolean;
    hoverOnly?: boolean;
    layerOpacity?: number;
    isXr?: boolean;
    isFollowing?: boolean;
    dt?: number;
  }
): void {
  mesh.visible = false;
  const mat = mesh.material as THREE.MeshBasicMaterial | undefined;
  if (mat && typeof mat.opacity === 'number') {
    mat.opacity = 0;
    mat.visible = false;
  }
}
