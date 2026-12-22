import { Loader2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import api, { extractApiError } from '../lib/api';
import {
  CATEGORIES,
  computeEqualPreview,
  formatDateInput,
  formatINR,
  fromPaise,
  getId,
  todayIso,
  toPaise,
} from '../lib/format';
import Alert from './Alert';
import Modal from './Modal';

export default function ExpenseModal({
  groupId,
  expenseId,
  memberOptions,
  currentUserId,
  onClose,
  onSaved,
}) {
  const isEditing = Boolean(expenseId);
  const [loading, setLoading] = useState(isEditing);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const [form, setForm] = useState(() => {
    const allIds = memberOptions.map((m) => m.id);
    const customShares = {};
    allIds.forEach((id) => {
      customShares[id] = '';
    });
    return {
      description: '',
      amount: '',
      category: 'Food',
      splitType: 'equal',
      expenseDate: todayIso(),
      payer: memberOptions.some((m) => m.id === currentUserId)
        ? currentUserId
        : allIds[0] || '',
      participants: allIds,
      customShares,
    };
  });

  useEffect(() => {
    if (!isEditing) return;
    let active = true;

    async function loadExpense() {
      setLoading(true);
      setError(null);
      try {
        const res = await api.get(`/expenses/${expenseId}`);
        if (!active) return;
        const full = res.data.data;
        const existingShares = full.shares || [];
        const customShares = {};
        memberOptions.forEach((m) => {
          const match = existingShares.find((s) => getId(s.user) === m.id);
          customShares[m.id] = match ? String(match.shareAmount) : '0';
        });
        setForm({
          description: full.description || full.title || '',
          amount: String(full.amount ?? ''),
          category: full.category || 'Other',
          splitType: full.splitType || 'equal',
          expenseDate: formatDateInput(full.expenseDate) || todayIso(),
          payer: getId(full.payer),
          participants:
            existingShares.length > 0
              ? existingShares.map((s) => getId(s.user))
              : memberOptions.map((m) => m.id),
          customShares,
        });
      } catch (err) {
        if (active) setError(extractApiError(err, 'Failed to load expense details'));
      } finally {
        if (active) setLoading(false);
      }
    }

    loadExpense();
    return () => {
      active = false;
    };
  }, [isEditing, expenseId, memberOptions]);

  const amountPaise = toPaise(form.amount);
  const customSumPaise = useMemo(
    () =>
      memberOptions.reduce((sum, m) => sum + toPaise(form.customShares[m.id] || 0), 0),
    [memberOptions, form.customShares]
  );
  const remainingPaise = amountPaise - customSumPaise;
  const customBalanced =
    form.splitType !== 'custom' || (amountPaise > 0 && remainingPaise === 0);

  const equalPreview = computeEqualPreview(amountPaise, form.participants.length);

  const toggleParticipant = (uid) => {
    setForm((prev) => {
      const exists = prev.participants.includes(uid);
      return {
        ...prev,
        participants: exists
          ? prev.participants.filter((id) => id !== uid)
          : [...prev.participants, uid],
      };
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    if (form.splitType === 'equal' && form.participants.length === 0) {
      setError({ message: 'Select at least one participant for equal split', details: [] });
      return;
    }
    if (form.splitType === 'custom' && !customBalanced) {
      setError({ message: 'Custom shares must sum exactly to the expense amount', details: [] });
      return;
    }

    setSaving(true);
    try {
      const payload = {
        description: form.description.trim(),
        amount: fromPaise(amountPaise),
        category: form.category,
        splitType: form.splitType,
        expenseDate: form.expenseDate,
        payer: form.payer,
      };
      if (form.splitType === 'equal') {
        payload.participants = form.participants;
      } else {
        payload.shares = memberOptions.map((m) => ({
          user: m.id,
          shareAmount: fromPaise(toPaise(form.customShares[m.id] || 0)),
        }));
      }

      if (isEditing) {
        await api.put(`/expenses/${expenseId}`, payload);
      } else {
        await api.post('/expenses', { ...payload, group: groupId });
      }
      onSaved(expenseId);
    } catch (err) {
      setError(extractApiError(err, 'Could not save expense'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={isEditing ? 'Edit Expense' : 'Add Expense'}
      onClose={onClose}
      maxWidth="max-w-lg"
    >
      {loading ? (
        <div className="flex items-center justify-center py-10 text-sm text-slate-500">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-indigo-600" />
          Loading expense details...
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && <Alert variant="error" message={error.message} details={error.details} />}

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Description
            </label>
            <input
              type="text"
              required
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Swiggy weekend dinner"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-indigo-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Amount (₹)
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                placeholder="100.00"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Date
              </label>
              <input
                type="date"
                required
                value={form.expenseDate}
                onChange={(e) => setForm({ ...form, expenseDate: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Category
              </label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Paid By
              </label>
              <select
                value={form.payer}
                onChange={(e) => setForm({ ...form, payer: e.target.value })}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
              >
                {memberOptions.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Split Type
            </label>
            <div className="grid grid-cols-2 gap-2">
              {['equal', 'custom'].map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setForm({ ...form, splitType: mode })}
                  className={`rounded-xl border px-3 py-2 text-sm font-semibold capitalize transition-colors ${
                    form.splitType === mode
                      ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {mode} split
                </button>
              ))}
            </div>
          </div>

          {form.splitType === 'equal' ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700">Participants</span>
                <span className="text-slate-500">
                  {formatINR(equalPreview.base)} each
                  {equalPreview.remainder > 0 ? ` (+1p × ${equalPreview.remainder})` : ''}
                </span>
              </div>
              <div className="grid gap-1.5 sm:grid-cols-2">
                {memberOptions.map((m) => (
                  <label
                    key={m.id}
                    className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm"
                  >
                    <input
                      type="checkbox"
                      checked={form.participants.includes(m.id)}
                      onChange={() => toggleParticipant(m.id)}
                      className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="truncate">{m.name}</span>
                  </label>
                ))}
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700">Custom Shares</span>
                <span
                  className={`font-semibold ${
                    customBalanced ? 'text-emerald-700' : 'text-red-600'
                  }`}
                >
                  {amountPaise <= 0
                    ? 'Enter amount above'
                    : remainingPaise === 0
                    ? '₹0.00 remaining (Balanced)'
                    : `${formatINR(fromPaise(remainingPaise))} remaining`}
                </span>
              </div>
              <div className="space-y-2">
                {memberOptions.map((m) => (
                  <div key={m.id} className="flex items-center justify-between gap-3">
                    <span className="truncate text-sm text-slate-700">{m.name}</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={form.customShares[m.id] ?? ''}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          customShares: { ...prev.customShares, [m.id]: e.target.value },
                        }))
                      }
                      placeholder="0.00"
                      className="w-28 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-right text-sm outline-none focus:border-indigo-500"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !customBalanced}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {isEditing ? 'Save Expense' : 'Add Expense'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
