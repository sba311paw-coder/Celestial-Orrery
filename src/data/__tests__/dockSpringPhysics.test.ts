import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { BottomControlDock } from '../../components/BottomControlDock';
import { DEFAULT_DISPLAY_SETTINGS } from '../../types/displaySettings';
import { DEFAULT_WEBXR_STATUS } from '../../three/webXrController';
import {
  computeDockVisualTransform,
  createDockSpringState,
  DOCK_COLLAPSE_SPRING,
  DOCK_EXPAND_SPRING,
  getDockSpringMetrics,
  stepDockSpring,
} from '../dockSpring';
import { STAR_SYSTEMS } from '../systems';

describe('BottomControlDock spring physics', () => {
  it('uses an underdamped subtle-overshoot spring for expand and near-critically damped spring for collapse', () => {
    const expandMetrics = getDockSpringMetrics('expand');
    const collapseMetrics = getDockSpringMetrics('collapse');

    expect(expandMetrics.regime).toBe('underdamped');
    expect(expandMetrics.peakOvershoot).toBeGreaterThan(0.02);
    expect(expandMetrics.peakOvershoot).toBeLessThan(0.08);
    expect(expandMetrics.settlingTimeSec).toBeLessThan(0.45);

    expect(collapseMetrics.dampingRatio).toBeGreaterThanOrEqual(0.9);
    expect(collapseMetrics.peakOvershoot).toBeLessThan(0.005);
    expect(collapseMetrics.settlingTimeSec).toBeLessThan(
      expandMetrics.settlingTimeSec
    );
    expect(DOCK_EXPAND_SPRING.usePhysicsIntegrator).toBe(true);
    expect(DOCK_COLLAPSE_SPRING.usePhysicsIntegrator).toBe(true);
  });

  it('animates smoothly to expanded with slight overshoot and settles cleanly', () => {
    let state = createDockSpringState(true);
    expect(state).toEqual({
      position: 0,
      velocity: 0,
      target: 0,
      settled: true,
    });

    let maxPos = 0;
    for (let i = 0; i < 60; i++) {
      state = stepDockSpring(state, false, 1 / 60, false);
      if (state.position > maxPos) maxPos = state.position;
    }

    expect(maxPos).toBeGreaterThan(1.01);
    expect(maxPos).toBeLessThan(1.08);
    expect(state.settled).toBe(true);
    expect(state.position).toBe(1);
    expect(state.velocity).toBe(0);
  });

  it('tucks crisply to collapsed without dipping noticeably below the floor', () => {
    let state = createDockSpringState(false);
    let minPos = 1;
    for (let i = 0; i < 60; i++) {
      state = stepDockSpring(state, true, 1 / 60, false);
      if (state.position < minPos) minPos = state.position;
    }

    expect(minPos).toBeGreaterThanOrEqual(-0.005);
    expect(state.settled).toBe(true);
    expect(state.position).toBe(0);
    expect(state.velocity).toBe(0);
  });

  it('preserves instantaneous velocity when reversing expand -> collapse mid-flight', () => {
    let state = createDockSpringState(true);
    for (let i = 0; i < 5; i++) {
      state = stepDockSpring(state, false, 1 / 60, false);
    }

    expect(state.position).toBeGreaterThan(0.15);
    expect(state.position).toBeLessThan(0.9);
    expect(state.velocity).toBeGreaterThan(1);

    const posAtFlip = state.position;
    // Flip to collapse mid-flight with a tiny step: positive momentum carries slightly before reversing
    const afterTinyStep = stepDockSpring(state, true, 0.004, false);
    expect(afterTinyStep.position).toBeGreaterThan(posAtFlip);
    expect(afterTinyStep.settled).toBe(false);

    // Continuing steps settle smoothly back to collapsed
    let reversed = afterTinyStep;
    for (let i = 0; i < 60; i++) {
      reversed = stepDockSpring(reversed, true, 1 / 60, false);
    }
    expect(reversed.settled).toBe(true);
    expect(reversed.position).toBe(0);
  });

  it('clamps huge frame gaps and snaps immediately when reducedMotion is true', () => {
    const start = createDockSpringState(true);
    const largeDtStep = stepDockSpring(start, false, 2.5, false);
    const clampedDtStep = stepDockSpring(start, false, 0.05, false);
    expect(largeDtStep.position).toBeCloseTo(clampedDtStep.position, 6);

    const snappedOpen = stepDockSpring(start, false, 1 / 60, true);
    expect(snappedOpen).toEqual({
      position: 1,
      velocity: 0,
      target: 1,
      settled: true,
    });

    const snappedClosed = stepDockSpring(snappedOpen, true, 1 / 60, true);
    expect(snappedClosed).toEqual({
      position: 0,
      velocity: 0,
      target: 0,
      settled: true,
    });
  });

  it('maps spring openness to compositor transforms, opacity, scale, chevron angle, and clipping flags', () => {
    const restingCollapsed = computeDockVisualTransform(0, 120, true);
    expect(restingCollapsed.translateYPx).toBe(120);
    expect(restingCollapsed.panelOpacity).toBe(0);
    expect(restingCollapsed.chevronDeg).toBe(0);
    expect(restingCollapsed.clipActive).toBe(true);
    expect(restingCollapsed.panelHidden).toBe(true);

    const midExpand = computeDockVisualTransform(0.5, 120, false);
    expect(midExpand.translateYPx).toBe(60);
    expect(midExpand.panelOpacity).toBeGreaterThan(0.5);
    expect(midExpand.panelScale).toBeGreaterThan(0.968);
    expect(midExpand.panelScale).toBeLessThan(1);
    expect(midExpand.chevronDeg).toBe(90);
    expect(midExpand.clipActive).toBe(true);
    expect(midExpand.panelHidden).toBe(false);

    const overshootOpen = computeDockVisualTransform(1.03, 120, false);
    expect(overshootOpen.translateYPx).toBeCloseTo(-3.6, 4);
    expect(overshootOpen.chevronDeg).toBe(180);
    expect(overshootOpen.panelScale).toBeGreaterThan(1);
    expect(overshootOpen.clipActive).toBe(true);

    const restingOpen = computeDockVisualTransform(1, 120, true);
    expect(restingOpen.translateYPx).toBe(0);
    expect(restingOpen.panelOpacity).toBe(1);
    expect(restingOpen.panelScale).toBe(1);
    expect(restingOpen.chevronDeg).toBe(180);
    expect(restingOpen.clipActive).toBe(false);
    expect(restingOpen.panelHidden).toBe(false);
  });
});

