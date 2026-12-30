import React, { useState } from 'react';
import { Download, Printer, X } from 'lucide-react';
import { formatCurrency } from '../utils/currency.js';
import { downloadInvoicePdf } from '../utils/exportUtils.js';

export default function InvoiceModal({ sale, settings, onClose }) {
  const [layout, setLayout] = useState(settings?.defaultPrintLayout || 'thermal');

  if (!sale) return null;

  const shopName = settings?.shopName || 'ZEE BILLING';

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-card modal-lg">
        <div className="modal-header">
          <div className="flex items-center gap-3 wrap">
            <h3 className="modal-title">Invoice {sale.invoiceNumber}</h3>
            <div className="tabs">
              <button
                type="button"
                className={`tab-btn ${layout === 'thermal' ? 'active' : ''}`}
                onClick={() => setLayout('thermal')}
              >
                80mm Thermal
              </button>
              <button
                type="button"
                className={`tab-btn ${layout === 'a4' ? 'active' : ''}`}
                onClick={() => setLayout('a4')}
              >
                A4 Tax Invoice
              </button>
            </div>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close invoice">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body" style={{ background: '#121212' }}>
          <div className={`invoice-paper print-area ${layout === 'thermal' ? 'thermal' : ''}`}>
            {/* Header */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                borderBottom: '2px solid #111',
                paddingBottom: 12,
                marginBottom: 12,
                flexDirection: layout === 'thermal' ? 'column' : 'row',
                textAlign: layout === 'thermal' ? 'center' : 'left',
              }}
            >
              <div style={{ width: layout === 'thermal' ? '100%' : 'auto' }}>
                {settings?.shopLogo && (
                  <img
                    src={settings.shopLogo}
                    alt="Shop logo"
                    style={{ maxHeight: 44, marginBottom: 6, objectFit: 'contain' }}
                  />
                )}
                <div style={{ fontSize: layout === 'thermal' ? 18 : 22, fontWeight: 800, letterSpacing: '0.06em' }}>
                  ZEE BILLING
                </div>
                {shopName.toUpperCase() !== 'ZEE BILLING' && (
                  <div style={{ fontWeight: 700, fontSize: 13 }}>{shopName}</div>
                )}
                <div style={{ color: '#444', marginTop: 2 }}>{settings?.shopAddress}</div>
                <div style={{ color: '#444' }}>
                  Ph: {settings?.contactNumber} {settings?.gstin ? `| GSTIN: ${settings.gstin}` : ''}
                </div>
              </div>

              <div
                style={{
                  textAlign: layout === 'thermal' ? 'center' : 'right',
                  width: layout === 'thermal' ? '100%' : 'auto',
                  marginTop: layout === 'thermal' ? 8 : 0,
                }}
              >
                <div style={{ fontWeight: 800, fontSize: 14 }}>TAX INVOICE</div>
                <div>
                  <strong>No:</strong> {sale.invoiceNumber}
                </div>
                <div>
                  <strong>Date:</strong> {new Date(sale.createdAt).toLocaleString()}
                </div>
              </div>
            </div>

            {/* Customer & Payment */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 8,
                marginBottom: 12,
                paddingBottom: 8,
                borderBottom: '1px dashed #999',
              }}
            >
              <div>
                <div>
                  <strong>Customer:</strong> {sale.customerName || 'Walk-in Customer'}
                </div>
                {sale.customerPhone && (
                  <div>
                    <strong>Mobile:</strong> {sale.customerPhone}
                  </div>
                )}
              </div>
              <div style={{ textAlign: layout === 'thermal' ? 'left' : 'right' }}>
                <div>
                  <strong>Payment:</strong> {sale.paymentMethod} (Tender Recorded)
                </div>
                <div>
                  <strong>Cashier:</strong> {sale.cashierName || '-'}
                </div>
              </div>
            </div>

            {/* Items */}
            <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 12 }}>
              <thead>
                <tr style={{ borderBottom: '1px solid #111', textAlign: 'left' }}>
                  <th style={{ padding: '6px 4px' }}>Item</th>
                  <th style={{ padding: '6px 4px', textAlign: 'center' }}>Qty</th>
                  {layout === 'a4' && <th style={{ padding: '6px 4px', textAlign: 'right' }}>Rate</th>}
                  {layout === 'a4' && <th style={{ padding: '6px 4px', textAlign: 'right' }}>Disc</th>}
                  <th style={{ padding: '6px 4px', textAlign: 'right' }}>GST</th>
                  <th style={{ padding: '6px 4px', textAlign: 'right' }}>Amount</th>
                </tr>
              </thead>
              <tbody>
                {(sale.items || []).map((item, idx) => (
                  <tr key={idx} style={{ borderBottom: '1px solid #e5e5e5' }}>
                    <td style={{ padding: '6px 4px' }}>
                      <div style={{ fontWeight: 600 }}>{item.productName}</div>
                      <div style={{ fontSize: 11, color: '#555' }}>
                        {item.sku} | {item.size}/{item.color}
                      </div>
                    </td>
                    <td style={{ padding: '6px 4px', textAlign: 'center' }}>{item.quantity}</td>
                    {layout === 'a4' && (
                      <td style={{ padding: '6px 4px', textAlign: 'right' }}>
                        {formatCurrency(item.unitSellingPriceMinor, settings)}
                      </td>
                    )}
                    {layout === 'a4' && (
                      <td style={{ padding: '6px 4px', textAlign: 'right' }}>
                        {formatCurrency(item.lineTotalDiscountMinor || 0, settings)}
                      </td>
                    )}
                    <td style={{ padding: '6px 4px', textAlign: 'right' }}>{item.gstRate}%</td>
                    <td style={{ padding: '6px 4px', textAlign: 'right', fontWeight: 600 }}>
                      {formatCurrency(item.lineTotalMinor, settings)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Totals */}
            <div style={{ marginLeft: 'auto', maxWidth: layout === 'thermal' ? '100%' : 280 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '2px 0' }}>
                <span>Gross Subtotal</span>
                <span>{formatCurrency(sale.grossSubtotalMinor, settings)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '2px 0' }}>
                <span>Total Discount</span>
                <span>-{formatCurrency(sale.totalDiscountMinor, settings)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '2px 0' }}>
                <span>Taxable Value</span>
                <span>{formatCurrency(sale.taxableSubtotalMinor, settings)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '2px 0' }}>
                <span>GST Tax</span>
                <span>{formatCurrency(sale.taxTotalMinor, settings)}</span>
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  padding: '8px 0 4px',
                  marginTop: 6,
                  borderTop: '2px solid #111',
                  fontSize: 16,
                  fontWeight: 800,
                }}
              >
                <span>GRAND TOTAL</span>
                <span>{formatCurrency(sale.grandTotalMinor, settings)}</span>
              </div>
            </div>

            {settings?.invoiceFooter && (
              <div
                style={{
                  marginTop: 14,
                  paddingTop: 10,
                  borderTop: '1px dashed #aaa',
                  textAlign: 'center',
                  fontSize: 11.5,
                  color: '#444',
                }}
              >
                {settings.invoiceFooter}
              </div>
            )}
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Close
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => downloadInvoicePdf(sale, settings, layout)}
          >
            <Download size={16} />
            Download PDF
          </button>
          <button type="button" className="btn btn-primary" onClick={() => window.print()}>
            <Printer size={16} />
            Print Invoice
          </button>
        </div>
      </div>
    </div>
  );
}
