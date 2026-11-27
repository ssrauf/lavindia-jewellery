/**
 * Pricing, coupons & WhatsApp checkout message — pure functions (unit-tested).
 * © Lavindia Jewellery. All rights reserved. Developed by Syed.
 */
export interface PriceLineInput { code: string; qty: number; variant: string }
export interface CatalogItem { code: string; name: string; price: number; stock: number; category_id: number; parent_category_id: number | null; image: string; status_ok: boolean }
export interface Line { code: string; name: string; variant: string; qty: number; price: number; line_total: number; image: string }
export interface CouponRow {
  code: string; type: 'percent' | 'flat'; value: number; min_cart: number; max_discount: number;
  scope_categories: number[]; scope_products: string[]; starts_at: string | null; ends_at: string | null;
  usage_limit: number; used_count: number; first_order_only: number; is_active: number;
}
export interface ShippingRules { flat_fee: number; free_over: number }

export function buildLines(input: PriceLineInput[], catalog: Map<string, CatalogItem>) {
  const lines: Line[] = [];
  const warnings: string[] = [];
  for (const it of input) {
    const p = catalog.get(it.code);
    if (!p || !p.status_ok) { warnings.push(`${it.code} is no longer available and was removed.`); continue; }
    let qty = Math.max(1, Math.min(10, Math.floor(it.qty || 1)));
    if (p.stock <= 0) { warnings.push(`${p.name} is out of stock.`); continue; }
    if (qty > p.stock) { qty = p.stock; warnings.push(`Only ${p.stock} left of ${p.name}; quantity adjusted.`); }
    lines.push({ code: p.code, name: p.name, variant: (it.variant || '').slice(0, 80), qty, price: p.price, line_total: p.price * qty, image: p.image });
  }
  return { lines, warnings };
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

/** Builds wa.me URL; falls back to compact message when the URL would be too long. */
export function whatsappUrl(number: string, o: OrderMsgInput) {
  const digits = number.replace(/\D/g, '');
  let msg = buildWhatsAppMessage(o, false);
  let url = `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`;
  if (url.length > 3800) { msg = buildWhatsAppMessage(o, true); url = `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`; }
  return { url, message: msg };
}
