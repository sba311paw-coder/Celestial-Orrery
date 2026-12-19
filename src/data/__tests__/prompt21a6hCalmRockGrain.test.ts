import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildLunarRockGeometry,
  LUNAR_ROCK_BASE_COLOR_HEX,
  LUNAR_ROCK_BASE_SINK_FRAC,
  LUNAR_ROCK_GRAIN_A_AMP,
  LUNAR_ROCK_GRAIN_B_AMP,
  LUNAR_ROCK_NORMAL_STRENGTH,
  LUNAR_ROCK_PORE_AMP,
  LUNAR_ROCK_RING_COLOR_HEX,
  LUNAR_ROCK_RING_SCALE_MULT,
  LUNAR_ROCK_SHADE_MAX,
  LUNAR_ROCK_SHADE_MIN,
  LUNAR_ROCK_VARIANT_COUNT,
} from '../../three/surfaceWalk/moonSurfaceScene';

const ROOT = process.cwd();

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

describe('Prompt 21a6h: calm the blotchy rock pattern', () => {
  it('keeps shader grain, pore contrast, and clamped normal bump strength under calm limits', () => {
    expect(LUNAR_ROCK_GRAIN_A_AMP).toBeLessThanOrEqual(0.1);
    expect(LUNAR_ROCK_GRAIN_B_AMP).toBeLessThanOrEqual(0.08);
    expect(LUNAR_ROCK_PORE_AMP).toBeLessThanOrEqual(0.08);
    expect(LUNAR_ROCK_SHADE_MAX - LUNAR_ROCK_SHADE_MIN).toBeLessThanOrEqual(0.2);
    expect(LUNAR_ROCK_SHADE_MIN).toBeGreaterThanOrEqual(0.88);
    expect(LUNAR_ROCK_SHADE_MAX).toBeLessThanOrEqual(1.1);

    // Normal strength must stay gentle and gradient-clamped so rocks never shade like crumpled foil
    expect(LUNAR_ROCK_NORMAL_STRENGTH).toBeGreaterThan(0);
    expect(LUNAR_ROCK_NORMAL_STRENGTH).toBeLessThanOrEqual(0.06);

    const sceneSrc = readProjectFile('src/three/surfaceWalk/moonSurfaceScene.ts');
    expect(sceneSrc).toContain("'lunar-rock-basalt-v3'");
    expect(sceneSrc).toContain('vec3 rGradWorld = clamp(');
    expect(sceneSrc).toContain('LUNAR_ROCK_NORMAL_STRENGTH.toFixed(3)');
    expect(sceneSrc).not.toContain('rGradView * 0.34');
    expect(sceneSrc).not.toContain('clamp( 1.0 + ( rGrainA * 0.22');
  });

  it('keeps vertex colour shading even and subtle across all 4 broken rock shapes', () => {
    for (let v = 0; v < LUNAR_ROCK_VARIANT_COUNT; v++) {
      const geo = buildLunarRockGeometry(v);
      expect(geo.index).not.toBeNull();
      const col = geo.attributes.color;
      let minLum = Infinity;
      let maxLum = -Infinity;
      for (let i = 0; i < col.count; i++) {
        const lum = col.getX(i) * 0.2126 + col.getY(i) * 0.7152 + col.getZ(i) * 0.0722;
        if (lum < minLum) minLum = lum;
        if (lum > maxLum) maxLum = lum;
      }
      expect(minLum).toBeGreaterThanOrEqual(0.76);
      expect(maxLum).toBeLessThanOrEqual(0.98);
      expect(maxLum - minLum).toBeLessThanOrEqual(0.22);
      geo.dispose();
    }

    // Preserves 21a6f & 21a6g constants
    expect(LUNAR_ROCK_BASE_COLOR_HEX).toBe(0x62615d);
    expect(LUNAR_ROCK_BASE_SINK_FRAC).toBe(0.075);
    expect(LUNAR_ROCK_RING_SCALE_MULT).toBe(1.18);
    expect(LUNAR_ROCK_RING_COLOR_HEX).toBe(0x5d5c59);
  });
});
