export interface PhoneNextEventInput {
  title?: string;
  label?: string;
  countdown?: string;
  timing?: string;
}

const KNOWN_KIND_SUFFIX_RE =
  /\s+(?:inferior conj\.|superior conj\.|solar transit|solar eclipse|lunar eclipse|planetary eclipse|secondary eclipse|conjunction|opposition|perihelion|periapsis|aphelion|apoapsis|transit|eclipse)$/i;

/**
 * Shortens an event title to its core body names joined with an en-dash:
 * - "Venus · Uranus" -> "Venus–Uranus"
 * - "Venus → Uranus" -> "Venus–Uranus"
 * - "Venus across Sol" -> "Venus–Sol"
 */
function shortenToBodyNames(rawTitle: string): string {
  const cleaned = rawTitle.replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  if (/\s+across\s+/i.test(cleaned)) {
    return cleaned
      .split(/\s+across\s+/i)
      .map((part) => part.trim())
      .filter(Boolean)
      .join('–');
  }
  if (/\s*[·→–-]\s*/.test(cleaned)) {
    return cleaned
      .split(/\s*[·→–]\s*/)
      .map((part) => part.trim())
      .filter(Boolean)
      .join('–');
  }
  return cleaned;
}

/**
 * Fits the single-line phone events bar label into `maxChars` without EVER
 * cutting mid-word or adding "..." inside a word, and always keeping the countdown.
 *
 * Reduction order:
 * 1. Full text: "Next: <title> <kind> <countdown>"
 * 2. Drop the kind word: "Next: <title> <countdown>"
 * 3. Shorten title to body names: "Next: <bodyA>–<bodyB> <countdown>"
 * 4. Drop "Next: " prefix: "<bodyA>–<bodyB> <countdown>"
 * 5. Keep leading whole body name / words + countdown
 * 6. Countdown alone if space is extremely narrow
 */
export function fitPhoneNextEvent(event: PhoneNextEventInput, maxChars: number): string {
  const countdown = (event.countdown ?? event.timing ?? '').replace(/\s+/g, ' ').trim();
  const rawTitle = (event.title || event.label || '').replace(/\s+/g, ' ').trim();
  const rawLabel = (event.label || '').replace(/\s+/g, ' ').trim();
  const safeMax = Number.isFinite(maxChars) ? Math.max(0, Math.floor(maxChars)) : 0;

  const suffix = countdown ? ` ${countdown}` : '';
  const hasLabelInTitle =
    !rawLabel || rawTitle.toLowerCase().includes(rawLabel.toLowerCase());
  const kindPart = !hasLabelInTitle ? ` ${rawLabel.toLowerCase()}` : '';

  const withKind = `Next: ${rawTitle}${kindPart}${suffix}`.replace(/\s+/g, ' ').trim();
  if (withKind.length <= safeMax) return withKind;

  // Step 2: drop the kind word (from label suffix and any trailing kind word in title)
  const titleNoKind = rawTitle.replace(KNOWN_KIND_SUFFIX_RE, '').trim() || rawTitle;
  const withoutKind = `Next: ${titleNoKind}${suffix}`.replace(/\s+/g, ' ').trim();
  if (withoutKind.length <= safeMax) return withoutKind;

  // Step 3: shorten title to body names joined with en-dash ("Venus–Uranus")
  const bodies = shortenToBodyNames(titleNoKind);
  if (bodies) {
    const withBodies = `Next: ${bodies}${suffix}`.replace(/\s+/g, ' ').trim();
    if (withBodies.length <= safeMax) return withBodies;

    // Step 4: drop "Next: " prefix
    const bareBodies = `${bodies}${suffix}`.replace(/\s+/g, ' ').trim();
    if (bareBodies.length <= safeMax) return bareBodies;
  }

  // Step 5: keep leading whole words (splitting on spaces and en-dashes), never slicing mid-word
  const wordCandidates: string[] = [];
  const tokenParts = (bodies || titleNoKind)
    .split(/[\s–·→]+/)
    .map((p) => p.trim())
    .filter(Boolean);

  for (let len = tokenParts.length - 1; len >= 1; len -= 1) {
    const prefix = tokenParts.slice(0, len).join(' ');
    wordCandidates.push(`Next: ${prefix}${suffix}`.replace(/\s+/g, ' ').trim());
    wordCandidates.push(`${prefix}${suffix}`.replace(/\s+/g, ' ').trim());
  }

  for (const candidate of wordCandidates) {
    if (candidate.length <= safeMax) return candidate;
  }

  // Step 6: always preserve the countdown (whole, never mid-word truncated)
  return countdown || (withKind.split(' ')[0] ?? '');
}
