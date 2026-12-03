import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(import.meta.dirname, '..');
await build({
  entryPoints: ['src/server/routes/customer-profile.ts'],
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  target: 'es2022',
  outfile: '.test-build/customer-profile.mjs',
  logLevel: 'silent',
});
const { customerProfileApi } = await import(`${pathToFileURL(path.join(root, '.test-build/customer-profile.mjs')).href}?profile-test`);

class D1Shim {
  constructor() { this.sqlite = new DatabaseSync(':memory:'); }
  prepare(sql) {
    const db = this;
    return { bind(...args) {
      const execute = (method) => db.sqlite.prepare(sql)[method](...args);
      return {
        run: async () => ({ meta: { changes: Number(execute('run').changes) } }),
        first: async () => db.sqlite.prepare(sql).get(...args) ?? null,
        all: async () => ({ results: db.sqlite.prepare(sql).all(...args) }),
      };
    } };
  }
  close() { this.sqlite.close(); }
}

const migration = fs.readFileSync(path.join(root, 'db/migrations/0002_customer_profile.sql'), 'utf8');
function seed() {
  const db = new D1Shim();
  db.sqlite.exec(`
    CREATE TABLE sessions (id TEXT PRIMARY KEY, kind TEXT NOT NULL, email TEXT NOT NULL, name TEXT NOT NULL DEFAULT '', picture TEXT NOT NULL DEFAULT '', role TEXT NOT NULL DEFAULT '', csrf TEXT NOT NULL DEFAULT '', expires_at INTEGER NOT NULL);
    CREATE TABLE rate_limits (k TEXT PRIMARY KEY, count INTEGER NOT NULL, reset_at INTEGER NOT NULL);
    CREATE TABLE products (code TEXT PRIMARY KEY, slug TEXT NOT NULL, name TEXT NOT NULL, price INTEGER NOT NULL, mrp INTEGER NOT NULL, images TEXT NOT NULL, status TEXT NOT NULL, publish_at TEXT);
  `);
  db.sqlite.exec(migration);
  db.sqlite.exec(migration); // idempotence check on the synthetic local DB
  const expires = Math.floor(Date.now() / 1000) + 3600;
  db.sqlite.prepare('INSERT INTO sessions (id, kind, email, name, picture, csrf, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run('sess-alice', 'customer', 'alice@example.test', 'Alice', '', 'csrf-alice', expires);
  db.sqlite.prepare('INSERT INTO sessions (id, kind, email, name, picture, csrf, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run('sess-bob', 'customer', 'bob@example.test', 'Bob', '', 'csrf-bob', expires);
  db.sqlite.prepare('INSERT INTO products (code, slug, name, price, mrp, images, status) VALUES (?, ?, ?, ?, ?, ?, ?)').run('JW-11111', 'pearl-studs-11111', 'Pearl Studs', 500, 700, JSON.stringify([{ url: '/img/pearl.webp' }]), 'published');
  db.sqlite.prepare('INSERT INTO products (code, slug, name, price, mrp, images, status) VALUES (?, ?, ?, ?, ?, ?, ?)').run('JW-22222', 'hidden-22222', 'Hidden Design', 600, 800, JSON.stringify([{ url: '/img/hidden.webp' }]), 'draft');
  return db;
}

async function request(db, method, pathName = '/profile', body, session = 'sess-alice', headers = {}) {
  const init = { method, headers: { cookie: `bj_sess=${session}`, ...headers } };
  if (body !== undefined) { init.headers['content-type'] = 'application/json'; init.body = JSON.stringify(body); }
  return customerProfileApi.fetch(new Request(`https://shop.test${pathName}`, init), { DB: db });
}

test('customer profile is session-isolated and returns only safe published wishlist metadata', async () => {
  const db = seed();
  try {
    let response = await request(db, 'GET');
    assert.equal(response.status, 200);
    let payload = await response.json();
    assert.equal(payload.user.email, 'alice@example.test');
    assert.equal(payload.address, null);
    assert.deepEqual(payload.wishlist, []);
    assert.equal(typeof payload.csrf, 'string');

    response = await request(db, 'POST', '/profile', { wishlist_codes: ['JW-11111', 'JW-22222'] });
    assert.equal(response.status, 403, 'writes require the server-issued CSRF token');

    response = await request(db, 'POST', '/profile', { wishlist_codes: ['JW-11111', 'JW-22222'] }, 'sess-alice', { 'x-csrf-token': 'csrf-alice', origin: 'https://attacker.test' });
    assert.equal(response.status, 403, 'writes reject a cross-origin request even with a stolen-looking token');

    response = await request(db, 'POST', '/profile', {
      wishlist_codes: ['JW-11111', 'JW-22222'],
      address: { line1: '1 Main Road', line2: 'Banjara Hills', landmark: '', pin: '500034', city: 'Hyderabad', state: 'Telangana', type: 'Home' },
    }, 'sess-alice', { 'x-csrf-token': 'csrf-alice', origin: 'https://shop.test' });
    assert.equal(response.status, 200);
    payload = await response.json();
    assert.equal(payload.address.city, 'Hyderabad');
    assert.deepEqual(payload.wishlist.map((item) => item.code), ['JW-11111'], 'draft products never become public wishlist metadata');
    assert.equal(payload.wishlist[0].name, 'Pearl Studs');
    assert.equal('email' in payload.wishlist[0], false);

    response = await request(db, 'GET', '/profile', undefined, 'sess-bob');
    assert.equal(response.status, 200);
    payload = await response.json();
    assert.equal(payload.address, null);
    assert.deepEqual(payload.wishlist, [], 'one account cannot read another account profile');

    response = await request(db, 'POST', '/profile', { address: null }, 'sess-alice', { 'x-csrf-token': 'csrf-alice', origin: 'https://shop.test' });
    assert.equal(response.status, 200);
    payload = await response.json();
    assert.equal(payload.address, null, 'forget removes the server-side saved address');

    response = await request(db, 'POST', '/profile', { wishlist_codes: ['not-a-code'] }, 'sess-alice', { 'x-csrf-token': 'csrf-alice', origin: 'https://shop.test' });
    assert.equal(response.status, 400, 'wishlist codes are strictly validated');
  } finally { db.close(); }
});
