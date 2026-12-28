import React, { useCallback, useEffect, useState } from 'react';
import CategoryFieldsForm from '../../components/CategoryFieldsForm';
import { errText } from './api';

const STREAMS = ['withdrawal', 'discharge', 'consumption', 'recycled'];

/** The fields of Environment > Water for the chosen subcategory, filled from the line. `onChange` receives an updater. */
export const WaterForm = ({ row, jobOf, api, env, onChange }) => {
  const [categories, setCategories] = useState(null);
  const [error, setError] = useState('');
  const rowId = row._rid || row.row_id;
  const stream = env.stream;

  useEffect(() => {
    api.environmentCategories().then((all) => setCategories(all.filter((c) => c.category === 'Water')))
      .catch((e) => setError(errText(e, 'Could not load the water fields')));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!stream || env.values) return undefined;
    let dead = false;
    api.waterFields(jobOf(row), rowId, stream).then((r) => { if (!dead) onChange((prev) => (prev.stream === stream ? { ...prev, values: r.values } : prev)); })
      .catch((e) => { if (!dead) setError(errText(e, 'Could not fill the water fields')); });
    return () => { dead = true; };
  }, [stream, !env.values]); // eslint-disable-line react-hooks/exhaustive-deps

  const setValues = useCallback((update) => onChange((prev) => ({ ...prev, values: update(prev.values || {}) })), [onChange]);
  const category = categories?.find((c) => [c.category_code, c.subcategory?.toLowerCase()].includes(stream));

  return (
    <>
      <label className="block text-sm"><span className="mb-1 block text-xs font-medium text-stone-600">Subcategory</span>
        <select className="w-full rounded-md border border-stone-300 bg-white px-2 py-1.5 text-sm" value={stream || ''}
          onChange={(e) => onChange(() => ({ kind: 'water', stream: e.target.value }))} data-testid="ocr-env-field-stream">
          {!stream && <option value="">Select subcategory</option>}
          {STREAMS.map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}
        </select>
      </label>
      <div className="min-w-0 space-y-3 sm:col-span-2" data-testid="ocr-water-form">
        {error && <p className="text-sm text-rose-700" data-testid="ocr-water-error">{error}</p>}
        {stream && categories && !category && <p className="text-sm text-rose-700" data-testid="ocr-water-unavailable">This water subcategory is not enabled for your organisation.</p>}
        {category && env.values && (
          <CategoryFieldsForm key={stream} subcategory={category.subcategory} fields={category.fields} values={env.values} onChange={setValues} testIdPrefix="ocr-water-field" />
        )}
      </div>
    </>
  );
};
