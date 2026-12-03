/**
 * Admin API (/api/admin/*). Every route except /login requires a server-verified admin session + CSRF token.
 * © Lavindia Jewellery. All rights reserved. Developed by Syed.
 */
import { Hono } from 'hono';
import { z } from 'zod';
import type { Env } from '../lib/util';
import { generateUniqueCode, slugify, parseJSON, randomId, nowIso } from '../lib/util';
import { getSettings, saveSettings, mapProduct, PRODUCT_SELECT, audit, getCategories } from '../lib/data';
import { invalidateCatalogRead } from '../lib/catalog-read';
import { createSession, readSession, destroySession, verifyPassword, verifyGoogleToken, rateLimit, clientIp, hashPassword, type SessionRow } from '../lib/security';
import { settingsPatchSchema, settingsSchema, mergeSettingsPatch } from '../lib/settings-validation';

type Vars = { admin: SessionRow };
export const adminApi = new Hono<{ Bindings: Env; Variables: Vars }>();

adminApi.use('*', async (c, next) => {
  await next();
  c.res.headers.set('Cache-Control', 'no-store');
  c.res.headers.set('X-Robots-Tag', 'noindex, nofollow');
});

/** Bootstrap: ensure the owner from env exists (password hash lives only in Cloudflare secrets). */
async function ensureOwner(env: Env) {
  if (!env.ADMIN_EMAIL) return;
  const email = env.ADMIN_EMAIL.toLowerCase();
  await env.DB.prepare("INSERT OR IGNORE INTO admins (email, role) VALUES (?, 'owner')").bind(email).run();
}

adminApi.post('/login', async (c) => {
  const ip = clientIp(c);
  if (!(await rateLimit(c.env.DB, `alogin:${ip}`, 8, 900))) return c.json({ error: 'Too many login attempts. Try again in 15 minutes.' }, 429);
  const body = (await c.req.json().catch(() => ({}))) as { email?: string; password?: string; credential?: string };
  await ensureOwner(c.env);
  let email = '';
  if (body.credential) {
    const s = await getSettings(c.env.DB);
    const g = await verifyGoogleToken(body.credential, s.google_client_id);
    if (!g) return c.json({ error: 'Google sign-in failed.' }, 401);
    email = g.email;
  } else {
    email = String(body.email ?? '').trim().toLowerCase().slice(0, 120);
    const password = String(body.password ?? '').slice(0, 200);
    const row = await c.env.DB.prepare('SELECT password_hash FROM admins WHERE email = ?').bind(email).first<{ password_hash: string }>();
    let ok = false;
    if (row?.password_hash) ok = await verifyPassword(password, row.password_hash);
    else if (row && email === (c.env.ADMIN_EMAIL ?? '').toLowerCase() && c.env.ADMIN_PASSWORD_HASH) ok = await verifyPassword(password, c.env.ADMIN_PASSWORD_HASH);
    if (!ok) { await new Promise((r) => setTimeout(r, 400)); return c.json({ error: 'Incorrect email or password.' }, 401); }
  }
  const admin = await c.env.DB.prepare('SELECT email, role FROM admins WHERE email = ?').bind(email).first<{ email: string; role: string }>();
  if (!admin) return c.json({ error: 'This account is not allowed to access the admin panel.' }, 403);
  const { csrf } = await createSession(c, 'admin', { email: admin.email, role: admin.role });
  await audit(c.env.DB, admin.email, 'login', 'session', ip);
  return c.json({ admin, csrf });
});

