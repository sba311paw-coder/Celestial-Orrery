import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
}

describe('Prompt 23c1: city lights only on Earth night side using uStarWorldPos', () => {
  it('defines uStarWorldPos in the planet shader and replaces normalize(-vWorldPosSurf) in both city lights and shadows', () => {
    const modelsSrc = readProjectFile('src/three/celestialModels.ts');

    expect(modelsSrc).toContain('uStarWorldPos: { value: THREE.Vector3 };');
    expect(modelsSrc).toContain('shader.uniforms.uStarWorldPos = planetShadowUniforms.uStarWorldPos;');
    expect(modelsSrc).toContain('uniform vec3 uStarWorldPos;');

    expect(modelsSrc).toContain(
      'float sunFacing = dot(normalize(vWorldNormalCity), normalize(uStarWorldPos - vWorldPosSurf));'
    );
    expect(modelsSrc).toContain('vec3 rayDirToStar = normalize(uStarWorldPos - vWorldPosSurf);');
    expect(modelsSrc).toContain('float rayDistToStar = length(uStarWorldPos - vWorldPosSurf);');

    expect(modelsSrc).not.toContain('normalize(-vWorldPosSurf)');
    expect(modelsSrc).not.toContain('length(vWorldPosSurf)');
  });

  it('updates uStarWorldPos each frame from the Sun object world position in OrreryViewport', () => {
    const viewportSrc = readProjectFile('src/components/OrreryViewport.tsx');
    const anchor = viewportSrc.indexOf('bp.planetShadowUniforms.uPlanetPos.value.set(');
    expect(anchor).toBeGreaterThan(-1);

    const windowSrc = viewportSrc.slice(anchor, anchor + 320);
    expect(windowSrc).toContain(
      'builtStar.root.getWorldPosition(bp.planetShadowUniforms.uStarWorldPos.value)'
    );
  });
});
