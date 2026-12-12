import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ExternalLink, Eye, Pause, Play, Sparkles, X } from 'lucide-react';
import { BlackHoleRecord, NASA_SVS_BLACK_HOLE_GUIDE } from '../data/blackHoles';
import {
  computeBlackHolePhysics,
  formatBhAngularMicroarcsec,
  formatBhLength,
  formatHawkingTemp,
} from '../data/blackHolePhysics';
import {
  buildSpaceImageProxyUrl,
  isLowMemoryOrMobileDevice,
} from '../three/realSkySphere';

export const BLACK_HOLE_SIMULATION_LABEL =
  'Simulation (based on general relativity), not a photo';

export interface BlackHoleCloseUpModalProps {
  blackHole: BlackHoleRecord;
  onClose: () => void;
}

const VERT_SHADER = `
  attribute vec2 aPos;
  varying vec2 vUv;
  void main() {
    vUv = aPos * 0.5 + 0.5;
    gl_Position = vec4(aPos, 0.0, 1.0);
  }
`;

// Lightweight general-relativity inspired ray-bending shader:
// renders the Schwarzschild shadow (~5.2 Rs), razor-sharp photon ring,
// gravitationally lensed upper/lower accretion disk arcs, Doppler beaming,
// and Einstein-ring deflection of the background starfield.
const FRAG_SHADER = `
  precision highp float;
  varying vec2 vUv;
  uniform vec2 uResolution;
  uniform float uTime;
  uniform float uTilt;
  uniform float uYaw;
  uniform vec3 uDiskTint;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = p * 2.04 + vec2(1.7, 9.2);
      a *= 0.5;
    }
    return v;
  }

  vec3 sampleStarrySky(vec3 dir) {
    float u = atan(dir.z, dir.x) / (2.0 * 3.14159265) + 0.5;
    float v = asin(clamp(dir.y, -1.0, 1.0)) / 3.14159265 + 0.5;
    vec2 st = vec2(u * 2.0, v);

    // Subtle Milky Way dust band
    float band = exp(-pow((v - 0.52 + 0.08 * sin(u * 6.28318)) * 5.2, 2.0));
    float clouds = fbm(vec2(u * 14.0, v * 9.0));
    vec3 sky = vec3(0.012, 0.018, 0.036) + vec3(0.11, 0.14, 0.22) * band * clouds;

    // Sharp background stars deflected by gravitational lensing
    vec2 cell = floor(st * 110.0);
    vec2 f = fract(st * 110.0) - 0.5;
    float rnd = hash21(cell);
    if (rnd > 0.965) {
      float d = length(f - (vec2(hash21(cell + 1.3), hash21(cell + 7.1)) - 0.5) * 0.5);
      float star = smoothstep(0.16, 0.0, d) * (0.6 + 0.4 * fract(rnd * 73.0));
      vec3 starCol = mix(vec3(0.75, 0.86, 1.0), vec3(1.0, 0.88, 0.72), fract(rnd * 19.0));
      sky += starCol * star * 1.4;
    }
    return sky;
  }

  void main() {
    vec2 uv = (gl_FragCoord.xy - 0.5 * uResolution) / min(uResolution.x, uResolution.y);

    // Camera ray setup
    float camDist = 9.5;
    float tilt = clamp(uTilt, -0.75, 0.75);
    vec3 ro = vec3(
      sin(uYaw) * cos(tilt) * camDist,
      sin(tilt) * camDist,
      cos(uYaw) * cos(tilt) * camDist
    );
    vec3 fwd = normalize(-ro);
    vec3 right = normalize(cross(fwd, vec3(0.0, 1.0, 0.0)));
    vec3 up = cross(right, fwd);
    vec3 rd = normalize(fwd * 1.55 + right * uv.x + up * uv.y);

    // Integrate photon geodesic in Schwarzschild-like potential (Rs = 1.0, photon sphere = 1.5)
    vec3 pos = ro;
    vec3 vel = rd;
    vec3 accum = vec3(0.0);
    float absorbed = 0.0;
    float minR = 100.0;

    float innerDisk = 2.65;
    float outerDisk = 7.4;

    for (int i = 0; i < 84; i++) {
      float r = length(pos);
      minR = min(minR, r);
      if (r < 1.02) {
        absorbed = 1.0;
        break;
      }
      if (r > 24.0) {
        break;
      }

      // Adaptive step size smaller near the photon sphere (1.5 Rs)
      float stepLen = clamp((r - 0.92) * 0.16, 0.055, 0.52);

      // General-relativistic light deflection: a = -1.5 * Rs * h^2 / r^5 * pos
      vec3 L = cross(pos, vel);
      float h2 = dot(L, L);
      vec3 accel = -1.5 * h2 * pos / pow(r, 5.0);

      vec3 nextVel = normalize(vel + accel * stepLen);
      vec3 nextPos = pos + nextVel * stepLen;

      // Check equatorial accretion disk plane crossing (y = 0)
      if ((pos.y > 0.0 && nextPos.y <= 0.0) || (pos.y < 0.0 && nextPos.y >= 0.0)) {
        float tHit = abs(pos.y) / max(1e-5, abs(pos.y - nextPos.y));
        vec3 hit = mix(pos, nextPos, tHit);
        float hr = length(hit.xz);
        if (hr >= innerDisk && hr <= outerDisk) {
          float angle = atan(hit.z, hit.x);
          float keplerOmega = 2.6 / pow(hr, 1.35);
          float swirl = fbm(vec2(hr * 2.2, angle * 3.0 + uTime * keplerOmega + hr * 1.3));
          float rings = 0.55 + 0.45 * sin(hr * 11.0 - uTime * 1.8 + swirl * 3.0);

          float radialFade =
            smoothstep(innerDisk, innerDisk + 0.55, hr) *
            smoothstep(outerDisk, outerDisk - 1.6, hr);

          // Relativistic Doppler beaming: approaching plasma is brighter & bluer
          vec3 tangent = normalize(vec3(-hit.z, 0.0, hit.x));
          float doppler = dot(tangent, -rd);
          float beaming = pow(clamp(1.0 + doppler * 0.52, 0.35, 1.85), 2.3);

          float tempNorm = clamp(1.0 - (hr - innerDisk) / (outerDisk - innerDisk), 0.0, 1.0);
          vec3 hotCol = mix(uDiskTint * 0.75, vec3(1.0, 0.93, 0.78), tempNorm * 0.85);
          hotCol = mix(hotCol, vec3(0.75, 0.88, 1.0), clamp(doppler * 0.35, 0.0, 0.4));

          float intensity = radialFade * (0.35 + 0.95 * swirl * rings) * beaming;
          accum += hotCol * intensity * 0.62;
        }
      }

      pos = nextPos;
      vel = nextVel;
    }

    // Background sky sampled along gravitationally bent ray direction
    vec3 col = absorbed > 0.5 ? vec3(0.0) : sampleStarrySky(vel);

    // Sharp glowing photon ring just outside the shadow critical impact parameter (~2.6 Rs)
    float photonRing = exp(-pow((minR - 1.52) * 7.5, 2.0)) * (1.0 - absorbed * 0.35);
    col += mix(uDiskTint, vec3(1.0, 0.92, 0.75), 0.65) * photonRing * 1.15;
    col += accum;

    // Gentle ACES-like filmic tone mapping
    col = col / (col + vec3(0.85));
    col = pow(max(col, vec3(0.0)), vec3(1.0 / 2.05));
    gl_FragColor = vec4(col, 1.0);
  }
`;

