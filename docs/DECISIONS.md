# Decision log

| # | Decision | Why | Alternatives considered |
|---|---|---|---|
| 1 | **Cloudflare Pages + D1**, everything in one project | Fully free (100k requests/day, 5 GB D1). One deploy covers the storefront, API and admin, so there is no separate server to secure. | Vercel + Supabase (two vendors, cold starts), WooCommerce (paid hosting, PHP upkeep), Shopify (monthly fee) |
| 2 | **Custom admin SPA** (React + MUI), not a headless CMS | Shopify-like UX that fits this exact data model (codes, WhatsApp orders, banner sizes); no extra hosting. | Decap CMS (git-based: slow, no orders), Directus/Strapi (needs a server), Medusa/Saleor (heavy, paid hosting), react-admin (good, but more generic). See ADMIN_RESEARCH.md. |
| 3 | **Server-rendered HTML** (Hono templates) for the storefront | Fastest first paint on Indian mobile networks and the best for SEO, AEO and social previews. Pages are edge-cached. | Full SPA/Next.js (heavier JS, more complex on Pages) |
| 4 | **WhatsApp + UPI checkout** | What the owner asked for. It builds trust with Indian buyers, costs no gateway fees and needs no KYC. Server-side re-pricing stops tampered totals. | Razorpay/Cashfree (fees, KYC). Can be added later. |
| 5 | **Media in D1**, not R2 | R2 needs a card on file to enable. D1 handles thousands of compressed WebP images within the free tier. | R2 (recommended later for very large catalogues) |
| 6 | **Random 5-digit product codes** (`JW-#####`) | Easy to say on WhatsApp and non-sequential, so the catalogue size can't be guessed. Uniqueness is checked against the DB. | Sequential SKUs |
| 7 | **Edge cache with a version key** | Instant invalidation on admin save without a purge API token | Cache purge API (needs a token), no caching |
| 8 | **Self-hosted fonts, strict CSP without inline scripts** | Privacy, speed, and XSS hardening. Config is passed as `<script type="application/json">`. | Google Fonts CDN |
| 9 | **First-run DB bootstrap inside the worker** | A fresh Cloudflare setup works with zero CLI steps | Manual `wrangler d1 execute` |
| 10 | **Google Sign-In code-ready but off** | The owner asked to "keep everything ready" for later. It turns on when a Client ID is set. | — |

## Revalidation — 2026-12-03

11. Retain the existing Pages Direct Upload URL and D1. Use GitHub Actions for deployment; native Git integration cannot be retrofitted. Static browsing must not depend on database bootstrap for assets.
12. Keep Hono SSR and React/MUI rather than rewrite existing, crawlable pages in Astro or add Tailwind. Adopt the top-ranked MIT react-admin community resource patterns over the existing API. No new application server or paid modules. Spike is a visual reference only: no root reuse grant found. See the two research documents.
13. Keep the established brand and public URLs. The brief calls Bhavana Jewels a working name; the owner previously confirmed Lavindia Jewellery. Keep Google conditional until a real Web OAuth client exists; do not infer genuine login from a mock. No public source licence granted in this change.

14. Pending WhatsApp orders do not reserve or sell stock. Staff should check stock and the bank receipt before marking an order Paid. A failed payment-state transition never silently clamps inventory. Coupons are claimed at pending-order creation; a cancelled order does not automatically refund coupon capacity. The merchant may adjust the cap after inspection. A handoff is an explicit WhatsApp open/copy, not evidence that a message arrived or money moved.

15. Imports are atomic per file, with a conservative **12-row limit** per confirmation. A new row requires collision checks, a slug check and a write. Cloudflare Free permits 50 D1 queries per invocation; a 500-row single-request promise would fail in ordinary use. Split larger imports into files with the same header. Exports are independent of this limit. If the product-code space fills up or a service quota is exhausted, imports may still fail safely.

16. Keep public product photos available to people, assistive tools, and ordinary crawlers; the shop offers no bulk media download API. Do not treat a User-Agent as proof of identity. Private merchant code requires a server session. Public photo copying cannot be prevented. Edge WAF or Access coverage must be verified on an owner-controlled hostname before claiming it.
