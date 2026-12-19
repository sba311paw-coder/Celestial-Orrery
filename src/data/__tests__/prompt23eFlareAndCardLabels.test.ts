import { describe, expect, it } from 'vitest';
import { StellarLensFlareShader } from '../../three/stellarLensFlarePass';
import { declutterScreenLabels } from '../../utils/labelDeclutter';

describe('Prompt 23e: smooth star-only flare streak and hide labels behind open cards', () => {
  it('uses a tight, smooth multi-tap HDR streak gated to the primary star while preserving glow and ghosts', () => {
    const frag = StellarLensFlareShader.fragmentShader;

    // Must NOT use the old 13-tap large-step (0.011..0.027) kernel
    expect(frag).not.toContain('for (int i = -6; i <= 6; i++)');
    expect(frag).not.toContain('mix(0.011, 0.027');

    // Uses 25 taps (i = -12..12) with a small smooth UV step (<= 0.005)
    expect(frag).toContain('for (int i = -12; i <= 12; i++)');
    const stepMatch = frag.match(/float stretchStep = mix\(([\d.]+),\s*([\d.]+),/);
    expect(stepMatch).not.toBeNull();
    const minStep = Number(stepMatch![1]);
    const maxStep = Number(stepMatch![2]);
    expect(minStep).toBeLessThanOrEqual(0.003);
    expect(maxStep).toBeLessThanOrEqual(0.005);

    // Gated strictly to the primary star so sunlit planet limbs / ocean glints are ignored
    expect(frag).toContain('uStarAngleData[0].w > 0.5');
    expect(frag).toContain('vec2 primaryUv = uStarPosData[0].xy;');
    expect(frag).toContain('float starMask = 1.0 - smoothstep(');
    expect(frag).toContain('w * starMask');

    // Lower HDR streak gain (<= 0.12)
    const gainMatch = frag.match(/hdrStreak \* opticalTint \* uHdrConvGain \* ([\d.]+)/);
    expect(gainMatch).not.toBeNull();
    expect(Number(gainMatch![1])).toBeLessThanOrEqual(0.12);

    // Normal Sun glow and subtle lens ghosts remain intact
    expect(frag).toContain('wideGlow');
    expect(frag).toContain('tightHalo');
    expect(frag).toContain('softHexGhost');
    expect(frag).toContain('softCircleGhost');
  });

  it('hides labels whose box overlaps an open UI card rectangle and keeps outside labels visible', () => {
    const earthCardRect = { left: 24, top: 128, right: 364, bottom: 540 };
    const breadcrumbRect = { left: 24, top: 82, right: 420, bottom: 118 };

    const placements = declutterScreenLabels(
      [
        {
          id: 'body:mars',
          x: 180,
          y: 260,
          width: 80,
          height: 24,
          priority: 750,
          distance: 40,
        },
        {
          id: 'nasa:parker-solar-probe',
          x: 210,
          y: 340,
          width: 104,
          height: 34,
          priority: 960,
          distance: 15,
          pinned: true,
          fallbackOffsetY: [28, -28],
        },
        {
          id: 'body:jupiter',
          x: 680,
          y: 300,
          width: 80,
          height: 24,
          priority: 750,
          distance: 60,
        },
      ],
      {
        paddingPx: 4,
        viewportWidth: 1280,
        viewportHeight: 720,
        hudTopPx: 80,
        hudBottomPx: 68,
        hideInBarZone: true,
        keepOutRects: [earthCardRect, breadcrumbRect],
      }
    );

    expect(placements.get('body:mars')?.visible).toBe(false);
    expect(placements.get('nasa:parker-solar-probe')?.visible).toBe(false);
    expect(placements.get('body:jupiter')?.visible).toBe(true);
  });
});
