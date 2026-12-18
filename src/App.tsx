import React, { useState } from 'react';
import {
  Building2,
  CalendarClock,
  CalendarOff,
  CheckSquare,
  FileSpreadsheet,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Receipt,
  Settings,
  ShieldCheck,
  Sun,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SignInView } from './components/SignInView';
import { ToastBanner } from './components/ui/Primitives';
import { AttendanceView } from './components/views/AttendanceView';
import { ClaimsView } from './components/views/ClaimsView';
import { EmployeesView } from './components/views/EmployeesView';
import { LeavesView } from './components/views/LeavesView';
import { OverviewView } from './components/views/OverviewView';
import { PaymentsView } from './components/views/PaymentsView';
import { PayrollView } from './components/views/PayrollView';
import { PracticesView } from './components/views/PracticesView';
import { ReportsView } from './components/views/ReportsView';
import { SettingsView } from './components/views/SettingsView';
import { TasksView } from './components/views/TasksView';
import { VerificationsView } from './components/views/VerificationsView';
import { CrmProvider, useCrm } from './context/CrmContext';
import { seedOfficeSampleData } from './lib/seedData';
import type { NavSection } from './types/crm';

interface NavGroup {
  label: string;
  items: { id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Workspace',
    items: [{ id: 'overview', label: 'Overview', icon: LayoutDashboard }],
  },
  {
    label: 'Office & HR',
    items: [
      { id: 'employees', label: 'Employees', icon: Users },
      { id: 'attendance', label: 'Attendance', icon: CalendarClock },
      { id: 'leaves', label: 'Leave Requests', icon: CalendarOff },
      { id: 'payroll', label: 'Payroll', icon: Wallet },
    ],
  },
  {
    label: 'Dental Billing',
    items: [
      { id: 'practices', label: 'Practices', icon: Building2 },
      { id: 'verifications', label: 'Verifications', icon: ShieldCheck },
      { id: 'claims', label: 'Claims & AR', icon: FileText },
      { id: 'payments', label: 'Payments (EOB)', icon: Receipt },
      { id: 'tasks', label: 'Shift Tasks', icon: CheckSquare },
    ],
  },
  {
    label: 'System',
    items: [
      { id: 'reports', label: 'Reports & Export', icon: FileSpreadsheet },
      { id: 'settings', label: 'Settings', icon: Settings },
    ],
  },
];

const SECTION_LABELS: Record<NavSection, string> = {
  overview: 'Overview',
  employees: 'Employees',
  attendance: 'Attendance',
  leaves: 'Leave Requests',
  payroll: 'Payroll',
  practices: 'Dental Practices',
  verifications: 'Insurance Verification',
  claims: 'Claims & AR Follow-up',
  payments: 'Payments & EOB',
  tasks: 'Shift Tasks',
  reports: 'Reports & Export',
  settings: 'Office Settings',
};

function CrmShell() {
  const {
    user,
    authReady,
    isAdmin,
    theme,
    toggleTheme,
    signOutUser,
    toast,
    showToast,
    clearToast,
    settings,
    leaves,
    tasks,
  } = useCrm();

  const [section, setSection] = useState<NavSection>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [seeding, setSeeding] = useState(false);

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="text-sm text-slate-500 dark:text-slate-400">Loading DentOps CRM...</div>
      </div>
    );
  }

  if (!user) {
    return <SignInView />;
  }

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await seedOfficeSampleData(user.uid);
      showToast('Sample dental billing office data loaded.');
    } catch {
      showToast('Could not load sample data.', 'error');
    } finally {
      setSeeding(false);
    }
  };

  const navigate = (next: NavSection) => {
    setSection(next);
    setSidebarOpen(false);
  };

  const pendingLeavesCount = leaves.filter((l) => l.status === 'pending').length;
  const openTasksCount = tasks.filter((t) => t.status !== 'done').length;

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full">
      {/* Brand */}
      <div className="h-14 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 shrink-0">
        <button
          type="button"
          onClick={() => navigate('overview')}
          className="flex items-center gap-2.5 text-left min-w-0"
        >
          <div className="w-7 h-7 rounded-md bg-teal-700 text-white flex items-center justify-center font-display font-bold text-xs shrink-0">
            D
          </div>
          <span className="font-display font-bold text-base tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap truncate">
            DentOps CRM
          </span>
        </button>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 rounded-md"
          aria-label="Close navigation"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Nav Groups */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6 custom-scrollbar" aria-label="Primary navigation">
        {NAV_GROUPS.map((group) => (
          <div key={group.label}>
            <p className="px-3 mb-1.5 text-[11px] font-medium text-slate-400 dark:text-slate-500">
              {group.label}
            </p>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                const count =
                  item.id === 'leaves'
                    ? pendingLeavesCount
                    : item.id === 'tasks'
                      ? openTasksCount
                      : 0;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 text-sm rounded-lg transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-300 font-medium'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {count > 0 && (
                      <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Account Footer */}
      <div className="p-3 border-t border-slate-200 dark:border-slate-800 shrink-0">
        <div className="px-2 py-2 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
              {user.displayName || 'Office User'}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {isAdmin ? 'Admin' : 'Manager'} · {user.email}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void signOutUser()}
            className="p-2 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
            title="Sign out"
            aria-label="Sign out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 z-30">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Sidebar Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/40 backdrop-blur-[1px]"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="relative w-64 max-w-[82vw] bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 z-50 flex flex-col">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 h-14 px-4 sm:px-6 lg:px-8 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-400 dark:text-slate-500 truncate">
                {settings?.officeName || 'DentOps RCM Office'}
              </span>
              <span className="hidden sm:inline text-slate-300 dark:text-slate-700">/</span>
              <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                {SECTION_LABELS[section]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              className="p-2 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              title={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
              aria-label="Toggle theme"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1400px] w-full mx-auto">
          {section === 'overview' && (
            <OverviewView onNavigate={navigate} onSeed={handleSeed} seeding={seeding} />
          )}
          {section === 'employees' && <EmployeesView onSeed={handleSeed} />}
          {section === 'attendance' && (
            <AttendanceView onGoEmployees={() => navigate('employees')} />
          )}
          {section === 'leaves' && <LeavesView />}
          {section === 'payroll' && <PayrollView />}
          {section === 'practices' && <PracticesView onSeed={handleSeed} />}
          {section === 'verifications' && (
            <VerificationsView onGoPractices={() => navigate('practices')} />
          )}
          {section === 'claims' && (
            <ClaimsView onGoPractices={() => navigate('practices')} />
          )}
          {section === 'payments' && (
            <PaymentsView onGoPractices={() => navigate('practices')} />
          )}
          {section === 'tasks' && <TasksView />}
          {section === 'reports' && <ReportsView />}
          {section === 'settings' && <SettingsView onSeed={handleSeed} seeding={seeding} />}
        </main>
      </div>

      <ToastBanner toast={toast} onDismiss={clearToast} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <CrmProvider>
        <CrmShell />
      </CrmProvider>
    </ErrorBoundary>
  );
}
