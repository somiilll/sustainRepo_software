/**
 * ESG Records Data Entry Component
 * 
 * Operational ESG data management with draft support.
 * Wraps existing ESGRecords functionality with enhanced features:
 * - Save as draft
 * - Version history
 * - Draft indicator
 * - Discard draft option
 */

import { useDuplicateEvidenceCheck } from './DuplicateEvidenceDialog';
import { esgEvidenceScope } from '../lib/evidenceHash';
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useOrganization } from '../contexts/OrganizationContext';
import { formatDateTime as formatDateTimeUtil } from '../utils/dateTimeUtils';
import axios from 'axios';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { Card } from './ui/card';
import WorkforceDataTable from './WorkforceDataTable';
import { WORKFORCE_TABLE_MAP, workforceSupplementaryFields } from './CategoryFieldsForm';
import EvidenceFileLink from './EvidenceFileLink';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Badge } from './ui/badge';
import { Textarea } from './ui/textarea';
import { Checkbox } from './ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { MonthYearPicker } from './ui/month-year-picker';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from './ui/dialog';
import { toast } from 'sonner';
import { ImportedRecordModal, DynamicFieldRenderer } from './ESGRecords';
import { HierarchicalFields, hasFieldTree } from './HierarchicalFields';
import { OperationalStatusBadge, ApprovalStatusBadge } from './tasks/StatusBadge';
import {
  createDraftEvidence,
  deleteEvidenceFiles,
  draftEvidence,
  getEvidenceFileId,
  persistedEvidence,
  revokeDraftEvidence,
  revokeDraftEvidences,
  toEvidencePayload,
  uploadDraftEvidences,
} from '../lib/draftEvidence';
import { 
  Plus, Search, Filter, History, FileText, Upload, 
  ChevronLeft, ChevronRight, Loader2, Building2, Calendar,
  Trash2, Edit2, Eye, X, Save, FileEdit, RefreshCw,
  CheckCircle2, Clock, AlertTriangle, Lock, Link2, Paperclip, Download, TrendingUp, Send,
  ArrowUpDown, ArrowUp, ArrowDown, Undo2
} from 'lucide-react';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = BACKEND_URL;

