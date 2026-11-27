import * as THREE from 'three';
import { PlanetTextureType, RingSpec } from '../data/systems';

// Deterministic hash & 2D fractal value noise for rich, repeatable planetary surfaces
function hash2(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function smoothNoise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const a = hash2(ix, iy, seed);
  const b = hash2(ix + 1, iy, seed);
  const c = hash2(ix, iy + 1, seed);
  const d = hash2(ix + 1, iy + 1, seed);

  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x: number, y: number, seed: number, octaves = 5): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    value += amp * smoothNoise(x * freq, y * freq, seed + i * 19.3);
    freq *= 2.02;
    amp *= 0.5;
  }
  return value;
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export interface PlanetTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export class ProceduralTextureLibrary {
  private planetCache = new Map<string, PlanetTextureSet>();
  private ringCache = new Map<string, THREE.CanvasTexture>();
  private cloudCache = new Map<string, THREE.CanvasTexture>();
  private dialTexture: THREE.CanvasTexture | null = null;
  private hzTexture: THREE.CanvasTexture | null = null;
  private glowTexture: THREE.CanvasTexture | null = null;
  private maxAnisotropy: number;

  constructor(maxAnisotropy: number) {
    this.maxAnisotropy = Math.max(1, maxAnisotropy);
  }

  public getPlanetTextures(type: PlanetTextureType, variantSeed = 1): PlanetTextureSet {
    const key = `${type}_${variantSeed}`;
    const cached = this.planetCache.get(key);
    if (cached) return cached;

    const w = 512;
    const h = 256;

    const colorCanvas = document.createElement('canvas');
    colorCanvas.width = w;
    colorCanvas.height = h;
    const cCtx = colorCanvas.getContext('2d')!;
    const cImg = cCtx.createImageData(w, h);

    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = w;
    bumpCanvas.height = h;
    const bCtx = bumpCanvas.getContext('2d')!;
    const bImg = bCtx.createImageData(w, h);

    const roughCanvas = document.createElement('canvas');
    roughCanvas.width = w;
    roughCanvas.height = h;
    const rCtx = roughCanvas.getContext('2d')!;
    const rImg = rCtx.createImageData(w, h);

    const seed = variantSeed * 17.3 + type.length * 5.7;

    for (let y = 0; y < h; y++) {
      const v = y / (h - 1);
      const lat = (v - 0.5) * Math.PI; // -pi/2 to pi/2
      const polarFactor = Math.abs(v - 0.5) * 2; // 0 equator -> 1 pole

      for (let x = 0; x < w; x++) {
        const u = x / w;
        const lon = u * Math.PI * 2;
        // Seamless spherical projection sampling via cylindrical harmonic coordinates
        const nx = Math.cos(lon) * Math.cos(lat) * 2.5 + 4.0;
        const ny = Math.sin(lon) * Math.cos(lat) * 2.5 + 4.0;
        const nz = Math.sin(lat) * 2.5 + 4.0;

        const n1 = fbm(nx + nz * 0.45, ny - nz * 0.35, seed, 5);
        const n2 = fbm(nx * 2.2 - n1, ny * 2.2 + nz, seed + 7.1, 4);

        let r = 128;
        let g = 128;
        let b = 128;
        let bump = n1;
        let rough = 0.75;

        switch (type) {
          case 'sun': {
            const gran = fbm(nx * 4.5, ny * 4.5 + nz * 3.1, seed, 4);
            const cell = Math.pow(gran, 1.3);
            r = lerp(235, 255, cell);
            g = lerp(120, 228, cell);
            b = lerp(22, 110, cell * cell);
            bump = cell;
            rough = 0.9;
            break;
          }
          case 'red-dwarf': {
            const gran = fbm(nx * 4.0, ny * 4.0 + nz * 2.5, seed, 4);
            const spot = gran < 0.36 ? 0.55 : 1.0;
            r = lerp(175, 255, gran) * spot;
            g = lerp(42, 118, gran * gran) * spot;
            b = lerp(25, 58, gran * gran) * spot;
            bump = gran;
            rough = 0.9;
            break;
          }
          case 'orange-dwarf': {
            const gran = fbm(nx * 4.2, ny * 4.2 + nz * 2.8, seed, 4);
            r = lerp(215, 255, gran);
            g = lerp(95, 185, gran);
            b = lerp(28, 76, gran * gran);
            bump = gran;
            rough = 0.9;
            break;
          }
          case 'mercury': {
            const crater = Math.abs(n2 - 0.5) * 2;
            const shade = lerp(74, 178, n1 * 0.72 + crater * 0.28);
            r = shade * 1.02;
            g = shade * 0.98;
            b = shade * 0.94;
            bump = n1 * 0.55 + (1 - crater) * 0.45;
            rough = 0.92;
            break;
          }
          case 'venus': {
            const swirl = Math.sin(v * 14 + n1 * 6.5) * 0.5 + 0.5;
            const band = lerp(n1, swirl, 0.55);
            r = lerp(188, 245, band);
            g = lerp(142, 206, band);
            b = lerp(74, 136, band);
            bump = band * 0.4;
            rough = 0.65;
            break;
          }
          case 'earth': {
            const ice = polarFactor > 0.82 - n2 * 0.08;
            if (ice) {
              r = 236;
              g = 244;
              b = 252;
              bump = 0.6;
              rough = 0.55;
            } else if (n1 > 0.51) {
              // Landmass
              const elev = (n1 - 0.51) / 0.49;
              const arid = Math.max(0, 1 - Math.abs(polarFactor - 0.28) * 3.5) * n2;
              const forestR = lerp(34, 96, arid);
              const forestG = lerp(112, 134, arid);
              const forestB = lerp(52, 68, arid);
              r = lerp(forestR, 148, elev * 0.75);
              g = lerp(forestG, 138, elev * 0.75);
              b = lerp(forestB, 118, elev * 0.75);
              bump = 0.5 + elev * 0.5;
              rough = 0.85;
            } else {
              // Ocean
              const depth = n1 / 0.51;
              r = lerp(10, 28, depth);
              g = lerp(42, 108, depth);
              b = lerp(105, 178, depth);
              bump = 0.15;
              rough = 0.22; // Specular oceans!
            }
            break;
          }
          case 'mars': {
            const ice = polarFactor > 0.88 - n2 * 0.04;
            if (ice) {
              r = 238;
              g = 228;
              b = 222;
              bump = 0.55;
              rough = 0.6;
            } else {
              const dust = n1 * 0.65 + n2 * 0.35;
              r = lerp(128, 212, dust);
              g = lerp(54, 106, dust);
              b = lerp(36, 68, dust);
              bump = dust;
              rough = 0.9;
            }
            break;
          }
          case 'jupiter': {
            const turb = (n1 - 0.5) * 0.18 + (n2 - 0.5) * 0.08;
            const yBand = v + turb;
            const zone = Math.sin(yBand * Math.PI * 13) * 0.5 + 0.5;
            const fine = Math.sin(yBand * Math.PI * 29 + n2 * 2) * 0.5 + 0.5;
            const mixB = zone * 0.7 + fine * 0.3;
            // Subtle Great Red Spot in southern hemisphere
            const spotDist = Math.hypot((u - 0.58) * 3.0, (v - 0.63) * 6.5);
            if (spotDist < 0.32) {
              const spotT = 1 - spotDist / 0.32;
              r = lerp(218, 198, spotT);
              g = lerp(142, 78, spotT);
              b = lerp(96, 52, spotT);
            } else {
              r = lerp(164, 238, mixB);
              g = lerp(114, 214, mixB);
              b = lerp(82, 182, mixB);
            }
            bump = mixB * 0.35;
            rough = 0.55;
            break;
          }
          case 'saturn': {
            const turb = (n1 - 0.5) * 0.08;
            const yBand = v + turb;
            const zone = Math.sin(yBand * Math.PI * 16) * 0.5 + 0.5;
            const polarShade = polarFactor > 0.78 ? 0.78 : 1.0;
            r = lerp(188, 238, zone) * polarShade;
            g = lerp(162, 212, zone) * polarShade;
            b = lerp(112, 162, zone) * polarShade;
            bump = zone * 0.25;
            rough = 0.58;
            break;
          }
          case 'uranus': {
            const band = Math.sin((v + n1 * 0.05) * Math.PI * 8) * 0.5 + 0.5;
            r = lerp(112, 168, band);
            g = lerp(206, 234, band);
            b = lerp(218, 242, band);
            bump = band * 0.15;
            rough = 0.45;
            break;
          }
          case 'neptune': {
            const band = Math.sin((v + n1 * 0.12) * Math.PI * 11) * 0.5 + 0.5;
            const storm = Math.hypot((u - 0.35) * 3.5, (v - 0.58) * 7.0) < 0.28 ? 0.65 : 1.0;
            r = lerp(34, 78, band) * storm;
            g = lerp(86, 152, band) * storm;
            b = lerp(196, 245, band);
            bump = band * 0.25;
            rough = 0.42;
            break;
          }
          case 'lava': {
            const crack = Math.abs(n1 - 0.5) * 2;
            const molten = Math.pow(Math.max(0, 1 - crack * 3.4), 1.6);
            r = lerp(38, 255, molten);
            g = lerp(32, 126, molten * molten);
            b = lerp(36, 28, molten * molten * molten);
            bump = crack;
            rough = lerp(0.92, 0.35, molten);
            break;
          }
          case 'temperate': {
            const ice = polarFactor > 0.8 - n2 * 0.07;
            if (ice) {
              r = 228;
              g = 240;
              b = 248;
              bump = 0.55;
              rough = 0.55;
            } else if (n1 > 0.48) {
              const elev = (n1 - 0.48) / 0.52;
              r = lerp(42, 134, elev);
              g = lerp(128, 146, elev);
              b = lerp(88, 108, elev);
              bump = 0.55 + elev * 0.45;
              rough = 0.82;
            } else {
              const depth = n1 / 0.48;
              r = lerp(12, 34, depth);
              g = lerp(66, 138, depth);
              b = lerp(112, 172, depth);
              bump = 0.18;
              rough = 0.2;
            }
            break;
          }
          case 'ice-world': {
            const fissure = Math.abs(n2 - 0.5) * 2;
            const ridge = Math.min(1, fissure * 2.2);
            r = lerp(118, 218, ridge * 0.6 + n1 * 0.4);
            g = lerp(156, 234, ridge * 0.6 + n1 * 0.4);
            b = lerp(206, 250, ridge * 0.5 + n1 * 0.5);
            bump = 1 - fissure * 0.5;
            rough = lerp(0.32, 0.68, n1);
            break;
          }
          case 'cobalt-giant': {
            const turb = (n1 - 0.5) * 0.22 + (n2 - 0.5) * 0.1;
            const band = Math.sin((v + turb) * Math.PI * 14) * 0.5 + 0.5;
            r = lerp(24, 96, band);
            g = lerp(74, 168, band);
            b = lerp(178, 255, band);
            bump = band * 0.3;
            rough = 0.36;
            break;
          }
          case 'super-earth': {
            const highland = n1 * 0.7 + n2 * 0.3;
            r = lerp(108, 198, highland);
            g = lerp(76, 146, highland);
            b = lerp(62, 114, highland);
            bump = highland;
            rough = 0.84;
            break;
          }
        }

        const idx = (y * w + x) * 4;
        cImg.data[idx] = clampByte(r);
        cImg.data[idx + 1] = clampByte(g);
        cImg.data[idx + 2] = clampByte(b);
        cImg.data[idx + 3] = 255;

        const bByte = clampByte(bump * 255);
        bImg.data[idx] = bByte;
        bImg.data[idx + 1] = bByte;
        bImg.data[idx + 2] = bByte;
        bImg.data[idx + 3] = 255;

        const rByte = clampByte(rough * 255);
        rImg.data[idx] = rByte;
        rImg.data[idx + 1] = rByte;
        rImg.data[idx + 2] = rByte;
        rImg.data[idx + 3] = 255;
      }
    }

    cCtx.putImageData(cImg, 0, 0);
    bCtx.putImageData(bImg, 0, 0);
    rCtx.putImageData(rImg, 0, 0);

    const map = new THREE.CanvasTexture(colorCanvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.ClampToEdgeWrapping;
    map.anisotropy = this.maxAnisotropy;

    const bumpMap = new THREE.CanvasTexture(bumpCanvas);
    bumpMap.wrapS = THREE.RepeatWrapping;
    bumpMap.wrapT = THREE.ClampToEdgeWrapping;
    bumpMap.anisotropy = this.maxAnisotropy;

    const roughnessMap = new THREE.CanvasTexture(roughCanvas);
    roughnessMap.wrapS = THREE.RepeatWrapping;
    roughnessMap.wrapT = THREE.ClampToEdgeWrapping;
    roughnessMap.anisotropy = this.maxAnisotropy;

    const set = { map, bumpMap, roughnessMap };
    this.planetCache.set(key, set);
    return set;
  }

  public getCloudTexture(tint = '#ffffff', seed = 3): THREE.CanvasTexture {
    const key = `${tint}_${seed}`;
    const cached = this.cloudCache.get(key);
    if (cached) return cached;

    const w = 512;
    const h = 256;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(w, h);

    const c = new THREE.Color(tint);
    const cr = Math.round(c.r * 255);
    const cg = Math.round(c.g * 255);
    const cb = Math.round(c.b * 255);

    for (let y = 0; y < h; y++) {
      const v = y / (h - 1);
      const lat = (v - 0.5) * Math.PI;
      for (let x = 0; x < w; x++) {
        const lon = (x / w) * Math.PI * 2;
        const nx = Math.cos(lon) * Math.cos(lat) * 3.2 + 7;
        const ny = Math.sin(lon) * Math.cos(lat) * 3.2 + 7;
        const nz = Math.sin(lat) * 3.2 + 7;
        const swirl = fbm(nx + nz * 0.5, ny - nz * 0.4, seed * 11, 4);
        const alpha = Math.max(0, (swirl - 0.46) / 0.54);
        const idx = (y * w + x) * 4;
        img.data[idx] = cr;
        img.data[idx + 1] = cg;
        img.data[idx + 2] = cb;
        img.data[idx + 3] = clampByte(Math.pow(alpha, 1.15) * 215);
      }
    }

    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.anisotropy = this.maxAnisotropy;
    this.cloudCache.set(key, tex);
    return tex;
  }

  public getRingTexture(palette: RingSpec['palette']): THREE.CanvasTexture {
    const cached = this.ringCache.get(palette);
    if (cached) return cached;

    const w = 512;
    const h = 32;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(w, h);

    for (let x = 0; x < w; x++) {
      const t = x / (w - 1); // 0 = inner edge, 1 = outer edge
      let r = 210;
      let g = 195;
      let b = 170;
      let alpha = 0;

      if (palette === 'saturn') {
        const edgeFade = Math.sin(t * Math.PI);
        const ripple = 0.65 + 0.35 * Math.sin(t * 95) * Math.cos(t * 31);
        // Cassini Division around t = 0.62 - 0.69
        const cassini = t > 0.61 && t < 0.68 ? 0.08 : 1.0;
        // Encke gap around t = 0.86
        const encke = t > 0.855 && t < 0.875 ? 0.15 : 1.0;
        // Inner C-ring faintness
        const cRing = t < 0.22 ? 0.32 : 1.0;

        alpha = edgeFade * ripple * cassini * encke * cRing;
        r = lerp(192, 238, ripple);
        g = lerp(172, 214, ripple);
        b = lerp(142, 178, ripple);
      } else if (palette === 'uranus') {
        const band = Math.sin(t * 72) > 0.45 ? 0.8 : 0.12;
        alpha = Math.sin(t * Math.PI) * band * 0.7;
        r = 148;
        g = 212;
        b = 228;
      } else {
        const band = 0.5 + 0.5 * Math.sin(t * 48);
        alpha = Math.sin(t * Math.PI) * band * 0.65;
        r = 164;
        g = 186;
        b = 220;
      }

      for (let y = 0; y < h; y++) {
        const idx = (y * w + x) * 4;
        img.data[idx] = clampByte(r);
        img.data[idx + 1] = clampByte(g);
        img.data[idx + 2] = clampByte(b);
        img.data[idx + 3] = clampByte(alpha * 255);
      }
    }

    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.maxAnisotropy;
    this.ringCache.set(palette, tex);
    return tex;
  }

  public getOrreryDialTexture(): THREE.CanvasTexture {
    if (this.dialTexture) return this.dialTexture;

    const size = 1024;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const cx = size / 2;
    const cy = size / 2;

    ctx.clearRect(0, 0, size, size);

    // Subtle concentric calibration rings
    const radii = [0.22, 0.4, 0.58, 0.76, 0.92, 0.96];
    radii.forEach((rf, idx) => {
      ctx.beginPath();
      ctx.arc(cx, cy, cx * rf, 0, Math.PI * 2);
      ctx.strokeStyle =
        idx >= 4 ? 'rgba(56, 189, 248, 0.24)' : 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = idx >= 4 ? 2 : 1.25;
      ctx.stroke();
    });

    // Azimuthal degree ticks around outer bezel
    for (let deg = 0; deg < 360; deg += 2) {
      const rad = (deg * Math.PI) / 180;
      const isMajor = deg % 30 === 0;
      const isMid = deg % 10 === 0;
      const rOuter = cx * 0.96;
      const rInner = cx * (isMajor ? 0.9 : isMid ? 0.925 : 0.942);

      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(rad) * rInner, cy + Math.sin(rad) * rInner);
      ctx.lineTo(cx + Math.cos(rad) * rOuter, cy + Math.sin(rad) * rOuter);
      ctx.strokeStyle = isMajor
        ? 'rgba(56, 189, 248, 0.55)'
        : isMid
          ? 'rgba(148, 163, 184, 0.32)'
          : 'rgba(148, 163, 184, 0.16)';
      ctx.lineWidth = isMajor ? 2.2 : 1.1;
      ctx.stroke();

      if (isMajor) {
        const labelR = cx * 0.86;
        ctx.save();
        ctx.translate(cx + Math.cos(rad) * labelR, cy + Math.sin(rad) * labelR);
        ctx.rotate(rad + Math.PI / 2);
        ctx.fillStyle = 'rgba(186, 230, 253, 0.55)';
        ctx.font = '600 18px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${deg}°`, 0, 0);
        ctx.restore();
      }
    }

    // Cardinal ecliptic crosshairs
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
    ctx.lineWidth = 1.2;
    for (let a = 0; a < 4; a++) {
      const rad = (a * Math.PI) / 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(rad) * cx * 0.12, cy + Math.sin(rad) * cx * 0.12);
      ctx.lineTo(cx + Math.cos(rad) * cx * 0.89, cy + Math.sin(rad) * cx * 0.89);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.maxAnisotropy;
    this.dialTexture = tex;
    return tex;
  }

  public getHabitableZoneTexture(): THREE.CanvasTexture {
    if (this.hzTexture) return this.hzTexture;

    const w = 256;
    const h = 4;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0.0, 'rgba(16, 185, 129, 0.0)');
    grad.addColorStop(0.18, 'rgba(16, 185, 129, 0.22)');
    grad.addColorStop(0.5, 'rgba(6, 182, 212, 0.26)');
    grad.addColorStop(0.82, 'rgba(16, 185, 129, 0.22)');
    grad.addColorStop(1.0, 'rgba(16, 185, 129, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.maxAnisotropy;
    this.hzTexture = tex;
    return tex;
  }

  public getGlowTexture(): THREE.CanvasTexture {
    if (this.glowTexture) return this.glowTexture;

    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const cx = size / 2;
    const grad = ctx.createRadialGradient(cx, cx, 0, cx, cx, cx);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    grad.addColorStop(0.18, 'rgba(255, 238, 196, 0.72)');
    grad.addColorStop(0.45, 'rgba(255, 190, 110, 0.22)');
    grad.addColorStop(1.0, 'rgba(255, 160, 80, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.glowTexture = tex;
    return tex;
  }

  public dispose(): void {
    this.planetCache.forEach((s) => {
      s.map.dispose();
      s.bumpMap.dispose();
      s.roughnessMap.dispose();
    });
    this.planetCache.clear();
    this.cloudCache.forEach((t) => t.dispose());
    this.cloudCache.clear();
    this.ringCache.forEach((t) => t.dispose());
    this.ringCache.clear();
    this.dialTexture?.dispose();
    this.hzTexture?.dispose();
    this.glowTexture?.dispose();
  }
}
