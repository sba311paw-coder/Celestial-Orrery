import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';

const readProjectFile = (relPath: string): string =>
  readFileSync(resolve(process.cwd(), relPath), 'utf8');

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

describe('Prompt 23b2: Earth clouds dark on the night side', () => {
  it('reuses the shared uStarWorldPos uniform on Earth cloudMat and darkens only Earth clouds without changing alpha', () => {
    const src = readProjectFile('src/three/celestialModels.ts');
    const cloudStart = src.indexOf('// 2. Cloud / Storm Deck Layer');
    const atmoStart = src.indexOf('// 3. Directional Sunlit-Limb Rayleigh Atmosphere Scattering Rim Shell');
    expect(cloudStart).toBeGreaterThan(-1);
    expect(atmoStart).toBeGreaterThan(cloudStart);

    const cloudBlock = src.slice(cloudStart, atmoStart);
    expect(cloudBlock).toContain("if (body.id === 'earth' || body.textureType === 'earth')");
    expect(cloudBlock).toContain('shader.uniforms.uStarWorldPos = planetShadowUniforms.uStarWorldPos;');
    expect(cloudBlock).toContain(
      'float cloudSunFacing = dot(normalize(vCloudWorldNormal), normalize(uStarWorldPos - vCloudWorldPos));'
    );
    expect(cloudBlock).toContain(
      'float cloudDayFactor = mix(0.03, 1.0, smoothstep(-0.12, 0.12, cloudSunFacing));'
    );
    expect(cloudBlock).toContain('outgoingLight *= cloudDayFactor;');
    expect(cloudBlock).toContain("cloudMat.customProgramCacheKey = () => 'earth-sun-lit-clouds';");
    // Alpha is left unchanged
    expect(cloudBlock).not.toContain('diffuseColor.a *=');
  });

  it('applies the same sun-facing cloud material to both Blue Marble/SSC and procedural cloud paths', () => {
    const src = readProjectFile('src/three/celestialModels.ts');
    const applyStart = src.indexOf('export function applyPlanetSurfaceMaterial(');
    const applyEnd = src.indexOf('planet.appliedAlbedoVersion = -1;', applyStart);
    expect(applyStart).toBeGreaterThan(-1);
    expect(applyEnd).toBeGreaterThan(applyStart);

    const applyBlock = src.slice(applyStart, applyEnd);
    // Neither restoreProceduralCloudLayer nor the SSC/Blue Marble cloud path replaces cloudMesh.material
    expect(applyBlock).not.toContain('cloudMesh.material =');
    expect(applyBlock).toContain('cloudMat.opacity = albedoManager?.hasEarthBlueMarbleLoaded() ? 0.48 : 0.72;');
    expect(applyBlock).toContain('restoreProceduralCloudLayer(');

    // OrreryViewport still updates uStarWorldPos from builtStar.root.getWorldPosition
    const viewportSrc = readProjectFile('src/components/OrreryViewport.tsx');
    expect(viewportSrc).toContain('uStarWorldPos');
    expect(viewportSrc).toContain('builtStar.root.getWorldPosition');
  });

  it('keeps night-side cloud brightness factor at or below 0.05 while sunlit clouds stay at 1.0', () => {
    const sunDir = new THREE.Vector3(1, 0, 0);
    const nightNormal = new THREE.Vector3(-1, 0, 0);
    const terminatorNormal = new THREE.Vector3(0, 1, 0);
    const dayNormal = new THREE.Vector3(1, 0, 0);

    const factorFor = (n: THREE.Vector3) => {
      const sunFacing = n.dot(sunDir);
      return 0.03 + (1.0 - 0.03) * smoothstep(-0.12, 0.12, sunFacing);
    };

    expect(factorFor(nightNormal)).toBeLessThanOrEqual(0.05);
    expect(factorFor(nightNormal)).toBeCloseTo(0.03, 5);
    expect(factorFor(terminatorNormal)).toBeCloseTo(0.515, 2);
    expect(factorFor(dayNormal)).toBeCloseTo(1.0, 5);
  });
});
