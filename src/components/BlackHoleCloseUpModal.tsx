import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ExternalLink,
  Eye,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import {
  BlackHoleRecord,
  getBlackHoleDefaultInclination,
  NASA_SVS_BLACK_HOLE_GUIDE,
  resolveEhtImageUrls,
} from '../data/blackHoles';
import {
  computeBlackHolePhysics,
  computeGaussianSigmaPxForFwhm,
  computeSimulationHalfSpanRs,
  EHT_BEAM_FWHM_UAS,
  formatBhAngularMicroarcsec,
  formatBhLength,
  formatHawkingTemp,
  selectBlackHoleRaySteps,
} from '../data/blackHolePhysics';
import { isLowMemoryOrMobileDevice } from '../three/realSkySphere';

export const BLACK_HOLE_SIMULATION_LABEL =
  'Simulation: non-spinning black hole light paths (general relativity), not a photo';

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

/**
 * Builds a WebGL1-compatible Schwarzschild geodesic ray-marching fragment shader
 * with compile-time step count (160 desktop, 64 phones/headsets):
 * - Inner disk edge at ISCO = 3 R_s (non-spinning Schwarzschild)
 * - Novikov-Thorne thin-disk temperature profile: T(r) ∝ r^(-3/4) * (1 - sqrt(3 / r))^(1/4)
 * - Exact Schwarzschild circular-orbit frequency shift:
 *     g = sqrt(1 - 1.5 / r) / (1 - beta * cos(psi)),  beta = sqrt(1 / (2 * (r - 1)))
 * - Observed bolometric intensity ∝ g^4, observed color temperature T_obs = g * T_emit
 * - Blackbody temperature-to-RGB color mapping (deep red -> white -> blue-white)
 */
