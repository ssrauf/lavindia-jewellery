# Release acceptance ledger

Inspection date: 3 December 2026. Existing deployed code must not be confused with local or branch changes. PASS requires evidence; PARTIAL and BLOCKED are not passes.

- [ ] Live on Cloudflare at zero cost, auto-deploying from GitHub
- [ ] Guest browsing and checkout work, and Google login works
- [ ] WhatsApp message contains items, quantities, codes, customer details, and the full India address
- [ ] ≥150 demo products, all categories populated, each product with multiple images and a unique 5-digit code
- [ ] Admin: product CRUD, import/export, banners (with size specs), coupons, settings, social/WhatsApp changes all reflect live
- [ ] Palette is applied faithfully, AA contrast is met, and the UI is beautiful and smooth at 360px through 1440px with distinct touch and hover behaviours
- [ ] Lighthouse ≥ 95 in all four categories, sitemap/llms.txt/JSON-LD present, and security headers verified
- [ ] Anti-scraping layers are active and good bots are allowed
- [ ] "Developed by Syed" is subtle but visible
- [ ] All docs are complete and all code is pushed to GitHub

## Baseline evidence

- Production: Cloudflare returned an existing successful Direct Upload deployment, dated 27 November UTC, with the `DB` binding to `bhavana-db`. The home page rendered in the normal browser on 3 December. A generic automated HTTP client was refused; that is not a D1 outage diagnosis.
- Repository: GitHub reports `ssrauf/lavindia-jewellery` is **public**. Its tracked root licence reserves rights; public visibility alone is not an open-source grant. No visibility or licensing change made.
- Code at `0acf121`: local seed SQL yields 151 demo products with 151 unique JW codes, 3–4 image entries each, 18 categories. Earrings is an aggregate with products assigned to its children.
- `npm test`: 8/8 passed. `npm run build`: passed. Admin TypeScript: passed. Server strict check: 3 errors. Full baseline npm audit: 4 high root records, none in the admin lockfile; these are not 4 independently confirmed application vulnerabilities.
- [Previous main CI run](https://github.com/ssrauf/lavindia-jewellery/actions/runs/46146654266): build passed, deployment step skipped for missing token. No evidence that the separate snapshot handoff was committed: no local file, stash, remote branch, or remote tag containing it. Its benchmark is not a baseline for this checkout.
- Do not test by real checkout, payment, destructive demo deletion, or customer-data collection on production. Use a disposable D1 fixture.