// ---- auth gate + CSRF for everything below ----
adminApi.use('*', async (c, next) => {
  const s = await readSession(c, 'admin');
  if (!s) return c.json({ error: 'Please sign in.' }, 401);
  if (c.req.method !== 'GET' && c.req.method !== 'HEAD') {
    const t = c.req.header('x-csrf-token');
    if (!t || t !== s.csrf) return c.json({ error: 'Security check failed. Please refresh the page.' }, 403);
    const origin = c.req.header('origin');
    if (origin && origin !== new URL(c.req.url).origin) return c.json({ error: 'Cross-origin request blocked.' }, 403);
  }
  c.set('admin', s);
  await next();
  if (c.req.method !== 'GET' && c.req.method !== 'HEAD' && c.res.status < 400) {
    await c.env.DB.prepare("INSERT INTO settings (key, value) VALUES ('cache_version', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(JSON.stringify(Date.now())).run();
    invalidateCatalogRead(c.env.DB);
  }
});

adminApi.get('/me', (c) => { const s = c.get('admin'); return c.json({ admin: { email: s.email, role: s.role }, csrf: s.csrf }); });
adminApi.post('/logout', async (c) => { await destroySession(c, 'admin'); return c.json({ ok: true }); });

adminApi.post('/password', async (c) => {
  const { password } = (await c.req.json().catch(() => ({}))) as { password?: string };
  if (!password || password.length < 10) return c.json({ error: 'Use at least 10 characters.' }, 400);
  await c.env.DB.prepare('UPDATE admins SET password_hash = ? WHERE email = ?').bind(await hashPassword(password), c.get('admin').email).run();
  return c.json({ ok: true });
});

// ---------- dashboard ----------
adminApi.get('/stats', async (c) => {
  const db = c.env.DB;
  const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
  const weekAgo = new Date(Date.now() - 7 * 86400e3).toISOString();
  const [a, b, cc, d, e1, f, g, h] = await db.batch([
    db.prepare("SELECT COUNT(*) n FROM orders WHERE date(created_at, '+330 minutes') = ?").bind(today),
    db.prepare("SELECT COUNT(*) n, COALESCE(SUM(CASE WHEN status != 'Cancelled' THEN total END),0) rev FROM orders WHERE created_at >= ?").bind(weekAgo),
    db.prepare("SELECT COUNT(*) n FROM orders WHERE status = 'Pending'"),
    db.prepare("SELECT COUNT(*) n, SUM(status = 'published') pub FROM products"),
    db.prepare(`${PRODUCT_SELECT} WHERE p.stock <= 3 ORDER BY p.stock ASC LIMIT 8`),
    db.prepare(`${PRODUCT_SELECT} ORDER BY p.sales_count DESC LIMIT 6`),
    db.prepare('SELECT * FROM orders ORDER BY id DESC LIMIT 8'),
    db.prepare("SELECT date(created_at, '+330 minutes') date, COUNT(*) count, COALESCE(SUM(total),0) revenue FROM orders WHERE created_at >= ? GROUP BY 1 ORDER BY 1").bind(new Date(Date.now() - 30 * 86400e3).toISOString()),
  ]);
  const first = (r: D1Result) => (r.results?.[0] ?? {}) as Record<string, number>;
  return c.json({
    orders_today: first(a).n ?? 0, orders_week: first(b).n ?? 0, revenue_week: first(b).rev ?? 0, pending: first(cc).n ?? 0,
    products_total: first(d).n ?? 0, products_published: first(d).pub ?? 0,
    low_stock: (e1.results ?? []).map((r) => mapProduct(r as Record<string, unknown>)),
    top_products: (f.results ?? []).map((r) => mapProduct(r as Record<string, unknown>)),
    recent_orders: (g.results ?? []).map(mapOrder), orders_by_day: h.results ?? [],
  });
});

// ---------- products ----------
const imageSchema = z.object({ url: z.string().max(500).refine((u) => u.startsWith('/') || u.startsWith('https://'), 'Image URL must be https'), alt: z.string().max(200).default('') });
const productSchema = z.object({
  name: z.string().trim().min(2).max(140),
  category_id: z.coerce.number().int().positive(),
  price: z.coerce.number().int().min(0).max(10_000_000),
  mrp: z.coerce.number().int().min(0).max(10_000_000),
  stock: z.coerce.number().int().min(0).max(100000).default(0),
  material: z.string().max(80).default(''), purity: z.string().max(40).default(''), weight: z.string().max(40).default(''),
  dimensions: z.string().max(80).default(''), occasion: z.string().max(40).default(''), colour: z.string().max(40).default(''),
  description: z.string().max(5000).default(''), care: z.string().max(2000).default(''),
  tags: z.array(z.string().max(40)).max(30).default([]), badges: z.array(z.string().max(20)).max(6).default([]),
  images: z.array(imageSchema).max(12).default([]),
  variants: z.array(z.object({ name: z.string().max(40), options: z.array(z.string().max(40)).max(30) })).max(5).default([]),
  status: z.enum(['draft', 'published', 'scheduled']).default('draft'),
  publish_at: z.string().max(40).nullable().optional().default(null),
  is_featured: z.coerce.number().int().min(0).max(1).default(0),
  seo_title: z.string().max(120).default(''), seo_desc: z.string().max(320).default(''),
});
type ProductInput = z.infer<typeof productSchema>;

async function uniqueSlug(db: D1Database, name: string, code: string, selfId?: number) {
  const base = `${slugify(name)}-${code.slice(3)}`;
  const hit = await db.prepare('SELECT id FROM products WHERE slug = ?').bind(base).first<{ id: number }>();
  return !hit || hit.id === selfId ? base : `${base}-${randomId(3).toLowerCase().replace(/[^a-z0-9]/g, '')}`;
}

async function insertProduct(db: D1Database, d: ProductInput, isDemo = 0, codeOverride?: string) {
  const code = codeOverride ?? (await generateUniqueCode(db));
  const slug = await uniqueSlug(db, d.name, code);
  const r = await db.prepare(
    `INSERT INTO products (code, slug, name, category_id, price, mrp, stock, material, purity, weight, dimensions, occasion, colour, description, care, tags, badges, images, variants, status, publish_at, is_featured, is_demo, seo_title, seo_desc)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id`)
    .bind(code, slug, d.name, d.category_id, d.price, Math.max(d.mrp, d.price), d.stock, d.material, d.purity, d.weight, d.dimensions, d.occasion, d.colour, d.description, d.care,
      JSON.stringify(d.tags), JSON.stringify(d.badges), JSON.stringify(d.images), JSON.stringify(d.variants), d.status, d.publish_at ?? null, d.is_featured, isDemo, d.seo_title, d.seo_desc)
    .first<{ id: number }>();
  return r!.id;
}

const getProd = async (db: D1Database, id: number) => {
  const r = await db.prepare(`${PRODUCT_SELECT} WHERE p.id = ?`).bind(id).first();
  return r ? mapProduct(r as Record<string, unknown>) : null;
};

adminApi.get('/products', async (c) => {
  const q = c.req.query();
  const where: string[] = ['1=1']; const args: unknown[] = [];
  if (q.q) { const like = `%${q.q.slice(0, 60)}%`; where.push('(p.name LIKE ? OR p.code LIKE ? OR p.tags LIKE ?)'); args.push(like, like, like); }
  if (q.category_id) { where.push('(p.category_id = ? OR c.parent_id = ?)'); args.push(Number(q.category_id), Number(q.category_id)); }
  if (q.status && ['draft', 'published', 'scheduled'].includes(q.status)) { where.push('p.status = ?'); args.push(q.status); }
  if (q.stock === 'low') where.push('p.stock > 0 AND p.stock <= 3');
  if (q.stock === 'out') where.push('p.stock = 0');
  if (q.is_demo === '1') where.push('p.is_demo = 1');
  const sort = ({ name: 'p.name ASC', price_asc: 'p.price ASC', price_desc: 'p.price DESC', stock: 'p.stock ASC', popular: 'p.sales_count DESC', updated: 'p.updated_at DESC' } as Record<string, string>)[q.sort ?? ''] ?? 'p.id DESC';
  const limit = Math.min(Math.max(Number(q.limit) || 25, 1), 100);
  const page = Math.max(Number(q.page) || 1, 1);
  const w = where.join(' AND ');
  const [cnt, rows] = await c.env.DB.batch([
    c.env.DB.prepare(`SELECT COUNT(*) n FROM products p JOIN categories c ON c.id = p.category_id WHERE ${w}`).bind(...args),
    c.env.DB.prepare(`${PRODUCT_SELECT} WHERE ${w} ORDER BY ${sort} LIMIT ? OFFSET ?`).bind(...args, limit, (page - 1) * limit),
  ]);
  const total = (cnt.results?.[0] as { n: number }).n;
  return c.json({ items: (rows.results ?? []).map((r) => mapProduct(r as Record<string, unknown>)), total, page, pages: Math.max(1, Math.ceil(total / limit)) });
});

adminApi.get('/products/:id{[0-9]+}', async (c) => {
  const p = await getProd(c.env.DB, Number(c.req.param('id')));
  return p ? c.json(p) : c.json({ error: 'Not found' }, 404);
});

adminApi.post('/products', async (c) => {
  const parsed = productSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: 'Please check the product details.', details: parsed.error.flatten() }, 400);
  const id = await insertProduct(c.env.DB, parsed.data);
  const p = await getProd(c.env.DB, id);
  await audit(c.env.DB, c.get('admin').email, 'create', 'product', p!.code, null, p);
  return c.json(p);
});

