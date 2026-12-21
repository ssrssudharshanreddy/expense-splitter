import {
  AlertCircle,
  ArrowLeft,
  FileSpreadsheet,
  Loader2,
  Receipt,
  Scale,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api, { extractApiError, getId } from './api';
import { useAuth } from './AuthContext';
import BalancesTab from './BalancesTab';
import CsvPanel from './CsvPanel';
import ExpensesTab from './ExpensesTab';
import MembersTab from './MembersTab';

export default function GroupDetailPage() {
  const { id: groupId } = useParams();
  const { user } = useAuth();

  const [group, setGroup] = useState(null);
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeTab, setActiveTab] = useState('expenses');
  const [refreshTick, setRefreshTick] = useState(0);

  const canManageGroup =
    Boolean(group) &&
    (user?.role === 'admin' || getId(group.owner) === getId(user));

  const fetchGroupAndMembers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [groupRes, membersRes] = await Promise.all([
        api.get(`/groups/${groupId}`),
        api.get(`/groups/${groupId}/members`),
      ]);
      setGroup(groupRes.data.data);
      setMembers(membersRes.data.data || []);
    } catch (err) {
      setError(extractApiError(err, 'Failed to load group details'));
    } finally {
      setLoading(false);
    }
  }, [groupId]);

  useEffect(() => {
    fetchGroupAndMembers();
  }, [fetchGroupAndMembers]);

  const bumpRefresh = useCallback(() => {
    setRefreshTick((t) => t + 1);
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-sm text-slate-500">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-indigo-600" />
        Loading group...
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-4">
        <Link
          to="/groups"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-indigo-600"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to groups
        </Link>
        <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error.message}</span>
        </div>
      </div>
    );
  }

  const tabs = [
    { id: 'expenses', label: 'Expenses', icon: Receipt },
    { id: 'balances', label: 'Balances & Settlements', icon: Scale },
    { id: 'members', label: `Members (${members.length})`, icon: Users },
  ];
  if (canManageGroup) {
    tabs.push({ id: 'csv', label: 'CSV Import / Export', icon: FileSpreadsheet });
  }

  const ownerName = typeof group.owner === 'object' ? group.owner?.name : 'Owner';

  return (
    <div className="space-y-5">
      <div>
        <Link
          to="/groups"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-indigo-600"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          All Groups
        </Link>
        <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              {group.name}
            </h1>
            <p className="mt-0.5 text-sm text-slate-500">
              {group.description || 'Shared group expense ledger'} · Owner: {ownerName}
            </p>
          </div>
          {canManageGroup && (
            <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 border border-indigo-100">
              Manager Access
            </span>
          )}
        </div>
      </div>

      <div className="flex gap-1 overflow-x-auto border-b border-slate-200 pb-px">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex shrink-0 items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors ${
                active
                  ? 'border-indigo-600 text-indigo-600'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {activeTab === 'expenses' && (
        <ExpensesTab
          groupId={groupId}
          group={group}
          members={members}
          canManageGroup={canManageGroup}
          refreshTick={refreshTick}
          onDataChange={bumpRefresh}
        />
      )}

      {activeTab === 'balances' && (
        <BalancesTab
          groupId={groupId}
          members={members}
          canManageGroup={canManageGroup}
          refreshTick={refreshTick}
          onDataChange={bumpRefresh}
        />
      )}

      {activeTab === 'members' && (
        <MembersTab
          groupId={groupId}
          group={group}
          members={members}
          canManageGroup={canManageGroup}
          onMembersChange={async () => {
            await fetchGroupAndMembers();
            bumpRefresh();
          }}
        />
      )}

      {activeTab === 'csv' && canManageGroup && (
        <CsvPanel groupId={groupId} onImported={bumpRefresh} />
      )}
    </div>
  );
}
