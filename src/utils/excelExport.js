import * as XLSX from 'xlsx';
import { parseDecimalQty, roundQty } from './productMatcher.js';

/**
 * Helper to auto-fit column widths based on maximum cell string length in the row data.
 * @param {Array<Array<any>>} aoa - Array of row arrays
 * @returns {Array<{ wch: number }>} Array of column width definitions for SheetJS
 */
export const autoFitColumns = (aoa) => {
  const colWidths = [];
  aoa.forEach(row => {
    if (!Array.isArray(row)) return;
    row.forEach((val, colIdx) => {
      const len = val !== null && val !== undefined ? String(val).length : 0;
      colWidths[colIdx] = Math.max(colWidths[colIdx] || 10, len + 3);
    });
  });
  return colWidths.map(wch => ({ wch: Math.min(wch, 60) }));
};

/**
 * Format a YYYY-MM-DD date string to a shorter readable header e.g. "01-Nov (Fri)"
 */
const formatDateHeader = (dateStr) => {
  try {
    const [year, month, day] = dateStr.split('-');
    const d = new Date(parseInt(year), parseInt(month) - 1, parseInt(day));
    const dayName = d.toLocaleDateString('en-US', { weekday: 'short' });
    const monthName = d.toLocaleDateString('en-US', { month: 'short' });
    return `${day}-${monthName} (${dayName})`;
  } catch {
    return dateStr;
  }
};

/**
 * Format a YYYY-MM-DD date string to Day of Week
 */
const getDayOfWeek = (dateStr) => {
  try {
    const [year, month, day] = dateStr.split('-');
    const d = new Date(parseInt(year), parseInt(month) - 1, parseInt(day));
    return d.toLocaleDateString('en-US', { weekday: 'long' });
  } catch {
    return '';
  }
};

/**
 * Builds and downloads a comprehensive multi-sheet Excel workbook (.xlsx)
 * for the given target month, containing:
 * 1. Item Daily Matrix (day-by-day quantities and revenues per product)
 * 2. Item-Wise Sales Log (detailed row-by-row daily item transactions)
 * 3. Daily Store Summary (daily gross/net sales, tax, cash, UPI, card totals)
 * 4. Store Overview (executive financial totals and store profile)
 * 
 * @param {string} targetMonth - "YYYY-MM" (e.g. "2026-11")
 * @param {Array} zReports - Array of all Z-Reports
 * @param {Object} shopProfile - Store details object
 * @returns {{ success: boolean, message?: string, filename?: string }}
 */
