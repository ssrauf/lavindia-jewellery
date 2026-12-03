# Cloudflare check — phase 0

**Checked:** 2026-12-03 against current Cloudflare documentation.

**Recommendation:** Retain the existing Direct Upload Pages project for the current site unless there is a concrete migration need. For new static or full-stack projects, start with Workers Static Assets. Cloudflare’s current Pages Direct Upload guide explicitly directs new static-site and CLI deployments to Workers Static Assets, while the Pages project already in use cannot be switched from Direct Upload to Pages Git integration. A new Pages Git-integrated project would be required for automatic Git deployments. [1] [2] [3]

## Configuration status

The research comparison did not use account credentials. A separate account inspection on 3 December confirmed the existing Pages Direct Upload deployment and production D1 binding. P1 assigned previews their own D1 database and removed preview owner credentials; no production orders or settings were copied.

The limits and product behaviors below are **provider-documented possibilities**. They do not prove which Cloudflare plan, actual usage, bindings, routes, custom domains, or security settings are currently enabled in the account.

## Pages versus Workers Static Assets

### Existing Direct Upload Pages project: retain is the low-risk default

Pages Direct Upload supports subsequent deployments with Wrangler or dashboard drag-and-drop. A Direct Upload project cannot later be switched to Pages Git integration. If automatic Git builds are needed, Cloudflare says to create a new project with Git integration. An existing Git-integrated project can be deployed manually with `wrangler pages deploy`, but dashboard drag-and-drop is not available for it. [1] [2]

For Direct Upload limits, Wrangler accepts up to 20,000 files and 25 MiB per file; dashboard drag-and-drop accepts up to 1,000 files and 25 MiB per file. Dashboard drag-and-drop does not currently compile a `functions/` directory; Wrangler is required for that directory. A `_worker.js` file is supported by both methods. [1]

Pages Functions can use bindings for D1, KV, R2, and Durable Objects, so the existing D1-backed Pages architecture is provider-supported. [4]

### New projects: prefer Workers Static Assets

Workers Static Assets stores the asset manifest with each Worker version and serves matching static files without invoking Worker code by default. Static-asset requests are free and unlimited, and there is no additional charge for storing Assets. A Worker script is billed only when the request invokes the script, such as an API or SSR route. [5] [6]

Cloudflare’s current Pages Functions page says that new full-stack applications and APIs should use Workers with Workers Static Assets. The migration guide says the static-request cost structure is similar to Pages, while Workers provides broader access to platform features. [7] [8]

On the Workers Free plan, the documented account limits include 100,000 Worker requests per day, 10 ms CPU per invocation, 50 subrequests per request, 20,000 static-asset files per Worker version, and 25 MiB per static asset. Static-asset requests are not part of the 100,000 dynamic-request allowance. [6] [9]

The important free-tier caveat is routing: if `run_worker_first` causes a request to invoke Worker code, it is no longer a free static-asset request. If the free request quota is exceeded, those Worker-invoked requests can return HTTP 429 rather than falling back to static serving. [5]

**Decision boundary:** keeping the current Pages project avoids a forced migration and preserves its existing deployment path. Workers Static Assets is the documented default for a new project, especially where the project needs Worker APIs, broader bindings, Workers CI/CD, or a single full-stack deployment. This is a product-selection recommendation, not a claim that migration is required.

## Pages Functions free limit

Pages Functions requests are billed as Workers requests. On the Workers Free plan, Pages Functions share the account’s 100,000-request-per-day quota with ordinary Worker requests. Cloudflare’s example is that 50,000 Pages Functions requests plus 50,000 Worker requests uses the full daily allowance. The free daily limit resets at 00:00 UTC. Static-asset requests that do not invoke Functions are free and unlimited. [10] [9]

The same Workers Free plan documents 10 ms of CPU time per invocation, 128 MB memory, and 50 subrequests per request. Pages’ own limits page says Functions requests count toward Workers request and CPU limits. [11] [9]

This is the precise documented free allowance; it is not a separate 100,000-request pool per Pages project or per Function.

## D1: free limits, exhaustion behavior, and reset

The current Workers Free/D1 allowances are:

- **Rows read:** 5 million per day.
- **Rows written:** 100,000 per day.
- **Storage:** 5 GB total across the account, not 5 GB per database.
- **Databases:** 10 per account.
- **Maximum size of one database:** 500 MB.
- **Rows per table:** unlimited, subject to database and account storage limits.
- **Maximum row/string/BLOB size:** 2,000,000 bytes (2 MB).
- **Queries per Worker invocation:** 50 on Free.

