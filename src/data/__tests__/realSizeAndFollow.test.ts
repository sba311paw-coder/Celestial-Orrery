/**
 * Real size view and "Time slowed to follow", checked for EVERY spacecraft in the catalogue
 * (NASA_SPACECRAFT_ASSETS), so a new craft is covered without touching this file.
 * Real size runs on the real model files: real vertices, real (loader-cleaned) node names.
 */
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { loadGlbScene } from './helpers/nasaGlbScene';
import { lineLikePieces } from './helpers/lineLike';
import {
  NASA_SPACECRAFT_ASSETS,
  resolveNasaAssetUrls,
  type NasaSpacecraftAsset,
  type NasaSpacecraftId,
} from '../nasa3dResources';
import { buildRealSizeShowcase, type BuiltRealSizeShowcase } from '../../three/realSizeShowcase';
import { loadNormalizedGlbModel } from '../../three/nasaAssetLoader';
import { followSlowdownOnTick, restoreFollowSpeed } from '../clockState';
import {
  evaluateSpacecraftFollowState,
  focusSpacecraftAction,
  shouldShowSpacecraftParentFollowChip,
  shouldShowSpacecraftSlowChip,
  type SpacecraftSpeedOverride,
} from '../../three/spacecraftPicking';

vi.mock('three/addons/loaders/DRACOLoader.js', () => ({
  DRACOLoader: class {
    setDecoderPath() {}
  },
}));
vi.mock('three/addons/loaders/GLTFLoader.js', () => ({
  GLTFLoader: class {
    setDRACOLoader() {}
    load(url: string, onLoad: (gltf: unknown) => void, _p: unknown, onError: (e: unknown) => void) {
      loadGlbScene(url).then((scene) => onLoad({ scene }), onError);
    }
  },
}));

const FLEET = Object.values(NASA_SPACECRAFT_ASSETS);
const TOLERANCE_M = 0.05;

beforeAll(() => vi.stubGlobal('window', {}));
afterAll(() => vi.unstubAllGlobals());

async function openRealSize(asset: NasaSpacecraftAsset): Promise<BuiltRealSizeShowcase> {
  if (!asset.repoPath || asset.procedural) return buildRealSizeShowcase(asset);
  let loaded = () => {};
  const ready = new Promise<void>((done) => (loaded = done));
  const showcase = buildRealSizeShowcase(asset, { onBoundsUpdated: () => loaded() });
  await ready;
  return showcase;
}

/** The meshes of the spacecraft that are actually drawn (not the placeholder, not hidden parts). */
function drawnCraftMeshes(showcase: BuiltRealSizeShowcase): THREE.Mesh[] {
  const holder = showcase.scene.getObjectByName('real-size-craft-holder')!;
  showcase.scene.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = [];
  holder.traverseVisible((o) => {
    if (o instanceof THREE.Mesh) meshes.push(o);
  });
  return meshes;
}

function vertexBox(meshes: THREE.Mesh[]): THREE.Box3 {
  const box = new THREE.Box3();
  const p = new THREE.Vector3();
  for (const mesh of meshes) {
    const position = mesh.geometry.getAttribute('position');
    for (let i = 0; i < position.count; i++) {
      box.expandByPoint(p.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld));
    }
  }
  return box;
}

function isNamed(object: THREE.Object3D, names: ReadonlyArray<string>): boolean {
  return names.some(
    (n) => object.userData.name === n || object.name === THREE.PropertyBinding.sanitizeNodeName(n)
  );
}

