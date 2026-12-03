import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { build } from 'esbuild';

const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, '.test-build', 'catalog-read.mjs');
await build({ entryPoints: [path.join(root, 'src/server/lib/catalog-read.ts')], outfile: out, bundle: true, format: 'esm', platform: 'neutral', target: 'es2022', logLevel: 'warning' });
const C = await import(out);

class D1Shim {
  constructor() {
    this.sqlite = new DatabaseSync(':memory:');
    this.statements = 0;
    this.sqlite.exec(fs.readFileSync(path.join(root, 'db/migrations/0001_init.sql'), 'utf8'));
    this.sqlite.exec(fs.readFileSync(path.join(root, 'db/seed.sql'), 'utf8'));
  }
  resetMetrics() { this.statements = 0; }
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
        const stmt = db.sqlite.prepare(sql);
        const result = stmt.run(...this.args);
        return { success: true, meta: { changes: Number(result.changes ?? 0), last_row_id: Number(result.lastInsertRowid ?? 0) } };
      },
    };
  }
  async batch(stmts) {
    return Promise.all(stmts.map((s) => s.all()));
  }
}

function directIds(db, page = 1, limit = 24) {
  const rows = db.sqlite.prepare(`SELECT p.id FROM products p JOIN categories c ON c.id = p.category_id
    WHERE (p.status = 'published' OR (p.status='scheduled' AND p.publish_at IS NOT NULL AND p.publish_at <= strftime('%Y-%m-%dT%H:%M:%fZ','now')))
    ORDER BY p.created_at DESC, p.id DESC LIMIT ? OFFSET ?`).all(limit, (page - 1) * limit);
  return rows.map((r) => Number(r.id));
}

let db;
after(() => db?.sqlite.close());

test('cold snapshot has SQL parity for all 151 seeded public products and warm hits do zero reads', async () => {
  db = new D1Shim();
  const seeded = db.sqlite.prepare("SELECT COUNT(*) AS n FROM products WHERE status = 'published'").get().n;
  assert.equal(Number(seeded), 151, 'fixture must remain the 151-product public seed');
  C.invalidateCatalogRead(db);
  db.resetMetrics();
  const cold = await C.readCatalog(db, { sort: 'new', limit: 24 });
  const coldStatements = db.statements;
  assert.equal(cold.total, 151);
  assert.equal(cold.pages, 7);
  assert.ok(coldStatements >= 4, `cold accounting should include version + snapshot statements, got ${coldStatements}`);

  const seen = [];
  for (let page = 1; page <= cold.pages; page++) seen.push(...(await C.readCatalog(db, { sort: 'new', page, limit: 24 })).items.map((p) => p.id));
  assert.deepEqual(seen, [...Array(151)].map((_, i) => directIds(db, Math.floor(i / 24) + 1, 24)[i % 24]));

  db.resetMetrics();
  const warm = await C.readCatalog(db, { sort: 'popular', limit: 8 });
  assert.equal(warm.items.length, 8);
  assert.equal(db.statements, 0, 'fresh-window warm browse must not read D1');
  console.log(`catalog-read measurement (node:sqlite D1 shim; SQL statements only): cold=${coldStatements}, warm=${db.statements}, parity=${seen.length}/151`);
});

test('scheduled and draft products stay hidden, and parent category includes descendants', async () => {
  C.invalidateCatalogRead(db);
  db.sqlite.prepare("INSERT INTO products (code, slug, name, category_id, price, mrp, status, publish_at) VALUES (?, ?, ?, ?, ?, ?, 'draft', NULL)").run('JW-99001', 'hidden-draft', 'Hidden Draft', 1, 1, 1);
  db.sqlite.prepare("INSERT INTO products (code, slug, name, category_id, price, mrp, status, publish_at) VALUES (?, ?, ?, ?, ?, ?, 'scheduled', ?)").run('JW-99002', 'hidden-future', 'Hidden Future', 1, 1, 1, '2999-01-01T00:00:00.000Z');
  const all = await C.readCatalog(db, { q: 'Hidden' });
  assert.equal(all.total, 0);
  const parent = await C.readCatalog(db, { category: 'earrings', limit: 24 });
  const direct = db.sqlite.prepare(`SELECT COUNT(*) AS n FROM products p JOIN categories c ON c.id=p.category_id
    WHERE c.id IN (WITH RECURSIVE descendants(id) AS (SELECT id FROM categories WHERE slug='earrings' UNION ALL SELECT child.id FROM categories child JOIN descendants d ON child.parent_id=d.id) SELECT id FROM descendants)
    AND (p.status='published' OR (p.status='scheduled' AND p.publish_at IS NOT NULL AND p.publish_at <= strftime('%Y-%m-%dT%H:%M:%fZ','now')))`).get().n;
  assert.equal(parent.total, Number(direct));
});

test('concurrent cold reads singleflight per binding', async () => {
  const coldDb = new D1Shim();
  C.invalidateCatalogRead(coldDb);
  coldDb.resetMetrics();
  const [a, b] = await Promise.all([C.readCatalog(coldDb, { limit: 8 }), C.readCatalog(coldDb, { limit: 8 })]);
  assert.deepEqual(a.items.map((p) => p.id), b.items.map((p) => p.id));
  assert.equal(coldDb.statements, 4, `expected one version read and one 3-statement snapshot batch, got ${coldDb.statements}`);
  coldDb.sqlite.close();
});

test('catalogues above the bound use indexed SQL and do not drop rows', async () => {
  const large = new D1Shim();
  const insert = large.sqlite.prepare("INSERT INTO products (code, slug, name, category_id, price, mrp, status, created_at, updated_at) VALUES (?, ?, 'Overflow product', 1, 10, 10, 'published', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')");
  const used = new Set(large.sqlite.prepare('SELECT code FROM products').all().map((r) => r.code));
  let candidate = 1;
  for (let i = 0; i < 2001; i++) {
    while (used.has(`JW-${String(candidate).padStart(5, '0')}`)) candidate++;
    const code = `JW-${String(candidate++).padStart(5, '0')}`;
    used.add(code);
    insert.run(code, `overflow-${i}`);
  }
  C.invalidateCatalogRead(large);
  const result = await C.readCatalog(large, { limit: 24 });
  assert.equal(result.total, 2152);
  assert.equal(C.catalogReadState(large).products, 0, 'oversized catalogue must not be partially cached');
  const first = large.statements;
  large.resetMetrics();
  const second = await C.readCatalog(large, { limit: 24 });
  assert.equal(second.total, 2152);
  assert.equal(first - large.statements, 2, 'repeated overflow skips version read and candidate probe; only fallback queries remain');
  large.sqlite.close();
});