D1 counts rows scanned/read, not only rows returned. Writes include `INSERT`, `UPDATE`, and `DELETE`; indexes can reduce rows read but can add writes when indexed columns are changed. [12] [13]

Free daily read/write usage resets at **00:00 UTC**. The D1 pricing page states that storage is the sum of all databases in the account. Monthly included paid-tier usage resets on the monthly subscription renewal date. [12]

When a Free account reaches its daily read or write limit, D1 queries fail until the daily reset. When the included storage limit is reached, new inserts and schema/index/trigger changes are blocked until data is deleted or cleaned up. Upgrading to Workers Paid removes the daily limits, typically within minutes; paid usage above included amounts is then billed. [13]

For comparison only, Workers Paid includes 5 GB of D1 storage before storage charges, 25 billion rows read per month, and 50 million rows written per month. The current D1 limits page documents a 10 GB maximum database size and 1 TB maximum account storage on Workers Paid, with 1,000,000 databases as the paid maximum; the first 100,000 databases are included and additional databases cost $0.10 per month. [12] [14]

**Implication for the prior D1 exhaustion:** the failure could have been daily rows read, daily rows written, the 5 GB account storage cap, or the 500 MB per-database cap. The provider docs do not identify which one was reached. That requires checking the account’s D1 metrics and error details, which was intentionally not done in this docs-only phase.

## R2: image/static-storage fallback

R2 Standard’s documented monthly Free tier is:

- **Storage:** 10 GB-month.
- **Class A operations:** 1 million requests per month. `PutObject` and multipart-write operations are examples.
- **Class B operations:** 10 million requests per month. `GetObject` is an example.
- **Egress:** free.
- **DeleteObject, DeleteBucket, and AbortMultipartUpload:** free operations.

R2 bills storage as GB-month, calculated using average peak daily storage over a 30-day billing period. Operations are billed by request class and rounded up to the next billing unit. The Free tier applies to Standard storage only; it does not apply to Infrequent Access storage. Infrequent Access also adds retrieval charges and a 30-day minimum storage duration. [15]

The documented R2 object and upload limits are **5 TiB per object**, **5 GiB for a single-part upload**, and **4.995 TiB for multipart upload**. A bucket and object count are otherwise unlimited subject to the documented account/default bucket limits. [16]

For images, R2 is the practical fallback when a file is larger than the 25 MiB Pages/Workers asset limit or when image objects should not be deployed with every site version. Public R2 access is not automatic: buckets are private by default. The managed `r2.dev` URL is intended for non-production use and is variably rate-limited. For production delivery, Cloudflare documents connecting a custom domain. WAF custom rules, caching, access controls, and Bot Management require the custom-domain path; they are not available on the `r2.dev` development URL. [16] [17]

Cloudflare Images is not a free image-storage replacement: the Images Free plan provides up to 5,000 unique transformations per month for images stored elsewhere, such as R2, but storage in Cloudflare Images and image delivery billing are paid-plan features. [18]

## KV: rates and propagation

The Workers KV Free plan documents:

- **Keys read:** 100,000 per day.
- **Keys written:** 1,000 per day.
- **Keys deleted:** 1,000 per day.
- **List requests:** 1,000 per day.
- **Stored data:** 1 GB.
- **Namespaces:** 1,000.

Free daily limits reset at 00:00 UTC. If one limit is exceeded, further operations of that type fail. Paid KV includes 10 million reads per month, 1 million writes/deletes/list operations per month, and 1 GB storage before overage charges; reads are $0.50 per million and writes/deletes/list are $5 per million over the included amounts. KV has no data-transfer/egress charge. [19]

KV is eventually consistent. A write is usually visible at the Cloudflare location where it was made, but cached old or negative values in other locations can remain visible for **60 seconds or more**. KV is therefore suitable for read-heavy configuration, preferences, cache, or allow/deny data, but not for a workflow requiring atomic read-after-write transactions or strong global consistency. [20]

## Free bot/WAF controls: `pages.dev` versus an own zone

Bot Fight Mode is available to all Free customers. Cloudflare describes it as detecting simple bots, including cloud-hosting and headless-browser traffic, and applying a computational challenge to all traffic across a domain. It has no endpoint restrictions and cannot be bypassed or customized with WAF custom rules. [21] [22]

Free WAF custom rules are zone-level controls. The Free plan allows 5 custom rules, 1 custom ruleset per zone, all actions except Log, and no regex support. The Free Managed Ruleset is available on all Cloudflare plans; the broader Cloudflare Managed Ruleset and OWASP Core Ruleset are not available on Free. [23] [24]

