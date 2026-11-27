# Build notes (internal continuity)
- User: Saba; WhatsApp 918520873829; Google login OFF for now (keep ready); social links placeholders editable in admin; wants auto-deploy from GitHub via easiest approach.
- GitHub: gh logged in as ssrauf (GH_TOKEN). Repo to create: private ssrauf/bhavana-jewels.
- Cloudflare account id 04515bb2c926c0f51dbe1b4e52738a97 (sabasabafathima6@gmail.com). MCP OAuth cannot create API tokens. R2 NOT enabled (403 10042) → media stored in D1 `media` table; seed images static in /public/img.
- D1 created: bhavana-db uuid fd564f97-7050-4f5c-992a-f0819f764f3e.
- Deploy plan: Pages project via API; direct upload via upload-token JWT (/accounts/:id/pages/projects/:name/upload-token) + assets upload with curl; or ask user to connect Git in dashboard. Advanced mode dist/_worker.js.
- Admin SPA done at apps/admin (build -> dist, base /admin/). UI_REPO_NOTES.md inside.
- Images: assets/raw/*.png (64), optimized → public/img/p/<cat>-<n><a|b|c>-<480|1000>.webp and public/img/brand/*.webp (hero-N-desktop/mobile, founder, story).
- Seed: scripts/gen-seed.mjs → db/seed.sql (151 products, 18 cats, banners, coupons WELCOME10/FESTIVE5/FLAT200, pages).
- Server: src/server/lib/{util,data,pricing,security}.ts, routes/{public,admin}.ts, views/layout.ts. TODO: views/pages.ts, index.tsx, client main.ts + styles.css, robots/sitemap/llms.txt, tests, docs, deploy.
- Sources: Vendure https://github.com/vendurehq/vendure (GPLv3), Medusa https://github.com/medusajs/medusa (MIT open-core), Saleor BSD-3, Bagisto MIT, Sylius MIT, WooCommerce GPL. Cloudflare D1 docs https://developers.cloudflare.com/d1/ ; Pages Functions https://developers.cloudflare.com/pages/functions/
- Spike UI repo: https://github.com/ssrauf/spike-admin-ui-system — personal study rebuild of Spike Admin (React19+MUI7+Vite), no LICENSE file; keep credit line.

## Progress (03:15 IST)
- Brand renamed by user to "Lavindia Jewellery" (user typed "Jwellery"; used correct spelling). Founder/CEO Bhavana. Order IDs now LJ-YYMMDD-XXXX.
- Admin creds: email sabasabafathima6@gmail.com; password in /home/ubuntu/.lj_admin_pw ; hash in /home/ubuntu/.lj_admin_hash (.dev.vars has both for local).
- Local test OK: SSR pages, cart, checkout → wa.me URL, admin login/dashboard/products/orders. Playwright screenshot scripts /tmp/shots.py /tmp/e2e.py /tmp/adm.py (UA must not be headless — anti-scrape blocks it).
- CSP: no inline scripts; config passed via <script type=application/json id=bj-cfg>.
- Remaining: remote D1 migrate+seed, GitHub repo, Pages deploy (direct upload), docs.

## Deployed (03:55 IST)
- Live https://lavindia-jewellery.pages.dev (Direct Upload project; deploy c4b76832). Remote D1 bootstrapped (151 products). GitHub ssrauf/lavindia-jewellery (private); Actions deploy activates when CLOUDFLARE_API_TOKEN secret is added.
- Manual deploy path without token: /tmp/up/upload.mjs (Pages upload-token JWT) + D1 import stash + MCP deployment create.
