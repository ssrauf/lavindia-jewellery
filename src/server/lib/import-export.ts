/** Shared import/export helpers. Keep these deterministic so browser and D1 routes can be tested independently. */

export type ImportError = { row: number; message: string };

export const IMPORT_COLUMNS = [
  'code', 'name', 'category', 'category_id', 'price', 'mrp', 'stock', 'material', 'purity', 'weight',
  'dimensions', 'occasion', 'colour', 'description', 'care', 'tags', 'badges', 'images', 'variants',
  'status', 'publish_at', 'is_featured', 'seo_title', 'seo_desc',
] as const;

export const MAX_IMPORT_ROWS = 12;

export interface CsvParseResult {
  headers: string[];
  rows: Record<string, string>[];
  errors: string[];
}

/** RFC 4180-compatible CSV parser, including quoted commas, quotes and newlines. */
export function parseCsv(text: string): CsvParseResult {
  const records: string[][] = [];
  let record: string[] = [];
  let cell = '';
  let quoted = false;
  let justClosedQuote = false;
  const errors: string[] = [];

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') { cell += '"'; i += 1; }
        else { quoted = false; justClosedQuote = true; }
      } else cell += ch;
      continue;
    }
    if (ch === '"' && cell.length === 0) { quoted = true; justClosedQuote = false; continue; }
    if (justClosedQuote && ch !== ',' && ch !== '\n' && ch !== '\r') {
      errors.push('Unexpected characters after a closing quote.');
      justClosedQuote = false;
    }
    if (ch === ',') { record.push(cell); cell = ''; justClosedQuote = false; continue; }
    if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      record.push(cell); cell = ''; justClosedQuote = false;
      if (record.some((value) => value !== '')) records.push(record);
      record = [];
      continue;
    }
    cell += ch;
  }
  if (quoted) errors.push('Unclosed quoted field.');
  if (cell !== '' || record.length) { record.push(cell); if (record.some((value) => value !== '')) records.push(record); }
  if (!records.length) return { headers: [], rows: [], errors };

  const headers = records[0].map((value) => value.trim().replace(/^\uFEFF/, ''));
  const seen = new Set<string>();
  headers.forEach((header) => {
    if (!header) errors.push('CSV header contains an empty column name.');
    if (seen.has(header.toLowerCase())) errors.push(`Duplicate CSV column "${header}".`);
    seen.add(header.toLowerCase());
  });
  const rows = records.slice(1).map((values, index) => {
    if (values.length > headers.length) errors.push(`Row ${index + 2} has more cells than the header.`);
    const row: Record<string, string> = {};
    headers.forEach((header, column) => { if (header) row[header] = values[column] ?? ''; });
    return row;
  });
  return { headers, rows, errors };
}

function parsedArray(value: unknown): unknown[] | null {
  if (value == null) return [];
  if (Array.isArray(value)) return value;
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (!text) return [];
  if (text.startsWith('[')) {
    try { const parsed = JSON.parse(text); return Array.isArray(parsed) ? parsed : null; } catch { return null; }
  }
  return text.split('|').map((part) => part.trim()).filter(Boolean);
}

export function normalizeList(value: unknown): string[] {
  const values = parsedArray(value);
  return (values ?? []).map((item) => typeof item === 'string' ? item.trim() : String(item ?? '').trim()).filter(Boolean);
}

export function normalizeImages(value: unknown, defaultAlt = ''): { url: string; alt: string }[] {
  const values = parsedArray(value);
  if (values === null) throw new Error('images must be a JSON array or a pipe-separated list of URLs.');
  return values.map((item) => {
    if (typeof item === 'string') return { url: item.trim(), alt: defaultAlt };
    if (!item || typeof item !== 'object') throw new Error('each image must be an object with url and alt, or a URL string.');
    const image = item as Record<string, unknown>;
    return { url: String(image.url ?? '').trim(), alt: String(image.alt ?? defaultAlt).trim() };
  }).filter((image) => image.url);
}

export function normalizeVariants(value: unknown): { name: string; options: string[] }[] {
  const values = parsedArray(value);
  if (values === null) throw new Error('variants must be a JSON array.');
  return values.map((item) => {
    if (!item || typeof item !== 'object') throw new Error('each variant must have a name and options.');
    const variant = item as Record<string, unknown>;
    return { name: String(variant.name ?? '').trim(), options: normalizeList(variant.options) };
  });
}

/** Convert spreadsheet-friendly scalar/list fields to the shape consumed by productSchema. */
export function normalizeImportRow(input: Record<string, unknown>): Record<string, unknown> {
  const row = { ...input };
  const code = String(row.code ?? '').trim().toUpperCase();
  const name = String(row.name ?? '').trim();
  return {
    ...row,
    code,
    name,
    tags: normalizeList(row.tags),
    badges: normalizeList(row.badges),
    images: normalizeImages(row.images, name),
    variants: normalizeVariants(row.variants),
    is_featured: ['1', 'true', 'yes', 'y', 'on'].includes(String(row.is_featured ?? '0').trim().toLowerCase()) ? 1 : 0,
  };
}

/** Prefix dangerous leading characters so CSV exports cannot become spreadsheet formulas. */
export function sanitizeSpreadsheetCell(value: unknown): string {
  const text = String(value ?? '');
  return /^[=+\-@]/.test(text.trimStart()) ? `'${text}` : text;
}

export function csvEscape(value: unknown): string {
  return `"${sanitizeSpreadsheetCell(value).replaceAll('"', '""')}"`;
}

export function flattenProduct(product: Record<string, unknown>): Record<string, string | number> {
  return {
    code: String(product.code ?? ''), name: String(product.name ?? ''), category: String(product.category_name ?? product.category ?? ''),
    category_id: product.category_id == null || product.category_id === '' ? '' : Number(product.category_id), price: Number(product.price ?? 0), mrp: Number(product.mrp ?? 0), stock: Number(product.stock ?? 0),
    material: String(product.material ?? ''), purity: String(product.purity ?? ''), weight: String(product.weight ?? ''), dimensions: String(product.dimensions ?? ''),
    occasion: String(product.occasion ?? ''), colour: String(product.colour ?? ''), description: String(product.description ?? ''), care: String(product.care ?? ''),
    tags: JSON.stringify(product.tags ?? []), badges: JSON.stringify(product.badges ?? []), images: JSON.stringify(product.images ?? []), variants: JSON.stringify(product.variants ?? []),
    status: String(product.status ?? 'draft'), publish_at: String(product.publish_at ?? ''), is_featured: Number(product.is_featured ?? 0),
    seo_title: String(product.seo_title ?? ''), seo_desc: String(product.seo_desc ?? ''),
  };
}

export function productsToCsv(products: Record<string, unknown>[]): string {
  const header = IMPORT_COLUMNS.join(',');
  const rows = products.map((product) => {
    const flat = flattenProduct(product);
    return IMPORT_COLUMNS.map((column) => csvEscape(flat[column])).join(',');
  });
  return [header, ...rows].join('\r\n') + '\r\n';
}
