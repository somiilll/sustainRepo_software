import KpiOverrideHost from './components/kpi-source/KpiOverrideHost';
import React from 'react';
import '@/App.css';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { OrganizationProvider, useOrganization } from './contexts/OrganizationContext';
import { Toaster } from './components/ui/sonner';
import { AppErrorBoundary } from './components/AppErrorBoundary';
import { installGlobalErrorFormatter } from './lib/userFriendlyError';
import { LoadErrorState } from './components/LoadErrorState';
import Login from './pages/Login';
import ForgotPassword from './pages/ForgotPassword';
import ResetPassword from './pages/ResetPassword';
import Dashboard from './pages/Dashboard';
import Facilities from './pages/Facilities';
import Emissions from './pages/Emissions';
import Sinks from './pages/Sinks';
import BaseYearEmissions from './pages/BaseYearEmissions';
import BaseYearAndTargets from './pages/BaseYearAndTargets';
import Reports from './pages/Reports';
import MISReports from './pages/MISReports';
import UserManagement from './pages/UserManagement';
import OrganizationDetails from './pages/OrganizationDetails';
import SuperAdminDashboard from './pages/SuperAdminDashboard';
import OrganizationManagement from './pages/OrganizationManagement';
import AdminManagement from './pages/AdminManagement';
import EmissionFactors from './pages/EmissionFactors';
import FuelDatabase from './pages/FuelDatabase';
import Units from './pages/Units';
import Sectors from './pages/Sectors';
import GWPConfiguration from './pages/GWPConfiguration';
import CurrencyConversion from './pages/CurrencyConversion';
import ScopeCategoryManagement from './pages/ScopeCategoryManagement';
import CalculationSandbox from './pages/CalculationSandbox';
import VariableRegistry from './pages/VariableRegistry';
import PropertySourceMapping from './pages/PropertySourceMapping';
import FormulaBuilder from './pages/FormulaBuilder';
import DecisionTreeEditor from './pages/DecisionTreeEditor';
import CalcEngineUnits from './pages/CalcEngineUnits';
import InputFieldMapping from './pages/InputFieldMapping';
import DynamicEmissionsTest from './pages/DynamicEmissionsTest';
import Profile from './pages/Profile';
import AccountSettings from './pages/AccountSettings';
import CreditsUsage from './pages/CreditsUsage';
import Scope3EF from './pages/Scope3EF';
import AuditTrails from './pages/AuditTrails';
import BulkUpload from './pages/BulkUpload';
import Environment from './pages/Environment';
import OrgEnvironmentKPI from './pages/OrgEnvironmentKPI';
import OrgSectionKPI from './pages/OrgSectionKPI';
import Social from './pages/Social';
import HRWorkforce from './pages/HRWorkforce';
import SBTiTargets from './pages/SBTiTargets';
import Governance from './pages/Governance';
import ESGConfig from './pages/ESGConfig';
import KPIDefinitions from './pages/KPIDefinitions';
import Reporting from './pages/Reporting';
import BRSRModule from './components/BRSRModule';
import GRIModule from './components/GRIModule';
import Layout from './components/Layout';
import EntitlementRoute from './components/EntitlementRoute';
import PasswordChangeModal from './components/PasswordChangeModal';
import ApproverQueue from './components/ApproverQueue';
import MyAssignments from './pages/MyAssignments';
import PlaceholderPage from './pages/PlaceholderPage';
import GHGAnalysis from './pages/GHGAnalysis';
import EnvironmentAnalysis from './pages/EnvironmentAnalysis';
import EnergyAnalysis from './pages/EnergyAnalysis';
import WaterAnalysis from './pages/WaterAnalysis';
import WasteAnalysis from './pages/WasteAnalysis';
import SocialAnalysis from './pages/SocialAnalysis';
import GovernanceAnalysis from './pages/GovernanceAnalysis';
import MaterialityModule, { MaterialityPublicPage } from './modules/materiality/module/MaterialityModule';
import SurveyPage, { SharedSurveyPage } from './modules/materiality/module/pages/SurveyPage';
import PanelPage from './modules/materiality/module/pages/PanelPage';
import PilotModule, { DocumentsModule, PeersModule } from './modules/pilot/module/PilotModule';
import ESGTargetsTab from './components/ESGTargetsTab';
import WorkflowApproverQueue from './pages/WorkflowApproverQueue';
import WorkflowTracker from './pages/WorkflowTracker';
import WorkflowMyTask from './pages/WorkflowMyTask';
import PcfModule from './modules/pcf/module/PcfModule';
import ValueChainCustomerModule from './modules/value-chain/customer/CustomerModule';
import ValueChainSupplierModule, { ValueChainPublicPage } from './modules/value-chain/supplier/SupplierModule';
import CbamModule, { CbamPublicPage } from './modules/cbam/module/CbamModule';
import SupplierPortal from './modules/cbam/module/pages/SupplierPortal';
import VerifierPortal from './modules/cbam/module/pages/VerifierPortal';
import SupplierAssessmentSuppliers from './pages/SupplierAssessmentSuppliers';
import SupplierResponseReviewPage from './modules/supplier-assessment/SupplierResponseReviewPage';
import SupplierAssessmentESG from './pages/SupplierAssessmentESG';
import SupplierAssessmentGHG from './pages/SupplierAssessmentGHG';
import SupplierAssessmentRanking from './pages/SupplierAssessmentRanking';
import SupplierDocumentsAdmin from './modules/supplier-assessment/SupplierDocumentsAdmin';
import SupplierDocuments from './modules/supplier-assessment/SupplierDocuments';
import SupplierTrainingAdmin from './modules/supplier-assessment/SupplierTrainingAdmin';
import SupplierTraining from './modules/supplier-assessment/SupplierTraining';
import SupplierGHGSubmission from './modules/supplier-assessment/SupplierGHGSubmission';
import SupplierAssessmentAdminLayout from './modules/supplier-assessment/SupplierAssessmentAdminLayout';
import SupplierPortalDashboard from './pages/SupplierPortalDashboard';
import SupplierPortalESG from './pages/SupplierPortalESG';
import SupplierPortalQuestionnaire from './pages/SupplierPortalQuestionnaire';
import SupplierFacilitySetup from './modules/supplier-assessment/SupplierFacilitySetup';
// SupplierPortalEmissions removed - suppliers use main GHG Emissions flow
import OCRInvoice from './pages/OCRInvoice';
import SustainabilityConfig from './pages/SustainabilityConfig';
import { SupplierAssessmentPeriodProvider } from './contexts/SupplierAssessmentPeriodContext';
import { ConnectivityProvider } from './contexts/ConnectivityContext';
import { ConnectivityStatusBanner } from './components/ConnectivityStatusBanner';
import { initializeCategoryModules } from './modules/emissions';
import { useModuleAccess } from './hooks/useModuleAccess';
import { isGhgOnlyCustomer } from './config/moduleNavigationAccess';

