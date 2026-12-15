import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  ASTEROID_ALBEDO_LIMITS,
  BELT_SHAPE_COUNT,
  buildRealisticAsteroidBelt,
  computeBeltLodState,
} from '../../three/asteroidBeltSystem';
import { resolveAsteroidAlbedoColor } from '../../three/customSmallBodiesOverlay';
import { DEFAULT_DISPLAY_SETTINGS } from '../../types/displaySettings';
import { parseVoiceCommand } from '../voiceCommands';
import {
  focusSpacecraftAction,
  formatSpacecraftSlowChipText,
  pickSpacecraftOrbitLineAtScreenPoint,
  shouldShowSpacecraftSlowChip,
  type SpacecraftOrbitLineCandidate,
  type SpacecraftSpeedOverride,
} from '../../three/spacecraftPicking';
import { formatSpacecraftInfoCard } from '../infoCardFormatter';
import {
  NASA_LAGRANGE_SPACECRAFT_IDS,
  NASA_ORBITING_FLEET_IDS,
  NASA_SPACECRAFT_ASSETS,
  type NasaSpacecraftId,
} from '../nasa3dResources';
import {
  buildRealSizeShowcase,
  computeRealSizeCameraFraming,
  formatRealSizeBannerText,
  measureNamedMeshesOwnBox,
  projectBoxToNdcBounds,
  scaleObjectToRealSizeMeters,
} from '../../three/realSizeShowcase';

const ALL_NINE_CRAFT_IDS: ReadonlyArray<NasaSpacecraftId> = [
  ...NASA_ORBITING_FLEET_IDS,
  ...NASA_LAGRANGE_SPACECRAFT_IDS,
];

/**
 * Minimal GLB JSON-header box-hierarchy builder for Node tests.
 * Reconstructs every node's real THREE.Mesh bounding box and parent-child transforms
 * directly from the actual `public/nasa/models/*.glb` binary header (works identically
 * to GLTFLoader geometry bounds even for Draco-compressed GLBs in headless Node).
 */
function loadRealGlbBoundingHierarchy(glbRelativePath: string): THREE.Group {
  const fullPath = path.resolve(process.cwd(), glbRelativePath);
  const buf = fs.readFileSync(fullPath);
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen)) as {
    scenes?: Array<{ nodes?: number[] }>;
    nodes?: Array<{
      name?: string;
      mesh?: number;
      children?: number[];
      translation?: [number, number, number];
      rotation?: [number, number, number, number];
      scale?: [number, number, number];
      matrix?: number[];
    }>;
    meshes?: Array<{
      name?: string;
      primitives: Array<{ attributes: { POSITION?: number } }>;
    }>;
    accessors?: Array<{ min?: [number, number, number]; max?: [number, number, number] }>;
  };

  const nodes = gltf.nodes ?? [];
  const meshes = gltf.meshes ?? [];
  const accessors = gltf.accessors ?? [];

  const buildNode = (idx: number): THREE.Object3D => {
    const n = nodes[idx];
    let obj: THREE.Object3D;
    if (n.mesh !== undefined && meshes[n.mesh]) {
      const m = meshes[n.mesh];
      let minX = Infinity;
      let minY = Infinity;
      let minZ = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      let maxZ = -Infinity;
      for (const prim of m.primitives) {
        const posIdx = prim.attributes.POSITION;
        if (posIdx === undefined) continue;
        const acc = accessors[posIdx];
        if (!acc?.min || !acc?.max) continue;
        minX = Math.min(minX, acc.min[0]);
        minY = Math.min(minY, acc.min[1]);
        minZ = Math.min(minZ, acc.min[2]);
        maxX = Math.max(maxX, acc.max[0]);
        maxY = Math.max(maxY, acc.max[1]);
        maxZ = Math.max(maxZ, acc.max[2]);
      }
      if (Number.isFinite(minX)) {
        const geo = new THREE.BoxGeometry(
          Math.max(1e-5, maxX - minX),
          Math.max(1e-5, maxY - minY),
          Math.max(1e-5, maxZ - minZ)
        );
        geo.translate((minX + maxX) * 0.5, (minY + maxY) * 0.5, (minZ + maxZ) * 0.5);
        geo.computeBoundingBox();
        obj = new THREE.Mesh(geo);
      } else {
        obj = new THREE.Group();
      }
      obj.name = n.name || m.name || `node_${idx}`;
    } else {
      obj = new THREE.Group();
      obj.name = n.name || `node_${idx}`;
    }

    if (n.matrix && n.matrix.length === 16) {
      const mat = new THREE.Matrix4().fromArray(n.matrix);
      mat.decompose(obj.position, obj.quaternion, obj.scale);
    } else {
      if (n.translation) obj.position.set(...n.translation);
      if (n.rotation) obj.quaternion.set(...n.rotation);
      if (n.scale) obj.scale.set(...n.scale);
    }

    if (n.children) {
      for (const childIdx of n.children) {
        obj.add(buildNode(childIdx));
      }
    }
    return obj;
  };

  const root = new THREE.Group();
  const sceneNodes = gltf.scenes?.[0]?.nodes ?? [];
  for (const nodeIdx of sceneNodes) {
    root.add(buildNode(nodeIdx));
  }
  root.updateMatrixWorld(true);
  return root;
}

