import { isSafeInternalRedirect, sanitizeCSVCell, parseCSVLine, getTrustedCanonicalOrigin } from '../lib/security'
import assert from 'assert'

console.log('--- RUNNING FRONTEND SECURITY UNIT TESTS ---')

// ==========================================
// 1. Safe Internal Redirect Validation (CWE-601)
// ==========================================
console.log('\n[Test 1] Testing isSafeInternalRedirect...')

const safePaths = [
  '/dashboard',
  '/onboarding',
  '/invite/accept?token=abc123xyz',
  '/settings#profile',
  '/products/view?category=electronics&sort=asc',
  '/dashboard/sales?from=2026-01-01&to=2026-11-24',
]

for (const path of safePaths) {
  assert.strictEqual(
    isSafeInternalRedirect(path),
    true,
    `Expected safe path to pass: "${path}"`
  )
}

const maliciousPaths = [
  'https://evil.com',
  'http://evil.com',
  '//evil.com',
  '//evil.com/dashboard',
  '//attacker.com/steal-session',
  '/\\evil.com',
  '/\\evil.com/path',
  'javascript:alert(document.cookie)',
  'data:text/html,<script>alert(1)</script>',
  'vbscript:msgbox(1)',
  '/dashboard\r\nSet-Cookie: session=evil',
  '/dashboard\nEvil-Header: 1',
  '/dashboard\t/evil',
  'https://example.com/login',
  'ftp://fileserver/malicious',
  '',
  '   ',
  null as any,
  undefined as any,
]

for (const path of maliciousPaths) {
  assert.strictEqual(
    isSafeInternalRedirect(path),
    false,
    `Expected malicious/invalid path to fail: "${path}"`
  )
}
console.log('✓ All 25 safe/unsafe redirect cases passed!')

// ==========================================
// 2. CSV Formula Injection Sanitization (CWE-1236)
// ==========================================
console.log('\n[Test 2] Testing sanitizeCSVCell...')

const formulaPayloads = [
  '=cmd|\' /C calc\'!A0',
  '=1+1',
  '@SUM(1,2)',
  '+cmd|/C calc',
  '\tmaliciousTab',
  '\rmaliciousCR',
  '=-2+3',
  '==cmd()',
  '++plus',
  '--minus',
]

for (const payload of formulaPayloads) {
  const sanitized = sanitizeCSVCell(payload)
  assert.ok(
    sanitized.startsWith(`"'`) || sanitized.startsWith(`'`),
    `Payload was not sanitized with leading apostrophe: "${payload}" -> "${sanitized}"`
  )
}

// Pure numbers must NOT be sanitized with leading apostrophe
const pureNumbers = [100, -42, 0, 3.14159, '100', '-42', '0', '3.14159', '+100']
for (const num of pureNumbers) {
  const sanitized = sanitizeCSVCell(num)
  assert.ok(
    !sanitized.includes(`'`),
    `Pure number should not have leading apostrophe: "${num}" -> "${sanitized}"`
  )
}

// Escaping and quoting
const quoteCheck = sanitizeCSVCell('Item with "quotes"')
assert.strictEqual(quoteCheck, '"Item with ""quotes"""')

const commaCheck = sanitizeCSVCell('Item, with comma')
assert.strictEqual(commaCheck, '"Item, with comma"')

assert.strictEqual(sanitizeCSVCell(null), '""')
assert.strictEqual(sanitizeCSVCell(undefined), '""')
console.log('✓ All 20 formula injection and escaping checks passed!')

// ==========================================
// 3. RFC 4180 CSV Parsing
// ==========================================
console.log('\n[Test 3] Testing parseCSVLine...')

// Standard line
const line1 = 'Product A,2026-11-24,10,250'
assert.deepStrictEqual(parseCSVLine(line1), ['Product A', '2026-11-24', '10', '250'])

// Quoted field with embedded comma
const line2 = '"Wireless Mouse, Black",2026-11-24,5,100'
assert.deepStrictEqual(parseCSVLine(line2), [
  'Wireless Mouse, Black',
  '2026-11-24',
  '5',
  '100',
])

// Escaped quotes within quotes
const line3 = '"Noise ""ANC"" Pro",2026-11-24,3,1500'
assert.deepStrictEqual(parseCSVLine(line3), [
  'Noise "ANC" Pro',
  '2026-11-24',
  '3',
  '1500',
])

// Line with empty fields and spaces
const line4 = 'Item 1,  , 20  , "Special, item with ""quote"""'
assert.deepStrictEqual(parseCSVLine(line4), [
  'Item 1',
  '',
  '20',
  'Special, item with "quote"',
])
console.log('✓ All RFC 4180 CSV parsing checks passed!')

// ==========================================
// 4. getTrustedCanonicalOrigin Host Resolution
// ==========================================
console.log('\n[Test 4] Testing getTrustedCanonicalOrigin...')