export function buildBlackHoleFragmentShader(maxSteps: number): string {
  const safeSteps = Math.max(32, Math.min(200, Math.round(maxSteps)));
  const stepScale = (160.0 / safeSteps).toFixed(4);
  return `
  precision highp float;
  varying vec2 vUv;
  uniform vec2 uResolution;
  uniform float uTime;
  uniform float uInclination;
  uniform float uYaw;
  uniform float uHalfSpanRs;
  uniform float uShowBackgroundStars;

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

  // Smooth Planckian blackbody ramp: deep red (~1200 K) -> orange -> white (~6500 K) -> blue-white (~16000 K)
  vec3 blackbodyColor(float kelvin) {
    float k = clamp(kelvin, 900.0, 40000.0);
    float t = k * 0.01;
    float r = t <= 66.0 ? 1.0 : 1.2929362 * pow(max(t - 60.0, 0.1), -0.1332048);
    float g = t <= 66.0
      ? 0.3900816 * log(max(t, 1.0)) - 0.6318414
      : 1.1298909 * pow(max(t - 60.0, 0.1), -0.0755148);
    float b = t >= 66.0
      ? 1.0
      : (t <= 19.0 ? 0.0 : 0.5432068 * log(max(t - 10.0, 1.0)) - 1.1962541);
    float lowTempFade = clamp((k - 700.0) / 1400.0, 0.15, 1.0);
    return clamp(vec3(r, g, b), 0.0, 1.0) * lowTempFade;
  }

  vec3 sampleStarrySky(vec3 dir) {
    if (uShowBackgroundStars < 0.5) {
      return vec3(0.0);
    }
    float u = atan(dir.z, dir.x) / 6.2831853 + 0.5;
    float v = asin(clamp(dir.y, -1.0, 1.0)) / 3.14159265 + 0.5;
    vec2 st = vec2(u * 2.0, v);

    float band = exp(-pow((v - 0.52 + 0.08 * sin(u * 6.2831853)) * 5.2, 2.0));
    float clouds = fbm(vec2(u * 14.0, v * 9.0));
    vec3 sky = vec3(0.008, 0.012, 0.024) + vec3(0.075, 0.095, 0.155) * band * clouds;

    vec2 cell = floor(st * 110.0);
    vec2 f = fract(st * 110.0) - 0.5;
    float rnd = hash21(cell);
    if (rnd > 0.965) {
      float d = length(f - (vec2(hash21(cell + 1.3), hash21(cell + 7.1)) - 0.5) * 0.5);
      float star = smoothstep(0.16, 0.0, d) * (0.6 + 0.4 * fract(rnd * 73.0));
      vec3 starCol = mix(vec3(0.75, 0.86, 1.0), vec3(1.0, 0.88, 0.72), fract(rnd * 19.0));
      sky += starCol * star * 1.15;
    }
    return sky;
  }

  void main() {
    vec2 uv = (gl_FragCoord.xy - 0.5 * uResolution) / min(uResolution.x, uResolution.y);

    // Camera orbit at distance D = 20 R_s; inclination measured from polar/jet (+Y) axis
    float camDist = 20.0;
    float inc = clamp(uInclination, 0.08, 1.50);
    vec3 ro = vec3(
      sin(inc) * sin(uYaw) * camDist,
      cos(inc) * camDist,
      sin(inc) * cos(uYaw) * camDist
    );
    vec3 fwd = normalize(-ro);
    vec3 right = normalize(cross(fwd, vec3(0.0, 1.0, 0.0)));
    vec3 up = cross(right, fwd);

    // Exact impact-parameter framing so half-width (uv.x = 0.5) matches uHalfSpanRs
    float halfSpan = clamp(uHalfSpanRs, 4.0, 14.0);
    float tanHalf = halfSpan / sqrt(max(4.0, camDist * camDist - halfSpan * halfSpan));
    vec3 rd = normalize(fwd + (right * uv.x + up * uv.y) * (2.0 * tanHalf));

    vec3 pos = ro;
    vec3 vel = rd;
    vec3 accum = vec3(0.0);
    float absorbed = 0.0;
    float minR = 100.0;
    float transmittance = 1.0;

    // Non-spinning Schwarzschild ISCO = 3.0 R_s
    const float R_ISCO = 3.0;
    const float R_OUTER = 11.5;
    // Peak of r^(-3/4) * (1 - sqrt(3/r))^(1/4) at r = 49/12 R_s
    const float NT_PEAK = 0.21384106;

    for (int i = 0; i < ${safeSteps}; i++) {
      float r = length(pos);
      minR = min(minR, r);
      if (r <= 1.015) {
        absorbed = 1.0;
        break;
      }
      if (r > 32.0 && dot(pos, vel) > 0.0) {
        break;
      }

      // Adaptive geodesic step size scaled to step budget
      float stepLen = clamp((r - 0.94) * 0.078 * ${stepScale}, 0.032, 0.55 * ${stepScale});

      // Exact Schwarzschild null-geodesic bending: a = -1.5 * R_s * h^2 * pos / r^5
      vec3 L = cross(pos, vel);
      float h2 = dot(L, L);
      float r2 = r * r;
      vec3 accel = -1.5 * h2 * pos / (r2 * r2 * r);

      vec3 nextVel = normalize(vel + accel * stepLen);
      vec3 nextPos = pos + normalize(vel + nextVel) * stepLen;

      // Equatorial accretion disk crossing (y = 0)
      if ((pos.y > 0.0 && nextPos.y <= 0.0) || (pos.y < 0.0 && nextPos.y >= 0.0)) {
        float tHit = abs(pos.y) / max(1e-5, abs(pos.y - nextPos.y));
        vec3 hit = mix(pos, nextPos, tHit);
        float hr = length(hit.xz);

        if (hr > R_ISCO && hr <= R_OUTER) {
          // Novikov-Thorne temperature profile: zero at ISCO (3 R_s), peaks at 49/12 ≈ 4.083 R_s
          float ntRaw = pow(hr, -0.75) * pow(max(0.0, 1.0 - sqrt(R_ISCO / hr)), 0.25);
          float tNorm = clamp(ntRaw / NT_PEAK, 0.0, 1.0);

          // Rest-frame blackbody temperature (K): ~1400 K outer cool edge -> ~9200 K peak near 4.08 R_s
          float tEmitK = 1400.0 + 7800.0 * tNorm;

          // Exact Schwarzschild circular-orbit frequency shift g = sqrt(1 - 1.5/r) / (1 - beta*cos(psi))
          // Note: backward ray travels along vel, so photon toward observer travels along -vel
          vec3 gasVelDir = normalize(vec3(-hit.z, 0.0, hit.x));
          vec3 photonToObs = normalize(-vel);
          float cosPsi = clamp(dot(photonToObs, gasVelDir), -1.0, 1.0);
          float beta = sqrt(1.0 / (2.0 * (hr - 1.0)));
          float gFactor = sqrt(max(0.0, 1.0 - 1.5 / hr)) / max(0.18, 1.0 - beta * cosPsi);

          // Observed brightness scales as g^4; observed color temperature scales as g
          float g2 = gFactor * gFactor;
          float g4 = clamp(g2 * g2, 0.04, 10.0);
          float tObsK = tEmitK * gFactor;
          vec3 diskCol = blackbodyColor(tObsK);

          // Keplerian differential-rotation filaments for visual texture
          float angle = atan(hit.z, hit.x);
          float keplerOmega = 2.4 / pow(hr, 1.5);
          float swirl = fbm(vec2(hr * 2.1, angle * 3.0 - uTime * keplerOmega + hr * 1.4));
          float bands = 0.62 + 0.38 * sin(hr * 9.5 - uTime * 1.1 + swirl * 2.8);
          float outerFade = smoothstep(R_OUTER, R_OUTER - 2.4, hr);

          // Stefan-Boltzmann-weighted thermal profile modulated by g^4 relativistic beaming
          float thermalProfile = pow(max(tNorm, 0.0), 1.65) * outerFade;
          float emission = thermalProfile * (0.48 + 0.72 * swirl * bands) * g4 * 1.05;

          accum += diskCol * emission * transmittance;
          transmittance *= mix(0.65, 0.25, clamp(thermalProfile * 0.9, 0.0, 1.0));
        }
      }

      pos = nextPos;
      vel = nextVel;
    }

    vec3 col = absorbed > 0.5 ? vec3(0.0) : sampleStarrySky(vel) * transmittance;

    // Subtle razor-thin photon ring highlight at critical radius r = 1.5 R_s (secondary lensed light)
    float photonRing = exp(-pow((minR - 1.505) * 14.0, 2.0)) * (1.0 - absorbed * 0.45);
    col += blackbodyColor(6400.0) * photonRing * 0.55;
    col += accum;

    // Gentle ACES-like filmic tone mapping preserving hot white/blue-white cores and deep crimson edges
    col = col / (col + vec3(0.95));
    col = pow(max(col, vec3(0.0)), vec3(1.0 / 2.1));
    gl_FragColor = vec4(col, 1.0);
  }
`;
}

