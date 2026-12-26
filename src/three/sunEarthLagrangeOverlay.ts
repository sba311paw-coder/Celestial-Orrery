import * as THREE from 'three';
import {
  getActiveHorizonsTable,
  HorizonsStateVector,
  sampleHorizonsBodyState,
  simDaysToJd,
} from '../data/horizonsEphemeris';
import {
  computeSunEarthLagrangePositions,
  SUN_EARTH_LAGRANGE_POINTS,
  SunEarthLagrangeId,
  SunEarthLagrangePointMeta,
} from '../data/sunEarthLagrange';
import { computeLagrangeMarkerPulse } from '../data/lagrangePath';
import {
  NASA_SPACECRAFT_ASSETS,
  NasaSpacecraftId,
  resolveNasaAssetUrls,
} from '../data/nasa3dResources';
import { disposeClonedModelTree, loadNormalizedGlbModel } from './nasaAssetLoader';
import { isAppPhone } from '../native/appPhone';
import { LazyGlbSlot, modelScreenState, viewportHeight } from './lazyGlbSlot';
import type { SpacecraftPickCandidate } from './spacecraftPicking';

export interface BuiltSunEarthLagrangeMarker {
  meta: SunEarthLagrangePointMeta;
  sprite: THREE.Sprite;
  position: THREE.Vector3;
  spacecraftPivot?: THREE.Group;
}

export interface BuiltSunEarthLagrangeOverlay {
  root: THREE.Group;
  markers: ReadonlyArray<BuiltSunEarthLagrangeMarker>;
  getSpacecraftPosition: (id: NasaSpacecraftId, out: THREE.Vector3) => boolean;
  /** Populates Earth host position, craft offset relative to Earth, and world position (for jitter-free camera follow) */
  getSpacecraftFrameState: (
    id: NasaSpacecraftId,
    outHostPos: THREE.Vector3,
    outRelPos: THREE.Vector3,
    outWorldPos: THREE.Vector3
  ) => boolean;
  getSpacecraftPickCandidates: (out: SpacecraftPickCandidate[]) => void;
  update: (
    earthPos: { x: number; y: number; z: number },
    earthAheadPos: { x: number; y: number; z: number },
    earthVisualRadius: number,
    lunaOrbitRadiusScene: number,
    cameraPos: THREE.Vector3,
    selectedId: SunEarthLagrangeId | null,
    elapsedSec: number,
    pulseHighlight?: boolean,
    reducedMotion?: boolean,
    hoveredId?: SunEarthLagrangeId | null,
    simDays?: number,
    camera?: THREE.Camera
  ) => boolean;
  /** iPhone app: the overlay is not on screen, so DSCOVR and JWST give their models back. */
  releaseModels?: () => void;
  dispose?: () => void;
}

const ARC_SEGMENTS = 48;

// Module-scope scratch math vectors (zero GC per frame)
const _uVec = new THREE.Vector3();
const _nVec = new THREE.Vector3();
const _tVec = new THREE.Vector3();
const _aheadVec = new THREE.Vector3();
const _originVec = new THREE.Vector3(0, 0, 0);
const _slotWorld = new THREE.Vector3();

/**
 * Generates a subtle, crisp 128x128 celestial-cartography marker icon texture:
 * - Saddle points (L1-L3): hollow diamond crosshair reticle with hairline ticks
 * - Stable Trojan wells (L4-L5): concentric equilibrium ring with 3-point gravity-well triad ticks
 */
