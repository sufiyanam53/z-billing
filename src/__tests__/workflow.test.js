import { beforeEach, describe, expect, it } from 'vitest';
import { ROLE_PERMISSIONS } from '../utils/constants.js';
import { demoActions, demoSignIn, loadState } from '../services/demoStore.js';

function createMemoryStorage() {
  let store = {};
  return {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => {
      store[k] = String(v);
    },
    removeItem: (k) => {
      delete store[k];
    },
    clear: () => {
      store = {};
    },
  };
}

describe('End-to-end store workflows & role permissions', () => {
  beforeEach(() => {
    globalThis.localStorage = createMemoryStorage();
    demoActions.resetDemoStore();
  });

  it('enforces role permissions for admin, staff, and cashier', () => {
    expect(ROLE_PERMISSIONS.admin).toContain('users');
    expect(ROLE_PERMISSIONS.admin).toContain('settings');
    expect(ROLE_PERMISSIONS.staff).toContain('suppliers');
    expect(ROLE_PERMISSIONS.staff).not.toContain('users');
    expect(ROLE_PERMISSIONS.cashier).toEqual(['pos', 'customers', 'billing_history']);
  });

  it('adds product, records purchase, completes sale, prevents overselling, and handles returns/exchanges', async () => {
    const admin = demoSignIn('admin@zeebilling.local');

    // 1. Add product + 2 size/color variants
    await demoActions.saveProductWithVariants(
      { name: 'Test Hoodie', brand: 'ZEE', category: 'Men', gstRate: 5, active: true },
      [
        {
          size: 'M',
          color: 'Black',
          sku: 'ZEE-HD-M-BLK',
          barcode: '2001234567893',
          purchasePriceMinor: 50000,
          sellingPriceMinor: 100000,
          stockQty: 5,
          lowStockThreshold: 2,
        },
        {
          size: 'L',
          color: 'Black',
          sku: 'ZEE-HD-L-BLK',
          barcode: '2001234567909',
          purchasePriceMinor: 50000,
          sellingPriceMinor: 100000,
          stockQty: 3,
          lowStockThreshold: 2,
        },
      ]
    );

    let state = loadState();
    const mVar = state.variants.find((v) => v.sku === 'ZEE-HD-M-BLK');
    const lVar = state.variants.find((v) => v.sku === 'ZEE-HD-L-BLK');
    expect(mVar.stockQty).toBe(5);

    // 2. Record purchase -> increases stock
    await demoActions.createPurchaseAtomic({
      supplierId: state.suppliers[0].id,
      purchaseInvoiceNumber: 'SUP-901',
      purchaseDate: '2026-12-30',
      lines: [{ variantId: mVar.id, quantity: 5, unitCostMinor: 48000 }],
      notes: 'Restock',
      actor: admin,
    });
    state = loadState();
    expect(state.variants.find((v) => v.id === mVar.id).stockQty).toBe(10);

    // 3. Overselling prevented
    await expect(
      demoActions.createSaleAtomic({
        cartItems: [{ variantId: mVar.id, quantity: 11, gstRate: 5 }],
        billDiscountType: 'flat',
        billDiscountValue: 0,
        paymentMethod: 'Cash',
        actor: admin,
      })
    ).rejects.toThrow(/Insufficient stock/);

    // Stock remains 10
    expect(loadState().variants.find((v) => v.id === mVar.id).stockQty).toBe(10);

    // 4. Complete valid sale of 2x Size M
    const sale = await demoActions.createSaleAtomic({
      cartItems: [{ variantId: mVar.id, quantity: 2, gstRate: 5 }],
      billDiscountType: 'flat',
      billDiscountValue: 0,
      paymentMethod: 'UPI',
      customerId: state.customers[0].id,
      customerName: state.customers[0].name,
      actor: admin,
    });

    expect(sale.grandTotalMinor).toBe(210000);
    expect(loadState().variants.find((v) => v.id === mVar.id).stockQty).toBe(8);

    // 5. Exchange 1x Size M (Resellable) for 1x Size L
    const ret = await demoActions.processReturnExchangeAtomic({
      saleId: sale.id,
      returnRequests: [{ lineIndex: 0, returnQty: 1, condition: 'Resellable' }],
      exchangeItems: [{ variantId: lVar.id, quantity: 1, gstRate: 5 }],
      settlementMethod: 'Cash',
      notes: 'Size swap M -> L',
      actor: admin,
    });

    expect(ret.netDifferenceMinor).toBe(0);
    state = loadState();
    expect(state.variants.find((v) => v.id === mVar.id).stockQty).toBe(9);
    expect(state.variants.find((v) => v.id === lVar.id).stockQty).toBe(2);

    // 6. Returning more than remaining (only 1 remaining) fails
    await expect(
      demoActions.processReturnExchangeAtomic({
        saleId: sale.id,
        returnRequests: [{ lineIndex: 0, returnQty: 2, condition: 'Resellable' }],
        exchangeItems: [],
        settlementMethod: 'Cash',
        actor: admin,
      })
    ).rejects.toThrow(/only 1 returnable/);
  });
});
