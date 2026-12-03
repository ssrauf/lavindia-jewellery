# Storefront and merchant administration

One shop has three supporting services. GitHub stores reviewed code, Cloudflare Pages serves the shop and merchant interface, and D1 holds the store’s records. Changing a product in the admin panel does not require a GitHub commit or a code deployment.

```
            Customer (mobile / desktop browser)              Owner (phone / laptop)
                       │                                            │
                       ▼                                            ▼
        ┌──────────────────────────────── Cloudflare edge (free) ───────────────────────────────┐
        │  Pages project "lavindia-jewellery"  →  dist/_worker.js (Hono, advanced mode)          │
        │                                                                                        │
        │  1. anti-scrape + security headers (CSP, HSTS, frame-deny)                             │
        │  2. explicit database setup (never during a visit; no deployed seed)                  │
        │  3. routes:                                                                            │
        │     /, /shop, /c/:cat, /p/:slug, /about … → SSR HTML  ── edge cache (caches.default)   │
        │     /cart /checkout /order/:no /track    → SSR HTML, no-store                          │
        │     /api/*            public JSON (catalogue, PIN lookup, orders, coupon check, track) │
        │     /api/admin/*      admin JSON (session cookie + CSRF), every write bumps cache_ver  │
        │     /admin/*          React SPA (static, from dist/admin)                              │
        │     /media/:id        admin-uploaded images stored in D1 (immutable cache)            │
        │     /sitemap.xml /robots.txt /llms.txt                                                 │
        │  4. static assets (env.ASSETS): /assets, /img, /fonts — 1-year immutable cache         │
        └───────────────────────────────┬────────────────────────────────────────────────────────┘
                                        ▼
                         Cloudflare D1 "bhavana-db" (SQLite)
       settings · categories · products · banners · coupons · orders · pages · media · admins · sessions · rate_limits
                                        │
             order placed ─────────────►│ wa.me/918520873829?text=<full order>  →  owner sends UPI QR on WhatsApp
```

## Request flow for a product page
1. The browser requests `/p/gold-plated-kundan-jhumkas`.
2. The worker checks the edge cache with the key `URL + settings.cache_version + BUILD`. A hit can reuse public HTML; speed varies by location and cold start.
3. On a miss it reads public catalogue data from the bounded projection, falling back to SQL if necessary, and renders the initial HTML. The edge HTML cache has a 10-minute lifetime per version. See [catalogue measurements](CATALOG_READS.md).
4. The client JS (`/assets/app.js`) hydrates the gallery, the bag, the wishlist and the delivery-PIN check.

## Cache invalidation
Admin writes set a new D1 `cache_version` and clear the local projection. Other warm instances may reuse a checked version for up to 7.5 seconds. This is not globally instantaneous invalidation; scheduled content and stock have separate freshness windows. Cart pricing and order creation use live SQL, not the browsing snapshot. Checkout, account, tracking and order-success HTML are not cached publicly.

Production uses `bhavana-db`; hosted previews use `lavindia-preview`; automated checkout tests use disposable local data. Do not copy or reseed live orders. The free D1 quota measures rows examined, not storage capacity or unique visitors.

## Data model (main tables)
| Table | Purpose |
|---|---|
| `products` | code `JW-#####` (unique, random), name, slug, category, price/MRP, stock, images (JSON), variants (JSON), badges, material/occasion, SEO, status (draft / published / scheduled), `is_demo` |
| `categories` | 18 categories, with optional parent, image and SEO |
| `banners` | placement (hero / strip / popup / category), desktop + mobile image, CTA, schedule |
| `coupons` | percent/flat, min cart, max discount, scope, dates, usage limit, first-order-only |
| `orders` | `LJ-YYMMDD-XXXX`, customer, address, items snapshot, totals, status, notes |
| `settings` | one JSON value per key: brand, contact, WhatsApp, UPI, social links, theme, shipping rules, SEO, homepage sections |
| `media` | image bytes uploaded from admin (WebP, compressed in the browser before upload) |

## Build
`npm run build` runs:
1. `build:static` turns the raw AI images into responsive WebP files, copies the fonts, and copies `public` → `dist`.
2. `build:client` bundles the storefront JS and CSS with esbuild.
3. `build:admin` builds the Vite React SPA into `dist/admin`.
4. `build:worker` bundles the Hono worker into `dist/_worker.js` with esbuild.
