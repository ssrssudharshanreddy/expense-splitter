import { Loader2 } from 'lucide-react';
import { useState } from 'react';
import api, { extractApiError } from '../lib/api';
import { PAYMENT_METHODS } from '../lib/format';
import Alert from './Alert';
import Modal from './Modal';

export default function SettleUpModal({
  groupId,
  memberOptions,
  currentUserId,
  canSettleForOthers = false,
  prefill,
  onClose,
  onSaved,
}) {
  const defaultFrom = canSettleForOthers
    ? prefill?.from_user_id || currentUserId || memberOptions[0]?.id || ''
    : currentUserId;
  const defaultTo =
    (prefill?.to_user_id && prefill.to_user_id !== defaultFrom ? prefill.to_user_id : '') ||
    memberOptions.find((m) => m.id !== defaultFrom)?.id ||
    '';

  const [form, setForm] = useState({
    fromUser: defaultFrom,
    toUser: defaultTo,
    amount: prefill?.amount ? String(prefill.amount) : '',
    paymentMethod: 'upi',
    note: prefill ? 'Settling suggested balance' : '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const sameUser = Boolean(form.fromUser && form.fromUser === form.toUser);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    if (sameUser) {
      setError({ message: 'From user and To user must be different', details: [] });
      return;
    }

    setSaving(true);
    try {
      await api.post('/settlements', {
        group: groupId,
        fromUser: form.fromUser,
        toUser: form.toUser,
        amount: Number(form.amount),
        paymentMethod: form.paymentMethod,
        note: form.note.trim(),
      });
      onSaved();
    } catch (err) {
      setError(extractApiError(err, 'Could not record settlement'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title="Record Settlement" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <Alert variant="error" message={error.message} details={error.details} />}

        <div>
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
            From (Payer)
          </label>
          <select
            required
            disabled={!canSettleForOthers}
            value={form.fromUser}
            onChange={(e) => {
              const nextFrom = e.target.value;
              setForm((prev) => ({
                ...prev,
                fromUser: nextFrom,
                toUser:
                  prev.toUser === nextFrom
                    ? memberOptions.find((m) => m.id !== nextFrom)?.id || ''
                    : prev.toUser,
              }));
            }}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 disabled:bg-slate-100 disabled:text-slate-500"
          >
            {memberOptions.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
            To (Recipient)
          </label>
          <select
            required
            value={form.toUser}
            onChange={(e) => setForm({ ...form, toUser: e.target.value })}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
          >
            {memberOptions.map((m) => (
              <option key={m.id} value={m.id} disabled={m.id === form.fromUser}>
                {m.name}
                {m.id === form.fromUser ? ' (same user)' : ''}
              </option>
            ))}
          </select>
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
              placeholder="500.00"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Method
            </label>
            <select
              value={form.paymentMethod}
              onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
            >
              {PAYMENT_METHODS.map((pm) => (
                <option key={pm} value={pm}>
                  {pm}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
            Note (optional)
          </label>
          <input
            type="text"
            value={form.note}
            onChange={(e) => setForm({ ...form, note: e.target.value })}
            placeholder="Paid via UPI"
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
          />
        </div>

        {sameUser && (
          <p className="text-xs font-medium text-red-600">
            Cannot settle a payment to the same user.
          </p>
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
            disabled={saving || sameUser}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Record Settlement
          </button>
        </div>
      </form>
    </Modal>
  );
}
