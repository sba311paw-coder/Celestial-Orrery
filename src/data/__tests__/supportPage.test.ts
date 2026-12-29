import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const read = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), 'utf8');

describe('support page', () => {
  const page = (): string => read('public/support.html').replace(/\s+/g, ' ');

  it('names the app and its maker', () => {
    expect(page()).toContain('Celestial Orrery');
    expect(page()).toContain('by Cosmoroot');
    expect(page()).toContain('2027 Cosmoroot');
  });

  it('shows the contact email as a mailto link', () => {
    expect(page()).toMatch(/<a href="mailto:sba311paw@gmail\.com"[^>]*>\s*sba311paw@gmail\.com\s*<\/a>/);
  });

  it('links to the privacy page', () => {
    expect(page()).toContain('href="/privacy.html"');
  });

  it('answers the microphone, paused view and account questions', () => {
    expect(page()).toContain('Microphone');
    expect(page()).toContain('Settings');
    expect(page()).toContain('3D view paused');
    expect(page()).toContain('Reload view');
    expect(page()).toContain('No account');
  });

  it('loads nothing from elsewhere and follows light and dark', () => {
    expect(page()).not.toMatch(/<script\b|<link\b|<img\b|<iframe\b|@import|url\(|https?:\/\//i);
    expect(page()).toContain('name="viewport"');
    expect(page()).toContain('prefers-color-scheme: light');
  });

  it('is linked from the privacy page', () => {
    expect(read('public/privacy.html')).toContain('href="/support.html"');
  });

  it('has a Help & Support row right after Privacy in the Menu', () => {
    const app = read('src/App.tsx');
    const privacy = app.indexOf('<span>Privacy</span>');
    expect(privacy).toBeGreaterThan(0);
    const next = app.slice(app.indexOf('</a>', privacy) + 4).trimStart();
    const row = next.slice(0, next.indexOf('</a>'));
    expect(row.startsWith('<a')).toBe(true);
    expect(row).toContain('<span>Help &amp; Support</span>');
    // The app opens the public page (the bridge sends https links to the in-app browser).
    expect(row).toContain('href={isNativeApp() ? `${PUBLIC_SITE_URL}/support` : \'/support\'}');
    expect(row).toContain('target="_blank"');
    expect(row).toContain('rel="noopener"');
    expect(row).toContain('role="menuitem"');
    expect(row).toContain('hud-touch-target');
    expect(row).toContain('setToolsMenuOpen(false)');
  });
});
