import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import * as THREE from 'three';
import {
  JEZERO_SITE,
  SURFACE_SITES,
  TRANQUILITY_BASE_SITE,
  VENERA13_SITE,
  getSurfaceSiteSpec,
} from '../../surface/surfaceSites';
import {
  VENERA13_EDL_SPEED_TABLE,
  VENUS_JUMP_PUSH_MS,
  VENUS_WALK_SPEED_MS,
  createVenusSurfaceExperience,
  evaluateVenera13EdlSpeedMs,
  evaluateVenusDescentStage,
} from '../../three/surfaceWalk/venusSurfaceScene';
import { STAR_SYSTEMS } from '../systems';
import type { SurfaceWalkTelemetry } from '../../surface/surfaceTypes';

const SOLAR_SYSTEM = STAR_SYSTEMS.find((s) => s.id === 'solar') ?? STAR_SYSTEMS[0];

function createMockDomElement() {
  const listeners = new Map<string, Set<EventListener>>();
  const attrs = new Map<string, string>();
  return {
    addEventListener: vi.fn((type: string, cb: EventListener) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(cb);
    }),
    removeEventListener: vi.fn((type: string, cb: EventListener) => {
      listeners.get(type)?.delete(cb);
    }),
    getAttribute: vi.fn((name: string) => attrs.get(name) ?? null),
    setAttribute: vi.fn((name: string, val: string) => {
      attrs.set(name, val);
    }),
    removeAttribute: vi.fn((name: string) => {
      attrs.delete(name);
    }),
    _listeners: listeners,
  };
}

