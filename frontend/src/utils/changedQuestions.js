/** Keys of the questions a section save must send: edited ones, plus drafts being submitted as completed. */
export const changedQuestionKeys = ({ keys, current, baseline, statuses, status, canEdit }) => keys.filter((key) => {
  if (!(key in current) || !canEdit(key)) return false;
  const submittingDraft = status === 'completed' && statuses[key]?.status === 'draft';
  return submittingDraft || JSON.stringify(current[key]) !== baseline[key];
});

export const snapshotResponses = (responses) => Object.fromEntries(
  Object.entries(responses).map(([key, value]) => [key, JSON.stringify(value)]),
);
