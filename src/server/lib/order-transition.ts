type OrderStatus = 'Pending' | 'Paid' | 'Packed' | 'Shipped' | 'Delivered' | 'Cancelled';

type OrderRow = {
  id: number;
  order_no: string;
  status: OrderStatus;
  items: string;
  notes: string;
  tracking: string;
};

type Item = { code?: unknown; qty?: unknown };
type Quantity = { code: string; qty: number };

type TransitionErrorCode =
  | 'NOT_FOUND'
  | 'INVALID_ITEMS'
  | 'MISSING_SKU'
  | 'INSUFFICIENT_STOCK'
  | 'INVALID_TRANSITION'
  | 'CONFLICT';

export type OrderTransitionInput = {
  id: number;
  status?: OrderStatus;
  notes?: string;
  tracking?: string;
  now?: string;
};

export type OrderTransitionResult =
  | {
      ok: true;
      changed: boolean;
      previousStatus: OrderStatus;
      status: OrderStatus;
      changedFields: string[];
      order: OrderRow;
    }
  | {
      ok: false;
      code: TransitionErrorCode;
      message: string;
      status?: OrderStatus;
      order?: OrderRow;
    };

const COMMITTED: ReadonlySet<OrderStatus> = new Set(['Paid', 'Packed', 'Shipped', 'Delivered']);
const NEXT: Partial<Record<OrderStatus, OrderStatus>> = {
  Pending: 'Paid',
  Paid: 'Packed',
  Packed: 'Shipped',
  Shipped: 'Delivered',
};

const nowIso = () => new Date().toISOString();

function parseJSON<T>(value: unknown, fallback: T): T {
  if (typeof value !== 'string' || !value) return fallback;
  try { return JSON.parse(value) as T; } catch { return fallback; }
}

function isOrderStatus(value: unknown): value is OrderStatus {
  return typeof value === 'string' && ['Pending', 'Paid', 'Packed', 'Shipped', 'Delivered', 'Cancelled'].includes(value);
}

function parseQuantities(raw: unknown): Quantity[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const quantities = new Map<string, number>();
  for (const value of raw as Item[]) {
    const code = typeof value?.code === 'string' ? value.code.trim() : '';
    const qty = typeof value?.qty === 'number' && Number.isSafeInteger(value.qty) ? value.qty : Number(value?.qty);
    if (!/^JW-\d{5}$/.test(code) || !Number.isSafeInteger(qty) || qty <= 0 || qty > 1_000_000) return null;
    quantities.set(code, (quantities.get(code) ?? 0) + qty);
  }
  return [...quantities].map(([code, qty]) => ({ code, qty }));
}

function cleanText(value: string): string {
  // Notes and tracking are rendered elsewhere; strip invisible control characters before storage.
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
}

function placeholders(count: number): string {
  return Array.from({ length: count }, () => '?').join(',');
}

function productCodeList(quantities: Quantity[]): string {
  return placeholders(quantities.length);
}

async function readOrder(db: D1Database, id: number): Promise<OrderRow | null> {
  return await db.prepare('SELECT id, order_no, status, items, notes, tracking FROM orders WHERE id = ?')
    .bind(id)
    .first<OrderRow>();
}

async function readProducts(db: D1Database, quantities: Quantity[]): Promise<Map<string, number>> {
  const rows = await db.prepare(`SELECT code, stock FROM products WHERE code IN (${productCodeList(quantities)})`)
    .bind(...quantities.map((item) => item.code))
    .all<{ code: string; stock: number }>();
  return new Map((rows.results ?? []).map((row) => [String(row.code), Number(row.stock)]));
}

function availabilityError(quantities: Quantity[], stocks: Map<string, number>, requireStock: boolean): TransitionErrorCode | null {
  for (const item of quantities) {
    const stock = stocks.get(item.code);
    if (stock === undefined) return 'MISSING_SKU';
    if (requireStock && stock < item.qty) return 'INSUFFICIENT_STOCK';
  }
  return null;
}

function availabilitySql(quantities: Quantity[], requireStock: boolean): string {
  return quantities
    .map(() => `(SELECT ${requireStock ? 'stock' : 'id'} FROM products WHERE code = ?) ${requireStock ? '>= ?' : 'IS NOT NULL'}`)
    .join(' AND ');
}

function availabilityArgs(quantities: Quantity[], requireStock: boolean): unknown[] {
  return quantities.flatMap((item) => requireStock ? [item.code, item.qty] : [item.code]);
}

function stockCase(quantities: Quantity[]): { sql: string; args: unknown[] } {
  const parts: string[] = [];
  const args: unknown[] = [];
  for (const item of quantities) {
    parts.push('WHEN ? THEN ?');
    args.push(item.code, item.qty);
  }
  return { sql: parts.join(' '), args };
}

/**
 * Transition one order and account for inventory/sales in the same D1 batch.
 * The first UPDATE is the commit marker: follow-up product writes require
 * changes() > 0, so a retry cannot apply stock or sales changes again.
 */
