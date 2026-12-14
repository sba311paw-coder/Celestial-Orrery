/**
 * Natural-language voice command parser for Celestial-Orrery.
 * Converts Web Speech API transcripts (or typed fallback commands) into typed
 * observatory actions covering Solar/Exoplanet systems, 24 galaxies, black holes,
 * Voyager probes, Celestial Voyage playback, overlays, QR sharing, and VR/AR tools.
 */

import { BLACK_HOLES_CATALOG } from './blackHoles';
import {
  CosmicScaleMode,
  MILKY_WAY_LANDMARKS,
  NEIGHBOR_GALAXIES_CATALOG,
} from './galacticCatalog';
import { SoundscapeLayerKey } from './soundscapeEngine';
import { NASA_SPACECRAFT_ASSETS, type NasaSpacecraftId } from './nasa3dResources';
import { STAR_SYSTEMS } from './systems';
import { VoyagerId } from './voyagerMissions';

export type VoiceCommandAction =
  | { type: 'focus-sun' }
  | { type: 'reset-overview' }
  | { type: 'select-system'; systemId: string; label: string }
  | { type: 'focus-body'; systemId: string; bodyId: string; label: string }
  | { type: 'focus-moon'; systemId: string; bodyId: string; moonId: string; label: string }
  | { type: 'focus-spacecraft'; spacecraftId: NasaSpacecraftId; label: string }
  | { type: 'open-galaxy-view'; scaleMode: CosmicScaleMode; zoomOutAll?: boolean }
  | { type: 'focus-galaxy'; galaxyId: string; label: string }
  | { type: 'focus-landmark'; landmarkId: string; label: string }
  | { type: 'focus-black-hole'; blackHoleId: string; label: string }
  | { type: 'set-galaxy-rotation'; rotating: boolean }
  | { type: 'galaxy-zoom'; direction: 'in' | 'out' }
  | { type: 'focus-voyager'; voyagerId: VoyagerId; label: string }
  | { type: 'toggle-star-cluster'; enabled?: boolean }
  | { type: 'voyage-start' }
  | { type: 'voyage-stop' }
  | { type: 'voyage-next' }
  | { type: 'voyage-prev' }
  | { type: 'voyage-restart' }
  | { type: 'voyage-pause' }
  | { type: 'voyage-resume' }
  | { type: 'playback-set'; playing: boolean }
  | { type: 'playback-speed'; direction: 'faster' | 'slower' | 'reverse' | 'forward' }
  | { type: 'set-orbit-speed'; daysPerSec: number; label: string }
  | { type: 'reset-epoch' }
  | {
      type: 'toggle-overlay';
      key:
        | 'showOrbits'
        | 'showLabels'
        | 'showHabitableZone'
        | 'showGravityWell'
        | 'showConstellations'
        | 'showSolarEjecta'
        | 'showGravityAssist'
        | 'showDopplerShift';
      enabled?: boolean;
      label: string;
    }
  | { type: 'open-share-qr' }
  | { type: 'share-orbit-path' }
  | { type: 'soundscape-toggle'; enabled?: boolean; layer?: SoundscapeLayerKey }
  | { type: 'transit-alerts-toggle'; enabled?: boolean }
  | { type: 'trail-fade-preset'; preset: 'uniform' | 'subtle' | 'balanced' | 'comet' }
  | { type: 'open-custom-orbits'; bodyType?: 'asteroid' | 'comet'; presetId?: string }
  | { type: 'open-transit-log' }
  | {
      type: 'fast-forward-event';
      category: 'any' | 'transit-eclipse' | 'conjunction' | 'opposition' | 'periapsis';
    }
  | { type: 'cancel-fast-forward' }
  | { type: 'toggle-galaxy-position-mode'; enabled?: boolean }
  | { type: 'center-galaxy-position' }
  | { type: 'open-glossary' }
  | { type: 'open-xr-guide' }
  | { type: 'export-screenshot' }
  | { type: 'export-pdf' }
  | { type: 'toggle-auto-transitions'; enabled?: boolean }
  | { type: 'set-zen-mode'; enabled: boolean };

export type VoiceCommandResult =
  | {
      matched: true;
      transcript: string;
      summary: string;
      action: VoiceCommandAction;
    }
  | {
      matched: false;
      transcript: string;
      suggestion: string;
    };

export interface VoiceCommandExampleGroup {
  category: string;
  commands: string[];
}

export const VOICE_COMMAND_EXAMPLES: VoiceCommandExampleGroup[] = [
  {
    category: 'Navigation & Bodies',
    commands: ['Focus Sun', 'Go to Saturn', 'Go to Earth', 'Overview'],
  },
  {
    category: 'Systems & Probes',
    commands: ['TRAPPIST-1', 'Kepler-186', 'Voyager 1', 'Star Cluster'],
  },
  {
    category: 'Galaxies & Black Holes',
    commands: ['All Galaxies', 'Focus Andromeda', 'Sagittarius A', 'Stop Galaxy Rotation'],
  },
  {
    category: 'Voyage, Audio & Tools',
    commands: ['Soundscape On', 'Share Orbit Path', 'Transit Event Log', 'Share QR Code'],
  },
];

