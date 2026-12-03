# Changelog

All notable changes to this project are documented here. Format: [Keep a Changelog](https://keepachangelog.com/), versions follow SemVer.

## [Unreleased]

- P7: verified receipt-before-handoff and real `/track` links, strengthened the merchant import and editor acceptance fixtures, and corrected rendered contrast, link names, keyboard scrolling and checkout headings. Added an ephemeral Wrangler browser gate to CI and separate reproducible accessibility/Lighthouse checks. Test data and owner credentials are disposable; no production release.

- P6: trusted canonical metadata and image sitemaps; public-organization schema; consistent static/Worker headers and validated media uploads. A user-agent name alone never authorizes a request. The Cloudflare zone controls are documented, not active on the existing `pages.dev` hostname.

- P5: real, session-gated merchant app; product bulk tools and demo cleanup, CSV/XLSX/JSON imports/exports with dry run, banner preview and scheduling, orders/labels, audit and guarded reversion, private policy drafts, optional signed-in customer profiles. Scoped lint/format and two additive migrations. No production deployment.

- P4: reprice from live SQL; validate variants, aggregate inventory and stacked coupons; atomically create pending orders with coupon claims. Paid/cancelled transitions guard stock. The full address message remains copyable and no longer persists in guest localStorage.

- P3 follow-up: fix the footer wordmark contrast found by the real browser audit. A catalogue over the memory bound now probes one id and remembers the SQL fallback for 30 seconds instead of repeatedly loading 2,001 full product records. No change to checkout or production data.

- P3: bounded typo-tolerant search and more filters, explicit demo labels, verified-only social links, safer mobile navigation, keyboard focus and contrast, plus four-viewport local browser checks.

- P2: bounded catalogue reads for public routes with SQL overflow fallback, strict settings validation and customer-bound order tracking; added a 351-file image inventory and synthetic data regressions.

- P1: split preview D1 from production; remove customer-triggered schema/seed installation and deployable SQL, route static assets directly, bound warm version reads to 7.5 seconds, replace the restricted chart library and add strict server/admin type checks. Both npm audits passed on 3 Dec UTC; 12 tests passed.

- P0: revalidated the ten admin candidates, Spike rights, Cloudflare limits, release baseline and implementation plan. No production deployment.

## [1.0.0] — 2026-11-28

### Added
- **Storefront (SSR on Cloudflare Pages + Hono):**
  - Home page with a hero banner carousel (separate desktop and mobile art), category tiles, new arrivals, bestsellers, a festive edit, the founder story, testimonials, trust badges and an Instagram/follow strip.
  - Shop and category pages with filters (category, price, material, occasion, sale) in a bottom sheet on mobile and a sidebar on desktop. Sorting, pagination, and search by name or product code (`JW-12345`, `jw 12345` or just `12345`).
  - Product pages with a swipeable gallery, desktop zoom on hover, variants, delivery-PIN check, share, related products, "recently viewed", and Product + Breadcrumb JSON-LD.
  - Bag drawer, wishlist, and a guest checkout with PIN → city/state auto-fill, saved address, coupon field and gift wrap.
  - **WhatsApp checkout:** orders are re-priced on the server, given an ID like `LJ-YYMMDD-XXXX`, saved to D1, and sent to WhatsApp (`wa.me/918520873829`) with the message already filled in.
  - Order success page (auto-opens WhatsApp, copy-message fallback, follow prompt), order tracking by ID + phone, and an account page that keeps orders on the device.
  - About (founder & CEO Bhavana, since 2020), Contact, FAQ, Shipping, Returns, Privacy, Terms and Care-guide pages.
  - A floating WhatsApp button, social icons in the header, footer, product and success pages, and a follow prompt after add-to-bag.
  - Announcement bar, floating promo text and sale badges (all controlled from admin), plus festival themes (Diwali, Eid, Holi, Valentine's, wedding season).
- **Admin panel (`/admin`, React + MUI, pink re-theme of spike-admin-ui-system patterns):**
  - Dashboard showing orders, revenue, pending payments, top products and low stock.
  - Products: create/edit, drag-and-drop multi-image upload with automatic WebP compression, auto-generated unique 5-digit codes, variants, badges, SEO fields, bulk actions, and CSV import/export.
  - Categories, banners (with exact size guidance and scheduling), coupons (percent/flat, minimum cart, maximum discount, scope, dates, usage limits, first order only).
  - Orders: status pipeline (Pending → Paid → Packed → Shipped → Delivered / Cancelled), one-tap WhatsApp reply to the customer, printable invoice/label.
  - Pages editor, plus Settings for brand, contact, WhatsApp, UPI ID and QR, social links (add any network), shipping rules, theme, ticker and SEO.
  - Every admin save clears the edge cache straight away, so changes show on the live site within seconds.
- **Platform:**
  - D1 schema with automatic first-run bootstrap, media stored in D1 (no R2 needed), and D1-backed rate limiting.
  - Strict CSP, HSTS, an HttpOnly/SameSite=Strict admin session, CSRF tokens, and PBKDF2 password hashing.
  - Anti-scraping: blocks scripted user agents while allowing Google, Bing, social-preview and AI-answer crawlers.
  - SEO, GEO and AEO: sitemap.xml, robots.txt, llms.txt, canonical/OG/Twitter tags, Organization/WebSite/Product/FAQ/Breadcrumb JSON-LD, and semantic headings.
  - Unit tests for pricing, coupons, shipping, order IDs, the WhatsApp message builder and product codes (`npm test`).

### Changed
- Brand renamed from "Bhavana Jewels" to **Lavindia Jewellery** (order prefix `BJ-` → `LJ-`).

### Notes
- Google Sign-In code is in place but switched off. It turns on automatically once a Google OAuth Client ID is saved in Admin → Settings → SEO & analytics (Google Client ID).
