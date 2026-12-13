/**
 * Section D: Live Astronomical Public-Domain API Data Layer
 *
 * Pure, framework-agnostic validators, query builders, parsers, and
 * physics-calibrated converters for:
 *  1. NASA/JPL Small-Body Database (SBDB) — osculating Keplerian elements -> CustomSmallBodyDraft
 *  2. NASA Exoplanet Archive (TAP / pscomppars) — live confirmed systems -> StarSystemData
 *  3. CDS SIMBAD (TAP / basic + ident) — live star & extragalactic catalog lookup
 *
 * Shared cleanly between server.ts (Express proxy routes), React UI, and Vitest tests.
 */

import {
  CustomSmallBodyDraft,
  CustomSmallBodyType,
  sanitizeEccentricity,
  wrapDegrees360,
} from './customSmallBodies';
import {
  CelestialBodyData,
  getStarColorFromTemperature,
  PlanetTextureType,
  StarSystemData,
} from './systems';

const J2000_JD = 2451545.0;
const GAUSS_K_DEG_PER_DAY = 0.9856076686; // sqrt(GM_sun) in deg/day for a in AU

// =============================================================================
// 1. Strict Input Validators & Safe Query Builders (ADQL / URL Injection Defense)
// =============================================================================

const SBDB_QUERY_REGEX = /^[A-Za-z0-9\s\-+./()]{1,64}$/;
const EXOPLANET_QUERY_REGEX = /^[A-Za-z0-9\s\-+.]{2,48}$/;
const CATALOG_QUERY_REGEX = /^[A-Za-z0-9\s\-+.*()]{1,64}$/;

export function sanitizeSbdbQuery(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.replace(/\s+/g, ' ').trim();
  if (!trimmed || !SBDB_QUERY_REGEX.test(trimmed)) return null;
  return trimmed;
}

export function sanitizeExoplanetQuery(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.replace(/\s+/g, ' ').trim();
  if (!trimmed || !EXOPLANET_QUERY_REGEX.test(trimmed)) return null;
  // Explicitly disallow SQL/ADQL comment or wildcard sequences
  if (trimmed.includes('--') || trimmed.includes('..')) return null;
  return trimmed;
}

export function sanitizeCatalogLookupQuery(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.replace(/\s+/g, ' ').trim();
  if (!trimmed || !CATALOG_QUERY_REGEX.test(trimmed)) return null;
  if (trimmed.includes('--')) return null;
  return trimmed;
}

/**
 * Builds a strictly allowlisted ADQL query against NASA Exoplanet Archive's
 * `pscomppars` (Planetary Systems Composite Parameters) table.
 * Input MUST pass `sanitizeExoplanetQuery` first (only [A-Za-z0-9 space - + .]).
 */
export function buildSafeExoplanetAdql(rawQuery: string): string | null {
  const safe = sanitizeExoplanetQuery(rawQuery);
  if (!safe) return null;
  // Double-defense: strip anything outside strict allowlist before ADQL literal insertion
  const literal = safe.replace(/[^A-Za-z0-9\s\-+.]/g, '').toUpperCase();
  if (literal.length < 2) return null;

  const cols = [
    'pl_name',
    'hostname',
    'sy_pnum',
    'sy_dist',
    'st_teff',
    'st_mass',
    'st_rad',
    'st_lum',
    'st_spectype',
    'pl_orbper',
    'pl_orbsmax',
    'pl_orbeccen',
    'pl_orbincl',
    'pl_rade',
    'pl_bmasse',
    'pl_eqt',
    'disc_year',
    'discoverymethod',
    'disc_facility',
    'ra',
    'dec',
  ].join(',');

  return `SELECT TOP 64 ${cols} FROM pscomppars WHERE UPPER(hostname) LIKE '%${literal}%' ORDER BY sy_pnum DESC, hostname ASC, pl_orbper ASC`;
}

/**
 * Builds a strictly allowlisted ADQL query against CDS SIMBAD TAP (`ident` JOIN `basic`).
 * Input MUST pass `sanitizeCatalogLookupQuery` first (no quotes, semicolons, or comments).
 */
export function buildSafeSimbadAdql(rawQuery: string): string | null {
  const safe = sanitizeCatalogLookupQuery(rawQuery);
  if (!safe) return null;
  const literal = safe.replace(/[^A-Za-z0-9\s\-+.*()]/g, '');
  if (!literal) return null;

  return (
    'SELECT TOP 5 b.main_id, b.otype, b.ra, b.dec, b.plx_value, b.rvz_radvel, b.rvz_redshift, ' +
    'b.sp_type, b.morph_type, f.V AS v_mag ' +
    'FROM ident AS i ' +
    'JOIN basic AS b ON i.oidref = b.oid ' +
    'LEFT JOIN allfluxes AS f ON f.oidref = b.oid ' +
    `WHERE UPPER(i.id) = UPPER('${literal}')`
  );
}

// =============================================================================
// 2. NASA/JPL Small-Body Database (SBDB) Types & Parser
// =============================================================================

export interface SbdbCandidate {
  pdes: string;
  name: string;
}

export interface SbdbLookupResult {
  designation: string;
  fullName: string;
  orbitClassCode: string;
  orbitClassName: string;
  isComet: boolean;
  isInterstellar: boolean;
  neo: boolean;
  pha: boolean;
  epochJd: number;
  elements: {
    semiMajorAxisAU: number;
    eccentricity: number;
    inclinationDeg: number;
    longitudeAscendingNodeDeg: number;
    argPeriapsisDeg: number;
    meanAnomalyEpochDeg: number;
    perihelionAU: number;
    periodDays: number | null;
  };
  diameterKm: number | null;
  hMag: number | null;
  moidAu: number | null;
  draft: CustomSmallBodyDraft;
  sourceUrl: string;
  fetchedAt: string;
  cached?: boolean;
}

