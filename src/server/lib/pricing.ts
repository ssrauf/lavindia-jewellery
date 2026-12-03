/**
 * Pricing, coupons & WhatsApp checkout message — pure functions (unit-tested).
 * © Lavindia Jewellery. All rights reserved. Developed by Syed.
 */
export interface PriceLineInput { code: string; qty: number; variant: string }
export interface VariantDefinition { name: string; options: string[] }
export interface CatalogItem {
  code: string; name: string; price: number; stock: number; category_id: number; parent_category_id: number | null;
  image: string; status_ok: boolean; variants?: VariantDefinition[]
}
export interface Line { code: string; name: string; variant: string; qty: number; price: number; line_total: number; image: string }
export interface CouponRow {
  code: string; type: 'percent' | 'flat'; value: number; min_cart: number; max_discount: number;
  scope_categories: number[]; scope_products: string[]; starts_at: string | null; ends_at: string | null;
  usage_limit: number; used_count: number; first_order_only: number; stackable?: number; is_active: number;
}
export interface ShippingRules { flat_fee: number; free_over: number }

function requestedQty(qty: number): number {
  return Math.max(1, Math.min(10, Math.floor(qty || 1)));
}

/** Validate the storefront's `Name: option, Name: option` variant encoding. */
export function validateVariantSelection(selection: string, definitions?: VariantDefinition[]): string | null {
  // Tests and older callers may not have loaded variants. The route always loads
  // them, so an explicitly empty definition list still rejects a non-empty value.
  if (!definitions) return null;
  const value = selection.trim();
  if (!definitions.length) return value ? 'This product has no selectable variants.' : null;
  if (!value) return 'Please choose all product options.';
  const chosen = new Map<string, string>();
  for (const part of value.split(',').map((x) => x.trim()).filter(Boolean)) {
    const colon = part.indexOf(':');
    if (colon <= 0) return 'Invalid product option.';
    const name = part.slice(0, colon).trim();
    const option = part.slice(colon + 1).trim();
    if (!name || !option || chosen.has(name)) return 'Invalid product option.';
    chosen.set(name, option);
  }
  if (chosen.size !== definitions.length) return 'Please choose all product options.';
  for (const d of definitions) {
    const option = chosen.get(d.name);
    if (!option || !d.options.includes(option)) return `Invalid option for ${d.name}.`;
  }
  return null;
}

/**
 * Price from the live catalogue. In non-strict mode this preserves the cart
 * preview's quantity adjustment; strict mode is used by order creation and
 * rejects every unavailable/over-stock/invalid-variant input instead.
 */
export function buildLines(input: PriceLineInput[], catalog: Map<string, CatalogItem>, options: { strict?: boolean } = {}) {
  const strict = !!options.strict;
  const lines: Line[] = [];
  const warnings: string[] = [];
  const errors: string[] = [];
  const byCode = new Map<string, PriceLineInput[]>();
  for (const it of input) {
    const list = byCode.get(it.code) ?? [];
    list.push(it);
    byCode.set(it.code, list);
  }

  for (const [code, entries] of byCode) {
    const p = catalog.get(code);
    if (!p || !p.status_ok) {
      const message = `${code} is no longer available.`;
      if (strict) errors.push(message); else warnings.push(`${message} It was removed.`);
      continue;
    }
    const variantError = entries.map((it) => validateVariantSelection(it.variant || '', p.variants)).find(Boolean);
    if (variantError) {
      if (strict) errors.push(`${p.name}: ${variantError}`);
      else warnings.push(`${p.name} has an invalid option and was removed.`);
      continue;
    }
    const totalRequested = entries.reduce((sum, it) => sum + requestedQty(it.qty), 0);
    if (p.stock <= 0) {
      const message = `${p.name} is out of stock.`;
      if (strict) errors.push(message); else warnings.push(message);
      continue;
    }
    if (totalRequested > p.stock && strict) {
      errors.push(`Only ${p.stock} of ${p.name} remain; please update your bag.`);
      continue;
    }
    const available = Math.min(totalRequested, p.stock);
    let remaining = available;
    if (totalRequested > p.stock) warnings.push(`Only ${p.stock} left of ${p.name}; quantity adjusted.`);
    for (const it of entries) {
      const qty = Math.min(requestedQty(it.qty), remaining);
      remaining -= qty;
      if (qty <= 0) continue;
      lines.push({ code: p.code, name: p.name, variant: (it.variant || '').slice(0, 80), qty, price: p.price, line_total: p.price * qty, image: p.image });
    }
  }
  return { lines, warnings, errors };
}

