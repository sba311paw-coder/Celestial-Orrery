import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  canFoldControls,
  CONTROLS_FOLD_DRAG_THRESHOLD_PX,
  CONTROLS_FOLD_REDUCED_FADE_MS,
  CONTROLS_FOLD_TRANSITION_MS,
  CONTROLS_FOLD_UNFOLD_DELAY_MS,
  createInitialControlsFoldState,
  KEEP_CONTROLS_VISIBLE_EVENT,
  KEEP_CONTROLS_VISIBLE_STORAGE_KEY,
  stepControlsFold,
  type ControlsFoldGuards,
} from '../controlsFold';
import { isPhoneViewport } from '../phoneLayout';

const ROOT = path.resolve(__dirname, '../../..');
const readSrc = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const basePhoneGuards: ControlsFoldGuards = {
  isPhone: true,
  keepControlsVisible: false,
  menuOpen: false,
  cardOpen: false,
  sidePanelOpen: false,
  eventsOpen: false,
  searchOpen: false,
  surfaceWalkActive: false,
  landingActive: false,
  celestialVoyageActive: false,
  xrActive: false,
};

describe('prompt 26f13: phone controls fold into Liquid Glass capsules on canvas interaction', () => {
  it('(a) pure state machine folds on > 8 px drag/pinch/rotate, ignores taps, and unfolds after 1.2 s or immediately on tap/focus/guard', () => {
    expect(CONTROLS_FOLD_DRAG_THRESHOLD_PX).toBe(8);
    expect(CONTROLS_FOLD_UNFOLD_DELAY_MS).toBe(1200);

    // Single tap (<= 8 px) never folds
    let s = createInitialControlsFoldState();
    s = stepControlsFold(s, { type: 'gesture-start', clientX: 100, clientY: 200, pointerId: 1 }, basePhoneGuards);
    expect(s.phase).toBe('shown');
    s = stepControlsFold(s, { type: 'gesture-move', clientX: 108, clientY: 200, pointerId: 1 }, basePhoneGuards);
    expect(s.phase).toBe('shown');
    s = stepControlsFold(s, { type: 'gesture-end', pointerId: 1, nowMs: 100 }, basePhoneGuards);
    expect(s.phase).toBe('shown');
    expect(s.unfoldAtMs).toBeNull();

    // Drag (> 8 px) folds immediately
    s = stepControlsFold(s, { type: 'gesture-start', clientX: 100, clientY: 200, pointerId: 2 }, basePhoneGuards);
    s = stepControlsFold(s, { type: 'gesture-move', clientX: 109, clientY: 200, pointerId: 2 }, basePhoneGuards);
    expect(s.phase).toBe('folded');

    // Release schedules unfold 1200 ms later
    s = stepControlsFold(s, { type: 'gesture-end', pointerId: 2, nowMs: 5000 }, basePhoneGuards);
    expect(s.phase).toBe('folded');
    expect(s.unfoldAtMs).toBe(6200);

    // Resuming a touch cancels the pending unfold timer
    s = stepControlsFold(s, { type: 'gesture-start', clientX: 120, clientY: 200, pointerId: 3 }, basePhoneGuards);
    expect(s.phase).toBe('folded');
    expect(s.unfoldAtMs).toBeNull();
    // Timeout fired while active gesture continues is ignored
    s = stepControlsFold(s, { type: 'unfold-timeout' }, basePhoneGuards);
    expect(s.phase).toBe('folded');

    // After final release, unfold-timeout returns to 'shown'
    s = stepControlsFold(s, { type: 'gesture-end', pointerId: 3, nowMs: 7000 }, basePhoneGuards);
    expect(s.unfoldAtMs).toBe(8200);
    s = stepControlsFold(s, { type: 'unfold-timeout' }, basePhoneGuards);
    expect(s.phase).toBe('shown');
    expect(s.unfoldAtMs).toBeNull();

    // Pinch delta > 8 px folds even if primary pointer didn't translate
    s = stepControlsFold(s, { type: 'gesture-start', clientX: 100, clientY: 200, pointerId: 4, isMultiTouch: true }, basePhoneGuards);
    s = stepControlsFold(
      s,
      { type: 'gesture-move', clientX: 100, clientY: 200, pointerId: 4, isMultiTouch: true, pinchDeltaPx: 14 },
      basePhoneGuards
    );
    expect(s.phase).toBe('folded');

    // Immediate unfold on capsule tap
    s = stepControlsFold(s, { type: 'capsule-tap' }, basePhoneGuards);
    expect(s.phase).toBe('shown');

    // Immediate unfold on keyboard focus inside controls
    s = stepControlsFold(s, { type: 'gesture-start', clientX: 10, clientY: 10, pointerId: 5 }, basePhoneGuards);
    s = stepControlsFold(s, { type: 'gesture-move', clientX: 30, clientY: 10, pointerId: 5 }, basePhoneGuards);
    expect(s.phase).toBe('folded');
    s = stepControlsFold(s, { type: 'focus-inside' }, basePhoneGuards);
    expect(s.phase).toBe('shown');
  });

  it('(b) folded capsules are >= 44x44 pt, glass-styled, accessible, and leave full rows mounted outside layout shifts', () => {
    const app = readSrc('src/App.tsx');
    expect(app).toContain('data-testid="phone-top-folded-capsule"');
    expect(app).toContain('glass-panel hud-sheet-backing');
    expect(app).toContain('h-[44px] min-h-[44px] min-w-[44px]');
    expect(app).toContain('Tap to open Menu and show controls');
    expect(app).toContain('setToolsMenuOpen(true)');
    expect(app).toContain('phoneFoldBreadcrumbLabel');
    expect(app).toContain('controls-fold-row-top');
    expect(app).toContain('onFocusCapture={isPhone ? onControlsFocusCapture : undefined}');
    expect(app).toContain('onCanvasGesture={isPhone ? onCanvasGesture : undefined}');

    // Top folded capsule renders as a sibling outside topBarsRef so measured HUD height ignores folded state
    const capsuleIdx = app.indexOf('data-testid="phone-top-folded-capsule"');
    const topBarsIdx = app.indexOf('ref={topBarsRef}');
    expect(capsuleIdx).toBeGreaterThan(-1);
    expect(topBarsIdx).toBeGreaterThan(capsuleIdx);

    const dock = readSrc('src/components/BottomControlDock.tsx');
    expect(dock).toContain('data-testid="phone-bottom-folded-capsule"');
    expect(dock).toContain('controls-fold-row-bottom');
    expect(dock).toContain('controls-fold-capsule-bottom');
    expect(dock).toContain("isPlaying ? 'Pause' : 'Play'");
    expect(dock).toContain('phoneCapsuleSpeedLabel');
    expect(dock).toContain('onFocusCapture={isPhone ? onControlsFocusCapture : undefined}');

    // Both buttons inside bottom capsule enforce >= 44x44 pt
    const bottomCapStart = dock.indexOf('data-testid="phone-bottom-folded-capsule"');
    const bottomCapSlice = dock.slice(bottomCapStart, bottomCapStart + 1800);
    const minTouchMatches = bottomCapSlice.match(/min-h-\[44px\] min-w-\[44px\]/g) ?? [];
    expect(minTouchMatches.length).toBeGreaterThanOrEqual(2);
    expect(bottomCapSlice).toContain('aria-label={`Show controls, ${phoneCapsuleSpeedLabel}`}');

    // OrreryViewport only emits read-only notifications without altering OrbitControls camera logic
    const viewport = readSrc('src/components/OrreryViewport.tsx');
    expect(viewport).toContain('onCanvasGesture?:');
    expect(viewport).toContain('propsRef.current.onCanvasGesture?.');
    expect(viewport).toContain('pinchDeltaPx: Math.abs(ratio - 1) * 320');
  });

  it('(c) never folds while a menu, card, side panel, Events panel, search, surface walk, landing, Celestial Voyage, or VR/AR is active', () => {
    const blockers: (keyof ControlsFoldGuards)[] = [
      'keepControlsVisible',
      'menuOpen',
      'cardOpen',
      'sidePanelOpen',
      'eventsOpen',
      'searchOpen',
      'surfaceWalkActive',
      'landingActive',
      'celestialVoyageActive',
      'xrActive',
    ];

    for (const key of blockers) {
      const guarded = { ...basePhoneGuards, [key]: true };
      expect(canFoldControls(guarded), `guard ${key} must block folding`).toBe(false);

      // Cannot fold while guard is on
      let s = createInitialControlsFoldState();
      s = stepControlsFold(s, { type: 'gesture-start', clientX: 0, clientY: 0, pointerId: 1 }, guarded);
      s = stepControlsFold(s, { type: 'gesture-move', clientX: 50, clientY: 50, pointerId: 1 }, guarded);
      expect(s.phase, `guard ${key} prevented folding`).toBe('shown');

      // Immediately unfolds if guard turns on while folded
      let folded = createInitialControlsFoldState();
      folded = stepControlsFold(folded, { type: 'gesture-start', clientX: 0, clientY: 0, pointerId: 1 }, basePhoneGuards);
      folded = stepControlsFold(folded, { type: 'gesture-move', clientX: 50, clientY: 50, pointerId: 1 }, basePhoneGuards);
      expect(folded.phase).toBe('folded');
      folded = stepControlsFold(folded, { type: 'guard-change' }, guarded);
      expect(folded.phase, `guard ${key} immediately unfolds`).toBe('shown');
    }

    const app = readSrc('src/App.tsx');
    expect(app).toContain('menuOpen: toolsMenuOpen || moreSystemsMenuOpen || dockAnyMenuOpen');
    expect(app).toContain('cardOpen: hasPhoneSheetShown');
    expect(app).toContain('sidePanelOpen: sidePanelWidthPx > 0');
    expect(app).toContain('eventsOpen: phoneEventsOpen');
    expect(app).toContain('searchOpen: phoneSearchOpen || searchDropdownOpen');
    expect(app).toContain('surfaceWalkActive: Boolean(surfaceWalkBodyId)');
    expect(app).toContain('landingActive: Boolean(fastTravelTransit)');
    expect(app).toContain('celestialVoyageActive');
    expect(app).toContain('xrActive: webXrStatus.isPresenting || webXrStatus.isTransitioning');

    const menuBar = readSrc('src/components/DockMenuBar.tsx');
    expect(menuBar).toContain('onAnyDockMenuOpenChange?.(next !== null)');
  });

  it('(d) slides and shrinks in <= 250 ms normally, and fades only under prefers-reduced-motion', () => {
    expect(CONTROLS_FOLD_TRANSITION_MS).toBeLessThanOrEqual(250);
    expect(CONTROLS_FOLD_REDUCED_FADE_MS).toBeLessThanOrEqual(250);

    const css = readSrc('src/index.css');
    expect(css).toContain('.controls-fold-row-top');
    expect(css).toContain('.controls-fold-row-bottom');
    expect(css).toContain('.controls-fold-capsule-top');
    expect(css).toContain('.controls-fold-capsule-bottom');
    expect(css).toContain('transition-duration: 200ms;');
    expect(css).toContain('scale(0.94)');

    const reducedIdx = css.indexOf('@media (prefers-reduced-motion: reduce)', css.indexOf('controls-fold-row-top'));
    expect(reducedIdx).toBeGreaterThan(-1);
    const reducedBlock = css.slice(reducedIdx, reducedIdx + 420);
    expect(reducedBlock).toContain('transition-property: opacity;');
    expect(reducedBlock).toContain('transition-duration: 180ms;');
    expect(reducedBlock).toContain('transform: none !important;');
  });

  it('(e) Look menu Sky group includes a Keep controls visible switch (off by default, saved per device)', () => {
    expect(KEEP_CONTROLS_VISIBLE_STORAGE_KEY).toBe('celestial-orrery-keep-controls-visible');
    expect(KEEP_CONTROLS_VISIBLE_EVENT).toBe('celestial-keep-controls-visible-change');

    const look = readSrc('src/components/LookMenuPanel.tsx');
    expect(look).toContain('data-testid="keep-controls-visible-control"');
    expect(look).toContain('Keep controls visible');
    expect(look).toContain('data-testid="keep-controls-visible-off"');
    expect(look).toContain('data-testid="keep-controls-visible-on"');
    expect(look).toContain('saveKeepControlsVisible');
    expect(look).toContain('getInitialKeepControlsVisible');
    expect(look).toContain("section.id === 'sky'");
  });

  it('(f) phones upright (390x844) and sideways (812x375) can fold; iPad and desktop never fold', () => {
    expect(isPhoneViewport(390, 844)).toBe(true);
    expect(isPhoneViewport(812, 375)).toBe(true);
    expect(canFoldControls(basePhoneGuards)).toBe(true);

    for (const [w, h] of [
      [820, 1180],
      [1180, 820],
      [1440, 900],
    ]) {
      expect(isPhoneViewport(w, h)).toBe(false);
      expect(canFoldControls({ ...basePhoneGuards, isPhone: false })).toBe(false);
    }
  });

  it('(g) main entry chunk stays under 1.4 MB', () => {
    const assetsDir = path.join(ROOT, 'dist/assets');
    if (fs.existsSync(assetsDir)) {
      const entry = fs.readdirSync(assetsDir).find((f) => /^index-.*\.js$/.test(f));
      if (entry) {
        expect(fs.statSync(path.join(assetsDir, entry)).size).toBeLessThan(1_400_000);
      }
    }
  });
});