adminApi.put('/products/:id{[0-9]+}', async (c) => {
  const id = Number(c.req.param('id'));
  const before = await getProd(c.env.DB, id);
  if (!before) return c.json({ error: 'Not found' }, 404);
  const merged = { ...before, ...((await c.req.json().catch(() => ({}))) as object) };
  const parsed = productSchema.safeParse(merged);
  if (!parsed.success) return c.json({ error: 'Please check the product details.', details: parsed.error.flatten() }, 400);
  const d = parsed.data;
  const slug = d.name !== before.name ? await uniqueSlug(c.env.DB, d.name, before.code, id) : before.slug;
  await c.env.DB.prepare(
    `UPDATE products SET slug=?, name=?, category_id=?, price=?, mrp=?, stock=?, material=?, purity=?, weight=?, dimensions=?, occasion=?, colour=?, description=?, care=?, tags=?, badges=?, images=?, variants=?, status=?, publish_at=?, is_featured=?, seo_title=?, seo_desc=?, updated_at=? WHERE id=?`)
    .bind(slug, d.name, d.category_id, d.price, Math.max(d.mrp, d.price), d.stock, d.material, d.purity, d.weight, d.dimensions, d.occasion, d.colour, d.description, d.care,
      JSON.stringify(d.tags), JSON.stringify(d.badges), JSON.stringify(d.images), JSON.stringify(d.variants), d.status, d.publish_at ?? null, d.is_featured, d.seo_title, d.seo_desc, nowIso(), id).run();
  const after = await getProd(c.env.DB, id);
  await audit(c.env.DB, c.get('admin').email, 'update', 'product', before.code, before, after);
  return c.json(after);
});

adminApi.delete('/products/:id{[0-9]+}', async (c) => {
  const id = Number(c.req.param('id'));
  const before = await getProd(c.env.DB, id);
  if (!before) return c.json({ error: 'Not found' }, 404);
  await c.env.DB.prepare('DELETE FROM products WHERE id = ?').bind(id).run();
  await audit(c.env.DB, c.get('admin').email, 'delete', 'product', before.code, before, null);
  return c.json({ ok: true });
});

adminApi.post('/products/:id{[0-9]+}/duplicate', async (c) => {
  const src = await getProd(c.env.DB, Number(c.req.param('id')));
  if (!src) return c.json({ error: 'Not found' }, 404);
  const d = productSchema.parse({ ...src, name: `${src.name} (Copy)`, status: 'draft' });
  const id = await insertProduct(c.env.DB, d);
  const p = await getProd(c.env.DB, id);
  await audit(c.env.DB, c.get('admin').email, 'duplicate', 'product', p!.code, { from: src.code }, null);
  return c.json(p);
});

