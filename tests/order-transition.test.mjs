import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { transitionOrder } from '../src/server/lib/order-transition.ts';

class D1Shim {
  constructor() {
    this.sqlite = new DatabaseSync(':memory:');
    this.sqlite.exec(`
      CREATE TABLE products (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        code TEXT NOT NULL UNIQUE,
        stock INTEGER NOT NULL DEFAULT 0,
        sales_count INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL DEFAULT ''
      );
      CREATE TABLE orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_no TEXT NOT NULL UNIQUE,
        items TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'Pending',
        notes TEXT NOT NULL DEFAULT '',
        tracking TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL DEFAULT ''
      );
    `);
  }

  prepare(sql) {
    const db = this;
    return {
      bind(...args) {
        return {
          async first() { return db.sqlite.prepare(sql).get(...args) ?? null; },
          async all() { return { results: db.sqlite.prepare(sql).all(...args) }; },
          async run() {
            const result = db.sqlite.prepare(sql).run(...args);
            return { meta: { changes: Number(result.changes) } };
          },
        };
      },
    };
  }

  async batch(statements) {
    this.sqlite.exec('BEGIN');
    try {
      const results = [];
      for (const statement of statements) results.push(await statement.bindings());
      this.sqlite.exec('COMMIT');
      return results;
    } catch (error) {
      this.sqlite.exec('ROLLBACK');
      throw error;
    }
  }

  close() { this.sqlite.close(); }
}

// Keep D1's prepare/bind shape while making batch statements executable.
D1Shim.prototype.prepare = function prepare(sql) {
  const db = this;
  return {
    bind(...args) {
      const execute = (method) => db.sqlite.prepare(sql)[method](...args);
      return {
        bindings: async () => ({ meta: { changes: Number(execute('run').changes) } }),
        first: async () => db.sqlite.prepare(sql).get(...args) ?? null,
        all: async () => ({ results: db.sqlite.prepare(sql).all(...args) }),
        run: async () => ({ meta: { changes: Number(execute('run').changes) } }),
      };
    },
  };
};

function seed(db, { stock = 10, items = [{ code: 'JW-10001', qty: 1 }], status = 'Pending' } = {}) {
  db.sqlite.prepare("INSERT INTO products (code, stock) VALUES ('JW-10001', ?)").run(stock);
  db.sqlite.prepare('INSERT INTO orders (order_no, items, status) VALUES (?, ?, ?)').run('LJ-261204-0001', JSON.stringify(items), status);
  return 1;
}

function product(db) { return { ...db.sqlite.prepare('SELECT stock, sales_count FROM products WHERE code = ?').get('JW-10001') }; }
function order(db) { return { ...db.sqlite.prepare('SELECT status, notes, tracking FROM orders WHERE id = 1').get() }; }

test('payment atomically commits the pipeline inventory once and aggregates duplicate SKU lines', async () => {
  const db = new D1Shim();
  seed(db, { stock: 10, items: [{ code: 'JW-10001', qty: 2 }, { code: 'JW-10001', qty: 3 }] });

  let result = await transitionOrder(db, { id: 1, status: 'Paid', now: '2026-12-04T00:00:00.000Z' });
  assert.equal(result.ok, true);
  assert.deepEqual(product(db), { stock: 5, sales_count: 5 });

  result = await transitionOrder(db, { id: 1, status: 'Paid' });
  assert.equal(result.ok, true);
  assert.equal(result.changed, false);
  assert.deepEqual(product(db), { stock: 5, sales_count: 5 });

  for (const status of ['Packed', 'Shipped', 'Delivered']) {
    result = await transitionOrder(db, { id: 1, status });
    assert.equal(result.ok, true);
    assert.equal(order(db).status, status);
  }
  assert.deepEqual(product(db), { stock: 5, sales_count: 5 });
  db.close();
});

test('insufficient aggregate stock and missing SKU refuse payment without clamping or partial writes', async () => {
  const db = new D1Shim();
  seed(db, { stock: 4, items: [{ code: 'JW-10001', qty: 2 }, { code: 'JW-10001', qty: 3 }] });
  let result = await transitionOrder(db, { id: 1, status: 'Paid' });
  assert.equal(result.ok, false);
  assert.equal(result.code, 'INSUFFICIENT_STOCK');
  assert.deepEqual(product(db), { stock: 4, sales_count: 0 });
  assert.equal(order(db).status, 'Pending');

  db.sqlite.prepare("UPDATE orders SET items = '[{\"code\":\"JW-99999\",\"qty\":1}]'").run();
  result = await transitionOrder(db, { id: 1, status: 'Paid' });
  assert.equal(result.ok, false);
  assert.equal(result.code, 'MISSING_SKU');
  assert.deepEqual(product(db), { stock: 4, sales_count: 0 });
  assert.equal(order(db).status, 'Pending');
  db.close();
});

test('notes and tracking are control-character safe and do not alter inventory', async () => {
  const db = new D1Shim();
  seed(db, { stock: 3 });
  const result = await transitionOrder(db, { id: 1, notes: 'Gift\u0000 note', tracking: ' AWB-123\u0007 ' });
  assert.equal(result.ok, true);
  assert.deepEqual(order(db), { status: 'Pending', notes: 'Gift note', tracking: 'AWB-123' });
  assert.deepEqual(product(db), { stock: 3, sales_count: 0 });
  db.close();
});

test('paid cancellation restores stock and sales exactly once, including a retry', async () => {
  const db = new D1Shim();
  seed(db, { stock: 3, items: [{ code: 'JW-10001', qty: 2 }] });
  assert.equal((await transitionOrder(db, { id: 1, status: 'Paid' })).ok, true);
  assert.deepEqual(product(db), { stock: 1, sales_count: 2 });

  let result = await transitionOrder(db, { id: 1, status: 'Cancelled' });
  assert.equal(result.ok, true);
  assert.deepEqual(product(db), { stock: 3, sales_count: 0 });
  result = await transitionOrder(db, { id: 1, status: 'Cancelled', notes: 'duplicate retry' });
  assert.equal(result.ok, true);
  assert.deepEqual(product(db), { stock: 3, sales_count: 0 });
  assert.equal(order(db).notes, 'duplicate retry');
  db.close();
});

test('concurrent payment/cancellation attempts cannot double-apply inventory', async () => {
  const db = new D1Shim();
  seed(db, { stock: 3, items: [{ code: 'JW-10001', qty: 2 }] });
  const results = await Promise.all([
    transitionOrder(db, { id: 1, status: 'Paid' }),
    transitionOrder(db, { id: 1, status: 'Cancelled' }),
  ]);
  const p = product(db);
  assert.ok([1, 3].includes(p.stock), `unexpected stock ${p.stock}`);
  assert.ok([0, 2].includes(p.sales_count), `unexpected sales ${p.sales_count}`);
  assert.equal(p.stock + p.sales_count, 3);
  assert.ok(['Paid', 'Cancelled'].includes(order(db).status));
  assert.equal(results.filter((r) => r.ok).length, 1);
  db.close();
});
