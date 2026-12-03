# TODO

## December release gates
- [x] P0: benchmark ten candidates and verify the current repository, Cloudflare project, source licensing and seeded catalogue.
- [x] P1 foundation: strict server/admin checks, clean audits, safe release routing.
- [x] P2: seed and category rollups verified; public catalogue lookup measured and protected APIs tested.
- [x] P3 storefront integration: accessible controls, catalogue filters, and honest demo/social defaults; full AA and performance measured separately in P7.
- [x] P4 transaction and handoff implementation with disposable database/unit tests. Real bank/WhatsApp delivery and Google sign-in are not asserted.
- [x] P5 merchant implementation and isolated tests: product publish, CSV dry-run/confirm/export, banner preview/publish and storefront propagation observed. Full edit/delete and checkout regressions remain in P7.
- [x] P6 application changes: search metadata, private headers and upload limits; custom-zone bot/Access settings are a separate blocker.
- [ ] P7–P8: see [acceptance ledger](docs/ACCEPTANCE.md) and [implementation plan](docs/IMPLEMENTATION_PLAN.md). No later phase is implied by baseline test success.


## Owner actions (one-time)
- [ ] For this existing Direct Upload project add a `CLOUDFLARE_API_TOKEN` (Pages: Edit, scoped to the store account) to the GitHub repo secrets.
- [ ] Admin → Settings → WhatsApp & payments: add the real **UPI ID** and upload the **UPI QR** image.
- [ ] Admin → Settings → Social: add the Instagram / Facebook / YouTube / Pinterest links.
- [ ] Change the admin password (`node scripts/hash-password.mjs 'new-password'` → update the `ADMIN_PASSWORD_HASH` secret).
- [ ] Replace the demo products with the real catalogue (CSV import or one by one). Demo products are flagged `is_demo` and can be bulk-deleted.
- [ ] Custom domain (e.g. `lavindiajewellery.in`): Pages → Custom domains. Then update Settings → SEO → Site URL.
- [ ] Cloudflare dashboard → Security → turn on **Bot Fight Mode** (free) for an extra layer against scrapers (needs a custom domain on Cloudflare).

## Ready, waiting for inputs
- [ ] Google Sign-In: create an OAuth Client ID (Google Cloud Console → Credentials → Web), add the site origin, and paste it into Admin → Settings → SEO & analytics (Google Client ID). No code change needed.
- [ ] Google Analytics 4: paste the Measurement ID (G-XXXX) into Admin → Settings → SEO & analytics.

## Nice to have (next iterations)
- [ ] Hide the first-order coupon in the checkout summary once a phone number with past orders is entered (the server already enforces it).
- [ ] Customer reviews with photo upload and moderation.
- [ ] Back-in-stock and price-drop alerts over WhatsApp.
- [ ] Shiprocket / Delhivery integration for AWB and tracking links.
- [ ] Move media to R2 if the catalogue grows past a few thousand images (D1 free tier is 5 GB).
- [ ] Code-split the admin bundle (currently about 2.2 MB, cached long-term, admin only).