function normalizeTranscript(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[-–—_*/.,!?]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsPhrase(haystack: string, phrase: string): boolean {
  if (!phrase) return false;
  const regex = new RegExp(`(^|\\s)${escapeRegExp(phrase)}($|\\s)`);
  return regex.test(haystack);
}

interface AliasTarget<T> {
  alias: string;
  payload: T;
}

// Build normalized lookup tables once from the real scientific catalogs
const BODY_ALIASES: Array<AliasTarget<{ systemId: string; bodyId: string; label: string }>> = [];
const MOON_ALIASES: Array<
  AliasTarget<{ systemId: string; bodyId: string; moonId: string; label: string }>
> = [];
const SYSTEM_ALIASES: Array<AliasTarget<{ systemId: string; label: string }>> = [];
const SPACECRAFT_ALIASES: Array<AliasTarget<{ spacecraftId: NasaSpacecraftId; label: string }>> = [
  { alias: 'hubble space telescope', payload: { spacecraftId: 'hubble', label: NASA_SPACECRAFT_ASSETS.hubble.name } },
  { alias: 'hubble telescope', payload: { spacecraftId: 'hubble', label: NASA_SPACECRAFT_ASSETS.hubble.name } },
  { alias: 'hubble', payload: { spacecraftId: 'hubble', label: NASA_SPACECRAFT_ASSETS.hubble.name } },
  { alias: 'james webb space telescope', payload: { spacecraftId: 'jwst', label: NASA_SPACECRAFT_ASSETS.jwst.name } },
  { alias: 'james webb telescope', payload: { spacecraftId: 'jwst', label: NASA_SPACECRAFT_ASSETS.jwst.name } },
  { alias: 'james webb', payload: { spacecraftId: 'jwst', label: NASA_SPACECRAFT_ASSETS.jwst.name } },
  { alias: 'jwst', payload: { spacecraftId: 'jwst', label: NASA_SPACECRAFT_ASSETS.jwst.name } },
  { alias: 'webb telescope', payload: { spacecraftId: 'jwst', label: NASA_SPACECRAFT_ASSETS.jwst.name } },
  { alias: 'nancy grace roman space telescope', payload: { spacecraftId: 'roman', label: NASA_SPACECRAFT_ASSETS.roman.name } },
  { alias: 'nancy grace roman', payload: { spacecraftId: 'roman', label: NASA_SPACECRAFT_ASSETS.roman.name } },
  { alias: 'roman space telescope', payload: { spacecraftId: 'roman', label: NASA_SPACECRAFT_ASSETS.roman.name } },
  { alias: 'roman telescope', payload: { spacecraftId: 'roman', label: NASA_SPACECRAFT_ASSETS.roman.name } },
  { alias: 'roman', payload: { spacecraftId: 'roman', label: NASA_SPACECRAFT_ASSETS.roman.name } },
  { alias: 'deep space climate observatory', payload: { spacecraftId: 'dscovr', label: NASA_SPACECRAFT_ASSETS.dscovr.name } },
  { alias: 'dscovr', payload: { spacecraftId: 'dscovr', label: NASA_SPACECRAFT_ASSETS.dscovr.name } },
  { alias: 'discover spacecraft', payload: { spacecraftId: 'dscovr', label: NASA_SPACECRAFT_ASSETS.dscovr.name } },
  { alias: 'transiting exoplanet survey satellite', payload: { spacecraftId: 'tess', label: NASA_SPACECRAFT_ASSETS.tess.name } },
  { alias: 'tess telescope', payload: { spacecraftId: 'tess', label: NASA_SPACECRAFT_ASSETS.tess.name } },
  { alias: 'tess', payload: { spacecraftId: 'tess', label: NASA_SPACECRAFT_ASSETS.tess.name } },
  { alias: 'cassini huygens', payload: { spacecraftId: 'cassini-huygens', label: NASA_SPACECRAFT_ASSETS['cassini-huygens'].name } },
  { alias: 'cassini', payload: { spacecraftId: 'cassini-huygens', label: NASA_SPACECRAFT_ASSETS['cassini-huygens'].name } },
  { alias: 'juno spacecraft', payload: { spacecraftId: 'juno', label: NASA_SPACECRAFT_ASSETS.juno.name } },
  { alias: 'juno probe', payload: { spacecraftId: 'juno', label: NASA_SPACECRAFT_ASSETS.juno.name } },
  { alias: 'juno', payload: { spacecraftId: 'juno', label: NASA_SPACECRAFT_ASSETS.juno.name } },
  { alias: 'parker solar probe', payload: { spacecraftId: 'parker-solar-probe', label: NASA_SPACECRAFT_ASSETS['parker-solar-probe'].name } },
  { alias: 'parker probe', payload: { spacecraftId: 'parker-solar-probe', label: NASA_SPACECRAFT_ASSETS['parker-solar-probe'].name } },
  { alias: 'parker', payload: { spacecraftId: 'parker-solar-probe', label: NASA_SPACECRAFT_ASSETS['parker-solar-probe'].name } },
  { alias: 'kepler space telescope', payload: { spacecraftId: 'kepler', label: NASA_SPACECRAFT_ASSETS.kepler.name } },
  { alias: 'kepler telescope', payload: { spacecraftId: 'kepler', label: NASA_SPACECRAFT_ASSETS.kepler.name } },
  { alias: 'kepler spacecraft', payload: { spacecraftId: 'kepler', label: NASA_SPACECRAFT_ASSETS.kepler.name } },
];
SPACECRAFT_ALIASES.sort((a, b) => b.alias.length - a.alias.length);

for (const sys of STAR_SYSTEMS) {
  const sysAliases = new Set<string>([
    normalizeTranscript(sys.name),
    normalizeTranscript(sys.shortLabel),
    normalizeTranscript(sys.id),
  ]);
  if (sys.id === 'solar') {
    sysAliases.add('solar system');
    sysAliases.add('sol system');
  } else if (sys.id === 'trappist1') {
    sysAliases.add('trappist 1');
    sysAliases.add('trappist one');
    sysAliases.add('trappist');
  } else if (sys.id === 'kepler186') {
    sysAliases.add('kepler 186');
    sysAliases.add('kepler');
  } else if (sys.id === 'cancri55') {
    sysAliases.add('55 cancri');
    sysAliases.add('fifty five cancri');
    sysAliases.add('cancri');
  } else if (sys.id === 'hd189733') {
    sysAliases.add('hd 189733');
    sysAliases.add('189733');
  }

  for (const alias of sysAliases) {
    if (alias.length >= 3) {
      SYSTEM_ALIASES.push({ alias, payload: { systemId: sys.id, label: sys.name } });
    }
  }

  for (const planet of sys.planets) {
    const pAliases = new Set<string>([
      normalizeTranscript(planet.name),
      normalizeTranscript(planet.id),
    ]);
    if (planet.name.includes('(')) {
      pAliases.add(normalizeTranscript(planet.name.split('(')[0]));
    }
    for (const alias of pAliases) {
      if (alias.length >= 3) {
        BODY_ALIASES.push({
          alias,
          payload: { systemId: sys.id, bodyId: planet.id, label: planet.name },
        });
      }
    }

    if (planet.moons && planet.moons.length > 0) {
      for (const moon of planet.moons) {
        const mAliases = new Set<string>([
          normalizeTranscript(moon.name),
          normalizeTranscript(moon.id),
        ]);
        const displayLabel = moon.id === 'moon' ? 'Luna (the Moon)' : moon.name;
        if (moon.id === 'moon') {
          mAliases.add('earths moon');
          mAliases.add('the moon');
          mAliases.add('moon');
          mAliases.add('luna');
          mAliases.add('luna the moon');
        }
        for (const alias of mAliases) {
          if (alias.length >= 2) {
            MOON_ALIASES.push({
              alias,
              payload: {
                systemId: sys.id,
                bodyId: planet.id,
                moonId: moon.id,
                label: displayLabel,
              },
            });
          }
        }
      }
    }
  }
}
MOON_ALIASES.sort((a, b) => b.alias.length - a.alias.length);

const GALAXY_ALIASES: Array<AliasTarget<{ galaxyId: string; label: string }>> = [];
for (const gal of NEIGHBOR_GALAXIES_CATALOG) {
  const aliases = new Set<string>([
    normalizeTranscript(gal.name),
    normalizeTranscript(gal.catalogId),
    normalizeTranscript(gal.name.replace(/\([^)]*\)/g, '')),
  ]);
  // Add common spoken shorthand aliases
  if (gal.id === 'gal-andromeda') {
    aliases.add('andromeda');
    aliases.add('m31');
    aliases.add('messier 31');
  } else if (gal.id === 'gal-triangulum') {
    aliases.add('triangulum');
    aliases.add('m33');
  } else if (gal.id === 'gal-lmc') {
    aliases.add('large magellanic cloud');
    aliases.add('lmc');
  } else if (gal.id === 'gal-smc') {
    aliases.add('small magellanic cloud');
    aliases.add('smc');
  } else if (gal.id === 'gal-m87') {
    aliases.add('m87');
    aliases.add('messier 87');
    aliases.add('virgo a');
    aliases.add('virgo cluster');
  } else if (gal.id === 'gal-m51') {
    aliases.add('whirlpool');
    aliases.add('whirlpool galaxy');
    aliases.add('m51');
  } else if (gal.id === 'gal-m104') {
    aliases.add('sombrero');
    aliases.add('sombrero galaxy');
    aliases.add('m104');
  } else if (gal.id === 'gal-m101') {
    aliases.add('pinwheel');
    aliases.add('pinwheel galaxy');
    aliases.add('m101');
  } else if (gal.id === 'gal-centaurus-a') {
    aliases.add('centaurus a');
    aliases.add('centaurus');
  } else if (gal.id === 'gal-m81') {
    aliases.add('bodes galaxy');
    aliases.add('m81');
  } else if (gal.id === 'gal-m82') {
    aliases.add('cigar galaxy');
    aliases.add('m82');
  }

  for (const alias of aliases) {
    if (alias.length >= 3) {
      GALAXY_ALIASES.push({ alias, payload: { galaxyId: gal.id, label: gal.name } });
    }
  }
}

