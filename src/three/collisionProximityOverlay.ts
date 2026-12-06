import * as THREE from 'three';
import {
  buildCollisionProximityPairs,
  evaluatePairProximity,
  formatProximityDistanceAU,
  getProximitySeverityStyle,
  ProximityPairConfig,
  ProximitySeverity,
  shortProximityBodyName,
} from '../data/collisionProximity';
import { StarSystemData } from '../data/systems';

export interface ProximityBodyCoord {
  /** Rendered 3D scene coordinates */
  sceneX: number;
  sceneY: number;
  sceneZ: number;
  /** Physical heliocentric Keplerian coordinates in AU */
  physX: number;
  physY: number;
  physZ: number;
}

export interface ActiveProximitySnapshot {
  id: string;
  bodyAId: string;
  bodyBId: string;
  bodyAName: string;
  bodyBName: string;
  bodyAColor: string;
  bodyBColor: string;
  isStarPair: boolean;
  active: boolean;
  severity: ProximitySeverity;
  severityLabel: string;
  cssHex: string;
  badgeBorderClass: string;
  badgeTextClass: string;
  distanceAU: number;
  formattedDistance: string;
  hillRatio: number;
  thresholdAU: number;
  normalizedCloseness: number;
  opacity: number;
  midX: number;
  midY: number;
  midZ: number;
}

interface BuiltProximityPairVisual {
  config: ProximityPairConfig;
  group: THREE.Group;
  connectorLine: THREE.Line;
  caliperTicks: THREE.LineSegments;
  ringA: THREE.Mesh;
  ringB: THREE.Mesh;
  midpointBeacon: THREE.Mesh;
  snapshot: ActiveProximitySnapshot;
}

export interface BuiltCollisionProximityOverlay {
  root: THREE.Group;
  pairs: ReadonlyArray<ActiveProximitySnapshot>;
  update: (
    planetCoords: ReadonlyArray<ProximityBodyCoord>,
    focusedBodyId: string | null,
    elapsedSec: number
  ) => void;
}

const STAR_ORIGIN_COORD: ProximityBodyCoord = {
  sceneX: 0,
  sceneY: 0,
  sceneZ: 0,
  physX: 0,
  physY: 0,
  physZ: 0,
};

// Module-scope pre-allocated scratch vectors (zero GC per frame)
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vMid = new THREE.Vector3();
const _vDir = new THREE.Vector3();
const _vPerp = new THREE.Vector3();
const _vStart = new THREE.Vector3();
const _vEnd = new THREE.Vector3();
const _tmpColor = new THREE.Color();

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Builds color-coded 3D close-approach distance markers (rangefinder caliper lines,
 * end-cap ticks, warning rings, and midpoint beacons) between bodies whenever their
 * physical separation enters the dynamically calculated close-approach threshold.
 */
