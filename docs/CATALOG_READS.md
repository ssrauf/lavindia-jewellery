# Public catalogue reads

## Scope

`src/server/lib/catalog-read.ts` is a bounded, version-aware read projection for public catalogue browsing, search, product pages, related products, and public category hierarchy. It contains no customer, order, coupon, session, admin, or media data. It is not an order/pricing cache and does not replace the SQL reads used to calculate cart totals or create orders.

The projection is per D1 binding (`WeakMap`) and has one build singleflight per binding. The first read checks for a single matching id past offset 2,000 before loading full product records, then guards the bounded fetch against concurrent growth. It stores a projection only when the candidate catalogue is at most 2,000 products and the serialized mapped product data is at most 12 MiB. A version-scoped negative cache suppresses repeat probes for 30 seconds. A catalogue over either limit uses the existing indexed SQL path (`queryCatalog`) and therefore cannot silently lose products. The overflow test inserts 2,001 additional products and verifies the SQL result total rather than accepting a truncated snapshot.

## Visibility and parity rules

- `published` rows are visible.
- `scheduled` rows are included as candidates but are visible only when `publish_at` is a valid timestamp at or before the current time.
- Drafts, invalid schedules, and future scheduled rows are never returned.
- Category filters include the selected category and all descendants through a recursive hierarchy. The SQL fallback uses a recursive CTE; the snapshot uses the same descendant semantics in memory.
- Sorts have explicit product-id tie breakers: new, popular, price ascending/descending, and discount. Pagination is bounded to the existing public limit of 24 and uses deterministic page math.
- Snapshot category counts are calculated from currently visible products, including descendant products.

The snapshot has a 5-second fresh window with no D1 reads on a warm hit. After that window, the binding's `settings.cache_version` is checked using a 7.5-second version memo. An unchanged snapshot can remain available for up to five minutes; stock is refreshed independently no more often than every 30 seconds. A failed version read or oversized/failed snapshot falls back to SQL rather than sharing an unsafe cache key or dropping rows.

Successful admin mutations already write `settings.cache_version`. The admin mutation boundary now also calls `invalidateCatalogRead()` for the same binding, so an in-process snapshot is cleared immediately after a successful write. Settings defaults were not changed.

## Route integration

SSR home, shop/category/search listings, product pages, related products, product-code redirects, sitemap categories, and the public API read routes for settings/categories, catalogue, products, and search use the catalogue-read functions. Cart pricing (`POST /api/cart/price`) still selects current product price/stock/status from SQL. Order creation and order-status/stock transitions remain SQL-backed. No customer or private route is served from the catalogue projection.

Public `GET` browse requests use a bounded per-worker limiter capped at 2,048 IP buckets and 240 requests per 60 seconds per bucket. Non-read public API methods and durable sensitive limits (orders, authentication, tracking, and other existing security limits) continue using the D1-backed limiter.

## Verification and accounting

`tests/catalog-read.test.mjs` builds the TypeScript module temporarily with esbuild and runs against a real local `node:sqlite` in-memory database loaded with `db/migrations/0001_init.sql` and the repository seed. This is explicitly a **node:sqlite D1 shim**, not a Cloudflare D1 production measurement: statement counts count shim `prepare()` calls and do not claim Cloudflare billing/row-unit accounting.

Observed run on the 151-product seed:

| Case | Result |
| --- | ---: |
| Cold snapshot SQL statements | 4 |
| Warm fresh-window SQL statements | 0 |
| Parity across all seeded products | 151 / 151 |
| Concurrent cold readers | one shared snapshot build (4 statements) |
| Draft/future scheduled search | 0 visible rows |
| Parent category with descendants | matches recursive SQL count |
| Over-bound catalogue | indexed SQL fallback; no partial snapshot |

The focused command is:

```sh
node --test tests/catalog-read.test.mjs
```

It passes 4/4 tests. `npx tsc -p tsconfig.server.json --noEmit` and `npm run build:worker` also pass. The integrated Phase 2 suite passed 26/26 after the image-header test was corrected; no product images were changed.

No external snapshot was recovered or assumed; the projection is rebuilt from the current D1 binding and version state.
