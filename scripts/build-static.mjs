// Static asset build: optimises raw AI images → responsive WebP, self-hosts fonts, copies /public → /dist.
// © Lavindia Jewellery. All rights reserved. Developed by Syed.
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const raw = path.join(root, 'assets/raw');
const out = path.join(root, 'public/img');
const dist = path.join(root, 'dist');
const defaultSiteOrigin = 'https://lavindia-jewellery.pages.dev';
function siteOrigin(value) {
  try {
    const url = new URL(String(value ?? '').trim());
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || (url.pathname !== '/' && url.pathname !== '')) return defaultSiteOrigin;
    return url.origin;
  } catch { return defaultSiteOrigin; }
}
const publicSiteOrigin = siteOrigin(process.env.PUBLIC_SITE_URL);
fs.mkdirSync(path.join(out, 'p'), { recursive: true });
fs.mkdirSync(path.join(out, 'brand'), { recursive: true });

const exists = (f) => fs.existsSync(f);
const tasks = [];

// Product images: 4 originals per category × 3 looks (original, mirrored, close-up crop) → 12 unique views.
const files = (exists(raw) ? fs.readdirSync(raw) : []).filter((f) => /^[a-z-]+-\d\.png$/.test(f));
for (const f of files) {
  const base = f.replace('.png', '');
  const looks = { a: (s) => s, b: (s) => s.flop(), c: (s) => s.extract({ left: 256, top: 256, width: 1536, height: 1536 }) };
  for (const [k, fn] of Object.entries(looks)) {
    for (const w of [480, 1000]) {
      const dest = path.join(out, 'p', `${base}${k}-${w}.webp`);
      if (exists(dest)) continue;
      tasks.push(fn(sharp(path.join(raw, f))).resize(w, w).webp({ quality: w > 600 ? 78 : 72, effort: 5 }).toFile(dest));
    }
  }
}
// Brand / marketing images
const brand = [
  ['hero-1-desktop', [1920, 1280]], ['hero-2-desktop', [1920, 1280]], ['hero-3-desktop', [1920, 1280]],
  ['hero-1-mobile', [1080, 720]], ['hero-2-mobile', [1080, 720]], ['hero-3-mobile', [1080, 720]],
  ['founder', [900]], ['story', [1400, 800]],
];
for (const [name, widths] of brand) {
  const src = path.join(raw, `${name}.png`);
  if (!exists(src)) continue;
  for (const [i, w] of widths.entries()) {
    const dest = path.join(out, 'brand', i === 0 ? `${name}.webp` : `${name}-${w}.webp`);
    if (exists(dest)) continue;
    const isHero = name.startsWith('hero') && name.endsWith('desktop');
    let s = sharp(src);
    if (isHero) s = s.resize(w, Math.round(w * 800 / 1920), { fit: 'cover', position: 'right' });
    else if (name.endsWith('mobile')) s = s.resize(w, Math.round(w * 1350 / 1080), { fit: 'cover' });
    else s = s.resize(w);
    tasks.push(s.webp({ quality: 74, effort: 5 }).toFile(dest));
  }
}
await Promise.all(tasks);
console.log(`images: ${tasks.length} generated`);

// Fonts (self-hosted, latin subset, font-display: swap set in CSS)
const fontDir = path.join(root, 'public/fonts');
fs.mkdirSync(fontDir, { recursive: true });
const fonts = [
  ['@fontsource/cormorant-garamond/files/cormorant-garamond-latin-500-normal.woff2', 'cormorant-500.woff2'],
  ['@fontsource/cormorant-garamond/files/cormorant-garamond-latin-600-normal.woff2', 'cormorant-600.woff2'],
  ['@fontsource/cormorant-garamond/files/cormorant-garamond-latin-500-italic.woff2', 'cormorant-500i.woff2'],
  ['@fontsource/jost/files/jost-latin-400-normal.woff2', 'jost-400.woff2'],
  ['@fontsource/jost/files/jost-latin-500-normal.woff2', 'jost-500.woff2'],
  ['@fontsource/jost/files/jost-latin-600-normal.woff2', 'jost-600.woff2'],
];
for (const [src, name] of fonts) {
  const p = path.join(root, 'node_modules', src);
  if (exists(p)) fs.copyFileSync(p, path.join(fontDir, name));
}

// Copy public → dist. Database schema and seed remain repository-only and are never deployed as assets.
fs.rmSync(dist, { recursive: true, force: true });
fs.cpSync(path.join(root, 'public'), dist, { recursive: true });

// /robots.txt is deliberately static and D1-free. Canonical SEO URLs come from the trusted build setting.
fs.writeFileSync(path.join(dist, 'robots.txt'), `# Lavindia Jewellery — public storefront only\nUser-agent: *\nAllow: /\nDisallow: /admin/\nDisallow: /api/\nDisallow: /checkout\nDisallow: /cart\nDisallow: /account\nDisallow: /order/\nDisallow: /search\n\nUser-agent: HTTrack\nDisallow: /\nUser-agent: SiteSucker\nDisallow: /\nUser-agent: MJ12bot\nDisallow: /\nUser-agent: AhrefsBot\nCrawl-delay: 10\nUser-agent: SemrushBot\nCrawl-delay: 10\n\nSitemap: ${publicSiteOrigin}/sitemap.xml\n`);
console.log('public copied to dist (schema and seed remain repository-only)');
