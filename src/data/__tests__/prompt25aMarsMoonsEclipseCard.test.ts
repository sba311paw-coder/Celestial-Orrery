import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { STAR_SYSTEMS, computeKeplerianState } from '../systems';
import { formatGravityG } from '../telemetryFormatters';
import {
  computeEclipseContactWindow,
  evaluatePlanetMoonEclipse,
  findEclipseAlignmentTime,
  type ActiveEclipseTelemetry,
} from '../orbitalEvents';
import { buildMartianMoonGeometry } from '../../three/celestialModels';
import {
  BOOT_LOADER_ERROR_MESSAGE,
  BOOT_LOADER_WEBGL_ERROR_MESSAGE,
  getFriendlyBootErrorMessage,
  isWebGlContextError,
} from '../../utils/bootLoader';
import { AppErrorBoundary } from '../../components/AppErrorBoundary';
import { TelemetryCard } from '../../components/TelemetryCard';
import { HudContainerProvider } from '../../components/HudContainerContext';
import type { LiveBodyTelemetry } from '../../components/OrreryViewport';

const SOLAR_SYSTEM = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
const MARS = SOLAR_SYSTEM.planets.find((p) => p.id === 'mars')!;
const PHOBOS = MARS.moons!.find((m) => m.id === 'phobos')!;
const DEIMOS = MARS.moons!.find((m) => m.id === 'deimos')!;
const EARTH = SOLAR_SYSTEM.planets.find((p) => p.id === 'earth')!;
const LUNA = EARTH.moons!.find((m) => m.id === 'moon')!;

function sortedExtentRatios(geo: THREE.BufferGeometry): [number, number, number] {
  geo.computeBoundingBox();
  const size = new THREE.Vector3();
  geo.boundingBox!.getSize(size);
  const dims = [size.x, size.y, size.z].sort((a, b) => b - a);
  return [dims[0] / dims[2], dims[1] / dims[2], 1];
}

function findSyzygyEpoch(
  planet: typeof MARS,
  moon: typeof PHOBOS,
  kind: 'solar-eclipse' | 'lunar-eclipse'
): { simDays: number; kp: ReturnType<typeof computeKeplerianState>; mx: number; my: number; mz: number } {
  const starMass = SOLAR_SYSTEM.starMassSolar;
  const simDays = findEclipseAlignmentTime(planet, moon, starMass, 0, kind);
  const kp = computeKeplerianState(planet, simDays, starMass);
  // Place moon directly along the Sun-planet ray at its true phase alignment epoch
  const len = Math.hypot(kp.x, kp.y, kp.z);
  const ux = kp.x / len;
  const uy = kp.y / len;
  const uz = kp.z / len;
  const sign = kind === 'solar-eclipse' ? -1 : 1;
  return {
    simDays,
    kp,
    mx: kp.x + ux * moon.orbitRadiusScene * sign,
    my: kp.y + uy * moon.orbitRadiusScene * sign,
    mz: kp.z + uz * moon.orbitRadiusScene * sign,
  };
}

