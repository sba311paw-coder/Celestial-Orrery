#!/usr/bin/env node
/**
 * Self-hosts verified public-domain NASA 3D Resources assets locally under `public/nasa/`.
 * Plain Node 22, built-in fetch, zero extra npm packages.
 *
 * Downloads sequentially:
 * - 9 spacecraft `.glb` models -> `public/nasa/models/<id>.glb`
 * - 17 planetary & lunar surface maps -> `public/nasa/maps/<id>.jpg`
 * - 3 asteroid shape models (Bennu, Kleopatra, Toutatis) -> `public/nasa/shapes/<id>.stl`
 * Also copies Three.js's built-in glTF Draco decoders into `public/nasa/draco/`
 * so Draco-compressed NASA `.glb` models decode locally with zero CDN calls.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const ASSET_LIST_PATH = path.join(ROOT_DIR, 'src', 'data', 'nasaSelfHostedAssets.json');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const MANIFEST_PATH = path.join(PUBLIC_DIR, 'nasa', 'manifest.json');
const DRACO_SRC_DIR = path.join(
  ROOT_DIR,
  'node_modules',
  'three',
  'examples',
  'jsm',
  'libs',
  'draco',
  'gltf'
);
const DRACO_DEST_DIR = path.join(PUBLIC_DIR, 'nasa', 'draco');

const UPSTREAM_BASE = 'https://raw.githubusercontent.com/nasa/NASA-3D-Resources/master/';
const MAX_SINGLE_FILE_BYTES = 25 * 1024 * 1024; // 25 MiB Cloudflare Pages cap
const MAX_RETRIES = 2;

/**
 * Validates binary magic bytes / container headers for `.glb`, `.jpg`, and `.stl` files.
 * Throws a descriptive Error on invalid or corrupted payloads so broken files are never written.
 *
 * @param {'glb' | 'jpg' | 'stl'} kind
 * @param {Uint8Array} bytes
 * @param {string} [label]
 */
export function validateAssetMagicBytes(kind, bytes, label = kind) {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 12) {
    throw new Error(`${label}: payload too small (${bytes?.byteLength ?? 0} bytes)`);
  }
  if (bytes.byteLength > MAX_SINGLE_FILE_BYTES) {
    throw new Error(
      `${label}: file exceeds 25 MiB cap (${(bytes.byteLength / (1024 * 1024)).toFixed(2)} MiB)`
    );
  }

  if (kind === 'glb') {
    // glTF binary magic header: 'glTF' (0x67 0x6C 0x54 0x46), version 2 (uint32 LE)
    const isGltfMagic =
      bytes[0] === 0x67 && bytes[1] === 0x6c && bytes[2] === 0x54 && bytes[3] === 0x46;
    if (!isGltfMagic) {
      throw new Error(
        `${label}: invalid GLB magic bytes (got 0x${Buffer.from(bytes.subarray(0, 4)).toString('hex')}, expected 'glTF')`
      );
    }
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const version = view.getUint32(4, true);
    const declaredLen = view.getUint32(8, true);
    if (version !== 2) {
      throw new Error(`${label}: unsupported GLB version ${version} (expected 2)`);
    }
    if (declaredLen < 20 || declaredLen > bytes.byteLength) {
      throw new Error(
        `${label}: invalid GLB declared length ${declaredLen} vs ${bytes.byteLength} bytes`
      );
    }
    return true;
  }

  if (kind === 'jpg') {
    // JPEG SOI marker FF D8 FF
    if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
      throw new Error(
        `${label}: invalid JPEG magic bytes (got 0x${Buffer.from(bytes.subarray(0, 3)).toString('hex')}, expected FFD8FF)`
      );
    }
    return true;
  }

  if (kind === 'stl') {
    // Binary STL: 80-byte header + uint32 LE triangle count + 50 bytes per triangle
    if (bytes.byteLength >= 84) {
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const triCount = view.getUint32(80, true);
      if (triCount > 0 && 84 + triCount * 50 === bytes.byteLength) {
        return true;
      }
    }
    // ASCII STL: starts with 'solid' and contains 'facet' / 'endsolid'
    const headText = Buffer.from(bytes.subarray(0, Math.min(256, bytes.byteLength)))
      .toString('utf8')
      .trimStart()
      .toLowerCase();
    const tailStart = Math.max(0, bytes.byteLength - 256);
    const tailText = Buffer.from(bytes.subarray(tailStart)).toString('utf8').toLowerCase();
    if (headText.startsWith('solid') && tailText.includes('endsolid')) {
      return true;
    }
    throw new Error(
      `${label}: invalid STL payload (neither valid binary STL triangle count nor ASCII solid/endsolid)`
    );
  }

  throw new Error(`${label}: unsupported asset kind '${kind}'`);
}

