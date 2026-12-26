/**
 * One style for the names floating in the 3D scene. On phones probe and spacecraft
 * names use the planet label style; desktop keeps its own probe styles.
 */
export type SceneLabelKind = 'planet' | 'voyager' | 'nasa';

export interface SceneLabelStyle {
  className: string;
  dotClassName: string;
  nameClassName: string;
}

const PLANET_BASE =
  'absolute orrery-label-fade flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-medium tracking-wide whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400';
const PLANET_IDLE =
  'bg-[#070b14]/90 text-slate-200 border border-slate-700/70 hover:border-cyan-400/50 hover:text-white';
const PLANET_SELECTED = 'bg-[#0b1220]/95 text-cyan-300 border border-cyan-400/60';

export function getSceneLabelStyle(
  kind: SceneLabelKind,
  { selected, isPhone, theme }: { selected: boolean; isPhone: boolean; theme?: string }
): SceneLabelStyle {
  if (kind === 'planet' || isPhone) {
    return {
      className: `${PLANET_BASE} ${theme ?? (selected ? PLANET_SELECTED : PLANET_IDLE)}`,
      dotClassName: 'w-2 h-2 rounded-full shrink-0',
      nameClassName: '',
    };
  }
  const desktop =
    kind === 'voyager'
      ? `absolute orrery-label-fade flex items-center gap-1.5 px-2 py-0.5 rounded text-caption-2 font-mono-tabular whitespace-nowrap cursor-pointer ${
          selected
            ? 'bg-[#1a1307]/95 border border-amber-300 text-amber-100'
            : 'bg-[#070b14]/90 border border-amber-400/55 text-slate-100 hover:border-amber-300'
        }`
      : `absolute orrery-label-fade flex items-center gap-1.5 min-h-[32px] min-w-[32px] px-2.5 py-1 rounded-md text-[11px] font-mono-tabular whitespace-nowrap cursor-pointer touch-manipulation ${
          selected
            ? 'bg-[#0b1930]/96 border border-sky-300 text-sky-100'
            : 'bg-[#070b14]/92 border border-sky-400/50 text-slate-100 hover:border-sky-300'
        }`;
  return {
    className: desktop,
    dotClassName: 'w-1.5 h-1.5 rounded-full shrink-0',
    nameClassName: 'font-semibold',
  };
}
