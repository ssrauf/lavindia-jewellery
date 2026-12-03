import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as V from '../.test-build/settings-validation.mjs';
import { DEFAULT_SETTINGS } from '../.test-build/data.mjs';

const root = path.resolve(import.meta.dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

// These tests use only the repository's defaults and synthetic values; no order or live service is queried.
test('legitimate existing settings defaults pass complete validation', () => {
  const result = V.settingsSchema.safeParse(structuredClone(DEFAULT_SETTINGS));
  assert.equal(result.success, true, result.success ? '' : JSON.stringify(result.error.flatten()));
});

test('settings patches reject arbitrary top-level and nested keys', () => {
  assert.equal(V.settingsPatchSchema.safeParse({ unexpected: 'value' }).success, false);
  assert.equal(V.settingsPatchSchema.safeParse({ social: { instagram: 'https://example.test', injected: 'x' } }).success, false);
  assert.equal(V.settingsPatchSchema.safeParse({ about: { values: [{ title: 'x', text: 'y', role: 'admin' }] } }).success, false);
});

test('settings validation enforces safe URLs and payment/authentication limits', () => {
  assert.equal(V.settingsPatchSchema.safeParse({ logo: 'javascript:alert(1)' }).success, false);
  assert.equal(V.settingsPatchSchema.safeParse({ upi_qr: 'data:image/png;base64,AAAA' }).success, false);
  assert.equal(V.settingsPatchSchema.safeParse({ upi_id: 'not-a-vpa' }).success, false);
  assert.equal(V.settingsPatchSchema.safeParse({ google_client_id: 'not-a-google-client' }).success, false);
  assert.equal(V.settingsPatchSchema.safeParse({ shipping: { blocked_pins: ['000000'] } }).success, false);
  assert.equal(V.settingsPatchSchema.safeParse({ shipping: { flat_fee: 100001 } }).success, false);
  assert.equal(V.settingsPatchSchema.safeParse({ seo: { og_image: '//attacker.example/image.png' } }).success, false);
});

test('validated nested patches merge without replacing unrelated defaults', () => {
  const patch = V.settingsPatchSchema.parse({
    shipping: { flat_fee: 99 },
    seo: { default_title: 'Synthetic title' },
    social: { instagram: 'https://example.test/lavindia' },
  });
  const merged = V.settingsSchema.parse(V.mergeSettingsPatch(V.settingsSchema.parse(structuredClone(DEFAULT_SETTINGS)), patch));
  assert.equal(merged.shipping.flat_fee, 99);
  assert.equal(merged.shipping.free_over, DEFAULT_SETTINGS.shipping.free_over);
  assert.equal(merged.seo.default_title, 'Synthetic title');
  assert.equal(merged.seo.default_description, DEFAULT_SETTINGS.seo.default_description);
  assert.equal(merged.social.instagram, 'https://example.test/lavindia');
  assert.equal(merged.social.youtube, DEFAULT_SETTINGS.social.youtube);
});

test('tracking boundary uses proof-bearing POST and minimal responses', () => {
  const route = read('src/server/routes/public.ts');
  const client = read('src/client/main.ts');
  assert.match(route, /publicApi\.post\('\/orders\/track'/);
  assert.match(route, /track:\$\{clientIp\(c\)\}/);
  assert.match(route, /order_no: z\.string\(\)\.regex/);
  assert.match(route, /phone: z\.string\(\)\.regex/);
  assert.match(route, /SELECT order_no, status, tracking FROM orders/);
  assert.doesNotMatch(route, /SELECT order_no, items, subtotal, discount, shipping, total, status, created_at, tracking FROM orders WHERE order_no/);
  assert.match(client, /fetch\('\/api\/orders\/track'/);
  assert.match(client, /JSON\.stringify\(\{ order_no: no/);
  assert.doesNotMatch(client, /fetch\(`\/api\/orders\/\$\{encodeURIComponent\(no\)\}`/);
});

test('legacy tracking GET cannot disclose unauthenticated order details', () => {
  const route = read('src/server/routes/public.ts');
  const getBlock = route.slice(route.indexOf("publicApi.get('/orders/:no'"), route.indexOf("publicApi.get('/pin/:pin'"));
  assert.match(getBlock, /readSession\(c, 'customer'\)/);
  assert.match(getBlock, /if \(!session\) return c\.json\([^\n]+, 401\)/);
  assert.match(getBlock, /AND user_email = \?/);
  assert.match(getBlock, /status, tracking/);
  assert.doesNotMatch(getBlock, /items|subtotal|discount|shipping|total|created_at/);
});
