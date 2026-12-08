import { describe, expect, it } from 'vitest';
import {
  buildOrbitPathShareJson,
  buildOrbitPathShareUrl,
  decodeSystemOrbitColors,
  encodeOrbitVisualFlags,
  encodeSystemOrbitColors,
  OrbitPathShareState,
  parseOrbitPathParams,
  summarizeOrbitPathShare,
} from '../orbitPathShare';
import {
  buildViewShareUrl,
  clearShareQueryParamsFromUrl,
  parseSharedViewParams,
  ShareableViewSnapshot,
} from '../shareView';
import {
  computeOrbitalHarmonicFrequencies,
  computeStarDroneFundamentalHz,
  countActiveSoundscapeLayers,
  DEFAULT_SOUNDSCAPE_SETTINGS,
  SOUNDSCAPE_LAYERS,
  SpaceSoundscapeEngine,
} from '../soundscapeEngine';
import { STAR_SYSTEMS } from '../systems';
import { parseVoiceCommand } from '../voiceCommands';

const SOLAR = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
const TRAPPIST = STAR_SYSTEMS.find((s) => s.id === 'trappist1')!;

const SAMPLE_ORBIT_STATE: OrbitPathShareState = {
  systemId: 'solar',
  focusedBodyId: 'mars',
  simDays: 10542.75,
  timeScaleDaysPerSec: 30.4375,
  cameraViewMode: 'top-down',
  showOrbits: true,
  showTrails: true,
  fadeOrbit: true,
  depthFadeTrails: false,
  showCircularOrbits: false,
  showHabitableZone: true,
  showDopplerShift: true,
  showGravityAssist: true,
  showSolarEjecta: false,
  orbitColors: {
    earth: '#38bdf8',
    mars: '#fb7185',
  },
};

describe('Space Soundscape Engine', () => {
  it('exposes 4 distinct toggleable cosmic audio layers and counts active layers accurately', () => {
    expect(SOUNDSCAPE_LAYERS).toHaveLength(4);
    expect(countActiveSoundscapeLayers(DEFAULT_SOUNDSCAPE_SETTINGS)).toBe(4);
    expect(
      countActiveSoundscapeLayers({
        ...DEFAULT_SOUNDSCAPE_SETTINGS,
        deepSpaceDrone: false,
        solarWind: false,
      })
    ).toBe(2);
  });

  it('scales star drone fundamental smoothly with star temperature', () => {
    const coolM = computeStarDroneFundamentalHz(TRAPPIST.starTempK);
    const sol = computeStarDroneFundamentalHz(SOLAR.starTempK);
    const hotA = computeStarDroneFundamentalHz(10000);

    expect(coolM).toBeGreaterThanOrEqual(65);
    expect(sol).toBeGreaterThan(coolM);
    expect(hotA).toBeGreaterThan(sol);
    expect(hotA).toBeLessThanOrEqual(98.5);
    expect(Number.isFinite(computeStarDroneFundamentalHz(Number.NaN))).toBe(true);
  });

  it('maps planetary period ratios to pleasant harmonic frequencies within 196–880 Hz', () => {
    for (const system of [SOLAR, TRAPPIST]) {
      const freqs = computeOrbitalHarmonicFrequencies(system);
      expect(freqs.length).toBeGreaterThan(0);
      expect(freqs.length).toBeLessThanOrEqual(4);
      for (const f of freqs) {
        expect(f).toBeGreaterThanOrEqual(196);
        expect(f).toBeLessThanOrEqual(880);
      }
    }
  });

  it('operates safely as a no-op when AudioContext is unavailable in headless environments', () => {
    const engine = new SpaceSoundscapeEngine();
    expect(() => {
      engine.applyState({ ...DEFAULT_SOUNDSCAPE_SETTINGS, enabled: true }, SOLAR, 12);
      engine.playEventChime({ ...DEFAULT_SOUNDSCAPE_SETTINGS, enabled: true }, 528);
      engine.dispose();
    }).not.toThrow();
  });
});