export function buildCollisionProximityOverlay(
  system: StarSystemData
): BuiltCollisionProximityOverlay {
  const root = new THREE.Group();
  root.name = 'collision-proximity-overlay';

  const configs = buildCollisionProximityPairs(system);
  const builtPairs: BuiltProximityPairVisual[] = [];
  const snapshots: ActiveProximitySnapshot[] = [];

  for (let i = 0; i < configs.length; i++) {
    const cfg = configs[i];
    const defaultStyle = getProximitySeverityStyle('advisory');

    const group = new THREE.Group();
    group.visible = false;

    // 1. Primary 3D distance caliper line spanning between Body A and Body B
    const lineGeo = new THREE.BufferGeometry();
    const lineAttr = new THREE.BufferAttribute(new Float32Array(2 * 3), 3);
    lineAttr.setUsage(THREE.DynamicDrawUsage);
    lineGeo.setAttribute('position', lineAttr);
    const connectorLine = new THREE.Line(
      lineGeo,
      new THREE.LineBasicMaterial({
        color: defaultStyle.colorHex,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    connectorLine.frustumCulled = false;
    connectorLine.renderOrder = 5;
    group.add(connectorLine);

    // 2. Precision caliper end-cap ticks + midpoint rangefinder cross-tick (3 line segments = 6 vertices)
    const ticksGeo = new THREE.BufferGeometry();
    const ticksAttr = new THREE.BufferAttribute(new Float32Array(6 * 3), 3);
    ticksAttr.setUsage(THREE.DynamicDrawUsage);
    ticksGeo.setAttribute('position', ticksAttr);
    const caliperTicks = new THREE.LineSegments(
      ticksGeo,
      new THREE.LineBasicMaterial({
        color: defaultStyle.accentHex,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    caliperTicks.frustumCulled = false;
    caliperTicks.renderOrder = 5;
    group.add(caliperTicks);

    // 3. Proximity warning collars around Body A and Body B
    const visRA = cfg.bodyA.visualRadius;
    const clearA = cfg.bodyA.rings ? cfg.bodyA.rings.outerScale * 1.1 : 1.0;
    const ringAGeo = new THREE.RingGeometry(
      visRA * Math.max(1.52, clearA * 1.18),
      visRA * Math.max(1.76, clearA * 1.34),
      44
    );
    ringAGeo.rotateX(-Math.PI / 2);
    const ringA = new THREE.Mesh(
      ringAGeo,
      new THREE.MeshBasicMaterial({
        color: defaultStyle.colorHex,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.8,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    ringA.renderOrder = 4;
    group.add(ringA);

    const visRB = cfg.bodyB.visualRadius;
    const clearB = cfg.bodyB.rings ? cfg.bodyB.rings.outerScale * 1.1 : 1.0;
    const ringBGeo = new THREE.RingGeometry(
      visRB * Math.max(1.52, clearB * 1.18),
      visRB * Math.max(1.76, clearB * 1.34),
      44
    );
    ringBGeo.rotateX(-Math.PI / 2);
    const ringB = new THREE.Mesh(
      ringBGeo,
      new THREE.MeshBasicMaterial({
        color: defaultStyle.colorHex,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.8,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    ringB.renderOrder = 4;
    group.add(ringB);

    // 4. Midpoint distance beacon
    const beaconRadius = THREE.MathUtils.clamp((visRA + visRB) * 0.12, 0.16, 0.42);
    const midpointBeacon = new THREE.Mesh(
      new THREE.OctahedronGeometry(beaconRadius, 0),
      new THREE.MeshBasicMaterial({
        color: defaultStyle.accentHex,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    midpointBeacon.renderOrder = 6;
    group.add(midpointBeacon);

    root.add(group);

    const snapshot: ActiveProximitySnapshot = {
      id: cfg.id,
      bodyAId: cfg.bodyA.id,
      bodyBId: cfg.bodyB.id,
      bodyAName: shortProximityBodyName(cfg.bodyA.name),
      bodyBName: shortProximityBodyName(cfg.bodyB.name),
      bodyAColor: cfg.bodyA.swatchColor,
      bodyBColor: cfg.bodyB.swatchColor,
      isStarPair: cfg.isStarPair,
      active: false,
      severity: 'advisory',
      severityLabel: defaultStyle.label,
      cssHex: defaultStyle.cssHex,
      badgeBorderClass: defaultStyle.badgeBorderClass,
      badgeTextClass: defaultStyle.badgeTextClass,
      distanceAU: Infinity,
      formattedDistance: '—',
      hillRatio: Infinity,
      thresholdAU: cfg.thresholdAU,
      normalizedCloseness: 0,
      opacity: 0,
      midX: 0,
      midY: 0,
      midZ: 0,
    };

    snapshots.push(snapshot);
    builtPairs.push({
      config: cfg,
      group,
      connectorLine,
      caliperTicks,
      ringA,
      ringB,
      midpointBeacon,
      snapshot,
    });
  }

  const update = (
    planetCoords: ReadonlyArray<ProximityBodyCoord>,
    focusedBodyId: string | null,
    elapsedSec: number
  ) => {
    for (let i = 0; i < builtPairs.length; i++) {
      const pair = builtPairs[i];
      const cfg = pair.config;
      const coordA = cfg.indexA === -1 ? STAR_ORIGIN_COORD : planetCoords[cfg.indexA];
      const coordB = planetCoords[cfg.indexB];

      if (!coordA || !coordB) {
        pair.group.visible = false;
        pair.snapshot.active = false;
        pair.snapshot.opacity = 0;
        continue;
      }

      const dPhysX = coordB.physX - coordA.physX;
      const dPhysY = coordB.physY - coordA.physY;
      const dPhysZ = coordB.physZ - coordA.physZ;
      const distanceAU = Math.hypot(dPhysX, dPhysY, dPhysZ);

      const evalResult = evaluatePairProximity(cfg, distanceAU);
      if (!evalResult.isWithinThreshold) {
        pair.group.visible = false;
        pair.snapshot.active = false;
        pair.snapshot.opacity = 0;
        pair.snapshot.distanceAU = distanceAU;
        continue;
      }

      const fadeIn = smoothstep(0.0, 0.14, evalResult.normalizedCloseness);
      const isFocusedPair =
        focusedBodyId !== null &&
        (focusedBodyId === cfg.bodyA.id || focusedBodyId === cfg.bodyB.id);
      const focusWeight =
        focusedBodyId === null ? 1.0 : isFocusedPair ? 1.0 : 0.45;
      const opacity = THREE.MathUtils.clamp((0.32 + 0.68 * fadeIn) * focusWeight, 0.12, 1.0);

      pair.group.visible = true;

      _vA.set(coordA.sceneX, coordA.sceneY, coordA.sceneZ);
      _vB.set(coordB.sceneX, coordB.sceneY, coordB.sceneZ);
      _vDir.copy(_vB).sub(_vA);
      const sceneSpan = _vDir.length();
      if (sceneSpan < 1e-4) {
        pair.group.visible = false;
        pair.snapshot.active = false;
        continue;
      }
      _vDir.multiplyScalar(1 / sceneSpan);

      // Trim connector ends cleanly at each body's outer halo edge
      const padA = Math.min(sceneSpan * 0.25, cfg.bodyA.visualRadius * 1.65);
      const padB = Math.min(sceneSpan * 0.25, cfg.bodyB.visualRadius * 1.65);
      _vStart.copy(_vA).addScaledVector(_vDir, padA);
      _vEnd.copy(_vB).addScaledVector(_vDir, -padB);
      _vMid.copy(_vStart).add(_vEnd).multiplyScalar(0.5);

      // Update main distance caliper line
      const lineAttr = pair.connectorLine.geometry.getAttribute(
        'position'
      ) as THREE.BufferAttribute;
      lineAttr.setXYZ(0, _vStart.x, _vStart.y, _vStart.z);
      lineAttr.setXYZ(1, _vEnd.x, _vEnd.y, _vEnd.z);
      lineAttr.needsUpdate = true;

      // Update perpendicular caliper ticks at start, midpoint, and end
      _vPerp.set(-_vDir.z, 0, _vDir.x);
      const perpLen = _vPerp.length();
      if (perpLen < 1e-4) {
        _vPerp.set(1, 0, 0);
      } else {
        _vPerp.multiplyScalar(1 / perpLen);
      }
      const tickHalf = THREE.MathUtils.clamp(sceneSpan * 0.055, 0.25, 1.35);
      const midTickHalf = tickHalf * 0.68;
      const ticksAttr = pair.caliperTicks.geometry.getAttribute(
        'position'
      ) as THREE.BufferAttribute;
      // Start end-cap tick
      ticksAttr.setXYZ(
        0,
        _vStart.x - _vPerp.x * tickHalf,
        _vStart.y,
        _vStart.z - _vPerp.z * tickHalf
      );
      ticksAttr.setXYZ(
        1,
        _vStart.x + _vPerp.x * tickHalf,
        _vStart.y,
        _vStart.z + _vPerp.z * tickHalf
      );
      // End end-cap tick
      ticksAttr.setXYZ(
        2,
        _vEnd.x - _vPerp.x * tickHalf,
        _vEnd.y,
        _vEnd.z - _vPerp.z * tickHalf
      );
      ticksAttr.setXYZ(
        3,
        _vEnd.x + _vPerp.x * tickHalf,
        _vEnd.y,
        _vEnd.z + _vPerp.z * tickHalf
      );
      // Midpoint cross-tick
      ticksAttr.setXYZ(
        4,
        _vMid.x - _vPerp.x * midTickHalf,
        _vMid.y,
        _vMid.z - _vPerp.z * midTickHalf
      );
      ticksAttr.setXYZ(
        5,
        _vMid.x + _vPerp.x * midTickHalf,
        _vMid.y,
        _vMid.z + _vPerp.z * midTickHalf
      );
      ticksAttr.needsUpdate = true;

      // Apply severity color & opacity
      const style = evalResult.style;
      _tmpColor.setHex(style.colorHex);
      const lineMat = pair.connectorLine.material as THREE.LineBasicMaterial;
      lineMat.color.copy(_tmpColor);
      lineMat.opacity = 0.88 * opacity;

      const tickMat = pair.caliperTicks.material as THREE.LineBasicMaterial;
      tickMat.color.setHex(style.accentHex);
      tickMat.opacity = 0.92 * opacity;

      const ringPulse =
        evalResult.severity === 'critical'
          ? 1 + 0.08 * Math.sin(elapsedSec * 5.2)
          : 1 + 0.04 * Math.sin(elapsedSec * 3.0);

      pair.ringA.position.copy(_vA);
      pair.ringA.scale.setScalar(ringPulse);
      const ringAMat = pair.ringA.material as THREE.MeshBasicMaterial;
      ringAMat.color.copy(_tmpColor);
      ringAMat.opacity = 0.78 * opacity;

      pair.ringB.position.copy(_vB);
      pair.ringB.scale.setScalar(ringPulse);
      const ringBMat = pair.ringB.material as THREE.MeshBasicMaterial;
      ringBMat.color.copy(_tmpColor);
      ringBMat.opacity = 0.78 * opacity;

      pair.midpointBeacon.position.copy(_vMid);
      pair.midpointBeacon.rotation.y = elapsedSec * 1.8;
      const midMat = pair.midpointBeacon.material as THREE.MeshBasicMaterial;
      midMat.color.setHex(style.accentHex);
      midMat.opacity = 0.95 * opacity;

      // Update live snapshot for DOM distance label projection & HUD legend
      const snap = pair.snapshot;
      snap.active = true;
      snap.severity = evalResult.severity;
      snap.severityLabel = style.label;
      snap.cssHex = style.cssHex;
      snap.badgeBorderClass = style.badgeBorderClass;
      snap.badgeTextClass = style.badgeTextClass;
      snap.distanceAU = evalResult.distanceAU;
      snap.formattedDistance = formatProximityDistanceAU(evalResult.distanceAU);
      snap.hillRatio = evalResult.hillRatio;
      snap.normalizedCloseness = evalResult.normalizedCloseness;
      snap.opacity = opacity;
      snap.midX = _vMid.x;
      snap.midY = _vMid.y;
      snap.midZ = _vMid.z;
    }
  };

  return {
    root,
    pairs: snapshots,
    update,
  };
}
