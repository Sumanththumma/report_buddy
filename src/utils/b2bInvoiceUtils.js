/**
 * B2B GST Tax Invoice Utilities
 * Implements Indian GSTIN validation, Place of Supply & Intra/Inter-State detection,
 * Financial Year sequential invoice numbering, Section 15 CGST Act line & invoice math,
 * Indian Rupee Amount-in-Words formatting, and WhatsApp invoice sharing.
 */

export const INDIAN_STATES = {
  '01': '01-Jammu & Kashmir',
  '02': '02-Himachal Pradesh',
  '03': '03-Punjab',
  '04': '04-Chandigarh',
  '05': '05-Uttarakhand',
  '06': '06-Haryana',
  '07': '07-Delhi',
  '08': '08-Rajasthan',
  '09': '09-Uttar Pradesh',
  '10': '10-Bihar',
  '11': '11-Sikkim',
  '12': '12-Arunachal Pradesh',
  '13': '13-Nagaland',
  '14': '14-Manipur',
  '15': '15-Mizoram',
  '16': '16-Tripura',
  '17': '17-Meghalaya',
  '18': '18-Assam',
  '19': '19-West Bengal',
  '20': '20-Jharkhand',
  '21': '21-Odisha',
  '22': '22-Chhattisgarh',
  '23': '23-Madhya Pradesh',
  '24': '24-Gujarat',
  '25': '25-Daman & Diu',
  '26': '26-Dadra & Nagar Haveli',
  '27': '27-Maharashtra',
  '28': '28-Andhra Pradesh (Old)',
  '29': '29-Karnataka',
  '30': '30-Goa',
  '31': '31-Lakshadweep',
  '32': '32-Kerala',
  '33': '33-Tamil Nadu',
  '34': '34-Puducherry',
  '35': '35-Andaman & Nicobar Islands',
  '36': '36-Telangana',
  '37': '37-Andhra Pradesh',
  '38': '38-Ladakh'
};

export const INDIAN_STATE_OPTIONS = Object.entries(INDIAN_STATES).map(([code, label]) => ({
  code,
  label
}));

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

/**
 * Validates a 15-character Indian GSTIN. Empty string is considered optional unless required.
 */
export const validateGSTIN = (gstin) => {
  const clean = (gstin || '').trim().toUpperCase();
  if (!clean) return { valid: true, isEmpty: true, stateCode: null, message: '' };
  if (clean.length !== 15) {
    return { valid: false, isEmpty: false, stateCode: null, message: 'GSTIN must be 15 characters' };
  }
  if (!GSTIN_REGEX.test(clean)) {
    return { valid: false, isEmpty: false, stateCode: null, message: 'Invalid GSTIN format (e.g. 29ABCDE1234F1Z5)' };
  }
  const stateCode = clean.substring(0, 2);
  if (!INDIAN_STATES[stateCode]) {
    return { valid: false, isEmpty: false, stateCode: null, message: `Unknown state code "${stateCode}"` };
  }
  return { valid: true, isEmpty: false, stateCode, stateLabel: INDIAN_STATES[stateCode], message: '' };
};

export const getStateFromGstinOrCode = (value, fallback = '29-Karnataka') => {
  if (!value) return fallback;
  const clean = value.toString().trim().toUpperCase();
  const code = clean.substring(0, 2);
  return INDIAN_STATES[code] || (clean.includes('-') ? clean : fallback);
};

export const extractStateCode = (gstinOrPlace) => {
  if (!gstinOrPlace) return '';
  const match = gstinOrPlace.toString().trim().match(/^(\d{2})/);
  return match ? match[1] : '';
};

/**
 * Determines whether a supply is Intra-State (CGST+SGST) or Inter-State (IGST).
 */
export const detectSupplyType = (sellerGstin, buyerGstin, placeOfSupply) => {
  const sellerCode = extractStateCode(sellerGstin) || '29';
  const posCode = extractStateCode(placeOfSupply) || extractStateCode(buyerGstin) || sellerCode;
  return sellerCode !== posCode ? 'INTER' : 'INTRA';
};