// Test A: Configured via NEXT_PUBLIC_SITE_URL
process.env.NEXT_PUBLIC_SITE_URL = 'https://retailiq.app'
const mockReq1: any = {
  nextUrl: {
    hostname: 'evil-spoofed-attacker.com',
    port: '',
    protocol: 'https:',
  },
}
assert.strictEqual(
  getTrustedCanonicalOrigin(mockReq1),
  'https://retailiq.app',
  'Should use configured NEXT_PUBLIC_SITE_URL even if incoming hostname is spoofed'
)

// Test B: Localhost fallback
delete process.env.NEXT_PUBLIC_SITE_URL
delete process.env.APP_URL
delete process.env.SITE_URL

const mockReqLocal: any = {
  nextUrl: {
    hostname: '127.0.0.1',
    port: '3000',
    protocol: 'http:',
  },
}
assert.strictEqual(
  getTrustedCanonicalOrigin(mockReqLocal),
  'http://127.0.0.1:3000',
  'Should resolve local dev correctly'
)

const mockReqLocalhost: any = {
  nextUrl: {
    hostname: 'localhost',
    port: '',
    protocol: 'http:',
  },
}
assert.strictEqual(
  getTrustedCanonicalOrigin(mockReqLocalhost),
  'http://127.0.0.1:3000',
  'Should resolve localhost to 127.0.0.1:3000'
)

// Test C: Verified server request fallback (without x-forwarded-host)
const mockReqServer: any = {
  nextUrl: {
    hostname: 'app.retailiq.internal',
    port: '8080',
    protocol: 'https:',
  },
}
assert.strictEqual(
  getTrustedCanonicalOrigin(mockReqServer),
  'https://app.retailiq.internal:8080',
  'Should resolve server request URL'
)

console.log('✓ All canonical origin resolution checks passed!')

// ==========================================
// 5. Server-Side CSV 5,001 Row Limit Validation
// ==========================================
console.log('\n[Test 5] Testing server-side CSV row limit in importSalesCSVAction...')
const { importSalesCSVAction } = await import('../app/dashboard/actions')

// Create a payload of 5,001 items
const oversizedRows = new Array(5001).fill(null).map((_, i) => ({
  skuOrName: `SKU-${i}`,
  saleDate: '2026-11-24',
  quantity: 1,
  unitPriceINR: 100,
}))

const limitRes = await importSalesCSVAction('mock-biz-id', oversizedRows, false)
assert.strictEqual(limitRes.success, false, 'Expected 5,001 rows to be rejected')
assert.ok(
  limitRes.errors.some((e: string) => e.includes('exceeds the server limit of 5000 rows')),
  'Expected server row limit error message'
)
console.log('✓ Server-side 5,001 row limit rejection verified!')

// ==========================================
// 6. Production HSTS Configuration Validation
// ==========================================
console.log('\n[Test 6] Testing Next.js HSTS configuration...')
const nextConfigModule = await import('../next.config')
const nextConfig = nextConfigModule.default || nextConfigModule

// Production evaluation
;(process.env as any).NODE_ENV = 'production'
const prodHeadersList = typeof nextConfig.headers === 'function' ? await nextConfig.headers() : []
const prodWildcard = prodHeadersList.find((h: any) => h.source === '/(.*)')
const hstsHeader = prodWildcard?.headers?.find((h: any) => h.key === 'Strict-Transport-Security')

assert.ok(hstsHeader, 'Expected Strict-Transport-Security header in production')
assert.strictEqual(
  hstsHeader.value,
  'max-age=31536000',
  'Expected max-age=31536000 without unsafe preload or includeSubDomains'
)
assert.ok(
  !hstsHeader.value.includes('preload'),
  'HSTS must not include unsafe preload before domain verification'
)
assert.ok(
  !hstsHeader.value.includes('includeSubDomains'),
  'HSTS must not include unsafe includeSubDomains before domain verification'
)

// Development evaluation
;(process.env as any).NODE_ENV = 'development'
const devHeadersList = typeof nextConfig.headers === 'function' ? await nextConfig.headers() : []
const devWildcard = devHeadersList.find((h: any) => h.source === '/(.*)')
const devHsts = devWildcard?.headers?.find((h: any) => h.key === 'Strict-Transport-Security')
assert.strictEqual(devHsts, undefined, 'HSTS must NOT be set in local development')

console.log('✓ Production HSTS configuration verified!')

// ==========================================
// 7. Multiline Quoted RFC 4180 CSV Parsing
// ==========================================
console.log('\n[Test 7] Testing parseCSVText for multiline quoted fields (RFC 4180)...')
const { parseCSVText } = await import('../lib/security')

const multilineCSV = `sku,name,quantity,price,notes
SKU-001,"High End
Gaming Laptop",2,150000,"Includes free bag"
SKU-002,"Mechanical Keyboard,
RGB Backlit with ""Blue"" Switches",5,4500,"Special
Discount Applied"
SKU-003,Mouse,10,1200,Standard`