describe('Prompt 25a — Martian moons shape, gravity formatting, eclipse card gating & physics, WebGL error message', () => {
  it('builds non-SphereGeometry triaxial potato meshes for Phobos and Deimos matching real axis ratios within 10%', () => {
    const phobosGeo = buildMartianMoonGeometry('phobos', PHOBOS.radiusScene);
    const deimosGeo = buildMartianMoonGeometry('deimos', DEIMOS.radiusScene);

    expect(phobosGeo.type).not.toBe('SphereGeometry');
    expect(deimosGeo.type).not.toBe('SphereGeometry');

    // Real ratios: Phobos 27 x 22 x 18 km (X longest -> Mars radial, Z mid -> along track, Y shortest -> pole)
    const [pMax, pMid] = sortedExtentRatios(phobosGeo);
    expect(Math.abs(pMax - 27 / 18) / (27 / 18)).toBeLessThanOrEqual(0.1);
    expect(Math.abs(pMid - 22 / 18) / (22 / 18)).toBeLessThanOrEqual(0.1);

    // Long axis points along local X (away from/toward Mars)
    const pSize = new THREE.Vector3();
    phobosGeo.boundingBox!.getSize(pSize);
    expect(pSize.x).toBeGreaterThan(pSize.z);
    expect(pSize.z).toBeGreaterThan(pSize.y);

    // Real ratios: Deimos 15 x 12 x 11 km
    const [dMax, dMid] = sortedExtentRatios(deimosGeo);
    expect(Math.abs(dMax - 15 / 11) / (15 / 11)).toBeLessThanOrEqual(0.1);
    expect(Math.abs(dMid - 12 / 11) / (12 / 11)).toBeLessThanOrEqual(0.1);

    const dSize = new THREE.Vector3();
    deimosGeo.boundingBox!.getSize(dSize);
    expect(dSize.x).toBeGreaterThan(dSize.z);
    expect(dSize.z).toBeGreaterThan(dSize.y);

    // Verify mean vertex radius equals radiusScene
    const meanRadius = (geo: THREE.BufferGeometry) => {
      const pos = geo.attributes.position as THREE.BufferAttribute;
      let sum = 0;
      for (let i = 0; i < pos.count; i++) {
        sum += Math.hypot(pos.getX(i), pos.getY(i), pos.getZ(i));
      }
      return sum / pos.count;
    };
    expect(meanRadius(phobosGeo)).toBeCloseTo(PHOBOS.radiusScene, 4);
    expect(meanRadius(deimosGeo)).toBeCloseTo(DEIMOS.radiusScene, 4);

    phobosGeo.dispose();
    deimosGeo.dispose();
  });

  it('formats gravityG cleanly with real digits for small moons and never outputs 0.000', () => {
    expect(formatGravityG(0.0003)).toBe('0.00030');
    expect(formatGravityG(0.0003)).not.toBe('0.000');
    expect(formatGravityG(0.00058)).toBe('0.00058');
    expect(formatGravityG(0.0113)).toBe('0.011');
    expect(formatGravityG(0.038)).toBe('0.038');
    expect(formatGravityG(0.165)).toBe('0.17');
    expect(formatGravityG(1.0)).toBe('1.00');
    expect(formatGravityG(0.379)).toBe('0.38');
  });

  it('keeps the TelemetryCard eclipse banner hidden unless showEclipseBanner is explicitly true', () => {
    const sampleEclipse: ActiveEclipseTelemetry = {
      id: 'live-lunar-eclipse-earth-moon',
      status: 'active',
      kind: 'lunar-eclipse',
      label: 'Lunar Eclipse',
      planetId: 'earth',
      planetName: 'Earth',
      shortPlanetName: 'Earth',
      moonId: 'moon',
      moonName: 'Luna',
      impactParam: 0.18,
      obscuration: 0.98,
      phase: 'total',
      simDays: 10,
      startsInDays: 0,
      startSimDays: 9.95,
      endSimDays: 10.05,
      totalDurationDays: 0.1,
      remainingDays: 0.05,
    };
    const liveTelemetry: Record<string, LiveBodyTelemetry> = {
      earth: {
        trueAnomalyDeg: 45,
        distanceAU: 1.0,
        velocityKmS: 29.78,
        activeEclipse: sampleEclipse,
      },
    };

    const renderCard = (showEclipseBanner?: boolean) =>
      renderToStaticMarkup(
        React.createElement(
          HudContainerProvider,
          { value: { inSheet: false, layoutMode: 'desktop' } },
          React.createElement(TelemetryCard, {
            system: SOLAR_SYSTEM,
            focusedBodyId: 'earth',
            focusedMoonId: null,
            liveTelemetry,
            currentSimDays: 10,
            onSelectBody: () => {},
            onResetOverview: () => {},
            ...(showEclipseBanner !== undefined ? { showEclipseBanner } : {}),
          })
        )
      );

    // Without the flag (default off), banner is NOT rendered
    const hiddenHtml = renderCard();
    expect(hiddenHtml).not.toContain('role="status"');
    expect(hiddenHtml).not.toContain('Lunar Eclipse');

    // When explicitly opened from Alerts / Jump to Next Transit, banner IS rendered
    const shownHtml = renderCard(true);
    expect(shownHtml).toContain('role="status"');
    expect(shownHtml).toContain('Lunar Eclipse');
    expect(shownHtml).toContain('Luna · Total');
  });

  it('computes Phobos solar and lunar eclipse windows between 0 and 60 minutes from real sizes', () => {
    const solarWin = computeEclipseContactWindow(
      MARS,
      PHOBOS,
      SOLAR_SYSTEM.starMassSolar,
      0,
      'solar-eclipse'
    );
    const lunarWin = computeEclipseContactWindow(
      MARS,
      PHOBOS,
      SOLAR_SYSTEM.starMassSolar,
      0,
      'lunar-eclipse'
    );

    const solarMin = solarWin.totalDurationDays * 1440;
    const lunarMin = lunarWin.totalDurationDays * 1440;
    expect(solarMin).toBeGreaterThan(0);
    expect(solarMin).toBeLessThanOrEqual(60);
    expect(lunarMin).toBeGreaterThan(0);
    expect(lunarMin).toBeLessThanOrEqual(60);
  });

  it('never reports a Phobos solar eclipse as total (<= 0.45 obscuration) while Earth Moon can still be total', () => {
    const phobosFrame = findSyzygyEpoch(MARS, PHOBOS, 'solar-eclipse');
    const phobosEclipse = evaluatePlanetMoonEclipse(
      MARS.id,
      MARS.name,
      MARS.visualRadius,
      phobosFrame.kp.x,
      phobosFrame.kp.y,
      phobosFrame.kp.z,
      PHOBOS.id,
      PHOBOS.name,
      PHOBOS.radiusScene,
      phobosFrame.mx,
      phobosFrame.my,
      phobosFrame.mz,
      phobosFrame.simDays,
      {
        planet: MARS,
        moon: PHOBOS,
        starMassSolar: SOLAR_SYSTEM.starMassSolar,
        starRadiusKm: SOLAR_SYSTEM.star.radiusKm,
      }
    );
    expect(phobosEclipse).not.toBeNull();
    expect(phobosEclipse!.phase).not.toBe('total');
    expect(phobosEclipse!.phase).toBe('annular');
    expect(phobosEclipse!.obscuration).toBeLessThanOrEqual(0.45);
    expect(phobosEclipse!.totalDurationDays * 1440).toBeGreaterThan(0);
    expect(phobosEclipse!.totalDurationDays * 1440).toBeLessThanOrEqual(60);

    const earthFrame = findSyzygyEpoch(EARTH, LUNA, 'solar-eclipse');
    const earthEclipse = evaluatePlanetMoonEclipse(
      EARTH.id,
      EARTH.name,
      EARTH.visualRadius,
      earthFrame.kp.x,
      earthFrame.kp.y,
      earthFrame.kp.z,
      LUNA.id,
      LUNA.name,
      LUNA.radiusScene,
      earthFrame.mx,
      earthFrame.my,
      earthFrame.mz,
      earthFrame.simDays,
      {
        planet: EARTH,
        moon: LUNA,
        starMassSolar: SOLAR_SYSTEM.starMassSolar,
        starRadiusKm: SOLAR_SYSTEM.star.radiusKm,
      }
    );
    expect(earthEclipse).not.toBeNull();
    expect(earthEclipse!.phase).toBe('total');
  });

  it('shows the clear no-3D hardware-acceleration message for WebGL context errors and preserves default text for other errors', () => {
    const webglErr = new Error('Error creating WebGL context.');
    expect(isWebGlContextError(webglErr)).toBe(true);
    expect(getFriendlyBootErrorMessage(webglErr)).toBe(BOOT_LOADER_WEBGL_ERROR_MESSAGE);
    expect(BOOT_LOADER_WEBGL_ERROR_MESSAGE).toContain("can't show 3D graphics");
    expect(BOOT_LOADER_WEBGL_ERROR_MESSAGE).toContain('hardware acceleration');

    const otherErr = new Error('Unexpected chunk error');
    expect(isWebGlContextError(otherErr)).toBe(false);
    expect(getFriendlyBootErrorMessage(otherErr)).toBe(BOOT_LOADER_ERROR_MESSAGE);

    const webglState = AppErrorBoundary.getDerivedStateFromError(webglErr);
    expect(webglState.isWebGlError).toBe(true);
    expect(webglState.errorMessage).toBe(BOOT_LOADER_WEBGL_ERROR_MESSAGE);

    const otherState = AppErrorBoundary.getDerivedStateFromError(otherErr);
    expect(otherState.isWebGlError).toBe(false);
    expect(otherState.errorMessage).toBe('Unexpected chunk error');
  });
});
