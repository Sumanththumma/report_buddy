import * as XLSX from 'xlsx';
import { exportMonthlyReportExcel } from '../src/utils/excelExport.js';
import fs from 'fs';

console.log('--- Testing exportMonthlyReportExcel ---');

// Mock shop profile
const mockShopProfile = {
  name: 'Krishna Fashion Boutique',
  gstin: '29ABCDE1234F1Z5',
  address: '123 MG Road, Bangalore, Karnataka',
  phone: '+91 98765 43210',
  currency: '₹'
};

// Mock Z-Reports for 2026-11
const mockZReports = [
  {
    date: '2026-11-01',
    reportNumber: 'Z-001',
    totalItemsSold: 15,
    grossSales: 15000,
    discount: 500,
    netSales: 14500,
    taxTotal: 725,
    paymentBreakdown: { cash: 5000, upi: 8000, card: 1500 },
    items: [
      { productName: 'Cotton Silk Saree', hsnCode: '5208', unit: 'pcs', quantity: 5, unitPrice: 1500, lineTotal: 7500, taxRate: 5 },
      { productName: 'Designer Blouse Piece', hsnCode: '6204', unit: 'pcs', quantity: 10, unitPrice: 700, lineTotal: 7000, taxRate: 5 }
    ]
  },
  {
    date: '2026-11-02',
    reportNumber: 'Z-002',
    totalItemsSold: 8,
    grossSales: 9200,
    discount: 200,
    netSales: 9000,
    taxTotal: 450,
    paymentBreakdown: { cash: 3000, upi: 6000, card: 0 },
    items: [
      { productName: 'Cotton Silk Saree', hsnCode: '5208', unit: 'pcs', quantity: 2, unitPrice: 1500, lineTotal: 3000, taxRate: 5 },
      { productName: 'Embroidered Border Lace', hsnCode: '5810', unit: 'mtr', quantity: 6, unitPrice: 1000, lineTotal: 6000, taxRate: 5 }
    ]
  },
  {
    date: '2026-11-03',
    reportNumber: 'Z-003',
    totalItemsSold: 4,
    grossSales: 4000,
    discount: 0,
    netSales: 4000,
    taxTotal: 200,
    paymentBreakdown: { cash: 1000, upi: 3000, card: 0 },
    items: [
      { productName: 'Designer Blouse Piece', hsnCode: '6204', unit: 'pcs', quantity: 4, unitPrice: 1000, lineTotal: 4000, taxRate: 5 }
    ]
  }
];

// Test 1: Empty month
const emptyResult = exportMonthlyReportExcel('2026-10', mockZReports, mockShopProfile);
if (emptyResult.success === false) {
  console.log('✓ Test 1 Passed: Empty month returns success: false');
} else {
  console.error('✗ Test 1 Failed: Expected empty month to fail', emptyResult);
  process.exit(1);
}

// Test 2: Valid month export
const result = exportMonthlyReportExcel('2026-11', mockZReports, mockShopProfile);
if (result.success && result.filename) {
  console.log(`✓ Test 2 Passed: Export returned filename: ${result.filename}`);
} else {
  console.error('✗ Test 2 Failed: Export did not return success', result);
  process.exit(1);
}

// Verify that the file exists and can be parsed by SheetJS
if (!fs.existsSync(result.filename)) {
  console.error(`✗ Test 3 Failed: Generated file ${result.filename} does not exist on disk`);
  process.exit(1);
}
console.log(`✓ Test 3 Passed: File exists on disk (${fs.statSync(result.filename).size} bytes)`);

const buf = fs.readFileSync(result.filename);
const wb = XLSX.read(buf, { type: 'buffer' });
const expectedSheets = ['Item Daily Matrix', 'Item-Wise Sales Log', 'Daily Store Summary', 'Store Overview'];
console.log('Workbook sheet names:', wb.SheetNames);

expectedSheets.forEach(sheetName => {
  if (wb.SheetNames.includes(sheetName)) {
    console.log(`✓ Sheet found: "${sheetName}"`);
  } else {
    console.error(`✗ Missing sheet: "${sheetName}"`);
    process.exit(1);
  }
});

// Test Matrix Data
const matrixSheet = wb.Sheets['Item Daily Matrix'];
const matrixJson = XLSX.utils.sheet_to_json(matrixSheet, { header: 1 });
console.log('Matrix Header Row (row 4):', matrixJson[3]);
console.log('Matrix Sample Product Row (row 5):', matrixJson[4]);

// Check that dates are in matrix header
const headerRow = matrixJson[3];
const hasQtyRev = headerRow.some(c => c && c.includes('Qty')) && headerRow.some(c => c && c.includes('Rev'));
if (hasQtyRev) {
  console.log('✓ Test 4 Passed: Matrix sheet contains daily Qty and Revenue columns');
} else {
  console.error('✗ Test 4 Failed: Matrix sheet missing daily Qty or Revenue headers', headerRow);
  process.exit(1);
}

// Test Log Data
const logSheet = wb.Sheets['Item-Wise Sales Log'];
const logJson = XLSX.utils.sheet_to_json(logSheet, { header: 1 });
console.log('Log Header Row:', logJson[3]);
console.log('Log Sample Item Row:', logJson[4]);
if (logJson.length >= 8) { // header rows + 5 item transactions + total row
  console.log(`✓ Test 5 Passed: Log sheet contains itemized transaction rows (${logJson.length} rows total)`);
} else {
  console.error('✗ Test 5 Failed: Log sheet has unexpected number of rows:', logJson.length);
  process.exit(1);
}

// Test Daily Store Summary Data
const dailySheet = wb.Sheets['Daily Store Summary'];
const dailyJson = XLSX.utils.sheet_to_json(dailySheet, { header: 1 });
console.log('Daily Summary Header:', dailyJson[3]);
console.log('Daily Summary Row 1:', dailyJson[4]);
if (dailyJson.length >= 7) { // 3 days + header rows + totals row
  console.log(`✓ Test 6 Passed: Daily summary sheet contains daily breakdowns and totals`);
} else {
  console.error('✗ Test 6 Failed: Daily summary sheet rows count unexpected:', dailyJson.length);
  process.exit(1);
}

// Clean up generated test file
fs.unlinkSync(result.filename);
console.log('✓ Cleaned up test export file.');

console.log('\nALL 6 AUTOMATED TESTS PASSED SUCCESSFULLY!');
