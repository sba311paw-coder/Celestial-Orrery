import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createSelectionBracketMarker, updateCornerBracketMesh } from '../../three/selectionBracketMarker';

function hasVisibleBracketMesh(root: THREE.Object3D): boolean {
  let foundVisible = false;
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.userData.selectionMarkerKind === 'corner-brackets') {
      const mat = obj.material as THREE.MeshBasicMaterial | undefined;
      const posCount = obj.geometry?.getAttribute('position')?.count ?? 0;
      if (obj.visible && posCount > 0 && (!mat || (mat.visible && mat.opacity > 0))) {
        foundVisible = true;
      }
    }
  });
  return foundVisible;
}

describe('Prompt 23b3: Remove corner-bracket selection markers', () => {
  it('never draws a visible bracket mesh when selecting Earth, Luna, or a star', () => {
    const cam = new THREE.PerspectiveCamera(48, 16 / 9, 0.1, 1000);
    cam.position.set(0, 0, 20);
    cam.updateProjectionMatrix();

    const targets = [
      { id: 'earth', name: 'planet-selection-brackets-earth', radius: 1.58 },
      { id: 'luna', name: 'moon-selection-brackets-luna', radius: 0.42 },
      { id: 'sol', name: 'star-selection-brackets-sol', radius: 4.44 },
    ];

    for (const target of targets) {
      const root = new THREE.Group();
      const handle = createSelectionBracketMarker({
        baseRadius: target.radius,
        name: target.name,
        renderOrder: 18,
      });
      root.add(handle.mesh);

      // Simulate selecting the body: caller flips visible = true and calls update helpers
      handle.mesh.visible = true;
      updateCornerBracketMesh(handle.mesh, {
        camera: cam,
        radiusScene: target.radius,
        elapsedSinceSelectSec: 0.1,
        isHovered: true,
        isFollowing: false,
        isXr: false,
        dt: 0.016,
      });
      handle.updateFrame({
        camera: cam,
        radiusScene: target.radius,
        elapsedSinceSelectSec: 0.1,
        isHovered: true,
        isFollowing: false,
        isXr: true,
        dt: 0.016,
      });

      expect(handle.mesh.visible).toBe(false);
      expect(handle.material.visible).toBe(false);
      expect(handle.material.opacity).toBe(0);
      expect(handle.mesh.geometry.getAttribute('position')?.count ?? 0).toBe(0);
      expect(hasVisibleBracketMesh(root)).toBe(false);

      handle.dispose();
    }
  });
});
