import React, { useMemo, useState } from 'react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Check, Plus, Trash2, X } from 'lucide-react';
import { useCrm } from '../../context/CrmContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { clampNum, formatShortDate, generateDocId, humanizeLabel, sanitizeStr, todayISO } from '../../lib/validators';
import type { LeaveRequest, LeaveType } from '../../types/crm';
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

export function LeavesView() {
  const { user, employees, leaves, loadingData, showToast } = useCrm();
  const [statusFilter, setStatusFilter] = useState('all');
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    employeeId: '',
    leaveType: 'casual' as LeaveType,
    startDate: todayISO(),
    endDate: todayISO(),
    days: '1',
    reason: '',
  });

  const filtered = useMemo(() => {
    return [...leaves]
      .sort((a, b) => b.startDate.localeCompare(a.startDate))
      .filter((l) => (statusFilter === 'all' ? true : l.status === statusFilter));
  }, [leaves, statusFilter]);

  const handleOpen = () => {
    setForm({
      employeeId: employees[0]?.id || '',
      leaveType: 'casual',
      startDate: todayISO(),
      endDate: todayISO(),
      days: '1',
      reason: '',
    });
    setOpen(true);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const emp = employees.find((x) => x.id === form.employeeId);
    if (!emp) {
      showToast('Select an employee first.', 'error');
      return;
    }
    const reason = sanitizeStr(form.reason, 400);
    if (reason.length < 2) {
      showToast('Please enter a leave reason.', 'error');
      return;
    }
    setSaving(true);
    try {
      const id = generateDocId('lve');
      await setDoc(doc(db, 'leaveRequests', id), {
        employeeId: emp.id,
        employeeName: emp.fullName,
        empCode: emp.empCode,
        leaveType: form.leaveType,
        startDate: form.startDate,
        endDate: form.endDate,
        days: clampNum(form.days, 0.5, 365),
        reason,
        status: 'pending',
        reviewedBy: '',
        ownerId: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      showToast(`Leave request submitted for ${emp.fullName}.`);
      setOpen(false);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'leaveRequests');
    } finally {
      setSaving(false);
    }
  };

  const handleDecision = async (req: LeaveRequest, status: 'approved' | 'rejected') => {
    try {
      await updateDoc(doc(db, 'leaveRequests', req.id), {
        status,
        reviewedBy: sanitizeStr(user?.displayName || user?.email || 'Manager', 120),
        updatedAt: serverTimestamp(),
      });
      showToast(`${req.employeeName}'s leave ${status}.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `leaveRequests/${req.id}`);
    }
  };

  const handleDelete = async (req: LeaveRequest) => {
    try {
      await deleteDoc(doc(db, 'leaveRequests', req.id));
      showToast('Leave request removed.');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `leaveRequests/${req.id}`);
    }
  };

  if (loadingData) return <TableSkeleton rows={4} cols={6} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Leave Requests
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {leaves.filter((l) => l.status === 'pending').length} pending approval · {leaves.filter((l) => l.status === 'approved').length} approved
          </p>
        </div>
        <button type="button" onClick={handleOpen} disabled={employees.length === 0} className={btnPrimaryCls}>
          <Plus className="w-4 h-4" />
          New Leave Request
        </button>
      </div>

      {leaves.length > 0 && (
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
          {(['all', 'pending', 'approved', 'rejected'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(s)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                statusFilter === s
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {humanizeLabel(s)}
            </button>
          ))}
        </div>
      )}

      {leaves.length === 0 ? (
        <EmptyState
          title="No leave requests yet"
          description="Track annual, sick, casual, and unpaid leaves with a clear manager approval flow."
          actionLabel={employees.length > 0 ? 'Submit Leave Request' : undefined}
          onAction={employees.length > 0 ? handleOpen : undefined}
        />
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto custom-scrollbar">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Dates</th>
                  <th className="py-3 px-4 text-right">Days</th>
                  <th className="py-3 px-4">Reason</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filtered.map((req) => (
                  <tr key={req.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{req.employeeName}</div>
                      <div className="text-xs text-slate-500 font-mono">{req.empCode}</div>
                    </td>
                    <td className="py-3 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {humanizeLabel(req.leaveType)}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {formatShortDate(req.startDate)} – {formatShortDate(req.endDate)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {req.days}
                    </td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-400 max-w-xs truncate">
                      {req.reason}
                    </td>
                    <td className="py-3 px-4">
                      <StatusText status={req.status} />
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {req.status === 'pending' ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleDecision(req, 'approved')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 rounded-md"
                          >
                            <Check className="w-3.5 h-3.5" /> Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDecision(req, 'rejected')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 rounded-md"
                          >
                            <X className="w-3.5 h-3.5" /> Reject
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete(req)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 rounded-md"
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">
                          {req.reviewedBy ? `By ${req.reviewedBy}` : 'Reviewed'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Submit Leave Request" maxWidthClass="max-w-md">
        <form onSubmit={handleCreate} className="space-y-4">
          <InputField label="Employee" required>
            <select
              value={form.employeeId}
              onChange={(e) => setForm({ ...form, employeeId: e.target.value })}
              className={inputCls}
            >
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.empCode} — {e.fullName}
                </option>
              ))}
            </select>
          </InputField>
          <div className="grid grid-cols-2 gap-4">
            <InputField label="Leave Type" required>
              <select
                value={form.leaveType}
                onChange={(e) => setForm({ ...form, leaveType: e.target.value as LeaveType })}
                className={inputCls}
              >
                <option value="casual">Casual</option>
                <option value="sick">Sick</option>
                <option value="annual">Annual</option>
                <option value="unpaid">Unpaid</option>
              </select>
            </InputField>
            <InputField label="Total Days" required>
              <input
                type="number"
                step="0.5"
                min="0.5"
                max="365"
                value={form.days}
                onChange={(e) => setForm({ ...form, days: e.target.value })}
                className={`${inputCls} font-mono tabular-nums`}
              />
            </InputField>
            <InputField label="Start Date" required>
              <input
                type="date"
                required
                value={form.startDate}
                onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                className={inputCls}
              />
            </InputField>
            <InputField label="End Date" required>
              <input
                type="date"
                required
                value={form.endDate}
                onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                className={inputCls}
              />
            </InputField>
          </div>
          <InputField label="Reason" required>
            <textarea
              rows={3}
              required
              maxLength={400}
              value={form.reason}
              onChange={(e) => setForm({ ...form, reason: e.target.value })}
              placeholder="Medical, family emergency, annual vacation..."
              className={inputCls}
            />
          </InputField>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button type="button" onClick={() => setOpen(false)} className={btnSecondaryCls}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={btnPrimaryCls}>
              {saving ? 'Submitting...' : 'Submit Request'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
