import React, { useMemo, useState } from 'react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Check, Download, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useCrm } from '../../context/CrmContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { clampNum, downloadCSV, formatMoney, formatShortDate, generateDocId, humanizeLabel, sanitizeStr, todayISO } from '../../lib/validators';
import { PLAN_TYPES, type InsuranceVerification, type PlanType, type VerificationStatus } from '../../types/crm';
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

const emptyVer = (practiceId: string) => ({
  practiceId,
  patientName: '',
  patientDob: '',
  appointmentDate: todayISO(),
  insurancePayer: '',
  subscriberId: '',
  groupNumber: '',
  planType: 'PPO' as PlanType,
  annualMax: '1500',
  remainingBenefit: '1500',
  deductible: '50',
  deductibleMet: '0',
  preventivePct: '100',
  basicPct: '80',
  majorPct: '50',
  waitingPeriod: 'None',
  verifiedByName: '',
  status: 'pending' as VerificationStatus,
  notes: '',
});

export function VerificationsView({ onGoPractices }: { onGoPractices: () => void }) {
  const { user, practices, employees, verifications, settings, loadingData, showToast } = useCrm();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<InsuranceVerification | null>(null);
  const [form, setForm] = useState(emptyVer(''));
  const [saving, setSaving] = useState(false);

  const currency = settings?.defaultCurrency || 'USD';

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...verifications]
      .sort((a, b) => a.appointmentDate.localeCompare(b.appointmentDate))
      .filter((v) => {
        if (statusFilter !== 'all' && v.status !== statusFilter) return false;
        if (!q) return true;
        return (
          v.patientName.toLowerCase().includes(q) ||
          v.insurancePayer.toLowerCase().includes(q) ||
          v.practiceName.toLowerCase().includes(q) ||
          (v.subscriberId || '').toLowerCase().includes(q)
        );
      });
  }, [verifications, search, statusFilter]);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyVer(practices[0]?.id || ''));
    setOpen(true);
  };

  const openEdit = (v: InsuranceVerification) => {
    setEditing(v);
    setForm({
      practiceId: v.practiceId,
      patientName: v.patientName,
      patientDob: v.patientDob || '',
      appointmentDate: v.appointmentDate,
      insurancePayer: v.insurancePayer,
      subscriberId: v.subscriberId || '',
      groupNumber: v.groupNumber || '',
      planType: v.planType,
      annualMax: String(v.annualMax),
      remainingBenefit: String(v.remainingBenefit),
      deductible: String(v.deductible),
      deductibleMet: String(v.deductibleMet),
      preventivePct: String(v.preventivePct),
      basicPct: String(v.basicPct),
      majorPct: String(v.majorPct),
      waitingPeriod: v.waitingPeriod || '',
      verifiedByName: v.verifiedByName || '',
      status: v.status,
      notes: v.notes || '',
    });
    setOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const practice = practices.find((p) => p.id === form.practiceId);
    if (!practice) {
      showToast('Select a dental practice first.', 'error');
      return;
    }
    const patientName = sanitizeStr(form.patientName, 120);
    if (patientName.length < 2) {
      showToast('Enter patient name.', 'error');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        practiceId: practice.id,
        practiceName: practice.practiceName,
        patientName,
        patientDob: sanitizeStr(form.patientDob, 10),
        appointmentDate: form.appointmentDate,
        insurancePayer: sanitizeStr(form.insurancePayer, 120) || 'Unknown Payer',
        subscriberId: sanitizeStr(form.subscriberId, 60),
        groupNumber: sanitizeStr(form.groupNumber, 60),
        planType: form.planType,
        annualMax: clampNum(form.annualMax, 0, 1000000),
        remainingBenefit: clampNum(form.remainingBenefit, 0, 1000000),
        deductible: clampNum(form.deductible, 0, 100000),
        deductibleMet: clampNum(form.deductibleMet, 0, 100000),
        preventivePct: clampNum(form.preventivePct, 0, 100),
        basicPct: clampNum(form.basicPct, 0, 100),
        majorPct: clampNum(form.majorPct, 0, 100),
        waitingPeriod: sanitizeStr(form.waitingPeriod, 60),
        verifiedByName: sanitizeStr(form.verifiedByName, 120),
        status: form.status,
        notes: sanitizeStr(form.notes, 600),
        updatedAt: serverTimestamp(),
      };

      if (editing) {
        await updateDoc(doc(db, 'verifications', editing.id), payload);
        showToast(`Verification updated for ${patientName}.`);
      } else {
        await setDoc(doc(db, 'verifications', generateDocId('ver')), {
          ...payload,
          ownerId: user.uid,
          createdAt: serverTimestamp(),
        });
        showToast(`Verification logged for ${patientName}.`);
      }
      setOpen(false);
    } catch (error) {
      handleFirestoreError(error, editing ? OperationType.UPDATE : OperationType.CREATE, 'verifications');
    } finally {
      setSaving(false);
    }
  };

  const quickMarkVerified = async (v: InsuranceVerification) => {
    try {
      await updateDoc(doc(db, 'verifications', v.id), {
        status: 'verified',
        updatedAt: serverTimestamp(),
      });
      showToast(`${v.patientName} marked verified.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `verifications/${v.id}`);
    }
  };

  const handleDelete = async (v: InsuranceVerification) => {
    try {
      await deleteDoc(doc(db, 'verifications', v.id));
      showToast('Verification record removed.');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `verifications/${v.id}`);
    }
  };

  const handleExport = () => {
    downloadCSV(
      `verifications-${todayISO()}.csv`,
      ['Appt Date', 'Patient', 'Practice', 'Payer', 'Plan', 'Subscriber ID', 'Annual Max', 'Remaining', 'Deductible', 'Met', 'Prev/Basic/Major %', 'Waiting Period', 'Status', 'Verified By'],
      filtered.map((v) => [v.appointmentDate, v.patientName, v.practiceName, v.insurancePayer, v.planType, v.subscriberId, v.annualMax, v.remainingBenefit, v.deductible, v.deductibleMet, `${v.preventivePct}/${v.basicPct}/${v.majorPct}`, v.waitingPeriod, v.status, v.verifiedByName])
    );
    showToast('Verification log exported.');
  };

  if (loadingData) return <TableSkeleton rows={5} cols={7} />;

  if (practices.length === 0) {
    return (
      <EmptyState
        title="Add a dental practice first"
        description="Insurance eligibility and benefits verification sheets link directly to your client dental clinics."
        actionLabel="Go to Practices"
        onAction={onGoPractices}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Insurance Verification
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {verifications.filter((v) => v.status === 'pending').length} pending · {verifications.filter((v) => v.status === 'issue' || v.status === 'inactive').length} coverage alerts · {verifications.filter((v) => v.status === 'verified').length} verified
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          {verifications.length > 0 && (
            <button type="button" onClick={handleExport} className={btnSecondaryCls}>
              <Download className="w-4 h-4" />
              Export CSV
            </button>
          )}
          <button type="button" onClick={openCreate} className={btnPrimaryCls}>
            <Plus className="w-4 h-4" />
            New Verification
          </button>
        </div>
      </div>

      {verifications.length > 0 && (
        <div className="flex flex-col md:flex-row md:items-center gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search patient, payer, subscriber ID..."
              className={`${inputCls} pl-9`}
            />
          </div>
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg overflow-x-auto">
            {(['all', 'pending', 'in_progress', 'verified', 'issue', 'inactive'] as const).map((s) => (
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
        </div>
      )}

      {verifications.length === 0 ? (
        <EmptyState
          title="No eligibility verifications yet"
          description="Record patient annual maximums, remaining benefits, deductibles, waiting periods, and Preventive/Basic/Major coverage percentages."
          actionLabel="Verify First Patient"
          onAction={openCreate}
        />
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto custom-scrollbar">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Patient / Practice</th>
                  <th className="py-3 px-4">Appt Date</th>
                  <th className="py-3 px-4">Payer / Plan</th>
                  <th className="py-3 px-4 text-right">Remaining / Max</th>
                  <th className="py-3 px-4 text-right">Deductible</th>
                  <th className="py-3 px-4 text-center">P / B / M</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filtered.map((v) => (
                  <tr key={v.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 min-w-[200px]">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{v.patientName}</div>
                      <div className="text-xs text-slate-500">{v.practiceName}</div>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {formatShortDate(v.appointmentDate)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="text-slate-800 dark:text-slate-200">{v.insurancePayer}</div>
                      <div className="text-xs text-slate-500 font-mono">
                        {v.planType} {v.subscriberId ? `· ${v.subscriberId}` : ''}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                      <span className="font-medium text-slate-900 dark:text-slate-100">
                        {formatMoney(v.remainingBenefit, currency)}
                      </span>
                      <span className="text-slate-400"> / {formatMoney(v.annualMax, currency)}</span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {formatMoney(v.deductibleMet, currency)} / {formatMoney(v.deductible, currency)}
                    </td>
                    <td className="py-3 px-4 text-center font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {v.preventivePct} / {v.basicPct} / {v.majorPct}%
                    </td>
                    <td className="py-3 px-4">
                      <StatusText status={v.status} />
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {v.status !== 'verified' && (
                          <button
                            type="button"
                            onClick={() => void quickMarkVerified(v)}
                            className="p-1.5 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 rounded-md"
                            title="Mark verified"
                          >
                            <Check className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEdit(v)}
                          className="p-1.5 text-slate-500 hover:text-teal-700 dark:hover:text-teal-400 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
                          title="Edit verification"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(v)}
                          className="p-1.5 text-slate-500 hover:text-rose-600 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
                          title="Delete"
                        >
                          <Trash2 className="w-4 h-4" />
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
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? `Benefits Verification — ${editing.patientName}` : 'New Insurance Verification'}
        subtitle="Breakdown of eligibility, annual maximum, deductible & coverage tiers"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <InputField label="Dental Practice" required>
              <select
                value={form.practiceId}
                onChange={(e) => setForm({ ...form, practiceId: e.target.value })}
                className={inputCls}
              >
                {practices.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.practiceName}
                  </option>
                ))}
              </select>
            </InputField>
            <InputField label="Patient Name" required>
              <input
                type="text"
                required
                maxLength={120}
                value={form.patientName}
                onChange={(e) => setForm({ ...form, patientName: e.target.value })}
                placeholder="Sarah Jenkins"
                className={inputCls}
              />
            </InputField>
            <InputField label="Patient DOB">
              <input
                type="date"
                value={form.patientDob}
                onChange={(e) => setForm({ ...form, patientDob: e.target.value })}
                className={inputCls}
              />
            </InputField>
            <InputField label="Appointment Date" required>
              <input
                type="date"
                required
                value={form.appointmentDate}
                onChange={(e) => setForm({ ...form, appointmentDate: e.target.value })}
                className={inputCls}
              />
            </InputField>
            <InputField label="Insurance Payer" required>
              <input
                type="text"
                required
                maxLength={120}
                value={form.insurancePayer}
                onChange={(e) => setForm({ ...form, insurancePayer: e.target.value })}
                placeholder="Delta Dental PPO"
                className={inputCls}
              />
            </InputField>
            <InputField label="Plan Type" required>
              <select
                value={form.planType}
                onChange={(e) => setForm({ ...form, planType: e.target.value as PlanType })}
                className={inputCls}
              >
                {PLAN_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </InputField>
            <InputField label="Subscriber / Member ID">
              <input
                type="text"
                maxLength={60}
                value={form.subscriberId}
                onChange={(e) => setForm({ ...form, subscriberId: e.target.value })}
                className={`${inputCls} font-mono`}
              />
            </InputField>
            <InputField label="Group Number">
              <input
                type="text"
                maxLength={60}
                value={form.groupNumber}
                onChange={(e) => setForm({ ...form, groupNumber: e.target.value })}
                className={`${inputCls} font-mono`}
              />
            </InputField>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
            <InputField label="Annual Max">
              <input type="number" min={0} value={form.annualMax} onChange={(e) => setForm({ ...form, annualMax: e.target.value })} className={`${inputCls} font-mono`} />
            </InputField>
            <InputField label="Remaining">
              <input type="number" min={0} value={form.remainingBenefit} onChange={(e) => setForm({ ...form, remainingBenefit: e.target.value })} className={`${inputCls} font-mono`} />
            </InputField>
            <InputField label="Deductible">
              <input type="number" min={0} value={form.deductible} onChange={(e) => setForm({ ...form, deductible: e.target.value })} className={`${inputCls} font-mono`} />
            </InputField>
            <InputField label="Deductible Met">
              <input type="number" min={0} value={form.deductibleMet} onChange={(e) => setForm({ ...form, deductibleMet: e.target.value })} className={`${inputCls} font-mono`} />
            </InputField>
            <InputField label="Preventive %">
              <input type="number" min={0} max={100} value={form.preventivePct} onChange={(e) => setForm({ ...form, preventivePct: e.target.value })} className={`${inputCls} font-mono`} />
            </InputField>
            <InputField label="Basic %">
              <input type="number" min={0} max={100} value={form.basicPct} onChange={(e) => setForm({ ...form, basicPct: e.target.value })} className={`${inputCls} font-mono`} />
            </InputField>
            <InputField label="Major %">
              <input type="number" min={0} max={100} value={form.majorPct} onChange={(e) => setForm({ ...form, majorPct: e.target.value })} className={`${inputCls} font-mono`} />
            </InputField>
            <InputField label="Waiting Period">
              <input type="text" maxLength={60} value={form.waitingPeriod} onChange={(e) => setForm({ ...form, waitingPeriod: e.target.value })} placeholder="None / 12 mo" className={inputCls} />
            </InputField>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <InputField label="Verified By">
              <select
                value={form.verifiedByName}
                onChange={(e) => setForm({ ...form, verifiedByName: e.target.value })}
                className={inputCls}
              >
                <option value="">Select staff...</option>
                {employees.map((e) => (
                  <option key={e.id} value={e.fullName}>
                    {e.fullName}
                  </option>
                ))}
              </select>
            </InputField>
            <InputField label="Verification Status">
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as VerificationStatus })}
                className={inputCls}
              >
                <option value="pending">Pending</option>
                <option value="in_progress">In Progress</option>
                <option value="verified">Verified</option>
                <option value="inactive">Inactive</option>
                <option value="issue">Issue / Alert</option>
              </select>
            </InputField>
          </div>

          <InputField label="Frequencies / Missing Tooth / Notes">
            <textarea
              rows={3}
              maxLength={600}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Bitewing frequency, downgrade clauses, pre-auth notes..."
              className={inputCls}
            />
          </InputField>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button type="button" onClick={() => setOpen(false)} className={btnSecondaryCls}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={btnPrimaryCls}>
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Save Verification'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
