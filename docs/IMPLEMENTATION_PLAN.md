# Lavindia Jewellery implementation plan

Extend the shop that already serves Lavindia customers rather than opening another store. Bhavana founded the brand in 2020. Retain the confirmed brand, owner WhatsApp number, valid public product links and existing order identifiers. The new brief's working brand is editable; do not rename a live business from a working-name example. The new brief requests Google login; do not simulate it or send customer data to a placeholder client ID.

## Design and structure

The public shop uses pink editorial product photography, Cormorant Garamond display text and Jost body type. Pale blush surfaces separate catalogue sections; deep plum carries body copy and dark rose carries actions. Use the existing wordmark, honest demo labels, generous spacing and close-up details rather than unverified testimonials. Desktop galleries may respond to a fine pointer; mobile offers large tap targets, bottom-of-screen controls, swipe and reduced motion. Example copy: “Find your occasion” and “Send order on WhatsApp”.

`src/server` owns Hono SSR for indexable pages, JSON APIs, sessions and parameterized D1 reads. `src/client` adds bag, wishlist, gallery and checkout behavior without a full-store React runtime. `apps/admin` is the separate React/MUI/Vite merchant workspace. `db` owns schema, migrations and demo-only seed. `public` holds versioned catalogue images, fonts and safe static fallbacks; database material and keys must not enter the static deployment. The design borrows familiar lists/forms and hierarchy, not unlicensed source code or assets. Existing independent MUI controls are preferable to a wholesale UI framework migration. `docs` records research, decisions and evidence.

## Delivery order

Research licensing and free Cloudflare boundaries; establish a typed and auditable foundation; validate the seeded catalogue and public-read budget; repair customer-facing browsing and content; protect checkout and order records; complete the merchant's data round trip; harden response policies and crawler behavior; run QA against a disposable local database; only release verified changes to Cloudflare. Use conventional, phase-scoped commits and PRs. Keep the existing Direct Upload Pages URL, with restricted GitHub Actions credentials for deploy. Do not connect preview writes to the production database. Preserve human ownership of UPI details and DNS. Never label a skipped deploy or optional authentication placeholder a successful test.
