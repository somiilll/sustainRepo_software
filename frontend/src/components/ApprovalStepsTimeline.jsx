import React from 'react';
import { CheckCircle2, XCircle, MessageSquare } from 'lucide-react';

const ACTION_UI = {
  approve: { label: 'Approved', icon: CheckCircle2, cls: 'text-green-700' },
  reject: { label: 'Rejected', icon: XCircle, cls: 'text-red-700' },
  request_changes: { label: 'Requested changes', icon: MessageSquare, cls: 'text-amber-700' },
};

export const ApprovalStepsTimeline = ({ steps, formatDateTime }) => {
  if (!steps || steps.length === 0) return null;
  return (
    <div className="mt-3 space-y-2" data-testid="approval-steps-timeline">
      {steps.map((st, i) => {
        const ui = ACTION_UI[st.action] || { label: st.action, icon: MessageSquare, cls: 'text-stone-700' };
        const Icon = ui.icon;
        return (
          <div key={st.id || i} className="flex items-start gap-2 rounded border border-white/60 bg-white/70 p-2 text-sm" data-testid={`approval-step-${i}`}>
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${ui.cls}`} />
            <div className="min-w-0">
              <p className="text-stone-800">
                <span className={`font-semibold ${ui.cls}`}>{ui.label}</span>
                {' by '}<span className="font-medium">{st.actor_name || st.actor_email || 'Unknown'}</span>
                {st.level ? <span className="text-stone-500"> · Level {st.level}{st.level_name ? ` (${st.level_name})` : ''}</span> : null}
              </p>
              <p className="text-xs text-stone-500">{formatDateTime(st.timestamp)}</p>
              {st.comment && <p className="mt-1 text-xs text-stone-700">&ldquo;{st.comment}&rdquo;</p>}
            </div>
          </div>
        );
      })}
    </div>
  );
};

export default ApprovalStepsTimeline;
