# Admin guide — Lavindia Jewellery

Open **`https://<your-site>/admin`** on your phone or laptop and sign in with the admin email and password.
Everything you save shows on the live site within a few seconds. You never need to touch code.

## Daily work
| I want to… | Go to | Notes |
|---|---|---|
| See new orders | **Orders** | New WhatsApp orders appear as **Pending**. When the UPI screenshot arrives, set **Paid**, then **Packed → Shipped → Delivered**. |
| Reply to a customer | Orders → open order → **Reply on WhatsApp** | Opens a chat with that customer's number. |
| Add a product | **Products → Add product** | Drag in several photos (compressed automatically). A unique code like `JW-48213` is created for you. |
| Change price / stock | Products → click the product → *Pricing & stock* | Set **MRP** above the price to show a "% off" sale badge automatically. |
| Hide a product | Products → open → *Status* → Draft | Or select several and use **Move to draft**. |
| Upload many products | **Import / Export** | Download the CSV template, fill it in Excel or Google Sheets, then upload it. Export works the same way. |
| Change homepage banners | **Banners** | See the sizes below. You can schedule start and end dates. |
| Run a sale / coupon | **Coupons** | Percent or flat amount, minimum cart, maximum discount, categories, dates, usage limit, first order only. |
| Change floating text / announcement | **Settings → Contact & shipping** | The top announcement bar and floating promo text. |
| Festival look (Diwali, Eid…) | **Settings → Contact & shipping → Festival theme** | Changes accents across the whole storefront. |
| Social links | **Settings → Social** | Add Instagram, Facebook, YouTube, Pinterest or any other link. The icons update everywhere. |
| WhatsApp number / UPI | **Settings → WhatsApp & payments** | Number with country code (918520873829), UPI ID, payee name and QR image. |
| About page, testimonials, homepage sections | **Settings → About & home** | Turn homepage sections on or off, rename them and reorder them. |
| Policy pages | **Pages** | Shipping, Returns, Privacy, Terms, FAQ and Care guide. |

## Image sizes (exact)
| Where | Size (px) | Ratio | Format / weight |
|---|---|---|---|
| Hero banner — desktop | **1920 × 800** | 12:5 | WebP/JPG, ≤ 250 KB. Keep text and faces in the left 60 %. |
| Hero banner — mobile | **1080 × 1350** | 4:5 | WebP/JPG, ≤ 200 KB. Keep the important part in the centre-top. |
| Promo strip banner | 1920 × 400 (mobile 1080 × 540) | — | ≤ 150 KB |
| Category tile | 800 × 800 | 1:1 | ≤ 120 KB |
| Product photo | **1200 × 1200** (minimum 800 × 800) | 1:1 | Plain light background; first photo = cover |
| Founder portrait | 900 × 900 | 1:1 | ≤ 250 KB |
| UPI QR | 600 × 600 | 1:1 | PNG |
| Social share image (SEO) | 1200 × 630 | 1.91:1 | JPG |

The uploader resizes and compresses images in your browser before upload, so phone photos are fine.

## Product codes
Each product gets a random 5-digit code (`JW-` + 5 digits). Customers can search for it (`JW-48213`, `jw 48213` or `48213`).
The code appears in every WhatsApp order message, so you always know exactly which design was ordered.

## Demo products
The 151 demo products are flagged as demo. When your real catalogue is ready, go to Products, select them and **Delete** (or move them to Draft).

## Password
Your password is stored only as a secure hash. To change it, run `node scripts/hash-password.mjs 'new-password'` and paste the output into
Cloudflare → Pages → lavindia-jewellery → Settings → Variables → `ADMIN_PASSWORD_HASH`.
