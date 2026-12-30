import { describe, expect, it } from 'vitest';
import { calculateBill, validateCartStock } from '../utils/billing.js';
import { toMinorUnits, fromMinorUnits, formatCurrency } from '../utils/currency.js';

describe('Currency minor unit helpers', () => {
  it('converts major units to integer minor units accurately', () => {
    expect(toMinorUnits(19.99)).toBe(1999);
    expect(toMinorUnits('1250.50')).toBe(125050);
    expect(toMinorUnits(0)).toBe(0);
    expect(fromMinorUnits(1999)).toBe(19.99);
    expect(formatCurrency(123450, '₹')).toBe('₹1,234.50');
  });
});

describe('Billing calculation pipeline', () => {
  it('applies item discount, then bill discount proportionally, then GST in integer minor units', () => {
    const items = [
      {
        variantId: 'v1',
        productName: 'Slim Fit Chino',
        unitSellingPriceMinor: 200000, // ₹2,000.00
        purchasePriceMinor: 110000, // ₹1,100.00
        quantity: 2, // Gross = 400000
        itemDiscountType: 'percent',
        itemDiscountValue: 10, // 40000 -> After item disc = 360000
        gstRate: 5,
      },
      {
        variantId: 'v2',
        productName: 'Linen Shirt',
        unitSellingPriceMinor: 150000, // ₹1,500.00
        purchasePriceMinor: 80000, // ₹800.00
        quantity: 1, // Gross = 150000
        itemDiscountType: 'flat',
        itemDiscountValue: 10000, // ₹100.00 -> After item disc = 140000
        gstRate: 12,
      },
    ];

    // Subtotal after item discounts = 360000 + 140000 = 500000 (₹5,000.00)
    // Bill discount: ₹500.00 (50000 minor) -> 36000 allocated to v1, 14000 allocated to v2
    // v1 taxable = 360000 - 36000 = 324000; GST 5% = 16200; Total = 340200
    // v2 taxable = 140000 - 14000 = 126000; GST 12% = 15120; Total = 141120
    const result = calculateBill(items, {
      billDiscountType: 'flat',
      billDiscountValue: 50000,
    });

    expect(result.grossSubtotalMinor).toBe(550000);
    expect(result.itemDiscountTotalMinor).toBe(50000);
    expect(result.subtotalAfterItemDiscountsMinor).toBe(500000);
    expect(result.billDiscountMinor).toBe(50000);
    expect(result.totalDiscountMinor).toBe(100000);
    expect(result.taxableSubtotalMinor).toBe(450000);
    expect(result.taxTotalMinor).toBe(16200 + 15120);
    expect(result.grandTotalMinor).toBe(340200 + 141120);
    expect(result.totalCostMinor).toBe(220000 + 80000);
    expect(result.grossProfitMinor).toBe(450000 - 300000);
  });

  it('allocates bill discount pennies without losing or creating rounding drift', () => {
    const items = [
      { variantId: 'a', unitSellingPriceMinor: 10000, purchasePriceMinor: 5000, quantity: 1, gstRate: 0 },
      { variantId: 'b', unitSellingPriceMinor: 10000, purchasePriceMinor: 5000, quantity: 1, gstRate: 0 },
      { variantId: 'c', unitSellingPriceMinor: 10000, purchasePriceMinor: 5000, quantity: 1, gstRate: 0 },
    ];
    const result = calculateBill(items, {
      billDiscountType: 'flat',
      billDiscountValue: 100, // 100 minor across 3 equal lines -> 34 + 33 + 33 = 100
    });
    const allocatedSum = result.lines.reduce((s, l) => s + l.lineBillDiscountMinor, 0);
    expect(allocatedSum).toBe(100);
    expect(result.grandTotalMinor).toBe(29900);
  });

  it('clamps excessive discounts so totals never go negative', () => {
    const items = [
      {
        variantId: 'a',
        unitSellingPriceMinor: 5000,
        purchasePriceMinor: 2000,
        quantity: 1,
        itemDiscountType: 'flat',
        itemDiscountValue: 99999,
        gstRate: 18,
      },
    ];
    const result = calculateBill(items, {
      billDiscountType: 'percent',
      billDiscountValue: 200,
    });
    expect(result.grandTotalMinor).toBe(0);
    expect(result.taxTotalMinor).toBe(0);
  });
});

describe('Stock validation & overselling prevention', () => {
  it('blocks sales exceeding available stock or inactive variants', () => {
    const variants = new Map([
      ['v1', { id: 'v1', productName: 'Polo Tee', size: 'M', color: 'Black', stockQty: 3, active: true }],
      ['v2', { id: 'v2', productName: 'Old Jacket', size: 'L', color: 'Olive', stockQty: 10, active: false }],
    ]);

    const overRes = validateCartStock([{ variantId: 'v1', quantity: 4 }], variants);
    expect(overRes.valid).toBe(false);
    expect(overRes.errors[0]).toContain('Insufficient stock');

    const inactiveRes = validateCartStock([{ variantId: 'v2', quantity: 1 }], variants);
    expect(inactiveRes.valid).toBe(false);
    expect(inactiveRes.errors[0]).toContain('inactive');

    const okRes = validateCartStock([{ variantId: 'v1', quantity: 3 }], variants);
    expect(okRes.valid).toBe(true);
  });
});
