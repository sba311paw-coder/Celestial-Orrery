import { describe, expect, it } from 'vitest';
import {
  buildActivePlanetOrbitColorTooltipSpec,
  buildBodyColorTooltipSpec,
  buildLightingPresetTooltipSpec,
  buildOrbitSwatchTooltipSpec,
  buildStarGlowTooltipSpec,
  classifySpaceContrast,
  computeRelativeLuminance,
  computeSpaceContrastRatio,
  formatRgbString,
  hexToRgb,
  OVERLAY_COLOR_TOOLTIPS,
} from '../colorTooltips';
import { LIGHTING_ENVIRONMENT_PRESETS } from '../lightingEnvironment';
import { ORBIT_COLOR_SWATCHES } from '../orbitAppearance';
import {
  buildSystemOrbitSpeedPresets,
  findMatchingOrbitSpeedPreset,
  INLINE_ORBIT_SPEED_PRESETS,
  ORBIT_SPEED_PRESETS,
  REAL_TIME_DAYS_PER_SEC,
} from '../orbitSpeedPresets';
import { computeSpectralStarGlowPalette } from '../starGlow';
import { STAR_SYSTEMS } from '../systems';
import { formatTimeScale } from '../timeScaleEasing';
import { parseVoiceCommand } from '../voiceCommands';

describe('Orbit Speed Presets', () => {
  const solar = STAR_SYSTEMS[0];
  const trappist = STAR_SYSTEMS.find((s) => s.id === 'trappist1')!;

  it('defines strictly ascending positive speed presets from real-time to 2 yr/s', () => {
    expect(ORBIT_SPEED_PRESETS.length).toBeGreaterThanOrEqual(8);
    expect(INLINE_ORBIT_SPEED_PRESETS.length).toBeGreaterThanOrEqual(5);
    for (let i = 1; i < ORBIT_SPEED_PRESETS.length; i++) {
      expect(ORBIT_SPEED_PRESETS[i].daysPerSec).toBeGreaterThan(
        ORBIT_SPEED_PRESETS[i - 1].daysPerSec
      );
    }
    expect(ORBIT_SPEED_PRESETS[0].daysPerSec).toBeCloseTo(REAL_TIME_DAYS_PER_SEC, 10);
  });

  it('formats real-time 1x speed cleanly without collapsing to 0.00 d/s', () => {
    expect(formatTimeScale(REAL_TIME_DAYS_PER_SEC)).toBe('Real 1×');
    expect(formatTimeScale(-REAL_TIME_DAYS_PER_SEC)).toBe('-Real 1×');
    expect(formatTimeScale(365.25)).toBe('1.0 yr/s');
  });

  it('matches active speed presets within tolerance and returns null for custom slider values', () => {
    expect(findMatchingOrbitSpeedPreset(REAL_TIME_DAYS_PER_SEC)?.id).toBe('realtime');
    expect(findMatchingOrbitSpeedPreset(7)?.id).toBe('weekly');
    expect(findMatchingOrbitSpeedPreset(30.5)?.id).toBe('monthly');
    expect(findMatchingOrbitSpeedPreset(365.25)?.id).toBe('yearly');
    expect(findMatchingOrbitSpeedPreset(15.2)).toBeNull();
  });

  it('builds system-synchronized orbital speed presets tuned to focused and outer planets', () => {
    const solarSynced = buildSystemOrbitSpeedPresets(solar, 'mars');
    expect(solarSynced).toHaveLength(2);
    expect(solarSynced[0].label).toContain('Mars');
    expect(solarSynced[0].daysPerSec).toBeCloseTo(686.98 / 12, 1);

    const trappistSynced = buildSystemOrbitSpeedPresets(trappist, null);
    expect(trappistSynced.length).toBeGreaterThanOrEqual(1);
    expect(trappistSynced[0].daysPerSec).toBeGreaterThan(0);
    expect(trappistSynced[0].daysPerSec).toBeLessThan(2);
  });

  it('parses orbit speed preset voice commands accurately', () => {
    const rt = parseVoiceCommand('real time');
    expect(rt.matched).toBe(true);
    if (rt.matched) {
      expect(rt.action.type).toBe('set-orbit-speed');
      if (rt.action.type === 'set-orbit-speed') {
        expect(rt.action.daysPerSec).toBeCloseTo(REAL_TIME_DAYS_PER_SEC, 10);
      }
    }

    const monthly = parseVoiceCommand('1 month per second');
    expect(monthly.matched).toBe(true);
    if (monthly.matched && monthly.action.type === 'set-orbit-speed') {
      expect(monthly.action.daysPerSec).toBeCloseTo(30.4375, 4);
    }

    const slowMo = parseVoiceCommand('slow motion');
    expect(slowMo.matched).toBe(true);
    if (slowMo.matched && slowMo.action.type === 'set-orbit-speed') {
      expect(slowMo.action.daysPerSec).toBe(0.05);
    }
  });
});