function createSubtleLagrangeMarkerTexture(
  stability: 'saddle' | 'stable',
  cssHex: string
): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const cx = size / 2;
  const cy = size / 2;

  const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, 52);
  grad.addColorStop(0, `${cssHex}55`);
  grad.addColorStop(0.45, `${cssHex}18`);
  grad.addColorStop(1, `${cssHex}00`);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, 52, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = cssHex;
  ctx.fillStyle = cssHex;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (stability === 'saddle') {
    const r = 24;
    ctx.lineWidth = 3.2;
    ctx.globalAlpha = 0.92;
    ctx.beginPath();
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx + r, cy);
    ctx.lineTo(cx, cy + r);
    ctx.lineTo(cx - r, cy);
    ctx.closePath();
    ctx.stroke();

    ctx.lineWidth = 2.4;
    ctx.globalAlpha = 0.72;
    const innerTick = r + 6;
    const outerTick = r + 15;
    ctx.beginPath();
    ctx.moveTo(cx, cy - innerTick);
    ctx.lineTo(cx, cy - outerTick);
    ctx.moveTo(cx, cy + innerTick);
    ctx.lineTo(cx, cy + outerTick);
    ctx.moveTo(cx - innerTick, cy);
    ctx.lineTo(cx - outerTick, cy);
    ctx.moveTo(cx + innerTick, cy);
    ctx.lineTo(cx + outerTick, cy);
    ctx.stroke();

    ctx.globalAlpha = 0.96;
    ctx.beginPath();
    ctx.arc(cx, cy, 5, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.lineWidth = 3.2;
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    ctx.arc(cx, cy, 24, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineWidth = 1.8;
    ctx.globalAlpha = 0.45;
    ctx.beginPath();
    ctx.arc(cx, cy, 36, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineWidth = 2.6;
    ctx.globalAlpha = 0.85;
    for (let i = 0; i < 3; i++) {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / 3;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      ctx.beginPath();
      ctx.moveTo(cx + cosA * 29, cy + sinA * 29);
      ctx.lineTo(cx + cosA * 42, cy + sinA * 42);
      ctx.stroke();
    }

    ctx.globalAlpha = 0.95;
    ctx.beginPath();
    ctx.arc(cx, cy, 5.5, 0, Math.PI * 2);
    ctx.fill();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Lightweight simplified 3D model of the Nancy Grace Roman Space Telescope:
 * - Silver-white cylindrical telescope barrel with a tilted aperture cover on top
 * - Hexagonal spacecraft bus at the base
 * - Large flat dark solar panel & sunshade on the Sun-facing (+Z) side
 */
function createRomanTelescopeModel(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'roman-space-telescope-simplified';

  const barrelMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#e2e8f0'),
    metalness: 0.55,
    roughness: 0.34,
  });
  const busMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#c2a564'),
    metalness: 0.72,
    roughness: 0.36,
  });
  const darkBaffleMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#111827'),
    metalness: 0.25,
    roughness: 0.88,
  });
  const solarShadeMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#1f324d'),
    metalness: 0.45,
    roughness: 0.35,
  });
  const shadeBackMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#94a3b8'),
    metalness: 0.6,
    roughness: 0.42,
  });

  // 1. Hexagonal spacecraft bus at the base (-Y)
  const bus = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.4, 0.34, 6), busMat);
  bus.position.set(0, -0.56, 0);
  g.add(bus);

  // 2. Silver-white telescope barrel above the bus
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.31, 0.92, 24), barrelMat);
  barrel.position.set(0, 0.04, 0);
  g.add(barrel);

  // Dark optical opening recessed at top of barrel
  const apertureRecess = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.24, 0.05, 20),
    darkBaffleMat
  );
  apertureRecess.position.set(0, 0.49, 0);
  g.add(apertureRecess);

  // 3. Tilted deployable aperture cover / sun baffle on top of barrel
  const coverGroup = new THREE.Group();
  coverGroup.position.set(0, 0.5, 0.26);
  coverGroup.rotation.x = -0.45;
  const coverPlate = new THREE.Mesh(
    new THREE.CylinderGeometry(0.31, 0.31, 0.035, 22),
    barrelMat
  );
  coverPlate.position.set(0, 0.14, -0.2);
  coverGroup.add(coverPlate);
  g.add(coverGroup);

  // 4. Large flat dark solar panel & sunshade on one side (+Z faces the Sun after lookAt)
  const sunshadePanel = new THREE.Mesh(new THREE.BoxGeometry(1.06, 1.38, 0.032), solarShadeMat);
  sunshadePanel.position.set(0, 0.06, 0.42);
  g.add(sunshadePanel);

  // Thin silver thermal backing behind the solar array
  const sunshadeBack = new THREE.Mesh(new THREE.BoxGeometry(1.02, 1.32, 0.014), shadeBackMat);
  sunshadeBack.position.set(0, 0.06, 0.395);
  g.add(sunshadeBack);

  // Structural struts linking barrel/bus to sunshade
  const strutGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.24, 8);
  strutGeo.rotateX(Math.PI / 2);
  for (const sy of [-0.34, 0.34]) {
    const strut = new THREE.Mesh(strutGeo, shadeBackMat);
    strut.position.set(0, sy, 0.3);
    g.add(strut);
  }

  return g;
}

