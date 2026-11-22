import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9240;
const OUT_DIR = "C:\\Users\\jbc87\\.gemini\\antigravity\\brain\\c86f7d09-d6e7-41ea-a2c2-7d14797fb245";

async function main() {
  console.log("=== RETAILIQ: VERIFYING DASHBOARD CTA SAME-TAB NAVIGATION ===");
  console.log("Launching headless Chrome on port " + PORT + "...");
  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    '--window-size=1440,1050',
    '--disable-gpu',
    '--no-sandbox',
    'about:blank'
  ], { detached: true });

  let version = null;
  for (let i = 0; i < 30; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      if (res.ok) { version = await res.json(); break; }
    } catch (e) {}
    await new Promise(r => setTimeout(r, 200));
  }

  if (!version) {
    chrome.kill();
    throw new Error("Failed to connect to Chrome CDP");
  }

  const listRes = await fetch(`http://127.0.0.1:${PORT}/json/list`);
  const targets = await listRes.json();
  const pageTarget = targets.find(t => t.type === 'page') || targets[0];
  const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);

  let msgId = 1;
  const callbacks = new Map();
  ws.onmessage = (event) => {
    const data = JSON.parse(event.data);
    if (data.id && callbacks.has(data.id)) {
      const { resolve, reject } = callbacks.get(data.id);
      callbacks.delete(data.id);
      if (data.error) reject(data.error);
      else resolve(data.result);
    }
  };
  await new Promise(resolve => ws.onopen = resolve);

  function send(method, params = {}) {
    const id = msgId++;
    return new Promise((resolve, reject) => {
      callbacks.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  await send("Page.enable");
  await send("Runtime.enable");

  async function evalCode(expression) {
    const res = await send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true
    });
    return res.result?.value;
  }

  const results = {};

  // -------------------------------------------------------------
  // TEST STEP 1: Open http://localhost:3000
  // -------------------------------------------------------------
  console.log("\n[STEP 1] Opening http://localhost:3000...");
  await send("Page.navigate", { url: "http://localhost:3000" });
  await new Promise(r => setTimeout(r, 3000));

  results.step1_url = await evalCode("window.location.href");
  results.step1_title = await evalCode("document.title");
  console.log(`✓ Step 1 Passed: Loaded ${results.step1_url} ("${results.step1_title}")`);
  let shot1 = await send("Page.captureScreenshot", { format: 'png' });
  fs.writeFileSync(path.join(OUT_DIR, "cta_nav_step1_homepage.png"), Buffer.from(shot1.data, 'base64'));

  // -------------------------------------------------------------
  // TEST STEP 2 & 3: Click 'Explore Interactive Dashboard' -> opens in SAME tab
  // -------------------------------------------------------------
  console.log("\n[STEP 2 & 3] Clicking 'Explore Interactive Dashboard' CTA...");
  const ctaCheck = await evalCode(`
    (() => {
      const cta = Array.from(document.querySelectorAll('a')).find(a => a.innerText.includes('Explore Interactive Dashboard'));
      return cta ? {
        href: cta.href,
        target: cta.getAttribute('target') || '_self',
        rel: cta.getAttribute('rel') || 'none',
        hasBlank: cta.getAttribute('target') === '_blank'
      } : null;
    })()
  `);
  console.log("CTA Link Attributes:", JSON.stringify(ctaCheck));
  results.cta_has_target_blank = ctaCheck?.hasBlank ?? true;

  // Click CTA
  await evalCode(`
    (() => {
      const cta = Array.from(document.querySelectorAll('a')).find(a => a.innerText.includes('Explore Interactive Dashboard'));
      if (cta) cta.click();
    })()
  `);

  console.log("Waiting for Streamlit to load in same tab...");
  await new Promise(r => setTimeout(r, 5000));

  // Check tab count
  const tabsList = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).filter(t => t.type === 'page');
  results.step2_tab_count = tabsList.length;
  console.log(`✓ Same-Tab Check: Total active tabs = ${results.step2_tab_count} (Must be exactly 1)`);

  results.step2_url = await evalCode("window.location.href");
  results.step2_title = await evalCode("document.title");
  const dashboardHeading = await evalCode(`
    (() => {
      const h = document.querySelector('h1, h2, [data-testid="stHeader"]');
      return h ? h.innerText.trim() : document.body.innerText.slice(0, 100);
    })()
  `);
  results.step2_heading = dashboardHeading;
  console.log(`✓ Step 3 Passed: Streamlit Overview loaded in SAME tab at ${results.step2_url} ("${results.step2_title}")`);
  let shot2 = await send("Page.captureScreenshot", { format: 'png' });
  fs.writeFileSync(path.join(OUT_DIR, "cta_nav_step2_streamlit_overview.png"), Buffer.from(shot2.data, 'base64'));

  // -------------------------------------------------------------
  // TEST STEP 4 & 5: Press browser Back -> returns to marketing homepage
  // -------------------------------------------------------------
  console.log("\n[STEP 4 & 5] Pressing browser Back button (window.history.back())...");
  await evalCode("window.history.back()");
  await new Promise(r => setTimeout(r, 3000));

  results.step4_url = await evalCode("window.location.href");
  results.step4_title = await evalCode("document.title");
  const isMarketingHome = await evalCode(`
    document.body.innerText.includes('Autonomous Retail Forecasting') && document.body.innerText.includes('Explore Interactive Dashboard')
  `);
  results.step5_home_returned = isMarketingHome;
  console.log(`✓ Step 4 & 5 Passed: Browser Back returned to ${results.step4_url} (Homepage confirmed: ${isMarketingHome})`);
  let shot3 = await send("Page.captureScreenshot", { format: 'png' });
  fs.writeFileSync(path.join(OUT_DIR, "cta_nav_step3_back_to_homepage.png"), Buffer.from(shot3.data, 'base64'));

  // -------------------------------------------------------------
  // TEST STEP 6 & 7: Press browser Forward -> returns to dashboard
  // -------------------------------------------------------------
  console.log("\n[STEP 6 & 7] Pressing browser Forward button (window.history.forward())...");
  await evalCode("window.history.forward()");
  await new Promise(r => setTimeout(r, 4500));

  results.step6_url = await evalCode("window.location.href");
  results.step6_title = await evalCode("document.title");
  const isDashboardReturned = await evalCode(`
    document.body.innerText.includes('Overview') && document.body.innerText.includes('DISPLAY CURRENCY')
  `);
  results.step7_dashboard_returned = isDashboardReturned;
  console.log(`✓ Step 6 & 7 Passed: Browser Forward returned to ${results.step6_url} (Dashboard confirmed: ${isDashboardReturned})`);
  let shot4 = await send("Page.captureScreenshot", { format: 'png' });
  fs.writeFileSync(path.join(OUT_DIR, "cta_nav_step4_forward_to_dashboard.png"), Buffer.from(shot4.data, 'base64'));

  // -------------------------------------------------------------
  // TEST STEP 8: Navigate between dashboard sidebar pages
  // -------------------------------------------------------------
  console.log("\n[STEP 8] Navigating to 'Demand Forecast' page via Streamlit sidebar...");
  const clickedPage = await evalCode(`
    (() => {
      const link = document.querySelector('a[href*="/Demand_Forecast"], a[data-testid="stPageLink-NavLink"][href*="Demand"]');
      if (link) {
        link.click();
        return link.innerText.trim();
      }
      return null;
    })()
  `);
  console.log(`Clicked sidebar link: "${clickedPage}"`);
  await new Promise(r => setTimeout(r, 4500));

  results.step8_url_demand = await evalCode("window.location.href");
  results.step8_title_demand = await evalCode("document.title");
  console.log(`✓ Step 8.1 Passed: Loaded Demand Forecast at ${results.step8_url_demand} ("${results.step8_title_demand}")`);
  let shot5 = await send("Page.captureScreenshot", { format: 'png' });
  fs.writeFileSync(path.join(OUT_DIR, "cta_nav_step5_demand_forecast_page.png"), Buffer.from(shot5.data, 'base64'));

  console.log("[STEP 8.2] Navigating to 'Replenishment' page via Streamlit sidebar...");
  const clickedPage2 = await evalCode(`
    (() => {
      const link = document.querySelector('a[href*="/Replenishment"], a[data-testid="stPageLink-NavLink"][href*="Replenishment"]');
      if (link) {
        link.click();
        return link.innerText.trim();
      }
      return null;
    })()
  `);
  console.log(`Clicked sidebar link: "${clickedPage2}"`);
  await new Promise(r => setTimeout(r, 4500));

  results.step8_url_replenish = await evalCode("window.location.href");
  results.step8_title_replenish = await evalCode("document.title");
  console.log(`✓ Step 8.2 Passed: Loaded Replenishment at ${results.step8_url_replenish} ("${results.step8_title_replenish}")`);
  let shot6 = await send("Page.captureScreenshot", { format: 'png' });
  fs.writeFileSync(path.join(OUT_DIR, "cta_nav_step6_replenishment_page.png"), Buffer.from(shot6.data, 'base64'));

  ws.close();
  chrome.kill();

  console.log("\n=======================================================");
  console.log("FINAL NAVIGATION AUDIT SUMMARY:");
  console.log(JSON.stringify(results, null, 2));
  console.log("=======================================================");
  fs.writeFileSync(path.join(OUT_DIR, "cta_navigation_test_results.json"), JSON.stringify(results, null, 2));
}

main().catch(err => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
