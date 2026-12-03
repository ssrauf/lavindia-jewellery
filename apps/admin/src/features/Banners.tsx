import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert, Box, Button, Card, CardContent, Chip, Dialog, DialogActions, DialogContent,
  DialogTitle, Divider, FormControl, FormControlLabel, IconButton, InputLabel, MenuItem,
  Select, Snackbar, Stack, Switch, Table, TableBody, TableCell, TableHead, TableRow,
  TextField, Typography,
} from '@mui/material';
import { Add, DeleteOutline, Edit, KeyboardArrowDown, KeyboardArrowUp, Save } from '@mui/icons-material';
import { api, remove, save, type Banner, type BannerType } from '../api/client';
import { ImageUploadField } from '../shared-ui';

const TYPES: { value: BannerType; label: string; spec: string }[] = [
  { value: 'hero', label: 'Hero', spec: 'Desktop 1920×800 (12:5); mobile 1080×1350 (4:5). Keep important copy in the safe zone.' },
  { value: 'promo', label: 'Promo', spec: 'Desktop 1200×600; mobile 1080×540. Use short, legible copy.' },
  { value: 'announcement', label: 'Announcement', spec: 'Text-first strip. Keep the message concise; no image is required.' },
  { value: 'ribbon', label: 'Ribbon', spec: 'Text-first ribbon. Keep contrast high against the background.' },
  { value: 'floating', label: 'Floating', spec: 'Compact text or offer card. Avoid covering product controls.' },
  { value: 'popup', label: 'Popup', spec: 'Use only for a focused message. Mobile safe zone is especially important.' },
];

const blankBanner: Partial<Banner> = {
  type: 'hero', title: '', subtitle: '', cta_label: '', link: '', image_desktop: '', image_mobile: '',
  text: '', bg: '#FFF8FC', fg: '#3D2638', starts_at: null, ends_at: null, sort: 0, is_active: 0,
};

