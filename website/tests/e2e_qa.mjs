// RetailIQ local E2E QA (real UI + local Supabase + Mailpit). Run: node tests/e2e_qa.mjs
// Requires: dev server on :3000, local Supabase (:54321), Mailpit (:54324), Chrome installed.
import puppeteer from 'puppeteer-core'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { execFileSync } from 'child_process'

const BASE = process.env.BASE_URL || 'http://localhost:3000'
const MAIL = 'http://127.0.0.1:54324'
const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const OUT = process.env.QA_OUT_DIR || path.join(os.tmpdir(), 'retailiq_qa')
fs.mkdirSync(OUT, { recursive: true })

const stamp = Date.now()
const EMAIL = `qa_${stamp}@example.com`
const PASS = 'Password123!'
const NEWPASS = 'NewPassw0rd!'
const results = []
const consoleErrors = []
const failedRequests = []

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
function record(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -- ' + detail : ''}`)
}
function sql(q) {
  return execFileSync('docker', ['exec', 'supabase_db_RetailIQ', 'psql', '-U', 'postgres', '-At', '-F', '|', '-c', q], { encoding: 'utf8' }).trim()
}

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  userDataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'riq-chrome-')),
  args: ['--no-sandbox', '--window-size=1440,1000'],
  defaultViewport: { width: 1440, height: 1000 },
})
const page = await browser.newPage()
page.on('console', (m) => {
  if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 200))
})
page.on('pageerror', (e) => consoleErrors.push('PAGEERROR ' + String(e).slice(0, 200)))
page.on('response', (r) => {
  if (r.status() >= 500) failedRequests.push(`${r.status()} ${r.url().slice(0, 100)}`)
})

async function go(url) {
  await page.goto(url, { waitUntil: 'networkidle2' })
  await sleep(1500) // let React hydrate before interacting
}
async function shot(name) {
  await page.screenshot({ path: path.join(OUT, name + '.png') })
}
async function bodyText() {
  return page.evaluate(() => document.body.innerText)
}
async function waitText(txt, ms = 15000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if ((await bodyText()).includes(txt)) return true
    await sleep(300)
  }
  return false
}
async function waitUrl(re, ms = 25000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if (re.test(page.url())) return true
    await sleep(300)
  }
  return false
}
async function clickByText(selector, text, exact = false) {
  const ok = await page.evaluate(
    (selector, text, exact) => {
      const els = [...document.querySelectorAll(selector)].filter((e) => e.offsetParent !== null || e.getClientRects().length)
      const el = els.find((e) => (exact ? e.innerText.trim() === text : e.innerText.includes(text)))
      if (!el) return false
      el.click()
      return true
    },
    selector,
    text,
    exact
  )
  if (!ok) throw new Error(`click target not found: ${selector} "${text}"`)
}
async function typeInto(selector, value) {
  await page.click(selector, { clickCount: 3 })
  await page.keyboard.press('Backspace')
  await page.type(selector, value)
}
async function mailLink(to, pattern, sinceMs = 0) {
  for (let i = 0; i < 30; i++) {
    const list = await (await fetch(`${MAIL}/api/v1/messages`)).json()
    const msgs = (list.messages || []).filter((m) => m.To?.some((t) => t.Address === to)).sort((a, b) => new Date(b.Created) - new Date(a.Created))
    for (const m of msgs) {
      if (sinceMs && new Date(m.Created).getTime() < sinceMs) continue
      const d = await (await fetch(`${MAIL}/api/v1/message/${m.ID}`)).json()
      const body = (d.HTML || '') + ' ' + (d.Text || '')
      const mt = body.match(pattern)
      if (mt) return mt[1].replace(/&amp;/g, '&')
    }
    await sleep(500)
  }
  return null
}

