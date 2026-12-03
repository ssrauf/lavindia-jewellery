import { trustedOrigin } from '../lib/util';
/**
 * Public API (/api/*) — catalog, search, cart pricing, WhatsApp orders, PIN lookup, customer Google login.
 * © Lavindia Jewellery. All rights reserved. Developed by Syed.
 */
import { Hono } from 'hono';
import { customerProfileApi } from './customer-profile';
import { z } from 'zod';
import type { Env } from '../lib/util';
import { normalizeCodeQuery, randomCodeDigits } from '../lib/util';
import { getSettings, getActiveBanners, mapProduct, PRODUCT_SELECT, PUBLISHED_WHERE } from '../lib/data';
import { readCatalog, readCategories, readProduct, readRelated } from '../lib/catalog-read';
import { applyCoupons, buildLines, shippingFor, orderNumber, whatsappUrl, type CatalogItem, type CouponRow } from '../lib/pricing';
import { rateLimit, clientIp, verifyGoogleToken, createSession, readSession, destroySession } from '../lib/security';
import { parseJSON } from '../lib/util';

export const publicApi = new Hono<{ Bindings: Env }>();

const browseRate = new Map<string, { count: number; resetAt: number }>();
const BROWSE_WINDOW_MS = 60_000;
const BROWSE_LIMIT = 240;
function localBrowseRate(key: string): boolean {
  const now = Date.now();
  const hit = browseRate.get(key);
  if (!hit || hit.resetAt <= now) {
    if (browseRate.size >= 2048) {
      let oldest = browseRate.keys().next().value as string | undefined;
      if (oldest) browseRate.delete(oldest);
    }
    browseRate.set(key, { count: 1, resetAt: now + BROWSE_WINDOW_MS });
    return true;
  }
  if (hit.count >= BROWSE_LIMIT) return false;
  hit.count++;
  return true;
}

publicApi.use('*', async (c, next) => {
  // Public GETs are bounded per worker. Durable D1 limits remain on sensitive
  // routes below (orders, login, uploads) and on all non-read API methods.
  const ok = c.req.method === 'GET'
    ? localBrowseRate(`api:${clientIp(c)}`)
    : await rateLimit(c.env.DB, `api:${clientIp(c)}`, 240, 60);
  if (!ok) return c.json({ error: 'Too many requests. Please slow down.' }, 429);
  await next();
  if (!c.res.headers.has('Cache-Control')) c.res.headers.set('Cache-Control', 'no-store');
});

publicApi.get('/settings/public', async (c) => {
  const [settings, banners, categories] = await Promise.all([getSettings(c.env.DB), getActiveBanners(c.env.DB), readCategories(c.env.DB)]);
  return c.json({ ...settings, banners, categories });
});

const catalogQ = z.object({
  category: z.string().max(80).optional(), q: z.string().max(80).optional(), sort: z.string().max(20).optional(),
  min: z.coerce.number().int().min(0).max(10_000_000).optional(), max: z.coerce.number().int().min(0).max(10_000_000).optional(),
  material: z.string().max(60).optional(), purity: z.string().max(40).optional(), occasion: z.string().max(40).optional(), colour: z.string().max(40).optional(),
  in_stock: z.string().optional(), page: z.coerce.number().int().min(1).max(500).optional(), limit: z.coerce.number().int().min(1).max(24).optional(),
  badge: z.string().max(20).optional(),
});

publicApi.get('/catalog', async (c) => {
  const p = catalogQ.safeParse(c.req.query());
  if (!p.success) return c.json({ error: 'Invalid filters' }, 400);
  const d = p.data;
  return c.json(await readCatalog(c.env.DB, { ...d, in_stock: d.in_stock === '1' }));
});

publicApi.get('/products/:code', async (c) => {
  const code = normalizeCodeQuery(c.req.param('code'));
  if (!code) return c.json({ error: 'Not found' }, 404);
  const product = await readProduct(c.env.DB, 'code', code);
  if (!product) return c.json({ error: 'Not found' }, 404);
  return c.json({ product, related: await readRelated(c.env.DB, product) });
});

