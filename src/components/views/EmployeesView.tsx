import React, { useMemo, useState } from 'react';
import { deleteDoc, doc, serverTimestamp, updateDoc, writeBatch } from 'firebase/firestore';
import { Download, Eye, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useCrm } from '../../context/CrmContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import {
  clampNum,
  downloadCSV,
  formatMoney,
  formatShortDate,
  generateDocId,
  getInitials,
  sanitizeStr,
  todayISO,
} from '../../lib/validators';
import {
  DEPARTMENTS,
  SHIFTS,
  type CurrencyCode,
  type Department,
  type Employee,
  type EmployeePrivate,
  type EmployeeStatus,
  type ShiftType,
} from '../../types/crm';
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

interface EmpFormState {
  empCode: string;
  fullName: string;
  department: Department;
  roleTitle: string;
  shift: ShiftType;
  joinDate: string;
  status: EmployeeStatus;
  monthlyTarget: string;
  email: string;
  phone: string;
  address: string;
  emergencyContact: string;
  baseSalary: string;
  salaryCurrency: CurrencyCode;
  bankLast4: string;
}

const emptyForm = (count: number, currency: CurrencyCode): EmpFormState => ({
  empCode: `EMP-${101 + count}`,
  fullName: '',
  department: 'Billing & Claims',
  roleTitle: '',
  shift: 'Evening',
  joinDate: todayISO(),
  status: 'active',
  monthlyTarget: '400',
  email: '',
  phone: '',
  address: '',
  emergencyContact: '',
  baseSalary: '85000',
  salaryCurrency: currency,
  bankLast4: '',
});

