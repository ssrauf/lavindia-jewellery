# TODO

## Owner actions (one-time)
- [ ] Connect GitHub → Cloudflare Pages for automatic deploys (README → Deployment), **or** add a `CLOUDFLARE_API_TOKEN` (Pages: Edit + D1: Edit) to the GitHub repo secrets.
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