For a Pages custom domain, Cloudflare documents that a **proxied CNAME** sends requests through the zone first, so that zone’s WAF, Redirect Rules, Transform Rules, Cache Rules, and Bot Management settings apply. With a DNS-only record or external DNS provider, requests do not pass through the zone’s HTTP settings. [25]

The Pages documentation does not describe `*.pages.dev` as a customer-managed zone. It explicitly documents zone-setting application for a proxied custom domain and separately describes the Pages-managed `pages.dev` hostname. Therefore:

- **Verified:** an own, proxied Cloudflare-zone custom domain is the documented path for customer-controlled Free WAF custom rules, Free Managed Rules, and zone security settings.
- **Not verified / do not assume:** that the same customer-controlled WAF rule set can be attached directly to a `pages.dev` hostname. Treat `pages.dev` as provider-managed for this purpose. Pages Access can be used for preview protection, and the production `pages.dev` URL can be redirected to a custom domain, but those are not equivalent to attaching a Free WAF custom-rule set to `pages.dev`. [25]

## Fail-open limitations

There are two separate fail-open behaviors to keep distinct:

1. **Workers Free quota exhaustion:** Cloudflare documents a configurable route mode. In **Fail open**, the request bypasses the Worker and behaves as if no Worker is configured. In **Fail closed**, Cloudflare returns a 1027 error page. For security-critical Worker routes, the docs say to use Fail closed. Pages Functions use the Workers request quota, but the Pages Functions pricing page does not document a separate Pages-specific fail-mode setting; do not infer one from the Workers route documentation. [9] [10]
2. **WAF rate limiting under infrastructure overload:** Cloudflare documents that rate-limiting rules operate fail-open, allowing requests through rather than blocking them, when underlying infrastructure is overloaded. There is no customer-visible signal for these events, and counters are maintained per data center, so globally distributed traffic can stay below a per-data-center threshold even when the aggregate rate is higher. [26]

These are provider limitations, not an attack analysis. They mean that Free controls should not be documented as an absolute guarantee that every over-quota or over-threshold request will be blocked.

## Bottom line for phase 0

Keep the existing Direct Upload Pages project unless a separately approved migration is needed. Its Direct Upload path is supported and can continue using Wrangler or drag-and-drop, but it cannot be converted in place to Pages Git integration. Use Workers Static Assets for new projects because Cloudflare now directs new static/CLI deployments there and it combines free, unlimited static-asset delivery with the broader Workers application model. For images that exceed the 25 MiB asset limit or should be stored separately from deployments, use R2 Standard with the documented 10 GB-month, 1 million Class A, and 10 million Class B monthly Free allowances, while avoiding `r2.dev` for production delivery. Treat D1 exhaustion as an account-usage diagnosis still pending, not as evidence that the Pages product itself is exhausted.

## References

[1]: https://developers.cloudflare.com/pages/get-started/direct-upload/ "Direct Upload"
[2]: https://developers.cloudflare.com/pages/get-started/git-integration/ "Git integration"
[3]: https://developers.cloudflare.com/workers/static-assets/get-started/ "Workers Static Assets getting started"
[4]: https://developers.cloudflare.com/pages/functions/bindings/ "Pages Functions bindings"
[5]: https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/ "Workers Static Assets billing and limitations"
[6]: https://developers.cloudflare.com/workers/static-assets/ "Workers Static Assets"
[7]: https://developers.cloudflare.com/pages/functions/ "Pages Functions"
[8]: https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/ "Migrate from Pages to Workers"
[9]: https://developers.cloudflare.com/workers/platform/limits/ "Workers platform limits"
[10]: https://developers.cloudflare.com/pages/functions/pricing/ "Pages Functions pricing"
[11]: https://developers.cloudflare.com/pages/platform/limits/ "Pages limits"
[12]: https://developers.cloudflare.com/d1/platform/pricing/ "D1 pricing"
[13]: https://developers.cloudflare.com/d1/reference/faq/ "D1 FAQs"
[14]: https://developers.cloudflare.com/d1/platform/limits/ "D1 limits"
[15]: https://developers.cloudflare.com/r2/pricing/ "R2 pricing"
[16]: https://developers.cloudflare.com/r2/platform/limits/ "R2 limits"
[17]: https://developers.cloudflare.com/r2/buckets/public-buckets/ "R2 public buckets"
[18]: https://developers.cloudflare.com/images/pricing/ "Images pricing"
[19]: https://developers.cloudflare.com/kv/platform/pricing/ "Workers KV pricing"
[20]: https://developers.cloudflare.com/kv/concepts/how-kv-works/ "How KV works"
[21]: https://developers.cloudflare.com/bots/plans/free/ "Free bot plan"
[22]: https://developers.cloudflare.com/bots/get-started/bot-fight-mode/ "Bot Fight Mode"
[23]: https://developers.cloudflare.com/waf/custom-rules/ "WAF custom rules"
[24]: https://developers.cloudflare.com/waf/managed-rules/ "WAF managed rules"
[25]: https://developers.cloudflare.com/pages/configuration/custom-domains/ "Pages custom domains"
[26]: https://developers.cloudflare.com/waf/rate-limiting-rules/troubleshooting/ "Troubleshoot rate limiting rules"

