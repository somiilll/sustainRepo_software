import React, { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { AlertCircle, CheckCircle2, FileText, FileType, Loader2, MinusCircle } from 'lucide-react';
import { Button } from './ui/button';
import { MiniRing } from './GRIParts';
import { useAuth } from '../contexts/AuthContext';
import { useBRSRExport } from '../modules/brsr-export/useBRSRExport';

const API = process.env.REACT_APP_BACKEND_URL;
const ICONS = { ok: CheckCircle2, warn: AlertCircle, na: MinusCircle };
const TONES = { ok: 'text-emerald-600', warn: 'text-amber-600', na: 'text-stone-400' };

const sum = (progress, key) => Object.values(progress?.sections || {}).reduce((n, s) => n + (s.counts?.[key] || 0), 0);

function Check({ state, title, detail, testId }) {
  const Icon = ICONS[state];
  return (
    <li className="flex items-start gap-2.5" data-testid={testId}>
      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${TONES[state]}`} />
      <div className="min-w-0">
        <p className="text-sm font-medium text-stone-800 leading-snug">{title}</p>
        <p className="text-xs text-stone-500">{detail}</p>
      </div>
    </li>
  );
}

export function GRIReadinessWidget({ progress, reportingPeriod }) {
  const { user, getAuthHeader } = useAuth();
  const isAdmin = user?.role === 'admin' || user?.role === 'super_admin';
  const { exportReport, isExporting, progress: exportStep } = useBRSRExport({ reportingPeriod, framework: 'gri' });
  const [omittedCount, setOmittedCount] = useState(0);
  const [evidenceCount, setEvidenceCount] = useState(0);

  useEffect(() => {
    if (!reportingPeriod) return;
    const headers = getAuthHeader();
    axios.get(`${API}/api/esg-questionnaire/gri-omissions`, { headers, params: { reporting_period: reportingPeriod } })
      .then((res) => setOmittedCount(Object.keys(res.data.omissions || {}).length)).catch(() => setOmittedCount(0));
    axios.get(`${API}/api/report-evidence/gri`, { headers, params: { reporting_period: reportingPeriod } })
      .then((res) => setEvidenceCount((res.data.evidence || []).length)).catch(() => setEvidenceCount(0));
  }, [reportingPeriod, progress, getAuthHeader]);

  const stats = useMemo(() => {
    const total = Object.values(progress?.sections || {}).reduce((n, s) => n + (s.total || 0), 0);
    const completed = sum(progress, 'completed');
    const approved = sum(progress, 'approved');
    const rejected = sum(progress, 'rejected');
    const omitted = sum(progress, 'omitted');
    const approvalOn = !!progress?.approval_enabled;
    const addressed = completed + approved + omitted;
    const ready = approvalOn ? approved + omitted : addressed;
    return { total, completed, approved, rejected, omitted, approvalOn, addressed, score: total ? Math.round((ready / total) * 100) : 0 };
  }, [progress]);

  if (!progress || !stats.total) return null;
  const { total, addressed, approvalOn, approved, completed, rejected, score } = stats;
  const remaining = total - addressed;
  const awaiting = completed + rejected;
  const color = score >= 90 ? '#059669' : score >= 50 ? '#f59e0b' : '#a8a29e';

  return (
    <div className="rounded-2xl border border-stone-200/80 bg-white p-5 shadow-sm transition-shadow duration-200 hover:shadow-md" data-testid="gri-report-readiness-widget">
      <div className="flex items-center gap-4">
        <MiniRing percent={score} color={color} size={64} />
        <div>
          <p className="font-heading text-base font-semibold text-stone-900">Report readiness</p>
          <p className="text-sm text-stone-500" data-testid="gri-readiness-score">{score}% ready to publish</p>
        </div>
      </div>
      <ul className="mt-4 space-y-3">
        <Check testId="gri-readiness-addressed" state={remaining === 0 ? 'ok' : 'warn'} title="All disclosures addressed"
               detail={remaining === 0 ? `All ${total} questions answered or omitted` : `${remaining} of ${total} questions still open`} />
        <Check testId="gri-readiness-omissions" state="ok" title="Omissions justified"
               detail={omittedCount ? `${omittedCount} disclosure${omittedCount > 1 ? 's' : ''} omitted, each with a reason` : 'No omissions'} />
        <Check testId="gri-readiness-evidence" state={evidenceCount ? 'ok' : 'warn'} title="Evidence attached"
               detail={evidenceCount ? `${evidenceCount} file${evidenceCount > 1 ? 's' : ''} uploaded` : 'No evidence uploaded yet'} />
        <Check testId="gri-readiness-approvals" state={!approvalOn ? 'na' : awaiting === 0 ? 'ok' : 'warn'} title="Approvals complete"
               detail={!approvalOn ? 'Approval workflow is off' : awaiting === 0 ? `${approved} approved` : `${awaiting} awaiting approval or rejected`} />
      </ul>
      {isAdmin && (
        <div className="mt-5 space-y-2">
          <Button className="w-full gap-2 bg-[#1f7a4d] text-white transition-transform duration-150 hover:bg-[#186540] active:scale-95" disabled={isExporting}
                  onClick={() => exportReport('pdf')} data-testid="gri-readiness-generate-btn">
            {isExporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
            {isExporting ? (exportStep || 'Generating...') : score >= 90 ? 'Generate report (PDF)' : 'Generate draft report (PDF)'}
          </Button>
          <Button variant="outline" className="w-full gap-2 transition-transform duration-150 active:scale-95" disabled={isExporting}
                  onClick={() => exportReport('docx')} data-testid="gri-readiness-generate-word-btn">
            <FileType className="h-4 w-4" /> Word (.docx)
          </Button>
        </div>
      )}
    </div>
  );
}
