/**
 * Screen-space label decluttering with priority ordering, greedy non-overlapping
 * placement, optional vertical offset fallbacks, and cached label dimensions.
 *
 * Designed for 60 fps animation loops with zero per-frame DOM layout reads
 * (`getBoundingClientRect()` is never called).
 */

export interface ScreenBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Which side of its dot a name sits on. */
export function labelSide(dot: { x: number; y: number }, box: ScreenBox): 'left' | 'right' | 'above' | 'below' {
  const dx = (box.left + box.right) / 2 - dot.x;
  const dy = (box.top + box.bottom) / 2 - dot.y;
  if (Math.abs(dx) > Math.abs(dy)) return dx < 0 ? 'left' : 'right';
  return dy < 0 ? 'above' : 'below';
}

/** What each name did last frame, so it can stay where it was. */
export type LabelMemory = Map<
  string,
  {
    /** Offset of the name's anchor from its dot */
    dx: number;
    dy: number;
    side: ReturnType<typeof labelSide>;
    shown: boolean;
    box: ScreenBox;
    switchedAt: number;
    returnedAt: number;
    hiddenAt: number;
  }
>;

/** A remembered name changes side, or comes back after hiding, at most once in this time. */
export const LABEL_HOLD_MS = 2000;
/** A hidden name stays away long enough to finish its CSS fade. */
const LABEL_FADE_MS = 150;

/** Only planet and moon names are remembered; badges place themselves afresh. */
const isRemembered = (id: string) => id.startsWith('body:') || id.startsWith('moon:');

/** The point a name's kept offset is measured from: its dot, or else its own anchor. */
const memoryRef = (c: DeclutterLabelCandidate) => c.leaderTo ?? c.lineTo ?? c;

export interface DeclutterLabelCandidate {
  id: string;
  /** Anchor screen X in CSS pixels */
  x: number;
  /** Anchor screen Y in CSS pixels */
  y: number;
  /** Cached label width in CSS pixels */
  width: number;
  /** Cached label height in CSS pixels */
  height: number;
  /** Horizontal anchor fraction: 0.5 = centered (-50%), 0 = left edge */
  anchorX?: number;
  /** Vertical anchor fraction: 1.0 = above anchor (-100%), 0.5 = centered, 0 = below anchor */
  anchorY?: number;
  /** Higher priority always wins placement within the same group */
  priority: number;
  /** Distance from camera in scene units (closer wins tie-breaks) */
  distance: number;
  /** Pinned labels (e.g. Sgr A*, selected, hovered) are placed first and never count toward or get dropped by the cap */
  pinned?: boolean;
  /** Labels that bypass the soft visible count cap (e.g. spiral arm names, selected/hovered) */
  bypassCap?: boolean;
  /** Skip the keep-out circles (the Sun's own label sits on the Sun) */
  ignoreKeepOutCircles?: boolean;
  /** This label's own planet disc: it stays outside, using spots just beyond the rim if need be */
  keepOutDisc?: ScreenKeepOutCircle;
  /** Optional vertical pixel offsets to try if the primary position collides */
  fallbackOffsetY?: readonly number[];
  /** The only spots this name may take, in order of preference */
  onlySpots?: ReadonlyArray<{ x: number; y: number }>;
  /** Clear space this name keeps from planet discs */
  planetGapPx?: number;
  /** Planet dot this label draws a leader line to; the line must not cross a label, another line or the Sun */
  leaderTo?: { x: number; y: number };
  /** Moon dot: the same leader line and shortest-line spots, without going ahead of other names */
  lineTo?: { x: number; y: number };
  /** Optional alternative screen coordinates (e.g. points along a spiral arm) to try if the primary position collides */
  fallbackPositions?: ReadonlyArray<{ x: number; y: number }>;
}

export interface DeclutterPlacement {
  id: string;
  visible: boolean;
  x: number;
  y: number;
  offsetY: number;
  box: ScreenBox | null;
  /** This name had no clear spot, so its line was allowed to cross another line */
  mayCrossLines?: boolean;
}

export interface ScreenKeepOutCircle {
  /** Circle centre X in CSS pixels */
  x: number;
  /** Circle centre Y in CSS pixels */
  y: number;
  /** Circle keep-out radius in CSS pixels */
  radius: number;
  /** Optional owner label ID (e.g. pinned black hole label placed just outside the circle) */
  ownerId?: string;
}

export interface DeclutterOptions {
  /** Minimum pixel clearance between any two placed label boxes (default 4) */
  paddingPx?: number;
  /** Optional extra clearance between two planet (`body:*`) labels so a far planet hides near a closer one */
  planetLabelClearancePx?: number;
  /** Optional extra clearance between spacecraft (`nasa:*`) and star/planet (`body:*`) labels so craft labels yield cleanly */
  craftBodyClearancePx?: number;
  /** Optional extra clearance between spacecraft (`nasa:*`) and moon (`moon:*`) labels */
  craftMoonClearancePx?: number;
  /** Maximum number of visible non-pinned spacecraft (`nasa:*`) labels (undefined = no cap) */
  maxCraftLabels?: number;
  /** Maximum number of visible non-pinned, non-bypassCap labels (undefined = no cap) */
  maxVisible?: number;
  /** Optional screen-space keep-out circles (e.g. black hole shadow disc) that no label may overlap */
  keepOutCircles?: readonly ScreenKeepOutCircle[];
  /** Planet discs: no planet or moon name may cover one, except the disc's `ownerId` */
  planetDiscs?: readonly ScreenKeepOutCircle[];
  /** Optional screen-space keep-out rectangles (e.g. open UI info cards & panels) that no label may overlap */
  keepOutRects?: readonly ScreenBox[];
  /** Optional viewport width for validating shifted fallback positions */
  viewportWidth?: number;
  /** Optional viewport height for validating shifted fallback positions */
  viewportHeight?: number;
  /** Phones: keep every label's box on screen, not only planet and spacecraft names */
  clampAllLabels?: boolean;
  marginX?: number;
  marginTop?: number;
  marginBottom?: number;
  /** Top HUD bar bottom offset in CSS pixels for bar-zone label hiding */
  hudTopPx?: number;
  /** Bottom HUD bar height in CSS pixels for bar-zone label hiding */
  hudBottomPx?: number;
  /** When true, marks any placement whose box overlaps the top or bottom bar zone as hidden */
  hideInBarZone?: boolean;
  /** Phones: each name keeps last frame's spot unless it now collides. Updated by every call. */
  memory?: LabelMemory;
  /** Frame time in milliseconds, used with `memory` */
  nowMs?: number;
  /** Opening view: no leader line longer than this. The less important name hides instead. */
  leaderMaxPx?: number;
}

