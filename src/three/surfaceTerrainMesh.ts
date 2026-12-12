import * as THREE from 'three';
import {
  evaluateTerrainVertexColor,
  GeologicalArchetype,
  PlanetHeightmapData,
  TopographyColorMode,
  TopographyGeometryMode,
} from '../data/surfaceTopography';
import { NasaTerrainScanAsset } from '../data/nasa3dResources';

export const TERRAIN_BLOCK_SIZE = 10;
export const TERRAIN_BASE_RELIEF = 0.85;
export const TERRAIN_SKIRT_FLOOR_Y = -0.95;
export const TERRAIN_GLOBE_RADIUS = 3.2;
export const TERRAIN_GLOBE_RELIEF = 0.14;

export interface BuiltSurfaceTerrain {
  root: THREE.Group;
  raycastTarget: THREE.Mesh;
  geometryMode: TopographyGeometryMode;
  updateVerticalExaggeration: (exaggeration: number) => void;
  updateColors: (colorMode: TopographyColorMode, showContours: boolean) => void;
  setWireframeVisible: (visible: boolean) => void;
  setProbeAtUV: (u: number, v: number) => void;
  getProbeWorldPosition: (out: THREE.Vector3) => boolean;
  hideProbe: () => void;
  dispose: () => void;
}

const _tmpNormal = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);

function buildSkirtGeometry(
  N: number,
  heightsNorm: Float32Array,
  datumRef: number,
  exaggeration: number
): THREE.BufferGeometry {
  // 4 perimeter edges, each with (N-1) quads = 2 triangles = 6 vertices
  const edgeQuads = (N - 1) * 4;
  const positions = new Float32Array(edgeQuads * 6 * 3);
  const normals = new Float32Array(edgeQuads * 6 * 3);

  const half = TERRAIN_BLOCK_SIZE * 0.5;
  const step = TERRAIN_BLOCK_SIZE / (N - 1);
  const floorY = TERRAIN_SKIRT_FLOOR_Y;

  let ptr = 0;
  const pushQuad = (
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    nx: number,
    nz: number
  ) => {
    // Tri 1: (0 top) -> (0 bot) -> (1 top)
    // Tri 2: (1 top) -> (0 bot) -> (1 bot)
    const verts = [
      x0, y0, z0,
      x0, floorY, z0,
      x1, y1, z1,
      x1, y1, z1,
      x0, floorY, z0,
      x1, floorY, z1,
    ];
    for (let k = 0; k < 6; k++) {
      positions[ptr] = verts[k * 3];
      positions[ptr + 1] = verts[k * 3 + 1];
      positions[ptr + 2] = verts[k * 3 + 2];
      normals[ptr] = nx;
      normals[ptr + 1] = 0;
      normals[ptr + 2] = nz;
      ptr += 3;
    }
  };

  const elevY = (ix: number, iy: number) =>
    (heightsNorm[iy * N + ix] - datumRef) * TERRAIN_BASE_RELIEF * exaggeration;

  // Front edge (+Z, iy = N-1)
  for (let ix = 0; ix < N - 1; ix++) {
    const x0 = -half + ix * step;
    const x1 = -half + (ix + 1) * step;
    pushQuad(x0, elevY(ix, N - 1), half, x1, elevY(ix + 1, N - 1), half, 0, 1);
  }
  // Back edge (-Z, iy = 0)
  for (let ix = N - 1; ix > 0; ix--) {
    const x0 = -half + ix * step;
    const x1 = -half + (ix - 1) * step;
    pushQuad(x0, elevY(ix, 0), -half, x1, elevY(ix - 1, 0), -half, 0, -1);
  }
  // Right edge (+X, ix = N-1)
  for (let iy = N - 1; iy > 0; iy--) {
    const z0 = -half + iy * step;
    const z1 = -half + (iy - 1) * step;
    pushQuad(half, elevY(N - 1, iy), z0, half, elevY(N - 1, iy - 1), z1, 1, 0);
  }
  // Left edge (-X, ix = 0)
  for (let iy = 0; iy < N - 1; iy++) {
    const z0 = -half + iy * step;
    const z1 = -half + (iy + 1) * step;
    pushQuad(-half, elevY(0, iy), z0, -half, elevY(0, iy + 1), z1, -1, 0);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  return geo;
}

function updateSkirtHeights(
  skirtGeo: THREE.BufferGeometry,
  N: number,
  heightsNorm: Float32Array,
  datumRef: number,
  exaggeration: number
): void {
  const posAttr = skirtGeo.getAttribute('position') as THREE.BufferAttribute;
  const arr = posAttr.array as Float32Array;
  const elevY = (ix: number, iy: number) =>
    (heightsNorm[iy * N + ix] - datumRef) * TERRAIN_BASE_RELIEF * exaggeration;

  let ptr = 0;
  const setQuadTopY = (y0: number, y1: number) => {
    // Vertices 0, 2, 3 are top vertices (indices 0, 2, 3 in 6-vertex quad)
    arr[ptr + 1] = y0;
    arr[ptr + 2 * 3 + 1] = y1;
    arr[ptr + 3 * 3 + 1] = y1;
    ptr += 18;
  };

  for (let ix = 0; ix < N - 1; ix++) {
    setQuadTopY(elevY(ix, N - 1), elevY(ix + 1, N - 1));
  }
  for (let ix = N - 1; ix > 0; ix--) {
    setQuadTopY(elevY(ix, 0), elevY(ix - 1, 0));
  }
  for (let iy = N - 1; iy > 0; iy--) {
    setQuadTopY(elevY(N - 1, iy), elevY(N - 1, iy - 1));
  }
  for (let iy = 0; iy < N - 1; iy++) {
    setQuadTopY(elevY(0, iy), elevY(0, iy + 1));
  }
  posAttr.needsUpdate = true;
}

function buildProbePin(): { group: THREE.Group; dispose: () => void } {
  const group = new THREE.Group();
  group.name = 'surface-probe-pin';
  group.visible = false;

  const ringGeo = new THREE.RingGeometry(0.11, 0.17, 28);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.92,
    depthTest: false,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.y = 0.025;
  ring.renderOrder = 20;
  group.add(ring);

  const stemGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.95, 8);
  const stemMat = new THREE.MeshBasicMaterial({
    color: 0x7dd3fc,
    transparent: true,
    opacity: 0.85,
  });
  const stem = new THREE.Mesh(stemGeo, stemMat);
  stem.position.y = 0.48;
  group.add(stem);

  const tipGeo = new THREE.SphereGeometry(0.065, 14, 12);
  const tipMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe });
  const tip = new THREE.Mesh(tipGeo, tipMat);
  tip.position.y = 0.98;
  group.add(tip);

  return {
    group,
    dispose: () => {
      ringGeo.dispose();
      ringMat.dispose();
      stemGeo.dispose();
      stemMat.dispose();
      tipGeo.dispose();
      tipMat.dispose();
    },
  };
}

