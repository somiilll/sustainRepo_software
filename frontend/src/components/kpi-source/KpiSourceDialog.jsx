import React, { useState } from 'react';
import { Database, PenLine } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { Button } from '../ui/button';

const CHOICES = [
  { value: 'kpi', label: 'Use KPI response', hint: 'Nobody is assigned. The ESG KPI fills this answer.', icon: Database },
  { value: 'overwrite', label: 'Overwrite', hint: 'Assign it. The approved response replaces the KPI data.', icon: PenLine },
];

export default function KpiSourceDialog({ items, onConfirm, onCancel }) {
  const [decisions, setDecisions] = useState(() => Object.fromEntries(items.map((i) => [i.question_key, 'kpi'])));
  const setAll = (value) => setDecisions(Object.fromEntries(items.map((i) => [i.question_key, value])));

  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="max-w-xl" data-testid="kpi-source-dialog">
        <DialogHeader>
          <DialogTitle>Some answers are filled by ESG KPIs</DialogTitle>
          <DialogDescription>Choose for each question: keep the KPI response (it is not assigned) or overwrite it with a manual response.</DialogDescription>
        </DialogHeader>
        <div className="flex gap-2">
          {CHOICES.map((c) => <Button key={c.value} type="button" variant="outline" size="sm" onClick={() => setAll(c.value)} data-testid={`kpi-source-all-${c.value}`}>{c.label} for all</Button>)}
        </div>
        <ul className="max-h-72 space-y-2 overflow-y-auto" data-testid="kpi-source-list">
          {items.map((item) => (
            <li key={item.question_key} className="rounded-lg border border-stone-200 p-3" data-testid={`kpi-source-item-${item.question_key}`}>
              <p className="text-sm font-medium text-stone-900">{item.label || item.question_key}</p>
              <p className="mb-2 text-xs text-stone-500">Filled by ESG KPI - {item.categories.join(', ')}</p>
              <div className="flex gap-2">
                {CHOICES.map(({ value, label, icon: Icon }) => (
                  <button key={value} type="button" onClick={() => setDecisions((d) => ({ ...d, [item.question_key]: value }))}
                          className={`flex flex-1 items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${decisions[item.question_key] === value ? 'border-stone-900 bg-stone-900 text-white' : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'}`}
                          data-testid={`kpi-source-choice-${item.question_key}-${value}`}>
                    <Icon className="h-3.5 w-3.5" />{label}
                  </button>
                ))}
              </div>
            </li>
          ))}
        </ul>
        <DialogFooter>
          <Button variant="outline" onClick={onCancel} data-testid="kpi-source-cancel">Cancel</Button>
          <Button onClick={() => onConfirm(decisions)} data-testid="kpi-source-confirm">Continue</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
