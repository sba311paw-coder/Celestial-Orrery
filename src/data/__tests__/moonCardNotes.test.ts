import { describe, expect, it } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { TelemetryCard } from '../../components/TelemetryCard';
import { HudContainerProvider } from '../../components/HudContainerContext';
import { BODY_FIELD_NOTES, MOON_DETAILS } from '../planetaryNotes';
import { STAR_SYSTEMS } from '../systems';

const SOLAR_SYSTEM = STAR_SYSTEMS.find((s) => s.id === 'solar')!;

const card = (focusedBodyId: string, focusedMoonId: string | null) =>
  renderToStaticMarkup(
    React.createElement(
      HudContainerProvider,
      { value: { inSheet: true, layoutMode: 'phone-sheet' } },
      React.createElement(TelemetryCard, {
        system: SOLAR_SYSTEM,
        focusedBodyId,
        focusedMoonId,
        liveTelemetry: {},
        currentSimDays: 0,
        onSelectBody: () => {},
        onResetOverview: () => {},
      })
    )
  );

const escaped = (text: string) => renderToStaticMarkup(React.createElement('i', null, text)).slice(3, -4);

const planetNotes = (planetId: string) => {
  const n = BODY_FIELD_NOTES[planetId];
  return [n.trueColorFeatures, n.falseAlbedoInterpretation, n.scienceHighlights].map(escaped);
};

describe('a moon card shows its own notes, not its planet\'s', () => {
  for (const [planetId, moonId] of [['saturn', 'titan'], ['jupiter', 'europa']] as const) {
    it(moonId, () => {
      const html = card(planetId, moonId);
      expect(html).toContain(escaped(MOON_DETAILS[moonId].features));
      for (const text of planetNotes(planetId)) expect(html).not.toContain(text);
    });
  }

  for (const [planetId, moonId] of [['saturn', 'titan'], ['jupiter', 'europa']] as const) {
    it(`${moonId} has no planet discovery or summary block`, () => {
      const html = card(planetId, moonId);
      const planet = SOLAR_SYSTEM.planets.find((p) => p.id === planetId)!;
      expect(html).not.toContain(escaped(planet.discoveryInfo));
      expect(html).not.toContain(escaped(planet.summary));
    });
  }

  it('shows the air line for Titan, and none for Europa', () => {
    expect(card('saturn', 'titan')).toContain('1.45 bar N₂/CH₄');
    expect(card('saturn', 'titan')).not.toContain('Ice Ring System');
    expect(card('jupiter', 'europa')).not.toContain('Atmosphere:');
  });

  it('keeps the planet notes on the planet card', () => {
    const html = card('saturn', null);
    const saturn = SOLAR_SYSTEM.planets.find((p) => p.id === 'saturn')!;
    expect(html).toContain(escaped(saturn.discoveryInfo));
    expect(html).toContain(escaped(saturn.summary));
    expect(html).not.toContain('Atmosphere:');
    for (const text of planetNotes('saturn')) expect(html).toContain(text);
  });
});
