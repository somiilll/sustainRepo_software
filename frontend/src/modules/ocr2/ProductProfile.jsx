import React from 'react';
import { fmtDate } from './utils';

const ATTRIBUTES = [['product', 'Identity'], ['family', 'Family'], ['material_detail', 'Grade / composition'], ['material', 'Material'],
  ['form', 'Form'], ['process', 'Process'], ['dimensions', 'Dimensions'], ['application', 'Application'], ['qualifier', 'Qualifier']];
const SOURCE_TEXT = { explicit: 'Stated in line', description: 'Inferred from description', hsn: 'Inferred from HSN',
  company_context: 'Inferred from company', unknown: 'Unknown' };

export const ProductProfile = ({ product }) => (
  <ul className="space-y-1" data-testid="ocr-why-product">
    {ATTRIBUTES.filter(([key]) => product[key] && !['unknown', 'not_applicable'].includes(product[key])).map(([key, label]) => (
      <li key={key} className="flex flex-wrap items-baseline gap-x-2" data-testid={`ocr-why-product-${key}`}>
        <span className="text-stone-500">{label}:</span>
        <span>{String(product[key]).replace(/_/g, ' ')}</span>
        {product.sources?.[key] && (
          <span className={`text-xs ${product.sources[key] === 'explicit' ? 'text-emerald-700' : 'text-amber-700'}`}>{SOURCE_TEXT[product.sources[key]]}</span>
        )}
      </li>
    ))}
  </ul>
);

export const KnownAnswer = ({ mapping }) => (
  <span data-testid="ocr-why-known-answer">
    Confirmed for {mapping.scope === 'this vendor' ? 'this wording from this vendor' : mapping.scope}
    {mapping.confirmed_by ? ` by ${mapping.confirmed_by}` : ''}
    {mapping.confirmed_at ? ` · ${fmtDate(Date.parse(mapping.confirmed_at) / 1000)}` : ''}
  </span>
);
