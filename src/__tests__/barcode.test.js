import { beforeEach, describe, expect, it } from 'vitest';
import {
  computeEan13CheckDigit,
  createBarcodeDeduplicator,
  detectBarcodeFormat,
  findDuplicateBarcode,
  generateEan13,
  generateUniqueBarcode,
  isValidEan13,
  resolveScannedVariant,
  validateVariantBarcodes,
} from '../utils/barcode.js';
import { demoActions, loadState } from '../services/demoStore.js';
import { dataService } from '../services/dataService.js';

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

describe('Barcode generation, validation & uniqueness', () => {
  it('generates valid EAN-13 codes with accurate check digits', () => {
    const code = generateEan13(424242);
    expect(code).toHaveLength(13);
    expect(isValidEan13(code)).toBe(true);
    expect(detectBarcodeFormat(code)).toBe('EAN13');

    // Tamper last digit -> invalid EAN-13
    const badDigit = (Number(code[12]) + 1) % 10;
    const tampered = `${code.slice(0, 12)}${badDigit}`;
    expect(isValidEan13(tampered)).toBe(false);
    expect(detectBarcodeFormat(tampered, 'EAN13')).toBeNull();
  });

  it('supports Code 128 generation and uniqueness', () => {
    const existing = ['ZB-TEST-001', '2001000000019'];
    const c128 = generateUniqueBarcode({
      format: 'CODE128',
      existingBarcodes: existing,
      hint: 'DENIM',
    });
    expect(detectBarcodeFormat(c128, 'CODE128')).toBe('CODE128');
    expect(existing).not.toContain(c128);
  });

  it('detects duplicate barcodes within a batch and against existing variants', () => {
    const existing = [
      { id: 'v1', productName: 'Chino', sku: 'CH-M', size: 'M', color: 'Khaki', barcode: '2000001000014' },
    ];
    expect(findDuplicateBarcode('2000001000014', existing, 'v2')).not.toBeNull();
    expect(findDuplicateBarcode('2000001000014', existing, 'v1')).toBeNull();

    const dupExisting = validateVariantBarcodes(
      [{ size: 'L', color: 'Navy', barcode: '2000001000014' }],
      existing
    );
    expect(dupExisting.valid).toBe(false);
    expect(dupExisting.errors[0]).toContain('already used');

    const dupBatch = validateVariantBarcodes(
      [
        { size: 'S', color: 'Black', barcode: 'ZB-SAME-123' },
        { size: 'M', color: 'Black', barcode: 'ZB-SAME-123' },
      ],
      existing
    );
    expect(dupBatch.valid).toBe(false);
    expect(dupBatch.errors[0]).toContain('Duplicate barcode');
  });
});

describe('Barcode detection, deduplication & variant resolution', () => {
  it('prevents accidental duplicate detections from consecutive camera frames', () => {
    const dedup = createBarcodeDeduplicator(1800);
    expect(dedup.shouldAccept('2000001000014', 1000)).toBe(true);
    expect(dedup.shouldAccept('2000001000014', 1500)).toBe(false);
    expect(dedup.shouldAccept('2000001000014', 2799)).toBe(false);
    expect(dedup.shouldAccept('2000001000014', 2800)).toBe(true);
    // Different barcode accepted immediately
    expect(dedup.shouldAccept('ZB-OTHER-99', 2900)).toBe(true);
  });

  it('resolves active, inactive, out-of-stock, and unknown barcodes accurately', () => {
    const variants = [
      { id: 'v1', productName: 'Polo', size: 'M', color: 'Black', sku: 'P-M', barcode: '2000001000014', stockQty: 4, active: true },
      { id: 'v2', productName: 'Polo', size: 'L', color: 'Black', sku: 'P-L', barcode: '2000001000021', stockQty: 0, active: true },
      { id: 'v3', productName: 'Old Tee', size: 'S', color: 'Red', sku: 'O-S', barcode: '2000001000038', stockQty: 10, active: false },
    ];

    expect(resolveScannedVariant('2000001000014', variants).status).toBe('found');
    expect(resolveScannedVariant('2000001000021', variants).status).toBe('out_of_stock');
    expect(resolveScannedVariant('2000001000038', variants).status).toBe('inactive');
    expect(resolveScannedVariant('9999999999999', variants).status).toBe('unknown');
  });
});

describe('Store persistence, duplicate guard, lookup & bulk barcode generation', () => {
  beforeEach(() => {
    globalThis.localStorage = createMemoryStorage();
    demoActions.resetDemoStore();
  });

  it('rejects saving duplicate barcodes and supports lookup + bulk generation', async () => {
    const state = loadState();
    const existingBarcode = state.variants[0].barcode;

    await expect(
      demoActions.saveProductWithVariants(
        { name: 'Dup Test', brand: 'ZB', category: 'Men', gstRate: 5, active: true },
        [
          {
            size: 'M',
            color: 'Blue',
            sku: 'DUP-1',
            barcode: existingBarcode,
            purchasePriceMinor: 10000,
            sellingPriceMinor: 20000,
            stockQty: 5,
          },
        ]
      )
    ).rejects.toThrow(/already used/);

    const found = await dataService.findVariantByBarcode(existingBarcode);
    expect(found).not.toBeNull();
    expect(found.id).toBe(state.variants[0].id);

    const ids = state.variants.slice(0, 3).map((v) => v.id);
    const updatedCount = await demoActions.bulkGenerateBarcodes(ids, 'CODE128', true);
    expect(updatedCount).toBe(3);

    const after = loadState();
    const regenerated = after.variants.filter((v) => ids.includes(v.id));
    expect(new Set(regenerated.map((v) => v.barcode)).size).toBe(3);
    expect(regenerated.every((v) => v.barcodeFormat === 'CODE128')).toBe(true);
    expect(computeEan13CheckDigit('200000000000')).toBe(8);
  });
});