export type SbdbParseOutcome =
  | { kind: 'match'; result: SbdbLookupResult }
  | { kind: 'multiple'; candidates: SbdbCandidate[] }
  | { kind: 'not-found'; message: string };

function readSbdbElement(
  elements: Array<{ name?: unknown; value?: unknown }> | undefined,
  key: string
): number | null {
  if (!Array.isArray(elements)) return null;
  const found = elements.find((el) => el && el.name === key);
  if (!found || found.value === null || found.value === undefined) return null;
  const n = Number(found.value);
  return Number.isFinite(n) ? n : null;
}

function readSbdbPhysPar(
  physPar: Array<{ name?: unknown; value?: unknown }> | undefined,
  key: string
): number | null {
  if (!Array.isArray(physPar)) return null;
  const found = physPar.find((el) => el && el.name === key);
  if (!found || found.value === null || found.value === undefined) return null;
  const n = Number(found.value);
  return Number.isFinite(n) ? n : null;
}

function readSbdbPhysParString(
  physPar: Array<{ name?: unknown; value?: unknown }> | undefined,
  key: string
): string | null {
  if (!Array.isArray(physPar)) return null;
  const found = physPar.find((el) => el && el.name === key);
  if (!found || typeof found.value !== 'string') return null;
  const trimmed = found.value.trim();
  return trimmed ? trimmed : null;
}

/**
 * Parses a raw JSON response from `https://ssd-api.jpl.nasa.gov/sbdb.api`
 * into either a calibrated `SbdbLookupResult` (with a ready-to-simulate `CustomSmallBodyDraft`)
 * or a disambiguation list of candidates when multiple bodies match.
 */
