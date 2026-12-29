import React from 'react';
import { AlertTriangle, CheckCircle2, Loader2, X } from 'lucide-react';
import { Progress } from '../../components/ui/progress';
import { dismissBulkAction, useBulkAction } from './bulkAction';

const plural = (n) => `${n.toLocaleString()} line${n === 1 ? '' : 's'}`;

const Running = ({ job }) => (
  <div data-testid="ocr-bulk-progress">
    <div className="mb-2 flex items-center gap-2 font-medium">
      <Loader2 className="h-4 w-4 animate-spin text-emerald-700" />
      <span data-testid="ocr-bulk-progress-text">{job.action === 'approved' ? 'Approving and saving' : 'Rejecting'} {job.done.toLocaleString()} of {plural(job.total)}...</span>
    </div>
    <Progress value={(100 * job.done) / job.total} />
    <p className="mt-2 text-xs text-stone-500">Keep this page open until it finishes.</p>
  </div>
);

const byReason = (failed) => Object.entries(failed.reduce((out, f) => { (out[f.reason] = out[f.reason] || []).push(f.label); return out; }, {}));

const Summary = ({ job }) => {
  const problem = job.error || job.failed.length || job.blocked;
  const Icon = problem ? AlertTriangle : CheckCircle2;
  return (
    <div className="flex items-start gap-3" data-testid="ocr-bulk-summary">
      <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${problem ? 'text-amber-600' : 'text-emerald-600'}`} />
      <div className="min-w-0 flex-1 space-y-1">
        <p className="font-semibold" data-testid="ocr-bulk-summary-title">
          {job.action === 'approved' ? `${plural(job.saved)} approved and saved to GHG records` : `${plural(job.updated)} rejected`}
        </p>
        {job.error && <p className="text-rose-700">Stopped after {job.done} of {plural(job.total)}: {job.error}. Select the rest and try again.</p>}
        {job.blocked > 0 && <p>{plural(job.blocked)} not approved: a quantity, facility or period is missing (use Edit).</p>}
        {job.notAdded > 0 && <p>{plural(job.notAdded)} linked to a main line not added: they still need a factor.</p>}
        {job.locked > 0 && <p>{plural(job.locked)} already saved, so they could not be rejected.</p>}
        {job.failed.length > 0 && (
          <div className="text-rose-800">
            <p>{plural(job.failed.length)} could not be saved. They stay in the Approved tab; use "Retry failed saves".</p>
            <ul className="mt-1 max-h-28 overflow-y-auto text-xs">{byReason(job.failed).map(([reason, labels]) => <li key={reason}>{labels.length} × {reason} (for example {labels[0]})</li>)}</ul>
          </div>
        )}
      </div>
      <button type="button" className="rounded p-1 hover:bg-stone-100" onClick={dismissBulkAction} aria-label="Close" data-testid="ocr-bulk-dismiss"><X className="h-4 w-4" /></button>
    </div>
  );
};

/** Stays at the bottom of the screen while lines are being approved or rejected, then shows what happened. */
export const BulkActionBar = () => {
  const job = useBulkAction();
  if (!job) return null;
  return (
    <div className="fixed bottom-4 left-1/2 z-50 w-[min(560px,calc(100vw-2rem))] -translate-x-1/2 rounded-xl border border-stone-300 bg-white p-4 text-sm shadow-2xl" role="status" data-testid="ocr-bulk-bar">
      {job.running ? <Running job={job} /> : <Summary job={job} />}
    </div>
  );
};
