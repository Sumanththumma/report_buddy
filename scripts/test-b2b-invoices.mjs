import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

// Use an isolated temporary SQLite DB for testing so production retail_database.sqlite & Supabase are untouched
const tempDbPath = path.join(os.tmpdir(), `retailkhata_b2b_test_${Date.now()}.sqlite`);
process.env.DB_PATH = tempDbPath;
process.env.SUPABASE_URL = '';
process.env.SUPABASE_SERVICE_ROLE_KEY = '';
process.env.SUPABASE_KEY = '';
process.env.SUPABASE_ANON_KEY = '';

const {
  validateGSTIN,
  detectSupplyType,
  getFinancialYearCode,
  getNextInvoiceNumber,
  calculateInvoiceTotals,
  numberToIndianWords,
  buildUpiPaymentUri
} = await import('../src/utils/b2bInvoiceUtils.js');
const QRCode = (await import('qrcode')).default;

const { calculateMonthlyGST, generateGSTR1CSV } = await import('../src/utils/gstCalculations.js');
const db = (await import('../server/database.js')).default;
const dbAdapter = await import('../server/dbAdapter.js');

console.log('--- Running B2B Invoice & GSTR-1 Integration Tests ---');

// 1. GSTIN Validation & Supply Type Detection
assert.equal(validateGSTIN('29ABCDE1234F1Z5').valid, true);
assert.equal(validateGSTIN('29ABCDE1234F1Z5').stateCode, '29');
assert.equal(validateGSTIN('INVALID123').valid, false);
assert.equal(detectSupplyType('29ABCDE1234F1Z5', '29XYZAB5678G1Z2', '29-Karnataka'), 'INTRA');
assert.equal(detectSupplyType('29ABCDE1234F1Z5', '27XYZAB5678G1Z2', '27-Maharashtra'), 'INTER');
console.log('✓ Test 1 Passed: GSTIN validation & Intra/Inter-State detection');

// 2. Financial Year & Sequential Invoice Numbering
assert.equal(getFinancialYearCode('2026-12-03'), '26-27');
assert.equal(getFinancialYearCode('2026-02-15'), '25-26');
const mockInvs = [
  { invoiceNumber: 'INV/26-27/001' },
  { invoiceNumber: 'INV/26-27/004' },
  { invoiceNumber: 'INV/25-26/099' }
];
assert.equal(getNextInvoiceNumber(mockInvs, 'INV', '2026-12-03'), 'INV/26-27/005');
assert.equal(getNextInvoiceNumber([], 'RK', '2026-04-01'), 'RK/26-27/001');
console.log('✓ Test 2 Passed: Financial year & sequential invoice numbering');

// 3. Tax-Exclusive & Tax-Inclusive Calculations
const excl = calculateInvoiceTotals(
  [{ productName: 'Cotton Fabric', hsnCode: '5208', quantity: 10, unitPrice: 200, discountPercent: 10, taxRate: 5 }],
  { supplyType: 'INTRA', pricingMode: 'EXCLUSIVE', shippingCharge: 50, autoRoundOff: true }
);
// 10 * 200 = 2000; 10% disc = 200; taxable = 1800; 5% GST = 90 (45 CGST + 45 SGST); +50 shipping = 1940
assert.equal(excl.subtotalTaxable, 1800);
assert.equal(excl.discountTotal, 200);
assert.equal(excl.cgstTotal, 45);
assert.equal(excl.sgstTotal, 45);
assert.equal(excl.igstTotal, 0);
assert.equal(excl.grandTotal, 1940);

const incl = calculateInvoiceTotals(
  [{ productName: 'Designer Apparel', hsnCode: '6204', quantity: 2, unitPrice: 1050, discountPercent: 0, taxRate: 5 }],
  { supplyType: 'INTER', pricingMode: 'INCLUSIVE', shippingCharge: 0, autoRoundOff: false }
);
// 2 * 1050 = 2100 inclusive of 5% => taxable = 2100 / 1.05 = 2000; IGST = 100
assert.equal(incl.subtotalTaxable, 2000);
assert.equal(incl.igstTotal, 100);
assert.equal(incl.cgstTotal, 0);
assert.equal(incl.grandTotal, 2100);
console.log('✓ Test 3 Passed: Tax-Exclusive & Tax-Inclusive GST math');

