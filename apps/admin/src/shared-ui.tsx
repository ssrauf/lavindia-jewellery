import { useState, useCallback } from 'react';
import { Box, Button, Stack, Typography, Alert, Snackbar, Checkbox, FormControlLabel } from '@mui/material';
import UploadFile from '@mui/icons-material/UploadFile';
import { uploadMedia } from './api/client';
function useToast() { const [message, setMessage] = useState(''); const toast = useCallback((value: string) => setMessage(value), []); const close = useCallback(() => setMessage(''), []); return { message, toast, close }; }
export async function compressImage(file: File, cropRatio?: number): Promise<File> {
  if (!file.type.startsWith('image/')) throw new Error('Please choose an image file.');
  const source = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = () => reject(new Error('Could not read this image.')); img.src = source; });
    const w = image.naturalWidth, h = image.naturalHeight;
    const cropW = cropRatio ? Math.min(w, h * cropRatio) : w, cropH = cropRatio ? Math.min(h, w / cropRatio) : h;
    const scale = Math.min(1, 1600 / Math.max(cropW, cropH));
    const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(cropW * scale)); canvas.height = Math.max(1, Math.round(cropH * scale));
    const context = canvas.getContext('2d'); if (!context) throw new Error('Image compression is not supported in this browser.');
    context.fillStyle = '#fff'; context.fillRect(0, 0, canvas.width, canvas.height); context.drawImage(image, (w-cropW)/2, (h-cropH)/2, cropW, cropH, 0, 0, canvas.width, canvas.height);
    let blob: Blob | null = null; let quality = 0.9;
    while (quality >= 0.35) { blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', quality)); if (blob && blob.size <= 250 * 1024) break; quality -= 0.08; }
    if (!blob || blob.size > 250 * 1024) throw new Error('This photo cannot be reduced to 250 KB. Crop it or choose a smaller photo.');
    return new File([blob], `${file.name.replace(/\.[^.]+$/, '')}.webp`, { type: 'image/webp', lastModified: Date.now() });
  } finally { URL.revokeObjectURL(source); }
}

export function ImageUploadField({ label, value, onChange, helperText, aspect, required = false }: { label: string; value?: string; onChange: (url: string) => void; helperText?: string; aspect?: number; required?: boolean }) {
  const [progress, setProgress] = useState(0); const [busy, setBusy] = useState(false); const [warning, setWarning] = useState(''); const { message, toast, close } = useToast();
  const [crop, setCrop] = useState(false);
  async function choose(file?: File) { if (!file) return; setBusy(true); setProgress(0); setWarning(''); try { const bitmap = await createImageBitmap(file); if (aspect) { const ratio = bitmap.width / bitmap.height; if (Math.abs(ratio - aspect) / aspect > 0.1) setWarning(`Aspect ratio is ${ratio.toFixed(2)}; recommended is ${aspect.toFixed(2)}.`); } bitmap.close(); const compressed = await compressImage(file, crop ? aspect || 1 : undefined); const result = await uploadMedia(compressed, setProgress); onChange(result.url); toast(`Uploaded ${Math.round(result.size / 1024)}KB WebP`); } catch (e) { toast(e instanceof Error ? e.message : 'Image upload failed.'); } finally { setBusy(false); } }
  return <Stack gap={.75}><FormControlLabel control={<Checkbox checked={crop} onChange={e => setCrop(e.target.checked)} />} label={aspect ? 'Centre-crop to recommended shape' : 'Centre-crop to square'} /><Typography variant="body2" fontWeight={600}>{label}{required ? ' *' : ''}</Typography><Stack direction={{ xs: 'column', sm: 'row' }} gap={1.5} alignItems={{ sm: 'center' }}><Button component="label" variant="outlined" startIcon={<UploadFile />} disabled={busy}>{busy ? `Uploading ${progress}%` : value ? 'Replace image' : 'Choose image'}<input hidden type="file" accept="image/*" onChange={(e) => void choose(e.target.files?.[0])} /></Button>{value && <Box component="img" src={value} alt="" sx={{ width: 72, height: 52, borderRadius: 1.5, objectFit: 'cover', border: '1px solid', borderColor: 'divider' }} />}</Stack>{busy && <Box sx={{ height: 5, borderRadius: 5, bgcolor: 'primary.light', overflow: 'hidden' }}><Box sx={{ width: `${progress}%`, height: '100%', bgcolor: 'primary.main', transition: 'width .2s' }} /></Box>}<Typography variant="caption" color="text.secondary">{helperText || 'Images are compressed to WebP, max 1600px, target ≤250KB.'}</Typography>{warning && <Alert severity="warning" sx={{ py: 0 }}>{warning}</Alert>}<Snackbar open={!!message} autoHideDuration={3000} onClose={close} message={message} /></Stack>;
}

