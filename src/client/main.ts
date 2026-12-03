/**
 * Lavindia Jewellery storefront client. Progressive enhancement over server-rendered HTML.
 * © Lavindia Jewellery. All rights reserved. Proprietary code — developed by Syed.
 */
type Item = { code: string; name: string; price: number; mrp: number; image: string; slug: string; variant: string; qty: number };
type Mini = Omit<Item, 'variant' | 'qty'>;
type SavedAddress = { line1: string; line2: string; landmark: string; pin: string; city: string; state: string; type: 'Home' | 'Work' };
type CustomerProfile = { user: { email: string; name: string; picture: string }; csrf: string; address: SavedAddress | null; wishlist: Mini[] };
declare global { interface Window { __BJ: { wa: string; brand: string; freeOver: number; flat: number; social: Record<string, string>; gcid: string }; google?: any } }

const BJ: Window['__BJ'] = JSON.parse(document.getElementById('bj-cfg')?.textContent || '{}');
const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector(s) as T | null;
const $$ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => Array.from(r.querySelectorAll(s)) as T[];
const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const inr = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN');
const canHover = matchMedia('(hover: hover) and (pointer: fine)').matches;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
document.documentElement.classList.add(canHover ? 'can-hover' : 'is-touch', 'js');

const store = {
  get<T>(k: string, d: T): T { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : d; } catch { return d; } },
  set(k: string, v: unknown) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
};
const SESSION_TTL = 30 * 60 * 1000;
const sessionStore = {
  get<T>(k: string, d: T): T {
    try {
      const raw = sessionStorage.getItem(k); if (!raw) return d;
      const v = JSON.parse(raw) as { expires?: number; value?: T };
      if (!v.expires || v.expires < Date.now()) { sessionStorage.removeItem(k); return d; }
      return v.value ?? d;
    } catch { return d; }
  },
  set(k: string, value: unknown) { try { sessionStorage.setItem(k, JSON.stringify({ expires: Date.now() + SESSION_TTL, value })); return true; } catch { return false; } },
  remove(k: string) { try { sessionStorage.removeItem(k); } catch { /* unavailable */ } },
};
type SafeOrder = { order_no: string; total: number; at: string; lines: { code: string; name: string; variant?: string; qty: number; line_total?: number }[]; cart_key?: string; pending?: boolean };
const orderSummaryKey = 'bj_order_summaries';
const pendingKey = 'bj_pending_order';
const cartKey = (items = getCart()) => JSON.stringify(items.map((i) => ({ code: i.code, variant: i.variant || '', qty: i.qty })));
function migrateLegacyOrderData() {
  // Clear the old address blob without copying any customer fields to durable storage.
  try { localStorage.removeItem(['bj', 'addr'].join('_')); } catch { /* unavailable */ }
  const legacyKey = ['bj', 'orders'].join('_');
  try {
    const raw = localStorage.getItem(legacyKey);
    if (raw) {
      const old = JSON.parse(raw) as Array<Record<string, unknown>>;
      const safe = old.filter((o) => typeof o.order_no === 'string').map((o) => ({
        order_no: String(o.order_no), total: Number(o.total) || 0, at: String(o.at || new Date().toISOString()),
        lines: Array.isArray(o.lines) ? o.lines.map((l) => ({ code: String((l as any).code || ''), name: String((l as any).name || ''), variant: String((l as any).variant || ''), qty: Number((l as any).qty) || 1, line_total: Number((l as any).line_total) || 0 })).filter((l) => l.code) : [],
      } satisfies SafeOrder));
      if (safe.length) store.set(orderSummaryKey, safe.slice(0, 30));
    }
    localStorage.removeItem(legacyKey);
  } catch { /* private mode or malformed legacy data */ }
}
migrateLegacyOrderData();
const couponString = (raw: unknown) => String(raw ?? '').split(',').map((x) => x.trim().toUpperCase()).filter(Boolean).slice(0, 3).join(',');
const ICON = (p: string) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
const I = {
  minus: ICON('<path d="M6 12h12"/>'), plus: ICON('<path d="M12 6v12M6 12h12"/>'), trash: ICON('<path d="M5 7h14M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'),
  bag: ICON('<path d="M6 7h12l-1 13H7L6 7Z"/><path d="M9 7V6a3 3 0 0 1 6 0v1"/>'), check: ICON('<path d="m5 12 5 5 9-10"/>'),
};

