import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { createUserWithEmailAndPassword, signOut as fbSignOut } from 'firebase/auth';
import { db, getSecondaryAuth, isFirebaseConfigured } from './firebase.js';
import { DEFAULT_SETTINGS } from '../utils/constants.js';
import { calculateBill, validateCartStock } from '../utils/billing.js';
import {
  detectBarcodeFormat,
  generateUniqueBarcode,
  validateVariantBarcodes,
} from '../utils/barcode.js';
import { applyStockDelta, calculatePurchaseTotal, validatePurchaseLines } from '../utils/inventory.js';
import { calculateReturnAndExchange } from '../utils/returns.js';
import { demoActions, loadState, subscribeDemoStore } from './demoStore.js';
import { buildSampleData } from './seedData.js';

function sortDescByDate(list, field = 'createdAt') {
  return [...list].sort((a, b) => new Date(b[field] || 0) - new Date(a[field] || 0));
}

function subscribeCollection(collectionName, callback, orderField = 'createdAt') {
  if (!isFirebaseConfigured()) {
    return subscribeDemoStore((state) => {
      callback(state[collectionName] || []);
    });
  }
  const q = orderField
    ? query(collection(db, collectionName), orderBy(orderField, 'desc'))
    : collection(db, collectionName);

  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      callback(rows);
    },
    (err) => {
      console.error(`Error subscribing to ${collectionName}:`, err);
    }
  );
}

