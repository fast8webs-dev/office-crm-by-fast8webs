import React, { useMemo, useState } from 'react';
import { doc, serverTimestamp, updateDoc, writeBatch } from 'firebase/firestore';
import { Calculator, CheckCircle2, Download, Pencil } from 'lucide-react';
import { useCrm } from '../../context/CrmContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { clampNum, currentMonthISO, downloadCSV, formatMoney } from '../../lib/validators';
import type { PayrollRun, PayrollStatus } from '../../types/crm';
import {
  btnPrimaryCls,
  btnSecondaryCls,
  EmptyState,
  inputCls,
  InputField,
  Modal,
  StatusText,
  TableSkeleton,
} from '../ui/Primitives';

export function PayrollView() {
  const { user, employees, attendance, payroll, settings, loadingData, fetchEmployeePrivate, showToast } = useCrm();
  const [month, setMonth] = useState(currentMonthISO());
  const [generating, setGenerating] = useState(false);

  const [editing, setEditing] = useState<PayrollRun | null>(null);
  const [form, setForm] = useState({ deductions: '0', bonus: '0', status: 'draft' as PayrollStatus });
  const [saving, setSaving] = useState(false);

  const workingDays = settings?.workingDaysPerMonth || 22;
  const currency = settings?.payrollCurrency || 'PKR';

  const rows = useMemo(() => {
    return [...payroll]
      .filter((p) => p.month === month)
      .sort((a, b) => a.empCode.localeCompare(b.empCode));
  }, [payroll, month]);

  const totals = useMemo(() => {
    return rows.reduce(
      (acc, r) => ({
        base: acc.base + r.baseSalary,
        deductions: acc.deductions + r.deductions,
        bonus: acc.bonus + r.bonus,
        net: acc.net + r.netSalary,
      }),
      { base: 0, deductions: 0, bonus: 0, net: 0 }
    );
  }, [rows]);

  const handleGenerate = async () => {
    if (!user || employees.length === 0) return;
    setGenerating(true);
    try {
      const existingIds = new Set(rows.map((r) => r.employeeId));
      const targets = employees.filter((e) => !existingIds.has(e.id));
      if (targets.length === 0) {
        showToast(`Payroll already generated for all employees in ${month}.`);
        setGenerating(false);
        return;
      }

      const batch = writeBatch(db);
      const now = serverTimestamp();

      for (const emp of targets) {
        let baseSalary = 0;
        let empCurrency = currency;
        try {
          const priv = await fetchEmployeePrivate(emp.id);
          if (priv) {
            baseSalary = priv.baseSalary || 0;
            empCurrency = priv.salaryCurrency || currency;
          }
        } catch {
          // leave 0
        }

        const logs = attendance.filter((a) => a.employeeId === emp.id && a.date.startsWith(month));
        const presentDays = logs.filter((l) => l.status === 'present' || l.status === 'wfh').length;
        const absentDays = logs.filter((l) => l.status === 'absent').length;
        const lateDays = logs.filter((l) => l.status === 'late').length;
        const perDay = baseSalary / workingDays;
        const deductions = Math.round(absentDays * perDay);
        const bonus = 0;
        const netSalary = Math.max(0, Math.round(baseSalary - deductions + bonus));

        const id = `payr-${emp.id}-${month}`.replace(/[^a-zA-Z0-9_\-]/g, '');
        batch.set(doc(db, 'payroll', id), {
          employeeId: emp.id,
          employeeName: emp.fullName,
          empCode: emp.empCode,
          month,
          baseSalary,
          presentDays,
          absentDays,
          lateDays,
          deductions,
          bonus,
          netSalary,
          currency: empCurrency,
          status: 'draft',
          ownerId: user.uid,
          createdAt: now,
          updatedAt: now,
        });
      }

      await batch.commit();
      showToast(`Generated payroll drafts for ${targets.length} employees.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'payroll');
    } finally {
      setGenerating(false);
    }
  };

  const openEdit = (row: PayrollRun) => {
    setEditing(row);
    setForm({
      deductions: String(row.deductions),
      bonus: String(row.bonus),
      status: row.status,
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    const deductions = clampNum(form.deductions, 0, 100000000);
    const bonus = clampNum(form.bonus, 0, 100000000);
    const netSalary = Math.max(0, Math.round(editing.baseSalary - deductions + bonus));
    try {
      await updateDoc(doc(db, 'payroll', editing.id), {
        deductions,
        bonus,
        netSalary,
        status: form.status,
        updatedAt: serverTimestamp(),
      });
      showToast(`Payroll updated for ${editing.employeeName}.`);
      setEditing(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `payroll/${editing.id}`);
    } finally {
      setSaving(false);
    }
  };

  const markPaid = async (row: PayrollRun) => {
    try {
      await updateDoc(doc(db, 'payroll', row.id), {
        status: 'paid',
        updatedAt: serverTimestamp(),
      });
      showToast(`${row.employeeName}'s salary marked as paid.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `payroll/${row.id}`);
    }
  };

  const handleExport = () => {
    downloadCSV(
      `payroll-${month}.csv`,
      ['Month', 'Code', 'Employee', 'Base Salary', 'Present', 'Late', 'Absent', 'Deductions', 'Bonus', 'Net Salary', 'Currency', 'Status'],
      rows.map((r) => [r.month, r.empCode, r.employeeName, r.baseSalary, r.presentDays, r.lateDays, r.absentDays, r.deductions, r.bonus, r.netSalary, r.currency, r.status])
    );
    showToast('Payroll sheet exported.');
  };

  if (loadingData) return <TableSkeleton rows={5} cols={7} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Payroll Management
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Calculated from isolated base salaries &amp; monthly attendance ({workingDays} working days)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className={`${inputCls} w-44 font-mono`}
            aria-label="Payroll month"
          />
          {rows.length > 0 && (
            <button type="button" onClick={handleExport} className={btnSecondaryCls}>
              <Download className="w-4 h-4" />
              Export CSV
            </button>
          )}
          <button type="button" onClick={() => void handleGenerate()} disabled={generating || employees.length === 0} className={btnPrimaryCls}>
            <Calculator className="w-4 h-4" />
            {generating ? 'Generating...' : 'Generate Payroll'}
          </button>
        </div>
      </div>

      {rows.length > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200 dark:bg-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          {[
            { label: 'Base Total', val: formatMoney(totals.base, currency) },
            { label: 'Deductions', val: formatMoney(totals.deductions, currency) },
            { label: 'Bonuses', val: formatMoney(totals.bonus, currency) },
            { label: 'Net Payable', val: formatMoney(totals.net, currency), strong: true },
          ].map((k) => (
            <div key={k.label} className="bg-white dark:bg-slate-900 px-5 py-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">{k.label}</p>
              <p className={`font-mono text-xl font-semibold tabular-nums mt-1 ${k.strong ? 'text-teal-700 dark:text-teal-400' : 'text-slate-900 dark:text-slate-100'}`}>
                {k.val}
              </p>
            </div>
          ))}
        </div>
      )}

      {rows.length === 0 ? (
        <EmptyState
          title={`No payroll generated for ${month}`}
          description="Click Generate Payroll to pull each employee's base salary and attendance count for this month."
          actionLabel={employees.length > 0 ? 'Generate Payroll' : undefined}
          onAction={employees.length > 0 ? () => void handleGenerate() : undefined}
        />
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto custom-scrollbar">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4 text-right">Attendance</th>
                  <th className="py-3 px-4 text-right">Base Salary</th>
                  <th className="py-3 px-4 text-right">Deductions</th>
                  <th className="py-3 px-4 text-right">Bonus</th>
                  <th className="py-3 px-4 text-right">Net Salary</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {rows.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{r.employeeName}</div>
                      <div className="text-xs text-slate-500 font-mono">{r.empCode}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {r.presentDays}P · {r.lateDays}L · {r.absentDays}A
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {formatMoney(r.baseSalary, r.currency)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-rose-600 dark:text-rose-400 whitespace-nowrap">
                      {r.deductions > 0 ? `-${formatMoney(r.deductions, r.currency)}` : '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                      {r.bonus > 0 ? `+${formatMoney(r.bonus, r.currency)}` : '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {formatMoney(r.netSalary, r.currency)}
                    </td>
                    <td className="py-3 px-4">
                      <StatusText status={r.status} />
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {r.status !== 'paid' && (
                          <button
                            type="button"
                            onClick={() => void markPaid(r)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 rounded-md"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Mark Paid
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEdit(r)}
                          className="p-1.5 text-slate-500 hover:text-teal-700 dark:hover:text-teal-400 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
                          title="Adjust bonus or deductions"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing ? `Adjust Payroll — ${editing.employeeName}` : 'Adjust Payroll'}
        subtitle={editing ? `Month ${editing.month} · Base ${formatMoney(editing.baseSalary, editing.currency)}` : undefined}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <InputField label="Deductions">
              <input
                type="number"
                min={0}
                value={form.deductions}
                onChange={(e) => setForm({ ...form, deductions: e.target.value })}
                className={`${inputCls} font-mono tabular-nums`}
              />
            </InputField>
            <InputField label="Performance Bonus">
              <input
                type="number"
                min={0}
                value={form.bonus}
                onChange={(e) => setForm({ ...form, bonus: e.target.value })}
                className={`${inputCls} font-mono tabular-nums`}
              />
            </InputField>
          </div>
          <InputField label="Status">
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as PayrollStatus })}
              className={inputCls}
            >
              <option value="draft">Draft</option>
              <option value="approved">Approved</option>
              <option value="paid">Paid</option>
            </select>
          </InputField>
          {editing && (
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-sm">
              <span className="text-slate-500">Calculated Net Salary</span>
              <span className="font-mono font-semibold tabular-nums text-teal-700 dark:text-teal-400">
                {formatMoney(Math.max(0, editing.baseSalary - Number(form.deductions || 0) + Number(form.bonus || 0)), editing.currency)}
              </span>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button type="button" onClick={() => setEditing(null)} className={btnSecondaryCls}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={btnPrimaryCls}>
              {saving ? 'Saving...' : 'Save Adjustment'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
