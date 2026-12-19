import React, { useState, useEffect, useMemo } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { useAuth } from '../contexts/AuthContext';
import { useModuleAccess } from '../hooks/useModuleAccess';
import sidebarConfig from '../config/sidebarConfig';
import { Button } from './ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from './ui/dropdown-menu';
import { ChevronDown, ChevronRight, ChevronUp, Coins, LogOut, Settings, User as UserIcon, Users, X } from 'lucide-react';
import * as LucideIcons from 'lucide-react';
import superAdminSidebarConfig from '../config/superAdminSidebarConfig';
import { isSupplierMutedMenuItem } from '../config/supplierNavigation';
import { isUserRestrictedKey, isGhgOnlyCustomer } from '../config/moduleNavigationAccess';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;
const LOGO_FALLBACK = '/sustainrepo-logo.png';

const ENV_MODULE_ICONS = { power: 'Zap', water: 'Droplets', steam: 'Cloud', energy: 'Zap', waste: 'Trash2' };
const SOCIAL_MODULE_ICONS = { workforce: 'Users2', health_safety: 'HeartPulse', community: 'Building2', human_rights: 'Scale' };
const GOVERNANCE_MODULE_ICONS = { board: 'Shield', ethics: 'Scale', compliance: 'FileCheck', risk: 'AlertTriangle' };
const SUPPLIER_ASSESSMENT_LABEL_KEYS = {
  'supplier_assessment.esg': 'esg',
  'supplier_assessment.ghg': 'ghg',
  'supplier_assessment.documents': 'documents',
  'supplier_assessment.trainings': 'training',
};
const SUPPLIER_PORTAL_MODULE_KEYS = {
  'supplier_assessment.my_documents': 'documents',
  'supplier_assessment.my_training': 'training',
};
const SUPPLIER_GHG_REQUIRED_MENU_KEYS = new Set(['facilities', 'environment', 'environment.ghg', 'supplier_assessment.my_ghg']);

function _sectionIcons(section) {
  if (section === 'social') return SOCIAL_MODULE_ICONS;
  if (section === 'governance') return GOVERNANCE_MODULE_ICONS;
  return ENV_MODULE_ICONS;
}

function getIcon(name) {
  return LucideIcons[name] || null;
}

function withSupplierAssessmentLabels(items, resolvedConfig) {
  const modules = resolvedConfig?.supplier_assessment?.modules || {};
  return items.reduce((visibleItems, item) => {
    const supplierModule = SUPPLIER_ASSESSMENT_LABEL_KEYS[item.key];
    visibleItems.push({
      ...item,
      label: supplierModule ? modules[supplierModule]?.display_name || item.label : item.label,
      orgDisabled: Boolean(item.adminOnly && supplierModule && modules[supplierModule]?.enabled === false),
      children: item.children ? withSupplierAssessmentLabels(item.children, resolvedConfig) : item.children,
    });
    return visibleItems;
  }, []);
}

function isActive(path, loc) {
  if (!path) return false;
  const isSupplierResponseReview = /^\/supplier-assessment\/suppliers\/[^/]+\/questionnaires\/[^/]+\/review$/.test(loc.pathname);
  if (path === '/supplier-assessment/esg' && isSupplierResponseReview) return true;
  if (path === '/supplier-assessment/suppliers' && isSupplierResponseReview) return false;
  if (path === '/cbam') return ['/cbam', '/cbam/emissions', '/cbam/geography', '/cbam/holdings', '/cbam/simulator', '/cbam/reference'].includes(loc.pathname.replace(/\/$/, ''));
  return loc.pathname === path || loc.pathname.startsWith(path + '/');
}

function isGroupActive(item, loc) {
  if (item.path && isActive(item.path, loc)) return true;
  if (item.children) return item.children.some(function(c) { return isGroupActive(c, loc); });
  return false;
}

