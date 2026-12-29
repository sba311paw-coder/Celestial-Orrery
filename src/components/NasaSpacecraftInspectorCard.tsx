import React, { Suspense, lazy } from 'react';
import {
  Crosshair,
  Maximize2,
  Minimize2,
  Navigation,
  Orbit,
  RotateCcw,
  Satellite,
  X,
} from 'lucide-react';
import { NasaSpacecraftAsset } from '../data/nasa3dResources';
import { formatSpacecraftInfoCard } from '../data/infoCardFormatter';
import { useHudContainer } from './HudContainerContext';
import { CompactPlaybackToggle } from './HudBottomSheet';

const RomanFirstImages = lazy(() => import('./RomanFirstImages'));

interface NasaSpacecraftInspectorCardProps {
  asset: NasaSpacecraftAsset;
  inRealSize?: boolean;
  chaseViewEnabled?: boolean;
  /** Optional short explanation when Chase view is genuinely unavailable/disabled. */
  chaseViewDisabledReason?: string | null;
  timeSlowedNotice?: string | null;
  shownSlowedNote?: string | null;
  onRestoreSpeed?: () => void;
  isPlaying?: boolean;
  speedLabel?: string;
  onTogglePlay?: () => void;
  onToggleChaseView?: () => void;
  onToggleRealSize?: () => void;
  onRecenter: () => void;
  onFocusHost: () => void;
  onClose: () => void;
}

