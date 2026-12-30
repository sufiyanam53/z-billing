import React, { useCallback, useMemo, useState } from 'react';
import { Barcode, Camera, Edit3, FileText, Plus, Trash2, Truck, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.jsx';
import { useStore } from '../contexts/StoreContext.jsx';
import { useToast } from '../contexts/ToastContext.jsx';
import { dataService } from '../services/dataService.js';
import { formatCurrency, fromMinorUnits, toMinorUnits } from '../utils/currency.js';
import { calculatePurchaseTotal } from '../utils/inventory.js';
import { EmptyState } from '../components/CommonStates.jsx';
import BarcodeScannerModal from '../components/BarcodeScannerModal.jsx';

export default function SuppliersPage() {
  const { user } = useAuth();
  const { suppliers, purchases, variants, settings } = useStore();
  const { notify } = useToast();

  const [tab, setTab] = useState('purchases'); // 'purchases' | 'suppliers'
  const [supplierFilter, setSupplierFilter] = useState('all');
  const [supplierModal, setSupplierModal] = useState(null);
  const [showPurchaseModal, setShowPurchaseModal] = useState(false);
  const [showPurchaseScanner, setShowPurchaseScanner] = useState(false);
  const [purchaseScanCode, setPurchaseScanCode] = useState('');
  const [purchaseScanFeedback, setPurchaseScanFeedback] = useState(null);
  const [saving, setSaving] = useState(false);

  const [purchaseForm, setPurchaseForm] = useState({
    supplierId: '',
    purchaseInvoiceNumber: '',
    purchaseDate: new Date().toISOString().slice(0, 10),
    notes: '',
    lines: [{ variantId: '', quantity: '10', unitCost: '' }],
  });

  const filteredPurchases = useMemo(() => {
    if (supplierFilter === 'all') return purchases;
    return purchases.filter((p) => p.supplierId === supplierFilter);
  }, [purchases, supplierFilter]);

  const livePurchaseTotalMinor = useMemo(() => {
    const mapped = purchaseForm.lines.map((l) => ({
      quantity: Number(l.quantity) || 0,
      unitCostMinor: toMinorUnits(l.unitCost),
    }));
    return calculatePurchaseTotal(mapped);
  }, [purchaseForm.lines]);

  const handleSaveSupplier = async (e) => {
    e.preventDefault();
    if (!supplierModal.name.trim()) {
      notify('Supplier name is required.', 'error');
      return;
    }
    setSaving(true);
    try {
      await dataService.saveSupplier({
        ...supplierModal,
        name: supplierModal.name.trim(),
      });
      notify('Supplier saved.', 'success');
      setSupplierModal(null);
    } catch (err) {
      notify(err.message || 'Failed to save supplier.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const openNewPurchaseModal = () => {
    setPurchaseScanCode('');
    setPurchaseScanFeedback(null);
    setPurchaseForm({
      supplierId: suppliers[0]?.id || '',
      purchaseInvoiceNumber: `PUR-${Date.now().toString().slice(-6)}`,
      purchaseDate: new Date().toISOString().slice(0, 10),
      notes: '',
      lines: [
        {
          variantId: variants[0]?.id || '',
          quantity: '10',
          unitCost: variants[0] ? String(fromMinorUnits(variants[0].purchasePriceMinor)) : '',
        },
      ],
    });
    setShowPurchaseModal(true);
  };

  const handlePurchaseScan = useCallback(
    async (rawCode) => {
      const code = String(rawCode || '').trim();
      if (!code) return false;
      const lower = code.toLowerCase();
      let found =
        variants.find((v) => String(v.barcode || '').trim().toLowerCase() === lower) ||
        variants.find((v) => String(v.sku || '').trim().toLowerCase() === lower);
      if (!found) {
        found = await dataService.findVariantByBarcode(code);
      }
      if (!found) {
        const msg = `Unknown barcode "${code}". Add the product first in Products.`;
        setPurchaseScanFeedback({ ok: false, code, message: msg });
        notify(msg, 'error');
        return false;
      }

      setPurchaseForm((prev) => {
        const existingIdx = prev.lines.findIndex((l) => l.variantId === found.id);
        if (existingIdx >= 0) {
          const nextLines = prev.lines.map((l, i) =>
            i === existingIdx
              ? { ...l, quantity: String((Number(l.quantity) || 0) + 1) }
              : l
          );
          return { ...prev, lines: nextLines };
        }
        const cleanedLines = prev.lines.filter((l) => l.variantId);
        return {
          ...prev,
          lines: [
            ...cleanedLines,
            {
              variantId: found.id,
              quantity: '1',
              unitCost: String(fromMinorUnits(found.purchasePriceMinor)),
            },
          ],
        };
      });

      const msg = `Added ${found.productName} (${found.size}/${found.color}) to purchase`;
      setPurchaseScanFeedback({ ok: true, code, message: msg });
      notify(msg, 'success', 2000);
      return true;
    },
    [variants, notify]
  );

  const handleSavePurchase = async (e) => {
    e.preventDefault();
    if (!purchaseForm.supplierId) {
      notify('Select a supplier.', 'error');
      return;
    }
    if (!purchaseForm.purchaseInvoiceNumber.trim()) {
      notify('Purchase invoice number is required.', 'error');
      return;
    }
    setSaving(true);
    try {
      const preparedLines = purchaseForm.lines.map((l) => ({
        variantId: l.variantId,
        quantity: Math.round(Number(l.quantity) || 0),
        unitCostMinor: toMinorUnits(l.unitCost),
      }));
      await dataService.createPurchaseAtomic({
        supplierId: purchaseForm.supplierId,
        purchaseInvoiceNumber: purchaseForm.purchaseInvoiceNumber,
        purchaseDate: purchaseForm.purchaseDate,
        lines: preparedLines,
        notes: purchaseForm.notes,
        actor: user,
      });
      notify('Purchase recorded & stock increased automatically.', 'success');
      setShowPurchaseModal(false);
    } catch (err) {
      notify(err.message || 'Failed to record purchase.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid" style={{ gap: 18 }}>
      <div className="card">
        <div className="flex items-center justify-between wrap gap-3">
          <div className="tabs">
            <button
              type="button"
              className={`tab-btn ${tab === 'purchases' ? 'active' : ''}`}
              onClick={() => setTab('purchases')}
            >
              <FileText size={14} style={{ marginRight: 6, verticalAlign: 'middle' }} />
              Purchase History ({purchases.length})
            </button>
            <button
              type="button"
              className={`tab-btn ${tab === 'suppliers' ? 'active' : ''}`}
              onClick={() => setTab('suppliers')}
            >
              <Truck size={14} style={{ marginRight: 6, verticalAlign: 'middle' }} />
              Suppliers ({suppliers.length})
            </button>
          </div>

          <div className="flex items-center gap-2 wrap">
            {tab === 'purchases' && (
              <select
                className="select"
                style={{ width: 210 }}
                value={supplierFilter}
                onChange={(e) => setSupplierFilter(e.target.value)}
              >
                <option value="all">All Suppliers</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() =>
                setSupplierModal({ name: '', contactPerson: '', phone: '', email: '', gstin: '', address: '' })
              }
            >
              <Plus size={16} /> Add Supplier
            </button>
            <button type="button" className="btn btn-primary" onClick={openNewPurchaseModal}>
              <Plus size={16} /> Record Purchase
            </button>
          </div>
        </div>
      </div>

      {tab === 'purchases' ? (
        <div className="card">
          {filteredPurchases.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="No purchases recorded"
              description="Record supplier purchase invoices to automatically increase variant stock."
              action={
                <button type="button" className="btn btn-primary" onClick={openNewPurchaseModal}>
                  <Plus size={16} /> Record First Purchase
                </button>
              }
            />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Purchase Inv #</th>
                    <th>Purchase Date</th>
                    <th>Supplier</th>
                    <th>Items Purchased</th>
                    <th>Total Cost</th>
                    <th>Recorded By</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredPurchases.map((p) => (
                    <tr key={p.id}>
                      <td className="mono text-green" style={{ fontWeight: 700 }}>
                        {p.purchaseInvoiceNumber}
                      </td>
                      <td>{p.purchaseDate}</td>
                      <td style={{ fontWeight: 600 }}>{p.supplierName}</td>
                      <td>
                        {(p.items || []).map((i, idx) => (
                          <div key={idx} style={{ fontSize: 12.5 }}>
                            {i.productName} ({i.size}/{i.color}) × <strong>{i.quantity}</strong> @{' '}
                            {formatCurrency(i.unitCostMinor, settings)}
                          </div>
                        ))}
                      </td>
                      <td style={{ fontWeight: 700 }}>
                        {formatCurrency(p.totalCostMinor, settings)}
                      </td>
                      <td className="text-secondary">{p.recordedByName || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="card">
          {suppliers.length === 0 ? (
            <EmptyState
              icon={Truck}
              title="No suppliers added"
              description="Add your clothing wholesalers and mills to track purchase orders and stock costs."
            />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Supplier Name</th>
                    <th>Contact Person</th>
                    <th>Phone & Email</th>
                    <th>GSTIN</th>
                    <th>Purchases</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {suppliers.map((s) => {
                    const count = purchases.filter((p) => p.supplierId === s.id).length;
                    return (
                      <tr key={s.id}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{s.name}</div>
                          <div className="text-secondary" style={{ fontSize: 12 }}>
                            {s.address || '-'}
                          </div>
                        </td>
                        <td>{s.contactPerson || '-'}</td>
                        <td>
                          <div>{s.phone || '-'}</div>
                          <div className="text-secondary" style={{ fontSize: 12 }}>
                            {s.email || ''}
                          </div>
                        </td>
                        <td className="mono">{s.gstin || '-'}</td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => {
                              setSupplierFilter(s.id);
                              setTab('purchases');
                            }}
                          >
                            {count} Invoice(s)
                          </button>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="icon-btn"
                            onClick={() => setSupplierModal({ ...s })}
                            title="Edit supplier"
                          >
                            <Edit3 size={15} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Add/Edit Supplier Modal */}
      {supplierModal && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card">
            <div className="modal-header">
              <h3 className="modal-title">{supplierModal.id ? 'Edit Supplier' : 'Add Supplier'}</h3>
              <button type="button" className="icon-btn" onClick={() => setSupplierModal(null)}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSaveSupplier}>
              <div className="modal-body grid" style={{ gap: 12 }}>
                <div className="grid grid-2">
                  <div className="form-group">
                    <label className="form-label">Supplier Name *</label>
                    <input
                      className="input"
                      required
                      value={supplierModal.name}
                      onChange={(e) => setSupplierModal({ ...supplierModal, name: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Contact Person</label>
                    <input
                      className="input"
                      value={supplierModal.contactPerson || ''}
                      onChange={(e) =>
                        setSupplierModal({ ...supplierModal, contactPerson: e.target.value })
                      }
                    />
                  </div>
                </div>
                <div className="grid grid-3">
                  <div className="form-group">
                    <label className="form-label">Phone</label>
                    <input
                      className="input"
                      value={supplierModal.phone || ''}
                      onChange={(e) => setSupplierModal({ ...supplierModal, phone: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Email</label>
                    <input
                      type="email"
                      className="input"
                      value={supplierModal.email || ''}
                      onChange={(e) => setSupplierModal({ ...supplierModal, email: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">GSTIN</label>
                    <input
                      className="input mono"
                      value={supplierModal.gstin || ''}
                      onChange={(e) => setSupplierModal({ ...supplierModal, gstin: e.target.value })}
                    />
                  </div>
                </div>
                <div className="form-group">
                  <label className="form-label">Address</label>
                  <input
                    className="input"
                    value={supplierModal.address || ''}
                    onChange={(e) =>
                      setSupplierModal({ ...supplierModal, address: e.target.value })
                    }
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setSupplierModal(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Saving...' : 'Save Supplier'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Record Purchase Modal */}
      {showPurchaseModal && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card modal-lg">
            <div className="modal-header">
              <h3 className="modal-title">Record Supplier Purchase (Auto Stock-In)</h3>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setShowPurchaseModal(false)}
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSavePurchase}>
              <div className="modal-body grid" style={{ gap: 14 }}>
                <div className="grid grid-3">
                  <div className="form-group">
                    <label className="form-label">Supplier *</label>
                    <select
                      className="select"
                      required
                      value={purchaseForm.supplierId}
                      onChange={(e) =>
                        setPurchaseForm({ ...purchaseForm, supplierId: e.target.value })
                      }
                    >
                      <option value="">Select Supplier...</option>
                      {suppliers.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label">Purchase Invoice # *</label>
                    <input
                      className="input mono"
                      required
                      value={purchaseForm.purchaseInvoiceNumber}
                      onChange={(e) =>
                        setPurchaseForm({ ...purchaseForm, purchaseInvoiceNumber: e.target.value })
                      }
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Purchase Date *</label>
                    <input
                      type="date"
                      className="input"
                      required
                      value={purchaseForm.purchaseDate}
                      onChange={(e) =>
                        setPurchaseForm({ ...purchaseForm, purchaseDate: e.target.value })
                      }
                    />
                  </div>
                </div>

                <div
                  style={{
                    background: '#141414',
                    border: '1px solid var(--border-color)',
                    borderRadius: 10,
                    padding: 10,
                  }}
                >
                  <div className="flex items-center gap-2 wrap">
                    <div className="input-icon-wrap" style={{ flex: 1, minWidth: 220 }}>
                      <Barcode size={15} className="text-green" />
                      <input
                        className="input mono"
                        placeholder="Scan product barcode to add/increment purchase line..."
                        value={purchaseScanCode}
                        onChange={(e) => setPurchaseScanCode(e.target.value)}
                        onKeyDown={async (e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            if (purchaseScanCode.trim()) {
                              const ok = await handlePurchaseScan(purchaseScanCode);
                              if (ok) setPurchaseScanCode('');
                            }
                          }
                        }}
                      />
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        setPurchaseScanFeedback(null);
                        setShowPurchaseScanner(true);
                      }}
                    >
                      <Camera size={15} className="text-green" /> Scan Camera
                    </button>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2">
                    <strong style={{ fontSize: 13.5 }}>Purchased Items</strong>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() =>
                        setPurchaseForm({
                          ...purchaseForm,
                          lines: [
                            ...purchaseForm.lines,
                            { variantId: variants[0]?.id || '', quantity: '10', unitCost: '' },
                          ],
                        })
                      }
                    >
                      <Plus size={14} /> Add Line
                    </button>
                  </div>

                  <div className="grid" style={{ gap: 8 }}>
                    {purchaseForm.lines.map((line, idx) => (
                      <div
                        key={idx}
                        className="grid grid-4"
                        style={{
                          gap: 10,
                          alignItems: 'end',
                          background: '#141414',
                          padding: 10,
                          borderRadius: 10,
                          border: '1px solid var(--border-color)',
                        }}
                      >
                        <div className="form-group" style={{ gridColumn: 'span 2' }}>
                          <label className="form-label">Product Variant</label>
                          <select
                            className="select"
                            value={line.variantId}
                            onChange={(e) => {
                              const next = [...purchaseForm.lines];
                              const v = variants.find((item) => item.id === e.target.value);
                              next[idx].variantId = e.target.value;
                              if (v && !next[idx].unitCost) {
                                next[idx].unitCost = String(fromMinorUnits(v.purchasePriceMinor));
                              }
                              setPurchaseForm({ ...purchaseForm, lines: next });
                            }}
                          >
                            <option value="">Select variant...</option>
                            {variants.map((v) => (
                              <option key={v.id} value={v.id}>
                                {v.productName} ({v.size}/{v.color}) — {v.sku} [Stock: {v.stockQty}]
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="form-group">
                          <label className="form-label">Quantity</label>
                          <input
                            type="number"
                            min="1"
                            required
                            className="input"
                            value={line.quantity}
                            onChange={(e) => {
                              const next = [...purchaseForm.lines];
                              next[idx].quantity = e.target.value;
                              setPurchaseForm({ ...purchaseForm, lines: next });
                            }}
                          />
                        </div>

                        <div className="flex items-end gap-2">
                          <div className="form-group" style={{ flex: 1 }}>
                            <label className="form-label">Unit Cost</label>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              required
                              className="input"
                              value={line.unitCost}
                              onChange={(e) => {
                                const next = [...purchaseForm.lines];
                                next[idx].unitCost = e.target.value;
                                setPurchaseForm({ ...purchaseForm, lines: next });
                              }}
                            />
                          </div>
                          {purchaseForm.lines.length > 1 && (
                            <button
                              type="button"
                              className="icon-btn"
                              onClick={() =>
                                setPurchaseForm({
                                  ...purchaseForm,
                                  lines: purchaseForm.lines.filter((_, i) => i !== idx),
                                })
                              }
                            >
                              <Trash2 size={14} className="text-danger" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between" style={{ paddingTop: 6 }}>
                  <span className="text-secondary">Total Purchase Amount</span>
                  <span className="text-green" style={{ fontSize: 19, fontWeight: 800 }}>
                    {formatCurrency(livePurchaseTotalMinor, settings)}
                  </span>
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowPurchaseModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Recording...' : 'Complete Purchase & Add Stock'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <BarcodeScannerModal
        isOpen={showPurchaseScanner}
        onClose={() => setShowPurchaseScanner(false)}
        onDetected={handlePurchaseScan}
        title="Scan Barcode — Supplier Purchase"
        subtitle="Scan incoming stock items to add or increment quantities in this purchase invoice."
        autoCloseOnSuccess={false}
        lastScanFeedback={purchaseScanFeedback}
      />
    </div>
  );
}