describe('Color Tooltips & Contrast Utilities', () => {
  const solar = STAR_SYSTEMS[0];
  const earth = solar.planets.find((p) => p.id === 'earth')!;

  it('parses hex colors to RGB and evaluates deep-space WCAG luminance and contrast', () => {
    expect(hexToRgb('#38bdf8')).toEqual({ r: 56, g: 189, b: 248 });
    expect(formatRgbString('#34d399')).toBe('rgb(52, 211, 153)');
    expect(hexToRgb('invalid')).toBeNull();

    const lumWhite = computeRelativeLuminance('#ffffff');
    const lumDark = computeRelativeLuminance('#05070d');
    expect(lumWhite).toBeCloseTo(1, 3);
    expect(lumDark).toBeLessThan(0.01);

    const ratio = computeSpaceContrastRatio('#38bdf8');
    expect(ratio).toBeGreaterThan(8);
    expect(classifySpaceContrast('#38bdf8')).toContain('High contrast');
  });

  it('builds complete color tooltip specs for orbit swatches, bodies, star glow, and lighting presets', () => {
    const swatchSpec = buildOrbitSwatchTooltipSpec(ORBIT_COLOR_SWATCHES[0], 'Earth', true);
    expect(swatchSpec.title).toBe('Cyan');
    expect(swatchSpec.hex).toBe('#38BDF8');
    expect(swatchSpec.subtitle).toContain('Active orbit color');
    expect(swatchSpec.contrastLabel).toContain('contrast');

    const activeOrbitSpec = buildActivePlanetOrbitColorTooltipSpec(earth, '#34d399', false);
    expect(activeOrbitSpec.subtitle).toBe('Habitable Zone default');
    expect(activeOrbitSpec.secondaryHex).toBe(earth.swatchColor.toUpperCase());

    const bodySpec = buildBodyColorTooltipSpec(earth, '#34d399');
    expect(bodySpec.title).toBe('Earth');
    expect(bodySpec.secondaryLabel).toBe('Orbit Path');

    const starPalette = computeSpectralStarGlowPalette(
      solar.star.spectralOrClass,
      solar.starTempK
    );
    const glowSpec = buildStarGlowTooltipSpec(solar.star.name, solar.starTempK, starPalette);
    expect(glowSpec.gradientCss).toContain('linear-gradient');
    expect(glowSpec.legendStops).toHaveLength(3);

    const lightingSpec = buildLightingPresetTooltipSpec(LIGHTING_ENVIRONMENT_PRESETS[0]);
    expect(lightingSpec.hex).toBe(LIGHTING_ENVIRONMENT_PRESETS[0].swatchColors[0].toUpperCase());
    expect(lightingSpec.secondaryHex).toBe(
      LIGHTING_ENVIRONMENT_PRESETS[0].swatchColors[1].toUpperCase()
    );
  });

  it('provides rich color-encoding tooltip legends for visual overlays', () => {
    expect(OVERLAY_COLOR_TOOLTIPS['doppler-shift'].gradientCss).toContain('#38bdf8');
    expect(OVERLAY_COLOR_TOOLTIPS['doppler-shift'].legendStops?.length).toBe(3);
    expect(OVERLAY_COLOR_TOOLTIPS['surface-false-albedo'].legendStops?.length).toBe(4);
    expect(OVERLAY_COLOR_TOOLTIPS['habitable-zone'].legendStops?.length).toBe(3);
    expect(OVERLAY_COLOR_TOOLTIPS['gravity-assist'].legendStops?.length).toBe(3);
  });
});
