import fs from 'fs';
import { execSync } from 'child_process';

console.log("=== RETAILIQ CLAUDE HANDOVER AUDIT SCRIPT ===");

// 1. Encoding check in SalesManagementTab.tsx
const salesTab = fs.readFileSync('website/app/dashboard/components/SalesManagementTab.tsx', 'utf8');
const mojibakePatterns = [
  /â[€\x80-\x9f]/,
  /Ã[±©®¼½¾]/,
  /â€”/,
  /â€“/,
  /â€™/,
  /â€œ/,
  /â€/,
  /Ã©/,
  /Ã/,
  /\uFFFD/, // Replacement character
];

console.log("\n--- A. ENCODING REPAIR AUDIT ---");
let foundMojibake = false;
mojibakePatterns.forEach(pattern => {
  const matches = salesTab.match(new RegExp(pattern.source, 'g'));
  if (matches) {
    foundMojibake = true;
    console.log(`Found pattern ${pattern}: ${matches.length} occurrences`);
  }
});
if (!foundMojibake) {
  console.log("No obvious mojibake patterns detected in SalesManagementTab.tsx");
}

// Check for specific currency symbols or characters
console.log("Checking currency symbols in SalesManagementTab.tsx:");
const inrMatches = salesTab.match(/₹/g);
const eurMatches = salesTab.match(/€/g);
console.log(`INR symbols (₹): ${inrMatches ? inrMatches.length : 0}`);
console.log(`EUR symbols (€): ${eurMatches ? eurMatches.length : 0}`);

// Also check syntax error TS1005 in SalesManagementTab.tsx
console.log("\nChecking syntax / brace imbalance in SalesManagementTab.tsx:");
const salesLines = salesTab.split('\n');
let depth = 0;
let lastBalanced = 0;
for (let i = 0; i < salesLines.length; i++) {
  const line = salesLines[i];
  for (const c of line) {
    if (c === '{') depth++;
    if (c === '}') depth--;
  }
  if (depth === 0) lastBalanced = i + 1;
}
console.log(`Total lines: ${salesLines.length}, final depth: ${depth}, last line where depth was 0: ${lastBalanced}`);

// 2. Actions.ts audit (Category, normalizeSalesChannel, duplicate imports)
console.log("\n--- B. SALES CSV IMPORT & CATEGORY AUDIT ---");
const actions = fs.readFileSync('website/app/dashboard/actions.ts', 'utf8');
console.log("actions.ts references normalizeSalesChannel:", actions.includes('normalizeSalesChannel'));
console.log("actions.ts references normalizeProductCategory:", actions.includes('normalizeProductCategory'));
console.log("actions.ts references Accessories:", actions.includes('Accessories'));
console.log("actions.ts references idempotent_replay:", actions.includes('idempotent_replay'));

// Check csv-import.ts
console.log("\n--- D. CSV FLEXIBILITY AUDIT (website/lib/csv-import.ts) ---");
if (fs.existsSync('website/lib/csv-import.ts')) {
  const csvImport = fs.readFileSync('website/lib/csv-import.ts', 'utf8');
  console.log("csv-import.ts size:", csvImport.length, "bytes");
  console.log("Has fuzzy match:", csvImport.includes('fuzzy') || csvImport.includes('levenshtein') || csvImport.includes('includes'));
  console.log("Has date ambiguity detection:", csvImport.includes('ambiguous') || csvImport.includes('Ambiguous') || csvImport.includes('DD/MM'));
  console.log("Has normalizeProductCategory:", csvImport.includes('normalizeProductCategory'));
  console.log("Has normalizeSalesChannel:", csvImport.includes('normalizeSalesChannel'));
} else {
  console.log("website/lib/csv-import.ts does NOT exist!");
}

// Check dates.ts
if (fs.existsSync('website/lib/dates.ts')) {
  const datesTs = fs.readFileSync('website/lib/dates.ts', 'utf8');
  console.log("website/lib/dates.ts exists, size:", datesTs.length, "bytes");
} else {
  console.log("website/lib/dates.ts does NOT exist");
}

// 3. 30-day sales chart audit
console.log("\n--- C. 30-DAY SALES CHART AUDIT ---");
const overview = fs.readFileSync('website/app/dashboard/components/OverviewRedesign.tsx', 'utf8');
console.log("OverviewRedesign.tsx references clientToday or local date:", overview.includes('clientToday') || overview.includes('localDate') || overview.includes('formatLocalDate'));
console.log("actions.ts seedDemoSalesAction has clientToday:", actions.includes('clientToday'));
console.log("actions.ts seedDemoSalesAction 30-day loop:", actions.includes('dayOffset = 29'));

const demoPage = fs.readFileSync('website/app/demo/page.tsx', 'utf8');
console.log("demo/page.tsx HISTORICAL_SALES_TREND length or 30-day generation:", demoPage.includes('HISTORICAL_SALES_TREND'));
const matches30d = demoPage.match(/Day \d+/g);
console.log("demo/page.tsx Day count:", matches30d ? matches30d.length : 0);

// 4. Duplicate import audit
console.log("\n--- E. DUPLICATE SALES IMPORT AUDIT ---");
console.log("actions.ts duplicate detection method:");
const hasContentHash = actions.includes('contentHash') || actions.includes('content_hash') || actions.includes('hash');
const hasSkipDuplicateRows = actions.includes('existingSeeded') || actions.includes('skip') || actions.includes('existing_sales');
console.log("Has content hash:", hasContentHash);
console.log("Has duplicate row skipping / check:", hasSkipDuplicateRows);

// 5. E2E test audit
console.log("\n--- F. E2E TEST AUDIT (website/tests/e2e_qa.mjs) ---");
if (fs.existsSync('website/tests/e2e_qa.mjs')) {
  const e2e = fs.readFileSync('website/tests/e2e_qa.mjs', 'utf8');
  const e2eLines = e2e.split('\n');
  console.log("website/tests/e2e_qa.mjs exists. Line count:", e2eLines.length);
  console.log("Contains Puppeteer:", e2e.includes('puppeteer'));
  console.log("Contains dupPageText:", e2e.includes('dupPageText'));
  console.log("Contains warm-up/timeout:", e2e.includes('warm') || e2e.includes('timeout') || e2e.includes('retry'));
} else {
  console.log("website/tests/e2e_qa.mjs does NOT exist");
}

console.log("\nAudit script complete.");
