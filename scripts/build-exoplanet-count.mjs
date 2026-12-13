#!/usr/bin/env node
/**
 * Fetches the confirmed exoplanet count from the NASA Exoplanet Archive TAP
 * service (pscomppars) and writes public/data/exoplanets/count.json.
 *
 * Plain Node 22 (built-in fetch, zero external npm packages, no API keys).
 * Follows at most 2 redirects only to allowlisted HTTPS hosts and never writes
 * a malformed or implausible file.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const OUTPUT_PATH = path.join(ROOT_DIR, 'public', 'data', 'exoplanets', 'count.json');

export const EXOPLANET_ALLOWED_HOSTS = new Set(['exoplanetarchive.ipac.caltech.edu']);
export const EXOPLANET_COUNT_QUERY = 'select count(*) as cnt from pscomppars';
export const EXOPLANET_TAP_URL = 'https://exoplanetarchive.ipac.caltech.edu/TAP/sync';
const MAX_REDIRECTS = 2;
const MAX_RETRIES = 2;
const TIMEOUT_MS = 15_000;
const RETRY_DELAY_MS = 1_100;
const USER_AGENT = 'Celestial-Orrery/1.0 (+https://celestial-orrery.local)';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function validateAllowedHttpsUrl(url) {
  if (url.protocol !== 'https:' || !EXOPLANET_ALLOWED_HOSTS.has(url.hostname.toLowerCase())) {
    throw new Error(`Blocked non-allowlisted host: ${url.origin}`);
  }
  if (url.username || url.password || url.port) {
    throw new Error(`Credentials and custom ports are not allowed: ${url.origin}`);
  }
}

async function fetchJsonWithAllowlistedRedirects(initialUrl) {
  let currentUrl = new URL(initialUrl);
  validateAllowedHttpsUrl(currentUrl);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    for (let hop = 0; ; hop += 1) {
      const res = await fetch(currentUrl.toString(), {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'User-Agent': USER_AGENT,
        },
        redirect: 'manual',
        signal: controller.signal,
      });

      if ([301, 302, 303, 307, 308].includes(res.status)) {
        res.body?.cancel?.().catch(() => {});
        const loc = res.headers.get('location');
        if (!loc) {
          throw new Error(`Redirect HTTP ${res.status} missing Location header`);
        }
        if (hop >= MAX_REDIRECTS) {
          throw new Error(`Exceeded maximum ${MAX_REDIRECTS} redirects`);
        }
        const nextUrl = new URL(loc, currentUrl);
        validateAllowedHttpsUrl(nextUrl);
        currentUrl = nextUrl;
        continue;
      }

      if (!res.ok) {
        throw new Error(`HTTP ${res.status} from ${currentUrl.hostname}`);
      }

      const text = await res.text();
      return JSON.parse(text);
    }
  } finally {
    clearTimeout(timer);
  }
}

export function parseExoplanetCountPayload(json) {
  if (!Array.isArray(json) || json.length === 0 || !json[0] || typeof json[0] !== 'object') {
    throw new Error('Unexpected NASA Exoplanet Archive TAP response shape (expected non-empty array).');
  }
  const count = Number(json[0].cnt);
  if (!Number.isFinite(count) || !Number.isInteger(count) || count <= 5000 || count > 10_000_000) {
    throw new Error(`Implausible exoplanet count from TAP: ${String(json[0].cnt)}`);
  }
  return count;
}

async function main() {
  const target = new URL(EXOPLANET_TAP_URL);
  target.searchParams.set('query', EXOPLANET_COUNT_QUERY);
  target.searchParams.set('format', 'json');

  let lastError = null;
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    if (attempt > 0) {
      await sleep(RETRY_DELAY_MS * attempt);
    }
    try {
      const json = await fetchJsonWithAllowlistedRedirects(target.toString());
      const count = parseExoplanetCountPayload(json);
      const output = {
        count,
        updatedAt: new Date().toISOString(),
        source: EXOPLANET_TAP_URL,
        table: 'pscomppars',
      };

      fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
      const tmpPath = `${OUTPUT_PATH}.tmp`;
      fs.writeFileSync(tmpPath, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
      fs.renameSync(tmpPath, OUTPUT_PATH);

      console.log(`Wrote ${OUTPUT_PATH} (${count} confirmed exoplanets).`);
      return;
    } catch (err) {
      lastError = err;
      console.warn(
        `Attempt ${attempt + 1}/${MAX_RETRIES + 1} failed: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  console.error(
    `Failed to refresh confirmed exoplanet count: ${lastError instanceof Error ? lastError.message : String(lastError)}`
  );
  process.exit(1);
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isDirectRun) {
  await main();
}
