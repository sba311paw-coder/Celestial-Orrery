import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  auToKm,
  auToLunarDistances,
  CloseApproachRecord,
  convertAuDistance,
  estimateDiameterKmFromH,
  filterCloseApproaches,
  formatApproachDiameter,
  formatDistanceKmReadable,
  formatLunarDistanceLabel,
  isCloseApproachesDataStale,
  jdTdbToUtcIso,
  NEO_AU_KM,
  NEO_LUNAR_DISTANCE_KM,
  sortCloseApproaches,
  utcIsoToSimDays,
} from '../closeApproaches';
import { IMAGE_AND_DATA_CREDITS } from '../imageAndDataCredits';
import {
  buildCloseApproachesDocument,
  parseCadPayload,
  parseSentryPayload,
  writeCloseApproachesFile,
} from '../../../scripts/build-close-approaches.mjs';

const SAMPLE_CAD_PAYLOAD = {
  signature: {
    source: 'NASA/JPL SBDB Close Approach Data API',
    version: '1.5',
  },
  count: 3,
  fields: [
    'des',
    'orbit_id',
    'jd',
    'cd',
    'dist',
    'dist_min',
    'dist_max',
    'v_rel',
    'v_inf',
    't_sigma_f',
    'h',
    'diameter',
    'diameter_sigma',
    'fullname',
  ],
  data: [
    [
      '99942',
      '206',
      '2461401.154861111',
      '2026-Dec-26 15:43',
      '0.0105616',
      '0.0105000',
      '0.0106200',
      '8.912',
      '8.810',
      '< 00:01',
      '19.7',
      '0.34',
      '0.04',
      '   99942 Apophis (2004 MN4)',
    ],
    [
      '2024 XY1',
      '12',
      '2461395.154861111',
      '2026-Dec-20 15:43',
      '0.0051391',
      '0.0051000',
      '0.0052000',
      '11.45',
      '11.30',
      '00:04',
      '25.6',
      null,
      null,
      '         (2024 XY1)',
    ],
    [
      '2026 PAST1',
      '5',
      '2461384.500800741',
      '2026-Dec-10 00:01',
      '0.0256956',
      '0.0256000',
      '0.0258000',
      '6.2',
      '6.1',
      '00:02',
      '26.0',
      null,
      null,
      '         (2026 PAST1)',
    ],
  ],
};

function makeSampleSentryPayload() {
  const data = [
    {
      des: '2024 XY1',
      fullname: '(2024 XY1)',
      id: 'bK24X01Y',
      h: '25.6',
      diameter: '0.028',
      ip: '1.2e-5',
      ps_cum: '-4.85',
      ps_max: '-5.02',
      ts_max: '0',
      n_imp: '4',
      range: '2071-2099',
      last_obs: '2026-12-01',
      v_inf: '11.3',
    },
  ];
  // Add 25 additional synthetic Sentry objects to verify top-20 retention + matched inclusion
  for (let i = 1; i <= 25; i += 1) {
    data.push({
      des: `2000 S${i}`,
      fullname: `(2000 S${i})`,
      id: `bK00S${String(i).padStart(2, '0')}`,
      h: '20.0',
      diameter: '0.30',
      ip: '1e-6',
      ps_cum: (-1.0 - i * 0.15).toFixed(2),
      ps_max: (-1.2 - i * 0.15).toFixed(2),
      ts_max: '0',
      n_imp: String(i),
      range: '2050-2110',
      last_obs: '2024-05-01',
      v_inf: '14.0',
    });
  }
  return {
    signature: {
      version: '2.0',
      source: 'NASA/JPL Sentry Data API',
    },
    count: data.length,
    data,
  };
}

