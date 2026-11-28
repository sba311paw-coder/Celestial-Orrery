import * as THREE from 'three';
import { StarSystemData } from '../data/systems';

export interface GravityWellTrackedBody {
  bodyId: string;
  planetIndex: number;
  depth: number;
  softRadius: number;
  outerRadius: number;
  yOffset: number;
  tintHex: string;
}

export interface BuiltGravityWellOverlay {
  root: THREE.Group;
  trackedCount: number;
  update: (
    planetPositions: ReadonlyArray<{ id: string; x: number; y: number; z: number }>,
    timeSec: number
  ) => void;
}

const MAX_PLANET_WELLS = 8;

function computeStarWellDepth(system: StarSystemData): number {
  const m = Math.max(0.05, system.starMassSolar);
  return THREE.MathUtils.clamp(Math.pow(m, 0.34) * 11.5 + system.star.visualRadius * 1.55, 9.5, 24.0);
}

function computePlanetWellDepth(massEarth: number, visualRadius: number): number {
  const m = Math.max(0.2, massEarth);
  // Log-power curve so gas giants (95-1200 M_E) carve deep wells while ice giants (14-17 M_E) remain distinct
  return THREE.MathUtils.clamp(Math.pow(Math.log10(m + 1.0), 1.45) * 2.15 + visualRadius * 0.55, 0.9, 8.2);
}

/**
 * Creates a non-linearly subdivided polar disc mesh on XZ where vertices are tightly
 * packed near the central star and remain smooth across the planetary orbits.
 */
