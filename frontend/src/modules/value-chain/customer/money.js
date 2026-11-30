/** Money formatting in the customer's currency. */
const num = (n, d) => Number(n).toLocaleString(undefined, {
  maximumFractionDigits: d,
  minimumFractionDigits: 0
});
export function money(currency) {
  const f = (n, d) => {
    try {
      return n.toLocaleString(undefined, {
        style: "currency",
        currency,
        maximumFractionDigits: d,
        minimumFractionDigits: d
      });
    } catch {
      return `${currency} ${num(n, d)}`;
    }
  };
  const short = n => Math.abs(n) >= 1e6 ? `${f(n / 1e6, 2)}M` : Math.abs(n) >= 1e4 ? `${f(n / 1e3, 0)}k` : f(n, 0);
  return {
    unit: n => f(n, 2),
    big: short,
    signed: n => `${n > 0 ? "+" : n < 0 ? "−" : ""}${short(Math.abs(n))}`
  };
}