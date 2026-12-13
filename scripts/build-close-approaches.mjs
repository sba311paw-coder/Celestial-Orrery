#!/usr/bin/env node
/**
 * Build daily NASA/JPL CNEOS Close Approach Data (CAD) & Sentry JSON for Celestial Orrery.
 *
 * Plain Node.js 22+ script (built-in fetch, zero external dependencies).
 * Queries NASA/JPL SSD APIs strictly ONE request at a time with >= 1.15 s spacing
 * between requests and at most 2 retries on transient errors.
 *
 * Docs verified:
 *   - CAD API v1.5:    https://ssd-api.jpl.nasa.gov/doc/cad.html
 *   - Sentry API v2.0: https://ssd-api.jpl.nasa.gov/doc/sentry.html
 *
 * Output:
 *   public/data/neo/close-approaches.json
 *
 * Usage:
 *   node scripts/build-close-approaches.mjs
 *   node scripts/build-close-approaches.mjs --out /tmp/test-ca.json
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const DEFAULT_OUT_PATH = path.join(REPO_ROOT, 'public', 'data', 'neo', 'close-approaches.json');

export const CAD_API_URL = 'https://ssd-api.jpl.nasa.gov/cad.api';
export const SENTRY_API_URL = 'https://ssd-api.jpl.nasa.gov/sentry.api';
export const EXPECTED_CAD_VERSION = '1.5';
export const EXPECTED_SENTRY_VERSION = '2.0';

export const AU_KM = 149_597_870.7;
export const LUNAR_DISTANCE_KM = 384_400;
export const UNIX_EPOCH_JD = 2440587.5;
/**
 * TDB - UTC offset in seconds since the 2017-01-01 leap second (TAI - UTC = 37 s, TT - TAI = 32.184 s).
 * The periodic |TDB - TT| term is < 0.002 s, so 69.184 s converts JD(TDB) to UTC within 2 milliseconds.
 */
export const TDB_MINUS_UTC_SECONDS = 69.184;

const REQUEST_SPACING_MS = 1150; // >= 1 second between requests per JPL API rule
const MAX_RETRIES = 2;
const TOP_SENTRY_LIMIT = 20;

