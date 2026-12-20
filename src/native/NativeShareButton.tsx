import { Share } from 'lucide-react';
import { isNativeApp } from './viewEvent';

/** Top bar Share button for the iOS app. Renders nothing on the website. */
export function NativeShareButton({ showLabel }: { showLabel: boolean }) {
  if (!isNativeApp()) return null;
  return (
    <button
      type="button"
      onClick={() => window.__orreryShare?.()}
      title="Share this view"
      aria-label="Share this view"
      className="hud-touch-target flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 border-slate-800/90 bg-[#0a0f1c]/95 text-cyan-300 hover:text-cyan-200 hover:border-cyan-500/45"
    >
      <Share className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
      {showLabel && (
        <span className="hidden @[760px]:inline min-[1420px]:hidden 2xl:inline">Share</span>
      )}
    </button>
  );
}
