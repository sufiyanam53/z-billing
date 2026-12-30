import { getStockStatus } from './inventory.js';

export function filterByDateRange(records, startDate, endDate, dateField = 'createdAt') {
  const startMs = startDate ? new Date(startDate).setHours(0, 0, 0, 0) : -Infinity;
  const endMs = endDate ? new Date(endDate).setHours(23, 59, 59, 999) : Infinity;

  return (records || []).filter((rec) => {
    const raw = rec[dateField];
    const ts = raw?.toDate ? raw.toDate().getTime() : new Date(raw).getTime();
    if (!Number.isFinite(ts)) return false;
    return ts >= startMs && ts <= endMs;
  });
}

export function buildSalesReport(sales, returnsList = []) {
  let grossSalesMinor = 0;
  let totalDiscountsMinor = 0;
  let taxableRevenueMinor = 0;
  let gstCollectedMinor = 0;
  let cogsMinor = 0;

  const productMap = new Map();
  const categoryMap = new Map();
  const paymentMap = new Map([
    ['Cash', { method: 'Cash', count: 0, totalMinor: 0 }],
    ['UPI', { method: 'UPI', count: 0, totalMinor: 0 }],
    ['Card', { method: 'Card', count: 0, totalMinor: 0 }],
  ]);

  for (const sale of sales || []) {
    grossSalesMinor += sale.grandTotalMinor || 0;
    totalDiscountsMinor += sale.totalDiscountMinor || 0;
    taxableRevenueMinor += sale.taxableSubtotalMinor || 0;
    gstCollectedMinor += sale.taxTotalMinor || 0;
    cogsMinor += sale.totalCostMinor || 0;

    const method = sale.paymentMethod || 'Cash';
    const payEntry = paymentMap.get(method) || { method, count: 0, totalMinor: 0 };
    payEntry.count += 1;
    payEntry.totalMinor += sale.grandTotalMinor || 0;
    paymentMap.set(method, payEntry);

    for (const item of sale.items || []) {
      const pKey = `${item.productName} (${item.sku || item.variantId})`;
      const pEntry = productMap.get(pKey) || {
        key: pKey,
        productName: item.productName,
        sku: item.sku || '-',
        category: item.category || 'Uncategorized',
        qtySold: 0,
        revenueMinor: 0,
        taxableMinor: 0,
        costMinor: 0,
        profitMinor: 0,
      };
      const itemCost = (item.purchasePriceMinor || 0) * (item.quantity || 0);
      pEntry.qtySold += item.quantity || 0;
      pEntry.revenueMinor += item.lineTotalMinor || 0;
      pEntry.taxableMinor += item.lineTaxableMinor || 0;
      pEntry.costMinor += itemCost;
      pEntry.profitMinor = pEntry.taxableMinor - pEntry.costMinor;
      productMap.set(pKey, pEntry);

      const catKey = item.category || 'Uncategorized';
      const cEntry = categoryMap.get(catKey) || {
        category: catKey,
        qtySold: 0,
        revenueMinor: 0,
        taxableMinor: 0,
        costMinor: 0,
        profitMinor: 0,
      };
      cEntry.qtySold += item.quantity || 0;
      cEntry.revenueMinor += item.lineTotalMinor || 0;
      cEntry.taxableMinor += item.lineTaxableMinor || 0;
      cEntry.costMinor += itemCost;
      cEntry.profitMinor = cEntry.taxableMinor - cEntry.costMinor;
      categoryMap.set(catKey, cEntry);
    }
  }

  let totalRefundsMinor = 0;
  let returnedTaxableMinor = 0;
  let returnedRestockCostMinor = 0;
  let exchangeAddedRevenueMinor = 0;
  let exchangeAddedTaxableMinor = 0;

  for (const ret of returnsList || []) {
    totalRefundsMinor += ret.totalRefundMinor || 0;
    exchangeAddedRevenueMinor += ret.exchangeTotalMinor || 0;
    exchangeAddedTaxableMinor += ret.exchangeTaxableMinor || 0;
    for (const rl of ret.refundLines || []) {
      returnedTaxableMinor += rl.taxableRefundMinor || 0;
      returnedRestockCostMinor += rl.costRestoredMinor || 0;
    }
  }

  const netSalesMinor = grossSalesMinor - totalRefundsMinor + exchangeAddedRevenueMinor;
  const netTaxableRevenueMinor = taxableRevenueMinor - returnedTaxableMinor + exchangeAddedTaxableMinor;
  const adjustedCogsMinor = cogsMinor - returnedRestockCostMinor;
  const grossProfitMinor = netTaxableRevenueMinor - adjustedCogsMinor;

  return {
    billCount: (sales || []).length,
    returnCount: (returnsList || []).length,
    grossSalesMinor,
    totalRefundsMinor,
    exchangeAddedRevenueMinor,
    netSalesMinor,
    totalDiscountsMinor,
    taxableRevenueMinor,
    netTaxableRevenueMinor,
    gstCollectedMinor,
    cogsMinor,
    adjustedCogsMinor,
    grossProfitMinor,
    grossMarginPct:
      netTaxableRevenueMinor > 0
        ? Number(((grossProfitMinor / netTaxableRevenueMinor) * 100).toFixed(2))
        : 0,
    productBreakdown: Array.from(productMap.values()).sort((a, b) => b.revenueMinor - a.revenueMinor),
    categoryBreakdown: Array.from(categoryMap.values()).sort((a, b) => b.revenueMinor - a.revenueMinor),
    paymentBreakdown: Array.from(paymentMap.values()),
  };
}

export function buildInventoryReport(variants, lowStockDefault = 5) {
  let totalUnits = 0;
  let totalCostValueMinor = 0;
  let totalRetailValueMinor = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;

  const rows = (variants || []).map((v) => {
    const qty = v.stockQty || 0;
    const costVal = qty * (v.purchasePriceMinor || 0);
    const retailVal = qty * (v.sellingPriceMinor || 0);
    const status = getStockStatus(qty, v.lowStockThreshold ?? lowStockDefault);
    if (v.active !== false) {
      totalUnits += qty;
      totalCostValueMinor += costVal;
      totalRetailValueMinor += retailVal;
      if (status === 'low_stock') lowStockCount += 1;
      if (status === 'out_of_stock') outOfStockCount += 1;
    }
    return {
      ...v,
      status,
      costValueMinor: costVal,
      retailValueMinor: retailVal,
    };
  });

  return {
    totalVariants: rows.length,
    totalUnits,
    totalCostValueMinor,
    totalRetailValueMinor,
    lowStockCount,
    outOfStockCount,
    rows,
  };
}
