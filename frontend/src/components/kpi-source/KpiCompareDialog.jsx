import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { toast } from 'sonner';
import { Database, PenLine } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { Button } from '../ui/button';
import { SmartValue } from '../QuestionVersionHistory';

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

const Column = ({ title, subtitle, icon: Icon, value, empty, testId }) => (
  <div className="min-w-0 flex-1 rounded-lg border border-stone-200 p-3" data-testid={testId}>
    <p className="flex items-center gap-1.5 text-sm font-semibold text-stone-900"><Icon className="h-4 w-4" />{title}</p>
    <p className="mb-2 text-xs text-stone-500">{subtitle}</p>
    <div className="max-h-72 overflow-auto text-sm">{empty ? <p className="text-stone-500">{empty}</p> : <SmartValue value={value} />}</div>
  </div>
);

const Notes = ({ data }) => {
  const coverage = data.kpi.coverage;
  return (
    <ul className="list-disc space-y-1 pl-5 text-xs text-stone-600" data-testid="kpi-compare-notes">
      {data.same && <li>Both answers match. Using the KPI response hands this question back to the KPI so it keeps updating.</li>}
      {coverage && coverage.filled < coverage.total && <li data-testid="kpi-compare-partial">The KPI fills only {coverage.filled} of {coverage.total} cells. The rest will be empty after switching.</li>}
      <li>Your response is kept in the version history. Linked evidence stays attached.</li>
    </ul>
  );
};

export default function KpiCompareDialog({ framework, questionKey, label, period, getAuthHeader, onClose, onResolved }) {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const body = { framework, question_key: questionKey, reporting_period: period };

  useEffect(() => {
    axios.post(`${API}/kpi-source/compare`, body, { headers: getAuthHeader() })
      .then((r) => setData(r.data))
      .catch((e) => { toast.error(e.response?.data?.detail || 'Could not load the KPI response'); onClose(); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const useKpi = async () => {
    setBusy(true);
    try {
      await axios.post(`${API}/kpi-source/use-kpi`, body, { headers: getAuthHeader() });
      toast.success('Switched to the KPI response');
      onResolved();
      onClose();
    } catch (e) {
      toast.error(e.response?.data?.detail || 'Could not switch to the KPI response');
      setBusy(false);
    }
  };

  const savedBy = data?.manual.saved_by ? `Saved by ${data.manual.saved_by}` : 'Manual response';
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-3xl" data-testid="kpi-compare-dialog">
        <DialogHeader>
          <DialogTitle>Match with KPI data</DialogTitle>
          <DialogDescription>{label || questionKey}: choose which response this question should keep.</DialogDescription>
        </DialogHeader>
        {!data ? <p className="py-6 text-center text-sm text-stone-500">Loading…</p> : (
          <>
            <div className="flex flex-col gap-3 md:flex-row">
              <Column title="Your response" subtitle={savedBy} icon={PenLine} value={data.manual.value} empty={!data.manual.value && 'No response saved'} testId="kpi-compare-manual" />
              <Column title="KPI response" subtitle="What the ESG KPI would fill now" icon={Database} value={data.kpi.value} empty={!data.kpi.has_data && 'The KPI has no data for this period'} testId="kpi-compare-kpi" />
            </div>
            <Notes data={data} />
          </>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy} data-testid="kpi-compare-keep">Keep my response</Button>
          <Button onClick={useKpi} disabled={busy || !data?.kpi.has_data} data-testid="kpi-compare-use-kpi">Use KPI response</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