adminApi.post('/products/bulk', async (c) => {
  const b = z.object({ ids: z.array(z.number().int()).min(1).max(500), action: z.enum(['publish', 'draft', 'delete', 'price_pct', 'move_category', 'stock']), value: z.number().optional() })
    .safeParse(await c.req.json().catch(() => null));
  if (!b.success) return c.json({ error: 'Invalid bulk action' }, 400);
  const { ids, action, value } = b.data;
  const ph = ids.map(() => '?').join(',');
  let sql = ''; let args: unknown[] = [];
  switch (action) {
    case 'publish': sql = `UPDATE products SET status='published', updated_at=? WHERE id IN (${ph})`; args = [nowIso(), ...ids]; break;
    case 'draft': sql = `UPDATE products SET status='draft', updated_at=? WHERE id IN (${ph})`; args = [nowIso(), ...ids]; break;
    case 'delete': sql = `DELETE FROM products WHERE id IN (${ph})`; args = ids; break;
    case 'price_pct': {
      const pct = Math.max(-90, Math.min(500, value ?? 0));
      sql = `UPDATE products SET price = CAST(ROUND(price * (1 + ?/100.0)) AS INTEGER), mrp = MAX(mrp, CAST(ROUND(price * (1 + ?/100.0)) AS INTEGER)), updated_at=? WHERE id IN (${ph})`; args = [pct, pct, nowIso(), ...ids]; break;
    }
    case 'move_category': if (!value) return c.json({ error: 'Choose a category' }, 400); sql = `UPDATE products SET category_id=?, updated_at=? WHERE id IN (${ph})`; args = [value, nowIso(), ...ids]; break;
    case 'stock': sql = `UPDATE products SET stock=?, updated_at=? WHERE id IN (${ph})`; args = [Math.max(0, Math.floor(value ?? 0)), nowIso(), ...ids]; break;
  }
  const r = await c.env.DB.prepare(sql).bind(...args).run();
  await audit(c.env.DB, c.get('admin').email, `bulk_${action}`, 'product', ids.join(','), null, { value });
  return c.json({ ok: true, affected: r.meta.changes });
});

// ---------- import / export ----------
const splitList = (v: unknown): string[] => Array.isArray(v) ? v.map(String) : String(v ?? '').split('|').map((s) => s.trim()).filter(Boolean);

adminApi.post('/import', async (c) => {
  const body = (await c.req.json().catch(() => null)) as { rows?: Record<string, unknown>[]; dry_run?: boolean } | null;
  if (!body?.rows || !Array.isArray(body.rows)) return c.json({ error: 'No rows found' }, 400);
  if (body.rows.length > 1000) return c.json({ error: 'Import up to 1000 rows at a time.' }, 400);
  const cats = await getCategories(c.env.DB, false);
  const catFor = (v: unknown) => { const s = String(v ?? '').trim().toLowerCase(); return cats.find((x) => x.slug === s || x.name.toLowerCase() === s || String(x.id) === s); };
  const errors: { row: number; message: string }[] = [];
  const preview: unknown[] = [];
  let created = 0; let updated = 0;
  for (let i = 0; i < body.rows.length; i++) {
    const r = body.rows[i];
    const code = String(r.code ?? '').trim().toUpperCase();
    const existing = code ? await c.env.DB.prepare('SELECT id FROM products WHERE code = ?').bind(code).first<{ id: number }>() : null;
    if (code && !/^JW-\d{5}$/.test(code)) { errors.push({ row: i + 2, message: `Invalid code "${code}" (expected JW-12345)` }); continue; }
    const cat = r.category_id ? cats.find((x) => x.id === Number(r.category_id)) : catFor(r.category);
    if (!cat) { errors.push({ row: i + 2, message: `Unknown category "${String(r.category ?? '')}"` }); continue; }
    const imgs = Array.isArray(r.images) ? r.images : splitList(r.images).map((url) => ({ url, alt: String(r.name ?? '') }));
    const parsed = productSchema.safeParse({
      ...r, category_id: cat.id, tags: splitList(r.tags), badges: splitList(r.badges), images: imgs,
      variants: Array.isArray(r.variants) ? r.variants : parseJSON(r.variants, []),
      is_featured: ['1', 'true', 'yes'].includes(String(r.is_featured ?? '0').toLowerCase()) ? 1 : 0,
      status: ['draft', 'published', 'scheduled'].includes(String(r.status)) ? r.status : 'draft',
    });
    if (!parsed.success) { errors.push({ row: i + 2, message: Object.entries(parsed.error.flatten().fieldErrors).map(([k, v]) => `${k}: ${v?.[0]}`).join('; ') }); continue; }
    preview.push({ ...parsed.data, code: code || '(new code)', action: existing ? 'update' : 'create', category_name: cat.name });
    if (body.dry_run) { existing ? updated++ : created++; continue; }
    if (existing) {
      const d = parsed.data;
      await c.env.DB.prepare(`UPDATE products SET name=?, category_id=?, price=?, mrp=?, stock=?, material=?, purity=?, weight=?, dimensions=?, occasion=?, colour=?, description=?, care=?, tags=?, badges=?, images=?, status=?, is_featured=?, updated_at=? WHERE id=?`)
        .bind(d.name, d.category_id, d.price, Math.max(d.mrp, d.price), d.stock, d.material, d.purity, d.weight, d.dimensions, d.occasion, d.colour, d.description, d.care, JSON.stringify(d.tags), JSON.stringify(d.badges), JSON.stringify(d.images), d.status, d.is_featured, nowIso(), existing.id).run();
      updated++;
    } else { await insertProduct(c.env.DB, parsed.data); created++; }
  }
  if (!body.dry_run) await audit(c.env.DB, c.get('admin').email, 'import', 'product', `${created}c/${updated}u`);
  return c.json({ created, updated, errors, preview: preview.slice(0, 200) });
});