export function parseSbdbPayload(
  payload: unknown,
  currentSimDays = 0,
  fetchedAt = new Date().toISOString()
): SbdbParseOutcome {
  if (!payload || typeof payload !== 'object') {
    return { kind: 'not-found', message: 'Empty response from JPL Small-Body Database.' };
  }

  const data = payload as Record<string, unknown>;

  // JPL SBDB returns `list` with status 300 when multiple objects match a partial string
  if (Array.isArray(data.list) && data.list.length > 0) {
    const candidates: SbdbCandidate[] = [];
    for (const item of data.list.slice(0, 12)) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const pdes = typeof rec.pdes === 'string' ? rec.pdes.trim() : '';
      const name = typeof rec.name === 'string' ? rec.name.trim() : pdes;
      if (pdes || name) {
        candidates.push({ pdes: pdes || name, name: name || pdes });
      }
    }
    if (candidates.length > 0) {
      return { kind: 'multiple', candidates };
    }
  }

  const obj = data.object as Record<string, unknown> | undefined;
  const orbit = data.orbit as Record<string, unknown> | undefined;
  if (!obj || !orbit) {
    const msg =
      typeof data.message === 'string' && data.message.trim()
        ? data.message.trim()
        : 'Object not found in JPL Small-Body Database.';
    return { kind: 'not-found', message: msg };
  }

  const rawElements = orbit.elements as Array<{ name?: unknown; value?: unknown }> | undefined;
  const rawPhysPar = data.phys_par as Array<{ name?: unknown; value?: unknown }> | undefined;

  const rawE = readSbdbElement(rawElements, 'e');
  const rawQ = readSbdbElement(rawElements, 'q');
  const rawA = readSbdbElement(rawElements, 'a');
  const rawI = readSbdbElement(rawElements, 'i') ?? 0;
  const rawOm = readSbdbElement(rawElements, 'om') ?? 0;
  const rawW = readSbdbElement(rawElements, 'w') ?? 0;
  const rawMa = readSbdbElement(rawElements, 'ma');
  const rawTp = readSbdbElement(rawElements, 'tp');
  const rawPer = readSbdbElement(rawElements, 'per');
  const rawEpoch = Number(orbit.epoch);
  const epochJd = Number.isFinite(rawEpoch) && rawEpoch > 2000000 ? rawEpoch : J2000_JD;

  if (rawE === null || (rawA === null && rawQ === null)) {
    return {
      kind: 'not-found',
      message: 'JPL SBDB record is missing required Keplerian orbital elements.',
    };
  }

  const eccentricity = sanitizeEccentricity(rawE);
  let semiMajorAxisAU: number;
  if (rawA !== null && Math.abs(rawA) > 1e-4) {
    semiMajorAxisAU = Math.abs(rawA);
  } else if (rawQ !== null && Math.abs(1 - eccentricity) > 1e-3) {
    semiMajorAxisAU = Math.abs(rawQ / (1 - eccentricity));
  } else {
    semiMajorAxisAU = Math.max(0.1, rawQ ?? 1.5);
  }
  semiMajorAxisAU = Math.max(0.05, Math.min(250, semiMajorAxisAU));

  const perihelionAU =
    rawQ !== null && rawQ > 0
      ? rawQ
      : eccentricity > 1
        ? semiMajorAxisAU * (eccentricity - 1)
        : semiMajorAxisAU * (1 - eccentricity);

  // Propagate mean anomaly from SBDB epoch (or perihelion passage tp) to current simulation epoch
  const targetJd = J2000_JD + currentSimDays;
  const meanMotionDegPerDay = GAUSS_K_DEG_PER_DAY / Math.pow(semiMajorAxisAU, 1.5);
  let meanAnomalyAtTarget: number;

  if (eccentricity > 1) {
    // Hyperbolic trajectory: compute M_h = n * (t - tp) if tp is provided, else propagate from ma
    if (rawTp !== null) {
      meanAnomalyAtTarget = Math.max(-720, Math.min(720, meanMotionDegPerDay * (targetJd - rawTp)));
    } else if (rawMa !== null) {
      meanAnomalyAtTarget = Math.max(
        -720,
        Math.min(720, rawMa + meanMotionDegPerDay * (targetJd - epochJd))
      );
    } else {
      meanAnomalyAtTarget = -18;
    }
  } else {
    if (rawMa !== null) {
      meanAnomalyAtTarget = wrapDegrees360(rawMa + meanMotionDegPerDay * (targetJd - epochJd));
    } else if (rawTp !== null) {
      meanAnomalyAtTarget = wrapDegrees360(meanMotionDegPerDay * (targetJd - rawTp));
    } else {
      meanAnomalyAtTarget = 0;
    }
  }

  const fullName =
    typeof obj.fullname === 'string' && obj.fullname.trim()
      ? obj.fullname.trim().slice(0, 64)
      : typeof obj.des === 'string' && obj.des.trim()
        ? obj.des.trim().slice(0, 64)
        : 'JPL Small Body';
  const designation =
    typeof obj.des === 'string' && obj.des.trim() ? obj.des.trim().slice(0, 40) : fullName;

  const orbitClassObj = obj.orbit_class as Record<string, unknown> | undefined;
  const orbitClassCode =
    typeof orbitClassObj?.code === 'string' ? orbitClassObj.code.trim() : 'AST';
  const orbitClassName =
    typeof orbitClassObj?.name === 'string' ? orbitClassObj.name.trim() : 'Small Body';

  const kindStr = typeof obj.kind === 'string' ? obj.kind.toLowerCase() : '';
  const isComet =
    kindStr.startsWith('c') ||
    orbitClassCode.includes('c') ||
    orbitClassName.toLowerCase().includes('comet') ||
    orbitClassCode === 'HYP';
  const isInterstellar = eccentricity > 1.02 || orbitClassCode === 'HYP';
  const neo = Boolean(obj.neo);
  const pha = Boolean(obj.pha);

  const diameterKm = readSbdbPhysPar(rawPhysPar, 'diameter');
  const hMag = readSbdbPhysPar(rawPhysPar, 'H');
  const albedoVal = readSbdbPhysPar(rawPhysPar, 'albedo');
  const spectralType =
    readSbdbPhysParString(rawPhysPar, 'spec_B') ??
    readSbdbPhysParString(rawPhysPar, 'spec_T') ??
    undefined;
  const moidAu =
    orbit.moid !== undefined && orbit.moid !== null && Number.isFinite(Number(orbit.moid))
      ? Number(orbit.moid)
      : null;

  const bodyType: CustomSmallBodyType = isComet ? 'comet' : 'asteroid';
  const colorHex = isInterstellar
    ? '#f472b6'
    : isComet
      ? '#38bdf8'
      : pha
        ? '#f87171'
        : '#fb923c';

  const shortName = fullName.replace(/\s+/g, ' ').slice(0, 38);
  const notesParts = [`JPL SBDB ${orbitClassName}`];
  if (pha) notesParts.push('PHA');
  else if (neo) notesParts.push('NEO');
  if (isInterstellar) notesParts.push('Hyperbolic');
  if (diameterKm !== null) notesParts.push(`Ø ${diameterKm.toFixed(2)} km`);
  if (hMag !== null) notesParts.push(`H=${hMag.toFixed(1)}`);

  const draft: CustomSmallBodyDraft = {
    name: shortName,
    bodyType,
    semiMajorAxisAU: Number(semiMajorAxisAU.toFixed(4)),
    eccentricity: Number(eccentricity.toFixed(5)),
    inclinationDeg: Number(Math.max(0, Math.min(180, rawI)).toFixed(3)),
    longitudeAscendingNodeDeg: Number(wrapDegrees360(rawOm).toFixed(3)),
    argPeriapsisDeg: Number(wrapDegrees360(rawW).toFixed(3)),
    meanAnomalyEpochDeg: Number(meanAnomalyAtTarget.toFixed(3)),
    epochSimDays: currentSimDays,
    colorHex,
    diameterKm: diameterKm !== null ? Math.max(0.05, Math.min(1200, diameterKm)) : isComet ? 8 : 2,
    albedo: albedoVal !== null && albedoVal >= 0 ? albedoVal : undefined,
    spectralType,
    notes: notesParts.join(' · ').slice(0, 120),
  };

  return {
    kind: 'match',
    result: {
      designation,
      fullName,
      orbitClassCode,
      orbitClassName,
      isComet,
      isInterstellar,
      neo,
      pha,
      epochJd,
      elements: {
        semiMajorAxisAU: draft.semiMajorAxisAU,
        eccentricity: draft.eccentricity,
        inclinationDeg: draft.inclinationDeg,
        longitudeAscendingNodeDeg: draft.longitudeAscendingNodeDeg,
        argPeriapsisDeg: draft.argPeriapsisDeg,
        meanAnomalyEpochDeg: draft.meanAnomalyEpochDeg,
        perihelionAU: Number(perihelionAU.toFixed(4)),
        periodDays: rawPer !== null && rawPer > 0 ? rawPer : null,
      },
      diameterKm,
      hMag,
      moidAu,
      draft,
      sourceUrl: `https://ssd.jpl.nasa.gov/tools/sbdb_lookup.html#/?sstr=${encodeURIComponent(designation)}`,
      fetchedAt,
    },
  };
}

// =============================================================================
// 3. NASA Exoplanet Archive (TAP / pscomppars) -> StarSystemData Synthesizer
// =============================================================================

export interface ExoplanetTapRow {
  pl_name: string;
  hostname: string;
  sy_pnum?: number | null;
  sy_dist?: number | null; // parsecs
  st_teff?: number | null; // K
  st_mass?: number | null; // Solar masses
  st_rad?: number | null; // Solar radii
  st_lum?: number | null; // log10(L/L_sun)
  st_spectype?: string | null;
  pl_orbper?: number | null; // days
  pl_orbsmax?: number | null; // AU
  pl_orbeccen?: number | null;
  pl_orbincl?: number | null; // deg
  pl_rade?: number | null; // Earth radii
  pl_bmasse?: number | null; // Earth masses
  pl_eqt?: number | null; // K
  disc_year?: number | null;
  discoverymethod?: string | null;
  disc_facility?: string | null;
  ra?: number | null;
  dec?: number | null;
}

