import * as THREE from 'three';
import { CelestialBodyData, StarSystemData } from '../data/systems';

export interface LagrangeContourPlanetSnapshot {
  id: string;
  x: number;
  y: number;
  z: number;
  tanX: number;
  tanZ: number;
}

export interface BuiltLagrangeContoursOverlay {
  root: THREE.Group;
  update: (
    planetPositions: ReadonlyArray<LagrangeContourPlanetSnapshot>,
    focusedBodyId: string | null,
    timeSec: number
  ) => void;
}

interface GiantContourSpec {
  planet: CelestialBodyData;
  planetIndex: number;
  muPhys: number;
  muVis: number;
  localOuterR: number;
}

function computeVisualMu(planet: CelestialBodyData, starMassSolar: number): {
  muPhys: number;
  muVis: number;
} {
  const starMassEarth = Math.max(1, starMassSolar * 332946);
  const muPhys = planet.massEarth / (starMassEarth + planet.massEarth);
  // Scaled visual mass ratio so L1/L2 Roche bottlenecks clear planetary spheres/rings while keeping L4/L5 tadpole islands sharp
  const muVis = THREE.MathUtils.clamp(Math.pow(Math.max(1e-6, muPhys), 0.45) * 0.145, 0.0055, 0.032);
  return { muPhys, muVis };
}

