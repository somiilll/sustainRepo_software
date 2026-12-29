import React, { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '../../components/ui/button';
import { errText } from './api';

const DESTINATIONS = [['surface', 'Surface water'], ['ground', 'Ground water'], ['seawater', 'Seawater'], ['third_party', 'Third party (sewer / CETP)'], ['others', 'Others']];

/** One question per facility for the discharge lines that do not say where the water goes. */
export const DischargeBanner = ({ api, jobIds, refreshKey, onApplied }) => {
  const [pending, setPending] = useState([]);
  const [chosen, setChosen] = useState({});
  const [busy, setBusy] = useState('');
  const ids = jobIds.join(',');

  const load = useCallback(() => {
    if (!ids) { setPending([]); return; }
    api.dischargePending(ids.split(',')).then(setPending).catch((e) => toast.error(errText(e, 'Could not check discharge lines')));
  }, [api, ids]);

  useEffect(load, [load, refreshKey]);

  const apply = async (facilityId) => {
    setBusy(facilityId);
    try {
      const res = await api.dischargeApply(ids.split(','), facilityId, chosen[facilityId]);
      toast.success(`Destination set on ${res.updated} lines`);
      load();
      onApplied();
    } catch (e) { toast.error(errText(e)); }
    setBusy('');
  };

  return pending.map((p) => (
    <div key={p.facility_id} className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm" data-testid={`ocr-discharge-${p.facility_id}`}>
      <span className="text-stone-800">{p.lines} water discharge line(s) at <b>{p.facility}</b> have no destination. Where is this water discharged?</span>
      <select className="rounded-md border border-stone-300 bg-white px-2 py-1.5" value={chosen[p.facility_id] || ''}
        onChange={(e) => setChosen((c) => ({ ...c, [p.facility_id]: e.target.value }))} data-testid={`ocr-discharge-select-${p.facility_id}`}>
        <option value="">Select destination</option>
        {DESTINATIONS.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
      </select>
      <Button size="sm" disabled={!chosen[p.facility_id] || busy === p.facility_id} onClick={() => apply(p.facility_id)} data-testid={`ocr-discharge-apply-${p.facility_id}`}>
        {busy === p.facility_id ? 'Applying...' : 'Apply to all'}
      </Button>
    </div>
  ));
};