export interface CachedLabelDimensions {
  width: number;
  height: number;
}

/**
 * Computes the screen-space bounding box of a label given its anchor and size.
 */
export function computeLabelBox(
  x: number,
  y: number,
  width: number,
  height: number,
  anchorX = 0.5,
  anchorY = 1.0
): ScreenBox {
  const left = x - width * anchorX;
  const top = y - height * anchorY;
  return {
    left,
    top,
    right: left + width,
    bottom: top + height,
  };
}

/**
 * Returns true if two screen boxes overlap when inflated by `paddingPx` on every side.
 */
export function boxesOverlapWithPadding(
  a: ScreenBox,
  b: ScreenBox,
  paddingPx = 4
): boolean {
  return !(
    a.right + paddingPx <= b.left ||
    b.right + paddingPx <= a.left ||
    a.bottom + paddingPx <= b.top ||
    b.bottom + paddingPx <= a.top
  );
}

/**
 * Returns true if a screen-space label box overlaps a keep-out circle
 * inflated by `paddingPx` pixels.
 */
export function boxOverlapsCircleWithPadding(
  box: ScreenBox,
  circle: ScreenKeepOutCircle,
  paddingPx = 4
): boolean {
  const r = Math.max(0, circle.radius) + paddingPx;
  const nearestX = Math.max(box.left, Math.min(circle.x, box.right));
  const nearestY = Math.max(box.top, Math.min(circle.y, box.bottom));
  const dx = circle.x - nearestX;
  const dy = circle.y - nearestY;
  return dx * dx + dy * dy < r * r;
}

export const LABEL_VIEWPORT_MARGIN_PX = 8;

/**
 * Clamps a projected label anchor so its rendered bounding box stays fully inside
 * `[marginX, viewportWidth - marginX]` horizontally and `[marginY, viewportHeight - marginY]`
 * vertically (e.g. prevents Saturn's label near the left edge from clipping to "urn").
 */
export function clampLabelAnchorToViewport({
  x,
  y,
  width,
  height,
  anchorX = 0.5,
  anchorY = 1.0,
  viewportWidth,
  viewportHeight,
  marginX = LABEL_VIEWPORT_MARGIN_PX,
  marginY = LABEL_VIEWPORT_MARGIN_PX,
}: {
  x: number;
  y: number;
  width: number;
  height: number;
  anchorX?: number;
  anchorY?: number;
  viewportWidth: number;
  viewportHeight: number;
  marginX?: number;
  marginY?: number;
}): { x: number; y: number } {
  let clampedX = x;
  let clampedY = y;

  if (Number.isFinite(viewportWidth) && viewportWidth > 0) {
    const minX = marginX + width * anchorX;
    const maxX = viewportWidth - marginX - width * (1 - anchorX);
    if (minX <= maxX) {
      clampedX = Math.max(minX, Math.min(maxX, x));
    } else {
      clampedX = viewportWidth * 0.5;
    }
  }

  if (Number.isFinite(viewportHeight) && viewportHeight > 0) {
    const minY = marginY + height * anchorY;
    const maxY = viewportHeight - marginY - height * (1 - anchorY);
    if (minY <= maxY) {
      clampedY = Math.max(minY, Math.min(maxY, y));
    } else {
      clampedY = viewportHeight * 0.5;
    }
  }

  return { x: clampedX, y: clampedY };
}

/** Anchor X that keeps a directly positioned badge inside the screen. */
export function clampLabelX(x: number, width: number, viewportWidth: number, anchorX = 0.5): number {
  return clampLabelAnchorToViewport({ x, y: 0, width, height: 0, anchorX, viewportWidth, viewportHeight: 0 }).x;
}

type ScreenSegment = [{ x: number; y: number }, { x: number; y: number }];

/** The drawn part of a label's leader line: from the nearest point of its box to the planet. */
function leaderSegment(planet: { x: number; y: number }, box: ScreenBox): ScreenSegment | null {
  const line = computeLabelLeaderLine(planet, box);
  return line ? [{ x: box.left + line.left, y: box.top + line.top }, planet] : null;
}

function segmentCrossesBox([a, b]: ScreenSegment, box: ScreenBox): boolean {
  let from = 0;
  let to = 1;
  for (const [start, delta, min, max] of [
    [a.x, b.x - a.x, box.left, box.right],
    [a.y, b.y - a.y, box.top, box.bottom],
  ]) {
    if (delta === 0) {
      if (start <= min || start >= max) return false;
      continue;
    }
    const t1 = (min - start) / delta;
    const t2 = (max - start) / delta;
    from = Math.max(from, Math.min(t1, t2));
    to = Math.min(to, Math.max(t1, t2));
    if (from >= to) return false;
  }
  return true;
}

