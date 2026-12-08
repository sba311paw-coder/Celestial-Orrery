import { describe, expect, it } from 'vitest';
import {
  AUTO_TRANSITION_DWELL_PRESETS_SEC,
  buildOrbitalTransitionSequence,
  computeWaypointDwellMs,
  stepOrbitalTransitionIndex,
} from '../orbitalAutoTransition';
import { buildOrbitalSystemExportPayload } from '../orbitalExport';
import {
  buildOrbitalPdfFilename,
  buildTransitLogPdfFilename,
  generateOrbitalSystemPdfDoc,
  generateTransitEventLogPdfDoc,
  pdfSafeText,
} from '../orbitalPdfExport';
import { STAR_SYSTEMS } from '../systems';
import { buildPredictedTransitLog } from '../transitEventLog';
import { parseVoiceCommand } from '../voiceCommands';

describe('Auto-Animate Orbital Transitions planner', () => {
  it('builds an ordered Isometric Overview -> Host Star -> outward planets -> Top-Down Ecliptic sequence', () => {
    const solar = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
    const seq = buildOrbitalTransitionSequence(solar);

    // 2 overview stops + 1 star + all planets
    expect(seq.length).toBe(solar.planets.length + 3);
    expect(seq[0].bodyId).toBeNull();
    expect(seq[0].cameraMode).toBe('isometric');
    expect(seq[1].bodyId).toBe(solar.star.id);
    expect(seq[1].cameraMode).toBe('system-follow');
    expect(seq[seq.length - 1].bodyId).toBeNull();
    expect(seq[seq.length - 1].cameraMode).toBe('top-down');

    // Planets should be ordered outward by semi-major axis (Mercury first)
    expect(seq[2].bodyId).toBe('mercury');
    const earthWp = seq.find((wp) => wp.bodyId === 'earth');
    expect(earthWp).toBeDefined();
    expect(earthWp!.dwellFactor).toBeGreaterThan(1.0);
  });

  it('wraps waypoint indices smoothly forward and backward', () => {
    expect(stepOrbitalTransitionIndex(0, 10, 1)).toBe(1);
    expect(stepOrbitalTransitionIndex(9, 10, 1)).toBe(0);
    expect(stepOrbitalTransitionIndex(0, 10, -1)).toBe(9);
    expect(stepOrbitalTransitionIndex(3, 10, -1)).toBe(2);
    expect(stepOrbitalTransitionIndex(0, 0, 1)).toBe(0);
  });

  it('computes clamped dwell durations respecting preset intervals and waypoint dwell factors', () => {
    const trappist = STAR_SYSTEMS.find((s) => s.id === 'trappist1')!;
    const seq = buildOrbitalTransitionSequence(trappist);
    expect(AUTO_TRANSITION_DWELL_PRESETS_SEC).toEqual([5, 8, 12]);
    const overviewMs = computeWaypointDwellMs(8, seq[0]);
    expect(overviewMs).toBe(8000);
    const starMs = computeWaypointDwellMs(8, seq[1]);
    expect(starMs).toBe(Math.round(8 * 0.85 * 1000));
  });
});

describe('PDF data export engine', () => {
  it('sanitizes astronomical Unicode symbols into ASCII/WinAnsi-safe PDF text', () => {
    expect(pdfSafeText('4.30 × 10⁶ M☉ · Δv → 12.5° — M⊕')).toBe('4.30 x 10^6 M_Sun | dv -> 12.5 deg - ME');
    expect(pdfSafeText(null)).toBe('-');
  });

  it('builds sanitized PDF filenames for orbital and transit reports', () => {
    expect(buildOrbitalPdfFilename('solar', '2028-12-30', null, 'system')).toBe(
      'celestial-orrery-solar-report-2028-12-30.pdf'
    );
    expect(buildOrbitalPdfFilename('solar', '2028-12-30', 'saturn', 'focused')).toBe(
      'celestial-orrery-solar-saturn-report-2028-12-30.pdf'
    );
    expect(buildTransitLogPdfFilename('trappist1', '2028-12-30')).toBe(
      'celestial-orrery-transit-log-trappist1-2028-12-30.pdf'
    );
  });

  it('generates a valid multi-section Keplerian orbital PDF document', () => {
    const solar = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
    const payload = buildOrbitalSystemExportPayload({
      system: solar,
      simDays: 9836,
      isPlaying: true,
      targetTimeScaleDaysPerSec: 1,
      effectiveTimeScaleDaysPerSec: 1,
      focusedBodyId: 'earth',
      focusedMoonId: null,
      options: { pathSamplesPerOrbit: 36 },
    });
    const transits = buildPredictedTransitLog(solar, 9836, 6);
    const doc = generateOrbitalSystemPdfDoc(payload, {
      transitEntries: transits,
      formatEpochDate: (d) => `Day ${d.toFixed(1)}`,
    });

    const pdfString = doc.output('datauristring');
    expect(pdfString.startsWith('data:application/pdf')).toBe(true);
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(1);
    const raw = doc.output();
    expect(raw.startsWith('%PDF-')).toBe(true);
    expect(raw.length).toBeGreaterThan(2000);
  });

  it('generates a valid Transit & Eclipse Event Log PDF document', () => {
    const trappist = STAR_SYSTEMS.find((s) => s.id === 'trappist1')!;
    const entries = buildPredictedTransitLog(trappist, 0, 12);
    const doc = generateTransitEventLogPdfDoc(
      trappist.name,
      entries,
      (d) => `J2000+${d.toFixed(1)}d`,
      { filterSummary: 'Filter: ALL | Scope: All Worlds' }
    );
    const raw = doc.output();
    expect(raw.startsWith('%PDF-')).toBe(true);
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(1);
  });
});

describe('Voice commands for Auto Orbit transitions and PDF export', () => {
  it('parses auto-animate orbital transition start/stop phrases', () => {
    const startRes = parseVoiceCommand('Auto animate orbital transitions');
    expect(startRes.matched).toBe(true);
    if (startRes.matched) {
      expect(startRes.action).toEqual({ type: 'toggle-auto-transitions', enabled: undefined });
    }

    const stopRes = parseVoiceCommand('Stop auto orbit');
    expect(stopRes.matched).toBe(true);
    if (stopRes.matched) {
      expect(stopRes.action).toEqual({ type: 'toggle-auto-transitions', enabled: false });
    }
  });

  it('parses PDF data export voice commands', () => {
    const pdfRes = parseVoiceCommand('Export PDF');
    expect(pdfRes.matched).toBe(true);
    if (pdfRes.matched) {
      expect(pdfRes.action).toEqual({ type: 'export-pdf' });
    }

    const reportRes = parseVoiceCommand('Download PDF report');
    expect(reportRes.matched).toBe(true);
    if (reportRes.matched) {
      expect(reportRes.action).toEqual({ type: 'export-pdf' });
    }
  });
});
