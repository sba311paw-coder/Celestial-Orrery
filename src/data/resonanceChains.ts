import {
  detectSystemResonances,
  getResonanceHarmonicStyle,
  OrbitalResonance,
  ResonanceHarmonicStyle,
  shortResonanceBodyName,
} from './resonances';
import { CelestialBodyData, StarSystemData } from './systems';

export type ResonanceChainFilterMode = 'all' | 'chain-adjacent' | 'first-order';

export interface ResonanceChainLink {
  id: string;
  resonance: OrbitalResonance;
  style: ResonanceHarmonicStyle;
  innerId: string;
  outerId: string;
  innerName: string;
  outerName: string;
  innerColor: string;
  outerColor: string;
  ratioLabel: string;
  p: number;
  q: number;
  order: number;
  actualRatio: number;
  deviationPct: number;
  isAdjacent: boolean;
  /** Synodic period between consecutive conjunctions in Earth days */
  synodicPeriodDays: number;
  /** Visual dash sizing tuned to harmonic ratio so 2:1 / 3:2 / 4:3 read distinctly */
  dashSize: number;
  gapSize: number;
  /** Flow speed along the dynamic dashed line (world units / sec) */
  dashFlowSpeed: number;
  /** Chain ID this link belongs to (adjacent-link connected component), or null for cross-links */
  chainId: string | null;
  /** Position index within its chain (0-based), or -1 if non-adjacent cross-link */
  chainOrderIndex: number;
  /** Plain-language explanation of why this resonant lock stabilizes the pair */
  stabilityInsight: string;
}

export interface LaplaceTripletInfo {
  id: string;
  bodyIds: [string, string, string];
  bodyNames: [string, string, string];
  ratiosLabel: string;
  /** Integer Laplace relation label, e.g. "3n_d − 5n_e + 2n_f ≈ 0" */
  relationFormula: string;
  /** Normalized residual of the 3-body frequency combination (smaller = tighter 3-body lock) */
  residualPct: number;
}

export interface ResonanceChainGroup {
  id: string;
  label: string;
  bodyIds: string[];
  bodyNames: string[];
  bodyColors: string[];
  links: ResonanceChainLink[];
  laplaceTriplets: LaplaceTripletInfo[];
  /** Composite 0–100 stability score reflecting lock precision, first-order strength, and chain continuity */
  stabilityScore: number;
  stabilitySummary: string;
  ratioChainString: string;
}

export interface SystemResonanceChainAnalysis {
  systemId: string;
  systemName: string;
  chains: ResonanceChainGroup[];
  allLinks: ResonanceChainLink[];
  adjacentLinks: ResonanceChainLink[];
  crossLinks: ResonanceChainLink[];
  laplaceTriplets: LaplaceTripletInfo[];
  overallStabilityScore: number;
  hasMultiPlanetChain: boolean;
  summaryText: string;
}

function computeSynodicPeriodDays(pInnerDays: number, pOuterDays: number): number {
  if (pInnerDays <= 0 || pOuterDays <= 0) return 0;
  const diff = Math.abs(1 / pInnerDays - 1 / pOuterDays);
  if (diff <= 1e-9) return Infinity;
  return 1 / diff;
}

function computeDashStyleForHarmonic(p: number, q: number): {
  dashSize: number;
  gapSize: number;
  dashFlowSpeed: number;
} {
  const order = Math.max(1, Math.abs(p - q));
  if (p === 2 && q === 1) {
    return { dashSize: 1.15, gapSize: 0.65, dashFlowSpeed: 2.1 };
  }
  if (p === 3 && q === 2) {
    return { dashSize: 0.88, gapSize: 0.54, dashFlowSpeed: 2.55 };
  }
  if (order === 1) {
    return { dashSize: 0.72, gapSize: 0.46, dashFlowSpeed: 2.85 };
  }
  if (order === 2) {
    return { dashSize: 0.62, gapSize: 0.62, dashFlowSpeed: 1.85 };
  }
  return { dashSize: 0.5, gapSize: 0.58, dashFlowSpeed: 1.65 };
}

function buildLinkStabilityInsight(
  res: OrbitalResonance,
  style: ResonanceHarmonicStyle,
  synodicDays: number
): string {
  const innerShort = shortResonanceBodyName(res.innerBody.name);
  const outerShort = shortResonanceBodyName(res.outerBody.name);
  const synodicStr =
    synodicDays >= 365
      ? `${(synodicDays / 365.25).toFixed(1)} yr`
      : `${synodicDays.toFixed(1)} d`;

  if (res.p - res.q === 1) {
    return (
      `First-order ${res.ratioLabel} mean-motion resonance: ${innerShort} completes ${res.p} orbits ` +
      `for every ${res.q} of ${outerShort} (Δ${res.deviationPct.toFixed(2)}%). Repeating conjunctions every ` +
      `${synodicStr} lock their orbital phase so close encounters stay synchronized rather than scattering.`
    );
  }
  return (
    `Order-${res.p - res.q} ${res.ratioLabel} harmonic lock between ${innerShort} and ${outerShort} ` +
    `(Δ${res.deviationPct.toFixed(2)}%, ${style.stabilityLabel.toLowerCase()}). Conjunctions repeat every ` +
    `${synodicStr}, exchanging regular angular-momentum nudges that pace both orbits.`
  );
}