// ---------- toast ----------
let toastT = 0;
function toast(html: string, ms = 2800) {
  const t = $('[data-toast]'); if (!t) return;
  t.innerHTML = html; t.classList.add('show');
  clearTimeout(toastT); toastT = window.setTimeout(() => t.classList.remove('show'), ms);
}
function followHtml(msg: string) {
  const links = Object.entries(BJ.social).filter(([, u]) => u && /^https:\/\//.test(u)).slice(0, 4)
    .map(([k, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(k === 'x' ? 'X' : k[0].toUpperCase() + k.slice(1).replace('_channel', ''))}</a>`).join(' · ');
  return `<span>${msg}</span>${links ? `<small class="toast-follow">Follow us: ${links}</small>` : ''}`;
}

// ---------- drawers / overlays ----------
const scrim = $('[data-scrim]')!;
let openEl: HTMLElement | null = null; let lastFocus: HTMLElement | null = null;
const focusable = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex]:not([tabindex="-1"])';
function panelFocusables(el: HTMLElement) {
  return $$(focusable, el).filter((node) => !node.hidden && node.getClientRects().length > 0) as HTMLElement[];
}
function openPanel(id: string) {
  const el = document.getElementById(id); if (!el) return;
  closePanel();
  lastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  el.classList.add('open'); el.setAttribute('aria-hidden', 'false');
  scrim.hidden = false; requestAnimationFrame(() => scrim.classList.add('on'));
  document.body.classList.add('locked'); openEl = el;
  if (id === 'cart') renderDrawer();
  const f = el.querySelector<HTMLElement>(id === 'search' ? 'input' : 'button, a, input');
  setTimeout(() => f?.focus(), 60);
}
function closePanel() {
  if (!openEl) return;
  openEl.classList.remove('open'); openEl.setAttribute('aria-hidden', 'true');
  scrim.classList.remove('on'); setTimeout(() => { if (!openEl) scrim.hidden = true; }, 250);
  document.body.classList.remove('locked'); openEl = null;
  if (lastFocus?.isConnected) lastFocus.focus();
  lastFocus = null;
}
document.addEventListener('click', (ev) => {
  const t = ev.target as HTMLElement;
  const o = t.closest<HTMLElement>('[data-open]'); if (o) { ev.preventDefault(); openPanel(o.dataset.open!); return; }
  const s = t.closest<HTMLElement>('[data-open-sheet]'); if (s) { ev.preventDefault(); openPanel(s.dataset.openSheet!); return; }
  if (t.closest('[data-close]')) { const d = t.closest('dialog'); if (d) (d as HTMLDialogElement).close(); else closePanel(); return; }
  if (t === scrim) closePanel();
});
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape') { closePanel(); return; }
  if (ev.key !== 'Tab' || !openEl) return;
  const nodes = panelFocusables(openEl);
  if (!nodes.length) { ev.preventDefault(); return; }
  const first = nodes[0], last = nodes[nodes.length - 1];
  if (ev.shiftKey && (document.activeElement === first || !openEl.contains(document.activeElement))) { ev.preventDefault(); last.focus(); }
  else if (!ev.shiftKey && (document.activeElement === last || !openEl.contains(document.activeElement))) { ev.preventDefault(); first.focus(); }
});
// swipe-to-close drawers on touch
for (const d of $$('.drawer, .sheet')) {
  let x0 = 0, y0 = 0;
  d.addEventListener('touchstart', (ev) => { x0 = ev.touches[0].clientX; y0 = ev.touches[0].clientY; }, { passive: true });
  d.addEventListener('touchend', (ev) => {
    const dx = ev.changedTouches[0].clientX - x0, dy = ev.changedTouches[0].clientY - y0;
    if (d.classList.contains('drawer-left') && dx < -70 && Math.abs(dy) < 60) closePanel();
    if (d.classList.contains('drawer-right') && dx > 70 && Math.abs(dy) < 60) closePanel();
    if (d.classList.contains('sheet') && dy > 90 && Math.abs(dx) < 60 && d.scrollTop <= 0) closePanel();
  }, { passive: true });
}

// ---------- header ----------
const hdr = $('#hdr');
let lastY = 0;
addEventListener('scroll', () => {
  const y = scrollY;
  hdr?.classList.toggle('scrolled', y > 8);
  if (!canHover) hdr?.classList.toggle('hide', y > 160 && y > lastY + 4 && !openEl);
  if (y < lastY - 4) hdr?.classList.remove('hide');
  lastY = y;
}, { passive: true });
for (const a of $$<HTMLAnchorElement>('.tabbar [data-tab]')) {
  const p = a.dataset.tab!; if (p === '/' ? location.pathname === '/' : location.pathname.startsWith(p)) a.classList.add('on');
}

// ---------- cart ----------
const getCart = () => store.get<Item[]>('bj_cart', []);
const setCart = (c: Item[]) => { store.set('bj_cart', c); updateCounts(); };
function updateCounts() {
  const n = getCart().reduce((s, i) => s + i.qty, 0);
  for (const el of $$('[data-cart-count]')) { el.hidden = n === 0; el.textContent = n > 9 ? '9+' : String(n); }
  const t = $('[data-cart-count-text]'); if (t) t.textContent = n ? `(${n})` : '';
  const w = getWish().length;
  for (const el of $$('[data-wish-count]')) { el.hidden = w === 0; el.textContent = String(w); }
}
function addToCart(p: Mini, qty = 1, variant = '') {
  const c = getCart();
  const hit = c.find((i) => i.code === p.code && i.variant === variant);
  if (hit) hit.qty = Math.min(10, hit.qty + qty); else c.push({ ...p, variant, qty: Math.min(10, qty) });
  setCart(c);
  for (const el of $$('[data-cart-count]')) { el.classList.remove('bump'); void (el as HTMLElement).offsetWidth; el.classList.add('bump'); }
  if (!reduced) navigator.vibrate?.(12);
  const first = !sessionStore.get('bj_follow', false);
  if (first) sessionStore.set('bj_follow', true);
  toast(first ? followHtml(`${I.check} Added to bag — <a href="/checkout">Checkout</a>`) : `${I.check} Added to bag · <a href="/checkout">Checkout</a>`, first ? 5200 : 2600);
}
function changeQty(code: string, variant: string, delta: number | null) {
  let c = getCart();
  const it = c.find((i) => i.code === code && i.variant === variant); if (!it) return;
  if (delta === null) c = c.filter((i) => i !== it); else { it.qty = Math.max(0, Math.min(10, it.qty + delta)); if (!it.qty) c = c.filter((i) => i !== it); }
  setCart(c); renderDrawer(); renderCartPage(); renderCheckoutSummary();
}
function lineHtml(i: Item, editable = true) {
  return `<div class="line" data-line="${esc(i.code)}" data-variant="${esc(i.variant)}">
    <a href="/p/${esc(i.slug)}" class="line-img"><img src="${esc(i.image)}" alt="" width="80" height="80" loading="lazy"></a>
    <div class="line-info"><a href="/p/${esc(i.slug)}" class="line-name">${esc(i.name)}</a><small>${esc(i.code)}${i.variant ? ` · ${esc(i.variant)}` : ''}</small>
      <div class="line-row">${editable ? `<div class="qty qty-sm"><button type="button" data-q="-1" aria-label="Decrease">${I.minus}</button><span>${i.qty}</span><button type="button" data-q="1" aria-label="Increase">${I.plus}</button></div>` : `<span>Qty ${i.qty}</span>`}<strong>${inr(i.price * i.qty)}</strong></div>
    </div>${editable ? `<button type="button" class="line-x" data-q="x" aria-label="Remove ${esc(i.name)}">${I.trash}</button>` : ''}
  </div>`;
}
document.addEventListener('click', (ev) => {
  const b = (ev.target as HTMLElement).closest<HTMLElement>('[data-q]'); if (!b) return;
  const l = b.closest<HTMLElement>('[data-line]')!;
  changeQty(l.dataset.line!, l.dataset.variant ?? '', b.dataset.q === 'x' ? null : Number(b.dataset.q));
});
function shipBar(sub: number) {
  const left = BJ.freeOver - sub;
  const pct = Math.min(100, Math.round((sub / BJ.freeOver) * 100));
  return `<div class="shipbar"><p>${left > 0 ? `Add <strong>${inr(left)}</strong> more for <strong>free shipping</strong>` : '🎉 You have unlocked <strong>free shipping</strong>'}</p><div class="bar"><span style="width:${pct}%"></span></div></div>`;
}
const emptyBag = `<div class="empty"><div class="empty-ic">${I.bag}</div><p class="h3">Your bag is empty</p><p>Discover something you'll love.</p><a class="btn" href="/shop">Start shopping</a><a class="btn btn-ghost" href="/shop?sort=popular">See bestsellers</a></div>`;
function renderDrawer() {
  const body = $('[data-cart-body]'), foot = $('[data-cart-foot]'); if (!body || !foot) return;
  const c = getCart();
  if (!c.length) { body.innerHTML = emptyBag; foot.innerHTML = ''; return; }
  const sub = c.reduce((s, i) => s + i.price * i.qty, 0);
  body.innerHTML = shipBar(sub) + c.map((i) => lineHtml(i)).join('');
  foot.innerHTML = `<div class="sum-row"><span>Subtotal</span><strong>${inr(sub)}</strong></div><p class="hint">Shipping & coupons applied at checkout.</p><a class="btn btn-lg btn-block btn-wa" href="/checkout">Checkout on WhatsApp</a><a class="btn btn-ghost btn-block" href="/cart">View bag</a>`;
}

// server pricing (authoritative)
type Priced = { items: { code: string; name: string; variant: string; qty: number; price: number; line_total: number; image: string }[]; subtotal: number; discount: number; shipping: number; total: number; coupon?: { code: string; ok: boolean; message: string }; warnings: string[] };
// Checkout phone (if valid) lets the server check first-order-only coupons before the order is placed.
function coPhone(): { phone?: string } {
  const v = (document.getElementById('f-phone') as HTMLInputElement | null)?.value.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '') ?? '';
  return /^[6-9]\d{9}$/.test(v) ? { phone: v } : {};
}
document.addEventListener('change', (ev) => { if ((ev.target as HTMLElement).id === 'f-phone' && store.get('bj_coupon', '')) renderCheckoutSummary(); });
async function priceCart(): Promise<Priced | null> {
  const c = getCart(); if (!c.length) return null;
  const r = await fetch('/api/cart/price', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ items: c.map((i) => ({ code: i.code, qty: i.qty, variant: i.variant })), coupon: couponString(store.get('bj_coupon', '')), ...coPhone() }) });
  if (!r.ok) return null;
  return r.json();
}
function summaryHtml(p: Priced, withCoupon = true) {
  return `<h2 class="h3">Order summary</h2>
  ${p.warnings?.length ? `<div class="warn">${p.warnings.map(esc).join('<br>')}</div>` : ''}
  <div class="sum-lines">${getCart().map((i) => lineHtml(i)).join('')}</div>
  ${withCoupon ? `<form class="coupon" data-coupon><input name="coupon" placeholder="Coupon code" value="${esc(store.get('bj_coupon', ''))}" autocapitalize="characters" aria-label="Coupon code"><button class="btn btn-ghost btn-sm" type="submit">Apply</button></form>
  ${p.coupon ? `<p class="coupon-msg ${p.coupon.ok ? 'ok' : 'bad'}">${esc(p.coupon.message)}${p.coupon.ok ? '' : ''} ${store.get('bj_coupon', '') ? '<button type="button" class="link-sm" data-coupon-x>Remove</button>' : ''}</p>` : '<p class="hint">Try <strong>WELCOME10</strong> on your first order</p>'}` : ''}
  <div class="sum-row"><span>Subtotal</span><span>${inr(p.subtotal)}</span></div>
  ${p.discount ? `<div class="sum-row save"><span>Discount</span><span>−${inr(p.discount)}</span></div>` : ''}
  <div class="sum-row"><span>Shipping</span><span>${p.shipping ? inr(p.shipping) : 'Free'}</span></div>
  <div class="sum-row total"><span>Total</span><strong>${inr(p.total)}</strong></div>
  <p class="hint">Pay by UPI after confirming on WhatsApp.</p>`;
}
document.addEventListener('submit', (ev) => {
  const f = ev.target as HTMLFormElement;
  if (f.matches('[data-coupon]')) { ev.preventDefault(); store.set('bj_coupon', couponString(new FormData(f).get('coupon'))); renderCartPage(); renderCheckoutSummary(); }
});
document.addEventListener('click', (ev) => { if ((ev.target as HTMLElement).closest('[data-coupon-x]')) { store.set('bj_coupon', ''); renderCartPage(); renderCheckoutSummary(); } });