/**
 * Constructs a composite Three.js 3D terrain assembly (either a geological cutaway
 * relief block or a displaced planetary globe) from procedural heightmap data.
 */
export function buildSurfaceTerrainAssembly(
  data: PlanetHeightmapData,
  geometryMode: TopographyGeometryMode,
  initialExaggeration: number,
  initialColorMode: TopographyColorMode,
  initialContours: boolean,
  initialWireframe: boolean
): BuiltSurfaceTerrain {
  const root = new THREE.Group();
  root.name = `surface-topography-${geometryMode}`;
  const N = data.gridSize;
  const datumRef = data.datumNorm ?? 0.45;
  let currentExaggeration = initialExaggeration;

  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];

  const probe = buildProbePin();
  root.add(probe.group);

  if (geometryMode === 'terrain-block') {
    const terrainGeo = new THREE.PlaneGeometry(
      TERRAIN_BLOCK_SIZE,
      TERRAIN_BLOCK_SIZE,
      N - 1,
      N - 1
    );
    terrainGeo.rotateX(-Math.PI / 2);
    const vertCount = terrainGeo.attributes.position.count;
    const colors = new Float32Array(vertCount * 3);
    terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    disposableGeos.push(terrainGeo);

    const roughness =
      data.archetype === 'cryo-icy'
        ? 0.42
        : data.archetype === 'gas-cloud-tops'
          ? 0.88
          : 0.78;
    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness,
      metalness: data.archetype === 'volcanic-lava' ? 0.18 : 0.06,
      flatShading: false,
    });
    disposableMats.push(terrainMat);

    const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
    terrainMesh.name = 'terrain-surface-mesh';
    terrainMesh.castShadow = true;
    terrainMesh.receiveShadow = true;
    terrainMesh.layers.enable(1); // Dedicated raycast layer
    root.add(terrainMesh);

    // Optional wireframe topography overlay
    const wireMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      wireframe: true,
      transparent: true,
      opacity: 0.2,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    disposableMats.push(wireMat);
    const wireMesh = new THREE.Mesh(terrainGeo, wireMat);
    wireMesh.visible = initialWireframe;
    root.add(wireMesh);

    // Cutaway geological bedrock skirt + bottom plate
    const skirtGeo = buildSkirtGeometry(N, data.heightsNorm, datumRef, currentExaggeration);
    const skirtMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.92,
      metalness: 0.1,
    });
    disposableGeos.push(skirtGeo);
    disposableMats.push(skirtMat);
    const skirtMesh = new THREE.Mesh(skirtGeo, skirtMat);
    skirtMesh.receiveShadow = true;
    root.add(skirtMesh);

    const basePlateGeo = new THREE.PlaneGeometry(TERRAIN_BLOCK_SIZE, TERRAIN_BLOCK_SIZE);
    basePlateGeo.rotateX(Math.PI / 2);
    const basePlateMat = new THREE.MeshStandardMaterial({
      color: 0x070b14,
      roughness: 0.95,
      metalness: 0.05,
    });
    disposableGeos.push(basePlateGeo);
    disposableMats.push(basePlateMat);
    const basePlate = new THREE.Mesh(basePlateGeo, basePlateMat);
    basePlate.position.y = TERRAIN_SKIRT_FLOOR_Y;
    root.add(basePlate);

    // Subtle grounded coordinate grid frame beneath block
    const gridHelper = new THREE.GridHelper(
      TERRAIN_BLOCK_SIZE * 1.18,
      12,
      0x1e3a5f,
      0x111c30
    );
    gridHelper.position.y = TERRAIN_SKIRT_FLOOR_Y - 0.025;
    root.add(gridHelper);
    disposableGeos.push(gridHelper.geometry);
    if (Array.isArray(gridHelper.material)) {
      gridHelper.material.forEach((m) => disposableMats.push(m));
    } else {
      disposableMats.push(gridHelper.material);
    }

    // Optional liquid ocean / molten magma / frozen cryo datum plane
    let datumMesh: THREE.Mesh | null = null;
    if (data.datumNorm !== null && data.datumColorHex) {
      const datumGeo = new THREE.PlaneGeometry(
        TERRAIN_BLOCK_SIZE - 0.02,
        TERRAIN_BLOCK_SIZE - 0.02
      );
      datumGeo.rotateX(-Math.PI / 2);
      const isLava = data.archetype === 'volcanic-lava';
      const datumMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(data.datumColorHex),
        emissive: new THREE.Color(data.datumEmissiveHex ?? '#000000'),
        emissiveIntensity: isLava ? 0.85 : 0.15,
        roughness: isLava ? 0.35 : 0.16,
        metalness: isLava ? 0.1 : 0.25,
        transparent: true,
        opacity: isLava ? 0.88 : 0.72,
      });
      disposableGeos.push(datumGeo);
      disposableMats.push(datumMat);
      datumMesh = new THREE.Mesh(datumGeo, datumMat);
      datumMesh.position.y = 0.012;
      root.add(datumMesh);
    }

    const applyHeights = (exag: number) => {
      currentExaggeration = exag;
      const posAttr = terrainGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < vertCount; i++) {
        const y = (data.heightsNorm[i] - datumRef) * TERRAIN_BASE_RELIEF * exag;
        posAttr.setY(i, y);
      }
      posAttr.needsUpdate = true;
      terrainGeo.computeVertexNormals();
      updateSkirtHeights(skirtGeo, N, data.heightsNorm, datumRef, exag);
      if (datumMesh) {
        datumMesh.position.y = 0.012;
      }
    };

    const applyColors = (colorMode: TopographyColorMode, showContours: boolean) => {
      const colAttr = terrainGeo.getAttribute('color') as THREE.BufferAttribute;
      for (let i = 0; i < vertCount; i++) {
        const [r, g, b] = evaluateTerrainVertexColor(
          data.archetype,
          colorMode,
          data.heightsNorm[i],
          data.slopesDeg[i],
          showContours
        );
        colAttr.setXYZ(i, r, g, b);
      }
      colAttr.needsUpdate = true;
    };

    applyHeights(initialExaggeration);
    applyColors(initialColorMode, initialContours);

    return {
      root,
      raycastTarget: terrainMesh,
      geometryMode,
      updateVerticalExaggeration: applyHeights,
      updateColors: applyColors,
      setWireframeVisible: (v: boolean) => {
        wireMesh.visible = v;
      },
      setProbeAtUV: (u: number, v: number) => {
        const cu = Math.max(0, Math.min(1, u));
        const cv = Math.max(0, Math.min(1, v));
        const ix = Math.min(N - 1, Math.round(cu * (N - 1)));
        const iy = Math.min(N - 1, Math.round(cv * (N - 1)));
        const y =
          (data.heightsNorm[iy * N + ix] - datumRef) *
          TERRAIN_BASE_RELIEF *
          currentExaggeration;
        const x = (cu - 0.5) * TERRAIN_BLOCK_SIZE;
        const z = (cv - 0.5) * TERRAIN_BLOCK_SIZE;
        probe.group.position.set(x, y, z);
        probe.group.quaternion.identity();
        probe.group.visible = true;
      },
      getProbeWorldPosition: (out: THREE.Vector3) => {
        if (!probe.group.visible) return false;
        out.copy(probe.group.position);
        return true;
      },
      hideProbe: () => {
        probe.group.visible = false;
      },
      dispose: () => {
        probe.dispose();
        disposableGeos.forEach((g) => g.dispose());
        disposableMats.forEach((m) => m.dispose());
      },
    };
  }

  // Global Displaced Planetary Topography Sphere Mode
  const widthSegs = N - 1;
  const heightSegs = Math.max(32, Math.round((N - 1) * 0.65));
  const sphereGeo = new THREE.SphereGeometry(TERRAIN_GLOBE_RADIUS, widthSegs, heightSegs);
  const posAttr = sphereGeo.getAttribute('position') as THREE.BufferAttribute;
  const uvAttr = sphereGeo.getAttribute('uv') as THREE.BufferAttribute;
  const vertCount = posAttr.count;
  const baseUnitDirs = new Float32Array(vertCount * 3);
  const sampledH = new Float32Array(vertCount);
  const sampledSlope = new Float32Array(vertCount);

  for (let i = 0; i < vertCount; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    const len = Math.hypot(x, y, z) || 1;
    baseUnitDirs[i * 3] = x / len;
    baseUnitDirs[i * 3 + 1] = y / len;
    baseUnitDirs[i * 3 + 2] = z / len;

    const u = uvAttr.getX(i);
    const v = 1 - uvAttr.getY(i);
    // Mirror horizontally at seam for seamless wrap
    const uWrap = u <= 0.5 ? u * 2 : (1 - u) * 2;
    const ix = Math.min(N - 1, Math.max(0, Math.round(uWrap * (N - 1))));
    const iy = Math.min(N - 1, Math.max(0, Math.round(v * (N - 1))));
    const idx = iy * N + ix;
    sampledH[i] = data.heightsNorm[idx];
    sampledSlope[i] = data.slopesDeg[idx];
  }

  const colors = new Float32Array(vertCount * 3);
  sphereGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  disposableGeos.push(sphereGeo);

  const sphereMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: data.archetype === 'cryo-icy' ? 0.42 : 0.78,
    metalness: 0.08,
  });
  disposableMats.push(sphereMat);

  const sphereMesh = new THREE.Mesh(sphereGeo, sphereMat);
  sphereMesh.name = 'terrain-globe-mesh';
  sphereMesh.layers.enable(1);
  root.add(sphereMesh);

  const wireMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    wireframe: true,
    transparent: true,
    opacity: 0.16,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  disposableMats.push(wireMat);
  const wireMesh = new THREE.Mesh(sphereGeo, wireMat);
  wireMesh.visible = initialWireframe;
  root.add(wireMesh);

  if (data.datumNorm !== null && data.datumColorHex) {
    const seaGeo = new THREE.SphereGeometry(TERRAIN_GLOBE_RADIUS + 0.008, 48, 32);
    const isLava = data.archetype === 'volcanic-lava';
    const seaMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(data.datumColorHex),
      emissive: new THREE.Color(data.datumEmissiveHex ?? '#000000'),
      emissiveIntensity: isLava ? 0.85 : 0.15,
      roughness: isLava ? 0.35 : 0.18,
      metalness: 0.2,
      transparent: true,
      opacity: isLava ? 0.85 : 0.68,
    });
    disposableGeos.push(seaGeo);
    disposableMats.push(seaMat);
    root.add(new THREE.Mesh(seaGeo, seaMat));
  }

  // Polar axis & equatorial reference ring
  const eqRingGeo = new THREE.RingGeometry(
    TERRAIN_GLOBE_RADIUS * 1.24,
    TERRAIN_GLOBE_RADIUS * 1.255,
    72
  );
  eqRingGeo.rotateX(-Math.PI / 2);
  const eqRingMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.25,
  });
  disposableGeos.push(eqRingGeo);
  disposableMats.push(eqRingMat);
  root.add(new THREE.Mesh(eqRingGeo, eqRingMat));

  const applyGlobeHeights = (exag: number) => {
    currentExaggeration = exag;
    for (let i = 0; i < vertCount; i++) {
      const r =
        TERRAIN_GLOBE_RADIUS + (sampledH[i] - datumRef) * TERRAIN_GLOBE_RELIEF * exag;
      posAttr.setXYZ(
        i,
        baseUnitDirs[i * 3] * r,
        baseUnitDirs[i * 3 + 1] * r,
        baseUnitDirs[i * 3 + 2] * r
      );
    }
    posAttr.needsUpdate = true;
    sphereGeo.computeVertexNormals();
  };

  const applyGlobeColors = (colorMode: TopographyColorMode, showContours: boolean) => {
    const colAttr = sphereGeo.getAttribute('color') as THREE.BufferAttribute;
    for (let i = 0; i < vertCount; i++) {
      const [r, g, b] = evaluateTerrainVertexColor(
        data.archetype,
        colorMode,
        sampledH[i],
        sampledSlope[i],
        showContours
      );
      colAttr.setXYZ(i, r, g, b);
    }
    colAttr.needsUpdate = true;
  };

  applyGlobeHeights(initialExaggeration);
  applyGlobeColors(initialColorMode, initialContours);

  return {
    root,
    raycastTarget: sphereMesh,
    geometryMode,
    updateVerticalExaggeration: applyGlobeHeights,
    updateColors: applyGlobeColors,
    setWireframeVisible: (v: boolean) => {
      wireMesh.visible = v;
    },
    setProbeAtUV: (u: number, v: number) => {
      const cu = Math.max(0, Math.min(1, u));
      const cv = Math.max(0, Math.min(1, v));
      const phi = cu * Math.PI * 2;
      const theta = cv * Math.PI;
      const nx = -Math.cos(phi) * Math.sin(theta);
      const ny = Math.cos(theta);
      const nz = Math.sin(phi) * Math.sin(theta);
      const uWrap = cu <= 0.5 ? cu * 2 : (1 - cu) * 2;
      const ix = Math.min(N - 1, Math.round(uWrap * (N - 1)));
      const iy = Math.min(N - 1, Math.round(cv * (N - 1)));
      const r =
        TERRAIN_GLOBE_RADIUS +
        (data.heightsNorm[iy * N + ix] - datumRef) *
          TERRAIN_GLOBE_RELIEF *
          currentExaggeration;
      _tmpNormal.set(nx, ny, nz).normalize();
      probe.group.position.copy(_tmpNormal).multiplyScalar(r);
      probe.group.quaternion.setFromUnitVectors(_upAxis, _tmpNormal);
      probe.group.visible = true;
    },
    getProbeWorldPosition: (out: THREE.Vector3) => {
      if (!probe.group.visible) return false;
      out.copy(probe.group.position);
      return true;
    },
    hideProbe: () => {
      probe.group.visible = false;
    },
    dispose: () => {
      probe.dispose();
      disposableGeos.forEach((g) => g.dispose());
      disposableMats.forEach((m) => m.dispose());
    },
  };
}

