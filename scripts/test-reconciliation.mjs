import assert from 'assert';
import fs from 'fs';
import os from 'os';
import path from 'path';

// Point SQLite to an isolated temp file before importing dbAdapter
const tempDbPath = path.join(os.tmpdir(), `retailkhata_recon_test_${Date.now()}.sqlite`);
process.env.DB_PATH = tempDbPath;
// Force SQLite mode for isolated deterministic testing (non-empty? No, empty string prevents dotenv overwrite!)
process.env.SUPABASE_URL = '';
process.env.SUPABASE_SERVICE_ROLE_KEY = '';
process.env.SUPABASE_KEY = '';
process.env.SUPABASE_ANON_KEY = '';

const {
  detectCatalogDuplicates,
  findBestCatalogMatch,
  parseDecimalQty
} = await import('../src/utils/productMatcher.js');

const {
  reconcileScannedReport,
  buildHistoricalAudit
} = await import('../src/utils/reconciliation.js');

const dbAdapter = await import('../server/dbAdapter.js');

console.log('--- Running Pricing, Alias, Decimal Qty & Reconciliation Tests ---');

const sampleCatalog = [
  { id: 'p-camric', name: 'CAMRIC', hsnCode: '5208', price: 78, taxRate: 5, unit: 'mtr', category: 'Matching & Fabric', stock: 100 },
  { id: 'p-jacard', name: 'COTTON JACARD', hsnCode: '5208', price: 160, taxRate: 5, unit: 'mtr', category: 'Matching & Fabric', stock: 50 },
  { id: 'p-rubia', name: '2/2RUBIA', hsnCode: '5208', price: 200, taxRate: 5, unit: 'mtr', category: 'Matching & Fabric', stock: 40 },
  { id: 'p-laxmi-1', name: 'FALL LAXMI', hsnCode: '5407', price: 13, taxRate: 18, unit: 'pcs', category: 'Tailoring', stock: 30 },
  { id: 'p-laxmi-2', name: 'LAXMI FALL', hsnCode: '5407', price: 20, taxRate: 5, unit: 'pcs', category: 'Tailoring', stock: 80 }
];

// Test 1: Decimal quantity parsing
assert.strictEqual(parseDecimalQty('18.5'), 18.5);
assert.strictEqual(parseDecimalQty(0.3), 0.3);
assert.strictEqual(parseDecimalQty('1,250.25'), 1250.25);
console.log('✓ Test 1 Passed: Decimal quantity parser preserves fractions');

// Test 2: Word-swap duplicate detection & SKU code stripping
const dups = detectCatalogDuplicates(sampleCatalog);
assert.strictEqual(dups.length, 1);
assert.strictEqual(dups[0].conflictType, 'WORD_SWAP');
assert.strictEqual(dups[0].taxDiff, true);
assert.strictEqual(dups[0].priceDiff, true);

const skuMatch = findBestCatalogMatch('CAMRICH SNS520831', sampleCatalog, []);
assert.ok(skuMatch.bestMatch && skuMatch.bestMatch.id === 'p-camric', 'Expected CAMRICH SNS520831 to match CAMRIC');
assert.strictEqual(skuMatch.autoMatch, true);
console.log('✓ Test 2 Passed: Word-swap duplicates and embedded HSN/SKU codes detected');

// Test 3: Alias priority match & derived decimal quantity in reconcileScannedReport
const aliases = [{ id: 'al-1', productId: 'p-camric', aliasName: 'CAMRICH SNS520831', normalizedAlias: 'camrich sns520831' }];
const rawScan = {
  date: '2026-11-15',
  grossSales: 2336,
  netSales: 2336,
  items: [
    // Truncated qty 18 instead of 18.5 mtr (18.5 * 78 = 1443)
    { productName: 'CAMRICH SNS520831', quantity: 18, unit: 'mtr', unitPrice: 171.91, lineTotal: 1443 },
    // Truncated qty 1 instead of 0.3 mtr (0.3 * 160 = 48)
    { productName: 'COTTON JACARD', quantity: 1, unit: 'mtr', unitPrice: 160, lineTotal: 48 },
    // True price mismatch: 2/2RUBIA at ₹65 * 13 = 845 vs Catalog ₹200
    { productName: '2/2RUBIA', quantity: 13, unit: 'mtr', unitPrice: 65, lineTotal: 845 }
  ]
};