function Panel({ children, sx }: { children: React.ReactNode; sx?: object }) {
  return <Card sx={sx}><CardContent sx={{ p: { xs: 2, md: 3 }, '&:last-child': { pb: { xs: 2, md: 3 } } }}>{children}</CardContent></Card>;
}
function Header({ onAdd }: { onAdd: () => void }) {
  return <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} gap={2} sx={{ mb: 3 }}>
    <Box><Typography variant="h4">Banners & promotions</Typography><Typography color="text.secondary">Build, schedule and preview storefront campaigns without guessing at image crops.</Typography></Box>
    <Button variant="contained" startIcon={<Add />} onClick={onAdd}>New banner</Button>
  </Stack>;
}
function Field({ label, value, onChange, type = 'text', multiline = false, helperText }: { label: string; value: string | number; onChange: (value: string) => void; type?: string; multiline?: boolean; helperText?: string }) {
  return <TextField fullWidth label={label} value={value} onChange={(e) => onChange(e.target.value)} type={type} multiline={multiline} minRows={multiline ? 3 : undefined} helperText={helperText} />;
}
function dateInput(value?: string | null) { return value ? value.slice(0, 16) : ''; }
function isoOrNull(value: string) { return value ? new Date(value).toISOString() : null; }
function BannerPreview({ banner, mobile }: { banner: Partial<Banner>; mobile: boolean }) {
  const image = mobile ? banner.image_mobile || banner.image_desktop : banner.image_desktop || banner.image_mobile;
  const ratio = mobile ? '4 / 5' : '12 / 5';
  return <Box sx={{ position: 'relative', width: '100%', aspectRatio: ratio, overflow: 'hidden', borderRadius: 2, bgcolor: banner.bg || '#f8edf4', color: banner.fg || '#3d2638' }}>
    {image && <Box component="img" src={image} alt="Banner preview" sx={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />}
    <Box sx={{ position: 'absolute', inset: 0, background: image ? 'linear-gradient(90deg, rgba(0,0,0,.45), transparent 70%)' : 'none' }} />
    <Box sx={{ position: 'absolute', left: mobile ? '10%' : '8%', top: mobile ? '9%' : '12%', width: mobile ? '80%' : '60%', height: mobile ? '48%' : '66%', border: '1px dashed rgba(255,255,255,.92)', bgcolor: 'rgba(255,255,255,.08)', display: 'flex', alignItems: 'center', p: 2 }}>
      <Box sx={{ color: image ? 'white' : 'inherit' }}><Typography variant="h6" fontWeight={700}>{banner.title || banner.text || 'Banner title'}</Typography><Typography variant="body2">{banner.subtitle || 'Safe-zone copy preview'}</Typography>{banner.cta_label && <Chip size="small" label={banner.cta_label} sx={{ mt: 1, color: 'inherit', bgcolor: 'rgba(255,255,255,.84)' }} />}</Box>
    </Box>
  </Box>;
}

export default function Banners() {
  const [items, setItems] = useState<Banner[]>([]);
  const [form, setForm] = useState<Partial<Banner>>(blankBanner);
  const [editing, setEditing] = useState<Banner | null>(null);
  const [publishPending, setPublishPending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const selectedSpec = TYPES.find((item) => item.value === form.type)?.spec || '';
  const load = useCallback(async () => {
    try { setItems(await api<Banner[]>('/api/admin/banners')); } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not load banners.'); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const ordered = useMemo(() => [...items].sort((a, b) => a.sort - b.sort || a.id - b.id), [items]);
  const patch = (value: Partial<Banner>) => setForm((current) => ({ ...current, ...value }));
  const startNew = () => { setEditing(null); setForm({ ...blankBanner, sort: items.length }); };
  const startEdit = (banner: Banner) => { setEditing(banner); setForm({ ...banner }); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  const validate = () => {
    if (!form.title?.trim() && !form.text?.trim()) return 'Add a title or announcement text.';
    if (form.link && !form.link.startsWith('/') && !form.link.startsWith('https://')) return 'Links must start with / or https://.';
    if (form.starts_at && form.ends_at && new Date(form.ends_at).getTime() <= new Date(form.starts_at).getTime()) return 'End time must be after start time.';
    if (form.type === 'hero' && (!form.image_desktop || !form.image_mobile)) return 'Hero banners need both desktop and mobile images.';
    return '';
  };
  async function submit(confirmed = false) {
    const error = validate(); if (error) { setMessage(error); return; }
    if (form.is_active === 1 && !confirmed) { setPublishPending(true); return; }
    setBusy(true);
    try {
      const payload = { ...blankBanner, ...form, title: form.title?.trim() || '', text: form.text?.trim() || '', starts_at: isoOrNull(dateInput(form.starts_at)), ends_at: isoOrNull(dateInput(form.ends_at)), sort: Number(form.sort) || 0, is_active: form.is_active ? 1 : 0 };
      const result = await save<Banner>(editing ? `/api/admin/banners/${editing.id}` : '/api/admin/banners', payload, editing ? 'PUT' : 'POST');
      setItems((current) => editing ? current.map((item) => item.id === result.id ? result : item) : [...current, result]);
      setEditing(result); setForm(result); setPublishPending(false); setMessage(form.is_active === 1 ? 'Banner published.' : 'Banner saved as draft.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not save banner.'); }
    finally { setBusy(false); }
  }
  async function deleteBanner(banner: Banner) {
    if (!window.confirm(`Delete “${banner.title || banner.text || `banner ${banner.id}`}”?`)) return;
    try { await remove(`/api/admin/banners/${banner.id}`); setItems((current) => current.filter((item) => item.id !== banner.id)); if (editing?.id === banner.id) startNew(); setMessage('Banner deleted.'); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Could not delete banner.'); }
  }
  async function move(banner: Banner, direction: -1 | 1) {
    const index = ordered.findIndex((item) => item.id === banner.id); const other = ordered[index + direction]; if (!other) return;
    try {
      const [a, b] = await Promise.all([save<Banner>(`/api/admin/banners/${banner.id}`, { sort: other.sort }, 'PUT'), save<Banner>(`/api/admin/banners/${other.id}`, { sort: banner.sort }, 'PUT')]);
      setItems((current) => current.map((item) => item.id === a.id ? a : item.id === b.id ? b : item)); setMessage('Display order updated.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not reorder banners.'); }
  }
  return <>
    <Header onAdd={startNew} />
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'minmax(360px, .9fr) minmax(0, 1.4fr)' }, gap: 2, alignItems: 'start' }}>
      <Panel><Stack gap={2}>
        <Stack direction="row" justifyContent="space-between" alignItems="center"><Box><Typography variant="h6">{editing ? 'Edit banner' : 'Create banner'}</Typography><Typography variant="body2" color="text.secondary">Drafts stay off-store until you explicitly publish.</Typography></Box>{editing && <Button size="small" onClick={startNew}>Clear</Button>}</Stack>
        <FormControl fullWidth><InputLabel>Banner type</InputLabel><Select label="Banner type" value={form.type || 'hero'} onChange={(e) => patch({ type: e.target.value as BannerType })}>{TYPES.map((type) => <MenuItem key={type.value} value={type.value}>{type.label}</MenuItem>)}</Select></FormControl>
        <Alert severity="info">{selectedSpec}</Alert>
        <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}><Field label="Title" value={form.title || ''} onChange={(title) => patch({ title })} /><Field label="Subtitle" value={form.subtitle || ''} onChange={(subtitle) => patch({ subtitle })} /></Box>
        <Field label="Announcement / floating text" value={form.text || ''} onChange={(text) => patch({ text })} multiline helperText="Used by announcement, ribbon and floating variants." />
        <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: '1fr 1fr' }}><Field label="CTA label" value={form.cta_label || ''} onChange={(cta_label) => patch({ cta_label })} /><Field label="Link" value={form.link || ''} onChange={(link) => patch({ link })} helperText="Internal /path or HTTPS URL" /></Box>
        <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: '1fr 1fr' }}><Field label="Background" value={form.bg || ''} onChange={(bg) => patch({ bg })} /><Field label="Foreground" value={form.fg || ''} onChange={(fg) => patch({ fg })} /></Box>
        <ImageUploadField label="Desktop image" value={form.image_desktop || ''} onChange={(image_desktop) => patch({ image_desktop })} aspect={12 / 5} helperText="Recommended 1920×800 for hero; safe-zone overlay is shown at right." />
        <ImageUploadField label="Mobile image" value={form.image_mobile || ''} onChange={(image_mobile) => patch({ image_mobile })} aspect={4 / 5} helperText="Recommended 1080×1350 for hero; keep key content centre-top." />
        <Divider />
        <Typography variant="subtitle2">Schedule and order</Typography>
        <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: '1fr 1fr' }}><Field label="Starts at" value={dateInput(form.starts_at)} onChange={(value) => patch({ starts_at: value || null })} type="datetime-local" /><Field label="Ends at" value={dateInput(form.ends_at)} onChange={(value) => patch({ ends_at: value || null })} type="datetime-local" /></Box>
        <Stack direction="row" alignItems="center" justifyContent="space-between"><TextField label="Display order" type="number" value={form.sort ?? 0} onChange={(e) => patch({ sort: Number(e.target.value) })} sx={{ width: 150 }} /><FormControlLabel control={<Switch checked={form.is_active === 1} onChange={(e) => patch({ is_active: e.target.checked ? 1 : 0 })} />} label="Published" /></Stack>
        <Button variant="contained" startIcon={<Save />} onClick={() => void submit()} disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Save banner'}</Button>
      </Stack></Panel>
      <Stack gap={2}><Panel><Typography variant="h6" sx={{ mb: 2 }}>Safe-zone preview</Typography><Stack gap={2}><Box><Typography variant="caption" color="text.secondary">Desktop · 12:5</Typography><BannerPreview banner={form} mobile={false} /></Box><Box sx={{ maxWidth: 360 }}><Typography variant="caption" color="text.secondary">Mobile · 4:5</Typography><BannerPreview banner={form} mobile /></Box></Stack></Panel>
        <Panel><Typography variant="h6">All banners</Typography>{ordered.length ? <Table size="small"><TableHead><TableRow><TableCell>Banner</TableCell><TableCell>Status</TableCell><TableCell>Schedule</TableCell><TableCell>Order</TableCell><TableCell /></TableRow></TableHead><TableBody>{ordered.map((banner, index) => <TableRow key={banner.id} hover><TableCell><Typography fontWeight={600}>{banner.title || banner.text || 'Untitled banner'}</Typography><Typography variant="caption" color="text.secondary">{banner.type}</Typography></TableCell><TableCell><Chip size="small" color={banner.is_active ? 'success' : 'default'} label={banner.is_active ? 'Published' : 'Draft'} /></TableCell><TableCell><Typography variant="caption">{banner.starts_at ? new Date(banner.starts_at).toLocaleString('en-IN') : 'Now'}<br />{banner.ends_at ? `to ${new Date(banner.ends_at).toLocaleString('en-IN')}` : 'No end'}</Typography></TableCell><TableCell><Stack direction="row" alignItems="center"><IconButton size="small" aria-label="Move up" disabled={index === 0} onClick={() => void move(banner, -1)}><KeyboardArrowUp /></IconButton><IconButton size="small" aria-label="Move down" disabled={index === ordered.length - 1} onClick={() => void move(banner, 1)}><KeyboardArrowDown /></IconButton></Stack></TableCell><TableCell><IconButton aria-label={`Edit ${banner.title || 'banner'}`} onClick={() => startEdit(banner)}><Edit /></IconButton><IconButton color="error" aria-label={`Delete ${banner.title || 'banner'}`} onClick={() => void deleteBanner(banner)}><DeleteOutline /></IconButton></TableCell></TableRow>)}</TableBody></Table> : <Typography color="text.secondary" sx={{ py: 4, textAlign: 'center' }}>No banners yet. Create the first one above.</Typography>}</Panel>
      </Stack>
    </Box>
    <Dialog open={publishPending} onClose={() => setPublishPending(false)}><DialogTitle>Publish this banner?</DialogTitle><DialogContent><Typography color="text.secondary">This will make the banner eligible for the storefront schedule. Confirm that the images, link, dates and safe zones are ready.</Typography></DialogContent><DialogActions><Button onClick={() => setPublishPending(false)}>Keep draft</Button><Button variant="contained" onClick={() => void submit(true)}>Publish</Button></DialogActions></Dialog>
    <Snackbar open={!!message} autoHideDuration={5000} onClose={() => setMessage('')} message={message} />
  </>;
}