function segmentsCross([a, b]: ScreenSegment, [c, d]: ScreenSegment): boolean {
  const side = (o: { x: number; y: number }, p: { x: number; y: number }, q: { x: number; y: number }) =>
    (p.x - o.x) * (q.y - o.y) - (p.y - o.y) * (q.x - o.x);
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
}

/** A line may reach a planet inside the glow, but never cuts further in than the planet itself. */
function segmentCrossesCircle([a, b]: ScreenSegment, circle: ScreenKeepOutCircle): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((circle.x - a.x) * dx + (circle.y - a.y) * dy) / len2));
  const closest = Math.hypot(circle.x - a.x - t * dx, circle.y - a.y - t * dy);
  return closest < Math.min(circle.radius, Math.hypot(b.x - circle.x, b.y - circle.y) - 0.5);
}

function isBoxWithinViewport(
  box: ScreenBox,
  options: DeclutterOptions
): boolean {
  const vw = options.viewportWidth;
  const vh = options.viewportHeight;
  if (typeof vw !== 'number' || typeof vh !== 'number') return true;
  const mx = options.marginX ?? LABEL_VIEWPORT_MARGIN_PX;
  const mt = options.marginTop ?? 42;
  const mb = options.marginBottom ?? 48;
  return (
    box.left >= mx &&
    box.right <= vw - mx &&
    box.top >= mt &&
    box.bottom <= vh - mb
  );
}

/**
 * Parses a `--hud-top` / `--hud-bottom` CSS variable pixel value safely.
 */
export function parseHudBarZonePx(
  raw: string | null | undefined,
  fallbackPx: number
): number {
  if (!raw) return fallbackPx;
  const parsed = Number.parseFloat(raw.trim());
  if (!Number.isFinite(parsed) || parsed < 0) return fallbackPx;
  return parsed;
}

/**
 * Returns true if a projected 3D label's Y coordinate or vertical bounding box
 * overlaps the top HUD bar (`[0, hudTopPx)`) or bottom HUD bar
 * (`(viewportHeight - hudBottomPx, viewportHeight]`).
 */
export function isScreenYInBarZone({
  y,
  boxTop,
  boxBottom,
  viewportHeight,
  hudTopPx,
  hudBottomPx,
}: {
  y: number;
  boxTop?: number;
  boxBottom?: number;
  viewportHeight: number;
  hudTopPx: number;
  hudBottomPx: number;
}): boolean {
  if (!Number.isFinite(viewportHeight) || viewportHeight <= 0) return false;
  const safeTop = Math.max(0, hudTopPx);
  const safeBottom = Math.max(0, hudBottomPx);
  const topVal = typeof boxTop === 'number' ? boxTop : y;
  const bottomVal = typeof boxBottom === 'number' ? boxBottom : y;
  return topVal < safeTop || bottomVal > viewportHeight - safeBottom;
}

/**
 * Opening-view label priority ordered by planet physical size:
 * Jupiter, Saturn, Uranus, Neptune, Earth, Venus, Mars, Mercury.
 * When inner planets crowd, they drop before outer gas/ice giants.
 */
export const PLANET_SIZE_LABEL_PRIORITY: Readonly<Record<string, number>> = {
  jupiter: 790,
  saturn: 785,
  uranus: 780,
  neptune: 775,
  earth: 770,
  venus: 765,
  mars: 760,
  mercury: 755,
};

/** Phone screens are narrow, so a crowded planet name steps up or down instead of hiding. */
export const PHONE_PLANET_LABEL_FALLBACK_OFFSETS: readonly number[] = [
  30, -30, 58, -58, 86, -86, 114, -114,
];

/** Planets whose orbits sit inside or next to the Sun's glow on a phone opening view. */
export const INNER_PLANET_IDS: readonly string[] = ['mercury', 'venus', 'earth', 'mars'];
/** Sun glow keep-out radius, in Sun radii (the inner corona sprite). */
export const SUN_GLOW_KEEPOUT_STAR_RADII = 2.2;
/** Clear space kept between planet names on phones. */
export const PHONE_PLANET_LABEL_CLEARANCE_PX = 10;
/** Upright phones: the Sun's name keeps this far from every planet's disc. */
export const PHONE_PLANET_DISC_GAP_PX = 24;
/** The Sun's name never starts further than this from the Sun's centre. */
const SUN_NAME_MAX_GAP_PX = 50;
/** Distance between the Sun name's spots on one side; coarse, so retries stay cheap. */
const SUN_NAME_STEP_PX = 4;
/** Leader lines are never longer than this on a sideways screen. */
const SIDEWAYS_LEADER_MAX_PX = 150;
/** Upright phones are narrower, so a moved name stays closer still. The drawn line stops 3 px short: 89 px. */
const UPRIGHT_LEADER_MAX_PX = 92;
/** A name whose centre is this close to its planet still reads as near it. */
const LEADER_NEAR_PX = 165;
/** A label closer than this to its planet needs no leader line. */
const LEADER_LINE_MIN_PX = 12;

/**
 * Candidate label positions (bottom-centre anchors) pushed outward from the Sun along the
 * Sun → planet direction, fanning sideways and further out as the near spots fill up.
 */