publicApi.get('/search', async (c) => {
  const q = (c.req.query('q') ?? '').trim().slice(0, 60);
  if (q.length < 2) return c.json({ items: [] });
  const code = normalizeCodeQuery(q);
  if (code) {
    const p = await readProduct(c.env.DB, 'code', code);
    if (p) return c.json({ items: [p] });
  }
  // Snapshot reads may apply bounded one-edit name-token tolerance. SQL
  // fallback deliberately stays exact so a large catalogue never claims a
  // fuzzy result it did not evaluate.
  const res = await readCatalog(c.env.DB, { q, sort: 'popular', limit: 8 });
  return c.json({ items: res.items });
});

const lineSchema = z.object({ code: z.string().regex(/^JW-\d{5}$/), qty: z.number().int().min(1).max(10), variant: z.string().max(80).default('') });
const cartSchema = z.object({ items: z.array(lineSchema).min(1).max(30), coupon: z.string().max(120).optional().default(''), phone: z.string().regex(/^[6-9]\d{9}$/).optional(), expected_total: z.number().int().min(0).optional() });

function couponCodes(value: string): { codes: string[]; error?: string } {
  const parts = value.split(',').map((x) => x.trim().toUpperCase()).filter(Boolean);
  if (parts.length > 3) return { codes: [], error: 'You can use at most three coupons.' };
  if (new Set(parts).size !== parts.length) return { codes: [], error: 'A coupon cannot be repeated.' };
  if (parts.some((x) => !/^[A-Z0-9_-]{1,40}$/.test(x))) return { codes: [], error: 'One or more coupon codes are invalid.' };
  return { codes: parts };
}

async function priceCart(env: Env, items: z.infer<typeof lineSchema>[], couponCode: string, phone?: string, strict = false) {
  const codes = [...new Set(items.map((i) => i.code))];
  const placeholders = codes.map(() => '?').join(',');
  const { results } = await env.DB.prepare(
    `${PRODUCT_SELECT.replace('SELECT p.*', `SELECT p.*, (${PUBLISHED_WHERE}) AS status_ok, c.parent_id AS parent_category_id`)} WHERE p.code IN (${placeholders})`).bind(...codes).all();
  const catalog = new Map<string, CatalogItem>();
  for (const r of results ?? []) {
    const p = mapProduct(r as Record<string, unknown>);
    const raw = r as Record<string, unknown>;
    catalog.set(p.code, { code: p.code, name: p.name, price: p.price, stock: p.stock, category_id: p.category_id, parent_category_id: (raw.parent_category_id as number) ?? null, image: p.images[0]?.url ?? '', status_ok: Number(raw.status_ok) === 1, variants: p.variants });
  }
  const { lines, warnings, errors: itemErrors } = buildLines(items, catalog, { strict });
  const subtotal = lines.reduce((s, l) => s + l.line_total, 0);
  let discount = 0;
  let coupon: { code: string; ok: boolean; message: string } | undefined;
  let couponError = '';
  const parsedCoupons = couponCodes(couponCode);
  if (parsedCoupons.error) couponError = parsedCoupons.error;
  if (!couponError && parsedCoupons.codes.length) {
    const marks = parsedCoupons.codes.map(() => '?').join(',');
    const { results } = await env.DB.prepare(`SELECT * FROM coupons WHERE code IN (${marks})`).bind(...parsedCoupons.codes).all<Record<string, unknown>>();
    const rows = new Map((results ?? []).map((row) => [String(row.code).toUpperCase(), row]));
    const coupons: CouponRow[] = [];
    for (const code of parsedCoupons.codes) {
      const row = rows.get(code);
      if (row) coupons.push({ ...(row as unknown as CouponRow), code, scope_categories: parseJSON<number[]>(row.scope_categories, []), scope_products: parseJSON<string[]>(row.scope_products, []) });
    }
    if (coupons.length !== parsedCoupons.codes.length) couponError = 'One or more coupon codes are invalid.';
    if (!couponError) {
      const first = phone ? !(await env.DB.prepare("SELECT 1 FROM orders WHERE phone = ? AND status != 'Cancelled' LIMIT 1").bind(phone).first()) : true;
      const result = applyCoupons(coupons, lines, catalog, new Date(), first);
      discount = result.discount;
      coupon = { code: parsedCoupons.codes.join(', '), ok: result.ok, message: result.message };
      if (!result.ok) couponError = result.message;
    }
  }
  if (couponError && !coupon) coupon = { code: parsedCoupons.codes.join(', '), ok: false, message: couponError };
  const settings = await getSettings(env.DB);
  if (strict && (itemErrors.length || couponError)) {
    return { items: lines, subtotal, discount: 0, shipping: 0, total: 0, coupon, warnings, errors: [...itemErrors, ...(couponError ? [couponError] : [])], couponCodes: [], settings };
  }
  const shipping = shippingFor(subtotal - discount, settings.shipping, lines.length > 0);
  return { items: lines, subtotal, discount, shipping, total: Math.max(0, subtotal - discount + shipping), coupon, warnings, errors: itemErrors, couponCodes: couponError ? [] : parsedCoupons.codes, settings };
}