export interface BuiltNasaTerrainScan {
  root: THREE.Group;
  updateVerticalExaggeration: (exaggeration: number) => void;
  updateColors: (colorMode: TopographyColorMode, showContours: boolean) => void;
  setWireframeVisible: (visible: boolean) => void;
  dispose: () => void;
}

/**
 * Builds an interactive 3D terrain assembly from an authentic NASA 3D Resources (.stl)
 * orbital laser-altimetry / stereo-topography scan (Moon Aristarchus, Mars Valles Marineris,
 * Mars Gale Crater, 4 Vesta Rheasilvia), supporting True Color, Hypsometric, Slope, Contours,
 * Wireframe, and Vertical Exaggeration controls.
 */
export function buildNasaTerrainScanAssembly(
  stlGeometry: THREE.BufferGeometry,
  scanAsset: NasaTerrainScanAsset,
  initialExaggeration: number,
  initialColorMode: TopographyColorMode,
  initialContours: boolean,
  initialWireframe: boolean
): BuiltNasaTerrainScan {
  const root = new THREE.Group();
  root.name = `nasa-terrain-scan-${scanAsset.id}`;

  const disposableGeos: THREE.BufferGeometry[] = [stlGeometry];
  const disposableMats: THREE.Material[] = [];

  stlGeometry.computeBoundingBox();
  const bb = stlGeometry.boundingBox;
  const minY = bb ? bb.min.y : -0.5;
  const maxY = bb ? bb.max.y : 0.5;
  const spanY = Math.max(1e-4, maxY - minY);

  const posAttr = stlGeometry.getAttribute('position') as THREE.BufferAttribute;
  const normAttr = stlGeometry.getAttribute('normal') as THREE.BufferAttribute;
  const vertCount = posAttr.count;

  const hNorms = new Float32Array(vertCount);
  const slopesDeg = new Float32Array(vertCount);
  const colors = new Float32Array(vertCount * 3);

  for (let i = 0; i < vertCount; i++) {
    const y = posAttr.getY(i);
    hNorms[i] = Math.min(1, Math.max(0, (y - minY) / spanY));
    const ny = normAttr ? Math.abs(normAttr.getY(i)) : 1;
    const clampedNy = Math.min(1, Math.max(0, ny));
    slopesDeg[i] = Math.acos(clampedNy) * (180 / Math.PI);
  }
  stlGeometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const archetype: GeologicalArchetype =
    scanAsset.bodyId === 'mars' && scanAsset.id !== 'vesta-rheasilvia'
      ? 'arid-rust'
      : 'barren-cratered';

  const meshMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.84,
    metalness: 0.08,
    side: THREE.DoubleSide,
  });
  disposableMats.push(meshMat);

  const meshGroup = new THREE.Group();
  const baseScale = TERRAIN_BLOCK_SIZE * 0.48;
  const scanMesh = new THREE.Mesh(stlGeometry, meshMat);
  scanMesh.castShadow = true;
  scanMesh.receiveShadow = true;
  meshGroup.add(scanMesh);

  const wireMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    wireframe: true,
    transparent: true,
    opacity: 0.16,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  disposableMats.push(wireMat);
  const wireMesh = new THREE.Mesh(stlGeometry, wireMat);
  wireMesh.visible = initialWireframe;
  meshGroup.add(wireMesh);

  root.add(meshGroup);

  const gridFloorY = -1.15;
  const gridHelper = new THREE.GridHelper(
    TERRAIN_BLOCK_SIZE * 1.18,
    12,
    0x1e3a5f,
    0x111c30
  );
  gridHelper.position.y = gridFloorY;
  root.add(gridHelper);
  disposableGeos.push(gridHelper.geometry);
  if (Array.isArray(gridHelper.material)) {
    gridHelper.material.forEach((m) => disposableMats.push(m));
  } else {
    disposableMats.push(gridHelper.material);
  }

  const applyExaggeration = (exag: number) => {
    const yScale = baseScale * (0.45 + exag * 0.32);
    meshGroup.scale.set(baseScale, yScale, baseScale);
    // Keep base of the scan seated gracefully just above the coordinate grid
    meshGroup.position.y = gridFloorY + 0.08 - minY * yScale;
  };

  const applyColors = (colorMode: TopographyColorMode, showContours: boolean) => {
    const colAttr = stlGeometry.getAttribute('color') as THREE.BufferAttribute;
    for (let i = 0; i < vertCount; i++) {
      const [r, g, b] = evaluateTerrainVertexColor(
        archetype,
        colorMode,
        hNorms[i],
        slopesDeg[i],
        showContours
      );
      colAttr.setXYZ(i, r, g, b);
    }
    colAttr.needsUpdate = true;
  };

  applyExaggeration(initialExaggeration);
  applyColors(initialColorMode, initialContours);

  return {
    root,
    updateVerticalExaggeration: applyExaggeration,
    updateColors: applyColors,
    setWireframeVisible: (v: boolean) => {
      wireMesh.visible = v;
    },
    dispose: () => {
      disposableGeos.forEach((g) => g.dispose());
      disposableMats.forEach((m) => m.dispose());
    },
  };
}
