// One problem is written once on a line: the most specific message wins.
const NO_VALUE = 'A quantity or value is missing, so it cannot be calculated';
const NO_PERIOD = 'No period found';
const CANNOT_CALCULATE = ['cannot_calculate', 'needs_quantity'];
// Wordings of the same unit problem, most specific first.
const UNIT_PROBLEMS = [/needs the tanker volume/, /is a count\b/, /has no unit/, /does not fit/, /^Unit missing/];
// Messages that differ only in the quoted value are listed together.
const SAME_BUT_VALUE = /^(Two values for .+ in this row \(|Could not confirm what |Currency not stated for |Unit assumed as '[^']+' for |)('[^']*')(\).*| means.*| - confirm it| read as .+)$/;

const distinct = (checks) => checks.filter((c, i) => checks.findIndex((x) => x.message === c.message) === i);

const listed = (values) => (values.length > 4 ? `${values.slice(0, 3).join(', ')} and ${values.length - 3} more` : values.join(', '));

const merged = (checks) => {
  const groups = new Map();
  checks.forEach((check) => {
    const [, head, value, tail] = check.message.match(SAME_BUT_VALUE) || [];
    const key = value ? `${head}|${tail}` : check.message;
    const group = groups.get(key) || { check, head, tail, values: [] };
    if (value) group.values.push(value);
    groups.set(key, group);
  });
  return [...groups.values()].map(({ check, head, tail, values }) => (values.length > 1 ? { ...check, message: `${head}${listed(values)}${tail}` } : check));
};

export const lineMessages = (row, summary) => {
  const all = distinct((row.checks || []).filter((c) => c.level !== 'info'));
  const has = (...codes) => all.some((c) => codes.includes(c.code));
  const rank = (c) => UNIT_PROBLEMS.findIndex((p) => p.test(c.message));
  const unitCause = all.filter((c) => rank(c) >= 0)
    .sort((a, b) => CANNOT_CALCULATE.includes(a.code) - CANNOT_CALCULATE.includes(b.code) || rank(a) - rank(b))[0];
  const unitProblem = Boolean(unitCause);
  const badDate = has('bad_date', 'future_date');

  const checks = merged(all.filter((c) => {
    if (rank(c) >= 0) return c === unitCause;
    if (CANNOT_CALCULATE.includes(c.code)) return !unitProblem && !has('environment_unit', 'environment_detail');
    if (c.code === 'environment_unit') return !unitProblem;
    if (c.code === 'no_period') return !badDate;
    if (c.code === 'future_period') return !has('future_date');
    return true;
  }));

  const explained = {
    [NO_VALUE]: unitProblem || has(...CANNOT_CALCULATE, 'environment_unit') || (has('environment_detail') && row.quantity != null),
    [NO_PERIOD]: badDate || has('no_period'),
  };
  const repeated = explained[summary] || all.some((c) => c.message === summary);
  return { summary: repeated ? null : summary, checks };
};
