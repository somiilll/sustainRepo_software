import React, { useState } from 'react';
import axios from 'axios';
import { toast } from 'sonner';
import { Ban, Check, X } from 'lucide-react';
import { Card } from './ui/card';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { Textarea } from './ui/textarea';

const API = process.env.REACT_APP_BACKEND_URL;
const ASKS = { omit: 'omit this disclosure', edit: 'change the omission of this disclosure', remove: 'report this disclosure instead of omitting it' };

export default function GRIOmissionQueueCard({ item, getAuthHeader, onDone }) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const snap = item.entity_snapshot || {};

  const decide = async (action) => {
    setBusy(true);
    try {
      await axios.post(`${API}/api/approval-workflows/requests/${item.id}/decide`, { action, comment: reason.trim() || null }, { headers: getAuthHeader() });
      toast.success(action === 'approve' ? 'Request approved' : 'Request rejected');
      onDone();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to record decision');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="p-4 border-l-4 border-l-orange-400" data-testid={`queue-omission-${item.entity_id}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Ban className="w-4 h-4 text-orange-600" />
            <span className="text-sm font-medium text-text-primary">GRI {snap.disclosure_id}: omission request</span>
            <Badge className="bg-orange-100 text-orange-800">GRI</Badge>
            <Badge variant="outline">Level {item.current_level} of {item.total_levels}</Badge>
          </div>
          <p className="text-sm text-text-muted">{item.submitted_by_name || 'A user'} asked to {ASKS[item.request_type] || 'change this omission'} ({snap.reporting_year}).</p>
          {snap.reason && <p className="text-sm text-stone-800"><span className="font-medium">{snap.reason}:</span> {snap.justification}</p>}
          {item.request_type === 'remove' && <p className="text-xs text-stone-500">The assignee can answer the questions while this is pending.</p>}
        </div>
        {!rejecting && (
          <div className="flex gap-2 shrink-0">
            <Button size="sm" onClick={() => decide('approve')} disabled={busy} data-testid={`queue-omission-approve-${item.entity_id}`}><Check className="w-3 h-3 mr-1" />Approve</Button>
            <Button size="sm" variant="outline" onClick={() => setRejecting(true)} disabled={busy} data-testid={`queue-omission-reject-${item.entity_id}`}><X className="w-3 h-3 mr-1" />Reject</Button>
          </div>
        )}
      </div>
      {rejecting && (
        <div className="mt-3 space-y-2">
          <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason for rejecting" data-testid={`queue-omission-reason-${item.entity_id}`} />
          <div className="flex gap-2">
            <Button size="sm" variant="destructive" disabled={busy || !reason.trim()} onClick={() => decide('reject')} data-testid={`queue-omission-confirm-${item.entity_id}`}>Confirm rejection</Button>
            <Button size="sm" variant="ghost" onClick={() => setRejecting(false)}>Cancel</Button>
          </div>
        </div>
      )}
    </Card>
  );
}