export const exportMonthlyReportExcel = (targetMonth, zReports = [], shopProfile = {}) => {
  const monthReports = (zReports || []).filter(r => r.date && r.date.startsWith(targetMonth));
  if (monthReports.length === 0) {
    return {
      success: false,
      message: `No sales data for ${targetMonth} to export`
    };
  }

  // Sort chronologically
  monthReports.sort((a, b) => a.date.localeCompare(b.date));

  // Extract unique active dates
  const uniqueDates = Array.from(new Set(monthReports.map(r => r.date))).sort();

  // Create workbook
  const wb = XLSX.utils.book_new();

  // -------------------------------------------------------------
  // 1. ITEM DAILY MATRIX (Product x Day: Quantities & Revenues)
  // -------------------------------------------------------------
  const productMap = new Map();

  monthReports.forEach(report => {
    const date = report.date;
    const items = Array.isArray(report.items) ? report.items : [];
    items.forEach(item => {
      const prodName = (item.productName || item.name || 'Unclassified Item').trim();
      const key = prodName.toLowerCase();

      if (!productMap.has(key)) {
        productMap.set(key, {
          productName: prodName,
          hsnCode: item.hsnCode || item.hsn || '999999',
          unit: item.unit || 'pcs',
          taxRate: parseFloat(item.taxRate) || 18,
          dailyData: {},
          totalQty: 0,
          totalRevenue: 0
        });
      }

      const prod = productMap.get(key);
      if ((!prod.hsnCode || prod.hsnCode === '999999') && (item.hsnCode || item.hsn)) {
        prod.hsnCode = item.hsnCode || item.hsn;
      }
      if (!prod.dailyData[date]) {
        prod.dailyData[date] = { qty: 0, revenue: 0 };
      }

      const qty = parseDecimalQty(item.quantity ?? item.qty, 1);
      const rev = parseFloat(item.lineTotal || item.total) || 0;
      prod.dailyData[date].qty = roundQty(prod.dailyData[date].qty + qty);
      prod.dailyData[date].revenue += rev;
      prod.totalQty = roundQty(prod.totalQty + qty);
      prod.totalRevenue += rev;
    });
  });

  const sortedProducts = Array.from(productMap.values()).sort((a, b) => b.totalRevenue - a.totalRevenue);

  // Build Matrix Table AOA (Array of Arrays)
  const matrixAoa = [];

  // Matrix Header Info
  const currencySymbol = shopProfile.currency || '₹';
  matrixAoa.push([`MONTHLY ITEM-WISE DAILY SALES MATRIX - ${targetMonth}`]);
  matrixAoa.push([`Store: ${shopProfile.name || 'Store'} | GSTIN: ${shopProfile.gstin || 'N/A'} | Currency: ${currencySymbol}`]);
  matrixAoa.push([]); // blank line

  // Column Headers
  const matrixHeaderRow = ['Product Name', 'HSN Code', 'Unit'];
  uniqueDates.forEach(date => {
    const dateLabel = formatDateHeader(date);
    matrixHeaderRow.push(`${dateLabel} Qty`);
    matrixHeaderRow.push(`${dateLabel} Rev (${currencySymbol})`);
  });
  matrixHeaderRow.push('Total Month Qty');
  matrixHeaderRow.push(`Total Month Rev (${currencySymbol})`);
  matrixAoa.push(matrixHeaderRow);

  // Daily totals accumulator
  const dailyTotals = {};
  uniqueDates.forEach(d => {
    dailyTotals[d] = { qty: 0, revenue: 0 };
  });
  let grandTotalQty = 0;
  let grandTotalRevenue = 0;

  // Product Rows
  sortedProducts.forEach(prod => {
    const row = [prod.productName, prod.hsnCode, prod.unit];
    uniqueDates.forEach(date => {
      const dData = prod.dailyData[date] || { qty: 0, revenue: 0 };
      row.push(dData.qty);
      row.push(Number(dData.revenue.toFixed(2)));

      dailyTotals[date].qty += dData.qty;
      dailyTotals[date].revenue += dData.revenue;
    });
    row.push(prod.totalQty);
    row.push(Number(prod.totalRevenue.toFixed(2)));
    grandTotalQty += prod.totalQty;
    grandTotalRevenue += prod.totalRevenue;
    matrixAoa.push(row);
  });

  // Summary Row at Bottom of Matrix
  const matrixTotalRow = ['TOTAL DAILY SALES', '', ''];
  uniqueDates.forEach(date => {
    matrixTotalRow.push(dailyTotals[date].qty);
    matrixTotalRow.push(Number(dailyTotals[date].revenue.toFixed(2)));
  });
  matrixTotalRow.push(grandTotalQty);
  matrixTotalRow.push(Number(grandTotalRevenue.toFixed(2)));
  matrixAoa.push(matrixTotalRow);

  const wsMatrix = XLSX.utils.aoa_to_sheet(matrixAoa);
  wsMatrix['!cols'] = autoFitColumns(matrixAoa);
  XLSX.utils.book_append_sheet(wb, wsMatrix, 'Item Daily Matrix');

  // -------------------------------------------------------------
  // 2. ITEMIZED DAILY SALES LOG (Granular Relational Table)
  // -------------------------------------------------------------
  const logAoa = [];
  logAoa.push([`ITEMIZED DAILY SALES LOG - ${targetMonth}`]);
  logAoa.push([`Store: ${shopProfile.name || 'Store'} | GSTIN: ${shopProfile.gstin || 'N/A'}`]);
  logAoa.push([]); // blank

  const logHeaderRow = [
    'Date',
    'Day of Week',
    'Report No',
    'Product Name',
    'HSN Code',
    'Unit',
    'Quantity Sold',
    `Unit Price (${currencySymbol})`,
    `Total Revenue (${currencySymbol})`,
    'GST Rate (%)',
    `Tax Amount (${currencySymbol})`
  ];
  logAoa.push(logHeaderRow);

  let logTotalQty = 0;
  let logTotalRevenue = 0;
  let logTotalTax = 0;

  monthReports.forEach(report => {
    const items = Array.isArray(report.items) ? report.items : [];
    const dayOfWeek = getDayOfWeek(report.date);

    items.forEach(item => {
      const prodName = (item.productName || item.name || 'Unclassified Item').trim();
      const qty = parseDecimalQty(item.quantity ?? item.qty, 1);
      const unitPrice = parseFloat(item.unitPrice || item.price) || 0;
      const lineTotal = parseFloat(item.lineTotal || item.total) || (qty * unitPrice);
      const taxRate = parseFloat(item.taxRate) || 18;
      // Tax-inclusive reverse calculation for tax amount: lineTotal - (lineTotal / (1 + rate / 100))
      const taxAmount = lineTotal - (lineTotal / (1 + (taxRate / 100)));

      logTotalQty += qty;
      logTotalRevenue += lineTotal;
      logTotalTax += taxAmount;

      logAoa.push([
        report.date,
        dayOfWeek,
        report.reportNumber || 'Z-Report',
        prodName,
        item.hsnCode || item.hsn || '999999',
        item.unit || 'pcs',
        qty,
        Number(unitPrice.toFixed(2)),
        Number(lineTotal.toFixed(2)),
        taxRate,
        Number(taxAmount.toFixed(2))
      ]);
    });
  });

  // Summary Row for Log
  logAoa.push([
    'TOTAL',
    '',
    '',
    '',
    '',
    '',
    logTotalQty,
    '',
    Number(logTotalRevenue.toFixed(2)),
    '',
    Number(logTotalTax.toFixed(2))
  ]);

  const wsLog = XLSX.utils.aoa_to_sheet(logAoa);
  wsLog['!cols'] = autoFitColumns(logAoa);
  XLSX.utils.book_append_sheet(wb, wsLog, 'Item-Wise Sales Log');

  // -------------------------------------------------------------
  // 3. DAILY STORE SUMMARY (Totals per Day)
  // -------------------------------------------------------------
  const dailySummaryAoa = [];
  dailySummaryAoa.push([`DAILY STORE SALES BREAKDOWN - ${targetMonth}`]);
  dailySummaryAoa.push([`Store: ${shopProfile.name || 'Store'} | GSTIN: ${shopProfile.gstin || 'N/A'}`]);
  dailySummaryAoa.push([]);

  const dailyHeaderRow = [
    'Date',
    'Day of Week',
    'Report No',
    'Units Sold',
    `Gross Sales (${currencySymbol})`,
    `Discounts (${currencySymbol})`,
    `Net Sales (${currencySymbol})`,
    `Tax / GST (${currencySymbol})`,
    `Cash (${currencySymbol})`,
    `UPI (${currencySymbol})`,
    `Card (${currencySymbol})`
  ];
  dailySummaryAoa.push(dailyHeaderRow);

  let sumUnits = 0;
  let sumGross = 0;
  let sumDiscount = 0;
  let sumNet = 0;
  let sumTax = 0;
  let sumCash = 0;
  let sumUpi = 0;
  let sumCard = 0;

  monthReports.forEach(r => {
    const units = parseDecimalQty(r.totalItemsSold, 0);
    const gross = parseFloat(r.grossSales) || 0;
    const discount = parseFloat(r.discount) || 0;
    const net = parseFloat(r.netSales) || 0;
    const tax = parseFloat(r.taxTotal) || 0;
    const p = r.paymentBreakdown || {};
    const cash = parseFloat(p.cash || r.cash) || 0;
    const upi = parseFloat(p.upi || r.upi) || 0;
    const card = parseFloat(p.card || r.card) || 0;

    sumUnits += units;
    sumGross += gross;
    sumDiscount += discount;
    sumNet += net;
    sumTax += tax;
    sumCash += cash;
    sumUpi += upi;
    sumCard += card;

    dailySummaryAoa.push([
      r.date,
      getDayOfWeek(r.date),
      r.reportNumber || 'Z-Report',
      units,
      Number(gross.toFixed(2)),
      Number(discount.toFixed(2)),
      Number(net.toFixed(2)),
      Number(tax.toFixed(2)),
      Number(cash.toFixed(2)),
      Number(upi.toFixed(2)),
      Number(card.toFixed(2))
    ]);
  });

  // Totals Row
  dailySummaryAoa.push([
    'MONTH TOTAL',
    '',
    `${monthReports.length} Reports`,
    sumUnits,
    Number(sumGross.toFixed(2)),
    Number(sumDiscount.toFixed(2)),
    Number(sumNet.toFixed(2)),
    Number(sumTax.toFixed(2)),
    Number(sumCash.toFixed(2)),
    Number(sumUpi.toFixed(2)),
    Number(sumCard.toFixed(2))
  ]);

  const wsDaily = XLSX.utils.aoa_to_sheet(dailySummaryAoa);
  wsDaily['!cols'] = autoFitColumns(dailySummaryAoa);
  XLSX.utils.book_append_sheet(wb, wsDaily, 'Daily Store Summary');

  // -------------------------------------------------------------
  // 4. STORE & FINANCIAL OVERVIEW
  // -------------------------------------------------------------
  const overviewAoa = [
    ['STORE PERFORMANCE OVERVIEW', ''],
    ['Report Period', targetMonth],
    ['Store Name', shopProfile.name || 'Store'],
    ['GSTIN', shopProfile.gstin || 'N/A'],
    ['Store Address', shopProfile.address || 'N/A'],
    ['Contact Phone', shopProfile.phone || 'N/A'],
    ['Currency', currencySymbol],
    ['', ''],
    ['FINANCIAL SUMMARY', ''],
    ['Active Sales Days', uniqueDates.length],
    ['Total Reports Processed', monthReports.length],
    ['Total Units Sold', sumUnits],
    [`Gross Turnover (${currencySymbol})`, Number(sumGross.toFixed(2))],
    [`Discounts Given (${currencySymbol})`, Number(sumDiscount.toFixed(2))],
    [`Net Sales Revenue (${currencySymbol})`, Number(sumNet.toFixed(2))],
    [`Total GST / Tax (${currencySymbol})`, Number(sumTax.toFixed(2))],
    ['', ''],
    ['PAYMENT TENDER SUMMARY', ''],
    [`Cash Payments (${currencySymbol})`, Number(sumCash.toFixed(2))],
    [`UPI / Digital Payments (${currencySymbol})`, Number(sumUpi.toFixed(2))],
    [`Card Payments (${currencySymbol})`, Number(sumCard.toFixed(2))],
    ['', ''],
    ['TOP 5 BEST-SELLING ITEMS BY REVENUE', ''],
    ['Product Name', `Total Revenue (${currencySymbol})`]
  ];

  sortedProducts.slice(0, 5).forEach(p => {
    overviewAoa.push([p.productName, Number(p.totalRevenue.toFixed(2))]);
  });

  const wsOverview = XLSX.utils.aoa_to_sheet(overviewAoa);
  wsOverview['!cols'] = autoFitColumns(overviewAoa);
  XLSX.utils.book_append_sheet(wb, wsOverview, 'Store Overview');

  // Trigger download
  const safeStore = (shopProfile.name || 'Store').replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = `monthly_sales_report_${safeStore}_${targetMonth}.xlsx`;
  XLSX.writeFile(wb, filename);

  return {
    success: true,
    filename
  };
};
