/**
 * Compute EAN-13 check digit for a 12-digit numeric string.
 */
export function computeEan13CheckDigit(twelveDigits) {
  const digits = String(twelveDigits).replace(/\D/g, '').padStart(12, '0').slice(0, 12);
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    const n = Number(digits[i]);
    sum += i % 2 === 0 ? n : n * 3;
  }
  const mod = sum % 10;
  return mod === 0 ? 0 : 10 - mod;
}

/**
 * Generate a valid 13-digit EAN-13 barcode starting with internal retail prefix 200.
 */
export function generateEan13(seedNumber) {
  const body =
    seedNumber !== undefined
      ? String(Math.abs(Math.floor(Number(seedNumber)))).padStart(9, '0').slice(-9)
      : String(Math.floor(100000000 + Math.random() * 900000000));
  const twelve = `200${body}`;
  return `${twelve}${computeEan13CheckDigit(twelve)}`;
}

/**
 * Build a clean clothing SKU from category, brand, product name, size, color.
 */
export function generateSku({ category = 'GEN', brand = 'ZB', name = 'ITEM', size = 'M', color = 'BLK' }) {
  const clean = (str, len) =>
    String(str || '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, len) || 'X';

  const catPart = clean(category, 2);
  const brandPart = clean(brand, 3);
  const namePart = clean(name, 3);
  const sizePart = clean(size, 3);
  const colorPart = clean(color, 3);
  const rand = String(Math.floor(100 + Math.random() * 900));
  return `${brandPart}-${catPart}${namePart}-${sizePart}-${colorPart}-${rand}`;
}
