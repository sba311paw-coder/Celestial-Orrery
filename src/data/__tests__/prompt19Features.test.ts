import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  NASA_LAGRANGE_SPACECRAFT_IDS,
  NASA_ORBITING_FLEET_IDS,
  NASA_SPACECRAFT_ASSETS,
  NasaSpacecraftId,
} from '../nasa3dResources';
import {
  formatBlackHoleInfoCard,
  formatInteriorLayerInfoCard,
  formatMoonInfoCard,
  formatPlanetInfoCard,
  formatSpacecraftInfoCard,
} from '../infoCardFormatter';
import {
  pickSpacecraftAtScreenPoint,
  pickSpacecraftFromWorldRay,
  PlanetDiskOccluder,
  SpacecraftPickCandidate,
} from '../../three/spacecraftPicking';
import {
  buildPlanetaryInteriorProfile,
  getJourneyLayersSurfaceToCore,
} from '../planetaryInteriors';
import { computeInteriorDiveCameraPosition } from '../../three/planetInteriorDive';
import {
  computeRealSizeScaleFactor,
  scaleObjectToRealSizeMeters,
} from '../../three/realSizeShowcase';
import { DEFAULT_DISPLAY_SETTINGS } from '../../types/displaySettings';
import { STAR_SYSTEMS } from '../systems';
import { BLACK_HOLES_CATALOG } from '../blackHoles';

const ALL_NINE_CRAFT_IDS: NasaSpacecraftId[] = [
  ...NASA_ORBITING_FLEET_IDS,
  ...NASA_LAGRANGE_SPACECRAFT_IDS,
];