const BLACK_HOLE_ALIASES: Array<AliasTarget<{ blackHoleId: string; label: string }>> = [];
for (const bh of BLACK_HOLES_CATALOG) {
  const aliases = new Set<string>([
    normalizeTranscript(bh.name),
    normalizeTranscript(bh.name.replace(/\*/g, '')),
    normalizeTranscript(bh.designation),
  ]);
  if (bh.id === 'bh-sgr-a') {
    aliases.add('sagittarius a');
    aliases.add('sagittarius a star');
    aliases.add('sgr a');
    aliases.add('galactic center');
  } else if (bh.id === 'bh-cygnus-x1') {
    aliases.add('cygnus x1');
    aliases.add('cygnus x 1');
  } else if (bh.id === 'bh-gaia-bh21') {
    aliases.add('gaia bh21');
    aliases.add('gaia bh 21');
  } else if (bh.id === 'bh-gaia-bh3') {
    aliases.add('gaia bh3');
    aliases.add('gaia bh 3');
  }
  for (const alias of aliases) {
    if (alias.length >= 4) {
      BLACK_HOLE_ALIASES.push({ alias, payload: { blackHoleId: bh.id, label: bh.name } });
    }
  }
}

const LANDMARK_ALIASES: Array<AliasTarget<{ landmarkId: string; label: string }>> = [];
for (const lm of MILKY_WAY_LANDMARKS) {
  const aliases = new Set<string>([normalizeTranscript(lm.name)]);
  if (lm.id === 'lm-carina') aliases.add('carina nebula');
  if (lm.id === 'lm-omega-cen') aliases.add('omega centauri');
  if (lm.id === 'lm-orion-spur') aliases.add('orion spur');
  for (const alias of aliases) {
    if (alias.length >= 4) {
      LANDMARK_ALIASES.push({ alias, payload: { landmarkId: lm.id, label: lm.name } });
    }
  }
}

// Sort descending by alias length so longer, more specific phrases match first
BODY_ALIASES.sort((a, b) => b.alias.length - a.alias.length);
SYSTEM_ALIASES.sort((a, b) => b.alias.length - a.alias.length);
GALAXY_ALIASES.sort((a, b) => b.alias.length - a.alias.length);
BLACK_HOLE_ALIASES.sort((a, b) => b.alias.length - a.alias.length);
LANDMARK_ALIASES.sort((a, b) => b.alias.length - a.alias.length);

