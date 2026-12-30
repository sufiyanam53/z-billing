import React, { useMemo, useState } from 'react';
import { History, Receipt, Search } from 'lucide-react';
import { useStore } from '../contexts/StoreContext.jsx';
import { formatCurrency } from '../utils/currency.js';
import InvoiceModal from '../components/InvoiceModal.jsx';
import { EmptyState } from '../components/CommonStates.jsx';

export default function BillingHistoryPage() {
  const { sales, settings } = useStore();
  const [search, setSearch] = useState('');
  const [selectedSale, setSelectedSale] = useState(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return sales;
    return sales.filter(
      (s) =>
        s.invoiceNumber?.toLowerCase().includes(q) ||
        s.customerName?.toLowerCase().includes(q) ||
        s.customerPhone?.toLowerCase().includes(q)
    );
  }, [sales, search]);

  return (
    <div className="grid" style={{ gap: 18 }}>
      <div className="card">
        <div className="flex items-center justify-between wrap gap-3">
          <h2 className="card-title">
            <History size={18} className="text-green" />
            Permitted Billing History ({filtered.length})
          </h2>
          <div className="input-icon-wrap" style={{ minWidth: 260 }}>
            <Search size={15} />
            <input
              className="input"
              placeholder="Search invoice # or customer..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
      </div>

      <div className="card">
        {filtered.length === 0 ? (
          <EmptyState
            icon={Receipt}
            title="No invoices found"
            description="Completed bills will appear here for reprinting or PDF download."
          />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Invoice #</th>
                  <th>Date</th>
                  <th>Customer</th>
                  <th>Items</th>
                  <th>Payment</th>
                  <th>Total</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((s) => (
                  <tr key={s.id}>
                    <td className="mono text-green" style={{ fontWeight: 700 }}>
                      {s.invoiceNumber}
                    </td>
                    <td className="text-secondary">{new Date(s.createdAt).toLocaleString()}</td>
                    <td>
                      <div>{s.customerName || 'Walk-in Customer'}</div>
                      {s.customerPhone && (
                        <div className="text-secondary" style={{ fontSize: 11.5 }}>
                          {s.customerPhone}
                        </div>
                      )}
                    </td>
                    <td>{(s.items || []).reduce((sum, i) => sum + i.quantity, 0)} pcs</td>
                    <td>
                      <span className="badge badge-neutral">{s.paymentMethod}</span>
                    </td>
                    <td style={{ fontWeight: 700 }}>{formatCurrency(s.grandTotalMinor, settings)}</td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setSelectedSale(s)}
                      >
                        Print / PDF
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <InvoiceModal sale={selectedSale} settings={settings} onClose={() => setSelectedSale(null)} />
    </div>
  );
}