const REQUIRED_CAD_FIELDS = [
  'des',
  'jd',
  'cd',
  'dist',
  'dist_min',
  'dist_max',
  'v_rel',
  'h',
  'diameter',
  'fullname',
];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function roundTo(value, decimals) {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

export function normalizeDesignation(des) {
  return String(des ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase();
}

/**
 * Converts a Julian Date on the TDB scale (as returned in CAD `jd`) to a UTC ISO-8601 timestamp.
 */
export function jdTdbToUtcIso(jdTdb) {
  if (!Number.isFinite(jdTdb)) {
    throw new Error(`Invalid JD (TDB) value: ${String(jdTdb)}`);
  }
  const utcMs = (jdTdb - UNIX_EPOCH_JD) * 86_400_000 - TDB_MINUS_UTC_SECONDS * 1000;
  const roundedMs = Math.round(utcMs / 1000) * 1000;
  const date = new Date(roundedMs);
  if (!Number.isFinite(date.getTime())) {
    throw new Error(`JD (TDB) out of valid Date range: ${jdTdb}`);
  }
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

/**
 * Converts an AU distance into { au, km, ld } using 1 AU = 149,597,870.7 km and 1 LD = 384,400 km.
 */
export function convertAuDistance(au) {
  if (!Number.isFinite(au) || au < 0) {
    throw new Error(`Invalid distance in AU: ${String(au)}`);
  }
  const km = au * AU_KM;
  const ld = km / LUNAR_DISTANCE_KM;
  return {
    au: roundTo(au, 7),
    km: Math.round(km),
    ld: roundTo(ld, 3),
  };
}

/**
 * Estimates asteroid diameter range (in km) from absolute magnitude H using standard CNEOS
 * geometric albedos p_v = 0.25 (brighter -> smaller minKm) to p_v = 0.05 (darker -> larger maxKm):
 *   D_km = (1329 / sqrt(p_v)) * 10^(-0.2 * H)
 */
export function estimateDiameterKmFromH(hMag) {
  if (!Number.isFinite(hMag)) return null;
  const scale = Math.pow(10, -0.2 * hMag);
  const minKm = (1329 / Math.sqrt(0.25)) * scale;
  const maxKm = (1329 / Math.sqrt(0.05)) * scale;
  return {
    minKm: roundTo(minKm, 5),
    maxKm: roundTo(maxKm, 5),
  };
}

function parseOptionalNumber(val) {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function parseRequiredNumber(val, label) {
  const n = Number(val);
  if (!Number.isFinite(n)) {
    throw new Error(`Invalid numeric value for ${label}: ${String(val)}`);
  }
  return n;
}

/**
 * Validates and parses a NASA/JPL CAD API v1.5 JSON payload.
 * Throws a descriptive error if signature.version differs or required fields/structure are missing.
 */
export function parseCadPayload(payload, expectedVersion = EXPECTED_CAD_VERSION) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('CAD payload must be a JSON object.');
  }
  const version = payload.signature?.version;
  if (version !== expectedVersion) {
    throw new Error(
      `CAD API version mismatch: expected "${expectedVersion}", got "${String(version ?? 'missing')}".`
    );
  }
  const count = Number(payload.count);
  if (!Number.isInteger(count) || count < 0) {
    throw new Error(`CAD payload has invalid count: ${String(payload.count)}`);
  }

  // Zero-count responses may omit `fields` or `data` per CAD API docs
  if (count === 0) {
    return { version, count: 0, rows: [] };
  }

  if (!Array.isArray(payload.fields) || !Array.isArray(payload.data)) {
    throw new Error('CAD payload is missing required "fields" or "data" arrays.');
  }
  const fieldIndex = new Map();
  payload.fields.forEach((name, idx) => {
    if (typeof name === 'string') fieldIndex.set(name, idx);
  });

  for (const reqField of REQUIRED_CAD_FIELDS) {
    if (!fieldIndex.has(reqField)) {
      throw new Error(`CAD payload is missing required field "${reqField}".`);
    }
  }

  const idxDes = fieldIndex.get('des');
  const idxJd = fieldIndex.get('jd');
  const idxCd = fieldIndex.get('cd');
  const idxDist = fieldIndex.get('dist');
  const idxDistMin = fieldIndex.get('dist_min');
  const idxDistMax = fieldIndex.get('dist_max');
  const idxVRel = fieldIndex.get('v_rel');
  const idxH = fieldIndex.get('h');
  const idxDiam = fieldIndex.get('diameter');
  const idxDiamSigma = fieldIndex.get('diameter_sigma');
  const idxFullname = fieldIndex.get('fullname');

  const rows = payload.data.map((row, rowNum) => {
    if (!Array.isArray(row) || row.length < payload.fields.length) {
      throw new Error(`CAD row ${rowNum} is malformed (expected ${payload.fields.length} columns).`);
    }

    const designation = String(row[idxDes] ?? '').trim();
    if (!designation) {
      throw new Error(`CAD row ${rowNum} is missing designation.`);
    }
    const fullnameRaw = String(row[idxFullname] ?? '').trim();
    const fullname = fullnameRaw || `(${designation})`;

    const jdTdb = parseRequiredNumber(row[idxJd], `CAD[${rowNum}].jd`);
    const approachTimeUtc = jdTdbToUtcIso(jdTdb);
    const cdTdb = String(row[idxCd] ?? '').trim();

    const distAu = parseRequiredNumber(row[idxDist], `CAD[${rowNum}].dist`);
    const distMinAu = parseRequiredNumber(row[idxDistMin], `CAD[${rowNum}].dist_min`);
    const distMaxAu = parseRequiredNumber(row[idxDistMax], `CAD[${rowNum}].dist_max`);
    const relativeVelocityKmS = roundTo(
      parseRequiredNumber(row[idxVRel], `CAD[${rowNum}].v_rel`),
      3
    );

    const hMagnitude = parseOptionalNumber(row[idxH]);
    const knownDiameterKm = parseOptionalNumber(row[idxDiam]);
    const diameterSigmaKm =
      idxDiamSigma !== undefined ? parseOptionalNumber(row[idxDiamSigma]) : null;

    let diameter;
    if (knownDiameterKm !== null && knownDiameterKm > 0) {
      diameter = {
        km: roundTo(knownDiameterKm, 5),
        ...(diameterSigmaKm !== null && diameterSigmaKm >= 0
          ? { sigmaKm: roundTo(diameterSigmaKm, 5) }
          : {}),
        estimated: false,
      };
    } else {
      const est = estimateDiameterKmFromH(hMagnitude);
      diameter = est
        ? {
            minKm: est.minKm,
            maxKm: est.maxKm,
            estimated: true,
          }
        : null;
    }

    return {
      designation,
      fullname,
      approachTimeUtc,
      approachTimeTdb: cdTdb,
      jdTdb: roundTo(jdTdb, 6),
      distance: {
        nominal: convertAuDistance(distAu),
        min: convertAuDistance(distMinAu),
        max: convertAuDistance(distMaxAu),
      },
      relativeVelocityKmS,
      hMagnitude: hMagnitude !== null ? roundTo(hMagnitude, 2) : null,
      diameter,
    };
  });

  return { version, count: rows.length, rows };
}

/**
 * Validates and parses a NASA/JPL Sentry API v2.0 Mode S (summary) JSON payload.
 * Throws a descriptive error if signature.version differs or payload is malformed.
 */
export function parseSentryPayload(payload, expectedVersion = EXPECTED_SENTRY_VERSION) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Sentry payload must be a JSON object.');
  }
  if (typeof payload.error === 'string' && payload.error.trim()) {
    throw new Error(`Sentry API returned error: ${payload.error.trim()}`);
  }
  const version = payload.signature?.version;
  if (version !== expectedVersion) {
    throw new Error(
      `Sentry API version mismatch: expected "${expectedVersion}", got "${String(version ?? 'missing')}".`
    );
  }
  const count = Number(payload.count);
  if (!Number.isInteger(count) || count < 0) {
    throw new Error(`Sentry payload has invalid count: ${String(payload.count)}`);
  }
  if (!Array.isArray(payload.data)) {
    throw new Error('Sentry payload is missing required "data" array.');
  }

  const entries = payload.data.map((item, idx) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new Error(`Sentry entry ${idx} is malformed.`);
    }
    const designation = String(item.des ?? '').trim();
    if (!designation) {
      throw new Error(`Sentry entry ${idx} is missing designation.`);
    }
    const fullname = String(item.fullname ?? '').trim() || `(${designation})`;
    const palermoCumulative = parseRequiredNumber(item.ps_cum, `Sentry[${idx}].ps_cum`);
    const palermoMax = parseOptionalNumber(item.ps_max);
    const torinoMax = parseOptionalNumber(item.ts_max);
    const impactProbability = parseOptionalNumber(item.ip);
    const diameterKm = parseOptionalNumber(item.diameter);
    const hMagnitude = parseOptionalNumber(item.h);
    const potentialImpacts = parseOptionalNumber(item.n_imp);

    return {
      designation,
      fullname,
      palermoCumulative: roundTo(palermoCumulative, 3),
      palermoMax: palermoMax !== null ? roundTo(palermoMax, 3) : null,
      torinoMax: torinoMax !== null ? Math.round(torinoMax) : null,
      impactProbability,
      diameterKm: diameterKm !== null ? roundTo(diameterKm, 5) : null,
      hMagnitude: hMagnitude !== null ? roundTo(hMagnitude, 2) : null,
      potentialImpacts: potentialImpacts !== null ? Math.round(potentialImpacts) : null,
      yearRange: typeof item.range === 'string' ? item.range.trim() : null,
      lastObservation: typeof item.last_obs === 'string' ? item.last_obs.trim() : null,
    };
  });

  return { version, count: entries.length, entries };
}

