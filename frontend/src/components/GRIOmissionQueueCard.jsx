import React, { useState } from 'react';
import axios from 'axios';
import { toast } from 'sonner';
import { Ban, Check, Pencil, X } from 'lucide-react';
import { Card } from './ui/card';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Textarea } from './ui/textarea';
import { OMISSION_REASONS } from './GRIOmissionPanel';

const API = process.env.REACT_APP_BACKEND_URL;
const ASKS = { omit: 'omit this disclosure', edit: 'change the omission of this disclosure', remove: 'report this disclosure instead of omitting it' };
const MIN_LEN = 20;

export default function GRIOmissionQueueCard({ item, getAuthHeader, onDone }) {
  const snap = item.entity_snapshot || {};
  const payload = snap.payload || {};
  const editable = item.request_type !== 'remove';
  const [editing, setEditing] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState(payload.reason || '');
  const [justification, setJustification] = useState(payload.justification || '');
  const [legalReference, setLegalReference] = useState(payload.legal_reference || '');
  const [actionPlan, setActionPlan] = useState(payload.action_plan || '');
  const [expectedDate, setExpectedDate] = useState(payload.expected_date || '');
  const valid = reason && justification.trim().length >= MIN_LEN
    && (reason !== 'legal_prohibitions' || legalReference.trim())
    && (reason !== 'information_unavailable' || actionPlan.trim());
  const reasonLabel = OMISSION_REASONS.find((r) => r.key === (payload.reason || reason))?.label || snap.reason;

  const decide = async (action) => {
    setBusy(true);
    try {
      if (action === 'approve' && editing) {
        await axios.put(`${API}/api/esg-questionnaire/gri-omissions/requests/${item.id}`, {
          disclosure_id: snap.disclosure_id, reporting_period: snap.reporting_year, reason, justification,
          legal_reference: legalReference || null, action_plan: actionPlan || null, expected_date: expectedDate || null,
        }, { headers: getAuthHeader() });
      }
      await axios.post(`${API}/api/approval-workflows/requests/${item.id}/decide`, { action, comment: rejectReason.trim() || null }, { headers: getAuthHeader() });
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
        <div className="space-y-1 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Ban className="w-4 h-4 text-orange-600" />
            <span className="text-sm font-medium text-text-primary">GRI {snap.disclosure_id}: omission request</span>
            <Badge className="bg-orange-100 text-orange-800">GRI</Badge>
          </div>
          <p className="text-sm text-text-muted">{item.submitted_by_name || 'A user'} asked to {ASKS[item.request_type] || 'change this omission'} ({snap.reporting_year}).</p>
          {!editing && reasonLabel && editable && (
            <p className="text-sm text-stone-800" data-testid={`queue-omission-details-${item.entity_id}`}><span className="font-medium">{reasonLabel}:</span> {payload.justification || snap.justification}</p>
          )}
          {item.request_type === 'remove' && <p className="text-xs text-stone-500">The assignee can answer the questions while this is pending.</p>}
        </div>
        {!rejecting && (
          <div className="flex gap-2 shrink-0">
            {editable && !editing && (
              <Button size="sm" variant="outline" onClick={() => setEditing(true)} disabled={busy} data-testid={`queue-omission-edit-${item.entity_id}`}><Pencil className="w-3 h-3 mr-1" />Edit</Button>
            )}
            <Button size="sm" onClick={() => decide('approve')} disabled={busy || (editing && !valid)} data-testid={`queue-omission-approve-${item.entity_id}`}>
              <Check className="w-3 h-3 mr-1" />{editing ? 'Save and approve' : 'Approve'}
            </Button>
            <Button size="sm" variant="outline" onClick={() => setRejecting(true)} disabled={busy} data-testid={`queue-omission-reject-${item.entity_id}`}><X className="w-3 h-3 mr-1" />Reject</Button>
          </div>
        )}
      </div>

      {editing && !rejecting && (
        <div className="mt-3 space-y-3 rounded-lg border border-stone-200 bg-stone-50 p-3" data-testid={`queue-omission-form-${item.entity_id}`}>
          <div className="space-y-1">
            <Label className="text-sm">Reason for omission</Label>
            <select value={reason} onChange={(e) => setReason(e.target.value)} className="w-full rounded-md border border-stone-200 bg-white px-3 py-2 text-sm" data-testid={`queue-omission-reason-select-${item.entity_id}`}>
              {OMISSION_REASONS.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
            </select>
          </div>
          {reason === 'legal_prohibitions' && (
            <div className="space-y-1">
              <Label className="text-sm">Law or regulation</Label>
              <Input className="bg-white" value={legalReference} maxLength={300} onChange={(e) => setLegalReference(e.target.value)} data-testid={`queue-omission-legal-${item.entity_id}`} />
            </div>
          )}
          <div className="space-y-1">
            <Label className="text-sm">Justification</Label>
            <Textarea className="bg-white" rows={3} maxLength={1000} value={justification} onChange={(e) => setJustification(e.target.value)} data-testid={`queue-omission-justification-${item.entity_id}`} />
            <p className="text-xs text-stone-500">Minimum {MIN_LEN} characters</p>
          </div>
          {reason === 'information_unavailable' && (
            <div className="grid gap-3 sm:grid-cols-[1fr_180px]">
              <div className="space-y-1">
                <Label className="text-sm">Steps being taken to obtain the information</Label>
                <Textarea className="bg-white" rows={2} maxLength={1000} value={actionPlan} onChange={(e) => setActionPlan(e.target.value)} data-testid={`queue-omission-plan-${item.entity_id}`} />
              </div>
              <div className="space-y-1">
                <Label className="text-sm">Expected date (optional)</Label>
                <Input type="date" className="bg-white" value={expectedDate} onChange={(e) => setExpectedDate(e.target.value)} />
              </div>
            </div>
          )}
          <Button size="sm" variant="ghost" onClick={() => setEditing(false)} data-testid={`queue-omission-edit-cancel-${item.entity_id}`}>Cancel editing</Button>
        </div>
      )}

      {rejecting && (
        <div className="mt-3 space-y-2">
          <Textarea rows={2} value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} placeholder="Reason for rejecting" data-testid={`queue-omission-reason-${item.entity_id}`} />
          <div className="flex gap-2">
            <Button size="sm" variant="destructive" disabled={busy || !rejectReason.trim()} onClick={() => decide('reject')} data-testid={`queue-omission-confirm-${item.entity_id}`}>Confirm rejection</Button>
            <Button size="sm" variant="ghost" onClick={() => setRejecting(false)}>Cancel</Button>
          </div>
        </div>
      )}
    </Card>
  );
}