/**
 * Returns Indian Financial Year short code (e.g. '26-27' for Apr 2026 - Mar 2027).
 */
export const getFinancialYearCode = (dateStr) => {
  const d = dateStr ? new Date(dateStr) : new Date();
  const validDate = Number.isNaN(d.getTime()) ? new Date() : d;
  const year = validDate.getFullYear();
  const month = validDate.getMonth() + 1; // 1..12
  const startYear = month >= 4 ? year : year - 1;
  const endYear = startYear + 1;
  return `${String(startYear).slice(-2)}-${String(endYear).slice(-2)}`;
};

/**
 * Generates next sequential FY invoice number, e.g. INV/26-27/001.
 */
export const getNextInvoiceNumber = (invoices = [], prefix = 'INV', dateStr = '') => {
  const cleanPrefix = (prefix || 'INV').trim().replace(/\/+$/, '') || 'INV';
  const fy = getFinancialYearCode(dateStr);
  const pattern = new RegExp(`^${cleanPrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/${fy}/(\\d+)$`, 'i');

  let maxSeq = 0;
  (invoices || []).forEach(inv => {
    const num = (inv.invoiceNumber || '').trim();
    const match = num.match(pattern);
    if (match) {
      const parsed = parseInt(match[1], 10);
      if (!Number.isNaN(parsed) && parsed > maxSeq) maxSeq = parsed;
    }
  });

  const nextSeq = String(maxSeq + 1).padStart(3, '0');
  return `${cleanPrefix}/${fy}/${nextSeq}`;
};

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

/**
 * Computes line-item and invoice-level GST totals.
 * Supports Tax-Exclusive (Base Rate + GST) and Tax-Inclusive (MRP reverse) modes,
 * per-item discounts, shipping charges, Intra-state (CGST+SGST) / Inter-state (IGST), and round-off.
 */
export const calculateInvoiceTotals = (items = [], options = {}) => {
  const {
    supplyType = 'INTRA',
    pricingMode = 'EXCLUSIVE',
    shippingCharge = 0,
    autoRoundOff = true
  } = options;

  let subtotalTaxable = 0;
  let discountTotal = 0;
  let cgstTotal = 0;
  let sgstTotal = 0;
  let igstTotal = 0;
  let itemsGrossTotal = 0;

  const computedItems = (items || []).map((item) => {
    const qty = Math.max(0, parseFloat(item.quantity) || 0);
    const unitPrice = Math.max(0, parseFloat(item.unitPrice) || 0);
    const discountPercent = Math.min(100, Math.max(0, parseFloat(item.discountPercent) || 0));
    const taxRate = Math.max(0, parseFloat(item.taxRate) || 0);

    const baseLine = qty * unitPrice;
    const discountAmount = round2(baseLine * (discountPercent / 100));
    const netAmount = round2(baseLine - discountAmount);

    let taxableValue = 0;
    let totalTax = 0;
    let lineTotal = 0;

    if (pricingMode === 'INCLUSIVE') {
      lineTotal = netAmount;
      taxableValue = taxRate > 0 ? round2(lineTotal / (1 + taxRate / 100)) : lineTotal;
      totalTax = round2(lineTotal - taxableValue);
    } else {
      taxableValue = netAmount;
      totalTax = round2(taxableValue * (taxRate / 100));
      lineTotal = round2(taxableValue + totalTax);
    }

    let cgstAmount = 0;
    let sgstAmount = 0;
    let igstAmount = 0;

    if (supplyType === 'INTER') {
      igstAmount = totalTax;
    } else {
      cgstAmount = round2(totalTax / 2);
      sgstAmount = round2(totalTax - cgstAmount);
    }

    subtotalTaxable = round2(subtotalTaxable + taxableValue);
    discountTotal = round2(discountTotal + discountAmount);
    cgstTotal = round2(cgstTotal + cgstAmount);
    sgstTotal = round2(sgstTotal + sgstAmount);
    igstTotal = round2(igstTotal + igstAmount);
    itemsGrossTotal = round2(itemsGrossTotal + lineTotal);

    return {
      ...item,
      quantity: qty,
      unitPrice,
      discountPercent,
      discountAmount,
      taxRate,
      taxableValue,
      cgstAmount,
      sgstAmount,
      igstAmount,
      lineTotal
    };
  });

  const taxTotal = round2(cgstTotal + sgstTotal + igstTotal);
  const cleanShipping = Math.max(0, parseFloat(shippingCharge) || 0);
  const preRoundGrand = round2(itemsGrossTotal + cleanShipping);
  const finalGrand = autoRoundOff ? Math.round(preRoundGrand) : preRoundGrand;
  const roundOff = round2(finalGrand - preRoundGrand);

  return {
    items: computedItems,
    subtotalTaxable,
    discountTotal,
    shippingCharge: cleanShipping,
    cgstTotal,
    sgstTotal,
    igstTotal,
    taxTotal,
    roundOff,
    grandTotal: finalGrand
  };
};

