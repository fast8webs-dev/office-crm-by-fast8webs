import React, { useMemo, useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Clock, Download, LogIn, LogOut, Pencil } from 'lucide-react';
import { useCrm } from '../../context/CrmContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import {
  calculateHours,
  currentMonthISO,
  downloadCSV,
  isTimeLate,
  nowTimeHHMM,
  sanitizeStr,
  todayISO,
} from '../../lib/validators';
import type { AttendanceRecord, AttendanceStatus, Employee } from '../../types/crm';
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

const ATT_STATUSES: AttendanceStatus[] = ['present', 'late', 'half_day', 'wfh', 'absent', 'leave'];

export function AttendanceView({ onGoEmployees }: { onGoEmployees: () => void }) {
  const { user, employees, attendance, settings, loadingData, showToast } = useCrm();
  const [tab, setTab] = useState<'daily' | 'monthly'>('daily');
  const [selectedDate, setSelectedDate] = useState(todayISO());
  const [selectedMonth, setSelectedMonth] = useState(currentMonthISO());
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const [editModal, setEditModal] = useState<{ emp: Employee; rec?: AttendanceRecord } | null>(null);
  const [editForm, setEditForm] = useState({
    status: 'present' as AttendanceStatus,
    checkInTime: '17:00',
    checkOutTime: '',
    notes: '',
  });
  const [saving, setSaving] = useState(false);

  const shiftStart = settings?.shiftStart || '17:00';
  const grace = settings?.lateGraceMinutes ?? 15;

  const dailyRecordsMap = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    for (const r of attendance) {
      if (r.date === selectedDate) {
        map.set(r.employeeId, r);
      }
    }
    return map;
  }, [attendance, selectedDate]);

  const dailyStats = useMemo(() => {
    let present = 0;
    let late = 0;
    let wfh = 0;
    let absent = 0;
    let leave = 0;
    let unmarked = 0;
    for (const emp of employees) {
      const rec = dailyRecordsMap.get(emp.id);
      if (!rec) unmarked += 1;
      else if (rec.status === 'present') present += 1;
      else if (rec.status === 'late') late += 1;
      else if (rec.status === 'wfh') wfh += 1;
      else if (rec.status === 'absent') absent += 1;
      else if (rec.status === 'leave') leave += 1;
      else if (rec.status === 'half_day') present += 1;
    }
    return { present, late, wfh, absent, leave, unmarked };
  }, [employees, dailyRecordsMap]);

  const monthlySummary = useMemo(() => {
    return employees.map((emp) => {
      const logs = attendance.filter((r) => r.employeeId === emp.id && r.date.startsWith(selectedMonth));
      const present = logs.filter((r) => r.status === 'present' || r.status === 'wfh').length;
      const late = logs.filter((r) => r.status === 'late').length;
      const halfDay = logs.filter((r) => r.status === 'half_day').length;
      const absent = logs.filter((r) => r.status === 'absent').length;
      const leave = logs.filter((r) => r.status === 'leave').length;
      const hours = logs.reduce((acc, r) => acc + (Number(r.totalHours) || 0), 0);
      return { emp, present, late, halfDay, absent, leave, hours: Math.round(hours * 10) / 10, totalLogs: logs.length };
    });
  }, [employees, attendance, selectedMonth]);

  const quickClockIn = async (emp: Employee) => {
    if (!user) return;
    const nowTime = nowTimeHHMM();
    const isLate = emp.shift !== 'Morning' && isTimeLate(nowTime, shiftStart, grace);
    const id = `att-${emp.id}-${selectedDate}`.replace(/[^a-zA-Z0-9_\-]/g, '');
    const existing = dailyRecordsMap.get(emp.id);
    try {
      if (existing) {
        await updateDoc(doc(db, 'attendance', existing.id), {
          checkInTime: nowTime,
          status: isLate ? 'late' : 'present',
          totalHours: calculateHours(nowTime, existing.checkOutTime),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'attendance', id), {
          employeeId: emp.id,
          employeeName: emp.fullName,
          empCode: emp.empCode,
          date: selectedDate,
          shift: emp.shift,
          checkInTime: nowTime,
          checkOutTime: '',
          totalHours: 0,
          status: isLate ? 'late' : 'present',
          notes: '',
          ownerId: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      showToast(`${emp.fullName} clocked in at ${nowTime}${isLate ? ' (Late)' : ''}.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'attendance');
    }
  };

  const quickClockOut = async (emp: Employee, rec: AttendanceRecord) => {
    const outTime = nowTimeHHMM();
    const totalHours = calculateHours(rec.checkInTime, outTime);
    try {
      await updateDoc(doc(db, 'attendance', rec.id), {
        checkOutTime: outTime,
        totalHours,
        updatedAt: serverTimestamp(),
      });
      showToast(`${emp.fullName} clocked out at ${outTime} (${totalHours} hrs).`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `attendance/${rec.id}`);
    }
  };

  const markStatusQuick = async (emp: Employee, status: AttendanceStatus) => {
    if (!user) return;
    const existing = dailyRecordsMap.get(emp.id);
    const id = `att-${emp.id}-${selectedDate}`.replace(/[^a-zA-Z0-9_\-]/g, '');
    try {
      if (existing) {
        await updateDoc(doc(db, 'attendance', existing.id), {
          status,
          totalHours: status === 'absent' || status === 'leave' ? 0 : existing.totalHours,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'attendance', id), {
          employeeId: emp.id,
          employeeName: emp.fullName,
          empCode: emp.empCode,
          date: selectedDate,
          shift: emp.shift,
          checkInTime: '',
          checkOutTime: '',
          totalHours: 0,
          status,
          notes: '',
          ownerId: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      showToast(`Marked ${emp.fullName} as ${status.replace('_', ' ')}.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'attendance');
    }
  };

  const openEdit = (emp: Employee, rec?: AttendanceRecord) => {
    setEditModal({ emp, rec });
    setEditForm({
      status: rec?.status || 'present',
      checkInTime: rec?.checkInTime || shiftStart,
      checkOutTime: rec?.checkOutTime || '',
      notes: rec?.notes || '',
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !editModal) return;
    setSaving(true);
    const { emp, rec } = editModal;
    const hours =
      editForm.status === 'absent' || editForm.status === 'leave'
        ? 0
        : calculateHours(editForm.checkInTime, editForm.checkOutTime);
    const id = rec?.id || `att-${emp.id}-${selectedDate}`.replace(/[^a-zA-Z0-9_\-]/g, '');

    try {
      if (rec) {
        await updateDoc(doc(db, 'attendance', rec.id), {
          status: editForm.status,
          checkInTime: sanitizeStr(editForm.checkInTime, 10),
          checkOutTime: sanitizeStr(editForm.checkOutTime, 10),
          totalHours: hours,
          notes: sanitizeStr(editForm.notes, 300),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'attendance', id), {
          employeeId: emp.id,
          employeeName: emp.fullName,
          empCode: emp.empCode,
          date: selectedDate,
          shift: emp.shift,
          checkInTime: sanitizeStr(editForm.checkInTime, 10),
          checkOutTime: sanitizeStr(editForm.checkOutTime, 10),
          totalHours: hours,
          status: editForm.status,
          notes: sanitizeStr(editForm.notes, 300),
          ownerId: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      showToast(`Attendance saved for ${emp.fullName}.`);
      setEditModal(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'attendance');
    } finally {
      setSaving(false);
    }
  };

  const exportAttendance = () => {
    if (tab === 'daily') {
      downloadCSV(
        `attendance-${selectedDate}.csv`,
        ['Date', 'Code', 'Employee', 'Shift', 'Check In', 'Check Out', 'Hours', 'Status', 'Notes'],
        employees.map((emp) => {
          const r = dailyRecordsMap.get(emp.id);
          return [selectedDate, emp.empCode, emp.fullName, emp.shift, r?.checkInTime || '', r?.checkOutTime || '', r?.totalHours ?? 0, r?.status || 'unmarked', r?.notes || ''];
        })
      );
    } else {
      downloadCSV(
        `attendance-monthly-${selectedMonth}.csv`,
        ['Month', 'Code', 'Employee', 'Present/WFH', 'Late', 'Half Day', 'Absent', 'Leave', 'Total Hours'],
        monthlySummary.map((s) => [selectedMonth, s.emp.empCode, s.emp.fullName, s.present, s.late, s.halfDay, s.absent, s.leave, s.hours])
      );
    }
    showToast('Attendance report exported.');
  };

  if (loadingData) return <TableSkeleton rows={6} cols={6} />;

  if (employees.length === 0) {
    return (
      <EmptyState
        title="Add employees to track attendance"
        description="Once your staff roster is added, you can clock employees in and out, track late arrivals, and export monthly attendance reports."
        actionLabel="Go to Employees"
        onAction={onGoEmployees}
      />
    );
  }

  const visibleEmployees = employees.filter((emp) => {
    if (statusFilter === 'all') return true;
    const rec = dailyRecordsMap.get(emp.id);
    if (statusFilter === 'unmarked') return !rec;
    return rec?.status === statusFilter;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Attendance Tracking
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Default shift {shiftStart} – {settings?.shiftEnd || '02:00'} · Grace period {grace} min
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setTab('daily')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === 'daily'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Daily Sheet
            </button>
            <button
              type="button"
              onClick={() => setTab('monthly')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === 'monthly'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Monthly Summary
            </button>
          </div>
          <button type="button" onClick={exportAttendance} className={btnSecondaryCls}>
            <Download className="w-4 h-4" />
            Export CSV
          </button>
        </div>
      </div>

      {tab === 'daily' ? (
        <>
          {/* Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-px bg-slate-200 dark:bg-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            {[
              { label: 'Present', val: dailyStats.present, cls: 'text-emerald-700 dark:text-emerald-400' },
              { label: 'Late', val: dailyStats.late, cls: 'text-amber-700 dark:text-amber-400' },
              { label: 'WFH', val: dailyStats.wfh, cls: 'text-sky-700 dark:text-sky-400' },
              { label: 'Absent', val: dailyStats.absent, cls: 'text-rose-700 dark:text-rose-400' },
              { label: 'On Leave', val: dailyStats.leave, cls: 'text-slate-700 dark:text-slate-300' },
              { label: 'Unmarked', val: dailyStats.unmarked, cls: 'text-slate-500 dark:text-slate-400' },
            ].map((item) => (
              <div key={item.label} className="bg-white dark:bg-slate-900 px-4 py-3.5">
                <p className="text-xs text-slate-500 dark:text-slate-400">{item.label}</p>
                <p className={`font-mono text-2xl font-semibold tabular-nums mt-0.5 ${item.cls}`}>
                  {item.val}
                </p>
              </div>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className={`${inputCls} sm:w-48 font-mono`}
              aria-label="Select attendance date"
            />
            <button type="button" onClick={() => setSelectedDate(todayISO())} className={btnSecondaryCls}>
              Today
            </button>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className={`${inputCls} sm:w-44`}
              aria-label="Filter by status"
            >
              <option value="all">All Statuses</option>
              <option value="unmarked">Unmarked</option>
              {ATT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s.replace('_', ' ')}
                </option>
              ))}
            </select>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto custom-scrollbar">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-4">Employee</th>
                    <th className="py-3 px-4">Shift</th>
                    <th className="py-3 px-4">Check In</th>
                    <th className="py-3 px-4">Check Out</th>
                    <th className="py-3 px-4 text-right">Hours</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Quick Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {visibleEmployees.map((emp) => {
                    const rec = dailyRecordsMap.get(emp.id);
                    return (
                      <tr key={emp.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900 dark:text-slate-100">{emp.fullName}</div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                            {emp.empCode} · {emp.department}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {emp.shift}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                          {rec?.checkInTime || '—'}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                          {rec?.checkOutTime || '—'}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                          {rec ? `${rec.totalHours.toFixed(1)}h` : '—'}
                        </td>
                        <td className="py-3 px-4">
                          {rec ? <StatusText status={rec.status} /> : <span className="text-xs text-slate-400">Unmarked</span>}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {!rec?.checkInTime && (
                              <button
                                type="button"
                                onClick={() => void quickClockIn(emp)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/60 hover:bg-teal-100 dark:hover:bg-teal-900/60 rounded-md transition-colors"
                              >
                                <LogIn className="w-3.5 h-3.5" />
                                Clock In
                              </button>
                            )}
                            {rec?.checkInTime && !rec?.checkOutTime && (
                              <button
                                type="button"
                                onClick={() => void quickClockOut(emp, rec)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 hover:bg-amber-100 dark:hover:bg-amber-900/60 rounded-md transition-colors"
                              >
                                <LogOut className="w-3.5 h-3.5" />
                                Clock Out
                              </button>
                            )}
                            {!rec && (
                              <button
                                type="button"
                                onClick={() => void markStatusQuick(emp, 'absent')}
                                className="px-2 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                              >
                                Absent
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEdit(emp, rec)}
                              className="p-1.5 text-slate-500 hover:text-teal-700 dark:hover:text-teal-400 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                              title="Edit attendance record"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="flex items-center gap-3">
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className={`${inputCls} w-48 font-mono`}
              aria-label="Select month"
            />
            <span className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" />
              Aggregated from daily clock-in logs
            </span>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto custom-scrollbar">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-4">Employee</th>
                    <th className="py-3 px-4 text-right">Present / WFH</th>
                    <th className="py-3 px-4 text-right">Late</th>
                    <th className="py-3 px-4 text-right">Half Day</th>
                    <th className="py-3 px-4 text-right">Absent</th>
                    <th className="py-3 px-4 text-right">Leave</th>
                    <th className="py-3 px-4 text-right">Total Hours</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {monthlySummary.map((row) => (
                    <tr key={row.emp.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900 dark:text-slate-100">{row.emp.fullName}</div>
                        <div className="text-xs text-slate-500 font-mono">
                          {row.emp.empCode} · {row.emp.department}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">{row.present}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-amber-700 dark:text-amber-400">{row.late}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">{row.halfDay}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-rose-700 dark:text-rose-400">{row.absent}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">{row.leave}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">{row.hours}h</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Edit Attendance Modal */}
      <Modal
        open={Boolean(editModal)}
        onClose={() => setEditModal(null)}
        title={editModal ? `${editModal.emp.fullName} — ${selectedDate}` : 'Edit Attendance'}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <InputField label="Attendance Status" required>
            <select
              value={editForm.status}
              onChange={(e) => setEditForm({ ...editForm, status: e.target.value as AttendanceStatus })}
              className={inputCls}
            >
              {ATT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s.replace('_', ' ').toUpperCase()}
                </option>
              ))}
            </select>
          </InputField>
          <div className="grid grid-cols-2 gap-4">
            <InputField label="Check In Time">
              <input
                type="time"
                value={editForm.checkInTime}
                onChange={(e) => setEditForm({ ...editForm, checkInTime: e.target.value })}
                className={`${inputCls} font-mono`}
              />
            </InputField>
            <InputField label="Check Out Time">
              <input
                type="time"
                value={editForm.checkOutTime}
                onChange={(e) => setEditForm({ ...editForm, checkOutTime: e.target.value })}
                className={`${inputCls} font-mono`}
              />
            </InputField>
          </div>
          <InputField label="Notes">
            <textarea
              rows={3}
              maxLength={300}
              value={editForm.notes}
              onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
              placeholder="Optional reason or shift remark..."
              className={inputCls}
            />
          </InputField>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button type="button" onClick={() => setEditModal(null)} className={btnSecondaryCls}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={btnPrimaryCls}>
              {saving ? 'Saving...' : 'Save Attendance'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
