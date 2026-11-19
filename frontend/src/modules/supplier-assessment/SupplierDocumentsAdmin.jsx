import { formatDate as orgFormatDate } from '../../utils/dateTimeUtils';
import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { CalendarDays, Download, Eye, FileText, MoreHorizontal, Search, ShieldCheck, Trash2, Upload, Users } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../../contexts/AuthContext';
import { useSupplierAssessmentPeriod } from '../../contexts/SupplierAssessmentPeriodContext';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '../../components/ui/alert-dialog';
import { Button } from '../../components/ui/button';
import { Card, CardContent } from '../../components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Badge } from '../../components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/ui/select';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '../../components/ui/dropdown-menu';
import { SupplierAssignmentPicker } from './components/SupplierAssignmentPicker';
import { SupplierAssignmentManagerDialog } from './components/SupplierAssignmentManagerDialog';

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

const groupPublishedDocuments = (requirements) => Object.values((requirements || []).reduce((groups, requirement) => {
  const key = requirement.document_version_id || requirement.id;
  const existing = groups[key];
  if (!existing) {
    const assignedSupplierNames = [...new Set(requirement.assigned_supplier_names || [])];
    groups[key] = { ...requirement, supplier_relationship_ids: [...(requirement.supplier_relationship_ids || [])], assigned_supplier_names: assignedSupplierNames, assigned_supplier_count: assignedSupplierNames.length };
    return groups;
  }
  existing.supplier_relationship_ids = [...new Set([...(existing.supplier_relationship_ids || []), ...(requirement.supplier_relationship_ids || [])])];
  existing.assigned_supplier_names = [...new Set([...(existing.assigned_supplier_names || []), ...(requirement.assigned_supplier_names || [])])];
  existing.assigned_supplier_count = existing.assigned_supplier_names.length;
  return groups;
}, {}));

const documentProgress = (document) => {
  const statuses = document.status || [];
  const completed = statuses.filter((item) => item.submission_status === 'submitted').length;
  const total = statuses.length || document.assigned_supplier_count || 0;
  const percentage = total ? Math.round((completed / total) * 1000) / 10 : 0;
  return { completed, total, percentage };
};

