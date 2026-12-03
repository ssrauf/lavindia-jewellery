/**
 * Lavindia Jewellery — Cloudflare Pages advanced-mode worker (dist/_worker.js).
 * SSR storefront + public/admin JSON APIs + D1 media + SEO files.
 * © Lavindia Jewellery. All rights reserved. Proprietary code — developed by Syed.
 */
import { Hono } from 'hono';
import type { Context } from 'hono';
import type { Env } from './lib/util';
import { e, normalizeCodeQuery } from './lib/util';
import { getSettings, getCategories, getActiveBanners, type Settings, type Category, type Product } from './lib/data';
import { readCatalog, readCategories, readProduct, readRelated } from './lib/catalog-read';
import { merchantLogin } from './views/merchant-login';
import { securityHeaders, readSession } from './lib/security';
import { publicApi, STATES } from './routes/public';
import { adminApi } from './routes/admin';
import { layout, type PageMeta } from './views/layout';
import * as V from './views/pages';

declare const __BUILD__: string;
const BUILD = typeof __BUILD__ !== 'undefined' ? __BUILD__ : 'dev';
const DEFAULT_SITE_ORIGIN = 'https://lavindia-jewellery.pages.dev';
const SITEMAP_PAGE_SIZE = 45_000;

type C = Context<{ Bindings: Env }>;
const app = new Hono<{ Bindings: Env }>();

function trustedOrigin(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) return DEFAULT_SITE_ORIGIN;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || (url.pathname !== '/' && url.pathname !== '')) return DEFAULT_SITE_ORIGIN;
    return url.origin;
  } catch {
    return DEFAULT_SITE_ORIGIN;
  }
}

function siteOrigin(c: C): string {
  return trustedOrigin((c.env as unknown as { PUBLIC_SITE_URL?: string }).PUBLIC_SITE_URL);
}

function isLocalOrigin(origin: string): boolean {
  try { return /^(localhost|127(?:\.\d{1,3}){3}|\[::1\])(?::\d+)?$/i.test(new URL(origin).host); } catch { return false; }
}

function publicUrl(origin: string, value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) return '';
  try {
    const url = new URL(value.trim(), origin);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : '';
  } catch { return ''; }
}

function sitemapImage(origin: string, value: unknown, title: string): string {
  const image = publicUrl(origin, value);
  return image ? `<image:image><image:loc>${e(image)}</image:loc><image:title>${e(title)}</image:title></image:image>` : '';
}

// ---------- global: security headers (must remain the first middleware) ----------
app.use('*', async (c, next) => {
  const url = new URL(c.req.url);
  const isAdmin = url.pathname.startsWith('/admin') || url.pathname.startsWith('/api/admin');
  const initial = new Headers();
  securityHeaders(initial, isAdmin);
  initial.forEach((value, name) => c.header(name, value));
  await next();
  // Re-apply after route handlers so early responses, errors, and asset fall-through cannot omit policy headers.
  const final = new Headers(c.res.headers);
  securityHeaders(final, isAdmin);
  final.forEach((value, name) => c.header(name, value));
});

// ---------- APIs ----------
app.route('/api/admin', adminApi);
app.route('/api', publicApi);