adminApi.get('/export', async (c) => {
  const q = c.req.query(); const where: string[] = ['1=1']; const args: unknown[] = [];
  if (q.category_id) { where.push('(p.category_id = ? OR c.parent_id = ?)'); args.push(Number(q.category_id), Number(q.category_id)); }
  if (q.status) { where.push('p.status = ?'); args.push(q.status); }
  if (q.ids) { const ids = q.ids.split(',').map(Number).filter(Boolean).slice(0, 1000); if (ids.length) { where.push(`p.id IN (${ids.map(() => '?').join(',')})`); args.push(...ids); } }
  const { results } = await c.env.DB.prepare(`${PRODUCT_SELECT} WHERE ${where.join(' AND ')} ORDER BY p.id LIMIT 5000`).bind(...args).all();
  return c.json({ items: (results ?? []).map((r) => mapProduct(r as Record<string, unknown>)) });
});

// ---------- categories ----------
const catSchema = z.object({
  name: z.string().trim().min(2).max(60), slug: z.string().max(70).optional(), parent_id: z.coerce.number().int().positive().nullable().optional().default(null),
  image: z.string().max(500).default(''), description: z.string().max(1000).default(''), sort: z.coerce.number().int().default(0),
  is_active: z.coerce.number().int().min(0).max(1).default(1), seo_title: z.string().max(120).default(''), seo_desc: z.string().max(320).default(''),
});
adminApi.get('/categories', async (c) => c.json(await getCategories(c.env.DB, false)));
adminApi.post('/categories', async (c) => {
  const p = catSchema.safeParse(await c.req.json().catch(() => null));
  if (!p.success) return c.json({ error: 'Check category details', details: p.error.flatten() }, 400);
  const d = p.data; const slug = slugify(d.slug || d.name);
  if (await c.env.DB.prepare('SELECT 1 FROM categories WHERE slug = ?').bind(slug).first()) return c.json({ error: 'A category with this name already exists.' }, 409);
  const r = await c.env.DB.prepare('INSERT INTO categories (slug, name, parent_id, image, description, sort, is_active, seo_title, seo_desc) VALUES (?,?,?,?,?,?,?,?,?) RETURNING *')
    .bind(slug, d.name, d.parent_id, d.image, d.description, d.sort, d.is_active, d.seo_title, d.seo_desc).first();
  await audit(c.env.DB, c.get('admin').email, 'create', 'category', slug);
  return c.json(r);
});
adminApi.put('/categories/:id{[0-9]+}', async (c) => {
  const id = Number(c.req.param('id'));
  const before = await c.env.DB.prepare('SELECT * FROM categories WHERE id = ?').bind(id).first<Record<string, unknown>>();
  if (!before) return c.json({ error: 'Not found' }, 404);
  const p = catSchema.safeParse({ ...before, ...((await c.req.json().catch(() => ({}))) as object) });
  if (!p.success) return c.json({ error: 'Check category details', details: p.error.flatten() }, 400);
  const d = p.data;
  if (d.parent_id === id) return c.json({ error: 'A category cannot be its own parent.' }, 400);
  const r = await c.env.DB.prepare('UPDATE categories SET name=?, parent_id=?, image=?, description=?, sort=?, is_active=?, seo_title=?, seo_desc=? WHERE id=? RETURNING *')
    .bind(d.name, d.parent_id, d.image, d.description, d.sort, d.is_active, d.seo_title, d.seo_desc, id).first();
  await audit(c.env.DB, c.get('admin').email, 'update', 'category', id, before, r);
  return c.json(r);
});
adminApi.delete('/categories/:id{[0-9]+}', async (c) => {
  const id = Number(c.req.param('id'));
  const used = await c.env.DB.prepare('SELECT COUNT(*) n FROM products WHERE category_id = ?').bind(id).first<{ n: number }>();
  if (used && used.n > 0) return c.json({ error: `Move or delete the ${used.n} products in this category first.` }, 409);
  await c.env.DB.batch([c.env.DB.prepare('UPDATE categories SET parent_id = NULL WHERE parent_id = ?').bind(id), c.env.DB.prepare('DELETE FROM categories WHERE id = ?').bind(id)]);
  await audit(c.env.DB, c.get('admin').email, 'delete', 'category', id);
  return c.json({ ok: true });
});
adminApi.post('/categories/reorder', async (c) => {
  const { ids } = (await c.req.json().catch(() => ({}))) as { ids?: number[] };
  if (!Array.isArray(ids)) return c.json({ error: 'ids required' }, 400);
  await c.env.DB.batch(ids.slice(0, 500).map((id, i) => c.env.DB.prepare('UPDATE categories SET sort = ? WHERE id = ?').bind(i, Number(id))));
  return c.json({ ok: true });
});

