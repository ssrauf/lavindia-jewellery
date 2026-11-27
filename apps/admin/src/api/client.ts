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

const mock = import.meta.env.VITE_MOCK === '1';
let csrf = '';
const seedProducts: Product[] = [
  { id: 1, code: 'JW-48217', name: 'Saanvi Gold Hoops', category_id: 1, category_name: 'Earrings', price: 1899, mrp: 2499, stock: 12, material: 'Gold Plated Alloy', purity: '22K Plated', weight: '3.8 g', dimensions: '2.2 cm', occasion: 'Daily Wear', colour: 'Gold', description: 'A polished everyday hoop with a warm finish.', care: 'Keep dry and store in the pouch.', tags: ['hoops', 'everyday'], badges: ['Bestseller'], images: [{ url: '/img/hoops.jpg', alt: 'Saanvi Gold Hoops' }], variants: [], status: 'published', publish_at: null, is_featured: 1, seo_title: 'Saanvi Gold Hoops', seo_desc: 'Everyday gold hoops from Lavindia Jewellery', sales_count: 128 },
  { id: 2, code: 'JW-17240', name: 'Meera Pearl Drop', category_id: 2, category_name: 'Necklaces', price: 3299, mrp: 3999, stock: 4, material: '925 Sterling Silver', purity: '925', weight: '5.2 g', dimensions: '42 cm', occasion: 'Party', colour: 'Silver', description: 'Pearl drops framed in delicate silver.', care: 'Polish gently with a soft cloth.', tags: ['pearl', 'gift'], badges: ['New', 'Limited'], images: [{ url: '/img/pearl.jpg', alt: 'Meera Pearl Drop' }], variants: [], status: 'published', publish_at: null, is_featured: 1, seo_title: 'Meera Pearl Drop', seo_desc: 'Pearl necklace in sterling silver', sales_count: 92 },
  { id: 3, code: 'JW-90318', name: 'Aarohi Stack Ring', category_id: 3, category_name: 'Rings', price: 1499, mrp: 1499, stock: 0, material: 'Brass', purity: '18K Plated', weight: '2.1 g', dimensions: '1.8 cm', occasion: 'Festive', colour: 'Rose Gold', description: 'A stackable ring with a sculpted texture.', care: 'Avoid perfume and water.', tags: ['ring', 'stack'], badges: ['Sale'], images: [], variants: [{ name: 'Ring size', options: ['6', '7', '8'] }], status: 'draft', publish_at: null, is_featured: 0, seo_title: '', seo_desc: '', sales_count: 31 },
];
const seedCategories: Category[] = [{ id: 1, name: 'Earrings', parent_id: null, image: '', description: '', sort: 1, is_active: 1, seo_title: '', seo_desc: '', product_count: 12 }, { id: 2, name: 'Necklaces', parent_id: null, image: '', description: '', sort: 2, is_active: 1, seo_title: '', seo_desc: '', product_count: 8 }, { id: 3, name: 'Rings', parent_id: null, image: '', description: '', sort: 3, is_active: 1, seo_title: '', seo_desc: '', product_count: 6 }, { id: 4, name: 'Daily Wear', parent_id: 1, image: '', description: '', sort: 4, is_active: 1, seo_title: '', seo_desc: '', product_count: 4 }];
let mockProducts = [...seedProducts];
const mockStats: Stats = { orders_today: 14, orders_week: 86, revenue_week: 248600, pending: 9, products_total: 126, products_published: 114, low_stock: seedProducts.slice(1), top_products: seedProducts.slice(0, 2), recent_orders: [], orders_by_day: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((date, i) => ({ date, count: 8 + i * 2, revenue: 18000 + i * 3500 })) };

async function mockRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  await new Promise((r) => setTimeout(r, 180));
  const method = options.method || 'GET';
  if (path === '/api/admin/me' && method === 'GET') return { admin: { email: 'owner@lavindiajewellery.in', role: 'owner' }, csrf: 'mock-csrf' } as T;
  if (path === '/api/admin/login' && method === 'POST') return { admin: { email: 'owner@lavindiajewellery.in', role: 'owner' }, csrf: 'mock-csrf' } as T;
  if (path === '/api/admin/logout' && method === 'POST') return { ok: true } as T;
  if (path === '/api/admin/stats') return mockStats as T;
  if (path.startsWith('/api/admin/products/') && method === 'GET') return mockProducts.find((p) => p.id === Number(path.split('/').pop())) as T;
  if (path === '/api/admin/products' && method === 'GET') return { items: mockProducts, total: mockProducts.length, page: 1, pages: 1 } as T;
  if (path === '/api/admin/products' && method === 'POST') { const body = JSON.parse(String(options.body)); const p = { ...body, id: Date.now(), code: `JW-${Math.floor(10000 + Math.random() * 89999)}`, images: body.images || [], tags: body.tags || [], badges: body.badges || [], variants: body.variants || [] }; mockProducts = [p, ...mockProducts]; return p as T; }
  if (path.startsWith('/api/admin/products/') && method === 'PUT') { const id = Number(path.split('/').pop()); const body = JSON.parse(String(options.body)); mockProducts = mockProducts.map((p) => p.id === id ? { ...p, ...body } : p); return mockProducts.find((p) => p.id === id) as T; }
  if (path === '/api/admin/categories' && method === 'GET') return seedCategories as T;
  if (path === '/api/admin/banners' && method === 'GET') return [] as T;
  if (path === '/api/admin/coupons' && method === 'GET') return [] as T;
  if (path === '/api/admin/orders' && method === 'GET') return { items: [], total: 0, page: 1, pages: 1 } as T;
  if (path === '/api/admin/settings' && method === 'GET') return ({ brand_name: 'Lavindia Jewellery', tagline: 'Jewellery that feels like you', logo: '', favicon: '', whatsapp_number: '919876543210', whatsapp_greeting: 'Hi! How can we help?', upi_id: '', upi_qr: '', upi_payee: '', contact_email: 'hello@lavindiajewellery.in', contact_phone: '+91 98765 43210', address: 'Jaipur, Rajasthan', hours: 'Mon–Sat, 10am–7pm', social: { instagram: '', facebook: '', youtube: '', pinterest: '', x: '', whatsapp_channel: '', threads: '' }, shipping: { flat_fee: 99, free_over: 1999, blocked_pins: [], eta_text: '3–5 business days' }, about: { heading: '', body: '', founder_name: '', founder_title: '', founded_year: 2024, founder_image: '', values: [] }, home_sections: [], testimonials: [], seo: { default_title: 'Lavindia Jewellery', default_description: '', og_image: '' }, analytics_id: '', festival_theme: 'none', google_client_id: '' }) as T;
  return ([] as unknown) as T;
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  if (mock) return mockRequest<T>(path, options);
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
  if (mock) { onProgress?.(35); await new Promise((r) => setTimeout(r, 160)); onProgress?.(100); return { url: URL.createObjectURL(file), id: `mock-${Date.now()}`, size: file.size }; }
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
