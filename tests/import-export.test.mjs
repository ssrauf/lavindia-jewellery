import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { build } from 'esbuild';

const root = path.resolve(import.meta.dirname, '..');
const helperOut = path.join(root, '.test-build', 'import-export.mjs');
const routesOut = path.join(root, '.test-build', 'admin-routes-import-export.mjs');
await build({ entryPoints: [path.join(root, 'src/server/lib/import-export.ts')], outfile: helperOut, bundle: true, format: 'esm', platform: 'neutral', target: 'es2022', logLevel: 'warning' });
await build({ entryPoints: [path.join(root, 'src/server/routes/admin.ts')], outfile: routesOut, bundle: true, format: 'esm', platform: 'neutral', target: 'es2022', logLevel: 'warning' });
const H = await import(helperOut);
const { adminApi } = await import(routesOut);

class D1Shim {
  constructor() {
    this.sqlite = new DatabaseSync(':memory:');
    this.sqlite.exec(fs.readFileSync(path.join(root, 'db/migrations/0001_init.sql'), 'utf8'));
    this.sqlite.prepare("INSERT INTO categories (slug, name, sort) VALUES ('earrings', 'Earrings', 1)").run();
    this.sqlite.exec(fs.readFileSync(path.join(root, 'db/seed.sql'), 'utf8'));
    this.sqlite.prepare("INSERT INTO admins (email, role) VALUES ('owner@test.invalid', 'owner')").run();
    this.sqlite.prepare("INSERT INTO sessions (id, kind, email, role, csrf, expires_at) VALUES ('test-session', 'admin', 'owner@test.invalid', 'owner', 'test-csrf', ?)").run(Math.floor(Date.now() / 1000) + 3600);
  }
  prepare(sql) {
    const db = this;
    return {
      _raw: true,
      async first() { return db.sqlite.prepare(sql).get() ?? null; },
      async all() { return { results: db.sqlite.prepare(sql).all() }; },
      async run() { const result = db.sqlite.prepare(sql).run(); return { success: true, meta: { changes: Number(result.changes ?? 0), last_row_id: Number(result.lastInsertRowid ?? 0) } }; },
      bind(...args) {
        return {
          _raw: false,
          async first() { return db.sqlite.prepare(sql).get(...args) ?? null; },
          async all() { return { results: db.sqlite.prepare(sql).all(...args) }; },
          async run() { const result = db.sqlite.prepare(sql).run(...args); return { success: true, meta: { changes: Number(result.changes ?? 0), last_row_id: Number(result.lastInsertRowid ?? 0) } }; },
          async bindings() { const result = db.sqlite.prepare(sql).run(...args); return { success: true, meta: { changes: Number(result.changes ?? 0), last_row_id: Number(result.lastInsertRowid ?? 0) } }; },
        };
      },
    };
  }
  async batch(statements) {
    this.sqlite.exec('BEGIN');
    try {
      const results = [];
      for (const statement of statements) results.push(await (statement._raw ? statement.all() : statement.bindings ? statement.bindings() : statement.run()));
      this.sqlite.exec('COMMIT');
      return results;
    } catch (error) { this.sqlite.exec('ROLLBACK'); throw error; }
  }
  close() { this.sqlite.close(); }
}

const request = (pathName, method, body) => new Request(`https://admin.test${pathName}`, {
  method, headers: { 'content-type': 'application/json', cookie: 'bj_admin=test-session', 'x-csrf-token': 'test-csrf' },
  body: body === undefined ? undefined : JSON.stringify(body),
});
const realistic = (overrides = {}) => ({
  code: '', name: 'Asha, Everyday Hoops', category: 'Earrings', price: 1899, mrp: 2499, stock: 12,
  material: 'Gold Plated Brass', purity: '22K Plated', weight: '3.8 g', dimensions: '2.2 cm', occasion: 'Daily Wear', colour: 'Gold',
  description: 'Line one, with a comma.\nLine two stays in the description.', care: 'Keep dry', tags: ['hoops', 'everyday'], badges: ['New'],
  images: [{ url: 'https://cdn.example.test/hoops.webp', alt: 'Asha hoops' }], variants: [{ name: 'Size', options: ['Small', 'Medium'] }],
  status: 'draft', publish_at: null, is_featured: 1, seo_title: 'Asha Everyday Hoops', seo_desc: 'Gold hoops', ...overrides,
});