export async function transitionOrder(db: D1Database, input: OrderTransitionInput): Promise<OrderTransitionResult> {
  const before = await readOrder(db, input.id);
  if (!before || !isOrderStatus(before.status)) {
    return { ok: false, code: 'NOT_FOUND', message: 'Order not found.' };
  }

  const target = input.status ?? before.status;
  if (!isOrderStatus(target)) {
    return { ok: false, code: 'INVALID_TRANSITION', message: 'Invalid order status.', status: before.status, order: before };
  }
  const notes = input.notes === undefined ? before.notes : cleanText(input.notes);
  const tracking = input.tracking === undefined ? before.tracking : cleanText(input.tracking);
  const changedFields = [
    ...(notes !== before.notes ? ['notes'] : []),
    ...(tracking !== before.tracking ? ['tracking'] : []),
    ...(target !== before.status ? ['status'] : []),
  ];

  if (target === before.status) {
    if (!changedFields.length) return { ok: true, changed: false, previousStatus: before.status, status: target, changedFields, order: before };
    const result = await db.prepare('UPDATE orders SET notes = ?, tracking = ?, updated_at = ? WHERE id = ? AND status = ?')
      .bind(notes, tracking, input.now ?? nowIso(), input.id, before.status)
      .run();
    const after = await readOrder(db, input.id);
    if (!after || !isOrderStatus(after.status)) return { ok: false, code: 'NOT_FOUND', message: 'Order not found.' };
    if (!result.meta.changes || after.status !== target) {
      return { ok: false, code: 'CONFLICT', message: 'The order changed while this update was being saved.', status: after.status, order: after };
    }
    return { ok: true, changed: true, previousStatus: before.status, status: target, changedFields, order: after };
  }

  const isCancellation = target === 'Cancelled';
  const canCancel = before.status !== 'Delivered' && before.status !== 'Cancelled';
  if (isCancellation && !canCancel) {
    return { ok: false, code: 'INVALID_TRANSITION', message: 'Delivered or already-cancelled orders cannot be cancelled.', status: before.status, order: before };
  }
  if (!isCancellation && NEXT[before.status] !== target) {
    return { ok: false, code: 'INVALID_TRANSITION', message: `Move the order from ${before.status} to ${NEXT[before.status] ?? 'a cancellable state'} first.`, status: before.status, order: before };
  }

  const needsInventory = isCancellation ? COMMITTED.has(before.status) : target === 'Paid';
  let quantities: Quantity[] | null = null;
  if (needsInventory) {
    quantities = parseQuantities(parseJSON<unknown>(before.items, []));
    if (!quantities) {
      return { ok: false, code: 'INVALID_ITEMS', message: 'This order has invalid line items and cannot change inventory safely.', status: before.status, order: before };
    }
    const stocks = await readProducts(db, quantities);
    const inventoryError = availabilityError(quantities, stocks, !isCancellation);
    if (inventoryError === 'MISSING_SKU') {
      return { ok: false, code: inventoryError, message: 'This order references a missing product; no inventory was changed.', status: before.status, order: before };
    }
    if (inventoryError === 'INSUFFICIENT_STOCK') {
      return { ok: false, code: inventoryError, message: 'There is not enough stock to mark this order Paid; no inventory was changed.', status: before.status, order: before };
    }
  }

  const guard = quantities && quantities.length
    ? ` AND ${availabilitySql(quantities, !isCancellation)}`
    : '';
  const statements: D1PreparedStatement[] = [
    db.prepare(`UPDATE orders SET status = ?, notes = ?, tracking = ?, updated_at = ? WHERE id = ? AND status = ?${guard}`)
      .bind(target, notes, tracking, input.now ?? nowIso(), input.id, before.status, ...(quantities ? availabilityArgs(quantities, !isCancellation) : [])),
  ];

  if (quantities) {
    const cases = stockCase(quantities);
    const codes = quantities.map((item) => item.code);
    if (!isCancellation) {
      statements.push(
        db.prepare(`UPDATE products SET stock = stock - CASE code ${cases.sql} ELSE 0 END, updated_at = ? WHERE code IN (${productCodeList(quantities)}) AND changes() > 0`)
          .bind(...cases.args, input.now ?? nowIso(), ...codes),
        db.prepare(`UPDATE products SET sales_count = sales_count + CASE code ${cases.sql} ELSE 0 END, updated_at = ? WHERE code IN (${productCodeList(quantities)}) AND changes() > 0`)
          .bind(...cases.args, input.now ?? nowIso(), ...codes),
      );
    } else if (COMMITTED.has(before.status)) {
      statements.push(
        db.prepare(`UPDATE products SET stock = stock + CASE code ${cases.sql} ELSE 0 END, updated_at = ? WHERE code IN (${productCodeList(quantities)}) AND changes() > 0`)
          .bind(...cases.args, input.now ?? nowIso(), ...codes),
        db.prepare(`UPDATE products SET sales_count = MAX(0, sales_count - CASE code ${cases.sql} ELSE 0 END), updated_at = ? WHERE code IN (${productCodeList(quantities)}) AND changes() > 0`)
          .bind(...cases.args, input.now ?? nowIso(), ...codes),
      );
    }
  }

  await db.batch(statements);
  const after = await readOrder(db, input.id);
  if (!after || !isOrderStatus(after.status)) return { ok: false, code: 'NOT_FOUND', message: 'Order not found.' };
  if (after.status !== target) {
    return { ok: false, code: 'CONFLICT', message: 'The order changed while this update was being saved.', status: after.status, order: after };
  }
  return { ok: true, changed: true, previousStatus: before.status, status: target, changedFields, order: after };
}
