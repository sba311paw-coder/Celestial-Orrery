import { describe, expect, it } from 'vitest';
import {
  buildViewShareUrl,
  describeSharedView,
  parseSharedViewParams,
  ShareableViewSnapshot,
} from '../shareView';
import { parseVoiceCommand, VOICE_COMMAND_EXAMPLES } from '../voiceCommands';

function makeBaseSnapshot(
  overrides: Partial<ShareableViewSnapshot> = {}
): ShareableViewSnapshot {
  return {
    celestialVoyageActive: false,
    voyageStopIndex: 0,
    activeSystemId: 'solar',
    focusedBodyId: null,
    galaxyView: false,
    galaxyScaleMode: 'milky-way',
    selectedGalaxyId: null,
    selectedLandmarkId: null,
    selectedBlackHoleId: null,
    showVoyagerTrajectories: false,
    selectedVoyagerId: 'voyager-1',
    starClusterView: false,
    ...overrides,
  };
}

describe('Universal Share via QR deep links', () => {
  it('encodes and parses Solar System focused planet views', () => {
    const snap = makeBaseSnapshot({ activeSystemId: 'solar', focusedBodyId: 'saturn' });
    const url = buildViewShareUrl('https://orrery.example/', snap);
    expect(url).toBe('https://orrery.example/?system=solar&body=saturn');

    const parsed = parseSharedViewParams(new URL(url).search);
    expect(parsed).toEqual({ kind: 'system', systemId: 'solar', bodyId: 'saturn' });

    const desc = describeSharedView(snap);
    expect(desc.title).toContain('Saturn');
    expect(desc.badge).toBe('Planetary Focus');
  });

  it('encodes and parses extragalactic, Milky Way black hole, Voyager, Cluster, and Voyage views', () => {
    const galSnap = makeBaseSnapshot({
      galaxyView: true,
      galaxyScaleMode: 'local-group',
      selectedGalaxyId: 'gal-andromeda',
    });
    const galUrl = buildViewShareUrl('https://orrery.example/?system=solar', galSnap);
    expect(galUrl).toBe('https://orrery.example/?view=galaxy&scale=local-group&galaxy=gal-andromeda');
    expect(parseSharedViewParams(new URL(galUrl).search)).toEqual({
      kind: 'galaxy',
      scaleMode: 'local-group',
      galaxyId: 'gal-andromeda',
      landmarkId: null,
      blackHoleId: null,
    });

    const bhSnap = makeBaseSnapshot({
      galaxyView: true,
      galaxyScaleMode: 'milky-way',
      selectedBlackHoleId: 'bh-sgr-a',
    });
    const bhUrl = buildViewShareUrl('https://orrery.example/', bhSnap);
    expect(parseSharedViewParams(new URL(bhUrl).search)).toEqual({
      kind: 'galaxy',
      scaleMode: 'milky-way',
      galaxyId: null,
      landmarkId: null,
      blackHoleId: 'bh-sgr-a',
    });

    const voyagerSnap = makeBaseSnapshot({
      showVoyagerTrajectories: true,
      selectedVoyagerId: 'voyager-2',
    });
    const voyagerUrl = buildViewShareUrl('https://orrery.example/', voyagerSnap);
    expect(parseSharedViewParams(new URL(voyagerUrl).search)).toEqual({
      kind: 'voyager',
      voyagerId: 'voyager-2',
    });

    const clusterSnap = makeBaseSnapshot({ starClusterView: true, activeSystemId: 'trappist1' });
    const clusterUrl = buildViewShareUrl('https://orrery.example/', clusterSnap);
    expect(parseSharedViewParams(new URL(clusterUrl).search)).toEqual({
      kind: 'cluster',
      systemId: 'trappist1',
    });

    const voyageSnap = makeBaseSnapshot({ celestialVoyageActive: true, voyageStopIndex: 23 });
    const voyageUrl = buildViewShareUrl('https://orrery.example/', voyageSnap);
    const parsedVoyage = parseSharedViewParams(new URL(voyageUrl).search);
    expect(parsedVoyage.kind).toBe('voyage');
    if (parsedVoyage.kind === 'voyage') {
      expect(parsedVoyage.stopIndex).toBe(23);
      expect(parsedVoyage.stopId).toBe('stop-m87');
    }
  });
});

describe('Voice Command natural-language parser', () => {
  it('parses Sun focus, planets, star systems, galaxies, black holes, and Voyager probes', () => {
    const sun = parseVoiceCommand('Focus on the Sun');
    expect(sun.matched && sun.action).toEqual({ type: 'focus-sun' });

    const saturn = parseVoiceCommand('Go to Saturn');
    expect(saturn.matched && saturn.action).toEqual({
      type: 'focus-body',
      systemId: 'solar',
      bodyId: 'saturn',
      label: 'Saturn',
    });

    const trappist = parseVoiceCommand('Switch to TRAPPIST-1');
    expect(trappist.matched && trappist.action).toEqual({
      type: 'select-system',
      systemId: 'trappist1',
      label: 'TRAPPIST-1',
    });

    const andromeda = parseVoiceCommand('Show Andromeda galaxy');
    expect(andromeda.matched && andromeda.action.type).toBe('focus-galaxy');
    if (andromeda.matched && andromeda.action.type === 'focus-galaxy') {
      expect(andromeda.action.galaxyId).toBe('gal-andromeda');
    }

    const sgrA = parseVoiceCommand('Fly to Sagittarius A');
    expect(sgrA.matched && sgrA.action.type).toBe('focus-black-hole');
    if (sgrA.matched && sgrA.action.type === 'focus-black-hole') {
      expect(sgrA.action.blackHoleId).toBe('bh-sgr-a');
    }

    const v2 = parseVoiceCommand('Track Voyager 2');
    expect(v2.matched && v2.action).toEqual({
      type: 'focus-voyager',
      voyagerId: 'voyager-2',
      label: 'Voyager 2',
    });
  });

  it('parses Celestial Voyage, QR share, galaxy rotation, overlays, and playback commands', () => {
    expect(parseVoiceCommand('Start Celestial Voyage')).toMatchObject({
      matched: true,
      action: { type: 'voyage-start' },
    });
    expect(parseVoiceCommand('Next stop')).toMatchObject({
      matched: true,
      action: { type: 'voyage-next' },
    });
    expect(parseVoiceCommand('Share QR code')).toMatchObject({
      matched: true,
      action: { type: 'open-share-qr' },
    });
    expect(parseVoiceCommand('Stop galaxy rotation')).toMatchObject({
      matched: true,
      action: { type: 'set-galaxy-rotation', rotating: false },
    });
    expect(parseVoiceCommand('Hide orbits')).toMatchObject({
      matched: true,
      action: { type: 'toggle-overlay', key: 'showOrbits', enabled: false },
    });
    expect(parseVoiceCommand('Speed up')).toMatchObject({
      matched: true,
      action: { type: 'playback-speed', direction: 'faster' },
    });
    expect(parseVoiceCommand('Pause')).toMatchObject({
      matched: true,
      action: { type: 'playback-set', playing: false },
    });
  });

  it('matches every documented example command and returns helpful suggestions for unknown input', () => {
    for (const group of VOICE_COMMAND_EXAMPLES) {
      for (const cmd of group.commands) {
        const parsed = parseVoiceCommand(cmd);
        expect(parsed.matched).toBe(true);
      }
    }

    const unknown = parseVoiceCommand('order a pepperoni pizza');
    expect(unknown.matched).toBe(false);
    if (!unknown.matched) {
      expect(unknown.suggestion.length).toBeGreaterThan(10);
    }
  });
});