const ONES = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
  'Seventeen', 'Eighteen', 'Nineteen'
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

const twoDigitsToWords = (num) => {
  if (num === 0) return '';
  if (num < 20) return ONES[num];
  const ten = Math.floor(num / 10);
  const one = num % 10;
  return `${TENS[ten]}${one ? ' ' + ONES[one] : ''}`.trim();
};

const threeDigitsToWords = (num) => {
  const hundred = Math.floor(num / 100);
  const rest = num % 100;
  const parts = [];
  if (hundred > 0) parts.push(`${ONES[hundred]} Hundred`);
  if (rest > 0) parts.push(twoDigitsToWords(rest));
  return parts.join(' ').trim();
};

/**
 * Converts a numeric amount to Indian Rupee words (Crores / Lakhs / Thousands).
 */
export const numberToIndianWords = (amount) => {
  const num = Math.max(0, Number(amount) || 0);
  const whole = Math.floor(num);
  const paise = Math.round((num - whole) * 100);

  if (whole === 0 && paise === 0) return 'Rupees Zero Only';

  const crore = Math.floor(whole / 10000000);
  const lakh = Math.floor((whole % 10000000) / 100000);
  const thousand = Math.floor((whole % 100000) / 1000);
  const remainder = whole % 1000;

  const parts = [];
  if (crore > 0) parts.push(`${threeDigitsToWords(crore)} Crore`);
  if (lakh > 0) parts.push(`${twoDigitsToWords(lakh)} Lakh`);
  if (thousand > 0) parts.push(`${twoDigitsToWords(thousand)} Thousand`);
  if (remainder > 0) parts.push(threeDigitsToWords(remainder));

  let result = whole > 0 ? `Rupees ${parts.join(' ')}` : '';
  if (paise > 0) {
    result += `${result ? ' and ' : ''}${twoDigitsToWords(paise)} Paise`;
  }
  return `${result} Only`.trim();
};

/**
 * Generates a formatted WhatsApp message for sharing a B2B Tax Invoice with a buyer.
 */