async function renderCartPage() {
  const el = $('[data-cart-page]'); if (!el) return;
  if (!getCart().length) { el.innerHTML = emptyBag; return; }
  const p = await priceCart();
  if (!p) { el.innerHTML = '<p>Could not load your bag. Please refresh.</p>'; return; }
  el.innerHTML = `<div class="cart-page">${shipBar(p.subtotal - p.discount)}${summaryHtml(p)}<a class="btn btn-lg btn-block btn-wa" href="/checkout">Continue to delivery details</a><a class="btn btn-ghost btn-block" href="/shop">Continue shopping</a></div>`;
}
let lastPriced: Priced | null = null;
async function renderCheckoutSummary() {
  const el = $('[data-co-summary]'); if (!el) return;
  if (!getCart().length) { el.innerHTML = emptyBag; const f = $('[data-checkout]'); if (f) f.hidden = true; return; }
  const p = await priceCart(); lastPriced = p;
  if (!p) { el.innerHTML = '<p>Could not price your bag. Please refresh.</p>'; return; }
  el.innerHTML = summaryHtml(p);
  const t = $('[data-co-total]'); if (t) t.textContent = inr(p.total);
}

// ---------- product cards / PDP ----------
const cardData = (el: Element | null): Mini | null => { try { return el ? JSON.parse((el as HTMLElement).dataset.product!) : null; } catch { return null; } };
document.addEventListener('click', (ev) => {
  const t = ev.target as HTMLElement;
  const add = t.closest('[data-add]');
  if (add) { const p = cardData(add.closest('[data-product]')); if (p) addToCart(p); return; }
  const w = t.closest<HTMLElement>('[data-wish]');
  if (w) { ev.preventDefault(); toggleWish(w.dataset.wish!, cardData(w.closest('[data-product]'))); return; }
  const cp = t.closest<HTMLElement>('[data-copy]');
  if (cp) { navigator.clipboard?.writeText(cp.dataset.copy!).then(() => toast(`${I.check} Code ${esc(cp.dataset.copy)} copied`)); return; }
  const st = t.closest<HTMLElement>('[data-step]');
  if (st) { const inp = st.closest('[data-qty]')!.querySelector('input')!; inp.value = String(Math.max(1, Math.min(Number(inp.max) || 10, (Number(inp.value) || 1) + Number(st.dataset.step)))); return; }
  const sh = t.closest<HTMLAnchorElement>('[data-share]');
  if (sh) {
    const url = location.origin + location.pathname;
    if (navigator.share && !canHover) { ev.preventDefault(); navigator.share({ title: document.title, url }).catch(() => {}); }
    else sh.href = sh.href.replace('__URL__', encodeURIComponent(url));
  }
});
const buy = $<HTMLFormElement>('[data-buy]');
function pdpSelection(): { ok: boolean; variant: string; qty: number } {
  const f = buy!; const fd = new FormData(f);
  const groups = $$<HTMLFieldSetElement>('fieldset.variant', f);
  const parts: string[] = [];
  for (const g of groups) {
    const name = g.querySelector('legend')!.childNodes[0].textContent!.trim();
    const v = fd.get(name);
    if (!v) { g.classList.add('need'); g.scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' }); toast(`Please choose a ${esc(name.toLowerCase())}`); return { ok: false, variant: '', qty: 1 }; }
    g.classList.remove('need'); parts.push(`${name}: ${v}`);
  }
  return { ok: true, variant: parts.join(', '), qty: Math.max(1, Math.min(10, Number(fd.get('qty')) || 1)) };
}
if (buy) {
  const p = cardData($('.pdp'))!;
  buy.addEventListener('submit', (ev) => { ev.preventDefault(); const s = pdpSelection(); if (s.ok) addToCart(p, s.qty, s.variant); });
  $('[data-buy-now]')?.addEventListener('click', () => {
    const btn = $<HTMLButtonElement>('[data-add-pdp]');
    if (btn?.disabled) { location.href = `https://wa.me/${BJ.wa}?text=${encodeURIComponent(`Hi! Is ${p.name} (${p.code}) available? ${location.href}`)}`; return; }
    const s = pdpSelection(); if (!s.ok) return;
    addToCart(p, s.qty, s.variant); location.href = '/checkout';
  });
  buy.addEventListener('change', (ev) => (ev.target as HTMLElement).closest('fieldset')?.classList.remove('need'));
  // recently viewed
  const rv = store.get<Mini[]>('bj_recent', []).filter((x) => x.code !== p.code); rv.unshift(p); store.set('bj_recent', rv.slice(0, 12));
}

// ---------- gallery: swipe on mobile, hover-zoom on desktop, thumbs ----------
const gal = $('[data-gallery]');
if (gal) {
  const main = $('[data-g-main]', gal)!;
  const dots = $$('.g-dots span', gal), thumbs = $$<HTMLButtonElement>('[data-thumb]', gal);
  const go = (i: number) => main.scrollTo({ left: i * main.clientWidth, behavior: reduced ? 'auto' : 'smooth' });
  main.addEventListener('scroll', () => {
    const i = Math.round(main.scrollLeft / main.clientWidth);
    dots.forEach((d, k) => d.classList.toggle('on', k === i)); thumbs.forEach((d, k) => d.classList.toggle('on', k === i));
  }, { passive: true });
  thumbs.forEach((b) => { b.addEventListener('click', () => go(Number(b.dataset.thumb))); if (canHover) b.addEventListener('mouseenter', () => go(Number(b.dataset.thumb))); });
  if (canHover) for (const fig of $$('[data-zoom]', gal)) {
    const img = fig.querySelector('img')!;
    fig.addEventListener('mousemove', (ev) => { const r = fig.getBoundingClientRect(); img.style.transformOrigin = `${((ev.clientX - r.left) / r.width) * 100}% ${((ev.clientY - r.top) / r.height) * 100}%`; fig.classList.add('zooming'); });
    fig.addEventListener('mouseleave', () => fig.classList.remove('zooming'));
  }
  // tap → fullscreen lightbox (pinch-zoom native)
  main.addEventListener('click', (ev) => {
    if (canHover) return;
    const img = (ev.target as HTMLElement).closest('img'); if (!img) return;
    const lb = document.createElement('div'); lb.className = 'lightbox'; lb.setAttribute('role', 'dialog'); lb.setAttribute('aria-label', 'Image viewer');
    lb.innerHTML = `<button class="icon-btn lb-x" aria-label="Close">${ICON('<path d="M6 6l12 12M18 6 6 18"/>')}</button><div class="lb-track">${$$<HTMLImageElement>('img', main).map((im) => `<img src="${esc(im.currentSrc || im.src)}" alt="${esc(im.alt)}">`).join('')}</div>`;
    document.body.append(lb); document.body.classList.add('locked');
    const tr = lb.querySelector('.lb-track') as HTMLElement; const idx = Math.round(main.scrollLeft / main.clientWidth); tr.scrollLeft = idx * tr.clientWidth;
    lb.addEventListener('click', (e2) => { if ((e2.target as HTMLElement).closest('.lb-x')) { lb.remove(); document.body.classList.remove('locked'); } });
  });
}

// ---------- hero slider ----------
const hero = $('[data-hero]');
if (hero) {
  const slides = $$('.hero-slide', hero), dots = $$<HTMLButtonElement>('[data-go]', hero);
  let i = 0, timer = 0;
  const show = (n: number) => { i = (n + slides.length) % slides.length; slides.forEach((s, k) => s.classList.toggle('is-active', k === i)); dots.forEach((d, k) => d.setAttribute('aria-selected', String(k === i))); };
  const play = () => { if (reduced || slides.length < 2) return; clearInterval(timer); timer = window.setInterval(() => show(i + 1), 6000); };
  dots.forEach((d) => d.addEventListener('click', () => { show(Number(d.dataset.go)); play(); }));
  let x0 = 0;
  hero.addEventListener('touchstart', (ev) => { x0 = ev.touches[0].clientX; }, { passive: true });
  hero.addEventListener('touchend', (ev) => { const dx = ev.changedTouches[0].clientX - x0; if (Math.abs(dx) > 45) { show(i + (dx < 0 ? 1 : -1)); play(); } }, { passive: true });
  if (canHover) { hero.addEventListener('mouseenter', () => clearInterval(timer)); hero.addEventListener('mouseleave', play); }
  play();
}

// ---------- rails: desktop arrow buttons ----------
if (canHover) for (const r of $$('[data-rail]')) {
  const wrap = document.createElement('div'); wrap.className = 'rail-nav';
  wrap.innerHTML = `<button type="button" class="icon-btn" aria-label="Scroll left">${ICON('<path d="m15 6-6 6 6 6"/>')}</button><button type="button" class="icon-btn" aria-label="Scroll right">${ICON('<path d="m9 6 6 6-6 6"/>')}</button>`;
  r.parentElement?.querySelector('.sec-hd')?.append(wrap);
  const [l, rt] = $$<HTMLButtonElement>('button', wrap);
  l.onclick = () => r.scrollBy({ left: -r.clientWidth * 0.8, behavior: reduced ? 'auto' : 'smooth' });
  rt.onclick = () => r.scrollBy({ left: r.clientWidth * 0.8, behavior: reduced ? 'auto' : 'smooth' });
}

// ---------- reveal on scroll ----------
if (!reduced && 'IntersectionObserver' in window) {
  const io = new IntersectionObserver((es) => es.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } }), { rootMargin: '0px 0px -8% 0px' });
  for (const el of $$('.sec, .card, .trust')) { el.classList.add('reveal'); io.observe(el); }
}