publicApi.post('/cart/price', async (c) => {
  const p = cartSchema.safeParse(await c.req.json().catch(() => null));
  if (!p.success) return c.json({ error: 'Your bag looks invalid. Please refresh and try again.' }, 400);
  const { settings, ...rest } = await priceCart(c.env, p.data.items, p.data.coupon, p.data.phone);
  return c.json({ ...rest, free_over: settings.shipping.free_over });
});

const STATES = ['Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu and Kashmir', 'Jharkhand', 'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal'];
export { STATES };

const orderSchema = cartSchema.extend({
  customer: z.object({
    name: z.string().trim().min(2).max(80),
    phone: z.string().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number'),
    alt_phone: z.string().regex(/^([6-9]\d{9})?$/).optional().default(''),
    email: z.string().email().max(120).optional().or(z.literal('')).default(''),
  }),
  address: z.object({
    line1: z.string().trim().min(3).max(150), line2: z.string().trim().min(3).max(150), landmark: z.string().max(100).optional().default(''),
    pin: z.string().regex(/^[1-9]\d{5}$/), city: z.string().trim().min(2).max(60), state: z.enum(STATES as [string, ...string[]]),
    type: z.enum(['Home', 'Work']).default('Home'), notes: z.string().max(300).optional().default(''),
    gift_wrap: z.boolean().optional().default(false), gift_message: z.string().max(200).optional().default(''),
  }),
});

class CheckoutConflict extends Error {}

function isOrderNumberCollision(error: unknown): boolean {
  return /unique constraint failed:\s*orders\.order_no/i.test(String(error));
}

/** D1 batch is a transaction: a failed statement rolls back the order/coupon claim together. */
export async function insertPendingOrder(
  db: D1Database,
  data: { customer: unknown; address: unknown; items: unknown; subtotal: number; discount: number; shipping: number; total: number; couponCode: string; userEmail: string; phone: string },
  coupons: string[],
) {
  const couponMarks = coupons.map(() => '?').join(',');
  const available = coupons.length
    ? `code IN (${couponMarks}) AND is_active = 1
       AND (usage_limit = 0 OR used_count < usage_limit)
       AND (starts_at IS NULL OR starts_at = '' OR starts_at <= strftime('%Y-%m-%dT%H:%M:%fZ','now'))
       AND (ends_at IS NULL OR ends_at = '' OR ends_at >= strftime('%Y-%m-%dT%H:%M:%fZ','now'))
       AND (first_order_only = 0 OR NOT EXISTS (SELECT 1 FROM orders WHERE phone = ? AND status != 'Cancelled'))`
    : '';
  const availabilityArgs = coupons.length ? [...coupons, data.phone] : [];
  for (let attempt = 0; attempt < 8; attempt++) {
    const order_no = orderNumber(new Date(), randomCodeDigits().slice(1));
    const values = [order_no, JSON.stringify(data.customer), JSON.stringify(data.address), JSON.stringify(data.items), data.subtotal, data.discount, data.shipping, data.total, data.couponCode, data.userEmail, data.phone];
    const insertSql = coupons.length
      ? `INSERT INTO orders (order_no, customer, address, items, subtotal, discount, shipping, total, coupon_code, status, user_email, phone)
         SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', ?, ?
         WHERE (SELECT COUNT(*) FROM coupons WHERE ${available}) = ?`
      : `INSERT INTO orders (order_no, customer, address, items, subtotal, discount, shipping, total, coupon_code, status, user_email, phone) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', ?, ?)`;
    const statements = [db.prepare(insertSql).bind(...values, ...availabilityArgs, ...(coupons.length ? [coupons.length] : []))];
    if (coupons.length) {
      // The preceding INSERT does all eligibility checks, before this user's new order exists.
      // Same D1 transaction: no partial coupon claim when even one code has failed.
      statements.push(db.prepare(`UPDATE coupons SET used_count = used_count + 1 WHERE code IN (${couponMarks}) AND changes() = 1`).bind(...coupons));
    }
    try {
      const result = await db.batch(statements);
      if (!result[0]?.meta.changes) throw new CheckoutConflict('The coupon is no longer available.');
      if (coupons.length && result[1]?.meta.changes !== coupons.length) throw new CheckoutConflict('The coupon is no longer available.');
      return order_no;
    } catch (error) {
      if (isOrderNumberCollision(error)) continue;
      if (error instanceof CheckoutConflict) throw error;
      throw error;
    }
  }
  throw new CheckoutConflict('Could not allocate a unique order number. Please try again.');
}