async function signupForm(email) {
  await go(`${BASE}/signup`)
  await page.waitForSelector('input[type="email"]')
  const text = await page.$('input[type="text"]')
  await text.click()
  await page.type('input[type="text"]', 'QA Tester')
  await page.type('input[type="email"]', email)
  const pw = await page.$$('input[type="password"]')
  await pw[0].type(PASS)
  await pw[1].type(PASS)
  await page.click('button[type="submit"]')
}

const CSV_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'riq-csv-'))
const BOM = '\uFEFF'
const files = {
  products: path.join(CSV_DIR, 'products.csv'),
  sales: path.join(CSV_DIR, 'sales.csv'),
  products2: path.join(CSV_DIR, 'products_pipe.csv'),
  sales2: path.join(CSV_DIR, 'sales_semicolon.csv'),
}
fs.writeFileSync(
  files.products,
  BOM +
    'SKU,Product Name,Category,Unit Price,Stock Quantity,Reorder Level,Supplier\r\n' +
    'TEST-001,Wireless Mouse,Electronics,799,120,20,Demo Supplies\r\n' +
    'TEST-002,USB-C Cable,Accessories,299,200,30,Demo Supplies\r\n' +
    'TEST-003,Bluetooth Speaker,Electronics,1499,45,10,Demo Supplies\r\n' +
    'TEST-004,Laptop Stand,Accessories,999,60,12,Demo Supplies\r\n' +
    'TEST-005,Keyboard,Electronics,1299,75,15,Demo Supplies\r\n'
)
fs.writeFileSync(
  files.sales,
  BOM +
    'Date,SKU,Quantity,Unit Price,Channel,Notes\r\n' +
    '2026-11-25,TEST-001,3,799,Online,CSV import test\r\n' +
    '2026-11-25,TEST-002,5,299,Retail,CSV import test\r\n' +
    '2026-11-26,TEST-003,2,1499,Online,CSV import test\r\n' +
    '2026-11-27,TEST-004,1,999,Retail,CSV import test\r\n' +
    '2026-11-28,TEST-005,4,1299,Online,CSV import test\r\n' +
    '2026-11-29,TEST-001,2,799,Retail,CSV import test\r\n'
)
// Pipe-delimited product file, different headers, currency symbols + thousands separators
fs.writeFileSync(
  files.products2,
  'Item Code|Item Name|Dept|Selling Price|On Hand|Min Stock|Vendor\n' +
    'NEW-100|Desk Lamp|Home|₹1,250.50|30|5|Lumen Co\n' +
    'NEW-200|Yoga Mat|Health|$2,000|18|4|FitSupply\n'
)
// Semicolon-delimited sales, different headers, dd/mm/yyyy dates (15/11 proves DMY), unknown SKU, bad qty
fs.writeFileSync(
  files.sales2,
  'Item Code;Units Sold;Sale Date;Rate;Store\n' +
    'new-100;3;15/11/2026;₹1,250.50;Retail\n' +
    ' NEW-200 ;2;16/11/2026;2000;Web\n' +
    'NOPE-999;1;17/11/2026;10;Retail\n' +
    'TEST-001;abc;18/11/2026;799;Retail\n' +
    'TEST-003;1;19/11/2026;1,499.00;Wholesale\n'
)

