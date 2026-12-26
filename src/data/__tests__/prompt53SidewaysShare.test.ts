import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { getPhoneTopRowUtilityIds } from '../phoneControlsMap';
import { isPhoneViewport } from '../phoneLayout';

const app = fs.readFileSync(path.join(process.cwd(), 'src/App.tsx'), 'utf8');
const between = (from: string, to: string) => {
  const start = app.indexOf(from);
  expect(start, from).toBeGreaterThan(-1);
  return app.slice(start, app.indexOf(to, start));
};

describe('prompt 53: the sideways iPhone top bar has the upright Menu tools', () => {
  it('shows Screenshot, QR code, Voice, Share in that order on landscape phones', () => {
    for (const [w, h] of [[812, 375], [844, 390], [852, 393], [932, 430]]) {
      expect(isPhoneViewport(w, h)).toBe(true);
      expect(getPhoneTopRowUtilityIds(w, true)).toEqual(['screenshot', 'shareQr', 'voice']);
    }
    const order = [
      'data-testid="phone-top-screenshot"',
      'data-testid="phone-top-share-qr"',
      "phoneTopUtilitySet.has('voice')",
      'data-testid="phone-top-share"',
      "data-testid={isPhone ? 'phone-menu-button'",
    ].map((marker) => app.indexOf(marker));
    expect(order.every((i) => i > -1)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('Share opens the native iOS share sheet through the existing handler', () => {
    const button = between('data-testid="phone-top-share"', '</button>');
    expect(button).toContain('onClick={handleShareButton}');
    expect(button).toContain('aria-label="Share"');
    expect(button).toContain('min-w-[44px] min-h-[44px]');
    expect(between('const handleShareButton', '}, [')).toContain('window.__orreryShare(');
  });

  it('QR code opens the QR window sideways and upright', () => {
    expect(between('data-testid="phone-top-share-qr"', '</button>')).toContain('onClick={() => setShareQrOpen(true)}');
    const menuRow = between("isPhone && movedRow1Set.has('shareQr') && isPhoneLandscape &&", '</button>');
    expect(menuRow).toContain('setShareQrOpen(true);');
    expect(menuRow).not.toContain('handleShareButton');
    expect(app).toMatch(/onShowQr=\{\(\) => \{\s*setShareQrOpen\(true\);/);
  });
});
