import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const server = read('src/server/index.tsx');
const layout = read('src/server/views/layout.ts');
const staticBuild = read('scripts/build-static.mjs');
const routes = JSON.parse(read('public/_routes.json'));

function section(source, start, end) {
  const from = source.indexOf(start);
  assert.notEqual(from, -1, `missing section: ${start}`);
  const to = end ? source.indexOf(end, from) : source.length;
  assert.notEqual(to, -1, `missing section end: ${end}`);
  return source.slice(from, to);
}

test('SEO endpoints use a validated configured origin and never request Host as canonical', () => {
  const util = read('src/server/lib/util.ts');
  assert.match(util, /const DEFAULT_SITE_ORIGIN = 'https:\/\/lavindia-jewellery\.pages\.dev'/);
  assert.match(util, /function trustedOrigin\(value: unknown\)/);
  assert.match(server, /PUBLIC_SITE_URL/);
  const seo = section(server, '// ---------- SEO / AI files ----------', '// ---------- storefront');
  assert.doesNotMatch(seo, /const o = new URL\(c\.req\.url\)\.origin/);
  assert.match(seo, /const o = siteOrigin\(c\)/);
  assert.match(seo, /const origin = siteOrigin\(c\)/);
});

test('noncanonical SSR requests are noindex while local public lab requests remain indexable', () => {
  assert.match(server, /const previewNoindex = requestOrigin !== origin && !isLocalOrigin\(requestOrigin\)/);
  assert.match(server, /noindex: Boolean\(meta\.noindex \|\| x\.previewNoindex\)/);
  assert.match(server, /function isLocalOrigin\(origin: string\)/);
  assert.match(server, /localhost/);
  assert.match(server, /::1/);
});

test('sitemap includes only public data, preserves images, and has explicit paging beyond one document', () => {
  const sitemap = section(server, 'async function sitemapEntries', "app.get('/llms.txt'");
  assert.doesNotMatch(sitemap, /LIMIT 5000/);
  assert.match(sitemap, /readSitemapRows/);
  assert.match(sitemap, /p\.status = 'published'/);
  assert.match(sitemap, /p\.status = 'scheduled'/);
  assert.match(sitemap, /p\.publish_at IS NOT NULL/);
  assert.match(sitemap, /sitemapImage\(origin/);
  assert.doesNotMatch(sitemap, /path: '.*(?:cart|checkout|account|wishlist|track|order)/);
  assert.match(server, /sitemap-:page\{\[0-9\]\+\}\.xml/);
  assert.match(server, /SITEMAP_PAGE_SIZE = 45_000/);
});

test('layout emits safe absolute image metadata and Organization JSON-LD without an unverified storefront address', () => {
  assert.match(layout, /function publicUrl\(origin: string, value: unknown\)/);
  assert.match(layout, /'@type': 'Organization'/);
  assert.doesNotMatch(layout, /'@type': 'JewelryStore'/);
  assert.doesNotMatch(layout, /addressLocality/);
  assert.match(layout, /og:image/);
  assert.match(layout, /twitter:image/);
});

test('Product, FAQ, Breadcrumb, and SiteSearch JSON-LD stay tied to visible/public data', () => {
  assert.match(server, /'@type': 'SearchAction'/);
  assert.match(server, /'@type': 'FAQPage'/);
  assert.match(server, /function productLd/);
  assert.match(server, /const images = p\.images\.map\(\(i\) => publicUrl/);
  assert.match(server, /const offer = p\.is_demo \? undefined/);
  assert.doesNotMatch(server, /priceValidUntil/);
});

test('static robots and Worker sitemap paging routes are declared', () => {
  assert.match(staticBuild, /process\.env\.PUBLIC_SITE_URL/);
  assert.match(staticBuild, /Sitemap: \$\{publicSiteOrigin\}\/sitemap\.xml/);
  assert.ok(routes.include.includes('/sitemap.xml'));
  assert.ok(routes.include.includes('/sitemap-*.xml'));
  assert.ok(routes.exclude.includes('/robots.txt'));
});


test('customer tracking links use the approved origin and the actual proof-based tracking page', async () => {
  const { trustedOrigin } = await import('../.test-build/util.mjs');
  assert.equal(trustedOrigin('https://shop.example.test'), 'https://shop.example.test');
  for (const value of [undefined, 'not a URL', 'http://shop.example.test', 'https://shop.example.test/path']) {
    assert.equal(trustedOrigin(value), 'https://lavindia-jewellery.pages.dev');
  }
  assert.match(read('src/server/routes/public.ts'), /const origin = trustedOrigin\(c\.env\.PUBLIC_SITE_URL\)/);
  assert.match(read('src/server/lib/pricing.ts'), /Track your request: \$\{o\.origin\}\/track/);
});