/**
 * Combines validated CAD and Sentry payloads into the compact static JSON document.
 * Keeps only Sentry entries matching an approach in the file plus the top 20 Sentry objects
 * sorted by cumulative Palermo scale.
 */
export function buildCloseApproachesDocument(cadPayload, sentryPayload, options = {}) {
  const generatedAt = options.generatedAt ?? new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  const dateMin = options.dateMin ?? null;
  const dateMax = options.dateMax ?? null;
  const distMaxAu = options.distMaxAu ?? 0.05;

  const parsedCad = parseCadPayload(cadPayload);
  const parsedSentry = parseSentryPayload(sentryPayload);

  const sentryByNormDes = new Map();
  for (const entry of parsedSentry.entries) {
    sentryByNormDes.set(normalizeDesignation(entry.designation), entry);
  }

  const matchedSentryNormKeys = new Set();
  const approaches = parsedCad.rows.map((row) => {
    const normDes = normalizeDesignation(row.designation);
    const sentryMatch = sentryByNormDes.get(normDes) ?? null;
    if (sentryMatch) {
      matchedSentryNormKeys.add(normDes);
    }
    return {
      ...row,
      sentry: sentryMatch
        ? {
            palermoCumulative: sentryMatch.palermoCumulative,
            palermoMax: sentryMatch.palermoMax,
            torinoMax: sentryMatch.torinoMax,
            impactProbability: sentryMatch.impactProbability,
            yearRange: sentryMatch.yearRange,
            potentialImpacts: sentryMatch.potentialImpacts,
          }
        : null,
    };
  });

  // Sort approaches chronologically by default
  approaches.sort((a, b) => a.jdTdb - b.jdTdb);

  // Retain matching Sentry entries + top 20 by cumulative Palermo scale (deduplicated)
  const sortedSentry = [...parsedSentry.entries].sort(
    (a, b) => b.palermoCumulative - a.palermoCumulative
  );
  const keptSentryMap = new Map();
  for (const entry of sortedSentry) {
    const key = normalizeDesignation(entry.designation);
    if (matchedSentryNormKeys.has(key)) {
      keptSentryMap.set(key, { ...entry, matchesCurrentApproach: true });
    }
  }
  for (const entry of sortedSentry.slice(0, TOP_SENTRY_LIMIT)) {
    const key = normalizeDesignation(entry.designation);
    if (!keptSentryMap.has(key)) {
      keptSentryMap.set(key, { ...entry, matchesCurrentApproach: false });
    }
  }
  const sentryWatchlist = [...keptSentryMap.values()].sort(
    (a, b) => b.palermoCumulative - a.palermoCumulative
  );

  return {
    schemaVersion: 1,
    generatedAt,
    window: {
      dateMin,
      dateMax,
      distMaxAu,
    },
    apiVersions: {
      cad: parsedCad.version,
      sentry: parsedSentry.version,
    },
    sources: {
      cad: 'https://cneos.jpl.nasa.gov/ca/',
      sentry: 'https://cneos.jpl.nasa.gov/sentry/',
      cadApiDocs: 'https://ssd-api.jpl.nasa.gov/doc/cad.html',
      sentryApiDocs: 'https://ssd-api.jpl.nasa.gov/doc/sentry.html',
    },
    counts: {
      approaches: approaches.length,
      approachesOnSentry: approaches.filter((a) => a.sentry !== null).length,
      sentryWatchlist: sentryWatchlist.length,
      sentryCatalogTotal: parsedSentry.entries.length,
    },
    approaches,
    sentryWatchlist,
  };
}

