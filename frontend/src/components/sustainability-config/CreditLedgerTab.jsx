import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { Download } from 'lucide-react';
import { toast } from 'sonner';
import { Card } from '../ui/card';
import { CreditEntryForm } from './CreditEntryForm';
import { downloadSecureFile } from '../../lib/secureFileAccess';

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;
const fmt = (n) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const day = (ts) => new Date(ts * 1000).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

const Figure = ({ id, label, value }) => (
  <div className="border border-stone-200 bg-white p-4" data-testid={`credit-ledger-${id}`}>
    <div className="text-xs text-stone-500">{label}</div>
    <div className="text-2xl font-semibold tabular-nums text-stone-900">{fmt(value)}</div>
  </div>
);

export function CreditLedgerTab({ orgId, orgName, token }) {
  const [ledger, setLedger] = useState(null);

  const load = useCallback(async () => {
    try {
      const res = await axios.get(`${API}/sustainability-config/credits?org_id=${orgId}`, { headers: { Authorization: `Bearer ${token}` } });
      setLedger(res.data);
    } catch { toast.error('Failed to load the credit ledger'); }
  }, [orgId, token]);

  useEffect(() => { load(); }, [load]);

  const download = (id) => downloadSecureFile(id).catch(() => toast.error('Could not download the invoice'));

  if (!ledger) return <div className="h-40 animate-pulse bg-stone-100" />;

  return (
    <Card className="space-y-5 p-6" data-testid="credit-ledger-tab">
      <div className="grid gap-3 sm:grid-cols-3">
        <Figure id="balance" label="Credits left" value={ledger.balance} />
        <Figure id="added" label="Total added" value={ledger.added} />
        <Figure id="used" label="Total used" value={ledger.used} />
      </div>
      <CreditEntryForm orgId={orgId} orgName={orgName} token={token} onAdded={setLedger} />
      {ledger.entries.length === 0 ? (
        <p className="text-sm text-stone-500" data-testid="credit-ledger-empty">No entries yet. If you add none, this organisation gets {fmt(ledger.trial_credits)} trial credits at first use.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm" data-testid="credit-ledger-table">
            <thead className="border-b border-stone-200 text-xs text-stone-500">
              <tr><th className="py-2 pr-3">Date</th><th className="pr-3 text-right">Credits</th><th className="pr-3">Note</th><th className="pr-3">Added by</th><th>Invoice</th></tr>
            </thead>
            <tbody>
              {ledger.entries.map((e, i) => (
                <tr key={`${e.ts}-${i}`} className="border-b border-stone-100" data-testid={`credit-ledger-entry-${i}`}>
                  <td className="py-2 pr-3">{day(e.ts)}</td>
                  <td className="pr-3 text-right font-medium tabular-nums text-emerald-700">+{fmt(e.credits)}</td>
                  <td className="pr-3">{e.note || '-'}</td>
                  <td className="pr-3">{e.added_by || 'System'}</td>
                  <td>{e.invoice_file_id
                    ? <button type="button" onClick={() => download(e.invoice_file_id)} className="inline-flex items-center gap-1 text-emerald-700 hover:underline" data-testid={`credit-ledger-invoice-${i}`}><Download className="h-3.5 w-3.5" />{e.invoice_name || 'Invoice'}</button>
                    : '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