export function computeOutwardLabelSpots({
  sun,
  planet,
  width,
  height,
  glowRadiusPx,
}: {
  sun: { x: number; y: number };
  planet: { x: number; y: number };
  width: number;
  height: number;
  glowRadiusPx: number;
}): Array<{ x: number; y: number }> {
  const base = Math.atan2(planet.y - sun.y, planet.x - sun.x);
  const planetDist = Math.hypot(planet.x - sun.x, planet.y - sun.y);
  const spots: Array<{ x: number; y: number }> = [];
  for (const gap of [8, 24, 42, 62, 84]) {
    for (const turnDeg of [0, 30, -30, 60, -60, 90, -90, 125, -125, 180]) {
      const a = base + (turnDeg * Math.PI) / 180;
      const ux = Math.cos(a);
      const uy = Math.sin(a);
      const halfAlong = Math.abs(ux) * (width / 2) + Math.abs(uy) * (height / 2);
      const dist = Math.max(glowRadiusPx, planetDist) + gap + halfAlong;
      spots.push({ x: sun.x + ux * dist, y: sun.y + uy * dist + height / 2 });
    }
  }
  // Nearest to the planet first, so a label never jumps across the Sun while a closer spot is free.
  const toPlanet = (s: { x: number; y: number }) => Math.hypot(s.x - planet.x, s.y - height / 2 - planet.y);
  return spots.sort((a, b) => toPlanet(a) - toPlanet(b));
}

/** On-screen radius of a sphere in CSS pixels; 0 when the camera is inside it. `projectionY` is `camera.projectionMatrix.elements[5]`. */
export function computeSphereScreenRadiusPx(
  radius: number,
  distance: number,
  projectionY: number,
  viewportHeight: number
): number {
  if (distance <= radius) return 0;
  return (radius / Math.sqrt(distance * distance - radius * radius)) * projectionY * (viewportHeight / 2);
}

/**
 * Other places for a heliosphere tag (anchored at its centre): above and below its shell, held on screen.
 */
export function computeHeliosphereTagSpots({
  x,
  y,
  width,
  viewportWidth,
}: {
  x: number;
  y: number;
  width: number;
  viewportWidth: number;
}): Array<{ x: number; y: number }> {
  const half = width / 2 + LABEL_VIEWPORT_MARGIN_PX + 4;
  const onScreenX = Math.max(half, Math.min(x, viewportWidth - half));
  return [0, -30, 30, -60, 60, -90, 90, -120, 120, -150, 150].map((dy) => ({ x: onScreenX, y: y + dy }));
}

/**
 * Leader line from a label box to its planet, in the box's own coordinates.
 * Null when the label already sits next to the planet.
 */
export function computeLabelLeaderLine(
  planet: { x: number; y: number },
  box: ScreenBox
): { left: number; top: number; lengthPx: number; angleDeg: number } | null {
  const x = Math.max(box.left, Math.min(planet.x, box.right));
  const y = Math.max(box.top, Math.min(planet.y, box.bottom));
  const lengthPx = Math.hypot(planet.x - x, planet.y - y);
  if (lengthPx < LEADER_LINE_MIN_PX) return null;
  return {
    left: x - box.left,
    top: y - box.top,
    lengthPx: lengthPx - 3,
    angleDeg: (Math.atan2(planet.y - y, planet.x - x) * 180) / Math.PI,
  };
}

/**
 * Phone opening view: where else a planet's name may go when its own spot is taken,
 * and whether it then draws a leader line (`leaderTo`).
 */
export function applyPhonePlanetLabelRules(
  candidate: DeclutterLabelCandidate,
  {
    bodyId,
    dot,
    sunGlow,
    isFocused = false,
  }: { bodyId: string; dot: { x: number; y: number }; sunGlow: ScreenKeepOutCircle; isFocused?: boolean }
): void {
  // A focused outer planet fills the screen, so a line to its centre would cross its face.
  if (!isFocused || INNER_PLANET_IDS.includes(bodyId)) candidate.leaderTo = dot;
  // Outward spots: the first fallback for inner planets, the last resort for outer ones.
  candidate.fallbackPositions = computeOutwardLabelSpots({
    sun: sunGlow,
    planet: dot,
    width: candidate.width,
    height: candidate.height,
    glowRadiusPx: sunGlow.radius,
  });
}

/**
 * Phones, upright or sideways: the Sun's name sits just outside the glow, directly above the Sun, or else
 * below, left or right of it, well clear of every planet's disc, so it can only belong to the Sun.
 */
export function applyPhoneStarLabelRules(
  candidate: DeclutterLabelCandidate,
  { sunGlow }: { sunGlow: ScreenKeepOutCircle }
): void {
  candidate.lineTo = { x: sunGlow.x, y: sunGlow.y };
  candidate.keepOutDisc = sunGlow;
  candidate.planetGapPx = PHONE_PLANET_DISC_GAP_PX;
  const { width, height, anchorX = 0.5, anchorY = 1.0 } = candidate;
  // Half a pixel past the glow's padding, so rounding never counts as an overlap
  const out = sunGlow.radius + 4.5;
  // Above, below, left, right. Each side is tried from the glow outwards before the next one.
  candidate.onlySpots = [
    [0, -1],
    [0, 1],
    [-1, 0],
    [1, 0],
  ].flatMap(([ux, uy]) => {
    const half = ux ? width / 2 : height / 2;
    const spots: Array<{ x: number; y: number }> = [];
    for (let gap = out; gap <= SUN_NAME_MAX_GAP_PX; gap += SUN_NAME_STEP_PX) {
      spots.push({
        x: sunGlow.x + ux * (gap + half) + (anchorX - 0.5) * width,
        y: sunGlow.y + uy * (gap + half) + (anchorY - 0.5) * height,
      });
    }
    return spots;
  });
}

