import { DEFAULT_SETTINGS } from '../utils/constants.js';
import { calculateBill, validateCartStock } from '../utils/billing.js';
import {
  detectBarcodeFormat,
  generateUniqueBarcode,
  validateVariantBarcodes,
} from '../utils/barcode.js';
import { applyStockDelta, calculatePurchaseTotal, validatePurchaseLines } from '../utils/inventory.js';
import { calculateReturnAndExchange } from '../utils/returns.js';
import { buildSampleData } from './seedData.js';

const STORAGE_KEY = 'zee_billing_demo_store_v1';
const AUTH_KEY = 'zee_billing_demo_session_v1';

const DEFAULT_DEMO_USERS = [
  {
    id: 'demo-admin',
    name: 'Zaid Admin',
    email: 'admin@zeebilling.local',
    role: 'admin',
    active: true,
    createdAt: new Date().toISOString(),
  },
  {
    id: 'demo-staff',
    name: 'Sara Staff',
    email: 'staff@zeebilling.local',
    role: 'staff',
    active: true,
    createdAt: new Date().toISOString(),
  },
  {
    id: 'demo-cashier',
    name: 'Kabir Cashier',
    email: 'cashier@zeebilling.local',
    role: 'cashier',
    active: true,
    createdAt: new Date().toISOString(),
  },
];

const listeners = new Set();

function notifyAll() {
  const snapshot = loadState();
  listeners.forEach((cb) => cb(snapshot));
}

function createInitialState() {
  const sample = buildSampleData({ id: 'demo-admin', name: 'Zaid Admin' });
  return {
    settings: { ...DEFAULT_SETTINGS, nextInvoiceNumber: sample.nextInvoiceNumber },
    users: DEFAULT_DEMO_USERS,
    products: sample.products,
    variants: sample.variants,
    customers: sample.customers,
    suppliers: sample.suppliers,
    sales: sample.sales,
    purchases: sample.purchases,
    stockMovements: sample.stockMovements,
    returns: sample.returns,
  };
}

export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const initial = createInitialState();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
      return initial;
    }
    return JSON.parse(raw);
  } catch {
    return createInitialState();
  }
}

function saveState(nextState) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
  notifyAll();
}

export function subscribeDemoStore(callback) {
  listeners.add(callback);
  callback(loadState());
  return () => listeners.delete(callback);
}

export function getDemoSessionUser() {
  try {
    const uid = localStorage.getItem(AUTH_KEY);
    if (!uid) return null;
    const state = loadState();
    const user = state.users.find((u) => u.id === uid && u.active !== false);
    return user || null;
  } catch {
    return null;
  }
}

export function demoSignIn(email, roleFallback = null) {
  const state = loadState();
  let user = state.users.find(
    (u) => u.email.toLowerCase() === String(email || '').trim().toLowerCase()
  );
  if (!user && roleFallback) {
    user = state.users.find((u) => u.role === roleFallback && u.active !== false);
  }
  if (!user) {
    throw new Error('No demo account found for that email.');
  }
  if (user.active === false) {
    throw new Error('This account has been deactivated by an Administrator.');
  }
  localStorage.setItem(AUTH_KEY, user.id);
  notifyAll();
  return user;
}

export function demoSignOut() {
  localStorage.removeItem(AUTH_KEY);
  notifyAll();
}

