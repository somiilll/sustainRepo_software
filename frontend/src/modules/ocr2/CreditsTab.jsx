import React, { useCallback, useEffect, useState } from 'react';
import { Coins, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '../../components/ui/button';
import { errText } from './api';
import { fmtCr, fmtDate, fmtN } from './utils';


const Kpi = ({ label, value, unit, foot, testId }) => (
  <div className="rounded-xl border border-stone-200 bg-white p-4 shadow-sm" data-testid={testId}>
    <div className="text-xs font-semibold uppercase tracking-wide text-stone-500">{label}</div>
    <div className="mt-1 text-2xl font-semibold text-stone-900">{value} <small className="text-sm font-normal text-stone-500">{unit}</small></div>
    {foot && <div className="mt-1 text-xs text-stone-500">{foot}</div>}
  </div>
);

export const CreditsTab = ({ api, usage, setUsage }) => {
  const [days, setDays] = useState(30);
  const load = useCallback(() => api.usage(days).then(setUsage).catch((e) => toast.error(errText(e))), [api, days, setUsage]);
  useEffect(() => { load(); }, [load]);
  if (!usage) return <div className="h-40 animate-pulse rounded-xl bg-stone-100" />;
  const b = usage.balance; const t = usage.summary.total; const jobs = usage.by_job; const activity = usage.usage_rows || [];
  const ocrCredits = jobs.reduce((a, j) => a + (j.credits || 0), 0);
  const rows = jobs.reduce((a, j) => a + (j.rows || 0), 0); const files = jobs.reduce((a, j) => a + (j.files || 0), 0);
  const topUp = async () => {
    const v = window.prompt('How many credits to add?', '1000');
    if (!v) return;
    try { await api.grant(Number(v), 'Top-up'); toast.success('Credits added'); load(); } catch (e) { toast.error(errText(e)); }
  };
  return (
    <div className="space-y-5" data-testid="ocr-credits-tab">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1"><h2 className="text-xl font-semibold">Credits &amp; usage</h2></div>
        <div className="flex rounded-lg border border-stone-200 p-0.5">{[7, 30, 90].map((d) => <button key={d} type="button" className={`rounded-md px-3 py-1 text-sm ${days === d ? 'bg-emerald-700 text-white' : 'text-stone-600'}`} onClick={() => setDays(d)} data-testid={`ocr-days-${d}`}>{d} days</button>)}</div>
        {usage.can_grant && <Button onClick={topUp} data-testid="ocr-add-credits"><Plus className="mr-1 h-4 w-4" />Add credits</Button>}
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi testId="ocr-kpi-left" label="Credits left" value={fmtCr(b.remaining)} unit={`of ${fmtCr(b.granted)}`} foot={`${fmtCr(b.used)} used all-time`} />
        <Kpi label="Used" value={fmtCr(t.credits)} unit={`in ${usage.days} days`} foot={`${activity.length} ${activity.length === 1 ? 'activity' : 'activities'}`} />
        <Kpi label="OCR per document" value={files ? fmtCr(ocrCredits / files) : '-'} unit="credits" />
        <Kpi label="OCR per record" value={rows ? fmtCr(ocrCredits / rows) : '-'} unit="credits" foot={`${fmtN(rows, 0)} records`} />
      </div>
      <div className="grid gap-5">
        <div className="rounded-xl border border-stone-200 bg-white p-4"><h3 className="mb-2 font-semibold">Credit history</h3>
          {usage.grants.length === 0 ? <p className="text-sm text-stone-500">No credits added yet.</p> : usage.grants.map((g) => <div key={g.ts} className="flex justify-between border-b py-1.5 text-sm"><span>{g.note || 'Credits'} <span className="text-stone-500">· {fmtDate(g.ts)}</span></span><b className="text-emerald-700">+{fmtCr(g.credits)}</b></div>)}</div>
      </div>
      <div className="rounded-xl border border-stone-200 bg-white p-4" data-testid="credits-usage-table"><h3 className="mb-2 flex items-center gap-2 font-semibold"><Coins className="h-4 w-4" />Usage</h3>
        {activity.length === 0 ? <p className="text-sm text-stone-500">No credits used in this period.</p> : (
          <table className="w-full text-sm"><thead><tr className="border-b text-left text-xs text-stone-500"><th className="py-1">Module</th><th>Document</th><th>Who</th><th>When</th><th className="text-right">Credits used</th></tr></thead>
            <tbody>{activity.map((r) => <tr key={r.id} className="border-b" data-testid={`credits-usage-row-${r.id}`}><td className="py-1.5 font-medium" data-testid={`credits-usage-module-${r.id}`}>{r.module}</td><td className="max-w-[360px] truncate" title={r.document}>{r.document || '-'}</td><td>{r.who || '-'}</td><td>{fmtDate(r.ts)}</td><td className="text-right font-medium">{fmtCr(r.credits)}</td></tr>)}</tbody></table>)}</div>
    </div>
  );
};
