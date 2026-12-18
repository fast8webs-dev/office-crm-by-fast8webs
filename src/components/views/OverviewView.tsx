import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight } from 'lucide-react';
import { useCrm } from '../../context/CrmContext';
import { formatMoney, formatShortDate, getAgingBucket, getAgingDays, todayISO } from '../../lib/validators';
import type { NavSection } from '../../types/crm';
import { btnPrimaryCls, btnSecondaryCls, EmptyState, StatusText } from '../ui/Primitives';

interface Props {
  onNavigate: (section: NavSection) => void;
  onSeed: () => Promise<void>;
  seeding: boolean;
}

export function OverviewView({ onNavigate, onSeed, seeding }: Props) {
  const {
    employees,
    attendance,
    leaves,
    practices,
    verifications,
    claims,
    payments,
    tasks,
    settings,
    loadingData,
  } = useCrm();

  const currency = settings?.defaultCurrency || 'USD';
  const today = todayISO();

  const stats = useMemo(() => {
    const activeStaff = employees.filter((e) => e.status === 'active').length;
    const todayLogs = attendance.filter((a) => a.date === today);
    const presentToday = todayLogs.filter(
      (a) => a.status === 'present' || a.status === 'late' || a.status === 'wfh' || a.status === 'half_day'
    ).length;
    const lateToday = todayLogs.filter((a) => a.status === 'late').length;
    const pendingLeaves = leaves.filter((l) => l.status === 'pending').length;

    const pendingVerifs = verifications.filter((v) => v.status === 'pending' || v.status === 'in_progress').length;
    const alertVerifs = verifications.filter((v) => v.status === 'issue' || v.status === 'inactive').length;

    const openClaims = claims.filter((c) => c.status !== 'paid');
    const openAr = openClaims.reduce((sum, c) => sum + Math.max(0, c.billedAmount - c.paidAmount - c.writeOffAmount), 0);
    const deniedCount = claims.filter((c) => c.status === 'denied' || c.status === 'appealed').length;
    const collected = payments.reduce((sum, p) => sum + p.amount, 0);

    return {
      activeStaff,
      presentToday,
      lateToday,
      pendingLeaves,
      pendingVerifs,
      alertVerifs,
      openClaimsCount: openClaims.length,
      openAr,
      deniedCount,
      collected,
    };
  }, [employees, attendance, leaves, verifications, claims, payments, today]);

  const practiceChartData = useMemo(() => {
    return practices.slice(0, 6).map((p) => {
      const collected = payments
        .filter((pay) => pay.practiceId === p.id)
        .reduce((s, pay) => s + pay.amount, 0);
      const openAr = claims
        .filter((c) => c.practiceId === p.id && c.status !== 'paid')
        .reduce((s, c) => s + Math.max(0, c.billedAmount - c.paidAmount - c.writeOffAmount), 0);
      return {
        name: p.practiceCode,
        Collected: Math.round(collected),
        'Open AR': Math.round(openAr),
      };
    });
  }, [practices, payments, claims]);

  const agingChartData = useMemo(() => {
    const b = { '0-30': 0, '31-60': 0, '61-90': 0, '90+': 0 };
    for (const c of claims) {
      if (c.status === 'paid') continue;
      b[getAgingBucket(getAgingDays(c.submittedDate))] += Math.max(
        0,
        c.billedAmount - c.paidAmount - c.writeOffAmount
      );
    }
    return [
      { bucket: '0–30d', Balance: Math.round(b['0-30']) },
      { bucket: '31–60d', Balance: Math.round(b['31-60']) },
      { bucket: '61–90d', Balance: Math.round(b['61-90']) },
      { bucket: '90+d', Balance: Math.round(b['90+']) },
    ];
  }, [claims]);

  const urgentClaims = useMemo(
    () =>
      claims
        .filter((c) => c.status === 'denied' || c.status === 'appealed' || c.status === 'pending_info')
        .slice(0, 4),
    [claims]
  );

  const openTasks = useMemo(
    () => tasks.filter((t) => t.status !== 'done').slice(0, 5),
    [tasks]
  );

  const isEmpty = !loadingData && employees.length === 0 && practices.length === 0 && claims.length === 0;

  if (isEmpty) {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Office Overview
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Set up your dental billing office workspace to start tracking staff, shifts, and revenue cycle.
          </p>
        </div>
        <EmptyState
          title="Your DentOps CRM workspace is ready"
          description="Load sample data to explore employees, daily attendance, client dental practices, insurance verifications, claims, AR aging, and EOB postings — or add your first real record right away."
          actionLabel={seeding ? 'Loading Sample Data...' : 'Load Sample Office Data'}
          onAction={() => {
            if (!seeding) void onSeed();
          }}
          secondaryLabel="Add First Employee"
          onSecondary={() => onNavigate('employees')}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Office Overview
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {settings?.officeName || 'DentOps RCM Office'} · {formatShortDate(today)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button type="button" onClick={() => onNavigate('attendance')} className={btnSecondaryCls}>
            Mark Attendance
          </button>
          <button type="button" onClick={() => onNavigate('claims')} className={btnPrimaryCls}>
            Manage Claims
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200 dark:bg-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <button
          type="button"
          onClick={() => onNavigate('attendance')}
          className="text-left bg-white dark:bg-slate-900 px-5 py-4 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
        >
          <p className="text-xs text-slate-500 dark:text-slate-400">Attendance Today</p>
          <p className="font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {stats.presentToday} / {employees.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {stats.lateToday} late · {stats.activeStaff} active staff
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('verifications')}
          className="text-left bg-white dark:bg-slate-900 px-5 py-4 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
        >
          <p className="text-xs text-slate-500 dark:text-slate-400">Insurance Verifications</p>
          <p className="font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {stats.pendingVerifs} pending
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {stats.alertVerifs} coverage alerts · {practices.length} practices
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('claims')}
          className="text-left bg-white dark:bg-slate-900 px-5 py-4 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
        >
          <p className="text-xs text-slate-500 dark:text-slate-400">Open AR Balance</p>
          <p className="font-mono text-2xl font-semibold tabular-nums text-amber-700 dark:text-amber-400 mt-1">
            {formatMoney(stats.openAr, currency)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {stats.openClaimsCount} open · {stats.deniedCount} denied/appealed
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('payments')}
          className="text-left bg-white dark:bg-slate-900 px-5 py-4 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
        >
          <p className="text-xs text-slate-500 dark:text-slate-400">Total Collected (EOB)</p>
          <p className="font-mono text-2xl font-semibold tabular-nums text-teal-700 dark:text-teal-400 mt-1">
            {formatMoney(stats.collected, currency)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {payments.length} postings · {stats.pendingLeaves} pending leaves
          </p>
        </button>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                Practice Revenue &amp; Open AR
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Posted EOB collections vs outstanding claim balances
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('practices')}
              className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
            >
              View practices <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {practiceChartData.length > 0 ? (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={practiceChartData} barGap={6}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      border: '1px solid #1e293b',
                      borderRadius: '8px',
                      color: '#f8fafc',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="Collected" fill="#0d6e6e" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Open AR" fill="#cbd5e1" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="text-sm text-slate-500 py-16 text-center">Add practices to compare collections.</p>
          )}
        </div>

        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                AR Aging Buckets
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Unpaid insurance balance by days since submission
              </p>
            </div>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={agingChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                <XAxis dataKey="bucket" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    border: '1px solid #1e293b',
                    borderRadius: '8px',
                    color: '#f8fafc',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="Balance" fill="#d97706" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Bottom Priority Split */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Claims Requiring Follow-up
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('claims')}
              className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap"
            >
              Open queue
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {urgentClaims.map((c) => (
              <div key={c.id} className="px-5 py-3.5 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                    {c.patientName} · <span className="font-mono text-xs text-slate-500">{c.claimNumber}</span>
                  </div>
                  <div className="text-xs text-slate-500 truncate mt-0.5">
                    {c.practiceName} · {c.insurancePayer} · {c.cdtCodes}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100">
                    {formatMoney(c.billedAmount - c.paidAmount, currency)}
                  </div>
                  <StatusText status={c.status} />
                </div>
              </div>
            ))}
            {urgentClaims.length === 0 && (
              <p className="text-sm text-slate-500 px-5 py-8 text-center">No denied or pending claims right now.</p>
            )}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Open Shift Tasks
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('tasks')}
              className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap"
            >
              View all
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {openTasks.map((t) => (
              <div key={t.id} className="px-5 py-3.5 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                    {t.title}
                  </div>
                  <div className="text-xs text-slate-500 truncate mt-0.5">
                    {t.assignedToName || 'Unassigned'} · Due {formatShortDate(t.dueDate)}
                  </div>
                </div>
                <StatusText status={t.priority} />
              </div>
            ))}
            {openTasks.length === 0 && (
              <p className="text-sm text-slate-500 px-5 py-8 text-center">No open tasks in queue.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
