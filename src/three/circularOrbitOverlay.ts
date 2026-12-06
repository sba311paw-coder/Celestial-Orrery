import * as THREE from 'three';
import {
  buildIdealCircularOrbitPoints,
  computeApsidalDeviationMetrics,
} from '../data/circularOrbitOverlay';
import { StarSystemData } from '../data/systems';

interface PlanetCircularOrbitRig {
  bodyId: string;
  eccentricity: number;
  circleLine: THREE.Line;
  circleMaterial: THREE.LineDashedMaterial;
  apsidalSpokes: THREE.LineSegments | null;
  apsidalSpokesMaterial: THREE.LineBasicMaterial | null;
  apsidalNodes: THREE.Points | null;
  apsidalNodesMaterial: THREE.PointsMaterial | null;
}

export interface BuiltCircularOrbitOverlay {
  root: THREE.Group;
  updateFocus: (focusedBodyId: string | null) => void;
}

/**
 * Builds a 3D Three.js overlay of dashed ideal circular orbits (e = 0) and
 * perihelion/aphelion radial deviation spokes for every planet in `system`,
 * aligned to each planet's true 3D orbital plane for direct visual comparison
 * against the actual Keplerian elliptical orbit.
 */
export function buildCircularOrbitOverlay(system: StarSystemData): BuiltCircularOrbitOverlay {
  const root = new THREE.Group();
  root.name = 'IdealCircularOrbitsOverlay';
  root.visible = false;

  const rigs: PlanetCircularOrbitRig[] = [];

  for (const planet of system.planets) {
    const metrics = computeApsidalDeviationMetrics(planet);
    const circlePositions = buildIdealCircularOrbitPoints(planet, 160);
    const circleGeo = new THREE.BufferGeometry();
    circleGeo.setAttribute('position', new THREE.BufferAttribute(circlePositions, 3));

    const r = Math.max(1, planet.orbitRadiusScene);
    const dashSize = Math.max(0.45, Math.min(3.8, r * 0.045));
    const gapSize = Math.max(0.32, Math.min(2.7, r * 0.032));

    // Higher eccentricity worlds get a vivid amber-gold dashed reference circle;
    // moderate/near-circular worlds get a cool sky-cyan dashed reference circle.
    const circleColorHex =
      metrics.eccentricityTier === 'highly-eccentric' ? 0xfbbf24 : 0x38bdf8;

    const circleMaterial = new THREE.LineDashedMaterial({
      color: circleColorHex,
      dashSize,
      gapSize,
      transparent: true,
      opacity: metrics.eccentricity >= 0.04 ? 0.62 : 0.42,
      depthWrite: false,
    });

    const circleLine = new THREE.Line(circleGeo, circleMaterial);
    // Required by Three.js so LineDashedMaterial renders crisp dashes along the path
    circleLine.computeLineDistances();
    circleLine.renderOrder = 3;
    root.add(circleLine);

    let apsidalSpokes: THREE.LineSegments | null = null;
    let apsidalSpokesMaterial: THREE.LineBasicMaterial | null = null;
    let apsidalNodes: THREE.Points | null = null;
    let apsidalNodesMaterial: THREE.PointsMaterial | null = null;

    if (metrics.eVisual >= 0.012) {
      // Two radial deviation spokes:
      // 1) Perihelion: ideal circle -> inward ellipse (amber-orange)
      // 2) Aphelion: ideal circle -> outward ellipse (violet-indigo)
      const spokePositions = new Float32Array([
        metrics.perihelionCircle[0],
        metrics.perihelionCircle[1],
        metrics.perihelionCircle[2],
        metrics.perihelionEllipse[0],
        metrics.perihelionEllipse[1],
        metrics.perihelionEllipse[2],
        metrics.aphelionCircle[0],
        metrics.aphelionCircle[1],
        metrics.aphelionCircle[2],
        metrics.aphelionEllipse[0],
        metrics.aphelionEllipse[1],
        metrics.aphelionEllipse[2],
      ]);
      const spokeColors = new Float32Array([
        // Perihelion spoke: warm amber (#f59e0b)
        0.96, 0.62, 0.04,
        0.96, 0.62, 0.04,
        // Aphelion spoke: cool violet (#a78bfa)
        0.65, 0.55, 0.98,
        0.65, 0.55, 0.98,
      ]);
      const spokeGeo = new THREE.BufferGeometry();
      spokeGeo.setAttribute('position', new THREE.BufferAttribute(spokePositions, 3));
      spokeGeo.setAttribute('color', new THREE.BufferAttribute(spokeColors, 3));

      apsidalSpokesMaterial = new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: metrics.eccentricity >= 0.04 ? 0.8 : 0.52,
        depthWrite: false,
      });
      apsidalSpokes = new THREE.LineSegments(spokeGeo, apsidalSpokesMaterial);
      apsidalSpokes.renderOrder = 4;
      root.add(apsidalSpokes);

      // Subtle perihelion & aphelion vertex markers on the Keplerian ellipse
      const nodePositions = new Float32Array([
        metrics.perihelionEllipse[0],
        metrics.perihelionEllipse[1],
        metrics.perihelionEllipse[2],
        metrics.aphelionEllipse[0],
        metrics.aphelionEllipse[1],
        metrics.aphelionEllipse[2],
      ]);
      const nodeColors = new Float32Array([
        0.98, 0.75, 0.14,
        0.68, 0.58, 0.99,
      ]);
      const nodeGeo = new THREE.BufferGeometry();
      nodeGeo.setAttribute('position', new THREE.BufferAttribute(nodePositions, 3));
      nodeGeo.setAttribute('color', new THREE.BufferAttribute(nodeColors, 3));

      apsidalNodesMaterial = new THREE.PointsMaterial({
        size: Math.max(0.45, Math.min(1.4, r * 0.018)),
        sizeAttenuation: true,
        vertexColors: true,
        transparent: true,
        opacity: metrics.eccentricity >= 0.04 ? 0.9 : 0.6,
        depthWrite: false,
      });
      apsidalNodes = new THREE.Points(nodeGeo, apsidalNodesMaterial);
      apsidalNodes.renderOrder = 5;
      root.add(apsidalNodes);
    }

    rigs.push({
      bodyId: planet.id,
      eccentricity: planet.eccentricity,
      circleLine,
      circleMaterial,
      apsidalSpokes,
      apsidalSpokesMaterial,
      apsidalNodes,
      apsidalNodesMaterial,
    });
  }

  let lastAppliedFocus: string | null | undefined = undefined;

  const updateFocus = (focusedBodyId: string | null) => {
    if (focusedBodyId === lastAppliedFocus) return;
    lastAppliedFocus = focusedBodyId;

    const hasPlanetFocus =
      focusedBodyId !== null && rigs.some((rig) => rig.bodyId === focusedBodyId);

    for (let i = 0; i < rigs.length; i++) {
      const rig = rigs[i];
      if (hasPlanetFocus) {
        const isTarget = rig.bodyId === focusedBodyId;
        rig.circleMaterial.opacity = isTarget ? 0.9 : 0.24;
        if (rig.apsidalSpokesMaterial) {
          rig.apsidalSpokesMaterial.opacity = isTarget ? 0.95 : 0.22;
        }
        if (rig.apsidalNodesMaterial) {
          rig.apsidalNodesMaterial.opacity = isTarget ? 0.98 : 0.25;
        }
      } else {
        const isEccentric = rig.eccentricity >= 0.04;
        rig.circleMaterial.opacity = isEccentric ? 0.68 : 0.42;
        if (rig.apsidalSpokesMaterial) {
          rig.apsidalSpokesMaterial.opacity = isEccentric ? 0.82 : 0.48;
        }
        if (rig.apsidalNodesMaterial) {
          rig.apsidalNodesMaterial.opacity = isEccentric ? 0.9 : 0.55;
        }
      }
    }
  };

  return { root, updateFocus };
}