export interface ExoplanetPlanetSummary {
  name: string;
  orbitalPeriodDays: number;
  semiMajorAxisAU: number;
  eccentricity: number;
  inclinationDeg: number;
  radiusEarth: number;
  massEarth: number;
  eqTempK: number;
  discoveryYear: number | null;
  discoveryMethod: string;
  discoveryFacility: string;
}

export interface ExoplanetSystemSummary {
  hostname: string;
  systemId: string;
  planetCount: number;
  distanceLightYears: number;
  starTempK: number;
  starMassSolar: number;
  starRadiusSolar: number;
  starLuminositySolar: number;
  spectralType: string;
  raDeg: number | null;
  decDeg: number | null;
  planets: ExoplanetPlanetSummary[];
}

export const IMPORTED_SYSTEMS_STORAGE_KEY = 'celestial-orrery:nasa-imported-systems:v1';

function numOrNull(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function slugifyHostname(hostname: string): string {
  const slug = hostname
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return `nasa-${slug || 'system'}`;
}

function inferSpectralTypeFromTemp(tempK: number): string {
  if (tempK >= 30000) return 'O5V';
  if (tempK >= 10000) return 'B5V';
  if (tempK >= 7500) return 'A5V';
  if (tempK >= 6000) return 'F5V';
  if (tempK >= 5200) return 'G2V';
  if (tempK >= 3800) return 'K3V';
  return 'M3V';
}

function estimateMassFromRadiusEarth(radiusEarth: number): number {
  if (radiusEarth < 1.5) return Number(Math.pow(radiusEarth, 3.3).toFixed(2));
  if (radiusEarth < 4.0) return Number((2.7 * Math.pow(radiusEarth, 1.3)).toFixed(2));
  return Number((0.9 * Math.pow(radiusEarth, 2.1)).toFixed(1));
}

function estimateRadiusFromMassEarth(massEarth: number): number {
  if (massEarth < 2.0) return Number(Math.pow(massEarth, 0.28).toFixed(2));
  if (massEarth < 120) return Number((1.15 * Math.pow(massEarth, 0.55)).toFixed(2));
  return Number(Math.min(14, 11.2 * Math.pow(massEarth / 317.8, 0.06)).toFixed(2));
}

/**
 * Groups flat NASA Exoplanet Archive TAP `pscomppars` rows by host star
 * and fills missing secondary physical parameters via standard astrophysical scaling laws.
 */
export function groupExoplanetTapRows(rows: ExoplanetTapRow[]): ExoplanetSystemSummary[] {
  const byHost = new Map<string, ExoplanetTapRow[]>();

  for (const row of rows) {
    if (!row || typeof row.hostname !== 'string' || typeof row.pl_name !== 'string') continue;
    const host = row.hostname.trim();
    if (!host) continue;
    const list = byHost.get(host) ?? [];
    // Deduplicate planet names cleanly
    if (!list.some((r) => r.pl_name === row.pl_name)) {
      list.push(row);
    }
    byHost.set(host, list);
  }

  const summaries: ExoplanetSystemSummary[] = [];

  for (const [hostname, hostRows] of byHost.entries()) {
    const first = hostRows[0];
    const distPc = numOrNull(first.sy_dist);
    const distanceLightYears =
      distPc !== null && distPc > 0 ? Number((distPc * 3.26156).toFixed(2)) : 50;

    const rawTeff = numOrNull(first.st_teff);
    const starTempK = rawTeff !== null && rawTeff > 1200 ? Math.round(rawTeff) : 4800;

    const rawMass = numOrNull(first.st_mass);
    const starMassSolar =
      rawMass !== null && rawMass > 0.05 ? Number(rawMass.toFixed(3)) : starTempK < 3800 ? 0.35 : 0.95;

    const rawRad = numOrNull(first.st_rad);
    const starRadiusSolar =
      rawRad !== null && rawRad > 0.05 ? Number(rawRad.toFixed(3)) : Math.pow(starMassSolar, 0.8);

    const rawLogLum = numOrNull(first.st_lum);
    const starLuminositySolar =
      rawLogLum !== null && rawLogLum > -6 && rawLogLum < 6
        ? Number(Math.pow(10, rawLogLum).toPrecision(3))
        : Number(
            Math.max(
              0.0002,
              Math.pow(starRadiusSolar, 2) * Math.pow(starTempK / 5778, 4)
            ).toPrecision(3)
          );

    const spectralType =
      typeof first.st_spectype === 'string' && first.st_spectype.trim()
        ? first.st_spectype.trim().slice(0, 18)
        : inferSpectralTypeFromTemp(starTempK);

    const planets: ExoplanetPlanetSummary[] = [];

    for (const r of hostRows) {
      const pName = r.pl_name.trim();
      let periodDays = numOrNull(r.pl_orbper);
      let aAU = numOrNull(r.pl_orbsmax);

      // Kepler's 3rd Law fallback when one of period or semi-major axis is missing
      if ((aAU === null || aAU <= 0) && periodDays !== null && periodDays > 0) {
        const pYr = periodDays / 365.25;
        aAU = Math.cbrt(pYr * pYr * starMassSolar);
      } else if ((periodDays === null || periodDays <= 0) && aAU !== null && aAU > 0) {
        periodDays = 365.25 * Math.sqrt(Math.pow(aAU, 3) / starMassSolar);
      }

      if (!aAU || aAU <= 0 || !periodDays || periodDays <= 0) continue;

      const rawEcc = numOrNull(r.pl_orbeccen);
      const eccentricity =
        rawEcc !== null && rawEcc >= 0 && rawEcc < 0.95 ? Number(rawEcc.toFixed(4)) : 0.02;

      const rawIncl = numOrNull(r.pl_orbincl);
      // Convert transit inclination (typically ~89° sky-plane) to small mutual inclination for 3D orrery
      const inclinationDeg =
        rawIncl !== null && rawIncl > 60 && rawIncl <= 90
          ? Number(Math.min(12, Math.abs(90 - rawIncl)).toFixed(2))
          : 0.8;

      const rawRadE = numOrNull(r.pl_rade);
      const rawMassE = numOrNull(r.pl_bmasse);
      const radiusEarth =
        rawRadE !== null && rawRadE > 0.2
          ? Number(rawRadE.toFixed(2))
          : rawMassE !== null && rawMassE > 0.05
            ? estimateRadiusFromMassEarth(rawMassE)
            : 1.5;
      const massEarth =
        rawMassE !== null && rawMassE > 0.02
          ? Number(rawMassE.toFixed(2))
          : estimateMassFromRadiusEarth(radiusEarth);

      const rawEqT = numOrNull(r.pl_eqt);
      const eqTempK =
        rawEqT !== null && rawEqT > 20
          ? Math.round(rawEqT)
          : Math.round(278 * Math.pow(starLuminositySolar, 0.25) / Math.sqrt(Math.max(0.005, aAU)));

      planets.push({
        name: pName,
        orbitalPeriodDays: Number(periodDays.toFixed(3)),
        semiMajorAxisAU: Number(aAU.toFixed(5)),
        eccentricity,
        inclinationDeg,
        radiusEarth,
        massEarth,
        eqTempK,
        discoveryYear: numOrNull(r.disc_year),
        discoveryMethod:
          typeof r.discoverymethod === 'string' && r.discoverymethod.trim()
            ? r.discoverymethod.trim()
            : 'Transit / RV',
        discoveryFacility:
          typeof r.disc_facility === 'string' && r.disc_facility.trim()
            ? r.disc_facility.trim()
            : 'NASA Exoplanet Archive',
      });
    }

    if (planets.length === 0) continue;
    planets.sort((a, b) => a.semiMajorAxisAU - b.semiMajorAxisAU);

    summaries.push({
      hostname,
      systemId: slugifyHostname(hostname),
      planetCount: planets.length,
      distanceLightYears,
      starTempK,
      starMassSolar,
      starRadiusSolar,
      starLuminositySolar,
      spectralType,
      raDeg: numOrNull(first.ra),
      decDeg: numOrNull(first.dec),
      planets,
    });
  }

  summaries.sort((a, b) => {
    if (b.planetCount !== a.planetCount) return b.planetCount - a.planetCount;
    return a.distanceLightYears - b.distanceLightYears;
  });

  return summaries;
}

function classifyExoplanetVisual(
  radiusEarth: number,
  eqTempK: number,
  inHz: boolean
): {
  kind: CelestialBodyData['kind'];
  textureType: PlanetTextureType;
  swatchColor: string;
  atmosphereColor?: string;
  atmosphereOpacity?: number;
  hasClouds?: boolean;
  spectralOrClass: string;
} {
  if (radiusEarth >= 6.0) {
    if (eqTempK >= 850) {
      return {
        kind: 'hot-jupiter',
        textureType: 'cobalt-giant',
        swatchColor: '#60a5fa',
        atmosphereColor: '#93c5fd',
        atmosphereOpacity: 0.42,
        hasClouds: true,
        spectralOrClass: 'Hot Jupiter',
      };
    }
    return {
      kind: 'gas-giant',
      textureType: 'jupiter',
      swatchColor: '#f59e0b',
      atmosphereColor: '#fcd34d',
      atmosphereOpacity: 0.3,
      hasClouds: true,
      spectralOrClass: 'Gas Giant',
    };
  }
  if (radiusEarth >= 3.2) {
    return {
      kind: 'ice-giant',
      textureType: eqTempK > 450 ? 'cobalt-giant' : 'neptune',
      swatchColor: '#38bdf8',
      atmosphereColor: '#7dd3fc',
      atmosphereOpacity: 0.35,
      hasClouds: true,
      spectralOrClass: eqTempK > 450 ? 'Warm Sub-Neptune' : 'Ice Giant / Sub-Neptune',
    };
  }
  if (radiusEarth >= 1.6) {
    if (eqTempK >= 700) {
      return {
        kind: 'super-earth',
        textureType: 'lava',
        swatchColor: '#fb7185',
        atmosphereColor: '#fda4af',
        atmosphereOpacity: 0.25,
        spectralOrClass: 'Hot Super-Earth',
      };
    }
    return {
      kind: 'super-earth',
      textureType: inHz ? 'temperate' : 'super-earth',
      swatchColor: inHz ? '#34d399' : '#a78bfa',
      atmosphereColor: inHz ? '#6ee7b7' : '#c4b5fd',
      atmosphereOpacity: 0.28,
      hasClouds: inHz,
      spectralOrClass: inHz ? 'Temperate Super-Earth' : 'Super-Earth / Mini-Neptune',
    };
  }
  if (eqTempK >= 700) {
    return {
      kind: 'terrestrial',
      textureType: 'lava',
      swatchColor: '#f97316',
      spectralOrClass: 'Scorched Rocky World',
    };
  }
  if (inHz) {
    return {
      kind: 'terrestrial',
      textureType: 'temperate',
      swatchColor: '#22c55e',
      atmosphereColor: '#67e8f9',
      atmosphereOpacity: 0.32,
      hasClouds: true,
      spectralOrClass: 'Habitable-Zone Terrestrial',
    };
  }
  if (eqTempK < 190) {
    return {
      kind: 'terrestrial',
      textureType: 'ice-world',
      swatchColor: '#bae6fd',
      spectralOrClass: 'Cryogenic Terrestrial',
    };
  }
  return {
    kind: 'terrestrial',
    textureType: 'mars',
    swatchColor: '#fb923c',
    spectralOrClass: 'Rocky Terrestrial',
  };
}

/**
 * Converts a live NASA Exoplanet Archive `ExoplanetSystemSummary` into a complete,
 * physics-calibrated `StarSystemData` ready to render inside the 3D Celestial Orrery.
 */
export function buildStarSystemFromExoplanetSummary(
  summary: ExoplanetSystemSummary
): StarSystemData {
  const starProfile = getStarColorFromTemperature(summary.starTempK);
  const starTexture: PlanetTextureType =
    summary.starTempK < 3900
      ? 'red-dwarf'
      : summary.starTempK < 5200
        ? 'orange-dwarf'
        : 'sun';

  // Kopparapu et al. conservative habitable zone scaling in AU
  const lumSqrt = Math.sqrt(Math.max(0.0001, summary.starLuminositySolar));
  const hzInnerAU = Number((0.95 * lumSqrt).toFixed(4));
  const hzOuterAU = Number((1.67 * lumSqrt).toFixed(4));

  const minAU = Math.min(...summary.planets.map((p) => p.semiMajorAxisAU), hzInnerAU);
  const maxAU = Math.max(...summary.planets.map((p) => p.semiMajorAxisAU), hzOuterAU);

  const minSceneOrbit = 7.2;
  const maxSceneOrbit = Math.min(48, Math.max(22, 12 + summary.planets.length * 4.5));
  const logMin = Math.log10(Math.max(0.002, minAU));
  const logMax = Math.log10(Math.max(minAU * 1.4, maxAU));
  const logSpan = Math.max(0.25, logMax - logMin);

  const mapAuToScene = (au: number): number => {
    const t = Math.max(0, Math.min(1, (Math.log10(Math.max(0.002, au)) - logMin) / logSpan));
    return Number((minSceneOrbit + t * (maxSceneOrbit - minSceneOrbit)).toFixed(2));
  };

  // Ensure monotonic, non-overlapping visual orbit spacing in the 3D viewport
  const rawSceneRadii = summary.planets.map((p) => mapAuToScene(p.semiMajorAxisAU));
  const sceneRadii: number[] = [];
  for (let i = 0; i < rawSceneRadii.length; i++) {
    const prev = i > 0 ? sceneRadii[i - 1] : 4.2;
    sceneRadii.push(Number(Math.max(rawSceneRadii[i], prev + 2.8).toFixed(2)));
  }

  const outerSceneRadius = Math.max(24, (sceneRadii[sceneRadii.length - 1] ?? 18) + 8);
  const hzInnerScene = mapAuToScene(hzInnerAU);
  const hzOuterScene = Math.max(hzInnerScene + 2.4, mapAuToScene(hzOuterAU));

  const starVisualRadius = Math.max(
    1.85,
    Math.min(3.4, 2.25 * Math.pow(summary.starRadiusSolar, 0.22))
  );

  const star: CelestialBodyData = {
    id: `${summary.systemId}-star`,
    name: summary.hostname,
    designation: `${summary.hostname} (NASA Archive)`,
    kind: 'star',
    textureType: starTexture,
    swatchColor: starProfile.swatchHex,
    visualRadius: Number(starVisualRadius.toFixed(2)),
    orbitRadiusScene: 0,
    semiMajorAxisAU: 0,
    eccentricity: 0,
    inclinationDeg: 0,
    longitudeAscendingNodeDeg: 0,
    argPeriapsisDeg: 0,
    meanAnomalyEpochDeg: 0,
    orbitalPeriodDays: 0,
    axialTiltDeg: 5,
    rotationPeriodHours: 360,
    radiusKm: Math.round(summary.starRadiusSolar * 695700),
    massEarth: Math.round(summary.starMassSolar * 332946),
    meanTempK: summary.starTempK,
    gravityG: Number(
      ((summary.starMassSolar / Math.pow(Math.max(0.08, summary.starRadiusSolar), 2)) * 27.94).toFixed(1)
    ),
    spectralOrClass: `${summary.spectralType} Host Star`,
    discoveryInfo: `NASA Exoplanet Archive (Live TAP) · ${summary.distanceLightYears.toFixed(1)} ly`,
    summary: `Live imported planetary system from the NASA Exoplanet Archive featuring ${summary.planetCount} confirmed ${summary.planetCount === 1 ? 'planet' : 'planets'} orbiting ${summary.hostname} (${summary.spectralType}, ${summary.starTempK} K).`,
  };

  const planets: CelestialBodyData[] = summary.planets.map((pl, idx) => {
    const inHz = pl.semiMajorAxisAU >= hzInnerAU * 0.85 && pl.semiMajorAxisAU <= hzOuterAU * 1.15;
    const vis = classifyExoplanetVisual(pl.radiusEarth, pl.eqTempK, inHz);
    const visualRadius = Number(
      Math.max(0.42, Math.min(1.65, 0.42 + Math.log10(Math.max(0.5, pl.radiusEarth) + 0.5) * 0.88)).toFixed(2)
    );
    const radiusKm = Math.round(pl.radiusEarth * 6371);
    const gravityG = Number(
      Math.max(0.1, pl.massEarth / Math.pow(Math.max(0.3, pl.radiusEarth), 2)).toFixed(2)
    );
    const safeId = `${summary.systemId}-p${idx + 1}`;
    const meanAnomaly = (idx * 137.5) % 360;
    const ascNode = (idx * 64) % 360;

    return {
      id: safeId,
      name: pl.name,
      designation: `${pl.name} · NASA Archive`,
      kind: vis.kind,
      textureType: vis.textureType,
      swatchColor: vis.swatchColor,
      atmosphereColor: vis.atmosphereColor,
      atmosphereOpacity: vis.atmosphereOpacity,
      hasClouds: vis.hasClouds,
      inHabitableZone: inHz,
      visualRadius,
      orbitRadiusScene: sceneRadii[idx],
      semiMajorAxisAU: pl.semiMajorAxisAU,
      eccentricity: pl.eccentricity,
      inclinationDeg: pl.inclinationDeg,
      longitudeAscendingNodeDeg: ascNode,
      argPeriapsisDeg: (idx * 85) % 360,
      meanAnomalyEpochDeg: meanAnomaly,
      orbitalPeriodDays: pl.orbitalPeriodDays,
      axialTiltDeg: pl.orbitalPeriodDays < 20 ? 1.5 : 14,
      rotationPeriodHours: pl.orbitalPeriodDays < 20 ? pl.orbitalPeriodDays * 24 : 26,
      radiusKm,
      massEarth: pl.massEarth,
      meanTempK: pl.eqTempK,
      gravityG,
      spectralOrClass: vis.spectralOrClass,
      discoveryInfo: `${pl.discoveryMethod} · ${pl.discoveryFacility}${pl.discoveryYear ? ` (${pl.discoveryYear})` : ''}`,
      summary: `Confirmed exoplanet from NASA Exoplanet Archive (pscomppars) orbiting at ${pl.semiMajorAxisAU.toFixed(4)} AU every ${pl.orbitalPeriodDays.toFixed(2)} days (~${pl.eqTempK} K, ${pl.radiusEarth.toFixed(2)} R⊕).`,
    };
  });

  const maxPlanetAU = Math.max(0.2, ...summary.planets.map((p) => p.semiMajorAxisAU));
  const termShockAU = Number(Math.max(maxPlanetAU * 2.6, 8 * lumSqrt).toFixed(2));
  const heliopauseAU = Number((termShockAU * 1.4).toFixed(2));

  return {
    id: summary.systemId,
    name: `${summary.hostname} System`,
    shortLabel: summary.hostname,
    thumbnailUrl: '',
    distanceLightYears: summary.distanceLightYears,
    constellation: 'NASA Live Archive',
    starMassSolar: summary.starMassSolar,
    starLuminositySolar: summary.starLuminositySolar,
    starTempK: summary.starTempK,
    habitableZoneAU: [hzInnerAU, hzOuterAU],
    habitableZoneScene: [Number(hzInnerScene.toFixed(2)), Number(hzOuterScene.toFixed(2))],
    defaultCameraPos: [
      0,
      Number((outerSceneRadius * 0.62).toFixed(1)),
      Number((outerSceneRadius * 1.38).toFixed(1)),
    ],
    orreryOuterRadius: outerSceneRadius,
    heliosphere: {
      terminationShockAU: termShockAU,
      heliopauseAU,
      terminationShockScene: Number((outerSceneRadius * 1.15).toFixed(1)),
      heliopauseScene: Number((outerSceneRadius * 1.45).toFixed(1)),
    },
    star,
    planets,
  };
}

export function loadImportedSystems(): StarSystemData[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(IMPORTED_SYSTEMS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (s): s is StarSystemData =>
        Boolean(s && typeof s.id === 'string' && s.star && Array.isArray(s.planets))
    );
  } catch {
    return [];
  }
}

