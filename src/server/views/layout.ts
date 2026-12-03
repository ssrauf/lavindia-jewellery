/**
 * Storefront layout (server-rendered). Semantic HTML, SEO head, JSON-LD, mobile tab bar, cart drawer, WhatsApp FAB.
 * © Lavindia Jewellery. All rights reserved. Developed by Syed.
 */
import { e } from '../lib/util';
import type { Settings, Category } from '../lib/data';

export const ICONS: Record<string, string> = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  bag: '<path d="M6 7h12l-1 13H7L6 7Z"/><path d="M9 7V6a3 3 0 0 1 6 0v1"/>',
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z"/>',
  home: '<path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z"/>',
  grid: '<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h10"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  minus: '<path d="M6 12h12"/>', plus: '<path d="M12 6v12M6 12h12"/>',
  filter: '<path d="M4 6h16M7 12h10M10 18h4"/>',
  truck: '<path d="M3 7h11v9H3zM14 10h4l3 3v3h-7"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>',
  shield: '<path d="M12 3 5 6v6c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6z"/><path d="m9 12 2 2 4-4"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.6-4.5L4 8M4 13a8 8 0 0 0 14.6 4.5L20 16"/><path d="M4 4v4h4M20 20v-4h-4"/>',
  gift: '<rect x="4" y="9" width="16" height="11" rx="1"/><path d="M3 9h18v3H3zM12 9v11M12 9S10 4 7.5 5.5 9 9 12 9Zm0 0s2-5 4.5-3.5S15 9 12 9Z"/>',
  sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
  share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a1 1 0 0 1 1-1h10"/>',
  check: '<path d="m5 12 5 5 9-10"/>', star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
  zoom: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5M11 8v6M8 11h6"/>',
  pin: '<path d="M12 21s-7-6-7-11a7 7 0 0 1 14 0c0 5-7 11-7 11Z"/><circle cx="12" cy="10" r="2.5"/>',
  phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
};
export const icon = (name: string, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] ?? ''}</svg>`;

const SOCIAL_PATHS: Record<string, [string, string]> = {
  instagram: ['Instagram', '<rect x="3" y="3" width="18" height="18" rx="5" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="17.3" cy="6.7" r="1.2" fill="currentColor"/>'],
  facebook: ['Facebook', '<path fill="currentColor" d="M14 8.5V6.8c0-.8.5-1 1-1h2V2.5h-2.8C11.1 2.5 10.5 4.7 10.5 6.3v2.2H8V12h2.5v9.5H14V12h2.7l.4-3.5z"/>'],
  youtube: ['YouTube', '<path fill="currentColor" d="M21.6 7.2a2.6 2.6 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4A2.6 2.6 0 0 0 2.4 7.2 27 27 0 0 0 2 12a27 27 0 0 0 .4 4.8 2.6 2.6 0 0 0 1.8 1.8C5.8 19 12 19 12 19s6.2 0 7.8-.4a2.6 2.6 0 0 0 1.8-1.8A27 27 0 0 0 22 12a27 27 0 0 0-.4-4.8ZM10 15V9l5.2 3z"/>'],
  pinterest: ['Pinterest', '<path fill="currentColor" d="M12 2a10 10 0 0 0-3.6 19.3c-.1-.8-.2-2 0-2.9l1.3-5.4s-.3-.7-.3-1.6c0-1.5.9-2.6 1.9-2.6.9 0 1.3.7 1.3 1.5 0 .9-.6 2.3-.9 3.5-.3 1.1.5 1.9 1.6 1.9 1.9 0 3.3-2 3.3-4.9 0-2.6-1.8-4.4-4.5-4.4-3 0-4.8 2.3-4.8 4.6 0 .9.4 1.9.8 2.4l.1.4-.3 1.2c0 .2-.2.3-.4.2-1.4-.7-2.2-2.7-2.2-4.3 0-3.5 2.5-6.7 7.3-6.7 3.8 0 6.8 2.7 6.8 6.4 0 3.8-2.4 6.9-5.8 6.9-1.1 0-2.2-.6-2.6-1.3l-.7 2.7c-.3 1-1 2.2-1.4 3A10 10 0 1 0 12 2"/>'],
  x: ['X', '<path fill="currentColor" d="M17.8 3h3.1l-6.8 7.7L22 21h-6.2l-4.9-6.4L5.3 21H2.2l7.3-8.3L2 3h6.4l4.4 5.8zm-1.1 16.2h1.7L7.4 4.7H5.6z"/>'],
  threads: ['Threads', '<path fill="none" stroke="currentColor" stroke-width="1.8" d="M17 8.5C16.2 5.6 14.2 4 11.8 4 8 4 5.5 7 5.5 12s2.5 8 6.5 8c3.4 0 5.8-2 5.8-4.8 0-2.6-2-4-4.8-4-2.4 0-4 1.2-4 3 0 1.5 1.2 2.6 3 2.6 2.6 0 3.8-2 3.8-5.6"/>'],
  whatsapp_channel: ['WhatsApp Channel', '<path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5.3 14.1c-.2.6-1.3 1.2-1.8 1.3-.5 0-1 .2-3.3-.7-2.8-1.1-4.5-3.9-4.7-4.1-.1-.2-1.1-1.5-1.1-2.9s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.3 0 .5l-.3.5-.4.4c-.1.1-.3.3-.1.6.1.3.6 1.1 1.4 1.8 1 .8 1.8 1.1 2 1.2.3.1.4.1.6-.1l.8-1c.2-.2.4-.2.6-.1l2 .9c.3.2.5.2.5.4.1.1.1.6-.1 1.2Z"/>'],
};
export const WA_PATH = SOCIAL_PATHS.whatsapp_channel[1];

export function hasSocialLinks(s: Settings) {
  return Object.entries(s.social).some(([key, url]) => Boolean(SOCIAL_PATHS[key]) && /^https:\/\//.test(url));
}

export function socialLinks(s: Settings, cls = 'social') {
  const items = Object.entries(s.social).filter(([, url]) => url && /^https:\/\//.test(url));
  if (!items.some(([k]) => SOCIAL_PATHS[k])) return '';
  return `<div class="${cls}">${items.map(([k, url]) => SOCIAL_PATHS[k] ? `<a href="${e(url)}" target="_blank" rel="noopener me" aria-label="${SOCIAL_PATHS[k][0]}"><svg viewBox="0 0 24 24" aria-hidden="true">${SOCIAL_PATHS[k][1]}</svg></a>` : '').join('')}</div>`;
}

export interface PageMeta {
  title: string; description: string; path: string; image?: string; jsonld?: unknown[]; noindex?: boolean;
  bodyClass?: string; type?: string; preload?: string;
}

function publicUrl(origin: string, value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) return '';
  try {
    const url = new URL(value.trim(), origin);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : '';
  } catch { return ''; }
}

export function layout(s: Settings, cats: Category[], banners: Record<string, unknown>[], meta: PageMeta, body: string, origin: string) {
  const url = publicUrl(origin, meta.path);
  const img = publicUrl(origin, meta.image) || publicUrl(origin, s.seo.og_image) || publicUrl(origin, s.favicon);
  const top = cats.filter((c) => !c.parent_id);
  const announcement = banners.find((b) => b.type === 'announcement');
  const floating = banners.find((b) => b.type === 'floating');
  const popup = banners.find((b) => b.type === 'popup');
  const ribbon = banners.find((b) => b.type === 'ribbon');
  const org = {
    '@context': 'https://schema.org', '@type': 'Organization', name: s.brand_name, url: origin, logo: publicUrl(origin, s.logo) || publicUrl(origin, s.favicon),
    image: publicUrl(origin, s.seo.og_image) || undefined, telephone: s.contact_phone, email: s.contact_email, foundingDate: String(s.about.founded_year),
    founder: { '@type': 'Person', name: s.about.founder_name, jobTitle: s.about.founder_title },
    sameAs: Object.values(s.social).filter((u) => /^https:\/\/.+\/.+/.test(u)), currenciesAccepted: 'INR', paymentAccepted: 'UPI',
  };
  const ld = [org, ...(meta.jsonld ?? [])];
  const festival = s.festival_theme !== 'none' ? ` theme-${e(s.festival_theme)}` : '';
  return `<!doctype html>
