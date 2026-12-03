/**
 * Data access layer (D1). All SQL uses bound parameters only.
 * © Lavindia Jewellery. All rights reserved. Developed by Syed.
 */
import { parseJSON } from './util';

export interface Image { url: string; alt: string }
export interface Product {
  id: number; code: string; slug: string; name: string; category_id: number;
  category_slug?: string; category_name?: string;
  price: number; mrp: number; stock: number; material: string; purity: string; weight: string;
  dimensions: string; occasion: string; colour: string; description: string; care: string;
  tags: string[]; badges: string[]; images: Image[]; variants: { name: string; options: string[] }[];
  status: string; publish_at: string | null; is_featured: number; is_demo: number;
  seo_title: string; seo_desc: string; sales_count: number; created_at: string; updated_at: string;
}
export interface Category {
  id: number; slug: string; name: string; parent_id: number | null; image: string; description: string;
  sort: number; is_active: number; seo_title: string; seo_desc: string; product_count?: number;
}

export const DEFAULT_SETTINGS = {
  brand_name: 'Lavindia Jewellery',
  tagline: 'Fine-finish jewellery for every celebration',
  logo: '',
  favicon: '/favicon.svg',
  whatsapp_number: '918520873829',
  whatsapp_greeting: 'Hello Lavindia Jewellery! I would like to know more about your collection.',
  upi_id: 'lavindiajewellery@upi',
  upi_qr: '',
  upi_payee: 'Lavindia Jewellery',
  contact_email: 'hello@lavindiajewellery.in',
  contact_phone: '+91 85208 73829',
  address: 'Hyderabad, Telangana, India',
  hours: 'Mon–Sat, 10:00 AM – 8:00 PM IST',
  social: {
    instagram: 'https://instagram.com/', facebook: 'https://facebook.com/', youtube: 'https://youtube.com/',
    pinterest: 'https://pinterest.com/', x: 'https://x.com/', whatsapp_channel: '', threads: '',
  },
  shipping: { flat_fee: 79, free_over: 999, blocked_pins: [] as string[], eta_text: 'Delivered in 3–7 working days across India' },
  about: {
    heading: 'Jewellery that feels personal',
    body: 'Welcome to Lavindia Jewellery, home to a refined collection of high-quality jewellery crafted for every celebration and everyday moment. Founded in 2020 by Bhavana, our journey began with a simple belief: beautiful jewellery should feel personal, affordable, and timeless. Every piece is thoughtfully chosen for its finish, comfort, and elegance. Thank you for letting us be part of your story.',
    founder_name: 'Bhavana', founder_title: 'Founder & CEO', founded_year: 2020, founder_image: '/img/brand/founder.webp',
    values: [
      { title: 'Quality first', text: 'Every piece is hand-checked for finish, stones and clasp strength before it ships.' },
      { title: 'Honest pricing', text: 'Premium designs at fair prices — no inflated MRPs, no hidden charges.' },
      { title: 'Made to be worn', text: 'Skin-friendly, lightweight and comfortable for long celebrations.' },
      { title: 'Care that continues', text: 'Friendly WhatsApp support before and after your purchase.' },
    ],
  },
  home_sections: [
    { key: 'hero', enabled: true, title: '' },
    { key: 'categories', enabled: true, title: 'Shop by category' },
    { key: 'new_arrivals', enabled: true, title: 'New arrivals' },
    { key: 'offers', enabled: true, title: 'Offers for you' },
    { key: 'bestsellers', enabled: true, title: 'Bestsellers' },
    { key: 'shop_by_occasion', enabled: true, title: 'Shop by occasion' },
    { key: 'testimonials', enabled: true, title: 'Loved across India' },
    { key: 'instagram', enabled: true, title: 'Styled by you' },
    { key: 'trust', enabled: true, title: '' },
  ],
  testimonials: [
    { name: 'Ananya R.', city: 'Bengaluru', text: 'The jhumkas look even prettier in person. Packed beautifully and arrived in 4 days!', rating: 5 },
    { name: 'Priya S.', city: 'Pune', text: 'Ordering on WhatsApp was so easy. Bhavana personally helped me pick a bridal set.', rating: 5 },
    { name: 'Meera K.', city: 'Chennai', text: 'Lightweight, elegant and no skin irritation. My go-to store for gifting now.', rating: 5 },
    { name: 'Sana A.', city: 'Hyderabad', text: 'Great finish and quick replies. The ring size guide was spot on.', rating: 4 },
  ],
  seo: {
    default_title: 'Lavindia Jewellery — Earrings, Rings, Necklaces & Bridal Jewellery Online in India',
    default_description: 'Shop elegant, high-quality jewellery online — earrings, rings, necklaces, bangles, mangalsutra and bridal sets. Order easily on WhatsApp with UPI. Since 2020.',
    og_image: '/img/brand/hero-1-desktop.webp',
  },
  analytics_id: '',
  festival_theme: 'none',
  google_client_id: '',
};
export type Settings = typeof DEFAULT_SETTINGS;

