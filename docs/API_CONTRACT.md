# Lavindia Jewellery — API & Data Contract (source of truth)

All amounts are **integer Indian Rupees** (no paise). All timestamps are ISO-8601 strings (UTC).
Every JSON response is either the documented payload or `{ "error": "message", "details"?: any }` with a 4xx/5xx status.

Deployment: one Cloudflare Pages project. Static files from `dist/`. Server code in Pages Functions (Hono).
- Storefront HTML pages are server-rendered (`/`, `/shop`, `/c/:slug`, `/p/:slug`, `/about`, ...).
- Admin SPA lives at **`/admin/`** (Vite `base: '/admin/'`, built into `dist/admin/`). SPA fallback: any `/admin/*` path serves `dist/admin/index.html`.
- Public API: `/api/*`. Admin API: `/api/admin/*`.

## Data types

```ts
type Image = { url: string; alt: string };                // url is "/media/<id>" (uploaded) or "/img/..." (seeded static)
type VariantGroup = { name: string; options: string[] };  // e.g. {name:"Ring size", options:["6","7","8"]}
type ProductStatus = 'draft' | 'published' | 'scheduled';

interface Product {
  id: number;
  code: string;            // "JW-48217" — 5 random digits, unique, immutable, server-generated
  slug: string;            // unique, url-safe, server-generated from name (+code)
  name: string;
  category_id: number;
  category_slug?: string;  // joined, read-only
  category_name?: string;  // joined, read-only
  price: number;           // selling price
  mrp: number;             // >= price; strike-through when > price
  stock: number;
  material: string;        // "925 Sterling Silver", "Brass", "Gold Plated Alloy", ...
  purity: string;          // "925", "22K Plated", "18K Plated", ""
  weight: string;          // "4.2 g"
  dimensions: string;      // "1.8 cm x 1.2 cm"
  occasion: string;        // "Daily Wear" | "Party" | "Bridal" | "Festive" | "Office" | "Gifting"
  colour: string;          // "Gold" | "Rose Gold" | "Silver" | "Oxidised" | "Multi"
  description: string;     // plain text / simple paragraphs
  care: string;
  tags: string[];
  badges: string[];        // subset of ["New","Bestseller","Sale","Limited"]
  images: Image[];         // ordered; images[0] = primary
  variants: VariantGroup[];
  status: ProductStatus;
  publish_at: string | null;
  is_featured: 0 | 1;
  is_demo: 0 | 1;
  seo_title: string;
  seo_desc: string;
  sales_count: number;
  created_at: string;
  updated_at: string;
}

interface Category {
  id: number; slug: string; name: string; parent_id: number | null;
  image: string; description: string; sort: number; is_active: 0 | 1;
  seo_title: string; seo_desc: string; product_count?: number;
}

type BannerType = 'hero' | 'announcement' | 'ribbon' | 'floating' | 'popup' | 'promo';
interface Banner {
  id: number; type: BannerType; title: string; subtitle: string;
  cta_label: string; link: string;
  image_desktop: string; image_mobile: string;   // hero: 1920x800 desktop, 1080x1350 mobile; promo: 1200x600
  text: string;                                   // announcement / floating / ribbon text
  bg: string; fg: string;                         // optional hex colours
  starts_at: string | null; ends_at: string | null;
  sort: number; is_active: 0 | 1; created_at: string;
}

interface Coupon {
  id: number; code: string;               // uppercase
  type: 'percent' | 'flat'; value: number;
  min_cart: number; max_discount: number; // 0 = no cap
  scope_categories: number[]; scope_products: string[]; // product codes; empty = all
  starts_at: string | null; ends_at: string | null;
  usage_limit: number; used_count: number; // 0 = unlimited
  first_order_only: 0 | 1; stackable: 0 | 1; is_active: 0 | 1;
  description: string;
}

type OrderStatus = 'Pending' | 'Paid' | 'Packed' | 'Shipped' | 'Delivered' | 'Cancelled';
interface OrderItem { code: string; name: string; variant: string; qty: number; price: number; line_total: number; image: string }
interface Order {
  id: number; order_no: string;           // "LJ-261128-4821"
  customer: { name: string; phone: string; alt_phone?: string; email?: string };
  address: { line1: string; line2: string; landmark?: string; pin: string; city: string; state: string; type: 'Home'|'Work'; notes?: string; gift_wrap?: boolean; gift_message?: string };
  items: OrderItem[];
  subtotal: number; discount: number; shipping: number; total: number;
  coupon_code: string; status: OrderStatus; notes: string; tracking: string;
  user_email: string; created_at: string; updated_at: string;
}

// settings: a single JSON object (key/value table on the server)
interface Settings {
  brand_name: string; tagline: string; logo: string; favicon: string;
  whatsapp_number: string;        // digits incl. country code, e.g. "919876543210"
  whatsapp_greeting: string;
  upi_id: string; upi_qr: string; upi_payee: string;
  contact_email: string; contact_phone: string; address: string; hours: string;
  social: { instagram: string; facebook: string; youtube: string; pinterest: string; x: string; whatsapp_channel: string; threads: string };
  shipping: { flat_fee: number; free_over: number; blocked_pins: string[]; eta_text: string };
  about: { heading: string; body: string; founder_name: string; founder_title: string; founded_year: number; founder_image: string; values: { title: string; text: string }[] };
  home_sections: { key: string; enabled: boolean; title: string }[]; // keys: hero, categories, new_arrivals, bestsellers, offers, shop_by_occasion, testimonials, instagram, trust
  testimonials: { name: string; city: string; text: string; rating: number }[];
  seo: { default_title: string; default_description: string; og_image: string };
  analytics_id: string;
  festival_theme: 'none' | 'diwali' | 'akshaya_tritiya' | 'wedding';
  google_client_id: string;       // public OAuth client id (customer + admin Google login)
}
```

