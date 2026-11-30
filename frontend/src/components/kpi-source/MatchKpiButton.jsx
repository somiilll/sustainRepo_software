import React, { useState } from 'react';
import { GitCompare } from 'lucide-react';
import { Button } from '../ui/button';
import KpiCompareDialog from './KpiCompareDialog';

/** Admin-only: shows for a manually answered question that an ESG KPI can also fill. */
export default function MatchKpiButton({ framework, questionKey, label, period, overrides, getAuthHeader, onResolved }) {
  const [open, setOpen] = useState(false);
  if (!overrides?.has(questionKey)) return null;
  return (
    <>
      <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={() => setOpen(true)} data-testid={`match-kpi-${questionKey}`}>
        <GitCompare className="mr-1 h-3.5 w-3.5" />Match with KPI data
      </Button>
      {open && <KpiCompareDialog {...{ framework, questionKey, label, period, getAuthHeader }} onClose={() => setOpen(false)} onResolved={onResolved} />}
    </>
  );
}
