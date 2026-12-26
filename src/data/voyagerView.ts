/**
 * Phone framing for the Voyager 1 & 2 view, and the layers it borrows while open.
 */
import type { OrreryDisplaySettings } from '../types/displaySettings';

/** Upright: top bar and, below, the bottom bar plus the folded Voyager sheet. */
const PHONE_UPRIGHT_INSET_PX = 150;
const PHONE_SIDEWAYS_INSET_PX = 70;
/** Room past the outermost probe for its name. */
const PROBE_LABEL_ROOM_SCENE = 6;

/** Looks square onto the plane holding the Sun and both probes, so neither hides in front of the bubble. */
function probeProfileDirection([a, b]: ReadonlyArray<{ x: number; y: number; z: number }>): number[] {
  if (!a || !b) return [-48, 82, 178];
  const n = [a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x];
  return n[1] < 0 ? n.map((v) => -v) : n;
}

/** Camera position (looking at the Sun) that fits a sphere of `boundingRadius` in the free screen area. */
export function computeVoyagerOverviewFraming({
  width,
  height,
  sidePanelWidthPx,
  fovDeg,
  boundingRadius,
  probes,
}: {
  width: number;
  height: number;
  sidePanelWidthPx: number;
  fovDeg: number;
  boundingRadius: number;
  probes: ReadonlyArray<{ x: number; y: number; z: number }>;
}): { pos: [number, number, number]; maxDistance: number } {
  const inset = height > width ? PHONE_UPRIGHT_INSET_PX : PHONE_SIDEWAYS_INSET_PX;
  const fitPx = Math.max(40, Math.min(((width - sidePanelWidthPx) / 2) * 0.87, height / 2 - inset));
  const focalPx = height / 2 / Math.tan((fovDeg * Math.PI) / 360);
  const distance = (boundingRadius + PROBE_LABEL_ROOM_SCENE) / Math.sin(Math.atan(fitPx / focalPx));
  const dir = probeProfileDirection(probes);
  const k = distance / Math.hypot(dir[0], dir[1], dir[2]);
  return { pos: [dir[0] * k, dir[1] * k, dir[2] * k], maxDistance: distance * 1.25 };
}

/**
 * The "Sol System" chip on the phone Voyager card means "choose Sol System", not just "show its card".
 * With a body selected the telemetry chip is that body's card, so it only switches cards.
 */
export function isSolChipLeavingVoyager(state: {
  panelId: string;
  phoneSheet: boolean;
  voyagerShown: boolean;
  hasBodySelection: boolean;
}): boolean {
  return state.panelId === 'telemetry' && state.phoneSheet && state.voyagerShown && !state.hasBodySelection;
}

type VoyagerViewLayers = Pick<
  OrreryDisplaySettings,
  'showHeliopause' | 'showSunEarthLagrange' | 'showLagrangePoints'
>;

export interface VoyagerLayerMemory {
  inView: boolean;
  /** The layers as they were the last time the Voyager view was closed. */
  layers: VoyagerViewLayers;
}

export const VOYAGER_LAYER_MEMORY_START: VoyagerLayerMemory = {
  inView: false,
  layers: { showHeliopause: false, showSunEarthLagrange: false, showLagrangePoints: false },
};

/** Call on every settings change; `restore` is the patch to apply right after the Voyager view closes. */
export function stepVoyagerViewLayers(
  memory: VoyagerLayerMemory,
  settings: OrreryDisplaySettings
): { memory: VoyagerLayerMemory; restore: VoyagerViewLayers | null } {
  if (settings.showVoyagerTrajectories) {
    return { memory: { inView: true, layers: memory.layers }, restore: null };
  }
  if (memory.inView) {
    return { memory: { inView: false, layers: memory.layers }, restore: memory.layers };
  }
  const { showHeliopause, showSunEarthLagrange, showLagrangePoints } = settings;
  return {
    memory: { inView: false, layers: { showHeliopause, showSunEarthLagrange, showLagrangePoints } },
    restore: null,
  };
}
