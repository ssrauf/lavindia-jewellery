// P2 seed/data audit. Uses only an in-memory SQLite database; never touches Wrangler/D1 state.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const root = path.resolve(import.meta.dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const seedSql = read('db/seed.sql');
const migrationSql = read('db/migrations/0001_init.sql');
const productRoot = path.join(root, 'public');
const json = (value, label) => {
  try { return JSON.parse(value); } catch (error) { throw new Error(`${label}: invalid JSON (${error.message})`); }
};

function webpDimensions(file) {
  const bytes = fs.readFileSync(file);
  assert.equal(bytes.toString('ascii', 0, 4), 'RIFF', `${file}: missing RIFF header`);
  assert.equal(bytes.toString('ascii', 8, 12), 'WEBP', `${file}: missing WEBP header`);
  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const type = bytes.toString('ascii', offset, offset + 4);
    const size = bytes.readUInt32LE(offset + 4);
    const data = offset + 8;
    if (type === 'VP8X' && data + 10 <= bytes.length) {
      return [
        1 + bytes[data + 4] + (bytes[data + 5] << 8) + (bytes[data + 6] << 16),
        1 + bytes[data + 7] + (bytes[data + 8] << 8) + (bytes[data + 9] << 16),
      ];
    }
    if (type === 'VP8 ' && data + 12 <= bytes.length && bytes[data + 3] === 0x9d && bytes[data + 4] === 0x01 && bytes[data + 5] === 0x2a) {
      return [bytes.readUInt16LE(data + 6) & 0x3fff, bytes.readUInt16LE(data + 8) & 0x3fff];
    }
    offset = data + size + (size % 2);
  }
  throw new Error(`${file}: unsupported WebP layout; expected VP8X dimensions`);
}

function auditDb() {
  const db = new DatabaseSync(':memory:');
  db.exec(migrationSql);
  db.exec(seedSql);
  return db;
}

const expectedRollups = new Map([
  ['rings', 12], ['earrings', 14], ['necklaces', 12], ['pendants', 11], ['bracelets', 11],
  ['bangles', 11], ['anklets', 10], ['chains', 10], ['mangalsutra', 10], ['nose-pins', 10],
  ['maang-tikka', 10], ['bridal-sets', 10], ['gifting', 10], ['mens', 10],
]);

test('seed is an explicit demo-only refresh and does not reseed an existing catalogue', () => {
  assert.match(seedSql, /^DELETE FROM products WHERE is_demo = 1;/m);
  assert.doesNotMatch(seedSql, /DELETE FROM products\s*;/i);
  assert.doesNotMatch(seedSql, /DROP\s+(?:TABLE|DATABASE)/i);
  assert.equal((seedSql.match(/^INSERT INTO products/gm) ?? []).length, 151);
  assert.equal((seedSql.match(/'published', [01], 1,/g) ?? []).length, 151);
});

test('seed has 151 products, 18 categories, all demos, unique codes, and SQL category rollups', () => {
  const db = auditDb();
  const one = (sql) => db.prepare(sql).get();
  assert.equal(one('SELECT COUNT(*) AS n FROM categories').n, 18);
  assert.equal(one('SELECT COUNT(*) AS n FROM products').n, 151);
  assert.equal(one('SELECT COUNT(*) AS n FROM products WHERE is_demo = 1').n, 151);
  assert.equal(one('SELECT COUNT(*) AS n FROM products WHERE is_demo != 1').n, 0);
  assert.equal(one("SELECT COUNT(*) AS n FROM products WHERE status != 'published'").n, 0);
  assert.equal(one('SELECT COUNT(*) AS n FROM products WHERE price < 0 OR mrp < price').n, 0);
  assert.equal(one("SELECT COUNT(*) AS n FROM products WHERE code NOT GLOB 'JW-[1-9][0-9][0-9][0-9][0-9]'").n, 0);
  assert.equal(one('SELECT COUNT(*) AS n FROM (SELECT code FROM products GROUP BY code HAVING COUNT(*) > 1)').n, 0);
  assert.equal(one('SELECT COUNT(*) AS n FROM (SELECT slug FROM products GROUP BY slug HAVING COUNT(*) > 1)').n, 0);
  assert.equal(one('SELECT COUNT(*) AS n FROM products WHERE category_id NOT IN (SELECT id FROM categories)').n, 0);

  const rows = db.prepare(`
    SELECT COALESCE(parent.slug, category.slug) AS rollup_slug, COUNT(*) AS product_count
    FROM products
    JOIN categories AS category ON category.id = products.category_id
    LEFT JOIN categories AS parent ON parent.id = category.parent_id
    WHERE products.is_demo = 1
    GROUP BY COALESCE(parent.slug, category.slug)
    ORDER BY rollup_slug
  `).all();
  assert.equal(rows.length, expectedRollups.size);
  assert.deepEqual(new Map(rows.map((row) => [row.rollup_slug, row.product_count])), expectedRollups);
  db.close();
});

