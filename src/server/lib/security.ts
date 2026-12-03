/**
 * Security: sessions, CSRF, PBKDF2 passwords, Google ID-token verification, rate limiting, headers.
 * © Lavindia Jewellery. All rights reserved. Developed by Syed.
 */
import type { Context } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import type { Env } from './util';
import { randomId } from './util';

export const ADMIN_COOKIE = 'bj_admin';
export const USER_COOKIE = 'bj_sess';
const ADMIN_TTL = 60 * 60 * 8;        // 8 hours
const USER_TTL = 60 * 60 * 24 * 30;   // 30 days

type SessionContext<E extends { Bindings: Env }> = Context<E>;

const b64 = (buf: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function hashPassword(password: string, iterations = 100000): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
  return `pbkdf2$${iterations}$${b64(salt.buffer)}$${b64(bits)}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [alg, iter, saltB64, hashB64] = stored.split('$');
  if (alg !== 'pbkdf2' || !iter || !saltB64 || !hashB64) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(saltB64), iterations: Number(iter) }, key, 256));
  const expected = unb64(hashB64);
  if (bits.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < bits.length; i++) diff |= bits[i] ^ expected[i];
  return diff === 0;
}

export interface GoogleUser { email: string; name: string; picture: string }
/** Verifies a Google Identity Services ID token via Google's tokeninfo endpoint (audience + expiry + verified email). */
export async function verifyGoogleToken(credential: string, clientId: string): Promise<GoogleUser | null> {
  if (!clientId || !credential || credential.length > 4096) return null;
  const res = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`);
  if (!res.ok) return null;
  const t = (await res.json()) as Record<string, string>;
  if (t.aud !== clientId) return null;
  if (!['accounts.google.com', 'https://accounts.google.com'].includes(t.iss)) return null;
  if (!Number.isFinite(Number(t.exp)) || Number(t.exp) * 1000 <= Date.now() || typeof t.email !== 'string' || t.email.length > 120) return null;
  if (t.email_verified !== 'true' && (t.email_verified as unknown) !== true) return null;
  return { email: t.email.toLowerCase(), name: t.name ?? '', picture: t.picture ?? '' };
}

export async function createSession<E extends { Bindings: Env }>(c: SessionContext<E>, kind: 'admin' | 'customer', u: { email: string; name?: string; picture?: string; role?: string }) {
  const id = randomId(32);
  const csrf = randomId(24);
  const ttl = kind === 'admin' ? ADMIN_TTL : USER_TTL;
  await c.env.DB.prepare('INSERT INTO sessions (id, kind, email, name, picture, role, csrf, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(id, kind, u.email, u.name ?? '', u.picture ?? '', u.role ?? '', csrf, Math.floor(Date.now() / 1000) + ttl).run();
  setCookie(c, kind === 'admin' ? ADMIN_COOKIE : USER_COOKIE, id, {
    httpOnly: true, secure: true, sameSite: kind === 'admin' ? 'Strict' : 'Lax', path: '/', maxAge: ttl,
  });
  return { id, csrf };
}

export interface SessionRow { id: string; kind: string; email: string; name: string; picture: string; role: string; csrf: string; expires_at: number }
export async function readSession<E extends { Bindings: Env }>(c: SessionContext<E>, kind: 'admin' | 'customer'): Promise<SessionRow | null> {
  const id = getCookie(c, kind === 'admin' ? ADMIN_COOKIE : USER_COOKIE);
  if (!id || id.length > 64) return null;
  const s = await c.env.DB.prepare('SELECT * FROM sessions WHERE id = ? AND kind = ? AND expires_at > ?').bind(id, kind, Math.floor(Date.now() / 1000)).first<SessionRow>();
  if (!s) return null;
  if (kind === 'admin') {
    const still = await c.env.DB.prepare('SELECT role FROM admins WHERE email = ?').bind(s.email).first<{ role: string }>();
    if (!still) return null;
    s.role = still.role;
  }
  return s;
}

export async function destroySession<E extends { Bindings: Env }>(c: SessionContext<E>, kind: 'admin' | 'customer') {
  const name = kind === 'admin' ? ADMIN_COOKIE : USER_COOKIE;
  const id = getCookie(c, name);
  if (id) await c.env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(id).run();
  deleteCookie(c, name, { path: '/', secure: true });
}

/** Fixed-window rate limiter backed by D1. Returns true when the request is allowed. */
export async function rateLimit(db: D1Database, key: string, limit: number, windowSec: number): Promise<boolean> {
  const now = Math.floor(Date.now() / 1000);
  const row = await db.prepare(
    `INSERT INTO rate_limits (k, count, reset_at) VALUES (?, 1, ?)
     ON CONFLICT(k) DO UPDATE SET count = CASE WHEN reset_at <= ? THEN 1 ELSE count + 1 END,
                                  reset_at = CASE WHEN reset_at <= ? THEN ? ELSE reset_at END
     RETURNING count`).bind(key, now + windowSec, now, now, now + windowSec).first<{ count: number }>();
  return (row?.count ?? 0) <= limit;
}

export const clientIp = (c: Context) => c.req.header('cf-connecting-ip') ?? c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ?? '0.0.0.0';

export function securityHeaders(h: Headers, isAdmin: boolean) {
  const csp = [
    "default-src 'self'",
    "script-src 'self' https://accounts.google.com/gsi/client https://www.googletagmanager.com",
    "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style",
    "img-src 'self' data: blob: https://*.googleusercontent.com https://www.googletagmanager.com",
    "font-src 'self' data:",
    "connect-src 'self' https://accounts.google.com/gsi/ https://www.google-analytics.com https://*.google-analytics.com",
    "frame-src https://accounts.google.com/gsi/",
    "object-src 'none'", "base-uri 'self'", "form-action 'self'",
    isAdmin ? "frame-ancestors 'none'" : "frame-ancestors 'self'",
    'upgrade-insecure-requests',
  ].join('; ');
  h.set('Content-Security-Policy', csp);
  h.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
  h.set('X-Content-Type-Options', 'nosniff');
  h.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  h.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()');
  h.set('X-Frame-Options', isAdmin ? 'DENY' : 'SAMEORIGIN');
  h.set('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  if (isAdmin) h.set('X-Robots-Tag', 'noindex, nofollow');
}

/** Heuristic for obvious scraping clients (good crawlers are allowed by name; Cloudflare verifies them at the edge). */
const GOOD_BOTS = /(googlebot|bingbot|duckduckbot|applebot|yandex|baiduspider|slurp|facebookexternalhit|twitterbot|linkedinbot|whatsapp|pinterest|gptbot|oai-searchbot|chatgpt-user|perplexitybot|claudebot|claude-searchbot|google-extended|ccbot)/i;
const BAD_CLIENTS = /(httrack|wget|curl\/|python-requests|scrapy|aiohttp|go-http-client|java\/|libwww|httpclient|webcopier|sitesucker|offline explorer|teleport|webzip|headlesschrome|phantomjs|puppeteer|playwright|selenium)/i;
export function isGoodBot(ua: string) { return GOOD_BOTS.test(ua); }
export function isSuspiciousClient(ua: string) { return !ua || (BAD_CLIENTS.test(ua) && !GOOD_BOTS.test(ua)); }