function MenuItem(props) {
  var item = props.item;
  var depth = props.depth;
  var expanded = props.expanded;
  var onToggle = props.onToggle;
  var location = props.location;
  var hasAccess = props.hasAccess;
  var userRole = props.userRole;
  var userType = props.userType;
  var orgType = props.orgType;
  var inheritedMuted = props.inheritedMuted;
  var inheritedLocked = props.inheritedLocked;
  var supplierModules = props.supplierModules;

  // Check adminOnly
  if (item.adminOnly && userRole !== 'admin' && userRole !== 'super_admin') return null;
  // Check supplierOnly - only show to supplier users
  if (item.supplierOnly && userType !== 'supplier' && orgType !== 'supplier') return null;
  var supplierPortalModule = SUPPLIER_PORTAL_MODULE_KEYS[item.key];
  if (item.supplierOnly && supplierPortalModule && (!Array.isArray(supplierModules) || !supplierModules.includes(supplierPortalModule))) return null;
  // Hide admin supplier items from supplier users
  if (!item.supplierOnly && item.key?.startsWith('supplier_assessment.') && (userType === 'supplier' || orgType === 'supplier')) return null;
  if (!item.supplierOnly && item.key?.startsWith('value_chain.') && (userType === 'supplier' || orgType === 'supplier')) return null;
  var isSupplier = userType === 'supplier' || orgType === 'supplier';
  var hasAnyRequiredAccess = !item.anyAccess || item.anyAccess.some(function(accessKey) { return hasAccess(accessKey); });
  var lockedForOrganisation = !isSupplier && (Boolean(item.orgDisabled) || !hasAccess(item.key) || !hasAnyRequiredAccess || isUserRestrictedKey(userRole, item.key));
  var supplierAccessibleItem = item.supplierOnly || ['dashboard', 'facilities', 'profile', 'supplier_assessment', 'value_chain'].includes(item.key) || item.key === 'environment' || item.key?.startsWith('environment.ghg');
  var missingSupplierGhgAssignment = isSupplier && Array.isArray(supplierModules) && !supplierModules.includes('ghg') && SUPPLIER_GHG_REQUIRED_MENU_KEYS.has(item.key);
  var lockedForSupplier = inheritedLocked || missingSupplierGhgAssignment;
  var mutedForSupplier = lockedForSupplier || inheritedMuted || (isSupplier && (isSupplierMutedMenuItem(item.key) || !supplierAccessibleItem));
  var muted = mutedForSupplier || lockedForOrganisation;

  var hasChildren = item.children && item.children.length > 0;
  var active = item.path ? isActive(item.path, location) : false;
  var groupActive = hasChildren && isGroupActive(item, location);
  var isOpen = expanded[item.key] || false;
  var Icon = item.icon ? getIcon(item.icon) : null;
  var padClass = depth === 0 ? 'pl-3' : depth === 1 ? 'pl-8' : 'pl-12';

  if (hasChildren) {
    var groupContent = React.createElement('div', null,
      React.createElement('button', {
        type: 'button',
        onClick: function() { onToggle(item.key); },
        className: 'flex w-full items-center justify-between rounded-md px-3 py-2 text-sm font-medium transition-colors duration-150 ' + padClass + ' ' + (muted ? 'text-stone-400 opacity-55 hover:bg-stone-50 hover:text-stone-500' : groupActive ? 'bg-emerald-50 text-emerald-800' : 'text-stone-600 hover:bg-stone-50 hover:text-stone-900'),
        'data-testid': 'sidebar-' + item.key,
      },
        React.createElement('span', { className: 'flex items-center gap-2.5' },
          Icon ? React.createElement(Icon, { className: 'h-4 w-4 shrink-0' }) : null,
          React.createElement('span', null, item.label)
        ),
        isOpen ? React.createElement(ChevronDown, { className: 'h-3.5 w-3.5' }) : React.createElement(ChevronRight, { className: 'h-3.5 w-3.5' })
      ),
      isOpen ? React.createElement('div', { className: 'mt-0.5 space-y-0.5' },
        item.children.map(function(child) {
          return React.createElement(MenuItem, {
            key: child.key, item: child, depth: depth + 1, expanded: expanded,
            onToggle: onToggle, location: location, hasAccess: hasAccess, userRole: userRole,
            userType: userType, orgType: orgType, inheritedMuted: mutedForSupplier, inheritedLocked: lockedForSupplier, supplierModules: supplierModules
          });
        })
      ) : null
    );
    return groupContent;
  }

  var linkContent = React.createElement(Link, {
    to: item.path,
    className: 'flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors duration-150 ' + padClass + ' ' + (muted ? 'text-stone-400 opacity-55 hover:bg-stone-50 hover:text-stone-500' : active ? 'bg-emerald-100 text-emerald-900' : 'text-stone-600 hover:bg-stone-50 hover:text-stone-900'),
    'data-testid': 'sidebar-' + item.key,
  },
    Icon ? React.createElement(Icon, { className: 'h-4 w-4 shrink-0' }) : null,
    React.createElement('span', null, item.label)
  );
  return linkContent;
}