// 4. Indian Amount in Words
assert.equal(numberToIndianWords(12540.5), 'Rupees Twelve Thousand Five Hundred Forty and Fifty Paise Only');
assert.equal(numberToIndianWords(0), 'Rupees Zero Only');
console.log('✓ Test 4 Passed: Indian Rupees in Words');

// 5. GSTR-1 Integration (Table 4 + Table 12 merge + B2C isolation + Draft/Cancelled exclusion)
const mockShop = { name: 'Test Store', gstin: '29ABCDE1234F1Z5', currency: '₹' };
const mockReports = [
  {
    id: 'z-1',
    date: '2026-12-01',
    grossSales: 1000,
    netSales: 1000,
    totalItemsSold: 2,
    paymentBreakdown: { cash: 1000, upi: 0, card: 0 },
    items: [{ productName: 'Cotton Saree', hsnCode: '5208', quantity: 2, unit: 'pcs', unitPrice: 500, lineTotal: 1000, taxRate: 5 }]
  }
];
const mockB2BList = [
  {
    id: 'inv-issued',
    invoiceNumber: 'INV/26-27/001',
    invoiceDate: '2026-12-02',
    buyerName: 'Pune Distributors',
    buyerGstin: '27XYZAB5678G1Z2',
    placeOfSupply: '27-Maharashtra',
    supplyType: 'INTER',
    subtotalTaxable: 2000,
    cgstTotal: 0,
    sgstTotal: 0,
    igstTotal: 100,
    taxTotal: 100,
    grandTotal: 2100,
    status: 'Issued',
    items: [{ productName: 'Cotton Fabric', hsnCode: '5208', quantity: 10, unit: 'mtr', unitPrice: 200, taxRate: 5, taxableValue: 2000, cgstAmount: 0, sgstAmount: 0, igstAmount: 100, lineTotal: 2100 }]
  },
  {
    id: 'inv-draft',
    invoiceNumber: 'INV/26-27/002',
    invoiceDate: '2026-12-03',
    buyerName: 'Draft Buyer',
    grandTotal: 9999,
    status: 'Draft',
    items: [{ productName: 'Draft Item', hsnCode: '6204', quantity: 5, unit: 'pcs', taxRate: 12, taxableValue: 8000, cgstAmount: 480, sgstAmount: 480, igstAmount: 0, lineTotal: 9999 }]
  },
  {
    id: 'inv-cancelled',
    invoiceNumber: 'INV/26-27/003',
    invoiceDate: '2026-12-03',
    buyerName: 'Cancelled Buyer',
    grandTotal: 5000,
    status: 'Cancelled',
    items: []
  }
];

const gstSummary = calculateMonthlyGST(mockReports, mockShop, mockB2BList);
assert.equal(gstSummary.table4.length, 1);
assert.equal(gstSummary.table4[0].invoiceNumber, 'INV/26-27/001');
assert.equal(gstSummary.b2bTurnover.grossSales, 2100);
assert.equal(gstSummary.b2bTurnover.igst, 100);
assert.equal(gstSummary.b2cTurnover.grossSales, 1000);
// Table 7 remains B2C-only (1000)
const t7Total = gstSummary.table7.reduce((acc, r) => acc + r.totalValue, 0);
assert.equal(t7Total, 1000);
// Table 12 merges B2C + B2B under HSN 5208 @ 5%: qty 2 + 10 = 12, value = 3000 + 100 = 3100, igst = 100
const hsn5208 = gstSummary.table12.find(r => r.hsnCode === '5208');
assert.equal(hsn5208.totalQty, 12);
assert.equal(hsn5208.totalValue, 3100);
assert.equal(hsn5208.igst, 100);

const csv = generateGSTR1CSV('2026-12', gstSummary, mockShop);
assert.ok(csv.includes('GSTR-1 TABLE 4: B2B SUPPLIES'));
assert.ok(csv.includes('INV/26-27/001'));
assert.ok(!csv.includes('INV/26-27/002'));
assert.ok(!csv.includes('INV/26-27/003'));
console.log('✓ Test 5 Passed: GSTR-1 Table 4, Table 12 merge, B2C isolation & Draft/Cancelled exclusion');

// 6. SQLite DB Adapter Lifecycle (Customer + Invoice + Idempotent Stock Deduction + Payment + Cancel)
const userId = 'test-user-b2b';
db.prepare(`INSERT INTO users (id, email, password_hash, shop_name, gstin) VALUES (?, ?, ?, ?, ?)`)
  .run(userId, 'b2btest@example.com', 'hash', 'Test Shop', '29ABCDE1234F1Z5');

