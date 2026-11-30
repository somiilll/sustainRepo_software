/** One colour per status across the tracker: pending grey, in progress yellow, completed blue, awaiting approval purple, approved green, rejected/overdue red. */
export const STATUS_TONE = {
  pending: { label: 'Pending', pill: 'bg-stone-100 text-stone-600 border-stone-200', dot: 'bg-stone-400', bar: 'bg-stone-300', text: 'text-stone-600' },
  draft: { label: 'Draft', pill: 'bg-slate-100 text-slate-600 border-slate-200', dot: 'bg-slate-400', bar: 'bg-slate-300', text: 'text-slate-600' },
  in_progress: { label: 'In progress', pill: 'bg-amber-50 text-amber-700 border-amber-200', dot: 'bg-amber-500', bar: 'bg-amber-400', text: 'text-amber-700' },
  completed: { label: 'Completed', pill: 'bg-blue-50 text-blue-700 border-blue-200', dot: 'bg-blue-500', bar: 'bg-blue-500', text: 'text-blue-700' },
  pending_approval: { label: 'Completed, Awaiting Approval', pill: 'bg-purple-50 text-purple-700 border-purple-200', dot: 'bg-purple-500', bar: 'bg-purple-400', text: 'text-purple-700' },
  approved: { label: 'Approved', pill: 'bg-green-50 text-green-700 border-green-200', dot: 'bg-green-600', bar: 'bg-green-600', text: 'text-green-700' },
  rejected: { label: 'Rejected', pill: 'bg-red-50 text-red-700 border-red-200', dot: 'bg-red-500', bar: 'bg-red-400', text: 'text-red-700' },
  overdue: { label: 'Overdue', pill: 'bg-red-50 text-red-700 border-red-200', dot: 'bg-red-500', bar: 'bg-red-500', text: 'text-red-700' },
};
