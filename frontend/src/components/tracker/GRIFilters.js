/**
 * Filter bar for the BRSR/GRI section ledger. Filtering is done client-side on the loaded sections.
 */
import React from 'react';
import { Filter, Search, X } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';

export const DEFAULT_GRI_FILTERS = { search: '', status: 'all', assignment: 'all', owner: 'all' };

const sectionState = (s) => {
  if (s.total_disclosures > 0 && s.completed_disclosures >= s.total_disclosures) return 'completed';
  if (s.overdue_count > 0) return 'overdue';
  if (s.completed_disclosures > 0 || s.in_progress_disclosures > 0) return 'in_progress';
  return 'not_started';
};

export const filterSections = (sections, f) => {
  const q = f.search.trim().toLowerCase();
  return sections.filter((s) => {
    if (q && !`${s.display_id || ''} ${s.section_id} ${s.title || ''} ${s.section_name || ''}`.toLowerCase().includes(q)) return false;
    if (f.status !== 'all' && sectionState(s) !== f.status) return false;
    if (f.assignment === 'unassigned' && !(s.unassigned_count > 0)) return false;
    if (f.assignment === 'assigned' && !(s.total_disclosures - s.unassigned_count > 0)) return false;
    if (f.owner !== 'all' && !(s.assigned_users || []).some((u) => u.id === f.owner)) return false;
    return true;
  });
};

export const ownersOf = (sections) => {
  const map = new Map();
  sections.forEach((s) => (s.assigned_users || []).forEach((u) => map.set(u.id, u.name)));
  return [...map.entries()].map(([id, name]) => ({ id, name }));
};

export default function GRIFilters({ filters, onChange, owners, shown, total }) {
  const set = (patch) => onChange({ ...filters, ...patch });
  const active = JSON.stringify(filters) !== JSON.stringify(DEFAULT_GRI_FILTERS);
  return (
    <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-stone-200 bg-white px-4 py-3" data-testid="gri-filters">
      <Filter className="h-4 w-4 text-stone-500" />
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-stone-400" />
        <input value={filters.search} onChange={(e) => set({ search: e.target.value })} placeholder="Search section" data-testid="gri-filter-search"
               className="h-9 w-[200px] rounded-md border border-stone-200 bg-white pl-8 pr-2 text-sm outline-none focus:border-emerald-500" />
      </div>
      <Select value={filters.status} onValueChange={(status) => set({ status })}>
        <SelectTrigger className="w-[150px]" data-testid="gri-filter-status"><SelectValue placeholder="Status" /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All Status</SelectItem>
          <SelectItem value="not_started">Not started</SelectItem>
          <SelectItem value="in_progress">In progress</SelectItem>
          <SelectItem value="completed">Completed</SelectItem>
          <SelectItem value="overdue">Overdue</SelectItem>
        </SelectContent>
      </Select>
      <Select value={filters.assignment} onValueChange={(assignment) => set({ assignment })}>
        <SelectTrigger className="w-[160px]" data-testid="gri-filter-assignment"><SelectValue placeholder="Assignment" /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All Assignments</SelectItem>
          <SelectItem value="assigned">Has assigned questions</SelectItem>
          <SelectItem value="unassigned">Has unassigned questions</SelectItem>
        </SelectContent>
      </Select>
      <Select value={filters.owner} onValueChange={(owner) => set({ owner })}>
        <SelectTrigger className="w-[170px]" data-testid="gri-filter-owner"><SelectValue placeholder="Owner" /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All Owners</SelectItem>
          {owners.map((o) => <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>)}
        </SelectContent>
      </Select>
      {active && (
        <button type="button" onClick={() => onChange(DEFAULT_GRI_FILTERS)} data-testid="gri-filters-clear"
                className="inline-flex items-center gap-1 text-sm text-stone-600 hover:text-stone-900"><X className="h-3.5 w-3.5" />Clear</button>
      )}
      <span className="ml-auto text-xs text-stone-500" data-testid="gri-filter-count">{shown} of {total} sections</span>
    </div>
  );
}