await dbAdapter.createProduct({
  id: 'prod-b2b-1',
  userId,
  name: 'Cotton Fabric Roll',
  hsnCode: '5208',
  price: 200,
  costPrice: 120,
  taxRate: 5,
  unit: 'mtr',
  category: 'Fabric',
  stock: 50
});

const cust = await dbAdapter.createB2BCustomer({
  id: 'cust-1',
  userId,
  businessName: 'Mysore Silks',
  gstin: '29AAAAA0000A1Z5',
  stateCode: '29-Karnataka'
});
assert.equal(cust.businessName, 'Mysore Silks');

const savedInv = await dbAdapter.saveB2BInvoice({
  id: 'b2b-inv-1',
  userId,
  customerId: cust.id,
  invoiceNumber: 'INV/26-27/001',
  invoiceDate: '2026-12-03',
  buyerName: cust.businessName,
  buyerGstin: cust.gstin,
  placeOfSupply: '29-Karnataka',
  supplyType: 'INTRA',
  pricingMode: 'EXCLUSIVE',
  subtotalTaxable: 2000,
  cgstTotal: 50,
  sgstTotal: 50,
  igstTotal: 0,
  taxTotal: 100,
  grandTotal: 2100,
  paidAmount: 0,
  status: 'Issued',
  deductStock: true
}, [{
  productId: 'prod-b2b-1',
  productName: 'Cotton Fabric Roll',
  hsnCode: '5208',
  quantity: 10,
  unit: 'mtr',
  unitPrice: 200,
  taxRate: 5,
  taxableValue: 2000,
  cgstAmount: 50,
  sgstAmount: 50,
  igstAmount: 0,
  lineTotal: 2100
}]);

assert.equal(savedInv.status, 'Issued');
assert.equal(savedInv.stockDeducted, true);
let prods = await dbAdapter.getProducts(userId);
assert.equal(prods[0].stock, 40); // 50 - 10

// Record partial payment -> Partially Paid, then full -> Paid
const partPaid = await dbAdapter.recordB2BInvoicePayment('b2b-inv-1', userId, { paidAmount: 1000, paymentMode: 'UPI' });
assert.equal(partPaid.status, 'Partially Paid');
const fullPaid = await dbAdapter.recordB2BInvoicePayment('b2b-inv-1', userId, { paidAmount: 2100, paymentMode: 'Bank Transfer' });
assert.equal(fullPaid.status, 'Paid');

// Cancel invoice -> restores stock back to 50
const cancelled = await dbAdapter.cancelB2BInvoice('b2b-inv-1', userId);
assert.equal(cancelled.status, 'Cancelled');
assert.equal(cancelled.stockDeducted, false);
prods = await dbAdapter.getProducts(userId);
assert.equal(prods[0].stock, 50);

// Clean up temp DB files
db.close();
for (const suffix of ['', '-wal', '-shm']) {
  const f = `${tempDbPath}${suffix}`;
  if (fs.existsSync(f)) fs.unlinkSync(f);
}

console.log('✓ Test 6 Passed: SQLite B2B Customer & Invoice CRUD, Payments & Idempotent Stock Lifecycle');

// 7. UPI Payment URI & QR Data URL Generation
const upiUri = buildUpiPaymentUri(
  { invoiceNumber: 'INV/26-27/001', grandTotal: 2100, paidAmount: 500, status: 'Partially Paid' },
  { name: 'Smart Retail Store', upiId: 'smartretail@okicici' }
);
assert.ok(upiUri.startsWith('upi://pay?'));
assert.ok(upiUri.includes('pa=smartretail%40okicici'));
assert.ok(upiUri.includes('am=1600.00'));
assert.ok(upiUri.includes('cu=INR'));
const qrUrl = await QRCode.toDataURL(upiUri, { width: 180, margin: 1 });
assert.ok(qrUrl.startsWith('data:image/png;base64,'));
assert.equal(buildUpiPaymentUri({ invoiceNumber: 'INV/1', grandTotal: 100 }, { upiId: '' }), '');
console.log('✓ Test 7 Passed: UPI Payment URI & QR Code PNG generation');

console.log('\nALL B2B INVOICE TESTS PASSED!');