export const generateInvoiceWhatsAppText = (invoice, shopProfile = {}) => {
  const currency = shopProfile.currency || '₹';
  const balance = Math.max(0, (invoice.grandTotal || 0) - (invoice.paidAmount || 0));

  let text = `🧾 *TAX INVOICE: ${invoice.invoiceNumber}*\n`;
  text += `🏪 *From:* ${shopProfile.name || 'Store'}${shopProfile.gstin ? ` (GSTIN: ${shopProfile.gstin})` : ''}\n`;
  text += `🏢 *To:* ${invoice.buyerName}${invoice.buyerGstin ? ` (GSTIN: ${invoice.buyerGstin})` : ''}\n`;
  text += `📅 *Date:* ${invoice.invoiceDate}${invoice.dueDate ? ` | *Due:* ${invoice.dueDate}` : ''}\n`;
  text += `📍 *Place of Supply:* ${invoice.placeOfSupply || 'Same State'} (${invoice.supplyType === 'INTER' ? 'IGST' : 'CGST+SGST'})\n`;
  text += `━━━━━━━━━━━━━━━━━━━━━\n`;

  (invoice.items || []).slice(0, 10).forEach((it, idx) => {
    text += `${idx + 1}. *${it.productName}* (${it.quantity} ${it.unit}) — ${currency}${(it.lineTotal || 0).toFixed(2)}\n`;
  });
  if ((invoice.items || []).length > 10) {
    text += `... +${invoice.items.length - 10} more items\n`;
  }

  text += `━━━━━━━━━━━━━━━━━━━━━\n`;
  text += `• Taxable Value: ${currency}${(invoice.subtotalTaxable || 0).toFixed(2)}\n`;
  if (invoice.supplyType === 'INTER') {
    text += `• IGST: ${currency}${(invoice.igstTotal || 0).toFixed(2)}\n`;
  } else {
    text += `• CGST: ${currency}${(invoice.cgstTotal || 0).toFixed(2)} | SGST: ${currency}${(invoice.sgstTotal || 0).toFixed(2)}\n`;
  }
  if ((invoice.shippingCharge || 0) > 0) {
    text += `• Shipping: ${currency}${invoice.shippingCharge.toFixed(2)}\n`;
  }
  text += `💰 *Grand Total:* ${currency}${(invoice.grandTotal || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}\n`;
  if ((invoice.paidAmount || 0) > 0) {
    text += `✅ *Paid:* ${currency}${invoice.paidAmount.toFixed(2)} | *Balance Due:* ${currency}${balance.toFixed(2)}\n`;
  }
  if (shopProfile.upiId || shopProfile.bankAccountNo || shopProfile.bankName) {
    text += `\n🏦 *Bank & UPI Payment Info:*\n`;
    if (shopProfile.bankName) {
      text += `Bank: ${shopProfile.bankName}${shopProfile.bankBranch ? ` (${shopProfile.bankBranch})` : ''}\n`;
    }
    if (shopProfile.bankAccountNo) text += `A/C No: ${shopProfile.bankAccountNo}\n`;
    if (shopProfile.bankIfsc) text += `IFSC: ${shopProfile.bankIfsc}\n`;
    if (shopProfile.upiId) text += `UPI ID: ${shopProfile.upiId}\n`;
  }
  text += `\n_Generated via RetailKhata_`;
  return text;
};

/**
 * Builds an NPCI-compliant UPI deep link URI for dynamic invoice QR generation.
 * Standard format: upi://pay?pa=<VPA>&pn=<Name>&am=<Amount>&cu=INR&tn=<Note>
 */
export const buildUpiPaymentUri = (invoice = {}, shopProfile = {}) => {
  const upiId = (shopProfile.upiId || '').trim();
  if (!upiId) return '';

  const payeeName = (shopProfile.name || 'Merchant').trim();
  const grandTotal = parseFloat(invoice.grandTotal) || 0;
  const paidAmount = parseFloat(invoice.paidAmount) || 0;
  const balanceDue = Math.max(0, grandTotal - paidAmount);

  const params = new URLSearchParams();
  params.set('pa', upiId);
  params.set('pn', payeeName);
  if (invoice.invoiceNumber) {
    params.set('tn', `Invoice ${invoice.invoiceNumber}`);
  }
  if (balanceDue > 0 && invoice.status !== 'Paid' && invoice.status !== 'Cancelled') {
    params.set('am', balanceDue.toFixed(2));
  }
  params.set('cu', 'INR');

  return `upi://pay?${params.toString()}`;
};
