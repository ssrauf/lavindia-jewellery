/**
 * Bounded public catalogue read projection.
 *
 * This module is deliberately read-only: cart pricing, order creation and every
 * sensitive/customer read continue to use authoritative SQL in their callers.
 * A binding gets one bounded snapshot; an oversized catalogue uses data.ts SQL.
 */
import {
  getCategories,
  getProductBy,
  getRelated,
  mapProduct,
  PRODUCT_SELECT,
  queryCatalog,
  catalogSearchMatches,
  sanitizeCatalogQuery,
  type CatalogQuery,
  type Category,
  type Product,
} from './data';

export const CATALOG_SNAPSHOT_BOUND = 2_000;
export const CATALOG_FRESH_MS = 5_000;
export const CATALOG_MAX_STALE_MS = 300_000;
export const STOCK_REFRESH_MS = 30_000;
export const VERSION_TTL_MS = 7_500;
export const MAX_SNAPSHOT_BYTES = 12 * 1024 * 1024;

// Candidate rows include scheduled products so a product becomes visible at its
// due time without requiring a write/version bump. Drafts and invalid schedules
// never enter the projection.
const PUBLIC_CANDIDATE_WHERE = `(p.status = 'published' OR (p.status = 'scheduled' AND p.publish_at IS NOT NULL AND p.publish_at != ''))`;

type D1Row = Record<string, unknown>;
type Snapshot = {
  products: Product[];
  categories: Category[];
  byId: Map<number, Product>;
  builtAt: number;
  stockAt: number;
};
type Entry = {
  version: string;
  snapshot: Snapshot;
  buildPromise?: Promise<Snapshot | null>;
  stockPromise?: Promise<void>;
};

type BindingState = {
  entry?: Entry;
  fallback?: { version: string; until: number };
  version?: { value: string; at: number };
  versionPromise?: Promise<string | null>;
};

const states = new WeakMap<object, BindingState>();

function stateFor(db: D1Database): BindingState {
  const key = db as unknown as object;
  let state = states.get(key);
  if (!state) {
    state = {};
    states.set(key, state);
  }
  return state;
}

/** Clear this binding's projection immediately after a successful admin write. */
export function invalidateCatalogRead(db: D1Database): void {
  states.delete(db as unknown as object);
}

async function readVersion(db: D1Database, state: BindingState): Promise<string | null> {
  const now = Date.now();
  if (state.version && now - state.version.at < VERSION_TTL_MS) return state.version.value;
  if (state.versionPromise) return state.versionPromise;
  state.versionPromise = db.prepare("SELECT value FROM settings WHERE key = 'cache_version'")
    .first<{ value: string }>()
    .then((row) => {
      const value = row?.value ?? '0';
      state.version = { value, at: Date.now() };
      return value;
    })
    .catch(() => null)
    .finally(() => { state.versionPromise = undefined; });
  return state.versionPromise;
}

function visible(p: Product, now = Date.now()): boolean {
  if (p.status === 'published') return true;
  if (p.status !== 'scheduled' || !p.publish_at) return false;
  const due = Date.parse(p.publish_at);
  return Number.isFinite(due) && due <= now;
}

function buildCategoryCounts(categories: Category[], products: Product[], now: number): Category[] {
  const own = new Map<number, number>();
  for (const p of products) if (visible(p, now)) own.set(p.category_id, (own.get(p.category_id) ?? 0) + 1);
  const children = new Map<number, number[]>();
  for (const c of categories) if (c.parent_id != null) {
    const list = children.get(c.parent_id) ?? [];
    list.push(c.id);
    children.set(c.parent_id, list);
  }
  const totals = new Map<number, number>();
  const totalFor = (id: number, seen = new Set<number>()): number => {
    if (seen.has(id)) return 0;
    seen.add(id);
    let n = own.get(id) ?? 0;
    for (const child of children.get(id) ?? []) n += totalFor(child, new Set(seen));
    totals.set(id, n);
    return n;
  };
  for (const c of categories) totalFor(c.id);
  return categories.map((c) => ({ ...c, product_count: totals.get(c.id) ?? 0 }));
}