describe('BottomControlDock accessibility and spring markup', () => {
  const baseProps = {
    system: STAR_SYSTEMS[0],
    systems: STAR_SYSTEMS,
    focusedBodyId: null,
    onSelectBody: vi.fn(),
    onFastTravel: vi.fn(),
    fastTravelTransit: null,
    onResetOverview: vi.fn(),
    isPlaying: true,
    onTogglePlay: vi.fn(),
    timeScaleDaysPerSec: 1,
    onChangeTimeScale: vi.fn(),
    onResetEpoch: vi.fn(),
    displaySettings: DEFAULT_DISPLAY_SETTINGS,
    onToggleSetting: vi.fn(),
    onUpdateSettings: vi.fn(),
    cameraViewMode: 'isometric' as const,
    onChangeCameraViewMode: vi.fn(),
    onToggleDockCollapsed: vi.fn(),
    webXrStatus: DEFAULT_WEBXR_STATUS,
    onToggleVrMode: vi.fn(),
    onToggleArMode: vi.fn(),
    onLaunchUsdzAr: vi.fn(),
    onDismissVrNotice: vi.fn(),
  };

  it('renders accessible collapsed state with inert panel, aria-expanded=false, and hud-dock-spring', () => {
    const html = renderToStaticMarkup(
      React.createElement(BottomControlDock, {
        ...baseProps,
        dockCollapsed: true,
      })
    );

    expect(html).toContain('data-dock-state="collapsed"');
    expect(html).toContain('hud-dock-spring');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('aria-controls="bottom-control-dock-panel"');
    expect(html).toContain('id="bottom-control-dock-panel"');
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('inert=""');
    expect(html).toContain('Show Controls');
    expect(html).toContain('rotate(0deg)');
  });

  it('renders interactive expanded state with aria-expanded=true and un-inert panel', () => {
    const html = renderToStaticMarkup(
      React.createElement(BottomControlDock, {
        ...baseProps,
        dockCollapsed: false,
      })
    );

    expect(html).toContain('data-dock-state="expanded"');
    expect(html).toContain('hud-dock-spring');
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain('aria-controls="bottom-control-dock-panel"');
    expect(html).toContain('Hide Controls');
    expect(html).toContain('rotate(180deg)');
    expect(html).not.toContain('id="bottom-control-dock-panel" aria-hidden="true"');
    expect(html).not.toContain('inert=""');
  });
});
