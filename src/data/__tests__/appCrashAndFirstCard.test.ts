import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  CRUMBS_KEY,
  MAX_CRUMBS,
  appendCrumb,
  formatCrumbTime,
  installCrashLogging,
  lastCrumbLines,
  printCrumbsAfterCrash,
} from '../../native/crashBreadcrumbs';
import { RUNNING_KEY, previousRunWasCutOff, type KeyValueStore } from '../../native/crashRecovery';
import { RECENT_BODIES_ON_GPU, bodiesToKeepOnGpu, pushRecentBody } from '../../native/appMemory';

function memoryStore(): KeyValueStore {
  const data = new Map<string, string>();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

describe('crash breadcrumbs', () => {
  it('writes the documented entry shape with a millisecond time', () => {
    const store = memoryStore();
    const when = new Date(2026, 11, 20, 17, 42, 5, 120);
    expect(formatCrumbTime(when)).toBe('17:42:05.120');
    appendCrumb(store, 'texture-load', { body: 'Jupiter', w: 2048, h: 1024 }, when);
    expect(store.getItem(CRUMBS_KEY)).toBe(
      '[{"t":"17:42:05.120","step":"texture-load","body":"Jupiter","w":2048,"h":1024}]'
    );
  });

  it('keeps only the newest entries and prints the last 20 after a crash', () => {
    const store = memoryStore();
    for (let i = 0; i < MAX_CRUMBS + 15; i += 1) appendCrumb(store, 'step', { i });
    const lines = lastCrumbLines(store);
    expect(lines).toHaveLength(20);
    expect(JSON.parse(lines[19]).i).toBe(MAX_CRUMBS + 14);
    const printed: string[] = [];
    expect(printCrumbsAfterCrash(store, (l) => printed.push(l))).toBe(20);
    expect(printed).toHaveLength(21);
    expect(printed[0]).toContain('cut off');
    // One filter word in the Xcode log finds every line
    expect(printed.every((l) => l.startsWith('[breadcrumb] '))).toBe(true);
  });

  it('prints nothing when there are no breadcrumbs, and survives broken storage', () => {
    const printed: string[] = [];
    expect(printCrumbsAfterCrash(memoryStore(), (l) => printed.push(l))).toBe(0);
    expect(printed).toEqual([]);
    const broken: KeyValueStore = {
      getItem: () => '{not json',
      setItem: () => {
        throw new Error('full');
      },
    };
    expect(() => appendCrumb(broken, 'x')).not.toThrow();
  });

  it('knows when the previous run was cut off', () => {
    const store = memoryStore();
    expect(previousRunWasCutOff(store)).toBe(false);
    store.setItem(RUNNING_KEY, '1');
    expect(previousRunWasCutOff(store)).toBe(true);
    store.setItem(RUNNING_KEY, '0');
    expect(previousRunWasCutOff(store)).toBe(false);
  });

  it('records context loss, restore, window errors and rejected promises', () => {
    const store = memoryStore();
    const listeners = new Map<string, (e: unknown) => void>();
    const win = {
      addEventListener: (type: string, fn: (e: unknown) => void, capture?: boolean) => {
        listeners.set(type, fn);
        if (type.startsWith('webgl')) expect(capture).toBe(true);
      },
    } as unknown as Window;
    installCrashLogging(win, store);
    listeners.get('webglcontextlost')?.({});
    listeners.get('webglcontextrestored')?.({});
    listeners.get('error')?.({ message: 'boom', lineno: 7 });
    listeners.get('unhandledrejection')?.({ reason: new Error('nope') });
    const steps = lastCrumbLines(store).map((l) => JSON.parse(l).step);
    expect(steps).toEqual([
      'webgl-context-lost',
      'webgl-context-restored',
      'window-error',
      'unhandled-rejection',
    ]);
  });

  it('is wired into the select path, only through the native-gated crumb helper', () => {
    const read = (p: string) => readFileSync(p, 'utf8');
    expect(read('src/native/nativeBridge.ts')).toContain("crumb('focus-change'");
    expect(read('src/native/nativeBridge.ts')).toContain("crumb('haptics'");
    expect(read('src/three/planetaryAlbedoTextures.ts')).toContain("crumb('texture-load'");
    expect(read('src/three/planetaryAlbedoTextures.ts')).toContain("crumb('map-release'");
    expect(read('src/components/OrreryViewport.tsx')).toContain("crumb('shadow-map'");
    expect(read('src/App.tsx')).toContain("crumb('sheet-open'");
    expect(read('src/App.tsx')).toContain("crumb('menu-open', {");
    expect(read('src/App.tsx')).toContain("crumb('menu-close')");
    expect(read('src/native/crashBreadcrumbs.ts')).toMatch(/!isNativeApp\(\)\) return/);
    expect(read('src/main.tsx')).toContain('printCrumbsAfterCrash');
  });
});

