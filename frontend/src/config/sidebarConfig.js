/**
 * Sidebar menu configuration.
 * `icon` is a string key mapped to lucide-react components in the Sidebar.
 * `key` is used for access flag matching.
 * `path` is the route path.
 * `adminOnly` restricts to admin/super_admin roles.
 */
const sidebarConfig = [
  {
    key: 'dashboard',
    accessScope: 'core',
    label: 'Dashboard',
    icon: 'LayoutDashboard',
    path: '/dashboard',
  },
  {
    key: 'organization',
    accessScope: 'core',
    label: 'Organization',
    icon: 'Building2',
    path: '/organization',
  },
  {
    key: 'facilities',
    accessScope: 'core',
    label: 'Facilities',
    icon: 'Factory',
    path: '/facilities',
    adminOnly: true,
  },
  {
    key: 'repo_pilot',
    label: 'Repo-Pilot',
    icon: 'Bot',
    path: '/repo-pilot',
  },
  {
    key: 'repo_pilot.ai',
    label: 'Repo-Pilot AI',
    icon: 'Sparkles',
    children: [
      { key: 'repo_pilot.ai.ask', label: 'Ask', icon: 'MessageSquareText', path: '/pilot' },
      { key: 'repo_pilot.ai.documents', label: 'Documents', icon: 'Files', path: '/pilot/documents' },
      { key: 'repo_pilot.ai.credits', label: 'Credits', icon: 'Coins', path: '/pilot/credits' },
    ],
  },
  {
    key: 'environment',
    label: 'Environment',
    icon: 'Leaf',
    children: [
      { key: 'environment.ghg', label: 'GHG Module', icon: 'Cloud', children: [
          { key: 'environment.ghg.logs', label: 'Logs', icon: 'FileText', path: '/ghg' },
          { key: 'environment.ghg.sinks', label: 'Sinks', icon: 'TreeDeciduous', path: '/sinks' },
          { key: 'environment.ghg.base_year', label: 'Base Year', icon: 'CalendarDays', path: '/ghg/base-year' },
          { key: 'environment.ghg.analysis', label: 'Analysis', icon: 'BarChart3', path: '/ghg/analysis' },
      ] },
      { key: 'environment.energy', label: 'Energy', icon: 'Zap', children: [
          { key: 'environment.energy.kpi', label: 'KPI', icon: 'FileText', path: '/environment/energy' },
          { key: 'environment.energy.analysis', label: 'Analysis', icon: 'BarChart3', path: '/environment/energy/analysis' },
      ] },
      { key: 'environment.water', label: 'Water', icon: 'Droplets', children: [
          { key: 'environment.water.kpi', label: 'KPI', icon: 'FileText', path: '/environment/water' },
          { key: 'environment.water.analysis', label: 'Analysis', icon: 'BarChart3', path: '/environment/water/analysis' },
      ] },
      { key: 'environment.waste', label: 'Waste', icon: 'Trash2', children: [
          { key: 'environment.waste.kpi', label: 'KPI', icon: 'FileText', path: '/environment/waste' },
          { key: 'environment.waste.analysis', label: 'Analysis', icon: 'BarChart3', path: '/environment/waste/analysis' },
      ] },
      {
        key: 'environment.others', label: 'Others', icon: 'Leaf', path: '/environment/others',
        anyAccess: ['environment.climate_change', 'environment.material', 'environment.other_emissions'],
      },
      { key: 'environment.analysis', label: 'Analysis', icon: 'BarChart3', path: '/environment/analysis' },
    ],
  },
  {
    key: 'social',
    label: 'Social',
    icon: 'Users2',
    children: [
      { key: 'social.kpi', label: 'KPI', icon: 'FileText', path: '/social' },
      { key: 'social.analysis', label: 'Analysis', icon: 'BarChart3', path: '/social/analysis' },
    ],
  },
  {
    key: 'governance',
    label: 'Governance',
    icon: 'Shield',
    children: [
      { key: 'governance.kpi', label: 'KPI', icon: 'FileText', path: '/governance' },
      { key: 'governance.analysis', label: 'Analysis', icon: 'BarChart3', path: '/governance/analysis' },
    ],
  },
  {
    key: 'materiality',
    label: 'Materiality Assessment',
    icon: 'BarChart3',
    children: [
      { key: 'materiality.analysis', label: 'Analysis', icon: 'LineChart', path: '/materiality' },
      { key: 'materiality.assessments', label: 'Assessments', icon: 'ListChecks', path: '/materiality/assessments' },
      { key: 'materiality.scope', label: 'Reporting Scope', icon: 'Filter', path: '/materiality/scope' },
      { key: 'materiality.library', label: 'GRI Topic Library', icon: 'Library', path: '/materiality/library' },
      { key: 'materiality.method', label: 'Methodology', icon: 'Settings2', path: '/materiality/method' },
    ],
  },
  {
    key: 'reporting',
    label: 'Reporting',
    icon: 'FileText',
    children: [
      { key: 'reporting.brsr', label: 'BRSR', icon: 'ScrollText', path: '/reporting/brsr' },
      { key: 'reporting.gri', label: 'GRI', icon: 'BookOpen', path: '/reporting/gri' },
    ],
  },
  {
    key: 'workflow',
    label: 'Workflow',
    icon: 'ClipboardCheck',
    children: [
      { key: 'workflow.tracker', label: 'Tracker', icon: 'ClipboardCheck', path: '/workflow/tracker' },
      { key: 'workflow.my_task', label: 'My Task', icon: 'Inbox', path: '/workflow/my-task' },
      { key: 'workflow.approver_queue', label: 'Approver Queue', icon: 'CheckSquare', path: '/workflow/approver-queue' },
    ],
  },
  {
    key: 'uploads',
    label: 'Uploads',
    icon: 'Upload',
    children: [
      { key: 'uploads.bulk_upload', label: 'Bulk Uploads', icon: 'Upload', path: '/uploads/bulk' },
      { key: 'uploads.ocr', label: 'OCR Detection', icon: 'ScanText', path: '/uploads/ocr' },
    ],
  },
  {
    key: 'targets',
    label: 'Targets',
    icon: 'Target',
    children: [
      {
        key: 'targets.voluntary',
        label: 'Voluntary Targets',
        icon: 'Sprout',
        children: [
          { key: 'targets.voluntary.environment', label: 'Environment Targets', path: '/targets/voluntary/environment' },
          { key: 'targets.voluntary.social', label: 'Social Targets', path: '/targets/voluntary/social' },
          { key: 'targets.voluntary.governance', label: 'Governance Targets', path: '/targets/voluntary/governance' },
        ],
      },
      { key: 'targets.sbti', label: 'SBTi Targets', icon: 'Target', path: '/targets/sbti' },
    ],
  },
  {
    key: 'reports',
    label: 'Reports',
    icon: 'FileText',
    path: '/reports',
  },
  {
    key: 'mis_reports',
    label: 'MIS Reports',
    icon: 'FileBarChart',
    path: '/mis-reports',
  },
  {
    key: 'peer_benchmarking',
    label: 'Peer Benchmarking',
    icon: 'GitCompareArrows',
    path: '/peer-benchmarking',
  },
  {
    key: 'peer_benchmarking.ai',
    label: 'Peer Benchmarking AI',
    icon: 'Handshake',
    path: '/peers',
  },
  {
    key: 'pcf_studio',
    label: 'PCF',
    icon: 'PackageSearch',
    children: [
      { key: 'pcf_studio.analytics', label: 'Analytics', icon: 'Gauge', path: '/pcf-studio' },
      { key: 'pcf_studio.products', label: 'Products', icon: 'Package', path: '/pcf-studio/products' },
      { key: 'pcf_studio.settings', label: 'Methodology', icon: 'Settings2', path: '/pcf-studio/settings' },
    ],
  },
  {
    key: 'cbam',
    label: 'CBAM',
    icon: 'Ship',
    children: [
      { key: 'cbam.analytics', label: 'Analytics', icon: 'Gauge', path: '/cbam' },
      { key: 'cbam.imports', label: 'Import Lines', icon: 'PackageOpen', path: '/cbam/imports' },
      { key: 'cbam.installations', label: 'Installations', icon: 'Factory', path: '/cbam/installations' },
      { key: 'cbam.suppliers', label: 'Supplier Requests', icon: 'Truck', path: '/cbam/suppliers' },
      { key: 'cbam.declarations', label: 'Declarations', icon: 'Receipt', path: '/cbam/declarations' },
      { key: 'cbam.reference', label: 'Reference Data', icon: 'BookOpen', path: '/cbam/reference' },
      { key: 'cbam.settings', label: 'Workflow Settings', icon: 'Settings2', path: '/cbam/settings' },
    ],
  },
  {
    key: 'supplier_assessment',
    label: 'Supplier Assessment',
    icon: 'Truck',
    children: [
      { key: 'supplier_assessment.suppliers', label: 'Suppliers', icon: 'Building2', path: '/supplier-assessment/suppliers', adminOnly: true },
      { key: 'supplier_assessment.esg', label: 'ESG Questionnaire', icon: 'ClipboardList', path: '/supplier-assessment/esg', adminOnly: true },
      { key: 'supplier_assessment.ghg', label: 'GHG Emissions', icon: 'Cloud', path: '/supplier-assessment/ghg', adminOnly: true },
      { key: 'supplier_assessment.documents', label: 'Documents', icon: 'FileSignature', path: '/supplier-assessment/documents', adminOnly: true },
      { key: 'supplier_assessment.trainings', label: 'Trainings', icon: 'GraduationCap', path: '/supplier-assessment/trainings', adminOnly: true },
      { key: 'supplier_assessment.ranking', label: 'Analysis', icon: 'Trophy', path: '/supplier-assessment/ranking', adminOnly: true },
      {
        key: 'value_chain',
        label: 'PCF',
        icon: 'Network',
        children: [
          { key: 'value_chain.analysis', label: 'Analysis', icon: 'LayoutDashboard', path: '/supplier-assessment/pcf/analysis' },
          { key: 'value_chain.products', label: 'Products', icon: 'Package', path: '/supplier-assessment/pcf/products' },
          { key: 'value_chain.assignments', label: 'Assignments', icon: 'ClipboardCheck', path: '/supplier-assessment/pcf/assignments' },
          { key: 'value_chain.simulator', label: 'Sourcing Simulator', icon: 'Shuffle', path: '/supplier-assessment/pcf/simulator' },
          { key: 'value_chain.suppliers', label: 'Supplier Engagement', icon: 'Handshake', path: '/supplier-assessment/pcf/suppliers' },
          { key: 'value_chain.my_tasks', label: 'My Tasks', icon: 'ClipboardList', path: '/supplier-assessment/pcf-supplier', supplierOnly: true },
          { key: 'value_chain.my_compare', label: 'How You Compare', icon: 'BarChart3', path: '/supplier-assessment/pcf-supplier/compare', supplierOnly: true },
          { key: 'value_chain.my_history', label: 'History', icon: 'History', path: '/supplier-assessment/pcf-supplier/history', supplierOnly: true },
          { key: 'value_chain.my_caps', label: 'Action Plans', icon: 'ShieldAlert', path: '/supplier-assessment/pcf-supplier/caps', supplierOnly: true },
        ],
      },
      // Supplier-side routes (shown only for supplier users)
      { key: 'supplier_assessment.supplier', label: 'Supplier', icon: 'User', path: '/supplier-assessment/supplier', supplierOnly: true },
      { key: 'supplier_assessment.my_esg', label: 'ESG', icon: 'ClipboardList', path: '/supplier-assessment/supplier/esg', supplierOnly: true },
      { key: 'supplier_assessment.my_ghg', label: 'GHG', icon: 'Cloud', path: '/supplier-assessment/emissions', supplierOnly: true },
      { key: 'supplier_assessment.my_documents', label: 'Documents', icon: 'FileSignature', path: '/supplier-assessment/documents/review', supplierOnly: true },
      { key: 'supplier_assessment.my_training', label: 'Trainings', icon: 'GraduationCap', path: '/supplier-assessment/training', supplierOnly: true },
    ],
  },
  {
    key: 'audit_trails',
    label: 'Audit Trails',
    icon: 'ScrollText',
    path: '/audit-trails',
    adminOnly: true,
  },
];

export default sidebarConfig;
