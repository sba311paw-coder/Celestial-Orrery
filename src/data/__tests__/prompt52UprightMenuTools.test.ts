import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { PhoneShareMenuItems } from '../../components/PhoneShareMenuItems';
import { getPhoneTopRowUtilityIds } from '../phoneControlsMap';
import { isPhoneViewport } from '../phoneLayout';

const app = fs.readFileSync(path.join(process.cwd(), 'src/App.tsx'), 'utf8');
const between = (from: string, to: string) => {
  const start = app.indexOf(from);
  return app.slice(start, app.indexOf(to, start));
};
const menu = between("data-testid={isPhone ? 'phone-merged-menu'", 'phone-menu-systems-section');

type Item = React.ReactElement<{ onClick?: () => void }>;

describe('prompt 52: the upright phone Menu has the sideways top bar tools', () => {
  for (const [w, h] of [[430, 932], [393, 852]]) {
    it(`lists Screenshot, QR code, Voice, Share in that order at ${w}x${h}`, () => {
      expect(isPhoneViewport(w, h)).toBe(true);
      expect(getPhoneTopRowUtilityIds(w, false)).toEqual([]);
      const onScreenshot = vi.fn();
      const onShowQr = vi.fn();
      const onShare = vi.fn();
      const voice = React.createElement('button', { type: 'button' }, 'Voice');
      const el = PhoneShareMenuItems({ onScreenshot, onShowQr, onShare, voice }) as React.ReactElement<{ children: Item[] }>;
      const names = [...renderToStaticMarkup(el).matchAll(/<button[^>]*>(?:<svg.*?<\/svg>)?(?:<span>)?([^<]+)/g)].map((m) => m[1]);
      expect(names).toEqual(['Screenshot', 'QR code', 'Voice', 'Share']);
      const [screenshot, qr, , share] = el.props.children;
      screenshot.props.onClick!();
      expect(onScreenshot).toHaveBeenCalledTimes(1);
      qr.props.onClick!();
      expect(onShowQr).toHaveBeenCalledTimes(1);
      share.props.onClick!();
      expect(onShare).toHaveBeenCalledTimes(1);
    });
  }

  it('wires each item to the handler its sideways button uses', () => {
    // Sideways top bar
    expect(between('data-testid="phone-top-screenshot"', '</button>')).toContain('onClick={handleExportScreenshot}');
    expect(between('data-testid="phone-top-share-qr"', '</button>')).toContain('onClick={() => setShareQrOpen(true)}');
    expect(between("phoneTopUtilitySet.has('voice')", '</Suspense>')).toContain('onExecuteAction={handleExecuteVoiceCommand}');
    // Upright Menu
    expect(menu).toMatch(/onScreenshot=\{\(\) => \{\s*handleExportScreenshot\(\);/);
    expect(menu).toMatch(/onShare=\{\(\) => \{\s*handleShareButton\(\);/);
    expect(menu).toMatch(/onShowQr=\{\(\) => \{\s*setShareQrOpen\(true\);/);
    expect(menu).toMatch(/<VoiceCommandControl\s+variant="menu"\s+onExecuteAction=\{handleExecuteVoiceCommand\}/);
  });

  it('shows no second Screenshot, QR or Voice row lower in the upright Menu', () => {
    for (const id of ['screenshot', 'shareQr', 'voice']) {
      expect(app).toContain(`isPhone && movedRow1Set.has('${id}') && isPhoneLandscape &&`);
    }
  });
});