function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [1.0, 0.62, 0.25];
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return [
    Number.isFinite(r) ? r : 1.0,
    Number.isFinite(g) ? g : 0.62,
    Number.isFinite(b) ? b : 0.25,
  ];
}

export const BlackHoleCloseUpModal: React.FC<BlackHoleCloseUpModalProps> = ({
  blackHole,
  onClose,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [paused, setPaused] = useState(false);
  const [webglFallback, setWebglFallback] = useState(false);
  const [svsExpanded, setSvsExpanded] = useState(false);

  const tiltRef = useRef(0.24);
  const yawRef = useRef(0.0);
  const dragRef = useRef<{ active: boolean; x: number; y: number }>({
    active: false,
    x: 0,
    y: 0,
  });
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  const physics = useMemo(
    () => computeBlackHolePhysics(blackHole.massSolar, blackHole.distanceLy),
    [blackHole.massSolar, blackHole.distanceLy]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl =
      canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' }) ||
      canvas.getContext('experimental-webgl');

    if (!gl || !(gl instanceof WebGLRenderingContext)) {
      setWebglFallback(true);
      return;
    }

    const compileShader = (type: number, source: string): WebGLShader | null => {
      const sh = gl.createShader(type);
      if (!sh) return null;
      gl.shaderSource(sh, source);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    };

    const vs = compileShader(gl.VERTEX_SHADER, VERT_SHADER);
    const fs = compileShader(gl.FRAGMENT_SHADER, FRAG_SHADER);
    if (!vs || !fs) {
      setWebglFallback(true);
      return;
    }

    const program = gl.createProgram();
    if (!program) {
      setWebglFallback(true);
      return;
    }
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      setWebglFallback(true);
      return;
    }

    gl.useProgram(program);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW
    );
    const posLoc = gl.getAttribLocation(program, 'aPos');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    const uRes = gl.getUniformLocation(program, 'uResolution');
    const uTime = gl.getUniformLocation(program, 'uTime');
    const uTilt = gl.getUniformLocation(program, 'uTilt');
    const uYaw = gl.getUniformLocation(program, 'uYaw');
    const uDiskTint = gl.getUniformLocation(program, 'uDiskTint');

    const [tr, tg, tb] = hexToRgbTuple(blackHole.colorHex);
    const isMobile = isLowMemoryOrMobileDevice();
    const minFrameMs = isMobile ? 1000 / 30 : 1000 / 60;
    const maxDpr = isMobile ? 1.0 : Math.min(window.devicePixelRatio || 1, 1.5);

    let rafId = 0;
    let simTime = 0;
    let lastNow = performance.now();
    let lastDrawNow = 0;
    let disposed = false;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(180, Math.floor(rect.width * maxDpr));
      const h = Math.max(140, Math.floor(rect.height * maxDpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
    };

    resize();
    window.addEventListener('resize', resize);

    const draw = (now: number) => {
      if (disposed) return;
      rafId = requestAnimationFrame(draw);

      if (document.hidden) {
        lastNow = now;
        return;
      }

      if (now - lastDrawNow < minFrameMs) {
        return;
      }
      const dt = Math.min(0.1, Math.max(0, (now - lastNow) / 1000));
      lastNow = now;
      lastDrawNow = now;

      if (!pausedRef.current) {
        simTime += dt;
        if (!dragRef.current.active) {
          yawRef.current += dt * 0.08;
        }
      }

      resize();
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, simTime);
      gl.uniform1f(uTilt, tiltRef.current);
      gl.uniform1f(uYaw, yawRef.current);
      gl.uniform3f(uDiskTint, tr, tg, tb);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };

    const onVisibilityChange = () => {
      if (!document.hidden) {
        lastNow = performance.now();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    rafId = requestAnimationFrame(draw);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      gl.deleteBuffer(buf);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, [blackHole.colorHex]);

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Close-up black hole view: ${blackHole.name}`}
      className="fixed inset-0 z-[135] flex items-center justify-center bg-[#03050c]/92 p-3 sm:p-5 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl max-h-[92vh] flex flex-col rounded-2xl border border-amber-400/30 bg-[#080d19] text-slate-100 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-800 bg-[#060a14]">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[10px] font-mono-tabular uppercase tracking-wider text-amber-300">
              <Eye className="w-3.5 h-3.5 shrink-0" />
              <span>Black Hole Close-Up · {blackHole.categoryLabel}</span>
            </div>
            <h2 className="text-sm sm:text-base font-semibold text-white truncate">
              {blackHole.name}{' '}
              <span className="text-xs font-normal text-slate-400">
                ({blackHole.designation})
              </span>
            </h2>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900/90 px-2.5 py-1.5 text-xs text-slate-200 hover:border-amber-400/50 cursor-pointer"
            >
              {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{paused ? 'Resume' : 'Pause'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close black hole close-up"
              className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900/90 px-2.5 py-1.5 text-xs text-slate-200 hover:text-white hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Close</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 orrery-scroll">
          {/* Interactive Relativistic Shader Viewport */}
          <div className="relative rounded-xl border border-slate-800 bg-black overflow-hidden">
            {!webglFallback ? (
              <canvas
                ref={canvasRef}
                onPointerDown={(e) => {
                  dragRef.current = { active: true, x: e.clientX, y: e.clientY };
                  e.currentTarget.setPointerCapture(e.pointerId);
                }}
                onPointerMove={(e) => {
                  if (!dragRef.current.active) return;
                  const dx = e.clientX - dragRef.current.x;
                  const dy = e.clientY - dragRef.current.y;
                  dragRef.current.x = e.clientX;
                  dragRef.current.y = e.clientY;
                  yawRef.current -= dx * 0.008;
                  tiltRef.current = Math.max(-0.72, Math.min(0.72, tiltRef.current + dy * 0.006));
                }}
                onPointerUp={() => {
                  dragRef.current.active = false;
                }}
                onPointerCancel={() => {
                  dragRef.current.active = false;
                }}
                className="w-full h-64 sm:h-80 block cursor-grab active:cursor-grabbing touch-none"
              />
            ) : (
              <div className="w-full h-64 sm:h-80 flex flex-col items-center justify-center bg-radial from-amber-500/20 via-black to-black text-center px-6">
                <div className="w-24 h-24 rounded-full bg-black ring-2 ring-amber-400/80 shadow-[0_0_45px_rgba(245,158,11,0.55)] mb-3" />
                <p className="text-xs text-slate-300">
                  Interactive WebGL shader unavailable on this device; showing static relativistic diagram fallback.
                </p>
              </div>
            )}

            {/* Permanent simulation honesty notice */}
            <div className="absolute left-3 bottom-3 right-3 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
              <span className="rounded-md border border-amber-400/40 bg-black/80 px-2.5 py-1 text-[10.5px] font-medium text-amber-200">
                {BLACK_HOLE_SIMULATION_LABEL}
              </span>
              <span className="rounded-md border border-white/10 bg-black/75 px-2 py-1 text-[10px] text-slate-300">
                Drag to tilt disk &amp; lensing angle
              </span>
            </div>
          </div>

          {/* General Relativity Physics Grid */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-200">
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              <span>Calculated General Relativity Metrics (Schwarzschild Model)</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 font-mono-tabular text-[11px]">
              <div className="rounded-lg border border-slate-800 bg-[#0b1222] p-2.5">
                <div className="text-[9.5px] text-slate-400">Schwarzschild Radius (Rₛ)</div>
                <div className="text-cyan-200 font-semibold mt-0.5">
                  {formatBhLength(physics.schwarzschildRadiusKm)}
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#0b1222] p-2.5">
                <div className="text-[9.5px] text-slate-400">Photon Sphere (1.5 Rₛ)</div>
                <div className="text-amber-200 font-semibold mt-0.5">
                  {formatBhLength(physics.photonSphereKm)}
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#0b1222] p-2.5">
                <div className="text-[9.5px] text-slate-400">ISCO (3 Rₛ, non-spinning)</div>
                <div className="text-violet-200 font-semibold mt-0.5">
                  {formatBhLength(physics.iscoKm)}
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#0b1222] p-2.5">
                <div className="text-[9.5px] text-slate-400">Shadow Diameter (≈ 5.2 Rₛ)</div>
                <div className="text-orange-200 font-semibold mt-0.5">
                  {formatBhLength(physics.shadowDiameterKm)}
                </div>
                <div className="text-[9.5px] text-slate-400 mt-0.5">
                  From Earth: {formatBhAngularMicroarcsec(physics.shadowAngularMicroarcsec)}
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#0b1222] p-2.5">
                <div className="text-[9.5px] text-slate-400">Hawking Temperature</div>
                <div className="text-sky-200 font-semibold mt-0.5">
                  {formatHawkingTemp(physics.hawkingTempK)}
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#0b1222] p-2.5">
                <div className="text-[9.5px] text-slate-400">Spaghettification (~100 g)</div>
                <div className="text-rose-200 font-semibold mt-0.5">
                  {formatBhLength(physics.spaghettificationRadiusKm)}
                </div>
                <div className="text-[9.5px] text-slate-400 mt-0.5">
                  {physics.spaghettificationInsideHorizon
                    ? 'Inside event horizon'
                    : 'Outside event horizon'}
                </div>
              </div>
            </div>
          </div>

          {/* Real EHT Radio Image (when available: M87*, Sgr A*) + NASA SVS 13326 Guide */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {blackHole.ehtImage && (
              <div className="rounded-xl border border-amber-400/35 bg-[#0b1120] overflow-hidden flex flex-col">
                <div className="px-3 py-2 border-b border-slate-800/80 flex items-center justify-between gap-2">
                  <span className="text-[10.5px] font-semibold uppercase tracking-wider text-amber-200">
                    Real EHT Radio Image
                  </span>
                  <span className="text-[10px] font-mono-tabular text-amber-300">
                    Measured ring: {blackHole.ehtImage.measuredRingUas}
                  </span>
                </div>
                <div className="bg-black h-44 flex items-center justify-center overflow-hidden">
                  <img
                    src={buildSpaceImageProxyUrl(blackHole.ehtImage.imageUrl)}
                    alt={`${blackHole.name} real Event Horizon Telescope radio image`}
                    loading="lazy"
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
                <div className="p-3 space-y-1.5 text-[11px]">
                  <p className="text-slate-300 leading-snug">{blackHole.ehtImage.caption}</p>
                  <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400 pt-1">
                    <span>
                      Credit: {blackHole.ehtImage.credit} ({blackHole.ehtImage.license})
                    </span>
                    <a
                      href={blackHole.ehtImage.sourcePageUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-cyan-300 hover:text-cyan-200 shrink-0"
                    >
                      <span>ESO Source</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              </div>
            )}

            {/* NASA SVS 13326 "How this image is made" guide card */}
            <div
              className={`rounded-xl border border-slate-800 bg-[#0b1120] overflow-hidden flex flex-col ${
                blackHole.ehtImage ? '' : 'md:col-span-2'
              }`}
            >
              <div className="px-3 py-2 border-b border-slate-800/80 flex items-center justify-between gap-2">
                <span className="text-[10.5px] font-semibold uppercase tracking-wider text-cyan-200">
                  How this image is made
                </span>
                <span className="text-[10px] font-mono-tabular text-slate-400">
                  NASA SVS 13326 (Labeled Diagram)
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSvsExpanded((v) => !v)}
                className={`bg-black flex items-center justify-center overflow-hidden cursor-pointer ${
                  svsExpanded ? 'h-80' : 'h-44'
                }`}
                title="Click to toggle larger diagram view"
              >
                <img
                  src={buildSpaceImageProxyUrl(NASA_SVS_BLACK_HOLE_GUIDE.imageUrl)}
                  alt="NASA SVS 13326 labeled relativistic black hole anatomy diagram"
                  loading="lazy"
                  className="max-h-full max-w-full object-contain"
                />
              </button>
              <div className="p-3 space-y-1.5 text-[11px]">
                <p className="text-slate-300 leading-snug">{NASA_SVS_BLACK_HOLE_GUIDE.summary}</p>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400 pt-1">
                  <span>
                    Credit: {NASA_SVS_BLACK_HOLE_GUIDE.credit} ({NASA_SVS_BLACK_HOLE_GUIDE.license})
                  </span>
                  <a
                    href={NASA_SVS_BLACK_HOLE_GUIDE.sourcePageUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-cyan-300 hover:text-cyan-200 shrink-0"
                  >
                    <span>NASA SVS 13326</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  if (typeof document === 'undefined') return null;
  return createPortal(modalContent, document.body);
};
