import { AlertCircle, Loader2, Shield, Trash2, UserPlus } from 'lucide-react';
import { useEffect, useState } from 'react';
import api, { extractApiError, getId } from './api';
import { useAuth } from './AuthContext';

export default function MembersTab({
  groupId,
  group,
  members,
  canManageGroup,
  onMembersChange,
}) {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const groupOwnerId = getId(group?.owner);

  const [allUsers, setAllUsers] = useState([]);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [memberRole, setMemberRole] = useState('member');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    if (!isAdmin) return;
    api
      .get('/users')
      .then((res) => setAllUsers(res.data.data || []))
      .catch(() => setAllUsers([]));
  }, [isAdmin]);

  const memberIdSet = new Set(members.map((m) => getId(m.user)));
  const availableUsers = allUsers.filter((u) => !memberIdSet.has(getId(u)));

  const handleAddMember = async (e) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg('');
    setSubmitting(true);
    try {
      await api.post(`/groups/${groupId}/members`, {
        user: selectedUserId.trim(),
        memberRole,
      });
      setSelectedUserId('');
      setMemberRole('member');
      setSuccessMsg('Member added to group.');
      await onMembersChange();
    } catch (err) {
      setError(extractApiError(err, 'Failed to add member'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemove = async (member) => {
    const uid = getId(member.user);
    if (!window.confirm(`Remove ${member.user?.name || 'this member'} from the group?`)) {
      return;
    }
    setError(null);
    setSuccessMsg('');
    try {
      // 204 No Content — do not read res.data.data
      await api.delete(`/groups/${groupId}/members/${uid}`);
      setSuccessMsg('Member removed.');
      await onMembersChange();
    } catch (err) {
      setError(extractApiError(err, 'Failed to remove member'));
    }
  };

  return (
    <div className="space-y-5">
      {canManageGroup && (
        <form
          onSubmit={handleAddMember}
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4"
        >
          <div>
            <h2 className="text-base font-bold text-slate-900">Add Member</h2>
            <p className="text-xs text-slate-500">
              {isAdmin
                ? 'Select a registered user to add to this group.'
                : 'Paste the user’s 24-character ObjectId (they can copy it using "Copy ID" in the top bar).'}
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              {isAdmin ? (
                <select
                  required
                  value={selectedUserId}
                  onChange={(e) => setSelectedUserId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-indigo-500"
                >
                  <option value="">Choose a user...</option>
                  {availableUsers.map((u) => (
                    <option key={getId(u)} value={getId(u)}>
                      {u.name} ({u.email}) — {u.role}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  required
                  value={selectedUserId}
                  onChange={(e) => setSelectedUserId(e.target.value)}
                  placeholder="64f1c2... (User ObjectId)"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-mono outline-none focus:border-indigo-500"
                />
              )}
            </div>

            <div className="flex gap-2">
              <select
                value={memberRole}
                onChange={(e) => setMemberRole(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-indigo-500"
              >
                <option value="member">member</option>
                <option value="group_owner">group_owner</option>
              </select>

              <button
                type="submit"
                disabled={submitting || !selectedUserId.trim()}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <UserPlus className="h-4 w-4" />
                )}
                Add
              </button>
            </div>
          </div>
        </form>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error.message}</span>
        </div>
      )}

      {successMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
          {successMsg}
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Member</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Group Role</th>
                <th className="px-4 py-3">User ID</th>
                {canManageGroup && <th className="px-4 py-3 text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {members.map((m) => {
                const uid = getId(m.user);
                const isGroupOwner = uid === groupOwnerId;

                return (
                  <tr key={getId(m)} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      <div className="flex items-center gap-2">
                        <span>{m.user?.name || 'Member'}</span>
                        {isGroupOwner && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 border border-indigo-200">
                            <Shield className="h-3 w-3" />
                            Owner
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{m.user?.email}</td>
                    <td className="px-4 py-3">
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                        {m.memberRole}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-400">{uid}</td>
                    {canManageGroup && (
                      <td className="px-4 py-3 text-right">
                        {!isGroupOwner && (
                          <button
                            type="button"
                            onClick={() => handleRemove(m)}
                            title="Remove member"
                            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Remove
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
