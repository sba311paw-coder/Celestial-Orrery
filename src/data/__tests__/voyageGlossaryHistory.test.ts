import { describe, expect, it } from 'vitest';
import {
  ASTRONOMY_GLOSSARY_ENTRIES,
  filterGlossaryEntries,
  GLOSSARY_CATEGORIES,
} from '../astronomyGlossary';
import { BLACK_HOLES_CATALOG } from '../blackHoles';
import {
  buildVoyageShareSummary,
  buildVoyageShareUrl,
  CELESTIAL_VOYAGE_STOPS,
  parseVoyageShareParams,
  VOYAGE_CHAPTERS,
} from '../celestialVoyage';
import { MILKY_WAY_LANDMARKS, NEIGHBOR_GALAXIES_CATALOG } from '../galacticCatalog';
import {
  canStepBack,
  canStepForward,
  clearNavigationHistory,
  createInitialNavigationHistory,
  jumpToNavigationIndex,
  NavigationHistoryEntry,
  pushNavigationHistory,
  stepBackNavigation,
  stepForwardNavigation,
} from '../navigationHistory';
import { STAR_SYSTEMS } from '../systems';
import { VOYAGER_MISSIONS } from '../voyagerMissions';

function makeEntry(key: string, label: string): NavigationHistoryEntry {
  return {
    key,
    kind: 'system',
    label,
    systemId: 'solar',
    bodyId: null,
    galaxyView: false,
    galaxyScaleMode: 'milky-way',
    selectedGalaxyId: null,
    selectedLandmarkId: null,
    selectedBlackHoleId: null,
    showVoyagerTrajectories: false,
    selectedVoyagerId: 'voyager-1',
    starClusterView: false,
  };
}

describe('A Celestial Voyage itinerary integrity', () => {
  it('starts at Earth and traverses Solar System, exoplanets, Milky Way, Local Group, and deep galaxies', () => {
    expect(CELESTIAL_VOYAGE_STOPS.length).toBeGreaterThanOrEqual(24);
    expect(CELESTIAL_VOYAGE_STOPS[0].target).toEqual({
      kind: 'body',
      systemId: 'solar',
      bodyId: 'earth',
    });

    const chaptersVisited = new Set(CELESTIAL_VOYAGE_STOPS.map((s) => s.chapter));
    for (const ch of VOYAGE_CHAPTERS) {
      expect(chaptersVisited.has(ch.id)).toBe(true);
    }

    // Covers at least 12 distinct extragalactic targets plus the full 24-galaxy overview finale
    const visitedGalaxies = new Set(
      CELESTIAL_VOYAGE_STOPS.filter((s) => s.target.kind === 'galaxy').map((s) =>
        s.target.kind === 'galaxy' ? s.target.galaxyId : ''
      )
    );
    expect(visitedGalaxies.size).toBeGreaterThanOrEqual(12);
    expect(CELESTIAL_VOYAGE_STOPS[CELESTIAL_VOYAGE_STOPS.length - 1].target).toEqual({
      kind: 'galaxy-overview',
      scaleMode: 'local-group',
    });
  });

  it('references valid catalog targets and valid glossary term IDs on every stop', () => {
    const glossaryIds = new Set(ASTRONOMY_GLOSSARY_ENTRIES.map((e) => e.id));
    const bhIds = new Set(BLACK_HOLES_CATALOG.map((b) => b.id));
    const lmIds = new Set(MILKY_WAY_LANDMARKS.map((l) => l.id));
    const galIds = new Set(NEIGHBOR_GALAXIES_CATALOG.map((g) => g.id));
    const voyagerIds = new Set(VOYAGER_MISSIONS.map((v) => v.id));

    for (let i = 0; i < CELESTIAL_VOYAGE_STOPS.length; i++) {
      const stop = CELESTIAL_VOYAGE_STOPS[i];
      expect(stop.order).toBe(i + 1);
      expect(stop.brief.length).toBeGreaterThan(40);
      expect(stop.metrics).toHaveLength(3);

      for (const termId of stop.glossaryTermIds) {
        expect(glossaryIds.has(termId)).toBe(true);
      }

      const t = stop.target;
      if (t.kind === 'body') {
        const sys = STAR_SYSTEMS.find((s) => s.id === t.systemId);
        expect(sys).toBeDefined();
        const bodyExists =
          sys?.star.id === t.bodyId || sys?.planets.some((p) => p.id === t.bodyId);
        expect(bodyExists).toBe(true);
      } else if (t.kind === 'voyager') {
        expect(voyagerIds.has(t.voyagerId)).toBe(true);
      } else if (t.kind === 'mw-landmark') {
        expect(lmIds.has(t.landmarkId)).toBe(true);
      } else if (t.kind === 'mw-black-hole') {
        expect(bhIds.has(t.blackHoleId)).toBe(true);
      } else if (t.kind === 'galaxy') {
        expect(galIds.has(t.galaxyId)).toBe(true);
      } else if (t.kind === 'galaxy-overview') {
        expect(t.scaleMode).toBe('local-group');
      }
    }
  });

  it('builds and parses shareable deep-link URLs and summaries for both current stop and full voyage', () => {
    const m87Stop = CELESTIAL_VOYAGE_STOPS.find((s) => s.id === 'stop-m87');
    expect(m87Stop).toBeDefined();

    const stopUrl = buildVoyageShareUrl('https://orrery.example/app?foo=bar', m87Stop!.id);
    expect(stopUrl).toBe('https://orrery.example/app?foo=bar&voyage=1&stop=stop-m87');

    const parsedStop = parseVoyageShareParams(new URL(stopUrl).search);
    expect(parsedStop.active).toBe(true);
    expect(parsedStop.stopId).toBe('stop-m87');
    expect(parsedStop.stopIndex).toBe(m87Stop!.order - 1);

    const fullUrl = buildVoyageShareUrl(stopUrl, null);
    expect(fullUrl).toBe('https://orrery.example/app?foo=bar&voyage=1');

    const parsedFull = parseVoyageShareParams(new URL(fullUrl).search);
    expect(parsedFull.active).toBe(true);
    expect(parsedFull.stopIndex).toBe(0);
    expect(parsedFull.stopId).toBe('stop-earth');

    // Numeric 1-based stop parameter also resolves cleanly
    const parsedNumeric = parseVoyageShareParams('?voyage=1&stop=2');
    expect(parsedNumeric.active).toBe(true);
    expect(parsedNumeric.stopIndex).toBe(1);

    // Empty search does not launch voyage
    expect(parseVoyageShareParams('')).toEqual({
      active: false,
      stopIndex: 0,
      stopId: null,
    });

    const stopSummary = buildVoyageShareSummary(
      m87Stop!,
      CELESTIAL_VOYAGE_STOPS.length,
      stopUrl,
      'stop'
    );
    expect(stopSummary.title).toContain(m87Stop!.title);
    expect(stopSummary.text).toContain(`Stop ${m87Stop!.order} of ${CELESTIAL_VOYAGE_STOPS.length}`);
    expect(stopSummary.url).toBe(stopUrl);

    const fullSummary = buildVoyageShareSummary(
      m87Stop!,
      CELESTIAL_VOYAGE_STOPS.length,
      fullUrl,
      'full'
    );
    expect(fullSummary.title).toContain('Earth to the Virgo Cluster');
    expect(fullSummary.text).toContain(`${CELESTIAL_VOYAGE_STOPS.length} stops`);
    expect(fullSummary.url).toBe(fullUrl);
  });
});

