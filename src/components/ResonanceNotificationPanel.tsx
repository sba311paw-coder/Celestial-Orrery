import React, { useEffect, useState } from 'react';
import { BellRing, Crosshair, LineChart, Orbit, X } from 'lucide-react';
import { ActiveResonanceNotification } from '../data/resonanceNotifications';
import {
  ActiveLagrangeNotification,
  clampLagrangeGlowIntensity,
  DEFAULT_LAGRANGE_GLOW_INTENSITY,
} from '../data/lagrangeNotifications';
import {
  ActiveTransitOrbitAlert,
  formatTransitAlertTiming,
} from '../data/transitOrbitAlerts';
import { formatLagrangeDistanceKm } from '../data/lagrangePath';
import {
  ALERT_POPUP_AUTO_CLOSE_MS,
  dedupeAlertsByKeyAndSignature,
} from '../data/alertPopupVisibility';

interface ResonanceNotificationPanelProps {
  notifications: ActiveResonanceNotification[];
  lagrangeNotifications?: ActiveLagrangeNotification[];
  lagrangeCrossingGlowIntensity?: number;
  transitAlerts?: ActiveTransitOrbitAlert[];
  dockCollapsed: boolean;
  zenMode: boolean;
  blockedByPhoneSheet?: boolean;
  blockedByMenu?: boolean;
  collapsedSheetOffsetPx?: number;
  onDismiss: (toastId: string) => void;
  onFocusBody: (bodyId: string) => void;
  onDismissLagrange?: (toastId: string) => void;
  onFocusLagrangeNotification?: (item: ActiveLagrangeNotification) => void;
  onDismissTransitAlert?: (toastId: string) => void;
  onFocusTransitAlert?: (item: ActiveTransitOrbitAlert) => void;
  onOpenTransitLightCurve?: (item: ActiveTransitOrbitAlert) => void;
}

interface NotificationToastItemProps {
  item: ActiveResonanceNotification;
  onDismiss: (toastId: string) => void;
  onFocusBody: (bodyId: string) => void;
}

const NotificationToastItem: React.FC<NotificationToastItemProps> = ({
  item,
  onDismiss,
  onFocusBody,
}) => {
  const [hovered, setHovered] = useState(false);
  const [closing, setClosing] = useState(false);

  const effectiveDurationMs = Math.min(item.durationMs, ALERT_POPUP_AUTO_CLOSE_MS);

  useEffect(() => {
    if (hovered || closing) return;
    const timer = window.setTimeout(() => {
      setClosing(true);
    }, effectiveDurationMs);
    return () => window.clearTimeout(timer);
  }, [hovered, closing, effectiveDurationMs]);

  useEffect(() => {
    if (!closing) return;
    const removeTimer = window.setTimeout(() => {
      onDismiss(item.toastId);
    }, 210);
    return () => window.clearTimeout(removeTimer);
  }, [closing, item.toastId, onDismiss]);

  const handleDismissClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    setClosing(true);
  };

  const titleLabel = item.isMultiBodyChain
    ? `${item.bodies.length}-Body Resonance`
    : 'Orbital Resonance';
  const statusLabel = item.phase === 'exact' ? 'Exact Lock' : 'Approaching';
  const bodySummary = item.bodies.map((b) => b.shortName).join(' · ');

  return (
    <div
      role="status"
      aria-live="polite"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className={`pointer-events-auto relative overflow-hidden rounded-lg border border-slate-800/95 bg-[#0a0f1c]/97 shadow-xl transition-all duration-200 ${
        closing
          ? 'opacity-0 translate-y-1.5 pointer-events-none'
          : 'resonance-toast-enter opacity-100 translate-y-0'
      }`}
    >
      <div className="flex items-start justify-between gap-2 px-3 py-2">
        <button
          type="button"
          onClick={() => onFocusBody(item.focusBodyId)}
          title={`Focus ${item.bodies[0]?.name ?? 'planet'} to inspect ${item.ratioLabel} orbital resonance`}
          className="flex-1 min-w-0 text-left group cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400/60 rounded"
        >
          {/* Top Row: Ratio + Event Title + Angular Separation */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Orbit
                className="w-3.5 h-3.5 shrink-0"
                style={{ color: item.accentHex }}
                aria-hidden="true"
              />
              <span
                className="font-mono-tabular text-xs font-semibold tracking-tight shrink-0"
                style={{ color: item.accentHex }}
              >
                {item.ratioLabel}
              </span>
              <span className="text-[11px] font-medium text-slate-200 group-hover:text-white truncate transition-colors">
                {titleLabel}
              </span>
            </div>
            <span className="font-mono-tabular text-caption-2 text-slate-400 shrink-0">
              Δ{item.separationDeg.toFixed(1)}°
            </span>
          </div>

          {/* Bottom Row: Participating Planets + Phase */}
          <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-300 min-w-0">
            <span className="flex items-center gap-1 shrink-0" aria-hidden="true">
              {item.bodies.slice(0, 4).map((b) => (
                <span
                  key={b.id}
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{ backgroundColor: b.color }}
                />
              ))}
            </span>
            <span className="truncate text-slate-200">{bodySummary}</span>
            <span className="text-slate-400 shrink-0" aria-hidden="true">
              ·
            </span>
            <span
              className={`font-mono-tabular text-caption-2 shrink-0 ${
                item.phase === 'exact' ? 'text-amber-300' : 'text-slate-400'
              }`}
            >
              {statusLabel}
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={handleDismissClick}
          aria-label={`Dismiss ${item.ratioLabel} resonance notification`}
          className="p-0.5 rounded text-slate-400 hover:text-slate-200 hover:bg-slate-800/70 transition-colors cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Subtle hairline auto-dismiss rail */}
      <div className="h-[2px] w-full bg-slate-800/80 overflow-hidden" aria-hidden="true">
        <div
          className={`h-full w-full origin-left resonance-toast-progress ${
            hovered ? 'resonance-toast-progress-paused' : ''
          }`}
          style={{
            backgroundColor: item.accentHex,
            animationDuration: `${effectiveDurationMs}ms`,
          }}
        />
      </div>
    </div>
  );
};

