/**
 * Optional customer identity benefits (/api/profile).
 * Customer data is keyed by the server-verified customer session email.
 * No Google credential is created or assumed here; the existing auth route
 * remains the only way to establish a customer session.
 */
import { Hono } from 'hono';
import type { Context } from 'hono';
import { z } from 'zod';
import type { Env } from '../lib/util';
import { parseJSON } from '../lib/util';
import { PUBLISHED_WHERE } from '../lib/data';
import { clientIp, rateLimit, readSession } from '../lib/security';

export const customerProfileApi = new Hono<{ Bindings: Env }>();
type ProfileContext = Context<{ Bindings: Env }>;

const PROFILE_BODY_LIMIT = 16_000;
const CODE_RE = /^JW-\d{5}$/;
const MAX_WISHLIST = 100;

const savedAddressSchema = z.object({
  line1: z.string().trim().min(3).max(150),
  line2: z.string().trim().min(3).max(150),
  landmark: z.string().trim().max(100).default(''),
  pin: z.string().regex(/^[1-9]\d{5}$/),
  city: z.string().trim().min(2).max(60),
  state: z.string().trim().min(2).max(60),
  type: z.enum(['Home', 'Work']).default('Home'),
}).strict();

type SavedAddress = z.infer<typeof savedAddressSchema>;

const profileBodySchema = z.object({
  // null is the explicit "forget saved address" operation.
  address: savedAddressSchema.nullable().optional(),
  wishlist_codes: z.array(z.string().regex(CODE_RE)).max(MAX_WISHLIST).optional(),
}).strict().refine((value) => value.address !== undefined || value.wishlist_codes !== undefined, {
  message: 'Provide an address or wishlist_codes update.',
});

type PublicWishlistItem = {
  code: string;
  slug: string;
  name: string;
  price: number;
  mrp: number;
  image: string;
};

type ProfileRow = {
  email: string;
  saved_address: string;
  wishlist_codes: string;
};

function dedupeCodes(value: string[]): string[] {
  return [...new Set(value.map((code) => code.toUpperCase()))].slice(0, MAX_WISHLIST);
}

function readSavedAddress(value: unknown): SavedAddress | null {
  if (!value) return null;
  const parsed = typeof value === 'string' ? parseJSON<unknown>(value, null) : value;
  const result = savedAddressSchema.safeParse(parsed);
  return result.success ? result.data : null;
}

function userPayload(session: { email: string; name: string; picture: string }) {
  return { email: session.email, name: session.name, picture: session.picture };
}

async function publicWishlist(db: D1Database, codes: string[]): Promise<PublicWishlistItem[]> {
  const wanted = dedupeCodes(codes.filter((code) => CODE_RE.test(code)));
  if (!wanted.length) return [];
  const marks = wanted.map(() => '?').join(',');
  const { results } = await db.prepare(
    `SELECT p.code, p.slug, p.name, p.price, p.mrp, p.images
       FROM products p
      WHERE p.code IN (${marks}) AND ${PUBLISHED_WHERE}`,
  ).bind(...wanted).all<{
    code: string;
    slug: string;
    name: string;
    price: number;
    mrp: number;
    images: string;
  }>();
  const byCode = new Map((results ?? []).map((row) => {
    const images = parseJSON<{ url?: unknown }[]>(row.images, []);
    const first = images.find((image) => typeof image?.url === 'string' && (/^\//.test(image.url) || /^https:\/\//.test(image.url)));
    return [row.code, {
      code: row.code,
      slug: row.slug,
      name: row.name,
      price: Number(row.price) || 0,
      mrp: Number(row.mrp) || 0,
      image: first ? String(first.url) : '',
    } satisfies PublicWishlistItem] as const;
  }));
  // Preserve the customer's order while dropping unpublished/deleted codes.
  return wanted.flatMap((code) => {
    const item = byCode.get(code);
    return item ? [item] : [];
  });
}

async function readProfile(c: ProfileContext, session: { email: string; name: string; picture: string; csrf: string }) {
  const row = await c.env.DB.prepare(
    'SELECT email, saved_address, wishlist_codes FROM customer_profiles WHERE email = ?',
  ).bind(session.email).first<ProfileRow>();
  const storedCodes = parseJSON<unknown>(row?.wishlist_codes, []);
  const codes = dedupeCodes(Array.isArray(storedCodes) ? storedCodes.filter((code): code is string => typeof code === 'string' && CODE_RE.test(code)) : []);
  return {
    user: userPayload(session),
    csrf: session.csrf,
    address: readSavedAddress(row?.saved_address),
    wishlist: await publicWishlist(c.env.DB, codes),
  };
}

customerProfileApi.use('*', async (c, next) => {
  c.header('Cache-Control', 'no-store');
  c.header('X-Robots-Tag', 'noindex, nofollow');
  await next();
});

customerProfileApi.get('/profile', async (c) => {
  const session = await readSession(c, 'customer');
  if (!session) return c.json({ error: 'Sign in to use saved account benefits.' }, 401);
  return c.json(await readProfile(c, session));
});

customerProfileApi.post('/profile', async (c) => {
  if (!(await rateLimit(c.env.DB, `profile:${clientIp(c)}`, 60, 600))) return c.json({ error: 'Too many profile updates. Please try again shortly.' }, 429);
  const session = await readSession(c, 'customer');
  if (!session) return c.json({ error: 'Sign in to update your account.' }, 401);
  const token = c.req.header('x-csrf-token');
  if (!token || token !== session.csrf) return c.json({ error: 'Security check failed. Please refresh and try again.' }, 403);
  const origin = c.req.header('origin');
  if (origin && origin !== new URL(c.req.url).origin) return c.json({ error: 'Cross-origin request blocked.' }, 403);
  const length = Number(c.req.header('content-length') ?? 0);
  if (length > PROFILE_BODY_LIMIT) return c.json({ error: 'Profile update is too large.' }, 413);
  const parsed = profileBodySchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: 'Please check the profile details.' }, 400);

  // Insert the owner row only; each patch below updates one field so an address
  // save cannot overwrite a wishlist change made by another tab, or vice versa.
  await c.env.DB.prepare('INSERT OR IGNORE INTO customer_profiles (email) VALUES (?)').bind(session.email).run();
  if (parsed.data.address !== undefined) {
    await c.env.DB.prepare('UPDATE customer_profiles SET saved_address = ?, updated_at = strftime(\'%Y-%m-%dT%H:%M:%fZ\', \'now\') WHERE email = ?')
      .bind(parsed.data.address ? JSON.stringify(parsed.data.address) : '', session.email).run();
  }
  if (parsed.data.wishlist_codes !== undefined) {
    const requested = dedupeCodes(parsed.data.wishlist_codes);
    const valid = await publicWishlist(c.env.DB, requested);
    await c.env.DB.prepare('UPDATE customer_profiles SET wishlist_codes = ?, updated_at = strftime(\'%Y-%m-%dT%H:%M:%fZ\', \'now\') WHERE email = ?')
      .bind(JSON.stringify(valid.map((item) => item.code)), session.email).run();
  }
  return c.json({ ok: true, ...(await readProfile(c, session)) });
});