// Months for monthly reporting
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const formatUpdatedAt = (timestamp, timezone) => {
  if (!timestamp) return null;
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return null;
  return {
    date: formatDateTimeUtil(date, timezone, { hour: undefined, minute: undefined, hour12: undefined, day: '2-digit' }),
    time: new Intl.DateTimeFormat('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: timezone }).format(date).toLowerCase(),
  };
};

// Sortable header component for table columns
const SortableTableHead = ({ label, sortKey, currentSort, onSort, className = '' }) => {
  const isActive = currentSort.key === sortKey;
  const Icon = isActive ? (currentSort.direction === 'asc' ? ArrowUp : ArrowDown) : ArrowUpDown;
  
  return (
    <TableHead className={`h-11 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 ${className}`} data-testid={`metrics-${sortKey}-column-heading`}>
      <button
        onClick={() => onSort(sortKey)}
        className="flex items-center gap-1 transition-colors hover:text-emerald-800"
        data-testid={`metrics-sort-${sortKey}-button`}
      >
        <span>{label}</span>
        <Icon className={`w-3 h-3 ${isActive ? 'text-emerald-600' : 'text-stone-400'}`} />
      </button>
    </TableHead>
  );
};

// "Others" is a virtual category that groups: Climate Change, Material, Other Emissions
const OTHERS_CATEGORIES = ['Material', 'Other Emissions'];
const isOthersCategory = (category) => category === 'Others';

/**
 * ESG Records Data Entry
 * 
 * @param {string} section - 'environment' | 'social' | 'governance'
 * @param {string} framework - 'BRSR' | 'GRI' etc.
 * @param {string} mode - 'list' | 'add'
 * @param {function} onRecordAdded - Callback when record is added
 * @param {string} preFilterCategory - Pre-selected category from URL
 * @param {string} preFilterSubcategory - Pre-selected subcategory from URL
 */
const isFuturePeriodStart = (startYear, startMonth) => {
  const now = new Date();
  return startYear > now.getFullYear() || (startYear === now.getFullYear() && startMonth > now.getMonth() + 1);
};
const isFutureMonthOption = (monthNum, year, isFinancial) =>
  isFuturePeriodStart(isFinancial && monthNum <= 3 ? Number(year) + 1 : Number(year), monthNum);
const isFutureQuarterOption = (quarter, year, isFinancial) => {
  const index = ['Q1', 'Q2', 'Q3', 'Q4'].indexOf(quarter);
  const startMonth = (isFinancial ? [4, 7, 10, 1] : [1, 4, 7, 10])[index];
  return isFuturePeriodStart(isFinancial && quarter === 'Q4' ? Number(year) + 1 : Number(year), startMonth);
};
const todayIso = () => new Date().toISOString().slice(0, 10);

const ALL_REPORTING_TYPES = ['daily', 'weekly', 'monthly', 'quarterly', 'yearly'];
const REPORTING_TYPE_LABELS = { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly', quarterly: 'Quarterly', yearly: 'Yearly' };
const FREQUENCY_TO_REPORTING_TYPE = { daily: 'daily', weekly: 'weekly', monthly: 'monthly', quarterly: 'quarterly', yearly: 'yearly', annually: 'yearly' };
const toReportingTypes = (list) => [...new Set((list || []).map(f => FREQUENCY_TO_REPORTING_TYPE[f]).filter(Boolean))];

// Subcategory's ESG-config types, narrowed to what the user is assigned (per facility when one is chosen)
const reportingTypeOptions = (info, facilityId, keepType) => {
  if (!info) return ALL_REPORTING_TYPES;
  const allowed = toReportingTypes(info.allowed_frequencies);
  let types = allowed.length ? allowed : ALL_REPORTING_TYPES;
  if (info.by_facility) {
    const by = info.by_facility;
    const raw = facilityId === 'org_level' ? by.org_level : (facilityId ? by[facilityId] : Object.values(by).flat());
    const assigned = toReportingTypes(raw);
    const narrowed = types.filter(t => assigned.includes(t));
    if (narrowed.length) types = narrowed;
  }
  if (keepType && !types.includes(keepType)) types = [...types, keepType];
  return ALL_REPORTING_TYPES.filter(t => types.includes(t));
};

// Records saved without a category_id (e.g. GHG-derived Energy) are matched to their category by name.
const findCategoryId = (categories, record) => {
  const sameName = categories.filter(c => c.category === record.category && c.subcategory === record.subcategory);
  const exact = sameName.find(c => (c.sub_subcategory || '') === (record.sub_subcategory || ''));
  return (exact || sameName[0])?.id;
};

export default function ESGRecordsDataEntry({ 
  section, 
  framework = 'BRSR', 
  mode = 'list', 
  onRecordAdded,
  preFilterCategory = '',
  preFilterSubcategory = '',
  preFilterFrequency = '',
  preFilterPeriodStart = '',
  ocrWaterPrefill = null,
  onOcrWaterImported = null,
}) {
  const { token, user } = useAuth();
  const { timezone } = useOrganization();
  const [loading, setLoading] = useState(true);
  const [records, setRecords] = useState([]);
  const [drafts, setDrafts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [facilities, setFacilities] = useState([]);
  const [stats, setStats] = useState(null);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, total_pages: 0 });
  
  // Filters - Initialize from URL params if provided
  const [filters, setFilters] = useState({
    category: preFilterCategory || 'all',
    subcategory: preFilterSubcategory || '',
    status: 'all',
    facility_id: 'all',
    period_start: '',
    period_end: '',
    search: ''
  });
  
  // Sorting state
  const [sort, setSort] = useState({ key: null, direction: 'desc' });
  
  // Bulk selection state
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);
  
  // Modal states
  const [showVersionsModal, setShowVersionsModal] = useState(false);
  const [showImportedModal, setShowImportedModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [isReadOnlyRecord, setIsReadOnlyRecord] = useState(false);
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [selectedCategory, setSelectedCategory] = useState(null);
  const [editData, setEditData] = useState({});
  const [versions, setVersions] = useState([]);
  const [saving, setSaving] = useState({});
  const recordsFetchSequence = useRef(0);
  
  // Add/Edit form state
  // Map filling_frequency to reporting_type
  const getReportingTypeFromFrequency = (freq) => {
    const map = {
      'daily': 'daily',
      'weekly': 'weekly', 
      'monthly': 'monthly',
      'quarterly': 'quarterly',
      'annually': 'yearly',
      'yearly': 'yearly'
    };
    return map[freq?.toLowerCase()] || 'monthly';
  };

  // Parse period_start to extract date components based on frequency
  const getPeriodFieldsFromDate = (periodStart, frequency) => {
    if (!periodStart) return {};
    
    // Extract date parts directly from string to avoid timezone issues
    // period_start can be "2026-01-02" or "2026-01-02T00:00:00" or "2026-01-02 00:00:00"
    const dateStr = periodStart.split('T')[0].split(' ')[0]; // Get just YYYY-MM-DD
    const parts = dateStr.split('-');
    if (parts.length < 3) return {};
    
    const year = parseInt(parts[0], 10);
    const month = parseInt(parts[1], 10); // 1-indexed (1=Jan, 2=Feb, etc.)
    const day = parseInt(parts[2], 10);
    
    if (isNaN(year) || isNaN(month) || isNaN(day)) return {};
    
    const freq = frequency?.toLowerCase();
    
    if (freq === 'daily' || freq === 'weekly') {
      // Return the date string directly in YYYY-MM-DD format
      return { reporting_date: dateStr };
    } else if (freq === 'monthly') {
      // Return month as string number to match dropdown value
      return { reporting_year: year, reporting_month: String(month) };
    } else if (freq === 'quarterly') {
      const quarter = Math.ceil(month / 3);
      return { reporting_year: year, reporting_quarter: `Q${quarter}` };
    } else if (freq === 'yearly' || freq === 'annually') {
      return { reporting_year: year };
    }
    
    return { reporting_year: year };
  };

  const initialPeriodFields = getPeriodFieldsFromDate(preFilterPeriodStart, preFilterFrequency);

  const [formData, setFormData] = useState({
    category: preFilterCategory || '',
    subcategory: preFilterSubcategory || '',
    facility_id: '',
    reporting_type: preFilterFrequency ? getReportingTypeFromFrequency(preFilterFrequency) : 'monthly',
    reporting_year: initialPeriodFields.reporting_year || new Date().getFullYear(),
    reporting_month: initialPeriodFields.reporting_month || '',
    reporting_quarter: initialPeriodFields.reporting_quarter || '',
    reporting_date: initialPeriodFields.reporting_date || '',
    field_values: {},
    source_of_information: '',
    notes: '',
  });
  const [formErrors, setFormErrors] = useState({});
  const [addFormCategory, setAddFormCategory] = useState(null);

  useEffect(() => {
    if (mode !== 'add' || !ocrWaterPrefill) return;
    const periodStart = ocrWaterPrefill.billing_period?.start_date || '';
    const [year, month] = periodStart.split('-').map(Number);
    const sourceTypeMap = {
      'Municipal/Utility Water': 'Municipal',
      'Borewell/Groundwater': 'Ground Water',
      'Tanker Water': 'Third Party',
      'Rainwater Harvested': 'Rainwater',
    };
    const normalizedUnit = { l: 'Litres', litre: 'Litres', litres: 'Litres', kl: 'KL', kL: 'KL', m3: 'm³', 'm³': 'm³' }[String(ocrWaterPrefill.unit || '').toLowerCase()] || ocrWaterPrefill.unit || '';
    setFormData((current) => ({
      ...current,
      category: 'Water',
      subcategory: 'Consumption',
      facility_id: ocrWaterPrefill.facility_id || '',
      reporting_type: 'monthly',
      reporting_year: Number.isFinite(year) ? year : current.reporting_year,
      reporting_month: Number.isFinite(month) ? String(month) : current.reporting_month,
      field_values: {
        ...current.field_values,
        quantity: ocrWaterPrefill.quantity || '',
        unit: normalizedUnit,
        source_type: sourceTypeMap[ocrWaterPrefill.subcategory] || '',
      },
      source_of_information: ocrWaterPrefill.source_of_information || current.source_of_information,
      notes: ocrWaterPrefill.accounting_rationale || current.notes,
    }));
    fetchAddFormCategory('Water', 'Consumption');
  }, [mode, ocrWaterPrefill, categories]);

  // Evidence file states
  const [checkDuplicate, duplicateDialog] = useDuplicateEvidenceCheck();
  const [formEvidences, setFormEvidences] = useState([]);
  const [editEvidences, setEditEvidences] = useState([]);
  const [uploadingCount, setUploadingCount] = useState(0);
  const uploadingEvidence = uploadingCount > 0;
  const pendingEditEvidenceDeletionIds = useRef(new Set());

  const handleEvidenceUpload = async (files, isEdit = false) => {
    if (!files || files.length === 0) return;
    setUploadingCount(c => c + 1);
    const addedThisBatch = [];
    try {
      for (const file of Array.from(files)) {
        if (file.size > 5 * 1024 * 1024) {
          toast.error(`${file.name} exceeds 5MB limit`);
          continue;
        }
        const { proceed, sha256, reuse } = await checkDuplicate(file, esgEvidenceScope(section, metricCategory), [...(isEdit ? editEvidences : formEvidences), ...addedThisBatch]);
        if (reuse) {
          const reused = {
            id: reuse.file_id, file_id: reuse.file_id, filename: reuse.filename || file.name,
            file_type: reuse.content_type?.split('/')[1] || file.name.split('.').pop() || 'unknown',
            file_size: reuse.size || file.size, upload_url: reuse.url, sha256_hash: sha256,
            uploaded_at: new Date().toISOString(), uploaded_by: user?.id || '', reused: true,
          };
          addedThisBatch.push(reused);
          if (isEdit) setEditEvidences(prev => [...prev, reused]);
          else setFormEvidences(prev => [...prev, reused]);
          toast.success(`${file.name} linked to the existing file`);
          continue;
        }
        if (!proceed) continue;
        const evidence = createDraftEvidence(file, { sha256_hash: sha256 });
        addedThisBatch.push(evidence);
        if (isEdit) setEditEvidences(prev => [...prev, evidence]);
        else setFormEvidences(prev => [...prev, evidence]);
        toast.success(`${file.name} uploaded`);
      }
    } finally {
      setUploadingCount(c => c - 1);
    }
  };

  const removeEvidence = async (evidenceId, isEdit = false) => {
    const collection = isEdit ? editEvidences : formEvidences;
    const evidence = collection.find((item) => item.id === evidenceId);
    const uploadedFileId = getEvidenceFileId(evidence);
    if (evidence?.is_draft) revokeDraftEvidence(evidence);
    if (isEdit && !evidence?.is_draft && uploadedFileId) pendingEditEvidenceDeletionIds.current.add(uploadedFileId);
    if (isEdit) {
      setEditEvidences(prev => prev.filter(e => e.id !== evidenceId));
    } else {
      setFormEvidences(prev => prev.filter(e => e.id !== evidenceId));
    }
  };
  const [reportingYearType, setReportingYearType] = useState('financial_year');

  const headers = { Authorization: `Bearer ${token}` };

  // Update filters when preFilter props change (from URL) - ONLY for add mode
  useEffect(() => {
    if (mode === 'add' && preFilterCategory) {
      const periodFields = getPeriodFieldsFromDate(preFilterPeriodStart, preFilterFrequency);
      console.log('ESGRecordsDataEntry - preFilterPeriodStart:', preFilterPeriodStart, 'preFilterFrequency:', preFilterFrequency, 'periodFields:', periodFields);
      
      // Don't pre-set category for "Others" - let user choose from Climate Change, Material, Other Emissions
      const categoryToSet = isOthersCategory(preFilterCategory) ? '' : preFilterCategory;
      
      setFormData(prev => ({
        ...prev,
        category: categoryToSet,
        subcategory: preFilterSubcategory || '',
        reporting_type: preFilterFrequency ? getReportingTypeFromFrequency(preFilterFrequency) : prev.reporting_type,
        ...periodFields,
      }));
    }
  }, [preFilterCategory, preFilterSubcategory, preFilterFrequency, preFilterPeriodStart, mode]);

  useEffect(() => {
    if (mode !== 'list') return;
    setFilters(prev => ({
      ...prev,
      category: preFilterCategory || 'all',
      subcategory: preFilterSubcategory || '',
    }));
    setPagination(prev => ({ ...prev, page: 1 }));
  }, [mode, preFilterCategory, preFilterSubcategory]);

  // Fetch category config when categories are loaded and preFilter is set (for add mode)
  useEffect(() => {
    // Skip fetching category config for "Others" since it's a virtual category
    if (mode === 'add' && preFilterCategory && preFilterSubcategory && categories.length > 0 && !isOthersCategory(preFilterCategory)) {
      fetchAddFormCategory(preFilterCategory, preFilterSubcategory);
    } else if (mode === 'add' && preFilterCategory && !preFilterSubcategory) {
      setAddFormCategory(null);
    }
  }, [preFilterCategory, preFilterSubcategory, categories, mode]);

  // Fetch base data
  useEffect(() => {
    fetchCategories();
    fetchFacilities();
    fetchReportingYearType();
  }, [section]);

  // With an approval workflow, facilities come from the user's assignments for the chosen metric
  const metricCategory = mode === 'add' ? formData.category : editData?.category;
  const metricSubcategory = mode === 'add' ? formData.subcategory : editData?.subcategory;
  useEffect(() => {
    if (!metricCategory || !metricSubcategory) return;
    axios.get(`${API}/api/esg-assignments/kpi-access/facilities/list`, {
      headers, params: { category: metricCategory, subcategory: metricSubcategory },
    }).then((res) => setFacilities(res.data.facilities || []))
      .catch((error) => console.error('Failed to fetch assigned facilities:', error));
  }, [metricCategory, metricSubcategory]);

  const [freqInfo, setFreqInfo] = useState(null);
  useEffect(() => {
    setFreqInfo(null);
    if (!metricCategory || !metricSubcategory) return;
    axios.get(`${API}/api/esg-assignments/kpi-access/frequencies`, {
      headers, params: { category: metricCategory, subcategory: metricSubcategory },
    }).then((res) => setFreqInfo(res.data))
      .catch((error) => console.error('Failed to fetch reporting frequencies:', error));
  }, [metricCategory, metricSubcategory]);

  useEffect(() => {
    const isFinancial = reportingYearType === 'financial_year';
    const { reporting_month: month, reporting_quarter: quarter, reporting_year: year } = formData;
    if (month && isFutureMonthOption(Number(month), year, isFinancial)) setFormData(prev => ({ ...prev, reporting_month: '' }));
    if (quarter && isFutureQuarterOption(quarter, year, isFinancial)) setFormData(prev => ({ ...prev, reporting_quarter: '' }));
  }, [formData.reporting_year, formData.reporting_month, formData.reporting_quarter, reportingYearType]);

  const addTypeOptions = useMemo(() => reportingTypeOptions(freqInfo, formData.facility_id), [freqInfo, formData.facility_id]);
  const editTypeOptions = useMemo(() => reportingTypeOptions(freqInfo, editData?.facility_id, editData?.reporting_type), [freqInfo, editData?.facility_id, editData?.reporting_type]);

  useEffect(() => {
    if (mode !== 'add' || !freqInfo || addTypeOptions.includes(formData.reporting_type)) return;
    const preferred = FREQUENCY_TO_REPORTING_TYPE[freqInfo.default_frequency];
    setFormData(prev => ({ ...prev, reporting_type: addTypeOptions.includes(preferred) ? preferred : addTypeOptions[0] }));
  }, [mode, freqInfo, addTypeOptions, formData.reporting_type]);

  const fetchReportingYearType = async () => {
    try {
      const res = await axios.get(`${API}/api/organizations/my`, { headers });
      setReportingYearType(res.data.reporting_year_type || 'financial_year');
    } catch (error) {
      console.error('Failed to fetch reporting year type:', error);
    }
  };

  useEffect(() => {
    if (mode === 'list') {
      fetchRecords();
      fetchDrafts();
      fetchStats();
    }
  }, [section, filters, pagination.page, mode]);

  const fetchCategories = async () => {
    try {
      const res = await axios.get(`${API}/api/esg-records/categories/${section}`, {
        headers
      });
      setCategories(res.data.categories || []);
    } catch (error) {
      console.error('Failed to fetch categories:', error);
    }
  };

  const fetchFacilities = async () => {
    try {
      const res = await axios.get(`${API}/api/facilities`, { headers });
      setFacilities(res.data.facilities || res.data || []);
    } catch (error) {
      console.error('Failed to fetch facilities:', error);
    } finally {
      if (mode === 'add') setLoading(false);
    }
  };

  // Handle sort toggle
  const handleSort = (key) => {
    setSort(prev => ({
      key,
      direction: prev.key === key && prev.direction === 'asc' ? 'desc' : 'asc'
    }));
  };

  // Get period string for sorting
  const getPeriodSortValue = (record) => {
    const rp = record.reporting_period || {};
    const year = rp.year || rp.financial_year || rp.calendar_year || 0;
    const month = rp.month || '00';
    const quarter = rp.quarter || '';
    // Create sortable string: YYYY-MM or YYYY-QQ
    if (quarter) {
      const qNum = quarter.replace('Q', '');
      return `${year}-Q${qNum}`;
    }
    return `${year}-${String(month).padStart(2, '0')}`;
  };

  // Sorted records
  const sortedRecords = useMemo(() => {
    if (!sort.key) return records;
    
    return [...records].sort((a, b) => {
      let aVal, bVal;
      
      switch (sort.key) {
        case 'category':
          aVal = `${a.category || ''} ${a.subcategory || ''}`.toLowerCase();
          bVal = `${b.category || ''} ${b.subcategory || ''}`.toLowerCase();
          break;
        case 'facility':
          aVal = (a.facility_name || 'zzz').toLowerCase(); // 'zzz' puts Org Level at end
          bVal = (b.facility_name || 'zzz').toLowerCase();
          break;
        case 'period':
          aVal = getPeriodSortValue(a);
          bVal = getPeriodSortValue(b);
          break;
        case 'status':
          aVal = (a.operational_status || a.status || '').toLowerCase();
          bVal = (b.operational_status || b.status || '').toLowerCase();
          break;
        case 'updated':
          aVal = a.updated_at || a.created_at || '';
          bVal = b.updated_at || b.created_at || '';
          break;
        default:
          return 0;
      }
      
      if (aVal < bVal) return sort.direction === 'asc' ? -1 : 1;
      if (aVal > bVal) return sort.direction === 'asc' ? 1 : -1;
      return 0;
    });
  }, [records, sort]);

  const fetchRecords = async () => {
    const requestSequence = ++recordsFetchSequence.current;
    setLoading(true);
    try {
      const params = {
        page: pagination.page,
        limit: pagination.limit,
      };
      const isFrameworkNeutralEnergyList = section === 'environment'
        && (filters.category === 'Energy' || preFilterCategory === 'Energy');
      if (!isFrameworkNeutralEnergyList) params.framework = framework;
      
      // Handle "Others" as a virtual category that maps to multiple real categories
      if (isOthersCategory(filters.category) || isOthersCategory(preFilterCategory)) {
        params.categories = OTHERS_CATEGORIES.join(',');
      } else if (filters.category && filters.category !== 'all') {
        params.category = filters.category;
      }
      
      if (filters.status && filters.status !== 'all') params.status = filters.status;
      if (filters.facility_id && filters.facility_id !== 'all') params.facility_id = filters.facility_id;
      if (filters.period_start) params.period_start = filters.period_start;
      if (filters.period_end) params.period_end = filters.period_end;
      if (filters.search) params.search = filters.search;

      const res = await axios.get(`${API}/api/esg-records/records/${section}`, {
        params,
        headers
      });
      if (requestSequence !== recordsFetchSequence.current) return;
      setRecords(res.data.records || []);
      setPagination(prev => ({
        ...prev,
        total: res.data.total || 0,
        total_pages: res.data.total_pages || 0
      }));
    } catch (error) {
      if (requestSequence !== recordsFetchSequence.current) return;
      console.error('Failed to fetch records:', error);
    } finally {
      if (requestSequence === recordsFetchSequence.current) setLoading(false);
    }
  };

  const fetchDrafts = async () => {
    try {
      const res = await axios.get(`${API}/api/esg-records/drafts/${section}`, { headers });
      setDrafts(res.data.drafts || []);
    } catch (error) {
      console.error('Failed to fetch drafts:', error);
      setDrafts([]);
    }
  };

  const fetchStats = async () => {
    try {
      const params = {};
      // Handle "Others" as a virtual category
      if (isOthersCategory(filters.category) || isOthersCategory(preFilterCategory)) {
        params.categories = OTHERS_CATEGORIES.join(',');
      } else if (filters.category && filters.category !== 'all') {
        params.category = filters.category;
      }
      if (filters.subcategory) params.subcategory = filters.subcategory;
      const res = await axios.get(`${API}/api/esg-records/stats/${section}`, { params, headers });
      setStats(res.data);
    } catch (error) {
      console.error('Failed to fetch stats:', error);
    }
  };

  const fetchVersions = async (recordId) => {
    try {
      const res = await axios.get(`${API}/api/esg-records/records/${section}/${recordId}/versions`, { headers });
      setVersions(res.data.versions || []);
    } catch (error) {
      console.error('Failed to fetch versions:', error);
      setVersions([]);
    }
  };

  // Fetch category config for add form when category+subcategory selected
  const fetchAddFormCategory = async (category, subcategory) => {
    if (!category || !subcategory) {
      setAddFormCategory(null);
      return;
    }
    const cat = categories.find(c => c.category === category && c.subcategory === subcategory);
    if (cat?.id) {
      try {
        const res = await axios.get(`${API}/api/esg-records/categories/${section}/${cat.id}`, { headers });
        setAddFormCategory(res.data);
      } catch (err) {
        console.error('Failed to fetch category config:', err);
        setAddFormCategory(null);
      }
    } else {
      setAddFormCategory(null);
    }
  };

  // Save record (final save)
  const handleSaveRecord = async (asDraft = false) => {
    // Validate
    const errors = {};
    if (!formData.category) errors.category = 'Required';
    if (!formData.subcategory) errors.subcategory = 'Required';
    if (formData.reporting_type === 'monthly' && !formData.reporting_month) errors.reporting_month = 'Month is required';
    if (formData.reporting_type === 'quarterly' && !formData.reporting_quarter) errors.reporting_quarter = 'Quarter is required';
    if (['daily', 'weekly'].includes(formData.reporting_type) && !formData.reporting_date) errors.reporting_date = 'Date is required';
    
    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      const messages = {
        category: 'Select a category before saving',
        subcategory: 'Select a subcategory before saving',
        reporting_month: 'Select a reporting month before saving',
        reporting_quarter: 'Select a reporting quarter before saving',
        reporting_date: 'Select a reporting date before saving',
      };
      toast.error(messages[Object.keys(errors)[0]] || 'Please complete the required fields before saving');
      return;
    }

    setSaving(prev => ({ ...prev, form: true }));
    try {
      // Find category_id
      const cat = categories.find(c => c.category === formData.category && c.subcategory === formData.subcategory);
      
      // Build reporting_period object based on type
      const reportingPeriod = {
        reporting_type: formData.reporting_type,
      };
      
      if (formData.reporting_type === 'daily' || formData.reporting_type === 'weekly') {
        reportingPeriod.date = formData.reporting_date;
      } else if (formData.reporting_type === 'monthly') {
        // For financial year, calculate actual calendar year based on month
        // FY runs Apr-Mar, so Jan/Feb/Mar belong to the next calendar year
        let actualYear = formData.reporting_year;
        if (reportingYearType === 'financial_year') {
          const monthNum = typeof formData.reporting_month === 'number' 
            ? formData.reporting_month 
            : MONTHS.indexOf(formData.reporting_month) + 1;
          // Jan (1), Feb (2), Mar (3) belong to next calendar year in FY
          if (monthNum >= 1 && monthNum <= 3) {
            actualYear = formData.reporting_year + 1;
          }
        }
        reportingPeriod.year = actualYear;
        reportingPeriod.month = formData.reporting_month;
      } else if (formData.reporting_type === 'quarterly') {
        reportingPeriod.year = formData.reporting_year;
        reportingPeriod.quarter = formData.reporting_quarter;
        reportingPeriod.year_type = reportingYearType === 'calendar_year' ? 'calendar' : 'financial';
        if (reportingPeriod.year_type === 'financial') {
          reportingPeriod.financial_year = `FY ${formData.reporting_year}-${formData.reporting_year + 1}`;
        } else {
          reportingPeriod.calendar_year = `CY ${formData.reporting_year}`;
        }
      } else if (formData.reporting_type === 'yearly') {
        reportingPeriod.year = formData.reporting_year;
        reportingPeriod.year_type = reportingYearType === 'calendar_year' ? 'calendar' : 'financial';
        if (reportingPeriod.year_type === 'financial') {
          reportingPeriod.financial_year = `FY ${formData.reporting_year}-${formData.reporting_year + 1}`;
        } else {
          reportingPeriod.calendar_year = `CY ${formData.reporting_year}`;
        }
      }
      
      const payload = {
        category: formData.category,
        subcategory: formData.subcategory,
        category_id: cat?.id,
        facility_id: formData.facility_id === 'org_level' ? null : (formData.facility_id || null),
        record_level: formData.facility_id && formData.facility_id !== 'org_level' ? 'facility' : 'organization',
        reporting_period: reportingPeriod,
        field_values: formData.field_values,
        evidence_files: persistedEvidence(formEvidences).map(toEvidencePayload),
        source_of_information: formData.source_of_information,
        notes: formData.notes,
        status: asDraft ? 'draft' : 'completed',  // Send status to backend
      };

      const response = await axios.post(`${API}/api/esg-records/records/${section}`, payload, { headers });
      const recordId = response.data?.record?.id;
      const uploadResult = await uploadDraftEvidences({
        items: draftEvidence(formEvidences),
        uploadUrl: `${API}/api/upload/evidence?bucket_type=esg_metrics&folder=${section}&evidence_scope=${encodeURIComponent(esgEvidenceScope(section, metricCategory))}`,
        headers,
        mapUploaded: (uploaded, draft) => ({
          id: uploaded.file_id,
          file_id: uploaded.file_id,
          filename: draft.filename,
          file_type: draft.file_type,
          file_size: draft.file_size,
          upload_url: uploaded.url,
          uploaded_at: new Date().toISOString(),
          uploaded_by: user?.id || '',
        }),
      });
      if (uploadResult.uploaded.length > 0 && recordId) {
        try {
          await axios.put(`${API}/api/esg-records/records/${section}/${recordId}`, {
            evidence_files: [...payload.evidence_files, ...uploadResult.uploaded],
          }, { headers });
        } catch (error) {
          await deleteEvidenceFiles(uploadResult.uploaded.map(getEvidenceFileId), `${API}/api`, headers);
          throw error;
        }
      }
      if (uploadResult.failed.length > 0) {
        toast.error(`Metric saved, but ${uploadResult.failed.length} evidence file(s) could not be uploaded.`);
      }
      
      toast.success(asDraft ? 'Saved as draft' : 'Metric saved');
      
      // Reset form
      setFormData({
        category: '',
        subcategory: '',
        facility_id: '',
        reporting_type: 'monthly',
        reporting_year: new Date().getFullYear(),
        reporting_month: '',
        reporting_quarter: '',
        reporting_date: '',
        field_values: {},
        source_of_information: '',
        notes: '',
      });
      setFormErrors({});
      setAddFormCategory(null);
      revokeDraftEvidences(formEvidences);
      setFormEvidences([]);
      
      if (onRecordAdded) onRecordAdded();
    } catch (error) {
      console.error('Failed to save record:', error);
      // Handle Pydantic validation errors (array of objects) or string detail
      const detail = error.response?.data?.detail;
      let errorMsg = 'Failed to save metric';
      if (typeof detail === 'string') {
        errorMsg = detail;
      } else if (Array.isArray(detail) && detail.length > 0) {
        errorMsg = detail.map(e => e.msg || e.message || JSON.stringify(e)).join(', ');
      }
      toast.error(errorMsg);
    } finally {
      setSaving(prev => ({ ...prev, form: false }));
    }
  };

  // Save existing record as draft
  const saveAsDraft = async (record) => {
    setSaving(prev => ({ ...prev, [record.id]: true }));
    try {
      await axios.post(
        `${API}/api/esg-records/records/${section}/${record.id}/draft`,
        { status: 'draft' },
        { headers }
      );
      toast.success('Saved as draft');
      fetchRecords();
      fetchDrafts();
    } catch (error) {
      toast.error('Failed to save as draft');
    } finally {
      setSaving(prev => ({ ...prev, [record.id]: false }));
    }
  };

  // Discard draft
  const discardDraft = async (recordId) => {
    setSaving(prev => ({ ...prev, [`discard_${recordId}`]: true }));
    try {
      await axios.delete(`${API}/api/esg-records/drafts/${section}/${recordId}`, { headers });
      toast.success('Draft discarded');
      fetchRecords();
      fetchDrafts();
    } catch (error) {
      toast.error('Failed to discard draft');
    } finally {
      setSaving(prev => ({ ...prev, [`discard_${recordId}`]: false }));
    }
  };

  // Delete record
  const handleDelete = async (record) => {
    if (!window.confirm(`Delete this ${record.category} record?`)) return;
    
    setSaving(prev => ({ ...prev, [`delete_${record.id}`]: true }));
    try {
      await axios.delete(`${API}/api/esg-records/records/${section}/${record.id}`, { headers });
      toast.success('Record deleted');
      fetchRecords();
      fetchStats();
    } catch (error) {
      toast.error('Failed to delete record');
    } finally {
      setSaving(prev => ({ ...prev, [`delete_${record.id}`]: false }));
    }
  };

  // Bulk selection handlers
  const handleSelectRecord = (id) => {
    setSelectedIds(prev => {
      const newSet = new Set(prev);
      if (newSet.has(id)) {
        newSet.delete(id);
      } else {
        newSet.add(id);
      }
      return newSet;
    });
  };

  const handleSelectAll = () => {
    if (selectedIds.size === sortedRecords.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(sortedRecords.map(r => r.id)));
    }
  };

  const handleBulkDelete = async () => {
    if (selectedIds.size === 0) return;
    
    if (!window.confirm(`Delete ${selectedIds.size} record(s)? This action cannot be undone.`)) {
      return;
    }
    
    setBulkDeleting(true);
    try {
      // Track results for each delete request to handle approval workflows
      let deletedCount = 0;
      let queuedForApprovalCount = 0;
      let failedCount = 0;
      
      // Process each delete individually to handle approval workflow responses
      for (const id of Array.from(selectedIds)) {
        try {
          const response = await axios.delete(`${API}/api/esg-records/records/${section}/${id}`, { headers });
          // Check if queued for approval vs direct delete
          if (response.data?.message?.toLowerCase().includes('submitted for approval')) {
            queuedForApprovalCount++;
          } else {
            deletedCount++;
          }
        } catch (error) {
          failedCount++;
        }
      }
      
      // Show appropriate toast messages based on results
      if (deletedCount > 0) {
        toast.success(`${deletedCount} record(s) deleted`);
      }
      if (queuedForApprovalCount > 0) {
        toast.info(`${queuedForApprovalCount} record(s) submitted for approval`);
      }
      if (failedCount > 0) {
        toast.error(`${failedCount} record(s) could not be deleted`);
      }
      
      setSelectedIds(new Set());
      fetchRecords();
      fetchStats();
    } catch (error) {
      toast.error('Failed to delete some records');
    } finally {
      setBulkDeleting(false);
    }
  };

  // View version history
  const viewVersions = async (record) => {
    setSelectedRecord(record);
    await fetchVersions(record.id);
    setShowVersionsModal(true);
  };

  // View imported record details
  const viewImportedRecord = (record) => {
    setSelectedRecord(record);
    setShowImportedModal(true);
  };

  // Open edit modal
  // Deep link from Repo-Pilot: ?record=<id> opens that entry once the list has loaded, then removes the parameter.
  const [deepLinkParams, setDeepLinkParams] = useSearchParams();
  useEffect(() => {
    const id = deepLinkParams.get('record');
    if (!id || loading) return;
    const target = records.find((r) => r.id === id);
    if (target) openEditModal(target, !!target.is_locked || ['ghg_import', 'ghg_derived'].includes(target.source_type));
    else toast.info('This record is not in the current list. Change the reporting year or filters to see it.');
    const next = new URLSearchParams(deepLinkParams);
    next.delete('record');
    setDeepLinkParams(next, { replace: true });
  }, [loading, records, deepLinkParams]); // eslint-disable-line react-hooks/exhaustive-deps

  const openEditModal = async (record, readOnly = false) => {
    setSelectedRecord(record);
    setIsReadOnlyRecord(readOnly);
    revokeDraftEvidences(editEvidences);
    pendingEditEvidenceDeletionIds.current.clear();
    
    // Extract reporting period info
    const reportingPeriod = record.reporting_period || {};
    
    // Normalize month value - could be number (8), string number ("8"), or month name ("August")
    let normalizedMonth = reportingPeriod.month || '';
    if (normalizedMonth) {
      // If it's a number or numeric string, keep as string number for dropdown
      if (typeof normalizedMonth === 'number') {
        normalizedMonth = String(normalizedMonth);
      } else if (typeof normalizedMonth === 'string') {
        // Check if it's a month name and convert to number
        const monthIndex = MONTHS.indexOf(normalizedMonth);
        if (monthIndex !== -1) {
          normalizedMonth = String(monthIndex + 1); // Convert to 1-indexed string
        }
        // If it's already a numeric string like "8", keep it as is
      }
    }
    
    // If user has a pending proposal, show their proposed values instead of record values
    const hasPendingProposal = !!record._user_pending_proposal;
    const fieldValues = hasPendingProposal 
      ? (record._user_pending_proposal.proposed_values || record.field_values || {})
      : (record.field_values || {});
    
    setEditData({
      field_values: fieldValues,
      category: record.category || '',
      subcategory: record.subcategory || '',
      notes: record.notes || '',
      source_of_information: record.source_of_information || '',
      // Reporting period fields
      reporting_type: reportingPeriod.reporting_type || 'monthly',
      reporting_year: reportingPeriod.year || new Date().getFullYear(),
      reporting_month: normalizedMonth,
      reporting_quarter: reportingPeriod.quarter || '',
      reporting_date: reportingPeriod.date || '',
      // Facility/org level
      facility_id: record.facility_id || '',
      record_level: record.record_level || 'organization',
      // Track if viewing pending proposal
      _viewing_pending_proposal: hasPendingProposal,
      _rejection_reason: record.approval_status === 'rejected' ? (record.rejection_reason || 'No reason given') : '',
    });
    
    // Fetch category config for dynamic fields
    const categoryId = record.category_id || findCategoryId(categories, record);
    if (categoryId) {
      try {
        const res = await axios.get(
          `${API}/api/esg-records/categories/${section}/${categoryId}`,
          { headers }
        );
        setSelectedCategory(res.data);
      } catch (err) {
        console.error('Failed to fetch category config:', err);
        setSelectedCategory(null);
      }
    }
    // Load existing evidences
    setEditEvidences(record.evidence_files || []);
    
    setShowEditModal(true);
  };

  // Save edited record
  const handleSaveEdit = async (asDraft = false) => {
    if (!selectedRecord) return;
    const yearlyType = reportingYearType === 'calendar_year' ? 'calendar' : 'financial';

    if (editData.reporting_type === 'monthly' && !editData.reporting_month) return toast.error('Select a reporting month before saving');
    if (editData.reporting_type === 'quarterly' && !editData.reporting_quarter) return toast.error('Select a reporting quarter before saving');
    if (['daily', 'weekly'].includes(editData.reporting_type) && !editData.reporting_date) return toast.error('Select a reporting date before saving');
    
    setSaving(prev => ({ ...prev, edit: true }));
    try {
      // Build reporting_period object based on type
      const reportingPeriod = {
        reporting_type: editData.reporting_type,
      };
      
      if (editData.reporting_type === 'daily' || editData.reporting_type === 'weekly') {
        reportingPeriod.date = editData.reporting_date;
      } else if (editData.reporting_type === 'monthly') {
        // For financial year, calculate actual calendar year based on month
        // FY runs Apr-Mar, so Jan/Feb/Mar belong to the next calendar year
        let actualYear = editData.reporting_year;
        if (reportingYearType === 'financial_year') {
          const monthNum = typeof editData.reporting_month === 'number' 
            ? editData.reporting_month 
            : MONTHS.indexOf(editData.reporting_month) + 1;
          // Jan (1), Feb (2), Mar (3) belong to next calendar year in FY
          if (monthNum >= 1 && monthNum <= 3) {
            actualYear = editData.reporting_year + 1;
          }
        }
        reportingPeriod.year = actualYear;
        reportingPeriod.month = editData.reporting_month;
      } else if (editData.reporting_type === 'quarterly') {
        reportingPeriod.year = editData.reporting_year;
        reportingPeriod.quarter = editData.reporting_quarter;
        reportingPeriod.year_type = yearlyType;
        if (yearlyType === 'financial') {
          reportingPeriod.financial_year = `FY ${editData.reporting_year}-${editData.reporting_year + 1}`;
        } else {
          reportingPeriod.calendar_year = `CY ${editData.reporting_year}`;
        }
      } else if (editData.reporting_type === 'yearly') {
        reportingPeriod.year = editData.reporting_year;
        reportingPeriod.year_type = yearlyType;
        if (yearlyType === 'financial') {
          reportingPeriod.financial_year = `FY ${editData.reporting_year}-${editData.reporting_year + 1}`;
        } else {
          reportingPeriod.calendar_year = `CY ${editData.reporting_year}`;
        }
      }
      
      const baseEvidence = persistedEvidence(editEvidences).map(toEvidencePayload);
      const updatePayload = {
        field_values: editData.field_values,
        notes: editData.notes,
        source_of_information: editData.source_of_information,
        evidence_files: baseEvidence,
        status: asDraft ? 'draft' : 'completed',
        reporting_period: reportingPeriod,
        facility_id: editData.facility_id === 'org_level' ? null : (editData.facility_id || null),
        record_level: editData.facility_id && editData.facility_id !== 'org_level' ? 'facility' : 'organization',
      };
      await axios.put(
        `${API}/api/esg-records/records/${section}/${selectedRecord.id}`,
        updatePayload,
        { headers }
      );
      const uploadResult = await uploadDraftEvidences({
        items: draftEvidence(editEvidences),
        uploadUrl: `${API}/api/upload/evidence?bucket_type=esg_metrics&folder=${section}&evidence_scope=${encodeURIComponent(esgEvidenceScope(section, metricCategory))}`,
        headers,
        mapUploaded: (uploaded, draft) => ({
          id: uploaded.file_id,
          file_id: uploaded.file_id,
          filename: draft.filename,
          file_type: draft.file_type,
          file_size: draft.file_size,
          upload_url: uploaded.url,
          uploaded_at: new Date().toISOString(),
          uploaded_by: user?.id || '',
        }),
      });
      if (uploadResult.uploaded.length > 0) {
        try {
          await axios.put(`${API}/api/esg-records/records/${section}/${selectedRecord.id}`, {
            evidence_files: [...baseEvidence, ...uploadResult.uploaded],
            ...(asDraft ? { status: 'draft' } : {}),
          }, { headers });
        } catch (error) {
          await deleteEvidenceFiles(uploadResult.uploaded.map(getEvidenceFileId), `${API}/api`, headers);
          throw error;
        }
      }
      const deletionFailures = asDraft ? 0 : await deleteEvidenceFiles(pendingEditEvidenceDeletionIds.current, `${API}/api`, headers);
      pendingEditEvidenceDeletionIds.current.clear();
      revokeDraftEvidences(editEvidences);
      if (uploadResult.failed.length || deletionFailures) {
        toast.error(`Metric saved, but ${uploadResult.failed.length + deletionFailures} evidence change(s) could not be completed.`);
      }
      
      toast.success(asDraft ? 'Saved as draft' : 'Metric updated');
      setShowEditModal(false);
      setSelectedRecord(null);
      setSelectedCategory(null);
      fetchRecords();
      fetchDrafts();
    } catch (error) {
      console.error('Failed to update record:', error);
      const errorDetail = error.response?.data?.detail;
      
      // Handle structured error response (object with error/message)
      if (errorDetail && typeof errorDetail === 'object') {
        // Show the message, and if rejection reason exists, show it too
        const message = errorDetail.message || 'Failed to update record';
        if (errorDetail.rejection_reason) {
          toast.error(`${message}\n\nRejection reason: ${errorDetail.rejection_reason}`);
        } else {
          toast.error(message);
        }
      } else {
        toast.error(errorDetail || 'Failed to update record');
      }
    } finally {
      setSaving(prev => ({ ...prev, edit: false }));
    }
  };

  // Discard edit (close modal without saving)
  const discardEdit = () => {
    revokeDraftEvidences(editEvidences);
    pendingEditEvidenceDeletionIds.current.clear();
    setEditEvidences([]);
    setShowEditModal(false);
    setSelectedRecord(null);
    setSelectedCategory(null);
    setEditData({});
  };

  /**
   * Render dual status badges for a record using the new architecture:
   * - status: operational completion (completed, draft, reopened, etc.)
   * - approval_status: governance state (not_required, pending_approval, approved, rejected)
   * 
   * Legacy status mapping:
   * - 'saved' → completed (no approval needed)
   * - 'submitted' → completed (check approval_status for whether approval is needed)
   * - null/undefined → pending
   * 
   * Multi-proposal workflow:
   * - If user has a pending proposal (_user_pending_proposal), show "Awaiting Approval"
   */
  const renderRecordStatusBadges = (record, isLocked = false) => {
    if (isLocked) {
      return (
        <Badge className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200/60 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-800 shadow-sm" data-testid={`metric-status-imported-${record.id}`}>
          <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-emerald-100"><CheckCircle2 className="h-3 w-3 text-emerald-700" /></span>
          Imported from GHG Module
        </Badge>
      );
    }
    
    const operationalStatus = record.status;
    const approvalStatus = record.approval_status;
    const hasPendingProposal = !!record._user_pending_proposal;
    
    // Draft status - show draft badge
    if (operationalStatus === 'draft') {
      return (
        <Badge className="bg-yellow-100 text-yellow-700 gap-1">
          <FileEdit className="w-3 h-3" />
          Draft
        </Badge>
      );
    }
    
    // Map legacy statuses to new dual-status architecture
    let displayStatus = operationalStatus;
    let displayApprovalStatus = approvalStatus;
    
    // If user has a pending proposal, show "pending_approval" regardless of record status
    if (hasPendingProposal) {
      displayApprovalStatus = 'pending_approval';
    }
    // Legacy 'saved' status = completed with no approval needed
    else if (operationalStatus === 'saved') {
      displayStatus = 'completed';
      displayApprovalStatus = 'not_required';
    }
    // Legacy 'submitted' status - only show approval if approval_status explicitly says so
    else if (operationalStatus === 'submitted') {
      displayStatus = 'completed';
      // If approval_status is not set, assume no approval workflow (legacy data)
      displayApprovalStatus = approvalStatus || 'not_required';
    }
    // No status (pending/null)
    else if (!operationalStatus || operationalStatus === 'pending') {
      displayStatus = 'pending';
      displayApprovalStatus = 'not_required';
    }
    // For new dual-status records, use approval_status as-is
    else {
      displayApprovalStatus = approvalStatus || 'not_required';
    }
    
    const operationalBadge = displayStatus === 'completed' ? (
      <Badge className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200/60 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-800 shadow-sm" data-testid={`metric-status-completed-${record.id}`}>
        <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-emerald-100"><CheckCircle2 className="h-3 w-3 text-emerald-700" /></span>
        Completed
      </Badge>
    ) : <OperationalStatusBadge status={displayStatus} showIcon={true} />;

    return (
      <div className="flex items-center gap-1.5 flex-wrap">
        {operationalBadge}
        <ApprovalStatusBadge approvalStatus={displayApprovalStatus} showIcon={true} />
      </div>
    );
  };

  // Get subcategories for selected category
  const getSubcategories = () => {
    if (!formData.category) return [];
    return [...new Set(
      categories
        .filter(c => c.category === formData.category && c.subcategory)
        .map(c => c.subcategory)
    )];
  };

  // Render Add Metric Form
  if (mode === 'add') {
    const hasFields = WORKFORCE_TABLE_MAP[formData.subcategory] || addFormCategory?.fields?.length > 0;
    const yearLabel = reportingYearType === 'financial_year' ? 'Financial Year' : (formData.reporting_type === 'yearly' && reportingYearType === 'calendar_year' ? 'Calendar Year' : 'Year');

    return (
      <div className="flex gap-6 items-start rounded-xl bg-white p-5" data-testid="add-metric-layout">
        {duplicateDialog}
        {/* ── Left Panel: Selection ── */}
        <Card className="w-[320px] shrink-0 p-5 sticky top-4 space-y-4 bg-stone-50/70" data-testid="add-metric-left-panel">
          <h3 className="text-base font-semibold flex items-center gap-2">
            <Plus className="w-4 h-4 text-emerald-600" />
            Add Metric
          </h3>

          <div className="space-y-2">
            <Label className="text-xs">Category *</Label>
            <Select 
              value={formData.category} 
              onValueChange={(v) => {
                setFormErrors(prev => ({ ...prev, category: undefined }));
                setFormData(prev => ({ ...prev, category: v, subcategory: '', field_values: {} }));
                setAddFormCategory(null);
              }}
              disabled={!!preFilterCategory && !isOthersCategory(preFilterCategory)}
            >
              <SelectTrigger className={`h-9 ${formErrors.category ? 'border-red-500' : ''}`}>
                <SelectValue placeholder="Select category" />
              </SelectTrigger>
              <SelectContent>
                {isOthersCategory(preFilterCategory)
                  ? OTHERS_CATEGORIES.map(cat => <SelectItem key={cat} value={cat}>{cat}</SelectItem>)
                  : [...new Set(categories.map(c => c.category))].map(cat => <SelectItem key={cat} value={cat}>{cat}</SelectItem>)
                }
              </SelectContent>
            </Select>
            {formErrors.category && <p className="text-xs text-red-500">{formErrors.category}</p>}
          </div>

          <div className="space-y-2">
            <Label className="text-xs">Subcategory</Label>
            <Select 
              value={formData.subcategory} 
              onValueChange={(v) => {
                setFormErrors(prev => ({ ...prev, subcategory: undefined }));
                setFormData(prev => ({ ...prev, subcategory: v, field_values: {} }));
                fetchAddFormCategory(formData.category, v);
              }}
              disabled={!formData.category}
            >
              <SelectTrigger className={`h-9 ${formErrors.subcategory ? 'border-red-500' : ''}`} data-testid="add-metric-subcategory-select"><SelectValue placeholder="Select subcategory" /></SelectTrigger>
              <SelectContent>
                {getSubcategories().map(sub => <SelectItem key={sub} value={sub}>{sub}</SelectItem>)}
              </SelectContent>
            </Select>
            {formErrors.subcategory && <p className="text-xs text-red-500" data-testid="add-metric-subcategory-error">{formErrors.subcategory}</p>}
          </div>

          <div className="space-y-2">
            <Label className="text-xs">Facility</Label>
            <Select 
              value={formData.facility_id} 
              onValueChange={(v) => setFormData(prev => ({ ...prev, facility_id: v }))}
            >
              <SelectTrigger className="h-9"><SelectValue placeholder="Organization level" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="org_level">Organization Level</SelectItem>
                {facilities.map(fac => <SelectItem key={fac.id} value={fac.id}>{fac.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label className="text-xs">Reporting Period</Label>
            <Select 
              value={formData.reporting_type} 
              onValueChange={(v) => setFormData(prev => ({ ...prev, reporting_type: v }))}
            >
              <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
              <SelectContent>
                {addTypeOptions.map(t => <SelectItem key={t} value={t}>{REPORTING_TYPE_LABELS[t]}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          {['monthly', 'quarterly', 'yearly'].includes(formData.reporting_type) && (
            <div className="space-y-2">
              <Label className="text-xs">{yearLabel}</Label>
              <Select 
                key={`year-${reportingYearType}-${formData.reporting_type}`}
                value={String(formData.reporting_year)} 
                onValueChange={(v) => setFormData(prev => ({ ...prev, reporting_year: parseInt(v) }))}
              >
                <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Array.from({ length: 5 }, (_, i) => new Date().getFullYear() - i + 1).map(year => (
                    <SelectItem key={year} value={String(year)}>
                      {reportingYearType === 'financial_year' ? `FY ${year}-${year + 1}` : (formData.reporting_type === 'yearly' ? `CY ${year}` : year)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {['daily', 'weekly'].includes(formData.reporting_type) && (
            <div className="space-y-2">
              <Label className="text-xs">Date</Label>
              <Input 
                className="h-9"
                type="date" 
                max={todayIso()}
                value={formData.reporting_date || ''} 
                onChange={(e) => { setFormErrors(prev => ({ ...prev, reporting_date: undefined })); setFormData(prev => ({ ...prev, reporting_date: e.target.value })); }}
              />
            </div>
          )}

          {formData.reporting_type === 'monthly' && (
            <div className="space-y-2">
              <Label className="text-xs">Month *</Label>
              <Select 
                value={formData.reporting_month} 
                onValueChange={(v) => { setFormErrors(prev => ({ ...prev, reporting_month: undefined })); setFormData(prev => ({ ...prev, reporting_month: v })); }}
              >
                <SelectTrigger className={`h-9 ${formErrors.reporting_month ? 'border-red-500' : ''}`} data-testid="add-metric-month-select"><SelectValue placeholder="Select month" /></SelectTrigger>
                <SelectContent>
                  {MONTHS.map((month, idx) => <SelectItem key={month} value={String(idx + 1)} disabled={isFutureMonthOption(idx + 1, formData.reporting_year, reportingYearType === 'financial_year')}>{month}</SelectItem>)}
                </SelectContent>
              </Select>
              {formErrors.reporting_month && <p className="text-xs text-red-500">{formErrors.reporting_month}</p>}
            </div>
          )}

          {/* Quarter (if quarterly) */}
          {formData.reporting_type === 'quarterly' && (
            <div className="space-y-2">
              <Label className="text-xs">Quarter *</Label>
              <Select 
                value={formData.reporting_quarter} 
                onValueChange={(v) => { setFormErrors(prev => ({ ...prev, reporting_quarter: undefined })); setFormData(prev => ({ ...prev, reporting_quarter: v })); }}
              >
                <SelectTrigger className="h-9"><SelectValue placeholder="Select quarter" /></SelectTrigger>
                <SelectContent>
                  {['Q1', 'Q2', 'Q3', 'Q4'].map(q => <SelectItem key={q} value={q} disabled={isFutureQuarterOption(q, formData.reporting_year, reportingYearType === 'financial_year')}>{q}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          )}
        </Card>

        {/* ── Right Panel: Data Entry ── */}
        <div className="flex-1 min-w-0" data-testid="add-metric-right-panel">
          {!hasFields ? (
            <Card className="p-10 text-center border-dashed">
              <div className="text-stone-400 space-y-2">
                <FileText className="w-10 h-10 mx-auto opacity-50" />
                <p className="font-medium text-stone-500">Select a category to begin</p>
                <p className="text-sm">Choose a category and subcategory from the left panel to load the data entry fields.</p>
              </div>
            </Card>
          ) : (
            <Card className="p-5 space-y-5">
              {/* Dynamic Category Fields */}
              {WORKFORCE_TABLE_MAP[formData.subcategory] ? (
                <div className="space-y-4">
                  <WorkforceDataTable
                    config={WORKFORCE_TABLE_MAP[formData.subcategory]}
                    fieldValues={formData.field_values}
                    onChange={(fv) => setFormData(prev => ({ ...prev, field_values: fv }))}
                    isEditing={true}
                  />
                  {workforceSupplementaryFields(addFormCategory?.fields).length > 0 && (
                    <HierarchicalFields
                      fields={workforceSupplementaryFields(addFormCategory.fields)}
                      values={formData.field_values || {}}
                      onChange={(update) => setFormData(prev => ({ ...prev, field_values: update(prev.field_values || {}) }))}
                      testIdPrefix="add-workforce-extra"
                    />
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  {hasFieldTree(addFormCategory.fields) ? (
                    <HierarchicalFields
                      fields={addFormCategory.fields}
                      values={formData.field_values || {}}
                      onChange={(update) => setFormData(prev => ({ ...prev, field_values: update(prev.field_values || {}) }))}
                      testIdPrefix="add-metric-field"
                    />
                  ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {addFormCategory.fields.map(field => (
                      <DynamicFieldRenderer
                        key={field.field_key}
                        field={field}
                        value={formData.field_values?.[field.field_key]}
                        onChange={(val) => setFormData(prev => ({
                          ...prev,
                          field_values: { ...prev.field_values, [field.field_key]: val }
                        }))}
                        unitValue={formData.field_values?.[`${field.field_key}_unit`]}
                        onUnitChange={(unit) => setFormData(prev => ({
                          ...prev,
                          field_values: { ...prev.field_values, [`${field.field_key}_unit`]: unit }
                        }))}
                        testIdPrefix="add-metric-field"
                      />
                    ))}
                  </div>
                  )}
                </div>
              )}

              {/* Source & Notes */}
              <div className="pt-4 border-t space-y-4">
                <div className="space-y-2">
                  <Label className="text-xs">Source of Information</Label>
                  <Input
                    value={formData.source_of_information}
                    onChange={(e) => setFormData(prev => ({ ...prev, source_of_information: e.target.value }))}
                    placeholder="e.g., Utility Bill, Vendor Invoice..."
                    className="rounded-[10px]"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-xs">Notes</Label>
                  <Textarea
                    value={formData.notes}
                    onChange={(e) => setFormData(prev => ({ ...prev, notes: e.target.value }))}
                    placeholder="Additional notes or comments..."
                    rows={3}
                    className="rounded-[10px]"
                  />
                </div>
              </div>

              {/* Evidence */}
              <div className="pt-4 border-t space-y-3">
                <Label className="text-xs flex items-center gap-1.5">
                  <Paperclip className="w-3.5 h-3.5" /> Evidence Files
                </Label>
                {formEvidences.length > 0 && (
                  <div className="space-y-1.5">
                    {formEvidences.map(ev => (
                      <div key={ev.id} className="flex items-center gap-2 p-2 bg-stone-50 rounded text-sm">
                        <FileText className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                        <span className="flex-1 truncate">{ev.filename}</span>
                        <span className="text-xs text-stone-400">{(ev.file_size / 1024).toFixed(0)}KB</span>
                        <EvidenceFileLink evidence={ev} testId={`add-metric-evidence-view-${ev.id}`} />
                        <button type="button" onClick={() => removeEvidence(ev.id, false)} className="text-red-400 hover:text-red-600" data-testid={`add-metric-evidence-remove-${ev.id}`}>
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                <div
                  className="border-2 border-dashed border-stone-300 rounded-lg p-3 text-center hover:border-emerald-400 transition-colors cursor-pointer"
                  onClick={() => document.getElementById('add-evidence-upload')?.click()}
                >
                  <input id="add-evidence-upload" type="file" className="hidden" multiple
                    onChange={(e) => { handleEvidenceUpload(e.target.files, false); e.target.value = ''; }}
                    data-testid="add-metric-evidence-file-input"
                  />
                  {uploadingEvidence
                    ? <Loader2 className="w-4 h-4 animate-spin mx-auto text-emerald-600" />
                    : <>
                        <Upload className="w-4 h-4 mx-auto text-stone-400 mb-1" />
                        <p className="text-xs text-stone-500">Drop files or click to select (max 5MB each)</p>
                      </>
                  }
                </div>
              </div>

              {/* Actions */}
              <div className="flex justify-end gap-3 pt-4 border-t">
                <Button variant="outline" onClick={() => handleSaveRecord(true)} disabled={saving.form || uploadingEvidence}
                  className="border-yellow-300 text-yellow-700 hover:bg-yellow-50" data-testid="add-metric-save-draft-button">
                  {saving.form ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <FileEdit className="w-4 h-4 mr-2" />}
                  Save as Draft
                </Button>
                <Button onClick={() => handleSaveRecord(false)} disabled={saving.form || uploadingEvidence}
                  className="bg-emerald-600 hover:bg-emerald-700" data-testid="add-metric-save-button">
                  {saving.form ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Save className="w-4 h-4 mr-2" />}
                  Save Metric
                </Button>
              </div>
            </Card>
          )}
        </div>
      </div>
    );
  }

  // Render List View
  return (
    <div className="space-y-5" data-testid="esg-metrics-ledger">
      {duplicateDialog}
      {/* Stats */}
      {stats && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Card className="min-h-[88px] rounded-lg border-stone-200 bg-white p-4 shadow-sm" data-testid="metrics-total-card">
            <div className="flex h-full items-center gap-4">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700" data-testid="metrics-total-icon"><TrendingUp className="h-5 w-5" /></span>
              <div><div className="text-2xl font-bold leading-none text-emerald-950">{stats.total || 0}</div><div className="mt-1.5 text-xs font-medium text-stone-500">Total Metrics</div></div>
            </div>
          </Card>
          <Card className="min-h-[88px] rounded-lg border-stone-200 bg-white p-4 shadow-sm" data-testid="metrics-drafts-card">
            <div className="flex h-full items-center gap-4">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-amber-50 text-amber-700" data-testid="metrics-drafts-icon"><FileText className="h-5 w-5" /></span>
              <div><div className="text-2xl font-bold leading-none text-amber-600">{stats.drafts || 0}</div><div className="mt-1.5 text-xs font-medium text-stone-500">Drafts</div></div>
            </div>
          </Card>
          <Card className="min-h-[88px] rounded-lg border-stone-200 bg-white p-4 shadow-sm" data-testid="metrics-submitted-card">
            <div className="flex h-full items-center gap-4">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-blue-50 text-blue-600" data-testid="metrics-submitted-icon"><Send className="h-5 w-5" /></span>
              <div><div className="text-2xl font-bold leading-none text-blue-600">{stats.pending_approval || 0}</div><div className="mt-1.5 text-xs font-medium text-stone-500">Awaiting Approval</div></div>
            </div>
          </Card>
          <Card className="min-h-[88px] rounded-lg border-stone-200 bg-white p-4 shadow-sm" data-testid="metrics-approved-card">
            <div className="flex h-full items-center gap-4">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700" data-testid="metrics-approved-icon"><CheckCircle2 className="h-5 w-5" /></span>
              <div><div className="text-2xl font-bold leading-none text-emerald-600">{stats.approved || 0}</div><div className="mt-1.5 text-xs font-medium text-stone-500">Approved</div></div>
            </div>
          </Card>
        </div>
      )}

      {/* Filters */}
      <Card className="rounded-xl border border-stone-200/80 bg-stone-50/90 p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-text-muted" />
            <span className="text-sm font-medium">Filters:</span>
          </div>
          
          {(!preFilterCategory || isOthersCategory(preFilterCategory)) && (
            <Select value={filters.category} onValueChange={(v) => setFilters(prev => ({ ...prev, category: v }))}>
            <SelectTrigger className="h-9 w-[150px] rounded-lg border-stone-200 bg-white" data-testid="metrics-category-filter">
                <SelectValue placeholder="Category" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Categories</SelectItem>
                {[...new Set(categories.map(c => c.category))].map(cat => (
                  <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          <Select value={filters.status} onValueChange={(v) => setFilters(prev => ({ ...prev, status: v }))}>
            <SelectTrigger className="h-9 w-[130px] rounded-lg border-stone-200 bg-white" data-testid="metrics-status-filter">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              <SelectItem value="draft">Draft</SelectItem>
              <SelectItem value="completed">Completed</SelectItem>
              <SelectItem value="awaiting_approval">Awaiting Approval</SelectItem>
              <SelectItem value="approved">Approved</SelectItem>
            </SelectContent>
          </Select>

          <Select value={filters.facility_id} onValueChange={(v) => setFilters(prev => ({ ...prev, facility_id: v }))}>
            <SelectTrigger className="h-9 w-[170px] rounded-lg border-stone-200 bg-white" data-testid="metrics-facility-filter">
              <SelectValue placeholder="Facility" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All facilities &amp; org-level</SelectItem>
              {facilities.map(fac => (
                <SelectItem key={fac.id} value={fac.id}>{fac.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <div className="flex min-w-0 flex-wrap items-center gap-2" data-testid="metrics-period-range-filter">
            <MonthYearPicker
              value={filters.period_start}
              onChange={(value) => setFilters(prev => ({
                ...prev,
                period_start: value,
                period_end: prev.period_end && prev.period_end < value ? '' : prev.period_end,
              }))}
              maxDate={filters.period_end || undefined}
              disableFuture={true}
              placeholder="Start period"
              className="h-9 w-[180px] rounded-lg border-stone-200 bg-white text-sm hover:border-stone-300 hover:bg-white"
              data-testid="metrics-period-start-input"
            />
            <span className="text-xs font-medium text-stone-400" aria-hidden="true">→</span>
            <MonthYearPicker
              value={filters.period_end}
              onChange={(value) => setFilters(prev => ({ ...prev, period_end: value }))}
              minDate={filters.period_start || undefined}
              disableFuture={true}
              placeholder="End period"
              className="h-9 w-[180px] rounded-lg border-stone-200 bg-white text-sm hover:border-stone-300 hover:bg-white"
              data-testid="metrics-period-end-input"
            />
            {(filters.period_start || filters.period_end) && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setFilters(prev => ({ ...prev, period_start: '', period_end: '' }))}
                className="h-8 w-8 rounded-md text-stone-400 hover:bg-stone-200/70 hover:text-stone-700"
                aria-label="Clear period range"
                title="Clear period range"
                data-testid="metrics-period-clear-button"
              >
                <X className="h-4 w-4" />
              </Button>
            )}
          </div>

          <div className="flex-1 max-w-xs">
            <Input
              placeholder="Search..."
              value={filters.search}
              onChange={(e) => setFilters(prev => ({ ...prev, search: e.target.value }))}
              className="h-9 rounded-lg border-stone-200 bg-white"
              data-testid="metrics-search-input"
            />
          </div>

          <Button variant="outline" size="sm" onClick={() => { fetchRecords(); fetchDrafts(); }} className="rounded-lg" data-testid="metrics-refresh-button">
            <RefreshCw className="w-4 h-4 mr-2" />
            Refresh
          </Button>
        </div>
      </Card>

      {/* Bulk Actions Bar */}
      {selectedIds.size > 0 && (
        <Card className="flex items-center justify-between rounded-xl border-amber-200 bg-amber-50 p-3">
          <span className="text-sm text-amber-800">
            {selectedIds.size} record{selectedIds.size > 1 ? 's' : ''} selected
          </span>
          <Button
            size="sm"
            variant="destructive"
            onClick={handleBulkDelete}
            disabled={bulkDeleting}
            className="bg-red-600 hover:bg-red-700"
          >
            {bulkDeleting ? (
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            ) : (
              <Trash2 className="w-4 h-4 mr-2" />
            )}
            Delete Selected
          </Button>
        </Card>
      )}

      {/* Records Table */}
      <Card className="overflow-hidden rounded-xl border border-stone-200 bg-white shadow-sm" data-testid="metrics-table-surface">
        <Table>
          <TableHeader className="bg-stone-50/80">
            <TableRow className="border-b border-stone-200 hover:bg-transparent">
              <TableHead className="h-11 w-10 px-4">
                <Checkbox
                  checked={sortedRecords.length > 0 && selectedIds.size === sortedRecords.length}
                  onCheckedChange={handleSelectAll}
                  data-testid="metrics-select-all-checkbox"
                />
              </TableHead>
              <SortableTableHead label="Category" sortKey="category" currentSort={sort} onSort={handleSort} />
              <SortableTableHead label="Facility" sortKey="facility" currentSort={sort} onSort={handleSort} />
              <SortableTableHead label="Period" sortKey="period" currentSort={sort} onSort={handleSort} />
              <SortableTableHead label="Status" sortKey="status" currentSort={sort} onSort={handleSort} />
              <SortableTableHead label="Last Updated" sortKey="updated" currentSort={sort} onSort={handleSort} />
              <TableHead className="h-11 px-4 text-right text-[11px] font-semibold uppercase tracking-wider text-stone-500" data-testid="metrics-actions-column-heading">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={7} className="text-center py-8">
                  <Loader2 className="w-6 h-6 animate-spin mx-auto text-emerald-600" />
                </TableCell>
              </TableRow>
            ) : records.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="text-center py-8 text-text-muted">
                  No metrics found
                </TableCell>
              </TableRow>
            ) : (
              sortedRecords.map(record => {
                const hasDraft = record._user_draft || drafts.some(d => d.record_id === record.id);
                const hasEditDraft = record._user_draft && record.status !== 'draft';
                const isImported = ['ghg_import', 'ghg_derived'].includes(record.source_type);
                const isLocked = record.is_locked || isImported;
                const reportingPeriod = record.reporting_period || {};
                const reportingMonth = reportingPeriod.month;
                const reportingYear = reportingPeriod.year;
                const updatedAt = formatUpdatedAt(record.updated_at || record.created_at, timezone);
                
                // For monthly/quarterly: show simple "Month Year" or "Q1 Year" format
                // For yearly: show "FY XXXX-XX" or "CY XXXX"
                let periodLabel = '-';
                if (reportingPeriod.reporting_type === 'yearly') {
                  periodLabel = reportingPeriod.financial_year || reportingPeriod.calendar_year || `FY ${reportingYear}-${reportingYear + 1}`;
                } else if (reportingPeriod.reporting_type === 'quarterly') {
                  periodLabel = `${reportingPeriod.quarter || ''} ${reportingPeriod.financial_year || reportingPeriod.calendar_year || reportingYear || ''}`.trim();
                } else if (reportingPeriod.reporting_type === 'monthly' || reportingPeriod.reporting_type === 'daily') {
                  // Simple format: "June 2026" or "Feb 2027"
                  const monthDisplay = reportingMonth 
                    ? (MONTHS[Number(reportingMonth) - 1] || reportingMonth)
                    : '';
                  periodLabel = `${monthDisplay} ${reportingYear || ''}`.trim() || '-';
                }
                
                return (
                  <TableRow key={record.id} className={`group border-b border-stone-100 transition-colors duration-150 hover:bg-stone-50/80 ${hasDraft ? 'bg-amber-50/55' : ''} ${isImported ? 'bg-emerald-50/20' : ''} ${selectedIds.has(record.id) ? 'bg-amber-50/70' : ''}`} data-testid={`metric-row-${record.id}`}>
                    <TableCell className="w-10 px-4 py-3.5">
                      <Checkbox
                        checked={selectedIds.has(record.id)}
                        onCheckedChange={() => handleSelectRecord(record.id)}
                        data-testid={`metric-select-checkbox-${record.id}`}
                      />
                    </TableCell>
                    <TableCell className="px-4 py-3.5">
                      <div className="flex items-center gap-2">
                        {isImported && (
                          <Badge className="flex items-center gap-1 rounded-md border border-emerald-200/60 bg-emerald-50 px-2 py-0.5 text-xs text-emerald-800">
                            <Link2 className="w-3 h-3" />
                            GHG
                          </Badge>
                        )}
                        <div>
                          <div className="text-sm font-semibold leading-tight text-emerald-950">{record.category}</div>
                          {record.subcategory && (
                            <div className="mt-0.5 text-xs leading-tight text-stone-500">{record.subcategory}</div>
                          )}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="px-4 py-3.5 text-sm font-medium text-stone-700">
                      {record.facility_name || (
                        <span className="text-text-muted">Org Level</span>
                      )}
                    </TableCell>
                    <TableCell className="px-4 py-3.5 text-sm font-medium text-stone-700">
                      {periodLabel}
                    </TableCell>
                    <TableCell className="px-4 py-3.5">
                      <div className="flex items-center gap-2">
                        {renderRecordStatusBadges(record, isLocked)}
                        {hasDraft && (
                          <Badge className="bg-yellow-100 text-yellow-700 text-xs">
                            Has Draft
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="px-4 py-3.5">
                      {updatedAt ? (
                        <div className="flex flex-col leading-snug" data-testid={`metric-updated-${record.id}`}>
                          <span className="text-xs font-medium text-stone-800">{updatedAt.date}</span>
                          <span className="text-[11px] text-stone-400">{updatedAt.time}</span>
                        </div>
                      ) : <span className="text-sm text-stone-400" data-testid={`metric-updated-${record.id}`}>-</span>}
                    </TableCell>
                    <TableCell className="px-4 py-3.5 text-right">
                      {isLocked ? (
                        /* Locked record - only view allowed */
                        <div className="flex justify-end gap-1 opacity-60 transition-opacity duration-150 group-hover:opacity-100 focus-within:opacity-100">
                          <Button
                            variant="ghost"
                            size="sm"
            onClick={() => openEditModal(record, record.source_type === 'ghg_derived')}
                            title="View Details"
                            data-testid={`view-imported-metric-button-${record.id}`}
                          >
                            <Eye className="w-4 h-4" />
                          </Button>
                          <div className="flex items-center px-2 text-emerald-600" title="Record locked - imported from GHG module" data-testid={`metric-locked-indicator-${record.id}`}>
                            <Lock className="w-4 h-4" />
                          </div>
                        </div>
                      ) : record.approval_status === 'rejected' ? (
                        /* Rejected record - show rejection reason; editing and saving resubmits it for approval */
                        <div className="flex items-center justify-end gap-2 opacity-60 transition-opacity duration-150 group-hover:opacity-100 focus-within:opacity-100">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => openEditModal(record)}
                            title="Edit and resubmit"
                            data-testid={`edit-metric-button-${record.id}`}
                          >
                            <Edit2 className="w-4 h-4" />
                          </Button>
                          {hasEditDraft && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => discardDraft(record.id)}
                              disabled={saving[`discard_${record.id}`]}
                              title="Discard draft and revert to saved values"
                              className="text-amber-700 hover:text-amber-800"
                              data-testid={`discard-draft-button-${record.id}`}
                            >
                              {saving[`discard_${record.id}`] ? <Loader2 className="w-4 h-4 animate-spin" /> : <Undo2 className="w-4 h-4" />}
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => viewVersions(record)}
                            title="View History"
                            data-testid={`view-metric-history-button-${record.id}`}
                          >
                            <History className="w-4 h-4" />
                          </Button>
                        </div>
                      ) : record.status === 'rejected' ? (
                        /* Legacy rejected status - same treatment */
                        <div className="flex items-center justify-end gap-2 opacity-60 transition-opacity duration-150 group-hover:opacity-100 focus-within:opacity-100">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => viewVersions(record)}
                            title="View History"
                            data-testid={`view-metric-history-button-${record.id}`}
                          >
                            <History className="w-4 h-4" />
                          </Button>
                        </div>
                      ) : (
                        /* Editable record */
                        <div className="flex justify-end gap-1 opacity-60 transition-opacity duration-150 group-hover:opacity-100 focus-within:opacity-100">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => openEditModal(record)}
                            title="Edit Metric"
                            data-testid={`edit-metric-button-${record.id}`}
                          >
                            <Edit2 className="w-4 h-4" />
                          </Button>
                          {hasEditDraft && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => discardDraft(record.id)}
                              disabled={saving[`discard_${record.id}`]}
                              title="Discard draft and revert to saved values"
                              className="text-amber-700 hover:text-amber-800"
                              data-testid={`discard-draft-button-${record.id}`}
                            >
                              {saving[`discard_${record.id}`] ? <Loader2 className="w-4 h-4 animate-spin" /> : <Undo2 className="w-4 h-4" />}
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => viewVersions(record)}
                            title="Version History"
                            data-testid={`view-metric-history-button-${record.id}`}
                          >
                            <History className="w-4 h-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleDelete(record)}
                            disabled={saving[`delete_${record.id}`]}
                            title="Delete"
                            className="text-red-600 hover:text-red-700"
                            data-testid={`delete-metric-button-${record.id}`}
                          >
                            {saving[`delete_${record.id}`] ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Trash2 className="w-4 h-4" />
                            )}
                          </Button>
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>

        {/* Pagination */}
        {pagination.total_pages > 1 && (
          <div className="flex items-center justify-between p-4 border-t">
            <span className="text-sm text-text-muted">
              Page {pagination.page} of {pagination.total_pages}
            </span>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPagination(prev => ({ ...prev, page: prev.page - 1 }))}
                disabled={pagination.page <= 1}
              >
                <ChevronLeft className="w-4 h-4" />
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPagination(prev => ({ ...prev, page: prev.page + 1 }))}
                disabled={pagination.page >= pagination.total_pages}
              >
                <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
          </div>
        )}
      </Card>

      {/* Version History Modal */}
      <Dialog open={showVersionsModal} onOpenChange={setShowVersionsModal}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <History className="w-5 h-5 text-emerald-600" />
              Version History
            </DialogTitle>
            <DialogDescription>
              {selectedRecord?.category} - {selectedRecord?.subcategory}
            </DialogDescription>
          </DialogHeader>
          
          <div className="space-y-4">
            {versions.length === 0 ? (
              <p className="text-center py-8 text-text-muted">No version history available</p>
            ) : (
              versions.map((version, idx) => {
                const approvalDiff = version.field_diffs?.find(diff => diff.field === 'approval_status');
                const isApproved = version.change_type === 'approved' || approvalDiff?.new_value === 'approved';
                const isRejected = version.change_type === 'rejected' || version.change_type === 'deletion_rejected' || approvalDiff?.new_value === 'rejected';
                const eventTitle = version.event_title || (version.change_type === 'deletion_rejected' ? 'Deletion Rejected' : version.change_type === 'deletion_requested' ? 'Deletion Requested' : isRejected ? 'Update Rejected' : isApproved ? 'Update Approved' : version.change_type === 'created' ? 'Created' : 'Updated');
                const isGreen = isApproved || version.change_type === 'created' || version.change_type === 'level_approved';
                const hasApproverOverride = isApproved && version.approver_edited && (version.submitted_field_diffs || []).length > 0;
                const visibleDiffs = hasApproverOverride ? [] : (version.field_diffs || []).filter(diff => diff.field !== 'approval_status');
                return (
                <Card key={version.id} className="p-4 border border-stone-200">
                  <div className="flex items-start gap-3">
                    <div className={`p-2 rounded-lg ${isRejected ? 'bg-red-100' : isGreen ? 'bg-green-100' : 'bg-blue-100'}`}>
                      <History className={`w-4 h-4 ${isRejected ? 'text-red-600' : isGreen ? 'text-green-600' : 'text-blue-600'}`} />
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center justify-between mb-2">
                        <Badge className={isRejected ? 'bg-red-100 text-red-700' : isGreen ? 'bg-green-100 text-green-700' : 'bg-blue-100 text-blue-700'}>
                          {eventTitle}
                        </Badge>
                        <span className="text-xs text-text-muted">
                          {formatDateTimeUtil(version.created_at, timezone, { second: '2-digit' })}
                        </span>
                      </div>
                      {isRejected ? (
                        <div className="text-sm text-text-secondary space-y-1">
                          {version.requested_by_name && <p>Requested by: <span className="font-medium">{version.requested_by_name}</span></p>}
                          <p>Rejected by: <span className="font-medium">{version.rejected_by_name || version.changed_by_name || 'Unknown'}</span></p>
                        </div>
                      ) : isApproved ? (
                        <div className="text-sm text-text-secondary space-y-1">
                          {version.requested_by_name && <p>Requested by: <span className="font-medium">{version.requested_by_name}</span></p>}
                          {(version.level_approvals || []).map((la) => (
                            <p key={la.level} data-testid={`version-level-approval-${la.level}`}>Level {la.level} of {la.total_levels} approved by: <span className="font-medium">{la.by}</span></p>
                          ))}
                          <p>Approved by: <span className="font-medium">{version.approved_by_name || version.changed_by_name || 'Unknown'}</span></p>
                        </div>
                      ) : version.change_type === 'awaiting' ? <p className="text-sm text-text-muted italic">Pending review</p> : <p className="text-sm text-text-secondary">{version.change_type === 'level_approved' ? 'Approved by' : version.change_type === 'submitted' ? 'Requested by' : 'By'}: <span className="font-medium">{version.changed_by_name || 'Unknown'}</span></p>}
                      {version.no_changes_note && <p className="text-xs text-text-muted mt-1" data-testid="version-no-changes-note">{version.no_changes_note}</p>}
                      {version.change_reason && (
                        <p className="text-sm text-text-muted mt-1">Reason: {version.change_reason}</p>
                      )}
                      {(version.approver_edits || []).map((edit, eIdx) => (
                        <p key={`edit-${eIdx}`} className="text-sm text-text-muted mt-1" data-testid="version-approver-edit">
                          Edited by <span className="font-medium">{edit.by_name || 'Approver'}</span> (Level {edit.level}): {(edit.fields || []).join(', ')}
                        </p>
                      ))}
                      
                      {/* Field Diffs - computed on API, not stored */}
                      {visibleDiffs.length > 0 && (
                        <div className="mt-3 pt-3 border-t border-stone-200">
                          <p className="text-xs font-semibold text-text-muted uppercase mb-2">{version.approver_modification_title || (isRejected ? 'Rejected Changes' : isApproved ? 'Approved Changes' : 'Changes Made')}</p>
                          <div className="space-y-2">
                            {visibleDiffs.map((change, cIdx) => (
                              <div key={cIdx} className="bg-stone-50 rounded-lg p-2 text-sm">
                                <p className="font-medium text-text-primary mb-1">{change.display_name}</p>
                                <div className="grid grid-cols-2 gap-2 text-xs">
                                  <div className="bg-red-50 p-2 rounded border border-red-100">
                                    <span className="text-red-600 font-medium block mb-1">{isRejected ? 'Current Approved Value' : 'Old'}</span>
                                    <span className="text-red-800 break-words">
                                      {change.old_value === null || change.old_value === undefined ? '(empty)' : 
                                       typeof change.old_value === 'object' ? JSON.stringify(change.old_value) : String(change.old_value)}
                                    </span>
                                  </div>
                                  <div className="bg-green-50 p-2 rounded border border-green-100">
                                    <span className="text-green-600 font-medium block mb-1">{isRejected ? 'Rejected Proposed Value' : isApproved ? 'New Approved Value' : 'New'}</span>
                                    <span className="text-green-800 break-words">
                                      {change.new_value === null || change.new_value === undefined ? '(empty)' : 
                                       typeof change.new_value === 'object' ? JSON.stringify(change.new_value) : String(change.new_value)}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                      {hasApproverOverride && (
                        <div className="mt-3 pt-3 border-t border-stone-200 space-y-3">
                          <div>
                            <p className="text-xs font-semibold text-text-muted uppercase mb-2">Submitted Changes</p>
                            {(version.submitted_field_diffs || []).map((change, cIdx) => (
                              <div key={`submitted-${cIdx}`} className="text-sm bg-blue-50 rounded p-2 mb-2">
                                <p className="font-medium text-text-primary mb-1">{change.display_name}</p>
                                <span className="text-red-600">Previous: {String(change.old_value ?? '(empty)')}</span>
                                <span className="mx-2 text-text-muted">→</span>
                                <span className="text-blue-700">Submitted by requester: {String(change.new_value ?? '(empty)')}</span>
                              </div>
                            ))}
                          </div>
                          {(version.approver_stages || []).length > 0 ? (
                            <div className="space-y-3" data-testid="version-approver-stages">
                              {version.approver_stages.map((stage, sIdx) => (
                                <div key={`stage-${sIdx}`}>
                                  <p className="text-xs font-semibold text-text-muted uppercase mb-2">Modified by {stage.by || 'approver'} (Level {stage.level})</p>
                                  {stage.diffs.map((change, cIdx) => (
                                    <div key={`stage-${sIdx}-${cIdx}`} className="text-sm bg-green-50 rounded p-2 mb-2">
                                      <p className="font-medium text-text-primary mb-1">{change.display_name}</p>
                                      <span className="text-blue-700">Before: {String(change.old_value ?? '(empty)')}</span>
                                      <span className="mx-2 text-text-muted">→</span>
                                      <span className="text-green-700">After: {String(change.new_value ?? '(empty)')}</span>
                                    </div>
                                  ))}
                                </div>
                              ))}
                              {!version.approver_stages.some((st) => st.level === (version.level_approvals?.[0]?.total_levels || version.level_approvals?.length + 1 || 1)) && (version.level_approvals || []).length > 0 && (
                                <p className="text-xs text-text-muted" data-testid="version-final-approval-note">Final approval by {version.approved_by_name || 'approver'}: no changes made</p>
                              )}
                            </div>
                          ) : (version.approver_field_diffs || []).length > 0 && (
                            <div>
                              <p className="text-xs font-semibold text-text-muted uppercase mb-2">Approver Modifications</p>
                              {version.approver_field_diffs.map((change, cIdx) => (
                                <div key={`approver-${cIdx}`} className="text-sm bg-green-50 rounded p-2 mb-2">
                                  <p className="font-medium text-text-primary mb-1">{change.display_name}</p>
                                  <span className="text-blue-700">Submitted: {String(change.old_value ?? '(empty)')}</span>
                                  <span className="mx-2 text-text-muted">→</span>
                                  <span className="text-green-700">Final approved by approver: {String(change.new_value ?? '(empty)')}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </Card>
              )})
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Edit Metric Modal */}
      <Dialog open={showEditModal} onOpenChange={(isOpen) => { if (!isOpen) discardEdit(); }}>
        <DialogContent className="max-w-4xl max-h-[85vh] overflow-y-auto" data-testid="edit-metric-dialog">
          <DialogHeader>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <DialogTitle className="flex items-center gap-2">
                  {isReadOnlyRecord ? <Lock className="w-5 h-5 text-emerald-600" /> : <Edit2 className="w-5 h-5 text-emerald-600" />}
                  {isReadOnlyRecord ? `${selectedRecord?.category ?? 'Metric'} Record Details` : 'Edit Metric'}
                </DialogTitle>
                <DialogDescription>
                  {selectedRecord?.category}
                  {selectedRecord?.subcategory && ` → ${selectedRecord.subcategory}`}
                </DialogDescription>
              </div>
              {isReadOnlyRecord && ['ghg_import', 'ghg_derived'].includes(selectedRecord?.source_type) && (
                <span className="text-xs text-emerald-700 sm:text-right" data-testid="ghg-derived-energy-read-only-notice">
                  Synced from GHG Module. Update the GHG source record to change these values.
                </span>
              )}
            </div>
          </DialogHeader>
          <div className={`space-y-4 py-4 ${isReadOnlyRecord ? 'pointer-events-none opacity-75' : ''}`} aria-readonly={isReadOnlyRecord}>
            {editData._rejection_reason && (
              <div className="bg-red-50 border border-red-200 rounded-lg p-3 flex items-start gap-3" data-testid="edit-metric-rejection-banner">
                <AlertTriangle className="w-5 h-5 text-red-600 mt-0.5" />
                <div>
                  <p className="font-medium text-red-800">Rejected by approver</p>
                  <p className="text-sm text-red-700 whitespace-pre-wrap">{editData._rejection_reason}</p>
                  <p className="mt-1 text-xs text-red-600">Update the data and save to send it for approval again.</p>
                </div>
              </div>
            )}
            {/* Pending Proposal Banner */}
            {editData._viewing_pending_proposal && (
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 flex items-start gap-3">
                <Clock className="w-5 h-5 text-amber-600 mt-0.5" />
                <div>
                  <p className="font-medium text-amber-800">Your Pending Proposal</p>
                  <p className="text-sm text-amber-700">
                    You are viewing your proposed changes that are awaiting approval. 
                    The original record values will remain unchanged until your proposal is approved.
                  </p>
                </div>
              </div>
            )}
            
            {/* Reporting Period Section */}
            <div className="space-y-3 pb-3 border-b">
              <p className="text-sm font-medium text-text-primary flex items-center gap-2">
                <Calendar className="w-4 h-4" />
                Reporting Period
              </p>
              
              <div className={`grid gap-3 ${editData.reporting_type === 'monthly' ? 'grid-cols-3' : 'grid-cols-2'}`}>
                {/* Reporting Type */}
                <div className="space-y-1">
                  <Label className="text-xs">Type</Label>
                  <Select
                    value={editData.reporting_type || 'monthly'}
                    onValueChange={(val) => setEditData(prev => ({ ...prev, reporting_type: val }))}
                  >
                    <SelectTrigger className="h-9">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {editTypeOptions.map(t => <SelectItem key={t} value={t}>{REPORTING_TYPE_LABELS[t]}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                
                {/* Year (for monthly, quarterly, yearly) */}
                {['monthly', 'quarterly', 'yearly'].includes(editData.reporting_type) && (
                  <div className="space-y-1">
                    <Label className="text-xs">{reportingYearType === 'financial_year' ? 'Financial Year' : 'Year'}</Label>
                    <Select
                      key={`edit-year-${reportingYearType}-${editData.reporting_type}`}
                      value={String(editData.reporting_year || new Date().getFullYear())}
                      onValueChange={(val) => setEditData(prev => ({ ...prev, reporting_year: parseInt(val) }))}
                    >
                      <SelectTrigger className="h-9">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {Array.from({ length: 10 }, (_, i) => new Date().getFullYear() - 5 + i).map(year => (
                          <SelectItem key={year} value={String(year)}>{reportingYearType === 'financial_year' ? `FY ${year}-${year + 1}` : year}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
                
                {/* Month (for monthly) */}
                {editData.reporting_type === 'monthly' && (
                  <div className="space-y-1">
                    <Label className="text-xs">Month</Label>
                    <Select
                      value={editData.reporting_month || ''}
                      onValueChange={(val) => setEditData(prev => ({ ...prev, reporting_month: val }))}
                    >
                      <SelectTrigger className="h-9">
                        <SelectValue placeholder="Select month" />
                      </SelectTrigger>
                      <SelectContent>
                        {MONTHS.map((month, idx) => (
                          <SelectItem key={month} value={String(idx + 1)} disabled={isFutureMonthOption(idx + 1, editData.reporting_year, reportingYearType === 'financial_year')}>{month}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
                
                {/* Quarter (for quarterly) */}
                {editData.reporting_type === 'quarterly' && (
                  <div className="space-y-1">
                    <Label className="text-xs">Quarter</Label>
                    <Select
                      value={editData.reporting_quarter || ''}
                      onValueChange={(val) => setEditData(prev => ({ ...prev, reporting_quarter: val }))}
                    >
                      <SelectTrigger className="h-9">
                        <SelectValue placeholder="Select quarter" />
                      </SelectTrigger>
                      <SelectContent>
                        {[['Q1', 'Jan-Mar', 'Apr-Jun'], ['Q2', 'Apr-Jun', 'Jul-Sep'], ['Q3', 'Jul-Sep', 'Oct-Dec'], ['Q4', 'Oct-Dec', 'Jan-Mar']].map(([q, calendarLabel, fiscalLabel]) => (
                          <SelectItem key={q} value={q} disabled={isFutureQuarterOption(q, editData.reporting_year, reportingYearType === 'financial_year')}>
                            {q} ({reportingYearType === 'financial_year' ? fiscalLabel : calendarLabel})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
                
                {/* Date (for daily/weekly) */}
                {['daily', 'weekly'].includes(editData.reporting_type) && (
                  <div className="space-y-1">
                    <Label className="text-xs">Date</Label>
                    <Input
                      type="date"
                      className="h-9"
                      max={todayIso()}
                      value={editData.reporting_date || ''}
                      onChange={(e) => setEditData(prev => ({ ...prev, reporting_date: e.target.value }))}
                    />
                  </div>
                )}
              </div>
            </div>
            
            {/* Facility / Organization Level */}
            <div className="space-y-2 pb-3 border-b">
              <Label className="flex items-center gap-2">
                <Building2 className="w-4 h-4" />
                Data Level
              </Label>
              <Select
                value={editData.facility_id || 'org_level'}
                onValueChange={(val) => setEditData(prev => ({ 
                  ...prev, 
                  facility_id: val,
                  record_level: val === 'org_level' ? 'organization' : 'facility'
                }))}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select level" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="org_level">Organization Level</SelectItem>
                  {facilities.map(f => (
                    <SelectItem key={f.id} value={f.id}>{f.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            
            {/* Dynamic Category Fields — table for workforce, individual fields for others */}
            {WORKFORCE_TABLE_MAP[editData.subcategory] ? (
              <div className="space-y-4">
                <WorkforceDataTable
                  config={WORKFORCE_TABLE_MAP[editData.subcategory]}
                  fieldValues={editData.field_values}
                  onChange={(fv) => setEditData(prev => ({ ...prev, field_values: fv }))}
                  isEditing={true}
                />
                {workforceSupplementaryFields(selectedCategory?.fields).length > 0 && (
                  <HierarchicalFields
                    fields={workforceSupplementaryFields(selectedCategory.fields)}
                    values={editData.field_values || {}}
                    onChange={(update) => setEditData(prev => ({ ...prev, field_values: update(prev.field_values || {}) }))}
                    testIdPrefix="edit-workforce-extra"
                  />
                )}
              </div>
            ) : selectedCategory?.fields?.length > 0 ? (
              <div className="space-y-3">
                <p className="text-sm font-medium text-text-primary">Category Fields</p>
                {hasFieldTree(selectedCategory.fields) ? (
                  <HierarchicalFields
                    fields={selectedCategory.fields}
                    values={editData.field_values || {}}
                    onChange={(update) => setEditData(prev => ({ ...prev, field_values: update(prev.field_values || {}) }))}
                    testIdPrefix="edit-metric-field"
                  />
                ) : selectedCategory.fields.map(field => (
                  <DynamicFieldRenderer
                    key={field.field_key}
                    field={field}
                    value={editData.field_values?.[field.field_key]}
                    onChange={(val) => setEditData(prev => ({
                      ...prev,
                      field_values: { ...prev.field_values, [field.field_key]: val }
                    }))}
                    unitValue={editData.field_values?.[`${field.field_key}_unit`]}
                    onUnitChange={(unit) => setEditData(prev => ({
                      ...prev,
                      field_values: { ...prev.field_values, [`${field.field_key}_unit`]: unit }
                    }))}
                    testIdPrefix="edit-metric-field"
                  />
                ))}
              </div>
            ) : (
              <p className="text-sm text-stone-500 italic">No configured fields for this category.</p>
            )}

            {/* Source of Information */}
            <div className="space-y-2 pt-3 border-t">
              <Label>Source of Information</Label>
              <Input
                value={editData.source_of_information || ''}
                onChange={(e) => setEditData(prev => ({ ...prev, source_of_information: e.target.value }))}
                placeholder="e.g., Utility Bill, Vendor Invoice..."
              />
            </div>

            {/* Notes */}
            <div className="space-y-2">
              <Label>Notes</Label>
              <Textarea
                value={editData.notes || ''}
                onChange={(e) => setEditData(prev => ({ ...prev, notes: e.target.value }))}
                placeholder="Additional notes..."
                rows={3}
              />
            </div>

            {/* Evidences */}
            <div className="space-y-3 pt-3 border-t">
              <Label className="flex items-center gap-2">
                <Paperclip className="w-4 h-4" />
                Evidence Files
              </Label>
              {editEvidences.length > 0 && (
                <div className="space-y-2">
                  {editEvidences.map(ev => (
                    <div key={ev.id} className="flex items-center gap-2 p-2 bg-stone-50 rounded-lg text-sm">
                      <FileText className="w-4 h-4 text-stone-400 flex-shrink-0" />
                      <span className="flex-1 truncate">{ev.filename}</span>
                      <span className="text-xs text-stone-400">{(ev.file_size / 1024).toFixed(0)}KB</span>
                      <EvidenceFileLink evidence={ev} testId={`edit-metric-evidence-view-${ev.id}`} />
                      <button type="button" onClick={() => removeEvidence(ev.id, true)} className="text-red-400 hover:text-red-600" data-testid={`edit-metric-evidence-remove-${ev.id}`}>
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <div
                className="border-2 border-dashed border-stone-300 rounded-lg p-3 text-center hover:border-emerald-400 transition-colors cursor-pointer"
                onClick={() => document.getElementById('edit-evidence-upload')?.click()}
              >
                <input
                  id="edit-evidence-upload"
                  type="file"
                  className="hidden"
                  multiple
                  onChange={(e) => { handleEvidenceUpload(e.target.files, true); e.target.value = ''; }}
                  data-testid="edit-metric-evidence-file-input"
                />
                {uploadingEvidence ? (
                  <Loader2 className="w-5 h-5 animate-spin mx-auto text-emerald-600" />
                ) : (
                  <>
                    <Upload className="w-5 h-5 mx-auto text-stone-400 mb-1" />
                    <p className="text-xs text-stone-500">Drop files or click to select (max 5MB each)</p>
                  </>
                )}
              </div>
            </div>
          </div>

          <DialogFooter className="flex gap-2">
            {isReadOnlyRecord ? (
              <Button variant="outline" onClick={discardEdit} data-testid="ghg-derived-energy-close-button">Close</Button>
            ) : <>
            <Button
              variant="outline"
              onClick={discardEdit}
              className="border-red-200 text-red-600 hover:bg-red-50"
              data-testid="edit-metric-discard-button"
            >
              <X className="w-4 h-4 mr-2" />
              Discard
            </Button>
            <Button
              variant="outline"
              onClick={() => handleSaveEdit(true)}
              disabled={saving.edit || uploadingEvidence}
              className="border-yellow-300 text-yellow-700 hover:bg-yellow-50"
              data-testid="edit-metric-save-draft-button"
            >
              {saving.edit ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <FileEdit className="w-4 h-4 mr-2" />}
              Save as Draft
            </Button>
            <Button
              onClick={() => handleSaveEdit(false)}
              disabled={saving.edit || uploadingEvidence}
              className="bg-emerald-600 hover:bg-emerald-700"
              data-testid="edit-metric-save-button"
            >
              {saving.edit ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Save className="w-4 h-4 mr-2" />}
              Save
            </Button>
            </>}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Imported Record Modal (from ESGRecords) */}
      <ImportedRecordModal
        open={showImportedModal}
        onClose={() => setShowImportedModal(false)}
        record={selectedRecord}
      />
    </div>
  );
}
