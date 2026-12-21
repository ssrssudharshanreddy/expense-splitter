import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import api, { extractApiError, formatDateInput, formatINR, getId } from './api';
import { useAuth } from './AuthContext';

const CATEGORIES = [
  'Food',
  'Transport',
  'Utilities',
  'Rent',
  'Entertainment',
  'Shopping',
  'Other',
];

const CATEGORY_BADGE = {
  Food: 'bg-orange-50 text-orange-700 border-orange-200',
  Transport: 'bg-sky-50 text-sky-700 border-sky-200',
  Utilities: 'bg-amber-50 text-amber-700 border-amber-200',
  Rent: 'bg-violet-50 text-violet-700 border-violet-200',
  Entertainment: 'bg-pink-50 text-pink-700 border-pink-200',
  Shopping: 'bg-teal-50 text-teal-700 border-teal-200',
  Other: 'bg-slate-100 text-slate-700 border-slate-200',
};

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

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

  // Filters & pagination state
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

  // Expandable shares detail
  const [expandedId, setExpandedId] = useState(null);
  const [detailMap, setDetailMap] = useState({});
  const [detailLoadingId, setDetailLoadingId] = useState(null);
  const [shareActionError, setShareActionError] = useState(null);

  // Add/Edit Expense modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingExpenseId, setEditingExpenseId] = useState(null);
  const [modalLoading, setModalLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState(null);
  const [form, setForm] = useState({
    description: '',
    amount: '',
    category: 'Food',
    splitType: 'equal',
    expenseDate: todayIso(),
    payer: currentUserId,
    participants: [],
    customShares: {},
  });

  const dateRangeInvalid = Boolean(startDate && endDate && startDate > endDate);

  // 300ms debounce for search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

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
    canManageGroup || getId(exp.createdBy) === currentUserId;

  const canToggleShare = (expenseDetail, share) =>
    user?.role === 'admin' ||
    groupOwnerId === currentUserId ||
    getId(expenseDetail.payer) === currentUserId ||
    getId(share.user) === currentUserId;

  const toggleExpand = async (expenseId) => {
    setShareActionError(null);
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
      setShareActionError(extractApiError(err, 'Failed to load expense shares').message);
    } finally {
      setDetailLoadingId(null);
    }
  };

  const handleToggleSettled = async (expenseDetail, share) => {
    setShareActionError(null);
    const shareId = getId(share);
    try {
      await api.patch(`/shares/${shareId}`, { isSettled: !share.isSettled });
      const res = await api.get(`/expenses/${getId(expenseDetail)}`);
      setDetailMap((prev) => ({ ...prev, [getId(expenseDetail)]: res.data.data }));
    } catch (err) {
      setShareActionError(extractApiError(err, 'Could not update settled status').message);
    }
  };

  const openAddModal = () => {
    const allIds = memberOptions.map((m) => m.id);
    const defaultCustom = {};
    allIds.forEach((id) => {
      defaultCustom[id] = '';
    });

    setEditingExpenseId(null);
    setFormError(null);
    setForm({
      description: '',
      amount: '',
      category: 'Food',
      splitType: 'equal',
      expenseDate: todayIso(),
      payer: memberOptions.some((m) => m.id === currentUserId)
        ? currentUserId
        : allIds[0] || '',
      participants: allIds,
      customShares: defaultCustom,
    });
    setModalOpen(true);
  };

  // Fetch full GET /api/expenses/:id so existing equal participants / custom shares pre-fill accurately
  const openEditModal = async (expense) => {
    const expId = getId(expense);
    setEditingExpenseId(expId);
    setFormError(null);
    setModalLoading(true);
    setModalOpen(true);

    try {
      const res = await api.get(`/expenses/${expId}`);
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
      setFormError(extractApiError(err, 'Failed to load expense details'));
    } finally {
      setModalLoading(false);
    }
  };

  const amountPaise = Math.round((Number(form.amount) || 0) * 100);
  const customSumPaise = useMemo(
    () =>
      memberOptions.reduce((sum, m) => {
        const val = Number(form.customShares[m.id] || 0);
        return sum + (Number.isFinite(val) ? Math.round(val * 100) : 0);
      }, 0),
    [memberOptions, form.customShares]
  );
  const remainingPaise = amountPaise - customSumPaise;
  const customBalanced =
    form.splitType !== 'custom' || (amountPaise > 0 && remainingPaise === 0);

  const toggleParticipant = (uid) => {
    setForm((prev) => {
      const exists = prev.participants.includes(uid);
      const next = exists
        ? prev.participants.filter((id) => id !== uid)
        : [...prev.participants, uid];
      return { ...prev, participants: next };
    });
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setFormError(null);

    if (form.splitType === 'equal' && form.participants.length === 0) {
      setFormError({ message: 'Select at least one participant for equal split', details: [] });
      return;
    }

    if (form.splitType === 'custom' && !customBalanced) {
      setFormError({
        message: 'Custom split amounts must equal the total expense amount',
        details: [],
      });
      return;
    }

    setSaving(true);
    try {
      const payload = {
        description: form.description.trim(),
        amount: Number(form.amount),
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
          shareAmount: Number(form.customShares[m.id] || 0),
        }));
      }

      if (editingExpenseId) {
        await api.put(`/expenses/${editingExpenseId}`, payload);
      } else {
        await api.post('/expenses', { ...payload, group: groupId });
      }

      setModalOpen(false);
      setDetailMap((prev) => {
        const next = { ...prev };
        if (editingExpenseId) delete next[editingExpenseId];
        return next;
      });
      await fetchExpenses();
      onDataChange();
    } catch (err) {
      setFormError(extractApiError(err, 'Could not save expense'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (exp) => {
    if (!window.confirm(`Delete expense "${exp.description || exp.title}"?`)) return;
    try {
      // 204 No Content — do not read res.data.data
      await api.delete(`/expenses/${getId(exp)}`);
      if (expandedId === getId(exp)) setExpandedId(null);
      await fetchExpenses();
      onDataChange();
    } catch (err) {
      setError(extractApiError(err, 'Failed to delete expense'));
    }
  };

  const equalPreviewPerPerson =
    form.splitType === 'equal' && form.participants.length > 0 && amountPaise > 0
      ? Math.floor(amountPaise / form.participants.length) / 100
      : 0;

  return (
    <div className="space-y-4">
      {/* Header & Add button */}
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
          onClick={openAddModal}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 transition-colors"
        >
          <Plus className="h-4 w-4" />
          Add Expense
        </button>
      </div>

      {/* Filter Bar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative sm:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search description or title..."
              className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
            />
          </div>

          <select
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
          >
            <option value="">All Categories</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={payer}
            onChange={(e) => {
              setPayer(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
          >
            <option value="">All Payers</option>
            {memberOptions.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>

          <input
            type="date"
            value={startDate}
            onChange={(e) => {
              setStartDate(e.target.value);
              setPage(1);
            }}
            title="Start date"
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
          />

          <input
            type="date"
            value={endDate}
            onChange={(e) => {
              setEndDate(e.target.value);
              setPage(1);
            }}
            title="End date"
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
          />

          <div className="flex gap-2">
            <select
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
            >
              <option value="date">Sort: Date</option>
              <option value="amount">Sort: Amount</option>
            </select>
            <select
              value={order}
              onChange={(e) => {
                setOrder(e.target.value);
                setPage(1);
              }}
              className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm outline-none focus:border-indigo-500"
            >
              <option value="desc">Desc</option>
              <option value="asc">Asc</option>
            </select>
          </div>

          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
        </div>

        {dateRangeInvalid && (
          <p className="mt-2 text-xs font-medium text-red-600">
            Start date cannot be after end date.
          </p>
        )}
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error.message}</span>
        </div>
      )}

      {shareActionError && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{shareActionError}</span>
        </div>
      )}

      {/* Expenses Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {loading ? (
          <div className="flex items-center justify-center py-12 text-sm text-slate-500">
            <Loader2 className="mr-2 h-5 w-5 animate-spin text-indigo-600" />
            Loading expenses...
          </div>
        ) : items.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500">
            No expenses match your filters.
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
                              CATEGORY_BADGE[exp.category] || CATEGORY_BADGE.Other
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
                                  onClick={() => openEditModal(exp)}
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

        {/* Pagination */}
        {pagination.total > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
            <span>
              Showing page <strong>{pagination.page}</strong> of{' '}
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

      {/* Add / Edit Expense Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">
                {editingExpenseId ? 'Edit Expense' : 'Add Expense'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {modalLoading ? (
              <div className="flex items-center justify-center py-10 text-sm text-slate-500">
                <Loader2 className="mr-2 h-5 w-5 animate-spin text-indigo-600" />
                Loading expense details...
              </div>
            ) : (
              <form onSubmit={handleSave} className="space-y-4">
                {formError && (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                    <div className="font-medium">{formError.message}</div>
                    {formError.details?.length > 0 && (
                      <ul className="mt-1 list-disc pl-5 text-xs">
                        {formError.details.map((d, i) => (
                          <li key={i}>
                            {d.field ? `${d.field}: ` : ''}
                            {d.message}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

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
                        ~{formatINR(equalPreviewPerPerson)} each ({form.participants.length} selected)
                      </span>
                    </div>
                    <div className="grid gap-1.5 sm:grid-cols-2">
                      {memberOptions.map((m) => (
                        <label
                          key={m.id}
                          className="flex cursor-pointer items-center gap-2 rounded-lg bg-white px-2.5 py-1.5 text-sm border border-slate-200"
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
                          : `${formatINR(remainingPaise / 100)} remaining`}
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
                    onClick={() => setModalOpen(false)}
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
                    {editingExpenseId ? 'Save Expense' : 'Add Expense'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