describe.each(FLEET.map((a) => [a.id, a] as const))('Real size: %s', (_id, asset) => {
  let showcase: BuiltRealSizeShowcase;
  beforeAll(async () => {
    showcase = await openRealSize(asset);
  }, 30000);
  afterAll(() => showcase.dispose());

  const spec = asset.realSizeSpec!;

  it('rests its lowest point on the stand top (or floor), centred over it', () => {
    const meshes = drawnCraftMeshes(showcase);
    const stand = showcase.getStandBoundingBox();
    expect(Boolean(stand)).toBe(spec.usesStand);
    const supportTop = stand ? stand.max.y : 0;
    const support = stand ? stand.getCenter(new THREE.Vector3()) : new THREE.Vector3();

    expect(Math.abs(vertexBox(meshes).min.y - supportTop)).toBeLessThanOrEqual(TOLERANCE_M);

    const body = meshes.filter((m) => !isNamed(m, spec.boomPartNames ?? []));
    const centre = vertexBox(body).getCenter(new THREE.Vector3());
    expect(Math.abs(centre.x - support.x)).toBeLessThanOrEqual(TOLERANCE_M);
    expect(Math.abs(centre.z - support.z)).toBeLessThanOrEqual(TOLERANCE_M);
  });

  it('shows no orbit, trajectory, leader, helper or antenna lines', () => {
    const lines: string[] = [];
    showcase.scene.traverseVisible((o) => {
      if (o instanceof THREE.Line && o.name !== 'real-size-1m-floor-grid') lines.push(o.name);
    });
    expect(lines).toEqual([]);

    const longRods = drawnCraftMeshes(showcase).flatMap((mesh) =>
      lineLikePieces(mesh, 1).filter((piece) => piece.length > 4)
    );
    expect(longRods).toEqual([]);
    const shownAntennas = drawnCraftMeshes(showcase).filter((m) =>
      isNamed(m, spec.hiddenPartNames ?? [])
    );
    expect(shownAntennas).toEqual([]);
  });

  it('finds every part its settings name, and sizes the measured part correctly', () => {
    if (!asset.repoPath || asset.procedural) return;
    const holder = showcase.scene.getObjectByName('real-size-craft-holder')!;
    const all: THREE.Object3D[] = [];
    holder.traverse((o) => all.push(o));
    const named = [
      ...(spec.measurePartNames ?? []),
      ...(spec.hiddenPartNames ?? []),
      ...(spec.boomPartNames ?? []),
    ];
    for (const name of named) {
      expect(all.some((o) => isNamed(o, [name])), name).toBe(true);
    }
    if (spec.measurePartNames && spec.measurePartTargetMeters) {
      const part = all.find((o) => isNamed(o, spec.measurePartNames!)) as THREE.Mesh;
      part.geometry.computeBoundingBox();
      const size = part.geometry.boundingBox!.clone().applyMatrix4(part.matrixWorld)
        .getSize(new THREE.Vector3());
      const measured = spec.measureAxis === 'y' ? size.y : size.x;
      expect(measured).toBeCloseTo(spec.measurePartTargetMeters, 1);
    }
  });

  it('uses the same materials as the normal view', async () => {
    if (!asset.repoPath || asset.procedural) return;
    const normal = await loadNormalizedGlbModel(resolveNasaAssetUrls(asset.repoPath), {
      targetRadius: 0.5,
    });
    const describeMaterials = (root: THREE.Object3D) => {
      const out: unknown[] = [];
      root.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const m = o.material as THREE.MeshStandardMaterial;
        out.push([o.name, m.name, m.type, m.color.getHex(), m.metalness, m.roughness, m.envMapIntensity, m.map]);
      });
      return out;
    };
    const holder = showcase.scene.getObjectByName('real-size-craft-holder')!;
    const realModel = holder.children[holder.children.length - 1];
    expect(describeMaterials(realModel)).toEqual(describeMaterials(normal!));
  });

  it('lights the model with enough contrast that pale parts keep their shape', () => {
    let key = 0;
    let fill = showcase.scene.environmentIntensity;
    showcase.scene.traverse((o) => {
      if (o instanceof THREE.DirectionalLight) key = Math.max(key, o.intensity);
      if (o instanceof THREE.HemisphereLight) fill += o.intensity;
    });
    expect(fill).toBeLessThanOrEqual(key / 2);
  });
});

const FAST_DAYS_PER_SEC = 500;

