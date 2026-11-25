// Data-entry rules: numbers are never negative and percentages never exceed 100.
const BLOCKED_KEYS = ['-', '+', 'e', 'E'];

export const isAllowedNumber = (raw, max) => {
  if (raw === '' || raw == null) return true;
  const n = Number(raw);
  if (Number.isNaN(n)) return false;
  return n >= 0 && (max == null || n <= max);
};

export const blockInvalidKeys = (e) => {
  if (BLOCKED_KEYS.includes(e.key)) e.preventDefault();
};

export const isPercentField = (field) => {
  if (!field) return false;
  const text = `${field.label || ''} ${field.field_key || field.field_code || field.key || ''}`;
  return Boolean(field.percent) || field.unit === '%' || field.response_type === 'percentage'
    || field.validation?.max === 100 || /%|percent|pct/i.test(text);
};

// Spread on a numeric <Input>: adds min/max, blocks '-' typing and drops pasted/typed invalid values.
export const numberGuard = (onChange, { max } = {}) => ({
  min: 0,
  ...(max != null ? { max } : {}),
  onKeyDown: blockInvalidKeys,
  onChange: (e) => { if (isAllowedNumber(e.target.value, max)) onChange(e); },
});