describe('Orbit Path Sharing Codec & Deep-Link Integration', () => {
  it('encodes and decodes custom system orbit colors while filtering invalid entries', () => {
    const encoded = encodeSystemOrbitColors(SOLAR, {
      earth: '#38bdf8',
      mars: '#fb7185',
      nonexistent: '#ffffff',
    });
    expect(encoded).toContain('earth:38bdf8');
    expect(encoded).toContain('mars:fb7185');
    expect(encoded).not.toContain('nonexistent');

    const decoded = decodeSystemOrbitColors(
      `${encoded},bogus:123456,venus:nothex`,
      SOLAR
    );
    expect(decoded).toEqual({
      earth: '#38bdf8',
      mars: '#fb7185',
    });
  });

  it('round-trips a full Orbit Path share URL through parseSharedViewParams', () => {
    const shareUrl = buildOrbitPathShareUrl(
      'https://orrery.example.com/?view=galaxy&scale=local-group',
      SAMPLE_ORBIT_STATE
    );
    const parsedUrl = new URL(shareUrl);
    expect(parsedUrl.searchParams.get('view')).toBeNull();
    expect(parsedUrl.searchParams.get('system')).toBe('solar');
    expect(parsedUrl.searchParams.get('body')).toBe('mars');
    expect(parsedUrl.searchParams.get('cam')).toBe('top');
    expect(parsedUrl.searchParams.get('orbits')).toBe(
      encodeOrbitVisualFlags(SAMPLE_ORBIT_STATE)
    );

    const hydrated = parseSharedViewParams(parsedUrl.search);
    expect(hydrated.kind).toBe('system');
    if (hydrated.kind === 'system') {
      expect(hydrated.systemId).toBe('solar');
      expect(hydrated.bodyId).toBe('mars');
      expect(hydrated.orbitPath?.hasOrbitShareData).toBe(true);
      expect(hydrated.orbitPath?.simDays).toBeCloseTo(10542.75, 2);
      expect(hydrated.orbitPath?.timeScaleDaysPerSec).toBeCloseTo(30.4375, 3);
      expect(hydrated.orbitPath?.cameraViewMode).toBe('top-down');
      expect(hydrated.orbitPath?.displayPatch.showOrbits).toBe(true);
      expect(hydrated.orbitPath?.displayPatch.showDopplerShift).toBe(true);
      expect(hydrated.orbitPath?.displayPatch.showGravityAssist).toBe(true);
      expect(hydrated.orbitPath?.displayPatch.showSolarEjecta).toBe(false);
      expect(hydrated.orbitPath?.orbitColors).toEqual({
        earth: '#38bdf8',
        mars: '#fb7185',
      });
    }

    const cleaned = clearShareQueryParamsFromUrl(shareUrl);
    expect(new URL(cleaned).search).toBe('');
  });

  it('includes or omits orbit path params in buildViewShareUrl based on includeOrbitPath option', () => {
    const snapshot: ShareableViewSnapshot = {
      celestialVoyageActive: false,
      voyageStopIndex: 0,
      activeSystemId: 'solar',
      focusedBodyId: 'mars',
      galaxyView: false,
      galaxyScaleMode: 'milky-way',
      selectedGalaxyId: null,
      selectedLandmarkId: null,
      selectedBlackHoleId: null,
      showVoyagerTrajectories: false,
      selectedVoyagerId: null,
      starClusterView: false,
      orbitPathState: SAMPLE_ORBIT_STATE,
    };

    const withOrbits = new URL(
      buildViewShareUrl('https://orrery.example.com/', snapshot, { includeOrbitPath: true })
    );
    expect(withOrbits.searchParams.get('epoch')).toBe('10542.75');
    expect(withOrbits.searchParams.get('ocolors')).toContain('earth:38bdf8');

    const basicOnly = new URL(
      buildViewShareUrl('https://orrery.example.com/', snapshot, { includeOrbitPath: false })
    );
    expect(basicOnly.searchParams.get('system')).toBe('solar');
    expect(basicOnly.searchParams.get('body')).toBe('mars');
    expect(basicOnly.searchParams.get('epoch')).toBeNull();
    expect(basicOnly.searchParams.get('ocolors')).toBeNull();
  });

  it('summarizes orbit path state and generates valid portable JSON export', () => {
    const summary = summarizeOrbitPathShare(SAMPLE_ORBIT_STATE, '2028-11-12');
    expect(summary.customColorCount).toBe(2);
    expect(summary.epochLabel).toBe('2028-11-12');
    expect(summary.activeLayers).toContain('Orbits');
    expect(summary.activeLayers).toContain('Doppler');
    expect(summary.activeLayers).toContain('Gravity Assist');

    const jsonText = buildOrbitPathShareJson(
      SAMPLE_ORBIT_STATE,
      'https://orrery.example.com/?system=solar',
      '2028-11-12'
    );
    const parsed = JSON.parse(jsonText);
    expect(parsed.schema).toBe('celestial-orrery/orbit-path-share/v1');
    expect(parsed.system.id).toBe('solar');
    expect(parsed.orbits).toHaveLength(SOLAR.planets.length);
    const earthRow = parsed.orbits.find((o: { id: string }) => o.id === 'earth');
    expect(earthRow.orbitColorHex).toBe('#38bdf8');
    expect(earthRow.isCustomColor).toBe(true);
  });

  it('handles explicit none orbit flags gracefully', () => {
    const parsed = parseOrbitPathParams('?orbits=none', 'solar');
    expect(parsed.hasOrbitShareData).toBe(true);
    expect(parsed.displayPatch.showOrbits).toBe(false);
    expect(parsed.displayPatch.showTrails).toBe(false);
  });
});

describe('Voice Commands for Soundscape & Orbit Path Sharing', () => {
  it('parses soundscape master and layer voice commands', () => {
    const onRes = parseVoiceCommand('Soundscape on');
    expect(onRes.matched).toBe(true);
    if (onRes.matched) {
      expect(onRes.action).toEqual({ type: 'soundscape-toggle', enabled: true });
    }

    const muteRes = parseVoiceCommand('Mute soundscape');
    expect(muteRes.matched).toBe(true);
    if (muteRes.matched) {
      expect(muteRes.action).toEqual({ type: 'soundscape-toggle', enabled: false });
    }

    const windOff = parseVoiceCommand('Turn off solar wind');
    expect(windOff.matched).toBe(true);
    if (windOff.matched) {
      expect(windOff.action).toEqual({
        type: 'soundscape-toggle',
        layer: 'solarWind',
        enabled: false,
      });
    }

    const droneToggle = parseVoiceCommand('Toggle space drone');
    expect(droneToggle.matched).toBe(true);
    if (droneToggle.matched) {
      expect(droneToggle.action).toEqual({
        type: 'soundscape-toggle',
        layer: 'deepSpaceDrone',
        enabled: undefined,
      });
    }
  });

  it('parses share orbit path voice command', () => {
    const shareRes = parseVoiceCommand('Share orbit path');
    expect(shareRes.matched).toBe(true);
    if (shareRes.matched) {
      expect(shareRes.action).toEqual({ type: 'share-orbit-path' });
    }
  });
});
