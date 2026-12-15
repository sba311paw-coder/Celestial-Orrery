/**
 * 3D Three.js Gravity Assist Indicator Overlay:
 * Dynamically attaches to active slingshot target planets, displaying:
 * 1. Incoming approach trajectory (cyan) curving around the trailing hemisphere
 * 2. Outgoing boosted hyperbolic exit arc (emerald-gold) aligned with prograde velocity
 * 3. Animated spacecraft beacon gliding smoothly through periapsis boost
 * 4. Periapsis closest-approach marker ring + 3D prograde +Δv vector arrow
 */

import * as THREE from 'three';
import {
  getGravityAssistPathsForSystem,
  GravityAssistTelemetry,
  sampleInterplanetaryAssistPath,
  sampleLocalGravityAssistCurve,
  selectGravityAssistTargets,
} from '../data/gravityAssist';
import { StarSystemData } from '../data/systems';
import { applyFlatGuideBehindPlanetsMaterial, FLAT_GUIDE_RENDER_ORDER } from './celestialModels';

export interface GravityAssistWorldAnchor {
  telemetry: GravityAssistTelemetry;
  worldPosition: THREE.Vector3;
}

export interface BuiltGravityAssistOverlay {
  root: THREE.Group;
  update: (params: {
    system: StarSystemData;
    focusedBodyId: string | null;
    selectedPathId?: string | null;
    planetPositions: Map<string, THREE.Vector3>;
    planetVelocities: Map<string, THREE.Vector3>;
    elapsedSec: number;
    closeUpFade?: number;
  }) => GravityAssistWorldAnchor[];
  dispose: () => void;
}

interface SlingshotRig {
  planetId: string;
  telemetry: GravityAssistTelemetry;
  group: THREE.Group;
  probeBeacon: THREE.Mesh;
  probeHalo: THREE.Mesh;
  periapsisRing: THREE.Mesh;
  curveSamples: THREE.Vector3[];
  periapsisLocalPos: THREE.Vector3;
  worldAnchor: THREE.Vector3;
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
}

// Reusable module-scope math helpers (zero per-frame allocations)
const _radial = new THREE.Vector3();
const _prograde = new THREE.Vector3();
const _up = new THREE.Vector3();
const _rotMat = new THREE.Matrix4();
const _interpA = new THREE.Vector3();
const _interpB = new THREE.Vector3();
const _pathExitDir = new THREE.Vector3();
const _unitY = new THREE.Vector3(0, 1, 0);
const _colCyan = new THREE.Color('#38bdf8');
const _colTeal = new THREE.Color('#2dd4bf');
const _colGold = new THREE.Color('#fbbf24');
const _colScratch = new THREE.Color();

const MAX_TRANSFER_POINTS = 220;
const PULSE_PARTICLE_COUNT = 22;
const MAX_WAYPOINT_RINGS = 6;

