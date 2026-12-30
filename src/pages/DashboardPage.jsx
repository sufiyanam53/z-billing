import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Boxes,
  Database,
  IndianRupee,
  Package,
  Receipt,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.jsx';
import { useStore } from '../contexts/StoreContext.jsx';
import { useToast } from '../contexts/ToastContext.jsx';
import { dataService } from '../services/dataService.js';
import { formatCurrency } from '../utils/currency.js';
import { getStockStatus } from '../utils/inventory.js';
import InvoiceModal from '../components/InvoiceModal.jsx';

function SimpleBarChart({ data, valueKey, labelKey, settings }) {
  const maxVal = Math.max(1, ...data.map((d) => d[valueKey] || 0));
  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10, height: 180, paddingTop: 18 }}>
      {data.map((d) => {
        const val = d[valueKey] || 0;
        const pct = Math.max(4, Math.round((val / maxVal) * 130));
        return (
          <div
            key={d[labelKey]}
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 6,
              minWidth: 0,
            }}
            title={`${d[labelKey]}: ${formatCurrency(val, settings)}`}
          >
            <span className="text-secondary" style={{ fontSize: 10.5, whiteSpace: 'nowrap' }}>
              {val > 0 ? formatCurrency(val, settings).replace(/\.00$/, '') : '0'}
            </span>
            <div
              style={{
                width: '100%',
                maxWidth: 38,
                height: pct,
                borderRadius: '6px 6px 2px 2px',
                background: val > 0 ? 'linear-gradient(180deg, #00E676, #00C853)' : '#262626',
                transition: 'height 0.25s ease',
              }}
            />
            <span className="text-secondary" style={{ fontSize: 11 }}>
              {d[labelKey]}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export default function DashboardPage() {
  const { user } = useAuth();
  const { products, variants, sales, settings } = useStore();
  const { notify } = useToast();
  const [selectedSale, setSelectedSale] = useState(null);
  const [seeding, setSeeding] = useState(false);

  const metrics = useMemo(() => {
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const monthPrefix = now.toISOString().slice(0, 7);

    let todaySalesMinor = 0;
    let todayBillsCount = 0;
    let monthlyRevenueMinor = 0;

    const productSalesMap = new Map();

    for (const s of sales) {
      const iso = s.createdAt || '';
      if (iso.slice(0, 10) === todayStr) {
        todaySalesMinor += s.grandTotalMinor || 0;
        todayBillsCount += 1;
      }
      if (iso.slice(0, 7) === monthPrefix) {
        monthlyRevenueMinor += s.grandTotalMinor || 0;
      }
      for (const item of s.items || []) {
        const key = item.productName || item.sku;
        const curr = productSalesMap.get(key) || {
          name: key,
          qty: 0,
          revenueMinor: 0,
        };
        curr.qty += item.quantity || 0;
        curr.revenueMinor += item.lineTotalMinor || 0;
        productSalesMap.set(key, curr);
      }
    }

    const activeVariants = variants.filter((v) => v.active !== false);
    const availableStock = activeVariants.reduce((sum, v) => sum + (v.stockQty || 0), 0);
    const lowStockVariants = activeVariants.filter(
      (v) => getStockStatus(v.stockQty, v.lowStockThreshold ?? settings.lowStockThreshold) === 'low_stock'
    );
    const outOfStockVariants = activeVariants.filter((v) => (v.stockQty || 0) <= 0);

    // Daily chart (last 7 days)
    const dailyChart = [];
    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date(now.getTime() - i * 86400000);
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('en-US', { weekday: 'short' });
      const total = sales
        .filter((s) => (s.createdAt || '').slice(0, 10) === key)
        .reduce((sum, s) => sum + (s.grandTotalMinor || 0), 0);
      dailyChart.push({ label, total });
    }

    // Monthly chart (last 6 months)
    const monthlyChart = [];
    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const prefix = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString('en-US', { month: 'short' });
      const total = sales
        .filter((s) => (s.createdAt || '').slice(0, 7) === prefix)
        .reduce((sum, s) => sum + (s.grandTotalMinor || 0), 0);
      monthlyChart.push({ label, total });
    }

    const bestSelling = Array.from(productSalesMap.values())
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 5);

    return {
      todaySalesMinor,
      todayBillsCount,
      monthlyRevenueMinor,
      totalBills: sales.length,
      totalProducts: products.filter((p) => p.active !== false).length,
      activeVariantsCount: activeVariants.length,
      availableStock,
      lowStockVariants,
      outOfStockVariants,
      dailyChart,
      monthlyChart,
      bestSelling,
    };
  }, [sales, products, variants, settings.lowStockThreshold]);

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await dataService.seedSampleStoreData(user);
      notify('Sample clothing inventory & sales data loaded.', 'success');
    } catch (err) {
      notify(err.message || 'Failed to load sample data.', 'error');
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="grid" style={{ gap: 20 }}>
      {products.length === 0 && (
        <div
          className="card flex items-center justify-between wrap gap-3"
          style={{ borderColor: 'var(--green-border)', background: 'rgba(0,200,83,0.06)' }}
        >
          <div>
            <div style={{ fontWeight: 700, fontSize: 15 }}>Welcome to ZEE BILLING</div>
            <div className="text-secondary" style={{ fontSize: 13 }}>
              Your store database is currently empty. Add products manually or load sample clothing data to explore.
            </div>
          </div>
          <button type="button" className="btn btn-primary" onClick={handleSeed} disabled={seeding}>
            <Database size={16} />
            {seeding ? 'Seeding...' : 'Load Sample Store Data'}
          </button>
        </div>
      )}

      {/* Top KPI Cards */}
      <div className="grid grid-4">
        <div className="stat-card">
          <div className="stat-top">
            <span>Today&apos;s Sales</span>
            <div className="stat-icon">
              <IndianRupee size={18} />
            </div>
          </div>
          <div className="stat-value text-green">
            {formatCurrency(metrics.todaySalesMinor, settings)}
          </div>
          <div className="stat-sub">{metrics.todayBillsCount} bill(s) today</div>
        </div>

        <div className="stat-card">
          <div className="stat-top">
            <span>Monthly Revenue</span>
            <div className="stat-icon">
              <TrendingUp size={18} />
            </div>
          </div>
          <div className="stat-value">{formatCurrency(metrics.monthlyRevenueMinor, settings)}</div>
          <div className="stat-sub">{metrics.totalBills} total bills recorded</div>
        </div>

        <div className="stat-card">
          <div className="stat-top">
            <span>Products & Stock</span>
            <div className="stat-icon">
              <Package size={18} />
            </div>
          </div>
          <div className="stat-value">{metrics.totalProducts}</div>
          <div className="stat-sub">
            {metrics.activeVariantsCount} variants • {metrics.availableStock} units available
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-top">
            <span>Stock Alerts</span>
            <div
              className="stat-icon"
              style={{
                background:
                  metrics.outOfStockVariants.length > 0 ? 'var(--danger-soft)' : 'var(--warning-soft)',
                color: metrics.outOfStockVariants.length > 0 ? 'var(--danger)' : 'var(--warning)',
              }}
            >
              <AlertTriangle size={18} />
            </div>
          </div>
          <div className="stat-value">
            {metrics.lowStockVariants.length + metrics.outOfStockVariants.length}
          </div>
          <div className="stat-sub">
            {metrics.lowStockVariants.length} low-stock • {metrics.outOfStockVariants.length} out-of-stock
          </div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-2">
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Daily Sales (Last 7 Days)</h2>
          </div>
          <SimpleBarChart
            data={metrics.dailyChart}
            valueKey="total"
            labelKey="label"
            settings={settings}
          />
        </div>

        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Monthly Revenue (Last 6 Months)</h2>
          </div>
          <SimpleBarChart
            data={metrics.monthlyChart}
            valueKey="total"
            labelKey="label"
            settings={settings}
          />
        </div>
      </div>

      {/* Alerts + Best Sellers */}
      <div className="grid grid-2">
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">
              <AlertTriangle size={17} className="text-warning" />
              Low-Stock & Out-of-Stock Alerts
            </h2>
          </div>
          {metrics.outOfStockVariants.length === 0 && metrics.lowStockVariants.length === 0 ? (
            <div className="text-secondary" style={{ fontSize: 13.5 }}>
              All active variants are well stocked.
            </div>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Product / Variant</th>
                    <th>SKU</th>
                    <th>Stock</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {[...metrics.outOfStockVariants, ...metrics.lowStockVariants]
                    .slice(0, 7)
                    .map((v) => (
                      <tr key={v.id}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{v.productName}</div>
                          <div className="text-secondary" style={{ fontSize: 12 }}>
                            {v.size} / {v.color}
                          </div>
                        </td>
                        <td className="mono">{v.sku}</td>
                        <td style={{ fontWeight: 700 }}>{v.stockQty}</td>
                        <td>
                          {v.stockQty <= 0 ? (
                            <span className="badge badge-danger">
                              <XCircle size={12} /> Out of Stock
                            </span>
                          ) : (
                            <span className="badge badge-warning">Low Stock</span>
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <h2 className="card-title">
              <Boxes size={17} className="text-green" />
              Best-Selling Products
            </h2>
          </div>
          {metrics.bestSelling.length === 0 ? (
            <div className="text-secondary" style={{ fontSize: 13.5 }}>
              No sales recorded yet.
            </div>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Units Sold</th>
                    <th>Revenue</th>
                  </tr>
                </thead>
                <tbody>
                  {metrics.bestSelling.map((b) => (
                    <tr key={b.name}>
                      <td style={{ fontWeight: 600 }}>{b.name}</td>
                      <td>{b.qty}</td>
                      <td className="text-green" style={{ fontWeight: 700 }}>
                        {formatCurrency(b.revenueMinor, settings)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Recent Transactions */}
      <div className="card">
        <div className="card-header">
          <h2 className="card-title">
            <Receipt size={17} className="text-green" />
            Recent Transactions
          </h2>
        </div>
        {sales.length === 0 ? (
          <div className="text-secondary" style={{ fontSize: 13.5 }}>
            Complete a sale in Billing / POS to see transactions here.
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Invoice #</th>
                  <th>Date & Time</th>
                  <th>Customer</th>
                  <th>Items</th>
                  <th>Payment</th>
                  <th>Total</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {sales.slice(0, 8).map((s) => (
                  <tr key={s.id}>
                    <td className="mono text-green" style={{ fontWeight: 700 }}>
                      {s.invoiceNumber}
                    </td>
                    <td className="text-secondary">{new Date(s.createdAt).toLocaleString()}</td>
                    <td>{s.customerName || 'Walk-in Customer'}</td>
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
                        View Invoice
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <InvoiceModal
        sale={selectedSale}
        settings={settings}
        onClose={() => setSelectedSale(null)}
      />
    </div>
  );
}