// ---------- generic CRUD for banners & coupons ----------
const bannerSchema = z.object({
  type: z.enum(['hero', 'announcement', 'ribbon', 'floating', 'popup', 'promo']), title: z.string().max(140).default(''), subtitle: z.string().max(240).default(''),
  cta_label: z.string().max(40).default(''), link: z.string().max(300).default('').refine((u) => !u || u.startsWith('/') || u.startsWith('https://'), 'Link must start with / or https://'),
  image_desktop: z.string().max(500).default(''), image_mobile: z.string().max(500).default(''), text: z.string().max(300).default(''),
  bg: z.string().max(20).default(''), fg: z.string().max(20).default(''), starts_at: z.string().max(40).nullable().optional().default(null), ends_at: z.string().max(40).nullable().optional().default(null),
  sort: z.coerce.number().int().default(0), is_active: z.coerce.number().int().min(0).max(1).default(1),
});
const couponSchema = z.object({
  code: z.string().trim().min(3).max(30).regex(/^[A-Za-z0-9_-]+$/).transform((s) => s.toUpperCase()), type: z.enum(['percent', 'flat']), value: z.coerce.number().int().min(1).max(1_000_000),
  min_cart: z.coerce.number().int().min(0).default(0), max_discount: z.coerce.number().int().min(0).default(0),
  scope_categories: z.array(z.coerce.number().int()).default([]), scope_products: z.array(z.string().max(10)).default([]),
  starts_at: z.string().max(40).nullable().optional().default(null), ends_at: z.string().max(40).nullable().optional().default(null),
  usage_limit: z.coerce.number().int().min(0).default(0), first_order_only: z.coerce.number().int().min(0).max(1).default(0),
  stackable: z.coerce.number().int().min(0).max(1).default(0), is_active: z.coerce.number().int().min(0).max(1).default(1), description: z.string().max(300).default(''),
});

function crud<S extends z.ZodTypeAny>(table: 'banners' | 'coupons', schema: S, jsonCols: string[] = []) {
  const decode = (r: Record<string, unknown>) => { const o = { ...r }; for (const k of jsonCols) o[k] = parseJSON(r[k], []); return o; };
  const enc = (d: Record<string, unknown>) => { const o = { ...d }; for (const k of jsonCols) o[k] = JSON.stringify(o[k] ?? []); return o; };
  adminApi.get(`/${table}`, async (c) => {
    const { results } = await c.env.DB.prepare(`SELECT * FROM ${table} ORDER BY ${table === 'banners' ? 'type, sort, id' : 'id DESC'}`).all();
    return c.json((results ?? []).map((r) => decode(r as Record<string, unknown>)));
  });
  adminApi.post(`/${table}`, async (c) => {
    const p = schema.safeParse(await c.req.json().catch(() => null));
    if (!p.success) return c.json({ error: 'Please check the details.', details: p.error.flatten() }, 400);
    const d = enc(p.data as Record<string, unknown>); const cols = Object.keys(d);
    try {
      const r = await c.env.DB.prepare(`INSERT INTO ${table} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')}) RETURNING *`).bind(...cols.map((k) => d[k] as unknown)).first();
      await audit(c.env.DB, c.get('admin').email, 'create', table, (r as { id: number }).id, null, r);
      return c.json(decode(r as Record<string, unknown>));
    } catch (err) { return c.json({ error: String(err).includes('UNIQUE') ? 'That code already exists.' : 'Could not save.' }, 409); }
  });
  adminApi.put(`/${table}/:id{[0-9]+}`, async (c) => {
    const id = Number(c.req.param('id'));
    const before = await c.env.DB.prepare(`SELECT * FROM ${table} WHERE id = ?`).bind(id).first<Record<string, unknown>>();
    if (!before) return c.json({ error: 'Not found' }, 404);
    const p = schema.safeParse({ ...decode(before), ...((await c.req.json().catch(() => ({}))) as object) });
    if (!p.success) return c.json({ error: 'Please check the details.', details: p.error.flatten() }, 400);
    const d = enc(p.data as Record<string, unknown>); const cols = Object.keys(d);
    const r = await c.env.DB.prepare(`UPDATE ${table} SET ${cols.map((k) => `${k} = ?`).join(', ')} WHERE id = ? RETURNING *`).bind(...cols.map((k) => d[k] as unknown), id).first();
    await audit(c.env.DB, c.get('admin').email, 'update', table, id, before, r);
    return c.json(decode(r as Record<string, unknown>));
  });
  adminApi.delete(`/${table}/:id{[0-9]+}`, async (c) => {
    const id = Number(c.req.param('id'));
    await c.env.DB.prepare(`DELETE FROM ${table} WHERE id = ?`).bind(id).run();
    await audit(c.env.DB, c.get('admin').email, 'delete', table, id);
    return c.json({ ok: true });
  });
}
crud('banners', bannerSchema);
crud('coupons', couponSchema, ['scope_categories', 'scope_products']);

