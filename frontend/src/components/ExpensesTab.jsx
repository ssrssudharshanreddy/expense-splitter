import {
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Loader2,
  Pencil,
  Plus,
  Receipt,
  Trash2,
} from 'lucide-react';
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import api, { extractApiError } from '../lib/api';
import {
  CATEGORY_BADGE_STYLES,
  formatDateInput,
  formatINR,
  getId,
} from '../lib/format';
import Alert from './Alert';
import EmptyState from './EmptyState';
import ExpenseFilters from './ExpenseFilters';
import ExpenseModal from './ExpenseModal';

export default function ExpensesTab({
  groupId,
  group,
  members,
  canManageGroup,
  refreshTick,
  onDataChange,
}) {
  const { user } = useAuth();
  const currentUserId = getId(user);
  const groupOwnerId = getId(group?.owner);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [category, setCategory] = useState('');
  const [payer, setPayer] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [sortBy, setSortBy] = useState('date');
  const [order, setOrder] = useState('desc');
  const [page, setPage] = useState(1);
  const limit = 10;

  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit, total: 0, totalPages: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [expandedId, setExpandedId] = useState(null);
  const [detailMap, setDetailMap] = useState({});
  const [detailLoadingId, setDetailLoadingId] = useState(null);
  const [shareError, setShareError] = useState(null);

  const [modalState, setModalState] = useState({ open: false, expenseId: null });

  const dateRangeInvalid = Boolean(startDate && endDate && startDate > endDate);

  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === debouncedSearch) return undefined;
    const timer = setTimeout(() => {
      setDebouncedSearch(trimmed);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput, debouncedSearch]);

  const memberOptions = useMemo(
    () =>
      members.map((m) => ({
        id: getId(m.user),
        name: m.user?.name || 'Member',
        email: m.user?.email || '',
      })),
    [members]
  );

  const fetchExpenses = useCallback(async () => {
    if (dateRangeInvalid) return;
    setLoading(true);
    setError(null);
    try {
      const params = { group: groupId, sortBy, order, page, limit };
      if (debouncedSearch) params.search = debouncedSearch;
      if (category) params.category = category;
      if (payer) params.payer = payer;
      if (startDate) params.startDate = startDate;
      if (endDate) params.endDate = endDate;

      const res = await api.get('/expenses', { params });
      setItems(res.data.data.items || []);
      setPagination(res.data.data.pagination || { page: 1, limit, total: 0, totalPages: 0 });
    } catch (err) {
      setError(extractApiError(err, 'Failed to load expenses'));
    } finally {
      setLoading(false);
    }
  }, [groupId, debouncedSearch, category, payer, startDate, endDate, sortBy, order, page, dateRangeInvalid]);

  useEffect(() => {
    fetchExpenses();
  }, [fetchExpenses, refreshTick]);

  const resetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setCategory('');
    setPayer('');
    setStartDate('');
    setEndDate('');
    setSortBy('date');
    setOrder('desc');
    setPage(1);
  };

  const canModifyExpense = (exp) =>
    canManageGroup ||
    getId(exp.createdBy) === currentUserId ||
    getId(exp.payer) === currentUserId;

  const canToggleShare = (detail, share) =>
    groupOwnerId === currentUserId ||
    getId(detail.payer) === currentUserId ||
    getId(share.user) === currentUserId;

  const toggleExpand = async (expenseId) => {
    setShareError(null);
    if (expandedId === expenseId) {
      setExpandedId(null);
      return;
    }
    setExpandedId(expenseId);
    setDetailLoadingId(expenseId);
    try {
      const res = await api.get(`/expenses/${expenseId}`);
      setDetailMap((prev) => ({ ...prev, [expenseId]: res.data.data }));
    } catch (err) {
      setShareError(extractApiError(err, 'Failed to load expense shares'));
    } finally {
      setDetailLoadingId(null);
    }
  };

  const handleToggleSettled = async (detail, share) => {
    setShareError(null);
    try {
      await api.patch(`/shares/${getId(share)}`, { isSettled: !share.isSettled });
      const res = await api.get(`/expenses/${getId(detail)}`);
      setDetailMap((prev) => ({ ...prev, [getId(detail)]: res.data.data }));
    } catch (err) {
      setShareError(extractApiError(err, 'Could not update settled status'));
    }
  };

  const handleDelete = async (exp) => {
    if (!window.confirm(`Delete expense "${exp.description || exp.title}"?`)) return;
    try {
      await api.delete(`/expenses/${getId(exp)}`);
      if (expandedId === getId(exp)) setExpandedId(null);
      await fetchExpenses();
      onDataChange();
    } catch (err) {
      setError(extractApiError(err, 'Failed to delete expense'));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Expenses Explorer</h2>
          <p className="text-xs text-slate-500">
            Server-side search, filters, sorting, and pagination via{' '}
            <code className="rounded bg-slate-100 px-1 py-0.5">GET /api/expenses</code>
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalState({ open: true, expenseId: null })}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" />
          Add Expense
        </button>
      </div>

      <ExpenseFilters
        searchInput={searchInput}
        onSearchChange={setSearchInput}
        category={category}
        onCategoryChange={(v) => { setCategory(v); setPage(1); }}
        payer={payer}
        onPayerChange={(v) => { setPayer(v); setPage(1); }}
        startDate={startDate}
        onStartDateChange={(v) => { setStartDate(v); setPage(1); }}
        endDate={endDate}
        onEndDateChange={(v) => { setEndDate(v); setPage(1); }}
        sortBy={sortBy}
        onSortByChange={(v) => { setSortBy(v); setPage(1); }}
        order={order}
        onOrderChange={(v) => { setOrder(v); setPage(1); }}
        memberOptions={memberOptions}
        dateRangeInvalid={dateRangeInvalid}
        onReset={resetFilters}
      />

      {error && <Alert variant="error" message={error.message} details={error.details} />}
      {shareError && <Alert variant="error" message={shareError.message} details={shareError.details} />}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {loading ? (
          <EmptyState loading title="Loading expenses..." />
        ) : items.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Receipt}
              title="No expenses found"
              description="Try clearing filters or add a new expense."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Description</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Paid By</th>
                  <th className="px-4 py-3">Split</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((exp) => {
                  const id = getId(exp);
                  const expanded = expandedId === id;
                  const detail = detailMap[id];
                  const editable = canModifyExpense(exp);

                  return (
                    <Fragment key={id}>
                      <tr className="hover:bg-slate-50/70">
                        <td className="whitespace-nowrap px-4 py-3 text-xs font-medium text-slate-600">
                          {formatDateInput(exp.expenseDate)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-900">
                            {exp.description || exp.title}
                          </div>
                          {exp.source === 'csv_import' && (
                            <span className="mt-0.5 inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-500">
                              CSV import
                            </span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-xs font-medium ${
                              CATEGORY_BADGE_STYLES[exp.category] || CATEGORY_BADGE_STYLES.Other
                            }`}
                          >
                            {exp.category}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-slate-700">
                          {exp.payer?.name || 'Member'}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-xs uppercase text-slate-500">
                          {exp.splitType}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right font-semibold text-slate-900">
                          {formatINR(exp.amount)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => toggleExpand(id)}
                              title="View shares"
                              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                            >
                              {expanded ? (
                                <ChevronUp className="h-4 w-4" />
                              ) : (
                                <ChevronDown className="h-4 w-4" />
                              )}
                            </button>
                            {editable && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setModalState({ open: true, expenseId: id })}
                                  title="Edit expense"
                                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                                >
                                  <Pencil className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDelete(exp)}
                                  title="Delete expense"
                                  className="rounded-lg p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>

                      {expanded && (
                        <tr className="bg-slate-50/70">
                          <td colSpan={7} className="px-6 py-3">
                            {detailLoadingId === id ? (
                              <div className="flex items-center gap-2 text-xs text-slate-500">
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                Loading shares...
                              </div>
                            ) : detail?.shares?.length ? (
                              <div className="space-y-1.5">
                                <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                                  Expense Shares ({detail.shares.length})
                                </div>
                                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                                  {detail.shares.map((share) => {
                                    const allowed = canToggleShare(detail, share);
                                    return (
                                      <div
                                        key={getId(share)}
                                        className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                                      >
                                        <div>
                                          <div className="font-semibold text-slate-800">
                                            {share.user?.name || 'Member'}
                                          </div>
                                          <div className="text-slate-500">
                                            {formatINR(share.shareAmount)}
                                          </div>
                                        </div>

                                        {allowed ? (
                                          <button
                                            type="button"
                                            onClick={() => handleToggleSettled(detail, share)}
                                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                                              share.isSettled
                                                ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                                                : 'bg-slate-100 text-slate-600 hover:bg-indigo-100 hover:text-indigo-700'
                                            }`}
                                          >
                                            <CheckCircle2 className="h-3 w-3" />
                                            {share.isSettled ? 'Settled' : 'Mark settled'}
                                          </button>
                                        ) : (
                                          <span
                                            className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                                              share.isSettled
                                                ? 'bg-emerald-50 text-emerald-700'
                                                : 'bg-slate-100 text-slate-500'
                                            }`}
                                          >
                                            {share.isSettled ? 'Settled' : 'Unsettled'}
                                          </span>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            ) : (
                              <div className="text-xs text-slate-500">No share breakdown found.</div>
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {pagination.total > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
            <span>
              Page <strong>{pagination.page}</strong> of{' '}
              <strong>{pagination.totalPages || 1}</strong> ({pagination.total} total)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Prev
              </button>
              <button
                type="button"
                disabled={page >= (pagination.totalPages || 1)}
                onClick={() => setPage((p) => p + 1)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {modalState.open && (
        <ExpenseModal
          groupId={groupId}
          expenseId={modalState.expenseId}
          memberOptions={memberOptions}
          currentUserId={currentUserId}
          onClose={() => setModalState({ open: false, expenseId: null })}
          onSaved={async (savedId) => {
            setModalState({ open: false, expenseId: null });
            if (savedId) {
              setDetailMap((prev) => {
                const next = { ...prev };
                delete next[savedId];
                return next;
              });
            }
            await fetchExpenses();
            onDataChange();
          }}
        />
      )}
    </div>
  );
}
