/**
 * Breadcrumbs for 3D models and a 5 second heartbeat, for the iOS app. A WebContent crash leaves no
 * JavaScript error, so every model load and dispose writes one line (name, URL, bytes, triangles,
 * texture sizes) and the heartbeat records the GPU resource counts, so counts that only grow show up
 * in the lines printed after a crash. Nothing is written on the website: crumb() is a no-op there.
 */
import type * as THREE from 'three';
import { crumb, type CrumbValue } from './crashBreadcrumbs';

export const HEARTBEAT_INTERVAL_MS = 5000;

/** Last path segment without extension, lower case: ".../Kepler/Kepler.glb?x" -> "kepler". */
export function modelNameFromUrl(url: string): string {
  const clean = url.split(/[?#]/)[0];
  const last = clean.split('/').filter(Boolean).pop() ?? clean;
  let decoded = last;
  try {
    decoded = decodeURIComponent(last);
  } catch {
    // keep the raw segment
  }
  return decoded.replace(/\.(glb|gltf|stl)$/i, '').toLowerCase();
}

/** Triangles of every mesh under root (indexed or not). */
export function countTriangles(root: THREE.Object3D): number {
  let tris = 0;
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const index = mesh.geometry.getIndex();
    const position = mesh.geometry.getAttribute('position');
    tris += Math.floor((index ? index.count : (position?.count ?? 0)) / 3);
  });
  return tris;
}

function imageSize(image: unknown): [number, number] | null {
  const img = image as { width?: number; height?: number; videoWidth?: number } | null | undefined;
  if (!img) return null;
  const w = img.width ?? img.videoWidth ?? 0;
  const h = img.height ?? 0;
  return w > 0 && h > 0 ? [w, h] : null;
}

/** All distinct texture maps used by the materials under root. */
export function collectTextures(root: THREE.Object3D): THREE.Texture[] {
  const found = new Set<THREE.Texture>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      for (const value of Object.values(mat as unknown as Record<string, unknown>)) {
        if (value && (value as THREE.Texture).isTexture) found.add(value as THREE.Texture);
      }
    }
  });
  return [...found];
}

/** ["2048x2048", "512x512"], largest first. */
export function describeTextures(root: THREE.Object3D): string[] {
  const sizes = new Map<string, number>();
  for (const tex of collectTextures(root)) {
    const size = imageSize(tex.image);
    if (size) sizes.set(`${size[0]}x${size[1]}`, size[0] * size[1]);
  }
  return [...sizes.entries()].sort((a, b) => b[1] - a[1]).map(([label]) => label);
}

export interface ModelLoadInfo {
  name: string;
  url: string;
  bytes: number;
  tris: number;
  tex: string[];
}

export function crumbModelLoad(info: ModelLoadInfo): void {
  crumb('model-load', {
    name: info.name,
    url: info.url,
    bytes: info.bytes,
    tris: info.tris,
    tex: info.tex.join(','),
  });
}

export function crumbModelDispose(info: { name: string; url: string; glbs: number }): void {
  crumb('model-dispose', { name: info.name, url: info.url, glbs: info.glbs });
}

export function crumbModelFailed(url: string, reason: string): void {
  crumb('model-load-failed', { name: modelNameFromUrl(url), url, reason: reason.slice(0, 120) });
}

export interface RendererInfoLike {
  info: {
    memory: { geometries: number; textures: number };
    render: { calls: number; triangles: number };
  };
}

export function heartbeatFields(
  renderer: RendererInfoLike,
  liveGlbs: number
): Record<string, CrumbValue> {
  return {
    geometries: renderer.info.memory.geometries,
    textures: renderer.info.memory.textures,
    calls: renderer.info.render.calls,
    tris: renderer.info.render.triangles,
    glbs: liveGlbs,
  };
}

/** Writes one heartbeat crumb every 5 s. Returns the stop function. */
export function startHeartbeat(
  renderer: RendererInfoLike,
  getLiveGlbs: () => number,
  intervalMs = HEARTBEAT_INTERVAL_MS
): () => void {
  const id = setInterval(() => {
    crumb('heartbeat', heartbeatFields(renderer, getLiveGlbs()));
  }, intervalMs);
  return () => clearInterval(id);
}
