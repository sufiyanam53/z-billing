import { describe, expect, it } from 'vitest';
import { buildInventoryReport, buildSalesReport } from '../utils/reports.js';

describe('Reports & gross profit calculations', () => {
  it('calculates gross profit using purchase cost recorded at time of sale and adjusts for returns', () => {
    const sales = [
      {
        grandTotalMinor: 210000,
        totalDiscountMinor: 0,
        taxableSubtotalMinor: 200000,
        taxTotalMinor: 10000,
        totalCostMinor: 110000,
        paymentMethod: 'UPI',
        items: [
          {
            variantId: 'v1',
            productName: 'Oxford Shirt',
            sku: 'OX-L-WHT',
            category: 'Men',
            quantity: 2,
            purchasePriceMinor: 55000,
            lineTaxableMinor: 200000,
            lineTotalMinor: 210000,
          },
        ],
      },
    ];

    const returns = [
      {
        totalRefundMinor: 105000,
        exchangeTotalMinor: 0,
        exchangeTaxableMinor: 0,
        refundLines: [
          {
            taxableRefundMinor: 100000,
            costRestoredMinor: 55000,
          },
        ],
      },
    ];

    const report = buildSalesReport(sales, returns);
    expect(report.grossSalesMinor).toBe(210000);
    expect(report.totalRefundsMinor).toBe(105000);
    expect(report.netSalesMinor).toBe(105000);
    expect(report.netTaxableRevenueMinor).toBe(100000);
    expect(report.adjustedCogsMinor).toBe(55000);
    expect(report.grossProfitMinor).toBe(45000);
    expect(report.paymentBreakdown.find((p) => p.method === 'UPI').totalMinor).toBe(210000);
    expect(report.categoryBreakdown[0].category).toBe('Men');
  });

  it('summarizes inventory valuation and low/out-of-stock counts', () => {
    const inv = buildInventoryReport(
      [
        { id: '1', stockQty: 0, purchasePriceMinor: 50000, sellingPriceMinor: 90000, active: true },
        { id: '2', stockQty: 3, purchasePriceMinor: 40000, sellingPriceMinor: 80000, active: true },
        { id: '3', stockQty: 10, purchasePriceMinor: 30000, sellingPriceMinor: 60000, active: true },
      ],
      5
    );
    expect(inv.totalUnits).toBe(13);
    expect(inv.outOfStockCount).toBe(1);
    expect(inv.lowStockCount).toBe(1);
    expect(inv.totalCostValueMinor).toBe(420000);
    expect(inv.totalRetailValueMinor).toBe(840000);
  });
});
