import React, { useCallback, useEffect, useState } from 'react';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '../ui/alert-dialog';
import { registerKpiOverrideHost } from '../../lib/kpiOverride';

export default function KpiOverrideHost() {
  const [pending, setPending] = useState(null);

  const open = useCallback((info) => new Promise((resolve) => setPending({ info, resolve })), []);
  useEffect(() => registerKpiOverrideHost(open), [open]);

  const settle = (answer) => { pending?.resolve(answer); setPending(null); };
  const names = pending?.info?.categories?.join(', ') || 'ESG KPI';

  return (
    <AlertDialog open={!!pending} onOpenChange={(isOpen) => !isOpen && settle('cancel')}>
      <AlertDialogContent data-testid="kpi-override-dialog">
        <AlertDialogHeader>
          <AlertDialogTitle>Overwrite ESG KPI data?</AlertDialogTitle>
          <AlertDialogDescription data-testid="kpi-override-description">
            This answer is filled from ESG KPI - {names}. If you save your own response, it replaces the KPI data for this reporting period and the KPI will no longer update it.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => settle('cancel')} data-testid="kpi-override-cancel">Cancel</AlertDialogCancel>
          <AlertDialogCancel onClick={() => settle(false)} data-testid="kpi-override-keep">Keep KPI data</AlertDialogCancel>
          <AlertDialogAction onClick={() => settle(true)} data-testid="kpi-override-confirm">Overwrite with my response</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
