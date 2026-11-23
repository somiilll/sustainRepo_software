/**
 * Expanded panel for a BRSR/GRI section: Questions / Assignment and approvers / Activity.
 * Data: GET /api/tracking/{domain}/frameworks/{framework}/sections/{section}/detail
 */
import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { Bell, Loader2, Pencil, UserPlus } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { ActivityTab, Empty, fmt, NotificationSettings } from './TrackerDetailPanel';
import { numberBrsrQuestions, isAssuranceNote } from '../../utils/brsrNumbering';

const API = process.env.REACT_APP_BACKEND_URL;

const Q_STATUS = {
  approved: ['Approved', 'bg-emerald-50 text-emerald-700 border-emerald-200'],
  completed: ['Completed', 'bg-emerald-50 text-emerald-700 border-emerald-200'],
  pending_approval: ['Completed, Awaiting Approval', 'bg-amber-50 text-amber-700 border-amber-200'],
  rejected: ['Rejected', 'bg-red-50 text-red-700 border-red-200'],
  overdue: ['Overdue', 'bg-red-50 text-red-700 border-red-200'],
  in_progress: ['In progress', 'bg-sky-50 text-sky-700 border-sky-200'],
  draft: ['Draft', 'bg-stone-100 text-stone-600 border-stone-200'],
  pending: ['Pending', 'bg-stone-100 text-stone-600 border-stone-200'],
};

const initial = (name) => (name || '?').slice(0, 1).toUpperCase();

const person = (u) => (
  <li key={u.id} className="flex items-center gap-2 text-sm">
    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-100 text-[11px] font-semibold text-emerald-700">{initial(u.name)}</span>
    <span className="text-stone-900">{u.name}</span><span className="text-xs text-stone-500">{u.email !== u.name ? u.email : ''}</span>
  </li>
);

const StatusPill = ({ status }) => {
  const [label, cls] = Q_STATUS[status] || Q_STATUS.pending;
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${cls}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />{label}
    </span>
  );
};

const KpiSourceTag = ({ source, testId }) => {
  const fromKpi = source.mode === 'kpi';
  return (
    <span className={`mt-1 inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${fromKpi ? 'border-sky-200 bg-sky-50 text-sky-700' : 'border-amber-200 bg-amber-50 text-amber-700'}`} data-testid={testId}>
      {fromKpi ? `From ESG KPI - ${source.categories.join(', ')}` : 'Manual, overrides KPI'}
    </span>
  );
};

const OwnerCell = ({ q, onAssign }) => {
  if (!q.owner) {
    return onAssign ? (
      <button type="button" onClick={onAssign} data-testid={`section-panel-owner-assign-${q.question_key}`}
              className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-stone-300 px-2.5 py-1 text-xs text-stone-500 transition-colors hover:border-emerald-400 hover:text-emerald-700">
        <UserPlus className="h-3 w-3" />Assign owner
      </button>
    ) : <span className="text-xs text-stone-400">Not assigned</span>;
  }
  return (
    <span className="flex min-w-0 items-center gap-2" data-testid={`section-panel-owner-${q.question_key}`}>
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-[11px] font-semibold text-emerald-700">{initial(q.owner.name)}</span>
      <span className="min-w-0 leading-tight">
        <span className="block truncate text-xs font-medium text-stone-900">{q.owner.name}</span>
        <span className="block text-[11px] text-stone-500">{fmt(q.updated_at || q.due_date || q.owner.since)}</span>
      </span>
    </span>
  );
};

const ApproverCell = ({ q }) => {
  if (!q.approvers.length) return <span className="text-xs text-stone-300" data-testid={`section-panel-approver-${q.question_key}`}>-</span>;
  const [first, ...rest] = q.approvers;
  return (
    <span className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-stone-200 bg-stone-50 py-0.5 pl-1 pr-2.5 text-xs text-stone-700"
          title={q.approvers.map((a) => a.name).join(' → ')} data-testid={`section-panel-approver-${q.question_key}`}>
      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-sky-100 text-[10px] font-semibold text-sky-700">{initial(first.name)}</span>
      <span className="truncate">{first.name}</span>{rest.length > 0 && <span className="text-stone-400">+{rest.length}</span>}
    </span>
  );
};

const GRID = 'grid-cols-[1.75rem_minmax(0,1fr)] md:grid-cols-[1.75rem_minmax(0,1fr)_10rem_9rem_8rem_5.5rem]';
const REMIND_BLOCKED = ['completed', 'approved'];