export function parseVoiceCommand(rawTranscript: string): VoiceCommandResult {
  const trimmed = rawTranscript.trim();
  const text = normalizeTranscript(trimmed);

  if (!text) {
    return {
      matched: false,
      transcript: trimmed,
      suggestion: 'Try saying "Focus Sun", "Go to Saturn", or "Start Celestial Voyage".',
    };
  }

  // 1. Share Orbit Path / Transit Alerts / Trail Fading / Share QR / Soundscape / Screenshot / Modals / Zen Mode
  if (
    containsPhrase(text, 'transit alert') ||
    containsPhrase(text, 'transit alerts') ||
    containsPhrase(text, 'transit orbit alert') ||
    containsPhrase(text, 'transit orbit alerts')
  ) {
    const disable =
      containsPhrase(text, 'mute') ||
      containsPhrase(text, 'off') ||
      containsPhrase(text, 'disable') ||
      containsPhrase(text, 'stop');
    const enable =
      containsPhrase(text, 'on') ||
      containsPhrase(text, 'enable') ||
      containsPhrase(text, 'unmute');
    const explicit = disable ? false : enable ? true : undefined;
    return {
      matched: true,
      transcript: trimmed,
      summary:
        explicit === false
          ? 'Muted Transit Orbit Alerts'
          : explicit === true
            ? 'Enabled Transit Orbit Alerts'
            : 'Toggled Transit Orbit Alerts',
      action: { type: 'transit-alerts-toggle', enabled: explicit },
    };
  }

  if (
    containsPhrase(text, 'comet trails') ||
    containsPhrase(text, 'comet trail') ||
    containsPhrase(text, 'comet fade')
  ) {
    return {
      matched: true,
      transcript: trimmed,
      summary: 'Set orbit trail fading to Comet preset',
      action: { type: 'trail-fade-preset', preset: 'comet' },
    };
  }

  if (
    containsPhrase(text, 'subtle trails') ||
    containsPhrase(text, 'subtle trail fade')
  ) {
    return {
      matched: true,
      transcript: trimmed,
      summary: 'Set orbit trail fading to Subtle preset',
      action: { type: 'trail-fade-preset', preset: 'subtle' },
    };
  }

  if (
    containsPhrase(text, 'trail fading') ||
    containsPhrase(text, 'orbit trail fading') ||
    containsPhrase(text, 'fade trails')
  ) {
    const disable =
      containsPhrase(text, 'off') ||
      containsPhrase(text, 'disable') ||
      containsPhrase(text, 'uniform');
    return {
      matched: true,
      transcript: trimmed,
      summary: disable
        ? 'Set orbit trails to Uniform (no fade)'
        : 'Enabled Balanced Orbit Trail Fading',
      action: { type: 'trail-fade-preset', preset: disable ? 'uniform' : 'balanced' },
    };
  }

  if (
    containsPhrase(text, 'share orbit path') ||
    containsPhrase(text, 'share orbits') ||
    containsPhrase(text, 'share orbit') ||
    containsPhrase(text, 'orbit share')
  ) {
    return {
      matched: true,
      transcript: trimmed,
      summary: 'Opened Share Orbit Path & QR Code',
      action: { type: 'share-orbit-path' },
    };
  }

  if (
    containsPhrase(text, 'soundscape') ||
    containsPhrase(text, 'martian wind') ||
    containsPhrase(text, 'mars wind') ||
    containsPhrase(text, 'magnetosphere chorus') ||
    containsPhrase(text, 'planetary chorus') ||
    containsPhrase(text, 'earth chorus') ||
    containsPhrase(text, 'jupiter chorus') ||
    containsPhrase(text, 'solar radio') ||
    containsPhrase(text, 'solar wind') ||
    containsPhrase(text, 'saturn aurora') ||
    containsPhrase(text, 'saturn radio') ||
    containsPhrase(text, 'europa waves') ||
    containsPhrase(text, 'space audio') ||
    containsPhrase(text, 'natural audio')
  ) {
    const muteExplicit =
      containsPhrase(text, 'mute') ||
      containsPhrase(text, 'off') ||
      containsPhrase(text, 'disable') ||
      containsPhrase(text, 'stop') ||
      containsPhrase(text, 'silence');
    const enableExplicit =
      containsPhrase(text, 'on') ||
      containsPhrase(text, 'enable') ||
      containsPhrase(text, 'unmute') ||
      containsPhrase(text, 'start') ||
      containsPhrase(text, 'play');
    const explicitEnabled = muteExplicit ? false : enableExplicit ? true : undefined;

    if (containsPhrase(text, 'martian wind') || containsPhrase(text, 'mars wind')) {
      return {
        matched: true,
        transcript: trimmed,
        summary:
          explicitEnabled === false ? 'Muted Martian Surface Wind' : 'Toggled Martian Surface Wind',
        action: { type: 'soundscape-toggle', layer: 'martianWind', enabled: explicitEnabled },
      };
    }
    if (
      containsPhrase(text, 'magnetosphere chorus') ||
      containsPhrase(text, 'planetary chorus') ||
      containsPhrase(text, 'earth chorus') ||
      containsPhrase(text, 'jupiter chorus')
    ) {
      return {
        matched: true,
        transcript: trimmed,
        summary:
          explicitEnabled === false ? 'Muted Magnetosphere Chorus' : 'Toggled Magnetosphere Chorus',
        action: { type: 'soundscape-toggle', layer: 'planetaryChorus', enabled: explicitEnabled },
      };
    }
    if (containsPhrase(text, 'solar radio') || containsPhrase(text, 'solar wind')) {
      return {
        matched: true,
        transcript: trimmed,
        summary:
          explicitEnabled === false
            ? 'Muted Solar Corona Radio Waves'
            : 'Toggled Solar Corona Radio Waves',
        action: { type: 'soundscape-toggle', layer: 'solarRadio', enabled: explicitEnabled },
      };
    }
    if (
      containsPhrase(text, 'saturn aurora') ||
      containsPhrase(text, 'saturn radio') ||
      containsPhrase(text, 'europa waves')
    ) {
      return {
        matched: true,
        transcript: trimmed,
        summary:
          explicitEnabled === false
            ? 'Muted Saturn & Europa Waves'
            : 'Toggled Saturn & Europa Waves',
        action: { type: 'soundscape-toggle', layer: 'saturnAuroras', enabled: explicitEnabled },
      };
    }

    return {
      matched: true,
      transcript: trimmed,
      summary:
        explicitEnabled === false
          ? 'Muted Natural Space Soundscape'
          : explicitEnabled === true
            ? 'Enabled Natural Space Soundscape'
            : 'Toggled Natural Space Soundscape',
      action: { type: 'soundscape-toggle', enabled: explicitEnabled },
    };
  }

  if (
    containsPhrase(text, 'qr') ||
    containsPhrase(text, 'qr code') ||
    containsPhrase(text, 'share qr') ||
    containsPhrase(text, 'share view') ||
    containsPhrase(text, 'share voyage') ||
    containsPhrase(text, 'share link')
  ) {
    return {
      matched: true,
      transcript: trimmed,
      summary: 'Opened Share via QR Code',
      action: { type: 'open-share-qr' },
    };
  }

  if (containsPhrase(text, 'screenshot') || containsPhrase(text, 'take photo') || containsPhrase(text, 'capture screen')) {
    return {
      matched: true,
      transcript: trimmed,
      summary: 'Exported labeled PNG screenshot',
      action: { type: 'export-screenshot' },
    };
  }

  if (
    containsPhrase(text, 'export pdf') ||
    containsPhrase(text, 'download pdf') ||
    containsPhrase(text, 'pdf report') ||
    containsPhrase(text, 'pdf export') ||
    containsPhrase(text, 'save pdf')
  ) {
    return {
      matched: true,
      transcript: trimmed,
      summary: 'Exported Keplerian orbital report (PDF)',
      action: { type: 'export-pdf' },
    };
  }

  if (
    containsPhrase(text, 'auto animate') ||
    containsPhrase(text, 'auto orbit') ||
    containsPhrase(text, 'orbital transitions') ||
    containsPhrase(text, 'auto transitions') ||
    containsPhrase(text, 'animate transitions')
  ) {
    const disable =
      containsPhrase(text, 'stop') ||
      containsPhrase(text, 'pause') ||
      containsPhrase(text, 'off') ||
      containsPhrase(text, 'disable') ||
      containsPhrase(text, 'exit');
    const enable =
      containsPhrase(text, 'start') ||
      containsPhrase(text, 'begin') ||
      containsPhrase(text, 'on') ||
      containsPhrase(text, 'enable');
    const explicit = disable ? false : enable ? true : undefined;
    return {
      matched: true,
      transcript: trimmed,
      summary:
        explicit === false
          ? 'Stopped Auto-Animate Orbital Transitions'
          : 'Started Auto-Animate Orbital Transitions',
      action: { type: 'toggle-auto-transitions', enabled: explicit },
    };
  }

  if (
    containsPhrase(text, 'stop fast forward') ||
    containsPhrase(text, 'cancel fast forward') ||
    containsPhrase(text, 'stop warp')
  ) {
    return {
      matched: true,
      transcript: trimmed,
      summary: 'Stopped event fast forward',
      action: { type: 'cancel-fast-forward' },
    };
  }

  if (
    containsPhrase(text, 'fast forward') ||
    containsPhrase(text, 'next eclipse') ||
    containsPhrase(text, 'next transit') ||
    containsPhrase(text, 'next conjunction') ||
    containsPhrase(text, 'next opposition') ||
    containsPhrase(text, 'next periapsis') ||
    containsPhrase(text, 'next event')
  ) {
    const category =
      containsPhrase(text, 'eclipse') || containsPhrase(text, 'transit')
        ? 'transit-eclipse'
        : containsPhrase(text, 'conjunction')
          ? 'conjunction'
          : containsPhrase(text, 'opposition')
            ? 'opposition'
            : containsPhrase(text, 'periapsis')
              ? 'periapsis'
              : 'any';
    return {
      matched: true,
      transcript: trimmed,
      summary: `Fast forwarding to next ${category === 'any' ? 'orbital event' : category.replace('-', ' / ')}`,
      action: { type: 'fast-forward-event', category },
    };
  }

  if (
    containsPhrase(text, 'transit event log') ||
    containsPhrase(text, 'transit log') ||
    containsPhrase(text, 'eclipse log') ||
    containsPhrase(text, 'event log')
  ) {
    return {
      matched: true,
      transcript: trimmed,
      summary: 'Opened Transit & Eclipse Event Log',
      action: { type: 'open-transit-log' },
    };
  }

  if (containsPhrase(text, 'glossary') || containsPhrase(text, 'terminology') || containsPhrase(text, 'dictionary')) {
    return {
      matched: true,
      transcript: trimmed,
      summary: 'Opened Astronomy Glossary',
      action: { type: 'open-glossary' },
    };
  }

  if (
    containsPhrase(text, 'vr guide') ||
    containsPhrase(text, 'ar guide') ||
    containsPhrase(text, 'vision os') ||
    containsPhrase(text, 'vision pro') ||
    containsPhrase(text, 'xr setup') ||
    containsPhrase(text, 'headset guide')
  ) {
    return {
      matched: true,
      transcript: trimmed,
      summary: 'Opened VR & visionOS Setup Guide',
      action: { type: 'open-xr-guide' },
    };
  }

  if (containsPhrase(text, 'hide hud') || containsPhrase(text, 'zen mode') || containsPhrase(text, 'clean view')) {
    return {
      matched: true,
      transcript: trimmed,
      summary: 'Enabled Zen Mode (HUD hidden)',
      action: { type: 'set-zen-mode', enabled: true },
    };
  }

  if (containsPhrase(text, 'show hud') || containsPhrase(text, 'exit zen')) {
    return {
      matched: true,
      transcript: trimmed,
      summary: 'Restored Observatory HUD',
      action: { type: 'set-zen-mode', enabled: false },
    };
  }

  // 2. Celestial Voyage commands
  if (
    containsPhrase(text, 'next stop') ||
    containsPhrase(text, 'next destination') ||
    text === 'next'
  ) {
    return {
      matched: true,
      transcript: trimmed,
      summary: 'Advanced to next voyage stop',
      action: { type: 'voyage-next' },
    };
  }

  if (
    containsPhrase(text, 'previous stop') ||
    containsPhrase(text, 'last stop') ||
    containsPhrase(text, 'go back stop') ||
    text === 'previous'
  ) {
    return {
      matched: true,
      transcript: trimmed,
      summary: 'Returned to previous voyage stop',
      action: { type: 'voyage-prev' },
    };
  }

  if (containsPhrase(text, 'restart voyage') || containsPhrase(text, 'restart tour')) {
    return {
      matched: true,
      transcript: trimmed,
      summary: 'Restarted Celestial Voyage from Earth',
      action: { type: 'voyage-restart' },
    };
  }

  if (containsPhrase(text, 'pause voyage') || containsPhrase(text, 'pause tour')) {
    return {
      matched: true,
      transcript: trimmed,
      summary: 'Paused Celestial Voyage auto-advance',
      action: { type: 'voyage-pause' },
    };
  }

  if (containsPhrase(text, 'resume voyage') || containsPhrase(text, 'resume tour')) {
    return {
      matched: true,
      transcript: trimmed,
      summary: 'Resumed Celestial Voyage auto-advance',
      action: { type: 'voyage-resume' },
    };
  }

  if (
    containsPhrase(text, 'stop voyage') ||
    containsPhrase(text, 'exit voyage') ||
    containsPhrase(text, 'end voyage') ||
    containsPhrase(text, 'stop tour') ||
    containsPhrase(text, 'exit tour')
  ) {
    return {
      matched: true,
      transcript: trimmed,
      summary: 'Exited Celestial Voyage',
      action: { type: 'voyage-stop' },
    };
  }

  if (
    containsPhrase(text, 'celestial voyage') ||
    containsPhrase(text, 'start voyage') ||
    containsPhrase(text, 'begin voyage') ||
    containsPhrase(text, 'start tour') ||
    containsPhrase(text, 'guided tour')
  ) {
    return {
      matched: true,
      transcript: trimmed,
      summary: 'Started A Celestial Voyage from Earth',
      action: { type: 'voyage-start' },
    };
  }

  // 3. Galaxy rotation & zoom controls
  if (
    (containsPhrase(text, 'rotation') || containsPhrase(text, 'rotate') || containsPhrase(text, 'spin')) &&
    (containsPhrase(text, 'stop') ||
      containsPhrase(text, 'pause') ||
      containsPhrase(text, 'off') ||
      containsPhrase(text, 'freeze'))
  ) {
    return {
      matched: true,
      transcript: trimmed,
      summary: 'Paused galaxy rotation',
      action: { type: 'set-galaxy-rotation', rotating: false },
    };
  }

  if (
    (containsPhrase(text, 'rotation') || containsPhrase(text, 'rotate') || containsPhrase(text, 'spin')) &&
    (containsPhrase(text, 'start') ||
      containsPhrase(text, 'resume') ||
      containsPhrase(text, 'on') ||
      containsPhrase(text, 'galaxy'))
  ) {
    return {
      matched: true,
      transcript: trimmed,
      summary: 'Resumed galaxy rotation',
      action: { type: 'set-galaxy-rotation', rotating: true },
    };
  }

  if (
    containsPhrase(text, 'center galaxy') ||
    containsPhrase(text, 'reset galaxy position') ||
    containsPhrase(text, 'recenter galaxy')
  ) {
    return {
      matched: true,
      transcript: trimmed,
      summary: 'Recentered galaxy on screen',
      action: { type: 'center-galaxy-position' },
    };
  }

  if (
    containsPhrase(text, 'position galaxy') ||
    containsPhrase(text, 'move galaxy') ||
    containsPhrase(text, 'drag galaxy')
  ) {
    const disable = containsPhrase(text, 'stop') || containsPhrase(text, 'off') || containsPhrase(text, 'done');
    return {
      matched: true,
      transcript: trimmed,
      summary: disable ? 'Disabled Galaxy Position Mode' : 'Enabled Galaxy Position Mode',
      action: { type: 'toggle-galaxy-position-mode', enabled: !disable },
    };
  }

  if (
    containsPhrase(text, 'zoom out all') ||
    containsPhrase(text, 'zoom out galaxies') ||
    containsPhrase(text, 'all galaxies') ||
    containsPhrase(text, 'all 24 galaxies') ||
    containsPhrase(text, 'local group')
  ) {
    return {
      matched: true,
      transcript: trimmed,
      summary: 'Zoomed out to All 24 Galaxies panorama',
      action: { type: 'open-galaxy-view', scaleMode: 'local-group', zoomOutAll: true },
    };
  }

  if (containsPhrase(text, 'zoom in')) {
    return {
      matched: true,
      transcript: trimmed,
      summary: 'Zoomed in',
      action: { type: 'galaxy-zoom', direction: 'in' },
    };
  }

  if (containsPhrase(text, 'zoom out')) {
    return {
      matched: true,
      transcript: trimmed,
      summary: 'Zoomed out',
      action: { type: 'galaxy-zoom', direction: 'out' },
    };
  }

  // 4. Focus Sun
  if (
    containsPhrase(text, 'sun') ||
    containsPhrase(text, 'focus sol') ||
    containsPhrase(text, 'go to sol') ||
    containsPhrase(text, 'center on sol') ||
    text === 'sol'
  ) {
    return {
      matched: true,
      transcript: trimmed,
      summary: 'Focused camera on the Sun (Sol)',
      action: { type: 'focus-sun' },
    };
  }

  // 5. Voyager 1 & 2
  if (containsPhrase(text, 'voyager 2') || containsPhrase(text, 'voyager two')) {
    return {
      matched: true,
      transcript: trimmed,
      summary: 'Focused on Voyager 2 interstellar probe',
      action: { type: 'focus-voyager', voyagerId: 'voyager-2', label: 'Voyager 2' },
    };
  }

  if (
    containsPhrase(text, 'voyager 1') ||
    containsPhrase(text, 'voyager one') ||
    containsPhrase(text, 'voyager')
  ) {
    return {
      matched: true,
      transcript: trimmed,
      summary: 'Focused on Voyager 1 interstellar probe',
      action: { type: 'focus-voyager', voyagerId: 'voyager-1', label: 'Voyager 1' },
    };
  }

  // 5b. NASA Spacecraft & Space Telescopes (9 craft, checked before generic bodies/systems)
  for (const item of SPACECRAFT_ALIASES) {
    if (containsPhrase(text, item.alias)) {
      return {
        matched: true,
        transcript: trimmed,
        summary: `Focused on ${item.payload.label}`,
        action: {
          type: 'focus-spacecraft',
          spacecraftId: item.payload.spacecraftId,
          label: item.payload.label,
        },
      };
    }
  }

  // 6. Star Cluster
  if (containsPhrase(text, 'star cluster') || containsPhrase(text, 'nearby stars')) {
    const disable = containsPhrase(text, 'hide') || containsPhrase(text, 'close') || containsPhrase(text, 'exit');
    return {
      matched: true,
      transcript: trimmed,
      summary: disable ? 'Closed Star Cluster View' : 'Opened Star Cluster View',
      action: { type: 'toggle-star-cluster', enabled: !disable },
    };
  }

  // 7. Specific Black Holes, Landmarks & Galaxies
  for (const item of BLACK_HOLE_ALIASES) {
    if (containsPhrase(text, item.alias)) {
      return {
        matched: true,
        transcript: trimmed,
        summary: `Focused on ${item.payload.label}`,
        action: {
          type: 'focus-black-hole',
          blackHoleId: item.payload.blackHoleId,
          label: item.payload.label,
        },
      };
    }
  }

  if (containsPhrase(text, 'black hole') || containsPhrase(text, 'black holes')) {
    return {
      matched: true,
      transcript: trimmed,
      summary: 'Focused on Sagittarius A* (Milky Way Center)',
      action: {
        type: 'focus-black-hole',
        blackHoleId: 'bh-sgr-a',
        label: 'Sagittarius A*',
      },
    };
  }

  for (const item of LANDMARK_ALIASES) {
    if (containsPhrase(text, item.alias)) {
      return {
        matched: true,
        transcript: trimmed,
        summary: `Focused on ${item.payload.label}`,
        action: {
          type: 'focus-landmark',
          landmarkId: item.payload.landmarkId,
          label: item.payload.label,
        },
      };
    }
  }

  for (const item of GALAXY_ALIASES) {
    if (containsPhrase(text, item.alias)) {
      return {
        matched: true,
        transcript: trimmed,
        summary: `Focused on ${item.payload.label}`,
        action: {
          type: 'focus-galaxy',
          galaxyId: item.payload.galaxyId,
          label: item.payload.label,
        },
      };
    }
  }

  if (containsPhrase(text, 'milky way')) {
    return {
      matched: true,
      transcript: trimmed,
      summary: 'Opened Milky Way Galaxy (100 kly)',
      action: { type: 'open-galaxy-view', scaleMode: 'milky-way' },
    };
  }

  if (containsPhrase(text, 'galaxy view') || containsPhrase(text, 'galaxies') || text === 'galaxy') {
    return {
      matched: true,
      transcript: trimmed,
      summary: 'Opened 24-Galaxy Extragalactic View',
      action: { type: 'open-galaxy-view', scaleMode: 'local-group', zoomOutAll: true },
    };
  }

  // 7b. Natural Satellites / Moons (checked before planets so "Earth's Moon" resolves to Luna instead of Earth)
  for (const item of MOON_ALIASES) {
    if (containsPhrase(text, item.alias)) {
      return {
        matched: true,
        transcript: trimmed,
        summary: `Focused on ${item.payload.label}`,
        action: {
          type: 'focus-moon',
          systemId: item.payload.systemId,
          bodyId: item.payload.bodyId,
          moonId: item.payload.moonId,
          label: item.payload.label,
        },
      };
    }
  }

  // 8. Planets & Specific Bodies (checked before parent systems so "trappist 1 e" matches planet e first)
  for (const item of BODY_ALIASES) {
    if (containsPhrase(text, item.alias)) {
      return {
        matched: true,
        transcript: trimmed,
        summary: `Focused on ${item.payload.label}`,
        action: {
          type: 'focus-body',
          systemId: item.payload.systemId,
          bodyId: item.payload.bodyId,
          label: item.payload.label,
        },
      };
    }
  }

  // 8a. Custom Keplerian Asteroid & Comet Simulator commands (checked before generic "orbits" overlay toggle)
  if (
    containsPhrase(text, 'halley') ||
    containsPhrase(text, 'halleys comet') ||
    containsPhrase(text, 'simulate halley')
  ) {
    return {
      matched: true,
      transcript: trimmed,
      summary: 'Launched 1P/Halley comet orbit simulation',
      action: { type: 'open-custom-orbits', bodyType: 'comet', presetId: 'halley' },
    };
  }

  if (
    containsPhrase(text, 'custom orbit') ||
    containsPhrase(text, 'custom orbits') ||
    containsPhrase(text, 'keplerian element') ||
    containsPhrase(text, 'keplerian elements') ||
    containsPhrase(text, 'add comet') ||
    containsPhrase(text, 'custom comet') ||
    containsPhrase(text, 'simulate comet') ||
    containsPhrase(text, 'add asteroid') ||
    containsPhrase(text, 'custom asteroid') ||
    containsPhrase(text, 'simulate asteroid')
  ) {
    const bodyType = containsPhrase(text, 'asteroid') ? 'asteroid' : 'comet';
    return {
      matched: true,
      transcript: trimmed,
      summary:
        bodyType === 'asteroid'
          ? 'Opened Custom Keplerian Asteroid Builder'
          : 'Opened Custom Keplerian Comet Builder',
      action: { type: 'open-custom-orbits', bodyType },
    };
  }

  // 8b. Solar Ejecta & Gravity Assist overlays (checked before Star Systems so "solar" system alias doesn't hijack "solar ejecta")
  const enableExplicit = containsPhrase(text, 'show') || containsPhrase(text, 'enable') || containsPhrase(text, 'turn on');
  const disableExplicit = containsPhrase(text, 'hide') || containsPhrase(text, 'disable') || containsPhrase(text, 'turn off');
  const explicitToggle = enableExplicit ? true : disableExplicit ? false : undefined;

  if (
    containsPhrase(text, 'solar ejecta') ||
    containsPhrase(text, 'solar eject') ||
    containsPhrase(text, 'solar flare') ||
    containsPhrase(text, 'solar flares') ||
    containsPhrase(text, 'coronal mass ejection') ||
    containsPhrase(text, 'cme')
  ) {
    return {
      matched: true,
      transcript: trimmed,
      summary: explicitToggle === false ? 'Hidden Solar Ejecta Visuals' : 'Toggled Solar Ejecta Visuals',
      action: {
        type: 'toggle-overlay',
        key: 'showSolarEjecta',
        enabled: explicitToggle,
        label: 'Solar Ejecta',
      },
    };
  }

  if (
    containsPhrase(text, 'gravity assist') ||
    containsPhrase(text, 'slingshot') ||
    containsPhrase(text, 'gravitational slingshot')
  ) {
    return {
      matched: true,
      transcript: trimmed,
      summary:
        explicitToggle === false
          ? 'Hidden Gravity Assist Indicator'
          : 'Toggled Gravity Assist Indicator',
      action: {
        type: 'toggle-overlay',
        key: 'showGravityAssist',
        enabled: explicitToggle,
        label: 'Gravity Assist',
      },
    };
  }

  if (
    containsPhrase(text, 'doppler') ||
    containsPhrase(text, 'doppler shift') ||
    containsPhrase(text, 'redshift') ||
    containsPhrase(text, 'blueshift') ||
    containsPhrase(text, 'radial velocity')
  ) {
    return {
      matched: true,
      transcript: trimmed,
      summary:
        explicitToggle === false
          ? 'Hidden Doppler Shift Visuals'
          : 'Toggled Doppler Shift Visuals',
      action: {
        type: 'toggle-overlay',
        key: 'showDopplerShift',
        enabled: explicitToggle,
        label: 'Doppler Shift',
      },
    };
  }

  // 9. Star Systems
  for (const item of SYSTEM_ALIASES) {
    if (containsPhrase(text, item.alias)) {
      return {
        matched: true,
        transcript: trimmed,
        summary: `Switched to ${item.payload.label}`,
        action: {
          type: 'select-system',
          systemId: item.payload.systemId,
          label: item.payload.label,
        },
      };
    }
  }

  // 10. Overview / Reset View
  if (
    containsPhrase(text, 'overview') ||
    containsPhrase(text, 'reset view') ||
    containsPhrase(text, 'reset camera') ||
    containsPhrase(text, 'home')
  ) {
    return {
      matched: true,
      transcript: trimmed,
      summary: 'Reset camera to system overview',
      action: { type: 'reset-overview' },
    };
  }

  // 11. Display Overlays
  if (containsPhrase(text, 'habitable zone') || containsPhrase(text, 'goldilocks')) {
    return {
      matched: true,
      transcript: trimmed,
      summary: explicitToggle === false ? 'Hidden Habitable Zone' : 'Toggled Habitable Zone',
      action: {
        type: 'toggle-overlay',
        key: 'showHabitableZone',
        enabled: explicitToggle,
        label: 'Habitable Zone',
      },
    };
  }

  if (containsPhrase(text, 'gravity well') || containsPhrase(text, 'spacetime')) {
    return {
      matched: true,
      transcript: trimmed,
      summary: explicitToggle === false ? 'Hidden Gravity Well' : 'Toggled Gravity Well',
      action: {
        type: 'toggle-overlay',
        key: 'showGravityWell',
        enabled: explicitToggle,
        label: 'Gravity Well',
      },
    };
  }

  if (containsPhrase(text, 'constellations') || containsPhrase(text, 'constellation')) {
    return {
      matched: true,
      transcript: trimmed,
      summary: explicitToggle === false ? 'Hidden Constellations' : 'Toggled Constellations',
      action: {
        type: 'toggle-overlay',
        key: 'showConstellations',
        enabled: explicitToggle,
        label: 'Constellations',
      },
    };
  }

  if (containsPhrase(text, 'orbits') || containsPhrase(text, 'orbit lines')) {
    return {
      matched: true,
      transcript: trimmed,
      summary: explicitToggle === false ? 'Hidden Orbit Paths' : 'Toggled Orbit Paths',
      action: {
        type: 'toggle-overlay',
        key: 'showOrbits',
        enabled: explicitToggle,
        label: 'Orbit Paths',
      },
    };
  }

  if (containsPhrase(text, 'labels')) {
    return {
      matched: true,
      transcript: trimmed,
      summary: explicitToggle === false ? 'Hidden Body Labels' : 'Toggled Body Labels',
      action: {
        type: 'toggle-overlay',
        key: 'showLabels',
        enabled: explicitToggle,
        label: 'Body Labels',
      },
    };
  }

  // 12. Time & Playback Controls (including named Orbit Speed Presets)
  if (containsPhrase(text, 'reset time') || containsPhrase(text, 'today') || containsPhrase(text, 'current date')) {
    return {
      matched: true,
      transcript: trimmed,
      summary: 'Reset simulation epoch to today',
      action: { type: 'reset-epoch' },
    };
  }

  if (containsPhrase(text, 'real time') || containsPhrase(text, 'realtime')) {
    return {
      matched: true,
      transcript: trimmed,
      summary: 'Orbit speed set to Real-Time (1×)',
      action: { type: 'set-orbit-speed', daysPerSec: 1 / 86400, label: 'Real-Time (1×)' },
    };
  }

  if (containsPhrase(text, 'slow motion') || containsPhrase(text, 'slow mo') || containsPhrase(text, 'eclipse speed')) {
    return {
      matched: true,
      transcript: trimmed,
      summary: 'Orbit speed set to Eclipse Slow-Mo (0.05 d/s)',
      action: { type: 'set-orbit-speed', daysPerSec: 0.05, label: 'Eclipse Slow-Mo' },
    };
  }

  if (containsPhrase(text, '1 day per second') || containsPhrase(text, 'one day per second') || containsPhrase(text, 'daily speed')) {
    return {
      matched: true,
      transcript: trimmed,
      summary: 'Orbit speed set to 1 Day / sec',
      action: { type: 'set-orbit-speed', daysPerSec: 1, label: '1 Day / sec' },
    };
  }

  if (containsPhrase(text, '1 week per second') || containsPhrase(text, 'one week per second') || containsPhrase(text, 'weekly speed')) {
    return {
      matched: true,
      transcript: trimmed,
      summary: 'Orbit speed set to 1 Week / sec',
      action: { type: 'set-orbit-speed', daysPerSec: 7, label: '1 Week / sec' },
    };
  }

  if (containsPhrase(text, '1 month per second') || containsPhrase(text, 'one month per second') || containsPhrase(text, 'monthly speed')) {
    return {
      matched: true,
      transcript: trimmed,
      summary: 'Orbit speed set to 1 Month / sec',
      action: { type: 'set-orbit-speed', daysPerSec: 30.4375, label: '1 Month / sec' },
    };
  }

  if (containsPhrase(text, '2 years per second') || containsPhrase(text, 'two years per second')) {
    return {
      matched: true,
      transcript: trimmed,
      summary: 'Orbit speed set to 2 Years / sec',
      action: { type: 'set-orbit-speed', daysPerSec: 730, label: '2 Years / sec' },
    };
  }

  if (containsPhrase(text, '1 year per second') || containsPhrase(text, 'one year per second') || containsPhrase(text, 'yearly speed')) {
    return {
      matched: true,
      transcript: trimmed,
      summary: 'Orbit speed set to 1 Year / sec',
      action: { type: 'set-orbit-speed', daysPerSec: 365.25, label: '1 Year / sec' },
    };
  }

  if (containsPhrase(text, 'faster') || containsPhrase(text, 'speed up')) {
    return {
      matched: true,
      transcript: trimmed,
      summary: 'Increased simulation speed',
      action: { type: 'playback-speed', direction: 'faster' },
    };
  }

  if (containsPhrase(text, 'slower') || containsPhrase(text, 'slow down')) {
    return {
      matched: true,
      transcript: trimmed,
      summary: 'Decreased simulation speed',
      action: { type: 'playback-speed', direction: 'slower' },
    };
  }

  if (containsPhrase(text, 'reverse') || containsPhrase(text, 'backward') || containsPhrase(text, 'rewind')) {
    return {
      matched: true,
      transcript: trimmed,
      summary: 'Reversed orbital time direction',
      action: { type: 'playback-speed', direction: 'reverse' },
    };
  }

  if (containsPhrase(text, 'forward')) {
    return {
      matched: true,
      transcript: trimmed,
      summary: 'Set orbital time forward',
      action: { type: 'playback-speed', direction: 'forward' },
    };
  }

  if (containsPhrase(text, 'pause') || containsPhrase(text, 'stop') || containsPhrase(text, 'freeze')) {
    return {
      matched: true,
      transcript: trimmed,
      summary: 'Paused orbital simulation',
      action: { type: 'playback-set', playing: false },
    };
  }

  if (containsPhrase(text, 'play') || containsPhrase(text, 'resume') || containsPhrase(text, 'start')) {
    return {
      matched: true,
      transcript: trimmed,
      summary: 'Resumed orbital simulation',
      action: { type: 'playback-set', playing: true },
    };
  }

  return {
    matched: false,
    transcript: trimmed,
    suggestion:
      'Try "Focus Sun", "Go to Saturn", "All Galaxies", "Focus Andromeda", "Start Celestial Voyage", or "Share QR".',
  };
}
