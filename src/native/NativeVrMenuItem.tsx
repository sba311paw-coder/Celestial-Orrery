import { Glasses } from 'lucide-react';
import { isAppPhone } from './appPhone';
import { isNativeApp } from './viewEvent';

/** Tools menu entry that opens the live site for VR. Renders nothing on the website or on iPhone (no WebXR there). */
export function NativeVrMenuItem({ onSelect }: { onSelect: () => void }) {
  if (!isNativeApp() || isAppPhone()) return null;
  return (
    <button
      type="button"
      role="menuitem"
      onClick={() => {
        window.__orreryOpenVr?.();
        onSelect();
      }}
      className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs text-slate-200 hover:bg-slate-800/80 hover:text-white transition-colors cursor-pointer"
    >
      <span className="flex items-center gap-2">
        <Glasses className="w-3.5 h-3.5 text-violet-400" />
        <span>VR Mode</span>
      </span>
      <span className="font-mono-tabular text-caption-2 text-slate-400">Safari</span>
    </button>
  );
}
