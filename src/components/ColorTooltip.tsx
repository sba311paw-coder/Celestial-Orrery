import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ColorTooltipSpec, formatRgbString } from '../data/colorTooltips';

export interface ColorTooltipProps {
  spec: ColorTooltipSpec;
  children: React.ReactElement;
  /** Preferred side relative to trigger (defaults to 'top') */
  placement?: 'top' | 'bottom';
  /** Delay before showing on mouse hover in ms (default 110ms) */
  delayMs?: number;
  disabled?: boolean;
}

const TOOLTIP_WIDTH_PX = 256;
const VIEWPORT_MARGIN_PX = 10;

/**
 * Portal-mounted rich Color Tooltip for orbital swatches, planet/star indicators,
 * lighting presets, and color-encoded overlays. Never clipped by overflow-hidden
 * docks or scrollable popovers; responds to both pointer hover and keyboard focus.
 */
export const ColorTooltip: React.FC<ColorTooltipProps> = ({
  spec,
  children,
  placement = 'top',
  delayMs = 110,
  disabled = false,
}) => {
  const tooltipId = useId();
  const triggerRef = useRef<HTMLSpanElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{
    left: number;
    top: number;
    resolvedPlacement: 'top' | 'bottom';
  } | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el || typeof window === 'undefined') return;
    const rect = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let resolvedPlacement: 'top' | 'bottom' = placement;
    if (placement === 'top' && rect.top < 170 && vh - rect.bottom > 170) {
      resolvedPlacement = 'bottom';
    } else if (placement === 'bottom' && vh - rect.bottom < 170 && rect.top > 170) {
      resolvedPlacement = 'top';
    }

    const centerX = rect.left + rect.width / 2;
    const clampedLeft = Math.max(
      VIEWPORT_MARGIN_PX + TOOLTIP_WIDTH_PX / 2,
      Math.min(vw - VIEWPORT_MARGIN_PX - TOOLTIP_WIDTH_PX / 2, centerX)
    );
    const top = resolvedPlacement === 'top' ? rect.top - 8 : rect.bottom + 8;

    setCoords({ left: clampedLeft, top, resolvedPlacement });
  }, [placement]);

  const handleOpen = useCallback(
    (immediate = false) => {
      if (disabled) return;
      clearTimer();
      updatePosition();
      if (immediate || delayMs <= 0) {
        setOpen(true);
      } else {
        timerRef.current = window.setTimeout(() => {
          updatePosition();
          setOpen(true);
        }, delayMs);
      }
    },
    [clearTimer, delayMs, disabled, updatePosition]
  );

  const handleClose = useCallback(() => {
    clearTimer();
    setOpen(false);
  }, [clearTimer]);

  useEffect(() => {
    return () => clearTimer();
  }, [clearTimer]);

  useEffect(() => {
    if (!open) return;
    const onScrollOrResize = () => updatePosition();
    window.addEventListener('resize', onScrollOrResize);
    window.addEventListener('scroll', onScrollOrResize, true);
    return () => {
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('scroll', onScrollOrResize, true);
    };
  }, [open, updatePosition]);

  const rgbText = spec.hex ? formatRgbString(spec.hex) : null;

  return (
    <>
      <span
        ref={triggerRef}
        className="inline-flex items-center shrink-0"
        onMouseEnter={() => handleOpen(false)}
        onMouseLeave={handleClose}
        onFocus={() => handleOpen(true)}
        onBlur={handleClose}
        aria-describedby={open ? tooltipId : undefined}
      >
        {children}
      </span>

      {open &&
        coords &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            id={tooltipId}
            role="tooltip"
            style={{
              left: `${coords.left}px`,
              top: `${coords.top}px`,
              width: `${TOOLTIP_WIDTH_PX}px`,
              transform:
                coords.resolvedPlacement === 'top'
                  ? 'translate(-50%, -100%)'
                  : 'translate(-50%, 0)',
            }}
            className="pointer-events-none fixed z-[80] rounded-xl border border-slate-700/90 bg-[#080d18]/98 px-3 py-2.5 text-slate-100 shadow-2xl"
          >
            {/* Header Row with Primary Swatch */}
            <div className="flex items-start gap-2.5">
              {spec.hex && !spec.gradientCss && (
                <span
                  aria-hidden="true"
                  className="w-7 h-7 rounded-md border border-white/25 shrink-0 mt-0.5 shadow-inner"
                  style={{ backgroundColor: spec.hex }}
                />
              )}
              <div className="min-w-0 flex-1">
                <div className="font-display text-xs font-semibold text-white leading-tight truncate">
                  {spec.title}
                </div>
                {spec.subtitle && (
                  <div className="text-caption-2 text-slate-400 leading-snug mt-0.5 truncate">
                    {spec.subtitle}
                  </div>
                )}
              </div>
            </div>

            {/* Gradient Bar (for spectral / Doppler / Albedo scales) */}
            {spec.gradientCss && (
              <div
                aria-hidden="true"
                className="mt-2 h-2.5 w-full rounded border border-white/15"
                style={{ background: spec.gradientCss }}
              />
            )}

            {/* Solid HEX + RGB Readout */}
            {spec.hex && (
              <div className="mt-2 flex items-center justify-between gap-2 text-caption-2 font-mono-tabular text-slate-200 border-t border-slate-800/90 pt-1.5">
                <span className="font-semibold text-cyan-200">{spec.hex}</span>
                {rgbText && <span className="text-slate-400">{rgbText}</span>}
              </div>
            )}

            {/* Optional Secondary Swatch (e.g., Orbit Path or Ambient Fill) */}
            {spec.secondaryHex && (
              <div className="mt-1.5 flex items-center justify-between gap-2 text-caption-2">
                <span className="flex items-center gap-1.5 text-slate-300 min-w-0">
                  <span
                    aria-hidden="true"
                    className="w-3 h-3 rounded-sm border border-white/25 shrink-0"
                    style={{ backgroundColor: spec.secondaryHex }}
                  />
                  <span className="truncate">{spec.secondaryLabel ?? 'Secondary'}</span>
                </span>
                <span className="font-mono-tabular text-slate-400 shrink-0">
                  {spec.secondaryHex}
                </span>
              </div>
            )}

            {/* Optional Discrete Multi-Color Legend Stops */}
            {spec.legendStops && spec.legendStops.length > 0 && (
              <div className="mt-2 space-y-1 border-t border-slate-800/90 pt-1.5">
                {spec.legendStops.map((stop) => (
                  <div
                    key={`${stop.hex}-${stop.label}`}
                    className="flex items-center justify-between gap-2 text-caption-2"
                  >
                    <span className="flex items-center gap-1.5 text-slate-200 min-w-0">
                      <span
                        aria-hidden="true"
                        className="w-2.5 h-2.5 rounded-sm border border-white/20 shrink-0"
                        style={{ backgroundColor: stop.hex }}
                      />
                      <span className="truncate">{stop.label}</span>
                    </span>
                    {stop.detail && (
                      <span className="font-mono-tabular text-caption-2 text-slate-400 whitespace-nowrap shrink-0">
                        {stop.detail}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Concise Astrophysical / Visual Description */}
            <p className="mt-2 text-caption-2 leading-snug text-slate-400 border-t border-slate-800/80 pt-1.5">
              {spec.description}
            </p>

            {spec.contrastLabel && (
              <div className="mt-1 text-caption-2 font-mono-tabular text-emerald-300/90">
                {spec.contrastLabel}
              </div>
            )}
          </div>,
          document.body
        )}
    </>
  );
};
