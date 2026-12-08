import { jsPDF } from 'jspdf';
import { ExportBodyScope, OrbitalSystemExportPayload } from './orbitalExport';
import { TransitLogEntry } from './transitEventLog';

export interface OrbitalPdfExportOptions {
  /** Optional PNG data URL captured from the 3D viewport (including projected 3D labels) */
  snapshotDataUrl?: string | null;
  /** Optional aspect ratio (width / height) of the captured snapshot */
  snapshotAspectRatio?: number;
  /** Optional transit & eclipse events to append as a summary table */
  transitEntries?: TransitLogEntry[];
  /** Optional formatter for simulation day timestamps in the transit table */
  formatEpochDate?: (simDays: number) => string;
}

export interface TransitLogPdfExportOptions {
  /** Optional PNG data URL captured from the 3D viewport (including projected 3D labels) */
  snapshotDataUrl?: string | null;
  /** Optional aspect ratio (width / height) of the captured snapshot */
  snapshotAspectRatio?: number;
  /** Active filter description shown in the report subtitle */
  filterSummary?: string;
}

/**
 * Sanitizes Unicode astronomical glyphs to clean WinAnsi / ASCII-safe text
 * so jsPDF standard Helvetica/Courier fonts never emit garbled characters.
 */
export function pdfSafeText(input: string | number | null | undefined): string {
  if (input === null || input === undefined) return '-';
  const superMap: Record<string, string> = {
    '⁰': '0',
    '¹': '1',
    '²': '2',
    '³': '3',
    '⁴': '4',
    '⁵': '5',
    '⁶': '6',
    '⁷': '7',
    '⁸': '8',
    '⁹': '9',
    '⁻': '-',
  };
  return String(input)
    .replace(/[⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (seq) => `^${seq.split('').map((c) => superMap[c] ?? '').join('')}`)
    .replace(/⊕/g, 'E')
    .replace(/☉/g, '_Sun')
    .replace(/Δ/g, 'd')
    .replace(/μ/g, 'mu')
    .replace(/°/g, ' deg')
    .replace(/×/g, 'x')
    .replace(/·/g, ' | ')
    .replace(/→/g, '->')
    .replace(/←/g, '<-')
    .replace(/[—–]/g, '-')
    .replace(/…/g, '...')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildOrbitalPdfFilename(
  systemId: string,
  epochLabel: string,
  focusedBodyId?: string | null,
  scope: ExportBodyScope = 'system'
): string {
  const safeSys = systemId.replace(/[^a-zA-Z0-9_-]/g, '-').toLowerCase();
  const safeEpoch = (epochLabel || 'snapshot').replace(/[^0-9A-Za-z_-]/g, '-');
  if (scope === 'focused' && focusedBodyId) {
    const safeBody = focusedBodyId.replace(/[^a-zA-Z0-9_-]/g, '-').toLowerCase();
    return `celestial-orrery-${safeSys}-${safeBody}-report-${safeEpoch}.pdf`;
  }
  return `celestial-orrery-${safeSys}-report-${safeEpoch}.pdf`;
}

export function buildTransitLogPdfFilename(systemId: string, epochLabel?: string): string {
  const safeSys = systemId.replace(/[^a-zA-Z0-9_-]/g, '-').toLowerCase();
  const safeEpoch = epochLabel
    ? `-${epochLabel.replace(/[^0-9A-Za-z_-]/g, '-')}`
    : '';
  return `celestial-orrery-transit-log-${safeSys}${safeEpoch}.pdf`;
}

function formatLightTimeShort(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0.0 s';
  if (sec < 60) return `${sec.toFixed(1)} s`;
  if (sec < 3600) return `${(sec / 60).toFixed(1)} min`;
  return `${(sec / 3600).toFixed(2)} hr`;
}

function formatCompactKm(km: number): string {
  if (!Number.isFinite(km)) return '-';
  if (km >= 1e9) return `${(km / 1e9).toFixed(2)}B km`;
  if (km >= 1e6) return `${(km / 1e6).toFixed(2)}M km`;
  if (km >= 1e3) return `${(km / 1e3).toFixed(1)}k km`;
  return `${km.toFixed(0)} km`;
}

interface PdfCursor {
  doc: jsPDF;
  y: number;
  pageWidth: number;
  pageHeight: number;
  margin: number;
  contentWidth: number;
}

function ensureSpace(cursor: PdfCursor, neededMm: number): void {
  const bottomLimit = cursor.pageHeight - 16;
  if (cursor.y + neededMm > bottomLimit) {
    cursor.doc.addPage();
    cursor.y = 16;
  }
}

function drawSectionHeading(cursor: PdfCursor, title: string, subtitle?: string): void {
  ensureSpace(cursor, 14);
  const { doc, margin, contentWidth } = cursor;
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(margin, cursor.y, contentWidth, 7.5, 1.5, 1.5, 'F');
  doc.setFillColor(56, 189, 248);
  doc.rect(margin, cursor.y, 2, 7.5, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(241, 245, 249);
  doc.text(pdfSafeText(title).toUpperCase(), margin + 4.5, cursor.y + 5.1);

  if (subtitle) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(pdfSafeText(subtitle), margin + contentWidth - 3, cursor.y + 5.0, { align: 'right' });
  }
  cursor.y += 10.5;
}

interface TableColumn {
  header: string;
  width: number;
  align?: 'left' | 'right';
}

function drawDataTable(
  cursor: PdfCursor,
  columns: TableColumn[],
  rows: string[][]
): void {
  const { doc, margin, contentWidth } = cursor;
  const headerH = 6.5;
  const rowH = 5.6;

  const paintHeader = () => {
    doc.setFillColor(226, 232, 240);
    doc.rect(margin, cursor.y, contentWidth, headerH, 'F');
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.2);
    doc.line(margin, cursor.y + headerH, margin + contentWidth, cursor.y + headerH);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(15, 23, 42);
    let x = margin;
    for (const col of columns) {
      const tx = col.align === 'right' ? x + col.width - 1.5 : x + 1.5;
      doc.text(pdfSafeText(col.header), tx, cursor.y + 4.4, {
        align: col.align ?? 'left',
      });
      x += col.width;
    }
    cursor.y += headerH;
  };

  ensureSpace(cursor, headerH + rowH * 2);
  paintHeader();

  for (let r = 0; r < rows.length; r++) {
    if (cursor.y + rowH > cursor.pageHeight - 16) {
      doc.addPage();
      cursor.y = 16;
      paintHeader();
    }

    if (r % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(margin, cursor.y, contentWidth, rowH, 'F');
    }

    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.15);
    doc.line(margin, cursor.y + rowH, margin + contentWidth, cursor.y + rowH);

    const row = rows[r];
    let x = margin;
    for (let c = 0; c < columns.length; c++) {
      const col = columns[c];
      const cellText = pdfSafeText(row[c] ?? '-');
      const maxChars = Math.max(4, Math.floor(col.width * 0.62));
      const clipped =
        cellText.length > maxChars ? `${cellText.slice(0, maxChars - 2)}..` : cellText;
      doc.setFont(c === 0 ? 'helvetica' : 'courier', c === 0 ? 'bold' : 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(c === 0 ? 15 : 30, c === 0 ? 23 : 41, c === 0 ? 42 : 59);
      const tx = col.align === 'right' ? x + col.width - 1.5 : x + 1.5;
      doc.text(clipped, tx, cursor.y + 3.9, { align: col.align ?? 'left' });
      x += col.width;
    }
    cursor.y += rowH;
  }

  cursor.y += 4.5;
}

function drawReportHeaderBanner(
  cursor: PdfCursor,
  title: string,
  subtitle: string,
  rightMetaLines: string[]
): void {
  const { doc, margin, contentWidth } = cursor;
  const bannerH = 24;

  doc.setFillColor(7, 11, 20);
  doc.roundedRect(margin, cursor.y, contentWidth, bannerH, 2.5, 2.5, 'F');
  doc.setFillColor(34, 211, 238);
  doc.rect(margin, cursor.y, 2.5, bannerH, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(56, 189, 248);
  doc.text('CELESTIAL-ORRERY // OBSERVATORY DATA REPORT', margin + 6, cursor.y + 6.2);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(248, 250, 252);
  doc.text(pdfSafeText(title), margin + 6, cursor.y + 13.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(148, 163, 184);
  doc.text(pdfSafeText(subtitle), margin + 6, cursor.y + 19.6);

  doc.setFont('courier', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(203, 213, 225);
  rightMetaLines.forEach((line, idx) => {
    doc.text(pdfSafeText(line), margin + contentWidth - 4.5, cursor.y + 7.2 + idx * 4.8, {
      align: 'right',
    });
  });

  cursor.y += bannerH + 5;
}

function embedSnapshotIfPresent(
  cursor: PdfCursor,
  snapshotDataUrl: string | null | undefined,
  snapshotAspectRatio: number | undefined,
  caption: string
): void {
  if (!snapshotDataUrl || !snapshotDataUrl.startsWith('data:image/')) return;
  const { doc, margin, contentWidth } = cursor;
  const aspect =
    snapshotAspectRatio && snapshotAspectRatio > 0.5 && snapshotAspectRatio < 3.5
      ? snapshotAspectRatio
      : 16 / 9;
  const imgW = contentWidth;
  const imgH = Math.min(82, Math.max(46, imgW / aspect));

  ensureSpace(cursor, imgH + 10);
  doc.setFillColor(5, 7, 13);
  doc.roundedRect(margin, cursor.y, imgW, imgH, 2, 2, 'F');

  try {
    const format = snapshotDataUrl.includes('image/jpeg') ? 'JPEG' : 'PNG';
    doc.addImage(snapshotDataUrl, format, margin + 0.5, cursor.y + 0.5, imgW - 1, imgH - 1);
  } catch {
    // Gracefully skip image embedding if jsPDF rejects a non-standard image payload
    return;
  }

  doc.setDrawColor(51, 65, 85);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, cursor.y, imgW, imgH, 2, 2, 'S');
  cursor.y += imgH + 3.5;

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.3);
  doc.setTextColor(100, 116, 139);
  doc.text(pdfSafeText(caption), margin, cursor.y);
  cursor.y += 5;
}

function stampPageFooters(doc: jsPDF, generatedUtc: string): void {
  const totalPages = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;

  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.2);
    doc.line(margin, pageHeight - 11.5, pageWidth - margin, pageHeight - 11.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text(
      pdfSafeText(`Celestial-Orrery Keplerian Ephemeris Export | Generated ${generatedUtc}`),
      margin,
      pageHeight - 7.5
    );
    doc.setFont('courier', 'normal');
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - margin, pageHeight - 7.5, {
      align: 'right',
    });
  }
}