const parsedRows = parseCSVText(multilineCSV)
assert.strictEqual(parsedRows.length, 4, `Expected 4 total rows (1 header + 3 data), got ${parsedRows.length}`)

// Header
assert.deepStrictEqual(parsedRows[0], ['sku', 'name', 'quantity', 'price', 'notes'])

// Row 1 with embedded newline
assert.strictEqual(parsedRows[1][0], 'SKU-001')
assert.strictEqual(parsedRows[1][1], 'High End\nGaming Laptop')
assert.strictEqual(parsedRows[1][2], '2')
assert.strictEqual(parsedRows[1][3], '150000')

// Row 2 with embedded comma, newline, and escaped quotes
assert.strictEqual(parsedRows[2][0], 'SKU-002')
assert.strictEqual(parsedRows[2][1], 'Mechanical Keyboard,\nRGB Backlit with "Blue" Switches')
assert.strictEqual(parsedRows[2][2], '5')
assert.strictEqual(parsedRows[2][4], 'Special\nDiscount Applied')

// Row 3 standard
assert.deepStrictEqual(parsedRows[3], ['SKU-003', 'Mouse', '10', '1200', 'Standard'])
console.log('✓ Multiline quoted RFC 4180 CSV parsing verified!')

// ==========================================
// 8. Strict CSV Validation (Fractional Qty, Malformed Date, Invalid Price)
// ==========================================
console.log('\n[Test 8] Testing strict CSV validation via validateCSVRowInput...')
const { validateCSVRowInput } = await import('../lib/security')

// 8.1 Fractional quantity rejection
const fracRes1 = validateCSVRowInput({ skuOrName: 'SKU-001', saleDate: '2026-11-24', quantity: 5.5, unitPriceINR: 100 })
assert.strictEqual(fracRes1.valid, false)
assert.ok(fracRes1.error?.includes('positive whole integer'), 'Expected fractional number 5.5 to be rejected')

const fracRes2 = validateCSVRowInput({ skuOrName: 'SKU-001', saleDate: '2026-11-24', quantity: '10.75', unitPriceINR: 100 })
assert.strictEqual(fracRes2.valid, false)
assert.ok(fracRes2.error?.includes('positive whole integer'), 'Expected fractional string "10.75" to be rejected')

const zeroQtyRes = validateCSVRowInput({ skuOrName: 'SKU-001', saleDate: '2026-11-24', quantity: 0, unitPriceINR: 100 })
assert.strictEqual(zeroQtyRes.valid, false)

// 8.2 Malformed calendar date rejection
const badDateRes1 = validateCSVRowInput({ skuOrName: 'SKU-001', saleDate: '2026-99-99', quantity: 5, unitPriceINR: 100 })
assert.strictEqual(badDateRes1.valid, false)
assert.ok(badDateRes1.error?.includes('Invalid sale date') || badDateRes1.error?.includes('Invalid calendar date'))

const badDateRes2 = validateCSVRowInput({ skuOrName: 'SKU-001', saleDate: 'not-a-date', quantity: 5, unitPriceINR: 100 })
assert.strictEqual(badDateRes2.valid, false)

// Valid date accepted
const goodDateRes = validateCSVRowInput({ skuOrName: 'SKU-001', saleDate: '2026-11-24', quantity: 5, unitPriceINR: 100 })
assert.strictEqual(goodDateRes.valid, true)
assert.strictEqual(goodDateRes.saleDate, '2026-11-24')

// Omitted date defaults to today
const emptyDateRes = validateCSVRowInput({ skuOrName: 'SKU-001', saleDate: '', quantity: 5, unitPriceINR: 100 })
assert.strictEqual(emptyDateRes.valid, true)
assert.ok(emptyDateRes.saleDate?.match(/^\d{4}-\d{2}-\d{2}$/))

// 8.3 Explicit invalid negative price rejection
const negPriceRes = validateCSVRowInput({ skuOrName: 'SKU-001', saleDate: '2026-11-24', quantity: 5, unitPriceINR: -50.0 })
assert.strictEqual(negPriceRes.valid, false)
assert.ok(negPriceRes.error?.includes('Invalid unit price'))

const nanPriceRes = validateCSVRowInput({ skuOrName: 'SKU-001', saleDate: '2026-11-24', quantity: 5, unitPriceINR: 'invalid-price' })
assert.strictEqual(nanPriceRes.valid, false)
assert.ok(nanPriceRes.error?.includes('Invalid unit price'))

// Omitted price is accepted as undefined (allows defaulting to catalog base_price_inr)
const emptyPriceRes = validateCSVRowInput({ skuOrName: 'SKU-001', saleDate: '2026-11-24', quantity: 5 })
assert.strictEqual(emptyPriceRes.valid, true)
assert.strictEqual(emptyPriceRes.unitPriceINR, undefined)

console.log('✓ Strict CSV validation (fractional qty, malformed date, invalid price) verified!')

console.log('\n=== ALL FRONTEND & CONFIG SECURITY UNIT TESTS PASSED ===')