/**
 * Validates payloads and writes the output JSON atomically.
 * Never writes or overwrites the target file if validation fails.
 */
export function writeCloseApproachesFile(outPath, cadPayload, sentryPayload, options = {}) {
  const doc = buildCloseApproachesDocument(cadPayload, sentryPayload, options);
  const serialized = `${JSON.stringify(doc, null, 2)}\n`;
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const tmpPath = `${outPath}.tmp-${process.pid}-${Date.now()}`;
  try {
    fs.writeFileSync(tmpPath, serialized, 'utf8');
    fs.renameSync(tmpPath, outPath);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // Ignore cleanup error
    }
    throw err;
  }
  return { doc, bytes: Buffer.byteLength(serialized, 'utf8') };
}

function formatIsoDateUtc(date) {
  return date.toISOString().slice(0, 10);
}

function buildCadQueryUrl(dateMin, dateMax, distMaxAu = 0.05) {
  const params = new URLSearchParams({
    'date-min': dateMin,
    'date-max': dateMax,
    'dist-max': String(distMaxAu),
    body: 'Earth',
    diameter: 'true',
    fullname: 'true',
    sort: 'date',
  });
  return `${CAD_API_URL}?${params.toString()}`;
}

async function fetchJsonWithRetries(url, label) {
  let lastError = null;
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    if (attempt > 0) {
      const backoffMs = REQUEST_SPACING_MS * (attempt + 1);
      console.warn(`  Retrying ${label} (attempt ${attempt + 1}/${MAX_RETRIES + 1}) in ${backoffMs} ms...`);
      await sleep(backoffMs);
    }
    try {
      const res = await fetch(url, {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'CelestialOrrery-NEO-Builder/1.0 (static precomputation)',
        },
      });
      if (!res.ok) {
        const bodyPreview = (await res.text().catch(() => '')).slice(0, 240);
        throw new Error(`HTTP ${res.status} ${res.statusText} from ${label}: ${bodyPreview}`);
      }
      return await res.json();
    } catch (err) {
      lastError = err;
    }
  }
  throw new Error(
    `Failed to fetch ${label} after ${MAX_RETRIES + 1} attempts: ${lastError instanceof Error ? lastError.message : String(lastError)}`
  );
}

