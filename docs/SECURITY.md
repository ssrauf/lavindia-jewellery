# Security policy

## Application controls

- The first Worker middleware applies the same security headers before and after every route. This covers normal responses, asset fall-through, authentication failures, 403 responses, and error responses. The Pages `public/_headers` file mirrors the policy for static responses that bypass the Worker.
- The policy includes CSP, HSTS, `X-Content-Type-Options: nosniff`, strict referrer handling, a restrictive Permissions Policy, `X-Frame-Options`, and `Cross-Origin-Opener-Policy`. Admin pages additionally use `frame-ancestors 'none'`, `DENY`, `no-store`, and `X-Robots-Tag: noindex, nofollow, noarchive`.
- Admin sessions use random server-side IDs in `HttpOnly; Secure; SameSite=Strict` cookies with server-side expiry. Admin writes require the session CSRF token and same-origin checks.
- Passwords use PBKDF2-SHA-256 with a per-password random salt and 100,000 iterations. Login, API, order, tracking, profile, and media operations use D1-backed fixed-window limits. Invalid limiter input and a missing limiter result fail closed; a D1 exception is surfaced rather than silently treating the request as allowed.
- Application input is schema-validated, prices and stock are recomputed on the server, and rich text is sanitized before rendering. No external data source or request logging is introduced by this hardening.

## Public traffic and bot signals

The application does not deny requests based on `User-Agent`. Curl, headless browsers, accessibility tooling, uptime monitors, and ordinary bots receive the same public content and are governed by the same route and rate controls. A user-agent name is not proof of bot identity and never grants a privilege here.

When Cloudflare Bot Management is enabled, `request.cf.botManagement.verifiedBot` is available as a trusted edge signal. The code exposes a read-only helper for that signal, but deliberately does not use it for authorization, a content advantage, a rate-limit bypass, or a user-supplied header. Cloudflare documents that `botManagement` is only set when Bot Management is in use, so the application remains correct when the signal is absent. [1] [2]

Bulk archive tools named in `robots.txt` are asked not to crawl the site. That is advisory only. The practical controls are bounded catalog/API responses, D1-backed rate limits, and Cloudflare controls on a proxied custom domain. This is not a guarantee that public content cannot be copied.

## Media uploads and delivery

The only upload product is an authenticated admin image upload. Each upload is limited to 1.5 MB, bounded at the request envelope where a `Content-Length` is supplied, limited per source IP and admin account, and accepted only when the declared MIME is one of JPEG, PNG, WebP, or AVIF and its bytes match the corresponding signature. File names and client-provided extensions are not trusted.

The current `/media/:id` route is public product media and is cacheable. The store has no private customer-document media and no bulk-download product. There is therefore no fake paywall, URL obfuscation, or pretend private-media guarantee. Admin SPA assets and authentication responses remain `private, no-store`; if private customer media is introduced later, it should use a separate authenticated, short-lived delivery design rather than reusing the public media route.

## Cloudflare custom-zone checklist

These are setup steps, not an account-state assertion. Confirm the resulting status in the dashboard; this repository does not claim that any setting is currently active.

1. In **Workers & Pages**, open the Pages project, choose **Custom domains**, choose **Set up a custom domain**, and complete the domain flow. For an apex domain, use a Cloudflare zone and point its nameservers to Cloudflare. For a subdomain, create the documented CNAME to `<PROJECT>.pages.dev`; keep the record **proxied** if zone WAF, rate limiting, Cache Rules, or Bot Management should apply. Cloudflare states that a proxied CNAME sends requests through the zone before Pages, while DNS-only or external-DNS traffic does not use the zone's HTTP settings. [3]
2. In **Security → Settings**, filter by **Bot traffic**, open **Bot Fight Mode**, and turn it on only after checking the storefront and API. Bot Fight Mode is domain-wide, can challenge API or mobile traffic, and cannot be customized or bypassed with WAF custom-rule Skip/Allow actions. Do not treat it as a verified-bot allowlist or as proof that the setting is active. [4]
3. In **Security → WAF → Custom rules**, create only narrowly scoped rules for the proxied hostname. A suitable starting rule is a managed challenge for repeated POST traffic to `/api/orders` or `/api/admin/media`; do not block by user-agent alone. The Free plan currently allows five zone custom rules, one zone custom ruleset, all actions except Log, and no regex. [5]
4. In **Security → WAF → Rate limiting rules**, add a rule for `POST` requests to `/api/orders` and, if needed, `/api/admin/media`. Start with a threshold appropriate to real traffic, review Security Events, and keep the application D1 limits in place. Cloudflare documents that rate limiting can fail open during infrastructure overload and that counters are maintained per data center, so this is a mitigation rather than an absolute guarantee. [6]
5. In **SSL/TLS**, require HTTPS using the zone's **Always Use HTTPS** setting, and verify the Pages custom-domain certificate. Test the final custom hostname for the Worker and static paths. Do not infer the zone's security state from the `pages.dev` hostname.

The Pages-provided `*.pages.dev` hostname is provider-managed for this purpose. Do not claim that the zone's custom WAF rules are attached directly to it. Cloudflare documents Pages Access for preview protection and redirecting the production `pages.dev` URL to a custom domain as separate options, not as equivalent zone WAF attachment. [3]

## Reporting

Report suspected security issues to the site owner at `hello@lavindiajewellery.in`. Please do not access, copy, or modify real customer data while validating a report.

## References

[1]: https://developers.cloudflare.com/bots/reference/bot-management-variables/ "Cloudflare Bot Management variables"
[2]: https://developers.cloudflare.com/workers/runtime-apis/request/ "Cloudflare Workers Request and request.cf"
[3]: https://developers.cloudflare.com/pages/configuration/custom-domains/ "Cloudflare Pages custom domains"
[4]: https://developers.cloudflare.com/bots/get-started/bot-fight-mode/ "Cloudflare Bot Fight Mode"
[5]: https://developers.cloudflare.com/waf/custom-rules/ "Cloudflare WAF custom rules"
[6]: https://developers.cloudflare.com/waf/rate-limiting-rules/troubleshooting/ "Cloudflare rate limiting troubleshooting"
