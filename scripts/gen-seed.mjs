// Generates db/seed.sql — categories, ≥150 demo products (is_demo=1), banners, coupons, policy pages.
// © Lavindia Jewellery. All rights reserved. Developed by Syed.
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const q = (s) => (s === null || s === undefined ? 'NULL' : typeof s === 'number' ? String(s) : `'${String(s).replace(/'/g, "''")}'`);
let seed = 20261128;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const pick = (a) => a[Math.floor(rnd() * a.length)];

const CATS = [
  ['rings', 'Rings', 'Statement, stackable and solitaire-style rings for every finger and every occasion.'],
  ['earrings', 'Earrings', 'Jhumkas, studs, hoops and drops — from everyday sparkle to festive grandeur.'],
  ['necklaces', 'Necklaces', 'Chokers, layered necklaces and pearl strands that frame every neckline.'],
  ['pendants', 'Pendants', 'Meaningful pendants on fine chains — hearts, initials, evil-eye and more.'],
  ['bracelets', 'Bracelets', 'Tennis, charm and cuff bracelets for effortless wrist stacks.'],
  ['bangles', 'Bangles', 'Traditional and modern bangles and kadas, in sets and singles.'],
  ['anklets', 'Anklets', 'Payals and delicate anklets — ghungroo, beaded and oxidised designs.'],
  ['chains', 'Chains', 'Rope, box and link chains — layer them or pair with your favourite pendant.'],
  ['mangalsutra', 'Mangalsutra', 'Modern and traditional mangalsutra designs for the everyday bride.'],
  ['nose-pins', 'Nose Pins', 'Tiny studs, rings and naths — subtle to statement.'],
  ['maang-tikka', 'Maang Tikka', 'Kundan, pearl and temple tikkas for festive and bridal looks.'],
  ['bridal-sets', 'Bridal Sets', 'Complete bridal sets — necklace, earrings and more, curated for your big day.'],
  ['gifting', 'Gifting', 'Gift-ready jewellery in our signature pink box. Thoughtful, elegant, ready to give.'],
  ['mens', "Men's", 'Chains, kadas, rings and bracelets designed for him.'],
];
const SUBS = [['studs', 'Studs', 'earrings'], ['jhumkas', 'Jhumkas', 'earrings'], ['hoops', 'Hoops', 'earrings'], ['drops', 'Drops', 'earrings']];

