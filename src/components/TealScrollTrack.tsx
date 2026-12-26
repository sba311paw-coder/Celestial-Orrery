import React, { useEffect, useState } from 'react';
import {
  computeScrollThumbMetrics,
  SCROLL_THUMB_COLOR,
  SCROLL_TRACK_COLOR,
  SCROLL_TRACK_RIGHT_OFFSET_PX,
  SCROLL_TRACK_WIDTH_PX,
} from '../data/hudLayout';

interface TrackState {
  top: number;
  height: number;
  metrics: { scrollTop: number; clientHeight: number; scrollHeight: number };
}

/** The 26f19 teal scrollbar, drawn by us because iOS hides its own until you scroll. */
export const TealScrollTrackView: React.FC<TrackState> = ({ top, height, metrics }) => {
  const thumb = computeScrollThumbMetrics(metrics);
  if (!thumb.visible) return null;
  return (
    <div
      data-testid="sheet-scroll-track"
      aria-hidden="true"
      className="pointer-events-none absolute z-10 rounded-full overflow-hidden"
      style={{
        top: top + 4,
        height: Math.max(0, height - 8),
        right: SCROLL_TRACK_RIGHT_OFFSET_PX,
        width: SCROLL_TRACK_WIDTH_PX,
        backgroundColor: SCROLL_TRACK_COLOR,
      }}
    >
      <div
        className="absolute left-0 right-0 rounded-full"
        style={{ top: `${thumb.thumbTopPct}%`, height: `${thumb.thumbHeightPct}%`, backgroundColor: SCROLL_THUMB_COLOR }}
      />
    </div>
  );
};

/** Tracks the panel's own scrolling child (`.overflow-y-auto`) inside a positioned panel. */
export const TealScrollTrack: React.FC<{ rootRef: React.RefObject<HTMLElement | null> }> = ({ rootRef }) => {
  const [state, setState] = useState<TrackState | null>(null);
  useEffect(() => {
    const el = rootRef.current?.querySelector<HTMLElement>(':scope > .overflow-y-auto');
    if (!el) return;
    const sync = () =>
      setState({
        top: el.offsetTop,
        height: el.clientHeight,
        metrics: { scrollTop: el.scrollTop, clientHeight: el.clientHeight, scrollHeight: el.scrollHeight },
      });
    sync();
    el.addEventListener('scroll', sync, { passive: true });
    // Size changes of the panel, and sections opening or closing inside it.
    const resize = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(sync) : null;
    resize?.observe(el);
    const mutation = typeof MutationObserver !== 'undefined' ? new MutationObserver(sync) : null;
    mutation?.observe(el, { childList: true, subtree: true, attributes: true });
    return () => {
      el.removeEventListener('scroll', sync);
      resize?.disconnect();
      mutation?.disconnect();
    };
  }, [rootRef]);
  return state ? <TealScrollTrackView {...state} /> : null;
};
