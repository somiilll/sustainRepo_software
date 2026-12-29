import React, { useRef, useState } from 'react';
import axios from 'axios';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

export function CreditEntryForm({ orgId, orgName, token, onAdded }) {
  const [credits, setCredits] = useState('');
  const [note, setNote] = useState('');
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const fileInput = useRef(null);
  const uploaded = useRef(null);      // a second try does not upload the same invoice again
  const headers = { Authorization: `Bearer ${token}` };

  const uploadInvoice = async () => {
    if (!file) return null;
    if (uploaded.current?.file !== file) {
      const body = new FormData();
      body.append('file', file);
      const res = await axios.post(`${API}/upload/evidence?bucket_type=superadmin&folder=credit-invoices`, body, { headers });
      uploaded.current = { file, id: res.data.file_id };
    }
    return uploaded.current.id;
  };

  const submit = async (event) => {
    event.preventDefault();
    const amount = Number(credits);
    if (!(amount > 0 && amount <= 1000000)) { toast.error('Enter credits between 1 and 10,00,000'); return; }
    if (!window.confirm(`Add ${amount.toLocaleString('en-IN')} credits to ${orgName}?`)) return;
    setBusy(true);
    try {
      const invoiceId = await uploadInvoice();
      const res = await axios.post(`${API}/sustainability-config/credits?org_id=${orgId}`, { credits: amount, note, invoice_file_id: invoiceId }, { headers });
      onAdded(res.data);
      setCredits(''); setNote(''); setFile(null);
      if (fileInput.current) fileInput.current.value = '';
      toast.success('Credits added');
    } catch (e) {
      const detail = e.response?.data?.detail;
      toast.error(typeof detail === 'string' ? detail : 'Could not add the credits');
    }
    setBusy(false);
  };

  return (
    <form onSubmit={submit} className="grid items-end gap-3 border border-stone-200 bg-stone-50 p-4 md:grid-cols-[10rem_1fr_1fr_auto]" data-testid="credit-entry-form">
      <div>
        <Label htmlFor="credit-amount" className="text-xs text-stone-600">Credits to add</Label>
        <Input id="credit-amount" type="number" min="1" step="any" required value={credits} onChange={(e) => setCredits(e.target.value)} className="mt-1 bg-white" data-testid="credit-entry-amount" />
      </div>
      <div>
        <Label htmlFor="credit-note" className="text-xs text-stone-600">Note (the organisation can see it)</Label>
        <Input id="credit-note" maxLength={200} placeholder="e.g. invoice number" value={note} onChange={(e) => setNote(e.target.value)} className="mt-1 bg-white" data-testid="credit-entry-note" />
      </div>
      <div>
        <Label htmlFor="credit-invoice" className="text-xs text-stone-600">Invoice (optional, up to 5 MB)</Label>
        <Input id="credit-invoice" ref={fileInput} type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.xlsx,.xls,.csv,.doc,.docx" onChange={(e) => setFile(e.target.files[0] || null)} className="mt-1 bg-white" data-testid="credit-entry-invoice" />
      </div>
      <Button type="submit" disabled={busy} data-testid="credit-entry-submit"><Plus className="mr-1 h-4 w-4" />{busy ? 'Adding...' : 'Add credits'}</Button>
    </form>
  );
}
