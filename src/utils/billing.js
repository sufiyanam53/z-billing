function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

/**
 * Allocate an integer `totalMinor` proportionally across `weights` using the
 * largest-remainder (Hamilton) method so the sum of parts equals `totalMinor` exactly.
 */
export function allocateProportionally(totalMinor, weights) {
  if (!weights.length || totalMinor <= 0) {
    return weights.map(() => 0);
  }
  const weightSum = weights.reduce((acc, w) => acc + Math.max(0, w), 0);
  if (weightSum <= 0) {
    return weights.map(() => 0);
  }

  const rawShares = weights.map((w) => (totalMinor * Math.max(0, w)) / weightSum);
  const floors = rawShares.map((s) => Math.floor(s));
  let remainder = totalMinor - floors.reduce((a, b) => a + b, 0);

  const rankedIndices = rawShares
    .map((s, idx) => ({ idx, frac: s - floors[idx] }))
    .sort((a, b) => b.frac - a.frac);

  for (let i = 0; i < rankedIndices.length && remainder > 0; i += 1) {
    floors[rankedIndices[i].idx] += 1;
    remainder -= 1;
  }

  return floors;
}

/**
 * Documented Billing Calculation Order (all currency values in integer minor units):
 * 1. Line Gross = unitSellingPriceMinor * quantity
 * 2. Line Item Discount = % of Line Gross (rounded) OR flat minor amount (clamped to Line Gross)
 * 3. Line After Item Discount = Line Gross - Line Item Discount
 * 4. Subtotal After Item Discounts = sum(Line After Item Discount)
 * 5. Bill Discount = % of Subtotal After Item Discounts (rounded) OR flat minor amount (clamped)
 * 6. Bill Discount Allocated Proportionally across lines (largest-remainder, exact sum)
 * 7. Line Taxable Amount = Line After Item Discount - Line Allocated Bill Discount
 * 8. Line GST Tax = Math.round(Line Taxable Amount * gstRate / 100)
 * 9. Line Total = Line Taxable Amount + Line GST Tax
 * 10. Grand Total = sum(Line Total)
 */