describe('Astronomy Glossary catalog & search', () => {
  it('ensures every entry has HTTPS resource links and valid cross-references', () => {
    const idSet = new Set(ASTRONOMY_GLOSSARY_ENTRIES.map((e) => e.id));
    expect(idSet.size).toBe(ASTRONOMY_GLOSSARY_ENTRIES.length);

    for (const entry of ASTRONOMY_GLOSSARY_ENTRIES) {
      expect(entry.resources.length).toBeGreaterThanOrEqual(1);
      for (const res of entry.resources) {
        expect(res.url.startsWith('https://')).toBe(true);
        expect(res.label.length).toBeGreaterThan(3);
      }
      for (const relId of entry.relatedTermIds) {
        expect(idSet.has(relId)).toBe(true);
      }
    }

    expect(GLOSSARY_CATEGORIES.length).toBe(7);
  });

  it('filters entries accurately by search query and category', () => {
    const lagrange = filterGlossaryEntries(ASTRONOMY_GLOSSARY_ENTRIES, 'Lagrange', 'all');
    expect(lagrange.some((e) => e.id === 'lagrange-points')).toBe(true);

    const blackHoles = filterGlossaryEntries(ASTRONOMY_GLOSSARY_ENTRIES, '', 'black-holes');
    expect(blackHoles.length).toBeGreaterThanOrEqual(4);
    expect(blackHoles.every((e) => e.category === 'black-holes')).toBe(true);
  });
});

describe('Navigation History breadcrumb stack', () => {
  it('deduplicates consecutive pushes, steps backward/forward, and truncates forward branch on new push', () => {
    let state = createInitialNavigationHistory(makeEntry('system:solar', 'Sol System'));
    expect(canStepBack(state)).toBe(false);
    expect(canStepForward(state)).toBe(false);

    // Duplicate push ignored
    state = pushNavigationHistory(state, makeEntry('system:solar', 'Sol System'));
    expect(state.entries).toHaveLength(1);

    state = pushNavigationHistory(state, makeEntry('body:solar:earth', 'Earth'));
    state = pushNavigationHistory(state, makeEntry('local-group:gal-andromeda', 'Andromeda'));
    expect(state.entries).toHaveLength(3);
    expect(state.cursor).toBe(2);
    expect(canStepBack(state)).toBe(true);

    const back1 = stepBackNavigation(state);
    expect(back1.target?.label).toBe('Earth');
    expect(back1.nextState.cursor).toBe(1);
    expect(canStepForward(back1.nextState)).toBe(true);

    const fwd = stepForwardNavigation(back1.nextState);
    expect(fwd.target?.label).toBe('Andromeda');
    expect(fwd.nextState.cursor).toBe(2);

    // Jump directly to index 0, then push new location truncating old forward branch
    const jumped = jumpToNavigationIndex(fwd.nextState, 0);
    expect(jumped.target?.label).toBe('Sol System');
    const branched = pushNavigationHistory(
      jumped.nextState,
      makeEntry('system:trappist1', 'TRAPPIST-1')
    );
    expect(branched.entries.map((e) => e.label)).toEqual(['Sol System', 'TRAPPIST-1']);
    expect(branched.cursor).toBe(1);

    const cleared = clearNavigationHistory(branched);
    expect(cleared.entries.map((e) => e.label)).toEqual(['TRAPPIST-1']);
    expect(cleared.cursor).toBe(0);
  });

  it('caps retained entries to maxEntries', () => {
    let state = createInitialNavigationHistory(makeEntry('k0', 'Step 0'));
    for (let i = 1; i <= 20; i++) {
      state = pushNavigationHistory(state, makeEntry(`k${i}`, `Step ${i}`), 5);
    }
    expect(state.entries).toHaveLength(5);
    expect(state.entries[0].label).toBe('Step 16');
    expect(state.entries[4].label).toBe('Step 20');
    expect(state.cursor).toBe(4);
  });
});
