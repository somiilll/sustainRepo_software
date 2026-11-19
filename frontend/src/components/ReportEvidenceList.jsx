import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { toast } from 'sonner';
import { Paperclip, Eye, Download } from 'lucide-react';
import { Button } from './ui/button';
import { downloadSecureFile, openSecureFile } from '../lib/secureFileAccess';
import { useDateFormatter } from '../hooks/useDateFormatter';

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;
const sizeLabel = (bytes) => (bytes > 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round((bytes || 0) / 1024))} KB`);

export default function ReportEvidenceList({ framework, questionKey, reportingPeriod, snapshot }) {
  const { formatDate } = useDateFormatter();
  const [items, setItems] = useState(snapshot || null);

  useEffect(() => {
    if (snapshot) { setItems(snapshot); return; }
    const fw = String(framework || '').toLowerCase();
    if (!fw || !questionKey) return;
    axios.get(`${API}/report-evidence/${fw}`, { params: { question_key: questionKey, reporting_period: reportingPeriod || undefined } })
      .then((r) => setItems(r.data.evidence || []))
      .catch(() => setItems([]));
  }, [framework, questionKey, reportingPeriod, snapshot]);

  if (items === null) return null;
  return (
    <div className="space-y-2" data-testid="approval-evidence-list">
      <label className="flex items-center gap-1.5 text-sm font-medium text-stone-700"><Paperclip className="h-3.5 w-3.5" />Evidence ({items.length})</label>
      {items.length === 0 ? (
        <p className="text-sm text-stone-500" data-testid="approval-evidence-empty">No evidence attached to this response.</p>
      ) : items.map((item) => (
        <div key={item.id || item.file_id} className="flex items-center justify-between gap-3 rounded-lg border border-stone-200 bg-white p-3" data-testid={`approval-evidence-item-${item.id || item.file_id}`}>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-stone-900">{item.filename}</p>
            <p className="text-xs text-stone-500">{[item.size ? sizeLabel(item.size) : null, item.uploaded_by_name, item.uploaded_at ? formatDate(item.uploaded_at) : null].filter(Boolean).join(' · ')}</p>
          </div>
          <div className="flex shrink-0 gap-1">
            <Button type="button" variant="ghost" size="sm" className="h-8 w-8 p-0" title="View" onClick={() => openSecureFile(item.file_id).catch(() => toast.error('Unable to open file. It may have been removed.'))}><Eye className="h-4 w-4" /></Button>
            <Button type="button" variant="ghost" size="sm" className="h-8 w-8 p-0" title="Download" onClick={() => downloadSecureFile(item.file_id).catch(() => toast.error('Unable to download file. It may have been removed.'))}><Download className="h-4 w-4" /></Button>
          </div>
        </div>
      ))}
    </div>
  );
}
