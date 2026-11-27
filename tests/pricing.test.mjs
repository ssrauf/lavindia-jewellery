// Unit tests: pricing, coupons, shipping, order numbers, WhatsApp message, product codes.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../.test-build/pricing.mjs';
import * as U from '../.test-build/util.mjs';

const cat = new Map([
  ['JW-11111', { code: 'JW-11111', name: 'Pearl Studs', price: 500, stock: 5, category_id: 2, parent_category_id: null, image: '', status_ok: true }],
  ['JW-22222', { code: 'JW-22222', name: 'Gold Jhumkas', price: 1000, stock: 1, category_id: 7, parent_category_id: 2, image: '', status_ok: true }],
  ['JW-33333', { code: 'JW-33333', name: 'Sold Out Ring', price: 900, stock: 0, category_id: 1, parent_category_id: null, image: '', status_ok: true }],
]);
const coupon = (o = {}) => ({ code: 'T10', type: 'percent', value: 10, min_cart: 0, max_discount: 0, scope_categories: [], scope_products: [], starts_at: null, ends_at: null, usage_limit: 0, used_count: 0, first_order_only: 0, is_active: 1, ...o });

test('buildLines re-prices from catalogue, clamps qty to stock, drops unavailable', () => {
  const { lines, warnings } = P.buildLines([{ code: 'JW-11111', qty: 2, variant: '' }, { code: 'JW-22222', qty: 3, variant: '' }, { code: 'JW-33333', qty: 1, variant: '' }, { code: 'JW-99999', qty: 1, variant: '' }], cat);
  assert.equal(lines.length, 2);
  assert.equal(lines[0].line_total, 1000);
  assert.equal(lines[1].qty, 1);
  assert.equal(warnings.length, 3);
});
test('percent coupon, max discount cap and min cart', () => {
  const { lines } = P.buildLines([{ code: 'JW-11111', qty: 2, variant: '' }], cat);
  assert.equal(P.couponDiscount(coupon(), lines, cat, new Date(), true).discount, 100);
  assert.equal(P.couponDiscount(coupon({ max_discount: 50 }), lines, cat, new Date(), true).discount, 50);
  assert.equal(P.couponDiscount(coupon({ min_cart: 5000 }), lines, cat, new Date(), true).ok, false);
});
test('flat coupon never exceeds eligible amount; scope by parent category', () => {
  const { lines } = P.buildLines([{ code: 'JW-11111', qty: 1, variant: '' }, { code: 'JW-22222', qty: 1, variant: '' }], cat);
  assert.equal(P.couponDiscount(coupon({ type: 'flat', value: 5000 }), lines, cat, new Date(), true).discount, 1500);
  assert.equal(P.couponDiscount(coupon({ scope_categories: [2] }), lines, cat, new Date(), true).discount, 150);
  assert.equal(P.couponDiscount(coupon({ scope_products: ['JW-22222'] }), lines, cat, new Date(), true).discount, 100);
});
test('expired / inactive / first-order / usage-limit coupons are rejected', () => {
  const { lines } = P.buildLines([{ code: 'JW-11111', qty: 1, variant: '' }], cat);
  const now = new Date('2026-11-28T00:00:00Z');
  assert.equal(P.couponDiscount(coupon({ ends_at: '2026-01-01T00:00:00Z' }), lines, cat, now, true).ok, false);
  assert.equal(P.couponDiscount(coupon({ is_active: 0 }), lines, cat, now, true).ok, false);
  assert.equal(P.couponDiscount(coupon({ first_order_only: 1 }), lines, cat, now, false).ok, false);
  assert.equal(P.couponDiscount(coupon({ usage_limit: 5, used_count: 5 }), lines, cat, now, true).ok, false);
  assert.equal(P.couponDiscount(null, lines, cat, now, true).ok, false);
});
test('shipping: free above threshold, flat otherwise, zero for empty bag', () => {
  const r = { flat_fee: 79, free_over: 999 };
  assert.equal(P.shippingFor(999, r, true), 0);
  assert.equal(P.shippingFor(998, r, true), 79);
  assert.equal(P.shippingFor(0, r, false), 0);
});
test('order number format uses IST date', () => {
  assert.match(P.orderNumber(new Date('2026-11-27T20:00:00Z'), '1234'), /^LJ-261128-1234$/);
});
test('WhatsApp message contains codes, totals and address; URL is wa.me', () => {
  const { lines } = P.buildLines([{ code: 'JW-11111', qty: 2, variant: 'Size: 7' }], cat);
  const o = { brand: 'Lavindia Jewellery', order_no: 'LJ-261128-1234', lines, subtotal: 1000, discount: 100, shipping: 0, total: 900, coupon: 'T10', customer: { name: 'Ananya', phone: '9876543210', alt_phone: '', email: '' }, address: { line1: 'Flat 1', line2: 'MG Road', landmark: '', pin: '500034', city: 'Hyderabad', state: 'Telangana', type: 'Home', notes: '', gift_wrap: true, gift_message: 'Love you' }, origin: 'https://x.test' };
  const msg = P.buildWhatsAppMessage(o);
  for (const s of ['LJ-261128-1234', 'JW-11111', 'Size: 7', '900', '500034', 'Ananya']) assert.ok(msg.includes(s), s);
  const w = P.whatsappUrl('918520873829', o);
  assert.ok(w.url.startsWith('https://wa.me/918520873829?text='));
  assert.ok(w.url.length < 4000);
});
test('product codes: 5 digits, random, normalised search', () => {
  const seen = new Set();
  for (let i = 0; i < 2000; i++) { const d = U.randomCodeDigits(); assert.match(d, /^[1-9]\d{4}$/); seen.add(d); }
  assert.ok(seen.size > 1900, 'codes should be non-sequential and well distributed');
  assert.equal(U.normalizeCodeQuery('jw 12345'), 'JW-12345');
  assert.equal(U.normalizeCodeQuery('12345'), 'JW-12345');
  assert.equal(U.normalizeCodeQuery('ring'), null);
  assert.equal(U.e('<img onerror="x">'), '&lt;img onerror=&quot;x&quot;&gt;');
});