describe('Real size: Parker without its magnetometer boom', () => {
  const parker = NASA_SPACECRAFT_ASSETS['parker-solar-probe'];
  const boomParts = ['boom', 'magnetometers'];
  let showcase: BuiltRealSizeShowcase;
  beforeAll(async () => {
    showcase = await openRealSize(parker);
  }, 30000);
  afterAll(() => showcase.dispose());

  it('hides the boom and its magnetometers', () => {
    expect(drawnCraftMeshes(showcase).filter((m) => isNamed(m, boomParts))).toEqual([]);
  });

  it('rests its body on the stand top, centred', () => {
    const meshes = drawnCraftMeshes(showcase);
    const stand = showcase.getStandBoundingBox()!;
    const body = vertexBox(meshes.filter((m) => isNamed(m, ['BUS'])));
    expect(Math.abs(body.min.y - stand.max.y)).toBeLessThanOrEqual(TOLERANCE_M);

    const support = stand.getCenter(new THREE.Vector3());
    const centre = vertexBox(meshes).getCenter(new THREE.Vector3());
    expect(Math.abs(centre.x - support.x)).toBeLessThanOrEqual(TOLERANCE_M);
    expect(Math.abs(centre.z - support.z)).toBeLessThanOrEqual(TOLERANCE_M);
  });

  it('keeps the boom in the normal view', async () => {
    const normal = await loadNormalizedGlbModel(resolveNasaAssetUrls(parker.repoPath!), {
      targetRadius: 0.5,
    });
    const shown: string[] = [];
    normal!.traverseVisible((o) => {
      if (isNamed(o, boomParts)) shown.push(o.userData.name);
    });
    expect(shown).toEqual(boomParts);
  });
});

describe.each(FLEET.map((a) => [a.id, a] as const))('Restore speed: %s', (id) => {
  function follow(speedBefore: number) {
    let speed = speedBefore;
    let override = null as SpacecraftSpeedOverride | null;
    focusSpacecraftAction({
      craftId: id as NasaSpacecraftId,
      source: 'click',
      activeSystemId: 'solar',
      currentTimeScaleDaysPerSec: speed,
      existingOverride: null,
      handlers: {
        onSwitchToSolarSystem: () => {},
        onEnableLagrangeOverlay: () => {},
        onClearOtherSelections: () => {},
        onSelectCraft: () => {},
        onTriggerCameraFocus: () => {},
        onSetTimeScale: (s) => (speed = s),
        onSetSpeedOverride: (o) => (override = o),
      },
    });
    return { speed, override };
  }

  it.each([FAST_DAYS_PER_SEC, -FAST_DAYS_PER_SEC])(
    'goes back to %s days per second and stays there, button gone, camera on the craft',
    (before) => {
      const slowed = follow(before);
      expect(Math.abs(slowed.speed)).toBeLessThan(FAST_DAYS_PER_SEC);

      const restored = restoreFollowSpeed(slowed.override)!;
      expect(restored.speed).toBe(before);

      // The app re-checks the speed after every change: it must not slow time again.
      const again = followSlowdownOnTick({
        craftId: id as NasaSpacecraftId,
        speed: restored.speed,
        isPlaying: true,
        override: null,
        releasedCraftId: restored.releasedCraftId,
      });
      expect(again).toBeNull();

      const followEval = evaluateSpacecraftFollowState({
        craftId: id as NasaSpacecraftId,
        timeScaleDaysPerSec: restored.speed,
        isPlaying: true,
      })!;
      const chip = { selectedSpacecraftId: id as NasaSpacecraftId, override: null };
      expect(shouldShowSpacecraftSlowChip(chip)).toBe(false);
      expect(
        shouldShowSpacecraftParentFollowChip({ ...chip, followEval, releasedByRestore: true })
      ).toBe(false);
      expect(followEval.followMode).toBe('craft');
    }
  );
});

describe('Restore speed: app wiring', () => {
  const app = readFileSync('src/App.tsx', 'utf8');
  it('uses the tested restore and re-check steps', () => {
    expect(app).toContain('restoreFollowSpeed(');
    expect(app).toContain('followSlowdownOnTick(');
  });
});
