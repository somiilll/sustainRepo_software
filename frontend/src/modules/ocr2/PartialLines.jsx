import React, { useCallback, useEffect, useState } from 'react';
import { Button } from '../../components/ui/button';
import { errText } from './api';

/** Lines of a running job, read only: they can be reviewed and changed when the job is complete. */
export const PartialLines = ({ api, jobId }) => {
  const [page, setPage] = useState(0);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(() => api.partial(jobId, page)
    .then((d) => { setData(d); setError(''); })
    .catch((e) => setError(errText(e, 'Could not load the lines'))), [api, jobId, page]);

  useEffect(() => { load(); const t = setInterval(load, 5000); return () => clearInterval(t); }, [load]);

  if (error) return <p className="mt-3 text-sm text-rose-700" data-testid={`ocr-partial-error-${jobId}`}>{error}</p>;
  if (!data) return <p className="mt-3 text-sm text-stone-500">Loading lines...</p>;
  if (!data.total) return <p className="mt-3 text-sm text-stone-500" data-testid={`ocr-partial-empty-${jobId}`}>No lines yet. The first lines show when the first part is complete.</p>;

  return (
    <div className="mt-3 rounded-lg border border-stone-200" data-testid={`ocr-partial-${jobId}`}>
      <p className="border-b border-stone-200 px-3 py-2 text-xs text-stone-600" data-testid={`ocr-partial-total-${jobId}`}>{data.total} lines classified so far. This is a preview: you can review and change them when the extraction is complete.</p>
      <div className="max-h-80 overflow-auto">
        <table className="w-full text-left text-xs">
          <thead className="sticky top-0 bg-stone-50 text-stone-500">
            <tr><th className="px-3 py-1.5">Line</th><th className="px-3 py-1.5">Quantity</th><th className="px-3 py-1.5">Amount</th><th className="px-3 py-1.5">Classification</th></tr>
          </thead>
          <tbody>
            {data.rows.map((r, i) => (
              <tr key={`${data.page}-${i}`} className="border-t border-stone-100 align-top" data-testid={`ocr-partial-row-${i}`}>
                <td className="px-3 py-1.5 text-stone-900">{r.item}<div className="text-stone-400">{r.file}{r.row ? ` · row ${r.row}` : ''}</div></td>
                <td className="whitespace-nowrap px-3 py-1.5">{r.quantity ?? '-'} {r.unit}</td>
                <td className="whitespace-nowrap px-3 py-1.5">{r.amount != null ? `${r.currency || ''} ${r.amount}` : '-'}</td>
                <td className="px-3 py-1.5">{r.classification}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data.pages > 1 && (
        <div className="flex items-center justify-end gap-2 border-t border-stone-200 px-3 py-2 text-xs text-stone-600">
          <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage(page - 1)} data-testid={`ocr-partial-prev-${jobId}`}>Previous</Button>
          <span data-testid={`ocr-partial-page-${jobId}`}>Page {data.page + 1} of {data.pages}</span>
          <Button variant="outline" size="sm" disabled={page + 1 >= data.pages} onClick={() => setPage(page + 1)} data-testid={`ocr-partial-next-${jobId}`}>Next</Button>
        </div>
      )}
    </div>
  );
};