export function calculateBill(items, options = {}) {
  const {
    billDiscountType = 'flat', // 'flat' | 'percent'
    billDiscountValue = 0, // minor units when 'flat', 0..100 when 'percent'
    defaultGstRate = 0,
  } = options;

  const normalizedLines = (items || []).map((item) => {
    const quantity = Math.max(0, Math.round(Number(item.quantity) || 0));
    const unitSellingPriceMinor = Math.max(0, Math.round(Number(item.unitSellingPriceMinor) || 0));
    const purchasePriceMinor = Math.max(0, Math.round(Number(item.purchasePriceMinor) || 0));
    const gstRate = clamp(
      Number(item.gstRate !== undefined && item.gstRate !== null ? item.gstRate : defaultGstRate) || 0,
      0,
      100
    );

    const lineGrossMinor = unitSellingPriceMinor * quantity;
    const itemDiscountType = item.itemDiscountType === 'percent' ? 'percent' : 'flat';
    const rawItemDisc = Math.max(0, Number(item.itemDiscountValue) || 0);

    let lineItemDiscountMinor = 0;
    if (itemDiscountType === 'percent') {
      const pct = clamp(rawItemDisc, 0, 100);
      lineItemDiscountMinor = Math.round((lineGrossMinor * pct) / 100);
    } else {
      lineItemDiscountMinor = clamp(Math.round(rawItemDisc), 0, lineGrossMinor);
    }

    const lineAfterItemDiscountMinor = lineGrossMinor - lineItemDiscountMinor;

    return {
      ...item,
      quantity,
      unitSellingPriceMinor,
      purchasePriceMinor,
      gstRate,
      itemDiscountType,
      itemDiscountValue: rawItemDisc,
      lineGrossMinor,
      lineItemDiscountMinor,
      lineAfterItemDiscountMinor,
    };
  });

  const grossSubtotalMinor = normalizedLines.reduce((sum, l) => sum + l.lineGrossMinor, 0);
  const itemDiscountTotalMinor = normalizedLines.reduce((sum, l) => sum + l.lineItemDiscountMinor, 0);
  const subtotalAfterItemDiscountsMinor = normalizedLines.reduce(
    (sum, l) => sum + l.lineAfterItemDiscountMinor,
    0
  );

  const rawBillDisc = Math.max(0, Number(billDiscountValue) || 0);
  let billDiscountMinor = 0;
  if (billDiscountType === 'percent') {
    const pct = clamp(rawBillDisc, 0, 100);
    billDiscountMinor = Math.round((subtotalAfterItemDiscountsMinor * pct) / 100);
  } else {
    billDiscountMinor = clamp(Math.round(rawBillDisc), 0, subtotalAfterItemDiscountsMinor);
  }

  const allocatedBillDiscounts = allocateProportionally(
    billDiscountMinor,
    normalizedLines.map((l) => l.lineAfterItemDiscountMinor)
  );

  const computedLines = normalizedLines.map((line, index) => {
    const lineBillDiscountMinor = allocatedBillDiscounts[index] || 0;
    const lineTotalDiscountMinor = line.lineItemDiscountMinor + lineBillDiscountMinor;
    const lineTaxableMinor = line.lineAfterItemDiscountMinor - lineBillDiscountMinor;
    const lineTaxMinor = Math.round((lineTaxableMinor * line.gstRate) / 100);
    const lineTotalMinor = lineTaxableMinor + lineTaxMinor;
    const lineCostMinor = line.purchasePriceMinor * line.quantity;

    return {
      ...line,
      lineBillDiscountMinor,
      lineTotalDiscountMinor,
      lineTaxableMinor,
      lineTaxMinor,
      lineTotalMinor,
      lineCostMinor,
    };
  });

  const totalDiscountMinor = itemDiscountTotalMinor + billDiscountMinor;
  const taxableSubtotalMinor = computedLines.reduce((sum, l) => sum + l.lineTaxableMinor, 0);
  const taxTotalMinor = computedLines.reduce((sum, l) => sum + l.lineTaxMinor, 0);
  const grandTotalMinor = taxableSubtotalMinor + taxTotalMinor;
  const totalCostMinor = computedLines.reduce((sum, l) => sum + l.lineCostMinor, 0);
  const grossProfitMinor = taxableSubtotalMinor - totalCostMinor;

  return {
    lines: computedLines,
    grossSubtotalMinor,
    itemDiscountTotalMinor,
    subtotalAfterItemDiscountsMinor,
    billDiscountMinor,
    totalDiscountMinor,
    taxableSubtotalMinor,
    taxTotalMinor,
    grandTotalMinor,
    totalCostMinor,
    grossProfitMinor,
  };
}

/**
 * Validate that cart quantities do not exceed live available stock.
 */
export function validateCartStock(cartItems, variantsMap) {
  const errors = [];
  if (!cartItems || cartItems.length === 0) {
    return { valid: false, errors: ['Cart is empty. Add at least one product.'] };
  }

  const qtyByVariant = {};
  for (const item of cartItems) {
    const qty = Math.round(Number(item.quantity) || 0);
    if (qty <= 0) {
      errors.push(`Invalid quantity for ${item.productName || item.sku || item.variantId}.`);
      continue;
    }
    qtyByVariant[item.variantId] = (qtyByVariant[item.variantId] || 0) + qty;
  }

  for (const [variantId, requestedQty] of Object.entries(qtyByVariant)) {
    const variant = variantsMap instanceof Map ? variantsMap.get(variantId) : variantsMap[variantId];
    if (!variant) {
      errors.push(`Product variant (${variantId}) no longer exists.`);
      continue;
    }
    if (variant.active === false) {
      errors.push(`${variant.productName} (${variant.size}/${variant.color}) is inactive.`);
      continue;
    }
    if (requestedQty > variant.stockQty) {
      errors.push(
        `Insufficient stock for ${variant.productName} (${variant.size}/${variant.color}): requested ${requestedQty}, available ${variant.stockQty}.`
      );
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}
