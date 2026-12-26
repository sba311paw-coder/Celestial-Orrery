import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { build, type PluginOption } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import viteConfig from '../../../vite.config';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const GOOGLE_FONTS = /fonts\.(googleapis|gstatic)\.com/i;
const FAMILIES = ['Outfit', 'Plus Jakarta Sans', 'JetBrains Mono'];

/** Every file and folder under dir, as paths relative to it. */
function walk(dir: string): string[] {
  return fs.readdirSync(dir, { recursive: true, encoding: 'utf8' });
}

// A real production build into a temporary folder, so dist/ is not touched while other tests read it.
// The two closeBundle plugins write to dist/ directly and are left out; the folder that one of them
// copies (src/assets) is checked on its own.
let outDir = '';
let files: string[] = [];

beforeAll(async () => {
  outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orrery-build-'));
  const config = viteConfig({ command: 'build', mode: 'production' });
  const plugins = (config.plugins ?? []).flat().filter((plugin: PluginOption) => {
    const name = (plugin as { name?: string } | null)?.name;
    return name !== 'copy-unbundled-src-assets' && name !== 'stamp-pwa-service-worker';
  });
  await build({
    ...config,
    plugins,
    root: ROOT,
    configFile: false,
    logLevel: 'silent',
    build: { ...config.build, outDir, emptyOutDir: true },
  });
  files = walk(outDir);
}, 120_000);

afterAll(() => {
  if (outDir) fs.rmSync(outDir, { recursive: true, force: true });
});

describe('prompt55 — fonts ship with the app', () => {
  it('no built page, style or script asks Google Fonts for anything', () => {
    const text = files.filter((f) => /\.(html|css|js|json|webmanifest)$/i.test(f));
    expect(text).toContain('index.html');
    const offenders = text.filter((f) => GOOGLE_FONTS.test(fs.readFileSync(path.join(outDir, f), 'utf8')));
    expect(offenders).toEqual([]);
  });

  it('declares all three families from woff2 files that are in the build', () => {
    const css = files
      .filter((f) => f.endsWith('.css'))
      .map((f) => fs.readFileSync(path.join(outDir, f), 'utf8'))
      .join('\n');
    const faces = css.match(/@font-face\s*\{[^}]*\}/g) ?? [];
    for (const family of FAMILIES) {
      const ofFamily = faces.filter((face) => face.includes(family));
      expect(ofFamily.length, `no @font-face for ${family}`).toBeGreaterThan(0);
      for (const face of ofFamily) {
        const url = face.match(/url\(["']?([^"')]+\.woff2)["']?\)/)?.[1];
        expect(url, face).toMatch(/^\//);
        expect(fs.existsSync(path.join(outDir, url!)), `missing ${url}`).toBe(true);
      }
    }
  });

  it('ships the SIL Open Font License text of each family', () => {
    for (const name of ['Outfit', 'PlusJakartaSans', 'JetBrainsMono']) {
      const licence = fs.readFileSync(path.join(outDir, 'fonts', `OFL-${name}.txt`), 'utf8');
      expect(licence).toContain('SIL OPEN FONT LICENSE Version 1.1');
    }
  });
});

describe('prompt55 — no repository or dot files are published', () => {
  it('the build output and the copied src/assets hold no .git and no dotfiles', () => {
    const all = [...files, ...walk(path.join(ROOT, 'src', 'assets'))];
    expect(all.filter((f) => f.split(path.sep).some((part) => part.startsWith('.')))).toEqual([]);
  });
});

describe('prompt55 — privacy page covers the iPhone and iPad app', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public', 'privacy.html'), 'utf8').replace(/\s+/g, ' ');
  const section = html.match(/<h2>iPhone and iPad app<\/h2>(.*?)<h2>/)?.[1] ?? '';

  it('has the new section with shipping, sharing and voice facts', () => {
    expect(section).toContain('ship inside the app');
    expect(section).toContain('no offline cache');
    expect(section).toContain('share sheet');
    expect(section).toContain('Photos');
    expect(section).toContain('Apple’s speech recognition');
    expect(section).toContain('send audio to Apple');
  });

  it('says what searches and server logs hold', () => {
    expect(html).toContain('typed searches go to our server');
    expect(html).toContain('with no user identifier');
    expect(html).toContain('Cloudflare');
    expect(html).toContain('IP address and page requested');
    expect(html).toContain('identify or track anyone');
  });

  it('lists what is stored on the device and carries the new date', () => {
    expect(html).toContain('Last updated: 26 December 2026');
    expect(html).toContain('crash breadcrumbs');
    expect(html).toContain('last view');
    expect(html).toContain('display settings');
    expect(html).not.toMatch(/Google Fonts/i);
  });
});