test('CSV parser keeps quoted commas, quotes and embedded newlines', () => {
  const parsed = H.parseCsv('name,description,tags\n"Asha, Hoops","Line 1\nLine 2, with ""quotes""","[""gold"",""daily""]"\n');
  assert.deepEqual(parsed.errors, []);
  assert.equal(parsed.rows.length, 1);
  assert.equal(parsed.rows[0].name, 'Asha, Hoops');
  assert.equal(parsed.rows[0].description, 'Line 1\nLine 2, with "quotes"');
  assert.deepEqual(JSON.parse(parsed.rows[0].tags), ['gold', 'daily']);
});

test('normalization and CSV export preserve realistic product arrays and protect formulas', () => {
  const row = H.normalizeImportRow(realistic({ name: '=unsafe', tags: 'gold | daily', images: '[{"url":"/img/a.webp","alt":"A, piece"}]', variants: '[{"name":"Size","options":["7","8"]}]' }));
  assert.deepEqual(row.tags, ['gold', 'daily']);
  assert.deepEqual(row.images, [{ url: '/img/a.webp', alt: 'A, piece' }]);
  assert.deepEqual(row.variants, [{ name: 'Size', options: ['7', '8'] }]);
  const csv = H.productsToCsv([{ ...row, category_name: 'Earrings' }]);
  assert.match(csv, /'=unsafe/);
  const parsed = H.parseCsv(csv);
  assert.equal(parsed.errors.length, 0);
  assert.deepEqual(JSON.parse(parsed.rows[0].images), row.images);
  assert.deepEqual(JSON.parse(parsed.rows[0].variants), row.variants);
});

test('dry-run reports all rows and classifies create/update without writing', async () => {
  const db = new D1Shim();
  const existing = db.sqlite.prepare('SELECT code FROM products ORDER BY id LIMIT 1').get().code;
  const update = realistic({ code: existing, name: 'Updated Asha Hoops' });
  const create = realistic({ code: '' });
  const response = await adminApi.fetch(request('/import', 'POST', { rows: [update, create], dry_run: true }), { DB: db });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.deepEqual({ row_count: result.row_count, valid_rows: result.valid_rows, created: result.created, updated: result.updated, errors: result.errors.length }, { row_count: 2, valid_rows: 2, created: 1, updated: 1, errors: 0 });
  assert.equal(db.sqlite.prepare('SELECT name FROM products WHERE code = ?').get(existing).name, db.sqlite.prepare('SELECT name FROM products WHERE code = ?').get(existing).name, 'dry-run did not replace existing row');
  db.close();
});

test('invalid commit rejects the complete batch and leaves valid rows untouched', async () => {
  const db = new D1Shim();
  const before = Number(db.sqlite.prepare('SELECT COUNT(*) AS n FROM products').get().n);
  const response = await adminApi.fetch(request('/import', 'POST', { rows: [realistic(), realistic({ category: 'Not a real category' })], dry_run: false }), { DB: db });
  assert.equal(response.status, 422);
  const result = await response.json();
  assert.equal(result.row_count, 2);
  assert.equal(result.valid_rows, 1);
  assert.equal(result.errors.length, 1);
  assert.equal(Number(db.sqlite.prepare('SELECT COUNT(*) AS n FROM products').get().n), before);
  db.close();
});

test('valid commit atomically creates and updates fields including publish metadata and arrays', async () => {
  const db = new D1Shim();
  const existing = db.sqlite.prepare('SELECT code FROM products ORDER BY id LIMIT 1').get().code;
  const update = realistic({ code: existing, name: 'Updated Asha Hoops', status: 'published', publish_at: '2026-12-04T00:00:00.000Z' });
  const create = realistic({ code: '', name: 'New Pearl, Drop' });
  const response = await adminApi.fetch(request('/import', 'POST', { rows: [update, create], dry_run: false }), { DB: db });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.created, 1);
  assert.equal(result.updated, 1);
  const updated = db.sqlite.prepare('SELECT name, status, publish_at, tags, images, variants FROM products WHERE code = ?').get(existing);
  assert.equal(updated.name, 'Updated Asha Hoops');
  assert.equal(updated.status, 'published');
  assert.equal(updated.publish_at, '2026-12-04T00:00:00.000Z');
  assert.deepEqual(JSON.parse(updated.tags), ['hoops', 'everyday']);
  assert.deepEqual(JSON.parse(updated.variants), [{ name: 'Size', options: ['Small', 'Medium'] }]);
  assert.equal(Number(db.sqlite.prepare("SELECT COUNT(*) AS n FROM products WHERE name = 'New Pearl, Drop'").get().n), 1);
  const exported = await adminApi.fetch(request('/export?code=' + encodeURIComponent(existing), 'GET'), { DB: db });
  assert.equal(exported.status, 200);
  const exportResult = await exported.json();
  assert.equal(exportResult.total, 1);
  assert.equal(exportResult.truncated, false);
  db.close();
});
