import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { XrSetupGuideModal } from '../../components/XrSetupGuideModal';
import { DEFAULT_WEBXR_STATUS } from '../../three/webXrController';
import { NativeVrMenuItem } from '../../native/NativeVrMenuItem';
import { isNativeApp, PUBLIC_SITE_URL, shareBaseHref } from '../../native/viewEvent';

const at = (href: string) => {
  const url = new URL(href);
  vi.stubGlobal('window', {
    location: { href, protocol: url.protocol },
    isSecureContext: true,
    innerWidth: 1200,
    innerHeight: 900,
  });
};
const inApp = () => at('capacitor://localhost/?system=solar&body=mars#x');
const onWeb = () => at('https://example.test/orrery/?body=mars');

afterEach(() => vi.unstubAllGlobals());

describe('share links', () => {
  it('uses the public site with the same path, query and hash in the app', () => {
    inApp();
    expect(isNativeApp()).toBe(true);
    expect(shareBaseHref()).toBe(PUBLIC_SITE_URL + '/?system=solar&body=mars#x');
  });

  it('leaves the address alone on the website', () => {
    onWeb();
    expect(isNativeApp()).toBe(false);
    expect(shareBaseHref()).toBe('https://example.test/orrery/?body=mars');
  });

  it('is what every share link and Share QR is built from', () => {
    for (const file of [
      'src/App.tsx',
      'src/components/ShareQrModal.tsx',
      'src/components/CelestialVoyageOverlay.tsx',
    ]) {
      const source = readFileSync(file, 'utf8');
      expect(source, file).toContain('shareBaseHref()');
      expect(source, file).not.toMatch(/\? window\.location\.href/);
    }
  });
});

describe('top bar Share button', () => {
  it('is main\'s share button: native share sheet in the app, QR window on the web', () => {
    const app = readFileSync('src/App.tsx', 'utf8');
    expect(app).toMatch(/if \(isNativeApp\(\) && window\.__orreryShare\) \{\s+closePhoneMenuForCapture\(\);\s+window\.__orreryShare\(snapshotDataUrlRef\.current\?\.\(\)\?\.dataUrl\);/);
    // Both bar Share buttons, the Tools entry and the upright phone Menu's Share row go through it.
    expect(app.match(/onClick=\{handleShareButton\}/g)).toHaveLength(2);
    expect(app.match(/handleShareButton\(\);/g)).toHaveLength(2);
    // The sideways phone's QR code button opens the QR window, like the upright Menu's (prompt 53).
    expect(app.match(/onClick=\{\(\) => setShareQrOpen\(true\)\}/g)).toHaveLength(1);
  });
});

describe('XR setup guide', () => {
  const render = () =>
    renderToStaticMarkup(
      createElement(XrSetupGuideModal, {
        isOpen: true,
        webXrStatus: { ...DEFAULT_WEBXR_STATUS, platform: 'desktop' },
        isGalaxyView: false,
        onToggleVrMode: () => {},
        onToggleArMode: () => {},
        onLaunchUsdzAr: () => {},
        onClose: () => {},
      })
    );

  it('names the iOS app and offers Open in Safari for VR', () => {
    inApp();
    const html = render();
    expect(html).toContain('iOS app');
    expect(html).not.toContain('>Desktop Browser<');
    expect(html).toContain('Open in Safari for VR');
    expect(html).not.toContain('Launch WebXR VR');
  });

  it('is unchanged on the website', () => {
    onWeb();
    const html = render();
    expect(html).toContain('Desktop Browser');
    expect(html).toContain('Launch WebXR VR');
    expect(html).not.toContain('Open in Safari for VR');
    expect(html).not.toContain('iOS app');
  });
});

describe('Tools menu VR Mode item', () => {
  const render = () =>
    renderToStaticMarkup(createElement(NativeVrMenuItem, { onSelect: () => {} }));

  it('is offered in the app only, next to the guide entry', () => {
    inApp();
    expect(render()).toContain('VR Mode');
    onWeb();
    expect(render()).toBe('');
    const app = readFileSync('src/App.tsx', 'utf8');
    expect(app).toContain('<NativeVrMenuItem onSelect={() => setToolsMenuOpen(false)} />');
    expect(app).toContain('VR, AR &amp; visionOS Setup Guide');
  });
});
