import React, { useMemo, useState } from 'react';
import { Edit3, Plus, Search, Users, X } from 'lucide-react';
import { useStore } from '../contexts/StoreContext.jsx';
import { useToast } from '../contexts/ToastContext.jsx';
import { dataService } from '../services/dataService.js';
import { formatCurrency } from '../utils/currency.js';
import { EmptyState } from '../components/CommonStates.jsx';
import InvoiceModal from '../components/InvoiceModal.jsx';

export default function CustomersPage() {
  const { customers, sales, settings } = useStore();
  const { notify } = useToast();

  const [search, setSearch] = useState('');
  const [modalCustomer, setModalCustomer] = useState(null);
  const [historyCustomer, setHistoryCustomer] = useState(null);
  const [selectedSale, setSelectedSale] = useState(null);
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name?.toLowerCase().includes(q) ||
        c.phone?.toLowerCase().includes(q) ||
        c.email?.toLowerCase().includes(q)
    );
  }, [customers, search]);

  const customerSales = useMemo(() => {
    if (!historyCustomer) return [];
    return sales.filter((s) => s.customerId === historyCustomer.id);
  }, [sales, historyCustomer]);

  const handleSaveCustomer = async (e) => {
    e.preventDefault();
    if (!modalCustomer.name.trim()) {
      notify('Customer name is required.', 'error');
      return;
    }
    setSaving(true);
    try {
      await dataService.saveCustomer({
        ...modalCustomer,
        name: modalCustomer.name.trim(),
        phone: modalCustomer.phone?.trim() || '',
        email: modalCustomer.email?.trim() || '',
      });
      notify('Customer saved.', 'success');
      setModalCustomer(null);
    } catch (err) {
      notify(err.message || 'Failed to save customer.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid" style={{ gap: 18 }}>
      <div className="card">
        <div className="flex items-center justify-between wrap gap-3">
          <div className="input-icon-wrap" style={{ minWidth: 260, flex: 1, maxWidth: 420 }}>
            <Search size={15} />
            <input
              className="input"
              placeholder="Search customer name or mobile number..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setModalCustomer({ name: '', phone: '', email: '' })}
          >
            <Plus size={16} /> Add Customer
          </button>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">
            <Users size={18} className="text-green" />
            Registered Customers ({filtered.length})
          </h2>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={Users}
            title="No customers found"
            description="Walk-in billing works without registration, or add customers here to track purchase history."
          />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Mobile Number</th>
                  <th>Bills</th>
                  <th>Total Purchase Amount</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{c.name}</div>
                      {c.email && (
                        <div className="text-secondary" style={{ fontSize: 12 }}>
                          {c.email}
                        </div>
                      )}
                    </td>
                    <td className="mono">{c.phone || '-'}</td>
                    <td>{c.orderCount || 0}</td>
                    <td className="text-green" style={{ fontWeight: 700 }}>
                      {formatCurrency(c.totalSpentMinor || 0, settings)}
                    </td>
                    <td>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => setHistoryCustomer(c)}
                        >
                          Purchase History
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          onClick={() => setModalCustomer({ ...c })}
                          title="Edit customer"
                        >
                          <Edit3 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add/Edit Customer Modal */}
      {modalCustomer && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card modal-sm">
            <div className="modal-header">
              <h3 className="modal-title">{modalCustomer.id ? 'Edit Customer' : 'Add Customer'}</h3>
              <button type="button" className="icon-btn" onClick={() => setModalCustomer(null)}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSaveCustomer}>
              <div className="modal-body grid" style={{ gap: 12 }}>
                <div className="form-group">
                  <label className="form-label">Customer Name *</label>
                  <input
                    className="input"
                    required
                    value={modalCustomer.name}
                    onChange={(e) => setModalCustomer({ ...modalCustomer, name: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Mobile Number</label>
                  <input
                    className="input"
                    value={modalCustomer.phone || ''}
                    onChange={(e) => setModalCustomer({ ...modalCustomer, phone: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Email</label>
                  <input
                    type="email"
                    className="input"
                    value={modalCustomer.email || ''}
                    onChange={(e) => setModalCustomer({ ...modalCustomer, email: e.target.value })}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setModalCustomer(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Saving...' : 'Save Customer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Customer Purchase History Modal */}
      {historyCustomer && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card modal-lg">
            <div className="modal-header">
              <h3 className="modal-title">Purchase History — {historyCustomer.name}</h3>
              <button type="button" className="icon-btn" onClick={() => setHistoryCustomer(null)}>
                <X size={18} />
              </button>
            </div>
            <div className="modal-body">
              {customerSales.length === 0 ? (
                <div className="text-secondary">No purchases recorded for this customer yet.</div>
              ) : (
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Invoice #</th>
                        <th>Date</th>
                        <th>Payment</th>
                        <th>Items</th>
                        <th>Total</th>
                        <th>Invoice</th>
                      </tr>
                    </thead>
                    <tbody>
                      {customerSales.map((s) => (
                        <tr key={s.id}>
                          <td className="mono text-green">{s.invoiceNumber}</td>
                          <td className="text-secondary">{new Date(s.createdAt).toLocaleString()}</td>
                          <td>{s.paymentMethod}</td>
                          <td>{(s.items || []).reduce((sum, i) => sum + i.quantity, 0)} pcs</td>
                          <td style={{ fontWeight: 700 }}>
                            {formatCurrency(s.grandTotalMinor, settings)}
                          </td>
                          <td>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => setSelectedSale(s)}
                            >
                              View
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setHistoryCustomer(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      <InvoiceModal sale={selectedSale} settings={settings} onClose={() => setSelectedSale(null)} />
    </div>
  );
}
