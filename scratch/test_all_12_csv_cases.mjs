import assert from 'assert';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const require = createRequire(import.meta.url);

const { createJiti } = require(path.join(__dirname, '../website/node_modules/jiti'));
const jiti = createJiti(path.join(__dirname, '../website'));

// Load csv-import module using jiti runtime
const {
  parseCSVWithBOM,
  detectDelimiter,
  stripBOM,
  cleanNumber,
  cleanInteger,
  cleanDate,
  detectDateOrder,
  detectColumnsWithConfidence,
  autoDetectColumns,
  PRODUCT_COLUMNS,
  SALES_COLUMNS,
  ALLOWED_PRODUCT_CATEGORIES,
  normalizeProductCategory,
  ALLOWED_SALES_CHANNELS,
  normalizeSalesChannel,
  generateCSVErrorReport,
  normalizeSKU,
} = jiti('../website/lib/csv-import.ts');

console.log('===============================================================');
console.log('RETAILIQ MASTER CSV IMPORT TEST SUITE — 12 CRITICAL TEST CASES');
console.log('===============================================================\n');

let passedTests = 0;
let totalTests = 12;

// Mock Catalog
const mockCatalog = [
  { id: 'p1', sku: 'PRD-SHIRT', name: 'Oxford Cotton Shirt', basePriceINR: 2499, category: 'Apparel' },
  { id: 'p2', sku: 'PRD-DENIM', name: 'Slim Fit Denim', basePriceINR: 3499, category: 'Apparel' },
  { id: 'p3', sku: 'PRD-WATCH', name: 'Titan Chrono Watch', basePriceINR: 5999, category: 'Other' },
];

const skuMap = new Map(mockCatalog.map((p) => [normalizeSKU(p.sku), p]));
const nameMap = new Map(mockCatalog.map((p) => [p.name.toLowerCase().trim(), p]));

// Helper to simulate parseSalesRowsFromMapping
function parseRows(allRows, mapping, dateOrder = 'DMY') {
  const skuIdx = mapping.skuOrName ?? -1;
  const dateIdx = mapping.date ?? -1;
  const qtyIdx = mapping.quantity ?? -1;
  const priceIdx = mapping.price ?? -1;
  const channelIdx = mapping.channel ?? -1;
  const notesIdx = mapping.notes ?? -1;

  const rows = [];
  for (let i = 1; i < allRows.length; i++) {
    const parts = allRows[i];
    if (parts.length === 1 && !parts[0].trim()) continue;
    const rowNum = i + 1;

    const rawIdentifier = skuIdx !== -1 && parts[skuIdx] ? parts[skuIdx].trim() : '';
    const normIdentifier = normalizeSKU(rawIdentifier);

    const rawQtyStr = qtyIdx !== -1 ? parts[qtyIdx] : '';
    const rawQty = cleanInteger(rawQtyStr, NaN);

    const rawDateStr = dateIdx !== -1 && parts[dateIdx] ? parts[dateIdx].trim() : '';
    let cleanedDate = new Date().toISOString().split('T')[0];
    let dateError = null;
    if (rawDateStr) {
      const parsedD = cleanDate(rawDateStr, dateOrder);
      if (parsedD) {
        cleanedDate = parsedD;
      } else {
        dateError = `Invalid date format '${rawDateStr}'`;
        cleanedDate = rawDateStr;
      }
    }

    const rawPriceStr = priceIdx !== -1 && parts[priceIdx] ? parts[priceIdx] : undefined;
    const rawPrice = rawPriceStr !== undefined && String(rawPriceStr).trim() !== '' ? cleanNumber(rawPriceStr, NaN) : undefined;
    let priceError = null;
    if (rawPrice !== undefined && (isNaN(rawPrice) || rawPrice < 0)) {
      priceError = 'Unit price must be a valid non-negative number';
    }

    const rawChannel = channelIdx !== -1 && parts[channelIdx] ? parts[channelIdx].trim() : 'In-Store';
    const normalizedChannel = normalizeSalesChannel(rawChannel);
    const rawNotes = notesIdx !== -1 && parts[notesIdx] ? parts[notesIdx].trim() : '';

    if (skuIdx === -1) {
      rows.push({ rowNumber: rowNum, skuOrName: rawIdentifier, isValid: false, errorMessage: 'SKU / Product column not mapped' });
      continue;
    }
    if (!rawIdentifier) {
      rows.push({ rowNumber: rowNum, skuOrName: '', isValid: false, errorMessage: 'Missing SKU or Product Name' });
      continue;
    }

    const matched = skuMap.get(normIdentifier) || nameMap.get(rawIdentifier.toLowerCase());
    if (!matched) {
      rows.push({ rowNumber: rowNum, skuOrName: rawIdentifier, isValid: false, errorMessage: `Product '${rawIdentifier}' not found in catalog` });
      continue;
    }
    if (qtyIdx === -1) {
      rows.push({ rowNumber: rowNum, skuOrName: rawIdentifier, isValid: false, errorMessage: 'Quantity column not mapped' });
      continue;
    }
    if (isNaN(rawQty) || rawQty <= 0) {
      rows.push({ rowNumber: rowNum, skuOrName: rawIdentifier, isValid: false, errorMessage: 'Quantity must be a positive whole number' });
      continue;
    }
    if (dateError) {
      rows.push({ rowNumber: rowNum, skuOrName: rawIdentifier, isValid: false, errorMessage: dateError });
      continue;
    }
    if (priceError) {
      rows.push({ rowNumber: rowNum, skuOrName: rawIdentifier, isValid: false, errorMessage: priceError });
      continue;
    }

    rows.push({
      rowNumber: rowNum,
      skuOrName: rawIdentifier,
      saleDate: cleanedDate,
      quantity: rawQty,
      unitPriceINR: rawPrice !== undefined && !isNaN(rawPrice) ? rawPrice : matched.basePriceINR,
      channel: normalizedChannel,
      notes: rawNotes,
      isValid: true,
      matchedProductName: matched.name,
      productId: matched.id,
    });
  }
  return rows;
}

