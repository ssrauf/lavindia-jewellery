import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const root = path.resolve(import.meta.dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const out = path.join(root, '.test-build', 'security-policy.mjs');
await build({ entryPoints: [path.join(root, 'src/server/lib/security.ts')], outfile: out, bundle: true, format: 'esm', platform: 'neutral', target: 'es2022', logLevel: 'silent' });
const S = await import(out);

function requestWithCf(cf) {
  const request = new Request('https://shop.example.test/');
  Object.defineProperty(request, 'cf', { configurable: true, value: cf });
  return request;
}

test('generated security helper emits distinct public and admin framing policy', () => {
  const publicHeaders = new Headers();
  S.securityHeaders(publicHeaders, false);
  assert.match(publicHeaders.get('content-security-policy'), /frame-ancestors 'self'/);
  assert.equal(publicHeaders.get('x-frame-options'), 'SAMEORIGIN');
  assert.equal(publicHeaders.get('x-content-type-options'), 'nosniff');
  assert.equal(publicHeaders.get('strict-transport-security'), 'max-age=31536000; includeSubDomains; preload');

  const adminHeaders = new Headers();
  S.securityHeaders(adminHeaders, true);
  assert.match(adminHeaders.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.equal(adminHeaders.get('x-frame-options'), 'DENY');
  assert.equal(adminHeaders.get('cache-control'), null, 'header helper must not weaken route-specific cache policy');
  assert.match(adminHeaders.get('x-robots-tag'), /noindex, nofollow, noarchive/);
});

test('verified bot inspection uses only the Cloudflare request.cf signal', () => {
  assert.equal(S.isCloudflareVerifiedBot(requestWithCf({ botManagement: { verifiedBot: true } })), true);
  assert.equal(S.isCloudflareVerifiedBot(requestWithCf({ botManagement: { verifiedBot: false } })), false);
  assert.equal(S.isCloudflareVerifiedBot(requestWithCf({ botManagement: null })), false);
  assert.equal(S.isCloudflareVerifiedBot(new Request('https://shop.example.test/')), false);
});

test('rate limiter fails closed for a missing generated row', async () => {
  const db = { prepare() { return { bind() { return { first: async () => null }; } }; } };
  assert.equal(await S.rateLimit(db, 'safe-fixture', 2, 60), false);
  assert.equal(await S.rateLimit(db, '', 2, 60), false);
});

test('media acceptance requires an allowlisted declaration and matching safe signatures', () => {
  const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0x00]);
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const webp = Uint8Array.from([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]);
  const avif = Uint8Array.from([0x00, 0x00, 0x00, 0x00, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66]);
  assert.equal(S.validateMediaUpload('image/jpeg', jpeg), 'image/jpeg');
  assert.equal(S.validateMediaUpload('image/png', png), 'image/png');
  assert.equal(S.validateMediaUpload('image/webp', webp), 'image/webp');
  assert.equal(S.validateMediaUpload('image/avif', avif), 'image/avif');
  assert.equal(S.validateMediaUpload('image/png', jpeg), null);
  assert.equal(S.validateMediaUpload('application/octet-stream', jpeg), null);
  assert.equal(S.validateMediaUpload('image/jpeg', new Uint8Array()), null);
  assert.equal(S.sniffMediaMime(Uint8Array.from([0x89, 0x50, 0x4e, 0x47])), null, 'truncated signatures are rejected');
});

test('Worker and Pages policies avoid UA access denial and cover early/auth responses', () => {
  const worker = read('src/server/index.tsx');
  const security = read('src/server/lib/security.ts');
  const headers = read('public/_headers');
  const admin = read('src/server/routes/admin.ts');
  assert.match(worker, /global: security headers \(must remain the first middleware\)/);
  assert.ok(worker.indexOf("app.use('*'") < worker.indexOf("app.route('/api/admin'"));
  assert.match(worker, /initial\.forEach\(\(value, name\) => c\.header\(name, value\)\)/);
  assert.match(worker, /final\.forEach\(\(value, name\) => c\.header\(name, value\)\)/);
  assert.doesNotMatch(worker, /isSuspiciousClient|Automated access is not permitted/);
  assert.doesNotMatch(security, /BAD_CLIENTS|GOOD_BOTS|isSuspiciousClient/);
  assert.match(headers, /^\/\*/m);
  assert.match(headers, /Content-Security-Policy:/);
  assert.match(headers, /\/admin\/\*[\s\S]*Cache-Control: no-store/);
  assert.match(headers, /\/admin\/\*[\s\S]*X-Frame-Options: DENY/);
  assert.match(admin, /upload-ip:/);
  assert.match(admin, /upload-admin:/);
  assert.match(admin, /content-length/);
  assert.match(admin, /validateMediaUpload\(file\.type, bytes\)/);
});