/**
 * Evaluates a 3-body Laplace frequency lock across two consecutive adjacent resonant links
 * (A -> B with p1:q1 and B -> C with p2:q2):
 *   q1*p2 * n_A  -  (p1*p2 + q1*q2)? Actually exact zero-mean relation for n_A/n_B = p1/q1, n_B/n_C = p2/q2:
 *   c1 * n_A - (c1 + c3) * n_B + c3 * n_C ≈ 0, where c1/c3 = (p2 - q2)*q1 / ((p1 - q1)*p2) -> simplified small integers!
 */
function computeLaplaceTriplet(
  link1: ResonanceChainLink,
  link2: ResonanceChainLink
): LaplaceTripletInfo {
  const bA = link1.resonance.innerBody;
  const bB = link1.resonance.outerBody;
  const bC = link2.resonance.outerBody;

  const nA = 1 / Math.max(1e-6, bA.orbitalPeriodDays);
  const nB = 1 / Math.max(1e-6, bB.orbitalPeriodDays);
  const nC = 1 / Math.max(1e-6, bC.orbitalPeriodDays);

  // Find smallest positive integers (k1, k3) with k2 = k1 + k3 minimizing |k1*nA - k2*nB + k3*nC| / nB
  let bestK1 = 1;
  let bestK3 = 1;
  let bestResidual = Infinity;

  for (let k1 = 1; k1 <= 5; k1++) {
    for (let k3 = 1; k3 <= 5; k3++) {
      const k2 = k1 + k3;
      const residual = Math.abs(k1 * nA - k2 * nB + k3 * nC) / nB;
      if (residual < bestResidual) {
        bestResidual = residual;
        bestK1 = k1;
        bestK3 = k3;
      }
    }
  }

  const bestK2 = bestK1 + bestK3;
  const n1 = shortResonanceBodyName(bA.name);
  const n2 = shortResonanceBodyName(bB.name);
  const n3 = shortResonanceBodyName(bC.name);

  return {
    id: `laplace-${bA.id}-${bB.id}-${bC.id}`,
    bodyIds: [bA.id, bB.id, bC.id],
    bodyNames: [n1, n2, n3],
    ratiosLabel: `${link1.ratioLabel} → ${link2.ratioLabel}`,
    relationFormula: `${bestK1}n(${n1}) − ${bestK2}n(${n2}) + ${bestK3}n(${n3}) ≈ 0`,
    residualPct: bestResidual * 100,
  };
}

function computeChainStabilityScore(links: ResonanceChainLink[]): number {
  if (links.length === 0) return 0;
  let sumLinkScore = 0;
  for (const link of links) {
    // Tighter deviation => higher lock score (0..1)
    const precisionFactor = Math.max(0.25, 1 - link.deviationPct / 2.6);
    // First-order resonances (2:1, 3:2, 4:3) have strongest stabilizing phase-libration wells
    const orderFactor = link.order === 1 ? 1.0 : link.order === 2 ? 0.86 : 0.76;
    sumLinkScore += precisionFactor * orderFactor;
  }
  const avgLink = sumLinkScore / links.length;
  // Multi-planet chains (3+ bodies linked) get a structural phase-locking resilience bonus
  const chainContinuityBonus = Math.min(0.14, Math.max(0, links.length - 1) * 0.035);
  return Math.round(Math.min(99, Math.max(35, (avgLink * 0.88 + chainContinuityBonus) * 100)));
}

/**
 * Analyzes a planetary system to detect connected multi-planet orbital resonance chains,
 * 3-body Laplace triplets, and stability metrics for the interactive 3D dashed-line overlay.
 */
