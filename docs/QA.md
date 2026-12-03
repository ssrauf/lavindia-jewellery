# Reproduce the release checks

Use Node 22.13+ and Python 3 on Linux. All browser tests here are for loopback only. Never change a URL to the public store, reuse a real customer's address or send an actual WhatsApp message. Use [the acceptance ledger](ACCEPTANCE.md) for results rather than inferring an outcome from the presence of a test file.

## Local build and verification

```sh
npm ci && npm ci --prefix apps/admin
npm audit && npm audit --prefix apps/admin
npm run lint && npm run format:check && npm run typecheck
npm run build && npm test
python3 -m venv /tmp/lavindia-test-venv
. /tmp/lavindia-test-venv/bin/activate
python -m pip install 'playwright==1.64.1'
python -m playwright install --with-deps chromium
QA_ARTIFACT_DIR=/tmp/lavindia-gate bash tests/qa/local-browser-gate.sh
```

The shell runner copies the **built** app into a private temporary directory, creates an empty local database and a random temporary owner, applies the three migrations and seed, starts Wrangler on an unused loopback port, and deletes the instance after the checks. It does not use Cloudflare account credentials. It checks HTTP/SEO and private bundle responses first, then runs real Chromium at **360, 390, 768 and 1440 px** for shop and checkout, followed by merchant GUI actions. GitHub Actions runs these checks before the step that can access deployment credentials. Python evidence contains status flags, not a live order export. The application PIN service is stubbed only inside the synthetic checkout test; no external WhatsApp delivery is attempted.

**Coverage:** Shop filtering, search by code, pagination, gallery and bag; coupon and live-priced order request; itemised message, full Indian delivery details, fallback, persistent bag until handoff and no durable delivery details; authenticated create/edit/delete, published product, import dry-run/confirm/export, and banner preview/publish/readback. The HTTP check expects genuine seeded content (not merely HTTP 200), real 404s, unauthenticated 401 for a private endpoint and admin JS, static/Worker security headers and no-store on private routes. No exhaustive vulnerability test, field-performance measurement, Google authentication event or payment confirmation is implied.

## Accessibility and mobile Lighthouse

For extra local checks, install audit tools **outside** the application and use the system Chromium executable:

```sh
mkdir -p /tmp/lavindia-audit-tools
npm install --prefix /tmp/lavindia-audit-tools @axe-core/playwright@4.14.1 lighthouse@13.7.0
export QA_TOOL_DIR=/tmp/lavindia-audit-tools CHROME_PATH=/usr/bin/chromium
# Runs axe in addition to the normal ephemeral gate:
QA_ARTIFACT_DIR=/tmp/lavindia-a11y bash tests/qa/local-browser-gate.sh
# For three-run Lighthouse medians, first start a separate disposable seeded Worker, then:
QA_BASE_URL=http://127.0.0.1:3101 QA_ARTIFACT_DIR=/tmp/lavindia-lab node tests/qa/lighthouse-lab.mjs
```

Run Lighthouse sequentially with other major jobs stopped. Keep every run and the median, not just the best. Its lab mobile profile is not a real Indian 4G device; a score of 100 cannot establish field INP or guarantee accessibility. The axe script checks WCAG A/AA rules on actual rendered home, shop, product, bag, checkout and merchant login at 390 and 1440 px. Also test text zoom, keyboard navigation, screen-reader use and newly uploaded content manually. Automated contrast scans cannot guarantee the contrast of future custom banners.