async function buildSnapshot(db: D1Database): Promise<Snapshot | null> {
  const now = Date.now();
  // Fetch one sentinel row past the bound. If it exists, callers use indexed
  // SQL instead; no product is silently omitted from a public response.
  const sentinel = await db.prepare(`SELECT p.id FROM products p JOIN categories c ON c.id=p.category_id WHERE ${PUBLIC_CANDIDATE_WHERE} LIMIT 1 OFFSET ?`).bind(CATALOG_SNAPSHOT_BOUND).first();
  if (sentinel) return null;
  const [rows, cats] = await db.batch([
    db.prepare(`${PRODUCT_SELECT} WHERE ${PUBLIC_CANDIDATE_WHERE} ORDER BY p.id DESC LIMIT ?`).bind(CATALOG_SNAPSHOT_BOUND + 1),
    db.prepare('SELECT * FROM categories WHERE is_active = 1 ORDER BY sort, name, id LIMIT 501'),
  ]);
  const rawRows = (rows.results ?? []) as D1Row[];
  if (rawRows.length > CATALOG_SNAPSHOT_BOUND) return null; // also handle growth between probe and batch
  const products = rawRows.map(mapProduct);
  // The row bound is the hard cap. The byte guard prevents a small number of
  // unusually large admin-authored descriptions/images from exhausting memory.
  if (JSON.stringify(products).length > MAX_SNAPSHOT_BYTES) return null;
  const categories = (cats.results ?? []) as unknown as Category[];
  if (categories.length > 500) return null;
  return {
    products,
    categories: buildCategoryCounts(categories, products, now),
    byId: new Map(products.map((p) => [p.id, p])),
    builtAt: now,
    stockAt: now,
  };
}

async function ensureEntry(db: D1Database, state: BindingState, version: string): Promise<Entry | null> {
  const existing = state.entry;
  const now = Date.now();
  if (state.fallback?.version === version && state.fallback.until > now) return null;
  if (existing && existing.version === version && now - existing.snapshot.builtAt < CATALOG_MAX_STALE_MS) return existing;
  if (existing?.buildPromise) {
    const snapshot = await existing.buildPromise;
    return snapshot ? (state.entry ?? existing) : null;
  }
  const buildPromise = buildSnapshot(db).catch(() => null);
  const holder: Entry = { version, snapshot: existing?.snapshot ?? { products: [], categories: [], byId: new Map(), builtAt: 0, stockAt: 0 }, buildPromise };
  state.entry = holder;
  const snapshot = await buildPromise;
  if (!snapshot) {
    if (state.entry === holder) {
      state.entry = undefined;
      state.fallback = { version, until: Date.now() + 30_000 };
    }
    return null;
  }
  const entry: Entry = { version, snapshot };
  state.entry = entry;
  return entry;
}

async function refreshStocks(db: D1Database, entry: Entry): Promise<void> {
  if (entry.stockPromise) return entry.stockPromise;
  entry.stockPromise = (async () => {
    const { results } = await db.prepare(`SELECT p.id, p.stock FROM products p JOIN categories c ON c.id = p.category_id WHERE ${PUBLIC_CANDIDATE_WHERE} LIMIT ?`).bind(CATALOG_SNAPSHOT_BOUND + 1).all<{ id: number; stock: number }>();
    const stocks = new Map((results ?? []).map((r) => [Number(r.id), Number(r.stock)]));
    // If the catalogue grew past the bound, do not partially refresh a bounded
    // projection: the next public read falls back to indexed SQL.
    if (stocks.size > CATALOG_SNAPSHOT_BOUND) return;
    for (const p of entry.snapshot.products) {
      const stock = stocks.get(p.id);
      if (stock != null) p.stock = stock;
    }
    entry.snapshot.stockAt = Date.now();
  })().catch(() => undefined).finally(() => { entry.stockPromise = undefined; });
  return entry.stockPromise;
}

async function currentEntry(db: D1Database): Promise<Entry | null> {
  const state = stateFor(db);
  const now = Date.now();
  const current = state.entry;
  if (current?.buildPromise) { await current.buildPromise; return state.entry?.buildPromise ? null : state.entry ?? null; }
  // Fresh-window hits avoid even a version SELECT. This is the intended warm
  // path for browse traffic.
  if (current && now - current.snapshot.builtAt < CATALOG_FRESH_MS) return current;
  const version = await readVersion(db, state);
  if (version == null) return null;
  if (current && current.version === version && now - current.snapshot.builtAt < CATALOG_MAX_STALE_MS) {
    if (now - current.snapshot.stockAt >= STOCK_REFRESH_MS) await refreshStocks(db, current);
    return current;
  }
  return ensureEntry(db, state, version);
}

function descendants(categories: Category[], slug: string): Set<number> | null {
  const root = categories.find((c) => c.slug === slug);
  if (!root) return new Set();
  const out = new Set<number>([root.id]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const c of categories) if (c.parent_id != null && out.has(c.parent_id) && !out.has(c.id)) { out.add(c.id); changed = true; }
  }
  return out;
}

