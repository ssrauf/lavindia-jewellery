import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const data = read('src/server/lib/data.ts');
const pages = read('src/server/views/pages.ts');
const layout = read('src/server/views/layout.ts');

test('demo-safe defaults do not make unverified payment, social, or testimonial claims', () => {
  assert.match(data, /upi_id:\s*''/);
  assert.match(data, /upi_qr:\s*''/);
  assert.match(data, /upi_payee:\s*''/);
  assert.match(data, /instagram:\s*''/);
  assert.match(data, /facebook:\s*''/);
  assert.match(data, /youtube:\s*''/);
  assert.match(data, /testimonials:\s*\[\]/);
  assert.match(data, /founder_name:\s*'Bhavana'.*founded_year:\s*2020/s);
  assert.match(data, /founder_image:\s*''/);
  assert.doesNotMatch(data, /instagram:\s*'https:\/\/instagram\.com\//);
  assert.doesNotMatch(data, /testimonials:\s*\[\s*\{/);
});

test('demo cards and PDPs expose a demo badge and suppress urgency or bestseller badges', () => {
  assert.match(pages, /p\.is_demo \? \['Demo'\]/);
  assert.match(pages, /p\.is_demo && \/\^\(bestseller\|trending\)\$\/i\.test\(x\)/);
  assert.match(pages, /!p\.is_demo && p\.stock <= 3/);
  assert.match(pages, /p\.is_demo \? '<p class="stock demo">Demo listing · availability to confirm<\/p>'/);
  assert.match(pages, /demoBest = data\.best\.some\(\(p\) => p\.is_demo\)/);
  assert.match(pages, /demoBest \? 'Featured designs'/);
  assert.equal((pages.match(/\$\{badges\(p\)/g) ?? []).length, 2, 'card and PDP should both use demo-safe badges');
});

test('social rows are optional and only use configured HTTPS social URLs', () => {
  assert.match(layout, /export function hasSocialLinks/);
  assert.match(layout, /if \(!items\.some\(\(\[k\]\) => SOCIAL_PATHS\[k\]\)\) return ''/);
  assert.match(layout, /hasSocialLinks\(s\) \? `<p class="ftr-follow">/);
  assert.match(pages, /hasSocialLinks\(s\) \? `<div class="follow-mini">/);
  assert.doesNotMatch(layout, /aria-label="WhatsApp"/);
});

test('founder portrait is optional and unconfigured payments direct the owner to WhatsApp', () => {
  assert.match(pages, /a\.founder_image \? `<img/);
  assert.match(pages, /class="founder-mark" role="img"/);
  assert.match(pages, /const hasUpiDetails = Boolean\(s\.upi_id \|\| s\.upi_qr\)/);
  assert.match(pages, /No direct UPI details are configured here\. We will send the QR code through WhatsApp\./);
  assert.doesNotMatch(pages, /founder\.webp/);
  assert.doesNotMatch(pages, /UPI ID: <strong>\$\{e\(s\.upi_id\)\}<\/strong><br>Payee: \$\{e\(s\.upi_payee\)\}/);
});
