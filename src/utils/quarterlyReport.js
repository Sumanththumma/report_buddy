import * as XLSX from 'xlsx';
import { autoFitColumns } from './excelExport.js';
import { parseDecimalQty, roundQty } from './productMatcher.js';

const MONTH_SHORT_NAMES = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
];

const cleanFloat = (n) => Math.round((n + Number.EPSILON) * 10000) / 10000;

/**
 * Maps a YYYY-MM string to its Indian Financial Year Quarter metadata:
 * Q1: Apr - Jun | Q2: Jul - Sep | Q3: Oct - Dec | Q4: Jan - Mar
 *
 * @param {string} monthStr - "YYYY-MM"
 * @returns {Object} Quarter metadata
 */
export const getQuarterFromMonth = (monthStr) => {
  const [yStr, mStr] = (monthStr || new Date().toISOString().substring(0, 7)).split('-');
  const year = parseInt(yStr, 10);
  const monthNum = parseInt(mStr, 10);

  let quarterNum;
  let fyStartYear;
  let qMonths;

  if (monthNum >= 4 && monthNum <= 6) {
    quarterNum = 1;
    fyStartYear = year;
    qMonths = [`${year}-04`, `${year}-05`, `${year}-06`];
  } else if (monthNum >= 7 && monthNum <= 9) {
    quarterNum = 2;
    fyStartYear = year;
    qMonths = [`${year}-07`, `${year}-08`, `${year}-09`];
  } else if (monthNum >= 10 && monthNum <= 12) {
    quarterNum = 3;
    fyStartYear = year;
    qMonths = [`${year}-10`, `${year}-11`, `${year}-12`];
  } else {
    quarterNum = 4;
    fyStartYear = year - 1;
    qMonths = [`${year}-01`, `${year}-02`, `${year}-03`];
  }

  const fyEndShort = String((fyStartYear + 1) % 100).padStart(2, '0');
  const monthLabels = qMonths.map(m => {
    const idx = parseInt(m.split('-')[1], 10) - 1;
    return MONTH_SHORT_NAMES[idx] || m;
  });

  const startMonth = qMonths[0];
  const shortRange = `${monthLabels[0]} – ${monthLabels[2]} ${year}`;
  const key = `${year}-Q${quarterNum}`;
  const fileKey = `Q${quarterNum}_${monthLabels[0]}-${monthLabels[2]}_${year}`;

  return {
    key,
    fileKey,
    quarterNum,
    calendarYear: year,
    fyStartYear,
    fyLabel: `Q${quarterNum} FY ${fyStartYear}-${fyEndShort}`,
    shortLabel: shortRange,
    label: `Q${quarterNum} (${shortRange})`,
    startMonth,
    months: qMonths,
    monthLabels
  };
};

/**
 * Extracts all distinct quarters present in zReports, sorted most recent first.
 * Falls back to the current quarter if zReports is empty.
 *
 * @param {Array} zReports
 * @returns {Array<Object>}
 */
export const getAvailableQuarters = (zReports = []) => {
  const quarterMap = new Map();

  (zReports || []).forEach(r => {
    if (!r || !r.date || r.date.length < 7) return;
    const monthStr = r.date.substring(0, 7);
    const qInfo = getQuarterFromMonth(monthStr);

    if (!quarterMap.has(qInfo.key)) {
      quarterMap.set(qInfo.key, {
        ...qInfo,
        reportCount: 0,
        monthCounts: Object.fromEntries(qInfo.months.map(m => [m, 0]))
      });
    }

    const entry = quarterMap.get(qInfo.key);
    entry.reportCount += 1;
    if (entry.monthCounts[monthStr] !== undefined) {
      entry.monthCounts[monthStr] += 1;
    }
  });

  if (quarterMap.size === 0) {
    const currentQ = getQuarterFromMonth(new Date().toISOString().substring(0, 7));
    return [{
      ...currentQ,
      reportCount: 0,
      monthCounts: Object.fromEntries(currentQ.months.map(m => [m, 0]))
    }];
  }

  return Array.from(quarterMap.values()).sort((a, b) =>
    b.startMonth.localeCompare(a.startMonth)
  );
};

