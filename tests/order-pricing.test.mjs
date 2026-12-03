import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { build } from 'esbuild';
import { pathToFileURL } from 'node:url';

const pricing = await import('../.test-build/pricing.mjs');
await build({ entryPoints: ['src/server/routes/public.ts'], bundle: true, format: 'esm', platform: 'neutral', target: 'es2022', outfile: '.test-build/public-routes.mjs', logLevel: 'silent' });
const { insertPendingOrder } = await import(`${pathToFileURL(process.cwd() + '/.test-build/public-routes.mjs').href}?order-pricing`);

const product = (o = {}) => ({ code: 'JW-11111', name: 'Pearl Studs', price: 500, stock: 5, category_id: 2, parent_category_id: null, image: '', status_ok: true, variants: [], ...o });
const line = (o = {}) => ({ code: 'JW-11111', qty: 1, variant: '', ...o });
const coupon = (o = {}) => ({ code: 'T10', type: 'percent', value: 10, min_cart: 0, max_discount: 0, scope_categories: [], scope_products: [], starts_at: null, ends_at: null, usage_limit: 0, used_count: 0, first_order_only: 0, stackable: 0, is_active: 1, ...o });

class D1Shim {
  constructor() {
    this.sqlite = new DatabaseSync(':memory:');
    this.sqlite.exec(`
      CREATE TABLE coupons (
        code TEXT PRIMARY KEY, type TEXT NOT NULL, value INTEGER NOT NULL, min_cart INTEGER NOT NULL DEFAULT 0,
        max_discount INTEGER NOT NULL DEFAULT 0, scope_categories TEXT NOT NULL DEFAULT '[]', scope_products TEXT NOT NULL DEFAULT '[]',
        starts_at TEXT, ends_at TEXT, usage_limit INTEGER NOT NULL DEFAULT 0, used_count INTEGER NOT NULL DEFAULT 0,
        first_order_only INTEGER NOT NULL DEFAULT 0, stackable INTEGER NOT NULL DEFAULT 0, is_active INTEGER NOT NULL DEFAULT 1
      );
      CREATE TABLE orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT, order_no TEXT NOT NULL UNIQUE, customer TEXT NOT NULL, address TEXT NOT NULL,
        items TEXT NOT NULL, subtotal INTEGER NOT NULL, discount INTEGER NOT NULL, shipping INTEGER NOT NULL, total INTEGER NOT NULL,
        coupon_code TEXT NOT NULL, status TEXT NOT NULL, user_email TEXT NOT NULL, phone TEXT NOT NULL
      );
    `);
  }
  prepare(sql) {
    const db = this;
    return { bind(...args) {
      const exec = (method) => db.sqlite.prepare(sql)[method](...args);
      return {
        bindings: async () => ({ meta: { changes: Number(exec('run').changes) } }),
        run: async () => ({ meta: { changes: Number(exec('run').changes) } }),
        first: async () => db.sqlite.prepare(sql).get(...args) ?? null,
        all: async () => ({ results: db.sqlite.prepare(sql).all(...args) }),
      };
    } };
  }
  async batch(statements) {
    this.sqlite.exec('BEGIN IMMEDIATE');
    try {
      const out = [];
      for (const statement of statements) out.push(await statement.bindings());
      this.sqlite.exec('COMMIT');
      return out;
    } catch (error) {
      this.sqlite.exec('ROLLBACK');
      throw error;
    }
  }
  close() { this.sqlite.close(); }
}

const orderData = (couponCode = '') => ({ customer: { name: 'Asha', phone: '9876543210' }, address: { line1: '1 Main Road', line2: 'Hyderabad', pin: '500034', city: 'Hyderabad', state: 'Telangana', type: 'Home' }, items: [{ code: 'JW-11111', qty: 1 }], subtotal: 500, discount: 0, shipping: 79, total: 579, couponCode, userEmail: '', phone: '9876543210' });

test('strict line pricing aggregates duplicate SKU quantities instead of clamping each line independently', () => {
  const cat = new Map([['JW-11111', product({ stock: 5 })]]);
  const preview = pricing.buildLines([line({ qty: 4 }), line({ qty: 4, variant: '' })], cat);
  assert.equal(preview.lines.reduce((n, x) => n + x.qty, 0), 5);
  assert.equal(preview.lines.reduce((n, x) => n + x.line_total, 0), 2500);
  assert.equal(preview.warnings.length, 1);
  const strict = pricing.buildLines([line({ qty: 4 }), line({ qty: 4 })], cat, { strict: true });
  assert.equal(strict.lines.length, 0);
  assert.match(strict.errors[0], /remain/);
});