export function EmployeesView({ onSeed }: { onSeed: () => Promise<void> }) {
  const { user, employees, loadingData, settings, showToast, fetchEmployeePrivate } = useCrm();
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Employee | null>(null);
  const [form, setForm] = useState<EmpFormState>(emptyForm(employees.length, settings?.payrollCurrency || 'PKR'));
  const [saving, setSaving] = useState(false);

  const [viewing, setViewing] = useState<Employee | null>(null);
  const [viewingPrivate, setViewingPrivate] = useState<EmployeePrivate | null>(null);
  const [loadingPrivate, setLoadingPrivate] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...employees]
      .sort((a, b) => a.empCode.localeCompare(b.empCode))
      .filter((e) => {
        if (deptFilter !== 'all' && e.department !== deptFilter) return false;
        if (statusFilter !== 'all' && e.status !== statusFilter) return false;
        if (!q) return true;
        return (
          e.fullName.toLowerCase().includes(q) ||
          e.empCode.toLowerCase().includes(q) ||
          e.roleTitle.toLowerCase().includes(q) ||
          e.department.toLowerCase().includes(q)
        );
      });
  }, [employees, search, deptFilter, statusFilter]);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm(employees.length, settings?.payrollCurrency || 'PKR'));
    setModalOpen(true);
  };

  const openEdit = async (emp: Employee) => {
    setEditing(emp);
    setForm({
      empCode: emp.empCode,
      fullName: emp.fullName,
      department: emp.department,
      roleTitle: emp.roleTitle,
      shift: emp.shift,
      joinDate: emp.joinDate,
      status: emp.status,
      monthlyTarget: String(emp.monthlyTarget),
      email: '',
      phone: '',
      address: '',
      emergencyContact: '',
      baseSalary: '0',
      salaryCurrency: settings?.payrollCurrency || 'PKR',
      bankLast4: '',
    });
    setModalOpen(true);
    try {
      const priv = await fetchEmployeePrivate(emp.id);
      if (priv) {
        setForm((prev) => ({
          ...prev,
          email: priv.email || '',
          phone: priv.phone || '',
          address: priv.address || '',
          emergencyContact: priv.emergencyContact || '',
          baseSalary: String(priv.baseSalary ?? 0),
          salaryCurrency: priv.salaryCurrency || 'PKR',
          bankLast4: priv.bankLast4 || '',
        }));
      }
    } catch {
      // keep editable defaults
    }
  };

  const openProfile = async (emp: Employee) => {
    setViewing(emp);
    setViewingPrivate(null);
    setLoadingPrivate(true);
    try {
      const priv = await fetchEmployeePrivate(emp.id);
      setViewingPrivate(priv);
    } catch {
      setViewingPrivate(null);
    } finally {
      setLoadingPrivate(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const empCode = sanitizeStr(form.empCode, 20).replace(/[^A-Za-z0-9\-_]/g, '');
    const fullName = sanitizeStr(form.fullName, 120);
    const roleTitle = sanitizeStr(form.roleTitle, 100);
    if (empCode.length < 2 || fullName.length < 2 || roleTitle.length < 2) {
      showToast('Enter a valid employee code, name, and role title.', 'error');
      return;
    }

    setSaving(true);
    try {
      const now = serverTimestamp();
      if (editing) {
        await updateDoc(doc(db, 'employees', editing.id), {
          empCode,
          fullName,
          department: form.department,
          roleTitle,
          shift: form.shift,
          joinDate: form.joinDate,
          status: form.status,
          monthlyTarget: clampNum(form.monthlyTarget, 0, 100000),
          updatedAt: now,
        });

        const existingPriv = await fetchEmployeePrivate(editing.id);
        const privRef = doc(db, 'employees', editing.id, 'private', 'hr');
        if (existingPriv) {
          await updateDoc(privRef, {
            email: sanitizeStr(form.email, 160),
            phone: sanitizeStr(form.phone, 40),
            address: sanitizeStr(form.address, 240),
            emergencyContact: sanitizeStr(form.emergencyContact, 120),
            baseSalary: clampNum(form.baseSalary, 0, 100000000),
            salaryCurrency: form.salaryCurrency,
            bankLast4: sanitizeStr(form.bankLast4, 8),
            updatedAt: now,
          });
        } else {
          const batch = writeBatch(db);
          batch.set(privRef, {
            email: sanitizeStr(form.email, 160),
            phone: sanitizeStr(form.phone, 40),
            address: sanitizeStr(form.address, 240),
            emergencyContact: sanitizeStr(form.emergencyContact, 120),
            baseSalary: clampNum(form.baseSalary, 0, 100000000),
            salaryCurrency: form.salaryCurrency,
            bankLast4: sanitizeStr(form.bankLast4, 8),
            ownerId: editing.ownerId,
            createdAt: now,
            updatedAt: now,
          });
          await batch.commit();
        }
        showToast(`${fullName} updated.`);
      } else {
        const id = generateDocId('emp');
        const batch = writeBatch(db);
        batch.set(doc(db, 'employees', id), {
          empCode,
          fullName,
          department: form.department,
          roleTitle,
          shift: form.shift,
          joinDate: form.joinDate,
          status: form.status,
          monthlyTarget: clampNum(form.monthlyTarget, 0, 100000),
          ownerId: user.uid,
          createdAt: now,
          updatedAt: now,
        });
        batch.set(doc(db, 'employees', id, 'private', 'hr'), {
          email: sanitizeStr(form.email, 160),
          phone: sanitizeStr(form.phone, 40),
          address: sanitizeStr(form.address, 240),
          emergencyContact: sanitizeStr(form.emergencyContact, 120),
          baseSalary: clampNum(form.baseSalary, 0, 100000000),
          salaryCurrency: form.salaryCurrency,
          bankLast4: sanitizeStr(form.bankLast4, 8),
          ownerId: user.uid,
          createdAt: now,
          updatedAt: now,
        });
        await batch.commit();
        showToast(`${fullName} added to employee directory.`);
      }
      setModalOpen(false);
    } catch (error) {
      handleFirestoreError(error, editing ? OperationType.UPDATE : OperationType.CREATE, 'employees');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (emp: Employee) => {
    try {
      await deleteDoc(doc(db, 'employees', emp.id, 'private', 'hr'));
    } catch {
      // private doc might not exist
    }
    try {
      await deleteDoc(doc(db, 'employees', emp.id));
      showToast(`${emp.fullName} removed.`);
      if (viewing?.id === emp.id) setViewing(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `employees/${emp.id}`);
    }
  };

  const handleExport = () => {
    downloadCSV(
      `employees-${todayISO()}.csv`,
      ['Code', 'Full Name', 'Department', 'Role', 'Shift', 'Join Date', 'Status', 'Monthly Target'],
      filtered.map((e) => [e.empCode, e.fullName, e.department, e.roleTitle, e.shift, e.joinDate, e.status, e.monthlyTarget])
    );
    showToast('Employee directory exported to CSV.');
  };

  if (loadingData) return <TableSkeleton rows={6} cols={6} />;

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Employees Directory
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {employees.length} total staff · {employees.filter((e) => e.status === 'active').length} active · Contact &amp; salary records isolated securely
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          {employees.length > 0 && (
            <button type="button" onClick={handleExport} className={btnSecondaryCls}>
              <Download className="w-4 h-4" />
              Export CSV
            </button>
          )}
          <button type="button" onClick={openCreate} className={btnPrimaryCls}>
            <Plus className="w-4 h-4" />
            Add Employee
          </button>
        </div>
      </div>

      {/* Filters */}
      {employees.length > 0 && (
        <div className="flex flex-col md:flex-row md:items-center gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, code, or role..."
              className={`${inputCls} pl-9`}
            />
          </div>
          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className={`${inputCls} md:w-52`}
            aria-label="Filter by department"
          >
            <option value="all">All Departments</option>
            {DEPARTMENTS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg overflow-x-auto">
            {(['all', 'active', 'on_leave', 'inactive'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  statusFilter === st
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {st === 'all' ? 'All' : st === 'on_leave' ? 'On Leave' : st.charAt(0).toUpperCase() + st.slice(1)}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Data Table */}
      {employees.length === 0 ? (
        <EmptyState
          title="No employees added yet"
          description="Add your dental billing specialists, insurance verifiers, AR analysts, and HR staff to start tracking shifts and payroll."
          actionLabel="Add First Employee"
          onAction={openCreate}
          secondaryLabel="Load Sample Office Data"
          onSecondary={() => void onSeed()}
        />
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto custom-scrollbar">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4">Department</th>
                  <th className="py-3 px-4">Shift</th>
                  <th className="py-3 px-4">Joined</th>
                  <th className="py-3 px-4 text-right">Monthly Target</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filtered.map((emp) => (
                  <tr
                    key={emp.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3 min-w-[200px]">
                        <div className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center justify-center shrink-0">
                          {getInitials(emp.fullName)}
                        </div>
                        <div className="min-w-0">
                          <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                            {emp.fullName}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono truncate">
                            {emp.empCode} · {emp.roleTitle}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {emp.department}
                    </td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {emp.shift}
                    </td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-400 font-mono text-xs tabular-nums whitespace-nowrap">
                      {formatShortDate(emp.joinDate)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {emp.monthlyTarget.toLocaleString()}
                    </td>
                    <td className="py-3 px-4">
                      <StatusText status={emp.status} />
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void openProfile(emp)}
                          className="p-1.5 text-slate-500 hover:text-teal-700 dark:hover:text-teal-400 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                          title="View full profile"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void openEdit(emp)}
                          className="p-1.5 text-slate-500 hover:text-teal-700 dark:hover:text-teal-400 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                          title="Edit employee"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(emp)}
                          className="p-1.5 text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                          title="Delete employee"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                      No employees match your current filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit ${editing.fullName}` : 'Add New Employee'}
        subtitle="Directory details and isolated private HR/salary record"
      >
        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <InputField label="Employee Code" required>
              <input
                type="text"
                required
                maxLength={20}
                value={form.empCode}
                onChange={(e) => setForm({ ...form, empCode: e.target.value })}
                placeholder="EMP-107"
                className={`${inputCls} font-mono`}
              />
            </InputField>
            <InputField label="Full Name" required>
              <input
                type="text"
                required
                maxLength={120}
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                placeholder="Zainab Iqbal"
                className={inputCls}
              />
            </InputField>
            <InputField label="Department" required>
              <select
                value={form.department}
                onChange={(e) => setForm({ ...form, department: e.target.value as Department })}
                className={inputCls}
              >
                {DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </InputField>
            <InputField label="Role Title" required>
              <input
                type="text"
                required
                maxLength={100}
                value={form.roleTitle}
                onChange={(e) => setForm({ ...form, roleTitle: e.target.value })}
                placeholder="Dental Billing Specialist"
                className={inputCls}
              />
            </InputField>
            <InputField label="Shift" required>
              <select
                value={form.shift}
                onChange={(e) => setForm({ ...form, shift: e.target.value as ShiftType })}
                className={inputCls}
              >
                {SHIFTS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </InputField>
            <InputField label="Status" required>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as EmployeeStatus })}
                className={inputCls}
              >
                <option value="active">Active</option>
                <option value="on_leave">On Leave</option>
                <option value="inactive">Inactive</option>
              </select>
            </InputField>
            <InputField label="Join Date" required>
              <input
                type="date"
                required
                value={form.joinDate}
                onChange={(e) => setForm({ ...form, joinDate: e.target.value })}
                className={inputCls}
              />
            </InputField>
            <InputField label="Monthly Production Target">
              <input
                type="number"
                min={0}
                max={100000}
                value={form.monthlyTarget}
                onChange={(e) => setForm({ ...form, monthlyTarget: e.target.value })}
                className={`${inputCls} font-mono tabular-nums`}
              />
            </InputField>
          </div>

          <div className="border-t border-slate-200 dark:border-slate-800 pt-5">
            <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-3">
              Private HR &amp; Payroll Details (Protected Subcollection)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <InputField label="Work Email">
                <input
                  type="email"
                  maxLength={160}
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="name@dentops.office"
                  className={inputCls}
                />
              </InputField>
              <InputField label="Phone Number">
                <input
                  type="text"
                  maxLength={40}
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="+92 300 0000000"
                  className={inputCls}
                />
              </InputField>
              <InputField label="Base Monthly Salary">
                <input
                  type="number"
                  min={0}
                  value={form.baseSalary}
                  onChange={(e) => setForm({ ...form, baseSalary: e.target.value })}
                  className={`${inputCls} font-mono tabular-nums`}
                />
              </InputField>
              <InputField label="Salary Currency">
                <select
                  value={form.salaryCurrency}
                  onChange={(e) => setForm({ ...form, salaryCurrency: e.target.value as CurrencyCode })}
                  className={inputCls}
                >
                  <option value="PKR">PKR (Rs.)</option>
                  <option value="USD">USD ($)</option>
                </select>
              </InputField>
              <InputField label="Emergency Contact">
                <input
                  type="text"
                  maxLength={120}
                  value={form.emergencyContact}
                  onChange={(e) => setForm({ ...form, emergencyContact: e.target.value })}
                  placeholder="Name & phone"
                  className={inputCls}
                />
              </InputField>
              <InputField label="Bank Account Last 4">
                <input
                  type="text"
                  maxLength={8}
                  value={form.bankLast4}
                  onChange={(e) => setForm({ ...form, bankLast4: e.target.value })}
                  placeholder="4821"
                  className={`${inputCls} font-mono`}
                />
              </InputField>
              <InputField label="Home Address" className="sm:col-span-2">
                <input
                  type="text"
                  maxLength={240}
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  placeholder="Street, Area, City"
                  className={inputCls}
                />
              </InputField>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondaryCls}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={btnPrimaryCls}>
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Add Employee'}
            </button>
          </div>
        </form>
      </Modal>

      {/* View Full Profile Modal */}
      <Modal
        open={Boolean(viewing)}
        onClose={() => setViewing(null)}
        title={viewing?.fullName || 'Employee Profile'}
        subtitle={viewing ? `${viewing.empCode} · ${viewing.department}` : undefined}
        maxWidthClass="max-w-lg"
      >
        {viewing && (
          <div className="space-y-5 text-sm">
            <div className="grid grid-cols-2 gap-y-4 gap-x-6">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Role</p>
                <p className="font-medium text-slate-900 dark:text-slate-100 mt-0.5">{viewing.roleTitle}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Status</p>
                <div className="mt-0.5">
                  <StatusText status={viewing.status} />
                </div>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Shift</p>
                <p className="font-medium text-slate-900 dark:text-slate-100 mt-0.5">{viewing.shift}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Join Date</p>
                <p className="font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {formatShortDate(viewing.joinDate)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Monthly Target</p>
                <p className="font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {viewing.monthlyTarget.toLocaleString()} units
                </p>
              </div>
            </div>

            <div className="border-t border-slate-200 dark:border-slate-800 pt-4">
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-3">
                Private HR &amp; Payroll
              </p>
              {loadingPrivate ? (
                <p className="text-xs text-slate-500">Loading private details...</p>
              ) : viewingPrivate ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-y-3 gap-x-6">
                  <div>
                    <p className="text-xs text-slate-500">Email</p>
                    <p className="text-slate-900 dark:text-slate-100 break-all">{viewingPrivate.email || '—'}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Phone</p>
                    <p className="font-mono text-slate-900 dark:text-slate-100">{viewingPrivate.phone || '—'}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Base Salary</p>
                    <p className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                      {formatMoney(viewingPrivate.baseSalary, viewingPrivate.salaryCurrency)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Bank Account</p>
                    <p className="font-mono text-slate-900 dark:text-slate-100">
                      {viewingPrivate.bankLast4 ? `•••• ${viewingPrivate.bankLast4}` : '—'}
                    </p>
                  </div>
                  <div className="sm:col-span-2">
                    <p className="text-xs text-slate-500">Emergency Contact</p>
                    <p className="text-slate-900 dark:text-slate-100">{viewingPrivate.emergencyContact || '—'}</p>
                  </div>
                  <div className="sm:col-span-2">
                    <p className="text-xs text-slate-500">Address</p>
                    <p className="text-slate-900 dark:text-slate-100">{viewingPrivate.address || '—'}</p>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-500">No private contact record stored yet.</p>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  const target = viewing;
                  setViewing(null);
                  void openEdit(target);
                }}
                className={btnPrimaryCls}
              >
                Edit Profile
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