interface LagrangeToastItemProps {
  item: ActiveLagrangeNotification;
  glowIntensity: number;
  onDismiss?: (toastId: string) => void;
  onFocus: (item: ActiveLagrangeNotification) => void;
}

const LagrangeNotificationToastItem: React.FC<LagrangeToastItemProps> = ({
  item,
  glowIntensity,
  onDismiss,
  onFocus,
}) => {
  const [hovered, setHovered] = useState(false);
  const [closing, setClosing] = useState(false);

  const effectiveDurationMs = Math.min(item.durationMs, ALERT_POPUP_AUTO_CLOSE_MS);

  useEffect(() => {
    if (hovered || closing) return;
    const timer = window.setTimeout(() => {
      setClosing(true);
    }, effectiveDurationMs);
    return () => window.clearTimeout(timer);
  }, [hovered, closing, effectiveDurationMs]);

  useEffect(() => {
    if (!closing) return;
    const removeTimer = window.setTimeout(() => {
      onDismiss?.(item.toastId);
    }, 210);
    return () => window.clearTimeout(removeTimer);
  }, [closing, item.toastId, onDismiss]);

  const handleDismissClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    setClosing(true);
  };

  const stabilityGlyph = item.stabilityClass === 'Stable' ? '●' : '◆';
  const stabilityColorClass =
    item.stabilityClass === 'Stable'
      ? 'text-emerald-300'
      : item.pointId === 'L3'
        ? 'text-rose-300'
        : 'text-amber-300';
  const phaseLabel = item.phase === 'captured' ? 'Captured' : 'Crossing';
  const distLabel = formatLagrangeDistanceKm(item.distanceKm);
  const crossingPct =
    typeof item.potentialCrossingPct === 'number'
      ? item.potentialCrossingPct
      : Math.round(item.penetration01 * 100);
  const kindLabel =
    item.entityKind === 'spacecraft'
      ? 'Spacecraft'
      : item.entityKind === 'comet'
        ? 'Comet'
        : item.entityKind === 'asteroid'
          ? 'Asteroid'
          : item.entityKind === 'moon'
            ? 'Moon'
            : 'Planet';

  const clampedGlow = clampLagrangeGlowIntensity(glowIntensity);
  const glowOpacity = Math.min(1.25, Math.pow(clampedGlow, 0.72));
  const ringGlowBlurPx = Math.round(4 + clampedGlow * 5);
  const toastGlowStyle = {
    borderColor: `${item.accentHex}66`,
    '--lagrange-glow-intensity': String(clampedGlow),
    '--lagrange-glow-opacity': String(glowOpacity),
    '--lagrange-glow-color': item.accentHex,
  } as React.CSSProperties;

  return (
    <div
      role="status"
      aria-live="polite"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={toastGlowStyle}
      className={`pointer-events-auto relative overflow-hidden rounded-lg border bg-[#0a0f1c]/98 shadow-xl ${
        closing ? 'lagrange-threshold-toast-exit' : 'lagrange-threshold-toast-enter'
      }`}
    >
      <div className="flex items-start justify-between gap-2 px-3 py-2">
        <button
          type="button"
          onClick={() => onFocus(item)}
          title={`Inspect ${item.entityName} crossing ${item.primaryName}–${item.secondaryName} ${item.pointId} potential threshold`}
          className="flex-1 min-w-0 text-left group cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400/60 rounded"
        >
          {/* Top Row: Pulsing Concentric Indicator + L-Point + Threshold Title + Clearance */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="relative flex items-center justify-center w-4 h-4 shrink-0"
                aria-hidden="true"
              >
                <span
                  className="absolute inset-0 rounded-full border lagrange-threshold-ring-pulse"
                  style={{
                    borderColor: item.accentHex,
                    boxShadow: `0 0 ${ringGlowBlurPx}px ${item.accentHex}`,
                  }}
                />
                <span
                  className="absolute inset-0 rounded-full border lagrange-threshold-ring-pulse-delayed"
                  style={{
                    borderColor: item.accentHex,
                    boxShadow: `0 0 ${Math.max(2, Math.round(ringGlowBlurPx * 0.75))}px ${item.accentHex}`,
                  }}
                />
                <Crosshair
                  className="relative w-3.5 h-3.5 shrink-0 lagrange-core-breathe"
                  style={{
                    color: item.accentHex,
                    filter: `drop-shadow(0 0 ${Math.round(2 + clampedGlow * 3.5)}px ${item.accentHex})`,
                  }}
                />
              </span>
              <span
                className="font-mono-tabular text-xs font-semibold tracking-tight shrink-0"
                style={{ color: item.accentHex }}
              >
                {item.pointId}
              </span>
              <span className="text-[11px] font-medium text-slate-100 group-hover:text-white truncate transition-colors">
                Potential Threshold
              </span>
            </div>
            <span className="font-mono-tabular text-caption-2 text-slate-300 shrink-0">
              {distLabel}
            </span>
          </div>

          {/* Middle Row: Entity + Kind + Stability Class + Phase */}
          <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-300 min-w-0">
            <span
              className="w-1.5 h-1.5 rounded-full shrink-0"
              style={{ backgroundColor: item.entityColor }}
              aria-hidden="true"
            />
            <span className="truncate text-slate-100 font-medium">{item.entityName}</span>
            <span className="text-slate-400 text-caption-2 shrink-0">{kindLabel}</span>
            <span className="text-slate-400 shrink-0" aria-hidden="true">
              ·
            </span>
            <span className={`font-mono-tabular text-caption-2 shrink-0 ${stabilityColorClass}`}>
              {stabilityGlyph} {item.stabilityLabel}
            </span>
          </div>

          {/* Bottom Row: Potential Crossing Penetration Meter + Phase */}
          <div className="mt-1.5 flex items-center gap-2">
            <div className="flex-1 h-1 rounded-full bg-slate-800/90 overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${Math.max(8, Math.min(100, crossingPct))}%`,
                  backgroundColor: item.accentHex,
                }}
              />
            </div>
            <span className="font-mono-tabular text-caption-2 text-slate-300 shrink-0">
              {phaseLabel} · {crossingPct}%
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={handleDismissClick}
          aria-label={`Dismiss ${item.entityName} ${item.pointId} stability notification`}
          className="p-0.5 rounded text-slate-400 hover:text-slate-200 hover:bg-slate-800/70 transition-colors cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Subtle hairline auto-dismiss rail */}
      <div className="h-[2px] w-full bg-slate-800/80 overflow-hidden" aria-hidden="true">
        <div
          className={`h-full w-full origin-left resonance-toast-progress ${
            hovered ? 'resonance-toast-progress-paused' : ''
          }`}
          style={{
            backgroundColor: item.accentHex,
            animationDuration: `${effectiveDurationMs}ms`,
          }}
        />
      </div>
    </div>
  );
};