export default function SupplierDocumentsAdmin() {
  const { getAuthHeader } = useAuth();
  const { reportingPeriod, periods, setReportingPeriod } = useSupplierAssessmentPeriod();
  const [allDocuments, setDocuments] = useState([]);
  const [documentSearch, setDocumentSearch] = useState('');
  const [selectedSuppliers, setSelectedSuppliers] = useState([]);
  const [title, setTitle] = useState('');
  const [file, setFile] = useState(null);
  const [dueDate, setDueDate] = useState('');
  const [responseMode, setResponseMode] = useState('ACCEPTANCE');
  const [statusOptions, setStatusOptions] = useState('I have done it\nI will do it\nIt is in progress');
  const [uploading, setUploading] = useState(false);
  const [showAgreementForm, setShowAgreementForm] = useState(false);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deletingId, setDeletingId] = useState('');
  const [responseDialog, setResponseDialog] = useState(null);
  const [responseData, setResponseData] = useState(null);
  const [loadingResponses, setLoadingResponses] = useState(false);
  const [unlockingSupplierId, setUnlockingSupplierId] = useState('');
  const [previewDocument, setPreviewDocument] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [assignmentDialog, setAssignmentDialog] = useState(null);
  const [assignmentRows, setAssignmentRows] = useState([]);
  const [assignmentLoading, setAssignmentLoading] = useState(false);
  const [assignmentUpdatingId, setAssignmentUpdatingId] = useState('');
  const [assignmentUnlockingId, setAssignmentUnlockingId] = useState('');
  const [dueDateDialog, setDueDateDialog] = useState(null);
  const [dueDateDraft, setDueDateDraft] = useState('');
  const [savingDueDate, setSavingDueDate] = useState(false);

  const loadDocuments = useCallback(async () => {
    try {
      const documentResponse = await axios.get(`${API}/supplier-assessment/documents?reporting_period=${encodeURIComponent(reportingPeriod)}`, { headers: getAuthHeader() });
      const publishedDocuments = groupPublishedDocuments(documentResponse.data);
      const statusResults = await Promise.allSettled(publishedDocuments.map((document) => (
        axios.get(`${API}/supplier-assessment/documents/${document.id}/responses`, { headers: getAuthHeader() })
      )));
      setDocuments(publishedDocuments.map((document, index) => ({
        ...document,
        status: statusResults[index].status === 'fulfilled' ? statusResults[index].value.data.responses || [] : [],
      })));
    } catch {
      toast.error('Could not load documents');
    }
  }, [getAuthHeader, reportingPeriod]);

  useEffect(() => { loadDocuments(); }, [loadDocuments]);
  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);

  const uploadAgreement = async () => {
    if (!file) { toast.error('Choose a document file first'); return; }
    const options = statusOptions.split('\n').map((option) => option.trim()).filter(Boolean);
    if (responseMode === 'STATUS' && !options.length) { toast.error('Add at least one status option'); return; }
    const data = new FormData();
    data.append('file', file); data.append('title', title); data.append('due_date', dueDate); data.append('response_mode', responseMode); data.append('response_options_json', JSON.stringify(options)); data.append('supplier_relationship_ids', JSON.stringify(selectedSuppliers));
    setUploading(true);
    try {
      await axios.post(`${API}/supplier-assessment/documents`, data, { headers: getAuthHeader() });
      toast.success(selectedSuppliers.length ? 'Document published to selected suppliers' : 'Document published — assign suppliers when ready');
      setTitle(''); setDueDate(''); setFile(null); setSelectedSuppliers([]); setShowAgreementForm(false);
      const fileInput = document.getElementById('supplier-agreement-file-input');
      if (fileInput) fileInput.value = '';
      await loadDocuments();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Could not publish document');
    } finally {
      setUploading(false);
    }
  };

  const viewResponses = async (document) => {
    setResponseDialog(document); setResponseData(null); setLoadingResponses(true);
    try { setResponseData((await axios.get(`${API}/supplier-assessment/documents/${document.id}/responses`, { headers: getAuthHeader() })).data); }
    catch (error) { toast.error(error.response?.data?.detail || 'Could not load supplier responses'); }
    finally { setLoadingResponses(false); }
  };

  const viewDocument = async (document) => {
    setPreviewDocument(document); setPreviewUrl(''); setPreviewLoading(true);
    try { const response = await axios.get(`${API}/supplier-assessment/documents/${document.id}/preview`, { headers: getAuthHeader(), responseType: 'blob' }); setPreviewUrl(URL.createObjectURL(response.data)); }
    catch (error) { toast.error(error.response?.data?.detail || 'Could not preview document'); setPreviewDocument(null); }
    finally { setPreviewLoading(false); }
  };
  const downloadDocument = async (document) => {
    try { const response = await axios.get(`${API}/supplier-assessment/documents/${document.id}/download`, { headers: getAuthHeader(), responseType: 'blob' }); const url = URL.createObjectURL(response.data); const anchor = window.document.createElement('a'); anchor.href = url; anchor.download = document.original_filename || 'document'; anchor.click(); window.setTimeout(() => URL.revokeObjectURL(url), 60000); }
    catch (error) { toast.error(error.response?.data?.detail || 'Could not download document'); }
  };
  const viewSupplierResponseFile = async (document, response, file, download = false) => {
    try { const payload = await axios.get(`${API}/supplier-assessment/documents/${document.id}/responses/${response.supplier_relationship_id}/files/${file.id}${download ? '?download=true' : ''}`, { headers: getAuthHeader(), responseType: 'blob' }); const url = URL.createObjectURL(payload.data); window.open(url, '_blank', 'noopener,noreferrer'); window.setTimeout(() => URL.revokeObjectURL(url), 60000); }
    catch (error) { toast.error(error.response?.data?.detail || 'Could not open supplier response file'); }
  };

  const unlockResponse = async (response) => {
    if (!responseDialog || !window.confirm(`Unlock ${response.supplier_name}'s response for resubmission?`)) return;
    setUnlockingSupplierId(response.supplier_relationship_id);
    try { await axios.post(`${API}/supplier-assessment/suppliers/${response.supplier_relationship_id}/documents/${response.document_requirement_id || responseDialog.id}/reopen`, {}, { headers: getAuthHeader() }); toast.success('Document response unlocked'); await viewResponses(responseDialog); }
    catch (error) { toast.error(error.response?.data?.detail || 'Could not unlock document response'); }
    finally { setUnlockingSupplierId(''); }
  };

  const openDocumentAssignments = async (document) => {
    setAssignmentDialog(document); setAssignmentRows([]); setAssignmentLoading(true);
    try { setAssignmentRows((await axios.get(`${API}/supplier-assessment/documents/${document.id}/assignments`, { headers: getAuthHeader() })).data.assignments || []); }
    catch (error) { toast.error(error.response?.data?.detail || 'Could not load document assignments'); setAssignmentDialog(null); }
    finally { setAssignmentLoading(false); }
  };

  const toggleDocumentAssignment = async (row, assigned) => {
    if (!assignmentDialog) return;
    setAssignmentUpdatingId(row.supplier_relationship_id);
    try {
      if (assigned) await axios.post(`${API}/supplier-assessment/documents/${assignmentDialog.id}/assignments/${row.supplier_relationship_id}`, {}, { headers: getAuthHeader() });
      else await axios.delete(`${API}/supplier-assessment/documents/${assignmentDialog.id}/assignments/${row.supplier_relationship_id}`, { headers: getAuthHeader() });
      setAssignmentRows((current) => current.map((item) => item.supplier_relationship_id === row.supplier_relationship_id ? { ...item, is_assigned: assigned, can_unassign: assigned, can_unlock: false, status: assigned ? 'pending' : 'not_assigned' } : item));
      toast.success(assigned ? 'Document assigned' : 'Document unassigned'); await loadDocuments();
    } catch (error) { toast.error(error.response?.data?.detail || 'Could not update document assignment'); }
    finally { setAssignmentUpdatingId(''); }
  };
  const unlockDocumentAssignment = async (row) => {
    if (!assignmentDialog || !window.confirm(`Unlock ${row.supplier_name}'s document response for resubmission?`)) return;
    setAssignmentUnlockingId(row.supplier_relationship_id);
    try {
      await axios.post(`${API}/supplier-assessment/suppliers/${row.supplier_relationship_id}/documents/${row.document_requirement_id || assignmentDialog.id}/reopen`, {}, { headers: getAuthHeader() });
      setAssignmentRows((current) => current.map((item) => item.supplier_relationship_id === row.supplier_relationship_id ? { ...item, status: 'pending', can_unassign: true, can_unlock: false } : item));
      toast.success('Document response unlocked');
      await loadDocuments();
    } catch (error) { toast.error(error.response?.data?.detail || 'Could not unlock document response'); }
    finally { setAssignmentUnlockingId(''); }
  };

  const saveDocumentDueDate = async () => {
    if (!dueDateDialog) return;
    setSavingDueDate(true);
    try { await axios.patch(`${API}/supplier-assessment/documents/${dueDateDialog.id}`, { due_date: dueDateDraft || null }, { headers: getAuthHeader() }); toast.success('Document due date saved'); setDueDateDialog(null); await loadDocuments(); }
    catch (error) { toast.error(error.response?.data?.detail || 'Could not update document due date'); }
    finally { setSavingDueDate(false); }
  };

  const deleteAgreement = async () => {
    if (!pendingDelete) return;
    setDeletingId(pendingDelete.id);
    try { await axios.delete(`${API}/supplier-assessment/documents/${pendingDelete.id}`, { headers: getAuthHeader() }); toast.success('Document removed from supplier access'); setPendingDelete(null); await loadDocuments(); }
    catch (error) { toast.error(error.response?.data?.detail || 'Could not delete document'); }
    finally { setDeletingId(''); }
  };

  const documents = allDocuments.filter((document) => {
    const query = documentSearch.trim().toLowerCase();
    return !query || [document.title, document.response_mode]
      .some((value) => String(value || '').toLowerCase().includes(query));
  });

  const documentSummary = {
    total: documents.length,
    assigned: documents.reduce((total, document) => total + (document.assigned_supplier_count || 0), 0),
    submitted: documents.reduce((total, document) => total + documentProgress(document).completed, 0),
  };

  return <div className="space-y-7" data-testid="supplier-documents-admin-page">
    <div className="flex flex-col gap-4 border-b border-stone-200 pb-5 xl:flex-row xl:items-center xl:justify-between" data-testid="supplier-documents-header">
      <div className="flex items-center gap-3"><div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-teal-200 bg-teal-50 text-teal-700 shadow-sm" data-testid="supplier-documents-heading-icon"><FileText className="h-6 w-6" aria-hidden="true" /></div><h1 className="text-3xl font-bold text-emerald-950" data-testid="supplier-documents-heading">Supplier Documents</h1></div>
      <div className="flex w-full flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center xl:w-auto xl:flex-nowrap" data-testid="supplier-documents-controls">
        <div className="relative w-full sm:w-64 sm:flex-none" data-testid="supplier-documents-search-control"><Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" aria-hidden="true" /><Input value={documentSearch} onChange={(event) => setDocumentSearch(event.target.value)} placeholder="Search documents..." className="h-10 rounded-full border-stone-200 bg-stone-50 pl-10 shadow-none transition-[border-color,box-shadow] focus-visible:border-emerald-600 focus-visible:ring-2 focus-visible:ring-emerald-100" aria-label="Search documents" data-testid="supplier-documents-search-input" /></div>
        <Button className="h-10 shrink-0 rounded-full bg-emerald-800 px-6 text-white shadow-sm transition-[background-color,box-shadow,transform] hover:-translate-y-px hover:bg-emerald-900 hover:shadow-md" onClick={() => setShowAgreementForm(true)} data-testid="open-add-supplier-agreement-button"><Upload className="mr-2 h-4 w-4" />Add document</Button>
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center sm:gap-2" data-testid="supplier-documents-period-control"><Label htmlFor="supplier-documents-reporting-period" className="flex shrink-0 items-center gap-2 text-sm font-medium text-stone-600" data-testid="supplier-documents-period-label"><CalendarDays className="h-4 w-4 text-emerald-700" aria-hidden="true" />Reporting period</Label><Select value={reportingPeriod} onValueChange={setReportingPeriod}><SelectTrigger id="supplier-documents-reporting-period" className="h-10 w-full rounded-full border-stone-200 bg-stone-50 font-medium text-stone-800 shadow-none transition-[border-color,box-shadow] focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100 sm:w-44" data-testid="supplier-documents-period-selector"><SelectValue /></SelectTrigger><SelectContent data-testid="supplier-documents-period-menu">{periods.map((period) => <SelectItem key={period} value={period} data-testid={`supplier-documents-period-option-${period}`}>{period}</SelectItem>)}</SelectContent></Select></div>
      </div>
    </div>

    <div className="grid gap-4 sm:grid-cols-3" data-testid="supplier-documents-summary-cards"><Card className="rounded-xl border-stone-200 bg-white shadow-sm" data-testid="supplier-documents-total-card"><CardContent className="flex items-center gap-3 p-5"><FileText className="h-5 w-5 text-teal-600" aria-hidden="true" /><div><p className="text-xs font-medium text-stone-500">Documents published</p><p className="mt-1 text-2xl font-bold text-stone-950" data-testid="supplier-documents-total-value">{documentSummary.total}</p></div></CardContent></Card><Card className="rounded-xl border-stone-200 bg-white shadow-sm" data-testid="supplier-documents-assigned-card"><CardContent className="flex items-center gap-3 p-5"><Users className="h-5 w-5 text-stone-600" aria-hidden="true" /><div><p className="text-xs font-medium text-stone-500">Supplier assignments</p><p className="mt-1 text-2xl font-bold text-stone-950" data-testid="supplier-documents-assigned-value">{documentSummary.assigned}</p></div></CardContent></Card><Card className="rounded-xl border-stone-200 bg-white shadow-sm" data-testid="supplier-documents-submitted-card"><CardContent className="flex items-center gap-3 p-5"><ShieldCheck className="h-5 w-5 text-emerald-600" aria-hidden="true" /><div><p className="text-xs font-medium text-stone-500">Responses submitted</p><p className="mt-1 text-2xl font-bold text-stone-950" data-testid="supplier-documents-submitted-value">{documentSummary.submitted}</p></div></CardContent></Card></div>

    <Dialog open={showAgreementForm} onOpenChange={setShowAgreementForm}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-3xl overflow-y-auto bg-white" data-testid="supplier-agreement-upload-card">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-xl font-bold text-emerald-950">
            <Upload className="h-5 w-5 text-stone-600" />
            Publish document
          </DialogTitle>
          <DialogDescription>PDF, DOC, or DOCX up to 10MB.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-5 md:grid-cols-2 py-2">
          <div className="space-y-2">
            <Label htmlFor="supplier-agreement-title">Document title</Label>
            <Input id="supplier-agreement-title" value={title} onChange={(event) => setTitle(event.target.value)} data-testid="supplier-agreement-title-input" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="supplier-agreement-file-input">Document file</Label>
            <Input id="supplier-agreement-file-input" type="file" accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(event) => setFile(event.target.files?.[0] || null)} data-testid="supplier-agreement-file-input" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="supplier-agreement-due-date">Due date</Label>
            <Input id="supplier-agreement-due-date" type="date" min={new Date().toISOString().slice(0, 10)} value={dueDate} onChange={(event) => setDueDate(event.target.value)} data-testid="supplier-agreement-due-date-input" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="supplier-document-response-mode">Response type</Label>
            <select id="supplier-document-response-mode" value={responseMode} onChange={(event) => setResponseMode(event.target.value)} className="h-10 w-full rounded-md border border-stone-300 bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-700" data-testid="supplier-document-response-mode-select">
              <option value="ACCEPTANCE">Acceptance</option>
              <option value="DOCUMENT_UPLOAD">Document Upload</option>
            </select>
          </div>
          {responseMode === 'STATUS' && (
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="supplier-document-status-options">Status options</Label>
              <textarea id="supplier-document-status-options" value={statusOptions} onChange={(event) => setStatusOptions(event.target.value)} className="min-h-24 w-full rounded-md border border-stone-300 p-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-700" data-testid="supplier-document-status-options-input" />
            </div>
          )}
          <div className="md:col-span-2">
            <SupplierAssignmentPicker selectedIds={selectedSuppliers} onChange={setSelectedSuppliers} getAuthHeader={getAuthHeader} testIdPrefix="document" reportingPeriod={reportingPeriod} label="Assign suppliers now" />
          </div>
          <div className="md:col-span-2 flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setShowAgreementForm(false)} data-testid="cancel-supplier-agreement-button">Cancel</Button>
            <Button onClick={uploadAgreement} disabled={uploading} data-testid="publish-supplier-agreement-button">
              {uploading ? 'Publishing…' : 'Publish document'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>

    <div className="space-y-4" data-testid="published-supplier-agreements-list">{documents.length === 0 ? <p className="py-8 text-center text-sm text-stone-500" data-testid="supplier-agreements-empty-state">No documents have been published.</p> : documents.map((document) => { const progress = documentProgress(document); const responseSummary = document.response_mode === 'STATUS' ? (document.response_options || []).join(' · ') : document.response_mode === 'DOCUMENT_UPLOAD' ? 'Supplier document upload required' : 'Acceptance required'; const previewable = document.content_type === 'application/pdf'; return <Card key={document.id} className="rounded-xl border-stone-200 bg-white shadow-[0_4px_18px_rgba(28,55,43,0.05)]" data-testid={`published-supplier-agreement-${document.id}`}><CardContent className="grid gap-5 p-5 sm:grid-cols-[minmax(0,1fr)_auto] xl:grid-cols-[minmax(16rem,1fr)_20rem_8.5rem_7rem] xl:items-center"><div className="min-w-0"><p className="text-base font-semibold text-stone-950" data-testid={`supplier-document-title-${document.id}`}>{document.title}</p><div className="mt-2 flex flex-wrap gap-x-2 gap-y-1 text-xs text-stone-500" data-testid={`supplier-document-response-options-${document.id}`}><span className="font-medium text-stone-600">{document.response_mode === 'STATUS' ? 'Response options' : 'Response'}</span><span>{responseSummary}</span><span className="text-stone-300" aria-hidden="true">·</span><span data-testid={`supplier-document-completion-count-${document.id}`}>{progress.completed} / {progress.total} completed</span></div></div><div className="min-w-0 sm:col-span-2 xl:col-span-1"><div className="mb-1.5 flex items-baseline justify-between gap-3 text-xs"><span className="font-medium text-stone-600">Completion</span><span className="font-semibold text-stone-800" data-testid={`supplier-document-completion-percentage-${document.id}`}>{progress.percentage}%</span></div><div className="h-2 w-full overflow-hidden rounded-full bg-stone-100" data-testid={`supplier-document-completion-progress-track-${document.id}`}><div className="h-full rounded-full bg-emerald-600 transition-[width] duration-300" style={{ width: `${progress.percentage}%` }} data-testid={`supplier-document-completion-progress-bar-${document.id}`} /></div></div><div className="flex shrink-0 items-center justify-end gap-2 sm:col-start-2 sm:row-start-1 xl:col-start-auto xl:row-start-auto xl:border-l xl:border-stone-200 xl:pl-5"><CalendarDays className="h-4 w-4 text-stone-500" aria-hidden="true" /><div className="text-right"><p className="text-[11px] font-medium uppercase tracking-wide text-stone-500">Due date</p><p className="mt-0.5 whitespace-nowrap text-sm font-semibold text-stone-800" data-testid={`supplier-document-due-date-${document.id}`}>{document.due_date ? orgFormatDate(`${document.due_date.slice(0, 10)}T12:00:00`) : 'Not set'}</p></div></div><div className="flex justify-end sm:col-start-2 xl:col-start-auto"><DropdownMenu><DropdownMenuTrigger asChild><Button variant="outline" size="sm" className="gap-2" aria-label={`Actions for ${document.title}`} data-testid={`document-actions-menu-${document.id}`}><span>Actions</span><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger><DropdownMenuContent align="end" className="w-56 !border-stone-200 !bg-white !text-stone-900 shadow-xl" data-testid={`document-actions-menu-content-${document.id}`}><DropdownMenuLabel className="text-xs font-medium text-stone-500">Document actions</DropdownMenuLabel>{previewable && <DropdownMenuItem onSelect={() => viewDocument(document)} data-testid={`preview-supplier-agreement-${document.id}`}><Eye className="mr-2 h-4 w-4" />Preview</DropdownMenuItem>}<DropdownMenuItem onSelect={() => downloadDocument(document)} data-testid={`download-supplier-agreement-${document.id}`}><Download className="mr-2 h-4 w-4" />Download</DropdownMenuItem><DropdownMenuItem onSelect={() => viewResponses(document)} data-testid={`view-document-responses-${document.id}`}><FileText className="mr-2 h-4 w-4" />Responses</DropdownMenuItem><DropdownMenuItem onSelect={() => openDocumentAssignments(document)} data-testid={`manage-document-assignments-${document.id}`}><Users className="mr-2 h-4 w-4" />Manage suppliers</DropdownMenuItem><DropdownMenuItem onSelect={() => { setDueDateDialog(document); setDueDateDraft(document.due_date?.slice(0, 10) || ''); }} data-testid={`edit-document-due-date-${document.id}`}><CalendarDays className="mr-2 h-4 w-4" />Edit due date</DropdownMenuItem><DropdownMenuSeparator /><DropdownMenuItem className="text-rose-600 focus:bg-rose-50 focus:text-rose-700" disabled={deletingId === document.id} onSelect={() => setPendingDelete(document)} data-testid={`delete-supplier-agreement-${document.id}`}><Trash2 className="mr-2 h-4 w-4" />Delete</DropdownMenuItem></DropdownMenuContent></DropdownMenu></div></CardContent></Card>; })}</div>

    <Dialog open={Boolean(responseDialog)} onOpenChange={(open) => !open && setResponseDialog(null)}><DialogContent className="max-h-[calc(100dvh-2rem)] max-w-3xl overflow-y-auto" data-testid="document-responses-dialog"><DialogHeader><DialogTitle data-testid="document-responses-dialog-title">Assigned suppliers — {responseDialog?.title}</DialogTitle></DialogHeader>{loadingResponses ? <p data-testid="document-responses-loading">Loading suppliers…</p> : (responseData?.responses || []).length ? <div className="divide-y divide-stone-100" data-testid="document-responses-list">{responseData.responses.map((response) => { const submitted = response.submission_status === 'submitted'; return <div key={response.supplier_relationship_id} className="flex flex-wrap items-center justify-between gap-4 py-3" data-testid={`document-response-${response.supplier_relationship_id}`}><div><span className="font-medium text-stone-900">{response.supplier_name}</span>{response.selected_response && <p className="mt-1 text-xs text-stone-500" data-testid={`document-response-value-${response.supplier_relationship_id}`}>{response.selected_response}</p>}{response.response_mode === 'DOCUMENT_UPLOAD' && submitted && <div className="mt-2 flex flex-wrap gap-2">{(response.response_files || []).map((file) => <span key={file.id} className="inline-flex items-center gap-1 rounded border border-stone-200 bg-stone-50 px-2 py-1 text-xs text-stone-700"><span className="max-w-40 truncate">{file.original_filename}</span>{file.content_type === 'application/pdf' && <Button type="button" variant="ghost" size="icon" className="h-6 w-6" aria-label={`Preview ${file.original_filename}`} onClick={() => viewSupplierResponseFile(responseDialog, response, file)} data-testid={`preview-parent-response-file-${file.id}`}><Eye className="h-3.5 w-3.5" /></Button>}<Button type="button" variant="ghost" size="icon" className="h-6 w-6" aria-label={`Download ${file.original_filename}`} onClick={() => viewSupplierResponseFile(responseDialog, response, file, true)} data-testid={`download-parent-response-file-${file.id}`}><Download className="h-3.5 w-3.5" /></Button></span>)}</div>}</div><div className="flex items-center gap-3"><Badge variant="outline" className={submitted ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-amber-200 bg-amber-50 text-amber-800'} data-testid={`document-response-status-${response.supplier_relationship_id}`}>{submitted ? 'Submitted' : 'Pending'}</Badge>{response.can_unlock && response.submission_status !== 'reopened' && <Button variant="outline" size="sm" disabled={unlockingSupplierId === response.supplier_relationship_id} onClick={() => unlockResponse(response)} data-testid={`unlock-document-response-${response.supplier_relationship_id}`}>{unlockingSupplierId === response.supplier_relationship_id ? 'Unlocking…' : 'Unlock'}</Button>}</div></div>; })}</div> : <p className="py-10 text-center text-sm text-stone-500" data-testid="document-responses-empty">No active suppliers are assigned.</p>}</DialogContent></Dialog>
    <Dialog open={Boolean(previewDocument)} onOpenChange={(open) => { if (!open) { setPreviewDocument(null); setPreviewUrl(''); } }}><DialogContent className="max-h-[calc(100dvh-2rem)] max-w-6xl" data-testid="document-preview-dialog"><DialogHeader><DialogTitle data-testid="document-preview-dialog-title">Document preview — {previewDocument?.title}</DialogTitle></DialogHeader>{previewLoading ? <p className="py-16 text-center text-sm text-stone-500" data-testid="document-preview-loading">Preparing preview…</p> : previewUrl && <iframe src={previewUrl} title={previewDocument?.title || 'Document preview'} className="h-[72dvh] w-full border border-stone-200 bg-stone-50" data-testid="document-preview-frame" />}</DialogContent></Dialog>
    <SupplierAssignmentManagerDialog open={Boolean(assignmentDialog)} onOpenChange={(open) => !open && setAssignmentDialog(null)} title={assignmentDialog?.title || ''} rows={assignmentRows} loading={assignmentLoading} updatingId={assignmentUpdatingId} unlockingId={assignmentUnlockingId} onToggle={toggleDocumentAssignment} onUnlock={unlockDocumentAssignment} testIdPrefix="document" />
    <Dialog open={Boolean(dueDateDialog)} onOpenChange={(open) => !open && setDueDateDialog(null)}><DialogContent data-testid="document-due-date-dialog"><DialogHeader><DialogTitle>Set document due date</DialogTitle></DialogHeader><div className="space-y-2"><Label htmlFor="document-due-date-editor">Due date</Label><Input id="document-due-date-editor" type="date" min={new Date().toISOString().slice(0, 10)} value={dueDateDraft} onChange={(event) => setDueDateDraft(event.target.value)} data-testid="document-due-date-editor" /></div><div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setDueDateDialog(null)} data-testid="cancel-document-due-date-button">Cancel</Button><Button disabled={savingDueDate} onClick={saveDocumentDueDate} data-testid="save-document-due-date-button">{savingDueDate ? 'Saving…' : 'Save due date'}</Button></div></DialogContent></Dialog>
    <AlertDialog open={Boolean(pendingDelete)} onOpenChange={(open) => !open && setPendingDelete(null)}><AlertDialogContent data-testid="delete-supplier-agreement-dialog"><AlertDialogHeader><AlertDialogTitle>Delete {pendingDelete?.title}?</AlertDialogTitle><AlertDialogDescription>This permanently removes the document file and its active supplier assignments. Historical response records are retained for audit purposes.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel data-testid="cancel-delete-supplier-agreement-button">Cancel</AlertDialogCancel><AlertDialogAction onClick={deleteAgreement} data-testid="confirm-delete-supplier-agreement-button">Delete document</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </div>;
}
