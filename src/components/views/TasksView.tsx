import React, { useMemo, useState } from 'react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { CheckCircle2, Circle, Plus, Trash2 } from 'lucide-react';
import { useCrm } from '../../context/CrmContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { formatShortDate, generateDocId, humanizeLabel, sanitizeStr, todayISO } from '../../lib/validators';
import type { OfficeTask, TaskCategory, TaskPriority, TaskStatus } from '../../types/crm';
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

export function TasksView() {
  const { user, employees, practices, tasks, loadingData, showToast } = useCrm();
  const [filter, setFilter] = useState<'all' | 'open' | 'done'>('open');
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    title: '',
    category: 'ar_followup' as TaskCategory,
    priority: 'medium' as TaskPriority,
    dueDate: todayISO(),
    assignedToName: '',
    practiceName: '',
    notes: '',
  });

  const filtered = useMemo(() => {
    const rank: Record<TaskPriority, number> = { urgent: 0, high: 1, medium: 2, low: 3 };
    return [...tasks]
      .filter((t) => {
        if (filter === 'open') return t.status !== 'done';
        if (filter === 'done') return t.status === 'done';
        return true;
      })
      .sort((a, b) => rank[a.priority] - rank[b.priority] || a.dueDate.localeCompare(b.dueDate));
  }, [tasks, filter]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const title = sanitizeStr(form.title, 160);
    if (title.length < 2) {
      showToast('Enter a task title.', 'error');
      return;
    }
    setSaving(true);
    try {
      await setDoc(doc(db, 'officeTasks', generateDocId('tsk')), {
        title,
        category: form.category,
        priority: form.priority,
        dueDate: form.dueDate,
        assignedToName: sanitizeStr(form.assignedToName, 120),
        practiceName: sanitizeStr(form.practiceName, 140),
        status: 'todo' as TaskStatus,
        notes: sanitizeStr(form.notes, 400),
        ownerId: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      showToast('Task added to shift queue.');
      setForm({ ...form, title: '', notes: '' });
      setOpen(false);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'officeTasks');
    } finally {
      setSaving(false);
    }
  };

  const toggleDone = async (task: OfficeTask) => {
    const next: TaskStatus = task.status === 'done' ? 'todo' : 'done';
    try {
      await updateDoc(doc(db, 'officeTasks', task.id), {
        status: next,
        updatedAt: serverTimestamp(),
      });
      showToast(next === 'done' ? 'Task completed.' : 'Task reopened.');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `officeTasks/${task.id}`);
    }
  };

  const handleDelete = async (task: OfficeTask) => {
    try {
      await deleteDoc(doc(db, 'officeTasks', task.id));
      showToast('Task removed.');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `officeTasks/${task.id}`);
    }
  };

  if (loadingData) return <TableSkeleton rows={5} cols={4} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Shift Tasks &amp; Follow-ups
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {tasks.filter((t) => t.status !== 'done').length} open · {tasks.filter((t) => t.priority === 'urgent' && t.status !== 'done').length} urgent
          </p>
        </div>
        <button type="button" onClick={() => setOpen(true)} className={btnPrimaryCls}>
          <Plus className="w-4 h-4" />
          Add Task
        </button>
      </div>

      {tasks.length > 0 && (
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
          {(['open', 'done', 'all'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                filter === f
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {f === 'open' ? 'Open Queue' : f === 'done' ? 'Completed' : 'All'}
            </button>
          ))}
        </div>
      )}

      {tasks.length === 0 ? (
        <EmptyState
          title="No shift tasks yet"
          description="Assign denial appeals, payer callbacks, unapplied ERA posting, and HR admin checklists to your team."
          actionLabel="Add First Task"
          onAction={() => setOpen(true)}
        />
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
          {filtered.map((task) => {
            const done = task.status === 'done';
            return (
              <div
                key={task.id}
                className="flex items-start justify-between gap-4 px-5 py-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => void toggleDone(task)}
                    className={`mt-0.5 shrink-0 transition-colors ${
                      done ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400 hover:text-teal-700'
                    }`}
                    aria-label={done ? 'Mark incomplete' : 'Mark complete'}
                  >
                    {done ? <CheckCircle2 className="w-5 h-5" /> : <Circle className="w-5 h-5" />}
                  </button>
                  <div className="min-w-0">
                    <p className={`text-sm font-medium ${done ? 'line-through text-slate-400' : 'text-slate-900 dark:text-slate-100'}`}>
                      {task.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span>{humanizeLabel(task.category)}</span>
                      <span aria-hidden="true">·</span>
                      <StatusText status={task.priority} />
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">Due {formatShortDate(task.dueDate)}</span>
                      {task.assignedToName && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{task.assignedToName}</span>
                        </>
                      )}
                      {task.practiceName && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{task.practiceName}</span>
                        </>
                      )}
                    </p>
                    {task.notes && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{task.notes}</p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDelete(task)}
                  className="p-1.5 text-slate-400 hover:text-rose-600 rounded-md shrink-0"
                  title="Delete task"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            );
          })}
          {filtered.length === 0 && (
            <div className="py-10 text-center text-sm text-slate-500">
              All caught up in this queue.
            </div>
          )}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Add Shift Task" maxWidthClass="max-w-md">
        <form onSubmit={handleCreate} className="space-y-4">
          <InputField label="Task Title" required>
            <input
              type="text"
              required
              maxLength={160}
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="Call Cigna regarding claim #CLM-4102..."
              className={inputCls}
            />
          </InputField>
          <div className="grid grid-cols-2 gap-4">
            <InputField label="Category">
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as TaskCategory })} className={inputCls}>
                <option value="ar_followup">AR Follow-up</option>
                <option value="eligibility">Eligibility</option>
                <option value="denial_appeal">Denial Appeal</option>
                <option value="payment_posting">Payment Posting</option>
                <option value="hr_admin">HR &amp; Admin</option>
              </select>
            </InputField>
            <InputField label="Priority">
              <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value as TaskPriority })} className={inputCls}>
                <option value="urgent">Urgent</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </InputField>
            <InputField label="Due Date">
              <input type="date" required value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} className={inputCls} />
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
          <InputField label="Practice / Clinic">
            <select value={form.practiceName} onChange={(e) => setForm({ ...form, practiceName: e.target.value })} className={inputCls}>
              <option value="">Internal Office</option>
              {practices.map((p) => (
                <option key={p.id} value={p.practiceName}>
                  {p.practiceName}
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
              {saving ? 'Adding...' : 'Add Task'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
