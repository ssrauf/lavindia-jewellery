import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { build } from 'esbuild';

const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, '.test-build', 'catalog-read-filter-search.mjs');
await build({ entryPoints: [path.join(root, 'src/server/lib/catalog-read.ts')], outfile: out, bundle: true, format: 'esm', platform: 'neutral', target: 'es2022', logLevel: 'warning' });
const C = await import(out);

class D1Shim {
  constructor() {
    this.sqlite = new DatabaseSync(':memory:');
    this.statements = 0;
    this.sqlite.exec(fs.readFileSync(path.join(root, 'db/migrations/0001_init.sql'), 'utf8'));
    this.sqlite.exec(fs.readFileSync(path.join(root, 'db/seed.sql'), 'utf8'));
  }
  prepare(sql) {
    this.statements++;
    const db = this;
    return {
      sql,
      args: [],
      bind(...args) { this.args = args; return this; },
      async first() { return db.sqlite.prepare(sql).get(...this.args) ?? null; },
      async all() { return { results: db.sqlite.prepare(sql).all(...this.args) }; },
      async run() {
        const result = db.sqlite.prepare(sql).run(...this.args);
        return { success: true, meta: { changes: Number(result.changes ?? 0), last_row_id: Number(result.lastInsertRowid ?? 0) } };
      },
    };
  }
  async batch(stmts) { return Promise.all(stmts.map((s) => s.all())); }
}

function directIds(db, q, filters = {}) {
  const where = ["(p.status = 'published' OR (p.status='scheduled' AND p.publish_at IS NOT NULL AND p.publish_at <= strftime('%Y-%m-%dT%H:%M:%fZ','now')))"];
  const args = [];
  if (q) { where.push('(p.name LIKE ? OR p.tags LIKE ? OR c.name LIKE ? OR p.material LIKE ? OR p.purity LIKE ? OR p.colour LIKE ?)'); args.push(...Array(6).fill(`%${q}%`)); }
  if (filters.material) { where.push('p.material = ?'); args.push(filters.material); }
  if (filters.purity) { where.push('p.purity = ?'); args.push(filters.purity); }
  if (filters.min != null) { where.push('p.price >= ?'); args.push(filters.min); }
  if (filters.max != null) { where.push('p.price <= ?'); args.push(filters.max); }
  if (filters.occasion) { where.push('p.occasion = ?'); args.push(filters.occasion); }
  if (filters.in_stock) where.push('p.stock > 0');
  return db.prepare(`SELECT p.id FROM products p JOIN categories c ON c.id = p.category_id WHERE ${where.join(' AND ')} ORDER BY p.sales_count DESC, p.id DESC`).all(...args).map((r) => Number(r.id));
}

test('material, purity, price, stock and occasion filters keep snapshot SQL order parity', async () => {
  const db = new D1Shim();
  const filters = { material: 'Gold Plated Brass', purity: '22K Plated', min: 500, max: 2500, occasion: 'Daily Wear', in_stock: true };
  const result = await C.readCatalog(db, { ...filters, sort: 'popular', limit: 24 });
  const expected = directIds(db.sqlite, undefined, filters);
  assert.deepEqual(result.items.map((p) => p.id), expected.slice(0, 24));
  assert.equal(result.total, expected.length);
  assert.ok(result.items.every((p) => p.material === filters.material && p.purity === filters.purity && p.price >= filters.min && p.price <= filters.max && p.occasion === filters.occasion && p.stock > 0));
  db.sqlite.close();
});

test('snapshot typo-tolerant name tokens preserve exact popular ordering', async () => {
  const db = new D1Shim();
  const exact = await C.readCatalog(db, { q: 'necklace', sort: 'popular', limit: 24 });
  const typo = await C.readCatalog(db, { q: 'neckles', sort: 'popular', limit: 24 });
  assert.ok(exact.total > 0);
  const nameOrdered = db.sqlite.prepare("SELECT p.id FROM products p WHERE p.status = 'published' AND lower(p.name) LIKE '%necklace%' ORDER BY p.sales_count DESC, p.id DESC").all().map((r) => Number(r.id));
  assert.deepEqual(typo.items.map((p) => p.id), nameOrdered);
  assert.ok(typo.items.every((p) => /necklace/i.test(p.name)));
  db.sqlite.close();
});

test('oversized SQL fallback stays exact and does not misrepresent typo search', async () => {
  const db = new D1Shim();
  const insert = db.sqlite.prepare("INSERT INTO products (code, slug, name, category_id, price, mrp, status, created_at, updated_at) VALUES (?, ?, 'Overflow product', 1, 10, 10, 'published', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')");
  const used = new Set(db.sqlite.prepare('SELECT code FROM products').all().map((r) => r.code));
  let candidate = 1;
  for (let i = 0; i < 2001; i++) {
    while (used.has(`JW-${String(candidate).padStart(5, '0')}`)) candidate++;
    const code = `JW-${String(candidate++).padStart(5, '0')}`;
    used.add(code);
    insert.run(code, `overflow-${i}`);
  }
  C.invalidateCatalogRead(db);
  const typo = await C.readCatalog(db, { q: 'neckles', sort: 'popular', limit: 24 });
  const exact = await C.readCatalog(db, { q: 'necklace', sort: 'popular', limit: 24 });
  assert.equal(C.catalogReadState(db).products, 0);
  assert.equal(typo.total, 0, 'SQL fallback must not claim snapshot-only typo matches');
  assert.ok(exact.total > 0);
  db.sqlite.close();
});

test('invalid numeric ranges are ignored rather than becoming unbounded SQL predicates', async () => {
  const db = new D1Shim();
  const baseline = await C.readCatalog(db, { limit: 24 });
  const invalid = await C.readCatalog(db, { min: Infinity, max: -1, limit: 24 });
  assert.equal(invalid.total, baseline.total);
  db.sqlite.close();
});
