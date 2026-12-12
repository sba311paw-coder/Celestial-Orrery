import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ExtraDimensionsModal } from '../../components/ExtraDimensionsModal';
import { ASTRONOMY_GLOSSARY_ENTRIES } from '../astronomyGlossary';
import {
  DIMENSIONAL_SCALE_LADDER,
  EMPIRICAL_VERIFICATION_VERDICT,
  EXPERIMENTAL_CONSTRAINTS,
  THEORETICAL_FRAMEWORKS,
} from '../extraDimensionsAndStringTheory';

describe('Extra Dimensions & String Theory verified scientific dataset', () => {
  it('explicitly states that extra dimensions and string theory are not empirically verified', () => {
    expect(EMPIRICAL_VERIFICATION_VERDICT.holdsTrueEmpirically).toBe(false);
    expect(EMPIRICAL_VERIFICATION_VERDICT.asOfYear).toBeGreaterThanOrEqual(2026);
    expect(EMPIRICAL_VERIFICATION_VERDICT.headline).toMatch(/Unverified/i);
    expect(EMPIRICAL_VERIFICATION_VERDICT.shortSummary).toMatch(/4D spacetime/i);
  });

  it('orders the dimensional scale ladder strictly from cosmic down to Planck scale', () => {
    expect(DIMENSIONAL_SCALE_LADDER.length).toBeGreaterThanOrEqual(5);
    for (let i = 1; i < DIMENSIONAL_SCALE_LADDER.length; i++) {
      expect(DIMENSIONAL_SCALE_LADDER[i].exponentMeters).toBeLessThan(
        DIMENSIONAL_SCALE_LADDER[i - 1].exponentMeters
      );
    }
    const lastStop = DIMENSIONAL_SCALE_LADDER[DIMENSIONAL_SCALE_LADDER.length - 1];
    expect(lastStop.id).toBe('planck-scale');
    expect(lastStop.scaleDisplay).toContain('10⁻³⁵');
  });

  it('includes empirical bounds from Eöt-Wash, CERN LHC, and LIGO with valid HTTPS links', () => {
    const ids = EXPERIMENTAL_CONSTRAINTS.map((r) => r.id);
    expect(ids).toEqual(expect.arrayContaining(['eot-wash', 'cern-lhc', 'ligo-gw']));

    for (const record of EXPERIMENTAL_CONSTRAINTS) {
      expect(record.reference.url).toMatch(/^https:\/\//);
      expect(record.probedScale.length).toBeGreaterThan(3);
      expect(record.empiricalFinding.length).toBeGreaterThan(20);
    }
  });

  it('separates established 4D physics from 10D/11D unverified theories and links valid glossary terms', () => {
    const glossaryIds = new Set(ASTRONOMY_GLOSSARY_ENTRIES.map((e) => e.id));
    const established = THEORETICAL_FRAMEWORKS.filter((f) => f.status === 'established-physics');
    const unverified = THEORETICAL_FRAMEWORKS.filter((f) => f.status === 'unverified-theory');

    expect(established.map((f) => f.id)).toContain('4d-spacetime');
    expect(unverified.map((f) => f.id)).toEqual(
      expect.arrayContaining(['superstring-10d', 'm-theory-11d', 'calabi-yau'])
    );

    for (const fw of THEORETICAL_FRAMEWORKS) {
      expect(glossaryIds.has(fw.glossaryTermId)).toBe(true);
      expect(fw.references.length).toBeGreaterThan(0);
      for (const ref of fw.references) {
        expect(ref.url).toMatch(/^https:\/\//);
      }
    }
  });

  it('renders ExtraDimensionsModal cleanly with honest empirical status and modal animations', () => {
    const closedMarkup = renderToStaticMarkup(
      React.createElement(ExtraDimensionsModal, { isOpen: false, onClose: () => {} })
    );
    expect(closedMarkup).toBe('');

    const openMarkup = renderToStaticMarkup(
      React.createElement(ExtraDimensionsModal, { isOpen: true, onClose: () => {} })
    );
    expect(openMarkup).toContain('Extra Dimensions &amp; String Theory Dossier');
    expect(openMarkup).toContain('Unverified Theoretical Framework');
    expect(openMarkup).toContain('hud-modal-backdrop-enter');
    expect(openMarkup).toContain('hud-modal-dialog-enter');
  });
});

describe('HUD animation CSS & prefers-reduced-motion compliance', () => {
  it('defines all new HUD animation utility classes and neutralizes them under prefers-reduced-motion', () => {
    const cssPath = resolve(process.cwd(), 'src/index.css');
    const css = readFileSync(cssPath, 'utf8');

    const expectedAnimatedClasses = [
      '.hud-mount-top',
      '.hud-mount-bar',
      '.hud-mount-bottom',
      '.hud-mount-ticker',
      '.hud-popover-enter',
      '.hud-popover-up-enter',
      '.hud-modal-backdrop-enter',
      '.hud-modal-dialog-enter',
      '.hud-crumb-enter',
      '.hud-status-pill-enter',
      '.hud-dock-spring',
      '.hud-btn-interactive',
    ];

    const reducedMotionIdx = css.indexOf('@media (prefers-reduced-motion: reduce)');
    expect(reducedMotionIdx).toBeGreaterThan(-1);
    const reducedMotionBlock = css.slice(reducedMotionIdx);

    for (const cls of expectedAnimatedClasses) {
      expect(css).toContain(cls);
      expect(reducedMotionBlock).toContain(cls);
    }
  });
});
