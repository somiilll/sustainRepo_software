import React, { useCallback, useState } from 'react';
import axios from 'axios';
import KpiSourceDialog from '../components/kpi-source/KpiSourceDialog';

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

/** Asks the admin, before assigning, how each ESG KPI-fed question should be filled. */
export default function useKpiDecisions(getAuthHeader) {
  const [pending, setPending] = useState(null);

  const resolveKpiDecisions = useCallback(async ({ framework, questionKeys = [], sectionId, period }) => {
    const body = { framework, question_keys: questionKeys, section_id: sectionId, reporting_period: period };
    const response = await fetchCheck(body, getAuthHeader);
    const fed = response.filter((q) => q.mode === 'kpi');
    if (fed.length === 0) return { cancelled: false, decisions: {} };
    return new Promise((resolve) => setPending({ items: fed, resolve }));
  }, [getAuthHeader]);

  const close = (result) => { pending?.resolve(result); setPending(null); };
  const dialog = pending ? React.createElement(KpiSourceDialog, {
    items: pending.items,
    onConfirm: (decisions) => close({ cancelled: false, decisions }),
    onCancel: () => close({ cancelled: true, decisions: {} }),
  }) : null;

  return [resolveKpiDecisions, dialog];
}

const fetchCheck = async (body, getAuthHeader) => {
  const { data } = await axios.post(`${API}/kpi-source/check`, body, { headers: getAuthHeader() });
  return data.questions || [];
};