function buildLocalGiantRocheDisc(
  planet: CelestialBodyData,
  muVis: number
): { mesh: THREE.Mesh; uniforms: Record<string, THREE.IUniform> } {
  const rHillFactor = Math.cbrt(muVis / 3);
  const ringClear = planet.rings ? planet.rings.outerScale * 1.3 : 1.35;
  const outerR = Math.max(planet.visualRadius * Math.max(3.6, ringClear * 2.1), 5.6);

  const geo = new THREE.CircleGeometry(outerR, 96);
  geo.rotateX(-Math.PI / 2);

  const uniforms: Record<string, THREE.IUniform> = {
    uOuterR: { value: outerR },
    uPlanetVisR: { value: planet.visualRadius },
    uOrbitalR: { value: Math.max(4, planet.orbitRadiusScene) },
    uMu: { value: muVis },
    uRHillNorm: { value: rHillFactor },
    uTime: { value: 0 },
    uActiveMask: { value: 1.0 },
    uStableColor: { value: new THREE.Color(0x34d399) },
    uSaddleColor: { value: new THREE.Color(0xfbbf24) },
    uWellColor: { value: new THREE.Color(0x38bdf8) },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      varying vec2 vLocalXZ;
      void main() {
        vLocalXZ = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uOuterR;
      uniform float uPlanetVisR;
      uniform float uOrbitalR;
      uniform float uMu;
      uniform float uRHillNorm;
      uniform float uTime;
      uniform float uActiveMask;
      uniform vec3 uStableColor;
      uniform vec3 uSaddleColor;
      uniform vec3 uWellColor;

      varying vec2 vLocalXZ;

      void main() {
        float d = length(vLocalXZ);
        float innerCutoff = uPlanetVisR * 0.92;
        if (d > uOuterR || d < innerCutoff * 0.8) discard;

        // Local co-rotating CR3BP coordinates around the planet:
        // +X is anti-stellar (L2 side), -X is starward (L1 side), Z is orbital tangent
        float hillScene = max(uPlanetVisR * 2.15, uOrbitalR * uRHillNorm);
        vec2 q = vLocalXZ / hillScene;

        // Hill's local tidal + gravitational effective potential:
        // Phi_H(qx, qz) = 1.5 * qx^2 + 1 / sqrt(qx^2 + qz^2)  (saddle at qx = +-0.693, qz = 0)
        float qR = sqrt(dot(q, q) + 0.045);
        float hillPot = 1.5 * q.x * q.x + 0.333333 / qR;
        // Saddle potential at L1/L2 in scaled units ~ 1.44225
        float saddleDiff = hillPot - 1.44225;

        float contourCoord = log(1.0 + abs(saddleDiff) * 5.2) * 5.8;
        float contourDist = abs(fract(contourCoord - 0.5) - 0.5);
        float fw = max(fwidth(contourCoord), 0.0025);
        float contourLine = 1.0 - smoothstep(fw * 0.45, fw * 1.75, contourDist);

        // Highlight L1 / L2 Roche saddle separatrix
        float separatrix = exp(-pow(saddleDiff / 0.14, 2.0));
        // Inside bound Hill stability basin vs outer unbound streaming zone
        float boundMask = smoothstep(-0.08, 0.35, saddleDiff) * step(dot(q, q), 1.35);

        float innerFade = smoothstep(innerCutoff * 0.85, innerCutoff * 1.35, d);
        float outerFade = 1.0 - smoothstep(uOuterR * 0.65, uOuterR, d);
        float env = innerFade * outerFade * uActiveMask;

        float pulse = 0.88 + 0.12 * sin(uTime * 1.6 - length(q) * 4.0);
        vec3 col = mix(uStableColor, uWellColor, boundMask);
        col = mix(col, uSaddleColor, clamp(separatrix * 1.15, 0.0, 1.0));

        float fillAlpha = (0.04 + 0.12 * separatrix) * env;
        float lineAlpha = contourLine * (0.28 + 0.46 * separatrix) * pulse * env;
        gl_FragColor = vec4(col, clamp(fillAlpha + lineAlpha, 0.0, 0.82));
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 3;
  return { mesh, uniforms };
}

/**
 * Builds dynamic L1–L5 Lagrange stability contour plots surrounding gas giants and the host star:
 * - A system-wide co-rotating CR3BP Roche-Jacobi effective potential contour plane aligned to the
 *   active/primary gas giant, visualizing L1/L2/L3 saddle separatrices and L4/L5 Trojan stability basins.
 * - Local co-rotating Hill/Roche saddle contour discs attached around every gas/ice giant in the system.
 */
export function buildLagrangeContoursOverlay(
  system: StarSystemData
): BuiltLagrangeContoursOverlay {
  const root = new THREE.Group();
  root.name = 'lagrange-stability-contours';
  root.visible = false;

  const maxPlanetR = system.planets.reduce(
    (max, p) => Math.max(max, p.orbitRadiusScene * (1 + p.eccentricity)),
    24
  );
  const systemOuterR = Math.max(system.orreryOuterRadius * 1.08, maxPlanetR * 1.16);
  const starInnerR = Math.max(system.star.visualRadius * 1.12, 1.6);

  // Identify gas giants / ice giants (falling back to highest-mass planets in purely terrestrial systems)
  const giantCandidates = system.planets
    .map((p, idx) => ({ planet: p, idx }))
    .filter(({ planet }) => planet.kind === 'gas-giant' || planet.kind === 'ice-giant');

  const trackedList = (
    giantCandidates.length > 0
      ? giantCandidates
      : system.planets
          .map((p, idx) => ({ planet: p, idx }))
          .sort((a, b) => b.planet.massEarth - a.planet.massEarth)
          .slice(0, 2)
  ).sort((a, b) => b.planet.massEarth - a.planet.massEarth);

  const specs: GiantContourSpec[] = trackedList.map(({ planet, idx }) => {
    const { muPhys, muVis } = computeVisualMu(planet, system.starMassSolar);
    const ringClear = planet.rings ? planet.rings.outerScale * 1.3 : 1.35;
    const localOuterR = Math.max(planet.visualRadius * Math.max(3.6, ringClear * 2.1), 5.6);
    return {
      planet,
      planetIndex: idx,
      muPhys,
      muVis,
      localOuterR,
    };
  });

  const primarySpec = specs[0] ?? null;

  // 1. System-Wide Co-Rotating L1-L5 CR3BP Stability Contour Plot (Star + Active Giant Frame)
  const sheetGeo = new THREE.CircleGeometry(systemOuterR, 144);
  sheetGeo.rotateX(-Math.PI / 2);

  const sheetUniforms: Record<string, THREE.IUniform> = {
    uInnerR: { value: starInnerR },
    uOuterR: { value: systemOuterR },
    uPlanetOrbitR: { value: primarySpec ? Math.max(4, primarySpec.planet.orbitRadiusScene) : 20 },
    uPlanetVisR: { value: primarySpec ? primarySpec.planet.visualRadius : 1.5 },
    uMu: { value: primarySpec ? primarySpec.muVis : 0.015 },
    uAxisU: { value: new THREE.Vector2(1, 0) },
    uAxisV: { value: new THREE.Vector2(0, 1) },
    uTime: { value: 0 },
    uHasTarget: { value: primarySpec ? 1.0 : 0.0 },
    uStableColor: { value: new THREE.Color(0x34d399) },
    uSaddleColor: { value: new THREE.Color(0xfbbf24) },
    uOuterSaddleColor: { value: new THREE.Color(0xfb7185) },
    uPotentialColor: { value: new THREE.Color(0x38bdf8) },
    uDeepColor: { value: new THREE.Color(0x818cf8) },
  };

  const sheetMat = new THREE.ShaderMaterial({
    uniforms: sheetUniforms,
    vertexShader: `
      varying vec2 vWorldXZ;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldXZ = wp.xz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uInnerR;
      uniform float uOuterR;
      uniform float uPlanetOrbitR;
      uniform float uPlanetVisR;
      uniform float uMu;
      uniform vec2 uAxisU;
      uniform vec2 uAxisV;
      uniform float uTime;
      uniform float uHasTarget;
      uniform vec3 uStableColor;
      uniform vec3 uSaddleColor;
      uniform vec3 uOuterSaddleColor;
      uniform vec3 uPotentialColor;
      uniform vec3 uDeepColor;

      varying vec2 vWorldXZ;

      float evalOmega(float xi, float eta, float mu) {
        float r1 = sqrt((xi + mu) * (xi + mu) + eta * eta + 0.006);
        float r2 = sqrt((xi - (1.0 - mu)) * (xi - (1.0 - mu)) + eta * eta + 0.0022);
        return 0.5 * (xi * xi + eta * eta) + (1.0 - mu) / r1 + mu / r2;
      }

      void main() {
        if (uHasTarget < 0.5) discard;
        float rWorld = length(vWorldXZ);
        if (rWorld > uOuterR || rWorld < uInnerR * 0.82) discard;

        // Project into instantaneous co-rotating orbital frame of the active gas giant
        float orbR = max(2.0, uPlanetOrbitR);
        float xNorm = dot(vWorldXZ, uAxisU) / orbR;
        float yNorm = dot(vWorldXZ, uAxisV) / orbR;
        float xi = xNorm - uMu;
        float eta = yNorm;

        // Fade cleanly inside planet sphere & outer boundary
        float dPlanet = length(vWorldXZ - uAxisU * orbR);
        float planetClear = smoothstep(uPlanetVisR * 0.85, uPlanetVisR * 1.45, dPlanet);
        float starClear = smoothstep(uInnerR * 0.85, uInnerR * 1.4, rWorld);
        // Smooth radial focus envelope around the giant's orbital zone [0.2*R .. 1.95*R] + outer cap
        float outerEnv = 1.0 - smoothstep(uOuterR * 0.72, uOuterR, rWorld);
        float zoneEnv = 1.0 - smoothstep(orbR * 1.65, orbR * 2.45, rWorld);
        float envelope = planetClear * starClear * outerEnv * max(zoneEnv, 0.22);
        if (envelope <= 0.004) discard;

        float omega = evalOmega(xi, eta, uMu);
        // Exact analytical L4/L5 stability extremum value
        float omegaL45 = 1.5 - 0.5 * uMu + 0.5 * uMu * uMu;

        // Approximate L1, L2, L3 positions along xi-axis for separatrix band highlighting
        float rH = pow(uMu / 3.0, 0.333333);
        float xL1 = 1.0 - rH + (rH * rH) / 3.0 - uMu;
        float xL2 = 1.0 + rH + (rH * rH) / 3.0 - uMu;
        float xL3 = -1.0 - (5.0 / 12.0) * uMu - uMu;

        float omegaL1 = evalOmega(xL1, 0.0, uMu);
        float omegaL2 = evalOmega(xL2, 0.0, uMu);
        float omegaL3 = evalOmega(xL3, 0.0, uMu);

        // Non-linear contour compression so L4/L5 Trojan islands and L1-L3 saddle loops have balanced density
        float delta = max(0.0, omega - omegaL45);
        float potCoord = log(1.0 + delta * 18.5) * 3.15;
        float potDist = abs(fract(potCoord - 0.5) - 0.5);
        float potFw = max(fwidth(potCoord), 0.0022);
        float contourLine = 1.0 - smoothstep(potFw * 0.42, potFw * 1.7, potDist);

        // Identify Trojan L4 (+60 deg) & L5 (-60 deg) stable basins
        float dL4 = length(vec2(xNorm - 0.5, yNorm - 0.8660254));
        float dL5 = length(vec2(xNorm - 0.5, yNorm + 0.8660254));
        float trojanProximity = max(
          smoothstep(0.62, 0.06, dL4),
          smoothstep(0.62, 0.06, dL5)
        );
        float trojanBasin = smoothstep(max(0.02, (omegaL3 - omegaL45) * 1.15), 0.0, delta) * trojanProximity;

        // Highlight L1 / L2 / L3 separatrix bands
        float bandL12 = max(
          exp(-pow((omega - omegaL1) / max(0.012, (omegaL1 - omegaL45) * 0.12), 2.0)),
          exp(-pow((omega - omegaL2) / max(0.012, (omegaL2 - omegaL45) * 0.12), 2.0))
        ) * smoothstep(orbR * 0.85, orbR * 0.1, length(vWorldXZ - uAxisU * orbR * 0.5));
        float bandL3 = exp(-pow((omega - omegaL3) / max(0.006, (omegaL3 - omegaL45) * 0.25), 2.0)) * 0.65;

        // Color & stability coding
        float deepWeight = smoothstep(omegaL1 - omegaL45, (omegaL1 - omegaL45) * 3.5 + 0.2, delta);
        vec3 col = mix(uPotentialColor, uDeepColor, deepWeight);
        col = mix(col, uStableColor, clamp(trojanBasin * 1.25, 0.0, 1.0));
        col = mix(col, uSaddleColor, clamp(bandL12 * 1.1, 0.0, 1.0));
        col = mix(col, uOuterSaddleColor, clamp(bandL3 * 0.85, 0.0, 1.0));

        // Subtle standing-wave potential drift inside L4/L5 stability islands
        float phaseWave = 0.9 + 0.1 * sin(uTime * 1.5 - potCoord * 2.4);
        float fillAlpha = (0.018 + 0.11 * trojanBasin + 0.07 * bandL12 + 0.035 * bandL3) * envelope;
        float lineAlpha = contourLine * (0.24 + 0.36 * trojanBasin + 0.38 * bandL12 + 0.2 * bandL3) * phaseWave * envelope;

        gl_FragColor = vec4(col, clamp(fillAlpha + lineAlpha, 0.0, 0.78));
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });

  const sheetMesh = new THREE.Mesh(sheetGeo, sheetMat);
  sheetMesh.position.y = -0.18;
  sheetMesh.renderOrder = 2;
  root.add(sheetMesh);

  // 2. Local High-Resolution Roche L1/L2 Saddle Contour Discs on Every Gas/Ice Giant
  const localDiscs = specs.map((spec) => {
    const built = buildLocalGiantRocheDisc(spec.planet, spec.muVis);
    root.add(built.mesh);
    return { spec, ...built };
  });

  // Lookup map for planet snapshots by ID
  const snapshotById = new Map<string, LagrangeContourPlanetSnapshot>();

  return {
    root,
    update: (planetPositions, focusedBodyId, timeSec) => {
      snapshotById.clear();
      for (let i = 0; i < planetPositions.length; i++) {
        snapshotById.set(planetPositions[i].id, planetPositions[i]);
      }

      // Select active giant for the full system-wide L1-L5 contour sheet:
      // If a tracked giant (or any planet) is focused, use it if tracked; otherwise use primary gas giant.
      const focusedTracked = specs.find((s) => s.planet.id === focusedBodyId) ?? primarySpec;

      sheetUniforms.uTime.value = timeSec;
      if (focusedTracked) {
        const snap = snapshotById.get(focusedTracked.planet.id);
        if (snap) {
          const rHoriz = Math.hypot(snap.x, snap.z);
          if (rHoriz > 0.25) {
            const ux = snap.x / rHoriz;
            const uz = snap.z / rHoriz;
            // Tangential direction matching orbital motion (from snap.tanX, snap.tanZ)
            let vx = snap.tanX;
            let vz = snap.tanZ;
            const vLen = Math.hypot(vx, vz);
            if (vLen > 1e-4) {
              vx /= vLen;
              vz /= vLen;
            } else {
              vx = -uz;
              vz = ux;
            }
            sheetUniforms.uHasTarget.value = 1.0;
            sheetUniforms.uPlanetOrbitR.value = rHoriz;
            sheetUniforms.uPlanetVisR.value = focusedTracked.planet.visualRadius;
            sheetUniforms.uMu.value = focusedTracked.muVis;
            (sheetUniforms.uAxisU.value as THREE.Vector2).set(ux, uz);
            (sheetUniforms.uAxisV.value as THREE.Vector2).set(vx, vz);
            sheetMesh.position.y = snap.y - 0.18;
          }
        }
      } else {
        sheetUniforms.uHasTarget.value = 0.0;
      }

      // Update every gas/ice giant's local L1/L2 Roche saddle contour disc
      for (let i = 0; i < localDiscs.length; i++) {
        const item = localDiscs[i];
        const snap = snapshotById.get(item.spec.planet.id);
        if (!snap) {
          item.mesh.visible = false;
          continue;
        }
        const rHoriz = Math.hypot(snap.x, snap.z);
        if (rHoriz < 0.25) {
          item.mesh.visible = false;
          continue;
        }
        item.mesh.visible = true;
        item.mesh.position.set(snap.x, snap.y - item.spec.planet.visualRadius * 0.22 - 0.14, snap.z);
        // Align local +X axis along radial Star -> Planet direction (so +X is L2, -X is L1)
        const angleY = Math.atan2(-snap.z, snap.x);
        item.mesh.rotation.y = angleY;
        item.uniforms.uOrbitalR.value = rHoriz;
        item.uniforms.uTime.value = timeSec;
        // Emphasize when focused or when no other giant is focused
        const isPrimaryOrFocused =
          focusedTracked && focusedTracked.planet.id === item.spec.planet.id;
        item.uniforms.uActiveMask.value = isPrimaryOrFocused ? 1.0 : 0.72;
      }
    },
  };
}
