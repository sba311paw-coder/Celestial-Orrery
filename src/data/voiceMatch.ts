/**
 * Forgiving matching for spoken commands: several guesses, sound-alike body names,
 * and a rule for which half-heard commands are safe to run early.
 */
import { STAR_SYSTEMS } from './systems';
import { parseVoiceCommand, type VoiceCommandResult } from './voiceCommands';

const MISHEARS: Record<string, string> = {
  marks: 'mars', mass: 'mars', march: 'mars', marss: 'mars',
  mercery: 'mercury',
  venous: 'venus', venice: 'venus',
  urth: 'earth', erth: 'earth',
  mune: 'moon',
  jupyter: 'jupiter',
  satin: 'saturn', satan: 'saturn',
  urinus: 'uranus',
  neptoon: 'neptune',
  plato: 'pluto',
};

// Everyday words that are one or two letters from a body name
const NEVER_A_BODY = new Set([
  'the', 'to', 'done', 'mood', 'noon', 'soon', 'room', 'star', 'stars', 'cars', 'bars',
  'many', 'area', 'turn', 'return', 'earn',
]);

const BODY_NAMES: string[] = (() => {
  const planets = STAR_SYSTEMS.find((s) => s.id === 'solar')!.planets;
  const names = planets.flatMap((p) => [p.name, ...(p.moons ?? []).map((m) => m.name)]);
  return [...new Set(['moon', ...names.map((n) => n.toLowerCase())])].filter((n) => /^[a-z]{4,}$/.test(n));
})();

function editDistance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    row = next;
  }
  return row[b.length];
}

function bodyNameFor(word: string): string {
  if (BODY_NAMES.includes(word) || NEVER_A_BODY.has(word)) return word;
  if (MISHEARS[word]) return MISHEARS[word];
  if (word.length < 4) return word;
  let best = word;
  let bestDistance = Infinity;
  for (const name of BODY_NAMES) {
    const distance = editDistance(word, name);
    if (distance <= (name.length >= 6 ? 2 : 1) && distance < bestDistance) {
      best = name;
      bestDistance = distance;
    }
  }
  return best;
}

const clean = (text: string) => text.toLowerCase().replace(/[’']/g, '').replace(/[.,!?]/g, ' ').replace(/\s+/g, ' ').trim();

export interface SpokenMatch {
  result: VoiceCommandResult;
  /** The guess that was used, as it was heard. */
  heard: string;
  /** True when a body name had to be corrected to get the match. */
  soundAlike: boolean;
}

/** Tries each guess as spoken, then each again with body names corrected. */
export function matchSpoken(guesses: string[]): SpokenMatch {
  for (const heard of guesses) {
    const result = parseVoiceCommand(heard);
    if (result.matched) return { result, heard, soundAlike: false };
  }
  for (const heard of guesses) {
    const result = parseVoiceCommand(clean(heard).split(' ').map(bodyNameFor).join(' '));
    if (result.matched) return { result, heard, soundAlike: true };
  }
  return { result: parseVoiceCommand(guesses[0] ?? ''), heard: guesses[0] ?? '', soundAlike: false };
}

const JOINERS = /\b(?:and then|then|and)\b/i;
// Words that start a new command when they follow a whole one. "stop" and "start" are left
// out: they also end commands, as in "next stop".
const NEW_COMMAND = /\b(?=(?:focus|go to|fly to|show|hide|open|select|visit|zoom in|zoom out|pause)\b)/i;

/** One utterance as the commands in it, in order. */
export function splitCommands(text: string): string[] {
  return text.split(JOINERS).flatMap((chunk) => {
    const commands: string[] = [];
    let current = '';
    for (const piece of chunk.split(NEW_COMMAND)) {
      if (current && matchSpoken([current.trim()]).result.matched) {
        commands.push(current.trim());
        current = '';
      }
      current += piece;
    }
    if (current.replace(/[.,!?]/g, '').trim()) commands.push(current.trim().replace(/[.,]$/, ''));
    return commands;
  });
}

/** True when the words end on "then" or "and", so the command before it is finished. */
export const endsWithJoiner = (text: string) => /\b(?:then|and)[.,!?\s]*$/i.test(text);

/** Matches each command in an utterance, trying every guess for that position. */
export function matchCommands(guesses: string[]): SpokenMatch[] {
  const split = guesses.map(splitCommands);
  return (split[0] ?? []).map((_, i) => matchSpoken(split.map((commands) => commands[i]).filter(Boolean)));
}

// A command ending like this may be the start of a longer, different one
const MAY_GO_ON =
  /(^| )(stop|pause|play|start|resume|next|previous|zoom|zoom out|forward|voyager|kepler|trappist|trappist (1|one)|earths?|solar|galaxy|sagittarius|share|transit|custom|soundscape|alerts?|wind|chorus|radio|waves|audio|rotation|black holes?)$/;
const BARE_WITH_MORE = /^(mars|saturn|jupiter|europa)$/;
const NAVIGATION = /(^| )(focus|go|fly|show|track|visit|select|center|switch)( |$)/;

/** True when an interim match is a whole command and can run without waiting. */
export function canRunEarly({ result, heard, soundAlike }: SpokenMatch): boolean {
  if (!result.matched) return false;
  const text = clean(heard);
  if (MAY_GO_ON.test(text) || BARE_WITH_MORE.test(text)) return false;
  return !soundAlike || NAVIGATION.test(text);
}

/** The status line: what was heard and what it did. */
export function describeHeard({ result, heard }: SpokenMatch): string {
  if (!result.matched) return '';
  const { action, summary } = result;
  const target =
    action.type === 'focus-sun' ? 'the Sun' : action.type.startsWith('focus-') && 'label' in action ? action.label : null;
  return target ? `Heard "${heard}", going to ${target}.` : `Heard "${heard}": ${summary}.`;
}
