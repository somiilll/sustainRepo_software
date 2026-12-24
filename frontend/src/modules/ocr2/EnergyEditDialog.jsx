import React, { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '../../components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { errText } from './api';
import { MonthPicker } from './MonthPicker';

const UNITS = ['J', 'kJ', 'MJ', 'GJ', 'TJ', 'kWh', 'MWh', 'GWh'];
const inputCls = 'w-full rounded-md border border-stone-300 bg-white px-2 py-1.5 text-sm';
const Field = ({ label, children }) => <label className="block text-sm"><span className="mb-1 block text-xs font-medium text-stone-600">{label}</span>{children}</label>;

export const EnergyEditDialog = ({ row, meta, jobOf, api, onClose, onSaved }) => {
  const f0 = row.calc?.fields || {};
  const [q, setQ] = useState(f0.energy ?? '');
  const [u, setU] = useState(f0.energy_unit || (row.energy?.tag === 'fuel' ? 'GJ' : 'kWh'));
  const [fac, setFac] = useState(row.facility?.id || '');
  const [period, setPeriod] = useState(row.reporting_period || '');
  const [busy, setBusy] = useState(false);
  const valid = q !== '' && Number(q) >= 0 && !!u;

  const save = async () => {
    const body = { quantity: Number(q), unit: u, remember: false, scope: 'vendor' };
    if (fac && fac !== row.facility?.id) body.facility_id = fac;
    if (period && period !== row.reporting_period) body.reporting_period = period;
    setBusy(true);
    try { await api.editLinked(jobOf(row), row._rid || row.row_id, body); toast.success('Energy line saved'); onSaved(); } catch (e) { toast.error(`Could not save: ${errText(e)}`); setBusy(false); }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg bg-white" data-testid="ocr-energy-edit-dialog">
        <DialogHeader><DialogTitle>Edit Energy line</DialogTitle></DialogHeader>
        <p className="rounded-md bg-sky-50 p-2 text-xs text-sky-800" data-testid="ocr-energy-edit-note">Changes here apply to this Energy line only. The main line is not changed.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Energy value"><input type="number" min="0" className={inputCls} value={q} onChange={(e) => setQ(e.target.value)} data-testid="ocr-energy-edit-value" /></Field>
          <Field label="Unit"><select className={inputCls} value={u} onChange={(e) => setU(e.target.value)} data-testid="ocr-energy-edit-unit">{UNITS.map((x) => <option key={x} value={x}>{x}</option>)}</select></Field>
          <Field label="Reporting month"><MonthPicker className={inputCls} value={period} onChange={setPeriod} testid="ocr-energy-edit-period" /></Field>
          <Field label="Facility"><select className={inputCls} value={fac} onChange={(e) => setFac(e.target.value)} data-testid="ocr-energy-edit-facility">{!fac && <option value="">Select facility</option>}{meta.facilities.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
        </div>
        <DialogFooter><Button variant="outline" onClick={onClose} data-testid="ocr-energy-edit-cancel">Cancel</Button><Button onClick={save} disabled={!valid || busy} data-testid="ocr-energy-edit-save">{busy ? 'Saving…' : 'Save'}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
