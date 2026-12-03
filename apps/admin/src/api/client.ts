export type ProductStatus = 'draft' | 'published' | 'scheduled';
export type OrderStatus = 'Pending' | 'Paid' | 'Packed' | 'Shipped' | 'Delivered' | 'Cancelled';
export type BannerType = 'hero' | 'announcement' | 'ribbon' | 'floating' | 'popup' | 'promo';
export interface Image { url: string; alt: string }
export interface VariantGroup { name: string; options: string[] }
export interface Product {
  id: number; code: string; slug?: string; name: string; category_id: number; category_name?: string;
  price: number; mrp: number; stock: number; material: string; purity: string; weight: string; dimensions: string;
  occasion: string; colour: string; description: string; care: string; tags: string[]; badges: string[]; images: Image[];
  variants: VariantGroup[]; status: ProductStatus; publish_at: string | null; is_featured: 0 | 1; is_demo?: 0 | 1;
  seo_title: string; seo_desc: string; sales_count?: number; created_at?: string; updated_at?: string;
}
export interface Category { id: number; slug?: string; name: string; parent_id: number | null; image: string; description: string; sort: number; is_active: 0 | 1; seo_title: string; seo_desc: string; product_count?: number }
export interface Banner { id: number; type: BannerType; title: string; subtitle: string; cta_label: string; link: string; image_desktop: string; image_mobile: string; text: string; bg: string; fg: string; starts_at: string | null; ends_at: string | null; sort: number; is_active: 0 | 1; created_at?: string }
export interface Coupon { id: number; code: string; type: 'percent' | 'flat'; value: number; min_cart: number; max_discount: number; scope_categories: number[]; scope_products: string[]; starts_at: string | null; ends_at: string | null; usage_limit: number; used_count: number; first_order_only: 0 | 1; stackable: 0 | 1; is_active: 0 | 1; description: string }
export interface Order { id: number; order_no: string; customer: { name: string; phone: string; email?: string }; address: { line1: string; line2?: string; landmark?: string; pin: string; city: string; state: string; type: 'Home' | 'Work'; notes?: string }; items: { code: string; name: string; variant: string; qty: number; price: number; line_total: number; image: string }[]; subtotal: number; discount: number; shipping: number; total: number; coupon_code: string; status: OrderStatus; notes: string; tracking: string; user_email: string; created_at: string; updated_at: string }
export interface Settings { brand_name: string; tagline: string; logo: string; favicon: string; whatsapp_number: string; whatsapp_greeting: string; upi_id: string; upi_qr: string; upi_payee: string; contact_email: string; contact_phone: string; address: string; hours: string; social: Record<string, string>; shipping: { flat_fee: number; free_over: number; blocked_pins: string[]; eta_text: string }; about: { heading: string; body: string; founder_name: string; founder_title: string; founded_year: number; founder_image: string; values: { title: string; text: string }[] }; home_sections: { key: string; enabled: boolean; title: string }[]; testimonials: { name: string; city: string; text: string; rating: number }[]; seo: { default_title: string; default_description: string; og_image: string }; analytics_id: string; festival_theme: 'none' | 'diwali' | 'akshaya_tritiya' | 'wedding'; google_client_id: string }
export interface Stats { orders_today: number; orders_week: number; revenue_week: number; pending: number; products_total: number; products_published: number; low_stock: Product[]; top_products: Product[]; recent_orders: Order[]; orders_by_day: { date: string; count: number; revenue: number }[] }
export interface AdminUser { email: string; role: 'owner' | 'editor' }

let csrf = '';

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const method = options.method || 'GET';
  const headers = new Headers(options.headers);
  if (method !== 'GET') { headers.set('Content-Type', 'application/json'); if (csrf) headers.set('X-CSRF-Token', csrf); }
  const response = await fetch(path, { ...options, headers, credentials: 'include' });
  if (response.status === 401) { window.dispatchEvent(new Event('admin:unauthorized')); throw new Error('Your session has expired. Please sign in again.'); }
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || 'Something went wrong.');
  return payload as T;
}
export async function adminMe() { const result = await api<{ admin: AdminUser; csrf: string }>('/api/admin/me'); csrf = result.csrf; return result.admin; }
export async function login(body: { email?: string; password?: string; credential?: string }) { const result = await api<{ admin: AdminUser; csrf: string }>('/api/admin/login', { method: 'POST', body: JSON.stringify(body) }); csrf = result.csrf; return result.admin; }
export async function logout() { return api<{ ok: true }>('/api/admin/logout', { method: 'POST' }); }
export async function save<T>(path: string, body: unknown, method: 'POST' | 'PUT' = 'PUT') { return api<T>(path, { method, body: JSON.stringify(body) }); }
export async function remove(path: string) { return api<{ ok: true }>(path, { method: 'DELETE' }); }
export async function uploadMedia(file: File, onProgress?: (progress: number) => void) {
  return new Promise<{ url: string; id: string; size: number }>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('POST', '/api/admin/media');
    request.withCredentials = true;
    if (csrf) request.setRequestHeader('X-CSRF-Token', csrf);
    request.upload.onprogress = (event) => { if (event.lengthComputable) onProgress?.(Math.round((event.loaded / event.total) * 100)); };
    request.onerror = () => reject(new Error('Image upload failed.'));
    request.onload = () => { try { const payload = JSON.parse(request.responseText) as { url: string; id: string; size: number; error?: string }; if (request.status < 200 || request.status >= 300) reject(new Error(payload.error || 'Image upload failed.')); else resolve(payload); } catch { reject(new Error('Image upload failed.')); } };
    const form = new FormData(); form.append('file', file); request.send(form);
  });
}