const NAMES = {
  rings: [['Aurelia Solitaire Ring', 'CZ'], ['Noor Stackable Band', 'Gold'], ['Gulaab Rose Gold Floral Ring', 'Rose Gold'], ['Rani Kundan Cocktail Ring', 'Kundan'], ['Ivy Pavé Eternity Ring', 'CZ'], ['Sitara Halo Ring', 'CZ'], ['Mehr Adjustable Twist Ring', 'Gold'], ['Leela Pearl Ring', 'Pearl'], ['Zoya Infinity Ring', 'Rose Gold'], ['Tara Emerald-Look Ring', 'Stone'], ['Kavya Minimal Band', 'Silver'], ['Ira Heart Ring', 'Rose Gold']],
  earrings: [['Rajwadi Gold Jhumkas', 'jhumkas'], ['Moti Pearl Drop Earrings', 'drops'], ['Chandni Diamond-Look Studs', 'studs'], ['Gulabi Rose Gold Hoops', 'hoops'], ['Meenakari Peacock Jhumkas', 'jhumkas'], ['Taara Star Studs', 'studs'], ['Noor Chandbali Earrings', 'drops'], ['Mini Huggie Hoops', 'hoops'], ['Kundan Teardrop Earrings', 'drops'], ['Temple Coin Jhumkas', 'jhumkas'], ['Solitaire CZ Studs', 'studs'], ['Twisted Gold Hoops', 'hoops'], ['Pearl Cluster Studs', 'studs'], ['Oxidised Silver Jhumkas', 'jhumkas']],
  necklaces: [['Layered Gold Necklace', 'Gold'], ['Maharani Kundan Choker', 'Kundan'], ['Classic Pearl Strand', 'Pearl'], ['Delicate CZ Necklace', 'CZ'], ['Lakshmi Temple Necklace', 'Gold'], ['Rose Gold Bar Necklace', 'Rose Gold'], ['Polki-Look Choker', 'Kundan'], ['Ruby-Look Collar Necklace', 'Stone'], ['Minimal Y-Necklace', 'Gold'], ['Emerald-Look Rani Haar', 'Stone'], ['Twin Pearl Layer Necklace', 'Pearl'], ['Floral CZ Necklace', 'CZ']],
  pendants: [['Dil Heart Pendant', 'Rose Gold'], ['Nazar Evil-Eye Pendant', 'Gold'], ['Initial Letter Pendant', 'Gold'], ['Solitaire Drop Pendant', 'CZ'], ['Om Pendant', 'Gold'], ['Moon & Star Pendant', 'Silver'], ['Butterfly Pendant', 'Rose Gold'], ['Clover Pendant', 'Gold'], ['Pearl Drop Pendant', 'Pearl'], ['Ganesha Pendant', 'Gold'], ['Infinity Pendant', 'Silver']],
  bracelets: [['Classic Tennis Bracelet', 'CZ'], ['Charm Bracelet', 'Gold'], ['Rose Gold Cuff', 'Rose Gold'], ['Pearl Bracelet', 'Pearl'], ['Evil-Eye Chain Bracelet', 'Gold'], ['Butterfly Link Bracelet', 'Rose Gold'], ['Bar Name Bracelet', 'Silver'], ['Flexi Kada Bracelet', 'Gold'], ['Heart Link Bracelet', 'Rose Gold'], ['Bead Stack Bracelet', 'Multi'], ['Infinity Bracelet', 'Silver']],
  bangles: [['Shagun Gold Bangle Set', 'Gold'], ['Stone-Studded Kada', 'Gold'], ['Meenakari Bangle Pair', 'Multi'], ['Slim Rose Gold Bangles', 'Rose Gold'], ['Rajputi Kada', 'Gold'], ['Pearl Edge Bangles', 'Pearl'], ['Oxidised Silver Bangles', 'Oxidised'], ['Temple Bangle Pair', 'Gold'], ['CZ Openable Bangle', 'CZ'], ['Kundan Bangle Set', 'Kundan'], ['Twisted Wire Bangles', 'Gold']],
  anklets: [['Ghungroo Silver Payal', 'Silver'], ['Delicate Gold Anklet', 'Gold'], ['Beaded Anklet', 'Multi'], ['Oxidised Payal', 'Oxidised'], ['Heart Charm Anklet', 'Rose Gold'], ['Pearl Anklet', 'Pearl'], ['Evil-Eye Anklet', 'Gold'], ['Bridal Payal Pair', 'Silver'], ['Butterfly Anklet', 'Rose Gold'], ['Layered Anklet', 'Gold']],
  chains: [['Classic Rope Chain', 'Gold'], ['Fine Box Chain', 'Gold'], ['Rose Gold Link Chain', 'Rose Gold'], ['Silver Curb Chain', 'Silver'], ['Singapore Chain', 'Gold'], ['Figaro Chain', 'Silver'], ['Ball Bead Chain', 'Gold'], ['Snake Chain', 'Gold'], ['Paperclip Chain', 'Rose Gold'], ['Twisted Chain', 'Gold']],
  mangalsutra: [['Nityam Black Bead Mangalsutra', 'Gold'], ['Short Diamond-Look Mangalsutra', 'CZ'], ['Traditional Long Mangalsutra', 'Gold'], ['Mangalsutra Bracelet', 'Gold'], ['Modern Solitaire Mangalsutra', 'CZ'], ['Vati Mangalsutra', 'Gold'], ['Rose Gold Mangalsutra', 'Rose Gold'], ['Double Line Mangalsutra', 'Gold'], ['Heart Mangalsutra', 'CZ'], ['Pendant Mangalsutra', 'Gold']],
  'nose-pins': [['Tiny CZ Nose Stud', 'CZ'], ['Pearl Nath', 'Pearl'], ['Rose Gold Nose Ring', 'Rose Gold'], ['Oxidised Nose Pin', 'Oxidised'], ['Flower Nose Pin', 'Gold'], ['Clip-On Nose Ring', 'Silver'], ['Bridal Nath', 'Kundan'], ['Star Nose Stud', 'Gold'], ['Hoop Nose Ring', 'Gold'], ['Leaf Nose Pin', 'Gold']],
  'maang-tikka': [['Kundan Maang Tikka', 'Kundan'], ['Pearl Tikka', 'Pearl'], ['Temple Maang Tikka', 'Gold'], ['Polki-Look Tikka', 'Kundan'], ['Chandbali Tikka', 'Gold'], ['Minimal CZ Tikka', 'CZ'], ['Borla Tikka', 'Gold'], ['Matha Patti', 'Kundan'], ['Ruby-Look Tikka', 'Stone'], ['Oxidised Tikka', 'Oxidised']],
  'bridal-sets': [['Shehzadi Kundan Bridal Set', 'Kundan'], ['Lakshmi Temple Bridal Set', 'Gold'], ['Polki-Look Choker Set', 'Kundan'], ['Pearl Bridal Set', 'Pearl'], ['Rani Haar Bridal Set', 'Gold'], ['Emerald-Look Bridal Set', 'Stone'], ['Ruby-Look Bridal Set', 'Stone'], ['CZ Reception Set', 'CZ'], ['Layered Bridal Set', 'Gold'], ['Antique Gold Bridal Set', 'Gold']],
  gifting: [['Pink Box Earrings Gift Set', 'Rose Gold'], ['Couple Rings Gift Box', 'Silver'], ['Pendant Gift Set', 'Gold'], ['Studs Gift Box', 'CZ'], ['Bracelet Gift Set', 'Rose Gold'], ['Mother’s Love Gift Set', 'Gold'], ['Sister Rakhi Gift Set', 'Gold'], ['Anniversary Gift Box', 'CZ'], ['Birthday Charm Gift Set', 'Rose Gold'], ['Bridesmaid Gift Set', 'Pearl']],
  mens: [['Men’s Gold Rope Chain', 'Gold'], ['Men’s Silver Kada', 'Silver'], ['Men’s Signet Ring', 'Gold'], ['Men’s Link Bracelet', 'Silver'], ['Men’s Rudraksha Bracelet', 'Multi'], ['Men’s Cuban Chain', 'Gold'], ['Men’s Om Pendant', 'Gold'], ['Men’s Black Band Ring', 'Oxidised'], ['Men’s Leather Bracelet', 'Multi'], ['Men’s Kada Bracelet', 'Gold']],
};