<!-- ${e(s.brand_name)} © ${new Date().getFullYear()} — All rights reserved. Proprietary design & code. Developed by Syed. -->
<html lang="en-IN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${e(meta.title)}</title>
<meta name="description" content="${e(meta.description)}">
<meta name="author" content="Developed by Syed">
<meta name="theme-color" content="#FDEFF8">
<link rel="canonical" href="${e(url)}">
${meta.noindex ? '<meta name="robots" content="noindex, follow">' : '<meta name="robots" content="index, follow, max-image-preview:large">'}
<meta property="og:type" content="${e(meta.type ?? 'website')}"><meta property="og:site_name" content="${e(s.brand_name)}"><meta property="og:locale" content="en_IN">
<meta property="og:title" content="${e(meta.title)}"><meta property="og:description" content="${e(meta.description)}"><meta property="og:url" content="${e(url)}">${img ? `<meta property="og:image" content="${e(img)}">` : ''}
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${e(meta.title)}"><meta name="twitter:description" content="${e(meta.description)}">${img ? `<meta name="twitter:image" content="${e(img)}">` : ''}
<link rel="icon" href="${e(s.favicon || '/favicon.svg')}">
<link rel="sitemap" type="application/xml" href="/sitemap.xml">
<link rel="preload" href="/fonts/cormorant-500.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/fonts/jost-400.woff2" as="font" type="font/woff2" crossorigin>
${meta.preload ?? ''}
<link rel="stylesheet" href="/assets/app.css?v=__BUILD__">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
</head>
<body class="${e(meta.bodyClass ?? '')}${festival}">
<a class="skip" href="#main">Skip to content</a>
${announcement ? `<div class="announce" style="${announcement.bg ? `--a-bg:${e(announcement.bg)};` : ''}${announcement.fg ? `--a-fg:${e(announcement.fg)}` : ''}"><a href="${e(announcement.link || '/shop')}">${e(announcement.text)}</a></div>` : ''}
<header class="hdr" id="hdr">
  <div class="hdr-in">
    <button class="icon-btn only-m" data-open="menu" aria-label="Open menu">${icon('menu')}</button>
    <a href="/" class="logo" aria-label="${e(s.brand_name)}">${s.logo ? `<img src="${e(s.logo)}" alt="${e(s.brand_name)}" height="40">` : `<span class="logo-mark">${e(s.brand_name.split(' ')[0])}</span>&#32;<span class="logo-sub">${e(s.brand_name.split(' ').slice(1).join(' ') || 'Jewels')}</span>`}</a>
    <nav class="nav only-d" aria-label="Main">
      <div class="nav-item has-mega"><a href="/shop">Shop</a>
        <div class="mega"><div class="mega-in">
          <div class="mega-cols">${top.map((c) => `<a href="/c/${e(c.slug)}" class="mega-link"><img src="${e(c.image.replace('-480', '-480'))}" alt="" width="56" height="56" loading="lazy"><span>${e(c.name)}<small>${c.product_count ?? 0} designs</small></span></a>`).join('')}</div>
          <div class="mega-promo"><p class="eyebrow">New season</p><p class="mega-title">The Bridal Edit</p><a class="btn btn-sm" href="/c/bridal-sets">Explore</a></div>
        </div></div>
      </div>
      <a href="/c/earrings">Earrings</a><a href="/c/rings">Rings</a><a href="/c/necklaces">Necklaces</a><a href="/c/bridal-sets">Bridal</a><a href="/c/gifting">Gifting</a><a href="/about">Our story</a>
    </nav>
    <div class="hdr-actions">
      <button class="icon-btn" data-open="search" aria-label="Search">${icon('search')}</button>
      <a class="icon-btn only-d" href="/wishlist" aria-label="Wishlist">${icon('heart')}<span class="dot" data-wish-count hidden></span></a>
      <a class="icon-btn only-d" href="/account" aria-label="Account">${icon('user')}</a>
      <button class="icon-btn" data-open="cart" aria-label="Shopping bag">${icon('bag')}<span class="dot" data-cart-count hidden></span></button>
    </div>
  </div>
