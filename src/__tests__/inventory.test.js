import { describe, expect, it } from 'vitest';
import {
  applyStockDelta,
  calculatePurchaseTotal,
  getStockStatus,
  validatePurchaseLines,
} from '../utils/inventory.js';

describe('Inventory stock updates & thresholds', () => {
  it('computes stock status correctly', () => {
    expect(getStockStatus(0, 5)).toBe('out_of_stock');
    expect(getStockStatus(5, 5)).toBe('low_stock');
    expect(getStockStatus(6, 5)).toBe('in_stock');
  });

  it('prevents negative stock on deduction or negative adjustment', () => {
    expect(applyStockDelta(10, 5)).toBe(15);
    expect(applyStockDelta(10, -10)).toBe(0);
    expect(() => applyStockDelta(4, -5)).toThrow(/Insufficient stock/);
  });

  it('validates purchase lines and computes total cost in minor units', () => {
    const lines = [
      { variantId: 'v1', quantity: 10, unitCostMinor: 45000 },
      { variantId: 'v2', quantity: 5, unitCostMinor: 80000 },
    ];
    expect(validatePurchaseLines(lines).valid).toBe(true);
    expect(calculatePurchaseTotal(lines)).toBe(850000);

    const invalid = validatePurchaseLines([{ variantId: 'v1', quantity: 0, unitCostMinor: 100 }]);
    expect(invalid.valid).toBe(false);
  });
});
