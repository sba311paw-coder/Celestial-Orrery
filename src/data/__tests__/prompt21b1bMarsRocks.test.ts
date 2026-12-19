import { describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { STAR_SYSTEMS } from '../systems';
import {
  buildMarsRockGeometry,
  createMarsSurfaceExperience,
  MARS_ROCK_VARIANT_COUNT,
  marsGroundHeightAt,
  sampleMarsRockDiameterM,
} from '../../three/surfaceWalk/marsSurfaceScene';

const SOLAR_SYSTEM = STAR_SYSTEMS.find((s) => s.id === 'solar') ?? STAR_SYSTEMS[0];

describe('Prompt 21b1b: Smooth rounded dusty Jezero rocks', () => {
  it('builds indexed merged-vertex rock geometries with zero duplicate positions', () => {
    expect(MARS_ROCK_VARIANT_COUNT).toBeGreaterThanOrEqual(3);
    expect(MARS_ROCK_VARIANT_COUNT).toBeLessThanOrEqual(4);

    for (let v = 0; v < MARS_ROCK_VARIANT_COUNT; v++) {
      const geo = buildMarsRockGeometry(v);
      expect(geo.index).not.toBeNull();

      const pos = geo.attributes.position as THREE.BufferAttribute;
      const seen = new Set<string>();
      for (let i = 0; i < pos.count; i++) {
        const key = `${pos.getX(i).toFixed(4)},${pos.getY(i).toFixed(4)},${pos.getZ(i).toFixed(4)}`;
        expect(seen.has(key)).toBe(false);
        seen.add(key);
      }

      // Smooth normalized vertex normals
      const norm = geo.attributes.normal as THREE.BufferAttribute;
      expect(norm).toBeDefined();
      expect(norm.count).toBe(pos.count);
      for (let i = 0; i < norm.count; i++) {
        const len = Math.hypot(norm.getX(i), norm.getY(i), norm.getZ(i));
        expect(len).toBeCloseTo(1, 3);
      }

      // Lighter dusty top colors than darker underside
      const col = geo.attributes.color as THREE.BufferAttribute;
      expect(col).toBeDefined();
      let topLum = 0;
      let topCount = 0;
      let botLum = 0;
      let botCount = 0;
      for (let i = 0; i < pos.count; i++) {
        const lum = col.getX(i) * 0.2126 + col.getY(i) * 0.7152 + col.getZ(i) * 0.0722;
        if (pos.getY(i) > 0.15) {
          topLum += lum;
          topCount++;
        } else if (pos.getY(i) < -0.1) {
          botLum += lum;
          botCount++;
        }
      }
      expect(topCount).toBeGreaterThan(0);
      expect(botCount).toBeGreaterThan(0);
      expect(topLum / topCount).toBeGreaterThan(botLum / botCount);

      geo.dispose();
    }
  });

  it('produces a realistic Jezero size mix with many pebbles, mid stones, and boulders', () => {
    expect(sampleMarsRockDiameterM(0.0)).toBeCloseTo(0.05, 3);
    expect(sampleMarsRockDiameterM(0.5)).toBeGreaterThanOrEqual(0.05);
    expect(sampleMarsRockDiameterM(0.5)).toBeLessThanOrEqual(0.2);
    expect(sampleMarsRockDiameterM(0.75)).toBeGreaterThanOrEqual(0.2);
    expect(sampleMarsRockDiameterM(0.75)).toBeLessThanOrEqual(0.6);
    expect(sampleMarsRockDiameterM(0.95)).toBeGreaterThan(0.6);
    expect(sampleMarsRockDiameterM(1.0)).toBeCloseTo(1.05, 2);
  });

  it('seats every rock base at or below ground height, uses matte dusty material, and spans pebbles to boulders', () => {
    const fakeEl = {
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      getAttribute: vi.fn(() => null),
      setAttribute: vi.fn(),
      removeAttribute: vi.fn(),
    } as unknown as HTMLElement;
    const camera = new THREE.PerspectiveCamera(46, 16 / 9, 0.2, 4200);
    const exp = createMarsSurfaceExperience({
      system: SOLAR_SYSTEM,
      simDays: 0,
      camera,
      domElement: fakeEl,
      maxAnisotropy: 1,
      isSoftwareGl: true,
      environmentTexture: null,
      onTelemetry: () => {},
      onCompleteExit: () => {},
    });

    const rockMeshes: THREE.InstancedMesh[] = [];
    exp.scene.traverse((obj) => {
      if (obj.name.startsWith('mars_rocks_variant_') && 'isInstancedMesh' in obj) {
        rockMeshes.push(obj as THREE.InstancedMesh);
      }
    });
    expect(rockMeshes.length).toBe(MARS_ROCK_VARIANT_COUNT);

    let totalRocks = 0;
    let pebbles = 0;
    let boulders = 0;
    const mat4 = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    const vtx = new THREE.Vector3();

    for (const mesh of rockMeshes) {
      const mat = mesh.material as THREE.MeshStandardMaterial;
      expect(mat.roughness).toBeGreaterThanOrEqual(0.9);
      expect(mat.metalness).toBe(0);
      expect(mat.vertexColors).toBe(true);

      const gPos = mesh.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, mat4);
        mat4.decompose(pos, quat, scale);
        totalRocks++;
        if (scale.x <= 0.25) pebbles++;
        if (scale.x >= 0.55) boulders++;

        let worldMinY = Infinity;
        for (let k = 0; k < gPos.count; k++) {
          vtx.set(gPos.getX(k), gPos.getY(k), gPos.getZ(k)).applyMatrix4(mat4);
          if (vtx.y < worldMinY) worldMinY = vtx.y;
        }
        const gy = marsGroundHeightAt(pos.x, pos.z);
        expect(worldMinY).toBeLessThanOrEqual(gy + 0.005);
      }
    }

    expect(totalRocks).toBe(120);
    expect(pebbles).toBeGreaterThan(boulders);
    expect(pebbles).toBeGreaterThan(40);
    expect(boulders).toBeGreaterThan(0);

    // Ensure Mars chunk never imports moonSurfaceScene
    const marsSrc = fs.readFileSync(
      path.resolve('src/three/surfaceWalk/marsSurfaceScene.ts'),
      'utf8'
    );
    expect(marsSrc).not.toContain('moonSurfaceScene');

    exp.dispose();
  });
});