const IconButton = ({ title, onClick, disabled, testId, children }) => (
  <button type="button" title={title} aria-label={title} onClick={onClick} disabled={disabled} data-testid={testId}
          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-stone-200 text-stone-600 transition-colors hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-40">
    {children}
  </button>
);

const QuestionsHeader = () => (
  <li className={`sticky top-0 z-10 hidden gap-x-3 border-b border-stone-200 bg-white py-2 text-[11px] font-semibold uppercase tracking-wide text-stone-500 md:grid ${GRID}`} data-testid="section-panel-questions-header">
    <span>#</span><span>Question name</span><span>Status</span><span>Assignee</span><span>Approver</span><span className="text-right">Actions</span>
  </li>
);

const QuestionRow = ({ q, badge, name, onAssignQuestion, onRemindQuestion, remindingKey }) => (
  <li className={`grid items-center gap-x-3 gap-y-2 border-b border-stone-200 py-3 text-sm ${GRID}`}
      data-testid={`section-panel-question-${q.question_key}`}>
    <span className="flex h-6 min-w-6 items-center justify-center rounded-md border border-stone-200 bg-white px-1 text-xs font-semibold tabular-nums text-stone-600">{badge}</span>
    <span className="min-w-0">
      <span className="line-clamp-2 text-stone-900" title={name}>{name}</span>
      {q.kpi_source && <KpiSourceTag source={q.kpi_source} testId={`section-panel-kpi-source-${q.question_key}`} />}
    </span>
    <span className="col-start-2 md:col-start-auto"><StatusPill status={q.status} /></span>
    <span className="col-start-2 md:col-start-auto"><OwnerCell q={q} onAssign={onAssignQuestion && (() => onAssignQuestion(q))} /></span>
    <span className="col-start-2 md:col-start-auto"><ApproverCell q={q} /></span>
    <span className="col-start-2 flex items-center gap-1.5 justify-self-start md:col-start-auto md:justify-self-end">
      {onAssignQuestion && (
        <IconButton title={q.assigned ? 'Edit assignment' : 'Assign'} onClick={() => onAssignQuestion(q)} testId={`section-panel-assign-${q.question_key}`}>
          {q.assigned ? <Pencil className="h-3.5 w-3.5" /> : <UserPlus className="h-3.5 w-3.5" />}
        </IconButton>
      )}
      {onRemindQuestion && (
        <IconButton title="Send reminder" onClick={() => onRemindQuestion(q)} testId={`section-panel-remind-${q.question_key}`}
                    disabled={!q.assigned || REMIND_BLOCKED.includes(q.status) || remindingKey === q.question_key}>
          <Bell className="h-3.5 w-3.5" />
        </IconButton>
      )}
    </span>
  </li>
);

const NumberedQuestions = ({ items, ...rowProps }) => {
  const byKey = Object.fromEntries(items.map((q) => [q.question_key, q]));
  return numberBrsrQuestions(items.map((q) => q.question_key)).map((group) => (
    <React.Fragment key={group.title}>
      <li className="rounded-md bg-stone-100 py-1.5 text-center text-xs font-bold text-stone-800" data-testid={`section-panel-group-${group.title.split(' ')[0].toLowerCase()}`}>{group.title}</li>
      {group.items.map(({ key, number }) => (
        <QuestionRow key={key} q={byKey[key]} badge={number ?? '•'} {...rowProps}
                     name={isAssuranceNote({ question_key: key }) ? `Note: ${byKey[key].name}` : byKey[key].name} />
      ))}
    </React.Fragment>
  ));
};

const QuestionsTab = ({ items, numbered, ...rowProps }) => (
  <ul className="max-h-[26rem] overflow-y-auto pt-2" data-testid="section-panel-questions">
    {items.length === 0 ? <Empty>No questions in this section</Empty> : <QuestionsHeader />}
    {numbered ? <NumberedQuestions items={items} {...rowProps} />
      : (items.every((q) => /_[a-z]$/.test(q.question_key)) ? [...items].sort((x, y) => x.question_key.localeCompare(y.question_key)) : items).map((q, index) => (
        <QuestionRow key={q.question_key} q={q} badge={(q.question_key || '').match(/_([a-z])$/)?.[1] || index + 1} name={q.name} {...rowProps} />
      ))}
  </ul>
);