export function getPlanetLabelPriority(bodyId: string, isFocused: boolean): number {
  if (isFocused) return 1000;
  return PLANET_SIZE_LABEL_PRIORITY[bodyId.toLowerCase()] ?? 750;
}

const isInnerLeader = (c: DeclutterLabelCandidate) =>
  Boolean(c.leaderTo) && INNER_PLANET_IDS.includes(c.id.slice('body:'.length));

/**
 * Greedily places screen-space labels in group & priority order:
 * 1. Pinned labels (`pinned: true`) first, never capped and never counting toward `maxVisible`.
 * 2. Remaining labels by descending `priority`, then ascending `distance`.
 *    Labels with `bypassCap: true` (such as spiral arm names) never count toward `maxVisible`.
 * Ensures no two visible labels overlap within `paddingPx` pixels.
 *
 * Returns a Map keyed by candidate `id` for O(1) lookup in the animation loop.
 */
export function declutterScreenLabels(
  candidates: readonly DeclutterLabelCandidate[],
  options: DeclutterOptions = {}
): Map<string, DeclutterPlacement> {
  let placements = layoutLabels(candidates, options);

  // A name with fixed spots picks first. If that leaves a planet's name hidden, it moves on to its next spot.
  const fixed = candidates.find((c) => c.onlySpots);
  const allShown = (p: Map<string, DeclutterPlacement>) =>
    candidates.every((c) => !(c.leaderTo || c.onlySpots) || p.get(c.id)?.visible);
  if (fixed?.onlySpots && !allShown(placements)) {
    // Its remembered spot would otherwise be tried ahead of the next one.
    const memory = options.memory && new Map(options.memory);
    memory?.delete(fixed.id);
    for (let i = 1; i < fixed.onlySpots.length; i++) {
      const moved = { ...fixed, onlySpots: fixed.onlySpots.slice(i) };
      const next = layoutLabels(candidates.map((c) => (c === fixed ? moved : c)), { ...options, memory });
      if (allShown(next)) {
        placements = next;
        break;
      }
    }
  }
  if (options.memory) rememberLabels(options.memory, candidates, placements, options.nowMs ?? 0);
  return placements;
}

/** One full layout. Reads the label memory but does not update it. */
function layoutLabels(
  candidates: readonly DeclutterLabelCandidate[],
  options: DeclutterOptions
): Map<string, DeclutterPlacement> {
  const first: string[] = [];
  const spotCache = new Map<string, LabelSpot[]>();
  let placements = placeLabels(candidates, options, first, spotCache);
  // A leader-line name with no clear spot (or the Sun's), or an inner planet's name pushed far
  // from its planet, goes first and the layout is redone. The best layout seen is kept.
  const isHidden = (c: DeclutterLabelCandidate) =>
    Boolean(c.leaderTo || c.ignoreKeepOutCircles) && !placements.get(c.id)?.visible;
  const isPushedFar = (c: DeclutterLabelCandidate) => {
    const box = placements.get(c.id)?.box;
    if (!box || !isInnerLeader(c) || !c.leaderTo) return false;
    return Math.hypot((box.left + box.right) / 2 - c.leaderTo.x, (box.top + box.bottom) / 2 - c.leaderTo.y) >= LEADER_NEAR_PX;
  };
  // With a line cap a name may have to hide, so hiding a more important one costs more.
  const hiddenCost = (c: DeclutterLabelCandidate) => (options.leaderMaxPx ? 100 + c.priority / 100 : 100);
  let best = { placements, first: [...first], score: Infinity };
  for (let retry = 0; retry <= candidates.length; retry++) {
    const score =
      candidates.filter(isHidden).reduce((sum, c) => sum + hiddenCost(c), 0) + candidates.filter(isPushedFar).length;
    if (score < best.score) best = { placements, first: [...first], score };
    const stuck =
      candidates.find((c) => isHidden(c) && first[0] !== c.id) ??
      candidates.find((c) => isPushedFar(c) && first[0] !== c.id);
    if (!stuck) break;
    if (first.includes(stuck.id)) first.splice(first.indexOf(stuck.id), 1);
    first.unshift(stuck.id);
    placements = placeLabels(candidates, options, first, spotCache);
  }
  placements = best.placements;
  // Still hidden: only that name's line may cross another line, so the name shows.
  const mayCross = new Set<string>();
  for (;;) {
    const hidden = candidates.find((c) => c.leaderTo && !mayCross.has(c.id) && !placements.get(c.id)?.visible);
    if (!hidden) break;
    mayCross.add(hidden.id);
    placements = placeLabels(candidates, options, best.first, spotCache, mayCross);
  }
  // Short lines leave fewer spots. A name that still has none picks before the others.
  const order = [...best.first];
  const hiddenTotal = () => candidates.filter(isHidden).reduce((sum, c) => sum + hiddenCost(c), 0);
  let kept = { placements, cost: hiddenTotal() };
  for (let retry = 0; retry < candidates.length; retry++) {
    const hidden = candidates.find((c) => c.leaderTo && !placements.get(c.id)?.visible && order[0] !== c.id);
    if (!hidden) break;
    if (order.includes(hidden.id)) order.splice(order.indexOf(hidden.id), 1);
    order.unshift(hidden.id);
    placements = placeLabels(candidates, options, order, spotCache, mayCross);
    if (hiddenTotal() < kept.cost) kept = { placements, cost: hiddenTotal() };
  }
  if (options.leaderMaxPx && kept.cost < hiddenTotal()) placements = kept.placements;
  return placements;
}

