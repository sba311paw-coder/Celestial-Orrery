import * as THREE from 'three';
import {
  computeHaloOrbitFamilies,
  HaloFamilyBranch,
  HaloLagrangePointId,
  HaloOrbitCurve,
  HaloOrbitFamilyGeometry,
  HaloPointFilterMode,
} from '../data/haloOrbits';
import { computeVisualMassRatio, Cr3bpPoint3D } from '../data/lagrangePath';

export interface HaloOrbitAnchorWorldSnapshot {
  pointId: HaloLagrangePointId;
  visible: boolean;
  accentHex: string;
  position: THREE.Vector3;
}

export interface BuiltHaloOrbitsOverlay {
  root: THREE.Group;
  anchorSnapshots: ReadonlyArray<HaloOrbitAnchorWorldSnapshot>;
  update: (params: {
    configKey: string;
    muPhys: number;
    visualHillRatio: number;
    planetPos: { x: number; y: number; z: number };
    planetAheadPos: { x: number; y: number; z: number };
    pointFilter: HaloPointFilterMode;
    familyBranch: HaloFamilyBranch;
    elapsedSec: number;
    reducedMotion?: boolean;
  }) => void;
  dispose: () => void;
}

// Pre-allocated scratch helpers (zero GC inside per-frame render loop)
const _eRadial = new THREE.Vector3();
const _eAhead = new THREE.Vector3();
const _eTangential = new THREE.Vector3();
const _eNormal = new THREE.Vector3();
const _basisX = new THREE.Vector3();
const _basisY = new THREE.Vector3();
const _basisZ = new THREE.Vector3();
const _frameMat = new THREE.Matrix4();
const _probePos = new THREE.Vector3();
const _probeNext = new THREE.Vector3();
const _probeDir = new THREE.Vector3();
const _defaultForward = new THREE.Vector3(0, 1, 0);

const POINT_COLORS: Record<
  HaloLagrangePointId,
  { north: number; south: number; hex: string }
> = {
  L1: { north: 0x38bdf8, south: 0x818cf8, hex: '#38bdf8' },
  L2: { north: 0xfbbf24, south: 0xf97316, hex: '#fbbf24' },
  L3: { north: 0xfb7185, south: 0xe879f9, hex: '#fb7185' },
};

function createSoftHaloGlowTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  grad.addColorStop(0.28, 'rgba(255,255,255,0.62)');
  grad.addColorStop(0.62, 'rgba(255,255,255,0.16)');
  grad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function pointsToBufferGeometry(points: Cr3bpPoint3D[]): THREE.BufferGeometry {
  const verts = new Float32Array(points.length * 3);
  for (let i = 0; i < points.length; i++) {
    verts[i * 3] = points[i].x;
    verts[i * 3 + 1] = points[i].y;
    verts[i * 3 + 2] = points[i].z;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  return geo;
}

function sampleClosedLoopAt(points: Cr3bpPoint3D[], t01: number, out: THREE.Vector3): void {
  const n = points.length - 1;
  if (n <= 0) {
    out.set(0, 0, 0);
    return;
  }
  const wrapped = ((t01 % 1) + 1) % 1;
  const f = wrapped * n;
  const idx = Math.min(n - 1, Math.floor(f));
  const frac = f - idx;
  const a = points[idx];
  const b = points[idx + 1];
  out.set(
    a.x + (b.x - a.x) * frac,
    a.y + (b.y - a.y) * frac,
    a.z + (b.z - a.z) * frac
  );
}

function disposeGroupContents(group: THREE.Group) {
  while (group.children.length > 0) {
    const child = group.children[0];
    group.remove(child);
    child.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.Points) {
        obj.geometry?.dispose();
        const mat = obj.material;
        if (Array.isArray(mat)) {
          mat.forEach((m) => m.dispose());
        } else if (mat) {
          mat.dispose();
        }
      } else if (obj instanceof THREE.Sprite) {
        obj.material?.dispose();
      }
    });
  }
}

