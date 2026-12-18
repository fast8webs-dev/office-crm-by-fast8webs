import React, { useMemo, useState } from 'react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Download, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useCrm } from '../../context/CrmContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import {
  clampNum,
  downloadCSV,
  formatMoney,
  formatShortDate,
  generateDocId,
  getAgingBucket,
  getAgingDays,
  humanizeLabel,
  sanitizeStr,
  todayISO,
} from '../../lib/validators';
import type { ClaimStatus, DentalClaim } from '../../types/crm';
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

const CLAIM_STATUSES: ClaimStatus[] = ['draft', 'submitted', 'pending_info', 'denied', 'appealed', 'partial_paid', 'paid'];

const emptyClaim = (practiceId: string, count: number) => ({
  claimNumber: `CLM-${new Date().getFullYear()}-${4101 + count}`,
  practiceId,
  patientName: '',
  dateOfService: todayISO(),
  submittedDate: todayISO(),
  insurancePayer: '',
  cdtCodes: '',
  procedureSummary: '',
  billedAmount: '0',
  expectedAmount: '0',
  paidAmount: '0',
  writeOffAmount: '0',
  patientPortion: '0',
  status: 'submitted' as ClaimStatus,
  denialReason: '',
  followUpDate: '',
  assignedToName: '',
  notes: '',
});

