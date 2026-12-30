import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { formatCurrency } from './currency.js';

function pdfCurrency(minor, settings) {
  // jsPDF built-in Helvetica cannot render ₹ glyph cleanly; use code prefix if INR symbol causes font box
  const symbol = settings?.currencySymbol === '₹' ? 'Rs. ' : settings?.currencySymbol || 'Rs. ';
  return formatCurrency(minor, { ...settings, currencySymbol: symbol });
}

export function downloadInvoicePdf(sale, settings, layoutOverride = null) {
  const layout = layoutOverride || settings?.defaultPrintLayout || 'a4';
  const shopName = settings?.shopName || 'ZEE BILLING';

  if (layout === 'thermal') {
    const heightMm = Math.max(150, 105 + (sale.items?.length || 1) * 14);
    const doc = new jsPDF({ unit: 'mm', format: [80, heightMm] });
    let y = 8;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('ZEE BILLING', 40, y, { align: 'center' });
    y += 5;
    if (shopName.toUpperCase() !== 'ZEE BILLING') {
      doc.setFontSize(9);
      doc.text(shopName, 40, y, { align: 'center' });
      y += 4;
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    const addrLines = doc.splitTextToSize(settings?.shopAddress || '', 70);
    doc.text(addrLines, 40, y, { align: 'center' });
    y += addrLines.length * 3.5;
    if (settings?.contactNumber) {
      doc.text(`Ph: ${settings.contactNumber}`, 40, y, { align: 'center' });
      y += 3.5;
    }
    if (settings?.gstin) {
      doc.text(`GSTIN: ${settings.gstin}`, 40, y, { align: 'center' });
      y += 4;
    }
    doc.line(4, y, 76, y);
    y += 4;
    doc.text(`Inv: ${sale.invoiceNumber}`, 4, y);
    doc.text(new Date(sale.createdAt).toLocaleDateString(), 76, y, { align: 'right' });
    y += 3.8;
    doc.text(`Customer: ${sale.customerName || 'Walk-in'}`, 4, y);
    y += 3.8;
    doc.text(`Pay: ${sale.paymentMethod} (Recorded)`, 4, y);
    y += 4;
    doc.line(4, y, 76, y);
    y += 4;

    (sale.items || []).forEach((item) => {
      doc.setFont('helvetica', 'bold');
      doc.text(`${item.productName} (${item.size}/${item.color})`, 4, y);
      y += 3.5;
      doc.setFont('helvetica', 'normal');
      doc.text(
        `${item.quantity} x ${pdfCurrency(item.unitSellingPriceMinor, settings)} (GST ${item.gstRate}%)`,
        4,
        y
      );
      doc.text(pdfCurrency(item.lineTotalMinor, settings), 76, y, { align: 'right' });
      y += 4.2;
    });

    doc.line(4, y, 76, y);
    y += 4;
    doc.text('Subtotal:', 4, y);
    doc.text(pdfCurrency(sale.grossSubtotalMinor, settings), 76, y, { align: 'right' });
    y += 3.8;
    doc.text('Discount:', 4, y);
    doc.text(`-${pdfCurrency(sale.totalDiscountMinor, settings)}`, 76, y, { align: 'right' });
    y += 3.8;
    doc.text('GST Tax:', 4, y);
    doc.text(pdfCurrency(sale.taxTotalMinor, settings), 76, y, { align: 'right' });
    y += 4.5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text('GRAND TOTAL:', 4, y);
    doc.text(pdfCurrency(sale.grandTotalMinor, settings), 76, y, { align: 'right' });
    y += 6;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    const footerLines = doc.splitTextToSize(settings?.invoiceFooter || '', 70);
    doc.text(footerLines, 40, y, { align: 'center' });
    doc.save(`${sale.invoiceNumber}-thermal.pdf`);
    return;
  }

  // A4 Tax Invoice
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  doc.setFillColor(13, 13, 13);
  doc.rect(0, 0, 210, 32, 'F');
  doc.setTextColor(0, 200, 83);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text('ZEE BILLING', 14, 15);
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(10);
  if (shopName.toUpperCase() !== 'ZEE BILLING') {
    doc.text(shopName, 14, 22);
  }
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`TAX INVOICE`, 196, 13, { align: 'right' });
  doc.text(`Invoice #: ${sale.invoiceNumber}`, 196, 19, { align: 'right' });
  doc.text(`Date: ${new Date(sale.createdAt).toLocaleString()}`, 196, 25, { align: 'right' });

  doc.setTextColor(30, 30, 30);
  doc.setFontSize(9);
  doc.text(`Address: ${settings?.shopAddress || '-'}`, 14, 41);
  doc.text(`Phone: ${settings?.contactNumber || '-'}   |   GSTIN: ${settings?.gstin || '-'}`, 14, 46);

  doc.setDrawColor(210, 210, 210);
  doc.line(14, 50, 196, 50);

  doc.setFont('helvetica', 'bold');
  doc.text('Billed To:', 14, 57);
  doc.setFont('helvetica', 'normal');
  doc.text(`${sale.customerName || 'Walk-in Customer'}`, 14, 62);
  if (sale.customerPhone) doc.text(`Phone: ${sale.customerPhone}`, 14, 67);

  doc.setFont('helvetica', 'bold');
  doc.text('Payment & Cashier:', 125, 57);
  doc.setFont('helvetica', 'normal');
  doc.text(`Method: ${sale.paymentMethod} (Tender Recorded)`, 125, 62);
  doc.text(`Cashier: ${sale.cashierName || '-'}`, 125, 67);

  autoTable(doc, {
    startY: 74,
    head: [['#', 'Item / SKU', 'Size/Color', 'Qty', 'Rate', 'Disc', 'GST', 'Total']],
    body: (sale.items || []).map((item, idx) => [
      idx + 1,
      `${item.productName}\n${item.sku}`,
      `${item.size} / ${item.color}`,
      item.quantity,
      pdfCurrency(item.unitSellingPriceMinor, settings),
      pdfCurrency(item.lineTotalDiscountMinor || 0, settings),
      `${item.gstRate}% (${pdfCurrency(item.lineTaxMinor, settings)})`,
      pdfCurrency(item.lineTotalMinor, settings),
    ]),
    headStyles: { fillColor: [20, 20, 20], textColor: [0, 230, 118] },
    styles: { fontSize: 8.5, cellPadding: 2.8 },
  });

  const finalY = doc.lastAutoTable.finalY + 8;
  doc.setFontSize(9.5);
  doc.text('Gross Subtotal:', 135, finalY);
  doc.text(pdfCurrency(sale.grossSubtotalMinor, settings), 196, finalY, { align: 'right' });
  doc.text('Total Discount:', 135, finalY + 6);
  doc.text(`-${pdfCurrency(sale.totalDiscountMinor, settings)}`, 196, finalY + 6, { align: 'right' });
  doc.text('Taxable Amount:', 135, finalY + 12);
  doc.text(pdfCurrency(sale.taxableSubtotalMinor, settings), 196, finalY + 12, { align: 'right' });
  doc.text('GST Tax:', 135, finalY + 18);
  doc.text(pdfCurrency(sale.taxTotalMinor, settings), 196, finalY + 18, { align: 'right' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('Grand Total:', 135, finalY + 26);
  doc.text(pdfCurrency(sale.grandTotalMinor, settings), 196, finalY + 26, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(90, 90, 90);
  doc.text(settings?.invoiceFooter || '', 14, finalY + 38, { maxWidth: 182 });

  doc.save(`${sale.invoiceNumber}-invoice.pdf`);
}

export function exportReportToExcel(sheets, filename = 'zee-billing-report.xlsx') {
  const wb = XLSX.utils.book_new();
  sheets.forEach(({ name, rows }) => {
    const safeRows = rows?.length ? rows : [{ Info: 'No records found' }];
    const ws = XLSX.utils.json_to_sheet(safeRows);
    XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31));
  });
  XLSX.writeFile(wb, filename);
}

export function exportReportToPdf({
  title,
  dateRangeLabel,
  summaryPairs = [],
  columns = [],
  rows = [],
  settings,
  filename = 'zee-billing-report.pdf',
}) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  doc.setFillColor(13, 13, 13);
  doc.rect(0, 0, 210, 28, 'F');
  doc.setTextColor(0, 200, 83);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(`ZEE BILLING — ${title}`, 14, 13);
  doc.setTextColor(210, 210, 210);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Period: ${dateRangeLabel}   |   Generated: ${new Date().toLocaleString()}`, 14, 21);

  let y = 36;
  if (summaryPairs.length) {
    doc.setTextColor(30, 30, 30);
    doc.setFontSize(9.5);
    summaryPairs.forEach(([label, val], idx) => {
      const colX = idx % 2 === 0 ? 14 : 112;
      if (idx % 2 === 0 && idx > 0) y += 6;
      doc.setFont('helvetica', 'bold');
      doc.text(`${label}:`, colX, y);
      doc.setFont('helvetica', 'normal');
      doc.text(String(val), colX + 44, y);
    });
    y += 10;
  }

  autoTable(doc, {
    startY: y,
    head: [columns],
    body: rows,
    headStyles: { fillColor: [20, 20, 20], textColor: [0, 230, 118] },
    styles: { fontSize: 8.5, cellPadding: 2.5 },
  });

  doc.save(filename);
}