interface HaloProbeRig {
  pointId: HaloLagrangePointId;
  hemisphere: 'northern' | 'southern';
  group: THREE.Group;
  points: Cr3bpPoint3D[];
  speed: number;
  phaseOffset: number;
  glowMat: THREE.SpriteMaterial;
}

interface HaloVisualBucket {
  pointId: HaloLagrangePointId;
  hemisphere: 'northern' | 'southern';
  group: THREE.Group;
}

interface HaloAnchorRig {
  pointId: HaloLagrangePointId;
  group: THREE.Group;
  localCenter: THREE.Vector3;
  accentHex: string;
}

/**
 * Builds a composite 3-part spacecraft probe (bus + angled solar arrays + thruster glow)
 * in normalized co-rotating frame scale.
 */
function createHaloSpacecraftProbe(
  colorHex: number,
  glowTexture: THREE.Texture | null
): { group: THREE.Group; glowMat: THREE.SpriteMaterial } {
  const group = new THREE.Group();

  // 1. Primary spacecraft bus (faceted octagonal core)
  const busGeo = new THREE.OctahedronGeometry(0.0082, 0);
  const busMat = new THREE.MeshBasicMaterial({
    color: 0xf8fafc,
    transparent: true,
    opacity: 0.96,
    depthWrite: false,
  });
  const busMesh = new THREE.Mesh(busGeo, busMat);
  busMesh.scale.set(0.85, 1.35, 0.85);
  busMesh.renderOrder = 10;
  group.add(busMesh);

  // 2. Dual solar array wings oriented perpendicular to velocity axis (+Y)
  const wingGeo = new THREE.BoxGeometry(0.028, 0.0032, 0.0072);
  const wingMat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const wingMesh = new THREE.Mesh(wingGeo, wingMat);
  wingMesh.renderOrder = 10;
  group.add(wingMesh);

  // 3. Soft additive telemetry beacon halo around spacecraft
  const glowMat = new THREE.SpriteMaterial({
    map: glowTexture,
    color: colorHex,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const glowSprite = new THREE.Sprite(glowMat);
  glowSprite.scale.set(0.052, 0.052, 1);
  glowSprite.renderOrder = 9;
  group.add(glowSprite);

  return { group, glowMat };
}

function createAnchorDiamond(colorHex: number): THREE.Group {
  const g = new THREE.Group();
  const s = 0.014;
  const verts = new Float32Array([
    -s, 0, 0,
    0, 0, s,
    s, 0, 0,
    0, 0, -s,
    -s, 0, 0,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  const mat = new THREE.LineBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const reticle = new THREE.Line(geo, mat);
  reticle.renderOrder = 8;
  g.add(reticle);

  const coreGeo = new THREE.SphereGeometry(0.0046, 10, 10);
  const coreMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });
  const core = new THREE.Mesh(coreGeo, coreMat);
  core.renderOrder = 9;
  g.add(core);

  return g;
}

/**
 * Builds the standalone Three.js 3D Halo Orbits visualization layer.
 * Renders Northern and Southern 3-tier Richardson halo orbit families around L1, L2, and L3,
 * complete with ecliptic footprint projections, vertical Az excursion stems, equilibrium anchors,
 * and animated composite orbital spacecraft probes for any selected star system.
 */
export function buildHaloOrbitsOverlay(
  sharedGlowTexture?: THREE.Texture | null
): BuiltHaloOrbitsOverlay {
  const root = new THREE.Group();
  root.name = 'halo-orbits-overlay';
  root.visible = false;

  const frameGroup = new THREE.Group();
  frameGroup.name = 'halo-orbits-corotating-frame';
  frameGroup.matrixAutoUpdate = false;
  root.add(frameGroup);

  const bucketsGroup = new THREE.Group();
  bucketsGroup.name = 'halo-orbit-families';
  frameGroup.add(bucketsGroup);

  const anchorsGroup = new THREE.Group();
  anchorsGroup.name = 'halo-equilibrium-anchors';
  frameGroup.add(anchorsGroup);

  const probesGroup = new THREE.Group();
  probesGroup.name = 'halo-spacecraft-probes';
  frameGroup.add(probesGroup);

  const ownsGlowTexture = !sharedGlowTexture;
  const glowTexture = sharedGlowTexture ?? createSoftHaloGlowTexture();

  const anchorSnapshots: HaloOrbitAnchorWorldSnapshot[] = [
    { pointId: 'L1', visible: false, accentHex: POINT_COLORS.L1.hex, position: new THREE.Vector3() },
    { pointId: 'L2', visible: false, accentHex: POINT_COLORS.L2.hex, position: new THREE.Vector3() },
    { pointId: 'L3', visible: false, accentHex: POINT_COLORS.L3.hex, position: new THREE.Vector3() },
  ];

  let builtConfigKey = '';
  let builtMuVis = -1;
  let buckets: HaloVisualBucket[] = [];
  let anchorRigs: HaloAnchorRig[] = [];
  let probeRigs: HaloProbeRig[] = [];

  const rebuildGeometry = (muVis: number) => {
    disposeGroupContents(bucketsGroup);
    disposeGroupContents(anchorsGroup);
    disposeGroupContents(probesGroup);
    buckets = [];
    anchorRigs = [];
    probeRigs = [];

    const data: HaloOrbitFamilyGeometry = computeHaloOrbitFamilies(muVis);

    // 1. Equilibrium Anchor Reticles at L1, L2, L3
    for (const anchor of data.anchors) {
      const palette = POINT_COLORS[anchor.pointId];
      const rigGroup = createAnchorDiamond(palette.north);
      rigGroup.position.set(anchor.center.x, anchor.center.y, anchor.center.z);
      anchorsGroup.add(rigGroup);
      anchorRigs.push({
        pointId: anchor.pointId,
        group: rigGroup,
        localCenter: new THREE.Vector3(anchor.center.x, anchor.center.y, anchor.center.z),
        accentHex: anchor.accentHex,
      });
    }

    // 2. Group Halo Orbit curves into (pointId, hemisphere) buckets for instant toggle visibility
    const bucketMap = new Map<string, HaloVisualBucket>();
    const getOrCreateBucket = (
      pointId: HaloLagrangePointId,
      hemisphere: 'northern' | 'southern'
    ): HaloVisualBucket => {
      const key = `${pointId}:${hemisphere}`;
      let found = bucketMap.get(key);
      if (!found) {
        const g = new THREE.Group();
        g.name = `halo-bucket-${pointId}-${hemisphere}`;
        bucketsGroup.add(g);
        found = { pointId, hemisphere, group: g };
        bucketMap.set(key, found);
        buckets.push(found);
      }
      return found;
    };

    const addOrbitCurve = (orbit: HaloOrbitCurve) => {
      const bucket = getOrCreateBucket(orbit.pointId, orbit.hemisphere);
      const palette = POINT_COLORS[orbit.pointId];
      const colorHex = orbit.hemisphere === 'northern' ? palette.north : palette.south;

      if (orbit.tier === 'nominal') {
        // Luminous 3D Tube ribbon for the primary nominal halo orbit
        const vecs = orbit.points
          .slice(0, orbit.points.length - 1)
          .map((p) => new THREE.Vector3(p.x, p.y, p.z));
        const curve3 = new THREE.CatmullRomCurve3(vecs, true, 'centripetal', 0.5);
        const tubeRadius = orbit.pointId === 'L3' ? 0.0028 : 0.0022;
        const tubeGeo = new THREE.TubeGeometry(curve3, 84, tubeRadius, 6, true);
        const tubeMat = new THREE.MeshBasicMaterial({
          color: colorHex,
          transparent: true,
          opacity: 0.42,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        const tubeMesh = new THREE.Mesh(tubeGeo, tubeMat);
        tubeMesh.renderOrder = 6;
        bucket.group.add(tubeMesh);

        // Crisp core trajectory line inside the ribbon
        const coreGeo = pointsToBufferGeometry(orbit.points);
        const coreMat = new THREE.LineBasicMaterial({
          color: colorHex,
          transparent: true,
          opacity: 0.94,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        const coreLine = new THREE.Line(coreGeo, coreMat);
        coreLine.renderOrder = 7;
        bucket.group.add(coreLine);

        // Subtle dashed ecliptic footprint projection on y = 0 directly below/above the 3D halo
        const footGeo = pointsToBufferGeometry(orbit.footprintPoints);
        const footMat = new THREE.LineDashedMaterial({
          color: colorHex,
          transparent: true,
          opacity: 0.24,
          dashSize: 0.012,
          gapSize: 0.01,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        const footLine = new THREE.Line(footGeo, footMat);
        footLine.computeLineDistances();
        footLine.renderOrder = 4;
        bucket.group.add(footLine);

        // Vertical Az excursion stem connecting apex point down to the orbital plane
        const ap = orbit.apexPoint;
        const stemGeo = new THREE.BufferGeometry();
        stemGeo.setAttribute(
          'position',
          new THREE.BufferAttribute(new Float32Array([ap.x, 0, ap.z, ap.x, ap.y, ap.z]), 3)
        );
        const stemMat = new THREE.LineDashedMaterial({
          color: colorHex,
          transparent: true,
          opacity: 0.48,
          dashSize: 0.008,
          gapSize: 0.006,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        const stemLine = new THREE.Line(stemGeo, stemMat);
        stemLine.computeLineDistances();
        stemLine.renderOrder = 5;
        bucket.group.add(stemLine);

        // Composite 3-part spacecraft probe orbiting along this nominal halo
        const probe = createHaloSpacecraftProbe(colorHex, glowTexture);
        probesGroup.add(probe.group);
        const baseIdx = orbit.pointId === 'L1' ? 0 : orbit.pointId === 'L2' ? 1 : 2;
        probeRigs.push({
          pointId: orbit.pointId,
          hemisphere: orbit.hemisphere,
          group: probe.group,
          points: orbit.points,
          speed: orbit.pointId === 'L3' ? 0.095 : 0.145,
          phaseOffset: baseIdx * 0.31 + (orbit.hemisphere === 'southern' ? 0.5 : 0),
          glowMat: probe.glowMat,
        });
      } else {
        // Sibling inner/outer family contour loops showing the continuous 3D halo family
        const sibGeo = pointsToBufferGeometry(orbit.points);
        const sibMat = new THREE.LineBasicMaterial({
          color: colorHex,
          transparent: true,
          opacity: orbit.tier === 'outer' ? 0.34 : 0.28,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        const sibLine = new THREE.Line(sibGeo, sibMat);
        sibLine.renderOrder = 5;
        bucket.group.add(sibLine);
      }
    };

    for (let i = 0; i < data.orbits.length; i++) {
      addOrbitCurve(data.orbits[i]);
    }
  };

  const update: BuiltHaloOrbitsOverlay['update'] = ({
    configKey,
    muPhys,
    visualHillRatio,
    planetPos,
    planetAheadPos,
    pointFilter,
    familyBranch,
    elapsedSec,
    reducedMotion = false,
  }) => {
    const rScene = Math.hypot(planetPos.x, planetPos.y, planetPos.z);
    if (!Number.isFinite(rScene) || rScene <= 0.2) {
      root.visible = false;
      for (let i = 0; i < anchorSnapshots.length; i++) {
        anchorSnapshots[i].visible = false;
      }
      return;
    }

    const muVis = computeVisualMassRatio(muPhys, visualHillRatio);
    if (configKey !== builtConfigKey || Math.abs(muVis - builtMuVis) > 0.0018) {
      builtConfigKey = configKey;
      builtMuVis = muVis;
      rebuildGeometry(muVis);
    }

    // Build Star->Planet instantaneous co-rotating orthonormal frame scaled by rScene
    _eRadial.set(planetPos.x, planetPos.y, planetPos.z).divideScalar(rScene);
    _eAhead.set(
      planetAheadPos.x - planetPos.x,
      planetAheadPos.y - planetPos.y,
      planetAheadPos.z - planetPos.z
    );
    const dot = _eAhead.dot(_eRadial);
    _eTangential.copy(_eAhead).addScaledVector(_eRadial, -dot);
    if (_eTangential.lengthSq() < 1e-10) {
      _eTangential.set(-_eRadial.z, 0, _eRadial.x);
      if (_eTangential.lengthSq() < 1e-10) {
        _eTangential.set(0, 0, 1);
      }
    }
    _eTangential.normalize();

    // Right-handed orbital normal (+Y in local frame points perpendicular to orbital plane)
    _eNormal.crossVectors(_eTangential, _eRadial).normalize();
    _eTangential.crossVectors(_eRadial, _eNormal).normalize();

    _basisX.copy(_eRadial).multiplyScalar(rScene);
    _basisY.copy(_eNormal).multiplyScalar(rScene);
    _basisZ.copy(_eTangential).multiplyScalar(rScene);
    _frameMat.makeBasis(_basisX, _basisY, _basisZ);
    frameGroup.matrix.copy(_frameMat);
    frameGroup.matrixWorldNeedsUpdate = true;

    const pointVisible = (pid: HaloLagrangePointId) =>
      pointFilter === 'all' || pointFilter === pid;
    const hemiVisible = (h: 'northern' | 'southern') =>
      familyBranch === 'both' || familyBranch === h;

    for (let i = 0; i < buckets.length; i++) {
      const b = buckets[i];
      b.group.visible = pointVisible(b.pointId) && hemiVisible(b.hemisphere);
    }

    for (let i = 0; i < anchorRigs.length; i++) {
      const ar = anchorRigs[i];
      const vis = pointVisible(ar.pointId);
      ar.group.visible = vis;
      const snap = anchorSnapshots[i];
      if (snap) {
        snap.visible = vis;
        if (vis) {
          snap.position.copy(ar.localCenter).applyMatrix4(frameGroup.matrix);
        }
      }
    }

    // Animate composite spacecraft probes smoothly along each active nominal halo orbit
    for (let i = 0; i < probeRigs.length; i++) {
      const pr = probeRigs[i];
      const vis = pointVisible(pr.pointId) && hemiVisible(pr.hemisphere);
      pr.group.visible = vis;
      if (!vis) continue;

      const t = reducedMotion
        ? (0.18 + pr.phaseOffset) % 1
        : (elapsedSec * pr.speed + pr.phaseOffset) % 1;
      sampleClosedLoopAt(pr.points, t, _probePos);
      sampleClosedLoopAt(pr.points, t + 0.015, _probeNext);
      _probeDir.copy(_probeNext).sub(_probePos);
      if (_probeDir.lengthSq() > 1e-10) {
        _probeDir.normalize();
        pr.group.quaternion.setFromUnitVectors(_defaultForward, _probeDir);
      }
      pr.group.position.copy(_probePos);
      pr.glowMat.opacity = reducedMotion
        ? 0.56
        : 0.48 + 0.18 * Math.sin(elapsedSec * 3.2 + i * 1.4);
    }
  };

  const dispose = () => {
    disposeGroupContents(bucketsGroup);
    disposeGroupContents(anchorsGroup);
    disposeGroupContents(probesGroup);
    if (ownsGlowTexture && glowTexture) {
      glowTexture.dispose();
    }
  };

  return {
    root,
    anchorSnapshots,
    update,
    dispose,
  };
}