describe('Post-Prompt-20b Fixes: Asteroids, Clean First View, Telescopes & Real Size', () => {
  it('(1) asteroid belt has at least 8 distinct shapes and at most 12 draw calls', () => {
    expect(BELT_SHAPE_COUNT).toBeGreaterThanOrEqual(8);
    expect(BELT_SHAPE_COUNT).toBeLessThanOrEqual(12);

    const desktopBelt = buildRealisticAsteroidBelt(26.8, 32.5, 550, { smoothMode: false });
    const phoneBelt = buildRealisticAsteroidBelt(26.8, 32.5, 550, { smoothMode: true });
    try {
      expect(desktopBelt.rockMeshes.length).toBeGreaterThanOrEqual(8);
      expect(desktopBelt.rockMeshes.length).toBeLessThanOrEqual(12);
      expect(desktopBelt.rockMeshes.length).toBe(BELT_SHAPE_COUNT);
      expect(desktopBelt.trianglesPerRock).toBeGreaterThan(phoneBelt.trianglesPerRock);
      expect(phoneBelt.count).toBeLessThan(desktopBelt.count);

      // Verify shapes are genuinely distinct (unique vertex signatures across archetypes)
      const signatures = new Set<string>();
      for (const mesh of desktopBelt.rockMeshes) {
        const pos = mesh.geometry.getAttribute('position');
        const samples: string[] = [];
        for (let k = 0; k < Math.min(18, pos.count); k += 3) {
          samples.push(
            `${pos.getX(k).toFixed(3)},${pos.getY(k).toFixed(3)},${pos.getZ(k).toFixed(3)}`
          );
        }
        signatures.add(samples.join('|'));
      }
      expect(signatures.size).toBe(desktopBelt.rockMeshes.length);
    } finally {
      desktopBelt.dispose();
      phoneBelt.dispose();
    }
  });

  it('(2) asteroid colours stay within authentic C, S, M and Vesta albedo ranges', () => {
    const belt = buildRealisticAsteroidBelt(26.8, 32.5, 550, { smoothMode: false });
    try {
      const c = new THREE.Color();
      let cCount = 0;
      let sCount = 0;
      let mCount = 0;
      for (const mesh of belt.rockMeshes) {
        for (let i = 0; i < mesh.count; i++) {
          mesh.getColorAt(i, c);
          const lum = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
          expect(lum).toBeGreaterThanOrEqual(ASTEROID_ALBEDO_LIMITS.C.min * 0.9);
          expect(lum).toBeLessThanOrEqual(ASTEROID_ALBEDO_LIMITS.S.max * 1.05);
          if (lum <= ASTEROID_ALBEDO_LIMITS.C.max * 1.05) cCount += 1;
          else if (lum >= ASTEROID_ALBEDO_LIMITS.S.min * 0.95) sCount += 1;
          else mCount += 1;
        }
      }
      expect(cCount / belt.count).toBeGreaterThan(0.65);
      expect(sCount).toBeGreaterThan(40);
      expect(mCount).toBeGreaterThan(10);

      // Verify Vesta exception (~0.40) and C/S/M custom small-body resolver
      const vestaShading = resolveAsteroidAlbedoColor({ name: '4 Vesta', spectralType: 'V' });
      const vestaCol = new THREE.Color(vestaShading.colorHex);
      const vestaLum = 0.2126 * vestaCol.r + 0.7152 * vestaCol.g + 0.0722 * vestaCol.b;
      expect(vestaLum).toBeGreaterThanOrEqual(0.36);
      expect(vestaLum).toBeLessThanOrEqual(0.45);

      const bennuShading = resolveAsteroidAlbedoColor({ name: '101955 Bennu', spectralType: 'C' });
      const bennuCol = new THREE.Color(bennuShading.colorHex);
      const bennuLum = 0.2126 * bennuCol.r + 0.7152 * bennuCol.g + 0.0722 * bennuCol.b;
      expect(bennuLum).toBeGreaterThanOrEqual(0.038);
      expect(bennuLum).toBeLessThanOrEqual(0.085);
    } finally {
      belt.dispose();
    }
  });

  it('(3) far-view asteroid belt LOD hides all 3D rock meshes and shows subtle dust band', () => {
    const farLod = computeBeltLodState({
      cameraPos: { x: 0, y: 120, z: 140 },
      innerRadius: 26.8,
      outerRadius: 32.5,
      hasSelectedBeltAsteroid: false,
    });
    expect(farLod.show3dRocks).toBe(false);
    expect(farLod.dustPointsOpacity).toBeGreaterThan(0);

    const closeLod = computeBeltLodState({
      cameraPos: { x: 29.5, y: 2.5, z: 0 },
      innerRadius: 26.8,
      outerRadius: 32.5,
      hasSelectedBeltAsteroid: false,
    });
    expect(closeLod.show3dRocks).toBe(true);

    const belt = buildRealisticAsteroidBelt(26.8, 32.5, 550, { smoothMode: false });
    try {
      belt.updateFrame({
        cameraPos: new THREE.Vector3(0, 120, 140),
        elapsedSec: 0,
        beltStep: 0,
        hasSelectedBeltAsteroid: false,
      });
      for (const mesh of belt.rockMeshes) {
        expect(mesh.visible).toBe(false);
      }
      expect(belt.dustPoints.visible).toBe(true);

      belt.updateFrame({
        cameraPos: new THREE.Vector3(29.5, 2.5, 0),
        elapsedSec: 0,
        beltStep: 0,
        hasSelectedBeltAsteroid: false,
      });
      for (const mesh of belt.rockMeshes) {
        expect(mesh.visible).toBe(true);
      }
    } finally {
      belt.dispose();
    }
  });

  it('(4) all 7 study/chart layers are off by default while kept defaults remain intact', () => {
    // 6 DisplaySettings toggles off by default
    expect(DEFAULT_DISPLAY_SETTINGS.showHabitableZone).toBe(false);
    expect(DEFAULT_DISPLAY_SETTINGS.showOrreryDial).toBe(false);
    expect(DEFAULT_DISPLAY_SETTINGS.showSolarEjecta).toBe(false);
    expect(DEFAULT_DISPLAY_SETTINGS.showGravityAssist).toBe(false);
    expect(DEFAULT_DISPLAY_SETTINGS.showL4L5Labels).toBe(false);
    expect(DEFAULT_DISPLAY_SETTINGS.showResonances).toBe(false);

    // 7th toggle: eclipseAutoSlow default in App.tsx & BottomControlDock.tsx is false
    const appSource = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
    expect(appSource).toMatch(
      /const \[eclipseAutoSlow,\s*setEclipseAutoSlow\]\s*=\s*useState<boolean>\(false\)/
    );

    // Kept defaults stay on
    expect(DEFAULT_DISPLAY_SETTINGS.showOrbits).toBe(true);
    expect(DEFAULT_DISPLAY_SETTINGS.showTrails).toBe(true);
    expect(DEFAULT_DISPLAY_SETTINGS.fadeOrbit).toBe(true);
    expect(DEFAULT_DISPLAY_SETTINGS.showLabels).toBe(true);
    expect(DEFAULT_DISPLAY_SETTINGS.showRings).toBe(true);
    expect(DEFAULT_DISPLAY_SETTINGS.showBloomLensFlares).toBe(true);
    expect(DEFAULT_DISPLAY_SETTINGS.ambientLightEnabled).toBe(true);
    expect(DEFAULT_DISPLAY_SETTINGS.dynamicLighting).toBe(true);
    expect(DEFAULT_DISPLAY_SETTINGS.showTrajectoryParticles).toBe(true);
  });

  it('(5) habitable zone still turns on when requested by voice command or Discovery mode', () => {
    const voiceMatch = parseVoiceCommand('show habitable zone');
    expect(voiceMatch.matched).toBe(true);
    if (voiceMatch.matched && voiceMatch.action.type === 'toggle-overlay') {
      expect(voiceMatch.action.key).toBe('showHabitableZone');
      expect(voiceMatch.action.enabled).toBe(true);
    } else {
      throw new Error('Expected voice command "show habitable zone" to enable showHabitableZone');
    }

    // Discovery mode in App.tsx enables showHabitableZone on activation
    const appSource = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
    expect(appSource).toContain("ds.showHabitableZone ? ds : { ...ds, showHabitableZone: true }");
  });

  it('(6) time-slow chip stays visible when Controls dock is collapsed and appears in XR info panel', () => {
    const override: SpacecraftSpeedOverride = {
      craftId: 'hubble',
      craftName: 'Hubble',
      orbitPeriodLabel: '95-minute orbit',
      previousTimeScaleDaysPerSec: 5,
      slowedTimeScaleDaysPerSec: 95 / 1440 / 60,
    };

    expect(
      shouldShowSpacecraftSlowChip({
        override,
        selectedSpacecraftId: 'hubble',
        inRealSize: false,
        zenMode: false,
        dockCollapsed: true,
      })
    ).toBe(true);

    expect(formatSpacecraftSlowChipText(override)).toBe(
      'Time slowed to follow Hubble (95-minute orbit)'
    );

    // WebXR formatted card includes the slowed notice + Restore speed button
    const xrCard = formatSpacecraftInfoCard(NASA_SPACECRAFT_ASSETS.hubble, {
      inRealSize: false,
      timeSlowedNotice: formatSpacecraftSlowChipText(override),
    });
    expect(xrCard.facts.some((f) => f.value.includes('Time slowed to follow Hubble'))).toBe(true);
    expect(xrCard.actions.some((a) => a.id === 'restore-speed' && a.label === 'Restore speed')).toBe(
      true
    );
  });

  it('(7) clicking Hubble orbit line selects Hubble and routes through focusSpacecraftAction to slow time', () => {
    const cam = new THREE.PerspectiveCamera(48, 1280 / 720, 0.1, 500);
    cam.position.set(0, 6, 18);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld(true);
    cam.updateProjectionMatrix();

    // Earth at origin (radius 1.0), Hubble orbit ring at radius 2.1 around Earth
    const hubbleRingPts: THREE.Vector3[] = [];
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      hubbleRingPts.push(new THREE.Vector3(Math.cos(a) * 2.1, 0, Math.sin(a) * 2.1));
    }
    const candidates: SpacecraftOrbitLineCandidate[] = [
      { id: 'hubble', worldPoints: hubbleRingPts, orbitalPeriodDays: 95 / 1440 },
    ];
    const earthOccluder = [{ id: 'earth', worldPos: new THREE.Vector3(0, 0, 0), radiusScene: 1.0 }];

    // Project a point on Hubble's orbit ring (far from Earth's disk) and click 8 px beside it
    const samplePt = new THREE.Vector3(2.1, 0, 0).project(cam);
    const pointerX = (samplePt.x * 0.5 + 0.5) * 1280 + 8;
    const pointerY = (-samplePt.y * 0.5 + 0.5) * 720;

    const hit = pickSpacecraftOrbitLineAtScreenPoint({
      pointerX,
      pointerY,
      viewportWidth: 1280,
      viewportHeight: 720,
      camera: cam,
      candidates,
      planetOccluders: earthOccluder,
    });
    expect(hit).not.toBeNull();
    expect(hit?.id).toBe('hubble');

    // Route pick into focusSpacecraftAction -> focuses Hubble and slows time
    let selected: NasaSpacecraftId | null = null;
    let appliedSpeed = 5;
    let overrideOut: SpacecraftSpeedOverride | null = null;
    const outcome = focusSpacecraftAction({
      craftId: hit!.id,
      source: 'click',
      activeSystemId: 'solar',
      currentTimeScaleDaysPerSec: 5,
      existingOverride: null,
      handlers: {
        onSwitchToSolarSystem: () => {},
        onEnableLagrangeOverlay: () => {},
        onClearOtherSelections: () => {},
        onSelectCraft: (id) => {
          selected = id;
        },
        onTriggerCameraFocus: () => {},
        onSetTimeScale: (spd) => {
          appliedSpeed = spd;
        },
        onSetSpeedOverride: (ov) => {
          overrideOut = ov;
        },
      },
    });
    expect(selected).toBe('hubble');
    expect(outcome.cameraFocusTriggered).toBe(true);
    expect(appliedSpeed).toBeLessThan(0.01);
    expect(overrideOut).not.toBeNull();
  });

  it('(8) every one of the 9 spacecraft has realSizeSpec and scales within 5% of its listed reference dimension on real GLBs', () => {
    for (const id of ALL_NINE_CRAFT_IDS) {
      const asset = NASA_SPACECRAFT_ASSETS[id];
      const spec = asset.realSizeSpec;
      expect(spec, `${id} must define realSizeSpec`).toBeDefined();
      expect(spec!.referenceMeters).toBeGreaterThan(0);
      expect(spec!.referenceSource.length).toBeGreaterThan(2);
      expect(spec!.upDirectionLabel.length).toBeGreaterThan(2);

      if (asset.localPath) {
        const glbRoot = loadRealGlbBoundingHierarchy(`public${asset.localPath}`);
        const measurement = scaleObjectToRealSizeMeters(glbRoot, spec!.referenceMeters, {
          spec,
          applyUpRotation: true,
        });
        const expected = spec!.measurePartTargetMeters ?? spec!.referenceMeters;
        const relErr = Math.abs(measurement.measuredReferenceMeters - expected) / expected;
        expect(
          relErr,
          `${id}: measured reference ${measurement.measuredReferenceMeters.toFixed(3)} m vs expected ${expected} m`
        ).toBeLessThan(0.05);
      } else {
        // Procedural Roman
        const showcase = buildRealSizeShowcase(asset, { smoothMode: true });
        try {
          const box = showcase.getCraftBoundingBox(new THREE.Box3());
          const sz = new THREE.Vector3();
          box.getSize(sz);
          const relErr = Math.abs(sz.y - spec!.referenceMeters) / spec!.referenceMeters;
          expect(relErr).toBeLessThan(0.05);
        } finally {
          showcase.dispose();
        }
      }
    }
  });

  it('(9) Parker Solar Probe stands upright with its heat shield on top (+Y) and heat shield width >= 2.2 m', () => {
    const parkerAsset = NASA_SPACECRAFT_ASSETS['parker-solar-probe'];
    const spec = parkerAsset.realSizeSpec!;

    // Verify on real GLB binary hierarchy from public/nasa/models/parker-solar-probe.glb
    const parkerGlb = loadRealGlbBoundingHierarchy(`public${parkerAsset.localPath!}`);
    const measurement = scaleObjectToRealSizeMeters(parkerGlb, spec.referenceMeters, {
      spec,
      applyUpRotation: true,
    });

    const busBox = measureNamedMeshesOwnBox(parkerGlb, ['BUS'])!;
    const shieldFrameBox = measureNamedMeshesOwnBox(parkerGlb, ['CoolingSystem_frame'])!;
    const shieldMountBox = measureNamedMeshesOwnBox(parkerGlb, ['heatShield_Mounting'])!;
    const boomBox = measureNamedMeshesOwnBox(parkerGlb, ['boom'])!;

    // Heat shield sits at the TOP (+Y) above BUS center and above aft boom
    const busCenterY = (busBox.min.y + busBox.max.y) * 0.5;
    expect(shieldMountBox.min.y).toBeGreaterThan(busCenterY);
    expect(shieldMountBox.max.y).toBeGreaterThan(boomBox.max.y);

    // Bus height matches ~3.0 m within 5%
    const busHeight = busBox.max.y - busBox.min.y;
    expect(Math.abs(busHeight - 3.0) / 3.0).toBeLessThan(0.05);

    // Heat shield assembly width >= 2.2 m (wider than 1.7 m person)
    const shieldSz = new THREE.Vector3();
    shieldFrameBox.getSize(shieldSz);
    const shieldWidth = Math.max(shieldSz.x, shieldSz.z);
    expect(shieldWidth).toBeGreaterThanOrEqual(2.2);

    // Nothing sinks below y = 0
    expect(measurement.boundingBox.min.y).toBeGreaterThanOrEqual(-0.001);
  });

  it('(10) no craft sinks below floor or floats without a display stand', () => {
    for (const id of ALL_NINE_CRAFT_IDS) {
      const asset = NASA_SPACECRAFT_ASSETS[id];
      const spec = asset.realSizeSpec!;
      const showcase = buildRealSizeShowcase(asset, { smoothMode: true });
      try {
        const craftBox = showcase.getCraftBoundingBox(new THREE.Box3());
        const standBox = showcase.getStandBoundingBox(new THREE.Box3());
        const banner = formatRealSizeBannerText(asset);

        // Nothing ever sinks below floor y = 0
        expect(craftBox.min.y, `${id} craft must not sink below floor`).toBeGreaterThanOrEqual(
          -0.005
        );

        if (spec.usesStand) {
          expect(standBox, `${id} usesStand=true must have a display stand`).not.toBeNull();
          expect(standBox!.min.y, `${id} stand base must rest flush on y = 0`).toBeCloseTo(0, 2);
          expect(banner, `${id} banner must state "on a stand"`).toContain('on a stand');
        } else {
          expect(standBox, `${id} floor-standing craft should not have a stand`).toBeNull();
          expect(craftBox.min.y, `${id} must rest on floor y = 0 without floating`).toBeCloseTo(
            0,
            2
          );
          expect(banner).not.toContain('on a stand');
        }
      } finally {
        showcase.dispose();
      }
    }
  });

  it('(11) for all 9 craft, person stands >= 1.0 m away and has zero 2D screen-space overlap on desktop and phone portrait', () => {
    const viewports = [
      { label: 'desktop', aspect: 1280 / 720 },
      { label: 'phone-portrait', aspect: 390 / 844 },
    ];

    for (const id of ALL_NINE_CRAFT_IDS) {
      const asset = NASA_SPACECRAFT_ASSETS[id];
      const showcase = buildRealSizeShowcase(asset, { smoothMode: true });
      try {
        const craftBox = showcase.getCraftBoundingBox(new THREE.Box3());
        const humanBox = showcase.getHumanBoundingBox(new THREE.Box3());
        const combinedBox = showcase.getCombinedBoundingBox(new THREE.Box3());

        // 3D clear gap >= 1.0 m between nearest craft point and person
        const horizontalGapMeters = craftBox.min.x - humanBox.max.x;
        expect(
          horizontalGapMeters,
          `${id}: person must stand >= 1.0 m from nearest craft part`
        ).toBeGreaterThanOrEqual(1.0);

        for (const vp of viewports) {
          const framing = computeRealSizeCameraFraming({
            combinedBox,
            craftBox,
            humanBox,
            fovDeg: 48,
            aspect: vp.aspect,
            marginFraction: 0.15,
          });
          const cam = new THREE.PerspectiveCamera(48, vp.aspect, 0.05, 1000);
          cam.position.copy(framing.position);
          cam.lookAt(framing.target);
          cam.updateMatrixWorld(true);
          cam.updateProjectionMatrix();

          const hNdc = projectBoxToNdcBounds(humanBox, cam);
          const cNdc = projectBoxToNdcBounds(craftBox, cam);
          expect(
            hNdc.maxX,
            `${id} (${vp.label}): person 2D right edge (${hNdc.maxX.toFixed(3)}) must stay strictly left of craft 2D left edge (${cNdc.minX.toFixed(3)})`
          ).toBeLessThan(cNdc.minX);
        }
      } finally {
        showcase.dispose();
      }
    }
  });
});
