import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';

const route = readFileSync(new URL('../src/server/routes/admin.ts', import.meta.url), 'utf8');
await build({
  entryPoints: ['src/server/routes/admin.ts'],
  outfile: '.test-build/admin-revert.mjs',
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  target: 'es2022',
  logLevel: 'silent',
});
const { canonicalSnapshot } = await import('../.test-build/admin-revert.mjs?revert-test');

test('audit snapshots compare independent of object key order but preserve array order', () => {
  assert.equal(
    canonicalSnapshot({ title: 'Shipping', nested: { body: 'a', version: 2 }, tags: ['one', 'two'] }),
    canonicalSnapshot({ tags: ['one', 'two'], nested: { version: 2, body: 'a' }, title: 'Shipping' }),
  );
  assert.notEqual(canonicalSnapshot({ tags: ['one', 'two'] }), canonicalSnapshot({ tags: ['two', 'one'] }));
});

test('revert route is owner-only, content-scoped, stale-guarded and does not return snapshots', () => {
  assert.match(route, /adminApi\.post\('\/audit\/revert'/);
  assert.match(route, /c\.get\('admin'\)\.role !== 'owner'/);
  assert.match(route, /\['settings', 'page'\]\.includes\(String\(entry\.entity\)\)/);
  assert.match(route, /content changed after the selected audit entry/);
  assert.match(route, /This page changed after the selected audit entry/);
  assert.match(route, /return c\.json\(\{ ok: true, entity, entity_id: entityId \}\)/);
  assert.doesNotMatch(route, /return c\.json\(\{ ok: true, entity, entity_id: entityId, (?:before|after)/);
});
