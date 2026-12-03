import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as P from '../.test-build/pricing.mjs';

const root = path.resolve(import.meta.dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

function orderWithLongCatalog() {
  const catalog = new Map();
  const input = [];
  for (let i = 0; i < 30; i++) {
    const code = `JW-${String(10000 + i)}`;
    catalog.set(code, { code, name: `Design ${i} ${'Long name '.repeat(5)}`, price: 999 + i, stock: 10, category_id: 1, parent_category_id: null, image: '', status_ok: true });
    input.push({ code, qty: 1, variant: '' });
  }
  const { lines } = P.buildLines(input, catalog);
  return {
    brand: 'Lavindia Jewellery', order_no: 'LJ-261204-1234', lines,
    subtotal: lines.reduce((sum, line) => sum + line.line_total, 0), discount: 0, shipping: 0,
    total: lines.reduce((sum, line) => sum + line.line_total, 0), coupon: '',
    customer: { name: 'Ananya Rao', phone: '9876543210', alt_phone: '9123456789', email: 'ananya@example.test' },
    address: {
      line1: 'Flat 12, Lake View Apartments', line2: 'Road No 3, Banjara Hills', landmark: 'Near the metro station',
      pin: '500034', city: 'Hyderabad', state: 'Telangana', type: 'Home',
      notes: 'Call before delivery at the gate.', gift_wrap: true, gift_message: 'With love',
    },
    origin: 'https://shop.example.test',
  };
}

test('WhatsApp handoff is bounded while Copy retains the complete Indian address message', () => {
  const order = orderWithLongCatalog();
  const handoff = P.whatsappUrl('918520873829', order);
  assert.ok(handoff.url.startsWith('https://wa.me/'));
  assert.ok(handoff.url.length <= 3800, `wa.me URL was ${handoff.url.length} characters`);
  assert.match(handoff.message, /Flat 12, Lake View Apartments/);
  assert.match(handoff.message, /Road No 3, Banjara Hills/);
  assert.match(handoff.message, /500034/);
  assert.match(handoff.message, /Qty:|× 1/);
});

test('checkout PII is session-only and legacy durable keys are purged to safe summaries', () => {
  const client = read('src/client/main.ts');
  assert.match(client, /sessionStorage/);
  assert.match(client, /SESSION_TTL = 30 \* 60 \* 1000/);
  assert.match(client, /localStorage\.removeItem\(\['bj', 'addr'\]\.join\('_'\)\)/);
  assert.match(client, /localStorage\.removeItem\(legacyKey\)/);
  assert.match(client, /const orderSummaryKey = 'bj_order_summaries'/);
  assert.doesNotMatch(client, /store\.set\(['"]bj_addr['"]/);
  assert.doesNotMatch(client, /store\.set\(['"]bj_orders['"]\)/);
  assert.match(client, /expected_total:/);
  assert.match(client, /const draftKey = 'bj_checkout_draft'/);
  assert.match(client, /function restoreCheckoutDraft/);
  assert.match(client, /function saveCheckoutDraft/);
  assert.match(client, /message: typeof j\.message === 'string'/);
  assert.match(client, /whatsapp_url: typeof j\.whatsapp_url === 'string'/);
  assert.doesNotMatch(client, /window\.open\(/);
  assert.doesNotMatch(client, /summaryParam/);
  assert.doesNotMatch(client, /[?&]go=1/);
});

test('success flow does not clear a cart that changed after order creation', () => {
  const client = read('src/client/main.ts');
  assert.match(client, /if \(key && cartKey\(\) === key\) \{ setCart\(\[\]\)/);
  assert.match(client, /clearCartIfUnchanged\(o\.cart_key\)/);
  assert.match(client, /if \(existing && existing\.cart_key === snapshotKey\)/);
  assert.match(client, /location\.href = `\/order\/\$\{encodeURIComponent\(j\.order_no\)\}`/);
  assert.match(client, /copyText\(receiptMessage\(o\)\)/);
  assert.match(client, /wa\.href = receiptUrl\(o\)/);
  assert.doesNotMatch(client, /const waHandoff/);
  assert.doesNotMatch(client, /if \(waHandoff\)/);
});

test('receipt URL and message stay out of query parameters', () => {
  const client = read('src/client/main.ts');
  assert.doesNotMatch(client, /new URLSearchParams\(location\.search\)/);
  assert.doesNotMatch(client, /location\.href[^\n]*summary=/);
  assert.match(client, /function receiptUrl/);
  assert.match(client, /function receiptMessage/);
});
