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

export const MAX_MEDIA_BYTES = 1_500_000;
export const ALLOWED_MEDIA_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif']);

type SessionContext<E extends { Bindings: Env }> = Context<E>;

type CloudflareRequest = Request & {
  cf?: {
    botManagement?: {
      verifiedBot?: boolean;
    } | null;
  };
};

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

/** Fixed-window rate limiter backed by D1. Invalid input or a missing result fails closed. */
export async function rateLimit(db: D1Database, key: string, limit: number, windowSec: number): Promise<boolean> {
  if (!key || key.length > 200 || !Number.isSafeInteger(limit) || limit < 1 || !Number.isSafeInteger(windowSec) || windowSec < 1) return false;
  const now = Math.floor(Date.now() / 1000);
  const row = await db.prepare(
    `INSERT INTO rate_limits (k, count, reset_at) VALUES (?, 1, ?)
     ON CONFLICT(k) DO UPDATE SET count = CASE WHEN reset_at <= ? THEN 1 ELSE count + 1 END,
                                  reset_at = CASE WHEN reset_at <= ? THEN ? ELSE reset_at END
     RETURNING count`).bind(key, now + windowSec, now, now, now + windowSec).first<{ count: number }>();
  const count = Number(row?.count);
  return Number.isSafeInteger(count) && count >= 1 && count <= limit;
}

export const clientIp = (c: Context) => {
  const ip = c.req.header('cf-connecting-ip') ?? c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ?? '0.0.0.0';
  return ip.slice(0, 100);
};

const CSP_BASE = [
  "default-src 'self'",
  "script-src 'self' https://accounts.google.com/gsi/client https://www.googletagmanager.com",
  "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style",
  "img-src 'self' data: blob: https://*.googleusercontent.com https://www.googletagmanager.com",
  "font-src 'self' data:",
  "connect-src 'self' https://accounts.google.com/gsi/ https://www.google-analytics.com https://*.google-analytics.com",
  "frame-src https://accounts.google.com/gsi/",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  'upgrade-insecure-requests',
];
export const PUBLIC_CSP = [...CSP_BASE, "frame-ancestors 'self'"].join('; ');
export const ADMIN_CSP = [...CSP_BASE, "frame-ancestors 'none'"].join('; ');

export function securityHeaders(h: Headers, isAdmin: boolean) {
  h.set('Content-Security-Policy', isAdmin ? ADMIN_CSP : PUBLIC_CSP);
  h.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
  h.set('X-Content-Type-Options', 'nosniff');
  h.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  h.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()');
  h.set('X-Frame-Options', isAdmin ? 'DENY' : 'SAMEORIGIN');
  h.set('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  if (isAdmin) h.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
}

/**
 * Cloudflare's verified-bot signal is read from request.cf, never from a user-agent or request header.
 * It is intentionally informational: verified bots receive no authentication, content, or rate-limit bypass.
 */
export function isCloudflareVerifiedBot(request: Request): boolean {
  return (request as CloudflareRequest).cf?.botManagement?.verifiedBot === true;
}

/** Return the allowlisted media type only when the payload's signature and declared type agree. */
export function sniffMediaMime(bytes: Uint8Array): string | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) return 'image/png';
  if (bytes.length >= 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return 'image/webp';
  if (bytes.length >= 12 && bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) {
    const brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
    if (brand === 'avif' || brand === 'avis') return 'image/avif';
  }
  return null;
}

export function validateMediaUpload(declaredMime: string, bytes: Uint8Array): string | null {
  if (!ALLOWED_MEDIA_MIME.has(declaredMime) || bytes.length < 1 || bytes.length > MAX_MEDIA_BYTES) return null;
  const sniffed = sniffMediaMime(bytes);
  return sniffed === declaredMime ? sniffed : null;
}
