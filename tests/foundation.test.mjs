import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('Pages routing invokes the Worker for known dynamic/protected paths only', () => {
  const routes = JSON.parse(read('public/_routes.json'));
  assert.equal(routes.version, 1);
  for (const route of ['/api/*', '/admin*', '/media/*', '/', '/shop', '/c/*', '/p/*', '/checkout', '/order/*', '/sitemap.xml']) {
    assert.ok(routes.include.includes(route), `missing include ${route}`);
  }
  for (const route of ['/assets/*', '/img/*', '/fonts/*', '/robots.txt', '/404.html', '/offline.html']) {
    assert.ok(routes.exclude.includes(route), `missing static exclude ${route}`);
  }
  for (const protectedRoute of ['/api/*', '/admin*', '/media/*', '/checkout', '/order/*', '/account']) {
    assert.ok(!routes.exclude.includes(protectedRoute), `protected route must not be excluded: ${protectedRoute}`);
  }
});

test('static artifacts are custom, non-indexable, and have explicit cache policy', () => {
  const headers = read('public/_headers');
  assert.match(headers, /\/admin\/\*/);
  assert.match(headers, /X-Robots-Tag: noindex, nofollow/);
  assert.match(headers, /\/assets\/\*/);
  assert.match(headers, /max-age=31536000, immutable/);
  assert.match(headers, /\/404\.html/);
  assert.match(read('public/404.html'), /404/);
  assert.match(read('public/404.html'), /This page has wandered off/);
  assert.match(read('public/offline.html'), /temporarily unavailable/);
});

test('build keeps database inputs repository-only and robots D1-free', () => {
  const build = read('scripts/build-static.mjs');
  assert.doesNotMatch(build, /_internal/);
  assert.doesNotMatch(build, /db\/migrations|db\/seed/);
  assert.match(build, /robots\.txt/);
  assert.match(read('docs/LOCAL_DATABASE.md'), /--local/);
  assert.match(read('docs/LOCAL_DATABASE.md'), /--remote/);
  assert.match(read('docs/LOCAL_DATABASE.md'), /Do \*\*not\*\* run `db\/seed\.sql` against an existing production database/);
});

test('Worker has bounded per-binding version caching and safe HTML cache boundaries', () => {
  const server = read('src/server/index.tsx');
  assert.doesNotMatch(server, /ensureDb|first-run D1 bootstrap|_internal\/\$\{f\}/);
  assert.match(server, /WeakMap/);
  assert.match(server, /VERSION_TTL_MS\s*=\s*7_500/);
  assert.match(server, /if \(!version\.cacheable\) return next\(\)/);
  assert.match(server, /memKey = `\$\{url\.origin\}/);
  assert.match(server, /no-store/);
  assert.match(server, /'retry-after': '30'/);
});