/**
 * Generates a structured multi-section PDF telemetry & Keplerian orbital report
 * for the active star system and current simulation epoch.
 */
export function generateOrbitalSystemPdfDoc(
  payload: OrbitalSystemExportPayload,
  options: OrbitalPdfExportOptions = {}
): jsPDF {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const cursor: PdfCursor = {
    doc,
    y: 14,
    pageWidth,
    pageHeight,
    margin,
    contentWidth: pageWidth - margin * 2,
  };

  const epochLabel = payload.simulation.epochUtc
    ? payload.simulation.epochUtc.slice(0, 19).replace('T', ' ') + ' UTC'
    : `J2000 + ${payload.simulation.epochSimDaysJ2000.toFixed(2)} d`;

  const scopeLabel =
    payload.simulation.exportScope === 'focused' && payload.bodies.length === 1
      ? `Focused World: ${payload.bodies[0].name}`
      : `Full System (${payload.bodies.length} worlds)`;

  drawReportHeaderBanner(
    cursor,
    payload.system.name,
    `${payload.system.constellation} | ${payload.system.distanceLightYears.toFixed(2)} ly | ${scopeLabel}`,
    [
      `Epoch: ${epochLabel}`,
      `JD: ${payload.simulation.julianDate.toFixed(3)}`,
      `Rate: ${payload.simulation.effectiveTimeScaleDaysPerSec.toFixed(2)} d/s`,
    ]
  );

  embedSnapshotIfPresent(
    cursor,
    options.snapshotDataUrl,
    options.snapshotAspectRatio,
    `Captured 3D observatory viewport with projected celestial labels at ${epochLabel}.`
  );

  // 1. Host Star & System Architecture Summary
  drawSectionHeading(cursor, 'Host Star & System Parameters', payload.star.designation);
  ensureSpace(cursor, 24);
  const summaryRows: Array<[string, string, string, string]> = [
    [
      'Host Star',
      `${payload.star.name} (${payload.star.spectralOrClass})`,
      'Habitable Zone',
      `${payload.system.habitableZoneAU[0].toFixed(3)} - ${payload.system.habitableZoneAU[1].toFixed(3)} AU`,
    ],
    [
      'Stellar Mass / Temp',
      `${payload.star.massSolar.toFixed(3)} M_Sun | ${Math.round(payload.star.meanTempK)} K`,
      'Luminosity',
      `${payload.system.starLuminositySolar.toFixed(4)} L_Sun`,
    ],
    [
      'Stellar Radius / g',
      `${formatCompactKm(payload.star.radiusKm)} | ${payload.star.gravityG.toFixed(1)} g`,
      'Heliopause / Shock',
      `${payload.system.heliosphereAU.heliopauseAU.toFixed(1)} / ${payload.system.heliosphereAU.terminationShockAU.toFixed(1)} AU`,
    ],
    [
      'Galactic Hill Radius',
      `${payload.star.galacticHillRadiusAU.toLocaleString('en-US')} AU`,
      'Fluid Roche Limit',
      formatCompactKm(payload.star.fluidRocheLimitKm),
    ],
  ];

  const halfW = cursor.contentWidth / 2;
  for (let i = 0; i < summaryRows.length; i++) {
    const [k1, v1, k2, v2] = summaryRows[i];
    if (i % 2 === 0) {
      doc.setFillColor(248, 250, 252);
      doc.rect(margin, cursor.y, cursor.contentWidth, 5.8, 'F');
    }
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.15);
    doc.line(margin, cursor.y + 5.8, margin + cursor.contentWidth, cursor.y + 5.8);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    doc.setTextColor(71, 85, 105);
    doc.text(pdfSafeText(k1), margin + 2, cursor.y + 4.0);
    doc.text(pdfSafeText(k2), margin + halfW + 2, cursor.y + 4.0);

    doc.setFont('courier', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text(pdfSafeText(v1), margin + 35, cursor.y + 4.0);
    doc.text(pdfSafeText(v2), margin + halfW + 35, cursor.y + 4.0);
    cursor.y += 5.8;
  }
  cursor.y += 5;

  // 2. Keplerian Orbital Elements Table
  drawSectionHeading(
    cursor,
    'Keplerian Orbital Elements',
    `${payload.bodies.length} exported bod${payload.bodies.length === 1 ? 'y' : 'ies'}`
  );
  drawDataTable(
    cursor,
    [
      { header: 'Body', width: 28 },
      { header: 'a (AU)', width: 17, align: 'right' },
      { header: 'Ecc (e)', width: 15, align: 'right' },
      { header: 'Inc (deg)', width: 16, align: 'right' },
      { header: 'Period (d)', width: 22, align: 'right' },
      { header: 'Peri (AU)', width: 18, align: 'right' },
      { header: 'Apo (AU)', width: 18, align: 'right' },
      { header: 'Mean v', width: 18, align: 'right' },
      { header: 'Mass (ME)', width: 18, align: 'right' },
      { header: 'HZ', width: 12, align: 'right' },
    ],
    payload.bodies.map((b) => [
      b.name,
      b.keplerianElements.semiMajorAxisAU.toFixed(3),
      b.keplerianElements.eccentricity.toFixed(4),
      b.keplerianElements.inclinationDeg.toFixed(2),
      b.keplerianElements.orbitalPeriodDays < 10
        ? b.keplerianElements.orbitalPeriodDays.toFixed(2)
        : b.keplerianElements.orbitalPeriodDays.toFixed(1),
      b.keplerianElements.periapsisAU.toFixed(3),
      b.keplerianElements.apoapsisAU.toFixed(3),
      `${b.keplerianElements.meanOrbitalSpeedKmS.toFixed(1)}`,
      b.physical.massEarth >= 100
        ? b.physical.massEarth.toFixed(0)
        : b.physical.massEarth.toFixed(2),
      b.inHabitableZone ? 'Yes' : '-',
    ])
  );

  // 3. Live Instantaneous Telemetry & State Vectors
  drawSectionHeading(
    cursor,
    'Instantaneous Ephemeris & Heliocentric State Vectors',
    `Epoch ${epochLabel}`
  );
  drawDataTable(
    cursor,
    [
      { header: 'Body', width: 26 },
      { header: 'True Anom', width: 18, align: 'right' },
      { header: 'Dist (AU)', width: 18, align: 'right' },
      { header: 'Speed km/s', width: 19, align: 'right' },
      { header: 'Light Time', width: 18, align: 'right' },
      { header: 'Hill Radius', width: 23, align: 'right' },
      { header: 'Pos (X, Y, Z) AU', width: 60, align: 'right' },
    ],
    payload.bodies.map((b) => {
      const t = b.instantaneousTelemetry;
      const p = t.positionPhysicalAU;
      return [
        b.name,
        `${t.trueAnomalyDeg.toFixed(1)} deg`,
        t.heliocentricDistanceAU.toFixed(4),
        t.orbitalSpeedKmS.toFixed(2),
        formatLightTimeShort(t.lightTravelTimeSec),
        formatCompactKm(t.gravitationalZones.hillRadiusKm),
        `(${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)})`,
      ];
    })
  );

  // 4. Mean-Motion Resonances (when included)
  if (payload.resonances && payload.resonances.length > 0) {
    drawSectionHeading(
      cursor,
      'Detected Mean-Motion Orbital Resonances',
      `${payload.resonances.length} harmonic pair${payload.resonances.length === 1 ? '' : 's'}`
    );
    drawDataTable(
      cursor,
      [
        { header: 'Inner World', width: 38 },
        { header: 'Outer World', width: 38 },
        { header: 'Ratio (p:q)', width: 26, align: 'right' },
        { header: 'Actual Ratio', width: 28, align: 'right' },
        { header: 'Deviation', width: 26, align: 'right' },
        { header: 'Adjacent', width: 26, align: 'right' },
      ],
      payload.resonances.map((res) => [
        res.innerBodyName,
        res.outerBodyName,
        res.ratioLabel,
        res.actualPeriodRatio.toFixed(4),
        `${res.deviationPct.toFixed(2)}%`,
        res.isAdjacent ? 'Adjacent' : 'Harmonic',
      ])
    );
  }

  // 5. CR3BP Lagrange Points & Halo Orbits (when included)
  if (payload.lagrangeAndHalo) {
    const lh = payload.lagrangeAndHalo;
    drawSectionHeading(
      cursor,
      'CR3BP Lagrange Points & Halo Orbit Mechanics',
      `${lh.primaryBodyName} - ${lh.secondaryBodyName}`
    );
    drawDataTable(
      cursor,
      [
        { header: 'Equilibrium', width: 34 },
        { header: 'Jacobi C', width: 26, align: 'right' },
        { header: 'Halo Period (d)', width: 30, align: 'right' },
        { header: 'Az Amp (km)', width: 30, align: 'right' },
        { header: 'Char. v (m/s)', width: 30, align: 'right' },
        { header: 'Station-Keep', width: 32, align: 'right' },
      ],
      [
        [
          'L1 (Inner Collinear)',
          lh.jacobiConstants.L1.toFixed(5),
          lh.haloOrbits.L1.periodDays.toFixed(1),
          formatCompactKm(lh.haloOrbits.L1.azAmplitudeKm),
          lh.haloOrbits.L1.characteristicSpeedMs.toFixed(1),
          `${lh.haloOrbits.L1.stationKeepingMsYr.toFixed(1)} m/s/yr`,
        ],
        [
          'L2 (Outer Collinear)',
          lh.jacobiConstants.L2.toFixed(5),
          lh.haloOrbits.L2.periodDays.toFixed(1),
          formatCompactKm(lh.haloOrbits.L2.azAmplitudeKm),
          lh.haloOrbits.L2.characteristicSpeedMs.toFixed(1),
          `${lh.haloOrbits.L2.stationKeepingMsYr.toFixed(1)} m/s/yr`,
        ],
        [
          'L3 (Opposite Star)',
          lh.jacobiConstants.L3.toFixed(5),
          lh.haloOrbits.L3.periodDays.toFixed(1),
          formatCompactKm(lh.haloOrbits.L3.azAmplitudeKm),
          lh.haloOrbits.L3.characteristicSpeedMs.toFixed(1),
          `${lh.haloOrbits.L3.stationKeepingMsYr.toFixed(1)} m/s/yr`,
        ],
        [
          'L4 / L5 (Trojans)',
          lh.jacobiConstants.L4_L5.toFixed(5),
          lh.isL4L5LinearlyStable ? 'Linearly Stable' : 'Unstable',
          '-',
          '-',
          `mu = ${lh.massRatioMu.toExponential(2)}`,
        ],
      ]
    );
  }

  // 6. Natural Satellites (Moons)
  const moonRows: string[][] = [];
  for (const body of payload.bodies) {
    if (!body.moons || body.moons.length === 0) continue;
    for (const moon of body.moons) {
      moonRows.push([
        body.name,
        moon.name,
        `${moon.orbitalPeriodDays.toFixed(2)} d${moon.retrogradeOrbit ? ' (R)' : ''}`,
        `${moon.inclinationDeg.toFixed(1)} deg`,
        `${moon.instantaneousPhaseDeg.toFixed(1)} deg`,
        formatCompactKm(moon.hillRadiusKm),
        formatCompactKm(moon.fluidRocheLimitKm),
      ]);
    }
  }
  if (moonRows.length > 0) {
    drawSectionHeading(
      cursor,
      'Natural Satellites (Moons)',
      `${moonRows.length} tracked satellite${moonRows.length === 1 ? '' : 's'}`
    );
    drawDataTable(
      cursor,
      [
        { header: 'Parent', width: 26 },
        { header: 'Satellite', width: 30 },
        { header: 'Period', width: 26, align: 'right' },
        { header: 'Inclination', width: 22, align: 'right' },
        { header: 'Phase', width: 22, align: 'right' },
        { header: 'Hill Radius', width: 28, align: 'right' },
        { header: 'Roche Limit', width: 28, align: 'right' },
      ],
      moonRows
    );
  }

  // 7. Optional Transit & Eclipse Summary (if passed in)
  if (options.transitEntries && options.transitEntries.length > 0) {
    const topEvents = options.transitEntries.slice(0, 15);
    drawSectionHeading(
      cursor,
      'Recent & Upcoming Transits / Eclipses',
      `Showing ${topEvents.length} of ${options.transitEntries.length} events`
    );
    drawDataTable(
      cursor,
      [
        { header: 'Source', width: 20 },
        { header: 'Event', width: 32 },
        { header: 'Bodies', width: 42 },
        { header: 'Epoch (UTC)', width: 32 },
        { header: 'Impact b', width: 16, align: 'right' },
        { header: 'Depth / Phase', width: 22, align: 'right' },
        { header: 'Duration', width: 18, align: 'right' },
      ],
      topEvents.map((e) => [
        e.source === 'observed' ? 'Observed' : 'Predicted',
        e.label,
        e.title,
        options.formatEpochDate ? options.formatEpochDate(e.simDays) : `Day ${e.simDays.toFixed(1)}`,
        e.impactParam !== undefined ? e.impactParam.toFixed(2) : '-',
        e.depthOrPhase,
        e.durationLabel,
      ])
    );
  }

  stampPageFooters(doc, payload.exportedAtUtc.slice(0, 19).replace('T', ' ') + ' UTC');
  return doc;
}