export default function Sidebar({ mobileOpen, onMobileClose }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, token, logout } = useAuth();
  const { hasAccess, loading: accessLoading } = useModuleAccess();
  const [logoUrl, setLogoUrl] = useState(LOGO_FALLBACK);
  const [resolvedConfig, setResolvedConfig] = useState(null);
  const [supplierModules, setSupplierModules] = useState(null);

  const isSuperAdmin = user?.role === 'super_admin';
  const isSupplier = user?.user_type === 'supplier' || user?.org_type === 'supplier';
  const isGhgOnlyUser = user?.role === 'user' && !isSupplier && isGhgOnlyCustomer(hasAccess);

  // Fetch resolved org config for dynamic environment sidebar
  useEffect(() => {
    if (!token || isSuperAdmin) return;
    axios.get(`${API}/sustainability-config/resolved`, {
      headers: { Authorization: `Bearer ${token}` },
    }).then(r => setResolvedConfig(r.data)).catch(() => null);
  }, [token, isSuperAdmin]);

  useEffect(() => {
    if (!token || !isSupplier) {
      setSupplierModules(null);
      return;
    }
    axios.get(`${API}/supplier-assessment/my-assessment`, {
      headers: { Authorization: `Bearer ${token}` },
    }).then((response) => {
      setSupplierModules((response.data.assessment_modules || []).map((module) => module.code));
    }).catch(() => setSupplierModules(null));
  }, [token, isSupplier]);

  // Build the active sidebar config, replacing section children if org has custom config
  const activeConfig = useMemo(() => {
    if (isSuperAdmin) return superAdminSidebarConfig;
    if (isGhgOnlyUser) {
      return [{
        key: 'environment.ghg',
        label: 'GHG',
        icon: 'Cloud',
        children: [
          { key: 'environment.ghg.logs', label: 'Logs', icon: 'FileText', path: '/ghg' },
          { key: 'environment.ghg.analysis', label: 'Analysis', icon: 'BarChart3', path: '/ghg/analysis' },
        ],
      }];
    }
    const configuredSidebar = withSupplierAssessmentLabels(sidebarConfig, resolvedConfig);
    if (!resolvedConfig?.has_org_config) return configuredSidebar;

    const mode = resolvedConfig.modules_mode; // "default" | "default_custom" | "custom"

    // Pure default → static sidebar as-is
    if (mode === 'default' && !resolvedConfig.has_enabled_filter) return configuredSidebar;

    // Build environment children based on mode
    const buildEnvChildren = () => {
      const icons = _sectionIcons('environment');
      // GHG Module is always static
      const ghg = {
        key: 'environment.ghg', label: 'GHG Module', icon: 'Cloud', children: [
          { key: 'environment.ghg.logs', label: 'Logs', icon: 'FileText', path: '/ghg' },
          { key: 'environment.ghg.sinks', label: 'Sinks', icon: 'TreeDeciduous', path: '/sinks' },
          { key: 'environment.ghg.base_year', label: 'Base Year', icon: 'CalendarDays', path: '/ghg/base-year' },
          { key: 'environment.ghg.analysis', label: 'Analysis', icon: 'BarChart3', path: '/ghg/analysis' },
        ],
      };

      // Modules to never show as sidebar items (handled by static GHG Module)
      const SIDEBAR_HIDDEN_MODULES = new Set(['ghg_emissions']);

      if (mode === 'custom') {
        // Custom only: GHG + custom modules
        const customs = (resolvedConfig.modules || []).filter(m => m.is_custom && !SIDEBAR_HIDDEN_MODULES.has(m.module_code));
        const children = [ghg];
        customs.forEach(mod => {
          children.push({
            key: `environment.${mod.module_code}`,
            label: mod.module_name,
            icon: icons[mod.module_code] || 'Leaf',
            children: [
              { key: `environment.${mod.module_code}.kpi`, label: 'KPI', icon: 'FileText', path: `/environment/${mod.module_code}` },
              { key: `environment.${mod.module_code}.analysis`, label: 'Analysis', icon: 'BarChart3', path: `/environment/${mod.module_code}/analysis` },
            ],
          });
        });
        return children;
      }

      // default_custom: static defaults (filtered) + custom modules before Others
      const defaultItems = configuredSidebar.find(s => s.key === 'environment')?.children || [];

      // Filter out disabled defaults; separate Others and Analysis (they go last)
      const filtered = [];
      let othersItem = null;
      let analysisItem = null;
      for (const item of defaultItems) {
        const code = item.key.replace('environment.', '');
        if (code === 'others') { othersItem = item; continue; }
        if (code === 'analysis') { analysisItem = item; continue; }
        filtered.push(item);
      }

      // Insert custom modules before Others
      const customs = (resolvedConfig.modules || []).filter(m => m.is_custom && !SIDEBAR_HIDDEN_MODULES.has(m.module_code));
      customs.forEach(mod => {
        filtered.push({
          key: `environment.${mod.module_code}`,
          label: mod.module_name,
          icon: icons[mod.module_code] || 'Leaf',
          children: [
            { key: `environment.${mod.module_code}.kpi`, label: 'KPI', icon: 'FileText', path: `/environment/${mod.module_code}` },
            { key: `environment.${mod.module_code}.analysis`, label: 'Analysis', icon: 'BarChart3', path: `/environment/${mod.module_code}/analysis` },
          ],
        });
      });

      if (othersItem) filtered.push(othersItem);
      if (analysisItem) filtered.push(analysisItem);
      return filtered;
    };

    // Social & Governance: never break into sub-modules, always use static config
    return configuredSidebar.map(item => {
      if (item.key === 'environment' && (mode === 'default_custom' || mode === 'custom')) {
        return { ...item, children: buildEnvChildren() };
      }
      return item;
    });
  }, [isSuperAdmin, isGhgOnlyUser, resolvedConfig]);

  const buildExpanded = () => {
    const result = {};
    const check = (items) => {
      items.forEach(item => {
        if (item.children && isGroupActive(item, location)) result[item.key] = true;
        if (item.children) check(item.children);
      });
    };
    check(activeConfig);
    return result;
  };

  const [expanded, setExpanded] = useState(buildExpanded);

  useEffect(() => {
    setExpanded(prev => {
      const updates = {};
      const check = (items) => {
        items.forEach(item => {
          if (item.children && isGroupActive(item, location) && !prev[item.key]) updates[item.key] = true;
          if (item.children) check(item.children);
        });
      };
      check(activeConfig);
      return Object.keys(updates).length ? { ...prev, ...updates } : prev;
    });
  }, [location.pathname, activeConfig]);

  useEffect(() => {
    axios.get(`${API}/software-assets/logo`).then((r) => {
      const url = r.data?.url;
      if (url?.startsWith(BACKEND_URL)) setLogoUrl(url);
      if (url?.startsWith('/')) setLogoUrl(`${BACKEND_URL}${url}`);
    }).catch(() => null);
  }, []);

  const toggleMenu = (key) => setExpanded(prev => ({ ...prev, [key]: !prev[key] }));
  const handleLogout = () => { logout(); navigate('/login'); };

  if (!user) return null;

  return (
    <aside className={`fixed inset-y-0 left-0 z-40 flex h-screen w-64 shrink-0 flex-col border-r border-stone-200 bg-white transition-transform duration-200 lg:static lg:translate-x-0 ${mobileOpen ? 'translate-x-0' : '-translate-x-full'}`} data-testid="main-sidebar">
      <div className="flex h-16 items-center justify-between border-b border-stone-200 px-4">
        <Link to={isSuperAdmin ? '/super-admin' : isSupplier ? '/supplier-assessment/supplier' : isGhgOnlyUser ? '/ghg' : '/dashboard'} className="flex items-center gap-2.5" data-testid="sidebar-logo-link">
          <img src={logoUrl} alt="Logo" className="h-9 w-auto" onError={(e) => { e.target.src = LOGO_FALLBACK; }} />
          <span className="text-lg font-bold text-stone-800 tracking-tight">SustainRepo</span>
        </Link>
        <Button type="button" variant="ghost" size="icon" className="lg:hidden" onClick={onMobileClose} aria-label="Close navigation menu" data-testid="mobile-sidebar-close-button"><X className="h-5 w-5" /></Button>
      </div>

      <nav className="flex-1 space-y-0.5 overflow-y-auto px-2 py-3" data-testid="sidebar-nav">
        {activeConfig.filter(item => item.key !== 'cbam' || accessLoading || hasAccess('cbam')).map(item => (
          <MenuItem key={item.key} item={item} depth={0} expanded={expanded} onToggle={toggleMenu} location={location} hasAccess={hasAccess} userRole={user.role} userType={user.user_type} orgType={user.org_type} inheritedMuted={false} inheritedLocked={false} supplierModules={supplierModules} />
        ))}
      </nav>

      <div className="border-t border-stone-200 p-3">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-stone-100" data-testid="sidebar-account-trigger">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-sm font-semibold uppercase text-emerald-800">{(user.full_name || user.email || '?').charAt(0)}</span>
              <span className="min-w-0 flex-1 truncate text-sm font-medium text-stone-800" data-testid="sidebar-user-name">{user.full_name || user.email}</span>
              <ChevronUp className="h-4 w-4 shrink-0 text-stone-400" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" className="z-50 w-60 border border-stone-200 bg-white shadow-lg" data-testid="sidebar-account-menu">
            <DropdownMenuItem onSelect={() => navigate('/profile')} className="focus:bg-stone-100 focus:text-stone-900" data-testid="account-menu-profile"><UserIcon className="mr-2 h-4 w-4" />Profile</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => navigate('/account-settings')} className="focus:bg-stone-100 focus:text-stone-900" data-testid="account-menu-settings"><Settings className="mr-2 h-4 w-4" />Account Settings</DropdownMenuItem>
            {['admin', 'super_admin'].includes(user.role) && <DropdownMenuItem onSelect={() => navigate('/users')} className="focus:bg-stone-100 focus:text-stone-900" data-testid="account-menu-users"><Users className="mr-2 h-4 w-4" />Users Management</DropdownMenuItem>}
            {!isSupplier && hasAccess('uploads.ocr') && <DropdownMenuItem onSelect={() => navigate('/credits-usage')} className="focus:bg-stone-100 focus:text-stone-900" data-testid="account-menu-credits"><Coins className="mr-2 h-4 w-4" />Credits Usage</DropdownMenuItem>}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={handleLogout} className="text-red-600 focus:bg-red-50 focus:text-red-600" data-testid="sidebar-logout"><LogOut className="mr-2 h-4 w-4" />Log out</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </aside>
  );
}