const PRICE = { rings: [399, 1899], earrings: [349, 2499], necklaces: [899, 4999], pendants: [499, 1799], bracelets: [499, 2299], bangles: [699, 3499], anklets: [399, 1599], chains: [499, 2499], mangalsutra: [999, 3999], 'nose-pins': [199, 999], 'maang-tikka': [499, 1999], 'bridal-sets': [2999, 12999], gifting: [799, 2999], mens: [699, 3499] };
const OCCASION = { rings: ['Daily Wear', 'Party', 'Gifting'], earrings: ['Festive', 'Daily Wear', 'Party', 'Office'], necklaces: ['Party', 'Festive', 'Bridal'], pendants: ['Daily Wear', 'Gifting', 'Office'], bracelets: ['Daily Wear', 'Party', 'Gifting'], bangles: ['Festive', 'Bridal'], anklets: ['Daily Wear', 'Festive'], chains: ['Daily Wear', 'Office'], mangalsutra: ['Daily Wear', 'Bridal'], 'nose-pins': ['Daily Wear', 'Festive'], 'maang-tikka': ['Bridal', 'Festive'], 'bridal-sets': ['Bridal'], gifting: ['Gifting'], mens: ['Daily Wear', 'Party'] };
const MATERIAL = { Gold: ['Gold Plated Brass', '22K Plated'], 'Rose Gold': ['Rose Gold Plated 925 Silver', '18K Plated'], Silver: ['925 Sterling Silver', '925'], CZ: ['925 Sterling Silver with CZ', '925'], Kundan: ['Gold Plated Alloy with Kundan', '22K Plated'], Pearl: ['Gold Plated Brass with Shell Pearls', '18K Plated'], Stone: ['Gold Plated Brass with Semi-precious Stones', '22K Plated'], Oxidised: ['Oxidised German Silver', ''], Multi: ['Mixed Metal', ''] };
const COLOUR = { Gold: 'Gold', 'Rose Gold': 'Rose Gold', Silver: 'Silver', CZ: 'Silver', Kundan: 'Gold', Pearl: 'Gold', Stone: 'Multi', Oxidised: 'Oxidised', Multi: 'Multi' };
const VARIANTS = { rings: [{ name: 'Ring size', options: ['6', '7', '8', '9', '10', '11', '12', 'Adjustable'] }], chains: [{ name: 'Chain length', options: ['16 inch', '18 inch', '20 inch', '22 inch'] }], pendants: [{ name: 'Chain length', options: ['16 inch', '18 inch', '20 inch'] }], bangles: [{ name: 'Bangle size', options: ['2.4', '2.6', '2.8'] }], bracelets: [{ name: 'Wrist size', options: ['Small', 'Medium', 'Large'] }], mens: [] };

