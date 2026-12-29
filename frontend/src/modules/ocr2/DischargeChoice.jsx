import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { toast } from 'sonner';
import { Popover, PopoverContent, PopoverTrigger } from '../../components/ui/popover';
import { errText } from './api';

const ASKS = {
  discharge: { button: 'Choose destination', title: 'Where is this water discharged?', done: 'Destination', missing: 'destination',
    options: [['surface', 'Surface water'], ['ground', 'Ground water'], ['seawater', 'Seawater'], ['third_party', 'Third party (sewer / CETP)'], ['others', 'Others']] },
  withdrawal: { button: 'Choose source', title: 'Where does this water come from?', done: 'Source', missing: 'source',
    options: [['ground', 'Ground water'], ['third_party', 'Third party (municipal / tanker)'], ['surface', 'Surface water'], ['seawater', 'Seawater'], ['produced', 'Produced water'], ['others', 'Others (rainwater)']] },
};

/** Water source or destination, asked on the line itself; the answer can also fill the facility's other open lines. */
export const DischargeChoice = ({ api, row, jobId, onApplied }) => {
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const rowId = row._rid || row.row_id;
  const stream = row.env.stream;
  const ask = ASKS[stream];

  const pick = async (destination) => {
    setBusy(true);
    try {
      const res = await api.dischargeApply([jobId], row.facility?.id, destination, all ? [] : [rowId], stream);
      toast.success(`${ask.done} set on ${res.updated} line${res.updated === 1 ? '' : 's'}`);
      setOpen(false);
      onApplied();
    } catch (e) { toast.error(errText(e)); }
    setBusy(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" className="inline-flex items-center gap-0.5 rounded-full border border-sky-300 bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-800 hover:bg-sky-100" data-testid={`ocr-discharge-${row.row_id}`}>{ask.button}<ChevronDown className="h-3.5 w-3.5" /></button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 bg-white p-3 text-xs" data-testid={`ocr-discharge-panel-${row.row_id}`}>
        <div className="mb-2 font-medium text-stone-900">{ask.title}</div>
        <div className="flex flex-col gap-1">
          {ask.options.map(([code, label]) => (
            <button key={code} type="button" disabled={busy} className="rounded border border-stone-200 px-2 py-1.5 text-left hover:bg-sky-50 disabled:opacity-50" onClick={() => pick(code)} data-testid={`ocr-discharge-${row.row_id}-${code}`}>{label}</button>
          ))}
        </div>
        {row.facility?.id && (
          <label className="mt-2 flex items-start gap-2 text-stone-600">
            <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} data-testid={`ocr-discharge-all-${row.row_id}`} />
            <span>Also use for all other lines at {row.facility.name} with no {ask.missing} in this upload</span>
          </label>
        )}
      </PopoverContent>
    </Popover>
  );
};
