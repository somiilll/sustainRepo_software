import React from 'react';
import { Badge } from './ui/badge';
import { Ban, CheckCircle2, Clock, Loader2, XCircle } from 'lucide-react';

const ACTIVE = ['pending_approval', 'rejected', 'completed', 'approved', 'saved_approved'];
const norm = (status) => (status === 'saved_approved' ? 'approved' : status);

const TAGS = {
  pending_approval: { label: 'Awaiting Approval', cls: 'bg-purple-100 text-purple-800', Icon: Clock },
  rejected: { label: 'Rejected', cls: 'bg-red-100 text-red-800', Icon: XCircle },
  completed: { label: 'Completed', cls: 'bg-green-100 text-green-800', Icon: CheckCircle2 },
  approved: { label: 'Approved', cls: 'bg-green-100 text-green-800', Icon: CheckCircle2 },
  in_progress: { label: 'In-Progress', cls: 'bg-blue-100 text-blue-800', Icon: Loader2 },
  omission_pending: { label: 'Awaiting Approval for Omission', cls: 'bg-amber-100 text-amber-800', Icon: Ban },
  report_pending: { label: 'Awaiting Approval to Report', cls: 'bg-blue-100 text-blue-800', Icon: Clock },
  omission_rejected: { label: 'Omission Rejected', cls: 'bg-red-100 text-red-800', Icon: XCircle },
};

const REQUEST_TEXT = { omit: 'omit this disclosure', edit: 'change this omission', remove: 'report this disclosure instead of omitting it' };

const hasFullAccess = (questions, isAdmin) => isAdmin || questions.length >= (questions[0]?.disclosure_question_count || 0);

export const disclosureTagKey = (disclosure, request, isAdmin) => {
  const statuses = disclosure.questions.map((q) => norm(q.status));
  const activity = statuses.some((s) => ACTIVE.includes(s));
  const pendingRequest = request?.status === 'pending' ? request.type : null;
  if (pendingRequest === 'omit' || pendingRequest === 'edit') return { key: 'omission_pending' };
  if (activity) {
    if (statuses.every((s) => s === statuses[0])) return { key: statuses[0] };
    return hasFullAccess(disclosure.questions, isAdmin) ? { key: 'in_progress' } : { key: null };
  }
  if (pendingRequest === 'remove') return { key: 'report_pending' };
  if (request?.status === 'rejected') {
    const title = `Request to ${REQUEST_TEXT[request.type]} was rejected${request.decided_by_name ? ` by ${request.decided_by_name}` : ''}.${request.decision_reason ? ` Reason: ${request.decision_reason}` : ''}`;
    return { key: 'omission_rejected', title };
  }
  return { key: null };
};

export const GRIDisclosureTag = ({ disclosure, request, isAdmin }) => {
  const { key, title } = disclosureTagKey(disclosure, request, isAdmin);
  const tag = key && TAGS[key];
  if (!tag) return null;
  const { Icon } = tag;
  return (
    <Badge className={tag.cls} title={title} data-testid={`disclosure-status-tag-${disclosure.disclosure_id}`}>
      <Icon className="w-3 h-3 mr-1" />{tag.label}
    </Badge>
  );
};