// ---------- orders ----------
function mapOrder(r: unknown) {
  const o = r as Record<string, unknown>;
  return { ...o, customer: parseJSON(o.customer, {}), address: parseJSON(o.address, {}), items: parseJSON(o.items, []) };
}
adminApi.get('/orders', async (c) => {
  const q = c.req.query(); const where: string[] = ['1=1']; const args: unknown[] = [];
  if (q.status) { where.push('status = ?'); args.push(q.status); }
  if (q.q) { const like = `%${q.q.slice(0, 60)}%`; where.push('(order_no LIKE ? OR customer LIKE ? OR phone LIKE ?)'); args.push(like, like, like); }
  const limit = Math.min(Math.max(Number(q.limit) || 25, 1), 200); const page = Math.max(Number(q.page) || 1, 1);
  const w = where.join(' AND ');
  const [cnt, rows] = await c.env.DB.batch([
    c.env.DB.prepare(`SELECT COUNT(*) n FROM orders WHERE ${w}`).bind(...args),
    c.env.DB.prepare(`SELECT * FROM orders WHERE ${w} ORDER BY id DESC LIMIT ? OFFSET ?`).bind(...args, limit, (page - 1) * limit),
  ]);
  const total = (cnt.results?.[0] as { n: number }).n;
  return c.json({ items: (rows.results ?? []).map(mapOrder), total, page, pages: Math.max(1, Math.ceil(total / limit)) });
});
adminApi.get('/orders/:id{[0-9]+}', async (c) => {
  const r = await c.env.DB.prepare('SELECT * FROM orders WHERE id = ?').bind(Number(c.req.param('id'))).first();
  return r ? c.json(mapOrder(r)) : c.json({ error: 'Not found' }, 404);
});
adminApi.put('/orders/:id{[0-9]+}', async (c) => {
  const id = Number(c.req.param('id'));
  const p = z.object({ status: z.enum(['Pending', 'Paid', 'Packed', 'Shipped', 'Delivered', 'Cancelled']).optional(), notes: z.string().max(2000).optional(), tracking: z.string().max(120).optional() })
    .safeParse(await c.req.json().catch(() => null));
  if (!p.success) return c.json({ error: 'Invalid update' }, 400);
  const before = await c.env.DB.prepare('SELECT * FROM orders WHERE id = ?').bind(id).first<Record<string, unknown>>();
  if (!before) return c.json({ error: 'Not found' }, 404);
  const d = { status: p.data.status ?? before.status, notes: p.data.notes ?? before.notes, tracking: p.data.tracking ?? before.tracking };
  // stock: decrement when an order is first marked Paid, restore if a paid order is cancelled
  const stockStmts: D1PreparedStatement[] = [];
  const items = parseJSON<{ code: string; qty: number }[]>(before.items, []);
  const wasCommitted = ['Paid', 'Packed', 'Shipped', 'Delivered'].includes(String(before.status));
  const nowCommitted = ['Paid', 'Packed', 'Shipped', 'Delivered'].includes(String(d.status));
  if (!wasCommitted && nowCommitted) for (const it of items) stockStmts.push(c.env.DB.prepare('UPDATE products SET stock = MAX(0, stock - ?) WHERE code = ?').bind(it.qty, it.code));
  if (wasCommitted && d.status === 'Cancelled') for (const it of items) stockStmts.push(c.env.DB.prepare('UPDATE products SET stock = stock + ? WHERE code = ?').bind(it.qty, it.code));
  await c.env.DB.batch([c.env.DB.prepare('UPDATE orders SET status=?, notes=?, tracking=?, updated_at=? WHERE id=?').bind(d.status, d.notes, d.tracking, nowIso(), id), ...stockStmts]);
  await audit(c.env.DB, c.get('admin').email, 'update', 'order', String(before.order_no), { status: before.status }, d);
  const r = await c.env.DB.prepare('SELECT * FROM orders WHERE id = ?').bind(id).first();
  return c.json(mapOrder(r));
});

// ---------- settings & pages ----------
adminApi.get('/settings', async (c) => c.json(await getSettings(c.env.DB)));
adminApi.put('/settings', async (c) => {
  const raw = await c.req.json().catch(() => null);
  if (raw && JSON.stringify(raw).length > 100_000) return c.json({ error: 'Settings too large' }, 413);
  const parsed = settingsPatchSchema.safeParse(raw);
  if (!parsed.success) return c.json({ error: 'Invalid settings', details: parsed.error.flatten() }, 400);
  const before = await getSettings(c.env.DB);
  const current = settingsSchema.safeParse(before);
  if (!current.success) return c.json({ error: 'Stored settings are invalid; nothing was changed.' }, 500);
  const merged = settingsSchema.safeParse(mergeSettingsPatch(current.data, parsed.data));
  if (!merged.success) return c.json({ error: 'Invalid settings', details: merged.error.flatten() }, 400);
  await saveSettings(c.env.DB, parsed.data);
  const after = await getSettings(c.env.DB);
  await audit(c.env.DB, c.get('admin').email, 'update', 'settings', Object.keys(parsed.data).join(','), before, after);
  return c.json(after);
});

adminApi.get('/pages', async (c) => { const { results } = await c.env.DB.prepare('SELECT * FROM pages ORDER BY slug').all(); return c.json(results ?? []); });
adminApi.put('/pages/:slug', async (c) => {
  const slug = c.req.param('slug');
  if (!/^[a-z0-9-]{2,40}$/.test(slug)) return c.json({ error: 'Invalid page' }, 400);
  const p = z.object({ title: z.string().min(2).max(120), body_html: z.string().max(100_000) }).safeParse(await c.req.json().catch(() => null));
  if (!p.success) return c.json({ error: 'Invalid page content' }, 400);
  const r = await c.env.DB.prepare('INSERT INTO pages (slug, title, body_html, updated_at) VALUES (?,?,?,?) ON CONFLICT(slug) DO UPDATE SET title=excluded.title, body_html=excluded.body_html, updated_at=excluded.updated_at RETURNING *')
    .bind(slug, p.data.title, sanitizeHtml(p.data.body_html), nowIso()).first();
  await audit(c.env.DB, c.get('admin').email, 'update', 'page', slug);
  return c.json(r);
});

