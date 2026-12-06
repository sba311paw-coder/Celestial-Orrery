import * as THREE from 'three';

const _projScratch = new THREE.Vector3();

/**
 * Projects a 3D world coordinate to screen-space pixels and updates a DOM label's
 * GPU-composited transform with zero React re-renders and zero heap allocations.
 */
export function updateProjectedBodyLabel(params: {
  el: HTMLElement | null | undefined;
  camera: THREE.Camera;
  worldX: number;
  worldY: number;
  worldZ: number;
  yOffset: number;
  visible: boolean;
  width: number;
  height: number;
  opacity?: number;
  interactive?: boolean;
  marginX?: number;
  marginY?: number;
  translateAnchor?: string;
}): void {
  const {
    el,
    camera,
    worldX,
    worldY,
    worldZ,
    yOffset,
    visible,
    width,
    height,
    opacity = 1,
    interactive = true,
    marginX = 60,
    marginY = 40,
    translateAnchor = 'translate(-50%, -100%)',
  } = params;

  if (!el) return;
  if (!visible) {
    el.style.opacity = '0';
    if (interactive) el.style.pointerEvents = 'none';
    return;
  }

  _projScratch.set(worldX, worldY + yOffset, worldZ).project(camera);
  if (_projScratch.z > 1 || _projScratch.z < -1) {
    el.style.opacity = '0';
    if (interactive) el.style.pointerEvents = 'none';
    return;
  }

  const sx = ((_projScratch.x + 1) / 2) * width;
  const sy = ((-_projScratch.y + 1) / 2) * height;
  if (sx < -marginX || sx > width + marginX || sy < marginY || sy > height - marginY) {
    el.style.opacity = '0';
    if (interactive) el.style.pointerEvents = 'none';
    return;
  }

  el.style.opacity = String(opacity);
  if (interactive) el.style.pointerEvents = 'auto';
  el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) ${translateAnchor}`;
}
