# Architecture

```
            Customer (mobile / desktop browser)              Owner (phone / laptop)
                       │                                            │
                       ▼                                            ▼
        ┌──────────────────────────────── Cloudflare edge (free) ───────────────────────────────┐
        │  Pages project "lavindia-jewellery"  →  dist/_worker.js (Hono, advanced mode)          │
        │                                                                                        │
        │  1. anti-scrape + security headers (CSP, HSTS, frame-deny)                             │
        │  2. first-run D1 bootstrap (schema + demo seed from /_internal, once)                  │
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
2. The worker checks the edge cache with the key `URL + settings.cache_version + BUILD`. On a hit, it returns in about 5 ms.
3. On a miss, it queries D1 for the settings, categories, product and related items, renders the HTML with escaped template strings, and stores it in the cache for 10 minutes (with stale-while-revalidate).
4. The client JS (`/assets/app.js`, ~20 KB) hydrates the gallery, the bag, the wishlist and the delivery-PIN check.

## Cache invalidation
Each admin write (product, banner, setting and so on) runs `UPDATE settings SET cache_version = cache_version + 1`.
Because the version is part of every cache key, all pages become fresh straight away, with no purge API needed.

## Data model (main tables)
| Table | Purpose |
|---|---|
| `products` | code `JW-#####` (unique, random), name, slug, category, price/MRP, stock, images (JSON), variants (JSON), badges, material/occasion, SEO, status (draft / published / scheduled), `is_demo` |
| `categories` | 18 categories, with optional parent, image and SEO |
| `banners` | placement (hero / strip / popup / category), desktop + mobile image, CTA, schedule |
| `coupons` | percent/flat, min cart, max discount, scope, dates, usage limit, first-order-only |
| `orders` | `LJ-YYMMDD-XXXX`, customer, address, items snapshot, totals, status, notes |
| `settings` | one JSON document: brand, contact, WhatsApp, UPI, social links, theme, shipping rules, SEO, homepage sections |
| `media` | image bytes uploaded from admin (WebP, compressed in the browser before upload) |

## Build
`npm run build` runs:
1. `build:static` turns the raw AI images into responsive WebP files, copies the fonts, and copies `public` → `dist`.
2. `build:client` bundles the storefront JS and CSS with esbuild.
3. `build:admin` builds the Vite React SPA into `dist/admin`.
4. `build:worker` bundles the Hono worker into `dist/_worker.js` with esbuild.
