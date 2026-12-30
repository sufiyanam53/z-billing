import JsBarcode from 'jsbarcode';
import jsPDF from 'jspdf';
import { formatCurrency } from './currency.js';
import { detectBarcodeFormat } from './barcode.js';

function pdfSafeCurrency(minor, settings) {
  const sym = settings?.currencySymbol === '₹' ? 'Rs. ' : settings?.currencySymbol || 'Rs. ';
  return formatCurrency(minor, { ...settings, currencySymbol: sym });
}

/**
 * Render a barcode string to an offscreen HTML5 Canvas using JsBarcode.
 */
export function renderBarcodeCanvas(value, options = {}) {
  const clean = String(value || '').trim();
  const format = options.format || detectBarcodeFormat(clean) || 'CODE128';
  const canvas = document.createElement('canvas');

  try {
    JsBarcode(canvas, clean, {
      format,
      lineColor: '#111111',
      background: '#ffffff',
      width: options.width || 2.2,
      height: options.height || 70,
      displayValue: options.displayValue !== false,
      fontSize: options.fontSize || 15,
      margin: 8,
    });
  } catch {
    JsBarcode(canvas, clean, {
      format: 'CODE128',
      lineColor: '#111111',
      background: '#ffffff',
      width: options.width || 2.2,
      height: options.height || 70,
      displayValue: options.displayValue !== false,
      fontSize: options.fontSize || 15,
      margin: 8,
    });
  }
  return canvas;
}

/**
 * Build a complete retail sticker label canvas (480x270) with ZEE BILLING header,
 * product name, size/color, selling price, SKU, and scannable barcode.
 */
export function createLabelCanvas(variant, settings) {
  const width = 480;
  const height = 270;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  // Crisp white sticker background + subtle border
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = '#d4d4d4';
  ctx.lineWidth = 2;
  ctx.strokeRect(4, 4, width - 8, height - 8);

  // Top brand strip
  ctx.fillStyle = '#0D0D0D';
  ctx.fillRect(4, 4, width - 8, 36);
  ctx.fillStyle = '#00E676';
  ctx.font = 'bold 16px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('ZEE BILLING', 18, 28);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 16px sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(pdfSafeCurrency(variant.sellingPriceMinor, settings), width - 18, 28);

  // Product title & attributes
  ctx.fillStyle = '#111111';
  ctx.textAlign = 'center';
  ctx.font = 'bold 18px sans-serif';
  const title = String(variant.productName || 'Product').slice(0, 34);
  ctx.fillText(title, width / 2, 68);

  ctx.fillStyle = '#444444';
  ctx.font = '14px sans-serif';
  ctx.fillText(
    `Size: ${variant.size || '-'}   |   Color: ${variant.color || '-'}   |   SKU: ${variant.sku || '-'}`,
    width / 2,
    92
  );

  // Barcode graphic
  const bcCanvas = renderBarcodeCanvas(variant.barcode, {
    format: variant.barcodeFormat,
    width: 2.2,
    height: 76,
    fontSize: 16,
  });
  const drawW = Math.min(width - 44, bcCanvas.width);
  const drawH = Math.min(126, bcCanvas.height);
  const drawX = (width - drawW) / 2;
  ctx.drawImage(bcCanvas, drawX, 108, drawW, drawH);

  return canvas;
}

/**
 * Download a single variant barcode label as PNG.
 */
export function downloadBarcodeLabelPng(variant, settings) {
  const canvas = createLabelCanvas(variant, settings);
  const dataUrl = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = `${variant.sku || variant.barcode}-label.png`;
  link.click();
}

/**
 * Download single or multiple barcode labels as a printable PDF sticker sheet.
 * `items` is array of `{ variant, copies }` (defaults to 1 copy each).
 */
export function downloadBarcodeLabelsPdf(items, settings, filename = 'zee-billing-barcode-labels.pdf') {
  const expanded = [];
  for (const entry of items) {
    const variant = entry.variant || entry;
    const copies = Math.max(1, Math.min(60, Math.round(Number(entry.copies) || 1)));
    for (let i = 0; i < copies; i += 1) {
      expanded.push(variant);
    }
  }
  if (expanded.length === 0) return;

  // Single label compact PDF if only 1 label requested, or A4 sticker grid for bulk
  if (expanded.length === 1) {
    const v = expanded[0];
    const doc = new jsPDF({ unit: 'mm', format: [64, 38], orientation: 'landscape' });
    const labelCanvas = createLabelCanvas(v, settings);
    doc.addImage(labelCanvas.toDataURL('image/png'), 'PNG', 2, 2, 60, 34);
    doc.save(`${v.sku || v.barcode}-label.pdf`);
    return;
  }

  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const cols = 3;
  const rowsPerPage = 7;
  const marginX = 9;
  const marginY = 10;
  const labelW = 60;
  const labelH = 34;
  const gapX = 6;
  const gapY = 5;

  expanded.forEach((v, idx) => {
    const perPage = cols * rowsPerPage;
    if (idx > 0 && idx % perPage === 0) {
      doc.addPage();
    }
    const posInPage = idx % perPage;
    const col = posInPage % cols;
    const row = Math.floor(posInPage / cols);
    const x = marginX + col * (labelW + gapX);
    const y = marginY + row * (labelH + gapY);

    const labelCanvas = createLabelCanvas(v, settings);
    doc.addImage(labelCanvas.toDataURL('image/png'), 'PNG', x, y, labelW, labelH);
  });

  doc.save(filename);
}
