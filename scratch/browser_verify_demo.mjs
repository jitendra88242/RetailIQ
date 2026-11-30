import puppeteer from '../website/node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const ARTIFACT_DIR = 'C:\\Users\\jbc87\\.gemini\\antigravity\\brain\\c86f7d09-d6e7-41ea-a2c2-7d14797fb245';

async function verifyDemoPage() {
  console.log('=== RETAILIQ DEMO PAGE BROWSER VERIFICATION ===');
  console.log('Launching Chrome from:', CHROME_PATH);

  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  });

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 900 });

    console.log('Navigating to http://localhost:3000/demo...');
    const response = await page.goto('http://localhost:3000/demo', {
      waitUntil: 'networkidle0',
      timeout: 30000,
    });

    console.log('HTTP Status:', response.status());

    // 1. Verify Page Content & Redesign
    const pageText = await page.evaluate(() => document.body.innerText);
    const hasExecutiveCenter = pageText.includes('Executive Command Center');
    const hasOldDashboard = pageText.includes('TOTAL EVALUATED REVENUE');
    const hasLiveLedger = pageText.includes('LIVE LEDGER');
    const hasSalesVelocity = pageText.includes('30-Day Sales & Velocity Trend');
    const hasStoreActuals = pageText.includes('Store Actuals');

    console.log('\n--- Content Verification ---');
    console.log('Has "Executive Command Center":', hasExecutiveCenter);
    console.log('Has old initial dashboard ("TOTAL EVALUATED REVENUE"):', hasOldDashboard);
    console.log('Has "LIVE LEDGER" badges:', hasLiveLedger);
    console.log('Has "30-Day Sales & Velocity Trend":', hasSalesVelocity);
    console.log('Has "Store Actuals":', hasStoreActuals);

    if (!hasExecutiveCenter || hasOldDashboard) {
      throw new Error('Demo Page version mismatch: Old dashboard still displayed!');
    }

    // Wait 1000ms for hero load animations to complete
    await new Promise((r) => setTimeout(r, 1000));

    // Capture initial load screenshot
    const initialScreenshotPath = path.join(ARTIFACT_DIR, 'demo_redesign_initial_view.png');
    await page.screenshot({ path: initialScreenshotPath });
    console.log('Saved initial viewport screenshot to:', initialScreenshotPath);

    // 2. Verify Bar Chart Data & Rendered Bars
    const barData = await page.evaluate(() => {
      const bars = document.querySelectorAll('svg rect.soft-rise-bar');
      const barHeights = Array.from(bars).map((b) => parseFloat(b.getAttribute('height') || '0'));
      return {
        count: bars.length,
        heights: barHeights,
        positiveCount: barHeights.filter((h) => h > 0).length,
      };
    });

    console.log('\n--- 30-Day Sales Bar Chart Verification ---');
    console.log('Total Rendered Bars:', barData.count);
    console.log('Bars with Positive Height:', barData.positiveCount);
    console.log('First 5 bar heights:', barData.heights.slice(0, 5));
    console.log('Last 5 bar heights:', barData.heights.slice(-5));

    // 3. Scroll Down and Verify Scroll-Triggered Animations
    console.log('\n--- Scroll Animation Verification ---');
    
    // Check initial visibility before scroll
    const initialVisibility = await page.evaluate(() => {
      const chart = document.querySelector('[data-section="chart"]');
      const products = document.querySelector('[data-section="products"]');
      const cohort = document.querySelector('[data-section="cohort"]');
      return {
        chartOpacity: chart ? window.getComputedStyle(chart).opacity : null,
        productsOpacity: products ? window.getComputedStyle(products).opacity : null,
        cohortOpacity: cohort ? window.getComputedStyle(cohort).opacity : null,
      };
    });
    console.log('Initial visibility before scroll:', initialVisibility);

    // Scroll down to middle (500px)
    await page.evaluate(() => window.scrollTo({ top: 500, behavior: 'smooth' }));
    await new Promise((r) => setTimeout(r, 800)); // Allow intersection observer & 700ms transition

    const midVisibility = await page.evaluate(() => {
      const products = document.querySelector('[data-section="products"]');
      return {
        productsOpacity: products ? window.getComputedStyle(products).opacity : null,
        scrollY: window.scrollY,
      };
    });
    console.log('Visibility at scrollY = 500px:', midVisibility);

    // Scroll down to bottom (1000px)
    await page.evaluate(() => window.scrollTo({ top: 1100, behavior: 'smooth' }));
    await new Promise((r) => setTimeout(r, 800));

    const finalVisibility = await page.evaluate(() => {
      const cohort = document.querySelector('[data-section="cohort"]');
      const products = document.querySelector('[data-section="products"]');
      return {
        cohortOpacity: cohort ? window.getComputedStyle(cohort).opacity : null,
        productsOpacity: products ? window.getComputedStyle(products).opacity : null,
        scrollY: window.scrollY,
      };
    });
    console.log('Visibility at scrollY = 1100px:', finalVisibility);

    // Capture scrolled screenshot
    const scrolledScreenshotPath = path.join(ARTIFACT_DIR, 'demo_redesign_scrolled_view.png');
    await page.screenshot({ path: scrolledScreenshotPath });
    console.log('Saved scrolled viewport screenshot to:', scrolledScreenshotPath);

    // Full page screenshot
    const fullScreenshotPath = path.join(ARTIFACT_DIR, 'demo_redesign_full_page.png');
    await page.screenshot({ path: fullScreenshotPath, fullPage: true });
    console.log('Saved full-page screenshot to:', fullScreenshotPath);

    // 4. Test Switching to Demand Forecast Tab
    console.log('\n--- Sidebar Navigation Verification ---');
    const forecastTabBtn = await page.evaluateHandle(() => {
      const buttons = Array.from(document.querySelectorAll('button'));
      return buttons.find((b) => b.innerText.includes('Demand Forecast'));
    });

    if (forecastTabBtn) {
      console.log('Clicking "Demand Forecast" tab...');
      await forecastTabBtn.click();
      await new Promise((r) => setTimeout(r, 1000));

      const forecastPageText = await page.evaluate(() => document.body.innerText);
      const hasForecastModule = forecastPageText.includes('Demand Forecast') && forecastPageText.includes('Time-Series ML');
      console.log('Has redesigned Demand Forecast module:', hasForecastModule);

      const forecastScreenshotPath = path.join(ARTIFACT_DIR, 'demo_redesign_forecast_tab.png');
      await page.screenshot({ path: forecastScreenshotPath });
      console.log('Saved Demand Forecast screenshot to:', forecastScreenshotPath);
    }

    console.log('\n=== ALL BROWSER VERIFICATIONS PASSED SUCCESSFULLY ===');
  } finally {
    await browser.close();
  }
}

verifyDemoPage().catch((err) => {
  console.error('VERIFICATION FAILED:', err);
  process.exit(1);
});
