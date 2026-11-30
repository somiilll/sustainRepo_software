import { useEffect, useState } from 'react';
import axios from 'axios';
import { format } from 'date-fns';

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

/** GET /dashboard/<path> for a month range and facility selection; returns {data, loading}. */
export function useDashboardApi(path, range, selectedFacilities, getAuthHeader) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!range?.from || !range?.to) return undefined;
    let cancelled = false;
    const facParam = selectedFacilities.length > 0 ? `&facility_ids=${selectedFacilities.join(',')}` : '';
    setLoading(true);
    axios.get(`${API}/dashboard/${path}?start_date=${format(range.from, 'yyyy-MM')}&end_date=${format(range.to, 'yyyy-MM')}${facParam}`, { headers: getAuthHeader() })
      .then((r) => r.data).catch(() => null)
      .then((d) => { if (!cancelled) { setData(d); setLoading(false); } });
    return () => { cancelled = true; };
  }, [path, range, selectedFacilities, getAuthHeader]);
  return { data, loading };
}