export function couponDiscount(c: CouponRow | null, lines: Line[], catalog: Map<string, CatalogItem>, now: Date, isFirstOrder: boolean): { discount: number; ok: boolean; message: string } {
  if (!c) return { discount: 0, ok: false, message: 'Invalid coupon code.' };
  if (!c.is_active) return { discount: 0, ok: false, message: 'This coupon is not active.' };
  if (c.starts_at && new Date(c.starts_at) > now) return { discount: 0, ok: false, message: 'This coupon is not active yet.' };
  if (c.ends_at && new Date(c.ends_at) < now) return { discount: 0, ok: false, message: 'This coupon has expired.' };
  if (c.usage_limit > 0 && c.used_count >= c.usage_limit) return { discount: 0, ok: false, message: 'This coupon has reached its usage limit.' };
  if (c.first_order_only && !isFirstOrder) return { discount: 0, ok: false, message: 'This coupon is valid on your first order only.' };
  const scoped = lines.filter((l) => {
    const p = catalog.get(l.code);
    if (!p) return false;
    const catOk = !c.scope_categories.length || c.scope_categories.includes(p.category_id) || (p.parent_category_id != null && c.scope_categories.includes(p.parent_category_id));
    const prodOk = !c.scope_products.length || c.scope_products.includes(p.code);
    return catOk && prodOk;
  });
  const base = scoped.reduce((s, l) => s + l.line_total, 0);
  if (!base) return { discount: 0, ok: false, message: 'This coupon does not apply to items in your bag.' };
  const subtotal = lines.reduce((s, l) => s + l.line_total, 0);
  if (subtotal < c.min_cart) return { discount: 0, ok: false, message: `Add items worth ₹${(c.min_cart - subtotal).toLocaleString('en-IN')} more to use this coupon.` };
  let d = c.type === 'percent' ? Math.round((base * Math.min(c.value, 90)) / 100) : Math.min(c.value, base);
  if (c.max_discount > 0) d = Math.min(d, c.max_discount);
  return { discount: Math.max(0, d), ok: true, message: `Coupon ${c.code} applied — you save ₹${d.toLocaleString('en-IN')}.` };
}

export interface CouponApplication { code: string; discount: number; ok: boolean; message: string }

/** Evaluate all requested coupons without allowing discounts to exceed subtotal. */
export function applyCoupons(coupons: CouponRow[], lines: Line[], catalog: Map<string, CatalogItem>, now: Date, isFirstOrder: boolean) {
  const applications: CouponApplication[] = [];
  if (coupons.length > 1 && coupons.some((c) => c.stackable !== 1)) {
    return { discount: 0, ok: false, message: 'These coupons cannot be combined.', applications };
  }
  const subtotal = lines.reduce((s, l) => s + l.line_total, 0);
  let discount = 0;
  for (const coupon of coupons) {
    const result = couponDiscount(coupon, lines, catalog, now, isFirstOrder);
    const remaining = Math.max(0, subtotal - discount);
    const applied = result.ok ? Math.min(result.discount, remaining) : 0;
    applications.push({ code: coupon.code, discount: applied, ok: result.ok, message: result.message });
    if (!result.ok) return { discount: 0, ok: false, message: result.message, applications };
    discount += applied;
  }
  return { discount, ok: true, message: applications.map((x) => x.message).join(' '), applications };
}

export function shippingFor(subtotalAfterDiscount: number, rules: ShippingRules, hasItems: boolean) {
  if (!hasItems) return 0;
  return rules.free_over > 0 && subtotalAfterDiscount >= rules.free_over ? 0 : Math.max(0, rules.flat_fee);
}

export function orderNumber(now: Date, rand4: string) {
  const ist = new Date(now.getTime() + 5.5 * 3600 * 1000);
  const y = String(ist.getUTCFullYear()).slice(2);
  const m = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const d = String(ist.getUTCDate()).padStart(2, '0');
  return `LJ-${y}${m}${d}-${rand4}`;
}

const r = (n: number) => '₹' + n.toLocaleString('en-IN');

