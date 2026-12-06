import { describe, expect, it } from 'vitest';
import {
  buildSystemResonanceChains,
  computeChainLinkControlPoint,
  filterResonanceChainLinks,
} from '../resonanceChains';
import { STAR_SYSTEMS } from '../systems';

function getSystemById(id: string) {
  const sys = STAR_SYSTEMS.find((s) => s.id === id);
  if (!sys) {
    throw new Error(`Expected star system "${id}" to exist in STAR_SYSTEMS`);
  }
  return sys;
}

describe('resonanceChains', () => {
  it('detects the continuous 7-planet resonance chain and Laplace triplets in TRAPPIST-1', () => {
    const trappist = getSystemById('trappist1');
    const analysis = buildSystemResonanceChains(trappist);

    expect(analysis.hasMultiPlanetChain).toBe(true);
    expect(analysis.chains.length).toBeGreaterThanOrEqual(1);

    const primaryChain = analysis.chains[0];
    expect(primaryChain.bodyIds).toHaveLength(7);
    expect(primaryChain.links).toHaveLength(6);
    expect(primaryChain.laplaceTriplets).toHaveLength(5);
    expect(primaryChain.ratioChainString).toContain('3:2');
    expect(primaryChain.stabilityScore).toBeGreaterThanOrEqual(70);
    expect(analysis.overallStabilityScore).toBeGreaterThanOrEqual(70);

    for (const triplet of primaryChain.laplaceTriplets) {
      expect(triplet.bodyIds).toHaveLength(3);
      expect(triplet.relationFormula).toContain('≈ 0');
      expect(triplet.residualPct).toBeGreaterThanOrEqual(0);
    }
  });

  it('detects Solar System harmonic locks with positive synodic periods and distinct dash cadences', () => {
    const solar = getSystemById('solar');
    const analysis = buildSystemResonanceChains(solar);

    const jupiterSaturn = analysis.allLinks.find(
      (l) => l.innerId === 'jupiter' && l.outerId === 'saturn'
    );
    const uranusNeptune = analysis.allLinks.find(
      (l) => l.innerId === 'uranus' && l.outerId === 'neptune'
    );

    expect(jupiterSaturn).toBeDefined();
    expect(jupiterSaturn?.ratioLabel).toBe('5:2');
    expect(jupiterSaturn?.synodicPeriodDays).toBeGreaterThan(5000);

    expect(uranusNeptune).toBeDefined();
    expect(uranusNeptune?.ratioLabel).toBe('2:1');
    expect(uranusNeptune?.order).toBe(1);
    expect(uranusNeptune?.synodicPeriodDays).toBeGreaterThan(10000);

    // 2:1 first-order lock uses a bolder dash cadence than higher-order 5:2 lock
    expect(uranusNeptune!.dashSize).toBeGreaterThan(jupiterSaturn!.dashSize);
  });

  it('filters links accurately for all, chain-adjacent, and first-order modes', () => {
    const trappist = getSystemById('trappist1');
    const analysis = buildSystemResonanceChains(trappist);

    const allLinks = filterResonanceChainLinks(analysis, 'all');
    const adjacentOnly = filterResonanceChainLinks(analysis, 'chain-adjacent');
    const firstOrderOnly = filterResonanceChainLinks(analysis, 'first-order');

    expect(allLinks.length).toBe(analysis.allLinks.length);
    expect(adjacentOnly.length).toBe(analysis.adjacentLinks.length);
    expect(adjacentOnly.every((l) => l.isAdjacent)).toBe(true);

    expect(firstOrderOnly.length).toBeGreaterThan(0);
    expect(firstOrderOnly.every((l) => l.order === 1)).toBe(true);
    expect(firstOrderOnly.length).toBeLessThanOrEqual(allLinks.length);
  });

  it('routes control points cleanly around the star when planets are opposite across the origin', () => {
    const inner = { x: 10, y: 0, z: 0 };
    const outer = { x: -15, y: 0, z: 0 };

    const adjacentCtrl = computeChainLinkControlPoint(inner, outer, 0, true, {
      x: 0,
      y: 0,
      z: 0,
    });
    const crossCtrl = computeChainLinkControlPoint(inner, outer, 1, false, {
      x: 0,
      y: 0,
      z: 0,
    });

    const adjacentClearance = Math.hypot(adjacentCtrl.x, adjacentCtrl.z);
    expect(adjacentClearance).toBeGreaterThan(5);
    expect(adjacentCtrl.y).toBeGreaterThan(0);

    // Non-adjacent cross-links arch higher above the orbital plane than adjacent chain links
    expect(crossCtrl.y).toBeGreaterThan(adjacentCtrl.y);
    // Alternating link indices bow on opposite sides to avoid overlapping curves
    expect(Math.sign(adjacentCtrl.z)).toBe(-Math.sign(crossCtrl.z));
  });

  it('handles single-planet systems gracefully with empty chain results', () => {
    const hd = getSystemById('hd189733');
    const analysis = buildSystemResonanceChains(hd);

    expect(analysis.chains).toHaveLength(0);
    expect(analysis.allLinks).toHaveLength(0);
    expect(analysis.hasMultiPlanetChain).toBe(false);
    expect(analysis.overallStabilityScore).toBe(0);
    expect(analysis.summaryText.toLowerCase()).toContain('single');
  });

  it('builds valid resonance chain analyses for every star system in the catalog', () => {
    for (const system of STAR_SYSTEMS) {
      const analysis = buildSystemResonanceChains(system);
      expect(analysis.systemId).toBe(system.id);
      expect(analysis.summaryText.length).toBeGreaterThan(10);
      expect(analysis.overallStabilityScore).toBeGreaterThanOrEqual(0);
      expect(analysis.overallStabilityScore).toBeLessThanOrEqual(100);
    }
  });
});
