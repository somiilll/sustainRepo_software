/**
 * Filter bar for the BRSR/GRI section ledger. Filtering is done client-side on the loaded sections.
 */
import React from 'react';
import { Filter, Search, RefreshCw } from 'lucide-react';
import { Card } from '../ui/card';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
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

export default function GRIFilters({ filters, onChange, owners, shown, total, onRefresh }) {
  const set = (patch) => onChange({ ...filters, ...patch });
  const active = JSON.stringify(filters) !== JSON.stringify(DEFAULT_GRI_FILTERS);
  return (
    <Card className="mb-4 p-4" data-testid="gri-filters">
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex items-center gap-2">
          <Filter className="w-4 h-4 text-text-muted" />
          <span className="text-sm font-medium">Filters:</span>
        </div>
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-3 h-4 w-4 text-text-muted" />
          <Input value={filters.search} onChange={(e) => set({ search: e.target.value })} placeholder="Search section"
                 className="w-[180px] pl-8" data-testid="gri-filter-search" />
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
          <SelectTrigger className="w-[190px]" data-testid="gri-filter-assignment"><SelectValue placeholder="Assignment" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Assignments</SelectItem>
            <SelectItem value="assigned">Has assigned questions</SelectItem>
            <SelectItem value="unassigned">Has unassigned questions</SelectItem>
          </SelectContent>
        </Select>
        <Select value={filters.owner} onValueChange={(owner) => set({ owner })}>
          <SelectTrigger className="w-[170px]" data-testid="gri-filter-owner"><SelectValue placeholder="Assignee" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Assignees</SelectItem>
            {owners.map((o) => <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>)}
          </SelectContent>
        </Select>
        {active && (
          <Button variant="ghost" size="sm" onClick={() => onChange(DEFAULT_GRI_FILTERS)} data-testid="gri-filters-clear">Clear filters</Button>
        )}
        <span className="text-sm text-text-muted" data-testid="gri-filter-count">{shown} of {total} sections</span>
        <Button variant="outline" size="sm" onClick={onRefresh} className="ml-auto" data-testid="gri-refresh-button">
          <RefreshCw className="w-4 h-4 mr-2" />Refresh
        </Button>
      </div>
    </Card>
  );
}
