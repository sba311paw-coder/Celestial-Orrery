import * as THREE from 'three';
import { SurfaceTerrainField } from '../../surface/surfaceCraterField';
import { Vec3Tuple } from '../../surface/surfaceAstronomy';

export interface Apollo11HardwareHandle {
  root: THREE.Group;
  lmCenter: { x: number; z: number; exclusionRadiusM: number };
  dispose: () => void;
}

function configureTextureDefaults(
  tex: THREE.CanvasTexture,
  srgb: boolean,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  tex.needsUpdate = true;
  return tex;
}

/** Crinkled Kapton gold foil bump map so the LM descent stage glints authentically. */
function createKaptonBumpTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(size, size);
    const data = img.data;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const nx = x / size;
        const ny = y / size;
        const f1 = Math.sin(nx * Math.PI * 14 + Math.cos(ny * Math.PI * 10) * 1.4);
        const f2 = Math.cos(ny * Math.PI * 18 - Math.sin(nx * Math.PI * 12) * 1.1);
        const f3 = Math.sin((nx + ny) * Math.PI * 26);
        const val = Math.round(128 + (f1 * 0.45 + f2 * 0.35 + f3 * 0.2) * 86);
        const idx = (y * size + x) * 4;
        data[idx] = val;
        data[idx + 1] = val;
        data[idx + 2] = val;
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  return configureTextureDefaults(new THREE.CanvasTexture(canvas), false, maxAnisotropy, 2, 2);
}