export function saveImportedSystems(systems: StarSystemData[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(IMPORTED_SYSTEMS_STORAGE_KEY, JSON.stringify(systems.slice(0, 12)));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

// =============================================================================
// 4. CDS SIMBAD Live Catalog Lookup & Equatorial -> Galactic J2000 Transform
// =============================================================================

export interface CatalogLookupResult {
  mainId: string;
  matchedQuery: string;
  objectTypeCode: string;
  objectTypeLabel: string;
  raDeg: number | null;
  decDeg: number | null;
  galLonDeg: number | null;
  galLatDeg: number | null;
  distanceLabel: string;
  distanceLy: number | null;
  distanceMly: number | null;
  redshift: number | null;
  radialVelocityKmS: number | null;
  spectralType: string | null;
  morphType: string | null;
  magnitudeV: number | null;
  source: string;
  referenceUrl: string;
  fetchedAt: string;
  cached?: boolean;
}

const SIMBAD_OTYPE_LABELS: Record<string, string> = {
  G: 'Galaxy',
  GiG: 'Galaxy in Group',
  GiC: 'Galaxy in Cluster',
  GiP: 'Galaxy in Pair',
  IG: 'Interacting Galaxies',
  PaG: 'Pair of Galaxies',
  GrG: 'Group of Galaxies',
  ClG: 'Cluster of Galaxies',
  SCG: 'Supercluster of Galaxies',
  AGN: 'Active Galactic Nucleus',
  SyG: 'Seyfert Galaxy',
  Sy1: 'Seyfert 1 Galaxy',
  Sy2: 'Seyfert 2 Galaxy',
  LIN: 'LINER Galaxy',
  QSO: 'Quasar',
  BLL: 'BL Lac Object',
  Bla: 'Blazar',
  rG: 'Radio Galaxy',
  LSB: 'Low Surface Brightness Galaxy',
  H2G: 'H II Starburst Galaxy',
  BH: 'Black Hole',
  'BH?': 'Black Hole Candidate',
  '*': 'Star',
  'PM*': 'High Proper-Motion Star',
  'V*': 'Variable Star',
  '**': 'Double or Multiple Star',
  'SB*': 'Spectroscopic Binary',
  'WD*': 'White Dwarf',
  'BD*': 'Brown Dwarf',
  'LM*': 'Low-Mass Star',
  Psr: 'Pulsar',
  SNR: 'Supernova Remnant',
  PN: 'Planetary Nebula',
  HII: 'H II Region',
  GNe: 'Galactic Nebula',
  RNe: 'Reflection Nebula',
  'Cl*': 'Star Cluster',
  OpC: 'Open Cluster',
  GlC: 'Globular Cluster',
  'As*': 'Stellar Association',
  X: 'X-Ray Source',
};

/**
 * Standard IAU J2000 equatorial (RA, Dec) to Galactic (l, b) coordinate transformation.
 * North Galactic Pole (J2000): alpha_G = 192.85948°, delta_G = +27.12825°, l_NCP = 122.93192°.
 */
export function equatorialToGalacticDeg(
  raDeg: number,
  decDeg: number
): { l: number; b: number } {
  const rad = Math.PI / 180;
  const ra = raDeg * rad;
  const dec = decDeg * rad;
  const raG = 192.85948 * rad;
  const decG = 27.12825 * rad;
  const lNcp = 122.93192 * rad;

  const sinB =
    Math.sin(dec) * Math.sin(decG) +
    Math.cos(dec) * Math.cos(decG) * Math.cos(ra - raG);
  const bRad = Math.asin(Math.max(-1, Math.min(1, sinB)));

  const y = Math.cos(dec) * Math.sin(ra - raG);
  const x =
    Math.sin(dec) * Math.cos(decG) -
    Math.cos(dec) * Math.sin(decG) * Math.cos(ra - raG);

  const lDeg = wrapDegrees360((lNcp - Math.atan2(y, x)) / rad);
  const bDeg = bRad / rad;
  return {
    l: Number(lDeg.toFixed(2)),
    b: Number(bDeg.toFixed(2)),
  };
}

/**
 * Parses a SIMBAD TAP JSON table (`{ metadata: [...], data: [[...]] }`)
 * into a clean `CatalogLookupResult`.
 */
export function parseSimbadTapJson(
  payload: unknown,
  matchedQuery: string,
  fetchedAt = new Date().toISOString()
): CatalogLookupResult | null {
  if (!payload || typeof payload !== 'object') return null;
  const obj = payload as {
    metadata?: Array<{ name?: string }>;
    data?: unknown[][];
  };
  if (!Array.isArray(obj.metadata) || !Array.isArray(obj.data) || obj.data.length === 0) {
    return null;
  }

  const colIndex = new Map<string, number>();
  obj.metadata.forEach((col, idx) => {
    if (col && typeof col.name === 'string') {
      colIndex.set(col.name.toLowerCase(), idx);
    }
  });

  const row = obj.data[0];
  if (!Array.isArray(row)) return null;

  const getVal = (name: string): unknown => {
    const idx = colIndex.get(name.toLowerCase());
    return idx !== undefined ? row[idx] : null;
  };

  const rawMainId = getVal('main_id');
  if (typeof rawMainId !== 'string' || !rawMainId.trim()) return null;
  const mainId = rawMainId.replace(/\s+/g, ' ').trim().slice(0, 80);

  const otypeRaw = getVal('otype');
  const objectTypeCode = typeof otypeRaw === 'string' && otypeRaw.trim() ? otypeRaw.trim() : 'Obj';
  const objectTypeLabel = SIMBAD_OTYPE_LABELS[objectTypeCode] ?? objectTypeCode;

  const raDeg = numOrNull(getVal('ra'));
  const decDeg = numOrNull(getVal('dec'));
  const galactic =
    raDeg !== null && decDeg !== null ? equatorialToGalacticDeg(raDeg, decDeg) : null;

  const plxMas = numOrNull(getVal('plx_value'));
  const radialVelocityKmS = numOrNull(getVal('rvz_radvel'));
  const redshift = numOrNull(getVal('rvz_redshift'));

  let distanceLy: number | null = null;
  let distanceMly: number | null = null;
  let distanceLabel = 'Unmeasured';

  if (plxMas !== null && plxMas > 0.05) {
    // Parallax in milliarcseconds -> parsecs = 1000 / plxMas -> ly = pc * 3.26156
    distanceLy = Number(((1000 / plxMas) * 3.26156).toFixed(1));
    distanceLabel =
      distanceLy >= 1000
        ? `${(distanceLy / 1000).toFixed(2)} kly (Gaia/Parallax)`
        : `${distanceLy.toFixed(1)} ly (Parallax)`;
  } else if (redshift !== null && redshift > 0.002) {
    // Hubble flow estimate (H0 = 70 km/s/Mpc -> d_Mly ≈ c*z/H0 * 3.26156 ≈ 13,980 * z for low z)
    const approxMly =
      redshift < 0.2
        ? redshift * 13980
        : (redshift / (1 + 0.35 * redshift)) * 13980;
    distanceMly = Number(approxMly.toFixed(1));
    distanceLabel =
      distanceMly >= 1000
        ? `~${(distanceMly / 1000).toFixed(2)} Gly (z = ${redshift.toFixed(4)})`
        : `~${distanceMly.toFixed(1)} Mly (z = ${redshift.toFixed(4)})`;
  } else if (radialVelocityKmS !== null && radialVelocityKmS > 500) {
    const approxMly = (radialVelocityKmS / 70) * 3.26156;
    distanceMly = Number(approxMly.toFixed(1));
    distanceLabel = `~${distanceMly.toFixed(1)} Mly (Hubble flow)`;
  }

  const spRaw = getVal('sp_type');
  const spectralType = typeof spRaw === 'string' && spRaw.trim() ? spRaw.trim().slice(0, 24) : null;
  const morphRaw = getVal('morph_type');
  const morphType = typeof morphRaw === 'string' && morphRaw.trim() ? morphRaw.trim().slice(0, 24) : null;
  const magnitudeV = numOrNull(getVal('v_mag'));

  return {
    mainId,
    matchedQuery,
    objectTypeCode,
    objectTypeLabel,
    raDeg: raDeg !== null ? Number(raDeg.toFixed(4)) : null,
    decDeg: decDeg !== null ? Number(decDeg.toFixed(4)) : null,
    galLonDeg: galactic ? galactic.l : null,
    galLatDeg: galactic ? galactic.b : null,
    distanceLabel,
    distanceLy,
    distanceMly,
    redshift: redshift !== null ? Number(redshift.toFixed(5)) : null,
    radialVelocityKmS: radialVelocityKmS !== null ? Number(radialVelocityKmS.toFixed(1)) : null,
    spectralType,
    morphType,
    magnitudeV: magnitudeV !== null ? Number(magnitudeV.toFixed(2)) : null,
    source: 'CDS SIMBAD Astronomical Database (TAP)',
    referenceUrl: `https://simbad.cds.unistra.fr/simbad/sim-basic?Ident=${encodeURIComponent(mainId)}`,
    fetchedAt,
  };
}
