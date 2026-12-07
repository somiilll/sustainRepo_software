import { useLinkedFrameworks, LinkedFromTag } from '../modules/framework-links';
import QuestionEvidence from './QuestionEvidence';
import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import axios from 'axios';
import { postQuestionResponse } from '../lib/kpiOverride';
import { useAuth } from '../contexts/AuthContext';
import useKpiOverrides from '../hooks/useKpiOverrides';
import MatchKpiButton from './kpi-source/MatchKpiButton';
import { useDateFormatter } from '../hooks/useDateFormatter';
import { Card } from './ui/card';
import { Button } from './ui/button';
import { Textarea } from './ui/textarea';
import { Label } from './ui/label';
import { Badge } from './ui/badge';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from './ui/collapsible';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './ui/select';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from './ui/dialog';
import { 
  ChevronDown, 
  ChevronRight, 
  Save, 
  Loader2, 
  CheckCircle2,
  Circle,
  FileText,
  Info,
  Calendar,
  History,
  Clock,
  FileEdit,
  Pencil,
  X,
  Send,
  Trash2,
  Ban
} from 'lucide-react';
import { toast } from 'sonner';
import { QuestionVersionHistory } from './QuestionVersionHistory';
import { StaticNoteBlock } from './StaticNoteBlock';
import { GRITopicCard, topicSlug } from './GRITopicCard';
import { GRIOmissionPanel } from './GRIOmissionPanel';
import { GRIDisclosureTag } from './GRIDisclosureTag';
import { MiniRing, LiveValueBlock, AddResponseButton, STATUS_ACCENT } from './GRIParts';
import { Skeleton } from './ui/skeleton';
import { getCurrentReportingYear, generateReportingYears } from '../utils/reportingYearUtils';

const API = process.env.REACT_APP_BACKEND_URL;

/**
 * GRI Questionnaire Component
 * Renders GRI disclosures in collapsible format with questions grouped by disclosure
 * Supports sub_questions with individual input fields for each sub-part
 * 
 * @param {string} section - 'general' | 'environment' | 'social' | 'governance'
 */
