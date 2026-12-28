import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '../../components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import CategoryFieldsForm from '../../components/CategoryFieldsForm';
import { errText } from './api';
import { Field, inputCls } from './EditDialog';
import { MonthPicker } from './MonthPicker';

const LABELS = {
  withdrawal: 'Withdrawal', discharge: 'Discharge', consumption: 'Consumption', recycled: 'Recycled',
  surface: 'Surface water', ground: 'Ground water', seawater: 'Seawater / desalinated', produced: 'Produced water', third_party: 'Third party', others: 'Others',
  no_treatment: 'No treatment', with_treatment: 'With treatment', primary: 'Primary treatment', secondary: 'Secondary treatment', tertiary: 'Tertiary treatment',
  yes: 'Yes', freshwater: 'Freshwater (≤1,000 mg/L TDS)', other_water: 'Other water (>1,000 mg/L TDS)',
  recovered: 'recovered', disposed: 'disposed', reused: 'Re-used', recycled: 'Recycled', other_recovery: 'Other recovery',
  incineration_with_energy: 'Incineration with energy', incineration_without_energy: 'Incineration without energy', incineration: 'Incineration',
  landfilling: 'Landfill', other_disposal: 'Other disposal',
};
const HAZARDOUS = ['e_waste', 'bio_medical', 'battery', 'radioactive', 'other_hazardous'];
const SUBCATEGORIES = ['Generated', 'Recovered / Diverted from disposal', 'Disposal', 'Spills'];
const hasValues = (values) => Object.entries(values || {}).some(([k, v]) => !k.endsWith('_unit') && v !== '' && v != null && !(Array.isArray(v) && !v.length));

const summary = (env) => {
  if (env.kind === 'water') {
    return env.stream ? ['Water', LABELS[env.stream], LABELS[env.destination || env.source], LABELS[env.treatment]].filter(Boolean).join(' · ') : 'Water · type needed';
  }
  const hazard = env.category && (HAZARDOUS.includes(env.category) ? 'Hazardous' : 'Non-hazardous');
  if (env.records) return ['Waste', Object.keys(env.records).join(', '), hazard].filter(Boolean).join(' · ');
  if (!env.category) return 'Waste · type needed';
  const outcome = env.outcome === 'generated_only' ? 'Generated' : `Generated and ${LABELS[env.outcome]}`;
  return ['Waste', outcome, LABELS[env.recovery || env.disposal], hazard].filter(Boolean).join(' · ');
};

export const EnvSummary = ({ row, onEdit }) => {
  const env = row.env;
  if (!env || env.kind === 'neither' || row.derived) return null;
  return (
    <div className="mt-1 text-xs text-sky-800" data-testid={`ocr-env-${row.row_id}`}>
      Record: {summary(env)}
      {!row.review?.saved && <button type="button" className="ml-1 font-semibold underline" onClick={onEdit} data-testid={`ocr-env-edit-${row.row_id}`}>Change</button>}
    </div>
  );
};

/** The waste forms of Environment > Waste, one per subcategory, filled from the line. */
const useWasteForms = (api, job, rowId) => {
  const [state, setState] = useState({ categories: [], records: null, suggested: {}, error: '' });
  useEffect(() => {
    Promise.all([api.environmentCategories(), api.wasteFields(job, rowId)])
      .then(([all, fields]) => setState({ categories: all.filter((c) => c.category === 'Waste'), records: fields.records, suggested: fields.suggested, error: '' }))
      .catch((e) => setState((s) => ({ ...s, error: errText(e, 'Could not load the waste fields') })));
  }, [job, rowId]); // eslint-disable-line react-hooks/exhaustive-deps
  const setRecord = (name, update) => setState((s) => ({ ...s, records: { ...s.records, [name]: update(s.records?.[name] || {}) } }));
  return { ...state, setRecord };
};

export const WasteDialog = ({ row, meta, jobOf, api, onClose, onSaved }) => {
  const { categories, records, suggested, error, setRecord } = useWasteForms(api, jobOf(row), row._rid || row.row_id);
  const [fac, setFac] = useState(row.facility?.id || '');
  const [period, setPeriod] = useState(row.reporting_period || '');
  const [chosen, setChosen] = useState('');
  const [busy, setBusy] = useState(false);
  const names = SUBCATEGORIES.filter((n) => categories.some((c) => c.subcategory === n));
  const filled = names.filter((n) => hasValues(records?.[n]));
  const name = chosen || filled[0] || names[0] || '';
  const category = categories.find((c) => c.subcategory === name);

  const save = async () => {
    const body = {};
    if (fac && fac !== row.facility?.id) body.facility_id = fac;
    if (period && period !== row.reporting_period) body.reporting_period = period;
    if (filled.length) body.environment = { ...row.env, records: Object.fromEntries(filled.map((n) => [n, records[n]])) };
    setBusy(true);
    try {
      await api.edit(jobOf(row), row.item_id, body);
      toast.success('Record updated');
      onSaved();
    } catch (e) { toast.error(errText(e)); setBusy(false); }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[88vh] max-w-4xl overflow-y-auto bg-white" data-testid="ocr-waste-dialog">
        <DialogHeader><DialogTitle>Waste record</DialogTitle></DialogHeader>
        <p className="text-sm text-stone-600">{row.extracted_item}</p>
        {error && <p className="text-sm text-rose-700" data-testid="ocr-waste-error">{error}</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Facility"><select className={inputCls} value={fac} onChange={(e) => setFac(e.target.value)} data-testid="ocr-waste-facility">{!fac && <option value="">Select facility</option>}{meta.facilities.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
          <Field label="Reporting month"><MonthPicker className={inputCls} value={period} onChange={setPeriod} testid="ocr-waste-period" /></Field>
          <Field label="Scope"><select className={inputCls} value="waste" disabled data-testid="ocr-waste-scope"><option value="waste">Waste KPI</option></select></Field>
          <Field label="Subcategory"><select className={inputCls} value={name} onChange={(e) => setChosen(e.target.value)} data-testid="ocr-waste-subcategory">{names.map((n) => <option key={n} value={n}>{n}</option>)}</select></Field>
        </div>
        <p className="text-xs text-stone-600" data-testid="ocr-waste-records">Records to save: {filled.join(', ') || 'none yet'}</p>
        {records && category && (
          <div className="min-w-0 space-y-2">
            {!hasValues(records[name]) && suggested[name] && <Button type="button" variant="outline" size="sm" onClick={() => setRecord(name, () => suggested[name])} data-testid="ocr-waste-fill">Fill from this line</Button>}
            {hasValues(records[name]) && <Button type="button" variant="ghost" size="sm" onClick={() => setRecord(name, () => ({}))} data-testid="ocr-waste-clear">Do not record {name}</Button>}
            <CategoryFieldsForm key={name} subcategory={name} fields={category.fields} values={records[name] || {}} onChange={(update) => setRecord(name, update)} testIdPrefix="ocr-waste-field" />
          </div>
        )}
        <Button disabled={busy || !records} onClick={save} data-testid="ocr-env-save">{busy ? 'Saving...' : 'Save'}</Button>
      </DialogContent>
    </Dialog>
  );
};