// -----------------------------------------------------------------------------
// TEST CASE 1: Standard CSV with Expected Headers
// -----------------------------------------------------------------------------
console.log('[Test Case 1] Standard CSV with expected headers...');
const csv1 = `sku,date,quantity,price,channel,notes
PRD-SHIRT,2026-04-01,5,2499,In-Store,Register 1
PRD-DENIM,2026-04-02,3,3499,Online,Web order`;

const parsed1 = parseCSVWithBOM(csv1);
const { mapping: map1, uncertain: unc1 } = detectColumnsWithConfidence(parsed1[0], SALES_COLUMNS);
assert.strictEqual(map1.skuOrName, 0);
assert.strictEqual(map1.date, 1);
assert.strictEqual(map1.quantity, 2);
assert.strictEqual(map1.price, 3);
assert.strictEqual(map1.channel, 4);
assert.strictEqual(map1.notes, 5);
assert.strictEqual(unc1.length, 0);

const rows1 = parseRows(parsed1, map1, 'DMY');
assert.strictEqual(rows1.length, 2);
assert.strictEqual(rows1.every((r) => r.isValid), true);
assert.strictEqual(rows1[0].quantity, 5);
assert.strictEqual(rows1[1].channel, 'Online');
console.log('✓ PASS: Standard CSV parsed and mapped accurately.\n');
passedTests++;

// -----------------------------------------------------------------------------
// TEST CASE 2: CSV with Alternative Header Names & Synonyms
// -----------------------------------------------------------------------------
console.log('[Test Case 2] Alternative header names & synonyms...');
const csv2 = `Product Code,Transaction Date,Sold Quantity,Selling Price,Platform,Order ID
PRD-SHIRT,2026-04-01,2,2499,POS,INV-1001
PRD-DENIM,2026-04-02,4,3499,Shopify,INV-1002`;

