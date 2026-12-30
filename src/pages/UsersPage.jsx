import React, { useState } from 'react';
import { Plus, Power, UserCog, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.jsx';
import { useStore } from '../contexts/StoreContext.jsx';
import { useToast } from '../contexts/ToastContext.jsx';
import { dataService } from '../services/dataService.js';
import { ROLE_LABELS } from '../utils/constants.js';

export default function UsersPage() {
  const { user: currentUser, firebaseMode } = useAuth();
  const { users } = useStore();
  const { notify, confirm } = useToast();

  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'cashier' });
  const [saving, setSaving] = useState(false);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!form.name.trim() || !form.email.trim()) {
      notify('Name and email are required.', 'error');
      return;
    }
    if (firebaseMode && form.password.length < 6) {
      notify('Firebase passwords must be at least 6 characters.', 'error');
      return;
    }
    setSaving(true);
    try {
      await dataService.createUser(form);
      notify(`Created ${ROLE_LABELS[form.role]} account for ${form.name}.`, 'success');
      setShowCreate(false);
      setForm({ name: '', email: '', password: '', role: 'cashier' });
    } catch (err) {
      notify(err.message || 'Failed to create user.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRoleChange = async (targetUser, newRole) => {
    if (targetUser.id === currentUser.id) {
      notify('You cannot demote your own active Admin session.', 'warning');
      return;
    }
    try {
      await dataService.updateUser(targetUser.id, { role: newRole });
      notify(`Updated ${targetUser.name} role to ${ROLE_LABELS[newRole]}.`, 'success');
    } catch (err) {
      notify(err.message || 'Failed to update role.', 'error');
    }
  };

  const handleToggleActive = async (targetUser) => {
    if (targetUser.id === currentUser.id) {
      notify('You cannot deactivate your own account.', 'warning');
      return;
    }
    const next = targetUser.active === false;
    const ok = await confirm({
      title: next ? 'Activate Account' : 'Deactivate Account',
      message: `${next ? 'Reactivate' : 'Deactivate'} ${targetUser.name} (${targetUser.email})?`,
      confirmText: next ? 'Activate' : 'Deactivate',
      danger: !next,
    });
    if (!ok) return;
    try {
      await dataService.updateUser(targetUser.id, { active: next });
      notify(`User ${next ? 'activated' : 'deactivated'}.`, 'success');
    } catch (err) {
      notify(err.message || 'Failed to update user status.', 'error');
    }
  };

  return (
    <div className="grid" style={{ gap: 18 }}>
      <div className="card flex items-center justify-between wrap gap-3">
        <div>
          <h2 className="card-title">
            <UserCog size={18} className="text-green" />
            Staff Accounts & Role Permissions
          </h2>
          <div className="text-secondary mt-2" style={{ fontSize: 13 }}>
            Admin: Full access • Staff: Products, Inventory, Purchases, POS, Returns, Reports • Cashier: POS, Customers, Billing History
          </div>
        </div>

        <button type="button" className="btn btn-primary" onClick={() => setShowCreate(true)}>
          <Plus size={16} /> Add Staff / Cashier
        </button>
      </div>

      <div className="card">
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td style={{ fontWeight: 600 }}>
                    {u.name} {u.id === currentUser.id && <span className="badge badge-green">You</span>}
                  </td>
                  <td>{u.email}</td>
                  <td>
                    <select
                      className="select"
                      style={{ width: 130 }}
                      value={u.role}
                      disabled={u.id === currentUser.id}
                      onChange={(e) => handleRoleChange(u, e.target.value)}
                    >
                      <option value="admin">Admin</option>
                      <option value="staff">Staff</option>
                      <option value="cashier">Cashier</option>
                    </select>
                  </td>
                  <td>
                    {u.active === false ? (
                      <span className="badge badge-danger">Deactivated</span>
                    ) : (
                      <span className="badge badge-green">Active</span>
                    )}
                  </td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={u.id === currentUser.id}
                      onClick={() => handleToggleActive(u)}
                    >
                      <Power size={14} />
                      {u.active === false ? 'Activate' : 'Deactivate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showCreate && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card modal-sm">
            <div className="modal-header">
              <h3 className="modal-title">Create Staff / Cashier Account</h3>
              <button type="button" className="icon-btn" onClick={() => setShowCreate(false)}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleCreate}>
              <div className="modal-body grid" style={{ gap: 12 }}>
                <div className="form-group">
                  <label className="form-label">Full Name *</label>
                  <input
                    className="input"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Email Address *</label>
                  <input
                    type="email"
                    className="input"
                    required
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Role *</label>
                  <select
                    className="select"
                    value={form.role}
                    onChange={(e) => setForm({ ...form, role: e.target.value })}
                  >
                    <option value="cashier">Cashier</option>
                    <option value="staff">Staff</option>
                    <option value="admin">Admin</option>
                  </select>
                </div>
                {firebaseMode && (
                  <div className="form-group">
                    <label className="form-label">Initial Password *</label>
                    <input
                      type="password"
                      className="input"
                      required
                      minLength={6}
                      value={form.password}
                      onChange={(e) => setForm({ ...form, password: e.target.value })}
                      placeholder="Min 6 characters"
                    />
                  </div>
                )}
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowCreate(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Creating...' : 'Create Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
