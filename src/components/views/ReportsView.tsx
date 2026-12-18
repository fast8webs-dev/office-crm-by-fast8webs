import { Download, Printer } from 'lucide-react';
import { useCrm } from '../../context/CrmContext';
import { downloadCSV, formatMoney, getAgingDays, todayISO } from '../../lib/validators';
import { btnSecondaryCls } from '../ui/Primitives';

export function ReportsView() {
  const { employees, attendance, leaves, practices, verifications, claims, payments, payroll, settings, showToast } = useCrm();
  const currency = settings?.defaultCurrency || 'USD';
  const payCurrency = settings?.payrollCurrency || 'PKR';

  const totalBilled = claims.reduce((s, c) => s + c.billedAmount, 0);
  const totalCollected = payments.reduce((s, p) => s + p.amount, 0);
  const totalWriteOff = claims.reduce((s, c) => s + c.writeOffAmount, 0);
  const totalPayrollNet = payroll.reduce((s, r) => s + r.netSalary, 0);

  const exportSets = [
    {
      title: 'Employee Directory',
      count: `${employees.length} records`,
      desc: 'Codes, names, departments, roles, shifts, join dates, and monthly targets.',
      run: () =>
        downloadCSV(
          `employees-${todayISO()}.csv`,
          ['Code', 'Name', 'Department', 'Role', 'Shift', 'Join Date', 'Status', 'Target'],
          employees.map((e) => [e.empCode, e.fullName, e.department, e.roleTitle, e.shift, e.joinDate, e.status, e.monthlyTarget])
        ),
    },
    {
      title: 'Attendance Logs',
      count: `${attendance.length} logs`,
      desc: 'Daily check-in, check-out, total shift hours, late flags, and status notes.',
      run: () =>
        downloadCSV(
          `attendance-${todayISO()}.csv`,
          ['Date', 'Code', 'Employee', 'Shift', 'Check In', 'Check Out', 'Hours', 'Status', 'Notes'],
          attendance.map((a) => [a.date, a.empCode, a.employeeName, a.shift, a.checkInTime, a.checkOutTime, a.totalHours, a.status, a.notes])
        ),
    },
    {
      title: 'Leave Requests',
      count: `${leaves.length} requests`,
      desc: 'Annual, sick, casual, and unpaid leaves with approval outcomes.',
      run: () =>
        downloadCSV(
          `leaves-${todayISO()}.csv`,
          ['Code', 'Employee', 'Type', 'Start', 'End', 'Days', 'Status', 'Reviewed By', 'Reason'],
          leaves.map((l) => [l.empCode, l.employeeName, l.leaveType, l.startDate, l.endDate, l.days, l.status, l.reviewedBy, l.reason])
        ),
    },
    {
      title: 'Monthly Payroll',
      count: `${payroll.length} rows`,
      desc: 'Base salaries, attendance counts, deductions, bonuses, and net payable amounts.',
      run: () =>
        downloadCSV(
          `payroll-${todayISO()}.csv`,
          ['Month', 'Code', 'Employee', 'Base', 'Present', 'Late', 'Absent', 'Deductions', 'Bonus', 'Net Salary', 'Currency', 'Status'],
          payroll.map((r) => [r.month, r.empCode, r.employeeName, r.baseSalary, r.presentDays, r.lateDays, r.absentDays, r.deductions, r.bonus, r.netSalary, r.currency, r.status])
        ),
    },
    {
      title: 'Dental Practices Roster',
      count: `${practices.length} clinics`,
      desc: 'Doctor names, NPI, Tax ID, PMS software, states, fee %, and assigned billers.',
      run: () =>
        downloadCSV(
          `practices-${todayISO()}.csv`,
          ['Code', 'Practice', 'Doctor', 'NPI', 'Tax ID', 'PMS', 'State', 'Fee %', 'Monthly Goal', 'Biller', 'Status'],
          practices.map((p) => [p.practiceCode, p.practiceName, p.doctorName, p.npi, p.taxId, p.pmsSoftware, p.state, p.feePercent, p.monthlyGoal, p.assignedBillerName, p.status])
        ),
    },
    {
      title: 'Insurance Verifications',
      count: `${verifications.length} sheets`,
      desc: 'Patient eligibility, annual max, remaining benefits, deductibles, and P/B/M %.',
      run: () =>
        downloadCSV(
          `verifications-${todayISO()}.csv`,
          ['Appt Date', 'Patient', 'Practice', 'Payer', 'Plan', 'Annual Max', 'Remaining', 'Deductible', 'Met', 'Prev/Basic/Major', 'Status'],
          verifications.map((v) => [v.appointmentDate, v.patientName, v.practiceName, v.insurancePayer, v.planType, v.annualMax, v.remainingBenefit, v.deductible, v.deductibleMet, `${v.preventivePct}/${v.basicPct}/${v.majorPct}`, v.status])
        ),
    },
    {
      title: 'Claims & AR Aging',
      count: `${claims.length} claims`,
      desc: 'Full CDT claim history, aging days, denial reasons, billed/paid/write-off figures.',
      run: () =>
        downloadCSV(
          `claims-ar-${todayISO()}.csv`,
          ['Claim #', 'Practice', 'Patient', 'DOS', 'Submitted', 'Age', 'Payer', 'CDT', 'Billed', 'Paid', 'Write-Off', 'Pt Portion', 'Status', 'Denial Reason'],
          claims.map((c) => [c.claimNumber, c.practiceName, c.patientName, c.dateOfService, c.submittedDate, c.status === 'paid' ? 0 : getAgingDays(c.submittedDate), c.insurancePayer, c.cdtCodes, c.billedAmount, c.paidAmount, c.writeOffAmount, c.patientPortion, c.status, c.denialReason])
        ),
    },
    {
      title: 'EOB / ERA Payments',
      count: `${payments.length} postings`,
      desc: 'Check/EFT references, methods, posted amounts, adjustments, and reconciliation status.',
      run: () =>
        downloadCSV(
          `payments-${todayISO()}.csv`,
          ['Ref #', 'Practice', 'Claim #', 'Payer', 'Method', 'Check Date', 'Posted Date', 'Amount', 'Adjustment', 'Status'],
          payments.map((p) => [p.paymentRef, p.practiceName, p.claimNumber, p.payerName, p.paymentMethod, p.checkDate, p.postedDate, p.amount, p.adjustmentAmount, p.status])
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Reports &amp; Exports
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Download spreadsheet-ready CSV reports for HR, payroll, and client practice reviews
          </p>
        </div>
        <button type="button" onClick={() => window.print()} className={`${btnSecondaryCls} no-print`}>
          <Printer className="w-4 h-4" />
          Print Summary
        </button>
      </div>

      {/* Snapshot KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200 dark:bg-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="bg-white dark:bg-slate-900 px-5 py-4">
          <p className="text-xs text-slate-500">Total Claims Billed</p>
          <p className="font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {formatMoney(totalBilled, currency)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 px-5 py-4">
          <p className="text-xs text-slate-500">Total EOB Collected</p>
          <p className="font-mono text-xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
            {formatMoney(totalCollected, currency)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 px-5 py-4">
          <p className="text-xs text-slate-500">Total Write-Offs</p>
          <p className="font-mono text-xl font-semibold tabular-nums text-slate-700 dark:text-slate-300 mt-1">
            {formatMoney(totalWriteOff, currency)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 px-5 py-4">
          <p className="text-xs text-slate-500">Total Logged Payroll</p>
          <p className="font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {formatMoney(totalPayrollNet, payCurrency)}
          </p>
        </div>
      </div>

      {/* Export Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {exportSets.map((item) => (
          <div
            key={item.title}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex items-start justify-between gap-4"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {item.title}
                </h3>
                <span className="text-xs font-mono text-slate-400">· {item.count}</span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                {item.desc}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                item.run();
                showToast(`${item.title} downloaded.`);
              }}
              className={`${btnSecondaryCls} px-3 py-1.5 text-xs no-print`}
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
