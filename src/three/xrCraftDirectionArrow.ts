import * as THREE from 'three';

export interface XrOffscreenArrowPoseInput {
  readonly headPosWorld: THREE.Vector3;
  readonly headQuatWorld: THREE.Quaternion;
  readonly craftPosWorld: THREE.Vector3;
  /** Half-angle of the viewer's central field of view before showing the edge arrow. */
  readonly fovHalfAngleRad?: number;
  /** Forward distance in meters from head to place the floating edge chevron. */
  readonly distanceMeters?: number;
  /** Radial offset in meters from the viewer's gaze axis toward the craft direction. */
  readonly ringRadiusMeters?: number;
}

export interface XrOffscreenArrowPose {
  readonly visible: boolean;
  /** Angle in the viewer's XY image plane (0 = +X right, +PI/2 = +Y up). */
  readonly angleRad: number;
  /** Local position in the head's coordinate frame (forward = -Z, right = +X, up = +Y). */
  readonly localPos: THREE.Vector3;
  /** Angular separation from the viewer's gaze axis (radians). */
  readonly angularErrorRad: number;
}

export interface XrCraftDirectionArrowUpdateParams {
  readonly headPosWorld: THREE.Vector3;
  readonly headQuatWorld: THREE.Quaternion;
  readonly craftPosWorld: THREE.Vector3;
  readonly rigInvMatrixWorld: THREE.Matrix4;
  readonly rigInvQuatWorld: THREE.Quaternion;
  readonly accentHex?: string;
}

export interface BuiltXrCraftDirectionArrow {
  readonly root: THREE.Group;
  update(params: XrCraftDirectionArrowUpdateParams): boolean;
  hide(): void;
  dispose(): void;
}

const _invHeadQuat = new THREE.Quaternion();
const _toCraftLocal = new THREE.Vector3();
const _worldPosScratch = new THREE.Vector3();
const _localRollQuat = new THREE.Quaternion();
const _zAxis = new THREE.Vector3(0, 0, 1);

/**
 * Pure math helper: computes whether the focused spacecraft lies outside the
 * WebXR viewer's central field of view, and if so returns the local head-space
 * position and rotation angle for a small edge-of-view direction chevron.
 *
 * Zero per-frame heap allocations when `outLocalPos` is supplied.
 */
export function computeXrOffscreenArrowPose(
  input: XrOffscreenArrowPoseInput,
  outLocalPos?: THREE.Vector3
): XrOffscreenArrowPose {
  const {
    headPosWorld,
    headQuatWorld,
    craftPosWorld,
    fovHalfAngleRad = THREE.MathUtils.degToRad(34),
    distanceMeters = 0.95,
    ringRadiusMeters = 0.27,
  } = input;

  const localPos = outLocalPos ?? new THREE.Vector3();
  _invHeadQuat.copy(headQuatWorld).invert();
  _toCraftLocal.subVectors(craftPosWorld, headPosWorld).applyQuaternion(_invHeadQuat);

  const dist = _toCraftLocal.length();
  if (dist < 1e-5) {
    localPos.set(0, 0, -distanceMeters);
    return { visible: false, angleRad: 0, localPos, angularErrorRad: 0 };
  }

  _toCraftLocal.multiplyScalar(1 / dist);
  // Viewer looks along -Z in head-local coordinates
  const cosAngle = THREE.MathUtils.clamp(-_toCraftLocal.z, -1, 1);
  const angularErrorRad = Math.acos(cosAngle);

  if (angularErrorRad <= fovHalfAngleRad) {
    localPos.set(0, 0, -distanceMeters);
    return { visible: false, angleRad: 0, localPos, angularErrorRad };
  }

  // Project direction onto the viewer's XY image plane; if directly behind, bias to +X
  let px = _toCraftLocal.x;
  let py = _toCraftLocal.y;
  const planarLen = Math.hypot(px, py);
  if (planarLen < 1e-4) {
    px = 1;
    py = 0;
  } else {
    px /= planarLen;
    py /= planarLen;
  }

  const angleRad = Math.atan2(py, px);
  localPos.set(px * ringRadiusMeters, py * ringRadiusMeters, -distanceMeters);

  return {
    visible: true,
    angleRad,
    localPos,
    angularErrorRad,
  };
}

/**
 * Builds a lightweight 3D direction chevron mounted inside `xrRig` that gently
 * points toward a focused spacecraft whenever it leaves the headset's field of
 * view (without ever moving `xrRig`).
 */
export function buildXrCraftDirectionArrow(): BuiltXrCraftDirectionArrow {
  const root = new THREE.Group();
  root.name = 'xr-craft-direction-arrow';
  root.visible = false;

  // Crisp chevron shape pointing along +X (so rotating by angleRad around +Z aims it directly)
  const chevronShape = new THREE.Shape();
  chevronShape.moveTo(0.032, 0);
  chevronShape.lineTo(-0.018, 0.022);
  chevronShape.lineTo(-0.008, 0);
  chevronShape.lineTo(-0.018, -0.022);
  chevronShape.closePath();

  const chevronGeo = new THREE.ShapeGeometry(chevronShape);
  const chevronMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#38bdf8'),
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const chevronMesh = new THREE.Mesh(chevronGeo, chevronMat);
  chevronMesh.renderOrder = 217;
  root.add(chevronMesh);

  // Subtle translucent backing ring for readability against bright stars or AR passthrough
  const backingGeo = new THREE.RingGeometry(0.028, 0.034, 24);
  const backingMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#0f172a'),
    transparent: true,
    opacity: 0.45,
    side: THREE.DoubleSide,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const backingMesh = new THREE.Mesh(backingGeo, backingMat);
  backingMesh.position.z = -0.001;
  backingMesh.renderOrder = 216;
  root.add(backingMesh);

  const localPosScratch = new THREE.Vector3();
  let lastAccentHex = '#38bdf8';

  function update(params: XrCraftDirectionArrowUpdateParams): boolean {
    const pose = computeXrOffscreenArrowPose(
      {
        headPosWorld: params.headPosWorld,
        headQuatWorld: params.headQuatWorld,
        craftPosWorld: params.craftPosWorld,
      },
      localPosScratch
    );

    if (!pose.visible) {
      root.visible = false;
      return false;
    }

    if (params.accentHex && params.accentHex !== lastAccentHex) {
      lastAccentHex = params.accentHex;
      chevronMat.color.set(params.accentHex);
    }

    // Transform head-local position -> world -> xrRig-local
    _worldPosScratch
      .copy(pose.localPos)
      .applyQuaternion(params.headQuatWorld)
      .add(params.headPosWorld)
      .applyMatrix4(params.rigInvMatrixWorld);

    root.position.copy(_worldPosScratch);
    // Align with head orientation in rig-local space, then rotate around +Z by angleRad
    _localRollQuat.setFromAxisAngle(_zAxis, pose.angleRad);
    root.quaternion
      .copy(params.rigInvQuatWorld)
      .multiply(params.headQuatWorld)
      .multiply(_localRollQuat);

    root.visible = true;
    return true;
  }

  function hide(): void {
    root.visible = false;
  }

  function dispose(): void {
    chevronGeo.dispose();
    chevronMat.dispose();
    backingGeo.dispose();
    backingMat.dispose();
  }

  return {
    root,
    update,
    hide,
    dispose,
  };
}
