import React, { useMemo, useState } from 'react';
import {
  Barcode,
  Edit3,
  Package,
  Plus,
  Power,
  Printer,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useStore } from '../contexts/StoreContext.jsx';
import { useToast } from '../contexts/ToastContext.jsx';
import { dataService } from '../services/dataService.js';
import { CATEGORIES, SIZES } from '../utils/constants.js';
import { formatCurrency, fromMinorUnits, toMinorUnits } from '../utils/currency.js';
import { generateEan13, generateSku } from '../utils/barcode.js';
import BarcodeSvg from '../components/BarcodeSvg.jsx';
import { EmptyState } from '../components/CommonStates.jsx';

function makeBlankVariantRow(defaults = {}) {
  return {
    id: null,
    size: defaults.size || 'M',
    color: defaults.color || 'Black',
    sku: defaults.sku || '',
    barcode: defaults.barcode || generateEan13(),
    purchasePrice: defaults.purchasePrice || '',
    sellingPrice: defaults.sellingPrice || '',
    stockQty: defaults.stockQty ?? '10',
    lowStockThreshold: defaults.lowStockThreshold ?? '5',
    active: true,
  };
}

export default function ProductsPage() {
  const { products, variants, settings } = useStore();
  const { notify, confirm } = useToast();

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [sizeFilter, setSizeFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('active');

  const [showProductModal, setShowProductModal] = useState(false);
  const [editingVariant, setEditingVariant] = useState(null);
  const [barcodeModalVariant, setBarcodeModalVariant] = useState(null);
  const [saving, setSaving] = useState(false);

  // Add Product + Variants form state
  const [prodForm, setProdForm] = useState({
    id: null,
    name: '',
    brand: '',
    category: 'Men',
    gstRate: String(settings.defaultGstRate ?? 5),
    imageUrl: '',
    description: '',
    active: true,
  });
  const [variantRows, setVariantRows] = useState([makeBlankVariantRow()]);

  const filteredVariants = useMemo(() => {
    const q = search.trim().toLowerCase();
    return variants.filter((v) => {
      if (categoryFilter !== 'All' && v.category !== categoryFilter) return false;
      if (sizeFilter !== 'All' && v.size !== sizeFilter) return false;
      if (statusFilter === 'active' && v.active === false) return false;
      if (statusFilter === 'inactive' && v.active !== false) return false;
      if (!q) return true;
      return (
        v.productName?.toLowerCase().includes(q) ||
        v.sku?.toLowerCase().includes(q) ||
        v.barcode?.toLowerCase().includes(q) ||
        v.brand?.toLowerCase().includes(q) ||
        v.color?.toLowerCase().includes(q)
      );
    });
  }, [variants, search, categoryFilter, sizeFilter, statusFilter]);

  const openAddProductModal = () => {
    setProdForm({
      id: null,
      name: '',
      brand: '',
      category: 'Men',
      gstRate: String(settings.defaultGstRate ?? 5),
      imageUrl: '',
      description: '',
      active: true,
    });
    setVariantRows([makeBlankVariantRow()]);
    setShowProductModal(true);
  };

  const openAddVariantToProduct = (product) => {
    setProdForm({
      id: product.id,
      name: product.name,
      brand: product.brand || '',
      category: product.category || 'Men',
      gstRate: String(product.gstRate ?? settings.defaultGstRate ?? 5),
      imageUrl: product.imageUrl || '',
      description: product.description || '',
      active: product.active !== false,
      createdAt: product.createdAt,
    });
    setVariantRows([
      makeBlankVariantRow({
        sku: generateSku({
          category: product.category,
          brand: product.brand,
          name: product.name,
          size: 'L',
          color: 'Navy',
        }),
      }),
    ]);
    setShowProductModal(true);
  };

  const handleImageFile = (e, onLoaded) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 400 * 1024) {
      notify('Please pick an image under 400 KB or paste an image URL.', 'warning');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => onLoaded(String(reader.result || ''));
    reader.readAsDataURL(file);
  };

  const handleSaveProductWithVariants = async (e) => {
    e.preventDefault();
    if (!prodForm.name.trim()) {
      notify('Product name is required.', 'error');
      return;
    }
    if (variantRows.length === 0) {
      notify('Add at least one size/color variant.', 'error');
      return;
    }
    for (const row of variantRows) {
      if (!row.color.trim()) {
        notify('Each variant must have a color.', 'error');
        return;
      }
      if (Number(row.sellingPrice) <= 0) {
        notify('Selling price must be greater than 0.', 'error');
        return;
      }
    }

    setSaving(true);
    try {
      const preparedVariants = variantRows.map((row) => ({
        id: row.id || undefined,
        size: row.size,
        color: row.color.trim(),
        sku:
          row.sku.trim() ||
          generateSku({
            category: prodForm.category,
            brand: prodForm.brand,
            name: prodForm.name,
            size: row.size,
            color: row.color,
          }),
        barcode: row.barcode.trim() || generateEan13(),
        purchasePriceMinor: toMinorUnits(row.purchasePrice || 0),
        sellingPriceMinor: toMinorUnits(row.sellingPrice),
        stockQty: Math.max(0, Math.round(Number(row.stockQty) || 0)),
        lowStockThreshold: Math.max(0, Math.round(Number(row.lowStockThreshold) || 5)),
        gstRate: Number(prodForm.gstRate),
        active: row.active !== false,
      }));

      await dataService.saveProductWithVariants(
        {
          ...prodForm,
          name: prodForm.name.trim(),
          brand: prodForm.brand.trim(),
          gstRate: Number(prodForm.gstRate),
        },
        preparedVariants
      );

      notify('Product & variants saved successfully.', 'success');
      setShowProductModal(false);
    } catch (err) {
      notify(err.message || 'Failed to save product.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const openEditVariant = (v) => {
    setEditingVariant({
      ...v,
      purchasePrice: String(fromMinorUnits(v.purchasePriceMinor)),
      sellingPrice: String(fromMinorUnits(v.sellingPriceMinor)),
      lowStockThreshold: String(v.lowStockThreshold ?? 5),
      gstRate: String(v.gstRate ?? settings.defaultGstRate ?? 5),
    });
  };

  const handleSaveSingleVariant = async (e) => {
    e.preventDefault();
    if (!editingVariant.productName?.trim() || !editingVariant.sku?.trim()) {
      notify('Product name and SKU are required.', 'error');
      return;
    }
    setSaving(true);
    try {
      await dataService.saveVariant({
        id: editingVariant.id,
        productId: editingVariant.productId,
        productName: editingVariant.productName.trim(),
        brand: editingVariant.brand?.trim() || '',
        category: editingVariant.category,
        size: editingVariant.size,
        color: editingVariant.color.trim(),
        sku: editingVariant.sku.trim(),
        barcode: editingVariant.barcode.trim() || generateEan13(),
        purchasePriceMinor: toMinorUnits(editingVariant.purchasePrice),
        sellingPriceMinor: toMinorUnits(editingVariant.sellingPrice),
        stockQty: Math.max(0, Math.round(Number(editingVariant.stockQty) || 0)),
        lowStockThreshold: Math.max(0, Math.round(Number(editingVariant.lowStockThreshold) || 5)),
        gstRate: Number(editingVariant.gstRate),
        imageUrl: editingVariant.imageUrl || '',
        active: editingVariant.active !== false,
        createdAt: editingVariant.createdAt,
      });
      notify('Variant updated.', 'success');
      setEditingVariant(null);
    } catch (err) {
      notify(err.message || 'Failed to update variant.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (v) => {
    const next = v.active === false;
    const ok = await confirm({
      title: next ? 'Reactivate Variant' : 'Deactivate Variant',
      message: `${next ? 'Reactivate' : 'Deactivate'} "${v.productName} (${v.size}/${v.color})"? Inactive variants cannot be billed in POS.`,
      confirmText: next ? 'Reactivate' : 'Deactivate',
      danger: !next,
    });
    if (!ok) return;
    try {
      await dataService.toggleVariantActive(v.id, next);
      notify(`Variant ${next ? 'activated' : 'deactivated'}.`, 'success');
    } catch (err) {
      notify(err.message || 'Failed to update status.', 'error');
    }
  };

  return (
    <div className="grid" style={{ gap: 18 }}>
      {/* Top Toolbar */}
      <div className="card">
        <div className="flex items-center justify-between wrap gap-3">
          <div className="flex items-center gap-2 wrap" style={{ flex: 1 }}>
            <div className="input-icon-wrap" style={{ minWidth: 260, flex: 1 }}>
              <Search size={16} />
              <input
                type="text"
                className="input"
                placeholder="Search or scan barcode, SKU, product, brand..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <select
              className="select"
              style={{ width: 150 }}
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
              style={{ width: 120 }}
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
              style={{ width: 130 }}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="active">Active Only</option>
              <option value="inactive">Inactive</option>
              <option value="all">All Status</option>
            </select>
          </div>

          <button type="button" className="btn btn-primary" onClick={openAddProductModal}>
            <Plus size={16} />
            Add Product & Variants
          </button>
        </div>

        {/* Quick add variant to existing product */}
        {products.length > 0 && (
          <div className="flex items-center gap-2 wrap mt-3">
            <span className="text-secondary" style={{ fontSize: 12 }}>
              Add Size/Color to existing product:
            </span>
            {products.slice(0, 6).map((p) => (
              <button
                key={p.id}
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => openAddVariantToProduct(p)}
              >
                + {p.name}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Variants Table */}
      <div className="card">
        <div className="card-header">
          <h2 className="card-title">
            <Package size={18} className="text-green" />
            Product Variants ({filteredVariants.length})
          </h2>
        </div>

        {filteredVariants.length === 0 ? (
          <EmptyState
            icon={Package}
            title="No matching product variants"
            description="Add a new clothing product with size & color variants or adjust your search filters."
            action={
              <button type="button" className="btn btn-primary" onClick={openAddProductModal}>
                <Plus size={16} /> Add Product
              </button>
            }
          />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>SKU / Barcode</th>
                  <th>Category</th>
                  <th>Size / Color</th>
                  <th>Purchase</th>
                  <th>Selling</th>
                  <th>Stock</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredVariants.map((v) => (
                  <tr key={v.id}>
                    <td>
                      <div className="flex items-center gap-2">
                        {v.imageUrl ? (
                          <img
                            src={v.imageUrl}
                            alt={v.productName}
                            style={{
                              width: 36,
                              height: 36,
                              borderRadius: 6,
                              objectFit: 'cover',
                              border: '1px solid var(--border-color)',
                            }}
                          />
                        ) : (
                          <div
                            style={{
                              width: 36,
                              height: 36,
                              borderRadius: 6,
                              background: '#222',
                              display: 'grid',
                              placeItems: 'center',
                              color: '#777',
                              fontSize: 11,
                              fontWeight: 700,
                            }}
                          >
                            {v.category?.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div>
                          <div style={{ fontWeight: 600 }}>{v.productName}</div>
                          <div className="text-secondary" style={{ fontSize: 12 }}>
                            {v.brand || '-'} • GST {v.gstRate ?? 0}%
                          </div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <div className="mono" style={{ fontSize: 12.5 }}>
                        {v.sku}
                      </div>
                      <div className="mono text-secondary" style={{ fontSize: 11.5 }}>
                        {v.barcode}
                      </div>
                    </td>
                    <td>{v.category}</td>
                    <td>
                      <span className="badge badge-neutral">
                        {v.size} • {v.color}
                      </span>
                    </td>
                    <td>{formatCurrency(v.purchasePriceMinor, settings)}</td>
                    <td className="text-green" style={{ fontWeight: 700 }}>
                      {formatCurrency(v.sellingPriceMinor, settings)}
                    </td>
                    <td style={{ fontWeight: 700 }}>{v.stockQty}</td>
                    <td>
                      {v.active === false ? (
                        <span className="badge badge-neutral">Inactive</span>
                      ) : v.stockQty <= 0 ? (
                        <span className="badge badge-danger">Out of Stock</span>
                      ) : (
                        <span className="badge badge-green">Active</span>
                      )}
                    </td>
                    <td>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          className="icon-btn"
                          title="View / Print Barcode"
                          onClick={() => setBarcodeModalVariant(v)}
                        >
                          <Barcode size={15} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          title="Edit Variant"
                          onClick={() => openEditVariant(v)}
                        >
                          <Edit3 size={15} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          title={v.active === false ? 'Activate' : 'Deactivate'}
                          onClick={() => handleToggleActive(v)}
                        >
                          <Power size={15} />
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

      {/* Add Product + Multiple Variants Modal */}
      {showProductModal && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card modal-lg">
            <div className="modal-header">
              <h3 className="modal-title">
                {prodForm.id ? `Add Variants to ${prodForm.name}` : 'Add Clothing Product & Variants'}
              </h3>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setShowProductModal(false)}
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSaveProductWithVariants}>
              <div className="modal-body grid" style={{ gap: 16 }}>
                <div className="grid grid-3">
                  <div className="form-group">
                    <label className="form-label">Product Name *</label>
                    <input
                      className="input"
                      required
                      value={prodForm.name}
                      onChange={(e) => setProdForm({ ...prodForm, name: e.target.value })}
                      placeholder="e.g. Slim Fit Denim Jacket"
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Brand</label>
                    <input
                      className="input"
                      value={prodForm.brand}
                      onChange={(e) => setProdForm({ ...prodForm, brand: e.target.value })}
                      placeholder="e.g. ZEE DENIM"
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Category *</label>
                    <select
                      className="select"
                      value={prodForm.category}
                      onChange={(e) => setProdForm({ ...prodForm, category: e.target.value })}
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-3">
                  <div className="form-group">
                    <label className="form-label">GST Rate (%)</label>
                    <select
                      className="select"
                      value={prodForm.gstRate}
                      onChange={(e) => setProdForm({ ...prodForm, gstRate: e.target.value })}
                    >
                      {(settings.gstRates || [0, 5, 12, 18]).map((r) => (
                        <option key={r} value={r}>
                          {r}% GST
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label">Product Image URL</label>
                    <input
                      className="input"
                      value={prodForm.imageUrl}
                      onChange={(e) => setProdForm({ ...prodForm, imageUrl: e.target.value })}
                      placeholder="https://..."
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Or Upload Image</label>
                    <input
                      type="file"
                      accept="image/*"
                      className="input"
                      onChange={(e) =>
                        handleImageFile(e, (url) => setProdForm({ ...prodForm, imageUrl: url }))
                      }
                    />
                  </div>
                </div>

                <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: 14 }}>
                  <div className="flex items-center justify-between mb-3">
                    <strong style={{ fontSize: 14 }}>Size & Color Combinations</strong>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() =>
                        setVariantRows((prev) => [
                          ...prev,
                          makeBlankVariantRow({
                            purchasePrice: prev[0]?.purchasePrice || '',
                            sellingPrice: prev[0]?.sellingPrice || '',
                          }),
                        ])
                      }
                    >
                      <Plus size={14} /> Add Variant Row
                    </button>
                  </div>

                  <div className="grid" style={{ gap: 10 }}>
                    {variantRows.map((row, idx) => (
                      <div
                        key={idx}
                        style={{
                          background: '#141414',
                          border: '1px solid var(--border-color)',
                          borderRadius: 10,
                          padding: 12,
                        }}
                      >
                        <div className="grid grid-4" style={{ gap: 10 }}>
                          <div className="form-group">
                            <label className="form-label">Size</label>
                            <select
                              className="select"
                              value={row.size}
                              onChange={(e) => {
                                const next = [...variantRows];
                                next[idx].size = e.target.value;
                                setVariantRows(next);
                              }}
                            >
                              {SIZES.map((s) => (
                                <option key={s} value={s}>
                                  {s}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="form-group">
                            <label className="form-label">Color *</label>
                            <input
                              className="input"
                              required
                              value={row.color}
                              onChange={(e) => {
                                const next = [...variantRows];
                                next[idx].color = e.target.value;
                                setVariantRows(next);
                              }}
                              placeholder="e.g. Black"
                            />
                          </div>
                          <div className="form-group">
                            <label className="form-label">SKU (auto if blank)</label>
                            <input
                              className="input mono"
                              value={row.sku}
                              onChange={(e) => {
                                const next = [...variantRows];
                                next[idx].sku = e.target.value;
                                setVariantRows(next);
                              }}
                              placeholder="Auto-generated"
                            />
                          </div>
                          <div className="form-group">
                            <label className="form-label">Barcode</label>
                            <div className="flex gap-2">
                              <input
                                className="input mono"
                                value={row.barcode}
                                onChange={(e) => {
                                  const next = [...variantRows];
                                  next[idx].barcode = e.target.value;
                                  setVariantRows(next);
                                }}
                              />
                              <button
                                type="button"
                                className="icon-btn"
                                title="Generate Barcode"
                                onClick={() => {
                                  const next = [...variantRows];
                                  next[idx].barcode = generateEan13();
                                  setVariantRows(next);
                                }}
                              >
                                <RefreshCw size={14} />
                              </button>
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-4 mt-2" style={{ gap: 10, alignItems: 'end' }}>
                          <div className="form-group">
                            <label className="form-label">Purchase Price</label>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              className="input"
                              value={row.purchasePrice}
                              onChange={(e) => {
                                const next = [...variantRows];
                                next[idx].purchasePrice = e.target.value;
                                setVariantRows(next);
                              }}
                              placeholder="0.00"
                            />
                          </div>
                          <div className="form-group">
                            <label className="form-label">Selling Price *</label>
                            <input
                              type="number"
                              step="0.01"
                              min="0.01"
                              required
                              className="input"
                              value={row.sellingPrice}
                              onChange={(e) => {
                                const next = [...variantRows];
                                next[idx].sellingPrice = e.target.value;
                                setVariantRows(next);
                              }}
                              placeholder="0.00"
                            />
                          </div>
                          <div className="form-group">
                            <label className="form-label">Initial Stock</label>
                            <input
                              type="number"
                              min="0"
                              className="input"
                              value={row.stockQty}
                              onChange={(e) => {
                                const next = [...variantRows];
                                next[idx].stockQty = e.target.value;
                                setVariantRows(next);
                              }}
                            />
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <div className="form-group" style={{ flex: 1 }}>
                              <label className="form-label">Alert At</label>
                              <input
                                type="number"
                                min="0"
                                className="input"
                                value={row.lowStockThreshold}
                                onChange={(e) => {
                                  const next = [...variantRows];
                                  next[idx].lowStockThreshold = e.target.value;
                                  setVariantRows(next);
                                }}
                              />
                            </div>
                            {variantRows.length > 1 && (
                              <button
                                type="button"
                                className="icon-btn"
                                title="Remove row"
                                onClick={() =>
                                  setVariantRows((prev) => prev.filter((_, i) => i !== idx))
                                }
                              >
                                <Trash2 size={14} className="text-danger" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowProductModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Saving...' : 'Save Product & Variants'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Single Variant Modal */}
      {editingVariant && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card">
            <div className="modal-header">
              <h3 className="modal-title">Edit Variant — {editingVariant.sku}</h3>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setEditingVariant(null)}
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSaveSingleVariant}>
              <div className="modal-body grid" style={{ gap: 12 }}>
                <div className="grid grid-2">
                  <div className="form-group">
                    <label className="form-label">Product Name</label>
                    <input
                      className="input"
                      required
                      value={editingVariant.productName}
                      onChange={(e) =>
                        setEditingVariant({ ...editingVariant, productName: e.target.value })
                      }
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Brand</label>
                    <input
                      className="input"
                      value={editingVariant.brand || ''}
                      onChange={(e) =>
                        setEditingVariant({ ...editingVariant, brand: e.target.value })
                      }
                    />
                  </div>
                </div>

                <div className="grid grid-3">
                  <div className="form-group">
                    <label className="form-label">Category</label>
                    <select
                      className="select"
                      value={editingVariant.category}
                      onChange={(e) =>
                        setEditingVariant({ ...editingVariant, category: e.target.value })
                      }
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label">Size</label>
                    <select
                      className="select"
                      value={editingVariant.size}
                      onChange={(e) =>
                        setEditingVariant({ ...editingVariant, size: e.target.value })
                      }
                    >
                      {SIZES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label">Color</label>
                    <input
                      className="input"
                      required
                      value={editingVariant.color}
                      onChange={(e) =>
                        setEditingVariant({ ...editingVariant, color: e.target.value })
                      }
                    />
                  </div>
                </div>

                <div className="grid grid-2">
                  <div className="form-group">
                    <label className="form-label">SKU</label>
                    <input
                      className="input mono"
                      required
                      value={editingVariant.sku}
                      onChange={(e) =>
                        setEditingVariant({ ...editingVariant, sku: e.target.value })
                      }
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Barcode</label>
                    <div className="flex gap-2">
                      <input
                        className="input mono"
                        value={editingVariant.barcode}
                        onChange={(e) =>
                          setEditingVariant({ ...editingVariant, barcode: e.target.value })
                        }
                      />
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() =>
                          setEditingVariant({ ...editingVariant, barcode: generateEan13() })
                        }
                      >
                        <RefreshCw size={14} />
                      </button>
                    </div>
                  </div>
                </div>

                <div className="grid grid-4">
                  <div className="form-group">
                    <label className="form-label">Purchase Price</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      className="input"
                      value={editingVariant.purchasePrice}
                      onChange={(e) =>
                        setEditingVariant({ ...editingVariant, purchasePrice: e.target.value })
                      }
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Selling Price</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      className="input"
                      value={editingVariant.sellingPrice}
                      onChange={(e) =>
                        setEditingVariant({ ...editingVariant, sellingPrice: e.target.value })
                      }
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">GST (%)</label>
                    <select
                      className="select"
                      value={editingVariant.gstRate}
                      onChange={(e) =>
                        setEditingVariant({ ...editingVariant, gstRate: e.target.value })
                      }
                    >
                      {(settings.gstRates || [0, 5, 12, 18]).map((r) => (
                        <option key={r} value={r}>
                          {r}%
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label">Alert At</label>
                    <input
                      type="number"
                      min="0"
                      className="input"
                      value={editingVariant.lowStockThreshold}
                      onChange={(e) =>
                        setEditingVariant({ ...editingVariant, lowStockThreshold: e.target.value })
                      }
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setEditingVariant(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Updating...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Barcode Preview / Print Label Modal */}
      {barcodeModalVariant && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card modal-sm">
            <div className="modal-header">
              <h3 className="modal-title">Barcode Label</h3>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setBarcodeModalVariant(null)}
              >
                <X size={18} />
              </button>
            </div>
            <div className="modal-body" style={{ textAlign: 'center' }}>
              <div
                className="print-area"
                style={{
                  background: '#fff',
                  color: '#111',
                  borderRadius: 10,
                  padding: 18,
                  display: 'inline-block',
                }}
              >
                <div style={{ fontWeight: 800, fontSize: 13, letterSpacing: '0.06em' }}>
                  ZEE BILLING
                </div>
                <div style={{ fontWeight: 700, fontSize: 14, marginTop: 4 }}>
                  {barcodeModalVariant.productName}
                </div>
                <div style={{ fontSize: 12, color: '#444', marginBottom: 8 }}>
                  Size: {barcodeModalVariant.size} | Color: {barcodeModalVariant.color} |{' '}
                  {formatCurrency(barcodeModalVariant.sellingPriceMinor, settings)}
                </div>
                <BarcodeSvg value={barcodeModalVariant.barcode} />
                <div className="mono" style={{ fontSize: 11, color: '#555', marginTop: 4 }}>
                  SKU: {barcodeModalVariant.sku}
                </div>
              </div>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setBarcodeModalVariant(null)}
              >
                Close
              </button>
              <button type="button" className="btn btn-primary" onClick={() => window.print()}>
                <Printer size={16} /> Print Label
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
