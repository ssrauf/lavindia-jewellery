/**
 * Storefront page templates (SSR). Every product/category page is fully server-rendered for SEO/AEO/GEO.
 * © Lavindia Jewellery. All rights reserved. Developed by Syed.
 */
import { catalogControls } from './catalog-controls';
import { e, inr } from '../lib/util';
import type { Settings, Category, Product } from '../lib/data';
import { hasSocialLinks, icon, socialLinks } from './layout';

export const small = (url: string) => url.replace(/-1000\.webp$/, '-480.webp');
const srcset = (url: string) => url.endsWith('-1000.webp') ? `${small(url)} 480w, ${url} 1000w` : '';
const pct = (p: Product) => (p.mrp > p.price ? Math.round(((p.mrp - p.price) / p.mrp) * 100) : 0);
const badges = (p: Product) => [...(p.is_demo ? ['Demo'] : []), ...p.badges.filter((x) => !(p.is_demo && /^(bestseller|trending)$/i.test(x)))];
const stockBadge = (p: Product) => p.stock === 0 ? '<span class="badge badge-out">Sold out</span>' : !p.is_demo && p.stock <= 3 ? `<span class="badge badge-low">Only ${p.stock} left</span>` : '';
const stockCopy = (p: Product) => p.is_demo ? '<p class="stock demo">Demo listing · availability to confirm</p>' : p.stock === 0 ? '<p class="stock out">Currently sold out</p>' : p.stock <= 3 ? `<p class="stock low">Hurry — only ${p.stock} left in stock</p>` : '<p class="stock ok">In stock · ready to ship</p>';

export function priceBlock(p: Product, big = false) {
  const off = pct(p);
  return `<div class="price${big ? ' price-lg' : ''}"><span class="now">${inr(p.price)}</span>${off ? `<s aria-label="MRP">${inr(p.mrp)}</s><span class="off">${off}% off</span>` : ''}</div>`;
}

