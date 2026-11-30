import { useEffect, useState } from 'react';
import axios from 'axios';

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

/** Active GHG targets with progress, shaped for the PDF export; empty on error. */
export function useGhgTargets(getAuthHeader) {
  const [targets, setTargets] = useState([]);
  useEffect(() => {
    let cancelled = false;
    axios.get(`${API}/esg-targets/with-progress?section=environment&category=GHG Emissions&status=active`, { headers: getAuthHeader() })
      .then((res) => {
        if (cancelled) return;
        setTargets((res.data || []).map((t) => ({
          id: t.id,
          name: t.target_name || t.name || t.kpi_name || t.subcategory || 'Untitled target',
          kpi_id: t.kpi_id,
          category: t.category,
          subcategory: t.subcategory,
          _progressPct: t.progress_percentage,
          actualValue: t.actual_value,
          targetValue: t.target_value,
          goalType: t.goal_type,
          unit: t.unit,
          reportingPeriod: t.reporting_period,
        })));
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [getAuthHeader]);
  return targets;
}
