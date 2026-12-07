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
import { STAR_SYSTEMS } from './systems';
import { VoyagerId } from './voyagerMissions';

export type VoiceCommandAction =
  | { type: 'focus-sun' }
  | { type: 'reset-overview' }
  | { type: 'select-system'; systemId: string; label: string }
  | { type: 'focus-body'; systemId: string; bodyId: string; label: string }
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
  | { type: 'reset-epoch' }
  | {
      type: 'toggle-overlay';
      key:
        | 'showOrbits'
        | 'showLabels'
        | 'showHabitableZone'
        | 'showGravityWell'
        | 'showConstellations';
      enabled?: boolean;
      label: string;
    }
  | { type: 'open-share-qr' }
  | { type: 'open-glossary' }
  | { type: 'open-xr-guide' }
  | { type: 'export-screenshot' }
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
    category: 'Voyage, Time & Tools',
    commands: ['Start Celestial Voyage', 'Next Stop', 'Pause', 'Share QR Code'],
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
const SYSTEM_ALIASES: Array<AliasTarget<{ systemId: string; label: string }>> = [];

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
  }
}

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

  // 1. Share QR / Screenshot / Modals / Zen Mode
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
      summary: 'Exported PNG screenshot',
      action: { type: 'export-screenshot' },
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
  const enableExplicit = containsPhrase(text, 'show') || containsPhrase(text, 'enable') || containsPhrase(text, 'turn on');
  const disableExplicit = containsPhrase(text, 'hide') || containsPhrase(text, 'disable') || containsPhrase(text, 'turn off');
  const explicitToggle = enableExplicit ? true : disableExplicit ? false : undefined;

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

  // 12. Time & Playback Controls
  if (containsPhrase(text, 'reset time') || containsPhrase(text, 'today') || containsPhrase(text, 'current date')) {
    return {
      matched: true,
      transcript: trimmed,
      summary: 'Reset simulation epoch to today',
      action: { type: 'reset-epoch' },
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