function encodeRepoPath(repoPath) {
  return repoPath
    .replace(/^\/+/, '')
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
}

async function fetchWithRetry(url, label) {
  let lastError = null;
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'CelestialOrreryAssetFetcher/1.0 (+https://celestial-orrery.pages.dev)',
        },
        signal: AbortSignal.timeout(45_000),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} ${res.statusText}`);
      }
      const ab = await res.arrayBuffer();
      return new Uint8Array(ab);
    } catch (err) {
      lastError = err;
      if (attempt < MAX_RETRIES) {
        await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
      }
    }
  }
  throw new Error(`${label}: failed after ${MAX_RETRIES + 1} attempts (${lastError?.message ?? lastError})`);
}

function copyDracoDecoders() {
  if (!fs.existsSync(DRACO_SRC_DIR)) {
    throw new Error(`Three.js Draco decoder directory not found at ${DRACO_SRC_DIR}`);
  }
  fs.mkdirSync(DRACO_DEST_DIR, { recursive: true });
  const files = ['draco_decoder.js', 'draco_decoder.wasm', 'draco_wasm_wrapper.js'];
  const copied = [];
  for (const name of files) {
    const src = path.join(DRACO_SRC_DIR, name);
    const dest = path.join(DRACO_DEST_DIR, name);
    if (!fs.existsSync(src)) {
      throw new Error(`Missing Three.js Draco decoder file: ${src}`);
    }
    fs.copyFileSync(src, dest);
    const stat = fs.statSync(dest);
    copied.push({ name, bytes: stat.size });
  }
  return copied;
}

export async function runFetchNasaAssets() {
  const assetSpecs = JSON.parse(fs.readFileSync(ASSET_LIST_PATH, 'utf8'));
  const manifestEntries = [];
  let totalBytes = 0;

  console.log(`Fetching ${assetSpecs.length} NASA public-domain assets sequentially...`);

  for (const spec of assetSpecs) {
    const url = `${UPSTREAM_BASE}${encodeRepoPath(spec.repoPath)}`;
    const destPath = path.join(PUBLIC_DIR, spec.localPath.replace(/^\/+/, ''));

    process.stdout.write(`  [${spec.category}] ${spec.id} ... `);
    const bytes = await fetchWithRetry(url, spec.id);
    validateAssetMagicBytes(spec.kind, bytes, spec.id);

    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    fs.writeFileSync(destPath, bytes);

    const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
    totalBytes += bytes.byteLength;
    manifestEntries.push({
      id: spec.id,
      category: spec.category,
      repoPath: spec.repoPath,
      localPath: spec.localPath,
      bytes: bytes.byteLength,
      sha256,
    });

    console.log(`OK (${(bytes.byteLength / 1024).toFixed(1)} KB)`);
  }

  const dracoFiles = copyDracoDecoders();
  const dracoBytes = dracoFiles.reduce((sum, f) => sum + f.bytes, 0);
  console.log(
    `Copied ${dracoFiles.length} Three.js glTF Draco decoder files (${(dracoBytes / 1024).toFixed(1)} KB).`
  );

  const manifest = {
    generatedAt: new Date().toISOString(),
    source: 'https://github.com/nasa/NASA-3D-Resources (Public Domain)',
    count: manifestEntries.length,
    totalBytes,
    assets: manifestEntries,
  };
  fs.mkdirSync(path.dirname(MANIFEST_PATH), { recursive: true });
  fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

  console.log(
    `Done. Wrote ${manifestEntries.length} NASA assets (${(totalBytes / (1024 * 1024)).toFixed(2)} MB) + manifest at public/nasa/manifest.json.`
  );
  return manifest;
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  runFetchNasaAssets().catch((err) => {
    console.error('ERROR fetching NASA assets:', err?.message ?? err);
    process.exit(1);
  });
}