function matches(p: Product, q: CatalogQuery, categories: Category[], now: number): boolean {
  if (!visible(p, now)) return false;
  if (q.category) {
    const ids = descendants(categories, q.category);
    if (!ids?.has(p.category_id)) return false;
  }
  if (q.q) {
    const cat = categories.find((c) => c.id === p.category_id);
    if (!catalogSearchMatches(q.q, { name: p.name, tags: p.tags, category: cat?.name, material: p.material, purity: p.purity, colour: p.colour, code: p.code })) return false;
  }
  if (q.min != null && !Number.isNaN(q.min) && p.price < q.min) return false;
  if (q.max != null && !Number.isNaN(q.max) && p.price > q.max) return false;
  if (q.material && p.material !== q.material) return false;
  if (q.purity && p.purity !== q.purity) return false;
  if (q.occasion && p.occasion !== q.occasion) return false;
  if (q.colour && p.colour !== q.colour) return false;
  if (q.in_stock && p.stock <= 0) return false;
  if (q.featured && p.is_featured !== 1) return false;
  if (q.badge && !p.badges.includes(q.badge)) return false;
  return true;
}

function compare(a: Product, b: Product, sort: string): number {
  const tieDesc = b.id - a.id;
  if (sort === 'price_asc') return a.price - b.price || a.id - b.id;
  if (sort === 'price_desc') return b.price - a.price || tieDesc;
  if (sort === 'popular') return b.sales_count - a.sales_count || tieDesc;
  if (sort === 'discount') {
    const ar = (a.mrp - a.price) / Math.max(a.mrp, 1);
    const br = (b.mrp - b.price) / Math.max(b.mrp, 1);
    return br - ar || tieDesc;
  }
  if (sort === 'new') return b.created_at.localeCompare(a.created_at) || tieDesc;
  return b.created_at.localeCompare(a.created_at) || tieDesc;
}

function fromSnapshot(snapshot: Snapshot, cq: CatalogQuery) {
  const query = sanitizeCatalogQuery(cq);
  const now = Date.now();
  const filtered = snapshot.products.filter((p) => matches(p, query, snapshot.categories, now));
  filtered.sort((a, b) => compare(a, b, query.sort ?? 'new'));
  const limit = Math.min(Math.max(query.limit ?? 24, 1), 24);
  const page = Math.min(Math.max(query.page ?? 1, 1), 500);
  const total = filtered.length;
  const start = (page - 1) * limit;
  return { items: filtered.slice(start, start + limit), total, page, pages: Math.max(1, Math.ceil(total / limit)) };
}

/** Public browse/search catalogue read with a bounded snapshot and SQL fallback. */
export async function readCatalog(db: D1Database, cq: CatalogQuery) {
  const entry = await currentEntry(db);
  return entry ? fromSnapshot(entry.snapshot, cq) : queryCatalog(db, cq);
}

/** Public product read. It only exposes the same published/scheduled projection. */
export async function readProduct(db: D1Database, field: 'code' | 'slug' | 'id', value: string | number) {
  const entry = await currentEntry(db);
  if (!entry) return getProductBy(db, field, value);
  const product = entry.snapshot.products.find((p) => p[field] === value && visible(p));
  return product ?? null;
}

export async function readRelated(db: D1Database, p: Product, n = 8) {
  const entry = await currentEntry(db);
  if (!entry) return getRelated(db, p, n);
  return entry.snapshot.products
    .filter((x) => x.category_id === p.category_id && x.id !== p.id && visible(x))
    .sort((a, b) => b.sales_count - a.sales_count || b.id - a.id)
    .slice(0, n);
}

/** Public category hierarchy paired with the same bounded projection. */
export async function readCategories(db: D1Database): Promise<Category[]> {
  const entry = await currentEntry(db);
  return entry ? buildCategoryCounts(entry.snapshot.categories, entry.snapshot.products, Date.now()) : getCategories(db);
}

/** Test/diagnostic hook: avoids exposing the private cache itself to callers. */
export function catalogReadState(db: D1Database): { cached: boolean; products: number; builtAt: number; stockAt: number } {
  const entry = stateFor(db).entry;
  return { cached: !!entry?.snapshot.products.length, products: entry?.snapshot.products.length ?? 0, builtAt: entry?.snapshot.builtAt ?? 0, stockAt: entry?.snapshot.stockAt ?? 0 };
}