export function buildSystemResonanceChains(
  system: StarSystemData,
  maxDeviationPct = 2.2
): SystemResonanceChainAnalysis {
  const sortedPlanets: CelestialBodyData[] = [...system.planets]
    .filter((p) => p.orbitalPeriodDays > 0)
    .sort((a, b) => a.orbitalPeriodDays - b.orbitalPeriodDays);

  const planetOrderIdx = new Map<string, number>();
  sortedPlanets.forEach((p, idx) => planetOrderIdx.set(p.id, idx));

  const detected = detectSystemResonances(system, maxDeviationPct);

  const allLinks: ResonanceChainLink[] = detected.map((res) => {
    const style = getResonanceHarmonicStyle(res.p, res.q, res.deviationPct);
    const synodicPeriodDays = computeSynodicPeriodDays(
      res.innerBody.orbitalPeriodDays,
      res.outerBody.orbitalPeriodDays
    );
    const dashSpec = computeDashStyleForHarmonic(res.p, res.q);
    return {
      id: res.id,
      resonance: res,
      style,
      innerId: res.innerBody.id,
      outerId: res.outerBody.id,
      innerName: shortResonanceBodyName(res.innerBody.name),
      outerName: shortResonanceBodyName(res.outerBody.name),
      innerColor: res.innerBody.swatchColor,
      outerColor: res.outerBody.swatchColor,
      ratioLabel: res.ratioLabel,
      p: res.p,
      q: res.q,
      order: Math.max(1, Math.abs(res.p - res.q)),
      actualRatio: res.actualRatio,
      deviationPct: res.deviationPct,
      isAdjacent: res.isAdjacent,
      synodicPeriodDays,
      dashSize: dashSpec.dashSize,
      gapSize: dashSpec.gapSize,
      dashFlowSpeed: dashSpec.dashFlowSpeed,
      chainId: null,
      chainOrderIndex: -1,
      stabilityInsight: buildLinkStabilityInsight(res, style, synodicPeriodDays),
    };
  });

  // Sort adjacent links strictly from innermost to outermost planet to assemble contiguous chains
  const adjacentLinks = allLinks
    .filter((l) => l.isAdjacent)
    .sort(
      (a, b) =>
        (planetOrderIdx.get(a.innerId) ?? 0) - (planetOrderIdx.get(b.innerId) ?? 0)
    );

  const crossLinks = allLinks.filter((l) => !l.isAdjacent);

  // Group consecutive adjacent links (where link[k].outerId === link[k+1].innerId) into chains
  const chains: ResonanceChainGroup[] = [];
  const allLaplaceTriplets: LaplaceTripletInfo[] = [];

  let currentLinks: ResonanceChainLink[] = [];
  const flushChain = () => {
    if (currentLinks.length === 0) return;
    const chainIdx = chains.length + 1;
    const chainId = `chain-${system.id}-${chainIdx}`;

    const bodyIds: string[] = [currentLinks[0].innerId];
    const bodyNames: string[] = [currentLinks[0].innerName];
    const bodyColors: string[] = [currentLinks[0].innerColor];

    currentLinks.forEach((link, idx) => {
      link.chainId = chainId;
      link.chainOrderIndex = idx;
      bodyIds.push(link.outerId);
      bodyNames.push(link.outerName);
      bodyColors.push(link.outerColor);
    });

    const laplaceTriplets: LaplaceTripletInfo[] = [];
    for (let i = 0; i < currentLinks.length - 1; i++) {
      const triplet = computeLaplaceTriplet(currentLinks[i], currentLinks[i + 1]);
      laplaceTriplets.push(triplet);
      allLaplaceTriplets.push(triplet);
    }

    const stabilityScore = computeChainStabilityScore(currentLinks);
    const ratioChainString = currentLinks.map((l) => l.ratioLabel).join(' · ');
    const planetCount = bodyIds.length;
    const label =
      planetCount >= 3
        ? `${planetCount}-Planet Resonant Chain`
        : `${bodyNames[0]}–${bodyNames[1]} Resonant Pair`;

    const stabilitySummary =
      planetCount >= 3
        ? `${planetCount} tightly packed worlds share ${currentLinks.length} consecutive harmonic locks ` +
          `(${ratioChainString}) with ${laplaceTriplets.length} three-body Laplace relation${laplaceTriplets.length === 1 ? '' : 's'}, ` +
          `synchronizing gravitational kicks to preserve long-term orbital stability.`
        : `${bodyNames[0]} and ${bodyNames[1]} orbit in a ${currentLinks[0].ratioLabel} harmonic lock ` +
          `(Δ${currentLinks[0].deviationPct.toFixed(2)}%), spacing conjunctions evenly around the star.`;

    chains.push({
      id: chainId,
      label,
      bodyIds,
      bodyNames,
      bodyColors,
      links: [...currentLinks],
      laplaceTriplets,
      stabilityScore,
      stabilitySummary,
      ratioChainString,
    });
    currentLinks = [];
  };

  for (const link of adjacentLinks) {
    if (
      currentLinks.length === 0 ||
      currentLinks[currentLinks.length - 1].outerId === link.innerId
    ) {
      currentLinks.push(link);
    } else {
      flushChain();
      currentLinks.push(link);
    }
  }
  flushChain();

  const hasMultiPlanetChain = chains.some((c) => c.bodyIds.length >= 3);
  const overallStabilityScore =
    chains.length > 0
      ? Math.max(...chains.map((c) => c.stabilityScore))
      : allLinks.length > 0
        ? computeChainStabilityScore(allLinks)
        : 0;

  let summaryText: string;
  if (hasMultiPlanetChain) {
    const longest = chains.reduce((best, cur) =>
      cur.bodyIds.length > best.bodyIds.length ? cur : best
    );
    summaryText = `${longest.bodyIds.length}-world continuous chain (${longest.ratioChainString}) stabilizing ${system.shortLabel}.`;
  } else if (allLinks.length > 0) {
    summaryText = `${allLinks.length} resonant harmonic link${allLinks.length === 1 ? '' : 's'} detected in ${system.shortLabel}.`;
  } else if (system.planets.length < 2) {
    summaryText = `${system.shortLabel} hosts a single known planet; switch to TRAPPIST-1 or Sol to explore multi-planet chains.`;
  } else {
    summaryText = `Orbits in ${system.shortLabel} are widely separated without tight low-order (≤${maxDeviationPct.toFixed(1)}%) resonant locks.`;
  }

  return {
    systemId: system.id,
    systemName: system.name,
    chains,
    allLinks,
    adjacentLinks,
    crossLinks,
    laplaceTriplets: allLaplaceTriplets,
    overallStabilityScore,
    hasMultiPlanetChain,
    summaryText,
  };
}