describe('Prompt 21b2 — Land on Venus at Venera 13 site', () => {
  it('keeps Moon and Mars site entries unchanged', () => {
    expect(TRANQUILITY_BASE_SITE.id).toBe('moon');
    expect(TRANQUILITY_BASE_SITE.latDeg).toBe(0.674);
    expect(TRANQUILITY_BASE_SITE.lonDeg).toBe(23.473);
    expect(TRANQUILITY_BASE_SITE.gravityMs2).toBe(1.62);
    expect(TRANQUILITY_BASE_SITE.bodyRadiusM).toBe(1_737_400);
    expect(TRANQUILITY_BASE_SITE.hasAtmosphere).toBe(false);

    expect(JEZERO_SITE.id).toBe('mars');
    expect(JEZERO_SITE.latDeg).toBe(18.445);
    expect(JEZERO_SITE.lonDeg).toBe(77.451);
    expect(JEZERO_SITE.gravityMs2).toBe(3.71);
    expect(JEZERO_SITE.bodyRadiusM).toBe(3_389_500);
    expect(JEZERO_SITE.hasAtmosphere).toBe(true);
    expect(JEZERO_SITE.globalMapUrl).toBe('/nasa/maps/mars.jpg');
  });

  it('registers Venera 13 with NASA NSSDCA coordinates, gravity, radius, and honest notice', () => {
    const venus = getSurfaceSiteSpec('venus');
    expect(venus).toBe(VENERA13_SITE);
    expect(SURFACE_SITES.venus).toBe(VENERA13_SITE);
    expect(venus.landingDateLabel).toBe('1 March 1982');
    expect(venus.latDeg).toBe(-7.5);
    expect(venus.lonDeg).toBe(303.0);
    expect(venus.bodyRadiusM).toBe(6_051_800);
    expect(venus.gravityMs2).toBe(8.87);
    expect(venus.eyeHeightM).toBe(1.7);
    expect(venus.hasAtmosphere).toBe(true);
    expect(venus.globalMapUrl).toBe('/nasa/maps/venus.jpg');
    expect(venus.surfaceNotice).toBe(
      'Ground style from Venera 13 photos; terrain shape is illustrative.'
    );
    expect(VENUS_WALK_SPEED_MS).toBeGreaterThan(0);
    expect(VENUS_WALK_SPEED_MS).toBeLessThan(1.0);
    expect(VENUS_JUMP_PUSH_MS).toBeGreaterThan(0);
  });

  it('shows Land on Venus button and survival copy in TelemetryCard', () => {
    const cardSrc = readFileSync(resolve('src/components/TelemetryCard.tsx'), 'utf-8');
    expect(cardSrc).toContain('Land on Venus');
    expect(cardSrc).toContain("onStartSurfaceWalk?.('venus')");
    expect(cardSrc).toContain(
      'No human could survive here: about 92 times Earth&apos;s air pressure and 465 °C. This is what the Venera landers saw.'
    );
    const hudSrc = readFileSync(resolve('src/components/SurfaceWalkHud.tsx'), 'utf-8');
    expect(hudSrc).toContain('Overcast · no Sun visible');
    expect(hudSrc).toContain('hideSunElevation');
  });

  it('evaluates Venera 13 EDL speed table monotonically down to ~7.5 m/s touchdown', () => {
    expect(VENERA13_EDL_SPEED_TABLE.length).toBeGreaterThanOrEqual(7);
    expect(evaluateVenera13EdlSpeedMs(0)).toBeCloseTo(7.5, 2);
    expect(evaluateVenera13EdlSpeedMs(47_000)).toBeCloseTo(28, 1);
    expect(evaluateVenera13EdlSpeedMs(70_000)).toBeCloseTo(65, 1);
    expect(evaluateVenera13EdlSpeedMs(120_000)).toBeCloseTo(11_200, 0);

    for (let i = 0; i < VENERA13_EDL_SPEED_TABLE.length - 1; i++) {
      expect(VENERA13_EDL_SPEED_TABLE[i].speedMs).toBeGreaterThan(
        VENERA13_EDL_SPEED_TABLE[i + 1].speedMs
      );
      expect(VENERA13_EDL_SPEED_TABLE[i].altitudeM).toBeGreaterThan(
        VENERA13_EDL_SPEED_TABLE[i + 1].altitudeM
      );
    }

    expect(evaluateVenusDescentStage(90_000).id).toBe('entry');
    expect(evaluateVenusDescentStage(60_000).id).toBe('parachute');
    expect(evaluateVenusDescentStage(20_000).id).toBe('aerobrake');
    expect(evaluateVenusDescentStage(0).id).toBe('touchdown');
  });

  it('lazy-loads Venus surface scene only on demand without importing Moon or Mars scenes', () => {
    const appSrc = readFileSync(resolve('src/App.tsx'), 'utf-8');
    expect(appSrc).not.toContain('venusSurfaceScene');

    const viewportSrc = readFileSync(resolve('src/components/OrreryViewport.tsx'), 'utf-8');
    expect(viewportSrc).toContain("import('../three/surfaceWalk/venusSurfaceScene')");
    expect(viewportSrc).not.toMatch(/import\s+\{[^}]*\}\s+from\s+['"]\.\.\/three\/surfaceWalk\/venusSurfaceScene['"]/);
    expect(viewportSrc).toContain("import type { VenusSurfaceExperienceHandle }");

    const venusSrc = readFileSync(resolve('src/three/surfaceWalk/venusSurfaceScene.ts'), 'utf-8');
    expect(venusSrc).not.toContain('moonSurfaceScene');
    expect(venusSrc).not.toContain('marsSurfaceScene');
  });

  it('creates an overcast Venus scene with no Sun disc/stars, procedural lander, parachute release, and clean dispose', () => {
    const dom = createMockDomElement();
    const camera = new THREE.PerspectiveCamera(46, 16 / 9, 0.2, 4200);
    const xrRig = new THREE.Group();
    let latestTel: SurfaceWalkTelemetry | null = null;
    const onCompleteExit = vi.fn();

    const exp = createVenusSurfaceExperience({
      system: SOLAR_SYSTEM,
      simDays: 0,
      camera,
      domElement: dom as unknown as HTMLElement,
      maxAnisotropy: 4,
      isSoftwareGl: true,
      environmentTexture: null,
      onTelemetry: (snap) => {
        latestTel = snap;
      },
      onCompleteExit,
    });

    // No Sun disc or stars in telemetry or sky shader
    expect(latestTel).not.toBeNull();
    expect(latestTel!.hideSunElevation).toBe(true);
    expect(latestTel!.starsVisible).toBe(false);
    expect(latestTel!.sunElevationDeg).toBe(0);
    expect(latestTel!.hasStarsToggle).toBe(false);
    expect(latestTel!.hasLightOverride).toBe(false);
    expect(latestTel!.hideEarthPhase).toBe(true);

    const skyDome = exp.scene.getObjectByName('venus_overcast_sky_dome') as THREE.Mesh | undefined;
    expect(skyDome).toBeDefined();
    const skyMat = skyDome!.material as THREE.ShaderMaterial;
    expect(skyMat.fragmentShader).not.toMatch(/uSun|sunDisc|star/i);

    // Procedural Venera 13 lander present
    const lander = exp.scene.getObjectByName('venera13_lander_procedural');
    expect(lander).toBeDefined();

    const step = (dtSec = 0.05) =>
      exp.updateFrame({
        dtSec,
        simDays: 0,
        system: SOLAR_SYSTEM,
        isXrPresenting: false,
        xrSession: null,
        xrRig,
        xrCamera: null,
      });

    // Orbital proxy globe inside camera.far during high descent
    const orbitalGlobe = exp.scene.getObjectByName('venus_orbital_globe') as THREE.Mesh | undefined;
    expect(orbitalGlobe).toBeDefined();
    step(0.05);
    expect(orbitalGlobe!.position.length()).toBeLessThan(camera.far);

    // Advance into parachute stage (~60 km -> t ≈ 0.20 of 40 s = 8 s -> 160 steps of 0.05 s)
    const parachute = exp.scene.getObjectByName('venus_parachute_group')!;
    for (let i = 0; i < 160; i++) {
      step(0.05);
    }
    expect(parachute.visible).toBe(true);

    // Advance past the 1.5 s parachute release drift (16..17.5 s) into aerobrake free fall
    for (let i = 0; i < 220; i++) {
      step(0.05);
    }
    expect(parachute.visible).toBe(false);

    // Skip to surface and check sky dome fits inside camera.far
    exp.commands.skipToSurface();
    step(0.05);
    expect(latestTel!.phase).toBe('surface');
    expect(parachute.visible).toBe(false);
    const skyRadius = (skyDome!.geometry as THREE.SphereGeometry).parameters.radius;
    expect(skyRadius).toBeLessThan(camera.far);

    // Clean disposal
    expect(dom.addEventListener).toHaveBeenCalledWith('pointerdown', expect.any(Function));
    exp.dispose();
    expect(dom.removeEventListener).toHaveBeenCalledWith('pointerdown', expect.any(Function));
    expect(exp.scene.children.length).toBe(0);
  });
});