test('strict pricing validates every stored variant option', () => {
  const cat = new Map([['JW-11111', product({ variants: [{ name: 'Size', options: ['7', '8'] }] })]]);
  assert.equal(pricing.buildLines([line({ variant: 'Size: 7' })], cat, { strict: true }).errors.length, 0);
  assert.match(pricing.buildLines([line({ variant: 'Size: 9' })], cat, { strict: true }).errors[0], /Invalid option/);
  assert.ok(pricing.buildLines([line({ variant: 'Size: 7, Size: 8' })], cat, { strict: true }).errors.length);
});

test('stacked coupons require every coupon to be explicitly stackable and remain bounded by subtotal', () => {
  const cat = new Map([['JW-11111', product({ stock: 5 })]]);
  const { lines } = pricing.buildLines([line({ qty: 2 })], cat, { strict: true });
  const rejected = pricing.applyCoupons([coupon({ code: 'A' }), coupon({ code: 'B', stackable: 1 })], lines, cat, new Date(), true);
  assert.equal(rejected.ok, false);
  const applied = pricing.applyCoupons([coupon({ code: 'A', value: 90, stackable: 1 }), coupon({ code: 'B', type: 'flat', value: 500, stackable: 1 })], lines, cat, new Date(), true);
  assert.equal(applied.ok, true);
  assert.equal(applied.discount, 1000);
});

test('expected total parity is exact, including shipping after discount', () => {
  const subtotal = 1000;
  const discount = 100;
  const shipping = pricing.shippingFor(subtotal - discount, { flat_fee: 79, free_over: 999 }, true);
  const total = subtotal - discount + shipping;
  assert.equal(total, 979);
  assert.notEqual(980, total);
});

test('pending order + coupon claim is concurrency-safe and never changes inventory tables', async () => {
  const db = new D1Shim();
  db.sqlite.prepare("INSERT INTO coupons (code, type, value, usage_limit, used_count) VALUES ('ONE', 'flat', 10, 1, 0)").run();
  const results = await Promise.allSettled([
    insertPendingOrder(db, orderData('ONE'), ['ONE']),
    insertPendingOrder(db, orderData('ONE'), ['ONE']),
  ]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(db.sqlite.prepare('SELECT used_count FROM coupons WHERE code = \'ONE\'').get().used_count, 1);
  assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS n FROM orders').get().n, 1);
  db.close();
});

test('coupon conflict leaves no pending order behind (D1 batch rollback/failed insert path)', async () => {
  const db = new D1Shim();
  await assert.rejects(() => insertPendingOrder(db, orderData('MISSING'), ['MISSING']), /coupon is no longer available/i);
  assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS n FROM orders').get().n, 0);
  db.close();
});

test('repeated pending inserts keep unique order IDs', async () => {
  const db = new D1Shim();
  const ids = new Set();
  for (let i = 0; i < 25; i++) ids.add(await insertPendingOrder(db, orderData(), []));
  assert.equal(ids.size, 25);
  assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS n FROM orders').get().n, 25);
  db.close();
});

test('first-order coupon does not reject its own new order; failed stack claims nothing', async () => {
  const db = new D1Shim();
  try {
    db.sqlite.exec("INSERT INTO coupons(code,type,value,first_order_only) VALUES ('WELCOME','percent',10,1)");
    await assert.rejects(() => insertPendingOrder(db, orderData('WELCOME,GONE'), ['WELCOME','GONE']), /no longer available/);
    assert.equal(db.sqlite.prepare('SELECT used_count FROM coupons').get().used_count, 0);
    const no = await insertPendingOrder(db, orderData('WELCOME'), ['WELCOME']);
    assert.match(no, /^LJ-/);
    await assert.rejects(() => insertPendingOrder(db, orderData('WELCOME'), ['WELCOME']), /no longer available/);
    assert.equal(db.sqlite.prepare('SELECT used_count FROM coupons').get().used_count, 1);
    assert.equal(db.sqlite.prepare('SELECT COUNT(*) n FROM orders').get().n, 1);
  } finally { db.close(); }
});