export const NasaSpacecraftInspectorCard: React.FC<NasaSpacecraftInspectorCardProps> = ({
  asset,
  inRealSize = false,
  chaseViewEnabled = true,
  chaseViewDisabledReason = null,
  timeSlowedNotice = null,
  shownSlowedNote = null,
  onRestoreSpeed,
  isPlaying,
  speedLabel,
  onTogglePlay,
  onToggleChaseView,
  onToggleRealSize,
  onRecenter,
  onFocusHost,
  onClose,
}) => {
  const { inSheet } = useHudContainer();
  const card = formatSpacecraftInfoCard(asset, { inRealSize });
  const isLagrangeHost = asset.hostType === 'lagrange';
  const hostName =
    asset.hostId === 'sol'
      ? 'Sol'
      : isLagrangeHost
        ? `Sun–Earth ${asset.hostId}`
        : asset.hostId.charAt(0).toUpperCase() + asset.hostId.slice(1);
  const hostButtonLabel = isLagrangeHost ? 'View Earth' : `View ${hostName}`;

  const statusBadgeClass =
    card.statusTone === 'green'
      ? 'border-emerald-400/55 bg-emerald-500/18 text-emerald-200'
      : card.statusTone === 'grey'
        ? 'border-slate-500/55 bg-slate-700/35 text-slate-300'
        : 'border-amber-400/50 bg-amber-500/15 text-amber-200';

  const instrumentsSection = card.sections.find((s) => s.heading === 'Instruments');
  const discoveriesSection = card.sections.find(
    (s) => s.heading === 'Key discoveries' || s.heading === 'Mission highlights'
  );
  const showPlaybackControls = Boolean(onTogglePlay && typeof isPlaying === 'boolean');

  const actionsBlock = (
    <div className="space-y-1.5 pt-1.5 border-t border-slate-800/80">
      {onToggleRealSize && asset.realSizeMeters && (
        <button
          type="button"
          onClick={onToggleRealSize}
          className={`w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg border text-xs font-semibold cursor-pointer ${
            inRealSize
              ? 'border-amber-300/85 bg-amber-500/30 hover:bg-amber-500/40 text-amber-50'
              : 'border-cyan-400/55 bg-cyan-500/18 hover:bg-cyan-500/28 text-cyan-100'
          }`}
        >
          {inRealSize ? (
            <>
              <Minimize2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Exit Real size</span>
            </>
          ) : (
            <>
              <Maximize2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>
                Real size ({asset.sizeApproximate ? '~' : ''}
                {asset.realSizeMeters} m vs 1.7 m human)
              </span>
            </>
          )}
        </button>
      )}
      {onToggleChaseView && asset.hostType === 'planet' && !inRealSize && (() => {
        const isChaseDisabled = Boolean(chaseViewDisabledReason);
        return (
          <div className="space-y-1">
            <button
              type="button"
              onClick={onToggleChaseView}
              disabled={isChaseDisabled}
              aria-pressed={chaseViewEnabled}
              data-testid="spacecraft-chase-view-toggle"
              className={`w-full min-h-[44px] inline-flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-[12px] font-medium transition-colors touch-manipulation ${
                isChaseDisabled
                  ? 'border-slate-700/80 bg-slate-900/70 text-slate-400 opacity-65 cursor-not-allowed'
                  : chaseViewEnabled
                    ? 'border-sky-400/75 bg-sky-500/25 hover:bg-sky-500/35 text-white cursor-pointer'
                    : 'border-slate-500/85 bg-slate-800/90 hover:border-slate-400 text-slate-100 cursor-pointer'
              }`}
            >
              <span className="inline-flex items-center gap-1.5">
                <Navigation className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Chase view</span>
              </span>
              <span className="text-caption-2 font-semibold uppercase tracking-wide">
                {chaseViewEnabled ? 'On' : 'Off'}
              </span>
            </button>
            {isChaseDisabled && chaseViewDisabledReason && (
              <p
                data-testid="spacecraft-chase-view-disabled-reason"
                className="text-caption-2 text-slate-300 leading-snug px-1"
              >
                {chaseViewDisabledReason}
              </p>
            )}
          </div>
        );
      })()}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onRecenter}
          className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-sky-400/50 bg-sky-500/18 hover:bg-sky-500/28 text-[11px] font-medium text-sky-100 transition-colors cursor-pointer"
        >
          <Crosshair className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Recenter</span>
        </button>
        <button
          type="button"
          onClick={onFocusHost}
          className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-700/90 bg-slate-900/85 hover:border-slate-500 text-[11px] font-medium text-slate-200 hover:text-white transition-colors cursor-pointer"
        >
          <Orbit className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{hostButtonLabel}</span>
        </button>
      </div>
    </div>
  );

  return (
    <section
      data-label-keepout="true"
      aria-label={`${card.title} Information Card`}
      className={
        inSheet
          ? '@container hud-sheet-backing pointer-events-auto w-full flex flex-col bg-[#090e1c]/98 text-slate-100'
          : '@container pointer-events-auto w-[min(324px,100%)] sm:w-[348px] max-w-full max-h-[min(calc(100dvh-var(--hud-top,128px)-var(--hud-bottom,68px)-env(safe-area-inset-bottom,0px)),560px)] flex flex-col rounded-xl border border-sky-400/45 bg-[#090e1c]/98 text-slate-100 shadow-2xl overflow-hidden'
      }
    >
      {/* 1. Name and kind (compact subtitle strip when inside the phone sheet so the sheet title isn't duplicated) */}
      {inSheet ? (
        <div className="flex items-center justify-between gap-2 px-3.5 py-2 border-b border-slate-800/90 bg-[#070b14] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Satellite
              className="w-3.5 h-3.5 shrink-0"
              style={{ color: asset.colorHex }}
              aria-hidden="true"
            />
            <p className="text-[11px] leading-snug text-sky-300/95 break-words">{card.subtitle}</p>
          </div>
          {showPlaybackControls && onTogglePlay && typeof isPlaying === 'boolean' && (
            <CompactPlaybackToggle
              isPlaying={isPlaying}
              speedLabel={speedLabel}
              onTogglePlay={onTogglePlay}
              testId="craft-card-play-toggle"
            />
          )}
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-slate-800/90 bg-[#070b14] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Satellite
              className="w-4 h-4 shrink-0"
              style={{ color: asset.colorHex }}
              aria-hidden="true"
            />
            <div className="min-w-0">
              <h2 className="font-display text-xs font-semibold text-white leading-snug">
                {card.title}
              </h2>
              <p className="text-caption-2 text-sky-300/90 truncate">{card.subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${card.title} inspector`}
            className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-slate-800/75 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Inline "Time slowed to follow" notice directly under the title (never a floating pop-up) */}
      {timeSlowedNotice && (
        <div
          role="status"
          data-testid="craft-card-time-slow-notice"
          className="flex items-center justify-between gap-2 px-3.5 py-2 border-b border-amber-400/50 bg-amber-500/18 text-amber-50 shrink-0"
        >
          <span
            className={`text-caption-2 font-medium leading-snug min-w-0 ${
              inSheet ? 'break-words' : 'truncate'
            }`}
          >
            {timeSlowedNotice}
          </span>
          {onRestoreSpeed && (
            <button
              type="button"
              onClick={onRestoreSpeed}
              data-testid="craft-card-restore-speed"
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] h-[44px] px-3 rounded-lg border border-amber-300/85 bg-amber-500/30 hover:bg-amber-500/40 text-xs font-semibold text-amber-50 whitespace-nowrap shrink-0 cursor-pointer touch-manipulation"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Restore speed</span>
            </button>
          )}
        </div>
      )}

      {/* Calm note explaining when an Earth orbiter (e.g. Hubble) is displayed slower than real speed */}
      {shownSlowedNote && (
        <div
          role="note"
          data-testid="craft-card-shown-slowed-note"
          className="px-3.5 py-1 border-b border-slate-800/80 bg-[#070b14]/90 text-caption-2 text-slate-300 leading-snug shrink-0"
        >
          {shownSlowedNote}
        </div>
      )}

      {/* Scrollable body so nothing is cut off on phones */}
      <div
        className={`${
          inSheet ? 'p-3 space-y-2.5' : 'p-3.5 space-y-3 overflow-y-auto orrery-scroll min-h-0 flex-1'
        } text-xs`}
      >
        {/* 2. What it does */}
        <div className="space-y-1">
          <div className="text-caption-2 font-medium uppercase tracking-wider text-slate-400">
            {card.summaryLabel ?? 'What it does'}
          </div>
          <p className="text-[11.5px] text-slate-100 leading-relaxed">{card.summary}</p>
        </div>

        {/* 3. Fact grid (Operator, Launched, Where it is, Size) */}
        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-800/80 text-caption-2">
          {card.facts.map((fact) => (
            <div
              key={fact.label}
              className="rounded-md bg-[#060a14] border border-slate-800/80 px-2 py-1.5 min-w-0"
            >
              <div className="text-caption-2 uppercase tracking-wide text-slate-400">
                {fact.label}
              </div>
              <div className="text-slate-100 leading-snug mt-0.5 break-words">{fact.value}</div>
            </div>
          ))}
        </div>

        {/* On phones, show action buttons immediately after facts so they sit on the first screen */}
        {inSheet && actionsBlock}

        {/* 4. Instruments */}
        {instrumentsSection && instrumentsSection.items.length > 0 && (
          <div className="space-y-1 pt-2 border-t border-slate-800/80">
            <div className="text-caption-2 font-medium uppercase tracking-wider text-slate-400">
              {instrumentsSection.heading}
            </div>
            <ul className="space-y-0.5 text-[11px] text-slate-200 list-disc pl-4">
              {instrumentsSection.items.map((item, idx) => (
                <li key={idx} className="leading-snug">
                  {item}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* 5. Key discoveries */}
        {discoveriesSection && discoveriesSection.items.length > 0 && (
          <div className="space-y-1 pt-2 border-t border-slate-800/80">
            <div className="text-caption-2 font-medium uppercase tracking-wider text-slate-400">
              {discoveriesSection.heading}
            </div>
            <ul className="space-y-1 text-[11px] text-slate-200 list-disc pl-4">
              {discoveriesSection.items.map((item, idx) => (
                <li key={idx} className="leading-snug">
                  {item}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Preserve Roman's detailed mission facts / summary notes when present */}
        {asset.missionFacts && asset.missionFacts.length > 0 && (
          <div className="space-y-1 pt-2 border-t border-slate-800/80">
            <div className="text-caption-2 font-medium uppercase tracking-wider text-slate-400">
              Mission Timeline & Notes
            </div>
            <ul className="space-y-1 text-caption-2 text-slate-300 list-disc pl-4">
              {asset.missionFacts.map((fact, idx) => (
                <li key={idx} className="leading-snug">
                  {fact}
                </li>
              ))}
            </ul>
          </div>
        )}

        {asset.id === 'roman' && (
          <Suspense fallback={null}>
            <RomanFirstImages />
          </Suspense>
        )}

        {/* 6. Status */}
        <div className="pt-2 border-t border-slate-800/80 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-caption-2 font-medium uppercase tracking-wider text-slate-400">
              Status
            </span>
            <span
              className={`px-2 py-0.5 rounded border text-caption-2 font-semibold ${statusBadgeClass}`}
            >
              {card.statusLabel}
            </span>
          </div>
          {card.statusText && (
            <p className="text-caption-2 text-slate-300 leading-snug">{card.statusText}</p>
          )}
        </div>

        {/* Actions: Real size, Recenter (Frame Craft), View Host */}
        {!inSheet && actionsBlock}

        {/* 7. Model credit and Sources */}
        <div className="pt-2 border-t border-slate-800/80 space-y-0.5 text-caption-2 text-slate-400">
          {card.footerCredit && <div>{card.footerCredit}</div>}
          {card.sources && card.sources.length > 0 && (
            <div>
              <span className="text-slate-400">Sources: </span>
              {card.sources.join(', ')}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
