import * as XLSX from 'xlsx';
import fs from 'fs';
import {
  getQuarterFromMonth,
  getAvailableQuarters,
  calculateQuarterlyB2CReport,
  generateQuarterlyB2CCSV,
  exportQuarterlyReportExcel
} from '../src/utils/quarterlyReport.js';

console.log('--- Testing Quarterly B2C Sales Report ---');

const assert = (cond, msg) => {
  if (!cond) {
    console.error(`✗ Failed: ${msg}`);
    process.exit(1);
  }
  console.log(`✓ ${msg}`);
};

// 1. Test Quarter Mapping for Jul, Aug, Sep 2026
const qJul = getQuarterFromMonth('2026-07');
const qAug = getQuarterFromMonth('2026-08');
const qSep = getQuarterFromMonth('2026-09');
assert(
  qJul.key === '2026-Q2' && qAug.key === '2026-Q2' && qSep.key === '2026-Q2',
  'Jul, Aug, Sep 2026 map to the same Q2 quarter (2026-Q2)'
);
assert(
  qJul.months.join(',') === '2026-07,2026-08,2026-09',
  'Q2 includes months 2026-07, 2026-08, 2026-09'
);

const mockShopProfile = {
  name: 'Test Textile Mart',
  gstin: '36AKEPT9183D1ZS',
  currency: '₹',
  defaultTaxRate: 5
};

// 2. Test Cumulative Aggregation matching user's July-August-September table
const mockZReports = [
  {
    date: '2026-07-15',
    reportNumber: 'Z-101',
    items: [
      { productName: 'TIP - TOP', hsnCode: '55132300', quantity: 500, unitPrice: 172, lineTotal: 86000, taxRate: 5 },
      { productName: 'Z-ZONE S/P/C', hsnCode: '620819', quantity: 200, unitPrice: 129, lineTotal: 25800, taxRate: 5 }
    ]
  },
  {
    date: '2026-08-20',
    reportNumber: 'Z-102',
    items: [
      { productName: 'TIP - TOP', hsnCode: '55132300', quantity: 539, unitPrice: 172, lineTotal: 92708, taxRate: 5 },
      { productName: '2 X 2 KOHINOOR', hsnCode: '52083180', quantity: 161, unitPrice: 146, lineTotal: 23506, taxRate: 5 }
    ]
  },
  {
    date: '2026-09-10',
    reportNumber: 'Z-103',
    items: [
      { productName: 'TIP - TOP', hsnCode: '55132300', quantity: 500, unitPrice: 172, lineTotal: 86000, taxRate: 5 },
      { productName: 'Z-ZONE S/P/C', hsnCode: '620819', quantity: 267, unitPrice: 129, lineTotal: 34443, taxRate: 5 }
    ]
  },
  // Another quarter (October) that must NOT leak into Jul-Sep
  {
    date: '2026-10-05',
    reportNumber: 'Z-104',
    items: [
      { productName: 'TIP - TOP', hsnCode: '55132300', quantity: 100, unitPrice: 172, lineTotal: 17200, taxRate: 5 }
    ]
  }
];

const quarters = getAvailableQuarters(mockZReports);
assert(quarters.length === 2, `Detected 2 distinct quarters (found ${quarters.length})`);
assert(quarters[0].key === '2026-Q3' && quarters[1].key === '2026-Q2', 'Quarters sorted most recent first');

const q2Report = calculateQuarterlyB2CReport(qJul, mockZReports, [], mockShopProfile);
assert(q2Report.reportCount === 3, `Q2 aggregated 3 Z-Reports (excluded Oct report)`);
assert(q2Report.rows.length === 3, `Q2 has 3 distinct items`);

const tipTop = q2Report.rows.find(r => r.description === 'TIP - TOP');
assert(
  tipTop &&
  tipTop.type === 'B2C' &&
  tipTop.hsnCode === '55132300' &&
  tipTop.pricePerUnit === 172 &&
  tipTop.quantity === 1539 &&
  tipTop.totalValue === 264708 &&
  tipTop.gstDecimal === 0.05 &&
  tipTop.taxableAmount === 251472.6 &&
  tipTop.sgst === 6617.7 &&
  tipTop.cgst === 6617.7,
  'TIP - TOP cumulative math matches user sample (1539 qty, 264708 value, 251472.6 taxable, 6617.7 SGST/CGST)'
);

const zZone = q2Report.rows.find(r => r.description === 'Z-ZONE S/P/C');
assert(
  zZone &&
  zZone.quantity === 467 &&
  zZone.totalValue === 60243 &&
  zZone.taxableAmount === 57230.85 &&
  zZone.sgst === 1506.075 &&
  zZone.cgst === 1506.075,
  'Z-ZONE S/P/C cumulative math matches user sample (467 qty, 60243 value, 57230.85 taxable, 1506.075 SGST/CGST)'
);

// 3. Test CSV format
const csv = generateQuarterlyB2CCSV(q2Report);
const csvLines = csv.split('\n');
assert(
  csvLines[0] === 'TYPE,HSN CODE,DESCRIPTION,PRICE PER UNIT/MTR,SALES QUANTITY,TOTAL VALUE,GST,TAXABLE AMOUNT,IGST,SGST,CGST',
  'CSV header matches exact column order'
);
assert(
  csvLines[1] === 'B2C,55132300,TIP - TOP,172,1539,264708,0.05,251472.6,,6617.7,6617.7',
  'CSV first data row matches exact format'
);
assert(
  csvLines[csvLines.length - 1].startsWith('TOTAL,,,,,348457,,331034.15,,8711.425,8711.425'),
  'CSV TOTAL row sums totalValue, taxableAmount, SGST, and CGST accurately'
);

// 4. Test Excel export
const xlRes = exportQuarterlyReportExcel(qJul, mockZReports, [], mockShopProfile);
assert(xlRes.success && fs.existsSync(xlRes.filename), `Excel file created: ${xlRes.filename}`);

const buf = fs.readFileSync(xlRes.filename);
const wb = XLSX.read(buf, { type: 'buffer' });
assert(
  wb.SheetNames.includes('Quarterly B2C Sales') &&
  wb.SheetNames.includes('Month-Wise Item Split') &&
  wb.SheetNames.includes('Monthly Summary'),
  `Excel workbook contains all 3 expected sheets: ${wb.SheetNames.join(', ')}`
);

const b2cSheetRows = XLSX.utils.sheet_to_json(wb.Sheets['Quarterly B2C Sales'], { header: 1 });
assert(
  b2cSheetRows[3][0] === 'TYPE' && b2cSheetRows[4][2] === 'TIP - TOP' && b2cSheetRows[4][5] === 264708,
  'Quarterly B2C Sales sheet contains exact headers and cumulative values'
);

fs.unlinkSync(xlRes.filename);
console.log('✓ Cleaned up quarterly test Excel file.');
console.log('\nALL QUARTERLY REPORT AUTOMATED TESTS PASSED!');