function parseCliArgs(argv) {
  const opts = {
    outPath: DEFAULT_OUT_PATH,
    daysBack: 7,
    daysAhead: 60,
    distMaxAu: 0.05,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--out' && argv[i + 1]) {
      opts.outPath = path.resolve(argv[++i]);
    } else if (arg === '--days-back' && argv[i + 1]) {
      opts.daysBack = Number(argv[++i]);
    } else if (arg === '--days-ahead' && argv[i + 1]) {
      opts.daysAhead = Number(argv[++i]);
    } else if (arg === '--dist-max' && argv[i + 1]) {
      opts.distMaxAu = Number(argv[++i]);
    }
  }
  return opts;
}

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  const now = new Date();
  const minDate = new Date(now.getTime() - opts.daysBack * 86_400_000);
  const maxDate = new Date(now.getTime() + opts.daysAhead * 86_400_000);
  const dateMin = formatIsoDateUtc(minDate);
  const dateMax = formatIsoDateUtc(maxDate);

  const cadUrl = buildCadQueryUrl(dateMin, dateMax, opts.distMaxAu);
  console.log(`Fetching NASA/JPL CAD (${dateMin} .. ${dateMax}, dist <= ${opts.distMaxAu} au)...`);
  const cadPayload = await fetchJsonWithRetries(cadUrl, 'NASA/JPL CAD API');
  // Validate CAD immediately before making the second request
  const cadCheck = parseCadPayload(cadPayload);
  console.log(`  CAD v${cadCheck.version}: ${cadCheck.count} close approaches received.`);

  // Respect JPL SSD API rule: >= 1 second between sequential requests
  await sleep(REQUEST_SPACING_MS);

  console.log('Fetching NASA/JPL Sentry summary table...');
  const sentryPayload = await fetchJsonWithRetries(SENTRY_API_URL, 'NASA/JPL Sentry API');
  const sentryCheck = parseSentryPayload(sentryPayload);
  console.log(`  Sentry v${sentryCheck.version}: ${sentryCheck.count} catalog entries received.`);

  const { doc, bytes } = writeCloseApproachesFile(opts.outPath, cadPayload, sentryPayload, {
    generatedAt: now.toISOString().replace(/\.\d{3}Z$/, 'Z'),
    dateMin,
    dateMax,
    distMaxAu: opts.distMaxAu,
  });

  console.log(
    `Wrote ${opts.outPath} (${bytes.toLocaleString('en-US')} bytes): ` +
      `${doc.counts.approaches} approaches (${doc.counts.approachesOnSentry} on Sentry), ` +
      `${doc.counts.sentryWatchlist} Sentry watchlist entries.`
  );
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectRun) {
  main().catch((err) => {
    console.error(`ERROR: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
}