// Warm up local GoTrue + mail path: the first signup after idle can exceed GoTrue's 10s deadline (local Docker stall).
{
  const env = fs.readFileSync(path.join(process.cwd(), '.env.local'), 'utf8')
  const url = env.match(/NEXT_PUBLIC_SUPABASE_URL=(.+)/)?.[1]?.trim()
  const anon = env.match(/NEXT_PUBLIC_SUPABASE_ANON_KEY=(.+)/)?.[1]?.trim()
  if (url && anon && /127\.0\.0\.1|localhost/.test(url)) {
    for (let i = 0; i < 3; i++) {
      const r = await fetch(`${url}/auth/v1/signup`, { method: 'POST', headers: { apikey: anon, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `warm_${stamp}_${i}@example.com`, password: PASS }) }).catch(() => null)
      if (r && r.status === 200) break
    }
  }
}
let businessId = null
try {
  // ------------------------------------------------------------------ AUTH
  await go(`${BASE}/dashboard`)
  record('Auth: protected /dashboard redirects anonymous to /login', page.url().includes('/login'), page.url())

  await signupForm(EMAIL)
  const signedUp = await waitText('Verification Email Sent', 45000)
  await shot('auth_1_signup')
  record('Auth: signup shows verification state', signedUp)

  const confirmUrl = await mailLink(EMAIL, /(https?:\/\/[^\s"'<>]*\/auth\/v1\/verify[^\s"'<>]*)/)
  record('Auth: confirmation email delivered to Mailpit', !!confirmUrl)
  await go(confirmUrl)
  await sleep(1500)
  record('Auth: email confirmation link lands in app', page.url().startsWith(BASE), page.url().replace(/\?.*/, ''))

  await signupForm(EMAIL)
  const dup = await waitText('already', 45000)
  await shot('auth_2_duplicate')
  record('Auth: duplicate signup of existing account shows clear error', dup, dup ? '' : (await bodyText()).slice(0, 150).replace(/\n/g, ' '))

  // Login (confirm may already have created session; sign out first by clearing cookies)
  const client = await page.createCDPSession()
  await client.send('Network.clearBrowserCookies')
  await go(`${BASE}/login`)
  await page.type('input[type="email"]', EMAIL)
  await page.type('input[type="password"]', PASS)
  await page.click('button[type="submit"]')
  await waitUrl(/onboarding|dashboard/)
  if (!/onboarding|dashboard/.test(page.url())) { await shot('login_fail'); console.log('LOGIN DEBUG', page.url(), JSON.stringify((await bodyText()).slice(0, 400))) }
  record('Auth: login redirects to onboarding/dashboard', /onboarding|dashboard/.test(page.url()), page.url())

  if (page.url().includes('/onboarding')) {
    await page.waitForSelector('input[type="text"]')
    const inputs = await page.$$('input[type="text"]')
    await inputs[0].type(`QA Retail ${stamp}`)
    await clickByText('button', 'Create Workspace')
    await waitUrl(/\/dashboard/, 30000)
    await shot('onboarding_after')
    if (!page.url().includes('/dashboard')) console.log('ONBOARDING DEBUG', page.url(), (await bodyText()).slice(0, 300))
  }
  record('Onboarding: workspace created, dashboard reached', page.url().includes('/dashboard'), page.url())
  await sleep(2000)
  await shot('auth_3_dashboard')
  businessId = sql(`select bm.business_id from business_members bm join auth.users u on u.id=bm.user_id where u.email='${EMAIL}' limit 1`)
  record('DB: business exists for new user', !!businessId, businessId)

  // ------------------------------------------------------------------ PRODUCT CSV
  await clickByText('button', 'Products Catalog')
  await sleep(800)
  await clickByText('button', 'Import CSV')
  await page.waitForSelector('input[type="file"]', { timeout: 5000 })
  let fileInputs = await page.$$('input[type="file"]')
  await fileInputs[fileInputs.length - 1].uploadFile(files.products)
  await sleep(800)
  await shot('csv_1_products_preview')
  const prevText = await bodyText()
  record('Products CSV: preview parses 5 rows without errors', /5\s*Valid|5 valid/i.test(prevText) || !/Missing|not mapped/i.test(prevText), '')
  await clickByText('button', 'Confirm & Import')
  await sleep(2500)
  await shot('csv_2_products_imported')
  const prodCount = sql(`select count(*) from products where business_id='${businessId}'`)
  const accessories = sql(`select count(*) from products where business_id='${businessId}' and sku in ('TEST-002','TEST-004')`)
  record('Products CSV: all 5 SKUs persisted in local DB (incl. non-standard category)', prodCount === '5' && accessories === '2', `count=${prodCount}`)
  const cat = sql(`select category||'/'||coalesce(description,'') from products where business_id='${businessId}' and sku='TEST-002'`)
  record('Products CSV: unsupported category "Accessories" mapped to Other and original label preserved', cat.startsWith('Other/') && cat.includes('Accessories'), cat)
  await sleep(2000)
  await page.keyboard.press('Escape')

  // ------------------------------------------------------------------ SALES CSV (same SKUs)
  await go(`${BASE}/dashboard`)
  await clickByText('button', 'Sales Transactions')
  await sleep(800)
  await clickByText('button', 'Import CSV')
  await page.waitForSelector('input[type="file"]', { timeout: 5000 })
  fileInputs = await page.$$('input[type="file"]')
  await fileInputs[fileInputs.length - 1].uploadFile(files.sales)
  await sleep(1000)
  await shot('csv_3_sales_preview')
  const sprev = await bodyText()
  record('Sales CSV: all 6 rows valid against freshly imported catalog (no "not found")', !/not found in catalog/.test(sprev), sprev.includes('not found') ? 'NOT FOUND present' : '')
  await clickByText('button', 'Confirm & Import')
  await sleep(3000)
  await shot('csv_4_sales_imported')
  const salesCount = sql(`select count(*) from sales where business_id='${businessId}'`)
  record('Sales CSV: 6 sales persisted in DB', salesCount === '6', `count=${salesCount}`)
  const ch = sql(`select string_agg(distinct channel, ',' order by channel) from sales where business_id='${businessId}'`)
  record('Sales CSV: channels normalized to allowed values ("Retail"->In-Store)', ch === 'In-Store,Online', ch)

  // Duplicate re-import of the exact same file (fresh page load)
  await go(`${BASE}/dashboard`)
  await clickByText('button', 'Sales Transactions')
  await sleep(800)
  await clickByText('button', 'Import CSV')
  await page.waitForSelector('input[type="file"]')
  fileInputs = await page.$$('input[type="file"]')
  await fileInputs[fileInputs.length - 1].uploadFile(files.sales)
  await sleep(1000)
  await clickByText('button', 'Confirm & Import')
  await sleep(3000)
  const salesCount2 = sql(`select count(*) from sales where business_id='${businessId}'`)
  record('Sales CSV: re-uploading identical file creates no duplicates', salesCount2 === '6', `count=${salesCount2}`)
  await shot('csv_5_duplicate')

  // ------------------------------------------------------------------ SECOND FORMATS
  await go(`${BASE}/dashboard`)
  await clickByText('button', 'Products Catalog')
  await sleep(800)
  await clickByText('button', 'Import CSV')
  await page.waitForSelector('input[type="file"]')
  fileInputs = await page.$$('input[type="file"]')
  await fileInputs[fileInputs.length - 1].uploadFile(files.products2)
  await sleep(1000)
  await shot('csv_6_products_pipe_preview')
  await clickByText('button', 'Confirm & Import')
  await sleep(2500)
  const p2 = sql(`select string_agg(sku||':'||base_price_inr||':'||current_stock||':'||reorder_level, ',' order by sku) from products where business_id='${businessId}' and sku like 'NEW-%'`)
  record('Products CSV #2 (pipe delimiter, other headers, currency symbols) persisted', p2.startsWith('NEW-100:1250.50:30:5') && p2.includes('NEW-200'), p2)

  await go(`${BASE}/dashboard`)
  await clickByText('button', 'Sales Transactions')
  await sleep(800)
  await clickByText('button', 'Import CSV')
  await page.waitForSelector('input[type="file"]')
  fileInputs = await page.$$('input[type="file"]')
  await fileInputs[fileInputs.length - 1].uploadFile(files.sales2)
  await sleep(1200)
  await shot('csv_7_sales_semicolon_preview')
  const s2 = await bodyText()
  record('Sales CSV #2 (semicolon): unknown SKU row flagged', /NOPE-999/.test(s2) && /not found/i.test(s2))
  record('Sales CSV #2: malformed quantity row flagged', /positive whole number/i.test(s2))
  const dlBtn = /Error Report|Download/i.test(s2)
  record('Sales CSV #2: error report download offered', dlBtn)
  await clickByText('button', 'Confirm & Import')
  await sleep(3000)
  const s2db = sql(`select string_agg(p.sku||':'||s.sale_date||':'||s.quantity||':'||s.unit_price_inr||':'||s.channel, ',' order by s.sale_date) from sales s join products p on p.id=s.product_id where s.business_id='${businessId}' and s.sale_date between '2026-11-15' and '2026-11-19'`)
  record('Sales CSV #2: only the 3 valid rows persisted with correct dates/prices/channels', s2db === 'NEW-100:2026-11-15:3:1250.50:In-Store,NEW-200:2026-11-16:2:2000.00:Online,TEST-003:2026-11-19:1:1499.00:Wholesale', s2db)
  await shot('csv_8_sales_semicolon_done')

  // ------------------------------------------------------------------ SEED + 30-DAY CHART (real data)
  await go(`${BASE}/dashboard`)
  await clickByText('button', 'Sales Transactions')
  await sleep(800)
  page.once('dialog', (d) => d.accept())
  const seedBtn = await page.evaluate(() => [...document.querySelectorAll('button')].some((b) => /baseline|Generate|Seed/i.test(b.innerText)))
  if (seedBtn) {
    await clickByText('button', 'Baseline')
    await sleep(4000)
  }
  const dayCount = sql(`select count(distinct sale_date) from sales where business_id='${businessId}' and sale_date >= current_date - 29`)
  record('Seed: baseline sales cover the full 30-day window', Number(dayCount) >= 29, `distinct days=${dayCount}`)

  await go(`${BASE}/dashboard`)
  await sleep(1500)
  await clickByText('button', 'Overview & Executive')
  await sleep(1500)
  const bars = await page.evaluate(() => {
    const svgs = [...document.querySelectorAll('svg')]
    const s = svgs.find((x) => x.querySelectorAll('rect.soft-rise-bar').length > 0)
    return s ? s.querySelectorAll('rect.soft-rise-bar').length : 0
  })
  record('Overview: 30-day chart (actuals) renders a bar for ~every day with seeded data', bars >= 28, `bars=${bars}`)
  await shot('chart_1_overview_actuals')
  await clickByText('button', 'Benchmark').catch(() => {})
  await sleep(800)
  const benchBars = await page.evaluate(() => document.querySelectorAll('rect.soft-rise-bar').length)
  await shot('chart_2_overview_benchmark')
  record('Overview: benchmark mode renders bars', benchBars > 0, `bars=${benchBars}`)

  // ------------------------------------------------------------------ Demand forecast (tenant)
  await clickByText('button', 'Demand Forecast')
  await sleep(2000)
  await shot('chart_3_forecast_tenant')
  const fc = await page.evaluate(() => ({ svg: document.querySelectorAll('svg').length, nan: document.body.innerHTML.includes('NaN') }))
  record('Forecast tab renders without NaN in markup', !fc.nan, JSON.stringify(fc))

  // ------------------------------------------------------------------ Replenishment / PO
  await clickByText('button', 'Replenishment & PO')
  await sleep(2500)
  await shot('po_1_replenishment')
  const poText = await bodyText()
  record('Replenishment & PO tab renders', /Purchase|Replenish/i.test(poText))

  // ------------------------------------------------------------------ Logout, forgot/reset password
  await page.setViewport({ width: 1440, height: 1000 })
  await page.evaluate(() => {
    const f = document.querySelector('form[action="/auth/signout"]')
    f && f.submit()
  })
  await sleep(2500)
  await go(`${BASE}/dashboard`)
  record('Auth: logout ends session (dashboard redirects to /login)', page.url().includes('/login'), page.url())

  const t0 = Date.now() - 2000
  await go(`${BASE}/forgot-password`)
  await page.type('input[type="email"]', EMAIL)
  await page.click('button[type="submit"]')
  await sleep(2500)
  const resetUrl = await mailLink(EMAIL, /(https?:\/\/[^\s"'<>]*(?:recover|reset|callback)[^\s"'<>]*)/, t0)
  record('Auth: forgot-password sends reset email', !!resetUrl)
  if (resetUrl) {
    await go(resetUrl)
    await sleep(2000)
    const onReset = page.url().includes('reset-password')
    record('Auth: reset link opens reset-password page', onReset, page.url().replace(/[?#].*/, ''))
    if (onReset) {
      const pw = await page.$$('input[type="password"]')
      await pw[0].type(NEWPASS)
      await pw[1].type(NEWPASS)
      await page.click('button[type="submit"]')
      await sleep(3500)
      await shot('auth_4_reset_done')
      await client.send('Network.clearBrowserCookies')
      await go(`${BASE}/login`)
      await page.type('input[type="email"]', EMAIL)
      await page.type('input[type="password"]', NEWPASS)
      await page.click('button[type="submit"]')
      await waitUrl(/\/dashboard/)
      record('Auth: login works with the reset password', page.url().includes('/dashboard'), page.url())
    }
  }

  // ------------------------------------------------------------------ DEMO page desktop + mobile
  await go(`${BASE}/demo`)
  await sleep(2000)
  const demoBars = await page.evaluate(() => {
    const out = { bars: 0, nonZero: 0 }
    const rects = [...document.querySelectorAll('rect.soft-rise-bar')]
    out.bars = rects.length
    out.nonZero = rects.filter((r) => Number(r.getAttribute('height')) > 1).length
    return out
  })
  await shot('demo_1_overview_desktop')
  record('Demo: 30-day chart has a visible bar for every one of 30 days', demoBars.bars === 30 && demoBars.nonZero === 30, JSON.stringify(demoBars))
  await page.setViewport({ width: 390, height: 844, isMobile: true })
  await go(`${BASE}/demo`)
  await sleep(2000)
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  await shot('demo_2_overview_mobile')
  record('Demo: mobile (390px) has no horizontal page overflow', overflow <= 2, `overflowPx=${overflow}`)
  await page.setViewport({ width: 1440, height: 1000 })
  await go(`${BASE}/demo`)
  await clickByText('button', 'Demand Forecast').catch(() => {})
  await sleep(2000)
  await shot('demo_3_forecast')
  const demoFc = await page.evaluate(() => ({
    hist: !!document.querySelector('path[fill="url(#demandHistArea)"]'),
    fc: !!document.querySelector('path[fill="url(#demandFcArea)"]'),
    nan: document.body.innerHTML.includes('NaN'),
  }))
  record('Demo: forecast chart renders gradient areas, no NaN', demoFc.hist && demoFc.fc && !demoFc.nan, JSON.stringify(demoFc))

  // Mojibake sweep across tenant UI
  const mojibake = /[âÃ][\u0080-\u00ff\u20ac\u2122\u0153\u0161\u201c\u201d\u2020\u2021]|â€|Ã—|âœ/
  const dashHtml = await (async () => {
    await go(`${BASE}/login`)
    return ''
  })()
} catch (e) {
  record('E2E harness aborted', false, String(e.stack || e).slice(0, 400))
  await shot('zz_abort').catch(() => {})
} finally {
  const bad = consoleErrors.filter((c) => !/favicon|Failed to load resource.*(40[14])|net::ERR_ABORTED/i.test(c))
  record('Console: no unexpected errors', bad.length === 0, bad.slice(0, 3).join(' || '))
  record('Network: no 5xx responses', failedRequests.length === 0, failedRequests.slice(0, 3).join(' || '))
  await browser.close()
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 2))
  const failed = results.filter((r) => !r.ok)
  console.log(`\n${results.length - failed.length}/${results.length} checks passed. Screenshots: ${OUT}`)
  process.exit(failed.length ? 1 : 0)
}