export default function GRIQuestionnaire({ section, reportingPeriod: externalPeriod, statusFilter = 'all', questionProgress = {}, materialOnly, onSaved }) {
  const { getAuthHeader, token, user } = useAuth();
  const canEditNotes = user?.role === 'admin' || user?.role === 'super_admin';
  const { formatDateTime } = useDateFormatter();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState({});
  const [disclosures, setDisclosures] = useState([]);
  const [openTopics, setOpenTopics] = useState({});
  const [editingQuestions, setEditingQuestions] = useState({});
  const toggleQuestionEdit = (key) => setEditingQuestions((prev) => ({ ...prev, [key]: !prev[key] }));
  const [responses, setResponses] = useState({});
  const [openDisclosures, setOpenDisclosures] = useState({});
  const [organization, setOrganization] = useState(null);
  const [reportingPeriod, setReportingPeriod] = useState(externalPeriod || null);
  const { overrides: kpiOverrides, refresh: refreshKpiOverrides } = useKpiOverrides({ framework: 'GRI', period: reportingPeriod, enabled: canEditNotes, getAuthHeader });
  const topics = useMemo(() => {
    const byName = new Map();
    disclosures.forEach((disclosure) => {
      const name = disclosure.material_topic || 'General disclosures';
      const key = `${disclosure.material_topic_id || ''}|${name}`;
      if (!byName.has(key)) byName.set(key, { name, slug: topicSlug(`${name}-${disclosure.material_topic_id || ''}`), standard: disclosure.material_topic_id || '', disclosures: [] });
      byName.get(key).disclosures.push(disclosure);
    });
    return [...byName.values()];
  }, [disclosures]);
  const onSavedRef = useRef(onSaved);
  onSavedRef.current = onSaved;
  const [liveValues, setLiveValues] = useState({});
  const [liveSources, setLiveSources] = useState({});
  const [reportingYears, setReportingYears] = useState([]);
  const [historyDialog, setHistoryDialog] = useState({ open: false, questionKey: null, history: [] });
  const [omissions, setOmissions] = useState({});
  const [omissionRequests, setOmissionRequests] = useState({});
  const [userDrafts, setUserDrafts] = useState({});  // Drafts keyed by disclosure_id
  const filterByMateriality = materialOnly ?? true;

  // Fetch organization data to get reporting_year_type
  useEffect(() => {
    const fetchOrganization = async () => {
      try {
        const res = await axios.get(`${API}/api/organizations/my`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        setOrganization(res.data);
        
        // Set reporting year type and generate years
        const yearType = res.data.reporting_year_type || 'financial_year';
        const years = generateReportingYears(yearType, 5);
        setReportingYears(years);
        
        // Set default to current reporting year
        const currentYear = getCurrentReportingYear(yearType);
        setReportingPeriod(currentYear);
      } catch (error) {
        console.error('Failed to fetch organization:', error);
        // Fallback to financial year
        const years = generateReportingYears('financial_year', 5);
        setReportingYears(years);
        setReportingPeriod(getCurrentReportingYear('financial_year'));
      }
    };
    
    if (token) {
      fetchOrganization();
    }
  }, [token]);

  useEffect(() => {
    if (!reportingPeriod || !token) return;
    axios.get(`${API}/api/esg-questionnaire/gri-live-emissions`, { headers: getAuthHeader(), params: { reporting_period: reportingPeriod } })
      .then((res) => { setLiveValues(res.data.values || {}); setLiveSources(res.data.sources || {}); })
      .catch(() => { setLiveValues({}); setLiveSources({}); });
  }, [reportingPeriod, token, getAuthHeader]);

  const loadOmissions = useCallback(() => {
    if (!reportingPeriod || !token) return;
    axios.get(`${API}/api/esg-questionnaire/gri-omissions`, { headers: getAuthHeader(), params: { reporting_period: reportingPeriod } })
      .then((res) => { setOmissions(res.data.omissions || {}); setOmissionRequests(res.data.requests || {}); })
      .catch(() => { setOmissions({}); setOmissionRequests({}); });
  }, [reportingPeriod, token, getAuthHeader]);

  useEffect(() => { loadOmissions(); }, [loadOmissions]);

  const omissionChanged = () => { loadOmissions(); onSavedRef.current?.(); };

  useEffect(() => {
    if (externalPeriod) setReportingPeriod(externalPeriod);
  }, [externalPeriod, reportingYears]);

  // Fetch GRI disclosures for this section
  const fetchDisclosures = useCallback(async () => {
    if (!reportingPeriod) return; // Wait for reporting period to be set
    try {
      setLoading(true);
      
      // Fetch disclosures (now includes user draft info directly)
      // filter_by_materiality ensures only material topics are shown when enabled
      const [disclosuresRes, draftsRes] = await Promise.all([
        axios.get(
          `${API}/api/esg-questionnaire/gri/${section}`,
          { 
            headers: getAuthHeader(),
            params: { 
              reporting_period: reportingPeriod,
              filter_by_materiality: filterByMateriality 
            }
          }
        ),
        axios.get(
          `${API}/api/esg-questionnaire/drafts/gri/${section}`,
          {
            headers: getAuthHeader(),
            params: { reporting_period: reportingPeriod }
          }
        ).catch(() => ({ data: { drafts: {} } }))  // Don't fail if no drafts
      ]);
      
      // Group questions by disclosure
      const grouped = groupByDisclosure(disclosuresRes.data.questions || []);
      setDisclosures(grouped);
      
      // Store user drafts keyed by disclosure_id
      setUserDrafts(draftsRes.data.drafts || {});
      
      // Set responses - use user_draft_value from API if available, else saved response
      const initialResponses = {};
      const drafts = draftsRes.data.drafts || {};
      
      (disclosuresRes.data.questions || []).forEach(q => {
        const disclosureDraft = drafts[q.disclosure_id];
        
        if (q.sub_questions && q.sub_questions.length > 0) {
          // Question has sub-parts - use user_draft_value from API if available
          q.sub_questions.forEach(sub => {
            if (sub.user_draft_value !== undefined && sub.user_draft_value !== null) {
              // User has a draft for this question
              initialResponses[sub.response_key] = sub.user_draft_value;
            } else if (disclosureDraft?.draft_data?.[sub.response_key] !== undefined) {
              // Fallback to disclosure-level draft
              initialResponses[sub.response_key] = disclosureDraft.draft_data[sub.response_key];
            } else if (sub.response_value !== undefined && sub.response_value !== null) {
              // Use saved response
              initialResponses[sub.response_key] = sub.response_value;
            }
          });
        } else {
          // Simple question - use user_draft_value from API if available
          if (q.user_draft_value !== undefined && q.user_draft_value !== null) {
            initialResponses[q.question_key] = q.user_draft_value;
          } else if (disclosureDraft?.draft_data?.[q.question_key] !== undefined) {
            initialResponses[q.question_key] = disclosureDraft.draft_data[q.question_key];
          } else if (q.response_value !== undefined && q.response_value !== null) {
            initialResponses[q.question_key] = q.response_value;
          }
        }
      });
      setResponses(initialResponses);
    } catch (error) {
      console.error('Failed to fetch GRI disclosures:', error);
      toast.error('Failed to load GRI disclosures');
    } finally {
      setLoading(false);
    }
  }, [getAuthHeader, section, reportingPeriod, filterByMateriality]);

  useEffect(() => {
    if (Object.values(saving).every((value) => !value)) onSavedRef.current?.();
  }, [saving]);

  useEffect(() => {
    fetchDisclosures();
  }, [fetchDisclosures]);

  // Group questions by disclosure_id
  const groupByDisclosure = (questions) => {
    const groups = {};
    questions.forEach(q => {
      const discId = q.disclosure_id || 'other';
      if (!groups[discId]) {
        groups[discId] = {
          disclosure_id: discId,
          disclosure_name: q.disclosure_name || discId,
          material_topic: q.material_topic || '',
          material_topic_id: q.material_topic_id || '',
          questions: []
        };
      }
      groups[discId].questions.push(q);
    });
    
    // Sort questions within each group
    Object.values(groups).forEach(g => {
      g.questions.sort((a, b) => (a.question_order || 0) - (b.question_order || 0));
    });
    
    return Object.values(groups);
  };

  // Toggle disclosure open/close
  const toggleDisclosure = (disclosureId) => {
    setOpenDisclosures(prev => ({
      ...prev,
      [disclosureId]: !prev[disclosureId]
    }));
  };

  // Handle response change
  const handleResponseChange = (responseKey, value) => {
    setResponses(prev => ({
      ...prev,
      [responseKey]: value
    }));
  };

  // Save single response (with status) - Last save wins logic
  const { promptAfterSave } = useLinkedFrameworks();
  const saveResponse = async (responseKey, status = 'completed') => {
    setSaving(prev => ({ ...prev, [responseKey]: true }));
    try {
      const response = await postQuestionResponse(`${API}/api/esg-questionnaire/response`,
        {
          question_key: responseKey,
          value: responses[responseKey] || '',
          reporting_period: reportingPeriod,
          status: status
        },
        { headers: getAuthHeader() }
      );
      
      // Check if submitted for approval (approval workflow active)
      if (response.data.submitted_for_approval) {
        toast.info('Submitted for approval. Awaiting approver review.', {
          duration: 4000,
        });
        await fetchDisclosures();
        return;
      }
      
      // Check if any drafts were cleared (last save wins)
      if (response.data.drafts_cleared > 0) {
        toast.success(`Response saved. ${response.data.drafts_cleared} other draft(s) cleared.`);
      } else {
        toast.success(status === 'draft' ? 'Saved as draft' : 'Response saved');
      }
      // Refresh to get updated status
      await fetchDisclosures();
      if (status === 'completed') promptAfterSave([responseKey]);
    } catch (error) {
      console.error('Failed to save response:', error);
      toast.error(error.response?.data?.message || 'Failed to save response');
    } finally {
      setSaving(prev => ({ ...prev, [responseKey]: false }));
    }
  };

  // Save single question as draft (per-user draft system)
  const saveQuestionDraft = async (disclosureId, responseKey) => {
    const draftKey = `draft_${responseKey}`;
    setSaving(prev => ({ ...prev, [draftKey]: true }));
    try {
      // Get existing draft data or create new
      const existingDraft = userDrafts[disclosureId];
      const draftData = existingDraft?.draft_data ? { ...existingDraft.draft_data } : {};
      
      // Add/update this question's response
      draftData[responseKey] = responses[responseKey] || '';
      
      await axios.post(
        `${API}/api/esg-questionnaire/draft`,
        {
          framework_id: 'gri',
          disclosure_id: disclosureId,
          reporting_period: reportingPeriod,
          draft_data: draftData,
          draft_status: 'draft',
        },
        { headers: getAuthHeader() }
      );
      
      toast.success('Saved as draft');
      // Refresh to get updated draft status
      await fetchDisclosures();
    } catch (error) {
      console.error('Failed to save draft:', error);
      toast.error(error.response?.data?.message || 'Failed to save draft');
    } finally {
      setSaving(prev => ({ ...prev, [draftKey]: false }));
    }
  };

  // Discard user's draft for a question - reverts to saved value
  const discardDraft = async (questionKey) => {
    setSaving(prev => ({ ...prev, [`discard_${questionKey}`]: true }));
    try {
      await axios.delete(
        `${API}/api/esg-questionnaire/draft/${questionKey}`,
        {
          headers: getAuthHeader(),
          params: { reporting_period: reportingPeriod }
        }
      );
      toast.success('Draft discarded');
      await fetchDisclosures();
    } catch (error) {
      console.error('Failed to discard draft:', error);
      toast.error('Failed to discard draft');
    } finally {
      setSaving(prev => ({ ...prev, [`discard_${questionKey}`]: false }));
    }
  };

  // Save disclosure draft (per-user draft system)
  const saveDraft = async (disclosure, draftStatus = 'draft') => {
    setSaving(prev => ({ ...prev, [disclosure.disclosure_id]: true }));
    try {
      // Collect all question responses for this disclosure
      const draftData = {};
      disclosure.questions.forEach(q => {
        if (q.sub_questions && q.sub_questions.length > 0) {
          q.sub_questions.forEach(sub => {
            const value = responses[sub.response_key];
            if (value !== undefined && value !== '') {
              draftData[sub.response_key] = value;
            }
          });
        } else {
          const value = responses[q.question_key];
          if (value !== undefined && value !== '') {
            draftData[q.question_key] = value;
          }
        }
      });
      
      await axios.post(
        `${API}/api/esg-questionnaire/draft`,
        {
          framework_id: 'gri',
          disclosure_id: disclosure.disclosure_id,
          reporting_period: reportingPeriod,
          draft_data: draftData,
          draft_status: draftStatus,
        },
        { headers: getAuthHeader() }
      );
      
      const statusMessages = {
        'editing': 'Auto-saved',
        'draft': 'Saved as draft',
        'submitted': 'Submitted for approval',
      };
      toast.success(`${disclosure.disclosure_id} ${statusMessages[draftStatus] || 'completed'}`);
      
      // Refresh to get updated statuses
      await fetchDisclosures();
    } catch (error) {
      console.error('Failed to save draft:', error);
      toast.error(error.response?.data?.message || 'Failed to save draft');
    } finally {
      setSaving(prev => ({ ...prev, [disclosure.disclosure_id]: false }));
    }
  };

  // Submit draft for approval
  const submitForApproval = async (disclosure) => {
    setSaving(prev => ({ ...prev, [disclosure.disclosure_id]: true }));
    try {
      // First save the current state as submitted
      await saveDraft(disclosure, 'submitted');
    } catch (error) {
      console.error('Failed to submit for approval:', error);
      toast.error('Failed to submit for approval');
    } finally {
      setSaving(prev => ({ ...prev, [disclosure.disclosure_id]: false }));
    }
  };

  // Save all responses for a disclosure - Last save wins logic
  const saveDisclosure = async (disclosure, status = 'completed') => {
    setSaving(prev => ({ ...prev, [disclosure.disclosure_id]: true }));
    try {
      const savePromises = [];
      
      disclosure.questions.forEach(q => {
        if (q.sub_questions && q.sub_questions.length > 0) {
          // Save each sub-question response
          q.sub_questions.forEach(sub => {
            savePromises.push(
              postQuestionResponse(`${API}/api/esg-questionnaire/response`,
                {
                  question_key: sub.response_key,
                  value: responses[sub.response_key] || '',
                  reporting_period: reportingPeriod,
                  status: status
                },
                { headers: getAuthHeader() }
              )
            );
          });
        } else {
          // Save simple question response
          savePromises.push(
            postQuestionResponse(`${API}/api/esg-questionnaire/response`,
              {
                question_key: q.question_key,
                value: responses[q.question_key] || '',
                reporting_period: reportingPeriod,
                status: status
              },
              { headers: getAuthHeader() }
            )
          );
        }
      });
      
      // Execute all saves (last save wins - no conflicts)
      const results = await Promise.allSettled(savePromises);
      
      // Count successes and check for approval submissions
      const successes = results.filter(r => r.status === 'fulfilled');
      const approvalSubmissions = successes.filter(
        r => r.value?.data?.submitted_for_approval
      );
      
      const failure = results.find(r => r.status === 'rejected');
      if (failure) {
        toast.error(failure.reason?.response?.data?.message || 'Failed to save some responses');
      }
      if (approvalSubmissions.length > 0) {
        toast.info(`${approvalSubmissions.length} response(s) submitted for approval`);
      } else if (successes.length > 0) {
        toast.success(status === 'draft' 
          ? `${successes.length} response(s) saved as draft` 
          : `${successes.length} response(s) saved`
        );
      }
      
      // Refresh to get updated statuses
      await fetchDisclosures();
      if (status === 'completed') {
        promptAfterSave(disclosure.questions.flatMap((q) => (q.sub_questions?.length ? q.sub_questions.map((sub) => sub.response_key) : [q.question_key])));
      }
    } catch (error) {
      console.error('Failed to save disclosure:', error);
      toast.error(error.response?.data?.message || 'Failed to save responses');
    } finally {
      setSaving(prev => ({ ...prev, [disclosure.disclosure_id]: false }));
    }
  };

  // Fetch version history for a question
  const fetchHistory = async (questionKey) => {
    setHistoryDialog({ open: true, questionKey, history: [] });
  };

  // Get status badge for a question or disclosure
  const getStatusBadge = (status) => {
    switch (status) {
      case 'approved':
        return <Badge className="bg-green-100 text-green-800 border-green-200"><CheckCircle2 className="w-3 h-3 mr-1" />Approved</Badge>;
      case 'saved_approved':
        return <Badge className="bg-green-100 text-green-800 border-green-200"><CheckCircle2 className="w-3 h-3 mr-1" />Approved</Badge>;
      case 'completed':
        return <Badge className="bg-green-100 text-green-800 border-green-200"><CheckCircle2 className="w-3 h-3 mr-1" />Completed</Badge>;
      case 'pending_approval':
        return <Badge className="bg-purple-100 text-purple-800 border-purple-200"><Clock className="w-3 h-3 mr-1" />Completed, Awaiting Approval</Badge>;;
      case 'submitted':
        return <Badge className="bg-blue-100 text-blue-800 border-blue-200"><Send className="w-3 h-3 mr-1" />Submitted</Badge>;
      case 'draft':
        return <Badge className="bg-yellow-100 text-yellow-800 border-yellow-200"><FileEdit className="w-3 h-3 mr-1" />Draft</Badge>;
      case 'editing':
        return <Badge className="bg-orange-100 text-orange-800 border-orange-200"><Clock className="w-3 h-3 mr-1" />Editing</Badge>;
      case 'rejected':
        return <Badge className="bg-red-100 text-red-800 border-red-200"><Circle className="w-3 h-3 mr-1" />Rejected</Badge>;
      case 'in_progress':
        return <Badge className="bg-blue-100 text-blue-800 border-blue-200"><Clock className="w-3 h-3 mr-1" />In Progress</Badge>;
      case 'superseded':
        return <Badge className="bg-gray-100 text-gray-500 border-gray-200"><Circle className="w-3 h-3 mr-1" />Superseded</Badge>;
      default:
        return <Badge className="bg-gray-100 text-gray-600 border-gray-200"><Circle className="w-3 h-3 mr-1" />Pending</Badge>;
    }
  };

  // Get disclosure status from user draft
  const getDisclosureStatus = (disclosureId) => {
    const draft = userDrafts[disclosureId];
    if (draft) {
      return draft.draft_status;
    }
    // Check if any questions have saved responses
    const disclosure = disclosures.find(d => d.disclosure_id === disclosureId);
    if (disclosure) {
      const hasAnyResponse = disclosure.questions.some(q => {
        if (q.sub_questions?.length > 0) {
          return q.sub_questions.some(sub => sub.response_status === 'completed' || sub.response_status === 'approved' || sub.response_status === 'saved_approved');
        }
        return q.status === 'completed' || q.status === 'approved' || q.status === 'saved_approved';
      });
      if (hasAnyResponse) return 'completed';
    }
    return 'pending';
  };

  // Get action icon for history
  const getActionIcon = (action) => {
    switch (action) {
      case 'created':
        return <FileText className="w-4 h-4 text-blue-500" />;
      case 'updated':
        return <FileEdit className="w-4 h-4 text-orange-500" />;
      case 'draft_updated':
        return <Clock className="w-4 h-4 text-yellow-500" />;
      case 'submitted':
        return <Send className="w-4 h-4 text-green-500" />;
      default:
        return <Circle className="w-4 h-4 text-gray-400" />;
    }
  };

  // Calculate completion status for a disclosure (only count saved/approved, not drafts)
  const getDisclosureCompletion = (disclosure) => {
    let total = 0;
    let completed = 0;
    
    disclosure.questions.forEach(q => {
      total += 1;
      if (q.status === 'completed' || q.status === 'approved' || q.status === 'saved_approved') {
        completed += 1;
      }
    });
    
    return { completed, total, percentage: total > 0 ? Math.round((completed / total) * 100) : 0 };
  };

  // Render a single question (with or without sub-questions)
  const renderQuestion = (question, qIndex) => {
    const hasSubQuestions = question.sub_questions && question.sub_questions.length > 0;
    const isEditing = !!editingQuestions[question.question_key];
    const isLiveOnly = !hasSubQuestions && !!liveValues[question.question_key];
    const canEditQuestion = !isLiveOnly && (!question.static_note || canEditNotes);
    
    return (
      <div key={question.question_key} className="group/q space-y-3" data-testid={`gri-question-row-${question.question_key}`}>
        {/* Question Label with Status */}
        <div className="flex items-start justify-between gap-4">
          <Label className="text-sm font-medium text-text-primary flex items-start gap-2 flex-1">
            <span className="bg-blue-100 text-blue-700 text-xs px-2 py-0.5 rounded font-mono shrink-0">
              {String.fromCharCode(97 + qIndex)}.
            </span>
            <span className="leading-relaxed">{question.description}</span>
            {question.is_required && (
              <span className="text-red-500 shrink-0">*</span>
            )}
          </Label>
          
          <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
            <LinkedFromTag questionKey={question.question_key} />
            <MatchKpiButton framework="GRI" questionKey={question.question_key} label={question.description} period={reportingPeriod}
                            overrides={kpiOverrides} getAuthHeader={getAuthHeader} onResolved={() => { refreshKpiOverrides(); fetchDisclosures(); }} />
            <QuestionEvidence compact framework="gri" questionKey={question.question_key} reportingPeriod={reportingPeriod} canEdit={canEditQuestion} />
            {getStatusBadge(question.status)}
            <div className={`flex items-center gap-0.5 transition-opacity duration-200 sm:opacity-0 sm:group-hover/q:opacity-100 sm:focus-within:opacity-100 ${isEditing ? 'sm:opacity-100' : ''}`}>
              {canEditQuestion && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => toggleQuestionEdit(question.question_key)}
                  className={`h-7 px-2 text-xs ${isEditing ? 'text-red-600 hover:text-red-700' : 'text-stone-500 hover:text-emerald-700'}`}
                  title={isEditing ? 'Done editing' : 'Edit answer'}
                  aria-label={isEditing ? 'Done editing' : 'Edit answer'}
                  data-testid={`edit-${question.question_key}`}
                >
                  {isEditing ? <X className="w-4 h-4" /> : <Pencil className="w-4 h-4" />}
                </Button>
              )}
              {!hasSubQuestions && <Button
                variant="ghost"
                size="sm"
                onClick={() => fetchHistory(question.question_key)}
                className="h-7 px-2 text-xs text-stone-500 hover:text-emerald-700"
                title="View version history"
                aria-label="View version history"
                data-testid={`history-${question.question_key}`}
              >
                <History className="w-4 h-4" />
              </Button>}
            </div>
          </div>
        </div>

        {hasSubQuestions && liveValues[question.question_key] && (
          <div className="ml-8"><LiveValueBlock text={liveValues[question.question_key]} sources={liveSources[question.question_key]} testId={`live-${question.question_key}`} /></div>
        )}
        {hasSubQuestions ? (
          // Render sub-questions with individual textareas
          <div className="ml-8 flex flex-col gap-8 border-l-2 border-blue-100 pl-4">
            {question.sub_questions.map((sub) => (
              <div key={sub.response_key} className="flex flex-col gap-2">
                <div className="flex items-start justify-between gap-2">
                  <Label className="text-sm text-text-secondary flex items-start gap-2 flex-1">
                    <span className="text-blue-600 font-mono text-sm leading-relaxed shrink-0 w-6">{sub.sub_key}.</span>
                    <span className="flex-1 leading-relaxed">{sub.label}</span>
                  </Label>
                  <div className="flex items-center gap-1 shrink-0">
                    {sub.response_status && sub.response_status !== 'pending' && getStatusBadge(sub.response_status)}
                    <LinkedFromTag questionKey={sub.response_key} />
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => fetchHistory(sub.response_key)}
                      className="h-7 px-2 text-xs text-stone-500 hover:text-emerald-700 transition-opacity duration-200 sm:opacity-0 sm:group-hover/q:opacity-100 sm:focus-visible:opacity-100"
                      title="View subquestion version history"
                      data-testid={`history-${sub.response_key}`}
                    >
                      <History className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
                
                {liveValues[sub.response_key] ? (
                  <LiveValueBlock text={liveValues[sub.response_key]} sources={liveSources[sub.response_key]} testId={`live-${sub.response_key}`} />
                ) : isEditing ? (
                  <div className="space-y-2">
                    <Textarea
                      value={responses[sub.response_key] || ''}
                      onChange={(e) => handleResponseChange(sub.response_key, e.target.value)}
                      placeholder={`Enter response for ${sub.sub_key}...`}
                      rows={3}
                      className="bg-white"
                      data-testid={`input-${sub.response_key}`}
                    />
                    <div className="flex justify-between items-center">
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-text-muted">
                          {(responses[sub.response_key] || '').length} / {question.validation_rules?.max_length || 10000} characters
                        </span>
                        {/* Show if user has a draft (different from saved value) */}
                        {sub.has_user_draft && sub.saved_status === 'completed' && (
                          <Badge className="text-xs bg-yellow-100 text-yellow-700">
                            You have unsaved changes
                          </Badge>
                        )}
                      </div>
                      <div className="flex gap-2">
                        {/* Discard Draft button - only show if user has draft and there's a saved value */}
                        {sub.has_user_draft && sub.saved_status === 'completed' && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => discardDraft(sub.response_key)}
                            disabled={saving[`discard_${sub.response_key}`]}
                            className="h-7 text-xs border-red-200 text-red-600 hover:bg-red-50"
                            data-testid={`discard-draft-${sub.response_key}`}
                            title="Discard your draft and revert to saved answer"
                          >
                            {saving[`discard_${sub.response_key}`] ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <><Trash2 className="w-3 h-3 mr-1" /> Discard</>
                            )}
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => saveQuestionDraft(question.disclosure_id, sub.response_key)}
                          disabled={saving[`draft_${sub.response_key}`]}
                          className="h-7 text-xs border-yellow-300 text-yellow-700 hover:bg-yellow-50"
                          data-testid={`save-draft-${sub.response_key}`}
                        >
                          {saving[`draft_${sub.response_key}`] ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <><FileEdit className="w-3 h-3 mr-1" /> Save as Draft</>
                          )}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => saveResponse(sub.response_key)}
                          disabled={saving[sub.response_key]}
                          className="h-7 text-xs"
                          data-testid={`save-${sub.response_key}`}
                        >
                          {saving[sub.response_key] ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <><Save className="w-3 h-3 mr-1" /> Save</>
                          )}
                        </Button>
                      </div>
                    </div>
                  </div>
                ) : (
                  responses[sub.response_key] ? (
                    <div className="p-3 bg-white rounded-lg border border-stone-200">
                      <p className="text-sm text-stone-800 whitespace-pre-wrap">{responses[sub.response_key]}</p>
                    </div>
                  ) : canEditQuestion ? (
                    <AddResponseButton testId={`add-response-btn-${sub.response_key}`} onClick={() => toggleQuestionEdit(question.question_key)} />
                  ) : (
                    <p className="text-sm text-stone-400 italic">No response provided</p>
                  )
                )}
              </div>
            ))}
          </div>
        ) : (
          // Simple question without sub-parts
          liveValues[question.question_key] ? (
            <LiveValueBlock text={liveValues[question.question_key]} sources={liveSources[question.question_key]} testId={`live-${question.question_key}`} />
          ) : question.static_note ? (
            <StaticNoteBlock questionKey={question.question_key} text={question.static_note} editing={isEditing} onClose={() => toggleQuestionEdit(question.question_key)} getAuthHeader={getAuthHeader} onSaved={fetchDisclosures} />
          ) : isEditing ? (
            <div className="space-y-2">
              {question.input_type === 'number' ? (
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="any"
                    value={responses[question.question_key] || ''}
                    onChange={(e) => handleResponseChange(question.question_key, e.target.value)}
                    placeholder="Enter a number..."
                    className="h-10 w-56 rounded-md border border-stone-200 bg-white px-3 text-sm"
                    data-testid={`input-${question.question_key}`}
                  />
                  {question.unit && <span className="text-sm text-text-muted">{question.unit}</span>}
                </div>
              ) : (
              <Textarea
                value={responses[question.question_key] || ''}
                onChange={(e) => handleResponseChange(question.question_key, e.target.value)}
                placeholder="Enter your response..."
                rows={4}
                className="bg-white"
                data-testid={`input-${question.question_key}`}
              />
              )}
              <div className="flex justify-between items-center">
                <div className="flex items-center gap-2">
                  {question.input_type !== 'number' && (
                  <span className="text-xs text-text-muted">
                    {(responses[question.question_key] || '').length} / {question.validation_rules?.max_length || 10000} characters
                  </span>
                  )}
                  {/* Show if user has a draft (different from saved value) */}
                  {question.has_user_draft && question.saved_status === 'completed' && (
                    <Badge className="text-xs bg-yellow-100 text-yellow-700">
                      You have unsaved changes
                    </Badge>
                  )}
                </div>
                <div className="flex gap-2">
                  {/* Discard Draft button - only show if user has draft and there's a saved value */}
                  {question.has_user_draft && question.saved_status === 'completed' && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => discardDraft(question.question_key)}
                      disabled={saving[`discard_${question.question_key}`]}
                      className="border-red-200 text-red-600 hover:bg-red-50"
                      data-testid={`discard-draft-${question.question_key}`}
                      title="Discard your draft and revert to saved answer"
                    >
                      {saving[`discard_${question.question_key}`] ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <><Trash2 className="w-3 h-3 mr-1" /> Discard</>
                      )}
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => saveQuestionDraft(question.disclosure_id, question.question_key)}
                    disabled={saving[`draft_${question.question_key}`]}
                    className="border-yellow-300 text-yellow-700 hover:bg-yellow-50"
                    data-testid={`save-draft-${question.question_key}`}
                  >
                    {saving[`draft_${question.question_key}`] ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <><FileEdit className="w-3 h-3 mr-1" /> Save as Draft</>
                    )}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => saveResponse(question.question_key)}
                    disabled={saving[question.question_key]}
                    data-testid={`save-${question.question_key}`}
                  >
                    {saving[question.question_key] ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <><Save className="w-3 h-3 mr-1" /> Save</>
                    )}
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            responses[question.question_key] ? (
              <div className="p-3 bg-white rounded-lg border border-stone-200">
                <p className="text-sm text-stone-800 whitespace-pre-wrap">{responses[question.question_key]}</p>
              </div>
            ) : canEditQuestion ? (
              <AddResponseButton testId={`add-response-btn-${question.question_key}`} onClick={() => toggleQuestionEdit(question.question_key)} />
            ) : (
              <p className="text-sm text-stone-400 italic">No response provided</p>
            )
          )
        )}
      </div>
    );
  };

  if (loading || !reportingPeriod) {
    return (
      <div className="space-y-4" data-testid="gri-loading-skeleton">
        {[0, 1, 2].map((i) => (
          <div key={i} className="rounded-2xl border border-stone-200/80 bg-white p-5 space-y-3">
            <div className="flex items-center gap-4">
              <Skeleton className="h-12 w-12 rounded-2xl bg-stone-200" />
              <div className="flex-1 space-y-2"><Skeleton className="h-4 w-48 bg-stone-200" /><Skeleton className="h-3 w-32 bg-stone-100" /></div>
              <Skeleton className="h-2 w-32 rounded-full bg-stone-200" />
            </div>
            <Skeleton className="h-12 w-full rounded-xl bg-stone-100" />
            <Skeleton className="h-12 w-full rounded-xl bg-stone-100" />
          </div>
        ))}
      </div>
    );
  }

  if (disclosures.length === 0) {
    return (
      <Card className="p-8 text-center">
        <FileText className="w-12 h-12 text-stone-300 mx-auto mb-3" />
        <h3 className="text-lg font-medium text-text-primary mb-1">No GRI Disclosures</h3>
        <p className="text-sm text-text-muted">
          No GRI disclosures have been configured for the {section} section yet.
        </p>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between" data-testid="gri-topics-header">
        <h2 className="font-heading text-lg font-semibold tracking-tight text-stone-900">Topics and disclosures</h2>
        <div className="flex items-center gap-2 text-sm">
          <Button variant="ghost" size="sm" className="text-stone-600 hover:bg-stone-100 hover:text-stone-900" data-testid="gri-expand-all" onClick={() => {
            setOpenTopics(Object.fromEntries(topics.map((t) => [t.slug, true])));
            setOpenDisclosures(Object.fromEntries(disclosures.map((d) => [d.disclosure_id, true])));
          }}>Expand all</Button>
          <Button variant="ghost" size="sm" className="text-stone-600 hover:bg-stone-100 hover:text-stone-900" data-testid="gri-collapse-all" onClick={() => {
            setOpenTopics(Object.fromEntries(topics.map((t) => [t.slug, false])));
            setOpenDisclosures({});
          }}>Collapse all</Button>
        </div>
      </div>

      <div className="space-y-6" data-testid="gri-topic-list">
      {topics.map((topic) => {
        const topicQuestions = topic.disclosures.flatMap((d) => d.questions);
        const visibleCount = topic.disclosures.reduce((n, d) => n + (statusFilter === 'all' ? d.questions.length : d.questions.filter((q) => questionProgress[q.question_key] === statusFilter).length), 0);
        if (!visibleCount) return null;
                const answered = topicQuestions.filter((q) => ['completed', 'approved', 'omitted'].includes(questionProgress[q.question_key])).length;
        return (
          <GRITopicCard key={topic.slug} topic={topic} answered={answered} total={topicQuestions.length} showMaterial={filterByMateriality && section !== 'general'}
            open={openTopics[topic.slug] !== false} onToggle={() => setOpenTopics((prev) => ({ ...prev, [topic.slug]: prev[topic.slug] === false }))}>
      {topic.disclosures.map(disclosure => {
        const visibleQuestions = statusFilter === 'all' ? disclosure.questions : disclosure.questions.filter((q) => questionProgress[q.question_key] === statusFilter);
        const isEditing = visibleQuestions.some((q) => editingQuestions[q.question_key]);
        if (!visibleQuestions.length) return null;
        const completion = getDisclosureCompletion(disclosure);
        const omission = omissions[disclosure.disclosure_id];
        const omissionLocked = !!omission && !omission.reporting_unlocked;
        const accent = omissionLocked ? STATUS_ACCENT.omitted : completion.percentage === 100 ? STATUS_ACCENT.complete : completion.completed > 0 ? STATUS_ACCENT.partial : STATUS_ACCENT.none;
        const ringPercent = omissionLocked ? 100 : completion.percentage;
        const isOpen = openDisclosures[disclosure.disclosure_id];
        
        return (
          <Collapsible
            key={disclosure.disclosure_id}
            className="mb-4"
            open={isOpen}
            onOpenChange={() => toggleDisclosure(disclosure.disclosure_id)}
          >
            <Card className="group relative overflow-hidden rounded-xl border-stone-200/80 shadow-none transition-[border-color,box-shadow] duration-200 hover:border-stone-300 hover:shadow-sm">
              {/* Disclosure Header */}
              <CollapsibleTrigger asChild>
                <button
                  type="button"
                  aria-expanded={!!isOpen}
                  className="w-full pl-5 pr-4 py-3 flex items-center justify-between gap-3 hover:bg-stone-50/70 transition-colors duration-200 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-700"
                  data-testid={`disclosure-trigger-${disclosure.disclosure_id}`}
                >
                  <span className="absolute inset-y-0 left-0 w-1 transition-colors duration-300" style={{ backgroundColor: accent }} data-testid={`disclosure-accent-${disclosure.disclosure_id}`} />
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <ChevronRight className={`w-4 h-4 text-stone-400 shrink-0 transition-transform duration-200 ${isOpen ? 'rotate-90' : ''}`} />
                    <Badge variant="outline" className="text-xs font-mono font-semibold bg-stone-100 text-stone-700 border-stone-200/80 shrink-0 transition-colors group-hover:bg-emerald-50 group-hover:text-emerald-800 group-hover:border-emerald-200">
                      {disclosure.disclosure_id}
                    </Badge>
                    <div className="min-w-0">
                      <p className="font-heading text-sm font-semibold text-stone-900 truncate">{disclosure.disclosure_name}</p>
                      <p className="text-xs font-medium text-stone-500 truncate">
                        {completion.total} question{completion.total === 1 ? '' : 's'} · {omissionLocked ? 'omitted' : `${completion.completed} answered`}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    {omissionLocked ? (
                      <Badge className="bg-orange-100 text-orange-800 hover:bg-orange-100" data-testid={`omitted-badge-${disclosure.disclosure_id}`}>
                        <Ban className="w-3 h-3 mr-1" />
                        Omitted
                      </Badge>
                    ) : (<>
                      <GRIDisclosureTag disclosure={disclosure} request={omissionRequests[disclosure.disclosure_id]} isAdmin={['admin', 'super_admin'].includes(user?.role)} />
                      <span className="hidden sm:inline font-mono text-xs tabular-nums font-semibold text-stone-600">{completion.completed}/{completion.total}</span>
                    </>)}
                    <MiniRing percent={ringPercent} color={accent} testId={`disclosure-progress-${disclosure.disclosure_id}`} />
                  </div>
                </button>
              </CollapsibleTrigger>

              {/* Disclosure Content */}
              <CollapsibleContent className="gri-collapsible-content">
                <div className="border-t border-stone-100 p-4 space-y-6 bg-stone-50/50">
                  {/* Draft Status Banner */}
                  {userDrafts[disclosure.disclosure_id] && (
                    <div className={`p-3 rounded-lg flex items-center justify-between ${
                      userDrafts[disclosure.disclosure_id].draft_status === 'submitted' 
                        ? 'bg-blue-50 border border-blue-200'
                        : 'bg-yellow-50 border border-yellow-200'
                    }`}>
                      <div className="flex items-center gap-2">
                        {getStatusBadge(userDrafts[disclosure.disclosure_id].draft_status)}
                        <span className="text-sm text-text-secondary">
                          Last updated: {formatDateTime(userDrafts[disclosure.disclosure_id].updated_at)}
                        </span>
                      </div>
                    </div>
                  )}
                  
                  <GRIOmissionPanel disclosure={disclosure} omission={omission} request={omissionRequests[disclosure.disclosure_id]} canEdit={canEditNotes || !['viewer', 'auditor'].includes(user?.role)} reportingPeriod={reportingPeriod}
                                    getAuthHeader={getAuthHeader} onChanged={omissionChanged} />
                  {!omissionLocked && <div className="flex flex-col gap-8">
                    {visibleQuestions.map((question, qIndex) => renderQuestion(question, qIndex))}
                  </div>}
                </div>
              </CollapsibleContent>
            </Card>
          </Collapsible>
        );
      })}
          </GRITopicCard>
        );
      })}
      </div>

      {/* Version History Dialog */}
      <Dialog open={false}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <History className="w-5 h-5 text-blue-600" />
              Version History
            </DialogTitle>
            <p className="text-sm text-text-muted">
              Question: <code className="bg-stone-100 px-1 rounded">{historyDialog.questionKey}</code>
            </p>
          </DialogHeader>
          
          {historyDialog.history.length === 0 ? (
            <div className="py-8 text-center">
              <Clock className="w-12 h-12 text-stone-300 mx-auto mb-3" />
              <p className="text-text-muted">No history available for this question yet.</p>
            </div>
          ) : (
            <div className="space-y-4 mt-4">
              {historyDialog.history.map((entry, idx) => (
                <div key={entry.id || idx} className="border border-stone-200 rounded-lg p-4 bg-stone-50/50">
                  {/* Header with action and timestamp */}
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      {getActionIcon(entry.action)}
                      <span className="font-medium text-sm capitalize">
                        {entry.action_display || entry.action?.replace(/_/g, ' ')}
                      </span>
                      {entry.subpart_label && (
                        <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200">
                          {entry.subpart_label}
                        </Badge>
                      )}
                      {entry.question_key && (
                        <code className="text-xs bg-stone-100 px-1 rounded text-stone-600">
                          {entry.question_key}
                        </code>
                      )}
                    </div>
                    <span className="text-xs text-text-muted">
                      {formatDateTime(entry.timestamp)}
                    </span>
                  </div>
                  
                  {/* User info */}
                  <div className="text-sm text-text-secondary mb-3">
                    <span className="font-medium">{entry.performed_by_name || entry.performed_by?.name || 'Unknown'}</span>
                    {(entry.performed_by_email || entry.performed_by?.email) && (
                      <span className="text-text-muted ml-1">({entry.performed_by_email || entry.performed_by?.email})</span>
                    )}
                    {entry.submitted_by_name && entry.action === 'submission_approved' && (
                      <span className="text-text-muted ml-2">• Submitted by {entry.submitted_by_name}</span>
                    )}
                  </div>
                  
                  {/* Merge note for approver changes */}
                  {entry.was_merged && (
                    <div className="text-xs text-amber-600 bg-amber-50 border border-amber-200 rounded p-2 mb-3">
                      ⚠️ {entry.merge_note || 'Approver made changes to the submitted value'}
                    </div>
                  )}
                  
                  {/* Rejection reason */}
                  {entry.rejection_reason && (
                    <div className="text-xs text-red-600 bg-red-50 border border-red-200 rounded p-2 mb-3">
                      Rejection reason: {entry.rejection_reason}
                    </div>
                  )}
                  
                  {/* Field Diffs - computed from version_utils */}
                  {entry.field_diffs && entry.field_diffs.length > 0 ? (
                    <div className="space-y-2">
                      {entry.field_diffs.map((diff, dIdx) => (
                        <div key={dIdx} className="bg-white rounded border border-stone-200 p-2">
                          <p className="text-xs font-medium text-text-primary mb-2">{diff.display_name}</p>
                          <div className="grid grid-cols-2 gap-2 text-xs">
                            <div className="bg-red-50 p-2 rounded border border-red-100">
                              <span className="text-red-600 font-medium block mb-1">Old</span>
                              <span className="text-red-800 break-words">
                                {diff.old_value === null || diff.old_value === undefined ? '(empty)' : 
                                 typeof diff.old_value === 'object' ? JSON.stringify(diff.old_value) : String(diff.old_value)}
                              </span>
                            </div>
                            <div className="bg-green-50 p-2 rounded border border-green-100">
                              <span className="text-green-600 font-medium block mb-1">New</span>
                              <span className="text-green-800 break-words">
                                {diff.new_value === null || diff.new_value === undefined ? '(empty)' : 
                                 typeof diff.new_value === 'object' ? JSON.stringify(diff.new_value) : String(diff.new_value)}
                              </span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : entry.change_details && (entry.change_details.old_value || entry.change_details.new_value || entry.change_details.original_value || entry.change_details.final_value || entry.change_details.value) && (
                    <div className="space-y-2">
                      {(entry.change_details.old_value || entry.change_details.original_value) && (
                        <div className="text-xs">
                          <span className="text-red-600 font-medium">Previous:</span>
                          <p className="mt-1 p-2 bg-red-50 rounded border border-red-100 text-text-secondary line-clamp-3">
                            {typeof (entry.change_details.old_value || entry.change_details.original_value) === 'object' 
                              ? JSON.stringify(entry.change_details.old_value || entry.change_details.original_value) 
                              : (entry.change_details.old_value || entry.change_details.original_value)}
                          </p>
                        </div>
                      )}
                      {(entry.change_details.new_value || entry.change_details.final_value || entry.change_details.value) && (
                        <div className="text-xs">
                          <span className="text-green-600 font-medium">New:</span>
                          <p className="mt-1 p-2 bg-green-50 rounded border border-green-100 text-text-secondary line-clamp-3">
                            {typeof (entry.change_details.new_value || entry.change_details.final_value || entry.change_details.value) === 'object' 
                              ? JSON.stringify(entry.change_details.new_value || entry.change_details.final_value || entry.change_details.value) 
                              : (entry.change_details.new_value || entry.change_details.final_value || entry.change_details.value)}
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>
      <QuestionVersionHistory
        open={historyDialog.open}
        onOpenChange={(open) => !open && setHistoryDialog({ open: false, questionKey: null, history: [] })}
        framework="GRI"
        questionKey={historyDialog.questionKey}
        reportingYear={reportingPeriod}
      />
    </div>
  );
}
