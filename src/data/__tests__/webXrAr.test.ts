import { describe, expect, it, vi } from 'vitest';
import { STAR_SYSTEMS } from '../systems';
import {
  AR_SCALE_PRESETS,
  buildArPlacementReticle,
  computeArRigInverseScale,
  computeArTabletopRigPose,
  DEFAULT_WEBXR_STATUS,
  detectXrPlatform,
  exportSystemToUsdzBlob,
  getArScalePreset,
  getArUnavailableReason,
  getXrPlatformLabel,
  requestCrossPlatformArSession,
} from '../../three/webXrController';

describe('Cross-Platform WebXR Augmented Reality (Google XR, Meta Quest, Apple visionOS)', () => {
  it('identifies Google Android XR, Meta Quest, Apple visionOS, and Desktop user agents', () => {
    expect(
      detectXrPlatform(
        'Mozilla/5.0 (Linux; Android 14; Project Moohan; Android XR) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36',
        5
      )
    ).toBe('google-xr');

    expect(
      detectXrPlatform(
        'Mozilla/5.0 (X11; Linux x86_64; Quest 3) AppleWebKit/537.36 (KHTML, like Gecko) OculusBrowser/35.0.0.0 SamsungBrowser/4.0 Chrome/128.0.0.0 VR Safari/537.36',
        0
      )
    ).toBe('meta-quest');

    expect(
      detectXrPlatform(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 VisionOS/2.0 Safari/605.1.15',
        5
      )
    ).toBe('apple-vision-os');

    expect(
      detectXrPlatform(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36',
        0
      )
    ).toBe('desktop');
  });

  it('provides clear platform labels and platform-tailored AR guidance messages', () => {
    expect(getXrPlatformLabel('google-xr')).toContain('Google Android XR');
    expect(getXrPlatformLabel('meta-quest')).toContain('Meta Quest');
    expect(getXrPlatformLabel('apple-vision-os')).toContain('Apple visionOS');

    expect(getArUnavailableReason('insecure-context', 'google-xr')).toContain('HTTPS');
    expect(getArUnavailableReason('unsupported', 'apple-vision-os')).toContain('.usdz');
    expect(getArUnavailableReason('unsupported', 'meta-quest')).toContain('Meta Quest');
    expect(getArUnavailableReason('unsupported', 'google-xr')).toContain('Google Android XR');
    expect(DEFAULT_WEBXR_STATUS.activeMode).toBe('none');
    expect(DEFAULT_WEBXR_STATUS.arSupport).toBe('checking');
  });

  it('computes accurate inverse AR rig scales and floor- vs eye-relative tabletop poses', () => {
    expect(AR_SCALE_PRESETS.length).toBe(3);

    const outerR = 40;
    const tabletopScale = computeArRigInverseScale(outerR, getArScalePreset('tabletop').diameterMeters);
    const studioScale = computeArRigInverseScale(outerR, getArScalePreset('studio').diameterMeters);
    const roomScale = computeArRigInverseScale(outerR, getArScalePreset('room-scale').diameterMeters);

    // Larger physical diameters require smaller inverse rig scaling
    expect(tabletopScale).toBeGreaterThan(studioScale);
    expect(studioScale).toBeGreaterThan(roomScale);
    expect(tabletopScale).toBeCloseTo((outerR * 2) / 0.85, 5);

    const floorPose = computeArTabletopRigPose(outerR, 'tabletop', 'local-floor');
    const localPose = computeArTabletopRigPose(outerR, 'tabletop', 'local');

    // In local-floor, star hovers above y=0 floor (negative rig Y offset)
    expect(floorPose.rigPos[1]).toBeLessThan(0);
    // In local (visionOS eye-level fallback), star sits slightly below eye level (positive rig Y offset)
    expect(localPose.rigPos[1]).toBeGreaterThan(0);
    // In both cases, star sits forward along -Z (positive rig Z offset)
    expect(floorPose.rigPos[2]).toBeGreaterThan(0);
    expect(localPose.rigPos[2]).toBeGreaterThan(0);
  });

  it('negotiates immersive-ar sessions progressively when strict runtimes reject optional features', async () => {
    const mockSession = { end: vi.fn() } as unknown as XRSession;
    const requestSession = vi
      .fn()
      .mockRejectedValueOnce(new Error('plane-detection unsupported'))
      .mockRejectedValueOnce(new Error('hit-test unsupported'))
      .mockResolvedValueOnce(mockSession);

    const session = await requestCrossPlatformArSession({ requestSession });
    expect(session).toBe(mockSession);
    expect(requestSession).toHaveBeenCalledTimes(3);
    expect(requestSession).toHaveBeenNthCalledWith(
      1,
      'immersive-ar',
      expect.objectContaining({
        optionalFeatures: expect.arrayContaining(['local-floor', 'hit-test', 'hand-tracking']),
      })
    );
    expect(requestSession).toHaveBeenNthCalledWith(3, 'immersive-ar', {
      optionalFeatures: ['local'],
    });
  });

  it('constructs and disposes the 3D AR hit-test surface placement reticle cleanly', () => {
    const reticle = buildArPlacementReticle();
    expect(reticle.root.name).toBe('ar-hit-test-reticle');
    expect(reticle.root.matrixAutoUpdate).toBe(false);
    expect(reticle.root.visible).toBe(false);
    expect(reticle.root.children.length).toBe(3);
    expect(() => reticle.dispose()).not.toThrow();
  });

  it('exports a valid Spatial AR Quick Look (.usdz) Blob for Apple visionOS', async () => {
    const blob = await exportSystemToUsdzBlob(STAR_SYSTEMS[0], 0, 0.85);
    expect(blob).toBeInstanceOf(Blob);
    expect(blob.type).toBe('model/vnd.usdz+zip');
    expect(blob.size).toBeGreaterThan(1000);
  });
});
