import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TelemetryCard } from '../../components/TelemetryCard';
import { STAR_SYSTEMS } from '../systems';
import {
  loadTelemetryCardCollapsedPreference,
  saveTelemetryCardCollapsedPreference,
  TELEMETRY_CARD_COLLAPSED_STORAGE_KEY,
} from '../../utils/uiPreferences';

function createMemoryStorage(initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
  };
}

function renderCard(systemIndex = 0) {
  return renderToStaticMarkup(
    React.createElement(TelemetryCard, {
      system: STAR_SYSTEMS[systemIndex],
      focusedBodyId: null,
      liveTelemetry: {},
      onSelectBody: vi.fn(),
      onResetOverview: vi.fn(),
      onOpenExport: vi.fn(),
      shareUrl: 'https://celestial-orrery-v1.ai.studio/?sys=solar',
    })
  );
}

describe('TelemetryCard default-collapsed state and persistence', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('starts collapsed on first visit with only the header row visible', () => {
    const storage = createMemoryStorage();
    vi.stubGlobal('window', { localStorage: storage, innerWidth: 1440 });

    expect(loadTelemetryCardCollapsedPreference(storage)).toBe(true);

    const html = renderCard(0);
    expect(html).toContain('data-collapsed="true"');
    expect(html).toContain('telemetry-card-collapsed');
    expect(html).toContain('telemetry-body-collapse-closed');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('aria-label="Expand system telemetry"');
    // Header controls remain intact
    expect(html).toContain('Solar System');
    expect(html).toContain('Inspect');
    expect(html).toContain('Export telemetry and orbital data');
    expect(html).toContain('Share link or QR code for this view');
  });

  it('persists expanded choice after chevron toggle and restores it after reload', () => {
    const storage = createMemoryStorage();
    vi.stubGlobal('window', { localStorage: storage, innerWidth: 1440 });

    // First visit: collapsed
    expect(loadTelemetryCardCollapsedPreference(storage)).toBe(true);

    // User clicks chevron to expand
    const nextAfterExpand = !loadTelemetryCardCollapsedPreference(storage);
    saveTelemetryCardCollapsedPreference(nextAfterExpand, storage);
    expect(storage.getItem(TELEMETRY_CARD_COLLAPSED_STORAGE_KEY)).toBe('false');
    expect(loadTelemetryCardCollapsedPreference(storage)).toBe(false);

    // Reload: TelemetryCard reads localStorage and mounts expanded
    const expandedHtml = renderCard(0);
    expect(expandedHtml).toContain('data-collapsed="false"');
    expect(expandedHtml).toContain('telemetry-card-expanded');
    expect(expandedHtml).toContain('telemetry-body-collapse-open');
    expect(expandedHtml).toContain('aria-expanded="true"');
    expect(expandedHtml).toContain('aria-label="Collapse system telemetry"');

    // User clicks chevron again to collapse and reloads
    const nextAfterCollapse = !loadTelemetryCardCollapsedPreference(storage);
    saveTelemetryCardCollapsedPreference(nextAfterCollapse, storage);
    expect(storage.getItem(TELEMETRY_CARD_COLLAPSED_STORAGE_KEY)).toBe('true');

    const collapsedAgainHtml = renderCard(0);
    expect(collapsedAgainHtml).toContain('data-collapsed="true"');
    expect(collapsedAgainHtml).toContain('telemetry-body-collapse-closed');
  });

  it('keeps the current collapsed or expanded state when switching star systems', () => {
    const storage = createMemoryStorage();
    vi.stubGlobal('window', { localStorage: storage, innerWidth: 1440 });

    // Switching to TRAPPIST-1 while collapsed stays collapsed
    const trappistCollapsed = renderCard(1);
    expect(trappistCollapsed).toContain('TRAPPIST-1');
    expect(trappistCollapsed).toContain('data-collapsed="true"');

    // Switching to TRAPPIST-1 while expanded stays expanded
    saveTelemetryCardCollapsedPreference(false, storage);
    const trappistExpanded = renderCard(1);
    expect(trappistExpanded).toContain('TRAPPIST-1');
    expect(trappistExpanded).toContain('data-collapsed="false"');
  });
});