const codes = new Set();
const code = () => { let c; do { c = `JW-${crypto.randomInt(10000, 100000)}`; } while (codes.has(c)); codes.add(c); return c; };
const slug = (s) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const sql = [];
sql.push('DELETE FROM products WHERE is_demo = 1;');
CATS.forEach(([s, n, d], i) => sql.push(`INSERT OR IGNORE INTO categories (slug, name, description, sort, image, seo_title, seo_desc) VALUES (${q(s)}, ${q(n)}, ${q(d)}, ${i}, ${q(`/img/p/${s}-1a-480.webp`)}, ${q(`${n} for Women & Men Online | Lavindia Jewellery`)}, ${q(d)});`));
SUBS.forEach(([s, n, p], i) => sql.push(`INSERT OR IGNORE INTO categories (slug, name, parent_id, sort, image, description) VALUES (${q(s)}, ${q(n)}, (SELECT id FROM categories WHERE slug = ${q(p)}), ${i}, ${q(`/img/p/earrings-${(i % 4) + 1}a-480.webp`)}, ${q(`${n} earrings — handpicked designs from Lavindia Jewellery.`)});`));

let count = 0;
const ago = (days) => new Date(Date.now() - days * 86400e3).toISOString();
for (const [cat] of CATS) {
  for (const [name, attr] of NAMES[cat]) {
    const sub = cat === 'earrings' ? attr : null;
    const look = cat === 'earrings' ? pick(['Gold', 'Pearl', 'CZ', 'Kundan', 'Rose Gold', 'Oxidised']) : attr;
    const [lo, hi] = PRICE[cat];
    const price = Math.round((lo + rnd() * (hi - lo)) / 10) * 10 - 1;
    const off = pick([0, 15, 20, 25, 30, 35, 40]);
    const mrp = off ? Math.round(price / (1 - off / 100) / 10) * 10 - 1 : price;
    const [material, purity] = MATERIAL[look] ?? MATERIAL.Gold;
    const n = (count % 4) + 1;
    // 4 images per product from the 12 category views; primary rotates so neighbouring cards look different
    const order = [n, (n % 4) + 1, ((n + 1) % 4) + 1, ((n + 2) % 4) + 1];
    const looks = ['a', 'b', 'c'];
    const L = looks[count % 3];
    const images = [
      { url: `/img/p/${cat}-${order[0]}${L}-1000.webp`, alt: `${name} — front view` },
      { url: `/img/p/${cat}-${order[1]}${looks[(count + 1) % 3]}-1000.webp`, alt: `${name} — angle view` },
      { url: `/img/p/${cat}-${order[0]}c-1000.webp`, alt: `${name} — close-up detail` },
      { url: `/img/p/${cat}-${order[2]}${looks[(count + 2) % 3]}-1000.webp`, alt: `${name} — styled view` },
    ].filter((v, i, a) => a.findIndex((x) => x.url === v.url) === i);
    const badges = [];
    if (count % 5 === 0) badges.push('New');
    if (count % 7 === 2) badges.push('Bestseller');
    if (off >= 30) badges.push('Sale');
    const stock = pick([0, 2, 3, 5, 8, 12, 15, 20, 25, 30, 40]);
    const occ = pick(OCCASION[cat]);
    const c = code();
    const desc = `${name} is designed to bring effortless elegance to your ${occ.toLowerCase()} look. Crafted in ${material.toLowerCase()} with a mirror-smooth finish, it is lightweight, comfortable and skin-friendly for long hours of wear.\n\nEach piece is quality-checked by our team and arrives in Lavindia Jewellery's signature pink gift box — ready to wear or to gift.`;
    const care = 'Store in the pouch provided, away from moisture. Avoid contact with perfume, water and lotions. Wipe gently with a soft dry cloth after use.';
    const tags = [cat, look.toLowerCase(), occ.toLowerCase(), ...(sub ? [sub] : [])];
    const catExpr = sub ? `(SELECT id FROM categories WHERE slug = ${q(sub)})` : `(SELECT id FROM categories WHERE slug = ${q(cat)})`;
    sql.push(`INSERT INTO products (code, slug, name, category_id, price, mrp, stock, material, purity, weight, dimensions, occasion, colour, description, care, tags, badges, images, variants, status, is_featured, is_demo, seo_title, seo_desc, sales_count, created_at, updated_at) VALUES (${[
      q(c), q(`${slug(name)}-${c.slice(3)}`), q(name), catExpr, price, mrp, stock, q(material), q(purity), q(`${(1 + rnd() * 30).toFixed(1)} g`),
      q(cat === 'rings' ? 'Band width 2–6 mm' : `${(1 + rnd() * 6).toFixed(1)} cm length`), q(occ), q(COLOUR[look] ?? 'Gold'), q(desc), q(care),
      q(JSON.stringify(tags)), q(JSON.stringify(badges)), q(JSON.stringify(images)), q(JSON.stringify(VARIANTS[cat] ?? [])), q('published'),
      count % 6 === 0 ? 1 : 0, 1, q(`${name} | ${c} | Lavindia Jewellery`), q(`Buy ${name} (${c}) online at Lavindia Jewellery. ${material}, ${occ} wear. Easy WhatsApp ordering with UPI, delivery across India.`),
      Math.floor(rnd() * 120), q(ago(count % 60)), q(ago(count % 60)),
    ].join(', ')});`);
    count++;
  }
}

