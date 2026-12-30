import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Barcode,
  Camera,
  CheckCircle2,
  CreditCard,
  Info,
  Minus,
  Plus,
  ShoppingCart,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.jsx';
import { useStore } from '../contexts/StoreContext.jsx';
import { useToast } from '../contexts/ToastContext.jsx';
import { dataService } from '../services/dataService.js';
import { calculateBill, validateCartStock } from '../utils/billing.js';
import { resolveScannedVariant } from '../utils/barcode.js';
import { CATEGORIES, PAYMENT_METHODS } from '../utils/constants.js';
import { formatCurrency, toMinorUnits } from '../utils/currency.js';
import { useBarcodeScanner } from '../hooks/useBarcodeScanner.js';
import BarcodeScannerModal from '../components/BarcodeScannerModal.jsx';
import InvoiceModal from '../components/InvoiceModal.jsx';

export default function PosPage() {
  const { user } = useAuth();
  const { variants, customers, settings } = useStore();
  const { notify } = useToast();

  const searchInputRef = useRef(null);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [sizeFilter, setSizeFilter] = useState('All');

  const [cart, setCart] = useState([]);
  const [billDiscountType, setBillDiscountType] = useState('flat');
  const [billDiscountInput, setBillDiscountInput] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [completedSale, setCompletedSale] = useState(null);

  // Quick customer registration modal
  const [showNewCust, setShowNewCust] = useState(false);
  const [newCustForm, setNewCustForm] = useState({ name: '', phone: '' });

  // Barcode camera scanner + feedback
  const [showScanner, setShowScanner] = useState(false);
  const [scanFeedback, setScanFeedback] = useState(null);

  const variantsMap = useMemo(() => new Map(variants.map((v) => [v.id, v])), [variants]);

  const activeVariants = useMemo(() => {
    const q = search.trim().toLowerCase();
    return variants.filter((v) => {
      if (v.active === false) return false;
      if (categoryFilter !== 'All' && v.category !== categoryFilter) return false;
      if (sizeFilter !== 'All' && v.size !== sizeFilter) return false;
      if (!q) return true;
      return (
        v.productName?.toLowerCase().includes(q) ||
        v.sku?.toLowerCase().includes(q) ||
        v.barcode?.toLowerCase().includes(q) ||
        v.color?.toLowerCase().includes(q)
      );
    });
  }, [variants, search, categoryFilter, sizeFilter]);

  const addVariantToCart = useCallback(
    (variant) => {
      if (variant.active === false) {
        notify('This variant is inactive and cannot be billed.', 'warning');
        return false;
      }
      if ((variant.stockQty || 0) <= 0) {
        notify(`${variant.productName} (${variant.size}/${variant.color}) is out of stock.`, 'error');
        return false;
      }

      let addedOk = true;
      setCart((prev) => {
        const existingIdx = prev.findIndex((i) => i.variantId === variant.id);
        if (existingIdx >= 0) {
          const currentQty = prev[existingIdx].quantity;
          if (currentQty + 1 > variant.stockQty) {
            notify(
              `Cannot exceed available stock (${variant.stockQty}) for ${variant.productName}.`,
              'warning'
            );
            addedOk = false;
            return prev;
          }
          return prev.map((item, idx) =>
            idx === existingIdx ? { ...item, quantity: item.quantity + 1 } : item
          );
        }
        return [
          ...prev,
          {
            variantId: variant.id,
            productName: variant.productName,
            sku: variant.sku,
            size: variant.size,
            color: variant.color,
            unitSellingPriceMinor: variant.sellingPriceMinor,
            purchasePriceMinor: variant.purchasePriceMinor,
            gstRate: variant.gstRate ?? settings.defaultGstRate ?? 5,
            quantity: 1,
            itemDiscountType: 'flat',
            itemDiscountRaw: '',
          },
        ];
      });
      return addedOk;
    },
    [notify, settings.defaultGstRate]
  );

  const handleBarcodeLookupAndAdd = useCallback(
    async (rawCode) => {
      const code = String(rawCode || '').trim();
      if (!code) return false;

      let resolved = resolveScannedVariant(code, variants);
      if (resolved.status === 'unknown') {
        const remote = await dataService.findVariantByBarcode(code);
        if (remote) {
          resolved = resolveScannedVariant(code, [remote]);
        }
      }

      if (resolved.status !== 'found') {
        setScanFeedback({ ok: false, code, message: resolved.message });
        notify(resolved.message, resolved.status === 'inactive' ? 'warning' : 'error');
        return false;
      }

      const variant = resolved.variant;
      const existingInCart = cart.find((c) => c.variantId === variant.id);
      if (existingInCart && existingInCart.quantity + 1 > variant.stockQty) {
        const msg = `Cannot exceed available stock (${variant.stockQty}) for ${variant.productName} (${variant.size}/${variant.color}).`;
        setScanFeedback({ ok: false, code, message: msg });
        notify(msg, 'warning');
        return false;
      }

      const ok = addVariantToCart(variant);
      if (ok) {
        const newQty = (existingInCart?.quantity || 0) + 1;
        const msg = `Added ${variant.productName} (${variant.size}/${variant.color}) • Qty in cart: ${newQty} / ${variant.stockQty} in stock`;
        setScanFeedback({ ok: true, code, message: msg });
        notify(msg, 'success', 2200);
      }
      return ok;
    },
    [variants, cart, addVariantToCart, notify]
  );

  // Global USB / Bluetooth keyboard-wedge barcode listener
  useBarcodeScanner({
    enabled: !showScanner && !showNewCust && !completedSale,
    onScan: (code) => handleBarcodeLookupAndAdd(code),
  });

  // Barcode scanner Enter-key quick add in search bar
  const handleSearchKeyDown = async (e) => {
    if (e.key !== 'Enter') return;
    const code = search.trim();
    if (!code) return;
    const matched = variants.find(
      (v) =>
        v.barcode?.toLowerCase() === code.toLowerCase() ||
        v.sku?.toLowerCase() === code.toLowerCase()
    );
    if (matched || /^\d{8,14}$/.test(code)) {
      e.preventDefault();
      const ok = await handleBarcodeLookupAndAdd(code);
      if (ok) setSearch('');
    }
  };

  const updateCartQty = (variantId, delta) => {
    const liveVariant = variantsMap.get(variantId);
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.variantId !== variantId) return item;
          const nextQty = item.quantity + delta;
          if (nextQty <= 0) return null;
          if (liveVariant && nextQty > liveVariant.stockQty) {
            notify(`Only ${liveVariant.stockQty} units available in stock.`, 'warning');
            return item;
          }
          return { ...item, quantity: nextQty };
        })
        .filter(Boolean)
    );
  };

  const updateCartItemField = (variantId, field, value) => {
    setCart((prev) =>
      prev.map((item) => (item.variantId === variantId ? { ...item, [field]: value } : item))
    );
  };

  const billCalculation = useMemo(() => {
    const normalizedItems = cart.map((item) => {
      const live = variantsMap.get(item.variantId);
      return {
        ...item,
        unitSellingPriceMinor: live?.sellingPriceMinor ?? item.unitSellingPriceMinor,
        purchasePriceMinor: live?.purchasePriceMinor ?? item.purchasePriceMinor,
        itemDiscountValue:
          item.itemDiscountType === 'percent'
            ? Number(item.itemDiscountRaw) || 0
            : toMinorUnits(item.itemDiscountRaw),
      };
    });

    const billDiscVal =
      billDiscountType === 'percent'
        ? Number(billDiscountInput) || 0
        : toMinorUnits(billDiscountInput);

    return calculateBill(normalizedItems, {
      billDiscountType,
      billDiscountValue: billDiscVal,
      defaultGstRate: settings.defaultGstRate ?? 5,
    });
  }, [cart, variantsMap, billDiscountType, billDiscountInput, settings.defaultGstRate]);

  const handleQuickCreateCustomer = async (e) => {
    e.preventDefault();
    if (!newCustForm.name.trim()) {
      notify('Customer name is required.', 'error');
      return;
    }
    try {
      const created = await dataService.saveCustomer({
        name: newCustForm.name.trim(),
        phone: newCustForm.phone.trim(),
      });
      setSelectedCustomerId(created.id);
      setShowNewCust(false);
      setNewCustForm({ name: '', phone: '' });
      notify(`Customer ${created.name} added.`, 'success');
    } catch (err) {
      notify(err.message || 'Failed to add customer.', 'error');
    }
  };

  const handleCompleteSale = useCallback(async () => {
    const stockCheck = validateCartStock(cart, variantsMap);
    if (!stockCheck.valid) {
      notify(stockCheck.errors[0], 'error');
      return;
    }

    const customer = customers.find((c) => c.id === selectedCustomerId) || null;
    const preparedItems = cart.map((item) => ({
      variantId: item.variantId,
      quantity: item.quantity,
      gstRate: Number(item.gstRate),
      itemDiscountType: item.itemDiscountType,
      itemDiscountValue:
        item.itemDiscountType === 'percent'
          ? Number(item.itemDiscountRaw) || 0
          : toMinorUnits(item.itemDiscountRaw),
    }));

    const billDiscountValue =
      billDiscountType === 'percent'
        ? Number(billDiscountInput) || 0
        : toMinorUnits(billDiscountInput);

    setSubmitting(true);
    try {
      const sale = await dataService.createSaleAtomic({
        cartItems: preparedItems,
        billDiscountType,
        billDiscountValue,
        paymentMethod,
        customerId: customer?.id || null,
        customerName: customer?.name || 'Walk-in Customer',
        customerPhone: customer?.phone || '',
        actor: user,
      });

      setCompletedSale(sale);
      setCart([]);
      setBillDiscountInput('');
      setSelectedCustomerId('');
      setScanFeedback(null);
      notify(`Invoice ${sale.invoiceNumber} completed & stock updated!`, 'success');
      searchInputRef.current?.focus();
    } catch (err) {
      notify(err.message || 'Checkout failed.', 'error');
    } finally {
      setSubmitting(false);
    }
  }, [
    cart,
    variantsMap,
    customers,
    selectedCustomerId,
    billDiscountType,
    billDiscountInput,
    paymentMethod,
    user,
    notify,
  ]);

  // Fast cashier keyboard shortcuts: F2 focus search, F3 camera scan, F9 complete sale
  useEffect(() => {
    const onShortcut = (e) => {
      if (e.key === 'F2') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'F3') {
        e.preventDefault();
        setShowScanner(true);
      } else if (e.key === 'F9' && cart.length > 0 && !submitting && !showScanner) {
        e.preventDefault();
        handleCompleteSale();
      } else if (e.key === 'Escape' && showScanner) {
        setShowScanner(false);
      }
    };
    window.addEventListener('keydown', onShortcut);
    return () => window.removeEventListener('keydown', onShortcut);
  }, [cart.length, submitting, showScanner, handleCompleteSale]);

  return (
    <div className="pos-layout">
      {/* Left: Search, Scanner & Catalog */}
      <div className="card">
        <div className="flex items-center gap-2 mb-2 wrap">
          <div className="input-icon-wrap" style={{ flex: 1, minWidth: 220 }}>
            <Barcode size={17} className="text-green" />
            <input
              ref={searchInputRef}
              className="input"
              placeholder="Scan USB barcode or search name / SKU (F2)..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={handleSearchKeyDown}
              autoFocus
            />
          </div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setShowScanner(true)}
          >
            <Camera size={16} />
            Scan Barcode (F3)
          </button>
          {search && (
            <button type="button" className="btn btn-secondary" onClick={() => setSearch('')}>
              Clear
            </button>
          )}
        </div>

        <div className="flex items-center justify-between wrap gap-2 mb-3 text-muted" style={{ fontSize: 11.5 }}>
          <span>Shortcuts: <strong className="text-secondary">F2</strong> Search • <strong className="text-secondary">F3</strong> Camera Scan • <strong className="text-secondary">F9</strong> Complete Sale</span>
          <span>USB / Bluetooth keyboard scanners active</span>
        </div>

        {scanFeedback && (
          <div
            className="mb-3 flex items-center justify-between gap-2"
            style={{
              background: scanFeedback.ok ? 'var(--green-soft)' : 'var(--danger-soft)',
              border: `1px solid ${
                scanFeedback.ok ? 'var(--green-border)' : 'rgba(255,82,82,0.4)'
              }`,
              borderRadius: 10,
              padding: '9px 12px',
              fontSize: 12.5,
            }}
          >
            <div className="flex items-center gap-2">
              {scanFeedback.ok ? (
                <CheckCircle2 size={16} className="text-green" />
              ) : (
                <AlertCircle size={16} className="text-danger" />
              )}
              <span>
                <strong>{scanFeedback.message}</strong>{' '}
                <span className="mono text-secondary">[{scanFeedback.code}]</span>
              </span>
            </div>
            <button
              type="button"
              className="icon-btn"
              style={{ width: 24, height: 24 }}
              onClick={() => setScanFeedback(null)}
            >
              <X size={13} />
            </button>
          </div>
        )}

        <div className="flex items-center justify-between wrap gap-2 mb-3">
          <div className="tabs">
            {['All', ...CATEGORIES].map((cat) => (
              <button
                key={cat}
                type="button"
                className={`tab-btn ${categoryFilter === cat ? 'active' : ''}`}
                onClick={() => setCategoryFilter(cat)}
              >
                {cat}
              </button>
            ))}
          </div>

          <select
            className="select"
            style={{ width: 120 }}
            value={sizeFilter}
            onChange={(e) => setSizeFilter(e.target.value)}
          >
            <option value="All">All Sizes</option>
            {['XS', 'S', 'M', 'L', 'XL', 'XXL'].map((s) => (
              <option key={s} value={s}>
                Size {s}
              </option>
            ))}
          </select>
        </div>

        <div className="pos-catalog-grid">
          {activeVariants.length === 0 ? (
            <div className="text-secondary" style={{ gridColumn: '1/-1', padding: 24, textAlign: 'center' }}>
              No matching products found.
            </div>
          ) : (
            activeVariants.map((v) => {
              const out = (v.stockQty || 0) <= 0;
              const low = !out && v.stockQty <= (v.lowStockThreshold ?? settings.lowStockThreshold);
              return (
                <button
                  key={v.id}
                  type="button"
                  className="product-tile"
                  disabled={out}
                  onClick={() => addVariantToCart(v)}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="badge badge-neutral">{v.category}</span>
                    <span
                      className={`badge ${
                        out ? 'badge-danger' : low ? 'badge-warning' : 'badge-green'
                      }`}
                    >
                      {out ? 'Out' : `${v.stockQty} left`}
                    </span>
                  </div>

                  <div style={{ fontWeight: 700, fontSize: 14, lineHeight: 1.25 }}>
                    {v.productName}
                  </div>
                  <div className="text-secondary" style={{ fontSize: 12 }}>
                    Size <strong>{v.size}</strong> • {v.color}
                  </div>
                  <div className="mono text-muted" style={{ fontSize: 11 }}>
                    {v.sku}
                  </div>

                  <div className="flex items-center justify-between mt-2">
                    <span className="text-green" style={{ fontWeight: 800, fontSize: 15 }}>
                      {formatCurrency(v.sellingPriceMinor, settings)}
                    </span>
                    <span className="text-secondary" style={{ fontSize: 11 }}>
                      GST {v.gstRate ?? 0}%
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Right: Cart, Discounts, Tax, Payment & Checkout */}
      <div className="card">
        <div className="card-header">
          <h2 className="card-title">
            <ShoppingCart size={18} className="text-green" />
            Current Bill ({cart.reduce((s, i) => s + i.quantity, 0)} items)
          </h2>
          {cart.length > 0 && (
            <button
              type="button"
              className="btn btn-ghost btn-sm text-danger"
              onClick={() => setCart([])}
            >
              Clear Cart
            </button>
          )}
        </div>

        {/* Customer Selector (Optional / Walk-in) */}
        <div className="flex items-center gap-2 mb-3">
          <select
            className="select"
            value={selectedCustomerId}
            onChange={(e) => setSelectedCustomerId(e.target.value)}
            aria-label="Select Customer"
          >
            <option value="">Walk-in Customer (No Registration)</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} {c.phone ? `(${c.phone})` : ''}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn btn-secondary"
            title="Quick register customer"
            onClick={() => setShowNewCust(true)}
          >
            <UserPlus size={16} />
          </button>
        </div>

        {/* Cart Items */}
        {cart.length === 0 ? (
          <div
            style={{
              padding: '32px 16px',
              textAlign: 'center',
              border: '1px dashed var(--border-color)',
              borderRadius: 10,
              color: 'var(--text-secondary)',
              marginBottom: 16,
            }}
          >
            Select items from the catalog or scan a barcode to start billing.
          </div>
        ) : (
          <div className="grid mb-3" style={{ gap: 10, maxHeight: 330, overflowY: 'auto' }}>
            {billCalculation.lines.map((line) => {
              const rawItem = cart.find((c) => c.variantId === line.variantId);
              return (
                <div
                  key={line.variantId}
                  style={{
                    background: '#141414',
                    border: '1px solid var(--border-color)',
                    borderRadius: 10,
                    padding: 10,
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 13.5 }}>{line.productName}</div>
                      <div className="text-secondary" style={{ fontSize: 11.5 }}>
                        {line.size} / {line.color} •{' '}
                        {formatCurrency(line.unitSellingPriceMinor, settings)} each
                      </div>
                    </div>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() =>
                        setCart((prev) => prev.filter((c) => c.variantId !== line.variantId))
                      }
                      aria-label="Remove item"
                    >
                      <Trash2 size={14} className="text-danger" />
                    </button>
                  </div>

                  <div className="flex items-center justify-between wrap gap-2 mt-2">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ width: 28, height: 28 }}
                        onClick={() => updateCartQty(line.variantId, -1)}
                        aria-label="Decrease quantity"
                      >
                        <Minus size={13} />
                      </button>
                      <span style={{ fontWeight: 700, minWidth: 22, textAlign: 'center' }}>
                        {line.quantity}
                      </span>
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ width: 28, height: 28 }}
                        onClick={() => updateCartQty(line.variantId, 1)}
                        aria-label="Increase quantity"
                      >
                        <Plus size={13} />
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <select
                        className="select"
                        style={{ width: 72, padding: '4px 6px', fontSize: 12 }}
                        value={rawItem?.itemDiscountType || 'flat'}
                        onChange={(e) =>
                          updateCartItemField(line.variantId, 'itemDiscountType', e.target.value)
                        }
                        title="Item discount type"
                      >
                        <option value="flat">{settings.currencySymbol}</option>
                        <option value="percent">%</option>
                      </select>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        className="input"
                        style={{ width: 74, padding: '4px 8px', fontSize: 12 }}
                        placeholder="Disc"
                        value={rawItem?.itemDiscountRaw ?? ''}
                        onChange={(e) =>
                          updateCartItemField(line.variantId, 'itemDiscountRaw', e.target.value)
                        }
                      />
                      <select
                        className="select"
                        style={{ width: 78, padding: '4px 6px', fontSize: 12 }}
                        value={rawItem?.gstRate ?? 5}
                        onChange={(e) =>
                          updateCartItemField(line.variantId, 'gstRate', Number(e.target.value))
                        }
                        title="GST rate"
                      >
                        {(settings.gstRates || [0, 5, 12, 18]).map((r) => (
                          <option key={r} value={r}>
                            {r}%
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="text-green" style={{ fontWeight: 700, fontSize: 13.5 }}>
                      {formatCurrency(line.lineTotalMinor, settings)}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Bill-level Discount */}
        <div
          style={{
            background: '#141414',
            border: '1px solid var(--border-color)',
            borderRadius: 10,
            padding: 12,
            marginBottom: 14,
          }}
        >
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="form-label">Bill-Level Discount</span>
            <div className="flex items-center gap-2">
              <select
                className="select"
                style={{ width: 76, padding: '5px 8px', fontSize: 12.5 }}
                value={billDiscountType}
                onChange={(e) => setBillDiscountType(e.target.value)}
              >
                <option value="flat">{settings.currencySymbol} Flat</option>
                <option value="percent">% Off</option>
              </select>
              <input
                type="number"
                min="0"
                step="0.01"
                className="input"
                style={{ width: 100, padding: '5px 8px', fontSize: 13 }}
                placeholder="0.00"
                value={billDiscountInput}
                onChange={(e) => setBillDiscountInput(e.target.value)}
              />
            </div>
          </div>

          <div className="grid" style={{ gap: 5, fontSize: 13 }}>
            <div className="flex justify-between text-secondary">
              <span>Gross Subtotal</span>
              <span>{formatCurrency(billCalculation.grossSubtotalMinor, settings)}</span>
            </div>
            <div className="flex justify-between text-secondary">
              <span>Total Discount (Item + Bill)</span>
              <span className="text-warning">
                -{formatCurrency(billCalculation.totalDiscountMinor, settings)}
              </span>
            </div>
            <div className="flex justify-between text-secondary">
              <span>Taxable Value</span>
              <span>{formatCurrency(billCalculation.taxableSubtotalMinor, settings)}</span>
            </div>
            <div className="flex justify-between text-secondary">
              <span>GST Tax</span>
              <span>{formatCurrency(billCalculation.taxTotalMinor, settings)}</span>
            </div>
            <div
              className="flex justify-between"
              style={{
                borderTop: '1px solid var(--border-color)',
                paddingTop: 8,
                marginTop: 4,
                fontSize: 18,
                fontWeight: 800,
              }}
            >
              <span>Grand Total</span>
              <span className="text-green">
                {formatCurrency(billCalculation.grandTotalMinor, settings)}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 mt-2 text-muted" style={{ fontSize: 11 }}>
            <Info size={13} />
            <span>Order: Item Discount → Bill Discount (proportional) → GST on Taxable Value.</span>
          </div>
        </div>

        {/* Payment Method */}
        <div className="mb-3">
          <div className="form-label mb-2">Payment Method (Tender Recorded)</div>
          <div className="grid grid-3" style={{ gap: 8 }}>
            {PAYMENT_METHODS.map((m) => (
              <button
                key={m}
                type="button"
                className={`tab-btn ${paymentMethod === m ? 'active' : ''}`}
                onClick={() => setPaymentMethod(m)}
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
              >
                <CreditCard size={14} />
                {m}
              </button>
            ))}
          </div>
          {paymentMethod !== 'Cash' && (
            <div className="text-secondary mt-2" style={{ fontSize: 11.5 }}>
              Note: Selecting {paymentMethod} records payment tender type in ZEE BILLING; verify payment on your external terminal/app.
            </div>
          )}
        </div>

        <button
          type="button"
          className="btn btn-primary btn-lg w-full"
          disabled={cart.length === 0 || submitting}
          onClick={handleCompleteSale}
        >
          <CheckCircle2 size={18} />
          {submitting
            ? 'Processing Sale...'
            : `Complete Sale • ${formatCurrency(billCalculation.grandTotalMinor, settings)}`}
        </button>
      </div>

      {/* Quick New Customer Modal */}
      {showNewCust && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card modal-sm">
            <div className="modal-header">
              <h3 className="modal-title">Quick Register Customer</h3>
              <button type="button" className="icon-btn" onClick={() => setShowNewCust(false)}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleQuickCreateCustomer}>
              <div className="modal-body grid" style={{ gap: 12 }}>
                <div className="form-group">
                  <label className="form-label">Customer Name *</label>
                  <input
                    className="input"
                    required
                    value={newCustForm.name}
                    onChange={(e) => setNewCustForm({ ...newCustForm, name: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Mobile Number</label>
                  <input
                    className="input"
                    value={newCustForm.phone}
                    onChange={(e) => setNewCustForm({ ...newCustForm, phone: e.target.value })}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setShowNewCust(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Save Customer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Camera Barcode Scanner Modal */}
      <BarcodeScannerModal
        isOpen={showScanner}
        onClose={() => setShowScanner(false)}
        onDetected={handleBarcodeLookupAndAdd}
        title="Scan Barcode — Billing / POS"
        subtitle="Scan product barcode via webcam/mobile camera or USB scanner to add to cart."
        autoCloseOnSuccess={false}
        lastScanFeedback={scanFeedback}
      />

      {/* Post-checkout Invoice Modal */}
      <InvoiceModal
        sale={completedSale}
        settings={settings}
        onClose={() => setCompletedSale(null)}
      />
    </div>
  );
}
