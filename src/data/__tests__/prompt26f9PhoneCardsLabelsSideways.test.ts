import { describe, expect, it } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import fs from 'node:fs';
import path from 'node:path';
import { HudBottomSheet } from '../../components/HudBottomSheet';
import { HudContainerProvider } from '../../components/HudContainerContext';
import { NasaSpacecraftInspectorCard } from '../../components/NasaSpacecraftInspectorCard';
import { VoyagerMissionPanel } from '../../components/VoyagerMissionPanel';
import { DockMenuBar } from '../../components/DockMenuBar';
import { NASA_SPACECRAFT_ASSETS } from '../nasa3dResources';
import { STAR_SYSTEMS } from '../systems';
import { GLASS_MODE_CONFIG, GLASS_MODES } from '../glassSetting';
import { contrastRatioOverSky } from '../contrast';
import { computeSheetHeightPx } from '../phoneLayout';
import {
  boxesOverlapWithPadding,
  declutterScreenLabels,
} from '../../utils/labelDeclutter';
import {
  computeOpeningCameraPos,
  computeOpeningViewOffsetY,
  computeOrbitRingCenteredFraming,
  DEFAULT_PHONE_OPENING_BOTTOM_MARGIN_FRACTION,
} from '../../three/openingFrame';
import { BASE_CAMERA_FOV_DEG } from '../../three/interstellarTransition';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const readSrc = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function projectRingMetrics(params: {
  width: number;
  height: number;
  topInsetPx: number;
  bottomInsetPx: number;
  pos: [number, number, number];
  viewOffsetY: number;
  outerOrbitRadius: number;
  fovDeg: number;
}) {
  const { width, height, topInsetPx, bottomInsetPx, pos, viewOffsetY, outerOrbitRadius, fovDeg } =
    params;
  const [vx, vy, vz] = pos;
  const len = Math.hypot(vx, vy, vz);
  const fX = -vx / len;
  const fY = -vy / len;
  const fZ = -vz / len;
  const rLen = Math.hypot(-fZ, fX);
  const rX = -fZ / rLen;
  const rZ = fX / rLen;
  const uX = -rZ * fY;
  const uY = rZ * fX - rX * fZ;
  const uZ = rX * fY;
  const tanHalfV = Math.tan((fovDeg * Math.PI) / 360);
  const tanHalfH = tanHalfV * (width / height);

  let minY = Infinity;
  let maxY = -Infinity;
  let minX = Infinity;
  let maxX = -Infinity;
  for (let i = 0; i < 360; i++) {
    const theta = (i * 2 * Math.PI) / 360;
    const px = outerOrbitRadius * Math.cos(theta) - vx;
    const py = -vy;
    const pz = outerOrbitRadius * Math.sin(theta) - vz;
    const depth = px * fX + py * fY + pz * fZ;
    const xc = px * rX + pz * rZ;
    const yc = px * uX + py * uY + pz * uZ;
    const sx = (1 + xc / (depth * tanHalfH)) * 0.5 * width;
    const sy = (1 - yc / (depth * tanHalfV)) * 0.5 * height - viewOffsetY;
    if (sx < minX) minX = sx;
    if (sx > maxX) maxX = sx;
    if (sy < minY) minY = sy;
    if (sy > maxY) maxY = sy;
  }
  const freeH = height - topInsetPx - bottomInsetPx;
  const topGapPct = ((minY - topInsetPx) / freeH) * 100;
  const bottomGapPct = ((height - bottomInsetPx - maxY) / freeH) * 100;
  return {
    freeH,
    minX,
    maxX,
    minY,
    maxY,
    fillYPct: ((maxY - minY) / freeH) * 100,
    topGapPct,
    bottomGapPct,
    gapDiffPct: Math.abs(topGapPct - bottomGapPct),
  };
}

function countCloseButtons(html: string): number {
  const matches = html.match(/aria-label="[^"]*(?:Close|Exit planet focus)[^"]*"/g) ?? [];
  return matches.length;
}