/**
 * Filters a system's resonance links by the active overlay filter mode.
 */
export function filterResonanceChainLinks(
  analysis: SystemResonanceChainAnalysis,
  filterMode: ResonanceChainFilterMode
): ResonanceChainLink[] {
  if (filterMode === 'chain-adjacent') {
    return analysis.adjacentLinks;
  }
  if (filterMode === 'first-order') {
    return analysis.allLinks.filter((l) => l.order === 1);
  }
  return analysis.allLinks;
}

/**
 * Evaluates a gentle, star-avoiding 3D quadratic control point for a resonance chain dashed link
 * that stays close to the orbital plane so multi-planet chains remain crisp and intuitive.
 */
export function computeChainLinkControlPoint(
  innerPos: { x: number; y: number; z: number },
  outerPos: { x: number; y: number; z: number },
  linkIndex: number,
  isAdjacent: boolean,
  out: { x: number; y: number; z: number }
): { x: number; y: number; z: number } {
  const rIn = Math.hypot(innerPos.x, innerPos.z);
  const rOut = Math.hypot(outerPos.x, outerPos.z);
  const safeRIn = Math.max(0.001, rIn);
  const safeROut = Math.max(0.001, rOut);

  const uInX = innerPos.x / safeRIn;
  const uInZ = innerPos.z / safeRIn;
  const uOutX = outerPos.x / safeROut;
  const uOutZ = outerPos.z / safeROut;

  let bisX = uInX + uOutX;
  let bisZ = uInZ + uOutZ;
  const bisLen = Math.hypot(bisX, bisZ);

  if (bisLen < 0.18) {
    // Planets nearly opposite across star: route dashed chain curve cleanly around the star
    const sideSign = linkIndex % 2 === 0 ? 1 : -1;
    bisX = -uInZ * sideSign;
    bisZ = uInX * sideSign;
  } else {
    bisX /= bisLen;
    bisZ /= bisLen;
  }

  const midR = (rIn + rOut) * 0.5;
  const rawMidX = (innerPos.x + outerPos.x) * 0.5;
  const rawMidZ = (innerPos.z + outerPos.z) * 0.5;
  const rawMidR = Math.hypot(rawMidX, rawMidZ);

  // Keep dashed connector outside the star clearance radius so it never pierces the star photosphere
  const minClearanceR = Math.max(Math.min(rIn, rOut) * 0.72, midR * 0.88);
  const targetR = Math.max(rawMidR, minClearanceR);

  // Blend smoothly from straight-chord midpoint (when close together) to star-avoiding bow (when across star)
  const cosSep = Math.max(-1, Math.min(1, uInX * uOutX + uInZ * uOutZ));
  const bowWeight = Math.max(0, Math.min(1, (0.55 - cosSep) / 1.35));

  const ctrlX = rawMidX * (1 - bowWeight) + bisX * targetR * bowWeight;
  const ctrlZ = rawMidZ * (1 - bowWeight) + bisZ * targetR * bowWeight;

  // Adjacent chain links ride low & taut near the orbital plane; non-adjacent cross-links arch slightly higher
  const chordDist = Math.hypot(outerPos.x - innerPos.x, outerPos.z - innerPos.z);
  const baseLift = isAdjacent
    ? Math.max(0.45, Math.min(3.8, chordDist * 0.065 + bowWeight * 1.4))
    : Math.max(1.8, Math.min(9.5, chordDist * 0.14 + (linkIndex % 3) * 0.7));

  out.x = ctrlX;
  out.y = (innerPos.y + outerPos.y) * 0.5 + baseLift;
  out.z = ctrlZ;
  return out;
}
