import React, { useState } from 'react';
import axios from 'axios';
import { toast } from 'sonner';
import { Ban, Check, Clock, Loader2, Pencil, Undo2, X } from 'lucide-react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Textarea } from './ui/textarea';
import { RadioGroup, RadioGroupItem } from './ui/radio-group';

const API = process.env.REACT_APP_BACKEND_URL;
const MIN_LEN = 20;
const MAX_LEN = 1000;

export const OMISSION_REASONS = [
  { key: 'not_applicable', label: 'Not applicable', hint: "Explain why this disclosure doesn't apply to your organization." },
  { key: 'legal_prohibitions', label: 'Legal prohibitions', hint: 'Explain how the law or regulation prevents you from disclosing this information.' },
  { key: 'confidentiality_constraints', label: 'Confidentiality constraints', hint: "Describe the constraint without revealing the confidential information itself." },
  { key: 'information_unavailable', label: 'Information unavailable / incomplete', hint: 'State which information is missing, and why it is not available.' },
];

const OmissionForm = ({ disclosure, reportingPeriod, existing, getAuthHeader, onDone, onCancel }) => {
  const [reason, setReason] = useState(existing?.reason || '');
  const [justification, setJustification] = useState(existing?.justification || '');
  const [legalReference, setLegalReference] = useState(existing?.legal_reference || '');
  const [actionPlan, setActionPlan] = useState(existing?.action_plan || '');
  const [expectedDate, setExpectedDate] = useState(existing?.expected_date || '');
  const [saving, setSaving] = useState(false);
  const meta = OMISSION_REASONS.find((r) => r.key === reason);
  const valid = reason && justification.trim().length >= MIN_LEN
    && (reason !== 'legal_prohibitions' || legalReference.trim())
    && (reason !== 'information_unavailable' || actionPlan.trim());

  const save = async () => {
    setSaving(true);
    try {
      const res = await axios.put(`${API}/api/esg-questionnaire/gri-omissions`, {
        disclosure_id: disclosure.disclosure_id, reporting_period: reportingPeriod, reason, justification,
        legal_reference: legalReference || null, action_plan: actionPlan || null, expected_date: expectedDate || null,
      }, { headers: getAuthHeader() });
      toast.success(res.data.pending_approval ? 'Omission request sent for approval' : `${disclosure.disclosure_id} marked as omitted`);
      onDone();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to save omission');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-xl border border-amber-300 bg-amber-50/60 p-4 space-y-4" data-testid={`omission-form-${disclosure.disclosure_id}`}>
      <div>
        <Label className="text-sm font-semibold text-stone-900">Reason for omission <span className="text-red-500">*</span></Label>
        <RadioGroup value={reason} onValueChange={setReason} className="mt-2 grid gap-2 sm:grid-cols-2">
          {OMISSION_REASONS.map((r) => (
            <label key={r.key} htmlFor={`om-${disclosure.disclosure_id}-${r.key}`}
                   className={`flex items-center gap-2 rounded-lg border bg-white px-3 py-2 text-sm cursor-pointer ${reason === r.key ? 'border-amber-500' : 'border-stone-200'}`}>
              <RadioGroupItem id={`om-${disclosure.disclosure_id}-${r.key}`} value={r.key} data-testid={`omission-reason-${r.key}`} />
              {r.label}
            </label>
          ))}
        </RadioGroup>
      </div>

      {reason === 'legal_prohibitions' && (
        <div className="space-y-1">
          <Label className="text-sm">Law or regulation <span className="text-red-500">*</span></Label>
          <Input className="bg-white" value={legalReference} maxLength={300} onChange={(e) => setLegalReference(e.target.value)}
                 placeholder="Name the specific law or regulation" data-testid="omission-legal-reference" />
        </div>
      )}

      <div className="space-y-1">
        <Label className="text-sm font-semibold text-stone-900">Justification <span className="text-red-500">*</span></Label>
        <Textarea className="bg-white" rows={4} maxLength={MAX_LEN} value={justification} onChange={(e) => setJustification(e.target.value)}
                  placeholder={meta?.hint || 'Select a reason, then explain the omission.'} data-testid="omission-justification" />
        <p className={`text-xs ${justification.trim().length < MIN_LEN ? 'text-stone-500' : 'text-emerald-700'}`} data-testid="omission-char-count">
          Minimum {MIN_LEN} characters
        </p>
      </div>

      {reason === 'information_unavailable' && (
        <div className="grid gap-3 sm:grid-cols-[1fr_180px]">
          <div className="space-y-1">
            <Label className="text-sm">Steps being taken to obtain the information <span className="text-red-500">*</span></Label>
            <Textarea className="bg-white" rows={2} maxLength={MAX_LEN} value={actionPlan} onChange={(e) => setActionPlan(e.target.value)}
                      data-testid="omission-action-plan" />
          </div>
          <div className="space-y-1">
            <Label className="text-sm">Expected date (optional)</Label>
            <Input type="date" className="bg-white" value={expectedDate} onChange={(e) => setExpectedDate(e.target.value)} data-testid="omission-expected-date" />
          </div>
        </div>
      )}

      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onCancel} data-testid="omission-cancel">Cancel</Button>
        <Button size="sm" onClick={save} disabled={!valid || saving} data-testid="omission-save">
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Save omission'}
        </Button>
      </div>
    </div>
  );
};

