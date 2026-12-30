import { calculateBill } from './billing.js';

export function getReturnableQty(saleItem) {
  const sold = Math.max(0, Math.round(Number(saleItem?.quantity) || 0));
  const returned = Math.max(0, Math.round(Number(saleItem?.returnedQty) || 0));
  return Math.max(0, sold - returned);
}

/**
 * Validate return item selections against original sale quantities.
 * Prevents returning more units than originally sold across cumulative returns.
 */
export function validateReturnItems(sale, returnRequests) {
  const errors = [];
  if (!sale) {
    return { valid: false, errors: ['Original invoice not found.'] };
  }
  if (!returnRequests || returnRequests.length === 0) {
    return { valid: false, errors: ['Select at least one item to return.'] };
  }

  const requestedByLineIndex = {};
  for (const req of returnRequests) {
    const qty = Math.round(Number(req.returnQty) || 0);
    if (qty <= 0) continue;
    requestedByLineIndex[req.lineIndex] = (requestedByLineIndex[req.lineIndex] || 0) + qty;
  }

  const entries = Object.entries(requestedByLineIndex);
  if (entries.length === 0) {
    return { valid: false, errors: ['Enter return quantity greater than 0 for at least one item.'] };
  }

  for (const [idxStr, totalReqQty] of entries) {
    const idx = Number(idxStr);
    const saleItem = sale.items?.[idx];
    if (!saleItem) {
      errors.push(`Invalid line item #${idx + 1}.`);
      continue;
    }
    const maxReturnable = getReturnableQty(saleItem);
    if (totalReqQty > maxReturnable) {
      errors.push(
        `Cannot return ${totalReqQty} unit(s) of ${saleItem.productName} (${saleItem.size}/${saleItem.color}); only ${maxReturnable} returnable unit(s) remaining.`
      );
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Calculate refund amount, exchange price difference, and stock restoration quantities.
 */
export function calculateReturnAndExchange(sale, returnRequests, exchangeItems = [], defaultGstRate = 0) {
  const validation = validateReturnItems(sale, returnRequests);
  if (!validation.valid) {
    return { valid: false, errors: validation.errors };
  }

  const refundLines = [];
  let totalRefundMinor = 0;

  for (const req of returnRequests) {
    const returnQty = Math.round(Number(req.returnQty) || 0);
    if (returnQty <= 0) continue;

    const saleItem = sale.items[req.lineIndex];
    const originalQty = saleItem.quantity;
    const maxReturnable = getReturnableQty(saleItem);
    const alreadyRefundedMinor = Math.round(Number(saleItem.refundedMinor) || 0);
    const remainingRefundableMinor = Math.max(0, saleItem.lineTotalMinor - alreadyRefundedMinor);

    let lineRefundMinor;
    if (returnQty === maxReturnable) {
      // Final return of remaining units gets exact remainder so cumulative refunds equal lineTotalMinor
      lineRefundMinor = remainingRefundableMinor;
    } else {
      lineRefundMinor = Math.min(
        remainingRefundableMinor,
        Math.round((saleItem.lineTotalMinor * returnQty) / originalQty)
      );
    }

    const condition = req.condition || 'Resellable';
    const restoreStock = condition === 'Resellable';

    totalRefundMinor += lineRefundMinor;
    refundLines.push({
      lineIndex: req.lineIndex,
      variantId: saleItem.variantId,
      productName: saleItem.productName,
      sku: saleItem.sku,
      size: saleItem.size,
      color: saleItem.color,
      returnQty,
      condition,
      restoreStock,
      refundMinor: lineRefundMinor,
      taxableRefundMinor: Math.round((saleItem.lineTaxableMinor * returnQty) / originalQty),
      costRestoredMinor: restoreStock ? (saleItem.purchasePriceMinor || 0) * returnQty : 0,
    });
  }

  const validExchangeItems = (exchangeItems || []).filter((i) => Math.round(Number(i.quantity) || 0) > 0);
  const exchangeBill = validExchangeItems.length
    ? calculateBill(validExchangeItems, { defaultGstRate })
    : {
        lines: [],
        grandTotalMinor: 0,
        taxableSubtotalMinor: 0,
        taxTotalMinor: 0,
        totalCostMinor: 0,
      };

  const exchangeTotalMinor = exchangeBill.grandTotalMinor;
  // Positive => customer pays difference; Negative => customer receives refund
  const netDifferenceMinor = exchangeTotalMinor - totalRefundMinor;

  return {
    valid: true,
    errors: [],
    refundLines,
    totalRefundMinor,
    exchangeLines: exchangeBill.lines,
    exchangeTotalMinor,
    exchangeTaxableMinor: exchangeBill.taxableSubtotalMinor,
    exchangeTaxMinor: exchangeBill.taxTotalMinor,
    netDifferenceMinor,
    amountToCollectMinor: netDifferenceMinor > 0 ? netDifferenceMinor : 0,
    amountToRefundMinor: netDifferenceMinor < 0 ? Math.abs(netDifferenceMinor) : 0,
  };
}