</header>
<main id="main">${body}</main>
<footer class="ftr">
  <div class="ftr-in">
      <div class="ftr-brand">
      <a href="/" class="logo logo-light"><span class="logo-mark">${e(s.brand_name.split(' ')[0])}</span>&#32;<span class="logo-sub">${e(s.brand_name.split(' ').slice(1).join(' ') || 'Jewels')}</span></a>
      <p>${e(s.tagline)}. Founded in ${e(s.about.founded_year)} by ${e(s.about.founder_name)}.</p>
      ${hasSocialLinks(s) ? `<p class="ftr-follow">Find ${e(s.brand_name)} on social</p>${socialLinks(s, 'social social-light')}` : ''}
    </div>
    <div><h2 class="ftr-h">Shop</h2><ul>${top.slice(0, 8).map((c) => `<li><a href="/c/${e(c.slug)}">${e(c.name)}</a></li>`).join('')}</ul></div>
    <div><h2 class="ftr-h">Help</h2><ul><li><a href="/faq">FAQs</a></li><li><a href="/page/shipping-returns">Shipping & returns</a></li><li><a href="/page/care-guide">Jewellery care</a></li><li><a href="/page/size-guide">Size guide</a></li><li><a href="/contact">Contact us</a></li><li><a href="/track">Track order</a></li></ul></div>
    <div><h2 class="ftr-h">Company</h2><ul><li><a href="/about">About ${e(s.brand_name)}</a></li><li><a href="/page/privacy">Privacy policy</a></li><li><a href="/page/terms">Terms & conditions</a></li><li><a href="/sitemap.xml">Sitemap</a></li></ul>
      <p class="ftr-contact">${icon('phone')} ${e(s.contact_phone)}<br>${icon('mail')} ${e(s.contact_email)}</p></div>
  </div>
  <div class="ftr-base"><span>© ${new Date().getFullYear()} ${e(s.brand_name)}. All rights reserved.</span><span class="pay-note">Secure UPI payments · Shipping across India</span><span class="sig">Developed by Syed</span></div>