function createSpacetimeLatticeGeometry(
  innerR: number,
  outerR: number,
  radialSegs: number,
  angularSegs: number
): THREE.BufferGeometry {
  const rings = radialSegs + 1;
  const cols = angularSegs + 1;
  const vertCount = rings * cols;

  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices: number[] = [];

  for (let r = 0; r < rings; r++) {
    const t = r / radialSegs;
    const rad = innerR + (outerR - innerR) * Math.pow(t, 1.8);
    for (let a = 0; a < cols; a++) {
      const u = a / angularSegs;
      const theta = u * Math.PI * 2;
      const idx = r * cols + a;
      positions[idx * 3] = Math.cos(theta) * rad;
      positions[idx * 3 + 1] = 0;
      positions[idx * 3 + 2] = Math.sin(theta) * rad;
      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = t;
    }
  }

  for (let r = 0; r < radialSegs; r++) {
    for (let a = 0; a < angularSegs; a++) {
      const i00 = r * cols + a;
      const i10 = (r + 1) * cols + a;
      const i01 = r * cols + (a + 1);
      const i11 = (r + 1) * cols + (a + 1);
      indices.push(i00, i10, i01);
      indices.push(i01, i10, i11);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

function buildLocalBodyWellMesh(
  innerR: number,
  outerR: number,
  depth: number,
  softRadius: number,
  yTopOffset: number,
  isStar: boolean,
  rimColorHex: number,
  throatColorHex: number
): THREE.Mesh {
  const geo = createSpacetimeLatticeGeometry(innerR, outerR, 38, 96);

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uInnerR: { value: innerR },
      uOuterR: { value: outerR },
      uDepth: { value: depth },
      uSoftR: { value: softRadius },
      uYTop: { value: yTopOffset },
      uTime: { value: 0 },
      uIsStar: { value: isStar ? 1.0 : 0.0 },
      uRimColor: { value: new THREE.Color(rimColorHex) },
      uThroatColor: { value: new THREE.Color(throatColorHex) },
    },
    vertexShader: `
      uniform float uInnerR;
      uniform float uOuterR;
      uniform float uDepth;
      uniform float uSoftR;
      uniform float uYTop;
      uniform float uTime;
      uniform float uIsStar;

      varying float vRNorm;
      varying float vWellNorm;
      varying vec2 vLocalXZ;

      void main() {
        vec2 xz = position.xz;
        float r = length(xz);
        float rNorm = clamp((r - uInnerR) / max(0.001, uOuterR - uInnerR), 0.0, 1.0);
        float edgeEnv = 1.0 - smoothstep(0.58, 1.0, rNorm);

        // Smooth softened Flamm-Plummer funnel curvature
        float potential = uSoftR / sqrt(r * r + uSoftR * uSoftR);
        float throat = smoothstep(uInnerR * 0.7, uInnerR * 1.35, r);
        float ripple = sin(rNorm * 18.0 - uTime * 1.15) * 0.025 * (1.0 - rNorm) * uDepth * 0.12;
        float y = uYTop - uDepth * potential * edgeEnv * mix(0.65, 1.0, throat) + ripple;

        vRNorm = rNorm;
        vWellNorm = clamp(potential * edgeEnv, 0.0, 1.0);
        vLocalXZ = xz;

        gl_Position = projectionMatrix * modelViewMatrix * vec4(xz.x, y, xz.y, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uInnerR;
      uniform float uOuterR;
      uniform float uIsStar;
      uniform vec3 uRimColor;
      uniform vec3 uThroatColor;

      varying float vRNorm;
      varying float vWellNorm;
      varying vec2 vLocalXZ;

      void main() {
        float r = length(vLocalXZ);
        float innerFade = smoothstep(0.0, 0.12, vRNorm);
        float outerFade = 1.0 - smoothstep(0.62, 1.0, vRNorm);
        float envelope = innerFade * outerFade;
        if (envelope <= 0.004) discard;

        // Concentric equipotential contour rings (8 rings)
        float ringCoord = vRNorm * 8.0;
        float ringDist = abs(fract(ringCoord - 0.5) - 0.5);
        float ringFw = max(fwidth(ringCoord), 0.002);
        float ringLine = 1.0 - smoothstep(ringFw * 0.45, ringFw * 1.7, ringDist);

        // 16 radial geodesic spokes
        float angleNorm = atan(vLocalXZ.y, vLocalXZ.x) / 6.28318530718;
        float pxScale = max(length(vec2(fwidth(vLocalXZ.x), fwidth(vLocalXZ.y))), 0.0002);
        float spokeCoord = angleNorm * 16.0;
        float spokeDist = abs(fract(spokeCoord - 0.5) - 0.5);
        float spokeFw = max(pxScale * 16.0 / (6.28318530718 * max(r, 0.25)), 0.002);
        float spokeLine = 1.0 - smoothstep(spokeFw * 0.45, spokeFw * 1.7, spokeDist);

        float gridIntensity = max(ringLine * 0.85, spokeLine * 0.55);
        float sheen = pow(vWellNorm, 1.35) * (uIsStar > 0.5 ? 0.22 : 0.26);
        float alpha = clamp((gridIntensity * (0.28 + 0.52 * vWellNorm) + sheen) * envelope, 0.0, 0.85);

        vec3 col = mix(uRimColor, uThroatColor, clamp(pow(vWellNorm, 0.9), 0.0, 1.0));
        col *= 1.0 + gridIntensity * 0.35;

        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 2;
  return mesh;
}

/**
 * Builds the 3D Spacetime Curvature / Gravity Well distortion overlay for the active star system:
 * - A system-wide curved spacetime lattice deformed dynamically by the primary star and massive planets.
 * - High-resolution local gravitational potential funnels centered beneath the host star and massive planets
 *   (gas giants, ice giants, and super-massive worlds).
 */
export function buildGravityWellOverlay(system: StarSystemData): BuiltGravityWellOverlay {
  const root = new THREE.Group();
  root.name = 'gravity-well-curvature-overlay';
  root.visible = false;

  const maxPlanetR = system.planets.reduce(
    (max, p) => Math.max(max, p.orbitRadiusScene * (1 + p.eccentricity)),
    24
  );
  const outerR = Math.max(system.orreryOuterRadius * 1.08, maxPlanetR * 1.14);
  const innerR = Math.max(system.star.visualRadius * 0.45, 0.85);
  const starDepth = computeStarWellDepth(system);
  const starSoft = Math.max(1.35, system.star.visualRadius * 1.45);
  const baseY = -0.55;

  // Select massive planetary bodies (gas giants, ice giants, and super-massive worlds >= 8 M_Earth).
  // If a compact rocky exoplanet system has none, fall back to its top 2 most massive worlds so curvature remains visible.
  const heavyCandidates = system.planets
    .map((p, idx) => ({ planet: p, idx }))
    .filter(
      ({ planet }) =>
        planet.kind === 'gas-giant' || planet.kind === 'ice-giant' || planet.massEarth >= 8
    );

  const selectedBodies = (
    heavyCandidates.length > 0
      ? heavyCandidates
      : system.planets.map((p, idx) => ({ planet: p, idx }))
  )
    .sort((a, b) => b.planet.massEarth - a.planet.massEarth)
    .slice(0, MAX_PLANET_WELLS);

  const trackedSpecs: GravityWellTrackedBody[] = selectedBodies.map(({ planet, idx }) => {
    const depth = computePlanetWellDepth(planet.massEarth, planet.visualRadius);
    const softRadius = Math.max(0.9, planet.visualRadius * 1.28);
    const ringBoost = planet.rings ? planet.rings.outerScale * 1.55 : 1.0;
    const outerRadius = Math.max(planet.visualRadius * 3.8 * ringBoost, 4.8);
    const yOffset = -planet.visualRadius * 1.18 - 0.12;
    return {
      bodyId: planet.id,
      planetIndex: idx,
      depth,
      softRadius,
      outerRadius,
      yOffset,
      tintHex: planet.swatchColor,
    };
  });

  const planetWellUniforms: THREE.Vector4[] = Array.from(
    { length: MAX_PLANET_WELLS },
    () => new THREE.Vector4(0, 0, 0, 1)
  );
  for (let i = 0; i < trackedSpecs.length; i++) {
    const spec = trackedSpecs[i];
    planetWellUniforms[i].set(0, 0, spec.depth, spec.softRadius);
  }

  // 1. System-wide Continuous Curved Spacetime Lattice
  const latticeGeo = createSpacetimeLatticeGeometry(innerR, outerR, 92, 160);
  const gridSpacing = Math.max(2.2, outerR / 15.0);

  const latticeMat = new THREE.ShaderMaterial({
    uniforms: {
      uInnerR: { value: innerR },
      uOuterR: { value: outerR },
      uBaseY: { value: baseY },
      uStarDepth: { value: starDepth },
      uStarSoft: { value: starSoft },
      uGridSpacing: { value: gridSpacing },
      uTime: { value: 0 },
      uActivePlanets: { value: trackedSpecs.length },
      uPlanetWells: { value: planetWellUniforms },
      uFlatColor: { value: new THREE.Color(0x1d4ed8) },
      uMidColor: { value: new THREE.Color(0x22d3ee) },
      uDeepColor: { value: new THREE.Color(0xa855f7) },
      uCoreColor: { value: new THREE.Color(0xf59e0b) },
    },
    vertexShader: `
      uniform float uInnerR;
      uniform float uOuterR;
      uniform float uBaseY;
      uniform float uStarDepth;
      uniform float uStarSoft;
      uniform float uTime;
      uniform int uActivePlanets;
      uniform vec4 uPlanetWells[${MAX_PLANET_WELLS}];

      varying vec2 vWorldXZ;
      varying float vDepth;
      varying float vRNorm;

      void main() {
        vec2 xz = position.xz;
        float rStar = length(xz);
        float rNorm = clamp((rStar - uInnerR) / max(0.001, uOuterR - uInnerR), 0.0, 1.0);
        float outerEnv = 1.0 - smoothstep(0.72, 1.0, rNorm);

        // Central star gravity funnel
        float starPot = uStarSoft / sqrt(rStar * rStar + uStarSoft * uStarSoft);
        float starDisp = uStarDepth * starPot * outerEnv;

        // Moving planetary gravity depressions
        float planetDisp = 0.0;
        for (int i = 0; i < ${MAX_PLANET_WELLS}; i++) {
          if (i >= uActivePlanets) break;
          vec4 pw = uPlanetWells[i];
          vec2 dp = xz - pw.xy;
          float d2 = dot(dp, dp);
          float soft = max(0.25, pw.w);
          float locFade = exp(-d2 / (soft * soft * 11.0));
          float pPot = soft / sqrt(d2 + soft * soft);
          planetDisp += pw.z * pPot * locFade;
        }

        // Subtle relativistic spacetime strain shimmer
        float ripple = sin(rStar * 0.42 - uTime * 0.85) * 0.055 * outerEnv * (1.0 - rNorm * 0.7);
        float totalDepth = starDisp + planetDisp;
        float y = uBaseY - totalDepth + ripple;

        vWorldXZ = xz;
        vDepth = totalDepth;
        vRNorm = rNorm;

        gl_Position = projectionMatrix * modelViewMatrix * vec4(xz.x, y, xz.y, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uStarDepth;
      uniform float uGridSpacing;
      uniform vec3 uFlatColor;
      uniform vec3 uMidColor;
      uniform vec3 uDeepColor;
      uniform vec3 uCoreColor;

      varying vec2 vWorldXZ;
      varying float vDepth;
      varying float vRNorm;

      void main() {
        float innerFade = smoothstep(0.0, 0.045, vRNorm);
        float outerFade = 1.0 - smoothstep(0.76, 1.0, vRNorm);
        float envelope = innerFade * outerFade;
        if (envelope <= 0.004) discard;

        // Anti-aliased Cartesian spacetime coordinate lattice (warps naturally into wells)
        vec2 gridCoord = vWorldXZ / max(0.5, uGridSpacing);
        vec2 gridDist = abs(fract(gridCoord - 0.5) - 0.5);
        vec2 gridFw = max(fwidth(gridCoord), vec2(0.002));
        vec2 gridAxes = 1.0 - smoothstep(gridFw * 0.45, gridFw * 1.65, gridDist);
        float latticeLine = max(gridAxes.x, gridAxes.y);

        // Equipotential curvature isolines following well depth
        float isoCoord = vDepth * 0.65;
        float isoDist = abs(fract(isoCoord - 0.5) - 0.5);
        float isoFw = max(fwidth(isoCoord), 0.0025);
        float isoLine = (1.0 - smoothstep(isoFw * 0.45, isoFw * 1.75, isoDist)) *
          smoothstep(0.35, 1.8, vDepth);

        float stress = clamp(vDepth / max(1.0, uStarDepth * 0.72), 0.0, 1.0);
        vec3 col = mix(uFlatColor, uMidColor, smoothstep(0.04, 0.35, stress));
        col = mix(col, uDeepColor, smoothstep(0.32, 0.72, stress));
        col = mix(col, uCoreColor, smoothstep(0.68, 1.0, stress));

        float lineMask = max(latticeLine * 0.85, isoLine * 0.75);
        float sheetFill = 0.03 + 0.14 * pow(stress, 1.2);
        float alpha = clamp((sheetFill + lineMask * (0.24 + 0.46 * stress)) * envelope, 0.0, 0.82);

        gl_FragColor = vec4(col * (0.9 + 0.35 * lineMask), alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });

  const latticeMesh = new THREE.Mesh(latticeGeo, latticeMat);
  latticeMesh.renderOrder = 1;
  root.add(latticeMesh);

  // 2. High-Resolution Local Star Gravity Well Funnel
  const starLocalWell = buildLocalBodyWellMesh(
    Math.max(0.35, system.star.visualRadius * 0.35),
    Math.max(system.star.visualRadius * 4.2, 12.5),
    starDepth * 0.72,
    Math.max(1.0, system.star.visualRadius * 1.15),
    -system.star.visualRadius * 0.58,
    true,
    0x38bdf8,
    0xf59e0b
  );
  root.add(starLocalWell);

  // 3. High-Resolution Local Gravity Well Funnels around Massive Planets
  const planetLocalFunnels: Array<{ spec: GravityWellTrackedBody; mesh: THREE.Mesh }> =
    trackedSpecs.map((spec) => {
      const throatHex =
        spec.depth >= 4.5 ? 0xf59e0b : spec.depth >= 2.2 ? 0xc084fc : 0x38bdf8;
      const mesh = buildLocalBodyWellMesh(
        0.22,
        spec.outerRadius,
        spec.depth * 0.78,
        spec.softRadius,
        spec.yOffset,
        false,
        0x22d3ee,
        throatHex
      );
      root.add(mesh);
      return { spec, mesh };
    });

  // Lookup map from bodyId -> tracked slot index
  const bodySlotMap = new Map<string, number>();
  for (let i = 0; i < trackedSpecs.length; i++) {
    bodySlotMap.set(trackedSpecs[i].bodyId, i);
  }

  return {
    root,
    trackedCount: trackedSpecs.length,
    update: (planetPositions, timeSec) => {
      latticeMat.uniforms.uTime.value = timeSec;
      (starLocalWell.material as THREE.ShaderMaterial).uniforms.uTime.value = timeSec;

      for (let i = 0; i < planetPositions.length; i++) {
        const pos = planetPositions[i];
        const slot = bodySlotMap.get(pos.id);
        if (slot !== undefined) {
          const spec = trackedSpecs[slot];
          planetWellUniforms[slot].set(pos.x, pos.z, spec.depth, spec.softRadius);
          const funnel = planetLocalFunnels[slot];
          funnel.mesh.position.set(pos.x, pos.y, pos.z);
          (funnel.mesh.material as THREE.ShaderMaterial).uniforms.uTime.value = timeSec;
        }
      }
    },
  };
}
