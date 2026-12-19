import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { buildNasaMissionsOverlay } from '../../three/nasaMissionsOverlay';
import type { SpacecraftPickCandidate } from '../../three/spacecraftPicking';

const readProjectFile = (relPath: string): string =>
  readFileSync(resolve(process.cwd(), relPath), 'utf8');

function stubCanvas2d() {
  vi.stubGlobal('document', {
    createElement: () => ({
      width: 64,
      height: 64,
      getContext: () => ({
        createRadialGradient: () => ({ addColorStop: () => undefined }),
        fillStyle: '',
        fillRect: () => undefined,
      }),
    }),
  });
}

describe('Prompt 23c4: each spacecraft label sits on its own 3D model', () => {
  it('sets worldPos equal to craftPivot world position under a tilted and scaled orbitGroup and scaled root', () => {
    stubCanvas2d();
    try {
      const overlay = buildNasaMissionsOverlay();
      const parent = new THREE.Group();
      parent.position.set(3, -1.5, 2);
      parent.rotation.set(0.18, -0.25, 0.12);
      parent.scale.setScalar(1.35);
      parent.add(overlay.root);

      const hubbleOrbitGroup = overlay.root.getObjectByName('nasa-mission-hubble') as THREE.Group;
      expect(hubbleOrbitGroup).toBeTruthy();
      hubbleOrbitGroup.scale.set(1.8, 1.4, 2.1);

      const craftPivot = hubbleOrbitGroup.children.find(
        (c) => c.type === 'Group'
      ) as THREE.Group;
      expect(craftPivot).toBeTruthy();

      const cam = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 1000);
      cam.position.set(22, 4, 10);

      const earthPos = new THREE.Vector3(18.8, 0.2, -1.1);
      overlay.update({
        simDays: 12.34,
        elapsedSec: 5,
        camera: cam,
        hosts: {
          earth: { position: earthPos, visualRadius: 1.15, orbitRadiusScene: 18.8 },
        },
        visible: true,
        simSpeedDaysPerSec: 1.0,
        dtSec: 0.016,
      });

      const realCraftWorld = new THREE.Vector3();
      craftPivot.updateWorldMatrix(true, false);
      craftPivot.getWorldPosition(realCraftWorld);

      const realHostWorld = new THREE.Vector3();
      hubbleOrbitGroup.getWorldPosition(realHostWorld);

      const reportedWorld = new THREE.Vector3();
      expect(overlay.getSpacecraftPosition('hubble', reportedWorld)).toBe(true);
      expect(reportedWorld.distanceTo(realCraftWorld)).toBeLessThan(1e-6);

      const frameHost = new THREE.Vector3();
      const frameRel = new THREE.Vector3();
      const frameWorld = new THREE.Vector3();
      expect(overlay.getSpacecraftFrameState('hubble', frameHost, frameRel, frameWorld)).toBe(true);
      expect(frameWorld.distanceTo(realCraftWorld)).toBeLessThan(1e-6);
      expect(frameHost.distanceTo(realHostWorld)).toBeLessThan(1e-6);
      expect(frameRel.distanceTo(realCraftWorld.clone().sub(realHostWorld))).toBeLessThan(1e-6);

      const pickCandidates: SpacecraftPickCandidate[] = [];
      overlay.getSpacecraftPickCandidates(pickCandidates);
      const hubblePick = pickCandidates.find((c) => c.id === 'hubble');
      expect(hubblePick).toBeTruthy();
      expect(hubblePick!.worldPos.distanceTo(realCraftWorld)).toBeLessThan(1e-6);

      // Hidden craft (no host supplied) must not produce a pick candidate (and therefore no label)
      expect(pickCandidates.some((c) => c.id === 'juno')).toBe(false);

      overlay.dispose();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('anchors every NASA spacecraft label directly on the model world position with no orbit-rim override', () => {
    const viewportSrc = readProjectFile('src/components/OrreryViewport.tsx');

    // No steady orbit-rim override that leaves Hubble's label floating above Earth away from its model
    expect(viewportSrc).not.toContain('useSteadyOrbitAnchor');
    expect(viewportSrc).not.toContain('orbitRingDiamPx < 34');

    // Label hides when craft has no visible model candidate or is smaller than 6 px (unless selected)
    expect(viewportSrc).toContain('if (!cand) {');
    expect(viewportSrc).toContain('if (!isCraftSelected && screenDiamPx < 6) {');

    // Label anchor X/Z and occlusion target equal _nasaCraftPickVec (from getSpacecraftPosition)
    expect(viewportSrc).toContain('const labelWorldX = _nasaCraftPickVec.x;');
    expect(viewportSrc).toContain('const labelWorldZ = _nasaCraftPickVec.z;');
    expect(viewportSrc).toContain('const camTarget = _nasaCraftPickVec;');
    expect(viewportSrc).toContain(
      'isPointOccludedByPlanet(camera.position, camTarget, _planetOccluders)'
    );
  });
});
