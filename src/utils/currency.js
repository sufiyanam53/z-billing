/**
 * Convert a major currency amount (e.g. 499.50) to integer minor units (e.g. 49950 paise/cents).
 */
export function toMinorUnits(majorAmount) {
  if (majorAmount === '' || majorAmount === null || majorAmount === undefined) {
    return 0;
  }
  const parsed = Number(majorAmount);
  if (!Number.isFinite(parsed)) {
    return 0;
  }
  return Math.round(parsed * 100);
}

/**
 * Convert integer minor units (e.g. 49950) to major currency number (e.g. 499.5).
 */
export function fromMinorUnits(minorAmount) {
  const safe = Number.isFinite(Number(minorAmount)) ? Math.round(Number(minorAmount)) : 0;
  return safe / 100;
}

/**
 * Format integer minor units as localized currency string.
 */
export function formatCurrency(minorAmount, settingsOrSymbol = '₹') {
  const symbol =
    typeof settingsOrSymbol === 'string'
      ? settingsOrSymbol
      : settingsOrSymbol?.currencySymbol || '₹';
  const code =
    typeof settingsOrSymbol === 'object' && settingsOrSymbol?.currencyCode
      ? settingsOrSymbol.currencyCode
      : 'INR';

  const safeMinor = Number.isFinite(Number(minorAmount)) ? Math.round(Number(minorAmount)) : 0;
  const isNegative = safeMinor < 0;
  const absMajor = Math.abs(safeMinor) / 100;

  const locale = code === 'INR' ? 'en-IN' : 'en-US';
  const formatted = absMajor.toLocaleString(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  return `${isNegative ? '-' : ''}${symbol}${formatted}`;
}
