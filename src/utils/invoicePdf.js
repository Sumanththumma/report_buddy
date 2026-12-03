import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import QRCode from 'qrcode';
import { numberToIndianWords, getStateFromGstinOrCode, buildUpiPaymentUri } from './b2bInvoiceUtils.js';

const getPdfCurrency = (currency) => {
  if (!currency || currency === '₹') return 'Rs. ';
  return `${currency} `;
};

const fmtAmt = (val, cur) => `${cur}${(Number(val) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * Generates and downloads an A4 Indian GST Tax Invoice PDF using jsPDF.
 */
export const downloadInvoicePdf = async (invoice, shopProfile = {}) => {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const cur = getPdfCurrency(shopProfile.currency);
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;

  // Top Header Band
  doc.setFillColor(24, 24, 27); // zinc-900
  doc.rect(margin, 12, contentWidth, 10, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('TAX INVOICE', margin + 4, 18.5);
  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.text('ORIGINAL FOR RECIPIENT', pageWidth - margin - 4, 18.5, { align: 'right' });

  // Seller & Invoice Metadata Split Box
  let y = 26;
  doc.setTextColor(24, 24, 27);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(shopProfile.name || 'Retail Store', margin, y + 4);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  let sellerY = y + 9;
  if (shopProfile.gstin) {
    doc.setFont('helvetica', 'bold');
    doc.text(`GSTIN: ${shopProfile.gstin}`, margin, sellerY);
    doc.setFont('helvetica', 'normal');
    sellerY += 4.2;
  }
  const sellerState = getStateFromGstinOrCode(shopProfile.gstin, '');
  if (sellerState) {
    doc.text(`State: ${sellerState}`, margin, sellerY);
    sellerY += 4.2;
  }
  if (shopProfile.address) {
    const addrLines = doc.splitTextToSize(shopProfile.address, 95);
    doc.text(addrLines, margin, sellerY);
    sellerY += addrLines.length * 4;
  }
  if (shopProfile.phone || shopProfile.email) {
    doc.text(
      [shopProfile.phone ? `Ph: ${shopProfile.phone}` : '', shopProfile.email || ''].filter(Boolean).join(' | '),
      margin,
      sellerY
    );
    sellerY += 4.2;
  }

  // Right Meta Box
  const metaX = pageWidth - margin - 72;
  doc.setDrawColor(212, 212, 216);
  doc.setFillColor(250, 250, 250);
  doc.roundedRect(metaX, y, 72, 27, 1.5, 1.5, 'FD');

  const metaRows = [
    ['Invoice No:', invoice.invoiceNumber || '-'],
    ['Invoice Date:', invoice.invoiceDate || '-'],
    ['Due Date:', invoice.dueDate || 'On Receipt'],
    ['PO / Ref:', invoice.poNumber || '-'],
    ['Supply Type:', invoice.supplyType === 'INTER' ? 'Inter-State (IGST)' : 'Intra-State (CGST+SGST)']
  ];
  let mY = y + 5;
  metaRows.forEach(([label, val]) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(113, 113, 122);
    doc.text(label, metaX + 3, mY);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(24, 24, 27);
    doc.text(String(val), metaX + 70, mY, { align: 'right' });
    mY += 4.8;
  });

  y = Math.max(sellerY, y + 29) + 3;

  // Bill To Box
  doc.setDrawColor(228, 228, 231);
  doc.setFillColor(249, 250, 251);
  const buyerAddrLines = invoice.buyerAddress ? doc.splitTextToSize(invoice.buyerAddress, contentWidth - 8) : [];
  const billBoxHeight = 16 + buyerAddrLines.length * 3.8 + (invoice.buyerPhone || invoice.buyerEmail ? 4.2 : 0);
  doc.roundedRect(margin, y, contentWidth, billBoxHeight, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(113, 113, 122);
  doc.text('BILL TO (RECIPIENT)', margin + 3.5, y + 4.8);
  doc.text(`PLACE OF SUPPLY: ${invoice.placeOfSupply || '-'}`, pageWidth - margin - 3.5, y + 4.8, { align: 'right' });

  doc.setFontSize(10);
  doc.setTextColor(24, 24, 27);
  doc.text(invoice.buyerName || '-', margin + 3.5, y + 10);

  doc.setFontSize(8.2);
  doc.setFont('helvetica', 'bold');
  doc.text(`GSTIN: ${invoice.buyerGstin || 'Unregistered'}`, margin + 3.5, y + 14.5);

  let bY = y + 18.8;
  doc.setFont('helvetica', 'normal');
  if (buyerAddrLines.length > 0) {
    doc.text(buyerAddrLines, margin + 3.5, bY);
    bY += buyerAddrLines.length * 3.8;
  }
  if (invoice.buyerPhone || invoice.buyerEmail) {
    doc.text(
      [invoice.buyerPhone ? `Ph: ${invoice.buyerPhone}` : '', invoice.buyerEmail || ''].filter(Boolean).join(' | '),
      margin + 3.5,
      bY
    );
  }

  y += billBoxHeight + 4;

  // Line Items Table
  const isInter = invoice.supplyType === 'INTER';
  const headRow = isInter
    ? ['#', 'Item Description', 'HSN/SAC', 'Qty', 'Rate', 'Disc%', 'Taxable', 'IGST', 'Total']
    : ['#', 'Item Description', 'HSN/SAC', 'Qty', 'Rate', 'Disc%', 'Taxable', 'CGST', 'SGST', 'Total'];

  const bodyRows = (invoice.items || []).map((it, idx) => {
    const base = [
      String(idx + 1),
      it.productName,
      it.hsnCode || '-',
      `${it.quantity} ${it.unit || 'pcs'}`,
      (Number(it.unitPrice) || 0).toFixed(2),
      it.discountPercent ? `${it.discountPercent}%` : '-',
      (Number(it.taxableValue) || 0).toFixed(2)
    ];
    if (isInter) {
      base.push(`${(Number(it.igstAmount) || 0).toFixed(2)} (${it.taxRate}%)`);
    } else {
      const half = (Number(it.taxRate) || 0) / 2;
      base.push(`${(Number(it.cgstAmount) || 0).toFixed(2)} (${half}%)`);
      base.push(`${(Number(it.sgstAmount) || 0).toFixed(2)} (${half}%)`);
    }
    base.push((Number(it.lineTotal) || 0).toFixed(2));
    return base;
  });

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [headRow],
    body: bodyRows,
    theme: 'grid',
    headStyles: { fillColor: [39, 39, 42], textColor: [255, 255, 255], fontSize: 7.5, fontStyle: 'bold' },
    styles: { fontSize: 7.5, cellPadding: 2, textColor: [24, 24, 27] },
    columnStyles: {
      0: { cellWidth: 8, halign: 'center' },
      2: { halign: 'center' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'center' },
      6: { halign: 'right' },
      7: { halign: 'right' },
      ...(isInter ? { 8: { halign: 'right', fontStyle: 'bold' } } : { 8: { halign: 'right' }, 9: { halign: 'right', fontStyle: 'bold' } })
    }
  });

  y = doc.lastAutoTable.finalY + 5;

  // Check page break
  if (y > 235) {
    doc.addPage();
    y = 16;
  }

  // Summary Split: Left (Words + Bank Details + Terms), Right (Tax & Grand Totals)
  const leftWidth = contentWidth * 0.54;
  const rightX = margin + leftWidth + 4;
  const rightWidth = contentWidth - leftWidth - 4;

  let leftY = y;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(113, 113, 122);
  doc.text('AMOUNT IN WORDS', margin, leftY);
  leftY += 4;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(24, 24, 27);
  const wordLines = doc.splitTextToSize(numberToIndianWords(invoice.grandTotal), leftWidth);
  doc.text(wordLines, margin, leftY);
  leftY += wordLines.length * 4 + 3;

  const hasBankInfo = Boolean(
    shopProfile.bankName ||
    shopProfile.bankAccountNo ||
    shopProfile.bankIfsc ||
    shopProfile.bankBranch ||
    shopProfile.upiId
  );

  const upiUri = buildUpiPaymentUri(invoice, shopProfile);
  let qrDataUrl = '';
  if (upiUri) {
    try {
      qrDataUrl = await QRCode.toDataURL(upiUri, { width: 220, margin: 1 });
    } catch {
      qrDataUrl = '';
    }
  }

  if (hasBankInfo) {
    const bankLines = [];
    if (shopProfile.bankName) bankLines.push(`Bank: ${shopProfile.bankName}`);
    if (shopProfile.bankBranch) bankLines.push(`Branch: ${shopProfile.bankBranch}`);
    if (shopProfile.bankAccountNo) bankLines.push(`A/C No: ${shopProfile.bankAccountNo}`);
    if (shopProfile.bankIfsc) bankLines.push(`IFSC Code: ${shopProfile.bankIfsc}`);
    if (shopProfile.upiId) bankLines.push(`UPI ID: ${shopProfile.upiId}`);

    const qrSize = qrDataUrl ? 22 : 0;
    const textAreaWidth = qrDataUrl ? leftWidth - qrSize - 8 : leftWidth - 6;
    const boxHeight = Math.max(qrDataUrl ? 29 : 14, bankLines.length * 4 + 9);

    doc.setDrawColor(212, 212, 216);
    doc.setFillColor(249, 250, 251);
    doc.roundedRect(margin, leftY, leftWidth, boxHeight, 1.5, 1.5, 'FD');

    let bTextY = leftY + 4.8;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(113, 113, 122);
    doc.text('BANK & UPI PAYMENT DETAILS', margin + 3, bTextY);
    bTextY += 4.2;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(24, 24, 27);
    bankLines.forEach((line) => {
      const wrapped = doc.splitTextToSize(line, textAreaWidth);
      doc.text(wrapped, margin + 3, bTextY);
      bTextY += wrapped.length * 3.8;
    });

    if (qrDataUrl) {
      const qrX = margin + leftWidth - qrSize - 3;
      const qrY = leftY + 2.5;
      doc.addImage(qrDataUrl, 'PNG', qrX, qrY, qrSize, qrSize);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.3);
      doc.setTextColor(82, 82, 91);
      doc.text('SCAN TO PAY', qrX + qrSize / 2, qrY + qrSize + 2.8, { align: 'center' });
    }

    leftY += boxHeight + 4;
  }

  if (invoice.notes) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(113, 113, 122);
    doc.text('NOTES', margin, leftY);
    leftY += 3.8;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(63, 63, 70);
    const noteLines = doc.splitTextToSize(invoice.notes, leftWidth);
    doc.text(noteLines, margin, leftY);
    leftY += noteLines.length * 3.6 + 2;
  }

  const termsText = invoice.terms || shopProfile.invoiceTerms;
  if (termsText) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(113, 113, 122);
    doc.text('TERMS & CONDITIONS', margin, leftY);
    leftY += 3.8;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(82, 82, 91);
    const termLines = doc.splitTextToSize(termsText, leftWidth);
    doc.text(termLines, margin, leftY);
    leftY += termLines.length * 3.5;
  }

  // Right Totals Box
  const summaryRows = [
    ['Taxable Value', fmtAmt(invoice.subtotalTaxable, cur)]
  ];
  if (isInter) {
    summaryRows.push(['IGST Total', fmtAmt(invoice.igstTotal, cur)]);
  } else {
    summaryRows.push(['CGST Total', fmtAmt(invoice.cgstTotal, cur)]);
    summaryRows.push(['SGST Total', fmtAmt(invoice.sgstTotal, cur)]);
  }
  if ((invoice.shippingCharge || 0) > 0) {
    summaryRows.push(['Shipping / Freight', fmtAmt(invoice.shippingCharge, cur)]);
  }
  if (Math.abs(invoice.roundOff || 0) > 0.001) {
    summaryRows.push(['Round Off', `${invoice.roundOff >= 0 ? '+' : ''}${Number(invoice.roundOff).toFixed(2)}`]);
  }

  let rY = y;
  doc.setDrawColor(228, 228, 231);
  doc.setFillColor(250, 250, 250);
  const boxH = summaryRows.length * 5.2 + 18;
  doc.roundedRect(rightX, rY, rightWidth, boxH, 1.5, 1.5, 'FD');

  rY += 5;
  summaryRows.forEach(([lbl, val]) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(82, 82, 91);
    doc.text(lbl, rightX + 3, rY);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(24, 24, 27);
    doc.text(val, rightX + rightWidth - 3, rY, { align: 'right' });
    rY += 5.2;
  });

  // Grand Total strip
  doc.setFillColor(24, 24, 27);
  doc.rect(rightX, rY - 1, rightWidth, 8.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(255, 255, 255);
  doc.text('GRAND TOTAL', rightX + 3, rY + 4.8);
  doc.text(fmtAmt(invoice.grandTotal, cur), rightX + rightWidth - 3, rY + 4.8, { align: 'right' });

  rY += 12;
  if ((invoice.paidAmount || 0) > 0) {
    const balance = Math.max(0, (invoice.grandTotal || 0) - (invoice.paidAmount || 0));
    doc.setFontSize(8);
    doc.setTextColor(22, 163, 74);
    doc.text(`Paid (${invoice.paymentMode || 'Received'}): ${fmtAmt(invoice.paidAmount, cur)}`, rightX + 3, rY);
    rY += 4.5;
    doc.setTextColor(balance > 0 ? 185 : 24, balance > 0 ? 28 : 24, balance > 0 ? 28 : 27);
    doc.text(`Balance Due: ${fmtAmt(balance, cur)}`, rightX + 3, rY);
    rY += 5;
  }

  // Authorized Signatory Box
  const sigY = Math.max(leftY + 6, rY + 8);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(82, 82, 91);
  doc.text(`For ${shopProfile.name || 'Retail Store'}`, pageWidth - margin, sigY, { align: 'right' });
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(24, 24, 27);
  doc.text('Authorized Signatory', pageWidth - margin, sigY + 12, { align: 'right' });

  const safeInv = (invoice.invoiceNumber || 'Invoice').replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`TaxInvoice_${safeInv}.pdf`);
};