// Banners
const banners = [
  ['hero', 'The Bridal Edit', 'Kundan, polki-look and temple sets — handpicked for your big day.', 'Shop bridal', '/c/bridal-sets', '/img/brand/hero-1-desktop.webp', '/img/brand/hero-1-mobile.webp', 0],
  ['hero', 'Everyday Sparkle', 'Rings, studs and fine chains you will never want to take off.', 'Shop new arrivals', '/shop?sort=new', '/img/brand/hero-2-desktop.webp', '/img/brand/hero-2-mobile.webp', 1],
  ['hero', 'Festive Glow', 'Up to 40% off on festive jhumkas, bangles and maang tikkas.', 'Explore offers', '/shop?sort=discount', '/img/brand/hero-3-desktop.webp', '/img/brand/hero-3-mobile.webp', 2],
];
banners.forEach(([t, title, sub, cta, link, d, m, s]) => sql.push(`INSERT INTO banners (type, title, subtitle, cta_label, link, image_desktop, image_mobile, sort) VALUES (${[t, title, sub, cta, link, d, m].map(q).join(', ')}, ${s});`));
sql.push(`INSERT INTO banners (type, text, link, bg, fg) VALUES ('announcement', 'Free shipping across India on orders above ₹999 · Use code WELCOME10 for 10% off your first order', '/shop', '#3A0F2E', '#FFD1F2');`);
sql.push(`INSERT INTO banners (type, title, subtitle, cta_label, link, image_desktop, sort) VALUES ('promo', 'Under ₹999', 'Pretty picks for every day', 'Shop now', '/shop?max=999', '/img/p/earrings-2a-1000.webp', 0), ('promo', 'Gift in pink', 'Ready-to-gift sets', 'Find a gift', '/c/gifting', '/img/p/gifting-1a-1000.webp', 1), ('promo', 'For him', 'Chains, kadas & rings', 'Shop men', '/c/mens', '/img/p/mens-1a-1000.webp', 2);`);
sql.push(`INSERT INTO banners (type, text, link, bg, fg, is_active) VALUES ('floating', 'Festive offer: extra 5% off with FESTIVE5', '/shop?sort=discount', '#B0126F', '#FFFFFF', 1);`);
sql.push(`INSERT INTO banners (type, title, subtitle, cta_label, link, image_desktop, is_active) VALUES ('popup', 'Welcome to Lavindia Jewellery', 'Enjoy 10% off your first order with code WELCOME10.', 'Start shopping', '/shop', '/img/p/gifting-3a-480.webp', 1);`);

