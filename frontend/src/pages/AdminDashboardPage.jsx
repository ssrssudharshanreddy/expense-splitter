import {
  FolderKanban,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  Terminal,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Alert from '../components/Alert';
import EmptyState from '../components/EmptyState';
import { useAuth } from '../context/AuthContext';
import {
  extractApiError,
  getAdminLogs,
  getAdminStats,
  getAdminUsers,
  updateUserStatus,
} from '../lib/api';
import { getId, ROLE_BADGE_STYLES, USER_STATUS_BADGE_STYLES } from '../lib/format';

const STATUS_TABS = [
  { key: 'all', label: 'All' },
  { key: 'active', label: 'Active' },
  { key: 'suspended', label: 'Suspended' },
];

function formatJoinedDate(dateValue) {
  if (!dateValue) return '—';
  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatLogTimestamp(ts) {
  if (!ts) return '';
  const date = new Date(ts);
  if (Number.isNaN(date.getTime())) return String(ts);
  return date.toISOString().replace('T', ' ').slice(0, 19);
}

function getLogSearchText(entry) {
  if (!entry) return '';
  if (typeof entry === 'string') return entry;
  if (entry.raw) return String(entry.raw);
  return [
    entry.timestamp,
    entry.statusCode,
    entry.method,
    entry.path,
    entry.userId,
    entry.name,
    entry.message,
  ]
    .filter((v) => v !== null && v !== undefined)
    .join(' ');
}

function statusCodeClass(code) {
  const num = Number(code);
  if (num >= 500) return 'bg-red-500/20 text-red-300 border-red-500/30';
  if (num >= 400) return 'bg-amber-500/20 text-amber-300 border-amber-500/30';
  return 'bg-slate-700 text-slate-200 border-slate-600';
}

export default function AdminDashboardPage() {
  const { user: currentUser } = useAuth();
  const currentUserId = getId(currentUser);

  const [stats, setStats] = useState(null);
  const [users, setUsers] = useState([]);
  const [logs, setLogs] = useState({ entries: [], total: 0 });

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [logsLoading, setLogsLoading] = useState(false);
  const [updatingUserId, setUpdatingUserId] = useState('');

  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');

  const [userSearch, setUserSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [logSearch, setLogSearch] = useState('');

  const fetchAll = useCallback(async ({ isRefresh = false } = {}) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const [nextStats, nextUsers, nextLogs] = await Promise.all([
        getAdminStats(),
        getAdminUsers(),
        getAdminLogs(),
      ]);
      setStats(nextStats);
      setUsers(Array.isArray(nextUsers) ? nextUsers : []);
      setLogs({
        entries: Array.isArray(nextLogs?.entries) ? nextLogs.entries : [],
        total: Number(nextLogs?.total) || 0,
      });
    } catch (err) {
      setError(extractApiError(err, 'Failed to load admin dashboard data'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const handleReloadLogs = async () => {
    setLogsLoading(true);
    setError(null);
    try {
      const nextLogs = await getAdminLogs();
      setLogs({
        entries: Array.isArray(nextLogs?.entries) ? nextLogs.entries : [],
        total: Number(nextLogs?.total) || 0,
      });
    } catch (err) {
      setError(extractApiError(err, 'Failed to reload system logs'));
    } finally {
      setLogsLoading(false);
    }
  };

  const handleToggleStatus = async (targetUser) => {
    const targetId = getId(targetUser);
    if (!targetId || targetId === currentUserId) return;

    const prevStatus = targetUser.status || 'active';
    const nextStatus = prevStatus === 'active' ? 'suspended' : 'active';

    setUpdatingUserId(targetId);
    setError(null);
    setNotice('');
    try {
      const updated = await updateUserStatus(targetId, nextStatus);
      setUsers((prev) =>
        prev.map((u) => (getId(u) === targetId ? { ...u, ...updated } : u))
      );
      if (prevStatus !== nextStatus) {
        setStats((prev) => {
          if (!prev) return prev;
          const delta = nextStatus === 'suspended' ? -1 : 1;
          return {
            ...prev,
            activeUsers: Math.max(0, (Number(prev.activeUsers) || 0) + delta),
            suspendedUsers: Math.max(0, (Number(prev.suspendedUsers) || 0) - delta),
          };
        });
      }
      setNotice(
        `${targetUser.name}'s account has been ${
          nextStatus === 'suspended' ? 'suspended' : 'reactivated'
        }.`
      );
    } catch (err) {
      setError(extractApiError(err, 'Failed to update user account status'));
    } finally {
      setUpdatingUserId('');
    }
  };

  const userCounts = useMemo(() => {
    let active = 0;
    let suspended = 0;
    for (const u of users) {
      if ((u.status || 'active') === 'suspended') suspended += 1;
      else active += 1;
    }
    return { all: users.length, active, suspended };
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users.filter((u) => {
      const status = u.status || 'active';
      if (statusFilter !== 'all' && status !== statusFilter) return false;
      if (!q) return true;
      return (
        String(u.name || '').toLowerCase().includes(q) ||
        String(u.email || '').toLowerCase().includes(q)
      );
    });
  }, [users, userSearch, statusFilter]);

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    if (!q) return logs.entries;
    return logs.entries.filter((entry) =>
      getLogSearchText(entry).toLowerCase().includes(q)
    );
  }, [logs.entries, logSearch]);

  const kpiCards = [
    {
      label: 'Total Users',
      value: stats?.totalUsers,
      Icon: Users,
      accent: 'bg-indigo-50 text-indigo-600 border-indigo-100',
    },
    {
      label: 'Active Users',
      value: stats?.activeUsers,
      Icon: UserCheck,
      accent: 'bg-emerald-50 text-emerald-600 border-emerald-100',
    },
    {
      label: 'Suspended Users',
      value: stats?.suspendedUsers,
      Icon: UserX,
      accent: 'bg-red-50 text-red-600 border-red-100',
    },
    {
      label: 'Total Groups',
      value: stats?.totalGroups,
      Icon: FolderKanban,
      accent: 'bg-purple-50 text-purple-600 border-purple-100',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-purple-600 text-white shadow-sm">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Platform Admin Dashboard
            </h1>
          </div>
          <div className="inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-800">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            <span>
              Privacy-First Mode — Platform health &amp; account management only. Private group
              finances are hidden.
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => fetchAll({ isRefresh: true })}
          disabled={loading || refreshing}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-60 transition-colors"
        >
          <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
          Refresh All
        </button>
      </div>

      {error && <Alert variant="error" message={error.message} details={error.details} />}
      {notice && <Alert variant="success" message={notice} />}

      {/* Section 1: Platform Health KPI Cards */}
      <section aria-label="Platform health metrics">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {kpiCards.map(({ label, value, Icon, accent }) => (
            <div
              key={label}
              className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {label}
                </p>
                <p className="mt-1.5 text-3xl font-bold tracking-tight text-slate-900">
                  {loading ? '—' : value ?? 0}
                </p>
              </div>
              <span
                className={`flex h-11 w-11 items-center justify-center rounded-xl border ${accent}`}
              >
                <Icon className="h-5 w-5" />
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Section 2: User Account Management */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">User Account Management</h2>
            <p className="text-xs text-slate-500">
              Manage platform accounts and suspend or reactivate access immediately.
            </p>
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search name or email..."
                className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 sm:w-60"
              />
            </div>

            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
              {STATUS_TABS.map((tab) => {
                const active = statusFilter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setStatusFilter(tab.key)}
                    className={`rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-white text-indigo-700 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label} ({userCounts[tab.key]})
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {loading ? (
          <EmptyState loading title="Loading users..." />
        ) : filteredUsers.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Users}
              title="No matching users"
              description="Try clearing the search query or switching the status filter."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3">Name</th>
                  <th className="px-5 py-3">Email</th>
                  <th className="px-5 py-3">Role</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Joined Date</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {filteredUsers.map((account) => {
                  const id = getId(account);
                  const isSelf = id === currentUserId;
                  const status = account.status || 'active';
                  const isSuspended = status === 'suspended';
                  const isBusy = updatingUserId === id;

                  return (
                    <tr key={id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="whitespace-nowrap px-5 py-3.5 font-medium text-slate-900">
                        {account.name}
                        {isSelf && (
                          <span className="ml-2 rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-500">
                            You
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 text-slate-600">
                        {account.email}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5">
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                            ROLE_BADGE_STYLES[account.role] ||
                            'bg-slate-100 text-slate-700 border-slate-200'
                          }`}
                        >
                          {account.role}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5">
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                            USER_STATUS_BADGE_STYLES[status] ||
                            'bg-slate-100 text-slate-700 border-slate-200'
                          }`}
                        >
                          {status}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 text-slate-500">
                        {formatJoinedDate(account.createdAt)}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 text-right">
                        <button
                          type="button"
                          disabled={isSelf || isBusy}
                          onClick={() => handleToggleStatus(account)}
                          title={
                            isSelf
                              ? 'You cannot suspend your own account'
                              : isSuspended
                              ? 'Reactivate account'
                              : 'Suspend account'
                          }
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                            isSuspended
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                              : 'border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                          }`}
                        >
                          {isBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                          {isSuspended ? 'Reactivate' : 'Suspend'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Section 3: System Error Logs Viewer */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-slate-100">
              <Terminal className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900">System Error Logs</h2>
              <p className="text-xs text-slate-500">
                Showing {filteredLogs.length} of {logs.entries.length} recent entries ({logs.total}{' '}
                total recorded).
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                placeholder="Filter by keyword or status (403, 500)..."
                className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 sm:w-72"
              />
            </div>

            <button
              type="button"
              onClick={handleReloadLogs}
              disabled={loading || logsLoading}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 transition-colors"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${logsLoading ? 'animate-spin' : ''}`} />
              Reload Logs
            </button>
          </div>
        </div>

        <div className="p-5">
          {loading ? (
            <EmptyState loading title="Loading error logs..." />
          ) : (
            <div className="max-h-96 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950 p-4 font-mono text-xs text-slate-200">
              {logs.entries.length === 0 ? (
                <p className="py-8 text-center text-slate-400">No error logs recorded.</p>
              ) : filteredLogs.length === 0 ? (
                <p className="py-8 text-center text-slate-400">
                  No log entries match &quot;{logSearch}&quot;.
                </p>
              ) : (
                <ul className="space-y-2">
                  {filteredLogs.map((entry, idx) => {
                    if (entry?.raw || typeof entry === 'string') {
                      return (
                        <li
                          key={idx}
                          className="rounded-lg border border-slate-800/80 bg-slate-900/70 px-3 py-2 break-all text-slate-200"
                        >
                          {entry.raw || entry}
                        </li>
                      );
                    }

                    return (
                      <li
                        key={idx}
                        className="rounded-lg border border-slate-800/80 bg-slate-900/70 px-3 py-2"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-slate-400">
                            {formatLogTimestamp(entry.timestamp)}
                          </span>
                          {entry.statusCode && (
                            <span
                              className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${statusCodeClass(
                                entry.statusCode
                              )}`}
                            >
                              {entry.statusCode}
                            </span>
                          )}
                          {entry.method && (
                            <span className="font-semibold text-sky-300">{entry.method}</span>
                          )}
                          {entry.path && (
                            <span className="break-all text-slate-200">{entry.path}</span>
                          )}
                          <span className="text-slate-500">
                            user={entry.userId || 'anonymous'}
                          </span>
                        </div>
                        {entry.message && (
                          <div className="mt-1 break-words text-slate-300">{entry.message}</div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