export async function getSettings(db: D1Database): Promise<Settings> {
  const { results } = await db.prepare('SELECT key, value FROM settings').all<{ key: string; value: string }>();
  const s: Record<string, unknown> = structuredClone(DEFAULT_SETTINGS);
  for (const r of results ?? []) {
    if (r.key === 'cache_version') continue;
    const v = parseJSON<unknown>(r.value, undefined);
    if (v === undefined) continue;
    const def = (DEFAULT_SETTINGS as Record<string, unknown>)[r.key];
    s[r.key] = def && typeof def === 'object' && !Array.isArray(def) && v && typeof v === 'object' && !Array.isArray(v)
      ? { ...(def as object), ...(v as object) } : v;
  }
  return s as Settings;
}

export async function saveSettings(db: D1Database, patch: Record<string, unknown>) {
  const allowed = Object.keys(DEFAULT_SETTINGS);
  const stmts = Object.entries(patch).filter(([k]) => allowed.includes(k)).map(([k, v]) =>
    db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(k, JSON.stringify(v)));
  if (stmts.length) await db.batch(stmts);
}

export function mapProduct(r: Record<string, unknown>): Product {
  return {
    ...(r as unknown as Product),
    tags: parseJSON(r.tags, []), badges: parseJSON(r.badges, []),
    images: parseJSON(r.images, []), variants: parseJSON(r.variants, []),
  };
}

export const PRODUCT_SELECT = `SELECT p.*, c.slug AS category_slug, c.name AS category_name FROM products p JOIN categories c ON c.id = p.category_id`;
/** Published = status published, or scheduled with publish_at in the past. */
export const PUBLISHED_WHERE = `(p.status = 'published' OR (p.status = 'scheduled' AND p.publish_at IS NOT NULL AND p.publish_at <= strftime('%Y-%m-%dT%H:%M:%fZ','now')))`;

/** One cheap grouped count (≈150 rows) instead of a per-category correlated scan (was ≈3,000+ rows per call). */
export async function getCategories(db: D1Database, activeOnly = true): Promise<Category[]> {
  const [cats, counts] = await db.batch([
    db.prepare(`SELECT c.* FROM categories c ${activeOnly ? 'WHERE c.is_active = 1' : ''} ORDER BY c.sort, c.name`),
    db.prepare(`SELECT p.category_id AS id, COUNT(*) AS n FROM products p WHERE ${PUBLISHED_WHERE} GROUP BY p.category_id`),
  ]);
  const own = new Map<number, number>();
  for (const r of (counts.results ?? []) as { id: number; n: number }[]) own.set(r.id, r.n);
  const list = (cats.results ?? []) as unknown as Category[];
  const children = new Map<number, number[]>();
  for (const c of list) if (c.parent_id) {
    const ids = children.get(c.parent_id) ?? [];
    ids.push(c.id);
    children.set(c.parent_id, ids);
  }
  const total = new Map<number, number>();
  const countTree = (id: number, seen = new Set<number>()): number => {
    if (seen.has(id)) return 0;
    seen.add(id);
    let n = own.get(id) ?? 0;
    for (const child of children.get(id) ?? []) n += countTree(child, new Set(seen));
    total.set(id, n);
    return n;
  };
  for (const c of list) countTree(c.id);
  return list.map((c) => ({ ...c, product_count: total.get(c.id) ?? 0 }));
}

export async function getActiveBanners(db: D1Database) {
  const { results } = await db.prepare(
    `SELECT * FROM banners WHERE is_active = 1
       AND (starts_at IS NULL OR starts_at = '' OR starts_at <= strftime('%Y-%m-%dT%H:%M:%fZ','now'))
       AND (ends_at IS NULL OR ends_at = '' OR ends_at >= strftime('%Y-%m-%dT%H:%M:%fZ','now'))
     ORDER BY sort, id`).all();
  return results ?? [];
}