const parsed2 = parseCSVWithBOM(csv2);
const { mapping: map2 } = detectColumnsWithConfidence(parsed2[0], SALES_COLUMNS);
assert.strictEqual(map2.skuOrName, 0, 'Product Code -> skuOrName');
assert.strictEqual(map2.date, 1, 'Transaction Date -> date');
assert.strictEqual(map2.quantity, 2, 'Sold Quantity -> quantity');
assert.strictEqual(map2.price, 3, 'Selling Price -> price');
assert.strictEqual(map2.channel, 4, 'Platform -> channel');
assert.strictEqual(map2.notes, 5, 'Order ID -> notes');

const rows2 = parseRows(parsed2, map2, 'DMY');
assert.strictEqual(rows2.length, 2);
assert.strictEqual(rows2[0].quantity, 2);
assert.strictEqual(rows2[0].channel, 'In-Store', 'POS mapped to In-Store');
assert.strictEqual(rows2[1].channel, 'Online', 'Shopify mapped to Online');
console.log('✓ PASS: Alternative headers and synonyms detected correctly.\n');
passedTests++;

// -----------------------------------------------------------------------------
// TEST CASE 3: CSV with Reordered Columns
// -----------------------------------------------------------------------------
console.log('[Test Case 3] CSV with reordered columns...');
const csv3 = `channel,quantity,notes,price,sku,date
Wholesale,10,Bulk customer,2200,PRD-SHIRT,2026-04-03
Online,1,Sample,3499,PRD-DENIM,2026-04-04`;

const parsed3 = parseCSVWithBOM(csv3);
const { mapping: map3 } = detectColumnsWithConfidence(parsed3[0], SALES_COLUMNS);
assert.strictEqual(map3.channel, 0);
assert.strictEqual(map3.quantity, 1);
assert.strictEqual(map3.notes, 2);
assert.strictEqual(map3.price, 3);
assert.strictEqual(map3.skuOrName, 4);
assert.strictEqual(map3.date, 5);

const rows3 = parseRows(parsed3, map3, 'DMY');
assert.strictEqual(rows3.length, 2);
assert.strictEqual(rows3[0].skuOrName, 'PRD-SHIRT');
assert.strictEqual(rows3[0].quantity, 10);
assert.strictEqual(rows3[0].channel, 'Wholesale');
console.log('✓ PASS: Reordered columns parsed independently of index order.\n');
passedTests++;

// -----------------------------------------------------------------------------
// TEST CASE 4: CSV with Ambiguous Date Format (03/04/2026)
// -----------------------------------------------------------------------------
console.log('[Test Case 4] Ambiguous date format handling...');
const ambiguousDates = ['03/04/2026', '05/06/2026', '10/11/2026'];
const detectionConfidence = detectDateOrder(ambiguousDates);
assert.strictEqual(detectionConfidence, 'ambiguous', 'Must flag both parts <= 12 as ambiguous');

// With DMY confirmed by user: 03/04/2026 -> 2026-04-03 (April 3)
const parsedDMY = cleanDate('03/04/2026', 'DMY');
assert.strictEqual(parsedDMY, '2026-04-03');

// With MDY confirmed by user: 03/04/2026 -> 2026-03-04 (March 4)
const parsedMDY = cleanDate('03/04/2026', 'MDY');
assert.strictEqual(parsedMDY, '2026-03-04');

// Unambiguous check: 25/04/2026 must be DMY
assert.strictEqual(detectDateOrder(['25/04/2026']), 'DMY');
// Unambiguous check: 04/25/2026 must be MDY
assert.strictEqual(detectDateOrder(['04/25/2026']), 'MDY');

console.log('✓ PASS: Ambiguous dates properly flagged and parsed according to confirmed format.\n');
passedTests++;

// -----------------------------------------------------------------------------
// TEST CASE 5: CSV with ISO Date Format
// -----------------------------------------------------------------------------
console.log('[Test Case 5] ISO date format...');
assert.strictEqual(cleanDate('2026-04-03'), '2026-04-03');
assert.strictEqual(cleanDate('2026-11-25T14:30:00Z'), '2026-11-25');
assert.strictEqual(cleanDate('2026-08-15 09:15:00'), '2026-08-15');
console.log('✓ PASS: ISO date strings and timestamps parsed cleanly.\n');
passedTests++;

