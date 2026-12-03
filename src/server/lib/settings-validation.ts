import { z } from 'zod';

const safeUrl = (value: string, allowRelative = true) => {
  if (!value) return true;
  if (allowRelative && value.startsWith('/') && !value.startsWith('//')) return true;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !!url.hostname && !url.username && !url.password;
  } catch {
    return false;
  }
};

const assetUrl = z.string().max(500).refine((value) => safeUrl(value), 'Use a relative path or an https URL');
const socialUrl = z.string().max(300).refine((value) => safeUrl(value, false), 'Use an https URL');
const optionalEmail = z.union([z.literal(''), z.string().email().max(120)]);
const upiId = z.string().max(100).refine((value) => !value || /^[A-Za-z0-9][A-Za-z0-9._-]{1,63}@[A-Za-z0-9][A-Za-z0-9.-]{1,63}$/.test(value), 'Enter a valid UPI ID');
const googleClientId = z.string().max(160).refine((value) => !value || /^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(value), 'Enter a valid Google client ID');
const analyticsId = z.string().max(80).refine((value) => !value || /^(G|UA|AW)-[A-Za-z0-9-]+$/.test(value), 'Enter a valid analytics ID');
const whatsappNumber = z.string().max(40).transform((value) => value.replace(/\D/g, '')).refine((value) => /^\d{10,15}$/.test(value), 'Enter a valid WhatsApp number');

export const socialSchema = z.object({
  instagram: socialUrl,
  facebook: socialUrl,
  youtube: socialUrl,
  pinterest: socialUrl,
  x: socialUrl,
  whatsapp_channel: socialUrl,
  threads: socialUrl,
}).strict();

export const shippingSchema = z.object({
  flat_fee: z.number().finite().int().min(0).max(100_000),
  free_over: z.number().finite().int().min(0).max(10_000_000),
  blocked_pins: z.array(z.string().regex(/^[1-9]\d{5}$/)).max(500),
  eta_text: z.string().trim().min(1).max(200),
}).strict();

const aboutValueSchema = z.object({ title: z.string().max(100), text: z.string().max(500) }).strict();
export const aboutSchema = z.object({
  heading: z.string().max(160),
  body: z.string().max(20_000),
  founder_name: z.string().max(100),
  founder_title: z.string().max(120),
  founded_year: z.number().finite().int().min(1800).max(2200),
  founder_image: assetUrl,
  values: z.array(aboutValueSchema).max(20),
}).strict();

const homeSectionKeys = ['hero', 'categories', 'new_arrivals', 'offers', 'bestsellers', 'shop_by_occasion', 'testimonials', 'instagram', 'trust'] as const;
const homeSectionSchema = z.object({ key: z.enum(homeSectionKeys), enabled: z.boolean(), title: z.string().max(120) }).strict();
const testimonialSchema = z.object({ name: z.string().max(100), city: z.string().max(100), text: z.string().max(600), rating: z.number().finite().int().min(1).max(5) }).strict();
export const seoSchema = z.object({
  default_title: z.string().max(200),
  default_description: z.string().max(500),
  og_image: assetUrl,
}).strict();

const completeSettingsShape = {
  brand_name: z.string().trim().min(1).max(120),
  tagline: z.string().max(240),
  logo: assetUrl,
  favicon: assetUrl,
  whatsapp_number: whatsappNumber,
  whatsapp_greeting: z.string().max(500),
  upi_id: upiId,
  upi_qr: assetUrl,
  upi_payee: z.string().max(120),
  contact_email: optionalEmail,
  contact_phone: z.string().max(40),
  address: z.string().max(500),
  hours: z.string().max(240),
  social: socialSchema,
  shipping: shippingSchema,
  about: aboutSchema,
  home_sections: z.array(homeSectionSchema).max(20),
  testimonials: z.array(testimonialSchema).max(100),
  seo: seoSchema,
  analytics_id: analyticsId,
  festival_theme: z.enum(['none', 'diwali', 'akshaya_tritiya', 'wedding']),
  google_client_id: googleClientId,
} as const;

export const settingsSchema = z.object(completeSettingsShape).strict();

export const settingsPatchSchema = z.object({
  brand_name: completeSettingsShape.brand_name.optional(),
  tagline: completeSettingsShape.tagline.optional(),
  logo: completeSettingsShape.logo.optional(),
  favicon: completeSettingsShape.favicon.optional(),
  whatsapp_number: completeSettingsShape.whatsapp_number.optional(),
  whatsapp_greeting: completeSettingsShape.whatsapp_greeting.optional(),
  upi_id: completeSettingsShape.upi_id.optional(),
  upi_qr: completeSettingsShape.upi_qr.optional(),
  upi_payee: completeSettingsShape.upi_payee.optional(),
  contact_email: completeSettingsShape.contact_email.optional(),
  contact_phone: completeSettingsShape.contact_phone.optional(),
  address: completeSettingsShape.address.optional(),
  hours: completeSettingsShape.hours.optional(),
  social: socialSchema.partial().optional(),
  shipping: shippingSchema.partial().optional(),
  about: aboutSchema.partial().optional(),
  home_sections: completeSettingsShape.home_sections.optional(),
  testimonials: completeSettingsShape.testimonials.optional(),
  seo: seoSchema.partial().optional(),
  analytics_id: completeSettingsShape.analytics_id.optional(),
  festival_theme: completeSettingsShape.festival_theme.optional(),
  google_client_id: completeSettingsShape.google_client_id.optional(),
}).strict();

export type SettingsPatch = z.infer<typeof settingsPatchSchema>;
export type ValidatedSettings = z.infer<typeof settingsSchema>;

/** Merge only the supported nested setting groups; this never recursively accepts unknown keys. */
export function mergeSettingsPatch(current: ValidatedSettings, patch: SettingsPatch): ValidatedSettings {
  return {
    ...current,
    ...patch,
    social: { ...current.social, ...(patch.social ?? {}) },
    shipping: { ...current.shipping, ...(patch.shipping ?? {}) },
    about: { ...current.about, ...(patch.about ?? {}) },
    seo: { ...current.seo, ...(patch.seo ?? {}) },
  } as ValidatedSettings;
}
