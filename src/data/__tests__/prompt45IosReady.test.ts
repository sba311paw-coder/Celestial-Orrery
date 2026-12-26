import fs from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OrbitalExportModal } from '../../components/OrbitalExportModal';
import { XrSetupGuideModal } from '../../components/XrSetupGuideModal';
import { initNativeBridge, type NativeBridgeDeps } from '../../native/nativeBridge';
import { shareFileInApp } from '../../native/viewEvent';
import { getArUnavailableReason, getVrUnavailableReason, DEFAULT_WEBXR_STATUS } from '../../three/webXrController';
import { declutterScreenLabels, type DeclutterLabelCandidate } from '../../utils/labelDeclutter';
import { triggerJsonFileDownload } from '../orbitalExport';
import { triggerTransitEventLogPdfDownload } from '../orbitalPdfExport';
import { STAR_SYSTEMS } from '../systems';

const read = (path: string) => fs.readFileSync(path, 'utf8');
const flush = () => new Promise((r) => setTimeout(r, 0));
const OTHER_PLATFORMS = /Android|Quest|Galaxy XR|Google|Play Store|SteamVR|Windows|PC VR/;
const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const solar = STAR_SYSTEMS.find((s) => s.id === 'solar')!;

afterEach(() => vi.unstubAllGlobals());

class El {
  children: El[] = [];
  parent: El | null = null;
  style: Record<string, string> = {};
  textContent = '';
  listeners: Array<() => void> = [];
  setAttribute() {}
  addEventListener(_t: string, fn: () => void) { this.listeners.push(fn); }
  append(...kids: El[]) { for (const k of kids) { k.parent = this; this.children.push(k); } }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); }
  all(): El[] { return this.children.flatMap((c) => [c, ...c.all()]); }
  click() { for (const fn of this.listeners) fn(); }
}

function bridge() {
  const body = new El();
  const share = vi.fn(async (_data: ShareData) => {});
  const pluginShare = vi.fn(async () => ({}));
  const win = {
    File,
    navigator: { share, canShare: () => true },
    location: { href: 'capacitor://localhost/' },
    addEventListener: () => {},
    HTMLImageElement: class {},
    MutationObserver: class { observe() {} disconnect() {} },
    fetch: async () => ({}),
  } as unknown as Window & typeof globalThis;
  const doc = {
    body,
    documentElement: body,
    createElement: () => new El(),
    getElementById: () => null,
    addEventListener: () => {},
  } as unknown as Document;
  initNativeBridge({
    win,
    doc,
    share: { share: pluginShare },
    haptics: { impact: async () => {} },
    splash: { hide: async () => {} },
    statusBar: { setStyle: async () => {} },
    network: { getStatus: async () => ({ connected: true, connectionType: 'wifi' }) },
    browser: { open: async () => {} },
  } as unknown as NativeBridgeDeps);
  const shared = (call = 0) => share.mock.calls[call][0];
  return { win, body, share, pluginShare, shared };
}

