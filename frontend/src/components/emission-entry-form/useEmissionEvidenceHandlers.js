import { useCallback } from 'react';
import axios from 'axios';


import { toast } from 'sonner';
import { validateFileSize } from '../../lib/uploadUtils';

import { calculateFileSha256 } from '../../lib/evidenceHash';


// Import Step components for modular form rendering







import { MONTHS } from '../../modules/ghg/emissions/shared/constants/emission-form-constants';










const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

const createC6TripId = () => `c6-trip-${Date.now()}-${Math.random().toString(36).slice(2)}`;

const EMPTY_SPEND_CURRENCY_MAP = {};


// Helper to check if unit is volume-based (from centralized units)


// Density dimension-mismatch helpers (canonical source: shared/utils/unitHelpers.js)
// isDensityRequiredForQtyBasis moved with the field derivation into modules/ghg/config.



// Shared GHG configuration layer: resolved config + explicit context -> fields




export function useEmissionEvidenceHandlers(ctx) {
  const {
    c6Trips,
    yearlyData,
    monthlyData,
    confirmDuplicateEvidence,
    updateC6Trip,
    setYearlyData,
    setMonthlyData,
    employees,
    setEmployees,
    onFormChange,
    getAuthHeader,
  } = ctx;

  const handleEvidenceUpload = async (periodKey, file, tripId = null) => {
      if (!file) return;
  
      const sizeErr = validateFileSize(file);
      if (sizeErr) {
        toast.error(sizeErr);
        return;
      }
  
      const evidences = tripId
        ? (periodKey === 'yearly'
          ? c6Trips.yearly?.find((entry) => entry.id === tripId)?.evidences || []
          : c6Trips.monthly?.[periodKey]?.find((entry) => entry.id === tripId)?.evidences || [])
        : periodKey === 'yearly'
          ? yearlyData.evidences || []
          : monthlyData[periodKey]?.evidences || [];
      const periodLabel = tripId
        ? 'this business travel trip'
        : periodKey === 'yearly'
          ? 'annual data'
          : `${MONTHS.find((month) => month.key === periodKey)?.name || 'this month'} data`;
      let sha256Hash = null;
      try {
        sha256Hash = await calculateFileSha256(file);
      } catch (error) {
        console.warn('[Evidence] Unable to calculate duplicate-check hash', error);
      }
      if (sha256Hash && !(await confirmDuplicateEvidence(file, sha256Hash, evidences, periodLabel))) {
        return;
      }
  
      const draftEvidence = {
        filename: file.name,
        file,
        size: file.size,
        content_type: file.type,
        is_draft: true,
        sha256_hash: sha256Hash,
      };
      if (tripId) {
        updateC6Trip(periodKey, tripId, 'evidences', (evidences = []) => [...evidences, draftEvidence]);
      } else if (periodKey === 'yearly') {
        setYearlyData(prev => ({
          ...prev,
          evidences: [...(prev.evidences || []), draftEvidence]
        }));
      } else {
        setMonthlyData(prev => {
          const currentEvidences = prev[periodKey]?.evidences || [];
          return {
            ...prev,
            [periodKey]: {
              ...(prev[periodKey] || {}),
              evidences: [...currentEvidences, draftEvidence]
            }
          };
        });
      }
      toast.success(`Evidence uploaded for ${periodLabel}`);
    };
  
  const handleC7EmployeeEvidenceUpload = async (employeeId, periodKey, file) => {
      const sizeErr = validateFileSize(file);
      if (sizeErr) throw new Error(sizeErr);
      const employee = employees.find((entry) => entry.id === employeeId);
      const evidences = periodKey === 'yearly'
        ? employee?.yearly_data?.evidences || []
        : employee?.monthly_data?.[periodKey]?.evidences || [];
      const periodLabel = periodKey === 'yearly'
        ? 'annual employee commuting data'
        : `${MONTHS.find((month) => month.key === periodKey)?.name || 'this month'} employee commuting data`;
      let sha256Hash = null;
      try {
        sha256Hash = await calculateFileSha256(file);
      } catch (error) {
        console.warn('[Evidence] Unable to calculate duplicate-check hash', error);
      }
      if (sha256Hash && !(await confirmDuplicateEvidence(file, sha256Hash, evidences, periodLabel))) {
        return;
      }
  
      const uploadedEvidence = {
        filename: file.name,
        file,
        size: file.size,
        content_type: file.type,
        is_draft: true,
        sha256_hash: sha256Hash,
      };
      setEmployees((previousEmployees) => previousEmployees.map((employee) => {
        if (employee.id !== employeeId) return employee;
        if (periodKey === 'yearly') {
          return {
            ...employee,
            yearly_data: {
              ...(employee.yearly_data || { inputs: {}, emissions: null }),
              evidences: [...(employee.yearly_data?.evidences || []), uploadedEvidence],
            },
          };
        }
        const monthData = employee.monthly_data?.[periodKey] || { inputs: {}, emissions: null };
        return {
          ...employee,
          monthly_data: {
            ...employee.monthly_data,
            [periodKey]: {
              ...monthData,
              evidences: [...(monthData.evidences || []), uploadedEvidence],
            },
          },
        };
      }));
      onFormChange?.();
      toast.success(`Evidence uploaded for ${periodLabel}`);
    };
  
  const handleC7EmployeeEvidenceRemove = async (employeeId, periodKey, evidenceIndex) => {
      setEmployees((previousEmployees) => previousEmployees.map((entry) => {
        if (entry.id !== employeeId) return entry;
        if (periodKey === 'yearly') {
          return {
            ...entry,
            yearly_data: {
              ...entry.yearly_data,
              evidences: (entry.yearly_data?.evidences || []).filter((_, index) => index !== evidenceIndex),
            },
          };
        }
        return {
          ...entry,
          monthly_data: {
            ...entry.monthly_data,
            [periodKey]: {
              ...entry.monthly_data?.[periodKey],
              evidences: (entry.monthly_data?.[periodKey]?.evidences || []).filter((_, index) => index !== evidenceIndex),
            },
          },
        };
      }));
      onFormChange?.();
      toast.success('Evidence removed from draft');
    };
  
  const commitDraftEvidence = useCallback(async (savedRecords) => {
      const uploads = savedRecords.flatMap(({ id, evidences = [], drafts = [] }) => [
        ...evidences.map((evidence) => ({ id, evidence })),
        ...drafts,
      ].filter(({ evidence }) => evidence?.is_draft && evidence?.file));
      const results = await Promise.allSettled(uploads.map(({ id, evidence, employeeId, periodKey }) => {
        const uploadData = new FormData();
        uploadData.append('file', evidence.file);
        if (evidence.sha256_hash) uploadData.append('sha256_hash', evidence.sha256_hash);
        const query = new URLSearchParams();
        if (employeeId) query.set('employee_id', employeeId);
        if (periodKey) query.set('period_key', periodKey);
        const endpoint = `${API}/emissions/${id}/evidence${query.size ? `?${query.toString()}` : ''}`;
        return axios.post(endpoint, uploadData, {
          headers: { ...getAuthHeader(), 'Content-Type': 'multipart/form-data' },
        });
      }));
      const failures = results.filter((result) => result.status === 'rejected').length;
      if (failures) throw new Error(`${failures} evidence file(s) could not be uploaded`);
    }, [getAuthHeader]);

  return { handleEvidenceUpload, handleC7EmployeeEvidenceUpload, handleC7EmployeeEvidenceRemove, commitDraftEvidence };
}
