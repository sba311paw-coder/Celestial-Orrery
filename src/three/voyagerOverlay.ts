import * as THREE from 'three';
import {
  computeVoyagerSnapshot,
  sampleVoyagerTrajectoryPoints,
  VOYAGER_MISSIONS,
  VoyagerEpochSnapshot,
  VoyagerId,
} from '../data/voyagerMissions';
import { NASA_SPACECRAFT_ASSETS, resolveNasaAssetUrls } from '../data/nasa3dResources';
import { disposeClonedModelTree, loadNormalizedGlbModel } from './nasaAssetLoader';

export interface BuiltVoyagerOverlay {
  root: THREE.Group;
  getPickTargets: () => THREE.Object3D[];
  getSpacecraftPosition: (id: VoyagerId, out: THREE.Vector3) => boolean;
  getSnapshots: () => Record<VoyagerId, VoyagerEpochSnapshot>;
  update: (params: {
    epochDate: Date;
    camera: THREE.Camera;
    selectedVoyagerId: VoyagerId | null;
    terminationShockScene: number;
    heliopauseScene: number;
  }) => void;
  dispose: () => void;
}

const HISTORY_POINT_COUNT = 43; // steps = 42 -> 43 vertices
const _tmpPos = new THREE.Vector3();
const _origin = new THREE.Vector3(0, 0, 0);

function createBeaconTexture(hexColor: string): THREE.CanvasTexture {
  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size / 2;
    const grad = ctx.createRadialGradient(cx, cx, 0, cx, cx, cx);
    grad.addColorStop(0, 'rgba(255,255,255,1.0)');
    grad.addColorStop(0.24, hexColor);
    grad.addColorStop(0.55, `${hexColor}55`);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds a compact procedural 3D miniature Voyager probe silhouette:
 * - 3.7m parabolic High-Gain Antenna dish oriented toward the Sun/Earth
 * - Decagonal spacecraft bus
 * - Magnetometer & RTG booms
 */
function createVoyagerCraftMesh(accentHex: string): THREE.Group {
  const craft = new THREE.Group();
  const dishMat = new THREE.MeshBasicMaterial({
    color: 0xf8fafc,
    side: THREE.DoubleSide,
  });
  const accentMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(accentHex),
  });
  const boomMat = new THREE.MeshBasicMaterial({
    color: 0x94a3b8,
  });

  // Parabolic-like cone dish facing +Z (we lookAt origin so dish faces Earth/Sun)
  const dishGeo = new THREE.ConeGeometry(0.92, 0.36, 18, 1, true);
  dishGeo.rotateX(Math.PI / 2);
  const dish = new THREE.Mesh(dishGeo, dishMat);
  dish.position.z = 0.22;
  craft.add(dish);

  // Feed horn tripod tip
  const hornGeo = new THREE.SphereGeometry(0.14, 10, 8);
  const horn = new THREE.Mesh(hornGeo, accentMat);
  horn.position.z = 0.45;
  craft.add(horn);

  // Decagonal bus body behind dish
  const busGeo = new THREE.CylinderGeometry(0.42, 0.46, 0.45, 10);
  busGeo.rotateX(Math.PI / 2);
  const bus = new THREE.Mesh(busGeo, accentMat);
  bus.position.z = -0.18;
  craft.add(bus);

  // Long Magnetometer boom (+X) & RTG boom (-X)
  const magBoomGeo = new THREE.CylinderGeometry(0.035, 0.035, 2.6, 6);
  magBoomGeo.rotateZ(Math.PI / 2);
  const magBoom = new THREE.Mesh(magBoomGeo, boomMat);
  magBoom.position.set(1.3, 0, -0.2);
  craft.add(magBoom);

  const rtgBoomGeo = new THREE.CylinderGeometry(0.055, 0.055, 1.35, 6);
  rtgBoomGeo.rotateZ(Math.PI / 2);
  const rtgBoom = new THREE.Mesh(rtgBoomGeo, boomMat);
  rtgBoom.position.set(-0.78, -0.15, -0.25);
  craft.add(rtgBoom);

  return craft;
}

