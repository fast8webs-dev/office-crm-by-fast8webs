import React, { useMemo, useState } from 'react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useCrm } from '../../context/CrmContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { clampNum, formatMoney, generateDocId, sanitizeStr } from '../../lib/validators';
import { PMS_LIST, type DentalPractice, type PMSSoftware, type PracticeStatus } from '../../types/crm';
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

interface PracticeForm {
  practiceCode: string;
  practiceName: string;
  doctorName: string;
  npi: string;
  taxId: string;
  pmsSoftware: PMSSoftware;
  state: string;
  phone: string;
  feePercent: string;
  monthlyGoal: string;
  assignedBillerId: string;
  status: PracticeStatus;
}

const emptyPractice = (idx: number): PracticeForm => ({
  practiceCode: `PRC-${101 + idx}`,
  practiceName: '',
  doctorName: '',
  npi: '',
  taxId: '',
  pmsSoftware: 'OpenDental',
  state: '',
  phone: '',
  feePercent: '4.5',
  monthlyGoal: '80000',
  assignedBillerId: '',
  status: 'active',
});

export function PracticesView({ onSeed }: { onSeed: () => Promise<void> }) {
  const { user, practices, employees, claims, payments, settings, loadingData, showToast } = useCrm();
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<DentalPractice | null>(null);
  const [form, setForm] = useState<PracticeForm>(emptyPractice(practices.length));
  const [saving, setSaving] = useState(false);

  const currency = settings?.defaultCurrency || 'USD';

  const metricsMap = useMemo(() => {
    const map = new Map<string, { openAr: number; collected: number; openClaims: number }>();
    for (const p of practices) {
      map.set(p.id, { openAr: 0, collected: 0, openClaims: 0 });
    }
    for (const c of claims) {
      const m = map.get(c.practiceId);
      if (m && c.status !== 'paid') {
        m.openAr += Math.max(0, c.billedAmount - c.paidAmount - c.writeOffAmount);
        m.openClaims += 1;
      }
    }
    for (const pay of payments) {
      const m = map.get(pay.practiceId);
      if (m) m.collected += pay.amount;
    }
    return map;
  }, [practices, claims, payments]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...practices]
      .sort((a, b) => a.practiceName.localeCompare(b.practiceName))
      .filter((p) => {
        if (!q) return true;
        return (
          p.practiceName.toLowerCase().includes(q) ||
          p.practiceCode.toLowerCase().includes(q) ||
          p.doctorName.toLowerCase().includes(q) ||
          p.pmsSoftware.toLowerCase().includes(q) ||
          p.state.toLowerCase().includes(q)
        );
      });
  }, [practices, search]);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyPractice(practices.length));
    setOpen(true);
  };

  const openEdit = (p: DentalPractice) => {
    setEditing(p);
    setForm({
      practiceCode: p.practiceCode,
      practiceName: p.practiceName,
      doctorName: p.doctorName,
      npi: p.npi,
      taxId: p.taxId || '',
      pmsSoftware: p.pmsSoftware,
      state: p.state,
      phone: p.phone || '',
      feePercent: String(p.feePercent),
      monthlyGoal: String(p.monthlyGoal),
      assignedBillerId: p.assignedBillerId || '',
      status: p.status,
    });
    setOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const practiceCode = sanitizeStr(form.practiceCode, 20).replace(/[^A-Za-z0-9\-_]/g, '');
    const practiceName = sanitizeStr(form.practiceName, 140);
    if (practiceCode.length < 2 || practiceName.length < 2) {
      showToast('Enter a valid practice code and name.', 'error');
      return;
    }

    const biller = employees.find((emp) => emp.id === form.assignedBillerId);
    setSaving(true);
    try {
      const payload = {
        practiceCode,
        practiceName,
        doctorName: sanitizeStr(form.doctorName, 120) || 'Dr. TBD',
        npi: sanitizeStr(form.npi, 20) || '0000000000',
        taxId: sanitizeStr(form.taxId, 20),
        pmsSoftware: form.pmsSoftware,
        state: sanitizeStr(form.state, 40) || 'TX',
        phone: sanitizeStr(form.phone, 40),
        feePercent: clampNum(form.feePercent, 0, 50),
        monthlyGoal: clampNum(form.monthlyGoal, 0, 100000000),
        assignedBillerId: biller?.id || '',
        assignedBillerName: biller?.fullName || '',
        status: form.status,
        updatedAt: serverTimestamp(),
      };

      if (editing) {
        await updateDoc(doc(db, 'practices', editing.id), payload);
        showToast(`${practiceName} updated.`);
      } else {
        const id = generateDocId('prac');
        await setDoc(doc(db, 'practices', id), {
          ...payload,
          ownerId: user.uid,
          createdAt: serverTimestamp(),
        });
        showToast(`${practiceName} added.`);
      }
      setOpen(false);
    } catch (error) {
      handleFirestoreError(error, editing ? OperationType.UPDATE : OperationType.CREATE, 'practices');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (p: DentalPractice) => {
    try {
      await deleteDoc(doc(db, 'practices', p.id));
      showToast(`${p.practiceName} removed.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `practices/${p.id}`);
    }
  };

  if (loadingData) return <TableSkeleton rows={5} cols={6} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Dental Practices
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {practices.length} client offices · {practices.filter((p) => p.status === 'active').length} active billing accounts
          </p>
        </div>
        <button type="button" onClick={openCreate} className={btnPrimaryCls}>
          <Plus className="w-4 h-4" />
          Add Practice
        </button>
      </div>

      {practices.length > 0 && (
        <div className="relative max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search practice, doctor, state, PMS..."
            className={`${inputCls} pl-9`}
          />
        </div>
      )}

      {practices.length === 0 ? (
        <EmptyState
          title="No dental practices added yet"
          description="Add your client dental clinics with their NPI, Tax ID, PMS software (OpenDental, Dentrix, Eaglesoft), billing fee %, and assigned biller."
          actionLabel="Add First Practice"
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
                  <th className="py-3 px-4">Practice</th>
                  <th className="py-3 px-4">PMS / State</th>
                  <th className="py-3 px-4">Assigned Biller</th>
                  <th className="py-3 px-4 text-right">Fee %</th>
                  <th className="py-3 px-4 text-right">Open AR</th>
                  <th className="py-3 px-4 text-right">Collected</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filtered.map((p) => {
                  const m = metricsMap.get(p.id) || { openAr: 0, collected: 0, openClaims: 0 };
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 min-w-[210px]">
                        <div className="font-medium text-slate-900 dark:text-slate-100">{p.practiceName}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                          {p.practiceCode} · {p.doctorName} · NPI {p.npi}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        <div>{p.pmsSoftware}</div>
                        <div className="text-xs text-slate-500">{p.state}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {p.assignedBillerName || 'Unassigned'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {p.feePercent}%
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-amber-700 dark:text-amber-400 whitespace-nowrap">
                        {formatMoney(m.openAr, currency)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                        {formatMoney(m.collected, currency)}
                      </td>
                      <td className="py-3 px-4">
                        <StatusText status={p.status} />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(p)}
                            className="p-1.5 text-slate-500 hover:text-teal-700 dark:hover:text-teal-400 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
                            title="Edit practice"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete(p)}
                            className="p-1.5 text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
                            title="Delete practice"
                          >
                            <Trash2 className="w-4 h-4" />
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
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? `Edit ${editing.practiceName}` : 'Add Dental Practice'}
        subtitle="Provider clinic details, PMS software, and billing agreement"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <InputField label="Practice Code" required>
              <input
                type="text"
                required
                maxLength={20}
                value={form.practiceCode}
                onChange={(e) => setForm({ ...form, practiceCode: e.target.value })}
                placeholder="TX-SMILE"
                className={`${inputCls} font-mono`}
              />
            </InputField>
            <InputField label="Practice Name" required>
              <input
                type="text"
                required
                maxLength={140}
                value={form.practiceName}
                onChange={(e) => setForm({ ...form, practiceName: e.target.value })}
                placeholder="Oakridge Family Dental"
                className={inputCls}
              />
            </InputField>
            <InputField label="Lead Doctor Name" required>
              <input
                type="text"
                required
                maxLength={120}
                value={form.doctorName}
                onChange={(e) => setForm({ ...form, doctorName: e.target.value })}
                placeholder="Dr. Daniel Carter"
                className={inputCls}
              />
            </InputField>
            <InputField label="NPI Number" required>
              <input
                type="text"
                required
                maxLength={20}
                value={form.npi}
                onChange={(e) => setForm({ ...form, npi: e.target.value })}
                placeholder="1841290345"
                className={`${inputCls} font-mono`}
              />
            </InputField>
            <InputField label="Tax ID / EIN">
              <input
                type="text"
                maxLength={20}
                value={form.taxId}
                onChange={(e) => setForm({ ...form, taxId: e.target.value })}
                placeholder="47-8821904"
                className={`${inputCls} font-mono`}
              />
            </InputField>
            <InputField label="PMS Software" required>
              <select
                value={form.pmsSoftware}
                onChange={(e) => setForm({ ...form, pmsSoftware: e.target.value as PMSSoftware })}
                className={inputCls}
              >
                {PMS_LIST.map((pms) => (
                  <option key={pms} value={pms}>
                    {pms}
                  </option>
                ))}
              </select>
            </InputField>
            <InputField label="State / Region" required>
              <input
                type="text"
                required
                maxLength={40}
                value={form.state}
                onChange={(e) => setForm({ ...form, state: e.target.value })}
                placeholder="Texas"
                className={inputCls}
              />
            </InputField>
            <InputField label="Clinic Phone">
              <input
                type="text"
                maxLength={40}
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="+1 (512) 555-0142"
                className={inputCls}
              />
            </InputField>
            <InputField label="Billing Fee (%)">
              <input
                type="number"
                step="0.25"
                min={0}
                max={50}
                value={form.feePercent}
                onChange={(e) => setForm({ ...form, feePercent: e.target.value })}
                className={`${inputCls} font-mono tabular-nums`}
              />
            </InputField>
            <InputField label={`Monthly Goal (${currency})`}>
              <input
                type="number"
                min={0}
                value={form.monthlyGoal}
                onChange={(e) => setForm({ ...form, monthlyGoal: e.target.value })}
                className={`${inputCls} font-mono tabular-nums`}
              />
            </InputField>
            <InputField label="Assigned Biller">
              <select
                value={form.assignedBillerId}
                onChange={(e) => setForm({ ...form, assignedBillerId: e.target.value })}
                className={inputCls}
              >
                <option value="">Unassigned</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.fullName} ({emp.department})
                  </option>
                ))}
              </select>
            </InputField>
            <InputField label="Account Status">
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as PracticeStatus })}
                className={inputCls}
              >
                <option value="active">Active</option>
                <option value="onboarding">Onboarding</option>
                <option value="paused">Paused</option>
              </select>
            </InputField>
          </div>

          <div className="flex justify-end gap-2 pt-4 border-t border-slate-200 dark:border-slate-800">
            <button type="button" onClick={() => setOpen(false)} className={btnSecondaryCls}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={btnPrimaryCls}>
              {saving ? 'Saving...' : editing ? 'Save Practice' : 'Add Practice'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