publicApi.post('/orders', async (c) => {
  if (!(await rateLimit(c.env.DB, `order:${clientIp(c)}`, 8, 600))) return c.json({ error: 'Too many orders from this network. Please try again in a few minutes or message us on WhatsApp.' }, 429);
  const p = orderSchema.safeParse(await c.req.json().catch(() => null));
  if (!p.success) return c.json({ error: 'Please check your details.', details: p.error.flatten() }, 400);
  const d = p.data;
  const priced = await priceCart(c.env, d.items, d.coupon, d.customer.phone, true);
  if (priced.errors.length || !priced.items.length) return c.json({ error: priced.errors[0] ?? 'Items in your bag are no longer available.', warnings: priced.warnings, details: priced.errors }, 409);
  if (d.expected_total != null && d.expected_total !== priced.total) {
    return c.json({ error: 'The total changed while you were checking out. Please review the updated total.', expected_total: d.expected_total, total: priced.total, subtotal: priced.subtotal, discount: priced.discount, shipping: priced.shipping, items: priced.items }, 409);
  }
  if (priced.settings.shipping.blocked_pins.includes(d.address.pin)) return c.json({ error: 'Sorry, we do not deliver to this PIN code yet. Please message us on WhatsApp.' }, 400);
  const user = await readSession(c, 'customer');
  const couponApplied = priced.coupon?.ok ? priced.coupon.code : '';
  let order_no: string;
  try {
    order_no = await insertPendingOrder(c.env.DB, {
      customer: d.customer, address: d.address, items: priced.items, subtotal: priced.subtotal, discount: priced.discount,
      shipping: priced.shipping, total: priced.total, couponCode: couponApplied, userEmail: user?.email ?? '', phone: d.customer.phone,
    }, priced.couponCodes);
  } catch (error) {
    if (error instanceof CheckoutConflict) return c.json({ error: error.message, total: priced.total, subtotal: priced.subtotal, discount: priced.discount, shipping: priced.shipping, items: priced.items }, 409);
    throw error;
  }
  const origin = trustedOrigin(c.env.PUBLIC_SITE_URL);
  const wa = whatsappUrl(priced.settings.whatsapp_number, {
    brand: priced.settings.brand_name, order_no, lines: priced.items, subtotal: priced.subtotal, discount: priced.discount,
    shipping: priced.shipping, total: priced.total, coupon: couponApplied, customer: d.customer, address: d.address, origin,
  });
  return c.json({ order_no, total: priced.total, subtotal: priced.subtotal, discount: priced.discount, shipping: priced.shipping, items: priced.items, message: wa.message, whatsapp_url: wa.url, warnings: priced.warnings });
});

const trackingRequestSchema = z.object({
  order_no: z.string().regex(/^LJ-\d{6}-\d{4}$/),
  phone: z.string().regex(/^[6-9]\d{9}$/).optional(),
}).strict();

const trackingResult = (o: Record<string, unknown>) => ({
  order_no: String(o.order_no),
  status: String(o.status),
  tracking: String(o.tracking ?? ''),
});