</footer>

<nav class="tabbar only-m" aria-label="Quick navigation">
  <a href="/" data-tab="/">${icon('home')}<span>Home</span></a>
  <a href="/shop" data-tab="/shop">${icon('grid')}<span>Shop</span></a>
  <button data-open="search">${icon('search')}<span>Search</span></button>
  <a href="/wishlist" data-tab="/wishlist">${icon('heart')}<span>Wishlist</span><i class="dot" data-wish-count hidden></i></a>
  <button data-open="cart">${icon('bag')}<span>Bag</span><i class="dot" data-cart-count hidden></i></button>
</nav>

<a class="wa-fab" href="https://wa.me/${e(s.whatsapp_number)}?text=${encodeURIComponent(s.whatsapp_greeting)}" target="_blank" rel="noopener" aria-label="Chat with us on WhatsApp"><svg viewBox="0 0 24 24" aria-hidden="true">${WA_PATH}</svg><span class="wa-tip">Chat with us</span></a>
${floating ? `<a class="float-chip" href="${e(floating.link || '/shop')}" style="${floating.bg ? `--f-bg:${e(floating.bg)};` : ''}${floating.fg ? `--f-fg:${e(floating.fg)}` : ''}" data-float>${icon('sparkle')}<span>${e(floating.text)}</span><button type="button" class="chip-x" aria-label="Dismiss offer" data-float-close>${icon('close')}</button></a>` : ''}
${popup ? `<dialog class="popup" data-popup="${e(popup.id)}"><button class="icon-btn popup-x" data-close aria-label="Close">${icon('close')}</button>${popup.image_desktop ? `<img src="${e(popup.image_desktop)}" alt="" width="480" height="480" loading="lazy">` : ''}<div class="popup-body"><p class="eyebrow">Just for you</p><h2>${e(popup.title)}</h2><p>${e(popup.subtitle)}</p><a class="btn" href="${e(popup.link || '/shop')}">${e(popup.cta_label || 'Shop now')}</a></div></dialog>` : ''}
${ribbon ? `<div class="ribbon-data" hidden data-ribbon="${e(ribbon.text)}"></div>` : ''}