export const dataService = {
  subscribeSettings(callback) {
    if (!isFirebaseConfigured()) {
      return subscribeDemoStore((state) => callback(state.settings));
    }
    return onSnapshot(doc(db, 'settings', 'store'), (snap) => {
      if (snap.exists()) {
        callback({ ...DEFAULT_SETTINGS, ...snap.data() });
      } else {
        callback({ ...DEFAULT_SETTINGS });
      }
    });
  },

  async saveSettings(updates) {
    if (!isFirebaseConfigured()) return demoActions.saveSettings(updates);
    await setDoc(
      doc(db, 'settings', 'store'),
      { ...updates, updatedAt: new Date().toISOString() },
      { merge: true }
    );
    if (updates.nextInvoiceNumber !== undefined) {
      await setDoc(
        doc(db, 'counters', 'invoices'),
        { nextNumber: Number(updates.nextInvoiceNumber), updatedAt: new Date().toISOString() },
        { merge: true }
      );
    }
  },

  subscribeUsers(callback) {
    return subscribeCollection('users', callback, 'createdAt');
  },

  async createUser({ name, email, password, role }) {
    if (!isFirebaseConfigured()) return demoActions.createUser({ name, email, role });
    const secondaryAuth = getSecondaryAuth();
    const cred = await createUserWithEmailAndPassword(secondaryAuth, email.trim(), password);
    const uid = cred.user.uid;
    const now = new Date().toISOString();
    await setDoc(doc(db, 'users', uid), {
      id: uid,
      name: name.trim(),
      email: email.trim().toLowerCase(),
      role,
      active: true,
      createdAt: now,
      updatedAt: now,
    });
    await fbSignOut(secondaryAuth);
    return { id: uid, name, email, role, active: true };
  },

  async updateUser(userId, updates) {
    if (!isFirebaseConfigured()) return demoActions.updateUser(userId, updates);
    await updateDoc(doc(db, 'users', userId), {
      ...updates,
      updatedAt: new Date().toISOString(),
    });
  },

  subscribeProducts(callback) {
    return subscribeCollection('products', callback, 'createdAt');
  },

  subscribeVariants(callback) {
    return subscribeCollection('variants', callback, 'createdAt');
  },

  async saveProductWithVariants(productPayload, variantPayloads) {
    if (!isFirebaseConfigured()) {
      return demoActions.saveProductWithVariants(productPayload, variantPayloads);
    }
    const existingSnap = await getDocs(collection(db, 'variants'));
    const existingVariants = existingSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const usedBarcodes = new Set(existingVariants.map((v) => v.barcode).filter(Boolean));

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

    const barcodeCheck = validateVariantBarcodes(preparedPayloads, existingVariants);
    if (!barcodeCheck.valid) {
      throw new Error(barcodeCheck.errors[0]);
    }

    const now = new Date().toISOString();
    const productRef = productPayload.id
      ? doc(db, 'products', productPayload.id)
      : doc(collection(db, 'products'));

    const productDoc = {
      ...productPayload,
      id: productRef.id,
      active: productPayload.active !== false,
      updatedAt: now,
      createdAt: productPayload.createdAt || now,
    };

    await setDoc(productRef, productDoc, { merge: true });

    for (const v of preparedPayloads) {
      const variantRef = v.id ? doc(db, 'variants', v.id) : doc(collection(db, 'variants'));
      const vDoc = {
        ...v,
        id: variantRef.id,
        productId: productRef.id,
        productName: productDoc.name,
        brand: productDoc.brand,
        category: productDoc.category,
        gstRate: Number(v.gstRate ?? productDoc.gstRate ?? 5),
        imageUrl: v.imageUrl || productDoc.imageUrl || '',
        active: v.active !== false && productDoc.active !== false,
        updatedAt: now,
        createdAt: v.createdAt || now,
      };
      await setDoc(variantRef, vDoc, { merge: true });
    }
    return productDoc;
  },

  async saveVariant(variantPayload) {
    if (!isFirebaseConfigured()) return demoActions.saveVariant(variantPayload);
    const existingSnap = await getDocs(collection(db, 'variants'));
    const existingVariants = existingSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

    const now = new Date().toISOString();
    const ref = variantPayload.id
      ? doc(db, 'variants', variantPayload.id)
      : doc(collection(db, 'variants'));

    const assignedBarcode =
      String(variantPayload.barcode || '').trim() ||
      generateUniqueBarcode({
        format: variantPayload.barcodeFormat || 'EAN13',
        existingBarcodes: existingVariants.map((v) => v.barcode),
        hint: variantPayload.sku || variantPayload.productName,
      });

    const candidate = {
      ...variantPayload,
      id: ref.id,
      barcode: assignedBarcode,
      barcodeFormat:
        detectBarcodeFormat(assignedBarcode, variantPayload.barcodeFormat || 'AUTO') || 'CODE128',
    };

    const barcodeCheck = validateVariantBarcodes([candidate], existingVariants);
    if (!barcodeCheck.valid) {
      throw new Error(barcodeCheck.errors[0]);
    }

    const docData = {
      ...candidate,
      updatedAt: now,
      createdAt: variantPayload.createdAt || now,
    };
    await setDoc(ref, docData, { merge: true });
    return docData;
  },

  async bulkGenerateBarcodes(variantIds, format = 'EAN13', overwriteExisting = false) {
    if (!isFirebaseConfigured()) {
      return demoActions.bulkGenerateBarcodes(variantIds, format, overwriteExisting);
    }
    const existingSnap = await getDocs(collection(db, 'variants'));
    const existingVariants = existingSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const targetSet = new Set(variantIds);
    const usedBarcodes = new Set(
      existingVariants
        .filter((v) => !(targetSet.has(v.id) && overwriteExisting))
        .map((v) => v.barcode)
        .filter(Boolean)
    );

    const now = new Date().toISOString();
    const updates = [];
    for (const v of existingVariants) {
      if (!targetSet.has(v.id)) continue;
      if (v.barcode && !overwriteExisting) continue;
      const nextCode = generateUniqueBarcode({
        format,
        existingBarcodes: usedBarcodes,
        hint: v.sku || v.productName,
      });
      usedBarcodes.add(nextCode);
      updates.push(
        updateDoc(doc(db, 'variants', v.id), {
          barcode: nextCode,
          barcodeFormat: format,
          updatedAt: now,
        })
      );
    }
    await Promise.all(updates);
    return updates.length;
  },

  async findVariantByBarcode(rawCode) {
    const clean = String(rawCode || '').trim();
    if (!clean) return null;
    if (!isFirebaseConfigured()) {
      const state = loadState();
      const lower = clean.toLowerCase();
      return (
        state.variants.find((v) => String(v.barcode || '').trim().toLowerCase() === lower) ||
        state.variants.find((v) => String(v.sku || '').trim().toLowerCase() === lower) ||
        null
      );
    }
    const qBarcode = query(collection(db, 'variants'), where('barcode', '==', clean));
    const snap = await getDocs(qBarcode);
    if (!snap.empty) {
      return { id: snap.docs[0].id, ...snap.docs[0].data() };
    }
    const qSku = query(collection(db, 'variants'), where('sku', '==', clean.toUpperCase()));
    const skuSnap = await getDocs(qSku);
    if (!skuSnap.empty) {
      return { id: skuSnap.docs[0].id, ...skuSnap.docs[0].data() };
    }
    return null;
  },

  async toggleVariantActive(variantId, active) {
    if (!isFirebaseConfigured()) return demoActions.toggleVariantActive(variantId, active);
    await updateDoc(doc(db, 'variants', variantId), {
      active,
      updatedAt: new Date().toISOString(),
    });
  },

  subscribeSales(callback, user = null) {
    if (!isFirebaseConfigured()) {
      return subscribeDemoStore((state) => {
        const list =
          user?.role === 'cashier'
            ? state.sales.filter((s) => s.cashierId === user.id)
            : state.sales;
        callback(sortDescByDate(list));
      });
    }
    const q =
      user?.role === 'cashier'
        ? query(
            collection(db, 'sales'),
            where('cashierId', '==', user.id),
            orderBy('createdAt', 'desc')
          )
        : query(collection(db, 'sales'), orderBy('createdAt', 'desc'));

    return onSnapshot(q, (snap) => {
      callback(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
  },

  async createSaleAtomic(payload) {
    if (!isFirebaseConfigured()) return demoActions.createSaleAtomic(payload);

    const {
      cartItems,
      billDiscountType,
      billDiscountValue,
      paymentMethod,
      customerId,
      customerName,
      customerPhone,
      actor,
      notes = '',
    } = payload;

    return runTransaction(db, async (tx) => {
      const settingsSnap = await tx.get(doc(db, 'settings', 'store'));
      const settings = settingsSnap.exists()
        ? { ...DEFAULT_SETTINGS, ...settingsSnap.data() }
        : DEFAULT_SETTINGS;

      const counterRef = doc(db, 'counters', 'invoices');
      const counterSnap = await tx.get(counterRef);
      const nextNum = counterSnap.exists()
        ? counterSnap.data().nextNumber
        : settings.nextInvoiceNumber || 1001;

      const uniqueVariantIds = [...new Set(cartItems.map((i) => i.variantId))];
      const variantSnaps = await Promise.all(
        uniqueVariantIds.map((vid) => tx.get(doc(db, 'variants', vid)))
      );
      const variantsMap = new Map();
      variantSnaps.forEach((snap) => {
        if (snap.exists()) variantsMap.set(snap.id, { id: snap.id, ...snap.data() });
      });

      const stockCheck = validateCartStock(cartItems, variantsMap);
      if (!stockCheck.valid) {
        throw new Error(stockCheck.errors.join(' '));
      }

      const enrichedItems = cartItems.map((item) => {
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
          gstRate: item.gstRate ?? v.gstRate ?? settings.defaultGstRate,
        };
      });

      const bill = calculateBill(enrichedItems, {
        billDiscountType,
        billDiscountValue,
        defaultGstRate: settings.defaultGstRate,
      });

      let customerSnap = null;
      const customerRef = customerId ? doc(db, 'customers', customerId) : null;
      if (customerRef) {
        customerSnap = await tx.get(customerRef);
      }

      const now = new Date().toISOString();
      const invoiceNumber = `${settings.invoicePrefix || 'ZB-'}${nextNum}`;
      const saleRef = doc(collection(db, 'sales'));

      const saleDoc = {
        id: saleRef.id,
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

      // Deduct stock atomically
      const stockTracker = new Map();
      variantsMap.forEach((v, k) => stockTracker.set(k, v.stockQty));

      for (const line of bill.lines) {
        const prevStock = stockTracker.get(line.variantId);
        const nextStock = applyStockDelta(prevStock, -line.quantity);
        stockTracker.set(line.variantId, nextStock);

        tx.update(doc(db, 'variants', line.variantId), {
          stockQty: nextStock,
          updatedAt: now,
        });

        const movRef = doc(collection(db, 'stockMovements'));
        tx.set(movRef, {
          id: movRef.id,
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
          referenceId: saleRef.id,
          actorName: actor.name,
          createdAt: now,
        });
      }

      if (customerRef && customerSnap?.exists()) {
        const cData = customerSnap.data();
        tx.update(customerRef, {
          totalSpentMinor: (cData.totalSpentMinor || 0) + bill.grandTotalMinor,
          orderCount: (cData.orderCount || 0) + 1,
          updatedAt: now,
        });
      }

      tx.set(saleRef, saleDoc);
      tx.set(counterRef, { nextNumber: nextNum + 1, updatedAt: now }, { merge: true });

      return saleDoc;
    });
  },

  subscribeCustomers(callback) {
    return subscribeCollection('customers', callback, 'createdAt');
  },

  async saveCustomer(payload) {
    if (!isFirebaseConfigured()) return demoActions.saveCustomer(payload);
    const now = new Date().toISOString();
    const ref = payload.id ? doc(db, 'customers', payload.id) : doc(collection(db, 'customers'));
    const data = {
      totalSpentMinor: 0,
      orderCount: 0,
      ...payload,
      id: ref.id,
      updatedAt: now,
      createdAt: payload.createdAt || now,
    };
    await setDoc(ref, data, { merge: true });
    return data;
  },

  subscribeSuppliers(callback) {
    return subscribeCollection('suppliers', callback, 'createdAt');
  },

  async saveSupplier(payload) {
    if (!isFirebaseConfigured()) return demoActions.saveSupplier(payload);
    const now = new Date().toISOString();
    const ref = payload.id ? doc(db, 'suppliers', payload.id) : doc(collection(db, 'suppliers'));
    const data = {
      ...payload,
      id: ref.id,
      updatedAt: now,
      createdAt: payload.createdAt || now,
    };
    await setDoc(ref, data, { merge: true });
    return data;
  },

  subscribePurchases(callback) {
    return subscribeCollection('purchases', callback, 'createdAt');
  },

  async createPurchaseAtomic({ supplierId, purchaseInvoiceNumber, purchaseDate, lines, notes, actor }) {
    if (!isFirebaseConfigured()) {
      return demoActions.createPurchaseAtomic({
        supplierId,
        purchaseInvoiceNumber,
        purchaseDate,
        lines,
        notes,
        actor,
      });
    }
    const check = validatePurchaseLines(lines);
    if (!check.valid) throw new Error(check.errors.join(' '));

    return runTransaction(db, async (tx) => {
      const supSnap = await tx.get(doc(db, 'suppliers', supplierId));
      if (!supSnap.exists()) throw new Error('Selected supplier not found.');
      const supplier = { id: supSnap.id, ...supSnap.data() };

      const uniqueIds = [...new Set(lines.map((l) => l.variantId))];
      const vSnaps = await Promise.all(uniqueIds.map((id) => tx.get(doc(db, 'variants', id))));
      const variantsMap = new Map();
      vSnaps.forEach((s) => {
        if (s.exists()) variantsMap.set(s.id, { id: s.id, ...s.data() });
      });

      const enrichedLines = lines.map((line) => {
        const v = variantsMap.get(line.variantId);
        if (!v) throw new Error(`Variant ${line.variantId} not found.`);
        const qty = Math.round(Number(line.quantity));
        const unitCostMinor = Math.round(Number(line.unitCostMinor));
        return {
          variantId: v.id,
          productName: v.productName,
          sku: v.sku,
          size: v.size,
          color: v.color,
          quantity: qty,
          unitCostMinor,
          lineTotalMinor: qty * unitCostMinor,
        };
      });

      const totalCostMinor = calculatePurchaseTotal(enrichedLines);
      const now = new Date().toISOString();
      const purchaseRef = doc(collection(db, 'purchases'));
      const stockTracker = new Map();
      variantsMap.forEach((v, k) => stockTracker.set(k, v.stockQty));

      for (const line of enrichedLines) {
        const prevStock = stockTracker.get(line.variantId);
        const nextStock = applyStockDelta(prevStock, line.quantity);
        stockTracker.set(line.variantId, nextStock);

        tx.update(doc(db, 'variants', line.variantId), {
          stockQty: nextStock,
          purchasePriceMinor: line.unitCostMinor,
          updatedAt: now,
        });

        const movRef = doc(collection(db, 'stockMovements'));
        tx.set(movRef, {
          id: movRef.id,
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
          referenceId: purchaseRef.id,
          actorName: actor.name,
          createdAt: now,
        });
      }

      const purchaseDoc = {
        id: purchaseRef.id,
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
      tx.set(purchaseRef, purchaseDoc);
      return purchaseDoc;
    });
  },

  subscribeStockMovements(callback) {
    return subscribeCollection('stockMovements', callback, 'createdAt');
  },

  async adjustStockAtomic({ variantId, delta, reason, date, actor }) {
    if (!isFirebaseConfigured()) {
      return demoActions.adjustStockAtomic({ variantId, delta, reason, date, actor });
    }
    if (!reason?.trim()) throw new Error('Adjustment reason is required.');

    return runTransaction(db, async (tx) => {
      const vRef = doc(db, 'variants', variantId);
      const vSnap = await tx.get(vRef);
      if (!vSnap.exists()) throw new Error('Variant not found.');
      const variant = vSnap.data();
      const prevStock = variant.stockQty;
      const nextStock = applyStockDelta(prevStock, delta);
      const now = date ? new Date(date).toISOString() : new Date().toISOString();

      tx.update(vRef, { stockQty: nextStock, updatedAt: new Date().toISOString() });
      const movRef = doc(collection(db, 'stockMovements'));
      tx.set(movRef, {
        id: movRef.id,
        variantId,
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
    });
  },

  subscribeReturns(callback) {
    return subscribeCollection('returns', callback, 'createdAt');
  },

  async processReturnExchangeAtomic(payload) {
    if (!isFirebaseConfigured()) return demoActions.processReturnExchangeAtomic(payload);

    const { saleId, returnRequests, exchangeItems, settlementMethod, notes, actor } = payload;

    return runTransaction(db, async (tx) => {
      const saleRef = doc(db, 'sales', saleId);
      const saleSnap = await tx.get(saleRef);
      if (!saleSnap.exists()) throw new Error('Original sale invoice not found.');
      const sale = { id: saleSnap.id, ...saleSnap.data() };

      const settingsSnap = await tx.get(doc(db, 'settings', 'store'));
      const defaultGstRate = settingsSnap.exists()
        ? settingsSnap.data().defaultGstRate ?? DEFAULT_SETTINGS.defaultGstRate
        : DEFAULT_SETTINGS.defaultGstRate;

      const variantIdsNeeded = new Set([
        ...returnRequests
          .filter((r) => Math.round(Number(r.returnQty) || 0) > 0)
          .map((r) => sale.items[r.lineIndex]?.variantId)
          .filter(Boolean),
        ...(exchangeItems || []).map((e) => e.variantId),
      ]);

      const vSnaps = await Promise.all(
        [...variantIdsNeeded].map((id) => tx.get(doc(db, 'variants', id)))
      );
      const variantsMap = new Map();
      vSnaps.forEach((s) => {
        if (s.exists()) variantsMap.set(s.id, { id: s.id, ...s.data() });
      });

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
          gstRate: item.gstRate ?? v.gstRate ?? defaultGstRate,
        };
      });

      const summary = calculateReturnAndExchange(
        sale,
        returnRequests,
        enrichedExchange,
        defaultGstRate
      );
      if (!summary.valid) {
        throw new Error(summary.errors.join(' '));
      }

      const now = new Date().toISOString();
      const returnRef = doc(collection(db, 'returns'));
      const stockTracker = new Map();
      variantsMap.forEach((v, k) => stockTracker.set(k, v.stockQty));

      const updatedItems = sale.items.map((item, idx) => {
        const matched = summary.refundLines.find((r) => r.lineIndex === idx);
        if (!matched) return item;
        return {
          ...item,
          returnedQty: (item.returnedQty || 0) + matched.returnQty,
          refundedMinor: (item.refundedMinor || 0) + matched.refundMinor,
        };
      });
      tx.update(saleRef, { items: updatedItems, updatedAt: now });

      for (const rl of summary.refundLines) {
        const prevStock = stockTracker.get(rl.variantId);
        if (prevStock !== undefined) {
          const nextStock = rl.restoreStock ? applyStockDelta(prevStock, rl.returnQty) : prevStock;
          stockTracker.set(rl.variantId, nextStock);
          if (rl.restoreStock) {
            tx.update(doc(db, 'variants', rl.variantId), {
              stockQty: nextStock,
              updatedAt: now,
            });
          }
          const movRef = doc(collection(db, 'stockMovements'));
          tx.set(movRef, {
            id: movRef.id,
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
            referenceId: returnRef.id,
            actorName: actor.name,
            createdAt: now,
          });
        }
      }

      for (const ex of summary.exchangeLines) {
        const prevStock = stockTracker.get(ex.variantId);
        const nextStock = applyStockDelta(prevStock, -ex.quantity);
        stockTracker.set(ex.variantId, nextStock);
        tx.update(doc(db, 'variants', ex.variantId), {
          stockQty: nextStock,
          updatedAt: now,
        });
        const movRef = doc(collection(db, 'stockMovements'));
        tx.set(movRef, {
          id: movRef.id,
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
          referenceId: returnRef.id,
          actorName: actor.name,
          createdAt: now,
        });
      }

      const returnDoc = {
        id: returnRef.id,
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
      tx.set(returnRef, returnDoc);
      return returnDoc;
    });
  },

  async findSaleByInvoiceNumber(invoiceNumber) {
    const clean = String(invoiceNumber || '').trim().toUpperCase();
    if (!clean) return null;
    if (!isFirebaseConfigured()) {
      const state = loadState();
      return state.sales.find((s) => s.invoiceNumber.toUpperCase() === clean) || null;
    }
    const q = query(collection(db, 'sales'), where('invoiceNumber', '==', clean));
    const snap = await getDocs(q);
    if (snap.empty) return null;
    return { id: snap.docs[0].id, ...snap.docs[0].data() };
  },

  async seedSampleStoreData(actor) {
    if (!isFirebaseConfigured()) return demoActions.seedSampleStoreData(actor);
    const sample = buildSampleData(actor);
    const writes = [
      ...sample.products.map((p) => setDoc(doc(db, 'products', p.id), p, { merge: true })),
      ...sample.variants.map((v) => setDoc(doc(db, 'variants', v.id), v, { merge: true })),
      ...sample.customers.map((c) => setDoc(doc(db, 'customers', c.id), c, { merge: true })),
      ...sample.suppliers.map((s) => setDoc(doc(db, 'suppliers', s.id), s, { merge: true })),
      ...sample.sales.map((s) => setDoc(doc(db, 'sales', s.id), s, { merge: true })),
      ...sample.purchases.map((p) => setDoc(doc(db, 'purchases', p.id), p, { merge: true })),
      ...sample.stockMovements.map((m) => setDoc(doc(db, 'stockMovements', m.id), m, { merge: true })),
      setDoc(
        doc(db, 'counters', 'invoices'),
        { nextNumber: sample.nextInvoiceNumber, updatedAt: new Date().toISOString() },
        { merge: true }
      ),
    ];
    await Promise.all(writes);
  },
};
