import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { BLACK_HOLES_CATALOG } from '../blackHoles';
import {
  COSMIC_WEB_NODES,
  MILKY_WAY_LANDMARKS,
  NEIGHBOR_GALAXIES_CATALOG,
} from '../galacticCatalog';
import { STAR_CLUSTER_CATALOG } from '../starClusterCatalog';
import { STAR_SYSTEMS } from '../systems';

const ROOT = path.resolve(import.meta.dirname, '../../..');

describe('prompt24a documentation catalog counts', () => {
  it('keeps README.md catalog counts in sync with the code', () => {
    const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');

    expect(readme).toContain(`${NEIGHBOR_GALAXIES_CATALOG.length} clickable neighboring galaxies`);
    expect(readme).toContain(`${NEIGHBOR_GALAXIES_CATALOG.length}-Galaxy`);
    expect(readme).toContain(`${COSMIC_WEB_NODES.length} Cosmic Web`);
    expect(readme).toContain(`${COSMIC_WEB_NODES.length}-Node Cosmic Web`);
    expect(readme).toContain(`${MILKY_WAY_LANDMARKS.length} landmarks`);
    expect(readme).toContain(`${BLACK_HOLES_CATALOG.length} public-domain black holes`);
    expect(readme).toContain(`${STAR_CLUSTER_CATALOG.length}-star`);
    expect(readme).toContain(`${STAR_CLUSTER_CATALOG.length} nearby stars`);
    expect(readme).toContain(`${STAR_SYSTEMS.length} built-in star systems`);

    // Ensure no stale counts remain outside preserved image filenames
    const withoutFilenames = readme.replace(/celestial-orrery-[\w-]+\.png/g, '');
    expect(withoutFilenames).not.toMatch(/36[- ]galax/i);
    expect(withoutFilenames).not.toMatch(/24[- ]galax/i);
    expect(withoutFilenames).not.toMatch(/36 neighboring galaxies/i);
  });
});
