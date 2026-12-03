import { useEffect, useMemo, useState } from 'react';
import {
  Alert, Box, Button, Card, CardContent, Chip, CircularProgress, Divider, FormControl, InputLabel, MenuItem,
  Select, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import { Download, FileUpload, Refresh, UploadFile } from '@mui/icons-material';
import { api, save, type Category, type Product } from '../api/client';

type Row = Record<string, unknown>;
type RowError = { row: number; message: string };
type PreviewRow = Partial<Product> & { code?: string; category_name?: string; action?: 'create' | 'update'; source_row?: number };
type DryRun = { row_count: number; valid_rows: number; created: number; updated: number; errors: RowError[]; preview: PreviewRow[]; can_commit: boolean };
type ImportResponse = Partial<DryRun> & { created?: number; updated?: number; errors?: RowError[]; preview?: PreviewRow[] };
type Scope = 'all' | 'filter' | 'category' | 'single';
type Format = 'csv' | 'xlsx' | 'json';

const COLUMNS = [
  'code', 'name', 'category', 'category_id', 'price', 'mrp', 'stock', 'material', 'purity', 'weight', 'dimensions',
  'occasion', 'colour', 'description', 'care', 'tags', 'badges', 'images', 'variants', 'status', 'publish_at',
  'is_featured', 'seo_title', 'seo_desc',
];

function Surface({ children, sx }: { children: React.ReactNode; sx?: object }) {
  return <Card sx={sx}><CardContent sx={{ p: { xs: 2, md: 3 }, '&:last-child': { pb: { xs: 2, md: 3 } } }}>{children}</CardContent></Card>;
}
function PageHeader({ title, subtitle }: { title: string; subtitle: string }) {
  return <Stack sx={{ mb: 3 }} gap={.5}><Typography variant="h4" sx={{ fontSize: { xs: 30, md: 38 } }}>{title}</Typography><Typography color="text.secondary">{subtitle}</Typography></Stack>;
}
function money(value: unknown) { return `₹${Number(value || 0).toLocaleString('en-IN')}`; }
function text(value: unknown) { return String(value ?? ''); }
function formulaSafe(value: unknown) { const valueText = text(value); return /^[=+\-@]/.test(valueText.trimStart()) ? `'${valueText}` : valueText; }
function csvEscape(value: unknown) { return `"${formulaSafe(value).replaceAll('"', '""')}"`; }
function download(content: BlobPart, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a'); link.href = url; link.download = name; link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 500);
}
function listValue(value: unknown) { return Array.isArray(value) ? value : text(value).trim() ? text(value).split('|').map((x) => x.trim()).filter(Boolean) : []; }
function normalizeImportResponse(result: ImportResponse, inputRowCount: number): DryRun {
  const errors = Array.isArray(result.errors) ? result.errors : [];
  const preview = Array.isArray(result.preview) ? result.preview : [];
  const row_count = Number.isInteger(result.row_count) ? Number(result.row_count) : inputRowCount;
  const valid_rows = Number.isInteger(result.valid_rows) ? Number(result.valid_rows) : preview.length;
  const created = Number.isInteger(result.created) ? Number(result.created) : preview.filter((row) => row.action === 'create').length;
  const updated = Number.isInteger(result.updated) ? Number(result.updated) : preview.filter((row) => row.action === 'update').length;
  const can_commit = typeof result.can_commit === 'boolean' ? result.can_commit : errors.length === 0 && valid_rows === row_count;
  return { row_count, valid_rows, created, updated, errors, preview, can_commit };
}
function flatten(product: Product): Row {
  return {
    code: text(product.code), name: text(product.name), category: text(product.category_name), category_id: product.category_id == null ? '' : product.category_id,
    price: product.price, mrp: product.mrp, stock: product.stock, material: text(product.material), purity: text(product.purity),
    weight: text(product.weight), dimensions: text(product.dimensions), occasion: text(product.occasion), colour: text(product.colour),
    description: text(product.description), care: text(product.care), tags: JSON.stringify(product.tags || []), badges: JSON.stringify(product.badges || []),
    images: JSON.stringify(product.images || []), variants: JSON.stringify(product.variants || []), status: text(product.status), publish_at: text(product.publish_at),
    is_featured: product.is_featured, seo_title: text(product.seo_title), seo_desc: text(product.seo_desc),
  };
}
function toCsv(products: Product[]) {
  return [COLUMNS.join(','), ...products.map((product) => { const row = flatten(product); return COLUMNS.map((column) => csvEscape(row[column])).join(','); })].join('\r\n') + '\r\n';
}

/** RFC 4180 CSV reader; quoted commas, quotes, CRLF and embedded newlines are preserved. */
function parseCsv(source: string): { rows: Row[]; errors: RowError[] } {
  const records: string[][] = []; let record: string[] = []; let cell = ''; let quoted = false; let closed = false;
  const errors: RowError[] = [];
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    if (quoted) { if (ch === '"') { if (source[i + 1] === '"') { cell += '"'; i += 1; } else { quoted = false; closed = true; } } else cell += ch; continue; }
    if (ch === '"' && cell.length === 0) { quoted = true; closed = false; continue; }
    if (closed && ch !== ',' && ch !== '\n' && ch !== '\r') { errors.push({ row: records.length + 2, message: 'Unexpected characters after a closing quote.' }); closed = false; }
    if (ch === ',') { record.push(cell); cell = ''; closed = false; continue; }
    if (ch === '\n' || ch === '\r') { if (ch === '\r' && source[i + 1] === '\n') i += 1; record.push(cell); cell = ''; closed = false; if (record.some((x) => x !== '')) records.push(record); record = []; continue; }
    cell += ch;
  }
  if (quoted) errors.push({ row: 0, message: 'CSV has an unclosed quoted field.' });
  if (cell !== '' || record.length) { record.push(cell); if (record.some((x) => x !== '')) records.push(record); }
  if (!records.length) return { rows: [], errors: [{ row: 0, message: 'CSV has no header or data rows.' }] };
  const headers = records[0].map((x) => x.trim().replace(/^\uFEFF/, ''));
  const seen = new Set<string>();
  headers.forEach((header) => { if (!header) errors.push({ row: 1, message: 'CSV has an empty header.' }); if (seen.has(header.toLowerCase())) errors.push({ row: 1, message: `Duplicate header "${header}".` }); seen.add(header.toLowerCase()); });
  const rows = records.slice(1).map((values, index) => {
    if (values.length > headers.length) errors.push({ row: index + 2, message: 'More cells than headers.' });
    return Object.fromEntries(headers.filter(Boolean).map((header, column) => [header, values[column] ?? ''])) as Row;
  });
  return { rows, errors };
}