test('every seeded demo product has 3–4 valid 1000px images and a 480px responsive counterpart', () => {
  const db = auditDb();
  const products = db.prepare(`
    SELECT products.code, products.name, categories.slug AS category_slug,
      COALESCE(parent.slug, categories.slug) AS image_category, products.images
    FROM products
    JOIN categories ON categories.id = products.category_id
    LEFT JOIN categories AS parent ON parent.id = categories.parent_id
    WHERE products.is_demo = 1 ORDER BY products.id
  `).all();
  assert.equal(products.length, 151);
  const referenced = new Set();
  for (const product of products) {
    const images = json(product.images, `${product.code} images`);
    assert.ok(Array.isArray(images), `${product.code}: images must be an array`);
    assert.ok(images.length >= 3 && images.length <= 4, `${product.code}: expected 3–4 images, got ${images.length}`);
    assert.equal(new Set(images.map((image) => image.url)).size, images.length, `${product.code}: duplicate image URL`);
    for (const image of images) {
      assert.equal(typeof image.alt, 'string');
      assert.ok(image.alt.length > 0, `${product.code}: missing alt text`);
      const match = image.url.match(/^\/img\/p\/(.+)-(\d)([abc])-1000\.webp$/);
      assert.ok(match, `${product.code}: invalid product image path ${image.url}`);
      assert.equal(match[1], product.image_category, `${product.code}: image category does not match category rollup`);
      const full = path.join(productRoot, image.url.slice(1));
      const responsive = full.replace(/-1000\.webp$/, '-480.webp');
      assert.ok(fs.existsSync(full), `${product.code}: missing ${image.url}`);
      assert.ok(fs.statSync(full).size > 0, `${product.code}: empty ${image.url}`);
      assert.deepEqual(webpDimensions(full), [1000, 1000], `${product.code}: unexpected dimensions for ${image.url}`);
      assert.ok(fs.existsSync(responsive), `${product.code}: missing responsive counterpart ${responsive}`);
      assert.ok(fs.statSync(responsive).size > 0, `${product.code}: empty responsive counterpart ${responsive}`);
      assert.deepEqual(webpDimensions(responsive), [480, 480], `${product.code}: unexpected responsive dimensions`);
      referenced.add(image.url);
    }
  }
  assert.ok(referenced.size > 0);
  db.close();
});

test('generated asset manifest records bytes, provenance, counterparts, and no owner PII', () => {
  const text = read('docs/ASSET_MANIFEST.csv');
  const lines = text.trimEnd().split('\n');
  assert.equal(lines.length, 352, 'expected 351 image rows plus header');
  assert.match(lines[0], /^asset_path,asset_type,source_path,/);
  assert.doesNotMatch(text, /\b[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}\b/);
  assert.doesNotMatch(text, /\b(?:\+?91[- ]?)?[6-9]\d{9}\b/);
  for (const line of lines.slice(1)) {
    assert.match(line, /scripts\/build-static\.mjs/);
    assert.match(line, /docs\/ASSET_LICENSES\.md/);
    assert.match(line, /Documented project notice/);
  }
});