function isPhoneViewport(): boolean {
  if (typeof window === 'undefined') return false;
  return window.innerWidth < 768 || isLowMemoryOrMobileDevice();
}

function isXrHeadsetAgent(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /OculusBrowser|Quest|AppleVision|VisionOS|Pico|Android XR/i.test(navigator.userAgent);
}

export const BlackHoleCloseUpModal: React.FC<BlackHoleCloseUpModalProps> = ({
  blackHole,
  onClose,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [paused, setPaused] = useState(false);
  const [webglFallback, setWebglFallback] = useState(false);
  const [svsExpanded, setSvsExpanded] = useState(false);
  const [blurToEht, setBlurToEht] = useState(false);
  const [canvasCssWidth, setCanvasCssWidth] = useState(320);

  const defaultInc = useMemo(() => getBlackHoleDefaultInclination(blackHole), [blackHole]);
  const [inclinationDeg, setInclinationDeg] = useState<number>(defaultInc.deg);

  const inclinationRadRef = useRef((defaultInc.deg * Math.PI) / 180);
  const yawRef = useRef(0.35);
  const dragRef = useRef<{ active: boolean; x: number; y: number }>({
    active: false,
    x: 0,
    y: 0,
  });
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  useEffect(() => {
    inclinationRadRef.current = (defaultInc.deg * Math.PI) / 180;
    yawRef.current = 0.35;
    setInclinationDeg(defaultInc.deg);
    setBlurToEht(false);
  }, [blackHole.id, defaultInc.deg]);

  const physics = useMemo(
    () => computeBlackHolePhysics(blackHole.massSolar, blackHole.distanceLy),
    [blackHole.massSolar, blackHole.distanceLy]
  );

  const hasEhtComparison = Boolean(blackHole.ehtImage);
  const fovUas = blackHole.ehtImage?.fieldOfViewUas ?? 0;

  const halfSpanRs = useMemo(() => {
    if (blackHole.ehtImage && physics.shadowAngularMicroarcsec > 0) {
      return computeSimulationHalfSpanRs(
        blackHole.ehtImage.fieldOfViewUas,
        physics.shadowAngularMicroarcsec
      );
    }
    return 10.5;
  }, [blackHole.ehtImage, physics.shadowAngularMicroarcsec]);

  const halfSpanRsRef = useRef(halfSpanRs);
  halfSpanRsRef.current = halfSpanRs;

  const ehtUrls = useMemo(
    () =>
      blackHole.ehtImage
        ? resolveEhtImageUrls(blackHole.ehtImage.localImageUrl, blackHole.ehtImage.imageUrl)
        : null,
    [blackHole.ehtImage]
  );
  const svsUrls = useMemo(
    () =>
      resolveEhtImageUrls(
        NASA_SVS_BLACK_HOLE_GUIDE.localImageUrl,
        NASA_SVS_BLACK_HOLE_GUIDE.imageUrl
      ),
    []
  );

  // Measure CSS canvas width for accurate 20 µas FWHM Gaussian blur conversion
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const updateWidth = () => {
      const w = canvas.getBoundingClientRect().width;
      if (w > 40) setCanvasCssWidth(w);
    };
    updateWidth();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', updateWidth);
      return () => window.removeEventListener('resize', updateWidth);
    }
    const ro = new ResizeObserver(updateWidth);
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [blackHole.id, webglFallback]);

  const ehtBlurSigmaPx = useMemo(() => {
    if (!blurToEht || !hasEhtComparison || fovUas <= 0) return 0;
    return computeGaussianSigmaPxForFwhm(EHT_BEAM_FWHM_UAS, fovUas, canvasCssWidth);
  }, [blurToEht, hasEhtComparison, fovUas, canvasCssWidth]);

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
      canvas.getContext('webgl', {
        antialias: false,
        alpha: false,
        powerPreference: 'low-power',
      }) || canvas.getContext('experimental-webgl');

    if (!gl || !(gl instanceof WebGLRenderingContext)) {
      setWebglFallback(true);
      return;
    }

    const isPhone = isPhoneViewport();
    const isXr = isXrHeadsetAgent();
    const raySteps = selectBlackHoleRaySteps({
      isMobile: isPhone,
      isXr,
      variant: 'modal',
    });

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
    const fs = compileShader(gl.FRAGMENT_SHADER, buildBlackHoleFragmentShader(raySteps));
    if (!vs || !fs) {
      setWebglFallback(true);
      return;
    }

    const program = gl.createProgram();
    if (!program) {
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      setWebglFallback(true);
      return;
    }
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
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
    const uInclination = gl.getUniformLocation(program, 'uInclination');
    const uYaw = gl.getUniformLocation(program, 'uYaw');
    const uHalfSpanRs = gl.getUniformLocation(program, 'uHalfSpanRs');
    const uShowBackgroundStars = gl.getUniformLocation(program, 'uShowBackgroundStars');

    // Cap pixel ratio to 1.0 on phones to keep 60 fps smooth
    const maxDpr = isPhone ? 1.0 : Math.min(window.devicePixelRatio || 1, 1.5);

    let rafId = 0;
    let simTime = 0;
    let lastNow = performance.now();
    let disposed = false;
    let isCanvasVisible = true;

    let intersectionObserver: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      intersectionObserver = new IntersectionObserver(
        (entries) => {
          isCanvasVisible = entries.some((entry) => entry.isIntersecting);
          if (isCanvasVisible && !document.hidden) {
            lastNow = performance.now();
          }
        },
        { threshold: 0.01 }
      );
      intersectionObserver.observe(canvas);
    }

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(160, Math.floor(rect.width * maxDpr));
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

      // Pause rendering cleanly when tab is backgrounded or modal canvas is hidden
      if (document.hidden || !isCanvasVisible) {
        lastNow = now;
        return;
      }

      const dt = Math.min(0.1, Math.max(0, (now - lastNow) / 1000));
      lastNow = now;

      if (!pausedRef.current) {
        simTime += dt;
        if (!dragRef.current.active) {
          yawRef.current += dt * 0.06;
        }
      }

      resize();
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, simTime);
      gl.uniform1f(uInclination, inclinationRadRef.current);
      gl.uniform1f(uYaw, yawRef.current);
      gl.uniform1f(uHalfSpanRs, halfSpanRsRef.current);
      gl.uniform1f(uShowBackgroundStars, hasEhtComparison ? 0.0 : 1.0);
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
      intersectionObserver?.disconnect();
      gl.deleteBuffer(buf);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      // Explicitly release WebGL context when modal closes to avoid leaking GPU contexts
      const loseCtx = gl.getExtension('WEBGL_lose_context');
      loseCtx?.loseContext();
    };
  }, [blackHole.id, hasEhtComparison]);

  const handleResetViewAngle = () => {
    inclinationRadRef.current = (defaultInc.deg * Math.PI) / 180;
    yawRef.current = 0.35;
    setInclinationDeg(defaultInc.deg);
  };

  const renderSimulationCanvas = (isSquareComparison: boolean) => (
    <div
      className={`relative rounded-xl border border-slate-800 bg-black overflow-hidden ${
        isSquareComparison ? 'aspect-square w-full' : 'w-full h-64 sm:h-80'
      }`}
    >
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
            const nextRad = Math.max(
              (6 * Math.PI) / 180,
              Math.min((86 * Math.PI) / 180, inclinationRadRef.current + dy * 0.006)
            );
            inclinationRadRef.current = nextRad;
            setInclinationDeg(Math.round((nextRad * 180) / Math.PI));
          }}
          onPointerUp={() => {
            dragRef.current.active = false;
          }}
          onPointerCancel={() => {
            dragRef.current.active = false;
          }}
          style={
            ehtBlurSigmaPx > 0
              ? {
                  filter: `blur(${ehtBlurSigmaPx.toFixed(2)}px)`,
                  transform: 'scale(1.04)',
                }
              : undefined
          }
          className="w-full h-full block cursor-grab active:cursor-grabbing touch-none transition-[filter] duration-200"
        />
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-center bg-radial from-amber-500/20 via-black to-black text-center px-6">
          <div className="w-24 h-24 rounded-full bg-black ring-2 ring-amber-400/80 shadow-[0_0_45px_rgba(245,158,11,0.55)] mb-3" />
          <p className="text-xs text-slate-300">
            Interactive WebGL shader unavailable on this device; showing static relativistic diagram fallback.
          </p>
        </div>
      )}

      {/* Top viewing-angle & angular-scale badge */}
      <div className="absolute left-2.5 top-2.5 right-2.5 flex flex-wrap items-center justify-between gap-1.5 pointer-events-none">
        <span className="rounded border border-cyan-400/35 bg-black/80 px-2 py-0.5 text-[10px] font-mono-tabular text-cyan-200">
          Inclination: {inclinationDeg}°
          {inclinationDeg === defaultInc.deg ? ` · ${defaultInc.label}` : ''}
        </span>
        {isSquareComparison && fovUas > 0 && (
          <span className="rounded border border-white/15 bg-black/80 px-2 py-0.5 text-[10px] font-mono-tabular text-slate-300">
            Width ≈ {fovUas} µas{blurToEht ? ' · 20 µas EHT blur' : ''}
          </span>
        )}
      </div>

      {/* Permanent simulation honesty notice */}
      <div className="absolute left-2.5 bottom-2.5 right-2.5 flex flex-wrap items-center justify-between gap-1.5 pointer-events-none">
        <span className="rounded-md border border-amber-400/40 bg-black/85 px-2.5 py-1 text-[10px] font-medium text-amber-200 leading-snug">
          {BLACK_HOLE_SIMULATION_LABEL}
        </span>
        <span className="rounded-md border border-white/10 bg-black/75 px-2 py-0.5 text-[9.5px] text-slate-300">
          Drag to rotate
        </span>
      </div>
    </div>
  );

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
              onClick={handleResetViewAngle}
              title={`Reset viewing angle to ${defaultInc.label}`}
              className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900/90 px-2 py-1.5 text-xs text-slate-200 hover:border-cyan-400/50 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden md:inline">{defaultInc.deg}°</span>
            </button>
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
          {/* Predicted Shadow vs EHT Measured Ring banner */}
          <div className="rounded-xl border border-slate-800 bg-[#0b1222] px-3 py-2.5 space-y-1.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
              <div className="flex items-baseline gap-2">
                <span className="text-slate-400">Predicted shadow from mass and distance:</span>
                <span className="font-mono-tabular font-semibold text-orange-200">
                  {formatBhAngularMicroarcsec(physics.shadowAngularMicroarcsec)}
                </span>
              </div>
              {blackHole.ehtImage && (
                <div className="flex items-baseline gap-2">
                  <span className="text-slate-400">EHT measured ring:</span>
                  <span className="font-mono-tabular font-semibold text-amber-200">
                    {blackHole.ehtImage.measuredRingShort}
                  </span>
                </div>
              )}
            </div>
            {blackHole.newsLine && (
              <p className="text-[11px] text-cyan-200/90 leading-snug border-t border-slate-800/90 pt-1.5">
                {blackHole.newsLine}
              </p>
            )}
          </div>

          {/* Side-by-Side EHT Photo vs Matched-Scale GR Simulation (M87*, Sgr A*) OR Standalone Simulation */}
          {blackHole.ehtImage && ehtUrls ? (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-slate-200">
                  Real EHT Observation vs. Matched-Scale General Relativity Simulation (~{fovUas} µas frame)
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={blurToEht}
                  onClick={() => setBlurToEht((b) => !b)}
                  className={`inline-flex items-center gap-2 rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                    blurToEht
                      ? 'border-amber-400/65 bg-amber-500/20 text-amber-100'
                      : 'border-slate-700 bg-slate-900/90 text-slate-300 hover:border-amber-400/45 hover:text-white'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      blurToEht ? 'bg-amber-300' : 'bg-slate-500'
                    }`}
                    aria-hidden="true"
                  />
                  <span>Blur to EHT sharpness (~{EHT_BEAM_FWHM_UAS} µas)</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-start">
                {/* Left: Real EHT Radio Image */}
                <div className="rounded-xl border border-amber-400/35 bg-[#0b1120] overflow-hidden flex flex-col">
                  <div className="relative aspect-square w-full bg-black overflow-hidden">
                    <img
                      src={ehtUrls.primaryUrl}
                      onError={(e) => {
                        const img = e.currentTarget;
                        if (img.dataset.fallbackApplied === '1') return;
                        img.dataset.fallbackApplied = '1';
                        img.src = ehtUrls.fallbackUrl;
                      }}
                      alt={`${blackHole.name} real Event Horizon Telescope radio image`}
                      className="w-full h-full object-cover object-center"
                    />
                    <span className="absolute top-2.5 left-2.5 rounded border border-emerald-400/45 bg-black/85 px-2 py-0.5 text-[10px] font-medium text-emerald-200">
                      Real EHT radio image
                    </span>
                    <span className="absolute top-2.5 right-2.5 rounded border border-white/15 bg-black/80 px-2 py-0.5 text-[10px] font-mono-tabular text-slate-200">
                      Width ≈ {fovUas} µas
                    </span>
                    <div className="absolute left-2.5 right-2.5 bottom-2.5 flex items-center justify-between gap-2 rounded-md border border-white/10 bg-black/80 px-2.5 py-1 text-[10px] text-slate-200">
                      <span className="truncate">
                        {blackHole.ehtImage.credit} ({blackHole.ehtImage.license})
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

                {/* Right: Matched-Scale General Relativity Simulation */}
                <div className="flex flex-col">{renderSimulationCanvas(true)}</div>
              </div>
              <p className="text-[10.5px] text-slate-400 leading-snug">
                {blackHole.ehtImage.caption} Disk inner edge sits at the non-spinning ISCO (3 Rₛ)
                with a Novikov–Thorne temperature profile (peaking at ≈4.08 Rₛ) and exact
                Schwarzschild Doppler + gravitational shift (brightness ∝ g⁴).
              </p>
            </div>
          ) : (
            renderSimulationCanvas(false)
          )}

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
                  Predicted: {formatBhAngularMicroarcsec(physics.shadowAngularMicroarcsec)}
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

          {/* NASA SVS 13326 "How this image is made" guide card */}
          <div className="rounded-xl border border-slate-800 bg-[#0b1120] overflow-hidden flex flex-col">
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
                src={svsUrls.primaryUrl}
                onError={(e) => {
                  const img = e.currentTarget;
                  if (img.dataset.fallbackApplied === '1') return;
                  img.dataset.fallbackApplied = '1';
                  img.src = svsUrls.fallbackUrl;
                }}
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
  );

  if (typeof document === 'undefined') return null;
  return createPortal(modalContent, document.body);
};