describe('Prompt 26f9 — Phone cards, labels, Glass backing, and sideways opening fit', () => {
  const viewports = [
    { label: '390x844 upright', w: 390, h: 844, hudTop: 96, hudBottom: 80 },
    { label: '375x812 upright', w: 375, h: 812, hudTop: 96, hudBottom: 80 },
    { label: '812x375 sideways', w: 812, h: 375, hudTop: 52, hudBottom: 80 },
  ];

  it('(a) fits phone sheet height to content, shows facts/buttons, and keeps >= 1.3 line-height without subtitle clipping', () => {
    const indexCss = readSrc('src/index.css');
    const lineHeightMatch = indexCss.match(/--text-caption-2--line-height:\s*([0-9.]+)/);
    expect(lineHeightMatch).not.toBeNull();
    expect(Number(lineHeightMatch![1])).toBeGreaterThanOrEqual(1.3);

    // Short content never stretches to full viewport height
    expect(
      computeSheetHeightPx({ contentPx: 140, headerPx: 52, minPx: 52, maxPx: 620 })
    ).toBe(192);
    expect(
      computeSheetHeightPx({ contentPx: 180, headerPx: 52, minPx: 52, maxPx: 243 })
    ).toBe(232);

    const hudSheetSrc = readSrc('src/components/HudBottomSheet.tsx');
    // Prompt 26f21: sheet height derives strictly from snap + viewport (no unmeasured fallback or prevTitleRef latch)
    expect(hudSheetSrc).toContain('getSnapHeightPx(snap, heights)');
    expect(hudSheetSrc).not.toContain('unmeasuredFallbackFull');
    expect(hudSheetSrc).not.toContain('prevTitleRef');
    expect(hudSheetSrc).toContain('leading-snug');

    const parker = NASA_SPACECRAFT_ASSETS['parker-solar-probe'];
    for (const vp of viewports) {
      const craftHtml = renderToStaticMarkup(
        React.createElement(
          HudContainerProvider,
          { value: { inSheet: true, layoutMode: 'phone-sheet' } },
          React.createElement(
            HudBottomSheet,
            {
              title: parker.name,
              snap: 'full',
              onChangeSnap: () => {},
              viewportHeightPx: vp.h,
              hudTopPx: vp.hudTop,
              hudBottomPx: vp.hudBottom,
              reducedMotion: true,
              chips: [],
              onCloseActive: () => {},
              closeLabel: `Close ${parker.name}`,
              isPlaying: true,
              speedLabel: '1 d/s',
              onTogglePlay: () => {},
              children: React.createElement(NasaSpacecraftInspectorCard, {
                asset: parker,
                timeSlowedNotice: 'Time slowed to follow Parker Solar',
                onRestoreSpeed: () => {},
                isPlaying: true,
                speedLabel: '1 d/s',
                onTogglePlay: () => {},
                onRecenter: () => {},
                onFocusHost: () => {},
                onClose: () => {},
              }),
            }
          )
        )
      );
      expect(craftHtml, `${vp.label} craft facts`).toContain('Recenter');
      expect(craftHtml, `${vp.label} craft subtitle`).not.toContain(
        'text-[11px] text-sky-300/95 truncate'
      );
      expect(craftHtml, `${vp.label} craft leading-snug`).toContain('leading-snug');

      const voyagerHtml = renderToStaticMarkup(
        React.createElement(
          HudContainerProvider,
          { value: { inSheet: true, layoutMode: 'phone-sheet' } },
          React.createElement(
            HudBottomSheet,
            {
              title: 'Voyager 1 & 2',
              snap: 'full',
              onChangeSnap: () => {},
              viewportHeightPx: vp.h,
              hudTopPx: vp.hudTop,
              hudBottomPx: vp.hudBottom,
              reducedMotion: true,
              chips: [],
              onCloseActive: () => {},
              closeLabel: 'Close Voyager',
              children: React.createElement(VoyagerMissionPanel, {
                epochDate: new Date('2026-06-01T00:00:00Z'),
                activeSystemId: 'solar',
                selectedVoyagerId: 'voyager-1',
                showHeliopause: true,
                onSelectVoyager: () => {},
                onFocusVoyager: () => {},
                onToggleHeliopause: () => {},
                onSwitchToSolarSystem: () => {},
                onClose: () => {},
              }),
            }
          )
        )
      );
      expect(voyagerHtml, `${vp.label} voyager facts`).toContain('From Sun');
      expect(voyagerHtml, `${vp.label} voyager focus`).toContain('Focus 3D');
      expect(voyagerHtml, `${vp.label} voyager subtitle unwrapped`).toContain(
        'text-[11px] leading-snug'
      );
    }

    const telemetrySrc = readSrc('src/components/TelemetryCard.tsx');
    expect(telemetrySrc).toContain("inSheet ? 'break-words' : 'truncate'");
  });

  it('(b) renders exactly one close (X) button inside every phone card (sheet header only)', () => {
    const cassini = NASA_SPACECRAFT_ASSETS['cassini-huygens'];
    const craftHtml = renderToStaticMarkup(
      React.createElement(
        HudContainerProvider,
        { value: { inSheet: true, layoutMode: 'phone-sheet' } },
        React.createElement(
          HudBottomSheet,
          {
            title: cassini.name,
            snap: 'full',
            onChangeSnap: () => {},
            viewportHeightPx: 844,
            hudTopPx: 96,
            hudBottomPx: 80,
            reducedMotion: true,
            chips: [],
            onCloseActive: () => {},
            closeLabel: `Close ${cassini.name}`,
            children: React.createElement(NasaSpacecraftInspectorCard, {
              asset: cassini,
              onRecenter: () => {},
              onFocusHost: () => {},
              onClose: () => {},
            }),
          }
        )
      )
    );
    expect(countCloseButtons(craftHtml)).toBe(1);

    const voyagerHtml = renderToStaticMarkup(
      React.createElement(
        HudContainerProvider,
        { value: { inSheet: true, layoutMode: 'phone-sheet' } },
        React.createElement(
          HudBottomSheet,
          {
            title: 'Voyager 1 & 2',
            snap: 'full',
            onChangeSnap: () => {},
            viewportHeightPx: 844,
            hudTopPx: 96,
            hudBottomPx: 80,
            reducedMotion: true,
            chips: [],
            onCloseActive: () => {},
            closeLabel: 'Close Voyager 1 & 2',
            children: React.createElement(VoyagerMissionPanel, {
              epochDate: new Date('2026-06-01T00:00:00Z'),
              activeSystemId: 'solar',
              selectedVoyagerId: 'voyager-1',
              showHeliopause: false,
              onSelectVoyager: () => {},
              onFocusVoyager: () => {},
              onToggleHeliopause: () => {},
              onSwitchToSolarSystem: () => {},
              onClose: () => {},
            }),
          }
        )
      )
    );
    expect(countCloseButtons(voyagerHtml)).toBe(1);

    // TelemetryCard also suppresses its inner X button when inSheet is true (lives strictly in the !inSheet branch)
    const telemetrySrc = readSrc('src/components/TelemetryCard.tsx');
    const bodyTitleMarker = telemetrySrc.lastIndexOf(
      "data-testid={inSheet ? 'telemetry-card-title-block' : undefined}"
    );
    const bodyInSheetStart = telemetrySrc.indexOf('{inSheet ? (', bodyTitleMarker);
    const bodyDesktopStart = telemetrySrc.indexOf(') : (', bodyInSheetStart);
    const closeBtnPos = telemetrySrc.indexOf('aria-label="Exit planet focus"', bodyTitleMarker);
    expect(bodyInSheetStart).toBeGreaterThan(-1);
    expect(bodyDesktopStart).toBeGreaterThan(bodyInSheetStart);
    expect(closeBtnPos).toBeGreaterThan(bodyDesktopStart);
    const voyagerSrc = readSrc('src/components/VoyagerMissionPanel.tsx');
    expect(voyagerSrc).toMatch(/\{!inSheet && \(\s*<button[\s\S]*?aria-label="Close Voyager Tracker"/);
  });

  it('(c) hides floating speed chip, Albedo Maps chip, Orbital Phasing panel, and Auto Orbit pill while a phone card is open', () => {
    const baseDockProps = {
      system: STAR_SYSTEMS[0],
      systems: STAR_SYSTEMS,
      focusedBodyId: 'earth',
      onSelectBody: () => {},
      onFastTravel: () => {},
      onResetOverview: () => {},
      onFocusSun: () => {},
      isPlaying: true,
      timeScaleDaysPerSec: 1,
      effectiveTimeScale: 1,
      isTimeScaleTransitioning: false,
      onChangeTimeScale: () => {},
      onResetEpoch: () => {},
      formattedEpoch: '2026-06-01',
      onJumpToDate: () => {},
      onTogglePlay: () => {},
      speedPresetsOpen: false,
      onOpenSpeedPresets: () => {},
      cameraViewMode: 'isometric' as const,
      onChangeCameraViewMode: () => {},
      webXrStatus: {
        supported: false,
        vrSupported: false,
        arSupported: false,
        presenting: false,
        mode: 'none' as const,
        notice: null,
      } as never,
      onToggleVrMode: () => {},
      onToggleArMode: () => {},
      vrEnvironment: 'deep-space' as const,
      activeVrEnvPreset: {
        id: 'deep-space' as const,
        label: 'Deep Space',
        description: 'Pure deep space',
        skyTopHex: '#02040a',
        skyBottomHex: '#000000',
        ambientMultiplier: 1,
        starGain: 1,
        gridOpacity: 0.2,
      } as never,
      eclipseDilatedSpeed: 0.12,
      onOpenArHub: () => {},
      onOpenVrEnv: () => {},
      displaySettings: {
        showOrbits: true,
        showLabels: true,
        showMoons: true,
        showAsteroidBelt: true,
        showKuiperBelt: true,
        showConstellations: false,
        showCelestialSphere: false,
        showEclipticGrid: false,
        showHabitableZone: false,
        showMilkyWay: true,
        starGlowIntensity: 1,
        sunIntensity: 1,
        bloomEnabled: true,
        dynamicLighting: true,
        ambientStarlight: true,
        lightingEnv: 'deep-space' as const,
        surfaceMaterialSource: 'procedural' as const,
      } as never,
      onToggleSetting: () => {},
      onUpdateSettings: () => {},
      onOpenOrbitColors: () => {},
      cameraEasingCurve: 'critically-damped' as never,
      isCameraSpringCustomized: false,
      activeEasingPreset: {
        id: 'critically-damped' as const,
        label: 'Crisp',
        description: 'Crisp lock',
        stiffness: 38,
        damping: 12.3,
        mass: 1,
        maxSpeed: 50,
      } as never,
      effectiveCameraSpring: { stiffness: 38, damping: 12.3, mass: 1, maxSpeed: 50 } as never,
      activeEasingSpringMetrics: {
        zeta: 1,
        omega0: 6.16,
        settlingTimeSec: 0.9,
        overshootPct: 0,
      } as never,
      activeEasingSparklinePath: 'M0,10 L10,0',
      springRegimeLabel: 'Critical',
      showTrajectoryParticles: false,
      onToggleTrajectoryParticles: () => {},
      onSelectEasingPreset: () => {},
      onOpenCameraSpring: () => {},
      galaxyView: false,
      onToggleGalaxyView: () => {},
      fastTravelTransit: null,
      discoveryMode: false,
      dockCollapsed: false,
      isPhone: true,
    };

    const dockOpenHtml = renderToStaticMarkup(
      React.createElement(DockMenuBar, { ...baseDockProps, phoneCardOpen: true })
    );
    expect(dockOpenHtml).not.toContain('eclipse-slowdown-notice');

    const dockClosedHtml = renderToStaticMarkup(
      React.createElement(DockMenuBar, { ...baseDockProps, phoneCardOpen: false })
    );
    expect(dockClosedHtml).toContain('eclipse-slowdown-notice');
    expect(dockClosedHtml).toContain('Eclipse 0.12 d/s');

    const appSrc = readSrc('src/App.tsx');
    expect(appSrc).toContain('phoneCardOpen={hasPhoneSheetShown}');
    expect(appSrc).toMatch(/!surfaceWalkBodyId &&\s*!hasPhoneSheetShown &&\s*autoAnimateTransitions/);

    const viewportSrc = readSrc('src/components/OrreryViewport.tsx');
    expect(viewportSrc).toMatch(
      /interiorJourneyStep === null &&\s*!realSizeSpacecraftId &&\s*!surfaceWalkBodyId &&\s*\(!phoneCardOpen \|\| isPhoneBannerMode\) &&/
    );
  });

  it('(d) excludes scene labels from open phone sheet and keeps >= 4.5:1 backing contrast across Clear, Tinted, and Solid Glass modes', () => {
    const hudSheetSrc = readSrc('src/components/HudBottomSheet.tsx');
    expect(hudSheetSrc).toContain('z-[35]');
    expect(hudSheetSrc).toContain('data-label-keepout="true"');
    expect(hudSheetSrc).toContain('hud-sheet-backing');

    const viewportSrc = readSrc('src/components/OrreryViewport.tsx');
    expect(viewportSrc).toContain('[data-testid="hud-bottom-sheet"]');

    const indexCss = readSrc('src/index.css');
    const backingMatch = indexCss.match(/\.hud-sheet-backing\s*\{[^}]*rgba\((\d+,\s*\d+,\s*\d+,\s*[0-9.]+)\)/);
    expect(backingMatch).not.toBeNull();
    const sheetSurface = `rgba(${backingMatch![1]})`;

    // Even in every Glass mode (and even if Clear mode chips become more transparent), sheet backing keeps >= 4.5:1
    for (const mode of GLASS_MODES) {
      expect(GLASS_MODE_CONFIG[mode].id).toBe(mode);
      expect(
        contrastRatioOverSky('#f1f5f9', sheetSurface, '#ffffff'),
        `${mode} body text`
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatioOverSky('#cbd5e1', sheetSurface, '#ffffff'),
        `${mode} secondary text`
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatioOverSky('#94a3b8', sheetSurface, '#ffffff'),
        `${mode} muted text`
      ).toBeGreaterThanOrEqual(4.5);
    }

    // Scene labels overlapping an open phone sheet rect are hidden by declutterScreenLabels
    const sheetRect = { left: 12, top: 480, right: 378, bottom: 764 };
    const placed = declutterScreenLabels(
      [
        {
          id: 'body:earth',
          x: 195,
          y: 560,
          width: 72,
          height: 24,
          priority: 1000,
          distance: 40,
          bypassCap: true,
        },
        {
          id: 'body:mars',
          x: 195,
          y: 260,
          width: 72,
          height: 24,
          priority: 750,
          distance: 60,
          bypassCap: true,
        },
      ],
      {
        viewportWidth: 390,
        viewportHeight: 844,
        hudTopPx: 96,
        hudBottomPx: 80,
        keepOutRects: [sheetRect],
      }
    );
    expect(placed.get('body:earth')?.visible).toBe(false);
    expect(placed.get('body:mars')?.visible).toBe(true);
  });

  it('(e) makes craft labels yield to Sol (Sun) and planet labels by moving aside or hiding', () => {
    const placements = declutterScreenLabels(
      [
        {
          id: 'body:sol',
          x: 400,
          y: 200,
          width: 84,
          height: 24,
          priority: 975,
          distance: 140,
          bypassCap: true,
        },
        {
          id: 'nasa:parker',
          x: 402,
          y: 202,
          width: 104,
          height: 34,
          priority: 520,
          distance: 138,
          fallbackOffsetY: [28, -28],
          fallbackPositions: [
            { x: 476, y: 202 },
            { x: 328, y: 202 },
          ],
        },
      ],
      {
        viewportWidth: 812,
        viewportHeight: 375,
        hudTopPx: 52,
        hudBottomPx: 80,
        craftBodyClearancePx: 10,
      }
    );
    const sol = placements.get('body:sol')!;
    const parker = placements.get('nasa:parker')!;
    expect(sol.visible).toBe(true);
    if (parker.visible) {
      expect(boxesOverlapWithPadding(sol.box!, parker.box!, 10)).toBe(false);
    }

    // Even a selected craft yields to Sol and planets
    const viewportSrc = readSrc('src/components/OrreryViewport.tsx');
    expect(viewportSrc).toContain('curFocus === builtStar.data.id ? 1000 : 975');
    expect(viewportSrc).toContain(
      "isCraftSelected ? 740 : craftId === 'hubble' && curFocus === 'earth' ? 530 : 520"
    );
    expect(viewportSrc).toContain('craftBodyClearancePx: 10');
  });

  it('(f) fills >= 75% of the measured band on sideways 812x375 and 812x320 with 12% bottom margin while keeping upright/desktop unchanged', () => {
    const solar = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
    const neptune = solar.planets.find((p) => p.id === 'neptune')!;
    const outerR = neptune.orbitRadiusScene;
    const viewDir = solar.defaultCameraPos;

    for (const sc of [
      { label: '812x375', width: 812, height: 375, topInsetPx: 52, bottomInsetPx: 80 },
      { label: '812x320 Safari', width: 812, height: 320, topInsetPx: 52, bottomInsetPx: 80 },
      { label: '812x375 canvas / 812x320 visible', width: 812, height: 375, topInsetPx: 52, bottomInsetPx: 135 },
    ]) {
      const framing = computeOrbitRingCenteredFraming({
        width: sc.width,
        height: sc.height,
        topInsetPx: sc.topInsetPx,
        bottomInsetPx: sc.bottomInsetPx,
        fovDeg: BASE_CAMERA_FOV_DEG,
        outerOrbitRadius: outerR,
        viewDirection: viewDir,
        bottomMarginFraction: DEFAULT_PHONE_OPENING_BOTTOM_MARGIN_FRACTION,
      });
      const m = projectRingMetrics({
        width: sc.width,
        height: sc.height,
        topInsetPx: sc.topInsetPx,
        bottomInsetPx: sc.bottomInsetPx,
        pos: framing.pos,
        viewOffsetY: framing.viewOffsetY,
        outerOrbitRadius: outerR,
        fovDeg: BASE_CAMERA_FOV_DEG,
      });
      expect(m.fillYPct, `${sc.label} fillY >= 75%`).toBeGreaterThanOrEqual(75);
      expect(m.bottomGapPct, `${sc.label} bottomGap >= 12%`).toBeGreaterThanOrEqual(11.95);
      expect(m.gapDiffPct, `${sc.label} centred`).toBeLessThanOrEqual(4);
    }

    // Desktop & upright phone unchanged within 2%
    const desktopOffset = computeOpeningViewOffsetY(900, 56, 36);
    const desktopPos = computeOpeningCameraPos(
      1440,
      900,
      56,
      36,
      BASE_CAMERA_FOV_DEG,
      outerR,
      viewDir,
      undefined,
      desktopOffset
    );
    expect(Math.hypot(...desktopPos)).toBeCloseTo(140.7, 0);

    const uprightOffset = computeOpeningViewOffsetY(844, 96, 80);
    const uprightPos = computeOpeningCameraPos(
      390,
      844,
      96,
      80,
      BASE_CAMERA_FOV_DEG,
      outerR,
      viewDir,
      undefined,
      uprightOffset,
      DEFAULT_PHONE_OPENING_BOTTOM_MARGIN_FRACTION
    );
    expect(Math.hypot(...uprightPos)).toBeGreaterThan(250);
  });

  it('(g) keeps the main entry chunk under 1,400,000 bytes', () => {
    const assetsDir = path.join(ROOT, 'dist', 'assets');
    if (!fs.existsSync(assetsDir)) return;
    const entryFiles = fs
      .readdirSync(assetsDir)
      .filter((f) => /^index-.*\.js$/.test(f) && !f.endsWith('.map'));
    expect(entryFiles.length).toBeGreaterThan(0);
    for (const file of entryFiles) {
      const size = fs.statSync(path.join(assetsDir, file)).size;
      expect(size, `${file} must be < 1,400,000 bytes`).toBeLessThan(1_400_000);
    }
  });
});
