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
import { REAL_SPACECRAFT_RECORDINGS } from '../realSpaceAudio';
import {
  countActiveSoundscapeLayers,
  DEFAULT_SOUNDSCAPE_SETTINGS,
  resolveRecordingForSoundscapeLayer,
  SOUNDSCAPE_LAYERS,
  SpaceSoundscapeEngine,
} from '../soundscapeEngine';
import { STAR_SYSTEMS } from '../systems';
import { parseVoiceCommand } from '../voiceCommands';

const SOLAR = STAR_SYSTEMS.find((s) => s.id === 'solar')!;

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

describe('Natural Space Soundscape Engine', () => {
  it('exposes 4 distinct authentic spacecraft audio layers and counts active layers accurately', () => {
    expect(SOUNDSCAPE_LAYERS).toHaveLength(4);
    expect(countActiveSoundscapeLayers(DEFAULT_SOUNDSCAPE_SETTINGS)).toBe(2);
    expect(
      countActiveSoundscapeLayers({
        ...DEFAULT_SOUNDSCAPE_SETTINGS,
        martianWind: true,
        planetaryChorus: true,
        solarRadio: true,
        saturnAuroras: true,
      })
    ).toBe(4);
    expect(
      countActiveSoundscapeLayers({
        ...DEFAULT_SOUNDSCAPE_SETTINGS,
        martianWind: false,
        planetaryChorus: false,
      })
    ).toBe(0);
  });

  it('maps every soundscape layer strictly to verified natural spacecraft archive recordings', () => {
    const validIds = new Set(REAL_SPACECRAFT_RECORDINGS.map((r) => r.id));
    for (const layer of SOUNDSCAPE_LAYERS) {
      const rec = resolveRecordingForSoundscapeLayer(layer.key);
      expect(validIds.has(rec.id)).toBe(true);
      expect(rec.audioUrl.startsWith('https://')).toBe(true);
    }

    expect(resolveRecordingForSoundscapeLayer('planetaryChorus', 'jupiter').id).toBe(
      'jupiter-magnetospheric-chorus'
    );
    expect(resolveRecordingForSoundscapeLayer('saturnAuroras', 'jupiter', 'europa').id).toBe(
      'jupiter-europa-juno-waves'
    );
  });

  it('operates safely as a no-op when Audio is unavailable in headless environments', () => {
    const engine = new SpaceSoundscapeEngine();
    expect(() => {
      engine.applyState({ ...DEFAULT_SOUNDSCAPE_SETTINGS, enabled: true }, 'mars', null);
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

    const solarRadioOff = parseVoiceCommand('Turn off solar radio');
    expect(solarRadioOff.matched).toBe(true);
    if (solarRadioOff.matched) {
      expect(solarRadioOff.action).toEqual({
        type: 'soundscape-toggle',
        layer: 'solarRadio',
        enabled: false,
      });
    }

    const marsWindToggle = parseVoiceCommand('Toggle martian wind');
    expect(marsWindToggle.matched).toBe(true);
    if (marsWindToggle.matched) {
      expect(marsWindToggle.action).toEqual({
        type: 'soundscape-toggle',
        layer: 'martianWind',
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