describe('web inspector', () => {
  it('is not forced on in the Capacitor config, so only Debug builds are inspectable', async () => {
    const config = (await import('../../../capacitor.config')).default as {
      ios?: { webContentsDebuggingEnabled?: boolean };
      webContentsDebuggingEnabled?: boolean;
    };
    expect(config.ios?.webContentsDebuggingEnabled).toBeUndefined();
    expect(config.webContentsDebuggingEnabled).toBeUndefined();
  });

  it('attaches debug.xcconfig (CAPACITOR_DEBUG) to Debug configurations only', () => {
    const pbx = readFileSync('ios/App/App.xcodeproj/project.pbxproj', 'utf8');
    const blocks = pbx.match(/isa = XCBuildConfiguration;[\s\S]*?name = (?:Debug|Release);/g) ?? [];
    expect(blocks.length).toBeGreaterThanOrEqual(4);
    for (const block of blocks) {
      if (block.includes('baseConfigurationReference')) expect(block).toMatch(/name = Debug;/);
    }
    expect(readFileSync('ios/debug.xcconfig', 'utf8')).toContain('CAPACITOR_DEBUG = true');
  });
});

describe('GPU maps kept on tap', () => {
  it('keeps the focused body, its host and the most recent ones', () => {
    let recent: string[] = [];
    for (const id of ['earth', 'mars', 'jupiter', 'saturn', 'mars']) recent = pushRecentBody(recent, id);
    expect(recent).toEqual(['mars', 'saturn', 'jupiter']);
    expect(recent).toHaveLength(RECENT_BODIES_ON_GPU);
    expect([...bodiesToKeepOnGpu('mars', 'sun', recent)].sort()).toEqual(
      ['jupiter', 'mars', 'saturn', 'sun'].sort()
    );
  });
});

describe('Tools menu setup guide', () => {
  it('hides the VR, AR & visionOS Setup Guide entry on iPhone only', () => {
    const app = readFileSync('src/App.tsx', 'utf8');
    const at = app.indexOf('<span>VR, AR &amp; visionOS Setup Guide</span>');
    expect(at).toBeGreaterThan(0);
    const before = app.slice(Math.max(0, at - 900), at);
    expect(before).toContain('{!isAppPhone() && (');
    expect(before).toContain('setXrGuideOpen(true)');
  });
});

describe('VR controls on the iPhone', () => {
  it('hides the dock VR button, the guide window and the guide shortcuts', () => {
    const dock = readFileSync('src/components/DockMenuBar.tsx', 'utf8');
    const at = dock.indexOf('>VR Mode</div>');
    expect(at).toBeGreaterThan(0);
    expect(dock.slice(Math.max(0, at - 2000), at)).toContain('{!isAppPhone() && (');
    const app = readFileSync('src/App.tsx', 'utf8');
    expect(app).toContain('{xrGuideOpen && !isAppPhone() && (');
    expect(app).toContain('onOpenXrGuide={isAppPhone() ? undefined :');
  });
});