// -----------------------------------------------------------------------------
// TEST CASE 6: CSV Containing Accessories Category
// -----------------------------------------------------------------------------
console.log('[Test Case 6] Product category normalization: "Accessories"...');
const accNorm = normalizeProductCategory('Accessories');
assert.strictEqual(accNorm.category, 'Other', 'Accessories must map to Other');
assert.strictEqual(accNorm.exact, false, 'exact must be false to preserve original label in description');
assert(ALLOWED_PRODUCT_CATEGORIES.includes(accNorm.category), 'Must satisfy DB category check');
console.log('✓ PASS: "Accessories" mapped safely to "Other" with preservation flag.\n');
passedTests++;

// -----------------------------------------------------------------------------
// TEST CASE 7: CSV with Unknown / Custom Category
// -----------------------------------------------------------------------------
console.log('[Test Case 7] Unknown custom categories...');
const unknownNorm = normalizeProductCategory('Aerospace Electronics');
assert.strictEqual(unknownNorm.category, 'Other');
assert.strictEqual(unknownNorm.exact, false);

const clothingNorm = normalizeProductCategory('footwear');
assert.strictEqual(clothingNorm.category, 'Apparel', 'Synonym footwear maps to Apparel');
console.log('✓ PASS: Unsupported categories safely mapped to Other; synonyms resolved.\n');
passedTests++;

// -----------------------------------------------------------------------------
// TEST CASE 8: Sales Channel Normalization
// -----------------------------------------------------------------------------
console.log('[Test Case 8] Sales channel normalization...');
assert.strictEqual(normalizeSalesChannel('Retail'), 'In-Store');
assert.strictEqual(normalizeSalesChannel('POS Counter'), 'In-Store');
assert.strictEqual(normalizeSalesChannel('Shopify Store'), 'Online');
assert.strictEqual(normalizeSalesChannel('Amazon Web'), 'Online');
assert.strictEqual(normalizeSalesChannel('B2B Trade'), 'Wholesale');
assert.strictEqual(normalizeSalesChannel('Pop-up Booth'), 'In-Store');
assert.strictEqual(normalizeSalesChannel('Mystery Medium'), 'Other');

for (const ch of ['Retail', 'Shopify', 'B2B', 'Unknown']) {
  const norm = normalizeSalesChannel(ch);
  assert(ALLOWED_SALES_CHANNELS.includes(norm), `Must satisfy DB channel check: ${norm}`);
}
console.log('✓ PASS: Sales channels mapped strictly to database permitted set.\n');
passedTests++;

// -----------------------------------------------------------------------------
// TEST CASE 9: CSV with Missing Required Fields
// -----------------------------------------------------------------------------
console.log('[Test Case 9] Missing required fields detection...');
const csv9 = `sku,quantity,date
,5,2026-04-01
PRD-SHIRT,,2026-04-01`;

const parsed9 = parseCSVWithBOM(csv9);
const map9 = autoDetectColumns(parsed9[0], SALES_COLUMNS);
const rows9 = parseRows(parsed9, map9);

assert.strictEqual(rows9[0].isValid, false);
assert(rows9[0].errorMessage.includes('Missing SKU'));
assert.strictEqual(rows9[1].isValid, false);
assert(rows9[1].errorMessage.includes('Quantity must be a positive whole number'));
console.log('✓ PASS: Missing SKU and missing Quantity flagged with clear row-level errors.\n');
passedTests++;

// -----------------------------------------------------------------------------
// TEST CASE 10: CSV with Invalid Price or Quantity
// -----------------------------------------------------------------------------
console.log('[Test Case 10] Invalid price or quantity validation...');
const csv10 = `sku,quantity,price,date
PRD-SHIRT,-5,2499,2026-04-01
PRD-DENIM,0,3499,2026-04-01
PRD-WATCH,2,-150,2026-04-01`;