export interface CatalogQuery {
  category?: string; q?: string; sort?: string; min?: number; max?: number; material?: string;
  occasion?: string; colour?: string; in_stock?: boolean; page?: number; limit?: number; featured?: boolean; badge?: string;
}

export async function queryCatalog(db: D1Database, cq: CatalogQuery) {
  const where: string[] = [PUBLISHED_WHERE];
  const args: unknown[] = [];
  if (cq.category) {
    where.push(`c.id IN (WITH RECURSIVE descendants(id) AS (SELECT id FROM categories WHERE slug = ? UNION ALL SELECT child.id FROM categories child JOIN descendants d ON child.parent_id = d.id) SELECT id FROM descendants)`);
    args.push(cq.category);
  }
  if (cq.q) {
    const like = `%${cq.q.replace(/[%_]/g, '')}%`;
    const digits = cq.q.replace(/\D/g, '');
    where.push(`(p.name LIKE ? OR p.tags LIKE ? OR c.name LIKE ? OR p.material LIKE ? OR p.colour LIKE ?${digits.length >= 3 ? ' OR p.code LIKE ?' : ''})`);
    args.push(like, like, like, like, like);
    if (digits.length >= 3) args.push(`%${digits}%`);
  }
  if (cq.min != null && !Number.isNaN(cq.min)) { where.push('p.price >= ?'); args.push(cq.min); }
  if (cq.max != null && !Number.isNaN(cq.max)) { where.push('p.price <= ?'); args.push(cq.max); }
  if (cq.material) { where.push('p.material = ?'); args.push(cq.material); }
  if (cq.occasion) { where.push('p.occasion = ?'); args.push(cq.occasion); }
  if (cq.colour) { where.push('p.colour = ?'); args.push(cq.colour); }
  if (cq.in_stock) where.push('p.stock > 0');
  if (cq.featured) where.push('p.is_featured = 1');
  if (cq.badge) { where.push('p.badges LIKE ?'); args.push(`%"${cq.badge.replace(/[^A-Za-z]/g, '')}"%`); }
  const order = ({
    price_asc: 'p.price ASC, p.id ASC', price_desc: 'p.price DESC, p.id DESC', popular: 'p.sales_count DESC, p.id DESC',
    discount: '(CAST(p.mrp - p.price AS REAL) / MAX(p.mrp, 1)) DESC, p.id DESC', new: 'p.created_at DESC, p.id DESC',
  } as Record<string, string>)[cq.sort ?? 'new'] ?? 'p.created_at DESC, p.id DESC';
  const limit = Math.min(Math.max(cq.limit ?? 24, 1), 24);
  const page = Math.max(cq.page ?? 1, 1);
  const w = where.join(' AND ');
  const [count, rows] = await db.batch([
    db.prepare(`SELECT COUNT(*) AS n FROM products p JOIN categories c ON c.id = p.category_id WHERE ${w}`).bind(...args),
    db.prepare(`${PRODUCT_SELECT} WHERE ${w} ORDER BY ${order} LIMIT ? OFFSET ?`).bind(...args, limit, (page - 1) * limit),
  ]);
  const total = (count.results?.[0] as { n: number })?.n ?? 0;
  return { items: (rows.results ?? []).map((r) => mapProduct(r as Record<string, unknown>)), total, page, pages: Math.max(1, Math.ceil(total / limit)) };
}

export async function getProductBy(db: D1Database, field: 'code' | 'slug' | 'id', value: string | number, publishedOnly = true) {
  const r = await db.prepare(`${PRODUCT_SELECT} WHERE p.${field} = ?${publishedOnly ? ` AND ${PUBLISHED_WHERE}` : ''}`).bind(value).first();
  return r ? mapProduct(r as Record<string, unknown>) : null;
}

export async function getRelated(db: D1Database, p: Product, n = 8) {
  const { results } = await db.prepare(`${PRODUCT_SELECT} WHERE p.category_id = ? AND p.id != ? AND ${PUBLISHED_WHERE} ORDER BY p.sales_count DESC LIMIT ?`).bind(p.category_id, p.id, n).all();
  return (results ?? []).map((r) => mapProduct(r as Record<string, unknown>));
}

export async function audit(db: D1Database, actor: string, action: string, entity: string, entityId: string | number, before?: unknown, after?: unknown) {
  await db.prepare('INSERT INTO audit_log (actor, action, entity, entity_id, before, after) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(actor, action, entity, String(entityId), before ? JSON.stringify(before).slice(0, 20000) : null, after ? JSON.stringify(after).slice(0, 20000) : null).run();
}