// ---------- media (admin uploads stored in D1) ----------
app.get('/media/:id{[A-Za-z0-9_-]{6,40}}', async (c) => {
  const id = c.req.param('id');
  const cache = (caches as unknown as { default: Cache }).default;
  const hit = await cache.match(c.req.raw);
  if (hit) return new Response(hit.body, hit);
  const row = await c.env.DB.prepare('SELECT mime, bytes FROM media WHERE id = ?').bind(id).first<{ mime: string; bytes: ArrayBuffer | number[] }>();
  if (!row) return c.text('Not found', 404);
  const body = row.bytes instanceof ArrayBuffer ? row.bytes : new Uint8Array(row.bytes as number[]);
  const res = new Response(body, { headers: { 'content-type': row.mime, 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' } });
  c.executionCtx.waitUntil(cache.put(c.req.raw, res.clone()));
  return res;
});

// ---------- admin SPA ----------
app.get('/admin', (c) => c.redirect('/admin/', 301));
app.get('/admin/*', async (c) => {
  const url = new URL(c.req.url);
  const asset = /\.[a-z0-9]{2,5}$/i.test(url.pathname) || url.pathname.startsWith('/admin/assets/');
  const session = await readSession(c, 'admin');
  if (!session) {
    if (asset) return new Response('Sign in required', {status: 401, headers: {'Cache-Control':'private, no-store'}});
    const settings = await getSettings(c.env.DB);
    return new Response(merchantLogin(settings.brand_name, settings.google_client_id), {headers: {'Content-Type':'text/html; charset=utf-8', 'Cache-Control':'private, no-store'}});
  }
  if (asset) return withHeaders(await c.env.ASSETS.fetch(c.req.raw), { 'cache-control': 'private, no-store' });
  const idx = await c.env.ASSETS.fetch(new Request(new URL('/admin/index.html', url.origin)));
  const res = new Response(idx.body, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
  return res;
});

// ---------- SEO / AI files ----------
app.get('/robots.txt', async (c) => {
  const o = siteOrigin(c);
  const sameOrigin = new URL(c.req.url).origin === o;
  return c.text(`# Lavindia Jewellery — search engines and AI answer engines welcome on public pages.
User-agent: *
${sameOrigin ? 'Allow: /' : 'Disallow: /'}
Disallow: /admin/
Disallow: /api/
Disallow: /checkout
Disallow: /cart
Disallow: /account
Disallow: /order/
Disallow: /search

# Bulk archivers / SEO scrapers that copy content wholesale
User-agent: HTTrack
Disallow: /
User-agent: SiteSucker
Disallow: /
User-agent: MJ12bot
Disallow: /
User-agent: AhrefsBot
Crawl-delay: 10
User-agent: SemrushBot
Crawl-delay: 10

Sitemap: ${o}/sitemap.xml
`, 200, { 'cache-control': 'public, max-age=3600' });
});

type SitemapEntry = { path: string; lastmod?: string; images?: string };

async function readSitemapRows<T>(db: D1Database, sql: string): Promise<T[]> {
  const rows: T[] = [];
  for (let offset = 0; ; offset += 1000) {
    const page = await db.prepare(sql).bind(1000, offset).all<T>();
    const result = page.results ?? [];
    rows.push(...result);
    if (result.length < 1000) return rows;
  }
}

async function sitemapEntries(db: D1Database, origin: string): Promise<SitemapEntry[]> {
  const [cats, products, pages] = await Promise.all([
    readCategories(db),
    readSitemapRows<{ slug: string; name: string; images: string; updated_at: string }>(db, `SELECT p.slug, p.name, p.images, p.updated_at FROM products p JOIN categories c ON c.id = p.category_id AND c.is_active = 1 WHERE (p.status = 'published' OR (p.status = 'scheduled' AND p.publish_at IS NOT NULL AND p.publish_at <= strftime('%Y-%m-%dT%H:%M:%fZ','now'))) ORDER BY p.id DESC LIMIT ? OFFSET ?`),
    readSitemapRows<{ slug: string; updated_at: string }>(db, 'SELECT slug, updated_at FROM pages ORDER BY slug LIMIT ? OFFSET ?'),
  ]);
  const entries: SitemapEntry[] = [
    { path: '/' }, { path: '/shop' }, { path: '/about' }, { path: '/contact' }, ...(pages.some((p) => p.slug === 'faq') ? [{ path: '/faq' }] : []),
    ...cats.map((ct) => ({ path: `/c/${ct.slug}`, images: sitemapImage(origin, ct.image, ct.name) })),
    ...products.map((p) => {
      let images: { url?: string }[] = [];
      try { images = JSON.parse(p.images); } catch { /* malformed admin image JSON is not crawlable */ }
      return { path: `/p/${p.slug}`, lastmod: p.updated_at, images: images.slice(0, 4).map((image) => sitemapImage(origin, image?.url, p.name)).join('') };
    }),
    ...pages.filter((p) => p.slug !== 'faq' && /^[a-z0-9-]{2,60}$/.test(p.slug)).map((p) => ({ path: `/page/${p.slug}`, lastmod: p.updated_at })),
  ];
  return entries;
}

function sitemapXml(origin: string, entries: SitemapEntry[]): string {
  const u = (entry: SitemapEntry) => `<url><loc>${e(publicUrl(origin, entry.path))}</loc>${entry.lastmod ? `<lastmod>${e(entry.lastmod.slice(0, 10))}</lastmod>` : ''}${entry.images ?? ''}</url>`;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${entries.map(u).join('\n')}\n</urlset>`;
}

app.get('/sitemap.xml', async (c) => {
  const origin = siteOrigin(c);
  const entries = await sitemapEntries(c.env.DB, origin);
  if (entries.length > SITEMAP_PAGE_SIZE) {
    const pages = Math.ceil(entries.length / SITEMAP_PAGE_SIZE);
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${Array.from({ length: pages }, (_, i) => `<sitemap><loc>${e(`${origin}/sitemap-${i + 1}.xml`)}</loc></sitemap>`).join('\n')}\n</sitemapindex>`;
    return c.body(xml, 200, { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' });
  }
  return c.body(sitemapXml(origin, entries), 200, { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' });
});

app.get('/sitemap-:page{[0-9]+}.xml', async (c) => {
  const origin = siteOrigin(c);
  const entries = await sitemapEntries(c.env.DB, origin);
  const page = Number(c.req.param('page'));
  const pages = Math.ceil(entries.length / SITEMAP_PAGE_SIZE);
  if (!Number.isInteger(page) || page < 1 || page > pages) return c.text('Not found', 404);
  const start = (page - 1) * SITEMAP_PAGE_SIZE;
  return c.body(sitemapXml(origin, entries.slice(start, start + SITEMAP_PAGE_SIZE)), 200, { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' });
});

app.get('/llms.txt', async (c) => {
  const o = siteOrigin(c);
  const s = await getSettings(c.env.DB);
  const cats = (await getCategories(c.env.DB)).filter((x) => !x.parent_id);
  return c.text(`# ${s.brand_name}

> ${s.brand_name} is an Indian online jewellery store founded in ${s.about.founded_year} by ${s.about.founder_name} (${s.about.founder_title}). It sells earrings, rings, necklaces, bangles, mangalsutra, anklets and bridal jewellery sets, shipped across India. Orders are placed on WhatsApp and paid by UPI.

## Key facts
- Founded: ${s.about.founded_year} by ${s.about.founder_name}
- Based in: ${s.address}
- Ordering: add items to bag, fill delivery details, and the order opens in WhatsApp (+${s.whatsapp_number}). Payment is by UPI; the store shares a QR code on WhatsApp.
- Shipping: ${s.shipping.eta_text}. Free shipping above ₹${s.shipping.free_over}; otherwise ₹${s.shipping.flat_fee}.
- Every product has a unique code like JW-12345 that customers can search or quote on WhatsApp.
- Contact: ${s.contact_phone}, ${s.contact_email}, ${s.hours}

## Collections
${cats.map((ct) => `- [${ct.name}](${o}/c/${ct.slug}): ${ct.description}`).join('\n')}

## Help pages
- [Shipping & returns](${o}/page/shipping-returns)
- [Jewellery care guide](${o}/page/care-guide)
- [Size guide](${o}/page/size-guide)
- [FAQ](${o}/faq)
- [About](${o}/about)
`, 200, { 'cache-control': 'public, max-age=3600' });
});

// ---------- storefront (SSR, edge-cached per cache_version) ----------
interface Ctx { s: Settings; cats: Category[]; banners: Record<string, unknown>[]; origin: string; previewNoindex: boolean }
// In-isolate memo of the shared layout data (settings + categories + banners). Valid while cache_version is unchanged,
// so an admin save shows up on the next request, yet most requests cost 1 row read instead of ~200.
let baseMemo: { ver: string; at: number; data: Omit<Ctx, 'origin' | 'previewNoindex'> } | null = null;
const VERSION_TTL_MS = 7_500;
type VersionSnapshot = { value: string; cacheable: boolean };
const versionMemo = new WeakMap<object, { value: string; at: number }>();
async function cacheVersion(db: D1Database): Promise<VersionSnapshot> {
  const now = Date.now();
  const binding = db as unknown as object;
  const hit = versionMemo.get(binding);
  if (hit && now - hit.at < VERSION_TTL_MS) return { value: hit.value, cacheable: true };
  try {
    const value = (await db.prepare("SELECT value FROM settings WHERE key = 'cache_version'").first<{ value: string }>())?.value ?? '0';
    versionMemo.set(binding, { value, at: now });
    return { value, cacheable: true };
  } catch {
    // Never turn a failed version read into a shared '0' cache key: that could serve hidden/stale rows.
    return { value: '', cacheable: false };
  }
}
async function base(c: C): Promise<Ctx> {
  const origin = siteOrigin(c);
  const requestOrigin = new URL(c.req.url).origin;
  const previewNoindex = requestOrigin !== origin && !isLocalOrigin(requestOrigin);
  const version = await cacheVersion(c.env.DB);
  if (baseMemo && version.cacheable && baseMemo.ver === version.value && Date.now() - baseMemo.at < 300_000) return { ...baseMemo.data, origin, previewNoindex };
  const [s, cats, banners] = await Promise.all([getSettings(c.env.DB), readCategories(c.env.DB), getActiveBanners(c.env.DB)]);
  const data = { s, cats, banners: banners as Record<string, unknown>[] };
  if (version.cacheable) baseMemo = { ver: version.value, at: Date.now(), data };
  return { ...data, origin, previewNoindex };
}
function html(x: Ctx, meta: PageMeta, body: string, status = 200, cacheable = true) {
  const out = layout(x.s, x.cats, x.banners, { ...meta, noindex: Boolean(meta.noindex || x.previewNoindex) }, body, x.origin).replaceAll('__BUILD__', BUILD);
  return new Response(out, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': cacheable ? 'public, max-age=0, must-revalidate' : 'no-store', 'x-bj-build': BUILD } });
}
function withHeaders(r: Response, h: Record<string, string>) { const n = new Response(r.body, r); for (const [k, v] of Object.entries(h)) n.headers.set(k, v); return n; }

const htmlMemo = new Map<string, { at: number; body: string }>();
/** Edge HTML cache: key includes settings.cache_version which every admin write bumps → changes appear instantly. */
app.use('*', async (c, next) => {
  const url = new URL(c.req.url);
  if (c.req.method !== 'GET' || url.pathname.startsWith('/api') || url.pathname.startsWith('/admin') || url.pathname.startsWith('/media') || /\.[a-z0-9]{2,5}$/i.test(url.pathname)) return next();
  if (['/cart', '/checkout', '/account', '/wishlist', '/track'].includes(url.pathname) || url.pathname.startsWith('/order/')) return next();
  const version = await cacheVersion(c.env.DB);
  if (!version.cacheable) return next();
  // Include origin: one warm isolate can receive multiple Pages hosts.
  const memKey = `${url.origin}${url.pathname}${url.search}|${version.value}|${BUILD}`;
  const mem = htmlMemo.get(memKey);
  if (mem && Date.now() - mem.at < 300_000) return new Response(mem.body, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=0, must-revalidate', 'x-bj-cache': 'MEM', 'x-bj-build': BUILD } });
  const key = new Request(`${url.origin}${url.pathname}${url.search}${url.search ? '&' : '?'}__v=${encodeURIComponent(version.value)}-${BUILD}`, { method: 'GET' });
  const cache = (caches as unknown as { default: Cache }).default;
  const hit = await cache.match(key);
  if (hit) { const r = new Response(hit.body, hit); r.headers.set('x-bj-cache', 'HIT'); r.headers.set('cache-control', 'public, max-age=0, must-revalidate'); return r; }
  await next();
  if (c.res.status === 200 && (c.res.headers.get('content-type') ?? '').includes('text/html') && !/no-store/i.test(c.res.headers.get('cache-control') ?? '')) {
    const toCache = c.res.clone();
    if (htmlMemo.size > 80) htmlMemo.delete(htmlMemo.keys().next().value as string);
    htmlMemo.set(memKey, { at: Date.now(), body: await c.res.clone().text() });
    const r = new Response(toCache.body, toCache);
    r.headers.set('cache-control', 'public, s-maxage=600');
    c.executionCtx.waitUntil(cache.put(key, r));
  }
});

app.get('/', async (c) => {
  const x = await base(c);
  const [fresh, best, featured] = await Promise.all([
    readCatalog(c.env.DB, { sort: 'new', limit: 12 }),
    readCatalog(c.env.DB, { sort: 'popular', limit: 8 }),
    readCatalog(c.env.DB, { featured: true, sort: 'popular', limit: 6 }),
  ]);
  const hero = x.banners.find((b) => b.type === 'hero');
  const ld = [{ '@context': 'https://schema.org', '@type': 'WebSite', name: x.s.brand_name, url: x.origin, potentialAction: { '@type': 'SearchAction', target: `${x.origin}/search?q={search_term_string}`, 'query-input': 'required name=search_term_string' } }];
  return html(x, {
    title: x.s.seo.default_title, description: x.s.seo.default_description, path: '/', jsonld: ld, bodyClass: 'pg-home',
    preload: hero ? `<link rel="preload" as="image" href="${e(hero.image_mobile || hero.image_desktop)}" media="(max-width: 767px)"><link rel="preload" as="image" href="${e(hero.image_desktop)}" media="(min-width: 768px)">` : '',
  }, V.home(x.s, x.cats, x.banners, { fresh: fresh.items, best: best.items, featured: featured.items.length ? featured.items : best.items }));
});

const SHOP_SORTS = new Set(['new', 'popular', 'price_asc', 'price_desc', 'discount']);
function shopText(value: unknown, max: number): string {
  return String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max);
}
function shopPrice(value: unknown): string {
  const text = shopText(value, 8);
  return /^\d{1,8}$/.test(text) && Number(text) <= 10_000_000 ? text : '';
}
function parseShopQuery(c: C) {
  const q = c.req.query();
  const keep: Record<string, string> = {};
  const sort = shopText(q.sort, 20);
  if (SHOP_SORTS.has(sort)) keep.sort = sort;
  for (const k of ['material', 'purity', 'colour', 'occasion', 'badge']) {
    const value = shopText(q[k], k === 'badge' ? 20 : 60);
    if (value) keep[k] = value;
  }
  for (const k of ['min', 'max']) {
    const value = shopPrice(q[k]);
    if (value) keep[k] = value;
  }
  const search = shopText(q.q, 60).replace(/[%_]/g, '').replace(/\s+/g, ' ');
  if (search) keep.q = search;
  const page = shopText(q.page, 3);
  if (/^\d{1,3}$/.test(page)) keep.page = String(Math.min(500, Math.max(1, Number(page))));
  if (q.in_stock === '1') keep.in_stock = '1';
  return keep;
}
async function listing(c: C, x: Ctx, opts: { cat?: Category; q?: string; title: string; intro: string; path: string; crumbs: [string, string][]; noindex?: boolean }) {
  const q = parseShopQuery(c);
  const page = Math.min(500, Math.max(1, Number(q.page) || 1));
  const search = opts.q ?? q.q;
  const result = await readCatalog(c.env.DB, {
    category: opts.cat?.slug, q: search, sort: q.sort, min: q.min ? Number(q.min) : undefined, max: q.max ? Number(q.max) : undefined,
    material: q.material, purity: q.purity, colour: q.colour, occasion: q.occasion,
    in_stock: q.in_stock === '1', page, limit: 24, badge: q.badge,
  });
  const children = opts.cat ? x.cats.filter((ct) => ct.parent_id === opts.cat!.id) : x.cats.filter((ct) => !ct.parent_id);
  const ld = [
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: opts.crumbs.map(([name, href], i) => ({ '@type': 'ListItem', position: i + 1, name, item: x.origin + (href || opts.path) })) },
    { '@context': 'https://schema.org', '@type': 'ItemList', name: opts.title, numberOfItems: result.total, itemListElement: result.items.map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: `${x.origin}/p/${p.slug}`, name: p.name })) },
  ];
  const filtered = Object.keys(q).some((k) => k !== 'page');
  const path = opts.path + (page > 1 ? `?page=${page}` : '');
  const body = V.shop({ title: opts.title, intro: opts.intro, cat: opts.cat, children: search ? [] : children, result, query: q, basePath: opts.path, crumbs: opts.crumbs });
  return html(x, { title: opts.cat?.seo_title || `${opts.title} | ${x.s.brand_name}`, description: opts.cat?.seo_desc || opts.intro, path, jsonld: ld, noindex: opts.noindex || filtered, bodyClass: 'pg-shop', image: result.items[0]?.images[0]?.url }, body);
}

app.get('/shop', async (c) => {
  const x = await base(c);
  return listing(c, x, { title: 'All jewellery', intro: 'Explore every design — earrings, rings, necklaces, bangles and bridal sets, handpicked for quality and finish.', path: '/shop', crumbs: [['Home', '/'], ['Shop', '/shop']] });
});
app.get('/c/:slug', async (c) => {
  const x = await base(c);
  const cat = x.cats.find((ct) => ct.slug === c.req.param('slug'));
  if (!cat) return notFound(c, x);
  const parent = cat.parent_id ? x.cats.find((ct) => ct.id === cat.parent_id) : undefined;
  const crumbs: [string, string][] = [['Home', '/'], ['Shop', '/shop'], ...(parent ? [[parent.name, `/c/${parent.slug}`] as [string, string]] : []), [cat.name, `/c/${cat.slug}`]];
  return listing(c, x, { cat, title: cat.name, intro: cat.description, path: `/c/${cat.slug}`, crumbs });
});
app.get('/search', async (c) => {
  const x = await base(c);
  const q = (c.req.query('q') ?? '').trim().slice(0, 60);
  const code = normalizeCodeQuery(q);
  if (code) { const p = await readProduct(c.env.DB, 'code', code); if (p) return c.redirect(`/p/${p.slug}`, 302); }
  return listing(c, x, { q: q || undefined, title: q ? `Results for “${q}”` : 'Search', intro: q ? 'Matching designs from our collection.' : 'Search by name, category, colour or product code.', path: '/search', crumbs: [['Home', '/'], ['Search', '/search']], noindex: true });
});

function productLd(x: Ctx, p: Product) {
  const url = `${x.origin}/p/${p.slug}`;
  const images = p.images.map((i) => publicUrl(x.origin, i.url)).filter(Boolean);
  const offer = p.is_demo ? undefined : {
    '@type': 'Offer', url, priceCurrency: 'INR', price: p.price,
    availability: p.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock', itemCondition: 'https://schema.org/NewCondition', seller: { '@type': 'Organization', name: x.s.brand_name },
    shippingDetails: { '@type': 'OfferShippingDetails', shippingDestination: { '@type': 'DefinedRegion', addressCountry: 'IN' }, shippingRate: { '@type': 'MonetaryAmount', value: p.price >= x.s.shipping.free_over ? 0 : x.s.shipping.flat_fee, currency: 'INR' } },
  };
  return [
    { '@context': 'https://schema.org', '@type': 'Product', name: p.name, sku: p.code, mpn: p.code, productID: p.code, url, description: p.seo_desc || p.description.slice(0, 300),
      image: images, brand: { '@type': 'Brand', name: x.s.brand_name }, category: p.category_name, material: p.material || undefined, color: p.colour || undefined, offers: offer },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [['Home', '/'], ...(p.category_slug ? [[p.category_name ?? 'Shop', `/c/${p.category_slug}`] as [string, string]] : []), [p.name, `/p/${p.slug}`]].map(([name, href], i) => ({ '@type': 'ListItem', position: i + 1, name, item: x.origin + href })) },
  ];
}
app.get('/p/:slug', async (c) => {
  const x = await base(c);
  const slug = c.req.param('slug');
  let p = await readProduct(c.env.DB, 'slug', slug);
  if (!p) { const code = normalizeCodeQuery(slug); if (code) { p = await readProduct(c.env.DB, 'code', code); if (p) return c.redirect(`/p/${p.slug}`, 301); } }
  if (!p) return notFound(c, x);
  const related = await readRelated(c.env.DB, p, 10);
  const title = p.seo_title || `${p.name} (${p.code}) | ${x.s.brand_name}`;
  const desc = p.seo_desc || `${p.name}${p.material ? ` — ${p.material}` : ''}${p.colour ? `, ${p.colour.toLowerCase()} tone` : ''}. ₹${p.price.toLocaleString('en-IN')}. Product code ${p.code}. Order on WhatsApp & pay by UPI. Shipping across India.`;
  return html(x, { title, description: desc.slice(0, 300), path: `/p/${p.slug}`, image: p.images[0]?.url, jsonld: productLd(x, p), type: 'product', bodyClass: 'pg-pdp', preload: p.images[0] ? `<link rel="preload" as="image" href="${e(p.images[0].url)}">` : '' }, V.product(x.s, p, related));
});
app.get('/product/:code', async (c) => { const code = normalizeCodeQuery(c.req.param('code')); const p = code ? await readProduct(c.env.DB, 'code', code) : null; return p ? c.redirect(`/p/${p.slug}`, 301) : c.redirect('/shop', 302); });

app.get('/about', async (c) => {
  const x = await base(c);
  const ld = [{ '@context': 'https://schema.org', '@type': 'AboutPage', name: `About ${x.s.brand_name}`, url: `${x.origin}/about`, mainEntity: { '@type': 'Person', name: x.s.about.founder_name, jobTitle: x.s.about.founder_title, worksFor: { '@type': 'Organization', name: x.s.brand_name } } }];
  return html(x, { title: `About Us — ${x.s.about.founder_name}, Founder of ${x.s.brand_name} (Since ${x.s.about.founded_year})`, description: x.s.about.body.slice(0, 200), path: '/about', image: x.s.about.founder_image, jsonld: ld, bodyClass: 'pg-about' }, V.about(x.s));
});
app.get('/contact', async (c) => {
  const x = await base(c);
  return html(x, { title: `Contact ${x.s.brand_name} — WhatsApp ${x.s.contact_phone}`, description: `Reach ${x.s.brand_name} on WhatsApp at ${x.s.contact_phone} or email ${x.s.contact_email}. ${x.s.hours}.`, path: '/contact', bodyClass: 'pg-contact' }, V.contact(x.s));
});

/** Strip active content from admin-authored rich text (defence in depth; admins are trusted but sessions can be stolen). */
function cleanHtml(h: string) {
  return h.replace(/<\s*(script|style|iframe|object|embed|form|link|meta)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '').replace(/<\s*(script|style|iframe|object|embed|form|link|meta)[^>]*\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '').replace(/(href|src)\s*=\s*(["'])\s*(javascript|data|vbscript):[^"']*\2/gi, '$1="#"');
}
async function richPage(c: C, slug: string, path: string) {
  const x = await base(c);
  const pg = await c.env.DB.prepare('SELECT title, body_html, updated_at FROM pages WHERE slug = ?').bind(slug).first<{ title: string; body_html: string; updated_at: string }>();
  if (!pg) return notFound(c, x);
  const body = cleanHtml(pg.body_html);
  const ld: unknown[] = [];
  if (slug === 'faq') {
    const qa = [...body.matchAll(/<h[23][^>]*>([\s\S]*?)<\/h[23]>\s*([\s\S]*?)(?=<h[23]|$)/gi)].map((m) => ({ q: m[1].replace(/<[^>]+>/g, '').trim(), a: m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() })).filter((r) => r.q && r.a);
    if (qa.length) ld.push({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: qa.map((r) => ({ '@type': 'Question', name: r.q, acceptedAnswer: { '@type': 'Answer', text: r.a } })) });
  }
  const plain = body.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return html(x, { title: `${pg.title} | ${x.s.brand_name}`, description: plain.slice(0, 160), path, jsonld: ld, bodyClass: 'pg-page' }, V.richPage(pg.title, body, slug));
}
app.get('/faq', (c) => richPage(c, 'faq', '/faq'));
app.get('/page/faq', (c) => c.redirect('/faq', 301));
app.get('/page/:slug{[a-z0-9-]{2,60}}', (c) => richPage(c, c.req.param('slug'), `/page/${c.req.param('slug')}`));
for (const [from, to] of [['/privacy', '/page/privacy'], ['/terms', '/page/terms'], ['/shipping', '/page/shipping-returns'], ['/returns', '/page/shipping-returns']]) app.get(from, (c) => c.redirect(to, 301));

// customer-specific (never cached)
app.get('/cart', async (c) => { const x = await base(c); return html(x, { title: `Your bag | ${x.s.brand_name}`, description: 'Review your bag.', path: '/cart', noindex: true, bodyClass: 'pg-cart' }, V.cartPage(), 200, false); });
app.get('/checkout', async (c) => { const x = await base(c); return html(x, { title: `Checkout | ${x.s.brand_name}`, description: 'Delivery details and WhatsApp order.', path: '/checkout', noindex: true, bodyClass: 'pg-checkout' }, V.checkout(x.s, STATES), 200, false); });
app.get('/order/:no{LJ-[0-9]{6}-[0-9]{4}}', async (c) => { const x = await base(c); return html(x, { title: `Order ${c.req.param('no')} | ${x.s.brand_name}`, description: 'Order placed.', path: `/order/${c.req.param('no')}`, noindex: true, bodyClass: 'pg-success' }, V.orderSuccess(x.s, c.req.param('no')), 200, false); });
app.get('/wishlist', async (c) => { const x = await base(c); return html(x, { title: `Wishlist | ${x.s.brand_name}`, description: 'Your saved designs.', path: '/wishlist', noindex: true, bodyClass: 'pg-wish' }, V.simpleShell('Your wishlist', 'data-wish-page', 'Designs you have saved on this device.'), 200, false); });
app.get('/track', async (c) => { const x = await base(c); return html(x, { title: `Track your order | ${x.s.brand_name}`, description: 'Check your order status.', path: '/track', noindex: true, bodyClass: 'pg-track' }, V.simpleShell('Track your order', 'data-track', 'Enter the order ID from your WhatsApp message (e.g. LJ-261128-1234).'), 200, false); });
app.get('/account', async (c) => { const x = await base(c); return html(x, { title: `My account | ${x.s.brand_name}`, description: 'Your orders and saved designs.', path: '/account', noindex: true, bodyClass: 'pg-account' }, V.simpleShell('My account', `data-account data-gcid="${e(x.s.google_client_id)}"`, 'No account needed to shop — guest checkout is always available.'), 200, false); });

async function notFound(c: C, x?: Ctx) {
  const ctx = x ?? (await base(c));
  return html(ctx, { title: `Page not found | ${ctx.s.brand_name}`, description: 'This page could not be found.', path: new URL(c.req.url).pathname, noindex: true }, V.notFound(), 404, false);
}

// ---------- static assets fall-through, then 404 ----------
app.all('*', async (c) => {
  if (new URL(c.req.url).pathname.startsWith('/_internal')) return notFound(c);
  if (c.req.method === 'GET' || c.req.method === 'HEAD') {
    const r = await c.env.ASSETS.fetch(c.req.raw);
    if (r.status !== 404) {
      const p = new URL(c.req.url).pathname;
      const long = /^\/(assets|img|fonts)\//.test(p);
      return withHeaders(r, { 'cache-control': long ? 'public, max-age=31536000, immutable' : 'public, max-age=3600' });
    }
    return notFound(c);
  }
  return c.text('Method not allowed', 405);
});

app.onError((err, c) => {
  console.error('Unhandled', err);
  const msg = String((err as Error)?.message ?? err);
  if (/row read limit|row write limit|exceeded.*D1|D1_ERROR.*limit/i.test(msg)) {
    const q = { 'retry-after': '30', 'cache-control': 'no-store' };
    if (new URL(c.req.url).pathname.startsWith('/api')) return c.json({ error: 'We are very busy right now. Please try again in a little while, or message us on WhatsApp.' }, 503, q);
    return new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Lavindia Jewellery</title><body style="font-family:sans-serif;text-align:center;padding:4rem 1.5rem;color:#3A0F2E;background:#FDEFF8"><h1 style="font-family:Georgia,serif">Lavindia Jewellery</h1><p>We are very busy right now. Please check back shortly, or order directly on WhatsApp.</p><p><a style="color:#B0126F" href="https://wa.me/918520873829">Chat on WhatsApp</a></p></body>', { status: 503, headers: { 'content-type': 'text/html; charset=utf-8', ...q } });
  }
  if (new URL(c.req.url).pathname.startsWith('/api')) return c.json({ error: 'Something went wrong. Please try again.' }, 500);
  return new Response('<!doctype html><meta charset="utf-8"><title>Lavindia Jewellery</title><body style="font-family:sans-serif;text-align:center;padding:4rem;color:#3A0F2E;background:#FDEFF8"><h1>We\'ll be right back</h1><p>Something went wrong on our side. Please refresh, or message us on WhatsApp.</p></body>', { status: 500, headers: { 'content-type': 'text/html; charset=utf-8' } });
});

export default app;