function rememberLabels(
  memory: LabelMemory,
  candidates: readonly DeclutterLabelCandidate[],
  placements: ReadonlyMap<string, DeclutterPlacement>,
  nowMs: number
): void {
  const shown = new Set<string>();
  for (const c of candidates) {
    const p = placements.get(c.id);
    if (!isRemembered(c.id) || !p?.visible || !p.box) continue;
    shown.add(c.id);
    const ref = memoryRef(c);
    const side = labelSide(ref, p.box);
    const last = memory.get(c.id);
    memory.set(c.id, {
      dx: p.x - ref.x,
      dy: p.y - ref.y,
      side,
      shown: true,
      box: p.box,
      switchedAt: last && last.side !== side ? nowMs : last?.switchedAt ?? -Infinity,
      returnedAt: last && !last.shown ? nowMs : last?.returnedAt ?? -Infinity,
      hiddenAt: last?.hiddenAt ?? -Infinity,
    });
  }
  // Hidden by the layout, or left out of it (a moon behind its planet)
  for (const [id, last] of memory) {
    if (shown.has(id) || !last.shown) continue;
    last.shown = false;
    last.hiddenAt = nowMs;
  }
}

type LabelSpot = { x: number; y: number; offsetY: number; isFallback: boolean };

function placeLabels(
  candidates: readonly DeclutterLabelCandidate[],
  options: DeclutterOptions,
  first: readonly string[],
  spotCache: Map<string, LabelSpot[]>,
  mayCross: ReadonlySet<string> = new Set()
): Map<string, DeclutterPlacement> {
  const paddingPx = options.paddingPx ?? 4;
  const maxVisible = options.maxVisible;
  const result = new Map<string, DeclutterPlacement>();

  if (candidates.length === 0) return result;
  const sideways = (options.viewportWidth ?? 0) > (options.viewportHeight ?? 0);
  const leaderMaxPx = Math.min(
    sideways ? SIDEWAYS_LEADER_MAX_PX : UPRIGHT_LEADER_MAX_PX,
    options.leaderMaxPx ?? Infinity
  );

  // Inner-planet names have the fewest clear spots, so they go ahead of the other planets.
  const placeOrder = (c: DeclutterLabelCandidate) => {
    // A name with a fixed set of spots picks before any other, retries included.
    if (c.onlySpots) return 1000;
    if (first.includes(c.id)) return 999 - first.indexOf(c.id);
    return isInnerLeader(c)
      ? Math.max(c.priority, 795 + c.priority / 1000)
      : c.priority;
  };

  // Sort a shallow copy: pinned first, then descending priority, then ascending camera distance
  const sorted = candidates.slice().sort((a, b) => {
    const aPinned = a.pinned ? 1 : 0;
    const bPinned = b.pinned ? 1 : 0;
    if (bPinned !== aPinned) return bPinned - aPinned;
    if (placeOrder(b) !== placeOrder(a)) return placeOrder(b) - placeOrder(a);
    // Names already showing go first, and their order ignores distance, which changes as moons orbit.
    const aShown = options.memory?.get(a.id)?.shown ? 1 : 0;
    const bShown = options.memory?.get(b.id)?.shown ? 1 : 0;
    if (bShown !== aShown) return bShown - aShown;
    if (!aShown && a.distance !== b.distance) return a.distance - b.distance;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });

  const placedBoxes: ScreenBox[] = [];
  const placedIds: string[] = [];
  const placedLeaders: ScreenSegment[] = [];
  // No name may sit on another planet's dot, or that planet's line could not reach it.
  // Outer planets are covered by `planetDiscs`; reserving their dots too would push inner names further out.
  const leaderDots = candidates.flatMap((c) =>
    c.leaderTo ? [{ id: c.id, ...c.leaderTo }] : []
  );
  const planetClearance = Math.max(paddingPx, options.planetLabelClearancePx ?? 0);
  const craftBodyClearance = Math.max(paddingPx, options.craftBodyClearancePx ?? 0);
  const craftMoonClearance = Math.max(
    paddingPx,
    options.craftMoonClearancePx ?? options.craftBodyClearancePx ?? 0
  );
  let nonBypassCount = 0;
  let placedCraftCount = 0;

  for (let i = 0; i < sorted.length; i++) {
    const c = sorted[i];
    const ax = c.anchorX ?? 0.5;
    const ay = c.anchorY ?? 1.0;
    const skipsCap = Boolean(c.pinned || c.bypassCap);
    const cIsCraftCap = c.id.startsWith('nasa:');

    if (
      cIsCraftCap &&
      !c.pinned &&
      typeof options.maxCraftLabels === 'number' &&
      placedCraftCount >= options.maxCraftLabels
    ) {
      result.set(c.id, {
        id: c.id,
        visible: false,
        x: c.x,
        y: c.y,
        offsetY: 0,
        box: null,
      });
      continue;
    }

    if (
      !skipsCap &&
      typeof maxVisible === 'number' &&
      nonBypassCount >= maxVisible
    ) {
      result.set(c.id, {
        id: c.id,
        visible: false,
        x: c.x,
        y: c.y,
        offsetY: 0,
        box: null,
      });
      continue;
    }

    const shouldClampToViewport =
      (options.clampAllLabels || c.id.startsWith('body:') || c.id.startsWith('nasa:')) &&
      typeof options.viewportWidth === 'number' &&
      typeof options.viewportHeight === 'number';
    const clampedPrimary = shouldClampToViewport
      ? clampLabelAnchorToViewport({
          x: c.x,
          y: c.y,
          width: c.width,
          height: c.height,
          anchorX: ax,
          anchorY: ay,
          viewportWidth: options.viewportWidth!,
          viewportHeight: options.viewportHeight!,
          marginX: options.marginX ?? LABEL_VIEWPORT_MARGIN_PX,
          marginY: LABEL_VIEWPORT_MARGIN_PX,
        })
      : { x: c.x, y: c.y };

    // A name's spots depend only on the name, so every retry of one layout shares them.
    const key = mayCross.has(c.id) ? `${c.id}+` : c.id;
    let spots = spotCache.get(key);
    const disc = c.keepOutDisc;
    const dot = c.leaderTo ?? c.lineTo;
    if (!spots && c.onlySpots) {
      spots = c.onlySpots.map((s) => ({ x: s.x, y: s.y, offsetY: s.y - c.y, isFallback: true }));
      spotCache.set(key, spots);
    }
    if (!spots) {
      spots = [
        { x: clampedPrimary.x, y: clampedPrimary.y, offsetY: clampedPrimary.y - c.y, isFallback: false },
      ];
      if (c.fallbackOffsetY && c.fallbackOffsetY.length > 0) {
        for (let oi = 0; oi < c.fallbackOffsetY.length; oi++) {
          const dy = c.fallbackOffsetY[oi];
          spots.push({ x: c.x, y: c.y + dy, offsetY: dy, isFallback: true });
        }
      }
      if (c.fallbackPositions && c.fallbackPositions.length > 0) {
        for (let pi = 0; pi < c.fallbackPositions.length; pi++) {
          const fp = c.fallbackPositions[pi];
          spots.push({ x: fp.x, y: fp.y, offsetY: fp.y - c.y, isFallback: true });
        }
      }

      if (disc) {
        for (const s of computeOutwardLabelSpots({
          sun: disc,
          planet: c,
          width: c.width,
          height: c.height,
          glowRadiusPx: disc.radius,
        })) {
          spots.push({ x: s.x, y: s.y, offsetY: s.y - c.y, isFallback: true });
        }
      }

      // Labels with a leader line take the spot with the shortest line first.
      if (dot) {
        // Spots ringing the planet itself, so a crowded name finds a short, clear line.
        // A stuck name searches a finer ring.
        const dense = mayCross.has(c.id);
        for (const gap of dense ? [4, 9, 14, 20, 26, 33, 40, 48, 56, 65, 74, 85, 96, 108, 120, 134, 148] : [4, 14, 26, 40, 56, 74, 96, 120, 148]) {
          for (let deg = 0; deg < 360; deg += dense ? 3 : 10) {
            const ux = Math.cos((deg * Math.PI) / 180);
            const uy = Math.sin((deg * Math.PI) / 180);
            const x = dot.x + ux * gap + ux * (c.width / 2) + (ax - 0.5) * c.width;
            const y = dot.y + uy * gap + uy * (c.height / 2) + (ay - 0.5) * c.height;
            spots.push({ x, y, offsetY: y - c.y, isFallback: true });
          }
        }
        // Spots that keep the name near its planet come before far ones with a shorter line.
        const isFar = (s: { x: number; y: number }) =>
          Math.hypot(s.x + (0.5 - ax) * c.width - dot.x, s.y + (0.5 - ay) * c.height - dot.y) >= LEADER_NEAR_PX;
        const ranked = spots.map((s) => ({
          s,
          far: Number(isFar(s)),
          line: computeLabelLeaderLine(dot, computeLabelBox(s.x, s.y, c.width, c.height, ax, ay))?.lengthPx ?? 0,
        }));
        ranked.sort((a, b) => a.far - b.far || a.line - b.line);
        spots = ranked.map((r) => r.s);
      }
      spotCache.set(key, spots);
    }

    const last = options.memory?.get(c.id);
    const nowMs = options.nowMs ?? 0;
    const waiting =
      last && !last.shown && (nowMs - last.returnedAt < LABEL_HOLD_MS || nowMs - last.hiddenAt < LABEL_FADE_MS);
    const lockedSide = last && nowMs - last.switchedAt < LABEL_HOLD_MS ? last.side : null;
    let tries = spots;
    if (waiting) tries = [];
    else if (last) {
      const ref = memoryRef(c);
      let x = ref.x + last.dx;
      let y = ref.y + last.dy;
      if (shouldClampToViewport) {
        ({ x, y } = clampLabelAnchorToViewport({
          x,
          y,
          width: c.width,
          height: c.height,
          anchorX: ax,
          anchorY: ay,
          viewportWidth: options.viewportWidth!,
          viewportHeight: options.viewportHeight!,
        }));
      }
      tries = [{ x, y, offsetY: y - c.y, isFallback: false }, ...spots];
    }

    let placed = false;
    for (let si = 0; si < tries.length; si++) {
      const spot = tries[si];
      const box = computeLabelBox(spot.x, spot.y, c.width, c.height, ax, ay);
      if (lockedSide && labelSide(memoryRef(c), box) !== lockedSide) continue;

      // For shifted/fallback placements, keep inside viewport bounds
      if (spot.isFallback && !isBoxWithinViewport(box, options)) {
        continue;
      }

      if (
        options.hideInBarZone &&
        typeof options.viewportHeight === 'number' &&
        isScreenYInBarZone({
          y: spot.y,
          boxTop: box.top,
          boxBottom: box.bottom,
          viewportHeight: options.viewportHeight,
          hudTopPx: options.hudTopPx ?? options.marginTop ?? 0,
          hudBottomPx: options.hudBottomPx ?? options.marginBottom ?? 0,
        })
      ) {
        continue;
      }

      let collides = disc ? boxOverlapsCircleWithPadding(box, disc, paddingPx) : false;
      if (!collides && (c.id.startsWith('body:') || c.id.startsWith('moon:'))) {
        collides = (options.planetDiscs ?? []).some(
          (other) => other.ownerId !== c.id && boxOverlapsCircleWithPadding(box, other, c.planetGapPx ?? 0)
        );
      }
      if (!c.ignoreKeepOutCircles && options.keepOutCircles && options.keepOutCircles.length > 0) {
        for (let k = 0; k < options.keepOutCircles.length; k++) {
          if (boxOverlapsCircleWithPadding(box, options.keepOutCircles[k], paddingPx)) {
            collides = true;
            break;
          }
        }
      }
      if (!collides && options.keepOutRects && options.keepOutRects.length > 0) {
        for (let r = 0; r < options.keepOutRects.length; r++) {
          if (boxesOverlapWithPadding(box, options.keepOutRects[r], paddingPx)) {
            collides = true;
            break;
          }
        }
      }
      const leader = dot ? leaderSegment(dot, box) : null;
      if (leader && Math.hypot(leader[1].x - leader[0].x, leader[1].y - leader[0].y) > leaderMaxPx) {
        continue;
      }
      if (!collides) {
        collides = leaderDots.some(
          (d) =>
            d.id !== c.id &&
            d.x > box.left - 3 && d.x < box.right + 3 && d.y > box.top - 3 && d.y < box.bottom + 3
        );
      }
      if (!collides) {
        collides =
          placedLeaders.some((other) => segmentCrossesBox(other, box)) ||
          (leader !== null &&
            (placedBoxes.some((other) => segmentCrossesBox(leader, other)) ||
              (!mayCross.has(c.id) && placedLeaders.some((other) => segmentsCross(leader, other))) ||
              (!c.ignoreKeepOutCircles &&
                (options.keepOutCircles ?? []).some((circle) => segmentCrossesCircle(leader, circle)))));
      }
      if (!collides) {
        const cIsPlanet = c.id.startsWith('body:');
        const cIsMoon = c.id.startsWith('moon:');
        const cIsCraft = c.id.startsWith('nasa:');
        for (let j = 0; j < placedBoxes.length; j++) {
          const otherId = placedIds[j];
          const otherIsPlanet = otherId.startsWith('body:');
          const otherIsMoon = otherId.startsWith('moon:');
          const otherIsCraft = otherId.startsWith('nasa:');
          const pad =
            cIsPlanet && options.planetLabelClearancePx && otherIsPlanet
              ? planetClearance
              : (cIsCraft && otherIsPlanet) || (cIsPlanet && otherIsCraft)
                ? craftBodyClearance
                : (cIsCraft && otherIsMoon) || (cIsMoon && otherIsCraft)
                  ? craftMoonClearance
                  : paddingPx;
          if (boxesOverlapWithPadding(box, placedBoxes[j], pad)) {
            collides = true;
            break;
          }
        }
      }

      if (!collides) {
        placedBoxes.push(box);
        placedIds.push(c.id);
        if (leader) placedLeaders.push(leader);
        if (!skipsCap) {
          nonBypassCount++;
        }
        if (cIsCraftCap) {
          placedCraftCount++;
        }
        result.set(c.id, {
          id: c.id,
          visible: true,
          x: spot.x,
          y: spot.y,
          offsetY: spot.offsetY,
          box,
          ...(mayCross.has(c.id) && { mayCrossLines: true }),
        });
        placed = true;
        break;
      }
    }

    if (!placed) {
      result.set(c.id, {
        id: c.id,
        visible: false,
        x: c.x,
        y: c.y,
        offsetY: 0,
        box: null,
      });
    }
  }

  return result;
}