## Release recheck (3 December UTC)

The account API reported only the `lavindia-jewellery.pages.dev` hostname, Direct Upload, `main` as production branch and the November 27 production commit `f78b0b8`. Preview and production database IDs differ. The hosted preview contains the two new additive tables (`customer_profiles`, `page_drafts`); neither was applied to production. The [trusted feature-push job](https://github.com/ssrauf/lavindia-jewellery/actions/runs/47186058951) built successfully and emitted the explicit missing-secrets / no-deployment notice. There is no evidence of continuous deployment yet.


## Exact custom-zone verification steps

These steps describe what an operator can configure; they do not claim that the account currently has any setting enabled.

1. In **Workers & Pages**, open the Pages project → **Custom domains** → **Set up a custom domain**. For an apex domain, add the zone and point its nameservers to Cloudflare. For a subdomain, add the documented CNAME to `<PROJECT>.pages.dev`. Keep the CNAME **proxied** when the zone's WAF, rate limiting, Cache Rules, or Bot Management should run; Cloudflare says DNS-only or external-DNS traffic does not pass through the zone's HTTP settings. [27]
2. In **Security → Settings**, filter by **Bot traffic** → **Bot Fight Mode** → turn it on only after checking storefront and API behavior. Bot Fight Mode is domain-wide, may challenge API/mobile traffic, and cannot be customized or bypassed by WAF custom-rule Skip/Allow actions. Do not represent it as active until the dashboard confirms it. [28]
3. In **Security → WAF → Custom rules**, create narrowly scoped rules for the proxied hostname. Prefer a managed challenge for repeated POST traffic to `/api/orders` or `/api/admin/media`; do not use a user-agent-only block. Free currently allows 5 zone custom rules, 1 zone custom ruleset, all actions except Log, and no regex. [29]
4. In **Security → WAF → Rate limiting rules**, add a narrowly scoped POST rule for `/api/orders` and, if needed, `/api/admin/media`; review Security Events before tightening thresholds. Keep the application D1 limiter because Cloudflare documents fail-open behavior during infrastructure overload and per-data-center counters. [30]
5. In **SSL/TLS**, enable **Always Use HTTPS**, then verify the custom-domain certificate and test both Worker routes and static asset paths. Do not infer zone WAF state from the `pages.dev` hostname.

Cloudflare documents `request.cf.botManagement.verifiedBot` as the trusted verified-bot signal when Bot Management is enabled. User-agent names are not equivalent. [31] [32] The Pages-provided `*.pages.dev` hostname is provider-managed for this purpose: use a proxied custom-domain zone for customer-controlled WAF rules, use Access for preview protection, or redirect production `pages.dev` to the custom domain. These are not claims about current account configuration. [27]

### Free-plan and product limitations

Bot Fight Mode is available on Free but protects the whole domain and can challenge legitimate API or mobile clients. Free WAF custom rules have the limits above. WAF rate limiting can fail open under infrastructure overload and its counters are per data center. Static assets that bypass Worker code and Pages/Workers quotas are separate from dynamic requests; check current provider limits before relying on a quota as an availability or security control. None of these controls is an absolute anti-copying or availability guarantee.

[27]: https://developers.cloudflare.com/pages/configuration/custom-domains/ "Cloudflare Pages custom domains"
[28]: https://developers.cloudflare.com/bots/get-started/bot-fight-mode/ "Cloudflare Bot Fight Mode"
[29]: https://developers.cloudflare.com/waf/custom-rules/ "Cloudflare WAF custom rules"
[30]: https://developers.cloudflare.com/waf/rate-limiting-rules/troubleshooting/ "Cloudflare rate limiting troubleshooting"
[31]: https://developers.cloudflare.com/bots/reference/bot-management-variables/ "Cloudflare Bot Management variables"
[32]: https://developers.cloudflare.com/workers/runtime-apis/request/ "Cloudflare Workers Request and request.cf"