export function ClaimsView({ onGoPractices }: { onGoPractices: () => void }) {
  const { user, practices, employees, claims, settings, loadingData, showToast } = useCrm();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [agingFilter, setAgingFilter] = useState<'all' | '0-30' | '31-60' | '61-90' | '90+'>('all');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<DentalClaim | null>(null);
  const [form, setForm] = useState(emptyClaim('', 0));
  const [saving, setSaving] = useState(false);

  const currency = settings?.defaultCurrency || 'USD';

  const agingBuckets = useMemo(() => {
    const b = { '0-30': 0, '31-60': 0, '61-90': 0, '90+': 0 };
    for (const c of claims) {
      if (c.status === 'paid') continue;
      const balance = Math.max(0, c.billedAmount - c.paidAmount - c.writeOffAmount);
      b[getAgingBucket(getAgingDays(c.submittedDate))] += balance;
    }
    return b;
  }, [claims]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...claims]
      .sort((a, b) => b.submittedDate.localeCompare(a.submittedDate))
      .filter((c) => {
        if (statusFilter !== 'all' && c.status !== statusFilter) return false;
        if (agingFilter !== 'all') {
          if (c.status === 'paid') return false;
          if (getAgingBucket(getAgingDays(c.submittedDate)) !== agingFilter) return false;
        }
        if (!q) return true;
        return (
          c.claimNumber.toLowerCase().includes(q) ||
          c.patientName.toLowerCase().includes(q) ||
          c.practiceName.toLowerCase().includes(q) ||
          c.insurancePayer.toLowerCase().includes(q) ||
          c.cdtCodes.toLowerCase().includes(q)
        );
      });
  }, [claims, search, statusFilter, agingFilter]);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyClaim(practices[0]?.id || '', claims.length));
    setOpen(true);
  };

  const openEdit = (c: DentalClaim) => {
    setEditing(c);
    setForm({
      claimNumber: c.claimNumber,
      practiceId: c.practiceId,
      patientName: c.patientName,
      dateOfService: c.dateOfService,
      submittedDate: c.submittedDate,
      insurancePayer: c.insurancePayer,
      cdtCodes: c.cdtCodes,
      procedureSummary: c.procedureSummary || '',
      billedAmount: String(c.billedAmount),
      expectedAmount: String(c.expectedAmount),
      paidAmount: String(c.paidAmount),
      writeOffAmount: String(c.writeOffAmount),
      patientPortion: String(c.patientPortion),
      status: c.status,
      denialReason: c.denialReason || '',
      followUpDate: c.followUpDate || '',
      assignedToName: c.assignedToName || '',
      notes: c.notes || '',
    });
    setOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const practice = practices.find((p) => p.id === form.practiceId);
    if (!practice) {
      showToast('Select a dental practice.', 'error');
      return;
    }
    const claimNumber = sanitizeStr(form.claimNumber, 40).replace(/[^A-Za-z0-9\-_]/g, '');
    const patientName = sanitizeStr(form.patientName, 120);
    if (claimNumber.length < 2 || patientName.length < 2) {
      showToast('Enter valid claim number and patient name.', 'error');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        claimNumber,
        practiceId: practice.id,
        practiceName: practice.practiceName,
        patientName,
        dateOfService: form.dateOfService,
        submittedDate: form.submittedDate,
        insurancePayer: sanitizeStr(form.insurancePayer, 120) || 'Insurance Payer',
        cdtCodes: sanitizeStr(form.cdtCodes, 160) || 'D0120',
        procedureSummary: sanitizeStr(form.procedureSummary, 240),
        billedAmount: clampNum(form.billedAmount, 0, 10000000),
        expectedAmount: clampNum(form.expectedAmount, 0, 10000000),
        paidAmount: clampNum(form.paidAmount, 0, 10000000),
        writeOffAmount: clampNum(form.writeOffAmount, 0, 10000000),
        patientPortion: clampNum(form.patientPortion, 0, 10000000),
        status: form.status,
        denialReason: sanitizeStr(form.denialReason, 300),
        followUpDate: sanitizeStr(form.followUpDate, 10),
        assignedToName: sanitizeStr(form.assignedToName, 120),
        notes: sanitizeStr(form.notes, 600),
        updatedAt: serverTimestamp(),
      };

      if (editing) {
        await updateDoc(doc(db, 'claims', editing.id), payload);
        showToast(`Claim ${claimNumber} updated.`);
      } else {
        await setDoc(doc(db, 'claims', generateDocId('clm')), {
          ...payload,
          ownerId: user.uid,
          createdAt: serverTimestamp(),
        });
        showToast(`Claim ${claimNumber} created.`);
      }
      setOpen(false);
    } catch (error) {
      handleFirestoreError(error, editing ? OperationType.UPDATE : OperationType.CREATE, 'claims');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (c: DentalClaim) => {
    try {
      await deleteDoc(doc(db, 'claims', c.id));
      showToast(`Claim ${c.claimNumber} removed.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `claims/${c.id}`);
    }
  };

  const handleExport = () => {
    downloadCSV(
      `dental-claims-${todayISO()}.csv`,
      ['Claim #', 'Practice', 'Patient', 'DOS', 'Submitted', 'Aging Days', 'Payer', 'CDT Codes', 'Billed', 'Paid', 'Write-Off', 'Pt Portion', 'Status', 'Denial Reason', 'Assigned To'],
      filtered.map((c) => [c.claimNumber, c.practiceName, c.patientName, c.dateOfService, c.submittedDate, c.status === 'paid' ? 0 : getAgingDays(c.submittedDate), c.insurancePayer, c.cdtCodes, c.billedAmount, c.paidAmount, c.writeOffAmount, c.patientPortion, c.status, c.denialReason, c.assignedToName])
    );
    showToast('Claims & AR report exported.');
  };

  if (loadingData) return <TableSkeleton rows={6} cols={8} />;

  if (practices.length === 0) {
    return (
      <EmptyState
        title="Add a dental practice first"
        description="Dental insurance claims, denials, appeals, and AR aging buckets are tracked per client practice."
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
            Claims &amp; AR Follow-up
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {claims.length} total claims · {claims.filter((c) => c.status === 'denied').length} denied · {claims.filter((c) => c.status === 'appealed').length} appealed
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          {claims.length > 0 && (
            <button type="button" onClick={handleExport} className={btnSecondaryCls}>
              <Download className="w-4 h-4" />
              Export CSV
            </button>
          )}
          <button type="button" onClick={openCreate} className={btnPrimaryCls}>
            <Plus className="w-4 h-4" />
            New Claim
          </button>
        </div>
      </div>

      {/* Interactive AR Aging Buckets */}
      {claims.length > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-px bg-slate-200 dark:bg-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          {[
            { key: 'all' as const, label: 'All Open AR', val: agingBuckets['0-30'] + agingBuckets['31-60'] + agingBuckets['61-90'] + agingBuckets['90+'], cls: 'text-slate-900 dark:text-slate-100' },
            { key: '0-30' as const, label: '0–30 Days', val: agingBuckets['0-30'], cls: 'text-emerald-700 dark:text-emerald-400' },
            { key: '31-60' as const, label: '31–60 Days', val: agingBuckets['31-60'], cls: 'text-sky-700 dark:text-sky-400' },
            { key: '61-90' as const, label: '61–90 Days', val: agingBuckets['61-90'], cls: 'text-amber-700 dark:text-amber-400' },
            { key: '90+' as const, label: '90+ Days', val: agingBuckets['90+'], cls: 'text-rose-700 dark:text-rose-400' },
          ].map((b) => (
            <button
              key={b.key}
              type="button"
              onClick={() => setAgingFilter(b.key)}
              className={`text-left px-4 py-3.5 transition-colors ${
                agingFilter === b.key
                  ? 'bg-teal-50/70 dark:bg-teal-950/40'
                  : 'bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/60'
              }`}
            >
              <p className="text-xs text-slate-500 dark:text-slate-400">{b.label}</p>
              <p className={`font-mono text-lg font-semibold tabular-nums mt-0.5 ${b.cls}`}>
                {formatMoney(b.val, currency)}
              </p>
            </button>
          ))}
        </div>
      )}

      {claims.length > 0 && (
        <div className="flex flex-col md:flex-row md:items-center gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search claim #, patient, CDT code, payer..."
              className={`${inputCls} pl-9`}
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className={`${inputCls} md:w-48`}
            aria-label="Filter claim status"
          >
            <option value="all">All Statuses</option>
            {CLAIM_STATUSES.map((s) => (
              <option key={s} value={s}>
                {humanizeLabel(s)}
              </option>
            ))}
          </select>
        </div>
      )}

      {claims.length === 0 ? (
        <EmptyState
          title="No dental claims submitted yet"
          description="Track submitted CDT claims, insurance payers, denials, appeals, write-offs, and aging follow-ups."
          actionLabel="Create First Claim"
          onAction={openCreate}
        />
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto custom-scrollbar">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Claim / Patient</th>
                  <th className="py-3 px-4">Payer / CDT</th>
                  <th className="py-3 px-4 text-right">Age</th>
                  <th className="py-3 px-4 text-right">Billed</th>
                  <th className="py-3 px-4 text-right">Paid</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Assigned</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filtered.map((c) => {
                  const age = c.status === 'paid' ? 0 : getAgingDays(c.submittedDate);
                  return (
                    <tr key={c.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 min-w-[200px]">
                        <div className="font-medium text-slate-900 dark:text-slate-100">{c.patientName}</div>
                        <div className="text-xs text-slate-500 font-mono">
                          {c.claimNumber} · {c.practiceName}
                        </div>
                      </td>
                      <td className="py-3 px-4 min-w-[170px]">
                        <div className="text-slate-800 dark:text-slate-200 truncate">{c.insurancePayer}</div>
                        <div className="text-xs text-slate-500 font-mono truncate">{c.cdtCodes}</div>
                      </td>
                      <td className={`py-3 px-4 text-right font-mono text-xs tabular-nums whitespace-nowrap ${
                        c.status === 'paid'
                          ? 'text-slate-400'
                          : age > 90
                            ? 'text-rose-700 dark:text-rose-400 font-semibold'
                            : age > 60
                              ? 'text-amber-700 dark:text-amber-400 font-medium'
                              : 'text-slate-600 dark:text-slate-400'
                      }`}>
                        {c.status === 'paid' ? 'Closed' : `${age}d`}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {formatMoney(c.billedAmount, currency)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                        {formatMoney(c.paidAmount, currency)}
                      </td>
                      <td className="py-3 px-4">
                        <StatusText status={c.status} />
                        {c.denialReason && (c.status === 'denied' || c.status === 'pending_info') && (
                          <div className="text-xs text-slate-500 max-w-[180px] truncate mt-0.5" title={c.denialReason}>
                            {c.denialReason}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {c.assignedToName || '—'}
                        {c.followUpDate && c.status !== 'paid' && (
                          <div className="font-mono text-slate-400 mt-0.5">FU {formatShortDate(c.followUpDate)}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(c)}
                            className="p-1.5 text-slate-500 hover:text-teal-700 dark:hover:text-teal-400 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
                            title="Edit claim"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete(c)}
                            className="p-1.5 text-slate-500 hover:text-rose-600 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
                            title="Delete claim"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-sm text-slate-500">
                      No claims match your selected filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? `Edit Claim ${editing.claimNumber}` : 'New Dental Insurance Claim'}
        subtitle="CDT codes, fee breakdown, denial notes, and AR follow-up assignment"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <InputField label="Claim Number" required>
              <input
                type="text"
                required
                maxLength={40}
                value={form.claimNumber}
                onChange={(e) => setForm({ ...form, claimNumber: e.target.value })}
                className={`${inputCls} font-mono`}
              />
            </InputField>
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
            <InputField label="Date of Service (DOS)" required>
              <input type="date" required value={form.dateOfService} onChange={(e) => setForm({ ...form, dateOfService: e.target.value })} className={inputCls} />
            </InputField>
            <InputField label="Submitted Date" required>
              <input type="date" required value={form.submittedDate} onChange={(e) => setForm({ ...form, submittedDate: e.target.value })} className={inputCls} />
            </InputField>
            <InputField label="CDT Codes" required>
              <input
                type="text"
                required
                maxLength={160}
                value={form.cdtCodes}
                onChange={(e) => setForm({ ...form, cdtCodes: e.target.value })}
                placeholder="D2740, D2950"
                className={`${inputCls} font-mono`}
              />
            </InputField>
            <InputField label="Procedure Summary">
              <input
                type="text"
                maxLength={240}
                value={form.procedureSummary}
                onChange={(e) => setForm({ ...form, procedureSummary: e.target.value })}
                placeholder="Porcelain crown #14"
                className={inputCls}
              />
            </InputField>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
            <InputField label="Billed">
              <input type="number" step="0.01" min={0} value={form.billedAmount} onChange={(e) => setForm({ ...form, billedAmount: e.target.value })} className={`${inputCls} font-mono`} />
            </InputField>
            <InputField label="Expected">
              <input type="number" step="0.01" min={0} value={form.expectedAmount} onChange={(e) => setForm({ ...form, expectedAmount: e.target.value })} className={`${inputCls} font-mono`} />
            </InputField>
            <InputField label="Paid">
              <input type="number" step="0.01" min={0} value={form.paidAmount} onChange={(e) => setForm({ ...form, paidAmount: e.target.value })} className={`${inputCls} font-mono`} />
            </InputField>
            <InputField label="Write-Off">
              <input type="number" step="0.01" min={0} value={form.writeOffAmount} onChange={(e) => setForm({ ...form, writeOffAmount: e.target.value })} className={`${inputCls} font-mono`} />
            </InputField>
            <InputField label="Pt Portion">
              <input type="number" step="0.01" min={0} value={form.patientPortion} onChange={(e) => setForm({ ...form, patientPortion: e.target.value })} className={`${inputCls} font-mono`} />
            </InputField>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <InputField label="Claim Status">
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as ClaimStatus })} className={inputCls}>
                {CLAIM_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {humanizeLabel(s)}
                  </option>
                ))}
              </select>
            </InputField>
            <InputField label="Follow-Up Date">
              <input type="date" value={form.followUpDate} onChange={(e) => setForm({ ...form, followUpDate: e.target.value })} className={inputCls} />
            </InputField>
            <InputField label="Assigned To">
              <select value={form.assignedToName} onChange={(e) => setForm({ ...form, assignedToName: e.target.value })} className={inputCls}>
                <option value="">Unassigned</option>
                {employees.map((e) => (
                  <option key={e.id} value={e.fullName}>
                    {e.fullName}
                  </option>
                ))}
              </select>
            </InputField>
          </div>

          <InputField label="Denial Reason / Pending Info">
            <input
              type="text"
              maxLength={300}
              value={form.denialReason}
              onChange={(e) => setForm({ ...form, denialReason: e.target.value })}
              placeholder="e.g. Missing pre-op X-ray or perio charting..."
              className={inputCls}
            />
          </InputField>

          <InputField label="Claim Notes / Call Reference">
            <textarea
              rows={2}
              maxLength={600}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Payer rep name, call ref #, appeal notes..."
              className={inputCls}
            />
          </InputField>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button type="button" onClick={() => setOpen(false)} className={btnSecondaryCls}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={btnPrimaryCls}>
              {saving ? 'Saving...' : editing ? 'Save Claim' : 'Create Claim'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