/**
 * Simple box-bus placeholder shown for DSCOVR / JWST only while their NASA GLB loads.
 */
function createLagrangePlaceholder(): THREE.Group {
  const g = new THREE.Group();
  const busMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#c2a564'),
    metalness: 0.72,
    roughness: 0.36,
  });
  const panelMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#2d476c'),
    metalness: 0.42,
    roughness: 0.38,
  });
  const bus = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.36), busMat);
  g.add(bus);
  const leftWing = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.025, 0.24), panelMat);
  leftWing.position.set(-0.48, 0, 0);
  g.add(leftWing);
  const rightWing = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.025, 0.24), panelMat);
  rightWing.position.set(0.48, 0, 0);
  g.add(rightWing);
  return g;
}

/**
 * Builds the subtle Sun–Earth L1–L5 Lagrange point marker overlay for the Solar System,
 * enhanced with authentic NASA 3D GLB models of DSCOVR at L1 and JWST at L2,
 * plus the simplified procedural Nancy Grace Roman Space Telescope beside JWST at L2.
 */
export function buildSunEarthLagrangeOverlay(): BuiltSunEarthLagrangeOverlay {
  const root = new THREE.Group();
  root.name = 'sun-earth-lagrange-overlay';
  root.visible = false;
  let disposed = false;
  let lagrangeModelsRequested = false;
  const loadedSpacecraftModels: THREE.Group[] = [];
  /** iPhone app: DSCOVR and JWST load only when their L point is opened (see lazyGlbSlot). */
  const lazyModels = isAppPhone();
  const lagrangeSlots: Array<{ markerId: SunEarthLagrangeId; radius: number; slot: LazyGlbSlot }> = [];
  const ownedProceduralGroups: THREE.Group[] = [];

  const dscovrPlaceholder = createLagrangePlaceholder();
  const jwstPlaceholder = createLagrangePlaceholder();
  ownedProceduralGroups.push(dscovrPlaceholder, jwstPlaceholder);

  // Roman Space Telescope pivot beside JWST at Sun–Earth L2
  const romanPivot = new THREE.Group();
  romanPivot.name = 'lagrange-spacecraft-roman';
  const romanModel = createRomanTelescopeModel();
  romanPivot.add(romanModel);
  ownedProceduralGroups.push(romanModel);
  root.add(romanPivot);

  const craftHostEarthPos = new THREE.Vector3();
  const craftRelPositions: Partial<Record<NasaSpacecraftId, THREE.Vector3>> = {
    dscovr: new THREE.Vector3(),
    jwst: new THREE.Vector3(),
    roman: new THREE.Vector3(),
  };
  const craftWorldPositions: Partial<Record<NasaSpacecraftId, THREE.Vector3>> = {
    dscovr: new THREE.Vector3(),
    jwst: new THREE.Vector3(),
    roman: new THREE.Vector3(),
  };

  const markers: BuiltSunEarthLagrangeMarker[] = SUN_EARTH_LAGRANGE_POINTS.map((meta) => {
    const tex = createSubtleLagrangeMarkerTexture(meta.stability, meta.cssHex);
    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.renderOrder = 10;
    sprite.scale.set(1.8, 1.8, 1);
    root.add(sprite);

    let spacecraftPivot: THREE.Group | undefined;
    if (meta.id === 'L1') {
      spacecraftPivot = new THREE.Group();
      spacecraftPivot.name = 'lagrange-spacecraft-L1';
      spacecraftPivot.add(dscovrPlaceholder);
      root.add(spacecraftPivot);
    } else if (meta.id === 'L2') {
      spacecraftPivot = new THREE.Group();
      spacecraftPivot.name = 'lagrange-spacecraft-L2';
      spacecraftPivot.add(jwstPlaceholder);
      root.add(spacecraftPivot);
    }

    return {
      meta,
      sprite,
      position: new THREE.Vector3(),
      spacecraftPivot,
    };
  });

  function ensureLagrangeSlots() {
    if (lagrangeSlots.length > 0) return;
    const defs: Array<{
      markerId: SunEarthLagrangeId;
      asset: (typeof NASA_SPACECRAFT_ASSETS)['dscovr'];
      radius: number;
      placeholder: THREE.Group;
      yaw: number;
    }> = [
      { markerId: 'L1', asset: NASA_SPACECRAFT_ASSETS.dscovr, radius: 0.72, placeholder: dscovrPlaceholder, yaw: 0 },
      { markerId: 'L2', asset: NASA_SPACECRAFT_ASSETS.jwst, radius: 0.92, placeholder: jwstPlaceholder, yaw: Math.PI * 0.5 },
    ];
    for (const def of defs) {
      const marker = markers.find((m) => m.meta.id === def.markerId);
      if (!marker?.spacecraftPivot || !def.asset.repoPath) continue;
      const pivot = marker.spacecraftPivot;
      lagrangeSlots.push({
        markerId: def.markerId,
        radius: def.radius,
        slot: new LazyGlbSlot(
          resolveNasaAssetUrls(def.asset.repoPath),
          { targetRadius: def.radius },
          {
            attach: (model) => {
              model.rotation.y = def.yaw;
              pivot.add(model);
              def.placeholder.visible = false;
              loadedSpacecraftModels.push(model);
            },
            detach: (model) => {
              pivot.remove(model);
              def.placeholder.visible = true;
              const at = loadedSpacecraftModels.indexOf(model);
              if (at >= 0) loadedSpacecraftModels.splice(at, 1);
            },
          }
        ),
      });
    }
  }

  function syncLagrangeSlots(selectedId: SunEarthLagrangeId | null, camera?: THREE.Camera) {
    if (disposed) return;
    ensureLagrangeSlots();
    for (const entry of lagrangeSlots) {
      const marker = markers.find((m) => m.meta.id === entry.markerId);
      let onScreen = false;
      if (marker?.spacecraftPivot && camera) {
        marker.spacecraftPivot.getWorldPosition(_slotWorld);
        onScreen = modelScreenState(
          _slotWorld,
          entry.radius * marker.spacecraftPivot.scale.x,
          camera,
          viewportHeight()
        ).onScreen;
      }
      entry.slot.sync(selectedId === entry.markerId, onScreen);
    }
  }

  function ensureLagrangeNasaModelsLoaded() {
    if (lagrangeModelsRequested || disposed || lazyModels) return;
    lagrangeModelsRequested = true;

    const l1Marker = markers.find((m) => m.meta.id === 'L1');
    const l2Marker = markers.find((m) => m.meta.id === 'L2');

    if (l1Marker?.spacecraftPivot) {
      const dscovrAsset = NASA_SPACECRAFT_ASSETS.dscovr;
      if (dscovrAsset.repoPath) {
        void loadNormalizedGlbModel(resolveNasaAssetUrls(dscovrAsset.repoPath), {
          targetRadius: 0.72,
        }).then((model) => {
          if (!model || disposed || !l1Marker.spacecraftPivot) {
            if (model) disposeClonedModelTree(model, false);
            return;
          }
          l1Marker.spacecraftPivot.add(model);
          dscovrPlaceholder.visible = false;
          loadedSpacecraftModels.push(model);
        });
      }
    }

    if (l2Marker?.spacecraftPivot) {
      const jwstAsset = NASA_SPACECRAFT_ASSETS.jwst;
      if (jwstAsset.repoPath) {
        void loadNormalizedGlbModel(resolveNasaAssetUrls(jwstAsset.repoPath), {
          targetRadius: 0.92,
        }).then((model) => {
          if (!model || disposed || !l2Marker.spacecraftPivot) {
            if (model) disposeClonedModelTree(model, false);
            return;
          }
          // Orient JWST sunshield toward the Sun (+Z faces origin after lookAt)
          model.rotation.y = Math.PI * 0.5;
          l2Marker.spacecraftPivot.add(model);
          jwstPlaceholder.visible = false;
          loadedSpacecraftModels.push(model);
        });
      }
    }
  }

  // 1. Whisper-thin collinear Sun–Earth syzygy axis: L3 -> Sun -> L1 -> Earth -> L2
  const collinearGeo = new THREE.BufferGeometry();
  const collinearAttr = new THREE.BufferAttribute(new Float32Array(5 * 3), 3);
  collinearAttr.setUsage(THREE.DynamicDrawUsage);
  collinearGeo.setAttribute('position', collinearAttr);
  const collinearLine = new THREE.Line(
    collinearGeo,
    new THREE.LineBasicMaterial({
      color: 0xfcd34d,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  collinearLine.frustumCulled = false;
  collinearLine.renderOrder = 4;
  root.add(collinearLine);

  // 2. Whisper-thin equilateral triangle guides: Sun-L4-Earth and Sun-L5-Earth
  const triGeo = new THREE.BufferGeometry();
  const triAttr = new THREE.BufferAttribute(new Float32Array(8 * 3), 3);
  triAttr.setUsage(THREE.DynamicDrawUsage);
  triGeo.setAttribute('position', triAttr);
  const triangleGuides = new THREE.LineSegments(
    triGeo,
    new THREE.LineBasicMaterial({
      color: 0x5eead4,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  triangleGuides.frustumCulled = false;
  triangleGuides.renderOrder = 4;
  root.add(triangleGuides);

  // 3. Delicate ±60° Trojan orbital corridor arc connecting L5 -> Earth -> L4
  const arcGeo = new THREE.BufferGeometry();
  const arcAttr = new THREE.BufferAttribute(new Float32Array((ARC_SEGMENTS + 1) * 3), 3);
  arcAttr.setUsage(THREE.DynamicDrawUsage);
  arcGeo.setAttribute('position', arcAttr);
  const trojanArc = new THREE.Line(
    arcGeo,
    new THREE.LineBasicMaterial({
      color: 0x5eead4,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  trojanArc.frustumCulled = false;
  trojanArc.renderOrder = 4;
  root.add(trojanArc);

  const posArray = markers.map((m) => m.position);

  const _hJwstScratch: HorizonsStateVector = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 };
  const _hEarthScratch: HorizonsStateVector = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 };

  const dscovrCandidate: {
    id: NasaSpacecraftId;
    worldPos: THREE.Vector3;
    radiusScene: number;
    meshRoot: THREE.Object3D | null;
  } = {
    id: 'dscovr',
    worldPos: craftWorldPositions.dscovr!,
    radiusScene: 0.72,
    meshRoot: null,
  };
  const jwstCandidate: {
    id: NasaSpacecraftId;
    worldPos: THREE.Vector3;
    radiusScene: number;
    meshRoot: THREE.Object3D | null;
  } = {
    id: 'jwst',
    worldPos: craftWorldPositions.jwst!,
    radiusScene: 0.92,
    meshRoot: null,
  };
  const romanCandidate: {
    id: NasaSpacecraftId;
    worldPos: THREE.Vector3;
    radiusScene: number;
    meshRoot: THREE.Object3D | null;
  } = {
    id: 'roman',
    worldPos: craftWorldPositions.roman!,
    radiusScene: 0.85,
    meshRoot: romanPivot,
  };

  const update = (
    earthPos: { x: number; y: number; z: number },
    earthAheadPos: { x: number; y: number; z: number },
    earthVisualRadius: number,
    lunaOrbitRadiusScene: number,
    cameraPos: THREE.Vector3,
    selectedId: SunEarthLagrangeId | null,
    elapsedSec: number,
    pulseHighlight = false,
    reducedMotion = false,
    hoveredId: SunEarthLagrangeId | null = null,
    simDays?: number,
    camera?: THREE.Camera
  ): boolean => {
    const ok = computeSunEarthLagrangePositions(
      earthPos,
      earthAheadPos,
      earthVisualRadius,
      lunaOrbitRadiusScene,
      posArray
    );
    if (!ok) {
      root.visible = false;
      return false;
    }

    if (lazyModels) syncLagrangeSlots(selectedId, camera);
    else ensureLagrangeNasaModelsLoaded();

    const rScene = Math.hypot(earthPos.x, earthPos.y, earthPos.z);
    const hTable = typeof simDays === 'number' ? getActiveHorizonsTable() : null;
    const hJd = typeof simDays === 'number' ? simDaysToJd(simDays) : NaN;
    const hJwst = hTable ? sampleHorizonsBodyState(hTable, 'jwst', hJd, _hJwstScratch) : null;
    const hEarth = hTable && hJwst ? sampleHorizonsBodyState(hTable, 'earth', hJd, _hEarthScratch) : null;

    // Compute orbital tangent basis once (used for Trojan arc and Roman offset next to JWST at L2)
    _uVec.set(earthPos.x, earthPos.y, earthPos.z).normalize();
    _aheadVec.set(earthAheadPos.x, earthAheadPos.y, earthAheadPos.z);
    _nVec.copy(_uVec).cross(_aheadVec);
    if (_nVec.lengthSq() < 1e-8) {
      _nVec.set(0, 1, 0);
    } else {
      _nVec.normalize();
    }
    _tVec.copy(_nVec).cross(_uVec).normalize();

    for (let i = 0; i < markers.length; i++) {
      const m = markers[i];
      m.sprite.position.copy(m.position);
      const dCam = Math.max(2, cameraPos.distanceTo(m.position));
      const isSelected = selectedId === m.meta.id;
      const isHovered = hoveredId === m.meta.id;
      const baseScale = THREE.MathUtils.clamp(dCam * 0.036, 0.85, 3.2);
      const pulse = pulseHighlight
        ? computeLagrangeMarkerPulse(elapsedSec, i, m.meta.stability, reducedMotion)
        : null;
      const gentleBreath = isHovered
        ? 1.32
        : isSelected
          ? 1.24 + 0.05 * Math.sin(elapsedSec * 3.0)
          : pulse
            ? pulse.reticleScale
            : 1.0;
      const s = baseScale * gentleBreath;
      m.sprite.scale.set(s, s, 1);

      craftHostEarthPos.set(earthPos.x, earthPos.y, earthPos.z);
      let closeFade = 1.0;
      if (m.spacecraftPivot) {
        if (m.meta.id === 'L2' && hJwst && hEarth) {
          const dx = hJwst.x - hEarth.x;
          const dy = hJwst.y - hEarth.y;
          const dz = hJwst.z - hEarth.z;
          const l2DistScene = Math.hypot(
            m.position.x - earthPos.x,
            m.position.y - earthPos.y,
            m.position.z - earthPos.z
          );
          const scale = l2DistScene / 0.01;
          const relX = dx * scale;
          const relY = dz * scale;
          const relZ = dy * scale;
          craftRelPositions.jwst?.set(relX, relY, relZ);
          m.spacecraftPivot.position.set(
            earthPos.x + relX,
            earthPos.y + relY,
            earthPos.z + relZ
          );
        } else {
          // Real ~180-day halo/Lissajous phase driven solely by simDays (zero drift when paused or reduced-motion)
          const craftIdForPoint: NasaSpacecraftId = m.meta.id === 'L1' ? 'dscovr' : 'jwst';
          const haloPeriodDays = NASA_SPACECRAFT_ASSETS[craftIdForPoint].orbitalPeriodDays ?? 180;
          const haloPhase =
            reducedMotion || typeof simDays !== 'number'
              ? 0
              : (simDays / haloPeriodDays) * Math.PI * 2;
          const bob = reducedMotion ? 0 : Math.sin(haloPhase + i * 1.7) * 0.14;
          const relX = m.position.x - earthPos.x;
          const relY = m.position.y - earthPos.y + bob;
          const relZ = m.position.z - earthPos.z;
          craftRelPositions[craftIdForPoint]?.set(relX, relY, relZ);
          m.spacecraftPivot.position.set(
            earthPos.x + relX,
            earthPos.y + relY,
            earthPos.z + relZ
          );
        }
        m.spacecraftPivot.lookAt(_originVec);
        const craftScale =
          THREE.MathUtils.clamp(dCam * 0.022, 0.42, 1.45) * (isSelected || isHovered ? 1.22 : 1.0);
        m.spacecraftPivot.scale.setScalar(craftScale);

        if (m.meta.id === 'L1') {
          craftWorldPositions.dscovr?.copy(m.spacecraftPivot.position);
          dscovrCandidate.radiusScene = 0.72 * craftScale;
          dscovrCandidate.meshRoot = m.spacecraftPivot;
        } else if (m.meta.id === 'L2') {
          craftWorldPositions.jwst?.copy(m.spacecraftPivot.position);
          jwstCandidate.radiusScene = 0.92 * craftScale;
          jwstCandidate.meshRoot = m.spacecraftPivot;
          // Position Nancy Grace Roman Space Telescope on its real ~180-day L2 quasi-halo orbit beside JWST
          const romanPeriodDays = NASA_SPACECRAFT_ASSETS.roman.orbitalPeriodDays ?? 180;
          const romanPhase =
            reducedMotion || typeof simDays !== 'number'
              ? 0.8
              : (simDays / romanPeriodDays) * Math.PI * 2 + 0.8;
          const sideOffset = 1.45 + (reducedMotion ? 0 : Math.cos(romanPhase) * 0.16);
          const vertOffset = 0.55 + (reducedMotion ? 0 : Math.sin(romanPhase) * 0.14);
          const romanRelX =
            m.position.x - earthPos.x + _tVec.x * sideOffset + _nVec.x * vertOffset;
          const romanRelY =
            m.position.y - earthPos.y + _tVec.y * sideOffset + _nVec.y * vertOffset;
          const romanRelZ =
            m.position.z - earthPos.z + _tVec.z * sideOffset + _nVec.z * vertOffset;
          craftRelPositions.roman?.set(romanRelX, romanRelY, romanRelZ);
          romanPivot.position.set(
            earthPos.x + romanRelX,
            earthPos.y + romanRelY,
            earthPos.z + romanRelZ
          );
          // Orient Roman's flat dark solar panel & sunshade (+Z) toward the Sun
          romanPivot.lookAt(_originVec);
          const dCamRoman = Math.max(1.5, cameraPos.distanceTo(romanPivot.position));
          const romanScale = THREE.MathUtils.clamp(dCamRoman * 0.024, 0.46, 1.35);
          romanPivot.scale.setScalar(romanScale);
          craftWorldPositions.roman?.copy(romanPivot.position);
          romanCandidate.radiusScene = 0.85 * romanScale;
          romanCandidate.meshRoot = romanPivot;
        }

        // Fade reticle glow out when camera inspects the L1/L2 spacecraft up close
        const craftRadius = (m.meta.id === 'L2' ? 0.92 : 0.72) * craftScale;
        closeFade = THREE.MathUtils.smoothstep(dCam, craftRadius * 6.5, craftRadius * 12.5);
      }

      const mat = m.sprite.material as THREE.SpriteMaterial;
      const baseOpacity = isHovered
        ? 1.0
        : isSelected
          ? 0.98
          : selectedId
            ? 0.56
            : pulse
              ? pulse.reticleOpacity
              : 0.84;
      mat.opacity = baseOpacity * closeFade;
      m.sprite.visible = mat.opacity > 0.01;
    }

    // Collinear line: L3 -> Sun -> L1 -> Earth -> L2
    const pL1 = markers[0].position;
    const pL2 = markers[1].position;
    const pL3 = markers[2].position;
    const pL4 = markers[3].position;
    const pL5 = markers[4].position;

    collinearAttr.setXYZ(0, pL3.x, pL3.y, pL3.z);
    collinearAttr.setXYZ(1, 0, 0, 0);
    collinearAttr.setXYZ(2, pL1.x, pL1.y, pL1.z);
    collinearAttr.setXYZ(3, earthPos.x, earthPos.y, earthPos.z);
    collinearAttr.setXYZ(4, pL2.x, pL2.y, pL2.z);
    collinearAttr.needsUpdate = true;

    // Equilateral Trojan triangle guides
    triAttr.setXYZ(0, 0, 0, 0);
    triAttr.setXYZ(1, pL4.x, pL4.y, pL4.z);
    triAttr.setXYZ(2, pL4.x, pL4.y, pL4.z);
    triAttr.setXYZ(3, earthPos.x, earthPos.y, earthPos.z);
    triAttr.setXYZ(4, 0, 0, 0);
    triAttr.setXYZ(5, pL5.x, pL5.y, pL5.z);
    triAttr.setXYZ(6, pL5.x, pL5.y, pL5.z);
    triAttr.setXYZ(7, earthPos.x, earthPos.y, earthPos.z);
    triAttr.needsUpdate = true;

    // ±60° Trojan orbital corridor arc along Earth's orbit
    const startRad = -Math.PI / 3;
    const spanRad = (Math.PI * 2) / 3;
    for (let s = 0; s <= ARC_SEGMENTS; s++) {
      const ang = startRad + (s / ARC_SEGMENTS) * spanRad;
      const cosA = Math.cos(ang) * rScene;
      const sinA = Math.sin(ang) * rScene;
      arcAttr.setXYZ(
        s,
        _uVec.x * cosA + _tVec.x * sinA,
        _uVec.y * cosA + _tVec.y * sinA,
        _uVec.z * cosA + _tVec.z * sinA
      );
    }
    arcAttr.needsUpdate = true;

    return true;
  };

  const getSpacecraftPosition = (id: NasaSpacecraftId, out: THREE.Vector3): boolean => {
    if (!root.visible) return false;
    const pos = craftWorldPositions[id];
    if (!pos) return false;
    out.copy(pos);
    return true;
  };

  const getSpacecraftFrameState = (
    id: NasaSpacecraftId,
    outHostPos: THREE.Vector3,
    outRelPos: THREE.Vector3,
    outWorldPos: THREE.Vector3
  ): boolean => {
    if (!root.visible) return false;
    const pos = craftWorldPositions[id];
    const rel = craftRelPositions[id];
    if (!pos || !rel) return false;
    outHostPos.copy(craftHostEarthPos);
    outRelPos.copy(rel);
    outWorldPos.copy(pos);
    return true;
  };

  const getSpacecraftPickCandidates = (out: SpacecraftPickCandidate[]): void => {
    if (!root.visible) return;
    out.push(dscovrCandidate, jwstCandidate, romanCandidate);
  };

  const releaseModels = () => {
    lagrangeSlots.forEach((entry) => entry.slot.sync(false, false));
  };

  const dispose = () => {
    disposed = true;
    lagrangeSlots.forEach((entry) => entry.slot.dispose());
    lagrangeSlots.length = 0;
    loadedSpacecraftModels.forEach((model) => {
      disposeClonedModelTree(model, false);
    });
    loadedSpacecraftModels.length = 0;
    ownedProceduralGroups.forEach((grp) => {
      disposeClonedModelTree(grp, true);
    });
    ownedProceduralGroups.length = 0;
  };

  return {
    root,
    markers,
    getSpacecraftPosition,
    getSpacecraftFrameState,
    getSpacecraftPickCandidates,
    update,
    releaseModels,
    dispose,
  };
}