// Initialize the emissions Category Registry once at app boot.
// Pure registration step — does not alter any existing business logic.
initializeCategoryModules();

const ProtectedRoute = ({ children }) => {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return children;
};

const SuperAdminRoute = ({ children }) => {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
      </div>
    );
  }

  if (!user || user.role !== 'super_admin') {
    return <Navigate to="/dashboard" replace />;
  }

  return children;
};

const AdminRoute = ({ children }) => {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
      </div>
    );
  }

  if (!user || !['admin', 'super_admin'].includes(user.role)) {
    return <Navigate to="/dashboard" replace />;
  }

  return children;
};

const GhgUserRouteGate = ({ children, enabled }) => {
  const location = useLocation();
  const allowed = /^\/ghg(?:$|\/(?:analysis|scope1|scope2|scope3|biogenic)$)/.test(location.pathname);
  if (enabled && !allowed) return <Navigate to="/ghg" replace />;
  return children;
};

const AppRoutes = () => {
  const { user } = useAuth();
  const { hasAccess, loading: moduleAccessLoading } = useModuleAccess();
  const isCustomerUser = user?.role === 'user' && user?.user_type !== 'supplier' && user?.org_type !== 'supplier';
  if (isCustomerUser && moduleAccessLoading) {
    return <div className="flex min-h-screen items-center justify-center" data-testid="ghg-user-access-loading"><div className="h-12 w-12 animate-spin rounded-full border-b-2 border-primary" /></div>;
  }
  const isGhgOnlyUser = isCustomerUser && isGhgOnlyCustomer(hasAccess);
  const defaultRoute = user?.role === 'super_admin'
    ? '/super-admin'
    : user?.user_type === 'supplier' || user?.org_type === 'supplier'
      ? '/supplier-assessment/supplier'
      : isGhgOnlyUser ? '/ghg' : '/dashboard';

  return (
    <>
      <Routes>
        <Route path="/login" element={user ? <Navigate to={defaultRoute} replace /> : <Login />} />
        <Route path="/cbam/supplier/:token" element={<CbamPublicPage><SupplierPortal /></CbamPublicPage>} />
        <Route path="/cbam/verifier/:token" element={<CbamPublicPage><VerifierPortal /></CbamPublicPage>} />
        <Route path="/materiality/survey/a/:stoken" element={<MaterialityPublicPage><SharedSurveyPage /></MaterialityPublicPage>} />
        <Route path="/materiality/survey/:token" element={<MaterialityPublicPage><SurveyPage /></MaterialityPublicPage>} />
        <Route path="/materiality/panel/:token" element={<MaterialityPublicPage><PanelPage /></MaterialityPublicPage>} />
        <Route path="/vc-verify/:code" element={<ValueChainPublicPage />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/" element={user ? <Navigate to={defaultRoute} replace /> : <Navigate to="/login" replace />} />
        
        <Route path="/" element={
          <ProtectedRoute>
            <GhgUserRouteGate enabled={isGhgOnlyUser}>
              <Layout />
            </GhgUserRouteGate>
          </ProtectedRoute>
        }>
          <Route path="dashboard" element={<Dashboard />} />
          <Route path="profile" element={<Profile />} />
          <Route path="account-settings" element={<AccountSettings />} />
          <Route path="credits-usage" element={<CreditsUsage />} />
          
          {/* Super Admin Routes */}
          <Route path="super-admin">
            <Route index element={
              <SuperAdminRoute>
                <SuperAdminDashboard />
              </SuperAdminRoute>
            } />
            <Route path="organizations" element={
              <SuperAdminRoute>
                <OrganizationManagement />
              </SuperAdminRoute>
            } />
            <Route path="admins" element={
              <SuperAdminRoute>
                <AdminManagement />
              </SuperAdminRoute>
            } />
            <Route path="emission-factors" element={
              <SuperAdminRoute>
                <EmissionFactors />
              </SuperAdminRoute>
            } />
            <Route path="fuel-database" element={
              <SuperAdminRoute>
                <FuelDatabase />
              </SuperAdminRoute>
            } />
            <Route path="scope3-ef" element={
              <SuperAdminRoute>
                <Scope3EF />
              </SuperAdminRoute>
            } />
            <Route path="units" element={
              <SuperAdminRoute>
                <Units />
              </SuperAdminRoute>
            } />
            <Route path="sectors" element={
              <SuperAdminRoute>
                <Sectors />
              </SuperAdminRoute>
            } />
            <Route path="gwp-config" element={
              <SuperAdminRoute>
                <GWPConfiguration />
              </SuperAdminRoute>
            } />
            <Route path="currency-conversion" element={
              <SuperAdminRoute>
                <CurrencyConversion />
              </SuperAdminRoute>
            } />
            <Route path="scopes-categories" element={
              <SuperAdminRoute>
                <ScopeCategoryManagement />
              </SuperAdminRoute>
            } />
            <Route path="calc-sandbox" element={
              <SuperAdminRoute>
                <CalculationSandbox />
              </SuperAdminRoute>
            } />
            <Route path="variable-registry" element={
              <SuperAdminRoute>
                <VariableRegistry />
              </SuperAdminRoute>
            } />
            <Route path="property-sources" element={
              <SuperAdminRoute>
                <PropertySourceMapping />
              </SuperAdminRoute>
            } />
            <Route path="formula-builder" element={
              <SuperAdminRoute>
                <FormulaBuilder />
              </SuperAdminRoute>
            } />
            <Route path="decision-trees" element={
              <SuperAdminRoute>
                <DecisionTreeEditor />
              </SuperAdminRoute>
            } />
            <Route path="calc-engine-units" element={
              <SuperAdminRoute>
                <CalcEngineUnits />
              </SuperAdminRoute>
            } />
            <Route path="input-field-mapping" element={
              <SuperAdminRoute>
                <InputFieldMapping />
              </SuperAdminRoute>
            } />
            <Route path="esg-config" element={
              <SuperAdminRoute>
                <ESGConfig />
              </SuperAdminRoute>
            } />
            <Route path="kpi-definitions" element={
              <SuperAdminRoute>
                <KPIDefinitions />
              </SuperAdminRoute>
            } />
            <Route path="org-config" element={
              <SuperAdminRoute>
                <SustainabilityConfig />
              </SuperAdminRoute>
            } />
          </Route>
          
          {/* Admin & User Routes */}
          <Route path="organization" element={<OrganizationDetails />} />
          <Route path="facilities" element={<Facilities />} />
          <Route path="emissions" element={<Navigate to="/ghg/scope1" replace />} />
          <Route path="ghg" element={<EntitlementRoute entitlement="environment.ghg"><Emissions /></EntitlementRoute>} />
          <Route path="ghg/scope1" element={<EntitlementRoute entitlement="environment.ghg.scope_1_2"><Emissions /></EntitlementRoute>} />
          <Route path="ghg/scope2" element={<EntitlementRoute entitlement="environment.ghg.scope_1_2"><Emissions /></EntitlementRoute>} />
          <Route path="ghg/scope3" element={<EntitlementRoute entitlement="environment.ghg.scope_3"><Emissions /></EntitlementRoute>} />
          <Route path="ghg/biogenic" element={<EntitlementRoute entitlement="environment.ghg"><Emissions /></EntitlementRoute>} />
          <Route path="emissions/dynamic" element={<DynamicEmissionsTest />} />
          <Route path="bulk-upload" element={<BulkUpload />} />
          <Route path="ghg/analysis" element={<EntitlementRoute entitlement="environment.ghg"><GHGAnalysis /></EntitlementRoute>} />
          <Route path="sinks" element={<EntitlementRoute entitlement="environment.ghg"><Sinks /></EntitlementRoute>} />
          <Route path="base-year-emissions" element={<BaseYearAndTargets />} />
          <Route path="environment" element={<Environment />} />
          <Route path="environment/energy" element={<EntitlementRoute entitlement="environment.energy"><Environment preFilterCategory="Energy" /></EntitlementRoute>} />
          <Route path="environment/water" element={<Environment preFilterCategory="Water" />} />
          <Route path="environment/waste" element={<Environment preFilterCategory="Waste" />} />
          <Route path="environment/biodiversity" element={<Environment preFilterCategory="Biodiversity" />} />
          <Route path="environment/others" element={
            <EntitlementRoute
              anyOf={['environment.climate_change', 'environment.material', 'environment.other_emissions']}
              moduleName="environment others"
            >
              <Environment preFilterCategory="Others" />
            </EntitlementRoute>
          } />
          <Route path="environment/analysis" element={<EnvironmentAnalysis />} />
          <Route path="environment/energy/analysis" element={<EntitlementRoute entitlement="environment.energy"><EnergyAnalysis /></EntitlementRoute>} />
          <Route path="environment/water/analysis" element={<WaterAnalysis />} />
          <Route path="environment/waste/analysis" element={<WasteAnalysis />} />
          {/* Catch-all for org-specific environment modules (Power, Steam, etc.) */}
          <Route path="environment/:moduleCode/:subcatCode" element={<OrgEnvironmentKPI />} />
          <Route path="environment/:moduleCode" element={<OrgEnvironmentKPI />} />
          <Route path="social" element={<Social />} />
          <Route path="social/analysis" element={<SocialAnalysis />} />
          {/* Catch-all for org-specific social modules */}
          <Route path="social/:moduleCode/:subcatCode" element={<OrgSectionKPI section="social" />} />
          <Route path="social/:moduleCode" element={<OrgSectionKPI section="social" />} />
          <Route path="hr-workforce" element={<HRWorkforce />} />
          <Route path="governance" element={<Governance />} />
          <Route path="governance/analysis" element={<GovernanceAnalysis />} />
          {/* Catch-all for org-specific governance modules */}
          <Route path="governance/:moduleCode/:subcatCode" element={<OrgSectionKPI section="governance" />} />
          <Route path="governance/:moduleCode" element={<OrgSectionKPI section="governance" />} />
          <Route path="reporting" element={<Reporting />} />
          <Route path="reporting/brsr" element={<BRSRModule />} />
          <Route path="reporting/gri" element={<GRIModule />} />
          <Route path="reporting/materiality" element={<PlaceholderPage title="Materiality Assessment" />} />
          <Route path="materiality/*" element={<EntitlementRoute entitlement="materiality" moduleName="Materiality Assessment"><MaterialityModule /></EntitlementRoute>} />
          <Route path="workflow/tracker" element={<AdminRoute><WorkflowTracker /></AdminRoute>} />
          <Route path="workflow/my-task" element={<WorkflowMyTask />} />
          <Route path="workflow/approver-queue" element={<WorkflowApproverQueue />} />
          <Route path="uploads/ghg-entry" element={<Emissions />} />
          <Route path="ghg/base-year" element={<EntitlementRoute entitlement="environment.ghg"><BaseYearEmissions /></EntitlementRoute>} />
          <Route path="uploads/bulk" element={<EntitlementRoute entitlement="uploads"><BulkUpload /></EntitlementRoute>} />
          <Route path="uploads/ocr" element={<OCRInvoice />} />
          <Route path="uploads/kpi-metrics" element={<PlaceholderPage title="KPI Metrics" />} />
          <Route path="targets/voluntary/environment" element={<EntitlementRoute entitlement="targets"><ESGTargetsTab section="environment" /></EntitlementRoute>} />
          <Route path="targets/voluntary/social" element={<ESGTargetsTab section="social" />} />
          <Route path="targets/voluntary/governance" element={<ESGTargetsTab section="governance" />} />
          <Route path="targets/sbti" element={<SBTiTargets />} />
          <Route path="repo-pilot" element={<Navigate to="/pilot" replace />} />
          <Route path="my-assignments" element={<Navigate to="/workflow/my-task" replace />} />
          <Route path="approver-queue" element={<Navigate to="/workflow/approver-queue" replace />} />
          <Route path="bulk-upload" element={<Navigate to="/uploads/bulk" replace />} />
          <Route path="base-year-emissions" element={<Navigate to="/targets/voluntary/environment" replace />} />
          <Route path="targets/voluntary/ghg" element={<Navigate to="/targets/voluntary/environment" replace />} />
          <Route path="reports" element={<Reports />} />
          <Route path="mis-reports" element={<MISReports />} />
          <Route path="peer-benchmarking" element={<Navigate to="/peers" replace />} />
          <Route path="pilot/*" element={<EntitlementRoute entitlement="repo_pilot" moduleName="Repo-Pilot"><PilotModule /></EntitlementRoute>} />
          <Route path="documents/*" element={<DocumentsModule />} />
          <Route path="peers/*" element={<EntitlementRoute entitlement="peer_benchmarking" moduleName="Peer Benchmarking"><PeersModule /></EntitlementRoute>} />
          <Route path="cbam/*" element={<EntitlementRoute entitlement="cbam" moduleName="CBAM"><CbamModule /></EntitlementRoute>} />
          <Route path="pcf-studio/*" element={<EntitlementRoute entitlement="pcf_studio" moduleName="PCF Studio"><PcfModule /></EntitlementRoute>} />
          <Route path="supplier-assessment/pcf/*" element={<EntitlementRoute entitlement="supplier_assessment" moduleName="Supplier Assessment"><EntitlementRoute entitlement="value_chain" moduleName="PCF"><ValueChainCustomerModule /></EntitlementRoute></EntitlementRoute>} />
          <Route path="supplier-assessment/pcf-supplier/*" element={<ValueChainSupplierModule />} />
          
          {/* Supplier Assessment Routes (Customer Admin) */}
          <Route path="supplier-assessment" element={<AdminRoute><SupplierAssessmentPeriodProvider><SupplierAssessmentAdminLayout /></SupplierAssessmentPeriodProvider></AdminRoute>}>
            <Route path="suppliers" element={<SupplierAssessmentSuppliers />} />
            <Route path="esg" element={<SupplierAssessmentESG />} />
            <Route path="suppliers/:supplierId/questionnaires/:questionnaireId/review" element={<SupplierResponseReviewPage />} />
            <Route path="ghg" element={<SupplierAssessmentGHG />} />
            <Route path="ranking" element={<SupplierAssessmentRanking />} />
            <Route path="documents" element={<SupplierDocumentsAdmin />} />
            <Route path="trainings" element={<SupplierTrainingAdmin />} />
          </Route>
          
          {/* Supplier Portal Routes (Supplier Users) */}
          <Route path="supplier-assessment/supplier" element={<SupplierPortalDashboard />} />
          <Route path="supplier-assessment/supplier/facility" element={<SupplierFacilitySetup />} />
          <Route path="supplier-assessment/supplier/esg" element={<SupplierPortalESG />} />
          <Route path="supplier-assessment/questionnaire/:questionnaireId" element={<SupplierPortalQuestionnaire />} />
          <Route path="supplier-assessment/documents/review" element={<SupplierDocuments />} />
          <Route path="supplier-assessment/training" element={<SupplierTraining />} />
          <Route path="supplier-assessment/emissions" element={<SupplierGHGSubmission />} />
          
          <Route path="users" element={
            <AdminRoute>
              <UserManagement />
            </AdminRoute>
          } />
          <Route path="audit-trails" element={
            <AdminRoute>
              <AuditTrails />
            </AdminRoute>
          } />
          <Route path="sustainability-config" element={
            <SuperAdminRoute>
              <SustainabilityConfig />
            </SuperAdminRoute>
          } />
        </Route>
      </Routes>
      <PasswordChangeModal />
    </>
  );
};

const OrganizationErrorGate = () => {
  const { loadError, refreshOrganization } = useOrganization();
  const { token, user } = useAuth();
  if (!token || !user || user.role === 'super_admin' || !loadError) return <AppRoutes />;
  return <main className="mx-auto max-w-4xl px-6 py-16" data-testid="organization-context-error-page">
    <LoadErrorState
      title="Unable to load organization settings"
      message={loadError}
      onRetry={refreshOrganization}
      testId="organization-context-load-error"
    />
  </main>;
};

installGlobalErrorFormatter();
function App() {
  return (
    <AppErrorBoundary>
    <AuthProvider>
      <ConnectivityProvider>
        <OrganizationProvider>
          <BrowserRouter>
            <div className="App">
              <ConnectivityStatusBanner />
              <OrganizationErrorGate />
              <Toaster position="top-right" />
              <KpiOverrideHost />
            </div>
          </BrowserRouter>
        </OrganizationProvider>
      </ConnectivityProvider>
    </AuthProvider>
    </AppErrorBoundary>
  );
}

export default App;