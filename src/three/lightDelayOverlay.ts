import * as THREE from 'three';
import {
  CelestialBodyData,
  computeKeplerianState,
  StarSystemData,
} from '../data/systems';

const ARC_SEGMENTS = 24;
const WAVEFRONT_COUNT = 3;
const WAVEFRONT_RING_SEGMENTS = 96;

interface PlanetLightDelayVisual {
  body: CelestialBodyData;
  ghostGroup: THREE.Group;
  ghostRing: THREE.LineLoop;
  ghostCore: THREE.Mesh;
  lagArc: THREE.Line;
  lagArcPositions: Float32Array;
  radialRay: THREE.Line;
  radialRayPositions: Float32Array;
}

export interface PlanetLightDelayUpdateInput {
  simDays: number;
  retardedDays: number;
  trueX: number;
  trueY: number;
  trueZ: number;
  apparentX: number;
  apparentY: number;
  apparentZ: number;
}

export interface BuiltLightDelayOverlay {
  root: THREE.Group;
  update: (
    inputs: PlanetLightDelayUpdateInput[],
    starMassSolar: number,
    focusedBodyId: string | null,
    cameraQuat: THREE.Quaternion,
    elapsedSec: number,
    opacityScale: number
  ) => void;
  dispose: () => void;
}