/**
 * Computes cumulative item-wise B2C quarterly sales report across the 3 months
 * of the selected quarter, matching the statutory B2C format:
 * TYPE, HSN CODE, DESCRIPTION, PRICE PER UNIT/MTR, SALES QUANTITY,
 * TOTAL VALUE, GST, TAXABLE AMOUNT, IGST, SGST, CGST.
 *
 * @param {Object} quarterInfo - Output of getQuarterFromMonth / getAvailableQuarters
 * @param {Array} zReports - All Z-Reports
 * @param {Array} products - Product catalog for HSN/tax fallback
 * @param {Object} shopProfile - Store configuration
 * @returns {Object} Structured quarterly report data
 */
export const calculateQuarterlyB2CReport = (
  quarterInfo,
  zReports = [],
  products = [],
  shopProfile = {}
) => {
  const monthSet = new Set(quarterInfo?.months || []);
  const quarterReports = (zReports || [])
    .filter(r => r && r.date && monthSet.has(r.date.substring(0, 7)))
    .sort((a, b) => a.date.localeCompare(b.date));

  // Build product catalog lookup for HSN & taxRate fallback
  const catalogByName = new Map();
  (products || []).forEach(p => {
    if (p && p.name) {
      catalogByName.set(p.name.trim().toLowerCase(), p);
    }
  });

  const defaultRateParsed = parseFloat(shopProfile?.defaultTaxRate);
  const fallbackTaxRate = Number.isFinite(defaultRateParsed) ? defaultRateParsed : 5;

  const itemMap = new Map();
  const monthlySummaryMap = new Map(
    (quarterInfo?.months || []).map((m, idx) => [
      m,
      {
        month: m,
        monthLabel: quarterInfo.monthLabels[idx] || m,
        reportCount: 0,
        unitsSold: 0,
        totalValue: 0,
        taxableAmount: 0,
        sgst: 0,
        cgst: 0,
        totalTax: 0
      }
    ])
  );

  quarterReports.forEach(report => {
    const monthStr = report.date.substring(0, 7);
    const mSummary = monthlySummaryMap.get(monthStr);
    if (mSummary) {
      mSummary.reportCount += 1;
    }

    const items = Array.isArray(report.items) ? report.items : [];
    items.forEach(item => {
      const prodName = (item.productName || item.name || 'Item').trim();
      const nameKey = prodName.toLowerCase();
      const catalogMatch = catalogByName.get(nameKey);

      const rawItemHsn = (item.hsnCode || item.hsn || '').toString().trim();
      const catalogHsn = (catalogMatch?.hsnCode || catalogMatch?.hsn || '').toString().trim();
      const resolvedHsn = (rawItemHsn && rawItemHsn !== '999999')
        ? rawItemHsn
        : (catalogHsn && catalogHsn !== '999999' ? catalogHsn : (rawItemHsn || '999999'));

      const parsedItemRate = parseFloat(item.taxRate ?? item.tax_rate);
      const parsedCatalogRate = parseFloat(catalogMatch?.taxRate ?? catalogMatch?.tax_rate);
      const rate = Number.isFinite(parsedItemRate)
        ? parsedItemRate
        : (Number.isFinite(parsedCatalogRate) ? parsedCatalogRate : fallbackTaxRate);

      const qty = parseDecimalQty(item.quantity ?? item.qty, 1);
      const uPrice = parseFloat(item.unitPrice || item.price) || 0;
      const lineTotal = parseFloat(item.lineTotal || item.total);
      const totalVal = Number.isFinite(lineTotal) ? lineTotal : (qty * uPrice);

      const groupKey = `${nameKey}_${rate}`;
      if (!itemMap.has(groupKey)) {
        itemMap.set(groupKey, {
          type: 'B2C',
          hsnCode: resolvedHsn,
          description: prodName,
          unit: item.unit || catalogMatch?.unit || 'pcs',
          quantity: 0,
          totalValue: 0,
          gstRate: rate,
          monthlyBreakdown: Object.fromEntries(
            (quarterInfo?.months || []).map(m => [m, { qty: 0, totalValue: 0 }])
          )
        });
      }

      const row = itemMap.get(groupKey);
      if ((!row.hsnCode || row.hsnCode === '999999') && resolvedHsn && resolvedHsn !== '999999') {
        row.hsnCode = resolvedHsn;
      }
      row.quantity += qty;
      row.totalValue += totalVal;

      if (row.monthlyBreakdown[monthStr]) {
        row.monthlyBreakdown[monthStr].qty += qty;
        row.monthlyBreakdown[monthStr].totalValue += totalVal;
      }

      if (mSummary) {
        const lineGstDec = rate / 100;
        const lineTax = totalVal * lineGstDec;
        const lineTaxable = totalVal - lineTax;
        mSummary.unitsSold += qty;
        mSummary.totalValue += totalVal;
        mSummary.taxableAmount += lineTaxable;
        mSummary.sgst += lineTax / 2;
        mSummary.cgst += lineTax / 2;
        mSummary.totalTax += lineTax;
      }
    });
  });

  // Finalize per-item tax math matching direct percentage breakdown
  const rows = Array.from(itemMap.values()).map(entry => {
    const totalValue = cleanFloat(entry.totalValue);
    const pricePerUnit = entry.quantity > 0 ? cleanFloat(totalValue / entry.quantity) : 0;
    const gstDecimal = cleanFloat(entry.gstRate / 100);
    const taxAmount = cleanFloat(totalValue * gstDecimal);
    const taxableAmount = cleanFloat(totalValue - taxAmount);
    const sgst = cleanFloat(taxAmount / 2);
    const cgst = cleanFloat(taxAmount / 2);

    return {
      type: entry.type,
      hsnCode: entry.hsnCode,
      description: entry.description,
      unit: entry.unit,
      pricePerUnit,
      quantity: entry.quantity,
      totalValue,
      gstRate: entry.gstRate,
      gstDecimal,
      taxableAmount,
      igst: null,
      sgst,
      cgst,
      totalTax: taxAmount,
      monthlyBreakdown: entry.monthlyBreakdown
    };
  });

  // Sort by highest total value first
  rows.sort((a, b) => b.totalValue - a.totalValue);

  const totals = rows.reduce(
    (acc, r) => {
      acc.totalQuantity += r.quantity;
      acc.totalValue = cleanFloat(acc.totalValue + r.totalValue);
      acc.taxableAmount = cleanFloat(acc.taxableAmount + r.taxableAmount);
      acc.sgst = cleanFloat(acc.sgst + r.sgst);
      acc.cgst = cleanFloat(acc.cgst + r.cgst);
      acc.totalTax = cleanFloat(acc.totalTax + r.totalTax);
      return acc;
    },
    {
      totalQuantity: 0,
      totalValue: 0,
      taxableAmount: 0,
      igst: null,
      sgst: 0,
      cgst: 0,
      totalTax: 0
    }
  );

  const monthlySummaries = Array.from(monthlySummaryMap.values()).map(m => ({
    ...m,
    totalValue: cleanFloat(m.totalValue),
    taxableAmount: cleanFloat(m.taxableAmount),
    sgst: cleanFloat(m.sgst),
    cgst: cleanFloat(m.cgst),
    totalTax: cleanFloat(m.totalTax)
  }));

  return {
    quarter: quarterInfo,
    reportCount: quarterReports.length,
    rows,
    totals,
    monthlySummaries
  };
};

