# Admin panel research (open-source options)

Goal: a Shopify-like, secure, **free** merchant panel for a custom site on Cloudflare Pages.

| Option | Type | Hosting need | Fit for this store | Verdict |
|---|---|---|---|---|
| **Custom React + MUI SPA on the same Pages project** | Bespoke admin over our own D1 API | None extra | Exact fit: product codes, WhatsApp orders, banner sizes, festival themes | **Chosen** |
| react-admin (marmelab) | Admin framework | Static | Very good CRUD, but generic UX and the MUI theme fights the brand | Patterns borrowed (lists, filters, bulk actions) |
| Refine | Headless admin framework | Static | Flexible, but a larger learning curve for future edits | Not needed |
| Decap / Sveltia CMS | Git-based CMS | Static | Content only, no orders/coupons; every edit is a git commit and rebuild | Rejected |
| Directus / Strapi / Payload | Headless CMS | Needs a Node server + DB (not free long-term) | Powerful but adds a server to secure and pay for | Rejected |
| Medusa / Saleor / Vendure | Full commerce engines | Server + Postgres + Redis | Overkill for WhatsApp checkout; paid hosting | Rejected |
| WooCommerce | WordPress plugin | PHP hosting | Mature, but a separate stack with paid hosting and plugin upkeep | Rejected |

The UI layer follows the owner's chosen design system, `ssrauf/spike-admin-ui-system`. See UI_REPO_ANALYSIS.md.
