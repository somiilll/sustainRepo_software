import React, { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { toast } from 'sonner';
import { Paperclip, Eye, Download, Trash2, Upload, Loader2 } from 'lucide-react';
import { Button } from './ui/button';
import { useDuplicateEvidenceCheck } from './DuplicateEvidenceDialog';
import { downloadSecureFile, openSecureFile } from '../lib/secureFileAccess';
import { useDateFormatter } from '../hooks/useDateFormatter';

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;
const ACCEPT = '.pdf,.png,.jpg,.jpeg,.gif,.webp,.xls,.xlsx,.csv,.doc,.docx';
const sizeLabel = (bytes) => (bytes > 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round((bytes || 0) / 1024))} KB`);

export default function ReportEvidenceList({ framework, questionKey, reportingPeriod, snapshot, canEdit = false }) {
  const { formatDate } = useDateFormatter();
  const fw = String(framework || '').toLowerCase();
  const [items, setItems] = useState(snapshot || null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef(null);
  const [checkDuplicate, duplicateDialog] = useDuplicateEvidenceCheck();
  const params = { reporting_period: reportingPeriod || undefined };

  const load = useCallback(() => {
    if (!fw || !questionKey) return;
    axios.get(`${API}/report-evidence/${fw}`, { params: { ...params, question_key: questionKey } })
      .then((r) => setItems(r.data.evidence || []))
      .catch(() => setItems([]));
  }, [fw, questionKey, reportingPeriod]);

  useEffect(() => {
    if (snapshot) { setItems(snapshot); return; }
    load();
  }, [snapshot, load]);

  const upload = async (file) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { toast.error(`${file.name} exceeds the 5MB limit`); return; }
    const { proceed, sha256, reuse } = await checkDuplicate(file, fw);
    if (!reuse && !proceed) return;
    setBusy(true);
    try {
      if (reuse) {
        await axios.post(`${API}/report-evidence/${fw}/${questionKey}/reuse`, { file_id: reuse.file_id }, { params });
        toast.success('Linked to the existing file');
      } else {
        const form = new FormData();
        form.append('file', file);
        if (sha256) form.append('sha256_hash', sha256);
        await axios.post(`${API}/report-evidence/${fw}/${questionKey}`, form, { params });
        toast.success('Evidence uploaded');
      }
      load();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Evidence upload failed');
    } finally { setBusy(false); if (inputRef.current) inputRef.current.value = ''; }
  };

  const remove = async (item) => {
    if (!window.confirm(`Remove “${item.filename}” from this question? The file itself is deleted only if nothing else uses it.`)) return;
    try {
      const response = await axios.delete(`${API}/report-evidence/item/${item.id}`);
      toast.success(response.data?.pending ? 'Removal sent for approval' : 'Evidence removed');
      load();
    } catch (error) { toast.error(error.response?.data?.detail || 'Could not remove evidence'); }
  };

  if (items === null) return null;
  return (
    <div className="space-y-2" data-testid="approval-evidence-list">
      <div className="flex items-center justify-between">
        <label className="flex items-center gap-1.5 text-sm font-medium text-stone-700"><Paperclip className="h-3.5 w-3.5" />Evidence ({items.length})</label>
        {canEdit && (
          <>
            <input ref={inputRef} type="file" accept={ACCEPT} className="hidden" onChange={(e) => upload(e.target.files?.[0])} data-testid="approval-evidence-input" />
            <Button type="button" variant="outline" size="sm" className="h-7 gap-1 text-xs" disabled={busy} onClick={() => inputRef.current?.click()} data-testid="approval-evidence-upload">
              {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Upload className="h-3 w-3" />}Add evidence
            </Button>
          </>
        )}
      </div>
      {items.length === 0 ? (
        <p className="text-sm text-stone-500" data-testid="approval-evidence-empty">No evidence attached to this response.</p>
      ) : items.map((item) => (
        <div key={item.id || item.file_id} className="flex items-center justify-between gap-3 rounded-lg border border-stone-200 bg-white p-3" data-testid={`approval-evidence-item-${item.id || item.file_id}`}>
          <div className="min-w-0">
            <p className={`truncate text-sm font-medium text-stone-900 ${item.state === 'pending_remove' ? 'line-through' : ''}`}>{item.filename}</p>
            {item.state && <p className="text-xs font-medium text-amber-700" data-testid={`approval-evidence-state-${item.id}`}>{item.state === 'pending_add' ? 'Added, waiting for final approval' : 'Removal waiting for final approval'}</p>}
            <p className="text-xs text-stone-500">{[item.size ? sizeLabel(item.size) : null, item.uploaded_by_name, item.uploaded_at ? formatDate(item.uploaded_at) : null].filter(Boolean).join(' · ')}</p>
          </div>
          <div className="flex shrink-0 gap-1">
            <Button type="button" variant="ghost" size="sm" className="h-8 w-8 p-0" title="View" onClick={() => openSecureFile(item.file_id).catch(() => toast.error('Unable to open file. It may have been removed.'))}><Eye className="h-4 w-4" /></Button>
            <Button type="button" variant="ghost" size="sm" className="h-8 w-8 p-0" title="Download" onClick={() => downloadSecureFile(item.file_id).catch(() => toast.error('Unable to download file. It may have been removed.'))}><Download className="h-4 w-4" /></Button>
            {canEdit && item.state !== 'pending_remove' && <Button type="button" variant="ghost" size="sm" className="h-8 w-8 p-0 text-red-500" title="Remove" onClick={() => remove(item)} data-testid={`approval-evidence-remove-${item.id}`}><Trash2 className="h-4 w-4" /></Button>}
          </div>
        </div>
      ))}
      {duplicateDialog}
    </div>
  );
}
