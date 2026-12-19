import { describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import {
  formatCoordinatesLabel,
  getSurfaceSiteSpec,
  JEZERO_CRATER_ATTRIBUTION,
  JEZERO_SITE,
  SURFACE_SITES,
  TRANQUILITY_BASE_SITE,
} from '../../surface/surfaceSites';
import {
  computeHorizonDistanceMeters,
  computeJumpHeightMeters,
} from '../../surface/surfaceAstronomy';
import { LUNAR_BOUNCE_PUSH_MS } from '../../surface/surfaceLocomotion';
import { STAR_SYSTEMS } from '../systems';
const SOLAR_SYSTEM = STAR_SYSTEMS.find((s) => s.id === 'solar') ?? STAR_SYSTEMS[0];
import {
  createMarsSurfaceExperience,
  evaluateMarsDescentStage,
  marsGroundHeightAt,
} from '../../three/surfaceWalk/marsSurfaceScene';
import type { SurfaceWalkTelemetry } from '../../surface/surfaceTypes';

describe('Prompt 21b1: Land on Mars at Jezero Crater', () => {
  it('keeps the Moon Tranquility Base site unchanged', () => {
    expect(SURFACE_SITES.moon).toBe(TRANQUILITY_BASE_SITE);
    expect(TRANQUILITY_BASE_SITE.id).toBe('moon');
    expect(TRANQUILITY_BASE_SITE.siteName).toBe('Tranquility Base');
    expect(TRANQUILITY_BASE_SITE.latDeg).toBe(0.674);
    expect(TRANQUILITY_BASE_SITE.lonDeg).toBe(23.473);
    expect(TRANQUILITY_BASE_SITE.bodyRadiusM).toBe(1_737_400);
    expect(TRANQUILITY_BASE_SITE.gravityMs2).toBe(1.62);
    expect(TRANQUILITY_BASE_SITE.eyeHeightM).toBe(1.7);
    expect(TRANQUILITY_BASE_SITE.hasAtmosphere).toBe(false);
    expect(TRANQUILITY_BASE_SITE.globalMapUrl).toBe('/nasa/maps/moon-lroc-color-2k.jpg');
  });

  it('registers Mars Jezero Crater with measured Perseverance site constants', () => {
    const site = getSurfaceSiteSpec('mars');
    expect(site).toBe(JEZERO_SITE);
    expect(site.missionName).toBe('Perseverance');
    expect(site.landingDateLabel).toBe('18 Feb 2021');
    expect(site.latDeg).toBeCloseTo(18.445, 3);
    expect(site.lonDeg).toBeCloseTo(77.451, 3);
    expect(formatCoordinatesLabel(site.latDeg, site.lonDeg)).toBe('18.445°N, 77.451°E');
    expect(site.bodyRadiusM).toBe(3_389_500);
    expect(site.gravityMs2).toBeCloseTo(3.71, 2);
    expect(site.eyeHeightM).toBe(1.7);
    expect(site.hasAtmosphere).toBe(true);
    expect(site.globalMapUrl).toBe('/nasa/maps/mars.jpg');
    expect(site.descentDurationSec).toBe(40);
    expect(site.surfaceNotice).toBe(JEZERO_CRATER_ATTRIBUTION);
    expect(site.surfaceNotice).toBe(
      'Ground style from Perseverance photos; terrain shape is illustrative.'
    );
  });

  it('computes a Mars horizon of 3.4 km (±0.1 km) at 1.7 m eye height', () => {
    const horizonKm =
      computeHorizonDistanceMeters(JEZERO_SITE.bodyRadiusM, JEZERO_SITE.eyeHeightM) / 1000;
    expect(horizonKm).toBeGreaterThanOrEqual(3.3);
    expect(horizonKm).toBeLessThanOrEqual(3.5);
  });

  it('computes Mars hop height at ~0.44x the Moon hop height for equal launch velocity', () => {
    const moonHop = computeJumpHeightMeters(LUNAR_BOUNCE_PUSH_MS, TRANQUILITY_BASE_SITE.gravityMs2);
    const marsHop = computeJumpHeightMeters(LUNAR_BOUNCE_PUSH_MS, JEZERO_SITE.gravityMs2);
    const ratio = marsHop / moonHop;
    expect(ratio).toBeCloseTo(1.62 / 3.71, 3);
    expect(ratio).toBeCloseTo(0.44, 2);
  });

  it('loads marsSurfaceScene strictly on demand via dynamic import (no static imports)', () => {
    const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
    const viewportSrc = fs.readFileSync(path.resolve('src/components/OrreryViewport.tsx'), 'utf8');

    expect(appSrc).not.toMatch(/marsSurfaceScene/);
    expect(viewportSrc).toMatch(/import\(['"]\.\.\/three\/surfaceWalk\/marsSurfaceScene['"]\)/);
    expect(viewportSrc).not.toMatch(
      /^\s*import\s+(?!type\b).*marsSurfaceScene/m
    );
  });

  it('progresses cleanly through Mars EDL stages and shapes a distant Jezero delta cliff', () => {
    expect(evaluateMarsDescentStage(0.1).label).toBe('Entry glow');
    expect(evaluateMarsDescentStage(0.5).label).toBe('Parachute');
    expect(evaluateMarsDescentStage(0.85).label).toBe('Sky crane');
    expect(evaluateMarsDescentStage(1.0).label).toBe('Touchdown');

    const padY = marsGroundHeightAt(0, 4.5);
    const deltaY = marsGroundHeightAt(0, -1500);
    expect(Math.abs(padY)).toBeLessThan(0.5);
    expect(deltaY).toBeGreaterThan(80);
  });

  it('mounts Perseverance & Ingenuity, skips to surface, and cleanly frees the scene on dispose', () => {
    const removedListeners: string[] = [];
    const fakeEl = {
      addEventListener: vi.fn(),
      removeEventListener: vi.fn((type: string) => removedListeners.push(type)),
      getAttribute: vi.fn(() => null),
      setAttribute: vi.fn(),
      removeAttribute: vi.fn(),
    } as unknown as HTMLElement;

    const camera = new THREE.PerspectiveCamera(46, 16 / 9, 0.2, 4200);
    const xrRig = new THREE.Group();
    const onCompleteExit = vi.fn();
    let latestTel: SurfaceWalkTelemetry | null = null;

    const exp = createMarsSurfaceExperience({
      system: SOLAR_SYSTEM,
      simDays: 0,
      camera,
      domElement: fakeEl,
      maxAnisotropy: 1,
      isSoftwareGl: true,
      environmentTexture: null,
      onTelemetry: (snap) => {
        latestTel = snap;
      },
      onCompleteExit,
    });

    const roverObj = exp.scene.getObjectByName('perseverance_rover_procedural');
    const heliObj = exp.scene.getObjectByName('ingenuity_helicopter_procedural');
    expect(roverObj).toBeTruthy();
    expect(heliObj).toBeTruthy();
    expect((latestTel as SurfaceWalkTelemetry | null)?.siteId).toBe('mars');
    expect((latestTel as SurfaceWalkTelemetry | null)?.descentStageLabel).toBe('Entry glow');

    // Skip descent straight to surface walking
    exp.commands.skipToSurface();
    exp.updateFrame({
      dtSec: 0.016,
      simDays: 0,
      system: SOLAR_SYSTEM,
      isXrPresenting: false,
      xrSession: null,
      xrRig,
      xrCamera: null,
    });
    expect((latestTel as SurfaceWalkTelemetry | null)?.phase).toBe('surface');
    expect(camera.position.y).toBeCloseTo(marsGroundHeightAt(0, 9.5) + 1.7, 2);

    // Back to orbit starts ascent, and dispose clears scene & listeners
    exp.commands.requestBackToOrbit();
    expect((latestTel as SurfaceWalkTelemetry | null)?.phase).toBe('ascending');
    exp.dispose();
    expect(exp.scene.children.length).toBe(0);
    expect(removedListeners).toContain('pointerdown');
  });
});
