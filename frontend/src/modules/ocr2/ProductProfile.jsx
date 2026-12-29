import React from 'react';
import { fmtDate } from './utils';

const ATTRIBUTES = [['product', 'Identity'], ['family', 'Family'], ['material_detail', 'Grade / composition'], ['material', 'Material'],
  ['form', 'Form'], ['process', 'Process'], ['dimensions', 'Dimensions'], ['application', 'Application'], ['qualifier', 'Qualifier']];
const PART_ATTRIBUTES = [['component_type', 'Component type'], ['parent_equipment', 'Parent equipment'], ['component_function', 'Component function']];
const SOURCE_TEXT = { explicit: 'Stated in line', description: 'Inferred from description', hsn: 'Inferred from HSN',
  company_context: 'Inferred from company', unknown: 'Unknown' };

const Fact = ({ id, label, value, source }) => (
  <li className="flex flex-wrap items-baseline gap-x-2" data-testid={`ocr-why-product-${id}`}>
    <span className="text-stone-500">{label}:</span>
    <span>{String(value).replace(/_/g, ' ')}</span>
    {source && <span className={`text-xs ${source === 'explicit' ? 'text-emerald-700' : 'text-amber-700'}`}>{SOURCE_TEXT[source]}</span>}
  </li>
);

const known = (value) => value && !['unknown', 'not_applicable'].includes(value);

export const ProductProfile = ({ product }) => {
  const isPart = product.is_component === 'yes';
  return (
    <ul className="space-y-1" data-testid="ocr-why-product">
      {ATTRIBUTES.filter(([key]) => known(product[key])).map(([key, label]) => (
        <Fact key={key} id={key} label={label} value={product[key]} source={product.sources?.[key]} />
      ))}
      {known(product.is_component) && <Fact id="is_component" label="Component or part" value={isPart ? 'Yes' : 'No'} />}
      {isPart && PART_ATTRIBUTES.map(([key, label]) => (
        <Fact key={key} id={key} label={label} value={product[key] || 'Unknown'} source={product.sources?.[key]} />
      ))}
      {isPart && <Fact id="component_confidence" label="Confidence" value={product.component_confidence} />}
    </ul>
  );
};

export const KnownAnswer = ({ mapping }) => (
  <span data-testid="ocr-why-known-answer">
    Confirmed for {mapping.scope === 'this vendor' ? 'this wording from this vendor' : mapping.scope}
    {mapping.confirmed_by ? ` by ${mapping.confirmed_by}` : ''}
    {mapping.confirmed_at ? ` · ${fmtDate(Date.parse(mapping.confirmed_at) / 1000)}` : ''}
  </span>
);