export function card(p: Product, eager = false) {
  const a = p.images[0]; const b = p.images[1];
  const needsOptions = p.variants.length > 0;
  const data = e(JSON.stringify({ code: p.code, name: p.name, price: p.price, mrp: p.mrp, image: a ? small(a.url) : '', slug: p.slug }));
  return `<article class="card" data-product="${data}">
  <a class="card-media" href="/p/${e(p.slug)}">
    ${a ? `<img class="img-a" src="${e(small(a.url))}" alt="${e(a.alt || p.name)}" width="480" height="480" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async">` : '<span class="ph"></span>'}
    ${b ? `<img class="img-b" src="${e(small(b.url))}" alt="" width="480" height="480" loading="lazy" decoding="async">` : ''}
    <span class="badges">${badges(p).map((x) => `<span class="badge badge-${e(x.toLowerCase())}">${e(x)}</span>`).join('')}${stockBadge(p)}</span>
  </a>
  <button class="wish" type="button" data-wish="${e(p.code)}" aria-label="Save ${e(p.name)} to wishlist" aria-pressed="false">${icon('heart')}</button>
  <div class="card-body">
    <p class="card-cat">${e(p.category_name ?? '')} · <span class="code">${e(p.code)}</span></p>
    <h3 class="card-title"><a href="/p/${e(p.slug)}">${e(p.name)}</a></h3>
    ${priceBlock(p)}
    ${p.stock === 0 ? `<a class="btn btn-ghost btn-block" href="/p/${e(p.slug)}">Notify on WhatsApp</a>` : needsOptions ? `<a class="btn btn-soft btn-block" href="/p/${e(p.slug)}">Choose ${e(p.variants[0].name.toLowerCase())}</a>` : `<button class="btn btn-soft btn-block" type="button" data-add>${icon('bag')} Add to bag</button>`}
  </div>
</article>`;
}

const grid = (items: Product[], cls = 'grid') => `<div class="${cls}">${items.map((p, i) => card(p, i < 2)).join('')}</div>`;
const rail = (items: Product[]) => `<div class="rail" data-rail>${items.map((p) => card(p)).join('')}</div>`;
const sectionHead = (title: string, sub: string, href?: string) => `<div class="sec-hd"><div><p class="eyebrow">${e(sub)}</p><h2 class="h2">${e(title)}</h2></div>${href ? `<a class="link-more" href="${e(href)}">View all ${icon('chevron')}</a>` : ''}</div>`;

export function trustStrip() {
  return `<section class="trust" aria-label="Why shop with us"><div class="trust-in">
    <div>${icon('shield')}<p><strong>Clear product details</strong><span>Materials, care and sizing where available</span></p></div>
    <div>${icon('truck')}<p><strong>Shipping across India</strong><span>Rates and timing shown at checkout</span></p></div>
    <div>${icon('refresh')}<p><strong>WhatsApp support</strong><span>Ask before or after ordering</span></p></div>
    <div>${icon('gift')}<p><strong>Gift option</strong><span>Add wrap and a note at checkout</span></p></div>
  </div></section>`;
}

export function home(s: Settings, cats: Category[], banners: Record<string, unknown>[], data: { fresh: Product[]; best: Product[]; featured: Product[] }) {
  const heroes = banners.filter((b) => b.type === 'hero');
  const promos = banners.filter((b) => b.type === 'promo');
  const top = cats.filter((c) => !c.parent_id);
  const demoBest = data.best.some((p) => p.is_demo);
  const social = hasSocialLinks(s);
  const sections: Record<string, string> = {
    hero: heroes.length ? `<section class="hero" aria-label="Featured collections" data-hero>
      <div class="hero-track">${heroes.map((h, i) => `<div class="hero-slide${i === 0 ? ' is-active' : ''}" aria-roledescription="slide" aria-label="${i + 1} of ${heroes.length}">
        <picture><source media="(max-width: 767px)" srcset="${e(h.image_mobile || h.image_desktop)}"><img src="${e(h.image_desktop)}" alt="${e(h.title)}" width="1920" height="800" ${i === 0 ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async"></picture>
        <div class="hero-copy"><p class="eyebrow">${e(s.brand_name)} · Since ${e(s.about.founded_year)}</p><h${i === 0 ? '1' : '2'} class="hero-title">${e(h.title)}</h${i === 0 ? '1' : '2'}><p class="hero-sub">${e(h.subtitle)}</p>${h.cta_label ? `<a class="btn btn-lg magnetic" href="${e(h.link || '/shop')}">${e(h.cta_label)}</a>` : ''}</div>
      </div>`).join('')}</div>
      ${heroes.length > 1 ? `<div class="hero-dots" role="tablist">${heroes.map((_, i) => `<button type="button" role="tab" aria-label="Show slide ${i + 1}" ${i === 0 ? 'aria-selected="true"' : ''} data-go="${i}"></button>`).join('')}</div>` : ''}
    </section>` : '',
    categories: `<section class="sec"><div class="wrap">${sectionHead(t('categories', 'Shop by category'), 'Find your favourite')}<div class="cat-rail">${top.map((c) => `<a class="cat-tile" href="/c/${e(c.slug)}"><span class="cat-img"><img src="${e(c.image)}" alt="" width="160" height="160" loading="lazy"></span><span class="cat-name">${e(c.name)}</span></a>`).join('')}</div></div></section>`,
    new_arrivals: `<section class="sec"><div class="wrap">${sectionHead(t('new_arrivals', 'New arrivals'), 'Just landed', '/shop?sort=new')}${rail(data.fresh)}</div></section>`,
    offers: promos.length ? `<section class="sec"><div class="wrap">${sectionHead(t('offers', 'Offers for you'), 'Handpicked deals')}<div class="promos">${promos.map((p) => `<a class="promo" href="${e(p.link || '/shop')}"><img src="${e(small(String(p.image_desktop)))}" alt="" width="480" height="480" loading="lazy"><span class="promo-copy"><strong>${e(p.title)}</strong><span>${e(p.subtitle)}</span><em>${e(p.cta_label || 'Shop now')} ${icon('chevron')}</em></span></a>`).join('')}</div></div></section>` : '',
    bestsellers: `<section class="sec sec-tint"><div class="wrap">${sectionHead(demoBest ? 'Featured designs' : t('bestsellers', 'Bestsellers'), demoBest ? 'Selected for browsing' : 'Most loved', '/shop?sort=popular')}${grid(data.best.slice(0, 8))}</div></section>`,
    shop_by_occasion: `<section class="sec"><div class="wrap">${sectionHead(t('shop_by_occasion', 'Shop by occasion'), 'For every moment')}<div class="occasions">${[['Daily Wear', 'Light & effortless', 'pendants-2a'], ['Festive', 'Celebrate in style', 'earrings-1a'], ['Bridal', 'For your big day', 'bridal-sets-1a'], ['Gifting', 'Make them smile', 'gifting-1a'], ['Party', 'Evening sparkle', 'necklaces-4a'], ['Office', 'Polished & minimal', 'chains-2a']].map(([o, sub, img]) => `<a class="occ" href="/shop?occasion=${encodeURIComponent(o)}"><img src="/img/p/${img}-480.webp" alt="" width="480" height="480" loading="lazy"><span><strong>${o}</strong><small>${sub}</small></span></a>`).join('')}</div></div></section>`,
    testimonials: s.testimonials.length ? `<section class="sec sec-tint"><div class="wrap">${sectionHead(t('testimonials', 'Loved across India'), 'Customer stories')}<div class="testis">${s.testimonials.map((x) => `<figure class="testi"><div class="stars" aria-label="${x.rating} out of 5 stars">${'★'.repeat(Math.max(1, Math.min(5, x.rating)))}</div><blockquote>“${e(x.text)}”</blockquote><figcaption>${e(x.name)} · ${e(x.city)}</figcaption></figure>`).join('')}</div></div></section>` : '',
    instagram: `<section class="sec"><div class="wrap">${sectionHead(t('instagram', 'Explore the collection'), 'A closer look')}<div class="insta">${data.featured.slice(0, 6).map((p) => `<a href="/p/${e(p.slug)}" class="insta-tile"><img src="${e(small(p.images[2]?.url ?? p.images[0]?.url ?? ''))}" alt="${e(p.name)}" width="480" height="480" loading="lazy"></a>`).join('')}</div><div class="follow-cta"><p>Browse pieces from the ${e(s.brand_name)} collection.</p>${social ? socialLinks(s) : ''}</div></div></section>`,
    trust: trustStrip(),
  };
  function t(k: string, d: string) { return s.home_sections.find((x) => x.key === k)?.title || d; }
  const order = s.home_sections.length ? s.home_sections : Object.keys(sections).map((key) => ({ key, enabled: true, title: '' }));
  const story = `<section class="sec"><div class="wrap story"><img src="/img/brand/story-800.webp" alt="Artisan finishing a piece of jewellery" width="800" height="533" loading="lazy"><div><p class="eyebrow">Our story</p><h2 class="h2">Thoughtfully chosen. Beautifully finished.</h2><p>${e(s.about.body.split('. ').slice(0, 2).join('. '))}.</p><a class="btn btn-ghost" href="/about">Meet ${e(s.about.founder_name)}</a></div></div></section>`;
  return order.filter((x) => x.enabled && sections[x.key] !== undefined).map((x) => sections[x.key]).join('') + story;
}

export interface ShopState { title: string; intro: string; cat?: Category; children: Category[]; result: { items: Product[]; total: number; page: number; pages: number }; query: Record<string, string>; basePath: string; crumbs: [string, string][] }
export function shop(st: ShopState) {
  const q = st.query;
  const qs = (patch: Record<string, string | undefined>) => { const u = new URLSearchParams({ ...q, ...patch } as Record<string, string>); for (const [k, v] of [...u]) if (!v) u.delete(k); u.delete('page'); if (patch.page) u.set('page', patch.page); const str = u.toString(); return `${st.basePath}${str ? `?${str}` : ''}`; };
  const filters = catalogControls(st);
  const active = ['max', 'colour', 'occasion', 'in_stock'].filter((k) => q[k]).length;
  return `<div class="wrap">
  ${crumbs(st.crumbs)}
  <header class="shop-hd"><h1 class="h1">${e(st.title)}</h1><p class="lead">${e(st.intro)}</p></header>
  ${st.children.length ? `<div class="chips chips-scroll">${st.children.map((c) => `<a class="chip" href="/c/${e(c.slug)}">${e(c.name)}</a>`).join('')}</div>` : ''}
  <div class="shop-bar"><p class="count">${st.result.total} designs</p><button class="btn btn-ghost btn-sm" type="button" data-open-sheet="filters">${icon('filter')} Filter & sort${active ? ` <span class="pill">${active}</span>` : ''}</button></div>
  <div class="shop-layout">
    <aside class="sheet" id="filters" aria-label="Filters"><div class="sheet-hd"><h2>Filter & sort</h2><button class="icon-btn" data-close aria-label="Close filters">${icon('close')}</button></div>${filters}</aside>
    <section aria-label="Products">${st.result.items.length ? grid(st.result.items) : `<div class="empty"><p class="h3">No designs match these filters.</p><p>Try clearing a filter, or message us on WhatsApp — we'll help you find it.</p><a class="btn" href="${e(st.basePath)}">Clear filters</a></div>`}
      ${st.result.pages > 1 ? `<nav class="pager" aria-label="Pagination">${st.result.page > 1 ? `<a class="btn btn-ghost" href="${e(qs({ page: String(st.result.page - 1) }))}" rel="prev">Previous</a>` : ''}<span>Page ${st.result.page} of ${st.result.pages}</span>${st.result.page < st.result.pages ? `<a class="btn" href="${e(qs({ page: String(st.result.page + 1) }))}" rel="next" data-load-more>Load more</a>` : ''}</nav>` : ''}
    </section>
  </div>
  ${st.cat?.description ? `<section class="seo-copy"><h2 class="h3">About our ${e(st.cat.name.toLowerCase())}</h2><p>${e(st.cat.description)} Every design carries a unique product code, ships across India, and can be ordered in seconds on WhatsApp with UPI.</p></section>` : ''}
</div>`;
}

export function crumbs(list: [string, string][]) {
  return `<nav class="crumbs" aria-label="Breadcrumb"><ol>${list.map(([name, href], i) => `<li>${i < list.length - 1 ? `<a href="${e(href)}">${e(name)}</a>` : `<span aria-current="page">${e(name)}</span>`}</li>`).join('')}</ol></nav>`;
}

export function product(s: Settings, p: Product, related: Product[]) {
  const off = pct(p);
  const data = e(JSON.stringify({ code: p.code, name: p.name, price: p.price, mrp: p.mrp, image: p.images[0] ? small(p.images[0].url) : '', slug: p.slug }));
  const shareText = encodeURIComponent(`Look at this ${p.name} (${p.code}) from ${s.brand_name}`);
  const facts: [string, string][] = ([['Product code', p.code], ['Material', p.material], ['Purity / plating', p.purity], ['Weight', p.weight], ['Size', p.dimensions], ['Colour', p.colour], ['Occasion', p.occasion]] as [string, string][]).filter(([, v]) => v);
  return `<div class="wrap pdp" data-product="${data}">
  ${crumbs([['Home', '/'], [p.category_name ?? 'Shop', `/c/${p.category_slug}`], [p.name, '']])}
  <div class="pdp-grid">
    <section class="gallery" aria-label="Product images" data-gallery>
      <div class="g-main" data-g-main tabindex="0" aria-label="Product image carousel">${p.images.map((im, i) => `<figure class="g-slide" data-zoom><img src="${e(im.url)}" ${srcset(im.url) ? `srcset="${srcset(im.url)}" sizes="(max-width: 900px) 100vw, 50vw"` : ''} alt="${e(im.alt || p.name)}" width="1000" height="1000" ${i === 0 ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async"></figure>`).join('')}</div>
      <div class="g-dots only-m">${p.images.map((_, i) => `<span class="${i === 0 ? 'on' : ''}"></span>`).join('')}</div>
      <div class="g-thumbs only-d">${p.images.map((im, i) => `<button type="button" data-thumb="${i}" class="${i === 0 ? 'on' : ''}" aria-label="Show image ${i + 1}"><img src="${e(small(im.url))}" alt="" width="96" height="96" loading="lazy"></button>`).join('')}</div>
      <span class="badges">${badges(p).map((x) => `<span class="badge badge-${e(x.toLowerCase())}">${e(x)}</span>`).join('')}${stockBadge(p)}</span>
    </section>
    <section class="pdp-info">
      <p class="pdp-code">Code: <strong>${e(p.code)}</strong> <button type="button" class="copy" data-copy="${e(p.code)}" aria-label="Copy product code">${icon('copy')}</button></p>
      <h1 class="h1 pdp-title">${e(p.name)}</h1>
      ${priceBlock(p, true)}
      <p class="tax">Inclusive of all taxes${off ? ` · You save ${inr(p.mrp - p.price)}` : ''}</p>
      ${stockCopy(p)}
      <form class="buy" data-buy>
        ${p.variants.map((v) => `<fieldset class="variant"><legend>${e(v.name)}${v.name.toLowerCase().includes('size') ? ' <a href="/page/size-guide" class="link-sm">Size guide</a>' : ''}</legend><div class="v-opts">${v.options.map((o, i) => `<label><input type="radio" name="${e(v.name)}" value="${e(o)}" ${i === 0 && v.options.length === 1 ? 'checked' : ''} required><span>${e(o)}</span></label>`).join('')}</div></fieldset>`).join('')}
        <div class="qty-row"><span class="lbl">Quantity</span><div class="qty" data-qty><button type="button" data-step="-1" aria-label="Decrease quantity">${icon('minus')}</button><input type="number" inputmode="numeric" name="qty" value="1" min="1" max="${Math.max(1, Math.min(10, p.stock))}" aria-label="Quantity"><button type="button" data-step="1" aria-label="Increase quantity">${icon('plus')}</button></div></div>
        <div class="buy-actions sticky-buy">
          <button class="btn btn-lg btn-block" type="submit" ${p.stock === 0 ? 'disabled' : ''} data-add-pdp>${icon('bag')} Add to bag</button>
          <button class="btn btn-lg btn-wa btn-block" type="button" ${p.stock === 0 ? '' : ''} data-buy-now>${p.stock === 0 ? 'Ask on WhatsApp' : 'Order on WhatsApp'}</button>
        </div>
      </form>
      <div class="pdp-mini">
        <button type="button" class="btn btn-ghost btn-sm" data-wish="${e(p.code)}" aria-pressed="false">${icon('heart')} Wishlist</button>
        <a class="btn btn-ghost btn-sm" target="_blank" rel="noopener" href="https://wa.me/?text=${shareText}%20__URL__" data-share>${icon('share')} Share</a>
      </div>
      <ul class="pdp-trust"><li>${icon('truck')} ${e(s.shipping.eta_text)}. Free shipping above ${inr(s.shipping.free_over)}.</li><li>${icon('shield')} Material, finish and care details are shown above where available</li><li>${icon('gift')} Gift wrap and a note can be added at checkout</li></ul>
      <div class="acc">
        <details open><summary>Description</summary><div>${p.description.split(/\n+/).map((x) => `<p>${e(x)}</p>`).join('')}</div></details>
        <details><summary>Product details</summary><dl class="facts">${facts.map(([k, v]) => `<div><dt>${e(k)}</dt><dd>${e(v)}</dd></div>`).join('')}</dl></details>
        <details><summary>Care instructions</summary><div><p>${e(p.care)}</p><a href="/page/care-guide">Read the full care guide</a></div></details>
        <details><summary>Shipping, payment & exchanges</summary><div><p>Order on WhatsApp and pay by UPI after we send the payment instructions. We dispatch in 1–2 working days. If your piece arrives damaged or incorrect, message us within 48 hours with an unboxing video. See <a href="/page/shipping-returns">shipping and returns</a> for the full policy.</p></div></details>
      </div>
      ${hasSocialLinks(s) ? `<div class="follow-mini"><p>Find ${e(s.brand_name)} on social</p>${socialLinks(s)}</div>` : ''}
    </section>
  </div>
  ${related.length ? `<section class="sec">${sectionHead('Complete the look', 'You may also like', `/c/${p.category_slug}`)}${rail(related)}</section>` : ''}
</div>`;
}

export function about(s: Settings) {
  const a = s.about;
  return `<div class="about">
  <section class="about-hero"><div class="wrap about-grid">
    <div><p class="eyebrow">Our story · Since ${e(a.founded_year)}</p><h1 class="h1">${e(a.heading)}</h1><p class="lead">${e(a.body)}</p><a class="btn" href="/shop">Explore the collection</a></div>
    <figure class="founder">${a.founder_image ? `<img src="${e(a.founder_image)}" alt="${e(a.founder_name)}, ${e(a.founder_title)} of ${e(s.brand_name)}" width="720" height="900" fetchpriority="high">` : `<div class="founder-mark" role="img" aria-label="${e(s.brand_name)} wordmark"><span class="founder-initial">${e(s.brand_name.charAt(0))}</span><span class="founder-wordmark">${e(s.brand_name)}</span></div>`}<figcaption><strong>${e(a.founder_name)}</strong><span>${e(a.founder_title)} · Since ${e(a.founded_year)}</span></figcaption></figure>
  </div></section>
  <section class="sec"><div class="wrap"><div class="sec-hd"><div><p class="eyebrow">What we stand for</p><h2 class="h2">Our values</h2></div></div>
    <div class="values">${a.values.map((v, i) => `<div class="value"><span class="value-n">0${i + 1}</span><h3>${e(v.title)}</h3><p>${e(v.text)}</p></div>`).join('')}</div></div></section>
  <section class="sec sec-tint"><div class="wrap story"><img src="/img/brand/story-800.webp" alt="Jewellery being crafted and finished by hand" width="800" height="533" loading="lazy"><div><h2 class="h2">A note from ${e(a.founder_name)}</h2><p>“I started ${e(s.brand_name)} in ${e(a.founded_year)} to make jewellery that feels special without feeling out of reach. Every design you see here is one I would happily wear myself — and that promise has not changed.”</p><p class="sig-line">— ${e(a.founder_name)}, ${e(a.founder_title)}</p></div></div></section>
  ${hasSocialLinks(s) ? `<section class="sec"><div class="wrap follow-cta"><h2 class="h2">Let's stay connected</h2><p>Find ${e(s.brand_name)} on social for collection updates.</p>${socialLinks(s)}</div></section>` : ''}
  ${trustStrip()}
</div>`;
}

export function contact(s: Settings) {
  return `<div class="wrap narrow">
  ${crumbs([['Home', '/'], ['Contact', '']])}
  <h1 class="h1">We'd love to help</h1>
  <p class="lead">The fastest way to reach us is WhatsApp — we usually reply within minutes during working hours.</p>
  <div class="contact-cards">
    <a class="ccard" href="https://wa.me/${e(s.whatsapp_number)}?text=${encodeURIComponent(s.whatsapp_greeting)}" target="_blank" rel="noopener"><strong>WhatsApp</strong><span>${e(s.contact_phone)}</span></a>
    <a class="ccard" href="mailto:${e(s.contact_email)}"><strong>Email</strong><span>${e(s.contact_email)}</span></a>
    <div class="ccard"><strong>Hours</strong><span>${e(s.hours)}</span></div>
    <div class="ccard"><strong>Based in</strong><span>${e(s.address)}</span></div>
  </div>
  ${hasSocialLinks(s) ? `<div class="follow-cta"><p>Find us on social</p>${socialLinks(s)}</div>` : ''}
</div>`;
}

export function richPage(title: string, html: string, slug: string) {
  return `<div class="wrap narrow">${crumbs([['Home', '/'], [title, '']])}<article class="prose"><h1 class="h1">${e(title)}</h1>${html}</article>
  ${slug === 'faq' ? '' : '<p class="help-note">Still have a question? <a href="/contact">Contact us</a> or tap the WhatsApp button.</p>'}</div>`;
}

export const STATES_HTML = (states: string[]) => states.map((st) => `<option>${e(st)}</option>`).join('');

export function cartPage() {
  return `<div class="wrap narrow">${crumbs([['Home', '/'], ['Bag', '']])}<h1 class="h1">Your bag</h1><div data-cart-page><div class="skeleton-list"></div></div></div>`;
}

export function checkout(s: Settings, states: string[]) {
  return `<div class="wrap checkout">
  ${crumbs([['Home', '/'], ['Bag', '/cart'], ['Checkout', '']])}
  <h1 class="h1">Checkout</h1>
  <ol class="steps" aria-label="Checkout progress"><li class="done">Bag</li><li class="on">Delivery details</li><li>WhatsApp & UPI</li></ol>
  <div class="co-grid">
    <form class="co-form" data-checkout novalidate>
      <section class="co-sec"><h2 class="h3">Contact</h2>
        <div class="field"><label for="f-name">Full name</label><input id="f-name" name="name" required autocomplete="name" maxlength="80" placeholder="e.g. Ananya Sharma"></div>
        <div class="field-row"><div class="field"><label for="f-phone">Mobile number</label><div class="input-prefix"><span>+91</span><input id="f-phone" name="phone" required inputmode="numeric" autocomplete="tel-national" pattern="[6-9][0-9]{9}" maxlength="10" placeholder="10-digit mobile"></div></div>
        <div class="field"><label for="f-alt">Alternate phone <small>(optional)</small></label><div class="input-prefix"><span>+91</span><input id="f-alt" name="alt_phone" inputmode="numeric" pattern="[6-9][0-9]{9}" maxlength="10"></div></div></div>
        <div class="field"><label for="f-email">Email <small>(optional, for order updates)</small></label><input id="f-email" name="email" type="email" inputmode="email" autocomplete="email" maxlength="120"></div>
      </section>
      <section class="co-sec"><h2 class="h3">Delivery address</h2>
        <div class="field-row"><div class="field"><label for="f-pin">PIN code</label><input id="f-pin" name="pin" required inputmode="numeric" autocomplete="postal-code" pattern="[1-9][0-9]{5}" maxlength="6" placeholder="6-digit PIN"><small class="hint" data-pin-hint></small></div>
        <div class="field"><label for="f-city">City / District</label><input id="f-city" name="city" required autocomplete="address-level2" maxlength="60"></div></div>
        <div class="field"><label for="f-state">State / UT</label><select id="f-state" name="state" required autocomplete="address-level1"><option value="">Select state</option>${STATES_HTML(states)}</select></div>
        <div class="field"><label for="f-l1">House / flat no., building</label><input id="f-l1" name="line1" required autocomplete="address-line1" maxlength="150"></div>
        <div class="field"><label for="f-l2">Street, area, locality</label><input id="f-l2" name="line2" required autocomplete="address-line2" maxlength="150"></div>
        <div class="field"><label for="f-lm">Landmark <small>(optional)</small></label><input id="f-lm" name="landmark" maxlength="100"></div>
        <fieldset class="seg"><legend>Address type</legend><label><input type="radio" name="type" value="Home" checked><span>Home</span></label><label><input type="radio" name="type" value="Work"><span>Work</span></label></fieldset>
        <div class="field"><label for="f-notes">Delivery notes <small>(optional)</small></label><textarea id="f-notes" name="notes" rows="2" maxlength="300"></textarea></div>
        <label class="f-check"><input type="checkbox" name="gift_wrap" data-gift-toggle><span>${icon('gift')} Add gift wrap & a note</span></label>
        <div class="field" data-gift-msg hidden><label for="f-gm">Gift message</label><textarea id="f-gm" name="gift_message" rows="2" maxlength="200"></textarea></div>
      </section>
      <section class="co-sec profile-options" data-profile-options>
        <h2 class="h3">Optional account benefits</h2>
        <p class="hint">Guest checkout always works. If you are signed in, you can use or save this address on the server for a future visit.</p>
        <label class="f-check"><input type="checkbox" name="use_saved_address" data-profile-use><span>Use my saved address</span></label>
        <label class="f-check"><input type="checkbox" name="save_address" data-profile-save><span>Save this address to my account</span></label>
        <p class="hint" data-profile-note>Sign in from Account to use these options.</p>
      </section>
      <section class="co-sec pay-box"><h2 class="h3">Payment</h2><p><strong>UPI via WhatsApp.</strong> We will prepare your order request and show a local receipt first. Review it, then choose Open WhatsApp and press send — we'll reply with payment instructions and check availability. Pay by UPI only after we reply.</p></section>
      <div class="sticky-buy co-submit"><button class="btn btn-lg btn-wa btn-block" type="submit" data-place><svg viewBox="0 0 24 24" class="i" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22a10 10 0 1 0 2-20Z"/></svg> Prepare order request · <span data-co-total>—</span></button></div>
    </form>
    <aside class="co-summary" data-co-summary aria-label="Order summary"><div class="skeleton-list"></div></aside>
  </div>
</div>`;
}

export function orderSuccess(s: Settings, no: string) {
  const hasUpiDetails = Boolean(s.upi_id || s.upi_qr);
  // Older settings rows may contain demo placeholders even though the current
  // defaults are blank. Never present those as a real payment destination.
  const placeholderUpi = /^(?:lavindia(?:\.jewellery)?|bhavana(?:\.jewels)?)@(?:upi|ybl|ibl|paytm)$/i.test(String(s.upi_id || '').trim());
  const placeholderPayee = /^(?:bhavana(?:\s+(?:jewels|jewellery))?|lavindia(?:\s+jewellery)?)$/i.test(String(s.upi_payee || '').trim());
  const showUpiDetails = hasUpiDetails && !placeholderUpi && !(!s.upi_id && placeholderPayee);
  const upiCopy = [s.upi_id && !placeholderUpi ? `UPI ID: <strong>${e(s.upi_id)}</strong>` : '', s.upi_payee && !placeholderPayee ? `Payee: ${e(s.upi_payee)}` : ''].filter(Boolean).join('<br>');
  return `<div class="wrap narrow success" data-success="${e(no)}">
  <div class="success-mark">${icon('check')}</div>
  <p class="eyebrow">Order ${e(no)}</p>
  <h1 class="h1">Your order request is ready</h1>
  <p class="lead">Nothing is confirmed yet. Review the order message below, then choose Open WhatsApp when you are ready to send it.</p>
  <ol class="next-steps"><li><strong>Review the order message</strong> before sending.</li><li><strong>Choose Open WhatsApp</strong> and send it to us so we can check your request.</li><li><strong>Wait for our payment instructions</strong> before paying by UPI.</li><li><strong>Share the payment screenshot</strong> when we ask for it.</li></ol>
  <div class="success-actions"><a class="btn btn-lg btn-wa" data-wa-again href="https://wa.me/${e(s.whatsapp_number)}" target="_blank" rel="noopener">Open WhatsApp</a><button class="btn btn-ghost" type="button" data-copy-msg>${icon('copy')} Copy order message</button></div>
  ${showUpiDetails ? `<details class="upi-box"><summary>Prefer to view configured UPI details</summary><div>${s.upi_qr ? `<img src="${e(s.upi_qr)}" alt="UPI QR code${s.upi_payee && !placeholderPayee ? ` for ${e(s.upi_payee)}` : ''}" width="220" height="220" loading="lazy">` : ''}${upiCopy ? `<p>${upiCopy}</p>` : ''}<p class="hint">Please send the WhatsApp message first so we can match any payment to your request.</p></div></details>` : '<p class="hint">No direct UPI details are configured here. We will send the QR code through WhatsApp. Payment is not confirmed until we reply.</p>'}
  <section class="co-summary" data-order-summary></section>
  <div class="follow-cta"><h2 class="h3">Thank you for choosing ${e(s.brand_name)}.</h2><p>We will continue the request on WhatsApp; delivery is arranged only after we confirm the order with you.</p>${hasSocialLinks(s) ? socialLinks(s) : ''}</div>
</div>`;
}

export function simpleShell(title: string, attr: string, intro = '') {
  return `<div class="wrap">${crumbs([['Home', '/'], [title, '']])}<h1 class="h1">${e(title)}</h1>${intro ? `<p class="lead">${intro}</p>` : ''}<div ${attr}><div class="skeleton-list"></div></div></div>`;
}

export function notFound() {
  return `<div class="wrap narrow nf"><p class="eyebrow">404</p><h1 class="h1">This page has wandered off</h1><p class="lead">Let's find you something beautiful instead.</p><form action="/search" class="search-form inline">${icon('search')}<input type="search" name="q" placeholder="Search designs or code JW-12345" aria-label="Search"></form><a class="btn" href="/shop">Browse all jewellery</a></div>`;
}