interface BuiltVoyagerTrack {
  id: VoyagerId;
  colorHex: string;
  historyLine: THREE.Line;
  historyPosAttr: THREE.BufferAttribute;
  historyMat: THREE.LineBasicMaterial;
  futureLine: THREE.Line;
  futurePosAttr: THREE.BufferAttribute;
  futureMat: THREE.LineDashedMaterial;
  dropLine: THREE.Line;
  dropPosAttr: THREE.BufferAttribute;
  dropMat: THREE.LineBasicMaterial;
  hpMarker: THREE.Mesh;
  hpMarkerMat: THREE.MeshBasicMaterial;
  craftPivot: THREE.Group;
  proceduralCraft: THREE.Group;
  nasaCraftGroup: THREE.Group | null;
  beaconSprite: THREE.Sprite;
  beaconMat: THREE.SpriteMaterial;
  beaconTex: THREE.CanvasTexture;
  pickSphere: THREE.Mesh;
  position: THREE.Vector3;
}

export function buildVoyagerOverlay(
  initialEpochDate: Date,
  terminationShockScene = 72,
  heliopauseScene = 80
): BuiltVoyagerOverlay {
  const root = new THREE.Group();
  root.name = 'voyager-missions-overlay';
  let disposed = false;

  const sharedPickGeo = new THREE.SphereGeometry(4.2, 12, 10);
  const sharedPickMat = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0,
    depthWrite: false,
    colorWrite: false,
  });

  const sharedHpGeo = new THREE.OctahedronGeometry(0.72, 0);

  const tracks = new Map<VoyagerId, BuiltVoyagerTrack>();
  const snapshots = {} as Record<VoyagerId, VoyagerEpochSnapshot>;
  const pickTargets: THREE.Object3D[] = [];

  for (const mission of VOYAGER_MISSIONS) {
    const snap = computeVoyagerSnapshot(
      mission,
      initialEpochDate,
      terminationShockScene,
      heliopauseScene
    );
    snapshots[mission.id] = snap;

    const accentColor = new THREE.Color(mission.colorHex);

    // 1. Outbound historical trajectory curve
    const historyVerts = new Float32Array(HISTORY_POINT_COUNT * 3);
    const historyPosAttr = new THREE.BufferAttribute(historyVerts, 3);
    const historyGeo = new THREE.BufferGeometry();
    historyGeo.setAttribute('position', historyPosAttr);
    const historyMat = new THREE.LineBasicMaterial({
      color: accentColor,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      fog: false,
    });
    const historyLine = new THREE.Line(historyGeo, historyMat);
    historyLine.frustumCulled = false;
    historyLine.renderOrder = 4;
    root.add(historyLine);

    // 2. Projected future interstellar vector (dashed)
    const futureVerts = new Float32Array(6);
    const futurePosAttr = new THREE.BufferAttribute(futureVerts, 3);
    const futureGeo = new THREE.BufferGeometry();
    futureGeo.setAttribute('position', futurePosAttr);
    const futureMat = new THREE.LineDashedMaterial({
      color: accentColor,
      dashSize: 1.6,
      gapSize: 1.3,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
      fog: false,
    });
    const futureLine = new THREE.Line(futureGeo, futureMat);
    futureLine.frustumCulled = false;
    futureLine.renderOrder = 4;
    root.add(futureLine);

    // 3. Ecliptic inclination drop-line from spacecraft to y = 0 plane (+35° N / -48° S clarity)
    const dropVerts = new Float32Array(6);
    const dropPosAttr = new THREE.BufferAttribute(dropVerts, 3);
    const dropGeo = new THREE.BufferGeometry();
    dropGeo.setAttribute('position', dropPosAttr);
    const dropMat = new THREE.LineBasicMaterial({
      color: accentColor,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      fog: false,
    });
    const dropLine = new THREE.Line(dropGeo, dropMat);
    dropLine.frustumCulled = false;
    root.add(dropLine);

    // 4. Heliopause crossing marker
    const hpMarkerMat = new THREE.MeshBasicMaterial({
      color: accentColor,
      transparent: true,
      opacity: 0.8,
      wireframe: true,
    });
    const hpMarker = new THREE.Mesh(sharedHpGeo, hpMarkerMat);
    root.add(hpMarker);

    // 5. Spacecraft 3D silhouette (immediate fallback) + authentic NASA Voyager GLB + luminous additive beacon
    const craftPivot = new THREE.Group();
    craftPivot.name = `craft-${mission.id}`;
    const craftMesh = createVoyagerCraftMesh(mission.colorHex);
    craftPivot.add(craftMesh);

    const beaconTex = createBeaconTexture(mission.colorHex);
    const beaconMat = new THREE.SpriteMaterial({
      map: beaconTex,
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const beaconSprite = new THREE.Sprite(beaconMat);
    beaconSprite.scale.set(5.4, 5.4, 1);
    craftPivot.add(beaconSprite);

    const pickSphere = new THREE.Mesh(sharedPickGeo, sharedPickMat);
    pickSphere.userData = { kind: 'voyager', id: mission.id };
    craftPivot.add(pickSphere);
    pickTargets.push(pickSphere);

    root.add(craftPivot);

    const trackEntry: BuiltVoyagerTrack = {
      id: mission.id,
      colorHex: mission.colorHex,
      historyLine,
      historyPosAttr,
      historyMat,
      futureLine,
      futurePosAttr,
      futureMat,
      dropLine,
      dropPosAttr,
      dropMat,
      hpMarker,
      hpMarkerMat,
      craftPivot,
      proceduralCraft: craftMesh,
      nasaCraftGroup: null,
      beaconSprite,
      beaconMat,
      beaconTex,
      pickSphere,
      position: new THREE.Vector3(),
    };
    tracks.set(mission.id, trackEntry);

    // Asynchronously upgrade procedural probe to NASA's real Voyager 3D GLB model (local-first, proxy fallback)
    const voyagerAsset = NASA_SPACECRAFT_ASSETS['voyager-probe'];
    if (voyagerAsset.repoPath) {
      void loadNormalizedGlbModel(resolveNasaAssetUrls(voyagerAsset.repoPath), {
        targetRadius: 1.45,
      }).then((nasaModel) => {
        if (!nasaModel || disposed) {
          if (nasaModel) disposeClonedModelTree(nasaModel, false);
          return;
        }
        trackEntry.nasaCraftGroup = nasaModel;
        trackEntry.craftPivot.add(nasaModel);
        trackEntry.proceduralCraft.visible = false;
      });
    }
  }

  let lastEpochMs = Number.NaN;

  function syncEpoch(epochDate: Date, tsScene: number, hpScene: number) {
    for (const mission of VOYAGER_MISSIONS) {
      const track = tracks.get(mission.id);
      if (!track) continue;

      const snap = computeVoyagerSnapshot(mission, epochDate, tsScene, hpScene);
      snapshots[mission.id] = snap;

      const { historyPoints, heliopausePoint, futurePoints } = sampleVoyagerTrajectoryPoints(
        snap,
        tsScene,
        hpScene
      );

      for (let i = 0; i < HISTORY_POINT_COUNT; i++) {
        const pt = historyPoints[Math.min(i, historyPoints.length - 1)];
        track.historyPosAttr.setXYZ(i, pt.x, pt.y, pt.z);
      }
      track.historyPosAttr.needsUpdate = true;

      track.futurePosAttr.setXYZ(0, futurePoints[0].x, futurePoints[0].y, futurePoints[0].z);
      track.futurePosAttr.setXYZ(1, futurePoints[1].x, futurePoints[1].y, futurePoints[1].z);
      track.futurePosAttr.needsUpdate = true;
      track.futureLine.computeLineDistances();

      track.dropPosAttr.setXYZ(0, snap.sceneX, snap.sceneY, snap.sceneZ);
      track.dropPosAttr.setXYZ(1, snap.sceneX, 0, snap.sceneZ);
      track.dropPosAttr.needsUpdate = true;

      track.hpMarker.position.set(heliopausePoint.x, heliopausePoint.y, heliopausePoint.z);
      track.hpMarker.visible = snap.sunDistanceAU >= mission.heliopauseCrossingAU;

      track.position.set(snap.sceneX, snap.sceneY, snap.sceneZ);
      track.craftPivot.position.copy(track.position);
      track.craftPivot.lookAt(_origin);
    }
  }

  syncEpoch(initialEpochDate, terminationShockScene, heliopauseScene);
  lastEpochMs = initialEpochDate.getTime();

  return {
    root,
    getPickTargets: () => pickTargets,
    getSpacecraftPosition: (id: VoyagerId, out: THREE.Vector3) => {
      const track = tracks.get(id);
      if (!track) return false;
      out.copy(track.position);
      return true;
    },
    getSnapshots: () => snapshots,
    update: ({
      epochDate,
      camera,
      selectedVoyagerId,
      terminationShockScene: tsScene,
      heliopauseScene: hpScene,
    }) => {
      const epochMs = epochDate.getTime();
      // Re-sample trajectories only when epoch drifts by > 6 hours (avoids idle buffer uploads)
      if (!Number.isFinite(lastEpochMs) || Math.abs(epochMs - lastEpochMs) > 21_600_000) {
        syncEpoch(epochDate, tsScene, hpScene);
        lastEpochMs = epochMs;
      }

      for (const mission of VOYAGER_MISSIONS) {
        const track = tracks.get(mission.id);
        if (!track) continue;

        const isSel = selectedVoyagerId === mission.id;
        _tmpPos.copy(track.position);
        const camDist = camera.position.distanceTo(_tmpPos);
        // Keep spacecraft legible from wide heliosphere framing down to close inspection
        const craftScale = THREE.MathUtils.clamp(camDist * 0.011, 0.72, 2.35) * (isSel ? 1.24 : 1.0);
        track.craftPivot.scale.setScalar(craftScale);

        track.historyMat.opacity = isSel ? 0.98 : 0.76;
        track.futureMat.opacity = isSel ? 0.72 : 0.42;
        track.dropMat.opacity = isSel ? 0.46 : 0.22;
        const modelWorldRadius = 1.45 * craftScale;
        const beaconFade = THREE.MathUtils.smoothstep(
          camDist,
          modelWorldRadius * 6,
          modelWorldRadius * 14
        );
        track.beaconMat.opacity = (isSel ? 1.0 : 0.82) * beaconFade;
        track.beaconSprite.visible = track.beaconMat.opacity > 0.01;
      }
    },
    dispose: () => {
      disposed = true;
      sharedPickGeo.dispose();
      sharedPickMat.dispose();
      sharedHpGeo.dispose();
      tracks.forEach((track) => {
        track.beaconTex.dispose();
        if (track.nasaCraftGroup) {
          track.craftPivot.remove(track.nasaCraftGroup);
          disposeClonedModelTree(track.nasaCraftGroup, false);
          track.nasaCraftGroup = null;
        }
      });
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
          if (obj.geometry !== sharedPickGeo && obj.geometry !== sharedHpGeo) {
            obj.geometry.dispose();
          }
          const mat = obj.material;
          if (mat !== sharedPickMat) {
            if (Array.isArray(mat)) {
              mat.forEach((m) => m.dispose());
            } else {
              mat.dispose();
            }
          }
        } else if (obj instanceof THREE.Sprite) {
          obj.material.dispose();
        }
      });
    },
  };
}
