/**
 * BRSR Section A, group I: "Details of the listed entity" as a numbered table
 * (# / Question / Response / Status). Edit mode swaps the Response cell for inputs.
 */
import React from 'react';
import { AlertCircle } from 'lucide-react';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { RadioGroup, RadioGroupItem } from '../ui/radio-group';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';

const PILLS = {
  pending: ['Pending', 'bg-stone-100 text-stone-600 border-stone-200', 'bg-stone-500'],
  draft: ['Draft', 'bg-blue-50 text-blue-700 border-blue-200', 'bg-blue-500'],
  in_progress: ['In progress', 'bg-amber-50 text-amber-800 border-amber-200', 'bg-amber-500'],
  completed: ['Completed', 'bg-emerald-50 text-emerald-700 border-emerald-200', 'bg-emerald-600'],
  approved: ['Approved', 'bg-emerald-50 text-emerald-700 border-emerald-200', 'bg-emerald-600'],
  rejected: ['Rejected', 'bg-red-50 text-red-700 border-red-200', 'bg-red-500'],
  pending_approval: ['Completed, Awaiting Approval', 'bg-amber-50 text-amber-800 border-amber-200', 'bg-amber-500'],
};
const DONE = ['completed', 'approved', 'pending_approval'];
const COUNTRIES = ['India', 'United States', 'United Kingdom', 'Singapore', 'UAE', 'Other'];

