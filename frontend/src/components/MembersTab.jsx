import { ArrowLeftRight, Loader2, Shield, Trash2, UserPlus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import api, { extractApiError } from '../lib/api';
import { getId } from '../lib/format';
import Alert from './Alert';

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

  const handleInviteMember = async (e) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg('');
    setSubmitting(true);
    try {
      await api.post(`/groups/${groupId}/invitations`, {
        user: selectedUserId.trim(),
      });
      setSelectedUserId('');
      setSuccessMsg('Invitation sent (status: pending).');
      await onMembersChange();
    } catch (err) {
      setError(extractApiError(err, 'Failed to send invitation'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemove = async (member) => {
    const uid = getId(member.user);
    if (!window.confirm(`Remove ${member.user?.name || 'this member'} from the group?`)) return;
    setError(null);
    setSuccessMsg('');
    try {
      await api.delete(`/groups/${groupId}/memberships/${uid}`);
      setSuccessMsg(member.status === 'pending' ? 'Invitation cancelled.' : 'Member removed.');
      await onMembersChange();
    } catch (err) {
      setError(extractApiError(err, 'Failed to remove member'));
    }
  };

  const handleTransferOwnership = async (member) => {
    const uid = getId(member.user);
    if (!window.confirm(`Transfer group ownership to ${member.user?.name}? You will become a regular member.`)) {
      return;
    }
    setError(null);
    setSuccessMsg('');
    try {
      await api.patch(`/groups/${groupId}/transfer-ownership`, { newOwnerId: uid });
      setSuccessMsg(`Ownership transferred to ${member.user?.name}.`);
      await onMembersChange();
    } catch (err) {
      setError(extractApiError(err, 'Failed to transfer ownership'));
    }
  };

  return (
    <div className="space-y-5">
      {canManageGroup && (
        <form
          onSubmit={handleInviteMember}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
        >
          <div>
            <h2 className="text-base font-bold text-slate-900">Invite Member</h2>
            <p className="text-xs text-slate-500">
              {isAdmin
                ? 'Select a user to send a pending group invitation.'
                : 'Paste the user’s 24-character ObjectId to send a pending invitation (they can use "Copy ID" in the top bar).'}
            </p>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="flex-1">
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
                      {u.name} ({u.email})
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
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 font-mono text-sm outline-none focus:border-indigo-500"
                />
              )}
            </div>

            <button
              type="submit"
              disabled={submitting || !selectedUserId.trim()}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <UserPlus className="h-4 w-4" />
              )}
              Send Invite
            </button>
          </div>
        </form>
      )}

      {error && <Alert variant="error" message={error.message} details={error.details} />}
      {successMsg && <Alert variant="success" message={successMsg} />}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Member</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Group Role</th>
                <th className="px-4 py-3">Status</th>
                {canManageGroup && <th className="px-4 py-3 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {members.map((m) => {
                const uid = getId(m.user);
                const isGroupOwner = uid === groupOwnerId;
                const isPending = m.status === 'pending';

                return (
                  <tr key={getId(m)} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      <div className="flex items-center gap-2">
                        <span>{m.user?.name || 'Member'}</span>
                        {isGroupOwner && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                            <Shield className="h-3 w-3" />
                            Owner
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{m.user?.email}</td>
                    <td className="px-4 py-3">
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                        {m.role}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          isPending
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {m.status}
                      </span>
                    </td>
                    {canManageGroup && (
                      <td className="px-4 py-3 text-right">
                        {!isGroupOwner && (
                          <div className="inline-flex items-center gap-1">
                            {!isPending && (
                              <button
                                type="button"
                                onClick={() => handleTransferOwnership(m)}
                                title="Transfer group ownership"
                                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                              >
                                <ArrowLeftRight className="h-3.5 w-3.5" />
                                Make Owner
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleRemove(m)}
                              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              {isPending ? 'Cancel' : 'Remove'}
                            </button>
                          </div>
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