/** Crisp U.S. flag CanvasTexture (13 stripes + 50-star navy canton). */
function createUsFlagTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 512;
  const h = 270;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const stripeH = h / 13;
    for (let i = 0; i < 13; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#b22234' : '#f4f4f6';
      ctx.fillRect(0, i * stripeH, w, Math.ceil(stripeH));
    }
    const cantonW = w * 0.4;
    const cantonH = stripeH * 7;
    ctx.fillStyle = '#1b2b5c';
    ctx.fillRect(0, 0, cantonW, cantonH);
    ctx.fillStyle = '#f8fafc';
    const rows = 9;
    for (let r = 0; r < rows; r++) {
      const cols = r % 2 === 0 ? 6 : 5;
      const y = ((r + 1) / (rows + 1)) * cantonH;
      const xOffset = r % 2 === 0 ? 0.5 : 1.0;
      for (let c = 0; c < cols; c++) {
        const x = ((c + xOffset) / 6.5) * cantonW;
        ctx.beginPath();
        ctx.arc(x, y, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Subtle rigid fabric weave / folds
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, 'rgba(0,0,0,0.08)');
    grad.addColorStop(0.28, 'rgba(255,255,255,0.06)');
    grad.addColorStop(0.62, 'rgba(0,0,0,0.09)');
    grad.addColorStop(1, 'rgba(255,255,255,0.05)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }
  const tex = configureTextureDefaults(new THREE.CanvasTexture(canvas), true, maxAnisotropy);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/** Dark blue photovoltaic array texture for Apollo 11 Passive Seismic Experiment. */
function createSolarPanelTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#102145';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#6b8cc7';
    ctx.lineWidth = 2;
    for (let x = 0; x <= w; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y <= h; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
  }
  return configureTextureDefaults(new THREE.CanvasTexture(canvas), true, maxAnisotropy);
}

/** Subtle soft-edged Apollo bootprint pressed into dusty lunar mare regolith. */
function createBootprintTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(w, h);
    const data = img.data;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const rx = w * 0.37;
    const ry = h * 0.43;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const dx = (x - cx) / rx;
        const dy = (y - cy) / ry;
        const d = Math.hypot(dx, dy);
        if (d > 1.28) continue;

        // Soft recessed neutral mare grey oval fading smoothly to zero at outer rim
        const cavity = Math.max(0, 1 - d * d);
        const softBowl = cavity * cavity;
        const rimBump = Math.exp(-((d - 0.96) * (d - 0.96)) * 22);

        // Very subtle rounded transverse tread ripples inside the sole
        const insideTread = Math.max(0, Math.min(1, (0.86 - d) / 0.24));
        const treadWave = Math.cos(((y - cy) / 22) * Math.PI * 2);
        const treadDip = Math.max(0, treadWave) * insideTread * 0.36;

        const shade = Math.round(68 + rimBump * 48 - treadDip * 20);
        const alpha = Math.min(1, softBowl * 0.34 + rimBump * 0.16 + treadDip * 0.22);
        const idx = (y * w + x) * 4;
        data[idx] = shade;
        data[idx + 1] = shade;
        data[idx + 2] = Math.max(0, shade - 2);
        data[idx + 3] = Math.round(alpha * 255);
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  const tex = configureTextureDefaults(new THREE.CanvasTexture(canvas), true, maxAnisotropy);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Builds composite Apollo 11 Lunar Module (Eagle) descent stage + Flag +
 * Laser Retroreflector (LRRR) + Passive Seismic Experiment (PSEP) + bootprint trail,
 * grounded cleanly on `terrain.groundHeightAt(x, z)`.
 *
 * All models are composite Three.js geometry built honestly from mission dimensions.
 */
export function buildApollo11SiteHardware(
  terrain: SurfaceTerrainField,
  earthDirLocal: Vec3Tuple,
  maxAnisotropy: number,
  enableShadows: boolean
): Apollo11HardwareHandle {
  const root = new THREE.Group();
  root.name = 'Apollo11TranquilitySite';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const kaptonBump = createKaptonBumpTexture(maxAnisotropy);
  const flagTex = createUsFlagTexture(maxAnisotropy);
  const solarTex = createSolarPanelTexture(maxAnisotropy);
  const bootTex = createBootprintTexture(maxAnisotropy);
  textures.push(kaptonBump, flagTex, solarTex, bootTex);

  const goldFoilMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd9a126,
      metalness: 0.86,
      roughness: 0.32,
      bumpMap: kaptonBump,
      bumpScale: 0.04,
      envMapIntensity: 1.0,
    })
  );
  const amberFoilMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb56e18,
      metalness: 0.82,
      roughness: 0.36,
      bumpMap: kaptonBump,
      bumpScale: 0.035,
      envMapIntensity: 0.9,
    })
  );
  const blackThermalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1e2024,
      metalness: 0.45,
      roughness: 0.65,
      bumpMap: kaptonBump,
      bumpScale: 0.025,
    })
  );
  const aluminumMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xcbd2db,
      metalness: 0.78,
      roughness: 0.35,
    })
  );
  const nozzleMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x262930,
      metalness: 0.55,
      roughness: 0.55,
    })
  );

  // =========================================================================
  // 1. Lunar Module "Eagle" Descent Stage (origin 0, 0)
  // =========================================================================
  const lmGroup = new THREE.Group();
  const lmBaseGroundY = terrain.groundHeightAt(0, 0);
  // Descent stage underside sits ~1.05 m above ground on landing gear struts; body height ~2.15 m -> top deck ~3.2 m
  const bodyBottomY = lmBaseGroundY + 1.05;
  const bodyHeight = 1.95;
  const bodyCenterY = bodyBottomY + bodyHeight * 0.5;

  // Main octagonal descent structure (radius ~2.12 m -> 4.24 m across flats)
  const hullGeo = trackGeo(new THREE.CylinderGeometry(2.15, 2.15, bodyHeight, 8, 1));
  const hullMesh = new THREE.Mesh(hullGeo, goldFoilMat);
  hullMesh.position.y = bodyCenterY;
  hullMesh.rotation.y = Math.PI / 8;
  hullMesh.castShadow = enableShadows;
  hullMesh.receiveShadow = enableShadows;
  lmGroup.add(hullMesh);

  // Upper structural collar / interstage deck
  const deckGeo = trackGeo(new THREE.CylinderGeometry(2.02, 2.18, 0.24, 8, 1));
  const deckMesh = new THREE.Mesh(deckGeo, blackThermalMat);
  deckMesh.position.y = bodyBottomY + bodyHeight + 0.12;
  deckMesh.rotation.y = Math.PI / 8;
  deckMesh.castShadow = enableShadows;
  deckMesh.receiveShadow = enableShadows;
  lmGroup.add(deckMesh);

  // Ascent stage attachment ring / blast shield cap on top of descent stage (~3.3 m top)
  const collarGeo = trackGeo(new THREE.CylinderGeometry(1.18, 1.32, 0.22, 16, 1));
  const collarMesh = new THREE.Mesh(collarGeo, aluminumMat);
  collarMesh.position.y = bodyBottomY + bodyHeight + 0.32;
  collarMesh.castShadow = enableShadows;
  lmGroup.add(collarMesh);

  // Thermal blanket quadrant panels around the octagon
  const panelGeo = trackGeo(new THREE.BoxGeometry(1.38, 1.48, 0.08));
  for (let i = 0; i < 4; i++) {
    const ang = (i * Math.PI) / 2 + Math.PI / 4;
    const panel = new THREE.Mesh(panelGeo, i % 2 === 0 ? amberFoilMat : blackThermalMat);
    panel.position.set(Math.sin(ang) * 2.02, bodyCenterY, Math.cos(ang) * 2.02);
    panel.rotation.y = ang;
    panel.castShadow = enableShadows;
    lmGroup.add(panel);
  }

  // Descent engine bell (TRW LMDE) underneath center
  const bellGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.78, 0.88, 20, 1, true));
  const bellMesh = new THREE.Mesh(bellGeo, nozzleMat);
  bellMesh.position.y = bodyBottomY - 0.36;
  bellMesh.castShadow = enableShadows;
  lmGroup.add(bellMesh);

  // 4 Landing Gear Legs + Footpads (9.4 m diagonal span -> radius ~4.65 m)
  const footRadiusM = 4.55;
  const padGeo = trackGeo(new THREE.CylinderGeometry(0.45, 0.5, 0.11, 18));
  const primaryStrutGeo = trackGeo(new THREE.CylinderGeometry(0.085, 0.07, 1, 10));
  const secondaryStrutGeo = trackGeo(new THREE.CylinderGeometry(0.05, 0.05, 1, 8));
  const upVec = new THREE.Vector3(0, 1, 0);
  const strutDir = new THREE.Vector3();

  const attachStrut = (
    a: THREE.Vector3,
    b: THREE.Vector3,
    geo: THREE.BufferGeometry,
    mat: THREE.Material
  ) => {
    const m = new THREE.Mesh(geo, mat);
    strutDir.subVectors(b, a);
    const len = strutDir.length();
    m.position.copy(a).addScaledVector(strutDir, 0.5);
    m.scale.set(1, len, 1);
    m.quaternion.setFromUnitVectors(upVec, strutDir.normalize());
    m.castShadow = enableShadows;
    m.receiveShadow = enableShadows;
    lmGroup.add(m);
  };

  for (let i = 0; i < 4; i++) {
    const legAngle = (i * Math.PI) / 2 + Math.PI / 4;
    const dirX = Math.sin(legAngle);
    const dirZ = Math.cos(legAngle);
    const footX = dirX * footRadiusM;
    const footZ = dirZ * footRadiusM;
    const footGroundY = terrain.groundHeightAt(footX, footZ);

    const pad = new THREE.Mesh(padGeo, goldFoilMat);
    pad.position.set(footX, footGroundY + 0.055, footZ);
    pad.castShadow = enableShadows;
    pad.receiveShadow = enableShadows;
    lmGroup.add(pad);

    const footPivot = new THREE.Vector3(footX, footGroundY + 0.14, footZ);
    const topAttach = new THREE.Vector3(dirX * 2.02, bodyBottomY + bodyHeight - 0.15, dirZ * 2.02);
    const midAttach = new THREE.Vector3(dirX * 2.95, bodyBottomY + 0.72, dirZ * 2.95);
    const lowerInnerA = new THREE.Vector3(
      dirX * 1.92 - dirZ * 0.62,
      bodyBottomY + 0.12,
      dirZ * 1.92 + dirX * 0.62
    );
    const lowerInnerB = new THREE.Vector3(
      dirX * 1.92 + dirZ * 0.62,
      bodyBottomY + 0.12,
      dirZ * 1.92 - dirX * 0.62
    );

    attachStrut(footPivot, topAttach, primaryStrutGeo, goldFoilMat);
    attachStrut(midAttach, lowerInnerA, secondaryStrutGeo, aluminumMat);
    attachStrut(midAttach, lowerInnerB, secondaryStrutGeo, aluminumMat);
  }

  // Forward Egress Porch & 9-Rung Ladder facing +Z (astronaut touchdown zone)
  const ladderLegGeo = trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 2.25, 8));
  const rungGeo = trackGeo(new THREE.CylinderGeometry(0.02, 0.02, 0.56, 8));
  const porchGeo = trackGeo(new THREE.BoxGeometry(0.95, 0.07, 0.78));

  const porchMesh = new THREE.Mesh(porchGeo, aluminumMat);
  porchMesh.position.set(0, bodyBottomY + bodyHeight + 0.06, 2.46);
  porchMesh.castShadow = enableShadows;
  lmGroup.add(porchMesh);

  // Angled ladder rails descending toward the +Z footpad/ground
  const ladderGroup = new THREE.Group();
  ladderGroup.position.set(0, bodyBottomY + 0.96, 2.95);
  ladderGroup.rotation.x = -0.24;
  const railL = new THREE.Mesh(ladderLegGeo, aluminumMat);
  railL.position.x = -0.28;
  railL.castShadow = enableShadows;
  const railR = new THREE.Mesh(ladderLegGeo, aluminumMat);
  railR.position.x = 0.28;
  railR.castShadow = enableShadows;
  ladderGroup.add(railL, railR);

  for (let r = 0; r < 9; r++) {
    const rung = new THREE.Mesh(rungGeo, aluminumMat);
    rung.rotation.z = Math.PI / 2;
    rung.position.y = -0.92 + r * 0.23;
    rung.castShadow = enableShadows;
    ladderGroup.add(rung);
  }
  lmGroup.add(ladderGroup);

  root.add(lmGroup);

  // =========================================================================
  // 2. U.S. Flag (Lunar Flag Assembly) ~9 m NNW of LM
  // =========================================================================
  const flagX = -6.8;
  const flagZ = -4.2;
  const flagGroundY = terrain.groundHeightAt(flagX, flagZ);
  const flagGroup = new THREE.Group();
  flagGroup.position.set(flagX, flagGroundY, flagZ);
  flagGroup.rotation.y = 0.35;

  const poleGeo = trackGeo(new THREE.CylinderGeometry(0.022, 0.025, 2.45, 10));
  const poleMesh = new THREE.Mesh(poleGeo, aluminumMat);
  poleMesh.position.y = 1.225;
  poleMesh.castShadow = enableShadows;
  flagGroup.add(poleMesh);

  const crossbarGeo = trackGeo(new THREE.CylinderGeometry(0.015, 0.015, 1.56, 8));
  const crossbarMesh = new THREE.Mesh(crossbarGeo, aluminumMat);
  crossbarMesh.rotation.z = Math.PI / 2;
  crossbarMesh.position.set(0.78, 2.38, 0);
  crossbarMesh.castShadow = enableShadows;
  flagGroup.add(crossbarMesh);

  // Subdivided nylon cloth with static Apollo-style vacuum crinkle wave
  const clothGeo = trackGeo(new THREE.PlaneGeometry(1.52, 0.88, 16, 8));
  const clothPos = clothGeo.attributes.position;
  for (let i = 0; i < clothPos.count; i++) {
    const cx = clothPos.getX(i);
    const cy = clothPos.getY(i);
    const u = (cx + 0.76) / 1.52;
    const ripple = Math.sin(u * Math.PI * 3.1 + cy * 2.2) * 0.045 * u;
    clothPos.setZ(i, ripple);
  }
  clothGeo.computeVertexNormals();
  const clothMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: flagTex,
      roughness: 0.78,
      metalness: 0.05,
      side: THREE.DoubleSide,
    })
  );
  const clothMesh = new THREE.Mesh(clothGeo, clothMat);
  clothMesh.position.set(0.76, 1.93, 0);
  clothMesh.castShadow = enableShadows;
  clothMesh.receiveShadow = enableShadows;
  flagGroup.add(clothMesh);
  root.add(flagGroup);

  // =========================================================================
  // 3. Laser Ranging Retroreflector (LRRR) ~17 m SSW
  // =========================================================================
  const lrrrX = -13.5;
  const lrrrZ = 10.2;
  const lrrrGroundY = terrain.groundHeightAt(lrrrX, lrrrZ);
  const lrrrGroup = new THREE.Group();
  lrrrGroup.position.set(lrrrX, lrrrGroundY, lrrrZ);

  const lrrrStandGeo = trackGeo(new THREE.BoxGeometry(0.78, 0.14, 0.64));
  const lrrrStand = new THREE.Mesh(lrrrStandGeo, aluminumMat);
  lrrrStand.position.y = 0.07;
  lrrrStand.castShadow = enableShadows;
  lrrrStand.receiveShadow = enableShadows;
  lrrrGroup.add(lrrrStand);

  // Tilt retroreflector array toward Earth's direction in the sky
  const earthDirNorm = new THREE.Vector3(
    earthDirLocal.x,
    Math.max(0.15, earthDirLocal.y),
    earthDirLocal.z
  ).normalize();
  const lrrrTrayPivot = new THREE.Group();
  lrrrTrayPivot.position.y = 0.24;
  lrrrTrayPivot.quaternion.setFromUnitVectors(upVec, earthDirNorm);

  const trayGeo = trackGeo(new THREE.BoxGeometry(0.68, 0.08, 0.68));
  const trayMesh = new THREE.Mesh(trayGeo, aluminumMat);
  trayMesh.castShadow = enableShadows;
  lrrrTrayPivot.add(trayMesh);

  const prismGeo = trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.035, 6));
  const prismMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe2eef8,
      metalness: 0.92,
      roughness: 0.1,
    })
  );
  const prismInst = new THREE.InstancedMesh(prismGeo, prismMat, 100);
  const pMat = new THREE.Matrix4();
  let pi = 0;
  for (let gx = 0; gx < 10; gx++) {
    for (let gz = 0; gz < 10; gz++) {
      pMat.makeTranslation((gx - 4.5) * 0.056, 0.048, (gz - 4.5) * 0.056);
      prismInst.setMatrixAt(pi++, pMat);
    }
  }
  prismInst.instanceMatrix.needsUpdate = true;
  lrrrTrayPivot.add(prismInst);
  lrrrGroup.add(lrrrTrayPivot);
  root.add(lrrrGroup);

  // =========================================================================
  // 4. Passive Seismic Experiment Package (PSEP) ~20 m SW
  // =========================================================================
  const psepX = -16.8;
  const psepZ = 12.6;
  const psepGroundY = terrain.groundHeightAt(psepX, psepZ);
  const psepGroup = new THREE.Group();
  psepGroup.position.set(psepX, psepGroundY, psepZ);
  psepGroup.rotation.y = 0.45;

  const psepSkirtGeo = trackGeo(new THREE.CylinderGeometry(0.45, 0.68, 0.16, 16));
  const psepSkirt = new THREE.Mesh(psepSkirtGeo, goldFoilMat);
  psepSkirt.position.y = 0.08;
  psepSkirt.castShadow = enableShadows;
  psepSkirt.receiveShadow = enableShadows;
  psepGroup.add(psepSkirt);

  const psepDrumGeo = trackGeo(new THREE.CylinderGeometry(0.28, 0.28, 0.56, 16));
  const psepDrum = new THREE.Mesh(psepDrumGeo, goldFoilMat);
  psepDrum.position.y = 0.36;
  psepDrum.castShadow = enableShadows;
  psepGroup.add(psepDrum);

  const wingGeo = trackGeo(new THREE.BoxGeometry(1.18, 0.03, 0.54));
  const solarMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: solarTex,
      roughness: 0.24,
      metalness: 0.65,
    })
  );
  const wingL = new THREE.Mesh(wingGeo, solarMat);
  wingL.position.set(-0.92, 0.46, 0);
  wingL.rotation.z = 0.08;
  wingL.castShadow = enableShadows;
  const wingR = new THREE.Mesh(wingGeo, solarMat);
  wingR.position.set(0.92, 0.46, 0);
  wingR.rotation.z = -0.08;
  wingR.castShadow = enableShadows;
  psepGroup.add(wingL, wingR);

  const antennaGeo = trackGeo(new THREE.CylinderGeometry(0.008, 0.012, 0.95, 6));
  const antenna = new THREE.Mesh(antennaGeo, aluminumMat);
  antenna.position.set(0, 1.05, 0);
  psepGroup.add(antenna);
  root.add(psepGroup);

  // =========================================================================
  // 5. Trail of Astronaut Bootprints from LM Ladder -> Flag -> EASEP -> Start
  // =========================================================================
  const waypoints: Array<[number, number]> = [
    [0.0, 4.1],
    [-1.4, 3.2],
    [-3.4, 1.4],
    [-5.2, -1.2],
    [-6.1, -3.1],
    [-7.3, -2.5],
    [-9.5, 1.2],
    [-11.6, 5.4],
    [-13.0, 8.8],
    [-15.2, 10.9],
    [-9.0, 9.6],
    [-3.2, 9.8],
    [0.0, 10.6],
  ];

  const bootSamples: Array<{ x: number; z: number; yaw: number }> = [];
  let leftFoot = true;
  for (let wi = 0; wi < waypoints.length - 1; wi++) {
    const [ax, az] = waypoints[wi];
    const [bx, bz] = waypoints[wi + 1];
    const segLen = Math.hypot(bx - ax, bz - az);
    const steps = Math.max(1, Math.floor(segLen / 0.72));
    const yaw = Math.atan2(bx - ax, bz - az);
    const sideX = Math.cos(yaw);
    const sideZ = -Math.sin(yaw);
    for (let s = 0; s < steps; s++) {
      const t = (s + 0.3) / steps;
      const lat = leftFoot ? 0.14 : -0.14;
      bootSamples.push({
        x: ax + (bx - ax) * t + sideX * lat,
        z: az + (bz - az) * t + sideZ * lat,
        yaw,
      });
      leftFoot = !leftFoot;
    }
  }

  const bootGeo = trackGeo(new THREE.PlaneGeometry(0.19, 0.34));
  bootGeo.rotateX(-Math.PI / 2);
  const bootMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: bootTex,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
      roughness: 0.98,
      metalness: 0.0,
      envMapIntensity: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    })
  );

  const bootInst = new THREE.InstancedMesh(bootGeo, bootMat, bootSamples.length);
  bootInst.renderOrder = 3;
  const dummy = new THREE.Object3D();
  const nScratch = { x: 0, y: 1, z: 0 };
  const qAlign = new THREE.Quaternion();
  const qYaw = new THREE.Quaternion();
  const nVec = new THREE.Vector3();

  for (let i = 0; i < bootSamples.length; i++) {
    const bs = bootSamples[i];
    const gy = terrain.groundHeightAt(bs.x, bs.z);
    terrain.groundNormalAt(bs.x, bs.z, nScratch);
    nVec.set(nScratch.x, nScratch.y, nScratch.z);
    qAlign.setFromUnitVectors(upVec, nVec);
    qYaw.setFromAxisAngle(upVec, bs.yaw);
    dummy.position.set(bs.x, gy + 0.008, bs.z);
    dummy.quaternion.copy(qAlign).multiply(qYaw);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    bootInst.setMatrixAt(i, dummy.matrix);
  }
  bootInst.instanceMatrix.needsUpdate = true;
  bootInst.receiveShadow = enableShadows;
  root.add(bootInst);

  return {
    root,
    lmCenter: { x: 0, z: 0, exclusionRadiusM: 2.35 },
    dispose: () => {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of textures) t.dispose();
    },
  };
}
