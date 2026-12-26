import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(import.meta.dirname, '../../..');

const REQUIRED_HEADINGS = [
  'What we collect',
  'What stays on your device',
  'Voice commands',
  'Science data sources',
  'Children',
  'Changes',
  'Contact',
];

const ALLOWED_EXTERNAL_URLS = new Set([
  'https://github.com/sba311paw-coder/Celestial-Orrery/issues',
  'https://images.nasa.gov/',
  'https://svs.gsfc.nasa.gov/',
  'https://ssd.jpl.nasa.gov/',
  'https://exoplanetarchive.ipac.caltech.edu/',
  'https://github.com/nasa/NASA-3D-Resources',
  'https://www.eso.org/',
  'https://simbad.cds.unistra.fr/',
  'https://space.physics.uiowa.edu/',
]);

describe('prompt24b static privacy policy page', () => {
  it('provides public/privacy.html with required headings, no scripts, no email, and only allowed external URLs', () => {
    const privacyPath = path.join(ROOT, 'public', 'privacy.html');
    expect(fs.existsSync(privacyPath)).toBe(true);

    const html = fs.readFileSync(privacyPath, 'utf8');

    for (const heading of REQUIRED_HEADINGS) {
      expect(html).toContain(`<h2>${heading}</h2>`);
    }

    expect(html).toContain('Last updated: 26 December 2026');
    expect(html).not.toMatch(/<script\b/i);
    expect(html).not.toMatch(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
    expect(html).not.toMatch(/fonts\.googleapis\.com|fonts\.gstatic\.com/i);

    const urls = html.match(/https?:\/\/[^\s"'<>)]+/g) ?? [];
    expect(urls).toContain('https://github.com/sba311paw-coder/Celestial-Orrery/issues');
    for (const url of urls) {
      expect(ALLOWED_EXTERNAL_URLS.has(url), `Unexpected external URL: ${url}`).toBe(true);
    }
  });

  it('links to /privacy.html from the credits area and README.md', () => {
    const creditsModal = fs.readFileSync(
      path.join(ROOT, 'src', 'components', 'SolarSystemNotesModal.tsx'),
      'utf8'
    );
    expect(creditsModal).toContain('href="/privacy.html"');

    const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
    expect(readme).toContain('https://celestial-orrery.pages.dev/privacy.html');
  });
});
