import { Check, Loader2, Mail, Pencil, Plus, Trash2, Users, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Alert from '../components/Alert';
import EmptyState from '../components/EmptyState';
import Modal from '../components/Modal';
import { useAuth } from '../context/AuthContext';
import api, { extractApiError } from '../lib/api';
import { getId, isGroupManager } from '../lib/format';

export default function GroupsPage() {
  const { user } = useAuth();
  const [groups, setGroups] = useState([]);
  const [invitations, setInvitations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [inviteBusyId, setInviteBusyId] = useState(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState(null);
  const [form, setForm] = useState({ name: '', description: '' });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState(null);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [gRes, iRes] = await Promise.all([
        api.get('/groups'),
        api.get('/groups/invitations/me'),
      ]);
      setGroups(gRes.data.data || []);
      setInvitations(iRes.data.data || []);
    } catch (err) {
      setError(extractApiError(err, 'Failed to load groups'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const handleRespondInvite = async (invite, action) => {
    const groupId = getId(invite.group);
    setInviteBusyId(groupId);
    setError(null);
    try {
      await api.patch(`/groups/${groupId}/invitations/respond`, { action });
      await fetchAll();
    } catch (err) {
      setError(extractApiError(err, `Failed to ${action} invitation`));
    } finally {
      setInviteBusyId(null);
    }
  };

  const openCreate = () => {
    setEditingGroup(null);
    setForm({ name: '', description: '' });
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (group) => {
    setEditingGroup(group);
    setForm({ name: group.name || '', description: group.description || '' });
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      const payload = {
        name: form.name.trim(),
        description: form.description.trim(),
      };
      if (editingGroup) {
        await api.put(`/groups/${getId(editingGroup)}`, payload);
      } else {
        await api.post('/groups', payload);
      }
      setModalOpen(false);
      await fetchAll();
    } catch (err) {
      setFormError(extractApiError(err, 'Could not save group'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (group) => {
    if (!window.confirm(`Delete group "${group.name}" and all its expenses and settlements?`)) {
      return;
    }
    try {
      await api.delete(`/groups/${getId(group)}`);
      await fetchAll();
    } catch (err) {
      setError(extractApiError(err, 'Failed to delete group'));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Groups</h1>
          <p className="text-sm text-slate-500">
            Create a group to own it, or open groups you actively belong to.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" />
          New Group
        </button>
      </div>

      {error && <Alert variant="error" message={error.message} details={error.details} />}

      {/* Pending Invitations */}
      {invitations.length > 0 && (
        <div className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
          <div className="flex items-center gap-2 text-sm font-bold text-amber-900">
            <Mail className="h-4 w-4 text-amber-600" />
            Pending Group Invitations ({invitations.length})
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {invitations.map((inv) => {
              const gId = getId(inv.group);
              const busy = inviteBusyId === gId;
              return (
                <div
                  key={getId(inv)}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-white p-3.5"
                >
                  <div>
                    <div className="font-semibold text-slate-900">
                      {inv.group?.name || 'Group'}
                    </div>
                    <div className="text-xs text-slate-500">
                      Owner: {inv.group?.owner?.name || 'Owner'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleRespondInvite(inv, 'accept')}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                      Accept
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleRespondInvite(inv, 'decline')}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
                    >
                      <X className="h-3.5 w-3.5" />
                      Decline
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {loading ? (
        <EmptyState loading title="Loading groups..." />
      ) : groups.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No active groups yet"
          description="Create a new group or accept a pending invitation above."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {groups.map((group) => {
            const id = getId(group);
            const ownerName = typeof group.owner === 'object' ? group.owner?.name : 'Owner';
            const manageable = isGroupManager(user, group);

            return (
              <div
                key={id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-all hover:border-indigo-200 hover:shadow-md"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <Link
                      to={`/groups/${id}`}
                      className="text-lg font-bold text-slate-900 hover:text-indigo-600"
                    >
                      {group.name}
                    </Link>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                      <Users className="h-3 w-3" />
                      {group.memberCount ?? 0}
                    </span>
                  </div>
                  <p className="mt-1.5 line-clamp-2 text-sm text-slate-500">
                    {group.description || 'No description'}
                  </p>
                  <p className="mt-3 text-xs text-slate-400">Owner: {ownerName}</p>
                </div>

                <div className="mt-5 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <Link
                    to={`/groups/${id}`}
                    className="text-sm font-semibold text-indigo-600 hover:text-indigo-700"
                  >
                    Open ledger →
                  </Link>

                  {manageable && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEdit(group)}
                        title="Edit group"
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(group)}
                        title="Delete group"
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {modalOpen && (
        <Modal
          title={editingGroup ? 'Edit Group' : 'Create Group'}
          onClose={() => setModalOpen(false)}
        >
          <form onSubmit={handleSave} className="space-y-4">
            {formError && (
              <Alert variant="error" message={formError.message} details={formError.details} />
            )}

            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Group Name
              </label>
              <input
                type="text"
                required
                minLength={2}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Flat 302"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Description
              </label>
              <textarea
                rows={3}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Shared apartment bills and groceries"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
              />
            </div>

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
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {editingGroup ? 'Save Changes' : 'Create Group'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
