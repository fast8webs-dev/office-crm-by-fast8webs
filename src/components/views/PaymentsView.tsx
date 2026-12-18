import React, { useMemo, useState } from 'react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { CheckCircle2, Download, Pencil, Plus, Trash2 } from 'lucide-react';
import { useCrm } from '../../context/CrmContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { clampNum, downloadCSV, formatMoney, formatShortDate, generateDocId, humanizeLabel, sanitizeStr, todayISO } from '../../lib/validators';
import { PAYMENT_METHODS, type PaymentMethod, type PaymentPosting, type PaymentStatus } from '../../types/crm';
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

const emptyPay = (practiceId: string) => ({
  paymentRef: `EFT-${Math.floor(100000 + Math.random() * 899999)}`,
  practiceId,
  claimId: '',
  payerName: '',
  paymentMethod: 'EFT' as PaymentMethod,
  checkDate: todayISO(),
  postedDate: todayISO(),
  amount: '0',
  adjustmentAmount: '0',
  postedByName: '',
  status: 'posted' as PaymentStatus,
  notes: '',
});

export function PaymentsView({ onGoPractices }: { onGoPractices: () => void }) {
  const { user, practices, claims, employees, payments, settings, loadingData, showToast } = useCrm();
  const [statusFilter, setStatusFilter] = useState('all');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<PaymentPosting | null>(null);
  const [form, setForm] = useState(emptyPay(''));
  const [saving, setSaving] = useState(false);

  const currency = settings?.defaultCurrency || 'USD';

  const totals = useMemo(() => {
    return payments.reduce(
      (acc, p) => ({
        collected: acc.collected + p.amount,
        adjustments: acc.adjustments + p.adjustmentAmount,
        unapplied: acc.unapplied + (p.status === 'unapplied' ? p.amount : 0),
      }),
      { collected: 0, adjustments: 0, unapplied: 0 }
    );
  }, [payments]);

  const filtered = useMemo(() => {
    return [...payments]
      .sort((a, b) => b.postedDate.localeCompare(a.postedDate))
      .filter((p) => (statusFilter === 'all' ? true : p.status === statusFilter));
  }, [payments, statusFilter]);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyPay(practices[0]?.id || ''));
    setOpen(true);
  };

  const openEdit = (p: PaymentPosting) => {
    setEditing(p);
    setForm({
      paymentRef: p.paymentRef,
      practiceId: p.practiceId,
      claimId: p.claimId || '',
      payerName: p.payerName,
      paymentMethod: p.paymentMethod,
      checkDate: p.checkDate,
      postedDate: p.postedDate,
      amount: String(p.amount),
      adjustmentAmount: String(p.adjustmentAmount),
      postedByName: p.postedByName || '',
      status: p.status,
      notes: p.notes || '',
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
    const paymentRef = sanitizeStr(form.paymentRef, 40).replace(/[^A-Za-z0-9\-_]/g, '');
    if (paymentRef.length < 2) {
      showToast('Enter a valid EFT/check reference.', 'error');
      return;
    }
    const linkedClaim = claims.find((c) => c.id === form.claimId);

    setSaving(true);
    try {
      const payload = {
        paymentRef,
        practiceId: practice.id,
        practiceName: practice.practiceName,
        claimId: linkedClaim?.id || '',
        claimNumber: linkedClaim?.claimNumber || '',
        payerName: sanitizeStr(form.payerName, 120) || 'Insurance Payer',
        paymentMethod: form.paymentMethod,
        checkDate: form.checkDate,
        postedDate: form.postedDate,
        amount: clampNum(form.amount, 0, 10000000),
        adjustmentAmount: clampNum(form.adjustmentAmount, 0, 10000000),
        postedByName: sanitizeStr(form.postedByName, 120),
        status: form.status,
        notes: sanitizeStr(form.notes, 400),
        updatedAt: serverTimestamp(),
      };

      if (editing) {
        await updateDoc(doc(db, 'payments', editing.id), payload);
        showToast(`Payment ${paymentRef} updated.`);
      } else {
        await setDoc(doc(db, 'payments', generateDocId('pay')), {
          ...payload,
          ownerId: user.uid,
          createdAt: serverTimestamp(),
        });
        showToast(`Payment ${paymentRef} posted.`);
      }
      setOpen(false);
    } catch (error) {
      handleFirestoreError(error, editing ? OperationType.UPDATE : OperationType.CREATE, 'payments');
    } finally {
      setSaving(false);
    }
  };

  const reconcile = async (p: PaymentPosting) => {
    try {
      await updateDoc(doc(db, 'payments', p.id), {
        status: 'reconciled',
        updatedAt: serverTimestamp(),
      });
      showToast(`${p.paymentRef} reconciled.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `payments/${p.id}`);
    }
  };

  const handleDelete = async (p: PaymentPosting) => {
    try {
      await deleteDoc(doc(db, 'payments', p.id));
      showToast(`${p.paymentRef} deleted.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `payments/${p.id}`);
    }
  };

  const handleExport = () => {
    downloadCSV(
      `eob-payments-${todayISO()}.csv`,
      ['Ref #', 'Practice', 'Claim #', 'Payer', 'Method', 'Check Date', 'Posted Date', 'Amount', 'Adjustment', 'Posted By', 'Status'],
      filtered.map((p) => [p.paymentRef, p.practiceName, p.claimNumber, p.payerName, p.paymentMethod, p.checkDate, p.postedDate, p.amount, p.adjustmentAmount, p.postedByName, p.status])
    );
    showToast('Payment ledger exported.');
  };

  if (loadingData) return <TableSkeleton rows={5} cols={7} />;

  if (practices.length === 0) {
    return (
      <EmptyState
        title="Add a dental practice first"
        description="EOB, ERA, EFT, and check postings are logged against client dental practices."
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
            Payments &amp; EOB Posting
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Track EFTs, checks, virtual cards, contractual adjustments, and bank reconciliation
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          {payments.length > 0 && (
            <button type="button" onClick={handleExport} className={btnSecondaryCls}>
              <Download className="w-4 h-4" />
              Export CSV
            </button>
          )}
          <button type="button" onClick={openCreate} className={btnPrimaryCls}>
            <Plus className="w-4 h-4" />
            Post Payment
          </button>
        </div>
      </div>

      {payments.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-px bg-slate-200 dark:bg-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="bg-white dark:bg-slate-900 px-5 py-4">
            <p className="text-xs text-slate-500">Total Posted / Reconciled</p>
            <p className="font-mono text-2xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
              {formatMoney(totals.collected, currency)}
            </p>
          </div>
          <div className="bg-white dark:bg-slate-900 px-5 py-4">
            <p className="text-xs text-slate-500">Contractual Adjustments</p>
            <p className="font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
              {formatMoney(totals.adjustments, currency)}
            </p>
          </div>
          <div className="bg-white dark:bg-slate-900 px-5 py-4">
            <p className="text-xs text-slate-500">Unapplied Cash</p>
            <p className="font-mono text-2xl font-semibold tabular-nums text-amber-700 dark:text-amber-400 mt-1">
              {formatMoney(totals.unapplied, currency)}
            </p>
          </div>
        </div>
      )}

      {payments.length > 0 && (
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
          {(['all', 'posted', 'unapplied', 'reconciled'] as const).map((s) => (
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

      {payments.length === 0 ? (
        <EmptyState
          title="No EOB payments posted yet"
          description="Post EFTs, insurance checks, virtual cards, and write-off adjustments to track monthly clinic collections."
          actionLabel="Post First Payment"
          onAction={openCreate}
        />
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto custom-scrollbar">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Ref / Payer</th>
                  <th className="py-3 px-4">Practice / Claim</th>
                  <th className="py-3 px-4">Method</th>
                  <th className="py-3 px-4">Posted</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4 text-right">Adjustment</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4">
                      <div className="font-mono text-xs font-medium text-slate-900 dark:text-slate-100">{p.paymentRef}</div>
                      <div className="text-xs text-slate-500">{p.payerName}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-slate-800 dark:text-slate-200">{p.practiceName}</div>
                      <div className="text-xs font-mono text-slate-500">{p.claimNumber || 'Bulk ERA'}</div>
                    </td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-400 whitespace-nowrap">{p.paymentMethod}</td>
                    <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {formatShortDate(p.postedDate)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                      {formatMoney(p.amount, currency)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {formatMoney(p.adjustmentAmount, currency)}
                    </td>
                    <td className="py-3 px-4">
                      <StatusText status={p.status} />
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {p.status !== 'reconciled' && (
                          <button
                            type="button"
                            onClick={() => void reconcile(p)}
                            className="p-1.5 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 rounded-md"
                            title="Mark reconciled"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEdit(p)}
                          className="p-1.5 text-slate-500 hover:text-teal-700 dark:hover:text-teal-400 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
                          title="Edit"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(p)}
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
        title={editing ? `Edit Payment ${editing.paymentRef}` : 'Post EOB / ERA Payment'}
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <InputField label="Check / EFT Reference" required>
              <input type="text" required maxLength={40} value={form.paymentRef} onChange={(e) => setForm({ ...form, paymentRef: e.target.value })} className={`${inputCls} font-mono`} />
            </InputField>
            <InputField label="Practice" required>
              <select value={form.practiceId} onChange={(e) => setForm({ ...form, practiceId: e.target.value })} className={inputCls}>
                {practices.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.practiceName}
                  </option>
                ))}
              </select>
            </InputField>
            <InputField label="Payer Name" required>
              <input type="text" required maxLength={120} value={form.payerName} onChange={(e) => setForm({ ...form, payerName: e.target.value })} placeholder="Delta Dental PPO" className={inputCls} />
            </InputField>
            <InputField label="Link Claim (Optional)">
              <select value={form.claimId} onChange={(e) => setForm({ ...form, claimId: e.target.value })} className={inputCls}>
                <option value="">Bulk ERA / Unlinked</option>
                {claims
                  .filter((c) => c.practiceId === form.practiceId)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.claimNumber} — {c.patientName}
                    </option>
                  ))}
              </select>
            </InputField>
            <InputField label="Method">
              <select value={form.paymentMethod} onChange={(e) => setForm({ ...form, paymentMethod: e.target.value as PaymentMethod })} className={inputCls}>
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </InputField>
            <InputField label="Status">
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as PaymentStatus })} className={inputCls}>
                <option value="posted">Posted</option>
                <option value="unapplied">Unapplied</option>
                <option value="reconciled">Reconciled</option>
              </select>
            </InputField>
            <InputField label="Check / EFT Date">
              <input type="date" required value={form.checkDate} onChange={(e) => setForm({ ...form, checkDate: e.target.value })} className={inputCls} />
            </InputField>
            <InputField label="Posted Date">
              <input type="date" required value={form.postedDate} onChange={(e) => setForm({ ...form, postedDate: e.target.value })} className={inputCls} />
            </InputField>
            <InputField label={`Paid Amount (${currency})`}>
              <input type="number" step="0.01" min={0} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className={`${inputCls} font-mono`} />
            </InputField>
            <InputField label="Adjustment / Write-Off">
              <input type="number" step="0.01" min={0} value={form.adjustmentAmount} onChange={(e) => setForm({ ...form, adjustmentAmount: e.target.value })} className={`${inputCls} font-mono`} />
            </InputField>
          </div>
          <InputField label="Posted By">
            <select value={form.postedByName} onChange={(e) => setForm({ ...form, postedByName: e.target.value })} className={inputCls}>
              <option value="">Select staff...</option>
              {employees.map((e) => (
                <option key={e.id} value={e.fullName}>
                  {e.fullName}
                </option>
              ))}
            </select>
          </InputField>
          <InputField label="Notes">
            <textarea rows={2} maxLength={400} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputCls} />
          </InputField>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button type="button" onClick={() => setOpen(false)} className={btnSecondaryCls}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={btnPrimaryCls}>
              {saving ? 'Saving...' : 'Save Payment'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
