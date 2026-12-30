import React, { useCallback, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  Barcode,
  Boxes,
  Camera,
  History,
  PlusCircle,
  Search,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.jsx';
import { useStore } from '../contexts/StoreContext.jsx';
import { useToast } from '../contexts/ToastContext.jsx';
import { dataService } from '../services/dataService.js';
import { CATEGORIES, SIZES } from '../utils/constants.js';
import { formatCurrency } from '../utils/currency.js';
import { getStockStatus } from '../utils/inventory.js';
import { useBarcodeScanner } from '../hooks/useBarcodeScanner.js';
import BarcodeScannerModal from '../components/BarcodeScannerModal.jsx';

export default function InventoryPage() {
  const { user } = useAuth();
  const { variants, stockMovements, settings } = useStore();
  const { notify } = useToast();

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [sizeFilter, setSizeFilter] = useState('All');
  const [stockFilter, setStockFilter] = useState('all');
  const [tab, setTab] = useState('stock'); // 'stock' | 'history'

  const [adjustTarget, setAdjustTarget] = useState(null);
  const [adjustMode, setAdjustMode] = useState('in'); // 'in' | 'out'
  const [adjustQty, setAdjustQty] = useState('1');
  const [adjustReason, setAdjustReason] = useState('');
  const [adjustDate, setAdjustDate] = useState(new Date().toISOString().slice(0, 10));
  const [saving, setSaving] = useState(false);

  const [showScanner, setShowScanner] = useState(false);
  const [scannedVariantId, setScannedVariantId] = useState(null);
  const [scanFeedback, setScanFeedback] = useState(null);

  const scannedVariant = useMemo(
    () => variants.find((v) => v.id === scannedVariantId) || null,
    [variants, scannedVariantId]
  );

  const handleInventoryScan = useCallback(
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
        const msg = `Unknown barcode "${code}". No inventory item matched.`;
        setScanFeedback({ ok: false, code, message: msg });
        notify(msg, 'error');
        return false;
      }
      setTab('stock');
      setSearch(found.barcode || found.sku);
      setScannedVariantId(found.id);
      const msg = `${found.productName} (${found.size}/${found.color}) • Stock: ${found.stockQty}`;
      setScanFeedback({ ok: true, code, message: msg });
      notify(msg, 'success');
      return true;
    },
    [variants, notify]
  );

  useBarcodeScanner({
    enabled: !showScanner && !adjustTarget,
    onScan: handleInventoryScan,
  });

  const enriched = useMemo(() => {
    const q = search.trim().toLowerCase();
    return variants
      .map((v) => ({
        ...v,
        status: getStockStatus(v.stockQty, v.lowStockThreshold ?? settings.lowStockThreshold),
      }))
      .filter((v) => {
        if (categoryFilter !== 'All' && v.category !== categoryFilter) return false;
        if (sizeFilter !== 'All' && v.size !== sizeFilter) return false;
        if (stockFilter !== 'all' && v.status !== stockFilter) return false;
        if (!q) return true;
        return (
          v.productName?.toLowerCase().includes(q) ||
          v.sku?.toLowerCase().includes(q) ||
          v.barcode?.toLowerCase().includes(q) ||
          v.color?.toLowerCase().includes(q)
        );
      });
  }, [variants, search, categoryFilter, sizeFilter, stockFilter, settings.lowStockThreshold]);

  const lowCount = variants.filter(
    (v) =>
      v.active !== false &&
      getStockStatus(v.stockQty, v.lowStockThreshold ?? settings.lowStockThreshold) === 'low_stock'
  ).length;
  const outCount = variants.filter((v) => v.active !== false && (v.stockQty || 0) <= 0).length;

  const openAdjustModal = (variant, mode = 'in') => {
    setAdjustTarget(variant);
    setAdjustMode(mode);
    setAdjustQty('1');
    setAdjustReason(mode === 'in' ? 'Manual Stock Entry' : '');
    setAdjustDate(new Date().toISOString().slice(0, 10));
  };

  const handleAdjustSubmit = async (e) => {
    e.preventDefault();
    const qty = Math.round(Number(adjustQty) || 0);
    if (qty <= 0) {
      notify('Quantity must be greater than 0.', 'error');
      return;
    }
    if (!adjustReason.trim()) {
      notify('Please record a reason for this stock adjustment.', 'error');
      return;
    }
    const delta = adjustMode === 'in' ? qty : -qty;
    setSaving(true);
    try {
      await dataService.adjustStockAtomic({
        variantId: adjustTarget.id,
        delta,
        reason: adjustReason,
        date: adjustDate,
        actor: user,
      });
      notify('Stock updated and movement logged.', 'success');
      setAdjustTarget(null);
    } catch (err) {
      notify(err.message || 'Failed to update stock.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid" style={{ gap: 18 }}>
      {/* Summary Strip */}
      <div className="grid grid-3">
        <div className="stat-card">
          <div className="stat-top">
            <span>Total Units On Hand</span>
            <div className="stat-icon">
              <Boxes size={18} />
            </div>
          </div>
          <div className="stat-value">
            {variants.reduce((sum, v) => sum + (v.stockQty || 0), 0)}
          </div>
          <div className="stat-sub">Across {variants.length} size/color variants</div>
        </div>

        <div className="stat-card">
          <div className="stat-top">
            <span>Low-Stock Alerts</span>
            <div className="stat-icon" style={{ background: 'var(--warning-soft)', color: 'var(--warning)' }}>
              <AlertTriangle size={18} />
            </div>
          </div>
          <div className="stat-value text-warning">{lowCount}</div>
          <div className="stat-sub">At or below variant threshold</div>
        </div>

        <div className="stat-card">
          <div className="stat-top">
            <span>Out-of-Stock Variants</span>
            <div className="stat-icon" style={{ background: 'var(--danger-soft)', color: 'var(--danger)' }}>
              <AlertTriangle size={18} />
            </div>
          </div>
          <div className="stat-value text-danger">{outCount}</div>
          <div className="stat-sub">Blocked from POS checkout until restocked</div>
        </div>
      </div>

      {/* Tabs + Filters */}
      <div className="card">
        <div className="flex items-center justify-between wrap gap-3">
          <div className="tabs">
            <button
              type="button"
              className={`tab-btn ${tab === 'stock' ? 'active' : ''}`}
              onClick={() => setTab('stock')}
            >
              <Boxes size={14} style={{ marginRight: 6, verticalAlign: 'middle' }} />
              Size & Color Stock
            </button>
            <button
              type="button"
              className={`tab-btn ${tab === 'history' ? 'active' : ''}`}
              onClick={() => setTab('history')}
            >
              <History size={14} style={{ marginRight: 6, verticalAlign: 'middle' }} />
              Stock Movement History ({stockMovements.length})
            </button>
          </div>

          {tab === 'stock' && (
            <div className="flex items-center gap-2 wrap">
              <div className="input-icon-wrap" style={{ minWidth: 230 }}>
                <Search size={15} />
                <input
                  className="input"
                  placeholder="Search or scan barcode, SKU, color..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && search.trim()) {
                      handleInventoryScan(search.trim());
                    }
                  }}
                />
              </div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setScanFeedback(null);
                  setShowScanner(true);
                }}
              >
                <Camera size={16} />
                Scan Barcode
              </button>
              <select
                className="select"
                style={{ width: 140 }}
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
              >
                <option value="All">All Categories</option>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <select
                className="select"
                style={{ width: 115 }}
                value={sizeFilter}
                onChange={(e) => setSizeFilter(e.target.value)}
              >
                <option value="All">All Sizes</option>
                {SIZES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <select
                className="select"
                style={{ width: 145 }}
                value={stockFilter}
                onChange={(e) => setStockFilter(e.target.value)}
              >
                <option value="all">All Stock Levels</option>
                <option value="in_stock">In Stock</option>
                <option value="low_stock">Low Stock</option>
                <option value="out_of_stock">Out of Stock</option>
              </select>
            </div>
          )}
        </div>
      </div>

      {/* Scanned Variant Quick Details & Stock Adjustment */}
      {scannedVariant && (
        <div
          className="card flex items-center justify-between wrap gap-3"
          style={{ borderColor: 'var(--green-border)', background: 'rgba(0,200,83,0.06)' }}
        >
          <div>
            <div className="flex items-center gap-2">
              <Barcode size={16} className="text-green" />
              <strong style={{ fontSize: 15 }}>{scannedVariant.productName}</strong>
              <span className="badge badge-neutral">
                {scannedVariant.size} • {scannedVariant.color}
              </span>
              <span className="badge badge-green">Stock: {scannedVariant.stockQty}</span>
            </div>
            <div className="text-secondary mt-2" style={{ fontSize: 12.5 }}>
              SKU: <span className="mono">{scannedVariant.sku}</span> • Barcode:{' '}
              <span className="mono">{scannedVariant.barcode}</span> • Selling:{' '}
              {formatCurrency(scannedVariant.sellingPriceMinor, settings)}
            </div>
          </div>
          <div className="flex items-center gap-2 wrap">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => openAdjustModal(scannedVariant, 'in')}
            >
              <PlusCircle size={14} /> Stock In (+)
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => openAdjustModal(scannedVariant, 'out')}
            >
              <ArrowDownUp size={14} className="text-warning" /> Adjust Stock
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setScannedVariantId(null);
                setSearch('');
              }}
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {tab === 'stock' ? (
        <div className="card">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>SKU</th>
                  <th>Size</th>
                  <th>Color</th>
                  <th>On Hand</th>
                  <th>Alert Threshold</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {enriched.map((v) => (
                  <tr key={v.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{v.productName}</div>
                      <div className="text-secondary" style={{ fontSize: 12 }}>
                        {v.category} • {v.brand || '-'}
                      </div>
                    </td>
                    <td className="mono">{v.sku}</td>
                    <td>
                      <span className="badge badge-neutral">{v.size}</span>
                    </td>
                    <td>{v.color}</td>
                    <td style={{ fontWeight: 800, fontSize: 15 }}>{v.stockQty}</td>
                    <td className="text-secondary">{v.lowStockThreshold ?? settings.lowStockThreshold}</td>
                    <td>
                      {v.status === 'out_of_stock' ? (
                        <span className="badge badge-danger">Out of Stock</span>
                      ) : v.status === 'low_stock' ? (
                        <span className="badge badge-warning">Low Stock</span>
                      ) : (
                        <span className="badge badge-green">In Stock</span>
                      )}
                    </td>
                    <td>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => openAdjustModal(v, 'in')}
                        >
                          <PlusCircle size={14} className="text-green" /> Stock In
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => openAdjustModal(v, 'out')}
                        >
                          <ArrowDownUp size={14} className="text-warning" /> Adjust
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="card">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Product / Variant</th>
                  <th>Type</th>
                  <th>Change</th>
                  <th>Stock (Prev → New)</th>
                  <th>Reason</th>
                  <th>By</th>
                </tr>
              </thead>
              <tbody>
                {stockMovements.map((m) => (
                  <tr key={m.id}>
                    <td className="text-secondary">{new Date(m.createdAt).toLocaleString()}</td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{m.productName}</div>
                      <div className="mono text-secondary" style={{ fontSize: 11.5 }}>
                        {m.sku} ({m.size}/{m.color})
                      </div>
                    </td>
                    <td>
                      <span className="badge badge-neutral">{m.type}</span>
                    </td>
                    <td
                      className="mono"
                      style={{
                        fontWeight: 700,
                        color: m.delta > 0 ? 'var(--green-hover)' : m.delta < 0 ? 'var(--danger)' : 'var(--text-secondary)',
                      }}
                    >
                      {m.delta > 0 ? `+${m.delta}` : m.delta}
                    </td>
                    <td className="mono">
                      {m.previousStock} → <strong>{m.newStock}</strong>
                    </td>
                    <td>{m.reason}</td>
                    <td className="text-secondary">{m.actorName || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Stock Entry / Adjustment Modal */}
      {adjustTarget && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card modal-sm">
            <div className="modal-header">
              <h3 className="modal-title">
                {adjustMode === 'in' ? 'Stock Entry (Add Stock)' : 'Stock Adjustment (Deduct)'}
              </h3>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setAdjustTarget(null)}
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleAdjustSubmit}>
              <div className="modal-body grid" style={{ gap: 14 }}>
                <div
                  style={{
                    background: '#141414',
                    padding: 12,
                    borderRadius: 10,
                    border: '1px solid var(--border-color)',
                  }}
                >
                  <div style={{ fontWeight: 700 }}>{adjustTarget.productName}</div>
                  <div className="text-secondary" style={{ fontSize: 12.5 }}>
                    {adjustTarget.sku} • {adjustTarget.size} / {adjustTarget.color} • Current Stock:{' '}
                    <strong className="text-green">{adjustTarget.stockQty}</strong>
                  </div>
                </div>

                <div className="tabs">
                  <button
                    type="button"
                    className={`tab-btn ${adjustMode === 'in' ? 'active' : ''}`}
                    onClick={() => setAdjustMode('in')}
                  >
                    + Stock In
                  </button>
                  <button
                    type="button"
                    className={`tab-btn ${adjustMode === 'out' ? 'active' : ''}`}
                    onClick={() => setAdjustMode('out')}
                  >
                    - Stock Deduction
                  </button>
                </div>

                <div className="grid grid-2">
                  <div className="form-group">
                    <label className="form-label">Quantity *</label>
                    <input
                      type="number"
                      min="1"
                      required
                      className="input"
                      value={adjustQty}
                      onChange={(e) => setAdjustQty(e.target.value)}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Adjustment Date *</label>
                    <input
                      type="date"
                      required
                      className="input"
                      value={adjustDate}
                      onChange={(e) => setAdjustDate(e.target.value)}
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label">Reason (Required) *</label>
                  <input
                    className="input"
                    required
                    placeholder="e.g. Damaged piece, Physical stock count, Restock"
                    value={adjustReason}
                    onChange={(e) => setAdjustReason(e.target.value)}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setAdjustTarget(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Updating...' : 'Save Stock Movement'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <BarcodeScannerModal
        isOpen={showScanner}
        onClose={() => setShowScanner(false)}
        onDetected={handleInventoryScan}
        title="Scan Barcode — Inventory & Stock Entry"
        subtitle="Scan a clothing item barcode to inspect stock and adjust inventory."
        autoCloseOnSuccess
        lastScanFeedback={scanFeedback}
      />
    </div>
  );
}
