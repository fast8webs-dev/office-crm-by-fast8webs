import React, { useEffect, useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Database, Save } from 'lucide-react';
import { useCrm } from '../../context/CrmContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { clampNum, sanitizeStr } from '../../lib/validators';
import type { CurrencyCode } from '../../types/crm';
import { btnPrimaryCls, btnSecondaryCls, inputCls, InputField } from '../ui/Primitives';

export function SettingsView({ onSeed, seeding }: { onSeed: () => Promise<void>; seeding: boolean }) {
  const { user, isAdmin, settings, showToast } = useCrm();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    officeName: 'DentOps RCM Office',
    officeLocation: '',
    defaultCurrency: 'USD' as CurrencyCode,
    payrollCurrency: 'PKR' as CurrencyCode,
    shiftStart: '17:00',
    shiftEnd: '02:00',
    lateGraceMinutes: '15',
    workingDaysPerMonth: '22',
  });

  useEffect(() => {
    if (settings) {
      setForm({
        officeName: settings.officeName || 'DentOps RCM Office',
        officeLocation: settings.officeLocation || '',
        defaultCurrency: settings.defaultCurrency || 'USD',
        payrollCurrency: settings.payrollCurrency || 'PKR',
        shiftStart: settings.shiftStart || '17:00',
        shiftEnd: settings.shiftEnd || '02:00',
        lateGraceMinutes: String(settings.lateGraceMinutes ?? 15),
        workingDaysPerMonth: String(settings.workingDaysPerMonth ?? 22),
      });
    }
  }, [settings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSaving(true);
    try {
      const payload = {
        officeName: sanitizeStr(form.officeName, 120) || 'DentOps RCM Office',
        officeLocation: sanitizeStr(form.officeLocation, 160),
        defaultCurrency: form.defaultCurrency,
        payrollCurrency: form.payrollCurrency,
        shiftStart: form.shiftStart,
        shiftEnd: form.shiftEnd,
        lateGraceMinutes: clampNum(form.lateGraceMinutes, 0, 180),
        workingDaysPerMonth: clampNum(form.workingDaysPerMonth, 1, 31),
        updatedAt: serverTimestamp(),
      };
      if (settings) {
        await updateDoc(doc(db, 'officeSettings', settings.id), payload);
      } else {
        await setDoc(doc(db, 'officeSettings', `office-${user.uid.slice(0, 12)}`), {
          ...payload,
          ownerId: user.uid,
          createdAt: serverTimestamp(),
        });
      }
      showToast('Office settings saved.');
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'officeSettings');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Office Settings
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          Configure shift hours, late grace period, currencies, and payroll working days
        </p>
      </div>

      <form onSubmit={handleSave} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <InputField label="Office / Company Name" required>
            <input
              type="text"
              required
              maxLength={120}
              value={form.officeName}
              onChange={(e) => setForm({ ...form, officeName: e.target.value })}
              className={inputCls}
            />
          </InputField>
          <InputField label="Office Location">
            <input
              type="text"
              maxLength={160}
              value={form.officeLocation}
              onChange={(e) => setForm({ ...form, officeLocation: e.target.value })}
              placeholder="Lahore Operations Center"
              className={inputCls}
            />
          </InputField>
          <InputField label="Dental Billing Currency">
            <select
              value={form.defaultCurrency}
              onChange={(e) => setForm({ ...form, defaultCurrency: e.target.value as CurrencyCode })}
              className={inputCls}
            >
              <option value="USD">USD ($)</option>
              <option value="PKR">PKR (Rs.)</option>
            </select>
          </InputField>
          <InputField label="Staff Payroll Currency">
            <select
              value={form.payrollCurrency}
              onChange={(e) => setForm({ ...form, payrollCurrency: e.target.value as CurrencyCode })}
              className={inputCls}
            >
              <option value="PKR">PKR (Rs.)</option>
              <option value="USD">USD ($)</option>
            </select>
          </InputField>
          <InputField label="Default Shift Start">
            <input
              type="time"
              value={form.shiftStart}
              onChange={(e) => setForm({ ...form, shiftStart: e.target.value })}
              className={`${inputCls} font-mono`}
            />
          </InputField>
          <InputField label="Default Shift End">
            <input
              type="time"
              value={form.shiftEnd}
              onChange={(e) => setForm({ ...form, shiftEnd: e.target.value })}
              className={`${inputCls} font-mono`}
            />
          </InputField>
          <InputField label="Late Grace Period (Minutes)">
            <input
              type="number"
              min={0}
              max={180}
              value={form.lateGraceMinutes}
              onChange={(e) => setForm({ ...form, lateGraceMinutes: e.target.value })}
              className={`${inputCls} font-mono tabular-nums`}
            />
          </InputField>
          <InputField label="Working Days per Month">
            <input
              type="number"
              min={1}
              max={31}
              value={form.workingDaysPerMonth}
              onChange={(e) => setForm({ ...form, workingDaysPerMonth: e.target.value })}
              className={`${inputCls} font-mono tabular-nums`}
            />
          </InputField>
        </div>

        <div className="flex justify-end pt-3 border-t border-slate-200 dark:border-slate-800">
          <button type="submit" disabled={saving} className={btnPrimaryCls}>
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>

      {/* Account & Sample Data */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Account Access
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Signed in as <span className="font-mono text-slate-700 dark:text-slate-300">{user?.email}</span> · {isAdmin ? 'Administrator' : 'Office Manager'}
            </p>
          </div>
          <button type="button" onClick={() => void onSeed()} disabled={seeding} className={btnSecondaryCls}>
            <Database className="w-4 h-4" />
            {seeding ? 'Loading...' : 'Load Sample Office Data'}
          </button>
        </div>
      </div>
    </div>
  );
}
