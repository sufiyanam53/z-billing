import React, { useMemo, useState } from 'react';
import { BarChart3, Download, FileSpreadsheet } from 'lucide-react';
import { useStore } from '../contexts/StoreContext.jsx';
import { formatCurrency } from '../utils/currency.js';
import { buildInventoryReport, buildSalesReport, filterByDateRange } from '../utils/reports.js';
import { exportReportToExcel, exportReportToPdf } from '../utils/exportUtils.js';

export default function ReportsPage() {
  const { sales, returns, variants, settings } = useStore();

  const todayStr = new Date().toISOString().slice(0, 10);
  const [period, setPeriod] = useState('monthly'); // 'daily' | 'weekly' | 'monthly' | 'custom'
  const [startDate, setStartDate] = useState(
    new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10)
  );
  const [endDate, setEndDate] = useState(todayStr);
  const [reportTab, setReportTab] = useState('overview'); // 'overview' | 'products' | 'categories' | 'payments' | 'inventory'

  const effectiveRange = useMemo(() => {
    const now = new Date();
    if (period === 'daily') {
      return { start: todayStr, end: todayStr, label: `Daily (${todayStr})` };
    }
    if (period === 'weekly') {
      const weekStart = new Date(now.getTime() - 6 * 86400000).toISOString().slice(0, 10);
      return { start: weekStart, end: todayStr, label: `Weekly (${weekStart} to ${todayStr})` };
    }
    if (period === 'monthly') {
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
      return { start: monthStart, end: todayStr, label: `Monthly (${monthStart} to ${todayStr})` };
    }
    return { start: startDate, end: endDate, label: `Custom (${startDate} to ${endDate})` };
  }, [period, startDate, endDate, todayStr]);

  const filteredSales = useMemo(
    () => filterByDateRange(sales, effectiveRange.start, effectiveRange.end),
    [sales, effectiveRange]
  );

  const filteredReturns = useMemo(
    () => filterByDateRange(returns, effectiveRange.start, effectiveRange.end),
    [returns, effectiveRange]
  );

  const salesReport = useMemo(
    () => buildSalesReport(filteredSales, filteredReturns),
    [filteredSales, filteredReturns]
  );

  const inventoryReport = useMemo(
    () => buildInventoryReport(variants, settings.lowStockThreshold),
    [variants, settings.lowStockThreshold]
  );

  const handleExportExcel = () => {
    if (reportTab === 'inventory') {
      exportReportToExcel(
        [
          {
            name: 'Inventory Valuation',
            rows: inventoryReport.rows.map((r) => ({
              Product: r.productName,
              SKU: r.sku,
              Category: r.category,
              Size: r.size,
              Color: r.color,
              Stock: r.stockQty,
              Status: r.status,
              'Cost Value': formatCurrency(r.costValueMinor, settings),
              'Retail Value': formatCurrency(r.retailValueMinor, settings),
            })),
          },
        ],
        `zee-billing-inventory-${todayStr}.xlsx`
      );
      return;
    }

    exportReportToExcel(
      [
        {
          name: 'Summary',
          rows: [
            { Metric: 'Period', Value: effectiveRange.label },
            { Metric: 'Total Bills', Value: salesReport.billCount },
            { Metric: 'Gross Sales', Value: formatCurrency(salesReport.grossSalesMinor, settings) },
            { Metric: 'Refunds', Value: formatCurrency(salesReport.totalRefundsMinor, settings) },
            { Metric: 'Net Sales', Value: formatCurrency(salesReport.netSalesMinor, settings) },
            { Metric: 'GST Collected', Value: formatCurrency(salesReport.gstCollectedMinor, settings) },
            { Metric: 'Adjusted COGS', Value: formatCurrency(salesReport.adjustedCogsMinor, settings) },
            { Metric: 'Gross Profit', Value: formatCurrency(salesReport.grossProfitMinor, settings) },
            { Metric: 'Gross Margin %', Value: `${salesReport.grossMarginPct}%` },
          ],
        },
        {
          name: 'Product Sales',
          rows: salesReport.productBreakdown.map((p) => ({
            Product: p.productName,
            SKU: p.sku,
            Category: p.category,
            'Qty Sold': p.qtySold,
            Revenue: formatCurrency(p.revenueMinor, settings),
            'Cost (COGS)': formatCurrency(p.costMinor, settings),
            'Gross Profit': formatCurrency(p.profitMinor, settings),
          })),
        },
        {
          name: 'Category Sales',
          rows: salesReport.categoryBreakdown.map((c) => ({
            Category: c.category,
            'Qty Sold': c.qtySold,
            Revenue: formatCurrency(c.revenueMinor, settings),
            'Gross Profit': formatCurrency(c.profitMinor, settings),
          })),
        },
        {
          name: 'Payment Methods',
          rows: salesReport.paymentBreakdown.map((pm) => ({
            Method: pm.method,
            Bills: pm.count,
            Total: formatCurrency(pm.totalMinor, settings),
          })),
        },
      ],
      `zee-billing-report-${effectiveRange.start}-to-${effectiveRange.end}.xlsx`
    );
  };

  const handleExportPdf = () => {
    const pdfCur = (m) =>
      formatCurrency(m, {
        ...settings,
        currencySymbol: settings.currencySymbol === '₹' ? 'Rs. ' : settings.currencySymbol,
      });

    if (reportTab === 'inventory') {
      exportReportToPdf({
        title: 'Inventory Report',
        dateRangeLabel: todayStr,
        summaryPairs: [
          ['Total Variants', inventoryReport.totalVariants],
          ['Total Units', inventoryReport.totalUnits],
          ['Cost Valuation', pdfCur(inventoryReport.totalCostValueMinor)],
          ['Retail Valuation', pdfCur(inventoryReport.totalRetailValueMinor)],
        ],
        columns: ['Product', 'SKU', 'Size/Color', 'Stock', 'Cost Value', 'Retail Value'],
        rows: inventoryReport.rows.map((r) => [
          r.productName,
          r.sku,
          `${r.size}/${r.color}`,
          r.stockQty,
          pdfCur(r.costValueMinor),
          pdfCur(r.retailValueMinor),
        ]),
        settings,
        filename: `zee-billing-inventory-${todayStr}.pdf`,
      });
      return;
    }

    exportReportToPdf({
      title: 'Sales & Gross Profit Report',
      dateRangeLabel: effectiveRange.label,
      summaryPairs: [
        ['Total Bills', salesReport.billCount],
        ['Net Sales', pdfCur(salesReport.netSalesMinor)],
        ['GST Collected', pdfCur(salesReport.gstCollectedMinor)],
        ['Gross Profit', `${pdfCur(salesReport.grossProfitMinor)} (${salesReport.grossMarginPct}%)`],
      ],
      columns: ['Product', 'SKU', 'Qty Sold', 'Revenue', 'Cost', 'Gross Profit'],
      rows: salesReport.productBreakdown.map((p) => [
        p.productName,
        p.sku,
        p.qtySold,
        pdfCur(p.revenueMinor),
        pdfCur(p.costMinor),
        pdfCur(p.profitMinor),
      ]),
      settings,
      filename: `zee-billing-report-${effectiveRange.start}.pdf`,
    });
  };

  return (
    <div className="grid" style={{ gap: 18 }}>
      {/* Period & Export Controls */}
      <div className="card">
        <div className="flex items-center justify-between wrap gap-3">
          <div className="flex items-center gap-2 wrap">
            <div className="tabs">
              {[
                ['daily', 'Daily'],
                ['weekly', 'Weekly'],
                ['monthly', 'Monthly'],
                ['custom', 'Custom Range'],
              ].map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`tab-btn ${period === key ? 'active' : ''}`}
                  onClick={() => setPeriod(key)}
                >
                  {label}
                </button>
              ))}
            </div>

            {period === 'custom' && (
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  className="input"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
                <span className="text-secondary">to</span>
                <input
                  type="date"
                  className="input"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button type="button" className="btn btn-secondary" onClick={handleExportExcel}>
              <FileSpreadsheet size={16} className="text-green" />
              Export Excel
            </button>
            <button type="button" className="btn btn-primary" onClick={handleExportPdf}>
              <Download size={16} />
              Export PDF
            </button>
          </div>
        </div>

        <div className="tabs mt-3">
          {[
            ['overview', 'Gross Profit & Summary'],
            ['products', 'Product-wise Sales'],
            ['categories', 'Category-wise Sales'],
            ['payments', 'Payment Methods'],
            ['inventory', 'Inventory Valuation'],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`tab-btn ${reportTab === key ? 'active' : ''}`}
              onClick={() => setReportTab(key)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* KPI Row */}
      {reportTab !== 'inventory' && (
        <div className="grid grid-4">
          <div className="stat-card">
            <div className="stat-top"><span>Net Sales</span></div>
            <div className="stat-value text-green">
              {formatCurrency(salesReport.netSalesMinor, settings)}
            </div>
            <div className="stat-sub">
              {salesReport.billCount} bill(s) • {salesReport.returnCount} return(s)
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-top"><span>GST Collected</span></div>
            <div className="stat-value">
              {formatCurrency(salesReport.gstCollectedMinor, settings)}
            </div>
            <div className="stat-sub">
              Discounts: {formatCurrency(salesReport.totalDiscountsMinor, settings)}
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-top"><span>COGS (Cost at Sale)</span></div>
            <div className="stat-value">
              {formatCurrency(salesReport.adjustedCogsMinor, settings)}
            </div>
            <div className="stat-sub">Based on purchase price recorded at sale</div>
          </div>
          <div className="stat-card">
            <div className="stat-top"><span>Gross Profit</span></div>
            <div className="stat-value text-green">
              {formatCurrency(salesReport.grossProfitMinor, settings)}
            </div>
            <div className="stat-sub">Margin: {salesReport.grossMarginPct}%</div>
          </div>
        </div>
      )}

      {/* Report Tables */}
      {reportTab === 'overview' && (
        <div className="grid grid-2">
          <div className="card">
            <div className="card-header">
              <h3 className="card-title">
                <BarChart3 size={17} className="text-green" /> Category Performance
              </h3>
            </div>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Category</th>
                    <th>Qty</th>
                    <th>Revenue</th>
                    <th>Gross Profit</th>
                  </tr>
                </thead>
                <tbody>
                  {salesReport.categoryBreakdown.map((c) => (
                    <tr key={c.category}>
                      <td style={{ fontWeight: 600 }}>{c.category}</td>
                      <td>{c.qtySold}</td>
                      <td>{formatCurrency(c.revenueMinor, settings)}</td>
                      <td className="text-green" style={{ fontWeight: 700 }}>
                        {formatCurrency(c.profitMinor, settings)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <h3 className="card-title">Payment Method Breakdown</h3>
            </div>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Method</th>
                    <th>Bills</th>
                    <th>Total Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {salesReport.paymentBreakdown.map((pm) => (
                    <tr key={pm.method}>
                      <td style={{ fontWeight: 600 }}>{pm.method}</td>
                      <td>{pm.count}</td>
                      <td className="text-green" style={{ fontWeight: 700 }}>
                        {formatCurrency(pm.totalMinor, settings)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {reportTab === 'products' && (
        <div className="card">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>SKU</th>
                  <th>Category</th>
                  <th>Units Sold</th>
                  <th>Revenue (Incl. GST)</th>
                  <th>COGS</th>
                  <th>Gross Profit</th>
                </tr>
              </thead>
              <tbody>
                {salesReport.productBreakdown.map((p) => (
                  <tr key={p.key}>
                    <td style={{ fontWeight: 600 }}>{p.productName}</td>
                    <td className="mono">{p.sku}</td>
                    <td>{p.category}</td>
                    <td>{p.qtySold}</td>
                    <td>{formatCurrency(p.revenueMinor, settings)}</td>
                    <td>{formatCurrency(p.costMinor, settings)}</td>
                    <td className="text-green" style={{ fontWeight: 700 }}>
                      {formatCurrency(p.profitMinor, settings)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {reportTab === 'categories' && (
        <div className="card">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Category</th>
                  <th>Units Sold</th>
                  <th>Taxable Revenue</th>
                  <th>Gross Revenue</th>
                  <th>COGS</th>
                  <th>Gross Profit</th>
                </tr>
              </thead>
              <tbody>
                {salesReport.categoryBreakdown.map((c) => (
                  <tr key={c.category}>
                    <td style={{ fontWeight: 700 }}>{c.category}</td>
                    <td>{c.qtySold}</td>
                    <td>{formatCurrency(c.taxableMinor, settings)}</td>
                    <td>{formatCurrency(c.revenueMinor, settings)}</td>
                    <td>{formatCurrency(c.costMinor, settings)}</td>
                    <td className="text-green" style={{ fontWeight: 700 }}>
                      {formatCurrency(c.profitMinor, settings)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {reportTab === 'payments' && (
        <div className="card">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Payment Method</th>
                  <th>Transaction Count</th>
                  <th>Collected Total</th>
                </tr>
              </thead>
              <tbody>
                {salesReport.paymentBreakdown.map((pm) => (
                  <tr key={pm.method}>
                    <td style={{ fontWeight: 700 }}>{pm.method}</td>
                    <td>{pm.count}</td>
                    <td className="text-green" style={{ fontWeight: 700 }}>
                      {formatCurrency(pm.totalMinor, settings)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {reportTab === 'inventory' && (
        <>
          <div className="grid grid-4">
            <div className="stat-card">
              <div className="stat-top"><span>Total Units</span></div>
              <div className="stat-value">{inventoryReport.totalUnits}</div>
            </div>
            <div className="stat-card">
              <div className="stat-top"><span>Stock Cost Value</span></div>
              <div className="stat-value">
                {formatCurrency(inventoryReport.totalCostValueMinor, settings)}
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-top"><span>Stock Retail Value</span></div>
              <div className="stat-value text-green">
                {formatCurrency(inventoryReport.totalRetailValueMinor, settings)}
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-top"><span>Alerts</span></div>
              <div className="stat-value text-warning">
                {inventoryReport.lowStockCount} low / {inventoryReport.outOfStockCount} out
              </div>
            </div>
          </div>

          <div className="card">
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>SKU</th>
                    <th>Size / Color</th>
                    <th>Stock</th>
                    <th>Cost Value</th>
                    <th>Retail Value</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {inventoryReport.rows.map((r) => (
                    <tr key={r.id}>
                      <td style={{ fontWeight: 600 }}>{r.productName}</td>
                      <td className="mono">{r.sku}</td>
                      <td>
                        {r.size} / {r.color}
                      </td>
                      <td style={{ fontWeight: 700 }}>{r.stockQty}</td>
                      <td>{formatCurrency(r.costValueMinor, settings)}</td>
                      <td className="text-green">
                        {formatCurrency(r.retailValueMinor, settings)}
                      </td>
                      <td>
                        <span
                          className={`badge ${
                            r.status === 'out_of_stock'
                              ? 'badge-danger'
                              : r.status === 'low_stock'
                              ? 'badge-warning'
                              : 'badge-green'
                          }`}
                        >
                          {r.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