const REQUEST_TEXT = { omit: 'omit this disclosure', edit: 'change this omission', remove: 'report this disclosure instead of omitting it' };

const RequestBanner = ({ request, disclosure, reportingPeriod, getAuthHeader, onChanged }) => {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const id = disclosure.disclosure_id;

  const decide = async (decision) => {
    setBusy(true);
    try {
      await axios.post(`${API}/api/esg-questionnaire/gri-omissions/decision`, { disclosure_id: id, reporting_period: reportingPeriod, decision, reason }, { headers: getAuthHeader() });
      toast.success(decision === 'approve' ? 'Request approved' : 'Request rejected');
      onChanged();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to record decision');
    } finally {
      setBusy(false);
    }
  };

  if (request.status === 'rejected') {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800" data-testid={`omission-request-rejected-${id}`}>
        <p className="font-semibold">Request to {REQUEST_TEXT[request.type]} was rejected{request.decided_by_name ? ` by ${request.decided_by_name}` : ''}.</p>
        {request.decision_reason && <p className="mt-1">Reason: {request.decision_reason}</p>}
      </div>
    );
  }
  return (
    <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900 space-y-2" data-testid={`omission-request-pending-${id}`}>
      <p className="flex items-center gap-2 font-semibold"><Clock className="w-4 h-4" />
        {request.requested_by_name || 'A user'} asked to {REQUEST_TEXT[request.type]}. Awaiting approval{request.total_levels > 1 ? ` (Level ${request.current_level} of ${request.total_levels})` : ''}.</p>
      {request.payload?.reason && <p className="text-blue-800">{request.payload.justification}</p>}
      {request.type === 'remove' && <p className="text-blue-800" data-testid={`omission-unlocked-note-${id}`}>The questions are open: you can answer them now, and the answers follow the normal approval flow.</p>}
      {request.can_decide && !rejecting && (
        <div className="flex gap-2">
          <Button size="sm" onClick={() => decide('approve')} disabled={busy} data-testid={`omission-approve-${id}`}><Check className="w-3 h-3 mr-1" />Approve</Button>
          <Button size="sm" variant="outline" onClick={() => setRejecting(true)} disabled={busy} data-testid={`omission-reject-${id}`}><X className="w-3 h-3 mr-1" />Reject</Button>
        </div>
      )}
      {request.can_decide && rejecting && (
        <div className="space-y-2">
          <Textarea className="bg-white" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason for rejecting" data-testid={`omission-reject-reason-${id}`} />
          <div className="flex gap-2">
            <Button size="sm" variant="destructive" disabled={busy || !reason.trim()} onClick={() => decide('reject')} data-testid={`omission-reject-confirm-${id}`}>Confirm rejection</Button>
            <Button size="sm" variant="ghost" onClick={() => setRejecting(false)}>Cancel</Button>
          </div>
        </div>
      )}
    </div>
  );
};

