import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { hereName, showKeyHints, withKey, withoutKeyHint } from '../../native/keyHints';
import { getFriendlyBootErrorMessage } from '../../utils/bootLoader';
import { watchViewport } from '../viewportWatch';

const read = (file: string) => readFileSync(file, 'utf8');
const device = (protocol: string, coarse: boolean) =>
  vi.stubGlobal('window', {
    location: { protocol },
    matchMedia: (query: string) => ({ matches: coarse && query === '(pointer: coarse)' }),
  });
const desktopWeb = () => device('https:', false);
const touchWeb = () => device('https:', true);
const iosApp = () => device('capacitor:', false); // an iPad with a trackpad is still the app

afterEach(() => vi.unstubAllGlobals());

describe('iOS minimum version 16.4 (Tailwind 4 needs Safari 16.4)', () => {
  it('is set in every Xcode build configuration', () => {
    const found = read('ios/App/App.xcodeproj/project.pbxproj').match(/IPHONEOS_DEPLOYMENT_TARGET = [^;]+/g);
    expect(found).toHaveLength(4);
    expect(new Set(found)).toEqual(new Set(['IPHONEOS_DEPLOYMENT_TARGET = 16.4']));
  });

  it('is set in the Swift package', () => {
    expect(read('ios/App/CapApp-SPM/Package.swift')).toContain('platforms: [.iOS("16.4")],');
  });

  it('survives cap sync, which rewrites the package with the major version only', () => {
    expect(JSON.parse(read('package.json')).scripts['capacitor:update:after']).toBe(
      'node scripts/pin-ios-version.mjs'
    );
    const dir = mkdtempSync(path.join(tmpdir(), 'ios-pin-'));
    try {
      mkdirSync(path.join(dir, 'ios/App/App.xcodeproj'), { recursive: true });
      mkdirSync(path.join(dir, 'ios/App/CapApp-SPM'), { recursive: true });
      writeFileSync(path.join(dir, 'ios/App/App.xcodeproj/project.pbxproj'), 'IPHONEOS_DEPLOYMENT_TARGET = 16.4;\n');
      writeFileSync(path.join(dir, 'ios/App/CapApp-SPM/Package.swift'), 'platforms: [.iOS(.v16)],\n');
      execFileSync('node', [path.resolve('scripts/pin-ios-version.mjs')], { cwd: dir });
      expect(read(path.join(dir, 'ios/App/CapApp-SPM/Package.swift'))).toBe('platforms: [.iOS("16.4")],\n');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('keyboard hints and browser wording', () => {
  it('keeps both on the desktop website', () => {
    desktopWeb();
    expect(showKeyHints()).toBe(true);
    expect(withKey('Screenshot', 'S')).toBe('Screenshot (S)');
    expect(hereName()).toBe('this browser');
    expect(getFriendlyBootErrorMessage('WebGL')).toContain('another browser');
  });

  it('drops both in the iOS app, which is called the app', () => {
    iosApp();
    expect(showKeyHints()).toBe(false);
    expect(withKey('Screenshot', 'S')).toBe('Screenshot');
    expect(hereName()).toBe('the app');
    const message = getFriendlyBootErrorMessage('WebGL');
    expect(message).toContain('The app');
    expect(message).not.toMatch(/browser/i);
  });

  it('drops both on a touch-only device', () => {
    touchWeb();
    expect(showKeyHints()).toBe(false);
    expect(withKey('Screenshot', 'S')).toBe('Screenshot');
    expect(hereName()).toBe('this device');
    expect(getFriendlyBootErrorMessage('WebGL')).not.toMatch(/browser/i);
  });

  const sources = ['src/App.tsx', ...(readdirSync('src/components', { recursive: true }) as string[])
    .filter((f) => f.endsWith('.tsx') && !f.endsWith('KeyboardShortcutsModal.tsx'))
    .map((f) => `src/components/${f}`)];
  const offenders = (pattern: RegExp, allowed: RegExp) =>
    sources.flatMap((file) => {
      const lines = read(file).split('\n');
      return lines.flatMap((line, i) =>
        pattern.test(line) && !allowed.test(lines.slice(Math.max(0, i - 3), i + 1).join('\n'))
          ? [`${file}:${i + 1} ${line.trim()}`]
          : []
      );
    });

  it('has no key letter in any label or tooltip without the check', () => {
    // "(S)", "(Shift+P)", "Shift+V to cycle", "Shift+Drag"
    expect(offenders(/[\w'] \((Shift\+.{1,2}|Space|Esc|[SHMYACGPQU0=/\\])\)['"`<]|\(Shift\+.{1,2}\)|Shift ?\+ ?(V|Drag)/, /withKey|showKeyHints|\/\/|\{\/\*|^\s*\*|\(I\)|\(N\)|Period \(P\)|Apoapsis \(Q\)|press Shift\+V\) to frame/m)).toEqual([]);
  });

  it('has no key cap without the check', () => {
    expect(offenders(/<kbd|font-mono-tabular [^"]*text-slate-400">(Shift\+.|[A-Z0-9/])<\/span>/, /showKeyHints/)).toEqual([]);
  });

  it('hides the Keyboard Shortcuts menu item behind the check', () => {
    const app = read('src/App.tsx');
    const item = app.indexOf('<span>Keyboard Shortcuts</span>');
    expect(app.slice(item - 900, item)).toContain('{showKeyHints() && (');
  });

  it('drops keys written into the look menu and XR guide texts at render', () => {
    iosApp();
    expect(withoutKeyHint('Albedo maps (Shift+M)')).toBe('Albedo maps');
    expect(withoutKeyHint('Office menu (or press Shift+V) to frame')).toBe('Office menu to frame');
    desktopWeb();
    expect(withoutKeyHint('Albedo maps (Shift+M)')).toBe('Albedo maps (Shift+M)');
    expect(read('src/components/LookMenuPanel.tsx')).toContain('withoutKeyHint(choice.title)');
    expect(read('src/components/XrSetupGuideModal.tsx')).toContain('withoutKeyHint(ctrl.description)');
  });

  it('has no fixed "this browser" or "your browser" text', () => {
    expect(offenders(/(this|your) browser/i, /showKeyHints|hereName|\/\/|^\s*\*/m)).toEqual([]);
  });
});

describe('dock menu panels on rotation', () => {
  it('commits the new layout inside the resize event, before the next paint', () => {
    const listeners = new Map<string, () => void>();
    const log: string[] = [];
    const size = { innerWidth: 430, innerHeight: 932 };
    const rotate = () => {
      [size.innerWidth, size.innerHeight] = [size.innerHeight, size.innerWidth];
    };
    const stop = watchViewport(
      Object.assign(size, {
        addEventListener: (type: string, fn: () => void) => listeners.set(type, fn),
        removeEventListener: (type: string) => listeners.delete(type),
      }),
      () => log.push('apply'),
      (fn) => {
        log.push('commit');
        fn();
        log.push('committed');
      }
    );
    for (const type of ['resize', 'orientationchange']) {
      log.length = 0;
      rotate();
      listeners.get(type)!();
      expect(log).toEqual(['commit', 'apply', 'committed']);
    }
    stop();
    expect(listeners.size).toBe(0);
  });

  it('commits synchronously by default, and the panel uses it', () => {
    expect(read('src/data/viewportWatch.ts')).toContain('= flushSync');
    expect(read('src/components/DockMenuPanel.tsx')).toContain('watchViewport(window, updatePopoverPosition)');
  });
});