describe('NASA/JPL Close Approach Data (CAD) & Sentry pipeline', () => {
  it('parses CAD rows with measured diameter and without diameter (H estimate)', () => {
    const parsed = parseCadPayload(SAMPLE_CAD_PAYLOAD);
    expect(parsed.version).toBe('1.5');
    expect(parsed.count).toBe(3);

    const apophis = parsed.rows[0];
    expect(apophis.designation).toBe('99942');
    expect(apophis.fullname).toBe('99942 Apophis (2004 MN4)');
    expect(apophis.diameter).toEqual({ km: 0.34, sigmaKm: 0.04, estimated: false });
    expect(formatApproachDiameter(apophis.diameter)).toBe('340 m');

    const xy1 = parsed.rows[1];
    expect(xy1.designation).toBe('2024 XY1');
    expect(xy1.fullname).toBe('(2024 XY1)');
    expect(xy1.diameter).not.toBeNull();
    expect(xy1.diameter!.estimated).toBe(true);
    if (xy1.diameter && xy1.diameter.estimated) {
      expect(xy1.diameter.minKm).toBeCloseTo(0.02016, 4);
      expect(xy1.diameter.maxKm).toBeCloseTo(0.04509, 4);
    }
    expect(formatApproachDiameter(xy1.diameter)).toBe('20 to 45 m (estimated)');
  });

  it('converts TDB Julian Dates to UTC and converts AU to km and lunar distances accurately', () => {
    // 2026-12-10T00:00:00Z has JD(UTC) = 2461384.5 -> JD(TDB) = 2461384.5 + 69.184 / 86400
    const jdTdb = 2461384.5 + 69.184 / 86_400;
    expect(jdTdbToUtcIso(jdTdb)).toBe('2026-12-10T00:00:00Z');
    expect(utcIsoToSimDays('2000-01-01T12:00:00Z')).toBeCloseTo(0, 10);

    // 1 AU exact km & LD conversion
    expect(auToKm(1)).toBeCloseTo(NEO_AU_KM, 6);
    expect(auToLunarDistances(1)).toBeCloseTo(NEO_AU_KM / NEO_LUNAR_DISTANCE_KM, 6);

    // 1 lunar distance in AU -> exactly 384,400 km and 1.000 LD
    const oneLdAu = NEO_LUNAR_DISTANCE_KM / NEO_AU_KM;
    const conv = convertAuDistance(oneLdAu);
    expect(conv.km).toBe(384_400);
    expect(conv.ld).toBeCloseTo(1.0, 3);
    expect(formatLunarDistanceLabel(4.11)).toBe('4.1 lunar distances');
    expect(formatDistanceKmReadable(1_580_000)).toBe('1.58 million km');
  });

  it('estimates asteroid diameter range from H using geometric albedos 0.25 to 0.05', () => {
    const estH26 = estimateDiameterKmFromH(26.0);
    expect(estH26).not.toBeNull();
    // D = (1329 / sqrt(p_v)) * 10^(-0.2 * 26)
    const expectedMin = (1329 / Math.sqrt(0.25)) * Math.pow(10, -5.2);
    const expectedMax = (1329 / Math.sqrt(0.05)) * Math.pow(10, -5.2);
    expect(estH26!.minKm).toBeCloseTo(expectedMin, 5);
    expect(estH26!.maxKm).toBeCloseTo(expectedMax, 5);
    expect(estH26!.maxKm / estH26!.minKm).toBeCloseTo(Math.sqrt(5), 3);
    expect(estimateDiameterKmFromH(null)).toBeNull();
  });

  it('matches Sentry entries onto approaches and keeps only matches plus top 20 by cumulative Palermo', () => {
    const sentryPayload = makeSampleSentryPayload();
    const doc = buildCloseApproachesDocument(SAMPLE_CAD_PAYLOAD, sentryPayload, {
      generatedAt: '2026-12-13T06:17:00Z',
      dateMin: '2026-12-06',
      dateMax: '2027-02-11',
    });

    expect(doc.counts.approaches).toBe(3);
    expect(doc.counts.approachesOnSentry).toBe(1);
    // 2024 XY1 has ps_cum = -4.85 (outside top 20 of synthetic entries), so watchlist = 20 top + 1 matched = 21
    expect(doc.counts.sentryWatchlist).toBe(21);
    expect(doc.counts.sentryCatalogTotal).toBe(26);

    const matchedRow = doc.approaches.find((r: CloseApproachRecord) => r.designation === '2024 XY1');
    expect(matchedRow).toBeDefined();
    expect(matchedRow.sentry).not.toBeNull();
    expect(matchedRow.sentry.palermoCumulative).toBe(-4.85);
    expect(matchedRow.sentry.torinoMax).toBe(0);

    const unmatchedRow = doc.approaches.find((r: CloseApproachRecord) => r.designation === '99942');
    expect(unmatchedRow.sentry).toBeNull();

    // Verify top Sentry watchlist is sorted descending by cumulative Palermo
    for (let i = 1; i < doc.sentryWatchlist.length; i += 1) {
      expect(doc.sentryWatchlist[i - 1].palermoCumulative).toBeGreaterThanOrEqual(
        doc.sentryWatchlist[i].palermoCumulative
      );
    }
  });

  it('evaluates the 3-day stale-data rule accurately', () => {
    const now = new Date('2026-12-13T12:00:00Z');
    expect(isCloseApproachesDataStale('2026-12-13T06:17:00Z', now)).toBe(false);
    expect(isCloseApproachesDataStale('2026-12-10T12:00:00Z', now)).toBe(false); // exactly 3.0 days
    expect(isCloseApproachesDataStale('2026-12-10T11:59:00Z', now)).toBe(true); // > 3 days
    expect(isCloseApproachesDataStale('2026-12-07T06:17:00Z', now)).toBe(true); // 6+ days
    expect(isCloseApproachesDataStale('invalid-date', now)).toBe(true);
  });

  it('filters by Next 7 days / Next 60 days / Past 7 days and sorts by date or distance', () => {
    const doc = buildCloseApproachesDocument(SAMPLE_CAD_PAYLOAD, makeSampleSentryPayload(), {
      generatedAt: '2026-12-13T06:17:00Z',
    });
    const now = new Date('2026-12-14T00:00:00Z');
    const approaches = doc.approaches as CloseApproachRecord[];

    const next7 = filterCloseApproaches(approaches, 'next-7', now);
    expect(next7.map((a) => a.designation)).toEqual(['2024 XY1']);

    const next60 = filterCloseApproaches(approaches, 'next-60', now);
    expect(next60.map((a) => a.designation)).toEqual(['2024 XY1', '99942']);

    const past7 = filterCloseApproaches(approaches, 'past-7', now);
    expect(past7.map((a) => a.designation)).toEqual(['2026 PAST1']);

    const byDate = sortCloseApproaches(approaches, 'date');
    expect(byDate.map((a) => a.designation)).toEqual(['2026 PAST1', '2024 XY1', '99942']);

    const byDist = sortCloseApproaches(approaches, 'distance');
    expect(byDist.map((a) => a.designation)).toEqual(['2024 XY1', '99942', '2026 PAST1']);
  });

  it('refuses to write or overwrite output when API version differs or payload is malformed', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'neo-ca-test-'));
    const outPath = path.join(tmpDir, 'close-approaches.json');
    const sentinel = '{"existing":"keep-intact"}\n';
    fs.writeFileSync(outPath, sentinel, 'utf8');

    try {
      // Wrong CAD version
      const badCadVersion = {
        ...SAMPLE_CAD_PAYLOAD,
        signature: { ...SAMPLE_CAD_PAYLOAD.signature, version: '2.0' },
      };
      expect(() =>
        writeCloseApproachesFile(outPath, badCadVersion, makeSampleSentryPayload())
      ).toThrow(/CAD API version mismatch/i);
      expect(fs.readFileSync(outPath, 'utf8')).toBe(sentinel);

      // Wrong Sentry version
      const badSentryVersion = {
        ...makeSampleSentryPayload(),
        signature: { source: 'NASA/JPL Sentry Data API', version: '1.1' },
      };
      expect(() =>
        writeCloseApproachesFile(outPath, SAMPLE_CAD_PAYLOAD, badSentryVersion)
      ).toThrow(/Sentry API version mismatch/i);
      expect(fs.readFileSync(outPath, 'utf8')).toBe(sentinel);

      // Malformed CAD payload (missing required field)
      const missingFieldCad = {
        ...SAMPLE_CAD_PAYLOAD,
        fields: ['des', 'jd', 'cd'],
      };
      expect(() => parseCadPayload(missingFieldCad)).toThrow(/missing required field/i);
      expect(() =>
        writeCloseApproachesFile(outPath, missingFieldCad, makeSampleSentryPayload())
      ).toThrow(/missing required field/i);
      expect(fs.readFileSync(outPath, 'utf8')).toBe(sentinel);

      // Malformed Sentry payload (non-array data)
      expect(() =>
        parseSentryPayload({ signature: { version: '2.0' }, count: 1, data: 'broken' })
      ).toThrow(/missing required "data" array/i);

      // Valid payloads succeed and replace the file cleanly
      const written = writeCloseApproachesFile(
        outPath,
        SAMPLE_CAD_PAYLOAD,
        makeSampleSentryPayload()
      );
      expect(written.bytes).toBeGreaterThan(200);
      const parsedOut = JSON.parse(fs.readFileSync(outPath, 'utf8'));
      expect(parsedOut.counts.approaches).toBe(3);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('ships valid precomputed public/data/neo/close-approaches.json under 200 KB and CNEOS credits', () => {
    const filePath = path.resolve(process.cwd(), 'public/data/neo/close-approaches.json');
    expect(fs.existsSync(filePath)).toBe(true);
    const stat = fs.statSync(filePath);
    expect(stat.size).toBeGreaterThan(500);
    expect(stat.size).toBeLessThan(200 * 1024);

    const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    expect(data.apiVersions.cad).toBe('1.5');
    expect(data.apiVersions.sentry).toBe('2.0');
    expect(Array.isArray(data.approaches)).toBe(true);
    expect(Array.isArray(data.sentryWatchlist)).toBe(true);

    const cneosCadCredit = IMAGE_AND_DATA_CREDITS.find(
      (c) =>
        c.category === 'Scientific Data' &&
        c.credit.includes(
          'NASA/JPL-Caltech Center for Near Earth Object Studies (CNEOS): Close Approach Data and Sentry'
        ) &&
        c.url === 'https://cneos.jpl.nasa.gov/ca/'
    );
    const cneosSentryCredit = IMAGE_AND_DATA_CREDITS.find(
      (c) =>
        c.category === 'Scientific Data' &&
        c.credit.includes(
          'NASA/JPL-Caltech Center for Near Earth Object Studies (CNEOS): Close Approach Data and Sentry'
        ) &&
        c.url === 'https://cneos.jpl.nasa.gov/sentry/'
    );
    expect(cneosCadCredit).toBeDefined();
    expect(cneosSentryCredit).toBeDefined();
  });
});
