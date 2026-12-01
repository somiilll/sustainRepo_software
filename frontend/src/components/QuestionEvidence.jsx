import { formatDate as orgFormatDate } from '../utils/dateTimeUtils';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { toast } from 'sonner';
import { Paperclip, Upload, Eye, Download, Trash2, Loader2 } from 'lucide-react';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';
import { useDuplicateEvidenceCheck } from './DuplicateEvidenceDialog';
import { downloadSecureFile, openSecureFile } from '../lib/secureFileAccess';

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;
const ACCEPT = '.pdf,.png,.jpg,.jpeg,.gif,.webp,.xls,.xlsx,.csv,.doc,.docx';
const listeners = new Set();
const sizeLabel = (bytes) => (bytes > 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round((bytes || 0) / 1024))} KB`);

export default function QuestionEvidence({ framework, questionKey, reportingPeriod, canEdit = true, compact = false }) {
  const fw = String(framework || '').toLowerCase();
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef(null);
  const [checkDuplicate, duplicateDialog] = useDuplicateEvidenceCheck();
  const load = useCallback(async () => {
    try {
      const response = await axios.get(`${API}/report-evidence/${fw}`, { params: { reporting_period: reportingPeriod || undefined, question_key: questionKey } });
      setItems(response.data.evidence || []);
    } catch (error) { console.warn('[Evidence] load failed', error); }
  }, [fw, questionKey, reportingPeriod]);

  useEffect(() => { if (fw && questionKey) load(); }, [load, fw, questionKey]);
  useEffect(() => { listeners.add(load); return () => listeners.delete(load); }, [load]);

  const upload = async (file) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { toast.error(`${file.name} exceeds the 5MB limit`); return; }
    const { proceed, sha256, reuse } = await checkDuplicate(file, fw);
    if (reuse) {
      setBusy(true);
      try {
        await axios.post(`${API}/report-evidence/${fw}/${questionKey}/reuse`, { file_id: reuse.file_id }, { params: { reporting_period: reportingPeriod || undefined } });
        toast.success('Linked to the existing file');
        listeners.forEach((fn) => fn());
      } catch (error) {
        toast.error(error.response?.data?.detail || 'Could not reuse the file');
      } finally { setBusy(false); if (inputRef.current) inputRef.current.value = ''; }
      return;
    }
    if (!proceed) return;
    setBusy(true);
    try {
      const form = new FormData();
      form.append('file', file);
      if (sha256) form.append('sha256_hash', sha256);
      await axios.post(`${API}/report-evidence/${fw}/${questionKey}`, form, { params: { reporting_period: reportingPeriod || undefined } });
      toast.success('Evidence uploaded');
      listeners.forEach((fn) => fn());
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Evidence upload failed');
    } finally { setBusy(false); if (inputRef.current) inputRef.current.value = ''; }
  };

  const remove = async (item) => {
    if (!window.confirm(`Remove “${item.filename}” from this question? The file itself is deleted only if nothing else uses it.`)) return;
    try {
      const response = await axios.delete(`${API}/report-evidence/item/${item.id}`);
      toast.success(response.data?.pending ? 'Removal sent for approval' : 'Evidence removed');
      listeners.forEach((fn) => fn());
    } catch (error) { toast.error(error.response?.data?.detail || 'Could not remove evidence'); }
  };

  return (
    <>
      <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(true)} title="Evidence" aria-label="Evidence" data-testid={`evidence-btn-${questionKey}`}
              className={compact
                ? (items.length > 0 ? 'h-7 gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100 hover:text-emerald-900' : 'h-7 w-7 p-0 text-stone-400 hover:bg-stone-100 hover:text-stone-700')
                : 'h-7 px-2 text-xs text-stone-500 hover:text-blue-600'}>
        <Paperclip className={compact ? 'w-3.5 h-3.5' : 'w-3.5 h-3.5 mr-1'} />
        {compact ? (items.length > 0 ? items.length : null) : (items.length > 0 ? `Evidence (${items.length})` : 'Evidence')}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-xl" data-testid={`evidence-dialog-${questionKey}`}>
          <DialogHeader><DialogTitle>Evidence · {questionKey}</DialogTitle></DialogHeader>
          <div className="space-y-2 max-h-72 overflow-y-auto">
            {items.length === 0 && <p className="text-sm text-stone-500 py-3">No evidence uploaded for this question.</p>}
            {items.map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-3 rounded-lg border border-stone-200 p-3" data-testid={`evidence-item-${item.id}`}>
                <div className="min-w-0">
                  <p className={`truncate text-sm font-medium text-stone-900 ${item.state === 'pending_remove' ? 'line-through' : ''}`}>{item.filename}</p>
                  {item.state && <p className="text-xs font-medium text-amber-700" data-testid={`evidence-state-${item.id}`}>{item.state === 'pending_add' ? 'Waiting for approval' : 'Removal waiting for approval'}</p>}
                  <p className="text-xs text-stone-500">{sizeLabel(item.size)} · {item.uploaded_by_name} · {orgFormatDate(item.uploaded_at)}</p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <Button type="button" variant="ghost" size="sm" className="h-8 w-8 p-0" title="View" onClick={() => openSecureFile(item.file_id).catch(() => toast.error('Unable to open file'))}><Eye className="w-4 h-4" /></Button>
                  <Button type="button" variant="ghost" size="sm" className="h-8 w-8 p-0" title="Download" onClick={() => downloadSecureFile(item.file_id).catch(() => toast.error('Unable to download file'))}><Download className="w-4 h-4" /></Button>
                  {canEdit && item.state !== 'pending_remove' && <Button type="button" variant="ghost" size="sm" className="h-8 w-8 p-0 text-red-500" title="Remove" onClick={() => remove(item)} data-testid={`evidence-remove-${item.id}`}><Trash2 className="w-4 h-4" /></Button>}
                </div>
              </div>
            ))}
          </div>
          {canEdit && (
            <div>
              <input ref={inputRef} type="file" accept={ACCEPT} className="hidden" onChange={(e) => upload(e.target.files?.[0])} data-testid={`evidence-input-${questionKey}`} />
              <Button type="button" size="sm" disabled={busy} onClick={() => inputRef.current?.click()} data-testid={`evidence-upload-${questionKey}`}>
                {busy ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Upload className="w-4 h-4 mr-1" />}Upload evidence
              </Button>
              <span className="ml-2 text-xs text-stone-500">PDF, image, Excel, CSV or Word · max 5MB</span>
            </div>
          )}
        </DialogContent>
      </Dialog>
      {duplicateDialog}
    </>
  );
}