// ---------- wishlist ----------
type WishEntry = Mini;
let accountWishlist: WishEntry[] | undefined;
const getWish = () => accountWishlist ?? store.get<WishEntry[]>('bj_wish', []);
let customerProfile: CustomerProfile | null | undefined;
let customerProfileRequest: Promise<CustomerProfile | null> | null = null;
function normalizeProfile(value: any): CustomerProfile | null {
  if (!value?.user || typeof value.csrf !== 'string' || !value.csrf) return null;
  const wishlist = Array.isArray(value.wishlist) ? value.wishlist.filter((p: any) => p && /^JW-\d{5}$/.test(String(p.code)) && typeof p.slug === 'string' && typeof p.name === 'string').slice(0, 100).map((p: any) => ({
    code: String(p.code), name: String(p.name).slice(0, 140), price: Number(p.price) || 0, mrp: Number(p.mrp) || 0, image: String(p.image || ''), slug: String(p.slug).slice(0, 120),
  })) : [];
  const a = value.address;
  const address: SavedAddress | null = a && typeof a === 'object' && /^(Home|Work)$/.test(String(a.type)) ? {
    line1: String(a.line1 || ''), line2: String(a.line2 || ''), landmark: String(a.landmark || ''), pin: String(a.pin || ''), city: String(a.city || ''), state: String(a.state || ''), type: a.type,
  } : null;
  return { user: { email: String(value.user.email || ''), name: String(value.user.name || ''), picture: String(value.user.picture || '') }, csrf: value.csrf, address, wishlist };
}
function setProfileWishlist(items: Mini[]) {
  accountWishlist = items.slice(0, 100);
  syncWishButtons(); updateCounts(); renderWishPage();
}
async function loadCustomerProfile(force = false): Promise<CustomerProfile | null> {
  if (!force && customerProfile !== undefined) return customerProfile;
  if (!force && customerProfileRequest) return customerProfileRequest;
  customerProfileRequest = (async () => {
    try {
      const r = await fetch('/api/profile', { credentials: 'include', headers: { accept: 'application/json' } });
      if (!r.ok) { customerProfile = null; accountWishlist = undefined; syncWishButtons(); updateCounts(); renderWishPage(); return null; }
      const profile = normalizeProfile(await r.json());
      customerProfile = profile;
      if (profile) setProfileWishlist(profile.wishlist);
      return profile;
    } catch { customerProfile = null; accountWishlist = undefined; syncWishButtons(); updateCounts(); renderWishPage(); return null; }
    finally { customerProfileRequest = null; }
  })();
  return customerProfileRequest;
}
async function updateCustomerProfile(patch: { address?: SavedAddress | null; wishlist_codes?: string[] }): Promise<CustomerProfile | null> {
  const profile = await loadCustomerProfile();
  if (!profile) return null;
  try {
    const r = await fetch('/api/profile', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json', 'x-csrf-token': profile.csrf }, body: JSON.stringify(patch) });
    if (r.status === 401) { customerProfile = null; return null; }
    if (!r.ok) return null;
    const next = normalizeProfile(await r.json());
    customerProfile = next;
    if (next) setProfileWishlist(next.wishlist);
    return next;
  } catch { return null; }
}
function clearCustomerProfile() {
  customerProfile = undefined; customerProfileRequest = null;
  // A signed-out browser must not show the previous account's wishlist to a
  // later account or guest. Guest-only public metadata remains independent.
  accountWishlist = undefined; syncWishButtons(); updateCounts(); renderWishPage();
}
function syncWishButtons() { const codes = new Set(getWish().map((w) => w.code)); for (const b of $$('[data-wish]')) { const on = codes.has(b.dataset.wish!); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); } }
async function toggleWish(code: string, data: Mini | null) {
  const profile = customerProfile === undefined ? await loadCustomerProfile() : customerProfile;
  let w = getWish();
  if (w.some((x) => x.code === code)) { w = w.filter((x) => x.code !== code); toast('Removed from wishlist'); }
  else if (data) { w.unshift(data); toast(`${I.check} Saved to wishlist · <a href="/wishlist">View</a>`); if (!reduced) navigator.vibrate?.(10); }
  w = w.slice(0, 100); if (!profile) store.set('bj_wish', w); syncWishButtons(); updateCounts(); renderWishPage();
  if (profile) {
    const synced = await updateCustomerProfile({ wishlist_codes: w.map((item) => item.code) });
    if (!synced) toast('Saved here, but account sync needs a refresh.', 4200);
  }
}
function miniCard(p: Mini, opts: { wish?: boolean } = {}) {
  return `<article class="card" data-product="${esc(JSON.stringify(p))}"><a class="card-media" href="/p/${esc(p.slug)}"><img class="img-a" src="${esc(p.image)}" alt="${esc(p.name)}" width="480" height="480" loading="lazy"></a>${opts.wish ? `<button class="wish on" type="button" data-wish="${esc(p.code)}" aria-label="Remove from wishlist" aria-pressed="true">${ICON('<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z"/>')}</button>` : ''}<div class="card-body"><p class="card-cat"><span class="code">${esc(p.code)}</span></p><h3 class="card-title"><a href="/p/${esc(p.slug)}">${esc(p.name)}</a></h3><div class="price"><span class="now">${inr(p.price)}</span>${p.mrp > p.price ? `<s>${inr(p.mrp)}</s>` : ''}</div><a class="btn btn-soft btn-block" href="/p/${esc(p.slug)}">View</a></div></article>`;
}
function renderWishPage() {
  const el = $('[data-wish-page]'); if (!el) return;
  const w = getWish();
  el.innerHTML = w.length ? `<div class="grid">${w.map((p) => miniCard(p, { wish: true })).join('')}</div>` : `<div class="empty"><p class="h3">No saved designs yet</p><p>Tap the heart on any piece to save it here.</p><a class="btn" href="/shop">Explore jewellery</a></div>`;
}