const reconciled = reconcileScannedReport(rawScan, sampleCatalog, aliases);
assert.strictEqual(reconciled.items[0].productId, 'p-camric');
assert.strictEqual(reconciled.items[0].productName, 'CAMRIC');
assert.strictEqual(reconciled.items[0].quantity, 18.5);
assert.strictEqual(reconciled.items[0].unitPrice, 78);
assert.ok(reconciled.items[0].flags.includes('QTY_DERIVED'));

assert.strictEqual(reconciled.items[1].quantity, 0.3);
assert.ok(reconciled.items[1].flags.includes('QTY_DERIVED'));

assert.strictEqual(reconciled.items[2].unitPrice, 200);
assert.ok(reconciled.items[2].flags.includes('PRICE_MISMATCH'));
console.log('✓ Test 3 Passed: CV reconciliation derives decimal meter quantities and flags rate mismatches');

// Test 4: SQLite round-trip (decimal qty, alias persistence, same-date merge, audit & apply)
const userId = 'test-user-recon';
await dbAdapter.createUser({
  id: userId,
  email: 'recon@test.com',
  password_hash: 'hash',
  shop_name: 'Test Matching Center'
});

for (const p of sampleCatalog) {
  await dbAdapter.createProduct({ ...p, userId });
}

// Save initial report with truncated qty & duplicate name
await dbAdapter.createZReport({
  userId,
  date: '2026-11-10',
  reportNumber: 'Z-101',
  grossSales: 1491,
  netSales: 1491,
  totalItemsSold: 19
}, [
  { productName: 'CAMRIC', hsnCode: '5208', quantity: 18.5, unit: 'mtr', unitPrice: 78, lineTotal: 1443, taxRate: 5 },
  { productName: 'COTTON JACARD', hsnCode: '5208', quantity: 1, unit: 'mtr', unitPrice: 160, lineTotal: 48, taxRate: 5 }
]);

// Merge second slip into same date 2026-11-10
const mergedDay = await dbAdapter.createZReport({
  userId,
  date: '2026-11-10',
  mergeMode: 'merge',
  grossSales: 400,
  netSales: 400
}, [
  { productName: 'CAMRIC', hsnCode: '5208', quantity: 5.13, unit: 'mtr', unitPrice: 78, lineTotal: 400, taxRate: 5 }
]);

const camricMerged = mergedDay.items.find(i => i.productName === 'CAMRIC');
assert.ok(camricMerged && Math.abs(camricMerged.quantity - 23.63) < 0.01, `Expected 23.63, got ${camricMerged?.quantity}`);
assert.strictEqual(mergedDay.grossSales, 1891);
console.log('✓ Test 4 Passed: SQLite stores decimal quantities and merges same-date slips');

// Test 5: Historical audit & apply reconciliation
const audit = await dbAdapter.auditReconciliation(userId);
assert.strictEqual(audit.catalogDuplicates.length, 1);
assert.ok(audit.itemFixes.some(f => f.productName === 'COTTON JACARD' && f.after.quantity === 0.3));

const fixIds = audit.itemFixes
  .filter(f => f.productName === 'COTTON JACARD')
  .map(f => f.id);

const applied = await dbAdapter.applyReconciliation(userId, {
  duplicateMerges: [{ sourceProductId: 'p-laxmi-1', targetProductId: 'p-laxmi-2', options: { combineStock: true } }],
  aliasLinks: [{ aliasName: 'CAMRICH SNS520831', productId: 'p-camric', reassignHistorical: true }],
  itemFixIds: fixIds
});

assert.strictEqual(applied.stats.mergedCount, 1);
assert.strictEqual(applied.stats.aliasedCount, 1);
assert.strictEqual(applied.stats.fixedItemsCount, 1);
assert.strictEqual(applied.products.length, 4);
assert.ok(applied.aliases.some(a => a.normalizedAlias === 'fall laxmi'));
assert.ok(applied.aliases.some(a => a.normalizedAlias === 'camrich sns520831'));

const fixedRep = applied.zReports.find(r => r.date === '2026-11-10');
const fixedJacard = fixedRep.items.find(i => i.productName === 'COTTON JACARD');
assert.strictEqual(fixedJacard.quantity, 0.3);
console.log('✓ Test 5 Passed: Audit & Apply merges duplicates, persists aliases, and fixes decimal quantities');

// Cleanup temp DB
try { fs.unlinkSync(tempDbPath); } catch {}
try { fs.unlinkSync(tempDbPath + '-wal'); } catch {}
try { fs.unlinkSync(tempDbPath + '-shm'); } catch {}

console.log('\nALL RECONCILIATION & DECIMAL TESTS PASSED!');