function parseJson(source: string): Row[] {
  const value = JSON.parse(source) as unknown;
  const rows = Array.isArray(value) ? value : value && typeof value === 'object' && Array.isArray((value as { items?: unknown }).items) ? (value as { items: unknown[] }).items : null;
  if (!rows || !rows.every((row) => row && typeof row === 'object' && !Array.isArray(row))) throw new Error('JSON must be an array of product objects (or an {"items": [...]} export).');
  return rows as Row[];
}

function ImportExport() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [sourceRows, setSourceRows] = useState<Row[]>([]);
  const [preview, setPreview] = useState<PreviewRow[]>([]);
  const [errors, setErrors] = useState<RowError[]>([]);
  const [summary, setSummary] = useState<DryRun | null>(null);
  const [fileName, setFileName] = useState('');
  const [busy, setBusy] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const [scope, setScope] = useState<Scope>('all');
  const [format, setFormat] = useState<Format>('csv');
  const [filter, setFilter] = useState('');
  const [category, setCategory] = useState('all');
  const [singleCode, setSingleCode] = useState('');
  const [status, setStatus] = useState('all');
  const [notice, setNotice] = useState<{ severity: 'success' | 'info' | 'warning' | 'error'; text: string } | null>(null);

  useEffect(() => { api<Category[]>('/api/admin/categories').then(setCategories).catch(() => setNotice({ severity: 'error', text: 'Could not load categories. Refresh and try again.' })); }, []);
  const templateCategory = categories[0]?.name || '';
  const canCommit = !!summary && summary.errors.length === 0 && summary.valid_rows === summary.row_count && sourceRows.length === summary.row_count && !busy;
  const errorCount = summary?.errors.length ?? errors.length;

  async function inspectFile(file?: File) {
    if (!file) return;
    setBusy(true); setFileName(file.name); setNotice(null); setSummary(null); setPreview([]); setErrors([]); setSourceRows([]);
    try {
      const lower = file.name.toLowerCase(); let rows: Row[]; let parseErrors: RowError[] = [];
      if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
        const XLSX = await import('xlsx');
        const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: false });
        const first = workbook.SheetNames[0]; if (!first) throw new Error('Workbook has no sheets.');
        rows = XLSX.utils.sheet_to_json<Row>(workbook.Sheets[first], { defval: '', raw: false });
      } else if (lower.endsWith('.json')) rows = parseJson(await file.text());
      else if (lower.endsWith('.csv')) { const parsed = parseCsv(await file.text()); rows = parsed.rows; parseErrors = parsed.errors; }
      else throw new Error('Choose a .csv, .json or .xlsx file.');
      if (rows.length > 12) throw new Error(`This file has ${rows.length} rows. The safe batch limit is 12; nothing was uploaded.`);
      if (!rows.length) throw new Error('The file has no data rows.');
      if (parseErrors.length) {
        setSourceRows(rows);
        setSummary({ row_count: rows.length, valid_rows: 0, created: 0, updated: 0, errors: parseErrors, preview: [], can_commit: false });
        setErrors(parseErrors);
        setNotice({ severity: 'error', text: `Could not validate ${parseErrors.length} CSV structure issue(s) across ${rows.length} data row(s).` });
        return;
      }
      setSourceRows(rows);
      const response = await save<ImportResponse>('/api/admin/import', { rows, dry_run: true }, 'POST');
      const result = normalizeImportResponse(response, rows.length);
      setSummary(result); setPreview(result.preview || []); setErrors(result.errors || []);
      setNotice({ severity: result.errors.length ? 'warning' : 'success', text: result.errors.length ? `Dry-run found ${result.errors.length} error(s); no rows were written.` : `Dry-run passed for all ${result.row_count} rows. Review and confirm.` });
    } catch (error) { setNotice({ severity: 'error', text: error instanceof Error ? error.message : 'Could not read this file.' }); }
    finally { setBusy(false); }
  }

  async function commit() {
    if (!canCommit) { setNotice({ severity: 'warning', text: 'Fix every error before committing. No partial import is allowed.' }); return; }
    setBusy(true);
    try {
      const response = await save<ImportResponse>('/api/admin/import', { rows: sourceRows, dry_run: false }, 'POST');
      const result = normalizeImportResponse(response, sourceRows.length);
      setSummary(result); setPreview(result.preview || []); setErrors(result.errors || []);
      if (result.errors.length) setNotice({ severity: 'error', text: `Commit rejected: ${result.errors.length} error(s). No rows were written.` });
      else setNotice({ severity: 'success', text: `Import committed: ${result.created} created, ${result.updated} updated.` });
    } catch (error) { setNotice({ severity: 'error', text: error instanceof Error ? error.message : 'Import commit failed; no partial commit was accepted.' }); }
    finally { setBusy(false); }
  }

  function downloadTemplate() {
    if (!templateCategory) { setNotice({ severity: 'warning', text: 'Categories are still loading; template is not ready yet.' }); return; }
    const row: Row = { code: '', name: 'Sample Earrings', category: templateCategory, category_id: '', price: 1999, mrp: 2499, stock: 10, material: 'Gold Plated Brass', purity: '', weight: '', dimensions: '', occasion: 'Daily Wear', colour: 'Gold', description: 'Replace this sample row with your product details.', care: '', tags: ['sample'], badges: [], images: [{ url: '/img/example.webp', alt: 'Sample Earrings' }], variants: [], status: 'draft', publish_at: '', is_featured: 0, seo_title: '', seo_desc: '' };
    download(toCsv([row as unknown as Product]), 'lavindia-product-template.csv', 'text/csv;charset=utf-8');
  }

  async function exportData() {
    setExportBusy(true); setNotice(null);
    try {
      const query = new URLSearchParams();
      if (scope === 'filter' && filter.trim()) query.set('q', filter.trim());
      if (scope === 'category' && category !== 'all') query.set('category_id', category);
      if (scope === 'single' && singleCode.trim()) query.set('code', singleCode.trim().toUpperCase());
      if (status !== 'all') query.set('status', status);
      const result = await api<{ items: Product[]; total: number; truncated: boolean }>(`/api/admin/export?${query}`);
      if (result.truncated) throw new Error('Server reported a truncated export; download was cancelled.');
      if (!result.items.length) { setNotice({ severity: 'warning', text: 'No products match this export scope.' }); return; }
      const suffix = scope === 'single' ? singleCode.trim().toUpperCase() || 'product' : 'products';
      if (format === 'json') download(JSON.stringify(result.items, null, 2), `lavindia-${suffix}.json`, 'application/json;charset=utf-8');
      else if (format === 'csv') download(toCsv(result.items), `lavindia-${suffix}.csv`, 'text/csv;charset=utf-8');
      else {
        const XLSX = await import('xlsx');
        const sheet = XLSX.utils.json_to_sheet(result.items.map(flatten), { header: COLUMNS });
        const book = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book, sheet, 'Products');
        XLSX.writeFile(book, `lavindia-${suffix}.xlsx`);
      }
      setNotice({ severity: 'success', text: `Exported all ${result.total} matching row(s) as ${format.toUpperCase()}.` });
    } catch (error) { setNotice({ severity: 'error', text: error instanceof Error ? error.message : 'Export failed.' }); }
    finally { setExportBusy(false); }
  }

  return <>
    <PageHeader title="Import / Export" subtitle="Move the catalogue safely with complete-row validation, honest counts, and reversible previews." />
    {notice && <Alert severity={notice.severity} onClose={() => setNotice(null)} sx={{ mb: 2 }}>{notice.text}</Alert>}
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '1.15fr .85fr' }, gap: 2 }}>
      <Surface>
        <Stack gap={1.5}>
          <Stack direction="row" alignItems="center" gap={1}><UploadFile color="primary" /><Typography variant="h6">Import products</Typography></Stack>
          <Typography color="text.secondary" variant="body2">CSV (including quoted commas/newlines), JSON, or XLSX. Required: name, real category, price and MRP. Blank code creates a product; an existing JW code updates only that product.</Typography>
          <Alert severity="info">Cloudflare Free: import up to 12 rows at a time. Split larger files and keep the header in each file. The server validates every row before any write; one error rejects the entire commit.</Alert>
          <Stack direction={{ xs: 'column', sm: 'row' }} gap={1} alignItems={{ sm: 'center' }}>
            <Button component="label" variant="contained" startIcon={busy ? <CircularProgress size={18} color="inherit" /> : <UploadFile />} disabled={busy}>{busy ? 'Checking…' : 'Choose file'}<input hidden type="file" accept=".csv,.json,.xlsx,.xls" onChange={(event) => { void inspectFile(event.target.files?.[0]); event.currentTarget.value = ''; }} /></Button>
            <Button variant="outlined" startIcon={<Download />} disabled={!categories.length || busy} onClick={downloadTemplate}>Blank-code CSV template</Button>
            {fileName && <Typography variant="body2" color="text.secondary" noWrap>{fileName}</Typography>}
          </Stack>
          {summary && <Stack direction="row" gap={1} flexWrap="wrap" aria-label="Import row counts"><Chip color="info" label={`Rows read ${summary.row_count}`} /><Chip color="success" label={`Valid ${summary.valid_rows}`} /><Chip color={summary.created ? 'primary' : 'default'} label={`Creates ${summary.created}`} /><Chip color={summary.updated ? 'secondary' : 'default'} label={`Updates ${summary.updated}`} /><Chip color={errorCount ? 'error' : 'success'} label={`Errors ${errorCount}`} /></Stack>}
          {preview.length > 0 && <><Divider /><Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" gap={1}><Typography variant="subtitle1" fontWeight={700}>Dry-run preview ({preview.length} valid rows)</Typography><Button variant="contained" color="secondary" onClick={() => void commit()} disabled={!canCommit}>{busy ? 'Committing…' : 'Confirm complete import'}</Button></Stack><Box sx={{ overflowX: 'auto', maxHeight: 390 }}><Table size="small" stickyHeader><TableHead><TableRow><TableCell>Source row</TableCell><TableCell>Code</TableCell><TableCell>Name</TableCell><TableCell>Category</TableCell><TableCell>Price</TableCell><TableCell>Action</TableCell></TableRow></TableHead><TableBody>{preview.map((row, index) => <TableRow key={`${row.source_row || index}-${row.code || 'new'}`}><TableCell>{row.source_row || index + 2}</TableCell><TableCell>{row.code || <Typography variant="caption" color="text.secondary">blank → generated on commit</Typography>}</TableCell><TableCell>{row.name}</TableCell><TableCell>{row.category_name}</TableCell><TableCell>{money(row.price)}</TableCell><TableCell><Chip size="small" label={row.action || 'check'} color={row.action === 'update' ? 'secondary' : 'primary'} /></TableCell></TableRow>)}</TableBody></Table></Box></>}
          {errors.length > 0 && <Stack gap={.75}>{errors.map((error, index) => <Alert key={`${error.row}-${index}`} severity="error">{error.row ? `Row ${error.row}: ` : ''}{error.message}</Alert>)}</Stack>}
        </Stack>
      </Surface>
      <Surface>
        <Stack gap={1.5}>
          <Stack direction="row" alignItems="center" gap={1}><Download color="primary" /><Typography variant="h6">Export catalogue</Typography></Stack>
          <Typography color="text.secondary" variant="body2">Exports include every matching row and all round-trip fields. No server-side truncation is allowed.</Typography>
          <FormControl fullWidth size="small"><InputLabel>Scope</InputLabel><Select label="Scope" value={scope} onChange={(event) => setScope(event.target.value as Scope)}><MenuItem value="all">All products</MenuItem><MenuItem value="filter">Search filter</MenuItem><MenuItem value="category">Category (including subcategories)</MenuItem><MenuItem value="single">Single product code</MenuItem></Select></FormControl>
          {scope === 'filter' && <TextField label="Name, code or tag contains" value={filter} onChange={(event) => setFilter(event.target.value)} fullWidth />}
          {scope === 'category' && <FormControl fullWidth size="small"><InputLabel>Category</InputLabel><Select label="Category" value={category} onChange={(event) => setCategory(String(event.target.value))}><MenuItem value="all">Choose a category</MenuItem>{categories.map((item) => <MenuItem key={item.id} value={item.id}>{item.name}</MenuItem>)}</Select></FormControl>}
          {scope === 'single' && <TextField label="Product code" placeholder="JW-12345" value={singleCode} onChange={(event) => setSingleCode(event.target.value.toUpperCase())} helperText="Exports one exact product; code is never regenerated." fullWidth />}
          <FormControl fullWidth size="small"><InputLabel>Status</InputLabel><Select label="Status" value={status} onChange={(event) => setStatus(String(event.target.value))}><MenuItem value="all">Any status</MenuItem><MenuItem value="draft">Draft</MenuItem><MenuItem value="published">Published</MenuItem><MenuItem value="scheduled">Scheduled</MenuItem></Select></FormControl>
          <Stack direction="row" gap={1}><FormControl fullWidth size="small"><InputLabel>Format</InputLabel><Select label="Format" value={format} onChange={(event) => setFormat(event.target.value as Format)}><MenuItem value="csv">CSV (formula-safe)</MenuItem><MenuItem value="xlsx">XLSX</MenuItem><MenuItem value="json">JSON (canonical)</MenuItem></Select></FormControl><Button variant="contained" startIcon={exportBusy ? <CircularProgress size={18} color="inherit" /> : <Download />} disabled={exportBusy || (scope === 'category' && category === 'all') || (scope === 'single' && !singleCode.trim())} onClick={() => void exportData()}>Export</Button></Stack>
          <Alert severity="info">CSV arrays are JSON-encoded, so images, tags, badges and variants round-trip without losing commas, quotes, or newlines. Formula-looking CSV cells are prefixed with an apostrophe.</Alert>
          <Button startIcon={<Refresh />} onClick={() => { setScope('all'); setCategory('all'); setFilter(''); setSingleCode(''); setStatus('all'); }}>Reset export scope</Button>
        </Stack>
      </Surface>
    </Box>
  </>;
}

export default ImportExport;
