/**
 * Head-locked comfort fade-to-dark veil for WebXR automatic camera/rig moves.
 *
 * Works identically in VR (`immersive-vr`) and AR passthrough (`immersive-ar`):
 * a tiny inverted black sphere attached to the XR camera fades smoothly to near-black
 * (~0.30 s total), runs the position/mode callback while dark, and fades back out so
 * automatic moves (fly-to, Go inside layer steps, Real size, Reset view) never cause
 * headset motion sickness.
 */

import * as THREE from 'three';

export interface BuiltXrComfortFade {
  mesh: THREE.Mesh;
  trigger: (onMidpoint: () => void, durationSec?: number) => void;
  isActive: () => boolean;
  update: (dtSec: number) => void;
  dispose: () => void;
}

export function buildXrComfortFade(): BuiltXrComfortFade {
  // Back-side sphere centered at camera origin covers 100% of both stereo eyes
  const geometry = new THREE.SphereGeometry(0.24, 12, 8);
  const material = new THREE.MeshBasicMaterial({
    color: 0x000000,
    transparent: true,
    opacity: 0,
    depthTest: false,
    depthWrite: false,
    side: THREE.BackSide,
    toneMapped: false,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'xr-comfort-fade-veil';
  mesh.renderOrder = 300;
  mesh.frustumCulled = false;
  mesh.visible = false;

  let active = false;
  let elapsed = 0;
  let duration = 0.30;
  let midpointFired = false;
  let pendingMidpoint: (() => void) | null = null;

  return {
    mesh,
    trigger: (onMidpoint, durationSec = 0.30) => {
      // If a previous fade hasn't fired its midpoint yet, execute it immediately so state never drops
      if (pendingMidpoint && !midpointFired) {
        const prev = pendingMidpoint;
        pendingMidpoint = null;
        midpointFired = true;
        prev();
      }
      active = true;
      elapsed = 0;
      duration = Math.max(0.18, durationSec);
      midpointFired = false;
      pendingMidpoint = onMidpoint;
      mesh.visible = true;
    },
    isActive: () => active,
    update: (dtSec) => {
      if (!active) return;
      elapsed += Math.min(0.05, Math.max(0, dtSec));
      const t = Math.min(1, elapsed / duration);

      // 0..0.44 fade in, 0.44..0.56 hold & run midpoint callback, 0.56..1.0 fade out
      if (t < 0.44) {
        const u = t / 0.44;
        material.opacity = u * u * (3 - 2 * u) * 0.96;
      } else if (t < 0.56) {
        material.opacity = 0.96;
        if (!midpointFired) {
          midpointFired = true;
          const cb = pendingMidpoint;
          pendingMidpoint = null;
          if (cb) cb();
        }
      } else {
        if (!midpointFired) {
          midpointFired = true;
          const cb = pendingMidpoint;
          pendingMidpoint = null;
          if (cb) cb();
        }
        const u = (t - 0.56) / 0.44;
        material.opacity = (1 - u * u * (3 - 2 * u)) * 0.96;
      }

      if (t >= 1) {
        active = false;
        material.opacity = 0;
        mesh.visible = false;
      }
    },
    dispose: () => {
      active = false;
      pendingMidpoint = null;
      geometry.dispose();
      material.dispose();
    },
  };
}