interface TransitAlertToastItemProps {
  item: ActiveTransitOrbitAlert;
  onDismiss?: (toastId: string) => void;
  onFocus: (item: ActiveTransitOrbitAlert) => void;
  onOpenLightCurve?: (item: ActiveTransitOrbitAlert) => void;
}

const TransitAlertToastItem: React.FC<TransitAlertToastItemProps> = ({
  item,
  onDismiss,
  onFocus,
  onOpenLightCurve,
}) => {
  const [hovered, setHovered] = useState(false);
  const [closing, setClosing] = useState(false);

  const effectiveDurationMs = Math.min(item.durationMs, ALERT_POPUP_AUTO_CLOSE_MS);

  useEffect(() => {
    if (hovered || closing) return;
    const timer = window.setTimeout(() => {
      setClosing(true);
    }, effectiveDurationMs);
    return () => window.clearTimeout(timer);
  }, [hovered, closing, effectiveDurationMs]);

  useEffect(() => {
    if (!closing) return;
    const removeTimer = window.setTimeout(() => {
      onDismiss?.(item.toastId);
    }, 210);
    return () => window.clearTimeout(removeTimer);
  }, [closing, item.toastId, onDismiss]);

  const handleDismissClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    setClosing(true);
  };

  const timingLabel = formatTransitAlertTiming(item);
  const isLive = item.phase === 'in-transit';

  return (
    <div
      role="status"
      aria-live="polite"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className={`pointer-events-auto relative overflow-hidden rounded-lg border bg-[#0a0f1c]/98 shadow-xl transition-all duration-200 ${
        isLive ? 'border-amber-400/55' : 'border-cyan-400/45'
      } ${
        closing
          ? 'opacity-0 translate-y-1.5 pointer-events-none'
          : 'resonance-toast-enter opacity-100 translate-y-0'
      }`}
    >
      <div className="flex items-start justify-between gap-2 px-3 py-2">
        <button
          type="button"
          onClick={() => onFocus(item)}
          title={`Focus ${item.title} to inspect ${item.badgeLabel}`}
          className="flex-1 min-w-0 text-left group cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400/60 rounded"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <BellRing
                className="w-3.5 h-3.5 shrink-0"
                style={{ color: item.accentHex }}
                aria-hidden="true"
              />
              <span
                className="text-[11px] font-semibold tracking-tight truncate"
                style={{ color: item.accentHex }}
              >
                {item.badgeLabel}
              </span>
            </div>
            <span
              className={`font-mono-tabular text-caption-2 font-medium shrink-0 ${
                isLive ? 'text-amber-300' : 'text-cyan-300'
              }`}
            >
              {timingLabel}
            </span>
          </div>

          <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-200 min-w-0">
            <span className="font-medium text-white group-hover:text-cyan-200 truncate transition-colors">
              {item.title}
            </span>
            <span className="text-slate-400 shrink-0" aria-hidden="true">
              ·
            </span>
            <span className="font-mono-tabular text-caption-2 text-slate-300 truncate">
              {item.detail}
            </span>
          </div>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          {onOpenLightCurve &&
            (item.kind === 'exoplanet-transit' || item.kind === 'solar-transit') && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenLightCurve(item);
                }}
                title="Open Transit Photometry Light Curve"
                aria-label={`Open light curve for ${item.title}`}
                className="p-1 rounded border border-cyan-500/35 bg-cyan-500/12 text-cyan-300 hover:bg-cyan-500/25 hover:text-white transition-colors cursor-pointer"
              >
                <LineChart className="w-3 h-3" aria-hidden="true" />
              </button>
            )}
          <button
            type="button"
            onClick={handleDismissClick}
            aria-label={`Dismiss ${item.badgeLabel} alert for ${item.title}`}
            className="p-0.5 rounded text-slate-400 hover:text-slate-200 hover:bg-slate-800/70 transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="h-[2px] w-full bg-slate-800/80 overflow-hidden" aria-hidden="true">
        <div
          className={`h-full w-full origin-left resonance-toast-progress ${
            hovered ? 'resonance-toast-progress-paused' : ''
          }`}
          style={{
            backgroundColor: item.accentHex,
            animationDuration: `${effectiveDurationMs}ms`,
          }}
        />
      </div>
    </div>
  );
};

