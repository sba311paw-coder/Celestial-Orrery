import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  DEFAULT_VR_ENVIRONMENT,
  getNextVrEnvironmentPreset,
  getVrEnvironmentPreset,
  shouldRenderVrEnvironmentDome,
  VR_ENVIRONMENT_PRESETS,
} from '../vrEnvironments';
import { buildVrEnvironmentDome } from '../../three/vrEnvironmentDome';

describe('VR Celestial Office background environments', () => {
  it('exposes deep-space, space-station, martian-surface, and lunar-observatory presets with unique IDs and texture assets', () => {
    expect(VR_ENVIRONMENT_PRESETS.map((p) => p.id)).toEqual([
      'deep-space',
      'space-station',
      'martian-surface',
      'lunar-observatory',
    ]);
    expect(DEFAULT_VR_ENVIRONMENT).toBe('deep-space');

    for (const preset of VR_ENVIRONMENT_PRESETS) {
      if (preset.id === 'deep-space') {
        expect(preset.textureUrl).toBeNull();
        expect(preset.domeOpacity).toBe(0);
      } else {
        expect(typeof preset.textureUrl).toBe('string');
        expect((preset.textureUrl ?? '').length).toBeGreaterThan(0);
        expect(preset.domeOpacity).toBeGreaterThan(0.5);
        expect(preset.domeOpacity).toBeLessThanOrEqual(1);
      }
      expect(preset.fallbackGradientCss.length).toBeGreaterThan(0);
    }
  });

  it('cycles deterministically through all Celestial Office presets and resolves fallback cleanly', () => {
    const p1 = getNextVrEnvironmentPreset('deep-space');
    expect(p1.id).toBe('space-station');
    const p2 = getNextVrEnvironmentPreset(p1.id);
    expect(p2.id).toBe('martian-surface');
    const p3 = getNextVrEnvironmentPreset(p2.id);
    expect(p3.id).toBe('lunar-observatory');
    const p4 = getNextVrEnvironmentPreset(p3.id);
    expect(p4.id).toBe('deep-space');

    expect(getVrEnvironmentPreset('martian-surface').name).toContain('Martian');
  });

  it('activates the 3D sky dome in VR mode automatically and honors desktop preview setting', () => {
    expect(shouldRenderVrEnvironmentDome('deep-space', true, true)).toBe(false);
    expect(shouldRenderVrEnvironmentDome('space-station', true, false)).toBe(true);
    expect(shouldRenderVrEnvironmentDome('space-station', false, false)).toBe(false);
    expect(shouldRenderVrEnvironmentDome('martian-surface', false, true)).toBe(true);
  });

  it('builds, crossfades, anchors, and disposes the Three.js VR environment dome cleanly', () => {
    const dome = buildVrEnvironmentDome(4);
    expect(dome.root.visible).toBe(false);
    expect(dome.getCurrentOpacity()).toBe(0);

    const anchor = new THREE.Vector3(12, 5, -18);
    for (let i = 0; i < 30; i++) {
      dome.update(0.05, 'martian-surface', true, anchor);
    }
    expect(dome.root.visible).toBe(true);
    expect(dome.root.position.x).toBeCloseTo(12, 5);
    expect(dome.root.position.y).toBeCloseTo(5, 5);
    expect(dome.root.position.z).toBeCloseTo(-18, 5);
    expect(dome.getCurrentOpacity()).toBeGreaterThan(0.8);

    // Crossfade back down when hidden
    for (let i = 0; i < 60; i++) {
      dome.update(0.05, 'deep-space', false, anchor);
    }
    expect(dome.getCurrentOpacity()).toBe(0);
    expect(dome.root.visible).toBe(false);

    dome.dispose();
  });
});
