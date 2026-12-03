// Generates docs/ASSET_MANIFEST.csv from tracked generated images and the seed references.
// This is an audit/reporting tool only; it never changes seed data or a database.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const publicRoot = path.join(root, 'public');
const seedSql = fs.readFileSync(path.join(root, 'db/seed.sql'), 'utf8');
const seedRefs = new Map();
for (const match of seedSql.matchAll(/(\/img\/(?:p|brand)\/[^'"\s]+\.webp)/g)) {
  const asset = match[1];
  seedRefs.set(asset, (seedRefs.get(asset) ?? 0) + 1);
}

const csv = (value) => {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};
const rel = (file) => `/${path.relative(publicRoot, file).split(path.sep).join('/')}`;
const bytesAndHash = (file) => {
  const bytes = fs.readFileSync(file);
  return { bytes: bytes.length, sha256: crypto.createHash('sha256').update(bytes).digest('hex') };
};

function webpDimensions(bytes) {
  if (bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WEBP') return [null, null];
  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const type = bytes.toString('ascii', offset, offset + 4);
    const size = bytes.readUInt32LE(offset + 4);
    const data = offset + 8;
    if (type === 'VP8X' && data + 10 <= bytes.length) {
      const width = 1 + bytes[data + 4] + (bytes[data + 5] << 8) + (bytes[data + 6] << 16);
      const height = 1 + bytes[data + 7] + (bytes[data + 8] << 8) + (bytes[data + 9] << 16);
      return [width, height];
    }
    if (type === 'VP8 ' && data + 12 <= bytes.length && bytes[data + 3] === 0x9d && bytes[data + 4] === 0x01 && bytes[data + 5] === 0x2a) {
      const width = bytes.readUInt16LE(data + 6) & 0x3fff;
      const height = bytes.readUInt16LE(data + 8) & 0x3fff;
      return [width, height];
    }
    offset = data + size + (size % 2);
  }
  return [null, null];
}

function productMeta(fileName) {
  const match = fileName.match(/^(.+)-(\d)([abc])-(480|1000)\.webp$/);
  if (!match) return null;
  const [, category, view, look, width] = match;
  const counterpart = fileName.replace(`-${width}.webp`, `-${width === '1000' ? '480' : '1000'}.webp`);
  return {
    assetType: 'product',
    sourcePath: `assets/raw/${category}-${view}.png`,
    counterpart: `/img/p/${counterpart}`,
    variant: `${view}${look}-${width}`,
    provenance: 'AI-generated project illustration; transformed by scripts/build-static.mjs from the raw source; demo only; no stock-photo or real-identity claim.',
  };
}

function brandMeta(fileName) {
  const stem = fileName.replace(/\.webp$/, '');
  const sourceStem = stem.replace(/-(1280|720|800)$/, '');
  let counterpart = '';
  if (stem.endsWith('-desktop')) counterpart = `/img/brand/${stem}-1280.webp`;
  else if (stem.endsWith('-desktop-1280')) counterpart = `/img/brand/${stem.replace(/-1280$/, '')}.webp`;
  else if (stem.endsWith('-mobile')) counterpart = `/img/brand/${stem}-720.webp`;
  else if (stem.endsWith('-mobile-720')) counterpart = `/img/brand/${stem.replace(/-720$/, '')}.webp`;
  return {
    assetType: 'brand',
    sourcePath: `assets/raw/${sourceStem}.png`,
    counterpart,
    variant: stem,
    provenance: 'AI-generated project illustration; transformed by scripts/build-static.mjs; founder/story imagery is illustrative and not a real-identity claim.',
  };
}

const files = [];
for (const dir of ['img/p', 'img/brand']) {
  const absoluteDir = path.join(publicRoot, dir);
  for (const name of fs.readdirSync(absoluteDir).filter((entry) => entry.endsWith('.webp')).sort()) {
    files.push(path.join(absoluteDir, name));
  }
}
const header = [
  'asset_path', 'asset_type', 'source_path', 'source_exists', 'generation_script', 'generation_command',
  'variant', 'file_size_bytes', 'width_px', 'height_px', 'responsive_counterpart', 'counterpart_exists',
  'seed_reference_count', 'sha256', 'licence', 'rights_status', 'provenance',
];
const rows = [header];
for (const file of files) {
  const assetPath = rel(file);
  const meta = productMeta(path.basename(file)) ?? brandMeta(path.basename(file));
  const content = fs.readFileSync(file);
  const [width, height] = webpDimensions(content);
  const info = bytesAndHash(file);
  const sourceExists = fs.existsSync(path.join(root, meta.sourcePath));
  const counterpartFile = meta.counterpart ? path.join(publicRoot, meta.counterpart.slice(1)) : null;
  rows.push([
    assetPath,
    meta.assetType,
    meta.sourcePath,
    sourceExists ? 1 : 0,
    'scripts/build-static.mjs',
    'npm run build:static',
    meta.variant,
    info.bytes,
    width ?? '',
    height ?? '',
    meta.counterpart,
    counterpartFile && fs.existsSync(counterpartFile) ? 1 : 0,
    seedRefs.get(assetPath) ?? 0,
    info.sha256,
    'Project notice: commercial use permitted; see docs/ASSET_LICENSES.md',
    'Documented project notice; generation-provider terms/receipts are not archived in this repository.',
    meta.provenance,
  ].map(csv));
}

const output = path.join(root, 'docs/ASSET_MANIFEST.csv');
fs.writeFileSync(output, rows.map((row) => row.join(',')).join('\n') + '\n');
console.log(`asset manifest written: ${files.length} image rows -> ${path.relative(root, output)}`);