// ---------- search overlay ----------
const sInput = $<HTMLInputElement>('[data-search-input]'), sRes = $('[data-search-res]');
if (sInput && sRes) {
  const initial = sRes.innerHTML; let ctl: AbortController | null = null; let t = 0;
  sInput.addEventListener('input', () => {
    clearTimeout(t);
    const q = sInput.value.trim();
    if (q.length < 2) { sRes.innerHTML = initial; return; }
    t = window.setTimeout(async () => {
      ctl?.abort(); ctl = new AbortController();
      try {
        const r = await fetch(`/api/search?q=${encodeURIComponent(q)}`, { signal: ctl.signal });
        const j = (await r.json()) as { items: { code: string; name: string; slug: string; price: number; images: { url: string }[]; category_name: string }[] };
        sRes.innerHTML = j.items.length ? `<ul class="s-list">${j.items.map((p) => `<li><a href="/p/${esc(p.slug)}"><img src="${esc((p.images[0]?.url ?? '').replace(/-1000\.webp$/, '-480.webp'))}" alt="" width="56" height="56"><span><strong>${esc(p.name)}</strong><small>${esc(p.category_name)} · ${esc(p.code)}</small></span><em>${inr(p.price)}</em></a></li>`).join('')}</ul><a class="btn btn-ghost btn-block" href="/search?q=${encodeURIComponent(q)}">See all results</a>`
          : `<div class="empty"><p>No matches for “${esc(q)}”.</p><p><a href="https://wa.me/${BJ.wa}?text=${encodeURIComponent(`Hi! I'm looking for: ${q}`)}" target="_blank" rel="noopener">Ask us on WhatsApp</a> — we'll help you find it.</p></div>${initial}`;
      } catch { /* aborted */ }
    }, 220);
  });
}

// ---------- shop: filters + load more ----------
const ff = $<HTMLFormElement>('[data-filters]');
if (ff && canHover && matchMedia('(min-width: 1024px)').matches) ff.addEventListener('change', () => ff.requestSubmit());
document.addEventListener('click', async (ev) => {
  const a = (ev.target as HTMLElement).closest<HTMLAnchorElement>('[data-load-more]'); if (!a) return;
  ev.preventDefault(); a.classList.add('loading'); a.textContent = 'Loading…';
  try {
    const html = await (await fetch(a.href)).text();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const grid = $('.shop-layout .grid'); const more = $$('.shop-layout .grid .card', doc);
    more.forEach((c) => grid?.append(document.importNode(c, true)));
    const next = $<HTMLAnchorElement>('[data-load-more]', doc);
    const pager = $('.pager'); const np = $('.pager', doc);
    if (pager && np) pager.innerHTML = np.innerHTML; if (!next) pager?.remove();
    syncWishButtons();
    history.replaceState(null, '', a.href);
  } catch { location.href = a.href; }
});

// ---------- checkout ----------
type CheckoutDraftValue = string | boolean;
type CheckoutDraft = Record<string, CheckoutDraftValue>;
type PendingOrder = { order_no: string; total: number; lines: Priced['items']; cart_key: string; created_at: string; message: string; whatsapp_url: string };
const draftKey = 'bj_checkout_draft';
let volatilePending: PendingOrder | null = null;
function getPending(): PendingOrder | null {
  const old = sessionStore.get<Partial<PendingOrder> & { message?: unknown; whatsapp_url?: unknown; url?: unknown } | null>(pendingKey, null);
  if (!old || typeof old.order_no !== 'string') { sessionStore.remove(pendingKey); return null; }
  const safe: PendingOrder = {
    order_no: old.order_no,
    total: Number(old.total) || 0,
    lines: Array.isArray(old.lines) ? old.lines as Priced['items'] : [],
    cart_key: typeof old.cart_key === 'string' ? old.cart_key : '',
    created_at: typeof old.created_at === 'string' ? old.created_at : new Date().toISOString(),
    message: typeof old.message === 'string' ? old.message : '',
    whatsapp_url: typeof old.whatsapp_url === 'string' ? old.whatsapp_url : (typeof old.url === 'string' ? old.url : ''),
  };
  // Rewrite legacy objects immediately while retaining the complete receipt only in sessionStorage.
  sessionStore.set(pendingKey, safe);
  return safe;
}
const safeLines = (lines: Priced['items']) => lines.map((l) => ({ code: l.code, name: l.name, variant: l.variant, qty: l.qty, line_total: l.line_total }));
function saveSafeOrder(o: PendingOrder) {
  const orders = store.get<SafeOrder[]>(orderSummaryKey, []).filter((x) => x.order_no !== o.order_no);
  orders.unshift({ order_no: o.order_no, total: o.total, at: o.created_at, lines: safeLines(o.lines), cart_key: o.cart_key, pending: true });
  store.set(orderSummaryKey, orders.slice(0, 30));
}
function clearCartIfUnchanged(key: string) {
  if (key && cartKey() === key) { setCart([]); store.set('bj_coupon', ''); sessionStore.remove(draftKey); }
}
async function copyText(text: string) {
  try {
    if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true; }
    const ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.append(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); return ok;
  } catch { return false; }
}
function checkoutDraft(form: HTMLFormElement): CheckoutDraft {
  const draft: CheckoutDraft = {};
  for (const el of $$<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('[name]', form)) {
    if (!el.name) continue;
    if (el instanceof HTMLInputElement && el.type === 'radio') { if (el.checked) draft[el.name] = el.value; }
    else if (el instanceof HTMLInputElement && el.type === 'checkbox') draft[el.name] = el.checked;
    else draft[el.name] = el.value;
  }
  return draft;
}
function restoreCheckoutDraft(form: HTMLFormElement) {
  const draft = sessionStore.get<CheckoutDraft | null>(draftKey, null);
  if (!draft) return;
  for (const el of $$<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('[name]', form)) {
    const value = draft[el.name]; if (value === undefined) continue;
    if (el instanceof HTMLInputElement && el.type === 'radio') el.checked = String(value) === el.value;
    else if (el instanceof HTMLInputElement && el.type === 'checkbox') el.checked = value === true;
    else el.value = String(value);
  }
}
function saveCheckoutDraft(form: HTMLFormElement) { sessionStore.set(draftKey, checkoutDraft(form)); }
function receiptMessage(o: PendingOrder) { return o.message || `Hi! My order ID is ${o.order_no}.`; }
function receiptUrl(o: PendingOrder) {
  return /^https:\/\/wa\.me\/\d+(?:\?[^\s]*)?$/.test(o.whatsapp_url) ? o.whatsapp_url : `https://wa.me/${BJ.wa}?text=${encodeURIComponent(receiptMessage(o))}`;
}
function receiptSummary(o: PendingOrder) {
  return `<h2 class="h3">Your order</h2>${o.lines.map((l) => `<div class="sum-row"><span>${esc(l.name)} × ${l.qty}${l.variant ? ` <small>(${esc(l.variant)})</small>` : ''}</span><span>${inr(Number(l.line_total) || 0)}</span></div>`).join('')}<div class="sum-row total"><span>Total</span><strong>${inr(o.total)}</strong></div>`;
}
function receiptMarkup(o: PendingOrder) {
  const msg = receiptMessage(o);
  return `<div class="success-mark">${I.check}</div><p class="eyebrow">Order ${esc(o.order_no)}</p><h1 class="h1">Your order request is ready</h1><p class="lead">Nothing is confirmed yet. Review the order message, then choose Open WhatsApp when you are ready to send it.</p><ol class="next-steps"><li><strong>Review the order message</strong> below.</li><li><strong>Choose Open WhatsApp</strong> when you are ready to send it.</li><li><strong>Wait for our payment instructions</strong> before paying by UPI.</li><li><strong>Share the payment screenshot</strong> when we ask for it.</li></ol><div class="success-actions"><a class="btn btn-lg btn-wa" data-wa-again href="${esc(receiptUrl(o))}" target="_blank" rel="noopener">Open WhatsApp</a><button class="btn btn-ghost" type="button" data-copy-msg>${ICON('<path d="M8 8h10v12H8zM6 16H4V4h10v2"/>')} Copy order message</button></div><section class="co-summary" data-order-summary>${receiptSummary(o)}</section><details class="receipt-message" data-copy-fallback><summary>View order message</summary><textarea readonly aria-label="Order message">${esc(msg)}</textarea></details>`;
}
function bindReceipt(root: ParentNode, o: PendingOrder) {
  const wa = root.querySelector<HTMLAnchorElement>('[data-wa-again]');
  const copy = root.querySelector<HTMLButtonElement>('[data-copy-msg]');
  let fallback = root.querySelector<HTMLDetailsElement>('[data-copy-fallback]');
  if (!fallback && o.message) {
    fallback = document.createElement('details'); fallback.className = 'receipt-message'; fallback.dataset.copyFallback = '';
    fallback.innerHTML = '<summary>View order message</summary><textarea readonly aria-label="Order message"></textarea>';
    const textarea = fallback.querySelector('textarea'); if (textarea) textarea.value = o.message;
    const summary = root.querySelector('[data-order-summary]'); summary?.after(fallback);
  }
  if (wa) { wa.href = receiptUrl(o); wa.addEventListener('click', () => clearCartIfUnchanged(o.cart_key)); }
  copy?.addEventListener('click', async () => {
    if (await copyText(receiptMessage(o))) { clearCartIfUnchanged(o.cart_key); toast('Order message copied — paste it in WhatsApp'); }
    else { const fallback = root.querySelector<HTMLDetailsElement>('[data-copy-fallback]'); if (fallback) fallback.open = true; toast('Copy was blocked — use the order message shown below'); }
  });
}
function renderClientReceipt(o: PendingOrder) {
  const root = co?.closest<HTMLElement>('.wrap'); if (!root) return;
  root.className = 'wrap narrow success'; root.setAttribute('data-success', o.order_no); root.innerHTML = receiptMarkup(o); bindReceipt(root, o);
}
const co = $<HTMLFormElement>('[data-checkout]');
if (co) {
  // Contact and delivery fields are a short-lived per-tab convenience only.
  restoreCheckoutDraft(co);
  renderCheckoutSummary();
  const profileUse = $<HTMLInputElement>('[data-profile-use]', co);
  const profileSave = $<HTMLInputElement>('[data-profile-save]', co);
  const profileNote = $('[data-profile-note]', co);
  const fillSavedAddress = (address: SavedAddress) => {
    for (const [name, value] of Object.entries(address)) {
      if (name === 'type') { const radio = $<HTMLInputElement>(`input[name="type"][value="${value}"]`, co); if (radio) radio.checked = true; }
      else { const input = co.elements.namedItem(name) as HTMLInputElement | null; if (input) input.value = value; }
    }
  };
  const requireProfileForOption = async (input: HTMLInputElement) => {
    if (!input.checked) return null;
    const profile = await loadCustomerProfile();
    if (!profile) {
      input.checked = false;
      if (profileNote) profileNote.textContent = 'Sign in from Account to use these options. Guest checkout is unchanged.';
      toast('Sign in from Account before using saved address options.');
      return null;
    }
    if (profileNote) profileNote.textContent = profile.address ? 'Your account is ready for saved address benefits.' : 'Your address will be saved only when you choose Save this address.';
    return profile;
  };
  profileUse?.addEventListener('change', async () => {
    const profile = await requireProfileForOption(profileUse);
    if (profileUse.checked && profile?.address) fillSavedAddress(profile.address);
    else if (profileUse.checked && profileNote) profileNote.textContent = 'No saved address yet — complete the form, then choose Save this address.';
  });
  profileSave?.addEventListener('change', () => { void requireProfileForOption(profileSave); });
  const pin = co.elements.namedItem('pin') as HTMLInputElement; const hint = $('[data-pin-hint]');
  pin.addEventListener('input', async () => {
    pin.value = pin.value.replace(/\D/g, '').slice(0, 6);
    if (pin.value.length !== 6) { if (hint) hint.textContent = ''; return; }
    if (hint) hint.textContent = 'Looking up…';
    try {
      const r = await fetch(`/api/pin/${pin.value}`); const j = await r.json();
      if (r.ok) { (co.elements.namedItem('city') as HTMLInputElement).value ||= j.city; const sel = co.elements.namedItem('state') as HTMLSelectElement; const opt = Array.from(sel.options).find((o) => o.value.toLowerCase() === String(j.state).toLowerCase()); if (opt) sel.value = opt.value; if (hint) hint.textContent = `${j.city}, ${j.state}`; }
      else if (hint) hint.textContent = 'Please check the PIN code';
    } catch { if (hint) hint.textContent = ''; }
  });
  for (const n of ['phone', 'alt_phone']) { const el = co.elements.namedItem(n) as HTMLInputElement; el.addEventListener('input', () => { el.value = el.value.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '').slice(0, 10); }); }
  const gift = $<HTMLInputElement>('[data-gift-toggle]'); const giftMessage = $('[data-gift-msg]');
  if (giftMessage && gift) giftMessage.hidden = !gift.checked;
  gift?.addEventListener('change', () => { if (giftMessage) giftMessage.hidden = !gift.checked; saveCheckoutDraft(co); });
  co.addEventListener('input', () => saveCheckoutDraft(co)); co.addEventListener('change', () => saveCheckoutDraft(co));
  co.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    for (const el of $$<HTMLInputElement>('input, select, textarea', co)) el.closest('.field')?.classList.toggle('err', !el.checkValidity());
    const bad = $$<HTMLInputElement>('input, select, textarea', co).find((el) => !el.checkValidity());
    if (bad) { bad.focus(); bad.scrollIntoView({ block: 'center' }); toast('Please complete the highlighted fields'); return; }
    const snapshot = getCart(); const snapshotKey = cartKey(snapshot);
    if (!snapshot.length) { toast('Your bag is empty. Please add an item first.'); return; }
    const existing = getPending();
    if (existing && existing.cart_key === snapshotKey) { location.href = `/order/${existing.order_no}`; return; }
    const fd = new FormData(co); const g = (k: string) => String(fd.get(k) ?? '').trim();
    const body = {
      items: snapshot.map((i) => ({ code: i.code, qty: i.qty, variant: i.variant })), coupon: couponString(store.get('bj_coupon', '')), expected_total: lastPriced && cartKey() === snapshotKey ? lastPriced.total : undefined,
      customer: { name: g('name'), phone: g('phone'), alt_phone: g('alt_phone'), email: g('email') },
      address: { line1: g('line1'), line2: g('line2'), landmark: g('landmark'), pin: g('pin'), city: g('city'), state: g('state'), type: g('type') || 'Home', notes: g('notes'), gift_wrap: !!fd.get('gift_wrap'), gift_message: g('gift_message') },
    };
    const btn = $<HTMLButtonElement>('[data-place]')!; btn.disabled = true; const old = btn.innerHTML; btn.innerHTML = 'Preparing your order…';
    try {
      const r = await fetch('/api/orders', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const j = await r.json();
      if (!r.ok) { toast(esc(j.error || 'Could not place order'), 4500); btn.disabled = false; btn.innerHTML = old; return; }
      if (fd.get('save_address')) {
        const profile = await loadCustomerProfile();
        if (profile) await updateCustomerProfile({ address: { line1: body.address.line1, line2: body.address.line2, landmark: body.address.landmark, pin: body.address.pin, city: body.address.city, state: body.address.state, type: body.address.type as 'Home' | 'Work' } });
      }
      const pricedLines = lastPriced && cartKey() === snapshotKey ? lastPriced.items : snapshot.map((i) => ({ ...i, line_total: i.price * i.qty }));
      // The complete receipt remains in this tab's session only; safe order history has no customer fields.
      const pending: PendingOrder = { order_no: j.order_no, total: Number(j.total) || lastPriced?.total || 0, lines: pricedLines, cart_key: snapshotKey, created_at: new Date().toISOString(), message: typeof j.message === 'string' ? j.message : '', whatsapp_url: typeof j.whatsapp_url === 'string' ? j.whatsapp_url : '' };
      const stored = sessionStore.set(pendingKey, pending); saveSafeOrder(pending); sessionStore.remove(draftKey);
      if (!stored) { volatilePending = pending; renderClientReceipt(pending); return; }
      location.href = `/order/${encodeURIComponent(j.order_no)}`;
    } catch { toast('Network problem — please try again.'); btn.disabled = false; btn.innerHTML = old; }
  });
}

// ---------- order success ----------
const succ = $('[data-success]');
if (succ) {
  const no = succ.dataset.success!;
  const pending = getPending();
  let o: PendingOrder | null = pending?.order_no === no ? pending : null;
  const safe = store.get<SafeOrder[]>(orderSummaryKey, []).find((x) => x.order_no === no);
  if (!o && safe) o = { order_no: no, total: safe.total, cart_key: safe.cart_key || '', created_at: safe.at, lines: safe.lines as Priced['items'], message: '', whatsapp_url: '' };
  if (o) {
    bindReceipt(succ, o);
    const sum = succ.querySelector('[data-order-summary]'); if (sum && o.lines.length) sum.innerHTML = receiptSummary(o);
  }
}

// ---------- track / account ----------
const tr = $('[data-track]');
if (tr) {
  tr.innerHTML = `<form class="track-form" data-track-form><input name="no" placeholder="LJ-YYMMDD-1234" required pattern="LJ-[0-9]{6}-[0-9]{4}" autocapitalize="characters" aria-label="Order ID"><input name="phone" placeholder="10-digit mobile" pattern="[6-9][0-9]{9}" inputmode="tel" autocomplete="tel" aria-label="Phone used at checkout"><button class="btn" type="submit">Track</button></form><div data-track-out></div>`;
  const last = store.get<SafeOrder[]>(orderSummaryKey, [])[0]; if (last) ($('input', tr) as HTMLInputElement).value = last.order_no;
  $('[data-track-form]')!.addEventListener('submit', async (ev) => {
    ev.preventDefault(); const fd = new FormData(ev.target as HTMLFormElement); const no = String(fd.get('no')).trim().toUpperCase(); const phone = String(fd.get('phone') ?? '').replace(/\D/g, ''); const out = $('[data-track-out]')!;
    const r = await fetch('/api/orders/track', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ order_no: no, ...(phone ? { phone } : {}) }) });
    if (!r.ok) { out.innerHTML = '<p class="warn">We couldn\'t find that order. Please check the ID or message us on WhatsApp.</p>'; return; }
    const j = await r.json(); const steps = ['Pending', 'Paid', 'Packed', 'Shipped', 'Delivered']; const at = steps.indexOf(j.status);
    out.innerHTML = `<div class="track-card"><p class="eyebrow">Order ${esc(j.order_no)}</p><h2 class="h3">${esc(j.status === 'Pending' ? 'Awaiting payment confirmation' : j.status)}</h2>${j.status === 'Cancelled' ? '' : `<ol class="steps">${steps.map((s, i) => `<li class="${i < at ? 'done' : i === at ? 'on' : ''}">${s}</li>`).join('')}</ol>`}${j.tracking ? `<p>Tracking: <strong>${esc(j.tracking)}</strong></p>` : ''}</div>`;
  });
}
const acc = $('[data-account]');
if (acc) {
  const orders = store.get<SafeOrder[]>(orderSummaryKey, []);
  acc.innerHTML = `<div class="acc-grid">
    <section class="co-sec"><h2 class="h3">Orders on this device</h2>${orders.length ? `<ul class="order-list">${orders.map((o) => `<li><a href="/track"><strong>${esc(o.order_no)}</strong><span>${new Date(o.at).toLocaleDateString('en-IN')} · ${inr(o.total)}</span></a></li>`).join('')}</ul>` : '<p>No orders yet.</p>'}<a class="btn btn-ghost" href="/track">Track an order</a></section>
    <section class="co-sec"><h2 class="h3">Saved</h2><p>${getWish().length} designs in your wishlist.</p><a class="btn btn-ghost" href="/wishlist">Open wishlist</a></section>
    <section class="co-sec" data-gsi-box><h2 class="h3">Optional account benefits</h2><p>Guest checkout is ready without an account. Sign in only when you want saved address and cross-device wishlist benefits.</p></section>
  </div>`;
  const gcid = acc.dataset.gcid;
  const box = $('[data-gsi-box]')!;
  const renderSignedIn = async (profile: CustomerProfile) => {
    const address = profile.address;
    box.innerHTML = `<h2 class="h3">Hi, ${esc(profile.user.name || profile.user.email)}</h2><p>Signed-in benefits are active for this account.</p>${address ? `<div class="saved-address"><strong>Saved ${esc(address.type.toLowerCase())} address</strong><p>${esc(address.line1)}${address.landmark ? `, ${esc(address.landmark)}` : ''}<br>${esc(address.line2)}, ${esc(address.city)} · ${esc(address.pin)}<br>${esc(address.state)}</p><button class="btn btn-ghost" type="button" data-profile-forget>Forget saved address</button></div>` : '<p class="hint">No address is saved yet. You can opt in during checkout.</p>'}<button class="btn btn-ghost" type="button" data-logout>Sign out</button>`;
    const forget = $('[data-profile-forget]', box);
    forget?.addEventListener('click', async () => {
      const next = await updateCustomerProfile({ address: null });
      if (next) { toast('Saved address forgotten.'); await renderSignedIn(next); }
      else toast('Could not forget the saved address. Please try again.');
    });
    try {
      const r = await fetch('/api/auth/me', { credentials: 'include', headers: { accept: 'application/json' } });
      const j = await r.json();
      const orderSection = $('section', acc);
      if (j.user && orderSection) {
        const serverOrders = Array.isArray(j.orders) ? j.orders : [];
        orderSection.innerHTML = `<h2 class="h3">Your orders</h2>${serverOrders.length ? `<ul class="order-list">${serverOrders.map((o: { order_no: string; total: number; status: string }) => `<li><a href="/track"><strong>${esc(o.order_no)}</strong><span>${esc(o.status)} · ${inr(Number(o.total) || 0)}</span></a></li>`).join('')}</ul>` : '<p>No orders on this account yet.</p>'}<a class="btn btn-ghost" href="/track">Track an order</a>`;
      }
    } catch { /* local account shell remains useful if the secondary order read fails */ }
  };
  void loadCustomerProfile().then((profile) => {
    if (profile) { void renderSignedIn(profile); return; }
    if (!gcid) {
      box.innerHTML = '<h2 class="h3">Optional account benefits</h2><p>Google sign-in is not configured for this storefront yet. Guest checkout, local order summaries and local wishlist remain available.</p>';
      return;
    }
    box.innerHTML = '<h2 class="h3">Sign in</h2><p>Sign in to see your orders on any device.</p><div id="gsi"></div>';
    const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
    s.onload = () => { window.google.accounts.id.initialize({ client_id: gcid, callback: async (r: { credential: string }) => { const x = await fetch('/api/auth/google', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ credential: r.credential }) }); if (x.ok) location.reload(); else toast('Sign-in failed'); } }); window.google.accounts.id.renderButton($('#gsi'), { theme: 'outline', size: 'large', shape: 'pill' }); };
    document.head.append(s);
  });
  document.addEventListener('click', (ev) => {
    if ((ev.target as HTMLElement).closest('[data-logout]')) fetch('/api/auth/logout', { method: 'POST', credentials: 'include' }).then(() => { clearCustomerProfile(); location.reload(); });
  });
}

