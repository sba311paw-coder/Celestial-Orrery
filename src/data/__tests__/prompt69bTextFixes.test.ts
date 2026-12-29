/**
 * Prompt 69b: three corrected space facts.
 */
import { describe, expect, it } from 'vitest';
import { COSMIC_WEB_NODES, NEIGHBOR_GALAXIES_CATALOG } from '../galacticCatalog';
import { VOYAGER_MISSIONS } from '../voyagerMissions';

const galaxyNotes = (id: string) => NEIGHBOR_GALAXIES_CATALOG.find((g) => g.id === id)!.notes;

describe('Voyager 1 light-day date', () => {
  it('is Nov 18 2026', () => {
    const v1 = VOYAGER_MISSIONS.find((m) => m.id === 'voyager-1')!;
    const milestone = v1.milestones.find((m) => m.label === '1 Light-Day from Earth')!;
    expect(milestone.dateIso).toBe('2026-11-18');
  });
});

describe('Gaia DR4 galaxy cards', () => {
  it.each(['gal-andromeda', 'gal-triangulum', 'gal-lmc'])('%s does not claim a direct 3D rotation measurement', (id) => {
    expect(galaxyNotes(id)).not.toMatch(/directly measured|direct 3D|3D stellar rotation|internal velocity field/i);
  });

  it.each(['gal-andromeda', 'gal-triangulum'])('%s cites positions and motions of tens of thousands of stars', (id) => {
    expect(galaxyNotes(id)).toMatch(/positions and motions of tens of thousands/);
  });

  it('gal-lmc cites the warped disk mapped in 3D', () => {
    expect(galaxyNotes('gal-lmc')).toMatch(/mapped its warped .*disk in 3D/);
  });
});

describe('Euclid DR1-Foundation', () => {
  it('gives the galaxy and lens candidate counts', () => {
    const notes = COSMIC_WEB_NODES.find((n) => n.id === 'cw-abell-3128')!.notes;
    expect(notes).toContain('over 900 million galaxies');
    expect(notes).toContain('about 15,000 strong gravitational lens candidates');
    expect(notes).toContain('Nov 12 2026');
  });
});
