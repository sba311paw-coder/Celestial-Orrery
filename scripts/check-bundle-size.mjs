#!/usr/bin/env node
/**
 * Bundle size guard for Celestial Orrery first-load core entry.
 * Fails (exit code 1) if the main JS entry referenced by dist/index.html exceeds:
 *   - 1.5 MiB raw (1,572,864 bytes)
 *   - 450 KiB gzip (460,800 bytes)
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const MAX_RAW_BYTES = Math.round(1.5 * 1024 * 1024); // 1,572,864 B (1.5 MiB)
const MAX_GZIP_BYTES = 450 * 1024; // 460,800 B (450 KiB)

const distDir = path.resolve(process.cwd(), 'dist');
const indexPath = path.join(distDir, 'index.html');
const assetsDir = path.join(distDir, 'assets');

function formatKiB(bytes) {
  return `${(bytes / 1024).toFixed(1)} KiB`;
}

function formatMiB(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
}

function walkSize(dir) {
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      total += walkSize(full);
    } else if (entry.isFile()) {
      total += fs.statSync(full).size;
    }
  }
  return total;
}

if (!fs.existsSync(indexPath) || !fs.existsSync(assetsDir)) {
  console.error('dist/ not found. Run `npm run build` first.');
  process.exit(1);
}

const indexHtml = fs.readFileSync(indexPath, 'utf8');
const entryMatch = indexHtml.match(/<script\b[^>]*\bsrc=["'](\/assets\/[^"']+\.js)["'][^>]*>/i);
if (!entryMatch) {
  console.error('Could not find main module script entry in dist/index.html.');
  process.exit(1);
}

const mainEntryRel = entryMatch[1].replace(/^\//, '');
const mainEntryPath = path.join(distDir, mainEntryRel);
if (!fs.existsSync(mainEntryPath)) {
  console.error(`Main entry file missing: ${mainEntryPath}`);
  process.exit(1);
}

const mainBuf = fs.readFileSync(mainEntryPath);
const mainRaw = mainBuf.length;
const mainGzip = zlib.gzipSync(mainBuf, { level: 9 }).length;

// Collect all modulepreload JS files referenced directly by index.html (informational)
const preloadPattern = /<link\b[^>]*rel=["']modulepreload["'][^>]*href=["'](\/assets\/[^"']+\.js)["'][^>]*>/gi;
const preloadEntries = [];
let preloadMatch = preloadPattern.exec(indexHtml);
while (preloadMatch !== null) {
  const rel = preloadMatch[1].replace(/^\//, '');
  const full = path.join(distDir, rel);
  if (fs.existsSync(full)) {
    const buf = fs.readFileSync(full);
    preloadEntries.push({
      file: path.basename(rel),
      raw: buf.length,
      gzip: zlib.gzipSync(buf, { level: 9 }).length,
    });
  }
  preloadMatch = preloadPattern.exec(indexHtml);
}

const jsChunks = fs
  .readdirSync(assetsDir)
  .filter((name) => name.endsWith('.js'))
  .map((name) => {
    const buf = fs.readFileSync(path.join(assetsDir, name));
    return {
      file: name,
      raw: buf.length,
      gzip: zlib.gzipSync(buf, { level: 9 }).length,
    };
  })
  .sort((a, b) => b.raw - a.raw);

const totalDistBytes = walkSize(distDir);

console.log('=== Celestial Orrery Bundle Size Report ===');
console.log(
  `Main JS entry: ${path.basename(mainEntryRel)} — ${formatMiB(mainRaw)} (${mainRaw.toLocaleString()} B) raw | ${formatKiB(mainGzip)} (${mainGzip.toLocaleString()} B) gzip`
);
if (preloadEntries.length > 0) {
  const preloadRaw = preloadEntries.reduce((sum, item) => sum + item.raw, 0);
  const preloadGzip = preloadEntries.reduce((sum, item) => sum + item.gzip, 0);
  const preloadNames = preloadEntries.map((item) => item.file).join(', ');
  console.log(
    `Modulepreloaded vendor chunks (${preloadEntries.length}: ${preloadNames}): ${formatKiB(preloadRaw)} raw | ${formatKiB(preloadGzip)} gzip`
  );
  console.log(
    `Total initial JS (entry + preloaded vendors): ${formatMiB(mainRaw + preloadRaw)} raw | ${formatKiB(mainGzip + preloadGzip)} gzip`
  );
}
console.log(`Total JS chunks in dist/assets: ${jsChunks.length}`);
console.log(`Total dist/ size: ${formatMiB(totalDistBytes)}`);
console.log('');
console.log('Top 10 JS chunks by raw size:');
for (const chunk of jsChunks.slice(0, 10)) {
  console.log(
    `  - ${chunk.file.padEnd(44)} ${formatKiB(chunk.raw).padStart(10)} raw | ${formatKiB(chunk.gzip).padStart(9)} gzip`
  );
}
console.log('');

const rawOk = mainRaw <= MAX_RAW_BYTES;
const gzipOk = mainGzip <= MAX_GZIP_BYTES;

console.log(
  `Budget check (raw <= ${formatMiB(MAX_RAW_BYTES)}):   ${rawOk ? 'PASS' : 'FAIL'} (${formatMiB(mainRaw)})`
);
console.log(
  `Budget check (gzip <= ${formatKiB(MAX_GZIP_BYTES)}): ${gzipOk ? 'PASS' : 'FAIL'} (${formatKiB(mainGzip)})`
);

if (!rawOk || !gzipOk) {
  console.error('\nMain JS entry exceeds first-load size budget.');
  process.exit(1);
}