export const StatusPill = ({ status, testId }) => {
  const [label, cls, dot] = PILLS[status] || PILLS.pending;
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium ${cls}`} data-testid={testId}>
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />{label}
    </span>
  );
};

const NotProvided = () => <span className="text-stone-400">Not provided</span>;

const Row = ({ n, label, questionKey, status, tags, history, children }) => (
  <div className="grid grid-cols-[2.5rem_minmax(0,1fr)] items-start gap-x-4 gap-y-2 border-b border-stone-100 px-5 py-4 last:border-b-0 md:grid-cols-[2.5rem_minmax(0,1.1fr)_minmax(0,1.6fr)_11rem_2rem] md:gap-x-6"
       data-testid={`group-i-row-${questionKey}`}>
    <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 bg-stone-50 text-xs font-semibold tabular-nums text-stone-600">{n}</span>
    <div className="flex min-w-0 flex-wrap items-center gap-2 pt-1">
      <span className="text-sm font-medium text-stone-900">{label}</span>{tags}
    </div>
    <div className="col-start-2 min-w-0 text-sm text-stone-900 md:col-start-auto md:pt-1">{children}</div>
    <div className="col-start-2 md:col-start-auto"><StatusPill status={status} testId={`group-i-status-${questionKey}`} /></div>
    <div className="col-start-2 justify-self-start md:col-start-auto md:justify-self-end">{history}</div>
  </div>
);

const joinAddress = (parts) => parts.filter(Boolean).join(', ');

const AddressView = ({ fields, requiredAll }) => {
  const missing = fields.filter((f) => !f.value);
  if (missing.length === fields.length) return <NotProvided />;
  if (requiredAll && missing.length) {
    return (
      <div className="space-y-3">
        <span className="inline-flex items-center gap-1.5 text-sm font-medium text-amber-700"><AlertCircle className="h-4 w-4" />{missing.length} required missing</span>
        <div className="grid grid-cols-2 gap-x-6 gap-y-3 lg:grid-cols-3">
          {fields.map((f) => (
            <div key={f.label}>
              <div className="text-xs text-stone-500">{f.label}{requiredAll && <span className="text-red-600"> *</span>}</div>
              <div className="text-sm">{f.value || <span className="text-stone-400">—</span>}</div>
            </div>
          ))}
        </div>
      </div>
    );
  }
  return <span>{joinAddress(fields.map((f) => f.value))}</span>;
};

const AddressEdit = ({ prefix, key_, formData, onChange, required, testPrefix }) => {
  const set = (field, value) => onChange(`${prefix}_${field}`, value, key_);
  const star = required ? ' *' : '';
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
      <div className="space-y-1.5 lg:col-span-3">
        <Label>Address{star}</Label>
        <Input value={formData[prefix === 'registered' ? 'registered_address' : 'corporate_address']} onChange={(e) => onChange(prefix === 'registered' ? 'registered_address' : 'corporate_address', e.target.value, key_)}
               placeholder="Enter street address, building, area" data-testid={`${testPrefix}-address`} />
      </div>
      <div className="space-y-1.5"><Label>City{star}</Label>
        <Input value={formData[`${prefix}_city`]} onChange={(e) => set('city', e.target.value)} placeholder="Enter city" data-testid={`${testPrefix}-city`} /></div>
      <div className="space-y-1.5"><Label>State{star}</Label>
        <Input value={formData[`${prefix}_state`]} onChange={(e) => set('state', e.target.value)} placeholder="Enter state" data-testid={`${testPrefix}-state`} /></div>
      <div className="space-y-1.5"><Label>Country{star}</Label>
        <Select value={formData[`${prefix}_country`]} onValueChange={(v) => set('country', v)}>
          <SelectTrigger data-testid={`${testPrefix}-country`}><SelectValue placeholder="Select country" /></SelectTrigger>
          <SelectContent>{COUNTRIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
        </Select></div>
      <div className="space-y-1.5"><Label>PIN Code{star}</Label>
        <Input value={formData[`${prefix}_pincode`]} onChange={(e) => set('pincode', e.target.value)} placeholder="6-digit PIN" maxLength={6} data-testid={`${testPrefix}-pincode`} /></div>
    </div>
  );
};

const RadioEdit = ({ value, options, onChange, idPrefix }) => (
  <RadioGroup value={value} onValueChange={onChange} className="space-y-2">
    {options.map(([val, id]) => (
      <div key={val} className="flex items-center space-x-2">
        <RadioGroupItem value={val} id={`${idPrefix}-${id}`} />
        <Label htmlFor={`${idPrefix}-${id}`} className="cursor-pointer font-normal">{val}</Label>
      </div>
    ))}
  </RadioGroup>
);

export default function BRSRGroupI({ keys, formData, onChange, editing, canSee, canEdit, statusOf, tagsOf, historyOf, editBar }) {
  const status = statusOf;
  const done = keys.filter((k) => DONE.includes(status(k))).length;
  const started = keys.some((k) => status(k) !== 'pending');
  const groupStatus = done === keys.length ? 'completed' : started ? 'in_progress' : 'pending';
  const edit = (k) => editing && canEdit(k);
  const text = (k, field, testId, placeholder, extra = {}) => edit(k)
    ? <Input value={formData[field]} onChange={(e) => onChange(field, e.target.value, k)} placeholder={placeholder} data-testid={testId} {...extra} />
    : (formData[field] ? <span>{formData[field]}</span> : <NotProvided />);

  const rows = [
    ['brsr_a_cin', 1, 'Corporate Identity Number (CIN)', () => text('brsr_a_cin', 'cin', 'brsr-cin', 'Enter CIN')],
    ['brsr_a_entity_name', 2, 'Name of the listed entity', () => text('brsr_a_entity_name', 'listed_entity_name', 'brsr-listed-entity-name', 'Enter entity name')],
    ['brsr_a_year_of_incorporation', 3, 'Year of incorporation', () => edit('brsr_a_year_of_incorporation')
      ? <Input type="number" value={formData.year_of_incorporation} onChange={(e) => onChange('year_of_incorporation', parseInt(e.target.value, 10) || 0, 'brsr_a_year_of_incorporation')} placeholder="YYYY" min="1800" max="2100" data-testid="brsr-year-of-incorporation" />
      : (formData.year_of_incorporation ? <span>{formData.year_of_incorporation}</span> : <NotProvided />)],
    ['brsr_a_registered_address', 4, 'Registered office address', () => edit('brsr_a_registered_address')
      ? <AddressEdit prefix="registered" key_="brsr_a_registered_address" formData={formData} onChange={onChange} required testPrefix="brsr-registered" />
      : <AddressView requiredAll fields={[
        { label: 'Address', value: formData.registered_address }, { label: 'City', value: formData.registered_city }, { label: 'State', value: formData.registered_state },
        { label: 'Country', value: formData.registered_country }, { label: 'PIN code', value: formData.registered_pincode }]} />],
    ['brsr_a_corporate_address', 5, 'Corporate address', () => edit('brsr_a_corporate_address')
      ? <AddressEdit prefix="corporate" key_="brsr_a_corporate_address" formData={formData} onChange={onChange} testPrefix="brsr-corporate" />
      : <AddressView fields={[
        { label: 'Address', value: formData.corporate_address }, { label: 'City', value: formData.corporate_city }, { label: 'State', value: formData.corporate_state },
        { label: 'Country', value: formData.corporate_country }, { label: 'PIN code', value: formData.corporate_pincode }]} />],
    ['brsr_a_email', 6, 'E-mail', () => text('brsr_a_email', 'email', 'brsr-email', 'Enter email', { type: 'email' })],
    ['brsr_a_telephone', 7, 'Telephone', () => text('brsr_a_telephone', 'telephone', 'brsr-telephone', 'Enter telephone')],
    ['brsr_a_website', 8, 'Website', () => text('brsr_a_website', 'website', 'brsr-website', 'https://example.com')],
    ['brsr_a_stock_exchange', 9, 'Stock exchange(s) where shares are listed', () => edit('brsr_a_stock_exchange')
      ? <RadioEdit value={formData.stock_exchange} onChange={(v) => onChange('stock_exchange', v, 'brsr_a_stock_exchange')} idPrefix="stock" options={[['BSE', 'bse'], ['NSE', 'nse'], ['Both NSE & BSE', 'both']]} />
      : (formData.stock_exchange ? <span>{formData.stock_exchange}</span> : <NotProvided />)],
    ['brsr_a_paid_up_capital', 10, 'Paid-up capital (INR)', () => edit('brsr_a_paid_up_capital')
      ? <Input type="number" value={formData.paid_up_capital} onChange={(e) => onChange('paid_up_capital', parseFloat(e.target.value) || 0, 'brsr_a_paid_up_capital')} placeholder="Enter amount" min="0" data-testid="brsr-paid-up-capital" />
      : (formData.paid_up_capital ? <span>{`₹${Number(formData.paid_up_capital).toLocaleString()}`}</span> : <NotProvided />)],
    ['brsr_a_contact_person', 11, 'BRSR report contact person', () => edit('brsr_a_contact_person')
      ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="space-y-1.5"><Label>Name *</Label><Input value={formData.brsr_contact_name} onChange={(e) => onChange('brsr_contact_name', e.target.value, 'brsr_a_contact_person')} placeholder="Enter full name" data-testid="brsr-contact-name" /></div>
          <div className="space-y-1.5"><Label>Telephone *</Label><Input value={formData.brsr_contact_telephone} onChange={(e) => onChange('brsr_contact_telephone', e.target.value, 'brsr_a_contact_person')} placeholder="+91 XXXXXXXXXX" data-testid="brsr-contact-telephone" /></div>
          <div className="space-y-1.5"><Label>Email *</Label><Input type="email" value={formData.brsr_contact_email} onChange={(e) => onChange('brsr_contact_email', e.target.value, 'brsr_a_contact_person')} placeholder="email@company.com" data-testid="brsr-contact-email" /></div>
        </div>
      )
      : (formData.brsr_contact_name || formData.brsr_contact_telephone || formData.brsr_contact_email
        ? <span>{joinAddress([formData.brsr_contact_name, formData.brsr_contact_telephone, formData.brsr_contact_email])}</span> : <NotProvided />)],
    ['brsr_a_reporting_boundary', 12, 'Reporting boundary', () => edit('brsr_a_reporting_boundary')
      ? <RadioEdit value={formData.reporting_boundary} onChange={(v) => onChange('reporting_boundary', v, 'brsr_a_reporting_boundary')} idPrefix="boundary" options={[['Standalone', 'standalone'], ['Consolidated', 'consolidated']]} />
      : (formData.reporting_boundary ? <span>{formData.reporting_boundary}</span> : <NotProvided />)],
    ['brsr_a_assurance_provider', 13, 'Name of assurance provider', () => text('brsr_a_assurance_provider', 'assurance_provider', 'brsr-assurance-provider', 'Enter provider name')],
    ['brsr_a_assurance_type', 14, 'Type of assurance obtained', () => text('brsr_a_assurance_type', 'assurance_type', 'brsr-assurance-type', 'Enter assurance type')],
  ].filter(([k]) => canSee(k));

  return (
    <div id="brsr-group-I" className="scroll-mt-24 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm" data-testid="section-a-group-I">
      <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
        <div className="flex items-center gap-4">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-sm font-semibold text-white">I</span>
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h4 className="text-lg font-semibold text-stone-900">Details of the listed entity</h4>
              <StatusPill status={groupStatus} testId="group-i-status" />
            </div>
            <div className="mt-1.5 flex items-center gap-3 text-sm text-stone-500">
              <span className="h-1.5 w-32 overflow-hidden rounded-full bg-stone-200"><span className="block h-full rounded-full bg-emerald-600" style={{ width: `${(done / keys.length) * 100}%` }} /></span>
              <span data-testid="group-i-progress">{done} of {keys.length} questions completed</span>
            </div>
          </div>
        </div>
        {editBar}
      </div>
      <div className="hidden grid-cols-[2.5rem_minmax(0,1.1fr)_minmax(0,1.6fr)_11rem_2rem] gap-x-6 border-y border-stone-200 bg-stone-50 px-5 py-3 text-[11px] font-semibold uppercase tracking-wider text-stone-500 md:grid">
        <span>#</span><span>Question</span><span>Response</span><span>Status</span><span />
      </div>
      {rows.map(([key, n, label, render]) => (
        <Row key={key} n={n} label={label} questionKey={key} status={status(key)} tags={tagsOf(key)} history={historyOf(key)}>{render()}</Row>
      ))}
    </div>
  );
}