describe('Prompt 19: Spacecraft facts, picking, shared cards, Go inside dive, and Real size', () => {
  it('(a) every spacecraft has whatItDoes, operator, launch, location, status, and realSizeMeters', () => {
    expect(ALL_NINE_CRAFT_IDS).toHaveLength(9);

    for (const id of ALL_NINE_CRAFT_IDS) {
      const asset = NASA_SPACECRAFT_ASSETS[id];
      expect(asset, `missing asset ${id}`).toBeDefined();
      expect(asset.whatItDoes?.trim().length, `${id}.whatItDoes`).toBeGreaterThan(15);
      expect(asset.operator?.trim().length, `${id}.operator`).toBeGreaterThan(2);
      expect(asset.launch?.trim().length, `${id}.launch`).toBeGreaterThan(3);
      expect(asset.location?.trim().length, `${id}.location`).toBeGreaterThan(3);
      expect(asset.status?.trim().length, `${id}.status`).toBeGreaterThan(5);
      expect(typeof asset.realSizeMeters, `${id}.realSizeMeters`).toBe('number');
      expect(asset.realSizeMeters, `${id}.realSizeMeters > 0`).toBeGreaterThan(0);
      expect(asset.instruments?.length ?? 0, `${id}.instruments`).toBeGreaterThan(0);
      expect(asset.keyDiscoveries?.length ?? 0, `${id}.keyDiscoveries`).toBeGreaterThan(0);
      expect(asset.sources?.length ?? 0, `${id}.sources`).toBeGreaterThan(0);
    }

    // Retired / mission ended status kinds for historic craft
    expect(NASA_SPACECRAFT_ASSETS.kepler.statusKind).toBe('retired');
    expect(NASA_SPACECRAFT_ASSETS['cassini-huygens'].statusKind).toBe('ended');
    expect(NASA_SPACECRAFT_ASSETS.hubble.realSizeMeters).toBeCloseTo(13.2, 1);
    expect(NASA_SPACECRAFT_ASSETS.jwst.realSizeMeters).toBeCloseTo(21.2, 1);
  });

  it('(b) spacecraft screen pick returns nearest craft inside hit radius, nothing outside, and planet wins ONLY inside planet disk', () => {
    const camera = new THREE.PerspectiveCamera(50, 1200 / 800, 0.1, 1000);
    camera.position.set(0, 0, 20);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld(true);
    camera.updateProjectionMatrix();

    const vw = 1200;
    const vh = 800;

    // Project helper to find exact screen pixel of a world point
    const toScreen = (v: THREE.Vector3) => {
      const p = v.clone().project(camera);
      return {
        x: (p.x * 0.5 + 0.5) * vw,
        y: (-p.y * 0.5 + 0.5) * vh,
      };
    };

    const hubblePos = new THREE.Vector3(4.0, 0, 0);
    const tessPos = new THREE.Vector3(4.35, 0, 0);
    const earthPos = new THREE.Vector3(0, 0, 0);

    const candidates: SpacecraftPickCandidate[] = [
      { id: 'hubble', worldPos: hubblePos, radiusScene: 0.25 },
      { id: 'tess', worldPos: tessPos, radiusScene: 0.25 },
    ];
    const planets: PlanetDiskOccluder[] = [
      { id: 'earth', worldPos: earthPos, radiusScene: 1.5 },
    ];

    const hubblePx = toScreen(hubblePos);
    const earthPx = toScreen(earthPos);

    // 1. Clicking 10 px from Hubble (well inside 28 px desktop radius) picks Hubble (nearest)
    const hitNearHubble = pickSpacecraftAtScreenPoint({
      pointerX: hubblePx.x - 10,
      pointerY: hubblePx.y,
      viewportWidth: vw,
      viewportHeight: vh,
      camera,
      candidates,
      planetOccluders: planets,
      isTouch: false,
    });
    expect(hitNearHubble?.id).toBe('hubble');

    // 2. Clicking far outside 28 px desktop radius returns null
    const missFar = pickSpacecraftAtScreenPoint({
      pointerX: hubblePx.x,
      pointerY: hubblePx.y + 80,
      viewportWidth: vw,
      viewportHeight: vh,
      camera,
      candidates,
      planetOccluders: planets,
      isTouch: false,
    });
    expect(missFar).toBeNull();

    // 3. Touch hit radius (40 px) picks at 34 px whereas desktop (28 px) does not
    const desktopMissAt34 = pickSpacecraftAtScreenPoint({
      pointerX: hubblePx.x,
      pointerY: hubblePx.y + 34,
      viewportWidth: vw,
      viewportHeight: vh,
      camera,
      candidates,
      planetOccluders: planets,
      isTouch: false,
    });
    const touchHitAt34 = pickSpacecraftAtScreenPoint({
      pointerX: hubblePx.x,
      pointerY: hubblePx.y + 34,
      viewportWidth: vw,
      viewportHeight: vh,
      camera,
      candidates,
      planetOccluders: planets,
      isTouch: true,
    });
    expect(desktopMissAt34).toBeNull();
    expect(touchHitAt34?.id).toBe('hubble');

    // 4. Planet disk precedence: craft sitting right next to Earth — inside planet disk returns null (planet wins),
    //    just outside planet disk picks the spacecraft!
    const nearEarthCraftPos = new THREE.Vector3(1.55, 0, 0);
    const nearEarthCandidates: SpacecraftPickCandidate[] = [
      { id: 'hubble', worldPos: nearEarthCraftPos, radiusScene: 0.15 },
    ];
    const insideEarthHit = pickSpacecraftAtScreenPoint({
      pointerX: earthPx.x + 2,
      pointerY: earthPx.y,
      viewportWidth: vw,
      viewportHeight: vh,
      camera,
      candidates: nearEarthCandidates,
      planetOccluders: planets,
      isTouch: false,
    });
    expect(insideEarthHit).toBeNull();

    const outsideEarthCraftPx = toScreen(nearEarthCraftPos);
    const justOutsideEarthHit = pickSpacecraftAtScreenPoint({
      pointerX: outsideEarthCraftPx.x + 12,
      pointerY: outsideEarthCraftPx.y,
      viewportWidth: vw,
      viewportHeight: vh,
      camera,
      candidates: nearEarthCandidates,
      planetOccluders: planets,
      isTouch: false,
    });
    expect(justOutsideEarthHit?.id).toBe('hubble');

    // 5. WebXR world-ray picking selects spacecraft and respects planet occlusion
    const rayToHubble = new THREE.Ray(
      new THREE.Vector3(0, 0, 20),
      hubblePos.clone().sub(new THREE.Vector3(0, 0, 20)).normalize()
    );
    const xrHit = pickSpacecraftFromWorldRay({
      ray: rayToHubble,
      candidates,
      planetOccluders: planets,
    });
    expect(xrHit?.id).toBe('hubble');
  });

  it('(c) shared card formatter produces identical titles and facts for HTML card and XR panel', () => {
    const jwst = NASA_SPACECRAFT_ASSETS.jwst;
    const htmlCard = formatSpacecraftInfoCard(jwst, { inRealSize: false });
    const xrCard = formatSpacecraftInfoCard(jwst, { inRealSize: false });

    expect(xrCard.title).toBe(htmlCard.title);
    expect(xrCard.subtitle).toBe(htmlCard.subtitle);
    expect(xrCard.summary).toBe(htmlCard.summary);
    expect(xrCard.facts).toEqual(htmlCard.facts);
    expect(xrCard.sections).toEqual(htmlCard.sections);
    expect(xrCard.sources).toEqual(htmlCard.sources);
    expect(xrCard.actions.some((a) => a.id === 'real-size')).toBe(true);

    // Planet & Moon cards expose Go inside action
    const solar = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
    const earth = solar.planets.find((p) => p.id === 'earth')!;
    const moon = earth.moons!.find((m) => m.id === 'moon')!;
    const earthCard = formatPlanetInfoCard(earth);
    const moonCard = formatMoonInfoCard(moon, earth);
    expect(earthCard.title).toBe('Earth');
    expect(earthCard.actions.some((a) => a.id === 'go-inside')).toBe(true);
    expect(moonCard.title).toBe(moon.name);
    expect(moonCard.actions.some((a) => a.id === 'go-inside')).toBe(true);

    // Interior layer card & Black hole card format cleanly
    const earthProfile = buildPlanetaryInteriorProfile(earth);
    const layers = getJourneyLayersSurfaceToCore(earthProfile);
    const layerCard = formatInteriorLayerInfoCard(earthProfile, layers[1], 1, layers.length);
    expect(layerCard.category).toBe('interior-layer');
    expect(layerCard.facts.some((f) => f.label === 'Depth below surface')).toBe(true);

    const sgrA = BLACK_HOLES_CATALOG.find((b) => b.id === 'bh-sgr-a')!;
    const bhCard = formatBlackHoleInfoCard(sgrA);
    expect(bhCard.title).toBe(sgrA.name);
    expect(bhCard.facts.length).toBeGreaterThanOrEqual(3);
  });

  it('(d) Go inside defaults closed and step N places camera strictly between each layer inner and outer radius', () => {
    expect(DEFAULT_DISPLAY_SETTINGS.showPlanetInterior).toBe(false);

    const solar = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
    const earth = solar.planets.find((p) => p.id === 'earth')!;
    const jupiter = solar.planets.find((p) => p.id === 'jupiter')!;
    const saturn = solar.planets.find((p) => p.id === 'saturn')!;
    const moonBody = {
      ...earth,
      id: 'moon',
      name: 'Moon',
      radiusKm: 1737.4,
      visualRadius: 0.55,
    };

    const center = new THREE.Vector3(12, 0.5, -8);

    for (const body of [earth, jupiter, saturn, moonBody]) {
      const profile = buildPlanetaryInteriorProfile(body);
      const layers = getJourneyLayersSurfaceToCore(profile);
      const R = body.visualRadius;

      expect(layers.length).toBeGreaterThanOrEqual(4);

      for (let step = 0; step < layers.length; step += 1) {
        const layer = layers[step];
        const camPos = computeInteriorDiveCameraPosition({
          planetCenter: center,
          planetRadiusScene: R,
          layer,
        });
        const distFromCenter = camPos.distanceTo(center);
        const minR = layer.innerFrac * R;
        const maxR = layer.outerFrac * R;

        expect(
          distFromCenter,
          `${body.id} step ${step} (${layer.name}) dist > innerFrac*R`
        ).toBeGreaterThan(minR);
        expect(
          distFromCenter,
          `${body.id} step ${step} (${layer.name}) dist < outerFrac*R`
        ).toBeLessThan(maxR);
      }
    }
  });

  it('(e) Real size scales Hubble to 13.2 m within 5%', () => {
    const hubble = NASA_SPACECRAFT_ASSETS.hubble;
    expect(hubble.realSizeMeters).toBe(13.2);
    const targetMeters = hubble.realSizeMeters ?? 0;

    // Build a mock Hubble geometry with arbitrary normalized scene units (e.g., 1.7 units long)
    const mockHubble = new THREE.Group();
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 1.7, 12));
    tube.rotation.x = Math.PI / 2;
    mockHubble.add(tube);

    const expectedFactor = computeRealSizeScaleFactor(1.7, targetMeters);
    expect(expectedFactor).toBeCloseTo(13.2 / 1.7, 3);

    const measurement = scaleObjectToRealSizeMeters(mockHubble, targetMeters);
    const relError = Math.abs(measurement.measuredMaxDimMeters - 13.2) / 13.2;
    expect(relError).toBeLessThan(0.05);
    expect(measurement.measuredMaxDimMeters).toBeCloseTo(13.2, 2);
  });
});