const AssignmentTab = ({ a, saveUrl, saveParams, onEdit }) => (
  <div data-testid="section-panel-assignment">
  <div className="grid gap-6 pt-4 md:grid-cols-3" data-testid="section-panel-assignment-grid">
    <div>
      <h5 className="mb-2 text-xs font-semibold uppercase tracking-wide text-stone-500">Data entry</h5>
      <ul className="space-y-2">{a.assignees.length ? a.assignees.map(person) : <Empty>No assignees</Empty>}</ul>
    </div>
    <div>
      <h5 className="mb-2 text-xs font-semibold uppercase tracking-wide text-stone-500">Approvers</h5>
      {!a.requires_approval ? <Empty>Approval not required</Empty> : a.approver_levels.length === 0 ? <Empty>No approver set</Empty> : (
        <div className="space-y-3">
          {a.approver_levels.map((l) => (
            <div key={l.level} data-testid={`section-panel-approver-level-${l.level}`}>
              {a.approver_levels.length > 1 && <p className="mb-1 text-[11px] font-semibold uppercase text-stone-400">Level {l.level}</p>}
              <ul className="space-y-2">{l.users.map(person)}</ul>
            </div>
          ))}
        </div>
      )}
    </div>
    <div className="space-y-1 text-sm text-stone-700">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h5 className="text-xs font-semibold uppercase tracking-wide text-stone-500">Coverage</h5>
        {onEdit && (
          <button type="button" onClick={onEdit} data-testid="section-panel-edit-assignment"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 px-2.5 py-1 text-xs font-medium normal-case tracking-normal text-stone-700 transition-colors hover:bg-stone-50">
            <Pencil className="h-3 w-3" />Edit assignment
          </button>
        )}
      </div>
      <p>{a.assigned_questions} of {a.total_questions} questions assigned</p>
      {a.due_date && <p>Due {fmt(a.due_date)}</p>}
    </div>
  </div>
  {a.assigned_questions > 0 && <NotificationSettings a={a} canEdit saveUrl={saveUrl} saveParams={saveParams} />}
  </div>
);

export default function FrameworkSectionPanel({ domain, frameworkId, sectionId, reportingPeriod, version, onEditAssignment, onAssignQuestion, onRemindQuestion, remindingKey }) {
  const { token } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [tab, setTab] = useState('questions');

  useEffect(() => {
    setError(false);
    axios.get(`${API}/api/tracking/${domain}/frameworks/${frameworkId}/sections/${encodeURIComponent(sectionId)}/detail`, {
      headers: { Authorization: `Bearer ${token}` }, params: { reporting_period: reportingPeriod },
    }).then((r) => setData(r.data)).catch(() => setError(true));
  }, [token, domain, frameworkId, sectionId, reportingPeriod, version]);

  if (error) return <p className="p-4 text-sm text-red-600">Could not load details.</p>;
  if (!data) return <div className="flex justify-center p-6"><Loader2 className="h-5 w-5 animate-spin text-emerald-600" /></div>;
  const tabs = [
    { id: 'questions', label: 'Questions', count: data.questions.length },
    { id: 'assignment', label: 'Assignment and approvers' },
    { id: 'activity', label: 'Activity', count: data.activity.length },
  ];
  return (
    <div className="mt-3 rounded-xl border border-stone-200 bg-white p-4" data-testid={`section-panel-${sectionId}`}>
      <div className="flex gap-1 border-b border-stone-200">
        {tabs.map((t) => (
          <button key={t.id} type="button" onClick={() => setTab(t.id)} data-testid={`section-panel-tab-${t.id}`}
                  className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors ${tab === t.id ? 'border-emerald-600 text-emerald-800' : 'border-transparent text-stone-500 hover:text-stone-800'}`}>
            {t.label}{t.count !== undefined && <span className="ml-1.5 rounded-full bg-stone-100 px-1.5 text-xs">{t.count}</span>}
          </button>
        ))}
      </div>
      {tab === 'questions' && <QuestionsTab items={data.questions} onAssignQuestion={onAssignQuestion} onRemindQuestion={onRemindQuestion} remindingKey={remindingKey} numbered={frameworkId.toUpperCase() === 'BRSR' && /^P\d$/.test(sectionId)} />}
      {tab === 'assignment' && <AssignmentTab a={data.assignment} onEdit={onEditAssignment} saveParams={{ reporting_period: reportingPeriod }}
        saveUrl={`${API}/api/tracking/${domain}/frameworks/${frameworkId}/sections/${encodeURIComponent(sectionId)}/notifications`} />}
      {tab === 'activity' && <ActivityTab items={data.activity} />}
    </div>
  );
}
