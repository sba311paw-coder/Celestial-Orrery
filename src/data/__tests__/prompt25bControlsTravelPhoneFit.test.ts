import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { computeDockVisualTransform } from '../dockSpring';
import {
  TAP_MAX_DURATION_MS,
  TAP_MAX_MOVE_PX,
  TAP_POST_PINCH_GUARD_MS,
  createTapGestureState,
  finishTapPointerUp,
  isTrueTapOutside,
  recordTapPinchGesture,
  recordTapPointerCancel,
  recordTapPointerDown,
  recordTapPointerMove,
} from '../../utils/tapGesture';

const readSrc = (relPath: string): string =>
  readFileSync(resolve(process.cwd(), relPath), 'utf8');

describe('Prompt 25b — controls dock, galaxy travel, alerts, tap guard, phone fit', () => {
  it('1) BottomControlDock spring wrapper omits Tailwind translate-y classes and uses exact collapsed offset math', () => {
    const src = readSrc('src/components/BottomControlDock.tsx');
    const springIdx = src.indexOf('hud-dock-spring');
    expect(springIdx).toBeGreaterThan(-1);

    const wrapperSnippet = src.slice(Math.max(0, springIdx - 280), springIdx + 120);
    expect(wrapperSnippet).toContain('hud-dock-spring');
    expect(wrapperSnippet).not.toMatch(/translate-y-/);

    const totalHeight = 146;
    const tabHeight = 26;
    const collapsedOffsetPx = Math.max(0, totalHeight - tabHeight);
    expect(collapsedOffsetPx).toBe(120);

    const collapsedVisual = computeDockVisualTransform(0, collapsedOffsetPx, true);
    expect(collapsedVisual.translateYPx).toBe(collapsedOffsetPx);
    expect(collapsedVisual.panelHidden).toBe(true);

    const expandedVisual = computeDockVisualTransform(1, collapsedOffsetPx, true);
    expect(expandedVisual.translateYPx).toBe(0);
    expect(expandedVisual.panelHidden).toBe(false);
  });

  it('2) handleFastTravel, onJumpToNextTransit, and handleSelectSystem exit galaxy/overlay views and move camera', () => {
    const appSrc = readSrc('src/App.tsx');

    // handleFastTravel same-system path clears galaxy/cluster/parallax/interior before fast-travel signal
    const handleFastTravelIdx = appSrc.indexOf('const handleFastTravel =');
    expect(handleFastTravelIdx).toBeGreaterThan(-1);
    const fastTravelStart = appSrc.indexOf('setInterstellarTravelRequest(null);', handleFastTravelIdx);
    expect(fastTravelStart).toBeGreaterThan(-1);
    const fastTravelBlock = appSrc.slice(fastTravelStart, fastTravelStart + 1300);
    expect(fastTravelBlock).toContain('setCelestialVoyageActive(false);');
    expect(fastTravelBlock).toContain('galaxyView: false');
    expect(fastTravelBlock).toContain('starClusterView: false');
    expect(fastTravelBlock).toContain('parallaxView: false');
    expect(fastTravelBlock).toContain('showPlanetInterior: false');
    expect(fastTravelBlock).toContain('setFastTravelSignal((n) => n + 1);');

    // onJumpToNextTransit exits galaxy/cluster/parallax/interior before jumping to event
    const nextTransitStart = appSrc.indexOf('onJumpToNextTransit={() => {');
    expect(nextTransitStart).toBeGreaterThan(-1);
    const nextTransitBlock = appSrc.slice(nextTransitStart, nextTransitStart + 1200);
    expect(nextTransitBlock).toContain('setCelestialVoyageActive(false);');
    expect(nextTransitBlock).toContain('galaxyView: false');
    expect(nextTransitBlock).toContain('starClusterView: false');
    expect(nextTransitBlock).toContain('parallaxView: false');
    expect(nextTransitBlock).toContain('showPlanetInterior: false');
    expect(nextTransitBlock).toContain('handleJumpToEvent(nextEv);');

    // handleSelectSystem closes Voyager and overlay views when tapping "Sol System"
    const handleSelectSysIdx = appSrc.indexOf('const handleSelectSystem =');
    expect(handleSelectSysIdx).toBeGreaterThan(-1);
    const selectSysStart = appSrc.indexOf('setSelectedVoyagerId(null);', handleSelectSysIdx);
    expect(selectSysStart).toBeGreaterThan(-1);
    const selectSysBlock = appSrc.slice(selectSysStart, selectSysStart + 1000);
    expect(selectSysBlock).toContain('galaxyView: false');
    expect(selectSysBlock).toContain('starClusterView: false');
    expect(selectSysBlock).toContain('parallaxView: false');
    expect(selectSysBlock).toContain('showPlanetInterior: false');
    expect(selectSysBlock).toContain('showVoyagerTrajectories: false');
    expect(selectSysBlock).toContain('setOverviewSignal((n) => n + 1);');
  });

  it('3) OrbitalEventTicker alerts popover has Close alerts button and uses pointerdown instead of mousedown', () => {
    const tickerSrc = readSrc('src/components/OrbitalEventTicker.tsx');
    expect(tickerSrc).toContain('aria-label="Close alerts"');
    expect(tickerSrc).toContain('setAlertsPopoverOpen(false)');
    expect(tickerSrc).toContain("document.addEventListener('pointerdown', onPointerDown)");
    expect(tickerSrc).toContain("document.removeEventListener('pointerdown', onPointerDown)");
    expect(tickerSrc).not.toMatch(/addEventListener\(\s*['"]mousedown['"]/);
    expect(tickerSrc).not.toMatch(/removeEventListener\(\s*['"]mousedown['"]/);
  });

  it('4) True-tap guard rejects drags, multi-touch/pinch, slow presses, and post-pinch taps, while accepting quick 3 px taps', () => {
    // Pure helper threshold checks
    expect(
      isTrueTapOutside({ movePx: 3, durationMs: 120, activeTouchCount: 1, hadMultiTouch: false, msSincePinchEnd: 1000 })
    ).toBe(true);
    expect(
      isTrueTapOutside({ movePx: 40, durationMs: 120, activeTouchCount: 1, hadMultiTouch: false, msSincePinchEnd: 1000 })
    ).toBe(false);
    expect(
      isTrueTapOutside({ movePx: TAP_MAX_MOVE_PX, durationMs: 100 })
    ).toBe(false);
    expect(
      isTrueTapOutside({ movePx: 2, durationMs: TAP_MAX_DURATION_MS })
    ).toBe(false);
    expect(
      isTrueTapOutside({ movePx: 2, durationMs: 100, activeTouchCount: 2 })
    ).toBe(false);
    expect(
      isTrueTapOutside({ movePx: 2, durationMs: 100, hadMultiTouch: true })
    ).toBe(false);
    expect(
      isTrueTapOutside({ movePx: 2, durationMs: 100, msSincePinchEnd: TAP_POST_PINCH_GUARD_MS - 1 })
    ).toBe(false);

    // Stateful pointer/pinch sequences
    const state = createTapGestureState();

    // Quick 3 px tap succeeds
    recordTapPointerDown(state, 1, 100, 100, 1000);
    recordTapPointerMove(state, 1, 103, 100);
    expect(finishTapPointerUp(state, 1, 103, 100, 1120)).toBe(true);

    // 40 px drag fails (even if dragged back to start point)
    recordTapPointerDown(state, 2, 100, 100, 2000);
    recordTapPointerMove(state, 2, 140, 100);
    expect(finishTapPointerUp(state, 2, 100, 100, 2120)).toBe(false);

    // Two-finger pinch fails for both fingers and blocks taps within post-pinch guard
    recordTapPointerDown(state, 3, 100, 100, 3000);
    recordTapPointerDown(state, 4, 200, 100, 3020);
    expect(finishTapPointerUp(state, 3, 101, 100, 3100)).toBe(false);
    expect(finishTapPointerUp(state, 4, 199, 100, 3120)).toBe(false);

    recordTapPointerDown(state, 5, 100, 100, 3120 + TAP_POST_PINCH_GUARD_MS - 50);
    expect(finishTapPointerUp(state, 5, 101, 100, 3120 + TAP_POST_PINCH_GUARD_MS - 10)).toBe(false);

    // Tap after guard expires succeeds again
    const afterGuard = 3120 + TAP_POST_PINCH_GUARD_MS + 100;
    recordTapPointerDown(state, 6, 100, 100, afterGuard);
    expect(finishTapPointerUp(state, 6, 102, 101, afterGuard + 80)).toBe(true);

    // Safari gesture* pinch event blocks immediate subsequent tap
    recordTapPinchGesture(state, 5000);
    recordTapPointerDown(state, 7, 100, 100, 5050);
    expect(finishTapPointerUp(state, 7, 101, 100, 5120)).toBe(false);

    // Pointer cancel clears active pointer state
    recordTapPointerDown(state, 8, 100, 100, 6000);
    recordTapPointerCancel(state, 8, 6050);
    expect(state.activePointerIds.size).toBe(0);

    // OrreryViewport wires tapGestureState and guards realSizeSpacecraftId/showPlanetInterior even while loading
    const viewportSrc = readSrc('src/components/OrreryViewport.tsx');
    expect(viewportSrc).toContain("from '../utils/tapGesture'");
    expect(viewportSrc).toContain('recordTapPinchGesture(tapGestureState, performance.now());');
    expect(viewportSrc).toContain('recordTapPointerDown(tapGestureState,');
    expect(viewportSrc).toContain('recordTapPointerMove(tapGestureState,');
    expect(viewportSrc).toContain('recordTapPointerCancel(tapGestureState,');
    expect(viewportSrc).toContain('finishTapPointerUp(');
    expect(viewportSrc).not.toContain('if (dist > 12) return;');
    expect(viewportSrc).toContain('propsRef.current.realSizeSpacecraftId');
    expect(viewportSrc).toContain('propsRef.current.displaySettings.showPlanetInterior');
  });

  it('5) SurfaceWalkHud top bar and TelemetryCard header wrap cleanly without squeezing names on narrow screens', () => {
    const hudSrc = readSrc('src/components/SurfaceWalkHud.tsx');
    const wrapRows = hudSrc.match(/flex flex-wrap items-center gap-1\.5 sm:gap-2 min-w-0 max-w-full/g) ?? [];
    expect(wrapRows.length).toBeGreaterThanOrEqual(2);
    expect(hudSrc).not.toContain('flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0');

    const cardSrc = readSrc('src/components/TelemetryCard.tsx');
    const titleRows = cardSrc.match(/flex flex-wrap items-center gap-x-2 gap-y-0\.5 min-w-0/g) ?? [];
    expect(titleRows.length).toBeGreaterThanOrEqual(1);
    const minWidthHeadings = cardSrc.match(/font-display text-base font-semibold text-white whitespace-normal break-words leading-snug min-w-\[4\.5rem\]/g) ?? [];
    expect(minWidthHeadings.length).toBeGreaterThanOrEqual(1);
    expect(cardSrc).toContain('font-display text-sm font-semibold text-white whitespace-normal break-words leading-snug');
  });
});
