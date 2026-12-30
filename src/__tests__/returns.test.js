import { describe, expect, it } from 'vitest';
import { calculateReturnAndExchange, getReturnableQty } from '../utils/returns.js';

const sampleSale = {
  id: 'sale-1',
  invoiceNumber: 'ZB-1001',
  items: [
    {
      variantId: 'v1',
      productName: 'Denim Jeans',
      sku: 'DNM-M-32',
      size: 'M',
      color: 'Indigo',
      quantity: 3,
      returnedQty: 1,
      refundedMinor: 100000,
      unitSellingPriceMinor: 100000,
      purchasePriceMinor: 55000,
      lineTaxableMinor: 285714,
      lineTotalMinor: 300000, // ₹3,000.00 total for 3 units
      gstRate: 5,
    },
  ],
};

describe('Returns and exchanges', () => {
  it('computes returnable quantity and blocks returning more units than sold', () => {
    expect(getReturnableQty(sampleSale.items[0])).toBe(2);

    const overReturn = calculateReturnAndExchange(
      sampleSale,
      [{ lineIndex: 0, returnQty: 3, condition: 'Resellable' }],
      [],
      5
    );
    expect(overReturn.valid).toBe(false);
    expect(overReturn.errors[0]).toContain('only 2 returnable');
  });

  it('restores stock only for Resellable condition and reconciles final penny', () => {
    const res = calculateReturnAndExchange(
      sampleSale,
      [{ lineIndex: 0, returnQty: 2, condition: 'Damaged' }],
      [],
      5
    );
    expect(res.valid).toBe(true);
    expect(res.totalRefundMinor).toBe(200000);
    expect(res.refundLines[0].restoreStock).toBe(false);
    expect(res.amountToRefundMinor).toBe(200000);
  });

  it('computes exchange price difference accurately', () => {
    const res = calculateReturnAndExchange(
      sampleSale,
      [{ lineIndex: 0, returnQty: 1, condition: 'Resellable' }],
      [
        {
          variantId: 'v2',
          productName: 'Premium Jacket',
          unitSellingPriceMinor: 200000,
          purchasePriceMinor: 120000,
          quantity: 1,
          gstRate: 5,
        },
      ],
      5
    );
    // Refund = 100000 (₹1,000.00); Exchange = 200000 + 5% (10000) = 210000 (₹2,100.00)
    // Net difference = +110000 (customer pays ₹1,100.00)
    expect(res.valid).toBe(true);
    expect(res.refundLines[0].restoreStock).toBe(true);
    expect(res.totalRefundMinor).toBe(100000);
    expect(res.exchangeTotalMinor).toBe(210000);
    expect(res.amountToCollectMinor).toBe(110000);
    expect(res.amountToRefundMinor).toBe(0);
  });
});
