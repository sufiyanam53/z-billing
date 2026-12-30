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
 * Validate whether a string is a valid 13-digit EAN-13 barcode with correct check digit.
 */
export function isValidEan13(code) {
  const clean = String(code || '').trim();
  if (!/^\d{13}$/.test(clean)) return false;
  const expected = computeEan13CheckDigit(clean.slice(0, 12));
  return Number(clean[12]) === expected;
}

/**
 * Validate whether a string is suitable for Code 128 encoding.
 */
export function isValidCode128(code) {
  const clean = String(code || '').trim();
  return /^[\x20-\x7E]{2,48}$/.test(clean);
}

/**
 * Detect preferred barcode symbology: 'EAN13' when valid 13-digit EAN-13, else 'CODE128'.
 */
export function detectBarcodeFormat(code, requestedFormat = 'AUTO') {
  const clean = String(code || '').trim();
  if (!clean) return null;
  if (requestedFormat === 'EAN13') {
    return isValidEan13(clean) ? 'EAN13' : null;
  }
  if (requestedFormat === 'CODE128') {
    return isValidCode128(clean) ? 'CODE128' : null;
  }
  if (isValidEan13(clean)) return 'EAN13';
  if (isValidCode128(clean)) return 'CODE128';
  return null;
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
 * Generate a Code 128 alphanumeric retail barcode.
 */
export function generateCode128(hint = '') {
  const cleanHint = String(hint || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
  const rand = Math.random().toString(36).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6).padEnd(6, '0');
  return cleanHint ? `ZB-${cleanHint}-${rand}` : `ZB-${Date.now().toString().slice(-6)}-${rand.slice(0, 4)}`;
}

/**
 * Generate a barcode guaranteed not to collide with `existingBarcodes`.
 */
export function generateUniqueBarcode({
  format = 'EAN13',
  existingBarcodes = [],
  hint = '',
} = {}) {
  const used = new Set(
    Array.from(existingBarcodes, (b) => String(b || '').trim().toLowerCase()).filter(Boolean)
  );
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const candidate = format === 'CODE128' ? generateCode128(hint) : generateEan13();
    if (!used.has(candidate.toLowerCase())) {
      return candidate;
    }
  }
  throw new Error('Unable to generate a unique barcode after multiple attempts.');
}

/**
 * Check if `barcode` already exists on another variant.
 */
export function findDuplicateBarcode(barcode, existingVariants = [], ignoreVariantId = null) {
  const clean = String(barcode || '').trim().toLowerCase();
  if (!clean) return null;
  return (
    existingVariants.find(
      (v) =>
        v.id !== ignoreVariantId &&
        String(v.barcode || '').trim().toLowerCase() === clean
    ) || null
  );
}

/**
 * Validate barcode uniqueness and format across a batch of variant payloads and existing store variants.
 */
export function validateVariantBarcodes(variantsToSave, existingVariants = []) {
  const errors = [];
  const batchSeen = new Map();

  for (const v of variantsToSave || []) {
    const code = String(v.barcode || '').trim();
    if (!code) {
      errors.push(`Barcode is required for ${v.size || ''}/${v.color || ''}.`);
      continue;
    }
    const requested = v.barcodeFormat === 'EAN13' || v.barcodeFormat === 'CODE128' ? v.barcodeFormat : 'AUTO';
    const detected = detectBarcodeFormat(code, requested);
    if (!detected) {
      errors.push(
        requested === 'EAN13'
          ? `Invalid EAN-13 barcode "${code}" (must be 13 digits with valid check digit).`
          : `Invalid barcode "${code}" for ${v.size || ''}/${v.color || ''}.`
      );
      continue;
    }

    const lower = code.toLowerCase();
    if (batchSeen.has(lower)) {
      errors.push(`Duplicate barcode "${code}" assigned to multiple variants in this batch.`);
    } else {
      batchSeen.set(lower, v);
    }

    const conflict = findDuplicateBarcode(code, existingVariants, v.id || null);
    if (conflict) {
      errors.push(
        `Barcode "${code}" is already used by ${conflict.productName} (${conflict.size}/${conflict.color} — ${conflict.sku}).`
      );
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Prevent duplicate detections from consecutive camera video frames within `cooldownMs`.
 */
export function createBarcodeDeduplicator(cooldownMs = 1800) {
  let lastCode = '';
  let lastAt = 0;

  return {
    shouldAccept(rawCode, nowMs = Date.now()) {
      const code = String(rawCode || '').trim();
      if (!code) return false;
      if (code === lastCode && nowMs - lastAt < cooldownMs) {
        return false;
      }
      lastCode = code;
      lastAt = nowMs;
      return true;
    },
    reset() {
      lastCode = '';
      lastAt = 0;
    },
  };
}

/**
 * Resolve a scanned barcode against variants list.
 */
export function resolveScannedVariant(rawCode, variants = []) {
  const code = String(rawCode || '').trim().toLowerCase();
  if (!code) {
    return { status: 'unknown', variant: null, message: 'Empty barcode scanned.' };
  }

  const matched =
    variants.find((v) => String(v.barcode || '').trim().toLowerCase() === code) ||
    variants.find((v) => String(v.sku || '').trim().toLowerCase() === code) ||
    null;

  if (!matched) {
    return {
      status: 'unknown',
      variant: null,
      message: `Unknown barcode "${rawCode}". No matching product found.`,
    };
  }

  if (matched.active === false) {
    return {
      status: 'inactive',
      variant: matched,
      message: `${matched.productName} (${matched.size}/${matched.color}) is inactive and cannot be billed.`,
    };
  }

  if ((matched.stockQty || 0) <= 0) {
    return {
      status: 'out_of_stock',
      variant: matched,
      message: `${matched.productName} (${matched.size}/${matched.color}) is out of stock (0 available).`,
    };
  }

  return {
    status: 'found',
    variant: matched,
    message: `Found ${matched.productName} (${matched.size}/${matched.color})`,
  };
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
