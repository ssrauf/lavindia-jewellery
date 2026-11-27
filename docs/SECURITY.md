# Security & anti-scraping

## Application
| Area | Measure |
|---|---|
| Admin login | Email + password, verified against a **PBKDF2-SHA256 (100k iterations)** hash. Failed attempts are rate-limited per IP (D1-backed). |
| Session | Random 256-bit session ID in the `bj_admin` cookie: `HttpOnly; Secure; SameSite=Strict; Path=/`, with a server-side expiry. |
| CSRF | Every admin write needs the `X-CSRF-Token` header, which matches the session's token. |
| Input | All API input is validated with **zod**. All HTML output is escaped (`e()`). Rich page HTML from admin is sanitised. |
| Orders | Prices, stock and coupons are recomputed on the server. The order API is rate-limited per IP. |
| Headers | Strict CSP (`script-src 'self'` + Google sign-in/analytics only, no inline scripts), HSTS, `X-Frame-Options: DENY`, `frame-ancestors 'none'`, `nosniff`, a strict Referrer-Policy and Permissions-Policy. |
| Secrets | `ADMIN_PASSWORD_HASH` is stored as a Cloudflare secret. `.dev.vars` is git-ignored. No API keys ship to the browser. |

## Anti-cloning / anti-scraping
- Requests from scripted clients (`curl`, `wget`, `python-requests`, `scrapy`, `HeadlessChrome`, `PhantomJS`, `httpclient`, …) get **403**.
  Images, CSS and JS stay reachable so link previews work.
- **Good bots are allowed:** Googlebot, Bingbot, DuckDuckBot, Applebot, the Facebook/WhatsApp/Twitter/LinkedIn preview bots, plus the AI-answer crawlers named in `robots.txt`.
  `sitemap.xml`, `robots.txt` and `llms.txt` are always served.
- Product codes are random rather than sequential, so the catalogue can't be enumerated.
- The site can't be embedded in iframes (`frame-ancestors 'none'`).
- All code is under a proprietary licence (LICENSE) and carries copyright headers.

## Recommended Cloudflare dashboard toggles (free)
Once a custom domain is on Cloudflare: **Security → Bots → Bot Fight Mode: On** · **Security → Settings → Browser Integrity Check: On** ·
**SSL/TLS → Always Use HTTPS: On** · **Security → WAF → Rate limiting rule** on `/api/orders` (e.g. 20 requests per minute).

## Reporting
Email the owner at hello@lavindiajewellery.in.