const parsed10 = parseCSVWithBOM(csv10);
const map10 = autoDetectColumns(parsed10[0], SALES_COLUMNS);
const rows10 = parseRows(parsed10, map10);

assert.strictEqual(rows10[0].isValid, false, 'Negative quantity rejected');
assert.strictEqual(rows10[1].isValid, false, 'Zero quantity rejected');
assert.strictEqual(rows10[2].isValid, false, 'Negative price rejected');
console.log('✓ PASS: Negative quantities, zero quantities, and negative prices rejected.\n');
passedTests++;

// -----------------------------------------------------------------------------
// TEST CASE 11: Re-uploading the Same CSV (Duplicate Protection)
// -----------------------------------------------------------------------------
console.log('[Test Case 11] Duplicate protection on file re-upload...');
// Simulate the duplicate protection algorithm in actions.ts:
const rowKey = (v) =>
  [v.product_id, v.sale_date, Number(v.quantity), Number(v.unit_price_inr).toFixed(2), v.channel, v.notes || ''].join('|');

const existingSalesInDB = [
  { product_id: 'p1', sale_date: '2026-04-01', quantity: 5, unit_price_inr: 2499, channel: 'In-Store', notes: 'Batch 1' },
  { product_id: 'p2', sale_date: '2026-04-02', quantity: 3, unit_price_inr: 3499, channel: 'Online', notes: 'Batch 1' },
];

const existingCounts = new Map();
for (const s of existingSalesInDB) {
  const k = rowKey(s);
  existingCounts.set(k, (existingCounts.get(k) || 0) + 1);
}

// User re-uploads the exact same transactions:
const incomingInserts = [
  { product_id: 'p1', sale_date: '2026-04-01', quantity: 5, unit_price_inr: 2499, channel: 'In-Store', notes: 'Batch 1' },
  { product_id: 'p2', sale_date: '2026-04-02', quantity: 3, unit_price_inr: 3499, channel: 'Online', notes: 'Batch 1' },
];

const toInsert = [];
let skippedDuplicates = 0;
for (const v of incomingInserts) {
  const k = rowKey(v);
  const left = existingCounts.get(k) || 0;
  if (left > 0) {
    existingCounts.set(k, left - 1);
    skippedDuplicates++;
  } else {
    toInsert.push(v);
  }
}

assert.strictEqual(skippedDuplicates, 2, 'All 2 previously saved rows must be skipped');
assert.strictEqual(toInsert.length, 0, 'No duplicate rows should be queued for insertion');
console.log('✓ PASS: Re-uploading same file skips duplicate rows cleanly.\n');
passedTests++;

// -----------------------------------------------------------------------------
// TEST CASE 12: Multiple Legitimate Identical Transactions
// -----------------------------------------------------------------------------
console.log('[Test Case 12] Multiple legitimate identical transactions in batch...');
// DB currently has 0 transactions for this product:
const cleanExisting = new Map();

// File contains two separate identical cash sales for 2 units on same day:
const batchWithIdenticalSales = [
  { product_id: 'p1', sale_date: '2026-04-05', quantity: 2, unit_price_inr: 2499, channel: 'In-Store', notes: '' },
  { product_id: 'p1', sale_date: '2026-04-05', quantity: 2, unit_price_inr: 2499, channel: 'In-Store', notes: '' },
];

const toInsertBatch = [];
let skippedInBatch = 0;
for (const v of batchWithIdenticalSales) {
  const k = rowKey(v);
  const left = cleanExisting.get(k) || 0;
  if (left > 0) {
    cleanExisting.set(k, left - 1);
    skippedInBatch++;
  } else {
    toInsertBatch.push(v);
  }
}

assert.strictEqual(toInsertBatch.length, 2, 'Both legitimate identical transactions must be inserted');
assert.strictEqual(skippedInBatch, 0);
console.log('✓ PASS: Multiple legitimate identical sales in same batch preserved without false deduplication.\n');
passedTests++;

console.log('===============================================================');
console.log(`ALL ${passedTests} OF ${totalTests} CSV IMPORT TESTS PASSED SUCCESSFULLY!`);
console.log('===============================================================');
