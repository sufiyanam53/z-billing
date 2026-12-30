import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, CheckCircle2, Plus, Search, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.jsx';
import { useStore } from '../contexts/StoreContext.jsx';
import { useToast } from '../contexts/ToastContext.jsx';
import { dataService } from '../services/dataService.js';
import { PAYMENT_METHODS, RETURN_CONDITIONS } from '../utils/constants.js';
import { formatCurrency } from '../utils/currency.js';
import { calculateReturnAndExchange, getReturnableQty } from '../utils/returns.js';
import { EmptyState } from '../components/CommonStates.jsx';

export default function ReturnsPage() {
  const { user } = useAuth();
  const { sales, variants, returns, settings } = useStore();
  const { notify } = useToast();

  const [invoiceQuery, setInvoiceQuery] = useState('');
  const [selectedSale, setSelectedSale] = useState(null);
  const [returnInputs, setReturnInputs] = useState({});
  const [exchangeCart, setExchangeCart] = useState([]);
  const [settlementMethod, setSettlementMethod] = useState('Cash');
  const [notes, setNotes] = useState('');
  const [processing, setProcessing] = useState(false);

  const activeInStockVariants = useMemo(
    () => variants.filter((v) => v.active !== false && (v.stockQty || 0) > 0),
    [variants]
  );

  const loadSaleIntoForm = (sale) => {
    setSelectedSale(sale);
    const initial = {};
    (sale.items || []).forEach((_, idx) => {
      initial[idx] = { returnQty: 0, condition: 'Resellable' };
    });
    setReturnInputs(initial);
    setExchangeCart([]);
    setNotes('');
  };

  const handleInvoiceSearch = async (e) => {
    e.preventDefault();
    const q = invoiceQuery.trim();
    if (!q) return;
    const localMatch = sales.find((s) => s.invoiceNumber?.toLowerCase() === q.toLowerCase());
    if (localMatch) {
      loadSaleIntoForm(localMatch);
      return;
    }
    const remote = await dataService.findSaleByInvoiceNumber(q);
    if (remote) {
      loadSaleIntoForm(remote);
    } else {
      notify(`No invoice found matching "${q}".`, 'error');
    }
  };

  const returnRequests = useMemo(() => {
    return Object.entries(returnInputs).map(([idxStr, val]) => ({
      lineIndex: Number(idxStr),
      returnQty: Math.round(Number(val.returnQty) || 0),
      condition: val.condition || 'Resellable',
    }));
  }, [returnInputs]);

  const enrichedExchangeItems = useMemo(() => {
    return exchangeCart
      .map((ex) => {
        const v = variants.find((item) => item.id === ex.variantId);
        if (!v) return null;
        return {
          variantId: v.id,
          productName: v.productName,
          sku: v.sku,
          size: v.size,
          color: v.color,
          unitSellingPriceMinor: v.sellingPriceMinor,
          purchasePriceMinor: v.purchasePriceMinor,
          gstRate: v.gstRate ?? settings.defaultGstRate ?? 5,
          quantity: Math.round(Number(ex.quantity) || 0),
        };
      })
      .filter(Boolean);
  }, [exchangeCart, variants, settings.defaultGstRate]);

  const summary = useMemo(() => {
    if (!selectedSale) return null;
    return calculateReturnAndExchange(
      selectedSale,
      returnRequests,
      enrichedExchangeItems,
      settings.defaultGstRate ?? 5
    );
  }, [selectedSale, returnRequests, enrichedExchangeItems, settings.defaultGstRate]);

  const handleSubmitReturn = async () => {
    if (!selectedSale || !summary?.valid) {
      notify(summary?.errors?.[0] || 'Select valid return quantities first.', 'error');
      return;
    }
    setProcessing(true);
    try {
      await dataService.processReturnExchangeAtomic({
        saleId: selectedSale.id,
        returnRequests,
        exchangeItems: enrichedExchangeItems,
        settlementMethod,
        notes,
        actor: user,
      });
      notify('Return / exchange processed & stock updated.', 'success');
      setSelectedSale(null);
      setInvoiceQuery('');
      setExchangeCart([]);
    } catch (err) {
      notify(err.message || 'Failed to process return.', 'error');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="grid" style={{ gap: 18 }}>
      {/* Invoice Search */}
      <div className="card">
        <div className="card-header">
          <h2 className="card-title">
            <ArrowLeftRight size={18} className="text-green" />
            Search Invoice for Return / Exchange
          </h2>
        </div>
        <form onSubmit={handleInvoiceSearch} className="flex items-center gap-2 wrap">
          <div className="input-icon-wrap" style={{ flex: 1, minWidth: 250 }}>
            <Search size={15} />
            <input
              className="input mono"
              placeholder="Enter original invoice number (e.g. ZB-1001)..."
              value={invoiceQuery}
              onChange={(e) => setInvoiceQuery(e.target.value)}
            />
          </div>
          <button type="submit" className="btn btn-primary">
            Find Invoice
          </button>
        </form>

        {sales.length > 0 && (
          <div className="flex items-center gap-2 wrap mt-3">
            <span className="text-secondary" style={{ fontSize: 12 }}>
              Recent invoices:
            </span>
            {sales.slice(0, 6).map((s) => (
              <button
                key={s.id}
                type="button"
                className="btn btn-secondary btn-sm mono"
                onClick={() => {
                  setInvoiceQuery(s.invoiceNumber);
                  loadSaleIntoForm(s);
                }}
              >
                {s.invoiceNumber}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Active Return & Exchange Workspace */}
      {selectedSale && (
        <div className="grid grid-2" style={{ alignItems: 'start' }}>
          <div className="card">
            <div className="card-header">
              <h3 className="card-title">
                Original Invoice <span className="mono text-green">{selectedSale.invoiceNumber}</span>
              </h3>
              <span className="text-secondary" style={{ fontSize: 12.5 }}>
                {selectedSale.customerName} • {new Date(selectedSale.createdAt).toLocaleDateString()}
              </span>
            </div>

            <div className="table-wrap mb-4">
              <table className="table">
                <thead>
                  <tr>
                    <th>Item</th>
                    <th>Sold / Rem</th>
                    <th>Return Qty</th>
                    <th>Condition</th>
                  </tr>
                </thead>
                <tbody>
                  {(selectedSale.items || []).map((item, idx) => {
                    const rem = getReturnableQty(item);
                    const state = returnInputs[idx] || { returnQty: 0, condition: 'Resellable' };
                    return (
                      <tr key={idx}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{item.productName}</div>
                          <div className="text-secondary" style={{ fontSize: 11.5 }}>
                            {item.size}/{item.color} • Paid{' '}
                            {formatCurrency(item.lineTotalMinor, settings)}
                          </div>
                        </td>
                        <td className="mono">
                          {item.quantity} / <strong className="text-green">{rem}</strong>
                        </td>
                        <td>
                          <input
                            type="number"
                            min="0"
                            max={rem}
                            disabled={rem === 0}
                            className="input"
                            style={{ width: 72 }}
                            value={state.returnQty}
                            onChange={(e) =>
                              setReturnInputs({
                                ...returnInputs,
                                [idx]: { ...state, returnQty: e.target.value },
                              })
                            }
                          />
                        </td>
                        <td>
                          <select
                            className="select"
                            disabled={rem === 0}
                            value={state.condition}
                            onChange={(e) =>
                              setReturnInputs({
                                ...returnInputs,
                                [idx]: { ...state, condition: e.target.value },
                              })
                            }
                          >
                            {RETURN_CONDITIONS.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Replacement Items for Size/Color Exchange */}
            <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: 14 }}>
              <div className="flex items-center justify-between mb-2">
                <strong style={{ fontSize: 14 }}>Exchange Replacement Items (Optional)</strong>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() =>
                    setExchangeCart((prev) => [
                      ...prev,
                      { variantId: activeInStockVariants[0]?.id || '', quantity: 1 },
                    ])
                  }
                >
                  <Plus size={14} /> Add Replacement
                </button>
              </div>

              {exchangeCart.length === 0 ? (
                <div className="text-secondary" style={{ fontSize: 12.5 }}>
                  Leave empty for a standard refund return, or add replacement size/color variants for an exchange.
                </div>
              ) : (
                <div className="grid" style={{ gap: 8 }}>
                  {exchangeCart.map((ex, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <select
                        className="select"
                        style={{ flex: 1 }}
                        value={ex.variantId}
                        onChange={(e) => {
                          const next = [...exchangeCart];
                          next[idx].variantId = e.target.value;
                          setExchangeCart(next);
                        }}
                      >
                        {activeInStockVariants.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.productName} ({v.size}/{v.color}) —{' '}
                            {formatCurrency(v.sellingPriceMinor, settings)} [Stock: {v.stockQty}]
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min="1"
                        className="input"
                        style={{ width: 70 }}
                        value={ex.quantity}
                        onChange={(e) => {
                          const next = [...exchangeCart];
                          next[idx].quantity = e.target.value;
                          setExchangeCart(next);
                        }}
                      />
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() =>
                          setExchangeCart((prev) => prev.filter((_, i) => i !== idx))
                        }
                      >
                        <Trash2 size={14} className="text-danger" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Settlement Summary Card */}
          <div className="card">
            <h3 className="card-title mb-3">Return & Exchange Settlement</h3>

            {!summary?.valid ? (
              <div className="text-secondary" style={{ fontSize: 13.5 }}>
                {summary?.errors?.[0] || 'Select return quantity to compute settlement.'}
              </div>
            ) : (
              <div className="grid" style={{ gap: 12 }}>
                <div
                  style={{
                    background: '#141414',
                    padding: 12,
                    borderRadius: 10,
                    border: '1px solid var(--border-color)',
                  }}
                >
                  <div className="flex justify-between mb-2">
                    <span className="text-secondary">Returned Items Value</span>
                    <span style={{ fontWeight: 700 }}>
                      {formatCurrency(summary.totalRefundMinor, settings)}
                    </span>
                  </div>
                  <div className="flex justify-between mb-2">
                    <span className="text-secondary">Exchange Replacement Total</span>
                    <span style={{ fontWeight: 700 }}>
                      {formatCurrency(summary.exchangeTotalMinor, settings)}
                    </span>
                  </div>
                  <div
                    className="flex justify-between"
                    style={{
                      borderTop: '1px solid var(--border-color)',
                      paddingTop: 8,
                      fontSize: 17,
                      fontWeight: 800,
                    }}
                  >
                    <span>
                      {summary.amountToCollectMinor > 0
                        ? 'Collect Difference'
                        : summary.amountToRefundMinor > 0
                        ? 'Refund to Customer'
                        : 'Even Exchange'}
                    </span>
                    <span
                      className={
                        summary.amountToCollectMinor > 0 ? 'text-green' : 'text-warning'
                      }
                    >
                      {formatCurrency(
                        summary.amountToCollectMinor || summary.amountToRefundMinor,
                        settings
                      )}
                    </span>
                  </div>
                </div>

                <div style={{ fontSize: 12.5 }}>
                  <strong>Stock Impact:</strong>
                  {summary.refundLines.map((rl, i) => (
                    <div key={i} className="text-secondary">
                      • {rl.productName} ({rl.size}/{rl.color}) × {rl.returnQty} —{' '}
                      {rl.restoreStock ? (
                        <span className="text-green">Restores +{rl.returnQty} sellable stock</span>
                      ) : (
                        <span className="text-danger">
                          {rl.condition} (Logged, NOT added to sellable stock)
                        </span>
                      )}
                    </div>
                  ))}
                  {summary.exchangeLines.map((ex, i) => (
                    <div key={`ex-${i}`} className="text-warning">
                      • Replacement: {ex.productName} ({ex.size}/{ex.color}) × {ex.quantity} —
                      Deducts -{ex.quantity} stock
                    </div>
                  ))}
                </div>

                <div className="grid grid-2">
                  <div className="form-group">
                    <label className="form-label">Settlement Method</label>
                    <select
                      className="select"
                      value={settlementMethod}
                      onChange={(e) => setSettlementMethod(e.target.value)}
                    >
                      {PAYMENT_METHODS.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label">Notes</label>
                    <input
                      className="input"
                      placeholder="Size too tight, etc."
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                    />
                  </div>
                </div>

                <button
                  type="button"
                  className="btn btn-primary btn-lg w-full"
                  disabled={processing}
                  onClick={handleSubmitReturn}
                >
                  <CheckCircle2 size={18} />
                  {processing ? 'Processing...' : 'Confirm Return / Exchange'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Return & Exchange History */}
      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Return & Exchange History ({returns.length})</h2>
        </div>

        {returns.length === 0 ? (
          <EmptyState
            icon={ArrowLeftRight}
            title="No returns or exchanges yet"
            description="Search any invoice above to process partial returns or size/color exchanges."
          />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Original Inv #</th>
                  <th>Type</th>
                  <th>Returned Items</th>
                  <th>Exchange Items</th>
                  <th>Settlement</th>
                  <th>Processed By</th>
                </tr>
              </thead>
              <tbody>
                {returns.map((r) => (
                  <tr key={r.id}>
                    <td className="text-secondary">{new Date(r.createdAt).toLocaleString()}</td>
                    <td className="mono text-green">{r.invoiceNumber}</td>
                    <td>
                      <span
                        className={`badge ${
                          r.type === 'exchange' ? 'badge-info' : 'badge-warning'
                        }`}
                      >
                        {r.type}
                      </span>
                    </td>
                    <td>
                      {(r.refundLines || []).map((rl, i) => (
                        <div key={i} style={{ fontSize: 12 }}>
                          {rl.productName} ({rl.size}/{rl.color}) × {rl.returnQty} [{rl.condition}]
                        </div>
                      ))}
                    </td>
                    <td>
                      {r.exchangeLines?.length
                        ? r.exchangeLines.map((ex, i) => (
                            <div key={i} style={{ fontSize: 12 }}>
                              {ex.productName} ({ex.size}/{ex.color}) × {ex.quantity}
                            </div>
                          ))
                        : '-'}
                    </td>
                    <td>
                      {r.amountToCollectMinor > 0 ? (
                        <span className="text-green">
                          +{formatCurrency(r.amountToCollectMinor, settings)} collected
                        </span>
                      ) : r.amountToRefundMinor > 0 ? (
                        <span className="text-warning">
                          -{formatCurrency(r.amountToRefundMinor, settings)} refunded
                        </span>
                      ) : (
                        'Even'
                      )}
                    </td>
                    <td className="text-secondary">{r.processedByName || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
