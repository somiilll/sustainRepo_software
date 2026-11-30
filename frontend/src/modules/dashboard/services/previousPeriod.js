/** Same period one month back (single month) or one year back, as on the GHG dashboard. */
export function previousRange(dateRange) {
  if (!dateRange?.from || !dateRange?.to) return null;
  const from = new Date(dateRange.from);
  const to = new Date(dateRange.to);
  const singleMonth = from.getFullYear() === to.getFullYear() && from.getMonth() === to.getMonth();
  const shift = (d) => {
    const copy = new Date(d);
    if (singleMonth) copy.setMonth(copy.getMonth() - 1);
    else copy.setFullYear(copy.getFullYear() - 1);
    return copy;
  };
  return { range: { from: shift(from), to: shift(to) }, label: singleMonth ? 'previous month' : 'previous year' };
}

export const pctChange = (current, previous) => (previous ? ((current - previous) / previous) * 100 : null);