const OmissionSummary = ({ omission, canEdit, onEdit, onReport, busy }) => (
  <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-2" data-testid="omission-summary">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="flex items-center gap-2 text-sm font-semibold text-amber-900">
        <Ban className="w-4 h-4" /> Omitted: <span data-testid="omission-reason-label">{omission.reason_label}</span>
      </p>
      {canEdit && (
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={onEdit} data-testid="omission-edit"><Pencil className="w-3 h-3 mr-1" />Edit omission</Button>
          <Button variant="outline" size="sm" onClick={onReport} disabled={busy} data-testid="omission-report-instead">
            {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : <><Undo2 className="w-3 h-3 mr-1" />Report instead</>}
          </Button>
        </div>
      )}
    </div>
    <p className="text-sm text-stone-800 whitespace-pre-wrap" data-testid="omission-justification-text">{omission.justification}</p>
    {omission.legal_reference && <p className="text-sm text-stone-700"><span className="font-medium">Law or regulation:</span> {omission.legal_reference}</p>}
    {omission.action_plan && <p className="text-sm text-stone-700"><span className="font-medium">Steps being taken:</span> {omission.action_plan}</p>}
    {omission.expected_date && <p className="text-sm text-stone-700"><span className="font-medium">Expected date:</span> {omission.expected_date}</p>}
    <p className="text-xs text-stone-500">Omitted by {omission.omitted_by_name || 'admin'}</p>
  </div>
);

export const GRIOmissionPanel = ({ disclosure, omission, request, canEdit, reportingPeriod, getAuthHeader, onChanged }) => {
  const [formOpen, setFormOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const reportInstead = async () => {
    setBusy(true);
    try {
      const res = await axios.delete(`${API}/api/esg-questionnaire/gri-omissions`, {
        headers: getAuthHeader(), params: { disclosure_id: disclosure.disclosure_id, reporting_period: reportingPeriod },
      });
      toast.success(res.data.pending_approval ? 'Request to report this disclosure sent for approval' : `${disclosure.disclosure_id} will be reported`);
      onChanged();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to remove omission');
    } finally {
      setBusy(false);
    }
  };

  if (formOpen) {
    return <OmissionForm disclosure={disclosure} reportingPeriod={reportingPeriod} existing={omission} getAuthHeader={getAuthHeader}
                         onDone={() => { setFormOpen(false); onChanged(); }} onCancel={() => setFormOpen(false)} />;
  }
  const pending = request?.status === 'pending';
  const banner = request && (
    <RequestBanner request={request} disclosure={disclosure} reportingPeriod={reportingPeriod} getAuthHeader={getAuthHeader} onChanged={onChanged} />
  );
  if (omission?.reporting_unlocked) return banner;
  if (omission) {
    return (
      <div className="space-y-3">
        {banner}
        <OmissionSummary omission={omission} canEdit={canEdit && !pending} busy={busy} onEdit={() => setFormOpen(true)} onReport={reportInstead} />
      </div>
    );
  }
  if (pending) return banner;
  if (!canEdit) return banner || null;
  return (
    <div className="space-y-3">
      {banner}
    <div className="flex justify-end">
      <Button variant="outline" size="sm" className="border-amber-300 text-amber-800 hover:bg-amber-50" onClick={() => setFormOpen(true)}
              data-testid={`omit-disclosure-${disclosure.disclosure_id}`}>
        <Ban className="w-3 h-3 mr-1" />Omit this disclosure
      </Button>
    </div>
    </div>
  );
};