/**
 * Generates a dedicated PDF report for the Transit & Eclipse Event Log.
 */
export function generateTransitEventLogPdfDoc(
  systemName: string,
  entries: TransitLogEntry[],
  formatEpochDate: (simDays: number) => string,
  options: TransitLogPdfExportOptions = {}
): jsPDF {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const cursor: PdfCursor = {
    doc,
    y: 14,
    pageWidth,
    pageHeight,
    margin,
    contentWidth: pageWidth - margin * 2,
  };

  const generatedUtc = new Date().toISOString().slice(0, 19).replace('T', ' ') + ' UTC';
  const observedCount = entries.filter((e) => e.source === 'observed').length;
  const predictedCount = entries.length - observedCount;

  drawReportHeaderBanner(
    cursor,
    `${systemName} - Transit & Eclipse Log`,
    options.filterSummary || 'Keplerian ephemeris predictions and live-captured playback detections',
    [
      `Events: ${entries.length}`,
      `Observed: ${observedCount} | Pred: ${predictedCount}`,
      `UTC: ${generatedUtc.slice(0, 16)}`,
    ]
  );

  embedSnapshotIfPresent(
    cursor,
    options.snapshotDataUrl,
    options.snapshotAspectRatio,
    `3D viewport snapshot with celestial labels captured at report generation (${generatedUtc}).`
  );

  drawSectionHeading(
    cursor,
    'Transit & Eclipse Event Ephemeris Table',
    `${entries.length} logged event${entries.length === 1 ? '' : 's'}`
  );

  if (entries.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    doc.text('No transit or eclipse events matched the current filter.', margin + 2, cursor.y + 4);
  } else {
    drawDataTable(
      cursor,
      [
        { header: 'Source', width: 20 },
        { header: 'Event', width: 32 },
        { header: 'Bodies', width: 42 },
        { header: 'Epoch (UTC)', width: 32 },
        { header: 'Impact b', width: 16, align: 'right' },
        { header: 'Depth / Phase', width: 22, align: 'right' },
        { header: 'Duration', width: 18, align: 'right' },
      ],
      entries.map((entry) => [
        entry.source === 'observed' ? 'Observed' : 'Predicted',
        entry.label,
        entry.title,
        formatEpochDate(entry.simDays) || `Day ${entry.simDays.toFixed(1)}`,
        entry.impactParam !== undefined ? entry.impactParam.toFixed(2) : '-',
        entry.depthOrPhase,
        entry.durationLabel,
      ])
    );
  }

  stampPageFooters(doc, generatedUtc);
  return doc;
}

/**
 * Triggers a client-side PDF download for the Keplerian orbital report.
 */
export function triggerOrbitalPdfDownload(
  payload: OrbitalSystemExportPayload,
  filename: string,
  options: OrbitalPdfExportOptions = {}
): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return false;
  }
  try {
    const doc = generateOrbitalSystemPdfDoc(payload, options);
    doc.save(filename);
    return true;
  } catch {
    return false;
  }
}

/**
 * Triggers a client-side PDF download for the Transit & Eclipse Event Log.
 */
export function triggerTransitEventLogPdfDownload(
  systemName: string,
  systemId: string,
  entries: TransitLogEntry[],
  formatEpochDate: (simDays: number) => string,
  options: TransitLogPdfExportOptions = {}
): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return false;
  }
  try {
    const doc = generateTransitEventLogPdfDoc(systemName, entries, formatEpochDate, options);
    doc.save(buildTransitLogPdfFilename(systemId));
    return true;
  } catch {
    return false;
  }
}
