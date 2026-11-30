/**
 * Step 2: Assign Users
 * - For Organization Level: Multi-select users + Approval Workflow
 * - For Facility Level: Collapsible facility cards with per-facility assignment
 */

import React, { useState } from 'react';
import { 
  ChevronDown, 
  ChevronRight, 
  X, 
  Users, 
  Building2,
  MapPin,
  Plus,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Label } from '../ui/label';
import { Switch } from '../ui/switch';
import { 
  Select, 
  SelectContent, 
  SelectItem, 
  SelectTrigger, 
  SelectValue 
} from '../ui/select';
import { cn } from '@/lib/utils';

export function StepAssignUsers({
  form,
  facilities,
  users,
  expandedFacilities,
  toggleFacility,
  addUser,
  removeUser,
  addUserToFacility,
  removeUserFromFacility,
  updateFacilityAssignment,
  bulkAssignToFacilities,
  bulkEnableApproval,
  approvalWorkflowEnabled,
  multiLevelApprovalEnabled,
  updateForm,
  addApprover,
  removeApprover,
}) {
  const [bulkUserId, setBulkUserId] = useState('');

  // Organization Level UI
  if (form.assignment_level !== 'facility') {
    return (
      <div className="space-y-4" data-testid="assign-users-org">
        <div className="rounded-2xl border border-emerald-200 bg-stone-50/60 p-5 space-y-6">
          <AssigneesBlock
            subtitle="People who submit data for this category"
            emptyText="Add at least one person who will submit data for this category."
            assignedIds={form.assigned_user_ids}
            users={users}
            onAdd={addUser}
            onRemove={removeUser}
            testId="org"
            blockedIds={[...form.approval_chain, form.approver_id].filter(Boolean)}
          />
          {approvalWorkflowEnabled && (
            <ApprovalBlock
              requires={form.requires_approval}
              onToggle={(checked) => updateForm({ requires_approval: checked, approver_id: '', approval_chain: [] })}
              approverId={form.approver_id}
              onApprover={(v) => updateForm({ approver_id: v })}
              chain={form.approval_chain}
              onAddApprover={addApprover}
              onRemoveApprover={removeApprover}
              multiLevel={multiLevelApprovalEnabled}
              users={users}
              testId="org"
              blockedIds={form.assigned_user_ids}
            />
          )}
        </div>
      </div>
    );
  }

  // Facility Level UI
  const assignedCount = Object.values(form.facility_assignments).filter(fa => fa?.user_ids?.length > 0).length;

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h3 className="text-sm font-medium text-text-primary">Assign Per Facility</h3>
        <p className="text-xs text-text-muted">
          Configure assignees for each facility. Expand a card to add users.
        </p>
      </div>

      {/* Bulk Actions Toolbar */}
      <div className="flex items-center gap-2 p-3 bg-stone-50 rounded-xl border">
        <span className="text-xs text-text-muted whitespace-nowrap">Bulk actions:</span>
        <Select value={bulkUserId} onValueChange={setBulkUserId}>
          <SelectTrigger className="h-8 text-xs flex-1 max-w-[180px] rounded-xl">
            <SelectValue placeholder="Select user..." />
          </SelectTrigger>
          <SelectContent>
            {users.map(u => (
              <SelectItem key={u.id} value={u.id}>
                {u.full_name || u.name || u.email}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button 
          size="sm" 
          variant="outline" 
          className="h-8 text-xs rounded-xl"
          onClick={() => {
            bulkAssignToFacilities(bulkUserId);
            setBulkUserId('');
          }}
          disabled={!bulkUserId}
        >
          Assign to All
        </Button>
        {approvalWorkflowEnabled && (
          <Button 
            size="sm" 
            variant="outline" 
            className="h-8 text-xs rounded-xl"
            onClick={() => bulkEnableApproval(true)}
          >
            Enable All Approval
          </Button>
        )}
      </div>

      {/* Facility Cards */}
      <div className="space-y-4 max-h-[460px] overflow-y-auto pr-1">
        {facilities.map(facility => (
          <FacilityCard
            key={facility.id}
            facility={facility}
            assignment={form.facility_assignments[facility.id]}
            isExpanded={expandedFacilities[facility.id]}
            onToggle={() => toggleFacility(facility.id)}
            users={users}
            onAddUser={(userId) => addUserToFacility(facility.id, facility.name, userId)}
            onRemoveUser={(userId) => removeUserFromFacility(facility.id, userId)}
            onUpdateAssignment={(updates) => updateFacilityAssignment(facility.id, facility.name, updates)}
            approvalWorkflowEnabled={approvalWorkflowEnabled}
            multiLevelApprovalEnabled={multiLevelApprovalEnabled}
          />
        ))}
      </div>

      {/* Assignment Summary */}
      <div className="flex items-center justify-between p-2 bg-emerald-50 rounded-xl border border-emerald-200">
        <span className="text-xs text-emerald-700">
          <CheckCircle2 className="w-3.5 h-3.5 inline mr-1" />
          {assignedCount} of {facilities.length} facilities have assignees
        </span>
        {facilities.length - assignedCount > 0 && (
          <span className="text-xs text-amber-600">
            <AlertTriangle className="w-3.5 h-3.5 inline mr-1" />
            {facilities.length - assignedCount} unassigned
          </span>
        )}
      </div>
    </div>
  );
}

const userLabel = (u) => u.full_name || u.name || u.email;

function AssigneesBlock({ subtitle, emptyText, assignedIds, users, onAdd, onRemove, testId, blockedIds = [] }) {
  const assigned = assignedIds.map(id => users.find(u => u.id === id)).filter(Boolean);
  const available = users.filter(u => !assignedIds.includes(u.id) && !blockedIds.includes(u.id));
  return (
    <div className="space-y-5" data-testid={`assignees-block-${testId}`}>
      <div className="mb-4">
        <div className="text-sm font-semibold text-text-primary">Assignees</div>
        <div className="text-xs text-text-muted">{subtitle}</div>
      </div>

      {assigned.length === 0 ? (
        <div className="flex items-center gap-3 rounded-xl border border-dashed border-stone-300 bg-white p-4" data-testid={`assignees-empty-${testId}`}>
          <div className="w-9 h-9 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center flex-shrink-0">
            <Users className="w-4 h-4" />
          </div>
          <div className="text-xs text-text-muted">
            <span className="font-medium text-text-primary">No one is assigned yet.</span> {emptyText}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {assigned.map(user => (
            <div key={user.id} className="flex items-center gap-3 rounded-xl border bg-white px-3 py-2" data-testid={`assignee-${testId}-${user.id}`}>
              <div className="w-7 h-7 rounded-full bg-emerald-100 text-emerald-700 text-xs font-medium flex items-center justify-center flex-shrink-0">
                {userLabel(user)?.charAt(0)?.toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium truncate">{userLabel(user)}</div>
                {user.email && <div className="text-xs text-text-muted truncate">{user.email}</div>}
              </div>
              <button
                type="button"
                onClick={() => onRemove(user.id)}
                className="p-1 rounded text-stone-400 hover:text-red-600 hover:bg-stone-100"
                aria-label="Remove assignee"
                data-testid={`assignee-remove-${testId}-${user.id}`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}

      <Select value="" onValueChange={(v) => v && onAdd(v)} disabled={available.length === 0}>
        <SelectTrigger className="h-10 w-full sm:w-1/2 text-sm bg-white rounded-xl whitespace-nowrap" data-testid={`add-person-${testId}`}>
          <span>
            <span className="inline-flex items-center gap-2 whitespace-nowrap">
              <Plus className="w-4 h-4" />
              <SelectValue placeholder={available.length === 0 ? 'Everyone is assigned' : 'Add a person'} />
            </span>
          </span>
        </SelectTrigger>
        <SelectContent>
          {available.map(u => (
            <SelectItem key={u.id} value={u.id}>{userLabel(u)}{u.email ? ` — ${u.email}` : ''}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function ApprovalBlock({ requires, onToggle, approverId, onApprover, chain, onAddApprover, onRemoveApprover, multiLevel, users, testId, blockedIds = [] }) {
  return (
    <div className="space-y-5 border-t pt-6 mt-2" data-testid={`approval-block-${testId}`}>
      <div className="flex items-start gap-3">
        <Switch className="mt-0.5 data-[state=unchecked]:bg-stone-300 data-[state=checked]:bg-emerald-600 [&>span]:bg-white" checked={!!requires} onCheckedChange={onToggle} data-testid={`approval-toggle-${testId}`} />
        <div>
          <div className="text-sm font-semibold text-text-primary">Requires approval</div>
          <div className="text-xs text-text-muted">
            {multiLevel
              ? 'Submitted data goes through multi-level review before it becomes final.'
              : 'Submitted data is reviewed and approved before it becomes final.'}
          </div>
        </div>
      </div>

      {requires && !multiLevel && (
        <div>
          <Label className="text-xs text-text-muted">Approver *</Label>
          <Select value={approverId || ''} onValueChange={onApprover}>
            <SelectTrigger className="h-9 mt-1 w-full sm:w-1/2 rounded-xl bg-violet-50 border-violet-300 text-violet-700" data-testid={`approver-select-${testId}`}>
              <SelectValue placeholder="Choose approver..." />
            </SelectTrigger>
            <SelectContent>
              {users.filter(u => !blockedIds.includes(u.id)).map(u => (<SelectItem key={u.id} value={u.id}>{userLabel(u)}</SelectItem>))}
            </SelectContent>
          </Select>
        </div>
      )}

      {requires && multiLevel && (
        <div className="space-y-3" data-testid={`approval-chain-${testId}`}>
          {chain.map((approverId, index) => {
            const approver = users.find(u => u.id === approverId);
            return (
              <div key={approverId} className="flex items-center gap-2 p-2 bg-white rounded-xl border">
                <Badge variant="outline" className="text-xs bg-violet-100 text-violet-700">L{index + 1}</Badge>
                <span className="text-xs flex-1">{approver?.full_name || approver?.email}</span>
                <button
                  type="button"
                  onClick={() => onRemoveApprover(index)}
                  className="text-red-500 hover:text-red-700"
                  data-testid={`approver-remove-${testId}-${index}`}
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            );
          })}
          <Select value="" onValueChange={(v) => v && onAddApprover(v)}>
            <SelectTrigger className="h-9 w-full sm:w-1/2 rounded-xl bg-violet-50 border-violet-300 text-violet-700 hover:border-violet-400 focus:ring-violet-300" data-testid={`approver-add-${testId}`}>
              <SelectValue placeholder={`+ Add Level ${chain.length + 1} Approver`} />
            </SelectTrigger>
            <SelectContent>
              {users.filter(u => !chain.includes(u.id) && !blockedIds.includes(u.id)).map(u => (
                <SelectItem key={u.id} value={u.id}>{userLabel(u)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
    </div>
  );
}

function FacilityCard({
  facility,
  assignment,
  isExpanded,
  onToggle,
  users,
  onAddUser,
  onRemoveUser,
  onUpdateAssignment,
  approvalWorkflowEnabled,
  multiLevelApprovalEnabled,
}) {
  const assignedUsers = assignment?.user_ids || [];
  const chain = assignment?.approval_chain || [];
  const hasAssignees = assignedUsers.length > 0;
  const requiresApproval = assignment?.requires_approval || false;

  return (
    <div
      className={cn(
        "border rounded-2xl transition-colors",
        hasAssignees ? "border-emerald-300 bg-white" : "border-stone-200 bg-stone-50/60"
      )}
      data-testid={`facility-card-${facility.id}`}
    >
      <button
        type="button"
        onClick={onToggle}
        className="w-full flex items-center gap-3 p-3 text-left"
        data-testid={`facility-card-toggle-${facility.id}`}
      >
        <div className="flex-shrink-0 w-9 h-9 rounded-xl bg-stone-100 text-stone-500 flex items-center justify-center">
          <Building2 className="w-4 h-4" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="font-semibold text-sm truncate">{facility.name}</div>
          {facility.address && (
            <div className="flex items-center gap-1 text-xs text-text-muted truncate">
              <MapPin className="w-3 h-3 flex-shrink-0" />
              <span className="truncate">{facility.address}</span>
            </div>
          )}
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          {hasAssignees ? (
            <Badge variant="secondary" className="text-xs bg-emerald-100 text-emerald-700 rounded-full">
              {assignedUsers.length} {assignedUsers.length === 1 ? 'assignee' : 'assignees'}
            </Badge>
          ) : (
            <Badge variant="outline" className="text-xs bg-amber-50 text-amber-700 border-amber-200 rounded-full">
              No assignee
            </Badge>
          )}
          {requiresApproval && (
            <Badge variant="outline" className="text-xs text-violet-600 border-violet-300 rounded-full">Approval</Badge>
          )}
          {isExpanded ? <ChevronDown className="w-4 h-4 text-stone-500" /> : <ChevronRight className="w-4 h-4 text-stone-500" />}
        </div>
      </button>

      {isExpanded && (
        <div className="px-5 pb-5 pt-5 space-y-6 border-t">
          <AssigneesBlock
            subtitle="People who submit data for this facility"
            emptyText="Add at least one person who will submit data for this facility."
            assignedIds={assignedUsers}
            users={users}
            onAdd={onAddUser}
            onRemove={onRemoveUser}
            testId={facility.id}
            blockedIds={[...chain, assignment?.approver_id].filter(Boolean)}
          />
          {approvalWorkflowEnabled && (
            <ApprovalBlock
              requires={requiresApproval}
              onToggle={(checked) => onUpdateAssignment({ requires_approval: checked })}
              approverId={assignment?.approver_id}
              onApprover={(v) => onUpdateAssignment({ approver_id: v })}
              chain={chain}
              onAddApprover={(v) => onUpdateAssignment({ approval_chain: [...chain, v] })}
              onRemoveApprover={(i) => onUpdateAssignment({ approval_chain: chain.filter((_, idx) => idx !== i) })}
              multiLevel={multiLevelApprovalEnabled}
              users={users}
              testId={facility.id}
              blockedIds={assignedUsers}
            />
          )}
        </div>
      )}
    </div>
  );
}