// Coupons
sql.push(`INSERT OR IGNORE INTO coupons (code, type, value, min_cart, max_discount, first_order_only, description) VALUES ('WELCOME10', 'percent', 10, 499, 500, 1, '10% off your first order (max ₹500)'), ('FESTIVE5', 'percent', 5, 999, 0, 0, 'Extra 5% off on orders above ₹999'), ('FLAT200', 'flat', 200, 1999, 0, 0, '₹200 off on orders above ₹1,999');`);

// Policy pages
const pages = {
  'shipping-returns': ['Shipping & Returns', '<h2>Shipping</h2><p>We ship across India. Orders are dispatched within 1–2 working days after payment confirmation and usually arrive in 3–7 working days. Shipping is free on orders above ₹999; a flat fee applies below that.</p><h2>Returns & exchanges</h2><p>If your piece arrives damaged or incorrect, message us on WhatsApp within 48 hours of delivery with an unboxing video. We will arrange a replacement or refund. For hygiene reasons, earrings and nose pins cannot be returned unless damaged.</p>'],
  privacy: ['Privacy Policy', '<p>We collect only the details needed to deliver your order — name, phone, email (optional) and address. Your details are used only to process and deliver your order and are never sold. Payments are made directly by UPI; we never see or store your bank or card details. Contact us on WhatsApp to request deletion of your data.</p>'],
  terms: ['Terms & Conditions', '<p>All prices are in Indian Rupees and include applicable taxes. Orders are confirmed after payment is received via UPI and verified by our team. Product colours may vary slightly due to lighting and screen settings. All designs, photographs and content on this website are the property of Lavindia Jewellery and may not be copied or reproduced.</p>'],
  'care-guide': ['Jewellery Care Guide', '<h2>How do I keep my jewellery shining?</h2><p>Put your jewellery on last and take it off first. Keep it away from perfume, water, sweat and lotions.</p><h2>How should I store it?</h2><p>Store each piece separately in the pouch or box provided, in a cool dry place. Add a silica sachet to prevent tarnish.</p><h2>How do I clean it?</h2><p>Wipe gently with a soft, dry cotton cloth after each use. Avoid chemical cleaners and ultrasonic machines for plated jewellery.</p>'],
  'size-guide': ['Size Guide', '<h2>How do I find my ring size?</h2><p>Wrap a thin strip of paper around your finger, mark where it meets, and measure the length in millimetres. 51 mm ≈ size 6, 54 mm ≈ size 7, 57 mm ≈ size 8, 60 mm ≈ size 9, 62 mm ≈ size 10. When in doubt choose the larger size or an adjustable design.</p><h2>How do I find my bangle size?</h2><p>Bring your thumb and little finger together and measure around the widest part of your hand. 2.4 ≈ 54 mm, 2.6 ≈ 57 mm, 2.8 ≈ 60 mm inner diameter.</p>'],
  faq: ['Frequently Asked Questions', '<h3>How do I place an order?</h3><p>Add items to your bag, enter your delivery details and tap “Order on WhatsApp”. Your order details are sent to us on WhatsApp automatically.</p><h3>How do I pay?</h3><p>We reply on WhatsApp with our UPI QR code. Pay with any UPI app (GPay, PhonePe, Paytm) and share the payment screenshot. We confirm your order immediately.</p><h3>Is cash on delivery available?</h3><p>Currently we accept UPI payments only, which keeps prices low and orders secure.</p><h3>How long does delivery take?</h3><p>Orders are dispatched within 1–2 working days and arrive in 3–7 working days across India.</p><h3>Is the jewellery skin-friendly?</h3><p>Yes. Our pieces are nickel-safe and finished for comfortable, long-hour wear.</p><h3>Can I find a product by its code?</h3><p>Yes — every product has a unique code like JW-12345. Type it into the search bar to find it instantly.</p>'],
};
for (const [s, [t, b]] of Object.entries(pages)) sql.push(`INSERT OR IGNORE INTO pages (slug, title, body_html) VALUES (${q(s)}, ${q(t)}, ${q(b)});`);

fs.writeFileSync(path.join(root, 'db/seed.sql'), sql.join('\n') + '\n');
console.log(`seed.sql written: ${count} products, ${CATS.length + SUBS.length} categories`);
