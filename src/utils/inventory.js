export function getStockStatus(stockQty, lowStockThreshold = 5) {
  const qty = Number(stockQty) || 0;
  const threshold = Number(lowStockThreshold) || 5;
  if (qty <= 0) return 'out_of_stock';
  if (qty <= threshold) return 'low_stock';
  return 'in_stock';
}

export function applyStockDelta(currentStock, delta) {
  const current = Math.round(Number(currentStock) || 0);
  const change = Math.round(Number(delta) || 0);
  const next = current + change;
  if (next < 0) {
    throw new Error(
      `Insufficient stock: current stock is ${current}, cannot apply change of ${change}.`
    );
  }
  return next;
}

export function validatePurchaseLines(lines) {
  const errors = [];
  if (!lines || lines.length === 0) {
    return { valid: false, errors: ['Add at least one product variant to the purchase.'] };
  }
  lines.forEach((line, idx) => {
    const qty = Math.round(Number(line.quantity) || 0);
    const unitCostMinor = Math.round(Number(line.unitCostMinor) || 0);
    if (!line.variantId) {
      errors.push(`Line ${idx + 1}: select a product variant.`);
    }
    if (qty <= 0) {
      errors.push(`Line ${idx + 1}: quantity must be greater than 0.`);
    }
    if (unitCostMinor < 0) {
      errors.push(`Line ${idx + 1}: unit cost cannot be negative.`);
    }
  });
  return { valid: errors.length === 0, errors };
}

export function calculatePurchaseTotal(lines) {
  return (lines || []).reduce((sum, line) => {
    const qty = Math.max(0, Math.round(Number(line.quantity) || 0));
    const unitCostMinor = Math.max(0, Math.round(Number(line.unitCostMinor) || 0));
    return sum + qty * unitCostMinor;
  }, 0);
}
