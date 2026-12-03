import { useCallback, useEffect, useState } from 'react';
import {
  Alert, Avatar, Box, Button, Card, CardContent, Chip, CircularProgress, Dialog, DialogActions,
  DialogContent, DialogTitle, FormControl, IconButton, InputLabel, MenuItem, Select, Snackbar,
  Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import { DeleteOutline, History, Refresh, Save } from '@mui/icons-material';
import { adminMe, api, remove, save, type AdminUser } from '../api/client';

type AdminRecord = AdminUser & { created_at?: string };
type AuditEntry = { id: number; actor: string; action: string; entity: string; entity_id: string; created_at: string };
type AuditPage = { items: AuditEntry[]; total: number };
const AUDIT_PAGE_SIZE = 50;

function Panel({ children }: { children: React.ReactNode }) { return <Card><CardContent sx={{ p: { xs: 2, md: 3 }, '&:last-child': { pb: { xs: 2, md: 3 } } }}>{children}</CardContent></Card>; }
function errorText(error: unknown, fallback: string) { return error instanceof Error ? error.message : fallback; }

export interface AdminsPageProps { admin?: AdminUser }
export default function AdminsPage({ admin: providedAdmin }: AdminsPageProps = {}) {
  const [currentAdmin, setCurrentAdmin] = useState<AdminUser | null>(providedAdmin || null);
  const [admins, setAdmins] = useState<AdminRecord[]>([]); const [audit, setAudit] = useState<AuditPage | null>(null); const [auditPage, setAuditPage] = useState(1);
  const [email, setEmail] = useState(''); const [role, setRole] = useState<'owner' | 'editor'>('editor'); const [password, setPassword] = useState('');
  const [revertEntry, setRevertEntry] = useState<AuditEntry | null>(null); const [confirmation, setConfirmation] = useState(''); const [busy, setBusy] = useState(false); const [message, setMessage] = useState('');
  const owner = currentAdmin?.role === 'owner';
  const loadAdmins = useCallback(async () => { try { setAdmins(await api<AdminRecord[]>('/api/admin/admins')); } catch (error) { setMessage(errorText(error, 'Could not load admin users.')); } }, []);
  const loadAudit = useCallback(async () => { try { setAudit(await api<AuditPage>(`/api/admin/audit?page=${auditPage}`)); } catch (error) { setMessage(errorText(error, 'Could not load audit metadata.')); } }, [auditPage]);
  useEffect(() => { if (!providedAdmin) void adminMe().then(setCurrentAdmin).catch(() => undefined); }, [providedAdmin]);
  useEffect(() => { void loadAdmins(); }, [loadAdmins]);
  useEffect(() => { void loadAudit(); }, [loadAudit]);
  async function addAdmin() {
    const normalized = email.trim().toLowerCase(); if (!normalized) return;
    setBusy(true);
    try { await save('/api/admin/admins', { email: normalized, role, ...(password ? { password } : {}) }, 'POST'); setEmail(''); setPassword(''); setRole('editor'); setMessage('Admin access saved.'); void loadAdmins(); }
    catch (error) { setMessage(errorText(error, 'Could not save admin access.')); } finally { setBusy(false); }
  }
  async function removeAdmin(record: AdminRecord) {
    if (!window.confirm(`Remove admin access for ${record.email}?`)) return;
    try { await remove(`/api/admin/admins/${encodeURIComponent(record.email)}`); setMessage('Admin access removed.'); void loadAdmins(); }
    catch (error) { setMessage(errorText(error, 'Could not remove admin access.')); }
  }
  const canRevert = owner && revertEntry?.action === 'update' && (revertEntry.entity === 'settings' || revertEntry.entity === 'page');
  async function revert() {
    if (!revertEntry || confirmation !== 'REVERT' || !canRevert) return;
    setBusy(true);
    try { await save('/api/admin/audit/revert', { audit_id: revertEntry.id, confirm: confirmation }, 'POST'); setMessage(`Reverted ${revertEntry.entity} ${revertEntry.entity_id}.`); setRevertEntry(null); setConfirmation(''); void loadAudit(); }
    catch (error) { setMessage(errorText(error, 'Could not revert this audit entry. It may have changed since it was recorded.')); } finally { setBusy(false); }
  }
  const auditPages = audit ? Math.max(1, Math.ceil(audit.total / AUDIT_PAGE_SIZE)) : 1;
  return <>
    <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} gap={2} sx={{ mb: 3 }}><Box><Typography variant="h4">Admin users & audit</Typography><Typography color="text.secondary">Control access and review change metadata. Content snapshots stay out of this list.</Typography></Box><Button variant="outlined" startIcon={<Refresh />} onClick={() => { void loadAdmins(); void loadAudit(); }}>Refresh</Button></Stack>
    {!owner && <Alert severity="info" sx={{ mb: 2 }}>You can review audit metadata, but only the owner can change admin access or revert settings and policy pages.</Alert>}
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'minmax(320px, .8fr) minmax(0, 1.6fr)' }, gap: 2, alignItems: 'start' }}>
      <Panel><Typography variant="h6">Admin access</Typography><Typography variant="body2" color="text.secondary" sx={{ mt: .5 }}>Use a Google-allowlisted email or add a password of 10+ characters.</Typography><Stack gap={2} sx={{ mt: 2 }}><TextField label="Email address" value={email} onChange={(e) => setEmail(e.target.value)} type="email" disabled={!owner} /><FormControl fullWidth disabled={!owner}><InputLabel>Role</InputLabel><Select label="Role" value={role} onChange={(e) => setRole(e.target.value as 'owner' | 'editor')}><MenuItem value="editor">Editor</MenuItem><MenuItem value="owner">Owner</MenuItem></Select></FormControl><TextField label="Password (optional)" value={password} onChange={(e) => setPassword(e.target.value)} type="password" helperText="Leave blank for Google sign-in." disabled={!owner} /><Button variant="contained" startIcon={<Save />} onClick={() => void addAdmin()} disabled={!owner || busy || !email.trim()}>{busy ? 'Saving…' : 'Save admin access'}</Button></Stack><Stack gap={1.25} sx={{ mt: 3 }}>{admins.map((record) => <Stack key={record.email} direction="row" alignItems="center" gap={1}><Avatar sx={{ width: 34, height: 34, bgcolor: 'primary.light', color: 'primary.main' }}>{record.email.slice(0, 1).toUpperCase()}</Avatar><Box sx={{ flex: 1, minWidth: 0 }}><Typography noWrap>{record.email}</Typography><Typography variant="caption" color="text.secondary">{record.role}{record.created_at ? ` · added ${new Date(record.created_at).toLocaleDateString('en-IN')}` : ''}</Typography></Box><Chip size="small" label={record.role} color={record.role === 'owner' ? 'secondary' : 'default'} />{owner && record.email !== currentAdmin?.email && <IconButton color="error" aria-label={`Remove ${record.email}`} onClick={() => void removeAdmin(record)}><DeleteOutline /></IconButton>}</Stack>)}</Stack></Panel>
      <Panel><Stack direction="row" justifyContent="space-between" alignItems="center"><Box><Typography variant="h6">Audit metadata</Typography><Typography variant="body2" color="text.secondary">{audit?.total ?? 0} recorded changes · only settings and policy page updates are reversible.</Typography></Box><History color="secondary" /></Stack>{audit?.items.length ? <Table size="small" sx={{ mt: 2 }}><TableHead><TableRow><TableCell>When</TableCell><TableCell>Actor</TableCell><TableCell>Action</TableCell><TableCell>Entity</TableCell><TableCell /></TableRow></TableHead><TableBody>{audit.items.map((entry) => { const reversible = entry.action === 'update' && (entry.entity === 'settings' || entry.entity === 'page'); return <TableRow key={entry.id}><TableCell><Typography variant="body2">{new Date(entry.created_at).toLocaleString('en-IN')}</Typography><Typography variant="caption" color="text.secondary">#{entry.id}</Typography></TableCell><TableCell>{entry.actor}</TableCell><TableCell><Chip size="small" label={entry.action} /></TableCell><TableCell><Typography variant="body2">{entry.entity}</Typography><Typography variant="caption" color="text.secondary">{entry.entity_id || '—'}</Typography></TableCell><TableCell>{reversible && <Button size="small" startIcon={<History />} disabled={!owner} onClick={() => { setRevertEntry(entry); setConfirmation(''); }}>{owner ? 'Revert' : 'Owner only'}</Button>}</TableCell></TableRow>; })}</TableBody></Table> : <Stack alignItems="center" sx={{ py: 6 }}><CircularProgress color="secondary" /></Stack>}
        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mt: 2 }}><Typography variant="body2" color="text.secondary">Page {auditPage} of {auditPages}</Typography><Stack direction="row" gap={1}><Button disabled={auditPage <= 1} onClick={() => setAuditPage((value) => value - 1)}>Previous</Button><Button disabled={auditPage >= auditPages} onClick={() => setAuditPage((value) => value + 1)}>Next</Button></Stack></Stack>
      </Panel>
    </Box>
    <Dialog open={!!revertEntry} onClose={() => { if (!busy) { setRevertEntry(null); setConfirmation(''); } }}><DialogTitle>Revert one saved change?</DialogTitle><DialogContent><Stack gap={1.5} sx={{ pt: .5 }}><Typography color="text.secondary">This restores the selected {revertEntry?.entity} entry one step backward. A stale-state guard will refuse the action if someone changed it afterward.</Typography><Alert severity="warning">This is owner-only and will create a new audit record. No order, product, customer, or admin data can be reverted here.</Alert><Typography variant="body2">Entry #{revertEntry?.id} · {revertEntry?.entity} · {revertEntry?.entity_id}</Typography><TextField autoFocus label="Type REVERT to continue" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} inputProps={{ autoComplete: 'off' }} /></Stack></DialogContent><DialogActions><Button onClick={() => { setRevertEntry(null); setConfirmation(''); }} disabled={busy}>Cancel</Button><Button variant="contained" color="warning" onClick={() => void revert()} disabled={busy || confirmation !== 'REVERT' || !canRevert}>Revert</Button></DialogActions></Dialog>
    <Snackbar open={!!message} autoHideDuration={5000} onClose={() => setMessage('')} message={message} />
  </>;
}
