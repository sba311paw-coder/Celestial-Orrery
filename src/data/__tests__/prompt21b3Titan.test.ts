import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import * as THREE from 'three';
import {
  HUYGENS_SITE,
  JEZERO_SITE,
  SURFACE_SITES,
  TRANQUILITY_BASE_SITE,
  VENERA13_SITE,
  getSurfaceSiteSpec,
} from '../../surface/surfaceSites';
import {
  HUYGENS_EDL_SPEED_TABLE,
  TITAN_JUMP_PUSH_MS,
  TITAN_WALK_SPEED_MS,
  createTitanSurfaceExperience,
  evaluateHuygensEdlSpeedMs,
  evaluateTitanDescentAltitudeM,
  evaluateTitanDescentStage,
} from '../../three/surfaceWalk/titanSurfaceScene';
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
  };
}

describe('Prompt 21b3 — Land on Titan at the Huygens site', () => {
  it('keeps Moon, Mars, and Venus site entries unchanged', () => {
    expect(TRANQUILITY_BASE_SITE.id).toBe('moon');
    expect(TRANQUILITY_BASE_SITE.latDeg).toBe(0.674);
    expect(TRANQUILITY_BASE_SITE.lonDeg).toBe(23.473);
    expect(TRANQUILITY_BASE_SITE.gravityMs2).toBe(1.62);
    expect(TRANQUILITY_BASE_SITE.bodyRadiusM).toBe(1_737_400);

    expect(JEZERO_SITE.id).toBe('mars');
    expect(JEZERO_SITE.latDeg).toBe(18.445);
    expect(JEZERO_SITE.lonDeg).toBe(77.451);
    expect(JEZERO_SITE.gravityMs2).toBe(3.71);
    expect(JEZERO_SITE.bodyRadiusM).toBe(3_389_500);

    expect(VENERA13_SITE.id).toBe('venus');
    expect(VENERA13_SITE.latDeg).toBe(-7.5);
    expect(VENERA13_SITE.lonDeg).toBe(303.0);
    expect(VENERA13_SITE.gravityMs2).toBe(8.87);
    expect(VENERA13_SITE.bodyRadiusM).toBe(6_051_800);
  });

  it('registers Huygens site with measured coordinates, gravity, radius, 3.0 km horizon, and honest notice', () => {
    const titan = getSurfaceSiteSpec('titan');
    expect(titan).toBe(HUYGENS_SITE);
    expect(SURFACE_SITES.titan).toBe(HUYGENS_SITE);
    expect(titan.landingDateLabel).toBe('14 January 2005');
    expect(titan.latDeg).toBe(-10.57);
    expect(titan.lonDeg).toBe(192.34);
    expect(titan.bodyRadiusM).toBe(2_574_700);
    expect(titan.gravityMs2).toBe(1.35);
    expect(titan.eyeHeightM).toBe(1.7);
    expect(titan.hasAtmosphere).toBe(true);
    expect(titan.globalMapUrl).toBe('/nasa/maps/titan.jpg');
    expect(titan.surfaceNotice).toBe(
      'Ground style from the Huygens surface photo; terrain shape is illustrative.'
    );

    const horizonKm = Math.sqrt(2 * titan.bodyRadiusM * titan.eyeHeightM + titan.eyeHeightM ** 2) / 1000;
    expect(horizonKm).toBeCloseTo(3.0, 1);

    // Hop on Titan (1.35 m/s², 2.75 m/s) goes higher than on the Moon (1.62 m/s², 2.65 m/s)
    const titanApex = (TITAN_JUMP_PUSH_MS ** 2) / (2 * titan.gravityMs2);
    const moonApex = (2.65 ** 2) / (2 * 1.62);
    expect(titanApex).toBeGreaterThan(moonApex);
    expect(TITAN_WALK_SPEED_MS).toBeGreaterThan(0);
  });

  it('shows Land on Titan button and required copy in TelemetryCard', () => {
    const cardSrc = readFileSync(resolve('src/components/TelemetryCard.tsx'), 'utf-8');
    expect(cardSrc).toContain('Land on Titan');
    expect(cardSrc).toContain("onStartSurfaceWalk?.('titan')");
    expect(cardSrc).toContain(
      'About −179 °C and 1.5 times Earth&apos;s air pressure. Light is about a thousandth of Earth&apos;s daylight; brightened here so you can see.'
    );
  });

  it('evaluates Huygens EDL speed table monotonically down to ~4.5 m/s and gives ~10 s parachute time', () => {
    expect(HUYGENS_EDL_SPEED_TABLE.length).toBeGreaterThanOrEqual(6);
    expect(evaluateHuygensEdlSpeedMs(0)).toBeCloseTo(4.5, 2);
    expect(evaluateHuygensEdlSpeedMs(40_000)).toBeCloseTo(8.5, 1);
    for (let i = 0; i < HUYGENS_EDL_SPEED_TABLE.length - 1; i++) {
      expect(HUYGENS_EDL_SPEED_TABLE[i].speedMs).toBeGreaterThan(
        HUYGENS_EDL_SPEED_TABLE[i + 1].speedMs
      );
    }

    const dt = 0.05;
    let chuteSec = 0;
    for (let t = 0; t < 40; t += dt) {
      const stage = evaluateTitanDescentStage(evaluateTitanDescentAltitudeM(t, 40)).id;
      if (stage === 'main-chute' || stage === 'stabiliser-chute') chuteSec += dt;
    }
    expect(chuteSec).toBeGreaterThanOrEqual(9);
    expect(chuteSec).toBeLessThanOrEqual(11);
    expect(evaluateTitanDescentAltitudeM(40, 40)).toBe(0);
  });

  it('lazy-loads Titan surface scene only on demand without importing Moon, Mars, or Venus scenes', () => {
    const appSrc = readFileSync(resolve('src/App.tsx'), 'utf-8');
    expect(appSrc).not.toContain('titanSurfaceScene');

    const viewportSrc = readFileSync(resolve('src/components/OrreryViewport.tsx'), 'utf-8');
    expect(viewportSrc).toContain("import('../three/surfaceWalk/titanSurfaceScene')");
    expect(viewportSrc).not.toMatch(/import\s+\{[^}]*\}\s+from\s+['"]\.\.\/three\/surfaceWalk\/titanSurfaceScene['"]/);
    expect(viewportSrc).toContain('import type { TitanSurfaceExperienceHandle }');

    const titanSrc = readFileSync(resolve('src/three/surfaceWalk/titanSurfaceScene.ts'), 'utf-8');
    expect(titanSrc).not.toContain('moonSurfaceScene');
    expect(titanSrc).not.toContain('marsSurfaceScene');
    expect(titanSrc).not.toContain('venusSurfaceScene');
  });

  it('keeps at most one probe visible, hangs probe under chutes, hides Sun/stars/Saturn, matches fog to horizon, and disposes cleanly', () => {
    const dom = createMockDomElement();
    const camera = new THREE.PerspectiveCamera(46, 16 / 9, 0.2, 4200);
    const xrRig = new THREE.Group();
    let latestTel: SurfaceWalkTelemetry | null = null;

    const exp = createTitanSurfaceExperience({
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
      onCompleteExit: vi.fn(),
    });

    // No Sun disc, stars, or Saturn
    expect(latestTel!.hideSunElevation).toBe(true);
    expect(latestTel!.starsVisible).toBe(false);
    expect(latestTel!.hasStarsToggle).toBe(false);
    expect(latestTel!.hasLightOverride).toBe(false);
    expect(latestTel!.hideEarthPhase).toBe(true);
    const skyDome = exp.scene.getObjectByName('titan_overcast_sky_dome') as THREE.Mesh;
    const skyMat = skyDome.material as THREE.ShaderMaterial;
    expect(skyMat.fragmentShader).not.toMatch(/uSun|sunDisc|star|saturn/i);
    expect(skyMat.fragmentShader).toContain('#include <tonemapping_fragment>');
    expect(skyMat.fragmentShader).toContain('#include <colorspace_fragment>');

    // Fog colour equals sky horizon colour
    const fog = exp.scene.fog as THREE.FogExp2;
    expect(fog.color.getHex()).toBe((skyMat.uniforms.uHorizonColor.value as THREE.Color).getHex());

    // No shadow-casting lights
    exp.scene.traverse((obj) => {
      if ((obj as THREE.Light).isLight) {
        expect((obj as THREE.Light).castShadow).toBe(false);
      }
    });

    const grounded = exp.scene.getObjectByName('huygens_probe_procedural')!;
    const falling = exp.scene.getObjectByName('titan_descent_probe')!;
    const mainChute = exp.scene.getObjectByName('titan_main_parachute')!;
    const stabChute = exp.scene.getObjectByName('titan_stabiliser_parachute')!;
    expect(grounded.visible).toBe(false);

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

    let sawMainChuteProbe = false;
    let sawStabChuteProbe = false;
    for (let i = 0; i < 820; i++) {
      step(0.05);
      const count = (grounded.visible ? 1 : 0) + (falling.visible ? 1 : 0);
      expect(count).toBeLessThanOrEqual(1);
      if (mainChute.visible) {
        expect(falling.visible).toBe(true);
        expect(falling.position.y).toBeLessThan(mainChute.position.y - 10);
        sawMainChuteProbe = true;
      }
      if (stabChute.visible) {
        expect(falling.visible).toBe(true);
        sawStabChuteProbe = true;
      }
    }
    expect(sawMainChuteProbe).toBe(true);
    expect(sawStabChuteProbe).toBe(true);
    expect(grounded.visible).toBe(true);
    expect(falling.visible).toBe(false);
    expect(mainChute.visible).toBe(false);
    expect(stabChute.visible).toBe(false);
    expect(fog.color.getHex()).toBe((skyMat.uniforms.uHorizonColor.value as THREE.Color).getHex());

    // Ascending keeps exactly one probe
    exp.commands.requestBackToOrbit();
    step(0.05);
    expect((grounded.visible ? 1 : 0) + (falling.visible ? 1 : 0)).toBe(1);
    expect(grounded.visible).toBe(true);

    // Exit disposes cleanly
    expect(dom.addEventListener).toHaveBeenCalledWith('pointerdown', expect.any(Function));
    exp.dispose();
    expect(dom.removeEventListener).toHaveBeenCalledWith('pointerdown', expect.any(Function));
    expect(exp.scene.children.length).toBe(0);
  });
});