const EMPTY_LAGRANGE_NOTIFICATIONS: ActiveLagrangeNotification[] = [];
const EMPTY_TRANSIT_ALERTS: ActiveTransitOrbitAlert[] = [];

export const ResonanceNotificationPanel: React.FC<ResonanceNotificationPanelProps> = ({
  notifications,
  lagrangeNotifications = EMPTY_LAGRANGE_NOTIFICATIONS,
  lagrangeCrossingGlowIntensity = DEFAULT_LAGRANGE_GLOW_INTENSITY,
  transitAlerts = EMPTY_TRANSIT_ALERTS,
  dockCollapsed,
  zenMode,
  blockedByPhoneSheet = false,
  blockedByMenu = false,
  collapsedSheetOffsetPx = 0,
  onDismiss,
  onFocusBody,
  onDismissLagrange,
  onFocusLagrangeNotification,
  onDismissTransitAlert,
  onFocusTransitAlert,
  onOpenTransitLightCurve,
}) => {
  if (
    blockedByPhoneSheet ||
    blockedByMenu ||
    (notifications.length === 0 &&
      lagrangeNotifications.length === 0 &&
      transitAlerts.length === 0)
  ) {
    return null;
  }

  const uniqueTransitAlerts = dedupeAlertsByKeyAndSignature(
    transitAlerts,
    (a) => a.key,
    (a) => `${a.badgeLabel}|${a.title}`
  );
  const uniqueLagrange = dedupeAlertsByKeyAndSignature(
    lagrangeNotifications,
    (n) => n.key,
    (n) => `${n.pointId}|${n.entityId}|${n.secondaryBodyId}`
  );
  const uniqueResonances = dedupeAlertsByKeyAndSignature(
    notifications,
    (n) => n.key,
    (n) => `${n.ratioLabel}|${n.bodies.map((b) => b.id).sort().join(',')}`
  );

  return (
    <section
      aria-label="Transit orbit alerts, orbital resonance, and Lagrange stability notifications"
      aria-hidden={zenMode}
      style={{
        bottom: dockCollapsed
          ? `calc(var(--hud-bottom, 48px) + ${8 + collapsedSheetOffsetPx}px)`
          : `calc(var(--hud-bottom, 68px) + ${8 + collapsedSheetOffsetPx}px)`,
      }}
      className={`pointer-events-none fixed right-[max(0.75rem,env(safe-area-inset-right,0px))] sm:right-[max(1.5rem,env(safe-area-inset-right,0px))] z-30 flex flex-col gap-1.5 w-[min(332px,calc(100vw-1.5rem-env(safe-area-inset-left,0px)-env(safe-area-inset-right,0px)))] zen-hud-layer ${
        zenMode ? 'zen-hud-hidden zen-hud-offset-right' : 'zen-hud-visible'
      }`}
    >
      {uniqueTransitAlerts.map((item) => (
        <TransitAlertToastItem
          key={item.toastId}
          item={item}
          onDismiss={onDismissTransitAlert}
          onFocus={(alert) =>
            onFocusTransitAlert ? onFocusTransitAlert(alert) : onFocusBody(alert.primaryBodyId)
          }
          onOpenLightCurve={onOpenTransitLightCurve}
        />
      ))}
      {uniqueLagrange.map((item) => (
        <LagrangeNotificationToastItem
          key={item.toastId}
          item={item}
          glowIntensity={lagrangeCrossingGlowIntensity}
          onDismiss={onDismissLagrange}
          onFocus={(entry) =>
            onFocusLagrangeNotification
              ? onFocusLagrangeNotification(entry)
              : onFocusBody(entry.secondaryBodyId)
          }
        />
      ))}
      {uniqueResonances.map((item) => (
        <NotificationToastItem
          key={item.toastId}
          item={item}
          onDismiss={onDismiss}
          onFocusBody={onFocusBody}
        />
      ))}
    </section>
  );
};