function buildSlingshotRig(
  telemetry: GravityAssistTelemetry,
  planetVisualRadius: number
): SlingshotRig {
  const group = new THREE.Group();
  group.name = `gravity-assist-${telemetry.planetId}`;

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const periapsisScene = Math.max(planetVisualRadius * 1.78, 1.35);
  const rawSamples = sampleLocalGravityAssistCurve(
    periapsisScene,
    telemetry.deflectionAngleDeg,
    56
  );

  const curveSamples = rawSamples.map((s) => new THREE.Vector3(s.x, s.y, s.z));
  const midIdx = Math.floor(curveSamples.length / 2);
  const periapsisLocalPos = curveSamples[midIdx].clone();

  // ── 1. Incoming Trajectory Arc (Cyan) ──────────────────────────────────────
  const incomingPoints = curveSamples.slice(0, midIdx + 1);
  const incomingCurve = new THREE.CatmullRomCurve3(incomingPoints);
  const tubeRadius = Math.max(0.032, planetVisualRadius * 0.032);
  const incomingGeo = new THREE.TubeGeometry(incomingCurve, 32, tubeRadius, 8, false);
  const incomingMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const incomingMesh = new THREE.Mesh(incomingGeo, incomingMat);
  incomingMesh.renderOrder = FLAT_GUIDE_RENDER_ORDER + 4;
  group.add(incomingMesh);
  geometries.push(incomingGeo);
  materials.push(incomingMat);

  // ── 2. Outgoing Prograde Boosted Trajectory Arc (Emerald-Gold) ─────────────
  const outgoingPoints = curveSamples.slice(midIdx);
  const outgoingCurve = new THREE.CatmullRomCurve3(outgoingPoints);
  const outgoingGeo = new THREE.TubeGeometry(outgoingCurve, 32, tubeRadius * 1.25, 8, false);
  const outgoingMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(telemetry.accentHex),
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const outgoingMesh = new THREE.Mesh(outgoingGeo, outgoingMat);
  outgoingMesh.renderOrder = FLAT_GUIDE_RENDER_ORDER + 4;
  group.add(outgoingMesh);
  geometries.push(outgoingGeo);
  materials.push(outgoingMat);

  // Outgoing exit arrowhead cone
  const exitEnd = outgoingPoints[outgoingPoints.length - 1];
  const exitPrev = outgoingPoints[Math.max(0, outgoingPoints.length - 3)];
  const exitDir = new THREE.Vector3().subVectors(exitEnd, exitPrev).normalize();
  const exitConeGeo = new THREE.ConeGeometry(tubeRadius * 3.4, tubeRadius * 9.0, 12);
  const exitConeMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(telemetry.accentHex),
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const exitCone = new THREE.Mesh(exitConeGeo, exitConeMat);
  exitCone.position.copy(exitEnd);
  exitCone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), exitDir);
  exitCone.renderOrder = FLAT_GUIDE_RENDER_ORDER + 5;
  group.add(exitCone);
  geometries.push(exitConeGeo);
  materials.push(exitConeMat);

  // ── 3. Periapsis Closest-Approach Marker Ring & Radial Tether ──────────────
  const ringGeo = new THREE.RingGeometry(
    Math.max(0.14, planetVisualRadius * 0.16),
    Math.max(0.24, planetVisualRadius * 0.26),
    28
  );
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xfde047,
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const periapsisRing = new THREE.Mesh(ringGeo, ringMat);
  periapsisRing.position.copy(periapsisLocalPos);
  periapsisRing.rotation.x = -Math.PI * 0.5;
  periapsisRing.renderOrder = FLAT_GUIDE_RENDER_ORDER + 5;
  group.add(periapsisRing);
  geometries.push(ringGeo);
  materials.push(ringMat);

  // Radial guide from just outside the planet surface to periapsis (never inside planet)
  const tetherStart = periapsisLocalPos
    .clone()
    .setLength(Math.min(periapsisLocalPos.length() * 0.95, planetVisualRadius * 1.06));
  const tetherGeo = new THREE.BufferGeometry().setFromPoints([
    tetherStart,
    periapsisLocalPos,
  ]);
  const tetherMat = new THREE.LineBasicMaterial({
    color: 0xfde047,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  const tetherLine = new THREE.Line(tetherGeo, tetherMat);
  tetherLine.renderOrder = FLAT_GUIDE_RENDER_ORDER + 4;
  group.add(tetherLine);
  geometries.push(tetherGeo);
  materials.push(tetherMat);

  // Subtle slingshot capture ring around planet at periapsis distance
  const captureRingGeo = new THREE.RingGeometry(
    periapsisScene * 0.97,
    periapsisScene * 1.01,
    64
  );
  const captureRingMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.2,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const captureRing = new THREE.Mesh(captureRingGeo, captureRingMat);
  captureRing.rotation.x = -Math.PI * 0.5;
  captureRing.renderOrder = FLAT_GUIDE_RENDER_ORDER + 4;
  group.add(captureRing);
  geometries.push(captureRingGeo);
  materials.push(captureRingMat);

  // ── 4. +Δv Prograde Boost Vector Arrow (aligned with +Z orbital velocity) ─
  const boostLen = Math.max(
    periapsisScene * 0.72,
    Math.min(periapsisScene * 1.85, periapsisScene * (0.65 + telemetry.deltaVGainKmS * 0.085))
  );
  const arrowStart = periapsisLocalPos.clone().add(new THREE.Vector3(0, planetVisualRadius * 0.12, 0));
  const shaftGeo = new THREE.CylinderGeometry(tubeRadius * 0.85, tubeRadius * 0.85, boostLen, 8);
  const shaftMat = new THREE.MeshBasicMaterial({
    color: 0xfbbf24,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const shaftMesh = new THREE.Mesh(shaftGeo, shaftMat);
  shaftMesh.rotation.x = Math.PI * 0.5;
  shaftMesh.position.set(arrowStart.x, arrowStart.y, arrowStart.z + boostLen * 0.5);
  shaftMesh.renderOrder = FLAT_GUIDE_RENDER_ORDER + 5;
  group.add(shaftMesh);
  geometries.push(shaftGeo);
  materials.push(shaftMat);

  const arrowHeadGeo = new THREE.ConeGeometry(tubeRadius * 2.8, tubeRadius * 7.5, 12);
  const arrowHeadMat = new THREE.MeshBasicMaterial({
    color: 0xfde047,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const arrowHead = new THREE.Mesh(arrowHeadGeo, arrowHeadMat);
  arrowHead.rotation.x = Math.PI * 0.5;
  arrowHead.position.set(arrowStart.x, arrowStart.y, arrowStart.z + boostLen + tubeRadius * 3.5);
  arrowHead.renderOrder = FLAT_GUIDE_RENDER_ORDER + 6;
  group.add(arrowHead);
  geometries.push(arrowHeadGeo);
  materials.push(arrowHeadMat);

  // ── 5. Animated Spacecraft Slingshot Beacon ────────────────────────────────
  const probeGeo = new THREE.OctahedronGeometry(Math.max(0.11, planetVisualRadius * 0.13), 0);
  const probeMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.98,
    depthWrite: false,
  });
  const probeBeacon = new THREE.Mesh(probeGeo, probeMat);
  probeBeacon.renderOrder = FLAT_GUIDE_RENDER_ORDER + 7;
  group.add(probeBeacon);
  geometries.push(probeGeo);
  materials.push(probeMat);

  const haloGeo = new THREE.SphereGeometry(Math.max(0.24, planetVisualRadius * 0.28), 16, 16);
  const haloMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(telemetry.accentHex),
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const probeHalo = new THREE.Mesh(haloGeo, haloMat);
  probeHalo.renderOrder = FLAT_GUIDE_RENDER_ORDER + 6;
  group.add(probeHalo);
  geometries.push(haloGeo);
  materials.push(haloMat);

  for (let m = 0; m < materials.length; m++) {
    const mat = materials[m];
    applyFlatGuideBehindPlanetsMaterial(mat);
    mat.userData.baseOpacity = mat.opacity;
  }

  return {
    planetId: telemetry.planetId,
    telemetry,
    group,
    probeBeacon,
    probeHalo,
    periapsisRing,
    curveSamples,
    periapsisLocalPos,
    worldAnchor: new THREE.Vector3(),
    geometries,
    materials,
  };
}

export function buildGravityAssistOverlay(system: StarSystemData): BuiltGravityAssistOverlay {
  const root = new THREE.Group();
  root.name = `gravity-assist-overlay-${system.id}`;

  const rigs = new Map<string, SlingshotRig>();
  const anchors: GravityAssistWorldAnchor[] = [];

  // ── Interplanetary Multi-Planet Gravity Assist Path Objects (zero per-frame allocations) ─
  const pathGroup = new THREE.Group();
  pathGroup.name = `gravity-assist-transfer-path-${system.id}`;
  root.add(pathGroup);

  const linePositions = new Float32Array(MAX_TRANSFER_POINTS * 3);
  const lineColors = new Float32Array(MAX_TRANSFER_POINTS * 3);
  const lineGeo = new THREE.BufferGeometry();
  const linePosAttr = new THREE.BufferAttribute(linePositions, 3);
  linePosAttr.setUsage(THREE.DynamicDrawUsage);
  const lineColAttr = new THREE.BufferAttribute(lineColors, 3);
  lineColAttr.setUsage(THREE.DynamicDrawUsage);
  lineGeo.setAttribute('position', linePosAttr);
  lineGeo.setAttribute('color', lineColAttr);
  lineGeo.setDrawRange(0, 0);

  const lineMat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.86,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const transferLine = new THREE.Line(lineGeo, lineMat);
  transferLine.frustumCulled = false;
  transferLine.renderOrder = FLAT_GUIDE_RENDER_ORDER + 4;
  pathGroup.add(transferLine);

  // Subtle elevated shadow/ribbon echo line for visual thickness in deep space
  const ribbonPositions = new Float32Array(MAX_TRANSFER_POINTS * 3);
  const ribbonGeo = new THREE.BufferGeometry();
  const ribbonPosAttr = new THREE.BufferAttribute(ribbonPositions, 3);
  ribbonPosAttr.setUsage(THREE.DynamicDrawUsage);
  ribbonGeo.setAttribute('position', ribbonPosAttr);
  ribbonGeo.setAttribute('color', lineColAttr);
  ribbonGeo.setDrawRange(0, 0);
  const ribbonMat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const transferRibbon = new THREE.Line(ribbonGeo, ribbonMat);
  transferRibbon.frustumCulled = false;
  transferRibbon.renderOrder = FLAT_GUIDE_RENDER_ORDER + 4;
  pathGroup.add(transferRibbon);

  // Streaming energy pulses flowing along the full interplanetary gravity assist path
  const pulsePositions = new Float32Array(PULSE_PARTICLE_COUNT * 3);
  const pulseColors = new Float32Array(PULSE_PARTICLE_COUNT * 3);
  const pulseGeo = new THREE.BufferGeometry();
  const pulsePosAttr = new THREE.BufferAttribute(pulsePositions, 3);
  pulsePosAttr.setUsage(THREE.DynamicDrawUsage);
  const pulseColAttr = new THREE.BufferAttribute(pulseColors, 3);
  pulseColAttr.setUsage(THREE.DynamicDrawUsage);
  pulseGeo.setAttribute('position', pulsePosAttr);
  pulseGeo.setAttribute('color', pulseColAttr);

  const pulseMat = new THREE.PointsMaterial({
    size: 0.55,
    vertexColors: true,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  const pulsePoints = new THREE.Points(pulseGeo, pulseMat);
  pulsePoints.frustumCulled = false;
  pulsePoints.renderOrder = FLAT_GUIDE_RENDER_ORDER + 6;
  pathGroup.add(pulsePoints);

  // Interplanetary Escape Arrowhead Cone at end of final boosted tail
  const pathExitConeGeo = new THREE.ConeGeometry(0.28, 0.95, 12);
  const pathExitConeMat = new THREE.MeshBasicMaterial({
    color: 0xfbbf24,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const pathExitCone = new THREE.Mesh(pathExitConeGeo, pathExitConeMat);
  pathExitCone.renderOrder = FLAT_GUIDE_RENDER_ORDER + 6;
  pathExitCone.visible = false;
  pathGroup.add(pathExitCone);

  // Interplanetary Long-Range Craft Beacon gliding along the entire multi-planet route
  const craftGeo = new THREE.OctahedronGeometry(0.24, 0);
  const craftMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.98,
    depthWrite: false,
  });
  const craftBeacon = new THREE.Mesh(craftGeo, craftMat);
  craftBeacon.renderOrder = FLAT_GUIDE_RENDER_ORDER + 7;
  craftBeacon.visible = false;
  pathGroup.add(craftBeacon);

  const craftHaloGeo = new THREE.SphereGeometry(0.54, 16, 16);
  const craftHaloMat = new THREE.MeshBasicMaterial({
    color: 0x34d399,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const craftHalo = new THREE.Mesh(craftHaloGeo, craftHaloMat);
  craftHalo.renderOrder = FLAT_GUIDE_RENDER_ORDER + 6;
  craftHalo.visible = false;
  pathGroup.add(craftHalo);

  // Reusable flyby waypoint rings around planets along the active multi-planet path
  const waypointRingGeo = new THREE.RingGeometry(0.86, 1.0, 36);
  const waypointRings: THREE.Mesh[] = [];
  const waypointMaterials: THREE.MeshBasicMaterial[] = [];
  for (let i = 0; i < MAX_WAYPOINT_RINGS; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: i === 0 ? 0x38bdf8 : i === 1 ? 0x34d399 : 0xfbbf24,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const ring = new THREE.Mesh(waypointRingGeo, mat);
    ring.rotation.x = -Math.PI * 0.5;
    ring.visible = false;
    ring.renderOrder = FLAT_GUIDE_RENDER_ORDER + 5;
    pathGroup.add(ring);
    waypointRings.push(ring);
    waypointMaterials.push(mat);
  }

  const pathMaterials: THREE.Material[] = [
    lineMat,
    ribbonMat,
    pulseMat,
    pathExitConeMat,
    craftMat,
    craftHaloMat,
    ...waypointMaterials,
  ];
  for (let m = 0; m < pathMaterials.length; m++) {
    applyFlatGuideBehindPlanetsMaterial(pathMaterials[m]);
    pathMaterials[m].userData.baseOpacity = pathMaterials[m].opacity;
  }

  const cachedPaths = getGravityAssistPathsForSystem(system);
  const waypointScratch: Array<{ x: number; y: number; z: number }> = [];

  const disposeRig = (rig: SlingshotRig) => {
    root.remove(rig.group);
    for (const g of rig.geometries) g.dispose();
    for (const m of rig.materials) m.dispose();
  };

  const update: BuiltGravityAssistOverlay['update'] = ({
    system: curSys,
    focusedBodyId,
    selectedPathId = null,
    planetPositions,
    planetVelocities,
    elapsedSec,
    closeUpFade = 1,
  }) => {
    const clampedFade = Math.max(0, Math.min(1, closeUpFade));
    for (let m = 0; m < pathMaterials.length; m++) {
      const mat = pathMaterials[m];
      const baseOp = typeof mat.userData.baseOpacity === 'number' ? mat.userData.baseOpacity : 1;
      mat.opacity = baseOp * clampedFade;
    }
    rigs.forEach((rig) => {
      for (let m = 0; m < rig.materials.length; m++) {
        const mat = rig.materials[m];
        const baseOp = typeof mat.userData.baseOpacity === 'number' ? mat.userData.baseOpacity : 1;
        mat.opacity = baseOp * clampedFade;
      }
    });
    if (clampedFade <= 0.004) {
      root.visible = false;
      anchors.length = 0;
      return anchors;
    }
    root.visible = true;
    // ── A. Update Multi-Planet Curved Interplanetary Gravity Assist Path ───────
    const activePath =
      (selectedPathId ? cachedPaths.find((p) => p.id === selectedPathId) : null) ??
      cachedPaths[0] ??
      null;

    waypointScratch.length = 0;
    if (activePath) {
      for (let i = 0; i < activePath.planetIds.length; i++) {
        const pid = activePath.planetIds[i];
        const pos = planetPositions.get(pid);
        if (pos) {
          waypointScratch.push({ x: pos.x, y: pos.y, z: pos.z });
        }
      }
    }

    if (activePath && waypointScratch.length >= 2) {
      pathGroup.visible = true;
      const samples = sampleInterplanetaryAssistPath(waypointScratch, 26);
      const count = Math.min(MAX_TRANSFER_POINTS, samples.length);
      for (let i = 0; i < count; i++) {
        const pt = samples[i];
        const frac = count > 1 ? i / (count - 1) : 0;
        linePositions[i * 3] = pt.x;
        linePositions[i * 3 + 1] = pt.y;
        linePositions[i * 3 + 2] = pt.z;

        ribbonPositions[i * 3] = pt.x;
        ribbonPositions[i * 3 + 1] = pt.y + 0.14;
        ribbonPositions[i * 3 + 2] = pt.z;

        if (frac < 0.5) {
          _colScratch.copy(_colCyan).lerp(_colTeal, frac * 2);
        } else {
          _colScratch.copy(_colTeal).lerp(_colGold, (frac - 0.5) * 2);
        }
        lineColors[i * 3] = _colScratch.r;
        lineColors[i * 3 + 1] = _colScratch.g;
        lineColors[i * 3 + 2] = _colScratch.b;
      }
      linePosAttr.needsUpdate = true;
      ribbonPosAttr.needsUpdate = true;
      lineColAttr.needsUpdate = true;
      lineGeo.setDrawRange(0, count);
      ribbonGeo.setDrawRange(0, count);

      // Update streaming energy pulses along the full path
      const maxIdx = Math.max(1, count - 1);
      for (let p = 0; p < PULSE_PARTICLE_COUNT; p++) {
        const u = (elapsedSec * 0.12 + p / PULSE_PARTICLE_COUNT) % 1;
        // Slight acceleration across outer legs after slingshot boosts
        const accelU = Math.pow(u, 0.88);
        const fIdx = accelU * maxIdx;
        const i0 = Math.floor(fIdx);
        const i1 = Math.min(maxIdx, i0 + 1);
        const alpha = fIdx - i0;

        pulsePositions[p * 3] =
          linePositions[i0 * 3] + (linePositions[i1 * 3] - linePositions[i0 * 3]) * alpha;
        pulsePositions[p * 3 + 1] =
          linePositions[i0 * 3 + 1] +
          (linePositions[i1 * 3 + 1] - linePositions[i0 * 3 + 1]) * alpha;
        pulsePositions[p * 3 + 2] =
          linePositions[i0 * 3 + 2] +
          (linePositions[i1 * 3 + 2] - linePositions[i0 * 3 + 2]) * alpha;

        if (accelU < 0.5) {
          _colScratch.copy(_colCyan).lerp(_colTeal, accelU * 2);
        } else {
          _colScratch.copy(_colTeal).lerp(_colGold, (accelU - 0.5) * 2);
        }
        pulseColors[p * 3] = _colScratch.r;
        pulseColors[p * 3 + 1] = _colScratch.g;
        pulseColors[p * 3 + 2] = _colScratch.b;
      }
      pulsePosAttr.needsUpdate = true;
      pulseColAttr.needsUpdate = true;

      // Update interplanetary craft beacon gliding along the entire path
      const craftU = Math.pow((elapsedSec * 0.085) % 1, 0.86);
      const cfIdx = craftU * maxIdx;
      const ci0 = Math.floor(cfIdx);
      const ci1 = Math.min(maxIdx, ci0 + 1);
      const cAlpha = cfIdx - ci0;
      craftBeacon.visible = true;
      craftHalo.visible = true;
      craftBeacon.position.set(
        linePositions[ci0 * 3] + (linePositions[ci1 * 3] - linePositions[ci0 * 3]) * cAlpha,
        linePositions[ci0 * 3 + 1] +
          (linePositions[ci1 * 3 + 1] - linePositions[ci0 * 3 + 1]) * cAlpha,
        linePositions[ci0 * 3 + 2] +
          (linePositions[ci1 * 3 + 2] - linePositions[ci0 * 3 + 2]) * cAlpha
      );
      craftBeacon.rotation.y = elapsedSec * 2.2;
      craftBeacon.rotation.x = elapsedSec * 1.1;
      craftHalo.position.copy(craftBeacon.position);
      craftHalo.scale.setScalar(0.95 + craftU * 0.55);

      // Escape arrowhead cone at tip of boosted tail
      if (count >= 3) {
        const last = (count - 1) * 3;
        const prev = (count - 3) * 3;
        pathExitCone.position.set(
          linePositions[last],
          linePositions[last + 1],
          linePositions[last + 2]
        );
        _pathExitDir.set(
          linePositions[last] - linePositions[prev],
          linePositions[last + 1] - linePositions[prev + 1],
          linePositions[last + 2] - linePositions[prev + 2]
        );
        if (_pathExitDir.lengthSq() > 1e-6) {
          _pathExitDir.normalize();
          pathExitCone.quaternion.setFromUnitVectors(_unitY, _pathExitDir);
          pathExitCone.visible = true;
        }
      }

      // Position flyby waypoint rings around every planet in the mission chain
      for (let i = 0; i < MAX_WAYPOINT_RINGS; i++) {
        const ring = waypointRings[i];
        if (i < activePath.planetIds.length) {
          const pid = activePath.planetIds[i];
          const pPos = planetPositions.get(pid);
          const pData = curSys.planets.find((pl) => pl.id === pid);
          if (pPos && pData) {
            ring.visible = true;
            ring.position.copy(pPos);
            const ringScale = Math.max(pData.visualRadius * 2.25, 1.45);
            ring.scale.setScalar(ringScale);
            ring.rotation.z = elapsedSec * (0.45 + i * 0.12);
          } else {
            ring.visible = false;
          }
        } else {
          ring.visible = false;
        }
      }
    } else {
      pathGroup.visible = false;
      lineGeo.setDrawRange(0, 0);
      ribbonGeo.setDrawRange(0, 0);
      pathExitCone.visible = false;
      craftBeacon.visible = false;
      craftHalo.visible = false;
      for (let i = 0; i < MAX_WAYPOINT_RINGS; i++) {
        waypointRings[i].visible = false;
      }
    }

    // ── B. Update Local Hyperbolic Slingshot Rigs & Periapsis Telemetry Anchors ─
    const targets = selectGravityAssistTargets(curSys, focusedBodyId, 2);
    const activeIds = new Set(targets.map((t) => t.planetId));

    // Remove rigs no longer needed
    for (const [id, rig] of rigs.entries()) {
      if (!activeIds.has(id)) {
        disposeRig(rig);
        rigs.delete(id);
      }
    }

    anchors.length = 0;

    for (let idx = 0; idx < targets.length; idx++) {
      const telemetry = targets[idx];
      const planetPos = planetPositions.get(telemetry.planetId);
      if (!planetPos) continue;

      let rig = rigs.get(telemetry.planetId);
      if (!rig) {
        const planetData = curSys.planets.find((p) => p.id === telemetry.planetId);
        const radius = planetData?.visualRadius ?? 1.0;
        rig = buildSlingshotRig(telemetry, radius);
        rigs.set(telemetry.planetId, rig);
        root.add(rig.group);
      }

      // Build orthonormal local frame: +X = radial outward, +Z = prograde orbital velocity, +Y = orbit normal
      _radial.copy(planetPos);
      if (_radial.lengthSq() < 1e-6) {
        _radial.set(1, 0, 0);
      } else {
        _radial.normalize();
      }

      const vel = planetVelocities.get(telemetry.planetId);
      if (vel && vel.lengthSq() > 1e-8) {
        _prograde.copy(vel).normalize();
      } else {
        // Fallback prograde tangent in XZ plane
        _prograde.set(-_radial.z, 0, _radial.x).normalize();
      }

      _up.crossVectors(_prograde, _radial);
      if (_up.lengthSq() < 1e-6) {
        _up.set(0, 1, 0);
      } else {
        _up.normalize();
      }
      // Re-orthogonalize radial so basis is strictly orthonormal
      _radial.crossVectors(_up, _prograde).normalize();

      _rotMat.makeBasis(_radial, _up, _prograde);
      rig.group.position.copy(planetPos);
      rig.group.quaternion.setFromRotationMatrix(_rotMat);

      // Animate spacecraft beacon smoothly accelerating through periapsis (Oberth speedup!)
      const rawPhase = (elapsedSec * 0.26 + idx * 0.42) % 1;
      const speedBiasedT =
        rawPhase < 0.5
          ? 0.5 * Math.pow(rawPhase * 2, 1.15)
          : 0.5 + 0.5 * (1 - Math.pow((1 - rawPhase) * 2, 0.72));

      const maxIdx = rig.curveSamples.length - 1;
      const exactIdx = speedBiasedT * maxIdx;
      const i0 = Math.floor(exactIdx);
      const i1 = Math.min(maxIdx, i0 + 1);
      const frac = exactIdx - i0;

      _interpA.copy(rig.curveSamples[i0]);
      _interpB.copy(rig.curveSamples[i1]);
      rig.probeBeacon.position.lerpVectors(_interpA, _interpB, frac);
      rig.probeBeacon.rotation.y = elapsedSec * 2.4;
      rig.probeBeacon.rotation.x = elapsedSec * 1.3;
      rig.probeHalo.position.copy(rig.probeBeacon.position);

      const postBoostScale = speedBiasedT >= 0.5 ? 1.22 : 0.92;
      rig.probeHalo.scale.setScalar(postBoostScale);
      rig.periapsisRing.rotation.z = elapsedSec * 0.7;

      // Compute world-space anchor at periapsis for projected HUD telemetry badge
      rig.worldAnchor
        .copy(rig.periapsisLocalPos)
        .applyQuaternion(rig.group.quaternion)
        .add(rig.group.position);

      anchors.push({
        telemetry: rig.telemetry,
        worldPosition: rig.worldAnchor,
      });
    }

    return anchors;
  };

  const dispose = () => {
    for (const rig of rigs.values()) {
      disposeRig(rig);
    }
    rigs.clear();
    lineGeo.dispose();
    lineMat.dispose();
    ribbonGeo.dispose();
    ribbonMat.dispose();
    pulseGeo.dispose();
    pulseMat.dispose();
    pathExitConeGeo.dispose();
    pathExitConeMat.dispose();
    craftGeo.dispose();
    craftMat.dispose();
    craftHaloGeo.dispose();
    craftHaloMat.dispose();
    waypointRingGeo.dispose();
    for (const m of waypointMaterials) m.dispose();
  };

  return { root, update, dispose };
}