## Public endpoints

| Method | Path | Body / Query | Response |
|---|---|---|---|
| GET | `/api/settings/public` | – | `Settings` minus nothing secret (all fields above are public) + `banners: Banner[]` (active & in schedule) + `categories: Category[]` |
| GET | `/api/catalog` | `category`(slug, includes children), `q`, `sort`(`new`\|`price_asc`\|`price_desc`\|`popular`\|`discount`), `min`, `max`, `material`, `occasion`, `colour`, `in_stock=1`, `page`(1+), `limit`(≤24) | `{ items: Product[], total, page, pages }` (published only) |
| GET | `/api/products/:code` | – | `{ product: Product, related: Product[] }` |
| GET | `/api/search` | `q` | `{ items: Product[] }` (≤8, matches name, code with/without "JW-", tags, category) |
| POST | `/api/cart/price` | `{ items: [{code, qty, variant}], coupon?: string }` | `{ items: OrderItem[], subtotal, discount, shipping, total, coupon?: {code, ok, message}, warnings: string[] }` |
| POST | `/api/orders` | `{ items, coupon?, customer, address }` | `{ order_no, total, message, whatsapp_url }` |
| GET | `/api/pin/:pin` | – | `{ city, state, district }` or 404 |
| POST | `/api/auth/google` | `{ credential }` (Google ID token) | `{ user: {email,name,picture} }` + HttpOnly cookie `bj_sess` |
| GET | `/api/auth/me` | – | `{ user: … \| null }` |
| POST | `/api/auth/logout` | – | `{ ok: true }` |
| GET | `/media/:id` | – | image bytes (long cache) |

## Admin endpoints (all require cookie `bj_admin` + header `X-CSRF-Token: <csrf from /api/admin/me or login>`; send with `credentials: 'include'`)

| Method | Path | Body / Query | Response |
|---|---|---|---|
| POST | `/api/admin/login` | `{ email, password }` or `{ credential }` (Google ID token, allowlisted emails) | `{ admin: {email, role}, csrf }` (no CSRF header required) |
| GET | `/api/admin/me` | – | `{ admin, csrf }` or 401 |
| POST | `/api/admin/logout` | – | `{ ok: true }` |
| GET | `/api/admin/stats` | – | `{ orders_today, orders_week, revenue_week, pending, products_total, products_published, low_stock: Product[], top_products: Product[], recent_orders: Order[], orders_by_day: {date, count, revenue}[] }` |
| GET | `/api/admin/products` | `q, category_id, status, stock(low\|out), page, limit(≤100), sort` | `{ items: Product[], total, page, pages }` (all statuses) |
| GET | `/api/admin/products/:id` | – | `Product` |
| POST | `/api/admin/products` | Product fields except id/code/slug/created_at | `Product` (server assigns code + slug) |
| PUT | `/api/admin/products/:id` | partial Product (code is ignored) | `Product` |
| DELETE | `/api/admin/products/:id` | – | `{ ok: true }` |
| POST | `/api/admin/products/:id/duplicate` | – | `Product` (new code, status draft) |
| POST | `/api/admin/products/bulk` | `{ ids: number[], action: 'publish'\|'draft'\|'delete'\|'price_pct'\|'move_category'\|'stock', value?: number }` | `{ ok: true, affected }` |
| POST | `/api/admin/import` | `{ rows: Partial<Product & {category: string, images: string\|Image[], tags: string\|string[]}>[], dry_run: boolean }` — upsert by `code` when present, else create with new code; `category` may be slug or name | `{ created, updated, errors: {row, message}[], preview: Product[] }` |
| GET | `/api/admin/export` | `category_id?, status?, ids?` (comma list) | `{ items: Product[] }` (client converts to CSV/XLSX/JSON) |
| GET/POST | `/api/admin/categories` | Category | list / created |
| PUT/DELETE | `/api/admin/categories/:id` | partial | updated / ok |
| POST | `/api/admin/categories/reorder` | `{ ids: number[] }` | ok |
| GET/POST | `/api/admin/banners`, PUT/DELETE `/api/admin/banners/:id` | Banner | CRUD |
| GET/POST | `/api/admin/coupons`, PUT/DELETE `/api/admin/coupons/:id` | Coupon | CRUD |
| GET | `/api/admin/orders` | `status, q, page, limit` | `{ items: Order[], total, page, pages }` |
| GET/PUT | `/api/admin/orders/:id` | `{ status?, notes?, tracking? }` | `Order` |
| GET | `/api/admin/settings` | – | `Settings` |
| PUT | `/api/admin/settings` | partial Settings (deep-merged at top level keys) | `Settings` |
| GET | `/api/admin/pages` | – | `{ slug, title, body_html, updated_at }[]` (slugs: shipping-returns, privacy, terms, care-guide, faq, size-guide) |
| PUT | `/api/admin/pages/:slug` | `{ title, body_html }` | page |
| POST | `/api/admin/media` | `multipart/form-data` field `file` (webp/jpeg/png/avif, ≤ 1.5 MB, magic-byte checked) | `{ url: "/media/<id>", id, size }` |
| GET | `/api/admin/audit` | `page` | `{ items: {id, actor, action, entity, entity_id, created_at}[], total }` |
| POST | `/api/admin/demo/delete` | – | `{ deleted }` (removes products where is_demo=1) |
| GET/POST/DELETE | `/api/admin/admins` (`/:email`) | `{ email, role:'owner'\|'editor' }` | list / ok |

Live sync: every admin write bumps setting `cache_version`; storefront responses use short edge cache keyed by that version, so changes show within seconds.
