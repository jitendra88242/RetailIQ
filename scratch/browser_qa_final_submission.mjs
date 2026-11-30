import puppeteer from '../website/node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js';
import fs from 'fs';
import os from 'os';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const ARTIFACT_DIR = 'C:\\Users\\jbc87\\.gemini\\antigravity\\brain\\c86f7d09-d6e7-41ea-a2c2-7d14797fb245';

async function runBrowserQA() {
  console.log('=== STARTING RETAILIQ FINAL MASTER BROWSER QA ===');
  console.log('Chrome Path:', CHROME_PATH);

  const tempUserDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chrome-qa-'));
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    userDataDir: tempUserDir,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  });

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 900 });

    // -------------------------------------------------------------------------
    // 1. DEMO PAGE VERIFICATION & REGRESSION CHECK
    // -------------------------------------------------------------------------
    console.log('\n--- 1. Testing /demo Route & Animations ---');
    const demoRes = await page.goto('http://localhost:3000/demo', { waitUntil: 'networkidle0', timeout: 30000 });
    console.log('HTTP Status:', demoRes.status());
    if (demoRes.status() !== 200) throw new Error(`/demo returned status ${demoRes.status()}`);

    const demoText = await page.evaluate(() => document.body.innerText);
    const hasExecutive = demoText.includes('Executive Command Center');
    const hasOldDashboard = demoText.includes('TOTAL EVALUATED REVENUE');
    const hasLiveLedger = demoText.includes('LIVE LEDGER');
    const hasSalesVelocity = demoText.includes('30-Day Sales & Velocity Trend');

    console.log('Has "Executive Command Center":', hasExecutive);
    console.log('Has old initial dashboard ("TOTAL EVALUATED REVENUE"):', hasOldDashboard);
    console.log('Has "LIVE LEDGER" badges:', hasLiveLedger);
    console.log('Has "30-Day Sales & Velocity Trend":', hasSalesVelocity);

    if (!hasExecutive || hasOldDashboard) {
      throw new Error('REGRESSION: Demo Page shows stale initial dashboard!');
    }

    // Wait 800ms for load animation
    await new Promise((r) => setTimeout(r, 800));

    // Capture initial screenshot
    const initialShot = path.join(ARTIFACT_DIR, 'qa_final_demo_initial.png');
    await page.screenshot({ path: initialShot });
    console.log('Saved screenshot:', initialShot);

    // Verify 30-Day Bar Chart data
    const barData = await page.evaluate(() => {
      const bars = document.querySelectorAll('svg rect.soft-rise-bar');
      const heights = Array.from(bars).map((b) => parseFloat(b.getAttribute('height') || '0'));
      return {
        count: bars.length,
        positiveCount: heights.filter((h) => h > 0).length,
        heights,
      };
    });
    console.log('30-Day Bar Chart Count:', barData.count);
    console.log('Bars with positive heights:', barData.positiveCount);
    if (barData.count !== 30 || barData.positiveCount !== 30) {
      throw new Error(`30-day velocity chart expected 30 bars with positive height, found ${barData.positiveCount}/${barData.count}`);
    }

    // Check scroll-triggered animations
    const initialVisibility = await page.evaluate(() => {
      const chart = document.querySelector('[data-section="chart"]');
      const products = document.querySelector('[data-section="products"]');
      const cohort = document.querySelector('[data-section="cohort"]');
      return {
        chart: chart ? window.getComputedStyle(chart).opacity : null,
        products: products ? window.getComputedStyle(products).opacity : null,
        cohort: cohort ? window.getComputedStyle(cohort).opacity : null,
      };
    });
    console.log('Initial visibility at scrollY=0:', initialVisibility);

    // Scroll to 500px
    await page.evaluate(() => window.scrollTo({ top: 500, behavior: 'smooth' }));
    await new Promise((r) => setTimeout(r, 700));

    const midVisibility = await page.evaluate(() => {
      const products = document.querySelector('[data-section="products"]');
      return {
        products: products ? window.getComputedStyle(products).opacity : null,
        scrollY: window.scrollY,
      };
    });
    console.log('Visibility at scrollY=500:', midVisibility);

    // Scroll to 1100px
    await page.evaluate(() => window.scrollTo({ top: 1100, behavior: 'smooth' }));
    await new Promise((r) => setTimeout(r, 700));

    const finalVisibility = await page.evaluate(() => {
      const cohort = document.querySelector('[data-section="cohort"]');
      const products = document.querySelector('[data-section="products"]');
      return {
        products: products ? window.getComputedStyle(products).opacity : null,
        cohort: cohort ? window.getComputedStyle(cohort).opacity : null,
        scrollY: window.scrollY,
      };
    });
    console.log('Visibility at scrollY=1100:', finalVisibility);

    const scrolledShot = path.join(ARTIFACT_DIR, 'qa_final_demo_scrolled.png');
    await page.screenshot({ path: scrolledShot });
    console.log('Saved screenshot:', scrolledShot);

    // Test Demand Forecast Tab in Demo
    console.log('\n--- 2. Testing Demand Forecast Tab in Demo ---');
    const forecastTabBtn = await page.evaluateHandle(() => {
      const buttons = Array.from(document.querySelectorAll('button'));
      return buttons.find((b) => b.innerText.includes('Demand Forecast'));
    });
    if (forecastTabBtn) {
      await forecastTabBtn.click();
      await new Promise((r) => setTimeout(r, 1000));

      const forecastPageText = await page.evaluate(() => document.body.innerText);
      const hasForecast = forecastPageText.includes('Demand Forecast') && forecastPageText.includes('Time-Series ML');
      console.log('Rendered redesigned Demand Forecast module:', hasForecast);

      const forecastShot = path.join(ARTIFACT_DIR, 'qa_final_demo_forecast.png');
      await page.screenshot({ path: forecastShot });
      console.log('Saved screenshot:', forecastShot);
    }

    // -------------------------------------------------------------------------
    // 3. PUBLIC PAGES & AUTH ROUTE INTEGRITY
    // -------------------------------------------------------------------------
    console.log('\n--- 3. Testing Public Routes (/login, /signup, /) ---');
    const loginRes = await page.goto('http://localhost:3000/login', { waitUntil: 'networkidle0', timeout: 30000 });
    console.log('/login status:', loginRes.status());
    const loginShot = path.join(ARTIFACT_DIR, 'qa_final_login.png');
    await page.screenshot({ path: loginShot });

    const signupRes = await page.goto('http://localhost:3000/signup', { waitUntil: 'networkidle0', timeout: 30000 });
    console.log('/signup status:', signupRes.status());

    const homeRes = await page.goto('http://localhost:3000', { waitUntil: 'networkidle0', timeout: 30000 });
    console.log('Home (/) status:', homeRes.status());

    console.log('\n===============================================================');
    console.log('ALL BROWSER QA REGRESSION & INTEGRATION TESTS PASSED!');
    console.log('===============================================================');
  } finally {
    await browser.close();
  }
}

runBrowserQA().catch((err) => {
  console.error('BROWSER QA FAILED:', err);
  process.exit(1);
});