// ---------- media (D1-stored, magic-byte checked) ----------
function sniff(b: Uint8Array): string | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  if (b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70 && String.fromCharCode(b[8], b[9], b[10], b[11]).startsWith('avi')) return 'image/avif';
  return null;
}
adminApi.post('/media', async (c) => {
  if (!(await rateLimit(c.env.DB, `upload:${c.get('admin').email}`, 120, 600))) return c.json({ error: 'Upload limit reached, try again shortly.' }, 429);
  const form = await c.req.formData().catch(() => null);
  const file = form?.get('file');
  if (!file || typeof file === 'string') return c.json({ error: 'No file received' }, 400);
  if (file.size > 1_500_000) return c.json({ error: 'Image is larger than 1.5 MB. Please compress it.' }, 413);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = sniff(bytes);
  if (!mime) return c.json({ error: 'Only JPG, PNG, WebP or AVIF images are allowed.' }, 415);
  const id = randomId(12).replace(/[^A-Za-z0-9]/g, 'x');
  await c.env.DB.prepare('INSERT INTO media (id, mime, bytes, size) VALUES (?, ?, ?, ?)').bind(id, mime, bytes, bytes.length).run();
  await audit(c.env.DB, c.get('admin').email, 'upload', 'media', id);
  return c.json({ url: `/media/${id}`, id, size: bytes.length });
});

// ---------- admins, audit, demo ----------
adminApi.get('/admins', async (c) => { const { results } = await c.env.DB.prepare('SELECT email, role, created_at FROM admins ORDER BY created_at').all(); return c.json(results ?? []); });
adminApi.post('/admins', async (c) => {
  if (c.get('admin').role !== 'owner') return c.json({ error: 'Only the owner can add admins.' }, 403);
  const p = z.object({ email: z.string().email().max(120), role: z.enum(['owner', 'editor']).default('editor'), password: z.string().min(10).max(200).optional() }).safeParse(await c.req.json().catch(() => null));
  if (!p.success) return c.json({ error: 'Enter a valid email (and a password of 10+ characters if not using Google).' }, 400);
  const hash = p.data.password ? await hashPassword(p.data.password) : '';
  await c.env.DB.prepare('INSERT INTO admins (email, role, password_hash) VALUES (?, ?, ?) ON CONFLICT(email) DO UPDATE SET role = excluded.role, password_hash = CASE WHEN excluded.password_hash != \'\' THEN excluded.password_hash ELSE admins.password_hash END')
    .bind(p.data.email.toLowerCase(), p.data.role, hash).run();
  await audit(c.env.DB, c.get('admin').email, 'add', 'admin', p.data.email);
  return c.json({ ok: true });
});
adminApi.delete('/admins/:email', async (c) => {
  if (c.get('admin').role !== 'owner') return c.json({ error: 'Only the owner can remove admins.' }, 403);
  const email = decodeURIComponent(c.req.param('email')).toLowerCase();
  if (email === c.get('admin').email) return c.json({ error: 'You cannot remove yourself.' }, 400);
  await c.env.DB.batch([c.env.DB.prepare('DELETE FROM admins WHERE email = ?').bind(email), c.env.DB.prepare('DELETE FROM sessions WHERE email = ? AND kind = \'admin\'').bind(email)]);
  await audit(c.env.DB, c.get('admin').email, 'remove', 'admin', email);
  return c.json({ ok: true });
});
adminApi.get('/audit', async (c) => {
  const page = Math.max(Number(c.req.query('page')) || 1, 1);
  const [cnt, rows] = await c.env.DB.batch([
    c.env.DB.prepare('SELECT COUNT(*) n FROM audit_log'),
    c.env.DB.prepare('SELECT id, actor, action, entity, entity_id, created_at FROM audit_log ORDER BY id DESC LIMIT 50 OFFSET ?').bind((page - 1) * 50),
  ]);
  return c.json({ items: rows.results ?? [], total: (cnt.results?.[0] as { n: number }).n });
});
adminApi.post('/demo/delete', async (c) => {
  if (c.get('admin').role !== 'owner') return c.json({ error: 'Only the owner can delete demo data.' }, 403);
  const r = await c.env.DB.prepare('DELETE FROM products WHERE is_demo = 1').run();
  await audit(c.env.DB, c.get('admin').email, 'delete_demo', 'product', String(r.meta.changes));
  return c.json({ deleted: r.meta.changes });
});

adminApi.all('*', (c) => c.json({ error: 'Not found' }, 404));

/** Minimal allow-list style sanitiser for admin-authored rich text (defence in depth alongside CSP). */
export function sanitizeHtml(html: string): string {
  return html
    .replace(/<\s*(script|style|iframe|object|embed|link|meta|base|form)[\s\S]*?(<\s*\/\s*\1\s*>|$)/gi, '')
    .replace(/<\s*(script|style|iframe|object|embed|link|meta|base|form)\b[^>]*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(["']?)\s*(javascript|vbscript|data):[^"'\s>]*\2/gi, '$1="#"');
}