export interface OrderMsgInput {
  brand: string; order_no: string; lines: Line[]; subtotal: number; discount: number; shipping: number; total: number; coupon: string;
  customer: { name: string; phone: string; alt_phone?: string; email?: string };
  address: { line1: string; line2: string; landmark?: string; pin: string; city: string; state: string; type: string; notes?: string; gift_wrap?: boolean; gift_message?: string };
  origin: string;
}

export function buildWhatsAppMessage(o: OrderMsgInput, compact = false): string {
  const L: string[] = [];
  L.push(`🛍️ *New Order — ${o.brand}*`);
  L.push(`Order ID: *${o.order_no}*`);
  L.push('');
  o.lines.forEach((l, i) => {
    if (compact) L.push(`${i + 1}. ${l.code} × ${l.qty} = ${r(l.line_total)}`);
    else {
      L.push(`${i + 1}. *${l.name}*`);
      L.push(`   Code: ${l.code}${l.variant ? ` | ${l.variant}` : ''}`);
      L.push(`   Qty: ${l.qty} × ${r(l.price)} = ${r(l.line_total)}`);
    }
  });
  L.push('');
  L.push(`Subtotal: ${r(o.subtotal)}`);
  if (o.discount) L.push(`Discount${o.coupon ? ` (${o.coupon})` : ''}: −${r(o.discount)}`);
  L.push(`Shipping: ${o.shipping ? r(o.shipping) : 'FREE'}`);
  L.push(`*Total payable: ${r(o.total)}*`);
  L.push('');
  L.push('👤 *Customer*');
  L.push(`${o.customer.name} | +91 ${o.customer.phone}${o.customer.alt_phone ? ` / +91 ${o.customer.alt_phone}` : ''}`);
  if (o.customer.email) L.push(o.customer.email);
  L.push('');
  L.push(`📦 *Delivery address (${o.address.type})*`);
  L.push(o.address.line1);
  L.push(o.address.line2);
  if (o.address.landmark) L.push(`Landmark: ${o.address.landmark}`);
  L.push(`${o.address.city}, ${o.address.state} — ${o.address.pin}`);
  if (o.address.notes) L.push(`Notes: ${o.address.notes}`);
  if (o.address.gift_wrap) L.push(`🎁 Gift wrap: Yes${o.address.gift_message ? ` — "${o.address.gift_message}"` : ''}`);
  L.push('');
  L.push('💳 Payment: UPI — please share the QR code to complete payment.');
  if (!compact) L.push(`Track: ${o.origin}/order/${o.order_no}`);
  return L.join('\n');
}

/** Builds a wa.me URL while always returning the complete message for Copy. */
export function whatsappUrl(number: string, o: OrderMsgInput) {
  const digits = number.replace(/\D/g, '');
  const message = buildWhatsAppMessage(o, false);
  const makeUrl = (text: string) => `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
  let urlMessage = buildWhatsAppMessage(o, true);
  let url = makeUrl(urlMessage);
  if (url.length > 3800) {
    // Compact item lines normally fit at the schema maximum. On pathological
    // future input, trim optional handoff-only lines; Copy still has `message`.
    urlMessage = urlMessage.split('\n').filter((line) => !/^Track:|^Notes:|^🎁 Gift wrap:/.test(line)).join('\n');
    url = makeUrl(urlMessage);
  }
  if (url.length > 3800) {
    // Keep identity, quantity, total, customer, and the complete address in
    // the URL fallback. The full itemised message remains available to Copy.
    const a = o.address;
    urlMessage = [
      `Order ID: *${o.order_no}*`,
      ...o.lines.map((l, i) => `${i + 1}. ${l.code} × ${l.qty}`),
      `Total payable: ${r(o.total)}`,
      `${o.customer.name} | +91 ${o.customer.phone}`,
      a.line1, a.line2, a.landmark ? `Landmark: ${a.landmark}` : '', `${a.city}, ${a.state} — ${a.pin}`,
    ].filter(Boolean).join('\n');
    url = makeUrl(urlMessage);
  }
  while (url.length > 3800 && urlMessage.length) {
    urlMessage = urlMessage.slice(0, Math.max(1, Math.floor(urlMessage.length * 0.8)));
    url = makeUrl(urlMessage);
  }
  return { url, message };
}
