import { ArrowRight, Handshake, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import api, { extractApiError } from '../lib/api';
import { formatDateInput, formatINR, getId } from '../lib/format';
import Alert from './Alert';
import EmptyState from './EmptyState';
import SettleUpModal from './SettleUpModal';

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
  const [modalState, setModalState] = useState({ open: false, prefill: null });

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

  const handleDelete = async (s) => {
    if (!window.confirm('Delete this settlement record?')) return;
    try {
      await api.delete(`/settlements/${getId(s)}`);
      await fetchData();
      onDataChange();
    } catch (err) {
      setError(extractApiError(err, 'Failed to delete settlement'));
    }
  };

  if (loading) {
    return <EmptyState loading title="Calculating balances..." />;
  }

  const balances = balancesData?.balances || [];
  const suggestions = balancesData?.suggested_settlements || [];

  return (
    <div className="space-y-6">
      {error && <Alert variant="error" message={error.message} details={error.details} />}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Net Balances</h2>
          <p className="text-xs text-slate-500">
            Positive = owed money · Negative = owes money (computed in integer paise)
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalState({ open: true, prefill: null })}
          disabled={memberOptions.length < 2}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
        >
          <Handshake className="h-4 w-4" />
          Settle Up
        </button>
      </div>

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
                  net > 0 ? 'text-emerald-700' : net < 0 ? 'text-red-600' : 'text-slate-600';
                return (
                  <tr key={b.user_id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{b.name}</div>
                      <div className="text-xs text-slate-500">{b.email}</div>
                    </td>
                    <td className="px-4 py-3 text-right text-slate-700">{formatINR(b.total_paid)}</td>
                    <td className="px-4 py-3 text-right text-slate-700">{formatINR(b.total_owed)}</td>
                    <td className="px-4 py-3 text-right text-slate-700">{formatINR(b.settlements_sent)}</td>
                    <td className="px-4 py-3 text-right text-slate-700">{formatINR(b.settlements_received)}</td>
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

      <div className="space-y-3">
        <h3 className="text-base font-bold text-slate-900">Suggested Settlements</h3>
        {suggestions.length === 0 ? (
          <Alert variant="success" message="All settled up! Everyone’s net balance is ₹0.00." />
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
                  {(canManageGroup || s.from_user_id === currentUserId) && (
                    <button
                      type="button"
                      onClick={() => setModalState({ open: true, prefill: s })}
                      className="rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                    >
                      Settle
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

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
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {settlements.map((s) => {
                    const canDelete =
                      canManageGroup || getId(s.fromUser) === currentUserId;
                    return (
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
                        <td className="px-4 py-3 text-right">
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => handleDelete(s)}
                              title="Delete settlement"
                              className="rounded-lg p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {modalState.open && (
        <SettleUpModal
          groupId={groupId}
          memberOptions={memberOptions}
          currentUserId={currentUserId}
          canSettleForOthers={canManageGroup}
          prefill={modalState.prefill}
          onClose={() => setModalState({ open: false, prefill: null })}
          onSaved={async () => {
            setModalState({ open: false, prefill: null });
            await fetchData();
            onDataChange();
          }}
        />
      )}
    </div>
  );
}