publicApi.post('/orders/track', async (c) => {
  c.header('Cache-Control', 'no-store');
  if (!(await rateLimit(c.env.DB, `track:${clientIp(c)}`, 12, 600))) return c.json({ error: 'Too many tracking attempts. Try again in a few minutes.' }, 429);
  const parsed = trackingRequestSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: 'Enter a valid order ID and the phone used at checkout.' }, 400);
  const session = await readSession(c, 'customer');
  let o: Record<string, unknown> | null = null;
  if (session) {
    o = await c.env.DB.prepare('SELECT order_no, status, tracking FROM orders WHERE order_no = ? AND user_email = ?')
      .bind(parsed.data.order_no, session.email).first<Record<string, unknown>>();
  }
  if (!o && parsed.data.phone) {
    o = await c.env.DB.prepare('SELECT order_no, status, tracking FROM orders WHERE order_no = ? AND phone = ?')
      .bind(parsed.data.order_no, parsed.data.phone).first<Record<string, unknown>>();
  }
  if (!o) return c.json({ error: 'Order not found or verification failed.' }, 404);
  return c.json(trackingResult(o));
});

/** Legacy URL-based lookup is retained only for signed-in owners; guest lookup must use the POST proof. */
publicApi.get('/orders/:no', async (c) => {
  c.header('Cache-Control', 'no-store');
  if (!(await rateLimit(c.env.DB, `track-get:${clientIp(c)}`, 30, 600))) return c.json({ error: 'Too many tracking attempts. Try again in a few minutes.' }, 429);
  const no = c.req.param('no');
  if (!/^LJ-\d{6}-\d{4}$/.test(no)) return c.json({ error: 'Not found' }, 404);
  const session = await readSession(c, 'customer');
  if (!session) return c.json({ error: 'Sign in or verify with the phone used at checkout.' }, 401);
  const o = await c.env.DB.prepare('SELECT order_no, status, tracking FROM orders WHERE order_no = ? AND user_email = ?')
    .bind(no, session.email).first<Record<string, unknown>>();
  if (!o) return c.json({ error: 'Not found' }, 404);
  return c.json(trackingResult(o));
});

publicApi.get('/pin/:pin', async (c) => {
  const pin = c.req.param('pin');
  if (!/^[1-9]\d{5}$/.test(pin)) return c.json({ error: 'Invalid PIN' }, 400);
  try {
    const r = await fetch(`https://api.postalpincode.in/pincode/${pin}`, { cf: { cacheTtl: 86400, cacheEverything: true }, signal: AbortSignal.timeout(4500) } as RequestInit);
    const j = (await r.json()) as { Status: string; PostOffice?: { District: string; State: string; Block?: string; Name: string }[] }[];
    const po = j?.[0]?.PostOffice?.[0];
    if (j?.[0]?.Status !== 'Success' || !po) return c.json({ error: 'PIN not found' }, 404);
    const res = c.json({ city: po.District, district: po.District, state: po.State });
    res.headers.set('Cache-Control', 'public, max-age=86400');
    return res;
  } catch { return c.json({ error: 'Lookup unavailable' }, 503); }
});

publicApi.post('/auth/google', async (c) => {
  if (!(await rateLimit(c.env.DB, `glogin:${clientIp(c)}`, 20, 600))) return c.json({ error: 'Too many attempts' }, 429);
  const body = (await c.req.json().catch(() => ({}))) as { credential?: string };
  const settings = await getSettings(c.env.DB);
  const u = await verifyGoogleToken(body.credential ?? '', settings.google_client_id);
  if (!u) return c.json({ error: 'Google sign-in failed' }, 401);
  await c.env.DB.prepare('INSERT INTO users (email, name, picture) VALUES (?, ?, ?) ON CONFLICT(email) DO UPDATE SET name = excluded.name, picture = excluded.picture').bind(u.email, u.name, u.picture).run();
  await createSession(c, 'customer', u);
  return c.json({ user: u });
});

publicApi.get('/auth/me', async (c) => {
  const s = await readSession(c, 'customer');
  if (!s) return c.json({ user: null });
  const { results } = await c.env.DB.prepare('SELECT order_no, total, status, created_at FROM orders WHERE user_email = ? ORDER BY id DESC LIMIT 20').bind(s.email).all();
  return c.json({ user: { email: s.email, name: s.name, picture: s.picture }, orders: results ?? [] });
});

publicApi.post('/auth/logout', async (c) => { await destroySession(c, 'customer'); return c.json({ ok: true }); });

publicApi.route('/', customerProfileApi);

publicApi.all('*', (c) => c.json({ error: 'Not found' }, 404));