// ---------- popup + floating chip ----------
const pop = $<HTMLDialogElement>('dialog[data-popup]');
if (pop && !/^\/(checkout|order)/.test(location.pathname)) {
  const key = `bj_pop_${pop.dataset.popup}`; const last = Number(store.get(key, 0));
  if (Date.now() - last > 3 * 864e5) setTimeout(() => { if (!openEl && typeof pop.showModal === 'function') { pop.showModal(); store.set(key, Date.now()); } }, 9000);
  pop.addEventListener('click', (ev) => { if (ev.target === pop) pop.close(); });
}
const fl = $('[data-float]');
if (fl) { if (sessionStore.get('bj_float_x', false)) fl.remove(); else { setTimeout(() => fl.classList.add('show'), 2500); $('[data-float-close]', fl)?.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); fl.remove(); sessionStore.set('bj_float_x', true); }); } }

console.log('%cLavindia Jewellery', 'font:600 20px Georgia;color:#B0126F', '\n© All rights reserved. Design, images and code are proprietary. Developed by Syed.');

// ---------- init ----------
updateCounts(); syncWishButtons(); renderCartPage(); renderWishPage();
if (location.pathname === '/wishlist') void loadCustomerProfile();
addEventListener('storage', () => { updateCounts(); syncWishButtons(); });
addEventListener('pageshow', (ev) => { if ((ev as PageTransitionEvent).persisted) { updateCounts(); syncWishButtons(); } });
export {};
