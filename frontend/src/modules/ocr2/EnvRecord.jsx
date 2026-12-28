import React, { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '../../components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { errText } from './api';

const LABELS = {
  withdrawal: 'Withdrawal', discharge: 'Discharge', consumption: 'Consumption', recycled: 'Recycled',
  surface: 'Surface water', ground: 'Ground water', seawater: 'Seawater / desalinated', produced: 'Produced water', third_party: 'Third party', others: 'Others',
  no_treatment: 'No treatment', with_treatment: 'With treatment', primary: 'Primary treatment', secondary: 'Secondary treatment', tertiary: 'Tertiary treatment',
  yes: 'Yes', freshwater: 'Freshwater (≤1,000 mg/L TDS)', other_water: 'Other water (>1,000 mg/L TDS)',
  e_waste: 'E-waste', bio_medical: 'Biomedical', battery: 'Battery', radioactive: 'Radioactive', other_hazardous: 'Other hazardous waste',
  plastic: 'Plastic', c_and_d: 'Construction and demolition', other_non_hazardous: 'Other non-hazardous waste',
  generated_only: 'Generated only', recovered: 'Recovered', disposed: 'Disposed', reused: 'Re-used', other_recovery: 'Other recovery',
  incineration_with_energy: 'Incineration with energy', incineration_without_energy: 'Incineration without energy', incineration: 'Incineration',
  landfilling: 'Landfill', other_disposal: 'Other disposal', onsite: 'On site', offsite: 'Off site',
};
const HAZARDOUS = ['e_waste', 'bio_medical', 'battery', 'radioactive', 'other_hazardous'];
const SOURCES = ['surface', 'ground', 'seawater', 'produced', 'third_party', 'others'];
const STRESS = ['water_stress', 'Water-stress area', ['yes']];
const TDS = ['tds', 'Water quality', ['freshwater', 'other_water']];

const fieldsFor = (env, streamLabel) => {
  if (env.kind === 'waste') {
    return [['category', 'Waste type', [...HAZARDOUS, 'plastic', 'c_and_d', 'other_non_hazardous']],
      ['outcome', 'What happens to it', ['generated_only', 'recovered', 'disposed']],
      ...(env.outcome === 'recovered' ? [['recovery', 'Recovery method', ['recycled', 'reused', 'other_recovery']]] : []),
      ...(env.outcome === 'disposed' ? [['disposal', 'Disposal method', ['incineration_with_energy', 'incineration_without_energy', 'incineration', 'landfilling', 'other_disposal']]] : []),
      ...(['recovered', 'disposed'].includes(env.outcome) ? [['location', 'Location', ['onsite', 'offsite']]] : [])];
  }
  const extra = {
    withdrawal: [['source', 'Source', SOURCES], STRESS, TDS],
    discharge: [['destination', 'Destination', ['surface', 'ground', 'seawater', 'third_party', 'others']],
      ['treatment', 'Treatment', ['no_treatment', 'with_treatment', 'primary', 'secondary', 'tertiary']], STRESS, TDS, ['sent_to_other_org', 'Sent to another organisation', ['yes']]],
    consumption: [['source', 'Source', ['surface', 'ground', 'seawater', 'third_party']], STRESS],
  };
  return [['stream', streamLabel, ['withdrawal', 'discharge', 'consumption', 'recycled']], ...(extra[env.stream] || [])];
};

const summary = (env) => {
  if (env.kind === 'water') {
    return env.stream ? ['Water', LABELS[env.stream], LABELS[env.destination || env.source], LABELS[env.treatment]].filter(Boolean).join(' · ') : 'Water · type needed';
  }
  if (!env.category) return 'Waste · type needed';
  const outcome = env.outcome === 'generated_only' ? 'Generated' : `Generated and ${env.outcome}`;
  return ['Waste', outcome, LABELS[env.recovery || env.disposal], HAZARDOUS.includes(env.category) ? 'Hazardous' : 'Non-hazardous'].filter(Boolean).join(' · ');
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

export const EnvFields = ({ env, onChange, streamLabel = 'Water record' }) => fieldsFor(env, streamLabel).map(([key, label, options]) => (
  <label key={key} className="block text-xs font-semibold uppercase tracking-wider text-stone-500">{label}
    <select className="mt-1 w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm font-normal normal-case text-stone-900" value={env[key] || ''}
      onChange={(e) => onChange(key === 'stream' ? { kind: env.kind, stream: e.target.value } : { ...env, [key]: e.target.value || undefined })} data-testid={`ocr-env-field-${key}`}>
      {!['outcome', 'stream'].includes(key) && <option value="">Not stated</option>}
      {options.map((o) => <option key={o} value={o}>{LABELS[o]}</option>)}
    </select>
  </label>
));

export const EnvDialog = ({ row, jobOf, api, onClose, onSaved }) => {
  const [env, setEnv] = useState(row.env);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      await api.editEnv(jobOf(row), row._rid || row.row_id, env);
      toast.success('Record updated');
      onSaved();
    } catch (e) { toast.error(errText(e)); setBusy(false); }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[88vh] max-w-md overflow-y-auto" data-testid="ocr-env-dialog">
        <DialogHeader><DialogTitle>{env.kind === 'water' ? 'Water record' : 'Waste record'}</DialogTitle></DialogHeader>
        <p className="text-sm text-stone-600">{row.extracted_item}</p>
        <EnvFields env={env} onChange={setEnv} />
        <Button disabled={busy} onClick={save} data-testid="ocr-env-save">{busy ? 'Saving...' : 'Save'}</Button>
      </DialogContent>
    </Dialog>
  );
};