<div class="scrim" data-scrim hidden></div>
<aside class="drawer drawer-left" id="menu" aria-label="Menu" aria-hidden="true">
  <div class="drawer-hd"><span class="logo"><span class="logo-mark">${e(s.brand_name.split(' ')[0])}</span>&#32;</span><button class="icon-btn" data-close aria-label="Close menu">${icon('close')}</button></div>
  <div class="drawer-body">
    <p class="eyebrow">Shop by category</p>
    <ul class="menu-cats">${top.map((c) => `<li><a href="/c/${e(c.slug)}"><img src="${e(c.image)}" alt="" width="44" height="44" loading="lazy"><span>${e(c.name)}</span>${icon('chevron')}</a></li>`).join('')}</ul>
    <ul class="menu-links"><li><a href="/shop?sort=new">New arrivals</a></li><li><a href="/shop?sort=popular">Popular designs</a></li><li><a href="/shop?sort=discount">Offers</a></li><li><a href="/about">Our story</a></li><li><a href="/account">My account & orders</a></li><li><a href="/contact">Contact</a></li><li><a href="/faq">FAQs</a></li></ul>
    ${socialLinks(s)}
  </div>
</aside>
<aside class="drawer drawer-right" id="cart" aria-label="Shopping bag" aria-hidden="true">
  <div class="drawer-hd"><h2 class="drawer-title">Your bag <span data-cart-count-text></span></h2><button class="icon-btn" data-close aria-label="Close bag">${icon('close')}</button></div>
  <div class="drawer-body" data-cart-body><div class="skeleton-list"></div></div>
  <div class="drawer-ft" data-cart-foot></div>
</aside>
<div class="search-ov" id="search" aria-hidden="true" role="dialog" aria-label="Search">
  <div class="search-box">
    <form action="/search" role="search" class="search-form">${icon('search')}<input type="search" name="q" placeholder="Search jhumkas, rings or code JW-12345" autocomplete="off" enterkeyhint="search" aria-label="Search products" data-search-input><button type="button" class="icon-btn" data-close aria-label="Close search">${icon('close')}</button></form>
    <div class="search-res" data-search-res><p class="eyebrow">Popular searches</p><div class="chips">${['Jhumkas', 'Bridal sets', 'Mangalsutra', 'Rose gold', 'Pearl', 'Rings', 'Under 999'].map((t) => `<a class="chip" href="/search?q=${encodeURIComponent(t)}">${t}</a>`).join('')}</div></div>
  </div>
</div>
<div class="toast" role="status" aria-live="polite" data-toast></div>
<script type="application/json" id="bj-cfg">${JSON.stringify({ wa: s.whatsapp_number, brand: s.brand_name, freeOver: s.shipping.free_over, flat: s.shipping.flat_fee, social: s.social, gcid: s.google_client_id }).replace(/</g, '\\u003c')}</script>
<script type="module" src="/assets/app.js?v=__BUILD__"></script>
${s.analytics_id && /^G-[A-Z0-9]{4,15}$/.test(s.analytics_id) ? `<script async src="https://www.googletagmanager.com/gtag/js?id=${e(s.analytics_id)}"></script>` : ''}
</body>
</html>`;
}
