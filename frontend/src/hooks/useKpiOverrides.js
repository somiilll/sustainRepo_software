import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

/** Question keys an admin has answered manually although an ESG KPI can fill them. */
export default function useKpiOverrides({ framework, period, enabled, getAuthHeader }) {
  const [keys, setKeys] = useState(() => new Set());

  const refresh = useCallback(async () => {
    if (!enabled || !framework || !period) return setKeys(new Set());
    try {
      const { data } = await axios.get(`${API}/kpi-source/overrides`, { params: { framework, reporting_period: period }, headers: getAuthHeader() });
      setKeys(new Set(data.question_keys));
    } catch {
      setKeys(new Set());
    }
  }, [enabled, framework, period, getAuthHeader]);

  useEffect(() => { refresh(); }, [refresh]);
  return { overrides: keys, refresh };
}
