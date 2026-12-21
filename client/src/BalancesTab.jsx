import {
  AlertCircle,
  ArrowRight,
  Handshake,
  Loader2,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import api, { extractApiError, formatDateInput, formatINR, getId } from './api';
import { useAuth } from './AuthContext';

const PAYMENT_METHODS = ['upi', 'cash', 'bank_transfer', 'card', 'other'];

export default function BalancesTab({
  groupId,
  members,
  canManageGroup,
  refreshTick,
  onDataChange,
}) {
  const { user } = useAuth();
  const currentUserId = getId(user);

  const [balancesData, setBalancesData] = useState(null);
  const [settlements, setSettlements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Settle Up modal
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState(null);
  const [form, setForm] = useState({
    fromUser: '',
    toUser: '',
    amount: '',
    paymentMethod: 'upi',
    note: '',
  });

  const memberOptions = members.map((m) => ({
    id: getId(m.user),
    name: m.user?.name || 'Member',
  }));

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [balRes, setRes] = await Promise.all([
        api.get(`/groups/${groupId}/balances`),
        api.get(`/groups/${groupId}/settlements`),
      ]);
      setBalancesData(balRes.data.data);
      setSettlements(setRes.data.data || []);
    } catch (err) {
      setError(extractApiError(err, 'Failed to load balances'));
    } finally {
      setLoading(false);
    }
  }, [groupId]);

  useEffect(() => {
    fetchData();
  }, [fetchData, refreshTick]);

  const openSettleModal = (prefill = null) => {
    setFormError(null);
    const defaultFrom = prefill?.from_user_id || currentUserId || memberOptions[0]?.id || '';
    const defaultTo =
      prefill?.to_user_id ||
      memberOptions.find((m) => m.id !== defaultFrom)?.id ||
      '';
    setForm({
      fromUser: defaultFrom,
      toUser: defaultTo,
      amount: prefill?.amount ? String(prefill.amount) : '',
      paymentMethod: 'upi',
      note: prefill ? 'Settling suggested balance' : '',
    });
    setModalOpen(true);
  };

  const handleCreateSettlement = async (e) => {
    e.preventDefault();
    setFormError(null);
    if (form.fromUser === form.toUser) {
      setFormError({ message: 'From user and To user must be different', details: [] });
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
        note: form.note.trim() || null,
      });
      setModalOpen(false);
      await fetchData();
      onDataChange();
    } catch (err) {
      setFormError(extractApiError(err, 'Could not record settlement'));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSettlement = async (s) => {
    if (!window.confirm('Delete this settlement record?')) return;
    try {
      // 204 No Content — do not read res.data.data
      await api.delete(`/settlements/${getId(s)}`);
      await fetchData();
      onDataChange();
    } catch (err) {
      setError(extractApiError(err, 'Failed to delete settlement'));
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12 text-sm text-slate-500">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-indigo-600" />
        Calculating balances...
      </div>
    );
  }

  const balances = balancesData?.balances || [];
  const suggestions = balancesData?.suggested_settlements || [];

  return (
    <div className="space-y-6">
      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error.message}</span>
        </div>
      )}

      {/* Header + Settle Up */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Net Balances</h2>
          <p className="text-xs text-slate-500">
            Positive = owed money · Negative = owes money (computed in integer paise)
          </p>
        </div>
        <button
          type="button"
          onClick={() => openSettleModal()}
          disabled={memberOptions.length < 2}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50 transition-colors"
        >
          <Handshake className="h-4 w-4" />
          Settle Up
        </button>
      </div>

      {/* Balances Table (snake_case contract from GET /api/groups/:id/balances) */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Member</th>
                <th className="px-4 py-3 text-right">Paid</th>
                <th className="px-4 py-3 text-right">Owed</th>
                <th className="px-4 py-3 text-right">Sent</th>
                <th className="px-4 py-3 text-right">Received</th>
                <th className="px-4 py-3 text-right">Net Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {balances.map((b) => {
                const net = Number(b.net_balance) || 0;
                const netClass =
                  net > 0
                    ? 'text-emerald-700'
                    : net < 0
                    ? 'text-red-600'
                    : 'text-slate-600';
                return (
                  <tr key={b.user_id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{b.name}</div>
                      <div className="text-xs text-slate-500">{b.email}</div>
                    </td>
                    <td className="px-4 py-3 text-right text-slate-700">
                      {formatINR(b.total_paid)}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-700">
                      {formatINR(b.total_owed)}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-700">
                      {formatINR(b.settlements_sent)}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-700">
                      {formatINR(b.settlements_received)}
                    </td>
                    <td className={`px-4 py-3 text-right font-bold ${netClass}`}>
                      {net > 0 ? '+' : ''}
                      {formatINR(net)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Suggested Settlements */}
      <div className="space-y-3">
        <h3 className="text-base font-bold text-slate-900">Suggested Settlements</h3>
        {suggestions.length === 0 ? (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
            All settled up! Everyone’s net balance is ₹0.00.
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {suggestions.map((s, idx) => (
              <div
                key={idx}
                className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
              >
                <div className="flex items-center gap-2 text-sm">
                  <span className="font-semibold text-slate-900">{s.from_user_name}</span>
                  <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" />
                  <span className="font-semibold text-slate-900">{s.to_user_name}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-lg font-bold text-indigo-700">
                    {formatINR(s.amount)}
                  </span>
                  <button
                    type="button"
                    onClick={() => openSettleModal(s)}
                    className="rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                  >
                    Settle
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Settlement History */}
      <div className="space-y-3">
        <h3 className="text-base font-bold text-slate-900">Settlement History</h3>
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          {settlements.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">
              No settlements recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">From</th>
                    <th className="px-4 py-3">To</th>
                    <th className="px-4 py-3">Method</th>
                    <th className="px-4 py-3">Note</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    {canManageGroup && <th className="px-4 py-3 text-right">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {settlements.map((s) => (
                    <tr key={getId(s)} className="hover:bg-slate-50/70">
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">
                        {formatDateInput(s.settledAt)}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-800">
                        {s.fromUser?.name || 'Member'}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-800">
                        {s.toUser?.name || 'Member'}
                      </td>
                      <td className="px-4 py-3">
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium uppercase text-slate-600">
                          {s.paymentMethod}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-500">{s.note || '—'}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-semibold text-emerald-700">
                        {formatINR(s.amount)}
                      </td>
                      {canManageGroup && (
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleDeleteSettlement(s)}
                            title="Delete settlement"
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Settle Up Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">Record Settlement</h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {formError && (
              <div className="mb-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {formError.message}
              </div>
            )}

            <form onSubmit={handleCreateSettlement} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                  From (Payer)
                </label>
                <select
                  required
                  value={form.fromUser}
                  onChange={(e) => setForm({ ...form, fromUser: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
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

              {form.fromUser === form.toUser && (
                <p className="text-xs font-medium text-red-600">
                  Cannot settle a payment to the same user.
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || form.fromUser === form.toUser}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                  Record Settlement
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
