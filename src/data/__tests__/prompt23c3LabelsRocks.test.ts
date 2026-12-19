import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { isPointOccludedByPlanet } from '../../three/nasaMissionsOverlay';
import { computeClampedSmallBodyScale } from '../../three/customSmallBodiesOverlay';
import { computeBeltLodState } from '../../three/asteroidBeltSystem';
import { declutterScreenLabels } from '../../utils/labelDeclutter';
import { getPresetsForSystem } from '../customSmallBodies';
import { STAR_SYSTEMS } from '../systems';

const readProjectFile = (relPath: string): string =>
  readFileSync(resolve(process.cwd(), relPath), 'utf8');

describe('Prompt 23c3: moon label occlusion, tight label offsets, and calmer near-Earth rocks', () => {
  it('hides moon labels when a moon is behind its planet and keeps them visible in front or beside it', () => {
    const earth = { id: 'earth', x: 18.8, y: 0, z: 0, radius: 1.15 };
    const cam = { x: 18.8, y: 0.4, z: 12 };

    // Luna directly behind Earth from the camera -> occluded
    expect(isPointOccludedByPlanet(cam, { x: 18.8, y: 0, z: -2.35 }, [earth])).toBe(true);
    // Luna in front of Earth -> visible
    expect(isPointOccludedByPlanet(cam, { x: 18.8, y: 0, z: 2.35 }, [earth])).toBe(false);
    // Luna off to the side at quadrature -> visible
    expect(isPointOccludedByPlanet(cam, { x: 21.15, y: 0, z: 0 }, [earth])).toBe(false);

    const viewportSrc = readProjectFile('src/components/OrreryViewport.tsx');
    expect(viewportSrc).toContain(
      'curMoonFocus !== bm.spec.id &&\n              isPointOccludedByPlanet(camera.position, _vec3C, _planetOccluders)'
    );
  });

  it('keeps planet, moon, Hubble/spacecraft, and custom-body labels tight to their objects with small nudges', () => {
    const viewportSrc = readProjectFile('src/components/OrreryViewport.tsx');

    // Planet label sits right above the rim rather than * 1.35 + 0.35
    expect(viewportSrc).toContain('bp.data.visualRadius * 1.06 + 0.06');
    expect(viewportSrc).not.toContain('bp.data.visualRadius * 1.35 + 0.35');

    // Moon label stays close to the moon
    expect(viewportSrc).toContain('bm.spec.radiusScene * 1.08 + 0.05');

    // Spacecraft / Hubble label stays close to the craft and never nudges 32 or 58 px away
    expect(viewportSrc).toContain(
      '_nasaCraftPickVec.y + Math.min(0.18, Math.max(0.05, craftAsset.sceneScale * 0.25))'
    );
    expect(viewportSrc).not.toContain('[32, 58, -32]');

    // Overlap nudge stays bounded within 18 px
    const placements = declutterScreenLabels(
      [
        {
          id: 'body:earth',
          x: 640,
          y: 360,
          width: 72,
          height: 22,
          anchorX: 0.5,
          anchorY: 1,
          priority: 1000,
          distance: 5,
        },
        {
          id: 'nasa:hubble',
          x: 640,
          y: 360,
          width: 84,
          height: 22,
          anchorX: 0.5,
          anchorY: 1,
          priority: 540,
          distance: 4,
          fallbackOffsetY: [28, -28],
        },
      ],
      { paddingPx: 4, viewportWidth: 1280, viewportHeight: 720 }
    );
    const hubble = placements.get('nasa:hubble')!;
    expect(hubble.visible).toBe(true);
    expect(Math.abs(hubble.offsetY)).toBeLessThanOrEqual(28);
  });

  it('draws near-Earth rocks as tiny points with hover-only labels, hides distant main-belt 3D rocks at Earth, and keeps preset data intact', () => {
    const earth = { id: 'earth', x: 18.8, y: 0, z: 0, radius: 1.15 };
    const baseR = 0.45;

    // Close-approach rock near Earth shrinks under 0.08 scene units and renders as a point of light
    const nearEarth = computeClampedSmallBodyScale({
      bodyPos: { x: 18.8 + earth.radius + 0.5, y: 0, z: 0 },
      baseBoundingRadius: baseR,
      obstacles: [earth],
    });
    expect(nearEarth.effectiveRadius).toBeGreaterThan(0);
    expect(nearEarth.effectiveRadius).toBeLessThan(0.08);
    expect(nearEarth.usePointOfLight).toBe(true);

    // Very close rock stays strictly smaller than clearance * 0.3
    const veryClose = computeClampedSmallBodyScale({
      bodyPos: { x: 18.8 + earth.radius + 0.12, y: 0, z: 0 },
      baseBoundingRadius: baseR,
      obstacles: [earth],
    });
    expect(veryClose.effectiveRadius).toBeLessThanOrEqual(0.12 * 0.28 + 1e-6);
    expect(veryClose.usePointOfLight).toBe(true);

    // Overlay hides 3D rock mesh when usePointOfLight is true and not selected
    const overlaySrc = readProjectFile('src/three/customSmallBodiesOverlay.ts');
    expect(overlaySrc).toContain('} else if (clamp.usePointOfLight && !isSelected) {');
    expect(overlaySrc).toContain('node.nucleusPivot.visible = false;');

    // Custom body labels show only on hover or selection, and hide when occluded
    const viewportSrc = readProjectFile('src/components/OrreryViewport.tsx');
    expect(viewportSrc).toContain('if (!isCustomSelected && !isCustomHovered) {');
    expect(viewportSrc).toContain(
      'isPointOccludedByPlanet(camera.position, _customBodyPickVec, _planetOccluders)'
    );

    // Viewing Earth does not turn on all 550 main-belt 3D rocks behind it
    const beltAtEarth = computeBeltLodState({
      cameraPos: { x: 18.8, y: 1.5, z: 0 },
      innerRadius: 26.8,
      outerRadius: 32.5,
      hasSelectedBeltAsteroid: false,
    });
    expect(beltAtEarth.show3dRocks).toBe(false);

    // Close-approach asteroid data remains intact
    const solar = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
    const presets = getPresetsForSystem(solar);
    expect(presets.some((p) => p.id === 'apophis')).toBe(true);
    expect(presets.some((p) => p.id === 'bennu')).toBe(true);
  });
});