/**
 * Reads and caches an HTML element's intrinsic layout box once without calling
 * `getBoundingClientRect()` on every animation frame.
 */
const measuredTextLength = new WeakMap<HTMLElement, number>();

export function getCachedLabelDimensions(
  el: HTMLElement,
  cache: WeakMap<HTMLElement, CachedLabelDimensions>,
  fallbackWidth: number,
  fallbackHeight: number
): CachedLabelDimensions {
  // A badge added later (Doppler speed, light delay) widens the name, so measure it again
  const textLength = el.textContent?.length ?? 0;
  const existing = cache.get(el);
  if (existing && (measuredTextLength.get(el) ?? textLength) === textLength) return existing;

  const w = el.offsetWidth;
  const h = el.offsetHeight;
  if (w > 4 && h > 4) {
    const dims = { width: w, height: h };
    cache.set(el, dims);
    measuredTextLength.set(el, textLength);
    return dims;
  }

  return { width: fallbackWidth, height: fallbackHeight };
}

/** Hides a floating name. `instant` skips the CSS fade, so it cannot linger on a card. */
export function hideLabel(el: { style: { opacity: string; transition: string } }, instant: boolean): void {
  if (instant) el.style.transition = 'none';
  el.style.opacity = '0';
}

/** True when a DOM change added or removed a card or sheet that names must avoid. */
export function mutationsTouchKeepOut(records: readonly MutationRecord[], selector: string): boolean {
  const touches = (node: Node) =>
    node.nodeType === 1 &&
    ((node as Element).matches(selector) || (node as Element).querySelector(selector) !== null);
  return records.some(
    (r) => Array.from(r.addedNodes).some(touches) || Array.from(r.removedNodes).some(touches)
  );
}