function buildUnitRingGeometry(segments: number): THREE.BufferGeometry {
  const positions = new Float32Array(segments * 3);
  for (let i = 0; i < segments; i++) {
    const theta = (i / segments) * Math.PI * 2;
    positions[i * 3] = Math.cos(theta);
    positions[i * 3 + 1] = 0;
    positions[i * 3 + 2] = Math.sin(theta);
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  return geom;
}

function buildCameraRingGeometry(segments: number): THREE.BufferGeometry {
  const positions = new Float32Array(segments * 3);
  for (let i = 0; i < segments; i++) {
    const theta = (i / segments) * Math.PI * 2;
    positions[i * 3] = Math.cos(theta);
    positions[i * 3 + 1] = Math.sin(theta);
    positions[i * 3 + 2] = 0;
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  return geom;
}

/**
 * Lazy-initialized 3D overlay that visualizes finite light-travel delay across a star system:
 *  - Expanding translucent golden light-wavefront rings radiating outward from the host star
 *  - A translucent "True Instantaneous Position" ghost marker ahead of each delayed planet
 *  - A Keplerian photon lag arc connecting the apparent (light-delayed) planet to its true position
 *  - A subtle radial light-path ray highlighting star-to-planet photon transit distance
 */
export function buildLightDelayOverlay(system: StarSystemData): BuiltLightDelayOverlay {
  const root = new THREE.Group();
  root.name = 'light-delay-overlay';
  root.visible = false;

  const minWaveRadius = Math.max(2.2, system.star.visualRadius * 1.15);
  const maxWaveRadius = Math.max(system.orreryOuterRadius * 1.04, minWaveRadius + 12);

  // Shared unit geometries (disposed cleanly in dispose())
  const wavefrontUnitGeom = buildUnitRingGeometry(WAVEFRONT_RING_SEGMENTS);
  const ghostRingUnitGeom = buildCameraRingGeometry(36);
  const ghostCoreUnitGeom = new THREE.SphereGeometry(1, 16, 12);

  // Expanding radial light-wavefront rings around the star
  const wavefrontRings: Array<{ line: THREE.LineLoop; mat: THREE.LineBasicMaterial; phaseOffset: number }> = [];
  for (let w = 0; w < WAVEFRONT_COUNT; w++) {
    const mat = new THREE.LineBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const line = new THREE.LineLoop(wavefrontUnitGeom, mat);
    line.renderOrder = 2;
    root.add(line);
    wavefrontRings.push({ line, mat, phaseOffset: w / WAVEFRONT_COUNT });
  }

  // Per-planet True-Position Ghost + Keplerian Lag Arc + Star-to-Planet Photon Ray
  const planetVisuals: PlanetLightDelayVisual[] = system.planets.map((body) => {
    const ghostGroup = new THREE.Group();

    const ghostRingMat = new THREE.LineBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const ghostRing = new THREE.LineLoop(ghostRingUnitGeom, ghostRingMat);
    const ringRadius = Math.max(0.45, body.visualRadius * 1.28);
    ghostRing.scale.setScalar(ringRadius);
    ghostGroup.add(ghostRing);

    const ghostCoreMat = new THREE.MeshBasicMaterial({
      color: 0xfde68a,
      transparent: true,
      opacity: 0.24,
      wireframe: true,
      depthWrite: false,
    });
    const ghostCore = new THREE.Mesh(ghostCoreUnitGeom, ghostCoreMat);
    ghostCore.scale.setScalar(Math.max(0.28, body.visualRadius * 0.92));
    ghostGroup.add(ghostCore);

    root.add(ghostGroup);

    const lagArcPositions = new Float32Array((ARC_SEGMENTS + 1) * 3);
    const lagArcGeom = new THREE.BufferGeometry();
    lagArcGeom.setAttribute('position', new THREE.BufferAttribute(lagArcPositions, 3));
    const lagArcMat = new THREE.LineBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const lagArc = new THREE.Line(lagArcGeom, lagArcMat);
    lagArc.frustumCulled = false;
    lagArc.renderOrder = 4;
    root.add(lagArc);

    const radialRayPositions = new Float32Array(2 * 3);
    const radialRayGeom = new THREE.BufferGeometry();
    radialRayGeom.setAttribute('position', new THREE.BufferAttribute(radialRayPositions, 3));
    const radialRayMat = new THREE.LineBasicMaterial({
      color: 0xfcd34d,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const radialRay = new THREE.Line(radialRayGeom, radialRayMat);
    radialRay.frustumCulled = false;
    radialRay.renderOrder = 3;
    root.add(radialRay);

    return {
      body,
      ghostGroup,
      ghostRing,
      ghostCore,
      lagArc,
      lagArcPositions,
      radialRay,
      radialRayPositions,
    };
  });

  const update = (
    inputs: PlanetLightDelayUpdateInput[],
    starMassSolar: number,
    focusedBodyId: string | null,
    cameraQuat: THREE.Quaternion,
    elapsedSec: number,
    opacityScale: number
  ) => {
    const alpha = Math.max(0, Math.min(1, opacityScale));
    if (alpha <= 0.01) {
      root.visible = false;
      return;
    }
    root.visible = true;

    // Animate smooth constant-speed light wavefront rings expanding from host star
    const waveCycleSec = 9.0;
    for (let w = 0; w < wavefrontRings.length; w++) {
      const wf = wavefrontRings[w];
      const phase = ((elapsedSec / waveCycleSec) + wf.phaseOffset) % 1;
      const radius = minWaveRadius + phase * (maxWaveRadius - minWaveRadius);
      wf.line.scale.set(radius, 1, radius);
      // Fade in smoothly near star, fade out softly approaching outer boundary
      const fadeIn = Math.min(1, phase / 0.14);
      const fadeOut = Math.pow(1 - phase, 1.35);
      wf.mat.opacity = 0.2 * fadeIn * fadeOut * alpha;
    }

    for (let i = 0; i < planetVisuals.length && i < inputs.length; i++) {
      const vis = planetVisuals[i];
      const inp = inputs[i];
      const isFocused = focusedBodyId === vis.body.id;

      const dx = inp.trueX - inp.apparentX;
      const dy = inp.trueY - inp.apparentY;
      const dz = inp.trueZ - inp.apparentZ;
      const sepScene = Math.hypot(dx, dy, dz);
      const hasVisibleSeparation = sepScene > 0.015;

      // Ghost marker at true instantaneous position
      vis.ghostGroup.visible = hasVisibleSeparation;
      if (hasVisibleSeparation) {
        vis.ghostGroup.position.set(inp.trueX, inp.trueY, inp.trueZ);
        vis.ghostRing.quaternion.copy(cameraQuat);
        const ringMat = vis.ghostRing.material as THREE.LineBasicMaterial;
        ringMat.opacity = (isFocused ? 0.92 : 0.62) * alpha;
        const coreMat = vis.ghostCore.material as THREE.MeshBasicMaterial;
        coreMat.opacity = (isFocused ? 0.32 : 0.18) * alpha;
      }

      // Orbital photon lag arc connecting apparent (retarded) -> true (instantaneous)
      vis.lagArc.visible = hasVisibleSeparation;
      if (hasVisibleSeparation) {
        const spanDays = inp.simDays - inp.retardedDays;
        for (let s = 0; s <= ARC_SEGMENTS; s++) {
          const frac = s / ARC_SEGMENTS;
          let px: number;
          let py: number;
          let pz: number;
          if (s === 0) {
            px = inp.apparentX;
            py = inp.apparentY;
            pz = inp.apparentZ;
          } else if (s === ARC_SEGMENTS) {
            px = inp.trueX;
            py = inp.trueY;
            pz = inp.trueZ;
          } else {
            const sampleDay = inp.retardedDays + spanDays * frac;
            const st = computeKeplerianState(vis.body, sampleDay, starMassSolar);
            px = st.x;
            py = st.y;
            pz = st.z;
          }
          vis.lagArcPositions[s * 3] = px;
          vis.lagArcPositions[s * 3 + 1] = py;
          vis.lagArcPositions[s * 3 + 2] = pz;
        }
        const arcAttr = vis.lagArc.geometry.getAttribute('position') as THREE.BufferAttribute;
        arcAttr.needsUpdate = true;
        const arcMat = vis.lagArc.material as THREE.LineBasicMaterial;
        arcMat.opacity = (isFocused ? 0.95 : 0.72) * alpha;
      }

      // Subtle star-to-planet photon transit ray (brighter for focused planet)
      const radialRayMat = vis.radialRay.material as THREE.LineBasicMaterial;
      vis.radialRay.visible = isFocused || focusedBodyId === null;
      if (vis.radialRay.visible) {
        vis.radialRayPositions[0] = 0;
        vis.radialRayPositions[1] = 0;
        vis.radialRayPositions[2] = 0;
        vis.radialRayPositions[3] = inp.apparentX;
        vis.radialRayPositions[4] = inp.apparentY;
        vis.radialRayPositions[5] = inp.apparentZ;
        const rayAttr = vis.radialRay.geometry.getAttribute('position') as THREE.BufferAttribute;
        rayAttr.needsUpdate = true;
        radialRayMat.opacity = (isFocused ? 0.34 : 0.09) * alpha;
      }
    }
  };

  const dispose = () => {
    wavefrontUnitGeom.dispose();
    ghostRingUnitGeom.dispose();
    ghostCoreUnitGeom.dispose();
    for (const wf of wavefrontRings) {
      wf.mat.dispose();
    }
    for (const vis of planetVisuals) {
      (vis.ghostRing.material as THREE.Material).dispose();
      (vis.ghostCore.material as THREE.Material).dispose();
      vis.lagArc.geometry.dispose();
      (vis.lagArc.material as THREE.Material).dispose();
      vis.radialRay.geometry.dispose();
      (vis.radialRay.material as THREE.Material).dispose();
    }
  };

  return { root, update, dispose };
}
