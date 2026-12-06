import { StarSystemData } from './systems';

const SPECTRAL_CODE_RE = /\b([OBAFGKM][0-9](?:\.[0-9])?(?:Ia\+|Ia|Ib|II|III|IV|V|VI|VII)?)\b/i;
const SINGLE_SPECTRAL_LETTER_RE = /^[obafgkm]$/i;
const SPECTRAL_CLASS_PREFIX_RE = /^(?:class\s+|type\s+)?([obafgkm])(?:\s*-?\s*(?:type|class|star|dwarf))?$/i;

const COLOR_DWARF_ALIASES: Record<string, string[]> = {
  red: ['M'],
  'ultra-cool': ['M'],
  ultracool: ['M'],
  orange: ['K'],
  yellow: ['G'],
  solar: ['G'],
  white: ['A', 'F'],
  blue: ['O', 'B'],
};

/**
 * Extracts the compact MK spectral code (e.g., "G2V", "M8V", "K2V") from a star system's
 * host star classification string.
 */
export function extractStarSpectralCode(system: StarSystemData): string {
  const match = SPECTRAL_CODE_RE.exec(system.star.spectralOrClass);
  if (match) return match[1].toUpperCase();
  const fallback = system.star.spectralOrClass.trim().split(/\s+/)[0] ?? '';
  return fallback.toUpperCase();
}

/**
 * Extracts the primary spectral letter (O, B, A, F, G, K, M) for the host star.
 */
export function extractStarSpectralLetter(system: StarSystemData): string {
  const code = extractStarSpectralCode(system);
  const first = code.charAt(0).toUpperCase();
  return 'OBAFGKM'.includes(first) ? first : '';
}

/**
 * Subtle calibrated text hue class for unboxed monospace spectral code readouts.
 */
export function getSpectralCodeTextClass(spectralLetter: string): string {
  switch (spectralLetter.toUpperCase()) {
    case 'O':
    case 'B':
      return 'text-sky-300';
    case 'A':
      return 'text-slate-200';
    case 'F':
      return 'text-amber-100';
    case 'G':
      return 'text-amber-300';
    case 'K':
      return 'text-orange-300';
    case 'M':
      return 'text-rose-300';
    default:
      return 'text-slate-400';
  }
}

function normalizeCompact(text: string): string {
  return text.toLowerCase().replace(/[\s_-]+/g, '');
}

function matchesToken(system: StarSystemData, rawToken: string): boolean {
  const token = rawToken.toLowerCase();
  const spectralCode = extractStarSpectralCode(system).toLowerCase();
  const spectralLetter = extractStarSpectralLetter(system).toLowerCase();
  const nameLower = system.name.toLowerCase();
  const shortLower = system.shortLabel.toLowerCase();
  const starNameLower = system.star.name.toLowerCase();
  const spectralFullLower = system.star.spectralOrClass.toLowerCase();
  const constellationLower = system.constellation.toLowerCase();

  // Single-letter spectral class query (O, B, A, F, G, K, M):
  // Match host stars of that spectral class OR systems whose name/label starts with that letter
  // (avoids noisy substring hits like "m" matching "Sol Syste[m]").
  if (SINGLE_SPECTRAL_LETTER_RE.test(token)) {
    return (
      spectralLetter === token ||
      shortLower.startsWith(token) ||
      nameLower.startsWith(token) ||
      starNameLower.startsWith(token)
    );
  }

  // Natural phrases like "m-dwarf", "k-type", "class g", "m8v"
  const prefixMatch = SPECTRAL_CLASS_PREFIX_RE.exec(token);
  if (prefixMatch) {
    return spectralLetter === prefixMatch[1].toLowerCase();
  }

  // Common spectral color descriptors ("red" -> M, "orange" -> K, "yellow" -> G, etc.)
  const aliasLetters = COLOR_DWARF_ALIASES[token];
  if (aliasLetters && aliasLetters.includes(spectralLetter.toUpperCase())) {
    return true;
  }

  // Direct substring match across name, short label, star name, full spectral class & constellation
  if (
    nameLower.includes(token) ||
    shortLower.includes(token) ||
    system.id.toLowerCase().includes(token) ||
    starNameLower.includes(token) ||
    spectralCode.includes(token) ||
    spectralFullLower.includes(token) ||
    constellationLower.includes(token)
  ) {
    return true;
  }

  // Space/hyphen-insensitive fallback ("trappist1" <-> "TRAPPIST-1", "hd189733" <-> "HD 189733")
  const compactToken = normalizeCompact(token);
  if (compactToken.length >= 2) {
    return (
      normalizeCompact(system.name).includes(compactToken) ||
      normalizeCompact(system.shortLabel).includes(compactToken) ||
      normalizeCompact(system.star.name).includes(compactToken) ||
      normalizeCompact(system.star.spectralOrClass).includes(compactToken)
    );
  }

  return false;
}

/**
 * Filters a catalog of star systems by name, short label, host star name,
 * constellation, or spectral class (e.g., "G2V", "M", "M-dwarf", "K2V", "TRAPPIST").
 */
export function filterStarSystems(
  systems: readonly StarSystemData[],
  query: string
): StarSystemData[] {
  const trimmed = query.trim();
  if (!trimmed) return [...systems];

  // Handle whole-query spectral expressions like "class m", "m dwarf", "red dwarf"
  const wholeLower = trimmed.toLowerCase();
  const wholePrefixMatch = SPECTRAL_CLASS_PREFIX_RE.exec(wholeLower);
  if (wholePrefixMatch) {
    const targetLetter = wholePrefixMatch[1].toLowerCase();
    return systems.filter((sys) => extractStarSpectralLetter(sys).toLowerCase() === targetLetter);
  }

  // Handle whole-query compact match (e.g. "trappist 1", "55 cancri", "hd 189733")
  const tokens = trimmed.split(/\s+/).filter(Boolean);
  const compactWhole = normalizeCompact(trimmed);

  return systems.filter((sys) => {
    if (
      compactWhole.length >= 2 &&
      (normalizeCompact(sys.name).includes(compactWhole) ||
        normalizeCompact(sys.shortLabel).includes(compactWhole) ||
        normalizeCompact(sys.star.spectralOrClass).includes(compactWhole))
    ) {
      return true;
    }
    return tokens.every((tok) => matchesToken(sys, tok));
  });
}