const escapeCsv = (val) => {
  const str = String(val ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

/**
 * Generates the Quarterly B2C CSV string matching the statutory cumulative table format.
 *
 * @param {Object} reportData - Output of calculateQuarterlyB2CReport
 * @returns {string} CSV text
 */
export const generateQuarterlyB2CCSV = (reportData) => {
  const lines = [];
  lines.push('TYPE,HSN CODE,DESCRIPTION,PRICE PER UNIT/MTR,SALES QUANTITY,TOTAL VALUE,GST,TAXABLE AMOUNT,IGST,SGST,CGST');

  (reportData.rows || []).forEach(r => {
    lines.push([
      r.type,
      escapeCsv(r.hsnCode),
      escapeCsv(r.description),
      r.pricePerUnit,
      r.quantity,
      r.totalValue,
      r.gstDecimal,
      r.taxableAmount,
      '',
      r.sgst,
      r.cgst
    ].join(','));
  });

  const t = reportData.totals || {};
  lines.push([
    'TOTAL',
    '',
    '',
    '',
    '',
    t.totalValue ?? 0,
    '',
    t.taxableAmount ?? 0,
    '',
    t.sgst ?? 0,
    t.cgst ?? 0
  ].join(','));

  return lines.join('\n');
};

/**
 * Triggers download of the Quarterly B2C Sales Report CSV.
 */
export const exportQuarterlyReportCSV = (
  quarterInfo,
  zReports = [],
  products = [],
  shopProfile = {}
) => {
  const reportData = calculateQuarterlyB2CReport(quarterInfo, zReports, products, shopProfile);
  if (reportData.reportCount === 0 || reportData.rows.length === 0) {
    return {
      success: false,
      message: `No sales data for ${quarterInfo?.label || 'selected quarter'} to export`
    };
  }

  const csvContent = generateQuarterlyB2CCSV(reportData);
  const safeStore = (shopProfile?.name || 'Store').replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = `quarterly_sales_report_${safeStore}_${quarterInfo.fileKey}.csv`;

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  return { success: true, filename };
};

/**
 * Builds and downloads a multi-sheet Excel workbook (.xlsx) for the selected quarter:
 * 1. Quarterly B2C Sales (Cumulative table matching statutory CSV format)
 * 2. Month-Wise Item Split (Item quantities & values broken down by each of the 3 months)
 * 3. Monthly Summary (Month-by-month totals across the quarter)
 */
export const exportQuarterlyReportExcel = (
  quarterInfo,
  zReports = [],
  products = [],
  shopProfile = {}
) => {
  const reportData = calculateQuarterlyB2CReport(quarterInfo, zReports, products, shopProfile);
  if (reportData.reportCount === 0 || reportData.rows.length === 0) {
    return {
      success: false,
      message: `No sales data for ${quarterInfo?.label || 'selected quarter'} to export`
    };
  }

  const wb = XLSX.utils.book_new();
  const currencySymbol = shopProfile?.currency || '₹';

  // -------------------------------------------------------------
  // 1. QUARTERLY B2C SALES (Cumulative Table)
  // -------------------------------------------------------------
  const b2cAoa = [];
  b2cAoa.push([`QUARTERLY B2C SALES REPORT - ${quarterInfo.label} (${quarterInfo.fyLabel})`]);
  b2cAoa.push([`Store: ${shopProfile?.name || 'Store'} | GSTIN: ${shopProfile?.gstin || 'N/A'} | Currency: ${currencySymbol}`]);
  b2cAoa.push([]);

  b2cAoa.push([
    'TYPE',
    'HSN CODE',
    'DESCRIPTION',
    'PRICE PER UNIT/MTR',
    'SALES QUANTITY',
    'TOTAL VALUE',
    'GST',
    'TAXABLE AMOUNT',
    'IGST',
    'SGST',
    'CGST'
  ]);

  reportData.rows.forEach(r => {
    b2cAoa.push([
      r.type,
      r.hsnCode,
      r.description,
      r.pricePerUnit,
      r.quantity,
      r.totalValue,
      r.gstDecimal,
      r.taxableAmount,
      '',
      r.sgst,
      r.cgst
    ]);
  });

  b2cAoa.push([
    'TOTAL',
    '',
    '',
    '',
    '',
    reportData.totals.totalValue,
    '',
    reportData.totals.taxableAmount,
    '',
    reportData.totals.sgst,
    reportData.totals.cgst
  ]);

  const wsB2C = XLSX.utils.aoa_to_sheet(b2cAoa);
  wsB2C['!cols'] = autoFitColumns(b2cAoa);
  XLSX.utils.book_append_sheet(wb, wsB2C, 'Quarterly B2C Sales');

  // -------------------------------------------------------------
  // 2. MONTH-WISE ITEM SPLIT
  // -------------------------------------------------------------
  const splitAoa = [];
  splitAoa.push([`MONTH-WISE ITEM SPLIT - ${quarterInfo.label}`]);
  splitAoa.push([`Store: ${shopProfile?.name || 'Store'} | GSTIN: ${shopProfile?.gstin || 'N/A'}`]);
  splitAoa.push([]);

  const splitHeader = ['HSN CODE', 'DESCRIPTION', 'GST (%)'];
  quarterInfo.monthLabels.forEach(ml => {
    splitHeader.push(`${ml} Qty`);
    splitHeader.push(`${ml} Value (${currencySymbol})`);
  });
  splitHeader.push('Quarter Qty');
  splitHeader.push(`Quarter Value (${currencySymbol})`);
  splitAoa.push(splitHeader);

  const monthSplitTotals = Object.fromEntries(
    quarterInfo.months.map(m => [m, { qty: 0, totalValue: 0 }])
  );

  reportData.rows.forEach(r => {
    const row = [r.hsnCode, r.description, r.gstRate];
    quarterInfo.months.forEach(m => {
      const mData = r.monthlyBreakdown[m] || { qty: 0, totalValue: 0 };
      const val = cleanFloat(mData.totalValue);
      row.push(mData.qty);
      row.push(val);
      monthSplitTotals[m].qty += mData.qty;
      monthSplitTotals[m].totalValue = cleanFloat(monthSplitTotals[m].totalValue + val);
    });
    row.push(r.quantity);
    row.push(r.totalValue);
    splitAoa.push(row);
  });

  const splitTotalRow = ['TOTAL', '', ''];
  quarterInfo.months.forEach(m => {
    splitTotalRow.push(monthSplitTotals[m].qty);
    splitTotalRow.push(monthSplitTotals[m].totalValue);
  });
  splitTotalRow.push(reportData.totals.totalQuantity);
  splitTotalRow.push(reportData.totals.totalValue);
  splitAoa.push(splitTotalRow);

  const wsSplit = XLSX.utils.aoa_to_sheet(splitAoa);
  wsSplit['!cols'] = autoFitColumns(splitAoa);
  XLSX.utils.book_append_sheet(wb, wsSplit, 'Month-Wise Item Split');

  // -------------------------------------------------------------
  // 3. MONTHLY SUMMARY
  // -------------------------------------------------------------
  const mSumAoa = [];
  mSumAoa.push([`QUARTERLY MONTHLY SUMMARY - ${quarterInfo.label}`]);
  mSumAoa.push([`Store: ${shopProfile?.name || 'Store'} | GSTIN: ${shopProfile?.gstin || 'N/A'}`]);
  mSumAoa.push([]);

  mSumAoa.push([
    'Month',
    'Reports Logged',
    'Units Sold',
    `Total Value (${currencySymbol})`,
    `Taxable Amount (${currencySymbol})`,
    `SGST (${currencySymbol})`,
    `CGST (${currencySymbol})`,
    `Total GST (${currencySymbol})`
  ]);

  reportData.monthlySummaries.forEach(ms => {
    mSumAoa.push([
      `${ms.monthLabel} (${ms.month})`,
      ms.reportCount,
      ms.unitsSold,
      ms.totalValue,
      ms.taxableAmount,
      ms.sgst,
      ms.cgst,
      ms.totalTax
    ]);
  });

  mSumAoa.push([
    'QUARTER TOTAL',
    reportData.reportCount,
    reportData.totals.totalQuantity,
    reportData.totals.totalValue,
    reportData.totals.taxableAmount,
    reportData.totals.sgst,
    reportData.totals.cgst,
    reportData.totals.totalTax
  ]);

  const wsSummary = XLSX.utils.aoa_to_sheet(mSumAoa);
  wsSummary['!cols'] = autoFitColumns(mSumAoa);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Monthly Summary');

  const safeStore = (shopProfile?.name || 'Store').replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = `quarterly_sales_report_${safeStore}_${quarterInfo.fileKey}.xlsx`;
  XLSX.writeFile(wb, filename);

  return { success: true, filename };
};