function makeId(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export const demoActions = {
  async saveSettings(updates) {
    const state = loadState();
    state.settings = { ...state.settings, ...updates, updatedAt: new Date().toISOString() };
    saveState(state);
    return state.settings;
  },

  async createUser({ name, email, role }) {
    const state = loadState();
    if (state.users.some((u) => u.email.toLowerCase() === email.toLowerCase())) {
      throw new Error('A user with this email already exists.');
    }
    const newUser = {
      id: makeId('usr'),
      name: name.trim(),
      email: email.trim().toLowerCase(),
      role,
      active: true,
      createdAt: new Date().toISOString(),
    };
    state.users.unshift(newUser);
    saveState(state);
    return newUser;
  },

  async updateUser(userId, updates) {
    const state = loadState();
    state.users = state.users.map((u) =>
      u.id === userId ? { ...u, ...updates, updatedAt: new Date().toISOString() } : u
    );
    saveState(state);
  },

  async saveProductWithVariants(productPayload, variantPayloads) {
    const state = loadState();
    const now = new Date().toISOString();
    const usedBarcodes = new Set(state.variants.map((v) => v.barcode).filter(Boolean));

    const preparedPayloads = variantPayloads.map((v) => {
      const assignedBarcode =
        String(v.barcode || '').trim() ||
        generateUniqueBarcode({
          format: v.barcodeFormat || 'EAN13',
          existingBarcodes: usedBarcodes,
          hint: v.sku || productPayload.name,
        });
      usedBarcodes.add(assignedBarcode);
      return {
        ...v,
        barcode: assignedBarcode,
        barcodeFormat: detectBarcodeFormat(assignedBarcode, v.barcodeFormat || 'AUTO') || 'CODE128',
      };
    });

    const barcodeCheck = validateVariantBarcodes(preparedPayloads, state.variants);
    if (!barcodeCheck.valid) {
      throw new Error(barcodeCheck.errors[0]);
    }

    const productId = productPayload.id || makeId('prod');
    const productDoc = {
      ...productPayload,
      id: productId,
      active: productPayload.active !== false,
      updatedAt: now,
      createdAt: productPayload.createdAt || now,
    };

    const existingIdx = state.products.findIndex((p) => p.id === productId);
    if (existingIdx >= 0) {
      state.products[existingIdx] = productDoc;
    } else {
      state.products.unshift(productDoc);
    }

    for (const v of preparedPayloads) {
      const variantId = v.id || makeId('var');
      const vDoc = {
        ...v,
        id: variantId,
        productId,
        productName: productDoc.name,
        brand: productDoc.brand,
        category: productDoc.category,
        gstRate: Number(v.gstRate ?? productDoc.gstRate ?? 5),
        imageUrl: v.imageUrl || productDoc.imageUrl || '',
        active: v.active !== false && productDoc.active !== false,
        updatedAt: now,
        createdAt: v.createdAt || now,
      };
      const vIdx = state.variants.findIndex((item) => item.id === variantId);
      if (vIdx >= 0) {
        state.variants[vIdx] = vDoc;
      } else {
        state.variants.unshift(vDoc);
      }
    }

    saveState(state);
    return productDoc;
  },

  async saveVariant(variantPayload) {
    const state = loadState();
    const now = new Date().toISOString();
    const id = variantPayload.id || makeId('var');
    const assignedBarcode =
      String(variantPayload.barcode || '').trim() ||
      generateUniqueBarcode({
        format: variantPayload.barcodeFormat || 'EAN13',
        existingBarcodes: state.variants.map((v) => v.barcode),
        hint: variantPayload.sku || variantPayload.productName,
      });

    const candidate = {
      ...variantPayload,
      id,
      barcode: assignedBarcode,
      barcodeFormat:
        detectBarcodeFormat(assignedBarcode, variantPayload.barcodeFormat || 'AUTO') || 'CODE128',
    };

    const barcodeCheck = validateVariantBarcodes([candidate], state.variants);
    if (!barcodeCheck.valid) {
      throw new Error(barcodeCheck.errors[0]);
    }

    const doc = {
      ...candidate,
      updatedAt: now,
      createdAt: variantPayload.createdAt || now,
    };
    const idx = state.variants.findIndex((v) => v.id === id);
    if (idx >= 0) {
      state.variants[idx] = doc;
    } else {
      state.variants.unshift(doc);
    }
    saveState(state);
    return doc;
  },

  async bulkGenerateBarcodes(variantIds, format = 'EAN13', overwriteExisting = false) {
    const state = loadState();
    const now = new Date().toISOString();
    const targetSet = new Set(variantIds);
    const usedBarcodes = new Set(
      state.variants
        .filter((v) => !(targetSet.has(v.id) && overwriteExisting))
        .map((v) => v.barcode)
        .filter(Boolean)
    );

    let updatedCount = 0;
    state.variants = state.variants.map((v) => {
      if (!targetSet.has(v.id)) return v;
      if (v.barcode && !overwriteExisting) return v;
      const nextCode = generateUniqueBarcode({
        format,
        existingBarcodes: usedBarcodes,
        hint: v.sku || v.productName,
      });
      usedBarcodes.add(nextCode);
      updatedCount += 1;
      return {
        ...v,
        barcode: nextCode,
        barcodeFormat: format,
        updatedAt: now,
      };
    });

    saveState(state);
    return updatedCount;
  },

  async toggleVariantActive(variantId, active) {
    const state = loadState();
    state.variants = state.variants.map((v) =>
      v.id === variantId ? { ...v, active, updatedAt: new Date().toISOString() } : v
    );
    saveState(state);
  },

  async createSaleAtomic({
    cartItems,
    billDiscountType,
    billDiscountValue,
    paymentMethod,
    customerId,
    customerName,
    customerPhone,
    actor,
    notes = '',
  }) {
    const state = loadState();
    const variantsMap = new Map(state.variants.map((v) => [v.id, v]));
    const stockCheck = validateCartStock(cartItems, variantsMap);
    if (!stockCheck.valid) {
      throw new Error(stockCheck.errors.join(' '));
    }

    const enrichedItems = cartItems.map((item) => {
      const variant = variantsMap.get(item.variantId);
      return {
        ...item,
        productName: variant.productName,
        sku: variant.sku,
        category: variant.category,
        size: variant.size,
        color: variant.color,
        unitSellingPriceMinor: variant.sellingPriceMinor,
        purchasePriceMinor: variant.purchasePriceMinor,
        gstRate: item.gstRate ?? variant.gstRate ?? state.settings.defaultGstRate,
      };
    });

    const bill = calculateBill(enrichedItems, {
      billDiscountType,
      billDiscountValue,
      defaultGstRate: state.settings.defaultGstRate,
    });

    const nextNum = state.settings.nextInvoiceNumber || 1001;
    const invoiceNumber = `${state.settings.invoicePrefix || 'ZB-'}${nextNum}`;
    const now = new Date().toISOString();
    const saleId = makeId('sale');

    const saleDoc = {
      id: saleId,
      invoiceNumber,
      customerId: customerId || null,
      customerName: customerName?.trim() || 'Walk-in Customer',
      customerPhone: customerPhone?.trim() || '',
      cashierId: actor.id,
      cashierName: actor.name,
      paymentMethod,
      notes,
      items: bill.lines.map((l) => ({
        ...l,
        returnedQty: 0,
        refundedMinor: 0,
      })),
      grossSubtotalMinor: bill.grossSubtotalMinor,
      itemDiscountTotalMinor: bill.itemDiscountTotalMinor,
      billDiscountType,
      billDiscountValue,
      billDiscountMinor: bill.billDiscountMinor,
      totalDiscountMinor: bill.totalDiscountMinor,
      taxableSubtotalMinor: bill.taxableSubtotalMinor,
      taxTotalMinor: bill.taxTotalMinor,
      grandTotalMinor: bill.grandTotalMinor,
      totalCostMinor: bill.totalCostMinor,
      grossProfitMinor: bill.grossProfitMinor,
      createdAt: now,
    };

    // Deduct stock & log movements
    for (const line of bill.lines) {
      const idx = state.variants.findIndex((v) => v.id === line.variantId);
      const prevStock = state.variants[idx].stockQty;
      const nextStock = applyStockDelta(prevStock, -line.quantity);
      state.variants[idx] = { ...state.variants[idx], stockQty: nextStock, updatedAt: now };

      state.stockMovements.unshift({
        id: makeId('mov'),
        variantId: line.variantId,
        productName: line.productName,
        sku: line.sku,
        size: line.size,
        color: line.color,
        type: 'sale',
        delta: -line.quantity,
        previousStock: prevStock,
        newStock: nextStock,
        reason: `Sale ${invoiceNumber}`,
        referenceId: saleId,
        actorName: actor.name,
        createdAt: now,
      });
    }

    if (customerId) {
      state.customers = state.customers.map((c) =>
        c.id === customerId
          ? {
              ...c,
              totalSpentMinor: (c.totalSpentMinor || 0) + bill.grandTotalMinor,
              orderCount: (c.orderCount || 0) + 1,
              updatedAt: now,
            }
          : c
      );
    }

    state.sales.unshift(saleDoc);
    state.settings.nextInvoiceNumber = nextNum + 1;
    saveState(state);
    return saleDoc;
  },

  async saveCustomer(customerPayload) {
    const state = loadState();
    const now = new Date().toISOString();
    const id = customerPayload.id || makeId('cust');
    const existing = state.customers.find((c) => c.id === id);
    const doc = {
      totalSpentMinor: 0,
      orderCount: 0,
      ...existing,
      ...customerPayload,
      id,
      updatedAt: now,
      createdAt: existing?.createdAt || now,
    };
    if (existing) {
      state.customers = state.customers.map((c) => (c.id === id ? doc : c));
    } else {
      state.customers.unshift(doc);
    }
    saveState(state);
    return doc;
  },

  async saveSupplier(supplierPayload) {
    const state = loadState();
    const now = new Date().toISOString();
    const id = supplierPayload.id || makeId('sup');
    const existing = state.suppliers.find((s) => s.id === id);
    const doc = {
      ...existing,
      ...supplierPayload,
      id,
      updatedAt: now,
      createdAt: existing?.createdAt || now,
    };
    if (existing) {
      state.suppliers = state.suppliers.map((s) => (s.id === id ? doc : s));
    } else {
      state.suppliers.unshift(doc);
    }
    saveState(state);
    return doc;
  },

  async createPurchaseAtomic({ supplierId, purchaseInvoiceNumber, purchaseDate, lines, notes, actor }) {
    const check = validatePurchaseLines(lines);
    if (!check.valid) throw new Error(check.errors.join(' '));

    const state = loadState();
    const supplier = state.suppliers.find((s) => s.id === supplierId);
    if (!supplier) throw new Error('Selected supplier not found.');

    const now = new Date().toISOString();
    const purchaseId = makeId('pur');
    const enrichedLines = lines.map((line) => {
      const variant = state.variants.find((v) => v.id === line.variantId);
      if (!variant) throw new Error(`Variant ${line.variantId} not found.`);
      const qty = Math.round(Number(line.quantity));
      const unitCostMinor = Math.round(Number(line.unitCostMinor));
      return {
        variantId: variant.id,
        productName: variant.productName,
        sku: variant.sku,
        size: variant.size,
        color: variant.color,
        quantity: qty,
        unitCostMinor,
        lineTotalMinor: qty * unitCostMinor,
      };
    });

    const totalCostMinor = calculatePurchaseTotal(enrichedLines);

    for (const line of enrichedLines) {
      const idx = state.variants.findIndex((v) => v.id === line.variantId);
      const prevStock = state.variants[idx].stockQty;
      const nextStock = applyStockDelta(prevStock, line.quantity);
      state.variants[idx] = {
        ...state.variants[idx],
        stockQty: nextStock,
        purchasePriceMinor: line.unitCostMinor,
        updatedAt: now,
      };
      state.stockMovements.unshift({
        id: makeId('mov'),
        variantId: line.variantId,
        productName: line.productName,
        sku: line.sku,
        size: line.size,
        color: line.color,
        type: 'purchase',
        delta: line.quantity,
        previousStock: prevStock,
        newStock: nextStock,
        reason: `Purchase ${purchaseInvoiceNumber}`,
        referenceId: purchaseId,
        actorName: actor.name,
        createdAt: now,
      });
    }

    const purchaseDoc = {
      id: purchaseId,
      purchaseInvoiceNumber: purchaseInvoiceNumber.trim(),
      purchaseDate,
      supplierId: supplier.id,
      supplierName: supplier.name,
      items: enrichedLines,
      totalCostMinor,
      notes: notes || '',
      recordedById: actor.id,
      recordedByName: actor.name,
      createdAt: now,
    };
    state.purchases.unshift(purchaseDoc);
    saveState(state);
    return purchaseDoc;
  },

  async adjustStockAtomic({ variantId, delta, reason, date, actor }) {
    if (!reason?.trim()) throw new Error('Adjustment reason is required.');
    const state = loadState();
    const idx = state.variants.findIndex((v) => v.id === variantId);
    if (idx < 0) throw new Error('Variant not found.');

    const variant = state.variants[idx];
    const prevStock = variant.stockQty;
    const nextStock = applyStockDelta(prevStock, delta);
    const now = date ? new Date(date).toISOString() : new Date().toISOString();

    state.variants[idx] = { ...variant, stockQty: nextStock, updatedAt: new Date().toISOString() };
    state.stockMovements.unshift({
      id: makeId('mov'),
      variantId: variant.id,
      productName: variant.productName,
      sku: variant.sku,
      size: variant.size,
      color: variant.color,
      type: delta >= 0 ? 'stock_in' : 'adjustment',
      delta: Math.round(Number(delta)),
      previousStock: prevStock,
      newStock: nextStock,
      reason: reason.trim(),
      referenceId: null,
      actorName: actor.name,
      createdAt: now,
    });
    saveState(state);
  },

  async processReturnExchangeAtomic({
    saleId,
    returnRequests,
    exchangeItems,
    settlementMethod,
    notes,
    actor,
  }) {
    const state = loadState();
    const saleIdx = state.sales.findIndex((s) => s.id === saleId);
    if (saleIdx < 0) throw new Error('Original sale invoice not found.');
    const sale = state.sales[saleIdx];

    const variantsMap = new Map(state.variants.map((v) => [v.id, v]));
    if (exchangeItems?.length) {
      const exCheck = validateCartStock(exchangeItems, variantsMap);
      if (!exCheck.valid) throw new Error(exCheck.errors.join(' '));
    }

    const enrichedExchange = (exchangeItems || []).map((item) => {
      const v = variantsMap.get(item.variantId);
      return {
        ...item,
        productName: v.productName,
        sku: v.sku,
        category: v.category,
        size: v.size,
        color: v.color,
        unitSellingPriceMinor: v.sellingPriceMinor,
        purchasePriceMinor: v.purchasePriceMinor,
        gstRate: item.gstRate ?? v.gstRate ?? state.settings.defaultGstRate,
      };
    });

    const summary = calculateReturnAndExchange(
      sale,
      returnRequests,
      enrichedExchange,
      state.settings.defaultGstRate
    );
    if (!summary.valid) {
      throw new Error(summary.errors.join(' '));
    }

    const now = new Date().toISOString();
    const returnId = makeId('ret');

    // Update sale returnedQty and refundedMinor
    const updatedItems = sale.items.map((item, idx) => {
      const matched = summary.refundLines.find((r) => r.lineIndex === idx);
      if (!matched) return item;
      return {
        ...item,
        returnedQty: (item.returnedQty || 0) + matched.returnQty,
        refundedMinor: (item.refundedMinor || 0) + matched.refundMinor,
      };
    });
    state.sales[saleIdx] = { ...sale, items: updatedItems, updatedAt: now };

    // Restore stock for Resellable returns; log Damaged/Defective without incrementing stock
    for (const rl of summary.refundLines) {
      const vIdx = state.variants.findIndex((v) => v.id === rl.variantId);
      if (vIdx >= 0) {
        const prevStock = state.variants[vIdx].stockQty;
        const nextStock = rl.restoreStock ? applyStockDelta(prevStock, rl.returnQty) : prevStock;
        if (rl.restoreStock) {
          state.variants[vIdx] = { ...state.variants[vIdx], stockQty: nextStock, updatedAt: now };
        }
        state.stockMovements.unshift({
          id: makeId('mov'),
          variantId: rl.variantId,
          productName: rl.productName,
          sku: rl.sku,
          size: rl.size,
          color: rl.color,
          type: rl.restoreStock ? 'return_restock' : 'return_damaged',
          delta: rl.restoreStock ? rl.returnQty : 0,
          previousStock: prevStock,
          newStock: nextStock,
          reason: `Return on ${sale.invoiceNumber} (${rl.condition})`,
          referenceId: returnId,
          actorName: actor.name,
          createdAt: now,
        });
      }
    }

    // Deduct stock for exchange replacement items
    for (const ex of summary.exchangeLines) {
      const vIdx = state.variants.findIndex((v) => v.id === ex.variantId);
      const prevStock = state.variants[vIdx].stockQty;
      const nextStock = applyStockDelta(prevStock, -ex.quantity);
      state.variants[vIdx] = { ...state.variants[vIdx], stockQty: nextStock, updatedAt: now };
      state.stockMovements.unshift({
        id: makeId('mov'),
        variantId: ex.variantId,
        productName: ex.productName,
        sku: ex.sku,
        size: ex.size,
        color: ex.color,
        type: 'exchange_out',
        delta: -ex.quantity,
        previousStock: prevStock,
        newStock: nextStock,
        reason: `Exchange on ${sale.invoiceNumber}`,
        referenceId: returnId,
        actorName: actor.name,
        createdAt: now,
      });
    }

    const returnDoc = {
      id: returnId,
      saleId: sale.id,
      invoiceNumber: sale.invoiceNumber,
      customerName: sale.customerName,
      type: summary.exchangeLines.length > 0 ? 'exchange' : 'return',
      refundLines: summary.refundLines,
      exchangeLines: summary.exchangeLines,
      totalRefundMinor: summary.totalRefundMinor,
      exchangeTotalMinor: summary.exchangeTotalMinor,
      exchangeTaxableMinor: summary.exchangeTaxableMinor,
      netDifferenceMinor: summary.netDifferenceMinor,
      amountToCollectMinor: summary.amountToCollectMinor,
      amountToRefundMinor: summary.amountToRefundMinor,
      settlementMethod: settlementMethod || 'Cash',
      notes: notes || '',
      processedById: actor.id,
      processedByName: actor.name,
      createdAt: now,
    };

    state.returns.unshift(returnDoc);
    saveState(state);
    return returnDoc;
  },

  async seedSampleStoreData(actor) {
    const state = loadState();
    const sample = buildSampleData(actor);
    const mergeById = (existing, incoming) => {
      const map = new Map(existing.map((i) => [i.id, i]));
      incoming.forEach((i) => {
        if (!map.has(i.id)) map.set(i.id, i);
      });
      return Array.from(map.values());
    };
    state.products = mergeById(state.products, sample.products);
    state.variants = mergeById(state.variants, sample.variants);
    state.customers = mergeById(state.customers, sample.customers);
    state.suppliers = mergeById(state.suppliers, sample.suppliers);
    state.sales = mergeById(state.sales, sample.sales);
    state.purchases = mergeById(state.purchases, sample.purchases);
    state.stockMovements = mergeById(state.stockMovements, sample.stockMovements);
    if ((state.settings.nextInvoiceNumber || 1001) < sample.nextInvoiceNumber) {
      state.settings.nextInvoiceNumber = sample.nextInvoiceNumber;
    }
    saveState(state);
  },

  resetDemoStore() {
    const fresh = createInitialState();
    saveState(fresh);
  },
};