describe('1. downloads in the app open the share sheet', () => {
  it('shares a Blob as a named file', async () => {
    const t = bridge();
    t.win.__orreryShareFile!(new Blob(['{}'], { type: 'application/json' }), 'orbits.json');
    await flush();
    const [file] = t.shared().files!;
    expect([file.name, file.type]).toEqual(['orbits.json', 'application/json']);
  });

  it('shares a data URL (screenshot, QR) as a PNG', async () => {
    const t = bridge();
    t.win.__orreryShareFile!(PNG, 'view.png');
    await flush();
    const [file] = t.shared().files!;
    expect([file.name, file.type, file.size]).toEqual(['view.png', 'image/png', 8]);
  });

  it('stays quiet when the user closes the sheet', async () => {
    const t = bridge();
    t.share.mockRejectedValueOnce(Object.assign(new Error(), { name: 'AbortError' }));
    t.win.__orreryShareFile!(new Blob(['a']), 'a.csv');
    await flush();
    expect(t.body.children).toHaveLength(0);
  });

  it('offers a button when iOS wants a fresh tap, and the button shares', async () => {
    const t = bridge();
    t.share.mockRejectedValueOnce(Object.assign(new Error(), { name: 'NotAllowedError' }));
    t.win.__orreryShareFile!(new Blob(['a']), 'report.pdf');
    await flush();
    t.body.all().find((e) => e.textContent === 'Save or share')!.click();
    await flush();
    expect(t.share).toHaveBeenCalledTimes(2);
    expect(t.body.children).toHaveLength(0);
  });

  it('says so when the file cannot be shared', async () => {
    const t = bridge();
    t.share.mockRejectedValueOnce(new TypeError('nope'));
    t.win.__orreryShareFile!(new Blob(['a']), 'report.pdf');
    await flush();
    expect(t.body.all().map((e) => e.textContent)).toContain('Could not share report.pdf.');
  });

  it('JSON and PDF export go to the sheet, not to a link download', async () => {
    const shareFile = vi.fn();
    const createElement = vi.fn((tag: string) => {
      if (tag === 'a') throw new Error('link download in the app');
      return { getContext: () => null, style: {} };
    });
    vi.stubGlobal('window', { __orreryShareFile: shareFile });
    vi.stubGlobal('document', { createElement });
    expect(triggerJsonFileDownload('{}', 'a.json')).toBe(true);
    expect(triggerTransitEventLogPdfDownload('Sol', 'solar', [], String)).toBe(true);
    expect(shareFile.mock.calls.map((c) => [c[1], (c[0] as Blob).type])).toEqual([
      ['a.json', 'application/json;charset=utf-8'],
      [expect.stringMatching(/\.pdf$/), 'application/pdf'],
    ]);
  });

  it('does nothing on the website', () => {
    vi.stubGlobal('window', {});
    expect(shareFileInApp(new Blob(), 'a.json')).toBe(false);
  });

  it.each([
    'src/App.tsx',
    'src/components/OrreryViewport.tsx',
    'src/components/QrCodeCanvas.tsx',
    'src/components/ShareQrModal.tsx',
    'src/components/SolarSystemNotesModal.tsx',
    'src/components/TransitEventLogModal.tsx',
    'src/data/orbitalExport.ts',
  ])('every link download in %s tries the share sheet first', (path) => {
    const source = read(path);
    const links = source.match(/\.download =/g)!.length;
    expect(source.match(/shareFileInApp\(/g)?.length ?? 0).toBeGreaterThanOrEqual(links);
  });

  it('the app shows no "Saved" message that names no place', () => {
    for (const path of [
      'src/App.tsx',
      'src/components/OrbitalExportModal.tsx',
      'src/components/OrreryViewport.tsx',
      'src/components/ShareQrModal.tsx',
      'src/components/SolarSystemNotesModal.tsx',
      'src/components/TransitEventLogModal.tsx',
    ]) {
      expect(read(path), path).toContain('canShareFilesInApp()');
    }
  });
});

describe('2. Share in the app sends a picture with the link', () => {
  it('shares the PNG and the public link together', async () => {
    const t = bridge();
    t.win.__orreryShare!(PNG);
    await flush();
    const data = t.shared();
    expect(data.url).toBe('https://celestial-orrery.pages.dev/');
    expect(data.files![0].type).toBe('image/png');
    expect(t.pluginShare).not.toHaveBeenCalled();
  });

  it('keeps the link the caller gives (the Share window)', async () => {
    const t = bridge();
    t.win.__orreryShare!(PNG, 'https://celestial-orrery.pages.dev/?planet=mars');
    await flush();
    expect(t.shared().url).toBe('https://celestial-orrery.pages.dev/?planet=mars');
  });

  it('falls back to the link alone when the picture cannot be shared', async () => {
    const t = bridge();
    t.share.mockRejectedValueOnce(new TypeError('nope'));
    t.win.__orreryShare!(PNG);
    await flush();
    expect(t.pluginShare).toHaveBeenCalled();
  });

  it('both Share buttons pass the current view', () => {
    expect(read('src/App.tsx')).toContain('window.__orreryShare(snapshotDataUrlRef.current?.()?.dataUrl)');
    expect(read('src/components/ShareQrModal.tsx')).toContain(
      'window.__orreryShare(onCaptureViewportSnapshot?.()?.dataUrl, shareUrl)'
    );
  });
});

describe('3. Export Orbital Data sheet on a phone', () => {
  const render = (width: number, height: number) => {
    vi.stubGlobal('window', { innerWidth: width, innerHeight: height, addEventListener() {}, removeEventListener() {} });
    return renderToStaticMarkup(
      React.createElement(OrbitalExportModal, {
        isOpen: true,
        system: solar,
        simDaysRef: { current: 9856 },
        displayDays: 9856,
        formattedEpoch: '2026-12-26',
        isPlaying: false,
        targetTimeScaleDaysPerSec: 5,
        effectiveTimeScaleDaysPerSec: 5,
        focusedBodyId: null,
        focusedMoonId: null,
        liveTelemetry: {},
        onClose: () => {},
      })
    );
  };

  it('wraps the title, the JD line and the file name', () => {
    const html = render(393, 759);
    const header = html.slice(0, html.indexOf('>Bodies<'));
    expect(header).toContain('Export Orbital Data');
    expect(header).toContain('JD ');
    expect(header).not.toContain('truncate');
    expect(html).toMatch(/class="[^"]*break-all">celestial-orrery-/);
    expect(html).not.toContain('>About<');
  });

  it('wraps the buttons and has no toolbar row of its own', () => {
    const html = render(393, 759);
    expect(html).not.toContain('overflow-x-auto orrery-scroll px-3.5');
    expect(html).toContain('data-testid="export-actions" class="grid grid-cols-2');
    for (const label of ['Sync Epoch', 'Copy JSON', 'Download .pdf', 'Download .json']) {
      expect(html).toContain(label);
    }
  });

  it('closes with a plain X', () => {
    const close = render(393, 759).match(/<button[^>]*aria-label="Close Keplerian[^>]*>/)![0];
    expect(close).not.toMatch(/\bborder\b|bg-slate-900/);
  });

  it('leaves the desktop dialog as it was', () => {
    const html = render(1440, 900);
    expect(html).toContain('truncate');
    expect(html).toContain('border-slate-700/90 bg-slate-900/90');
    expect(html).not.toContain('grid grid-cols-2 gap-2 w-full');
  });
});

describe('4. no AR on iPhone, and no other platforms in the app', () => {
  const app = (short: number) =>
    vi.stubGlobal('window', {
      location: { protocol: 'capacitor:' },
      screen: { width: short, height: short * 2 },
      innerWidth: 1024,
      innerHeight: 1366,
      isSecureContext: true,
      addEventListener() {},
      removeEventListener() {},
    });

  it('the AR toggle does nothing on iPhone, so its banner cannot appear', () => {
    expect(read('src/App.tsx')).toMatch(/handleToggleArMode = useCallback\(\(\) => \{\s*(\/\/.*\s*)?if \(isAppPhone\(\)\) return;/);
  });

  it('the View menu has no AR items on iPhone', () => {
    const menu = read('src/components/DockMenuBar.tsx');
    expect(menu).toMatch(/\{!isAppPhone\(\) && \(\s*<>\s*<button[\s\S]*AR Mode[\s\S]*AR Spatial\.\.\.[\s\S]*<\/>\s*\)\}/);
    expect(menu).toContain("{isAppPhone() ? 'VR' : 'VR & AR'}");
  });

  it('the AR panel names no other platform in the app', () => {
    expect(read('src/components/BottomControlDock.tsx')).toMatch(
      /\{!isNativeApp\(\) && \(\s*<>[\s\S]*Google Android XR[\s\S]*Meta Quest[\s\S]*<\/>\s*\)\}/
    );
  });

  it('the setup guide on iPad names only Apple', () => {
    app(820);
    const html = renderToStaticMarkup(
      React.createElement(XrSetupGuideModal, {
        isOpen: true,
        webXrStatus: DEFAULT_WEBXR_STATUS,
        isGalaxyView: false,
        onToggleVrMode: () => {},
        onToggleArMode: () => {},
        onLaunchUsdzAr: () => {},
        onClose: () => {},
      })
    );
    expect(html).toContain('Apple Vision Pro');
    expect(html).not.toMatch(OTHER_PLATFORMS);
  });

  it('headset messages in the app name no other platform; the website keeps them', () => {
    const messages = () => [
      getVrUnavailableReason('unsupported'),
      ...(['apple-vision-os', 'meta-quest', 'google-xr', 'desktop'] as const).map((p) =>
        getArUnavailableReason('unsupported', p as never)
      ),
    ];
    app(820);
    for (const m of messages()) expect(m).not.toMatch(OTHER_PLATFORMS);
    vi.stubGlobal('window', { location: { protocol: 'https:' } });
    expect(messages()[0]).toContain('Google Android XR');
  });
});

describe('5. upright: moved names stay close to their planet', () => {
  const dot = { x: 200, y: 450 };
  const neptune: DeclutterLabelCandidate = {
    id: 'body:neptune', x: 200, y: 440, width: 74, height: 22, priority: 775, distance: 1,
    bypassCap: true, leaderTo: dot, fallbackPositions: [{ x: 200, y: 140 }],
  };
  const place = (blocked: number) =>
    declutterScreenLabels([neptune], {
      viewportWidth: 393,
      viewportHeight: 759,
      keepOutRects: [{ left: 0, top: dot.y - blocked, right: 393, bottom: 759 }],
    }).get(neptune.id)!;
  const lineLength = (box: { left: number; right: number; top: number; bottom: number }) =>
    Math.hypot(
      dot.x - Math.max(box.left, Math.min(dot.x, box.right)),
      dot.y - Math.max(box.top, Math.min(dot.y, box.bottom))
    );

  it('never draws a line longer than 90 px', () => {
    expect(place(130).visible).toBe(false);
  });

  it('still moves a name within 90 px', () => {
    const p = place(40);
    expect(p.visible).toBe(true);
    expect(lineLength(p.box!)).toBeLessThanOrEqual(90);
  });
});
