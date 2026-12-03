/**
 * Lavindia Jewellery — server utilities.
 * © Lavindia Jewellery. All rights reserved. Proprietary code — developed by Syed.
 */
export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  ADMIN_EMAIL?: string;
  ADMIN_PASSWORD_HASH?: string; // pbkdf2$<iter>$<saltB64>$<hashB64>
  SESSION_SECRET?: string;
  PUBLIC_SITE_URL?: string;
}

export const nowIso = () => new Date().toISOString();

export function parseJSON<T>(v: unknown, fallback: T): T {
  if (typeof v !== 'string' || !v) return fallback;
  try { return JSON.parse(v) as T; } catch { return fallback; }
}

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** HTML-escape any value for safe output encoding. */
export const e = (v: unknown): string => String(v ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

export function randomId(bytes = 18): string {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Cryptographically random, non-sequential 5-digit code (10000–99999). */
export function randomCodeDigits(): string {
  const a = new Uint32Array(1);
  // rejection sampling to avoid modulo bias
  const limit = Math.floor(0xffffffff / 90000) * 90000;
  do { crypto.getRandomValues(a); } while (a[0] >= limit);
  return String(10000 + (a[0] % 90000));
}

export async function generateUniqueCode(db: D1Database, prefix = 'JW'): Promise<string> {
  for (let i = 0; i < 25; i++) {
    const code = `${prefix}-${randomCodeDigits()}`;
    const hit = await db.prepare('SELECT 1 FROM products WHERE code = ?').bind(code).first();
    if (!hit) return code;
  }
  throw new Error('Could not allocate a unique product code');
}

export function slugify(s: string): string {
  return s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70) || 'item';
}

export const inr = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN');

export function normalizeCodeQuery(q: string): string | null {
  const m = q.trim().toUpperCase().match(/^(?:JW[-\s]?)?(\d{5})$/);
  return m ? `JW-${m[1]}` : null;
}

const DEFAULT_SITE_ORIGIN = 'https://lavindia-jewellery.pages.dev';

export function trustedOrigin(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) return DEFAULT_SITE_ORIGIN;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || (url.pathname !== '/' && url.pathname !== '')) return DEFAULT_SITE_ORIGIN;
    return url.origin;
  } catch {
    return DEFAULT_SITE_ORIGIN;
  }
}
